/**
 * A fight of a table while it is played (TableBattle prepares it, and may hold several at once, one for each group of characters). Unless it is
 * a try, every change of HP or status goes at once on the sheets, and on the encounters of its wild Pokémon (their HP, their turns, whether they
 * were attacked) that the players follow. The Balls are those the players make ready from their bag: caught, a Pokémon leaves the fight, which
 * goes on with the others. One that flees ends its encounter at once; the encounters of the others end with the fight, and what the Pokémon
 * beaten or caught leave goes by itself into a bag, drawn by the base (migration 0021).
 */
import { useEffect, useRef, useState } from "react";
import { HoldButton } from "../components/HoldButton";
import type { GameAdapter } from "../data/gameAdapter";
import { isBattleItem, markCaptured, type BattleState, type Side, type TrainerKey } from "../domain/combat/battle";
import type { Moment } from "../domain/rules/clock";
import { listed } from "../domain/words";
import type { Encounter, SharedBattle } from "../types";
import type { SpeciesData } from "../types/pokemon";
import { BattleView } from "./BattleView";
import type { SideTransforms } from "./battlePlan";
import type { EntryLookup } from "./combatData";
import { FightRewards } from "./FightRewards";
import { playersOf, type PlayedFight } from "./sharedPlay";
import { SharingNote } from "./SharingNotes";
import { encounterChanges, encounterEnd, isTaken, receiverOf, thrownSince, threwIn, type Foe, type TableFight } from "./tableFight";
import { braceletOf, writeFighters } from "./tableFighters";

const SECRET: readonly Side[] = ["adversaires"];
const failure = (caught: unknown, fallback: string) => (caught instanceof Error ? caught.message : fallback);

export interface RunningFightProps {
  adapter: GameAdapter;
  fight: TableFight;
  /** The fight with what its characters may do, as it is shared. */
  played: PlayedFight;
  /** The fights of the table as the base last told them, with what the players chose. */
  battles: readonly SharedBattle[];
  /** Why the players do not see the last turn yet. */
  trouble: string;
  speciesById: ReadonlyMap<string, SpeciesData | undefined>;
  lookup: EntryLookup;
  nameOf: (formId: string) => string;
  moment: Moment | null;
  distortion: boolean;
  /** Runs what changes an encounter: a list of them read meanwhile may be older, and is left aside. */
  writing: <Result>(task: () => Promise<Result>) => Promise<Result>;
  /** Hears the encounters of the table each time they are read; gives what to call to stop. */
  onEncounters: (heard: (encounters: readonly Encounter[]) => void) => () => void;
  onUpdate: (change: (fight: TableFight) => TableFight) => void;
  onClose: () => void;
}

