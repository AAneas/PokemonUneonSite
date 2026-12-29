/**
 * The fights a page of the game master plays, shared with the players of the table (migration 0018): each one is saved as
 * it goes on, and what the players choose on their own screen is read every few seconds.
 *
 * One screen at a time plays a fight: each save names the version it goes on from, and the base refuses it when another
 * screen went on in the meantime. That screen is then followed: its fight replaces the one of this page.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { GameAdapter } from "../data/gameAdapter";
import { BATTLE_MOVED_ON, BATTLE_OVER, PAUSED, RpcError, UNREACHABLE, isMissingFunction } from "../data/rpc";
import { cleanChoice, type PlayerChoice } from "../domain/combat/sharedBattle";
import { logError } from "../logger";
import { FIGHT_POLL_MS, QUIET_POLL_MS, repeat, type Repeated } from "../polling";
import type { BattleSave, LoadedBattle, SharedBattle } from "../types";

/** How a fight is shared: kept with it, in the browser of the game master. */
export interface SharedLink {
  id: string;
  /** The version the base has, as last saved or read. */
  version: number;
  /** The last choice of each character that was played, or refused. */
  used: Record<string, number>;
  /** The step of the fight for which the flight of a character was refused. */
  refused: Record<string, string>;
}

export const newLink = ({ id, version }: { id: string; version: number }): SharedLink => ({ id, version, used: {}, refused: {} });

export interface SharedFight {
  link: SharedLink;
  /** What the base keeps of it, as it is now; made only when it is sent. */
  save: () => Pick<BattleSave, "step" | "state" | "shown" | "orders">;
}

export interface SharingEvents {
  /** The base has it, at this version. */
  onSaved: (id: string, version: number) => void;
  /** Another screen went on with it: it is to be shown as it is there. */
  onMoved: (loaded: LoadedBattle) => Promise<void> | void;
  /** The players do not follow it any more. */
  onOver: (id: string) => void;
}

const SCREEN_KEY = "uneon.ecran";
let screen: string | null = null;
/** What the base calls this screen: the same as long as the tab is open, even when the page is loaded again. */
export function screenId(): string {
  if (screen) return screen;
  try {
    screen = sessionStorage.getItem(SCREEN_KEY);
    if (!screen) {
      screen = crypto.randomUUID();
      sessionStorage.setItem(SCREEN_KEY, screen);
    }
  } catch {
    screen ??= crypto.randomUUID();
  }
  return screen;
}

const codeOf = (caught: unknown) => (caught instanceof RpcError ? caught.code : "");
/** The base could not be reached, or was in trouble: the same request may pass a few seconds later. */
const passes = (caught: unknown) => [UNREACHABLE, PAUSED].includes(codeOf(caught)) || /^5\d\d$/.test(codeOf(caught));

/** Saves a fight as it goes on: one save at a time, always of the fight as it is last. */
export class BattleSaver {
  busy = false;
  private asked: SharedFight | null = null;
  private wanted: SharedFight | null = null;
  /** The last save the base has, as it was sent. */
  private sent: string | null = null;
  /** The page is about to show what the base has: nothing is to be sent until it changes. */
  private adopted = false;
  private stopped = false;
  private idle: Array<() => void> = [];

  constructor(
    private readonly adapter: GameAdapter,
    readonly id: string,
    public version: number,
    private readonly events: () => SharingEvents & { onTrouble: (message: string) => void },
    private readonly writer = screenId(),
  ) {}

  /** The fight as it is now; the very same one again changes nothing. */
  want(fight: SharedFight): void {
    if (fight === this.asked) return;
    this.asked = fight;
    this.wanted = fight;
    void this.run();
  }

  /** Sends again what could not be sent. */
  retry(): void {
    if (this.wanted) void this.run();
  }

  /** What the base says of the fight, read just now. */
  async hear(battle: SharedBattle | undefined): Promise<void> {
    if (this.busy || this.stopped) return;
    if (!battle || battle.closed) this.end();
    else if (battle.version > this.version && battle.writer !== this.writer) await this.exclusively(() => this.follow());
  }

  /** Stops sharing it, once what was being sent is. */
  async close(): Promise<void> {
    this.stopped = true;
    this.wanted = null;
    if (this.busy) await new Promise<void>((done) => { this.idle.push(done); });
    try {
      await this.adapter.closeBattle(this.id, this.version);
    } catch (caught) {
      if (codeOf(caught) === BATTLE_OVER) return;
      if (codeOf(caught) !== BATTLE_MOVED_ON) throw caught;
      // The answer to the last save was lost on the way; played by another screen since, it is left to it.
      const loaded = await this.adapter.loadBattle(this.id);
      if (loaded.writer === this.writer && !loaded.closed) await this.adapter.closeBattle(this.id, loaded.version);
    }
  }

  private end(): void {
    this.stopped = true;
    this.wanted = null;
    this.events().onOver(this.id);
  }

  private async exclusively(task: () => Promise<unknown>): Promise<void> {
    this.busy = true;
    try {
      await task();
    } catch (caught) {
      this.events().onTrouble(caught instanceof Error ? caught.message : "Combat non enregistré.");
    } finally {
      this.busy = false;
      this.idle.splice(0).forEach((done) => done());
    }
  }

  private async run(): Promise<void> {
    if (this.busy || this.stopped) return;
    await this.exclusively(async () => {
      while (this.wanted && !this.stopped) {
        const fight = this.wanted;
        this.wanted = null;
        if (!(await this.send(fight))) return;
      }
    });
  }

  /** Whether what comes next may be sent. */
  private async send(fight: SharedFight): Promise<boolean> {
    const save: BattleSave = { ...fight.save(), writer: this.writer, used: fight.link.used };
    const text = JSON.stringify(save);
    if (this.adopted) {
      this.adopted = false;
      this.sent = text;
    }
    if (text === this.sent) return true;
    try {
      this.version = await this.adapter.saveBattle(this.id, this.version, save);
    } catch (caught) {
      if (codeOf(caught) === BATTLE_OVER) {
        this.end();
        return false;
      }
      const moved = codeOf(caught) === BATTLE_MOVED_ON;
      // Refused as it is, it is sent again once it changed.
      if (moved || passes(caught)) this.wanted ??= fight;
      if (!moved) throw caught;
      return this.follow();
    }
    this.sent = text;
    this.events().onTrouble("");
    this.events().onSaved(this.id, this.version);
    return true;
  }

  /**
   * The base has a later version. Written by this very screen, the answer to its save was lost on the way: it goes on from
   * there. By another one: the page shows that one from now on.
   */
  private async follow(): Promise<boolean> {
    const loaded = await this.adapter.loadBattle(this.id);
    if (loaded.closed) {
      this.end();
      return false;
    }
    this.version = loaded.version;
    if (loaded.writer === this.writer) return true;
    this.wanted = null;
    this.adopted = true;
    await this.events().onMoved(loaded);
    return false;
  }
}

/** What the players chose for this step of a fight and that was not played yet, by character, with the number of the choice. */
export function freshChoices(battle: SharedBattle | undefined, link: SharedLink | undefined, step: string): Map<string, { rev: number; choice: PlayerChoice }> {
  if (!battle || !link || battle.id !== link.id || battle.step !== step) return new Map();
  return new Map(battle.choices.filter((one) => one.rev > (link.used[one.character] ?? -1)).map((one) => [one.character, { rev: one.rev, choice: cleanChoice(one.choice) }]));
}

/** What was chosen for these characters is played, or refused for this step: it is not asked for again. */
export function takeChoices(link: SharedLink, choices: ReadonlyMap<string, { rev: number }>, characters: readonly string[], refusedAt?: string): SharedLink {
  const used = characters.flatMap((character) => {
    const chosen = choices.get(character);
    return chosen ? [[character, chosen.rev] as const] : [];
  });
  return {
    ...link, used: { ...link.used, ...Object.fromEntries(used) },
    refused: refusedAt === undefined ? link.refused : { ...link.refused, ...Object.fromEntries(characters.map((character) => [character, refusedAt])) },
  };
}