export function RunningFight({ adapter, fight, played, battles, trouble, speciesById, lookup, nameOf, moment, distortion, writing, onEncounters, onUpdate, onClose }: RunningFightProps) {
  const [hint, setHint] = useState(false);
  // What the fight wrote, and the encounters as they are: read by the writing that follows (the state of the page may lag).
  const written = useRef(fight.written);
  const known = useRef<Readonly<Record<string, Encounter>>>(fight.official ? fight.encounters : {});
  const queue = useRef<Promise<void>>(Promise.resolve());
  const latest = useRef(fight);
  latest.current = fight;

  /** Runs a writing once the ones before it are done. */
  function queued(task: () => Promise<void>): Promise<void> {
    const next = queue.current.then(task, task);
    queue.current = next;
    return next;
  }

  /** The encounters as last read or written, and who threw a Ball at one since: it was their turn. */
  function keep(...read: Encounter[]) {
    const thrown = read.flatMap((one) => thrownSince(known.current[one.id], one));
    const entries = Object.fromEntries(read.map((one) => [one.id, one]));
    known.current = { ...known.current, ...entries };
    onUpdate((current) => {
      // Read every few seconds: the same encounters change nothing of the fight.
      if (thrown.length === 0 && read.every((one) => JSON.stringify(current.encounters[one.id]) === JSON.stringify(one))) return current;
      const { turn } = current.battle;
      const before = current.threw?.turn === turn ? current.threw.characters : [];
      return {
        ...current, encounters: { ...current.encounters, ...entries },
        ...(thrown.length > 0 ? { threw: { turn, characters: [...new Set([...before, ...thrown])] } } : {}),
      };
    });
  }

  async function writeFoe(of: TableFight, foe: Foe, battle: BattleState) {
    const encounter = known.current[foe.encounter];
    if (encounter?.state !== "active") return;
    const changes = encounterChanges(of.start, foe, battle, encounter);
    const end = encounterEnd(foe, battle, encounter);
    if (Object.keys(changes).length > 0) keep(await writing(() => adapter.updateEncounter(encounter.id, changes)));
    if (end) keep(await writing(() => adapter.encounterAction(encounter.id, end)));
  }

  /** The object of a wild Pokémon beaten or caught, in the bag of who gets it: once for each encounter, asked again without harm. */
  async function giveLoot(of: TableFight, foe: Foe, battle: BattleState): Promise<string | undefined> {
    const encounter = known.current[foe.encounter];
    if (!encounter || encounter.loot || encounter.state === "active" || !isTaken(foe, battle)) return undefined;
    try {
      keep(await adapter.giveDrop(encounter.id, receiverOf({ ...of, encounters: { ...known.current } }, foe, battle).id));
      return undefined;
    } catch (caught) {
      return failure(caught, "objet impossible à donner.");
    }
  }

  /** What the fight changed, on the sheets and on the encounters; then, once it is over, their end and what they leave. */
  function writeTable(of: TableFight, battle: BattleState): Promise<void> {
    return queued(async () => {
      onUpdate((current) => ({ ...current, sheet: "pending" }));
      let sheet = "done";
      const lootErrors: Record<string, string> = {};
      try {
        await writeFighters({
          adapter, tableId: of.tableId, battle, owned: of.owned, entries: of.entries, start: of.start, before: written.current,
          onWritten: (now) => { written.current = now; },
        });
        for (const foe of of.foes) await writeFoe(of, foe, battle);
      } catch (caught) {
        sheet = failure(caught, "enregistrement impossible.");
      }
      if (sheet === "done" && battle.outcome) {
        for (const foe of of.foes) {
          const error = await giveLoot(of, foe, battle);
          if (error) lootErrors[foe.id] = error;
        }
      }
      onUpdate((current) => ({ ...current, written: { ...written.current }, sheet, end: { ...current.end, lootErrors } }));
    });
  }

  function changeBattle(next: BattleState) {
    setHint(false);
    onUpdate((current) => ({ ...current, battle: next, moved: undefined }));
    if (fight.official) void writeTable(latest.current, next);
  }

  /** The encounters as the base says: one caught by a Ball, from here or from the page of the table, leaves the fight. */
  const readEncounters = (list: readonly Encounter[]) => {
    const { foes, battle } = latest.current;
    const mine = foes.flatMap((foe) => list.filter((one) => one.id === foe.encounter).map((encounter) => ({ foe, encounter })));
    if (mine.length === 0) return;
    keep(...mine.map(({ encounter }) => encounter));
    let next = battle;
    for (const { foe, encounter } of mine) {
      const target = next.combatants.find((one) => one.id === foe.id);
      if (encounter.state !== "captured" || next.outcome || !target || target.captured) continue;
      next = markCaptured(next, foe.id, `${target.name} est capturé par ${encounter.capturedByName ?? "un joueur"} !`);
    }
    if (next !== battle) changeBattle(next);
  };
  const readRef = useRef(readEncounters);
  readRef.current = readEncounters;
  // During the fight: the Balls the players make ready, and those thrown from the page of the table.
  const following = fight.official && fight.foes.length > 0 && !fight.battle.outcome;
  useEffect(() => (following ? onEncounters((list) => readRef.current(list)) : undefined), [following, onEncounters]);

  /** The Balls ready for a wild Pokémon, in the order they were made ready; what is written before counts for the throw (HP, status). */
  async function throwBalls(id: string): Promise<"captured" | "failed" | null> {
    await queue.current;
    const foe = latest.current.foes.find((one) => one.id === id);
    const encounter = foe && known.current[foe.encounter];
    if (!encounter) return null;
    const result = await writing(() => adapter.resolveThrows(encounter.id, (encounter.throwRequests ?? []).map((request) => request.characterId)));
    readEncounters([result.encounter]);
    if (result.throws.length === 0) throw new Error("Aucune Ball n'a pu être lancée : elle n'est plus dans le sac.");
    return result.encounter.state === "captured" ? "captured" : "failed";
  }

  /** After a failed Ball, the wild Pokémon attacks: its encounter goes on (its flight is told by what the fight writes). */
  function afterBall(id: string, action: "attack" | "flee") {
    const foe = latest.current.foes.find((one) => one.id === id);
    const encounter = foe && known.current[foe.encounter];
    if (action === "flee" || encounter?.state !== "active" || !encounter.awaiting) return;
    // The page does not wait for the base to go on.
    keep({ ...encounter, awaiting: false });
    void writing(() => queued(async () => {
      try {
        keep(await adapter.encounterAction(encounter.id, "attack"));
      } catch (caught) {
        onUpdate((current) => ({ ...current, sheet: failure(caught, "enregistrement impossible.") }));
      }
    }));
  }

  const { battle, bags, bracelet, characters, encounters, foes, official } = fight;
  const names = Object.fromEntries(characters.map((character) => [character.id, character.sheet.name]));
  const transforms: Partial<Record<TrainerKey, SideTransforms>> = Object.fromEntries(characters.map((character) => [`joueurs:${character.id}`, braceletOf(character, bags[character.id] ?? [])]));
  if (bracelet) transforms.adversaires = { teraTypes: bracelet.tera, mega: () => bracelet.mega };
  const threw = threwIn(fight);
  /** The wild Pokémon whose encounter goes on, and who has a Ball ready for it: one Ball a turn for each character. */
  const aims = foes.flatMap((foe) => {
    const encounter = encounters[foe.encounter];
    return encounter?.state !== "active" ? [] : [{
      id: foe.id, awaiting: encounter.awaiting, ready: (encounter.throwRequests ?? []).map((request) => request.characterId).filter((id) => !threw.includes(id)),
    }];
  });
  /** Those whose encounter was ended from the page of the table. */
  const lost = !official || battle.outcome ? [] : foes.flatMap((foe) => {
    const wild = battle.combatants.find((one) => one.id === foe.id);
    return wild && !wild.fled && !wild.captured && wild.hp > 0 && ["fled", "ended"].includes(encounters[foe.encounter]?.state ?? "") ? [wild.name] : [];
  });
  return (
    <section aria-label="Combat de la table">
      <div className="arena-bar">
        <span className="combat-note">
          {official
            ? `⚔️ Chaque changement de PV ou de statut est reporté aussitôt sur les fiches${foes.length > 1 ? " et sur les rencontres" : foes.length > 0 ? " et sur la rencontre" : ""}.`
            : "🧪 Essai : ni les fiches ni la rencontre ne changent."}
        </span>
        {battle.outcome ? <button className="secondary" type="button" onClick={onClose}>Fermer ce combat</button> : (
          <HoldButton title={official ? "Clic maintenu : arrêter ce combat pour tout le monde" : "Clic maintenu : quitter cet essai"} onClick={() => setHint(true)} onHold={onClose}>{official ? "Arrêter ce combat" : "Quitter cet essai"}</HoldButton>
        )}
      </div>
      {hint && !battle.outcome && <p className="error" role="alert">Maintenez le clic pour {official ? "arrêter ce combat" : "quitter cet essai"}.</p>}
      {official && <SharingNote shared={fight.shared !== undefined} reason={fight.unshared} trouble={trouble} moved={fight.moved === true} />}
      {fight.sheet && fight.sheet !== "done" && fight.sheet !== "pending" && !battle.outcome && (
        <p className="error" role="alert">
          Non enregistré : {fight.sheet}{" "}
          <button className="secondary" type="button" onClick={() => void writeTable(fight, battle)}>Réessayer</button>
        </p>
      )}
      {lost.length > 0 && (
        <p className="error" role="alert">
          {foes.length > 1 ? `${listed(lost)} : la rencontre a été terminée` : "La rencontre a été terminée"} depuis la page de la table : le combat peut continuer, mais plus aucune Ball ne peut {foes.length > 1 ? "y " : ""}être lancée.
        </p>
      )}
      <BattleView
        battle={battle}
        onChange={changeBattle}
        entries={fight.entries}
        speciesById={speciesById}
        vitamins={fight.vitamins}
        spices={fight.spices}
        opponent={fight.kind === "dresseur" ? fight.name : undefined}
        trainers={names}
        balls={official && foes.length > 0 ? { on: aims, threw, onThrow: throwBalls, onAfter: afterBall } : undefined}
        players={playersOf(played, {
          battles, balls: aims.flatMap((aim) => aim.ready), onLink: (change) => onUpdate((current) => (current.shared ? { ...current, shared: change(current.shared) } : current)),
        })}
        transforms={transforms}
        distortion={distortion}
        lookup={lookup}
        secret={fight.kind === "dresseur" && official ? SECRET : undefined}
        items={{
          stock: characters.flatMap((character) => (bags[character.id] ?? []).filter((line) => isBattleItem(line.item))
            .map((line) => ({ item: line.item, quantity: line.quantity, owner: character.id }))),
          // A try spends nothing from the bags: only its own copy of them.
          onUse: async (item, owner) => {
            if (!owner) return;
            const bag = official ? await adapter.addItem(fight.tableId, owner, item, -1)
              : (bags[owner] ?? []).map((line) => (line.item === item ? { ...line, quantity: line.quantity - 1 } : line));
            onUpdate((current) => ({ ...current, bags: { ...current.bags, [owner]: bag } }));
          },
        }}
        auto={{ on: fight.auto, onChange: (on) => onUpdate((current) => ({ ...current, auto: on })) }}
        reward={<FightRewards adapter={adapter} fight={fight} moment={moment} nameOf={nameOf} onUpdate={onUpdate} onRetry={() => void writeTable(fight, battle)} />}
      />
    </section>
  );
}