export interface Sharing {
  /** The fights of the table that are shared, those of this page and the others, as last read. */
  battles: readonly SharedBattle[];
  /** Why the players do not see the last turn yet; empty: they do. */
  trouble: string;
  /** The base cannot share a fight yet: the migration 0018 is to be applied. */
  missing: boolean;
  again: () => void;
  /** Stops sharing a fight, of this page or not. */
  close: (id: string, version: number) => Promise<void>;
}

/**
 * Shares the fights of a page (`fights`, to keep the same as long as they do not change), and reads those of the table:
 * every few seconds while one of the page goes on (`live`), less often otherwise.
 */
export function useSharing({ adapter, tableId, fights, live, ...events }: SharingEvents & {
  adapter: GameAdapter;
  tableId: string;
  fights: readonly SharedFight[];
  live: boolean;
}): Sharing {
  const [battles, setBattles] = useState<readonly SharedBattle[]>([]);
  const [trouble, setTrouble] = useState("");
  const [missing, setMissing] = useState(false);
  const savers = useRef(new Map<string, BattleSaver>());
  const heard = useRef({ ...events, onTrouble: setTrouble });
  heard.current = { ...events, onTrouble: setTrouble };
  const reading = useRef<Repeated | null>(null);
  const seen = useRef("");
  /** The fights being stopped: not told any more, even by a reading that began before. */
  const stopped = useRef(new Set<string>());

  useEffect(() => {
    const shared = new Set(fights.map((fight) => fight.link.id));
    for (const id of savers.current.keys()) if (!shared.has(id)) savers.current.delete(id);
    for (const fight of fights) {
      const { id, version } = fight.link;
      let saver = savers.current.get(id);
      if (!saver) {
        saver = new BattleSaver(adapter, id, version, () => heard.current);
        savers.current.set(id, saver);
      }
      saver.want(fight);
    }
    if (fights.length === 0) setTrouble("");
  }, [adapter, fights]);

  useEffect(() => {
    setBattles([]);
    seen.current = "";
  }, [adapter, tableId]);

  useEffect(() => {
    if (!tableId || missing) return undefined;
    let current = true;
    const repeated = repeat(async () => {
      for (const saver of savers.current.values()) saver.retry();
      const followed = [...savers.current.values()];
      // A game master reads all of a fight from its save: what is shown to the players is not to be sent here.
      const known = Object.fromEntries(followed.map((saver) => [saver.id, `${saver.version}.mj`]));
      let found: SharedBattle[];
      try {
        found = await adapter.listBattles(tableId, known);
      } catch (caught) {
        if (current && isMissingFunction(caught)) setMissing(true);
        return;
      }
      if (!current) return;
      found = found.filter((battle) => !stopped.current.has(battle.id));
      const text = JSON.stringify(found);
      if (text !== seen.current) {
        seen.current = text;
        setBattles(found);
      }
      await Promise.all(followed.filter((saver) => savers.current.get(saver.id) === saver).map((saver) => saver.hear(found.find((battle) => battle.id === saver.id))));
    }, () => (live ? FIGHT_POLL_MS : QUIET_POLL_MS));
    reading.current = repeated;
    return () => {
      current = false;
      repeated.stop();
    };
  }, [adapter, tableId, missing, live]);

  const again = useCallback(() => reading.current?.again(), []);
  const close = useCallback(async (id: string, version: number) => {
    const saver = savers.current.get(id) ?? new BattleSaver(adapter, id, version, () => heard.current);
    savers.current.delete(id);
    stopped.current.add(id);
    setBattles((all) => all.filter((battle) => battle.id !== id));
    try {
      await saver.close();
    } catch (caught) {
      stopped.current.delete(id);
      seen.current = "";
      logError("Arrêt du partage d'un combat impossible", caught);
      throw caught;
    } finally {
      reading.current?.again();
    }
  }, [adapter]);

  return { battles, trouble, missing, again, close };
}
