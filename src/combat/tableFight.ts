/**
 * A fight of a table as the page of its game master holds it (TableBattle prepares it, RunningFight plays it): who fights, against a trainer or
 * against the wild Pokémon of one or several encounters (migration 0030), and what of it stays in the base and in the browser. Here is what
 * needs neither of them: what the fight changes in an encounter, how this one ends, who gets what its Pokémon leaves.
 */
import { hpOutOfFight, victorOf, type BattleState } from "../domain/combat/battle";
import { MAJOR_STATUSES } from "../domain/rules/status";
import type { BagItem, Character, Encounter, EncounterAction, EncounterChanges, OwnedPokemon } from "../types";
import type { PokemonEntry } from "../types/pokemon";
import type { Vitamins } from "./battlePlan";
import type { SharedLink } from "./sharing";
import type { Written } from "./tableFighters";

export type Opponent = "rencontre" | "dresseur";

/** A wild Pokémon of the fight. */
export interface Foe {
  /** Its identifier in the fight. */
  id: string;
  encounter: string;
  /** The turns its encounter had when the fight started. */
  turnsBefore: number;
  /** The character who met it. */
  meeter?: string;
}

/** What the end of the fight gave. */
export interface FightEnd {
  /** The PtdR given to each character (taken back when negative), and those it has then (null: none given, nothing read). */
  ptdr: Record<string, { change: number; total: number | null }>;
  /** How many levels the team of each character took. */
  levels: Record<string, number>;
  /** Why the object a wild Pokémon leaves is in no bag, by its identifier in the fight. */
  lootErrors?: Record<string, string>;
  error?: string;
}

export interface TableFight {
  /** Tells it from the other fights of the page. */
  key: string;
  tableId: string;
  kind: Opponent;
  /** The trainer faced. */
  name: string;
  /** Written on the sheets; false: a try. */
  official: boolean;
  battle: BattleState;
  characters: Character[];
  bags: Record<string, BagItem[]>;
  entries: Record<string, PokemonEntry>;
  vitamins: Record<string, Vitamins | undefined>;
  spices: Record<string, Character["spice"]>;
  owned: Record<string, OwnedPokemon>;
  auto: boolean;
  /** The wild Pokémon; none against a trainer. */
  foes: Foe[];
  /** What the bracelet of the trainer faced does: the types it may terastallize into, and the Méga-évolution. */
  bracelet?: { tera: readonly string[]; mega: boolean };
  start: Written;
  written: Written;
  /** The encounters of the wild Pokémon as last read or written, by their identifiers. */
  encounters: Record<string, Encounter>;
  /** Who threw a Ball, and after how many turns of the fight: it stands for their turn. */
  threw?: { turn: number; characters: string[] };
  /** How the last writing went: « pending », « done », or what went wrong. */
  sheet?: string;
  end: FightEnd;
  /** How the players follow it; none: they do not, for the reason `unshared` gives (none for a try). */
  shared?: SharedLink;
  unshared?: string;
  /** Another screen went on with it: it is shown as it is there. */
  moved?: boolean;
}

/** What the base keeps of it: what the sheets hold, the encounters and the sharing are read again when it is resumed. */
export type KeptFight = Omit<TableFight, "key" | "written" | "sheet" | "encounters" | "shared" | "unshared" | "moved">;

export function keptOf(fight: TableFight): KeptFight {
  const { key: _key, written: _written, sheet: _sheet, encounters: _encounters, shared: _shared, unshared: _unshared, moved: _moved, ...kept } = fight;
  return kept;
}

/** One of before the fights against several wild Pokémon: a single one, whose encounter is told apart. */
interface OldFight {
  foes?: Foe[];
  meeter?: string;
  turnsBefore?: number;
  encounter?: Encounter;
}

function withFoes<Kept extends KeptFight>(kept: Kept & OldFight, encounters: readonly string[]): Kept {
  if (Array.isArray(kept.foes)) return kept;
  const { meeter, turnsBefore = 0, encounter: _encounter, ...rest } = kept;
  const foes: Foe[] = encounters.slice(0, 1).map((encounter) => ({ id: "s1", encounter, turnsBefore, ...(meeter ? { meeter } : {}) }));
  return { ...rest, foes } as unknown as Kept;
}

const whole = (fight: Partial<KeptFight> | null | undefined): fight is KeptFight => Boolean(fight?.battle && Array.isArray(fight.characters) && fight.end);

/** What the base kept of a fight, `encounters` being those it knows for it; null: it cannot be read. */
export function keptFight(state: unknown, encounters: readonly string[]): KeptFight | null {
  const kept = (state as { fight?: KeptFight } | null)?.fight;
  return whole(kept) ? withFoes(kept, encounters) : null;
}

const RELOADED = "la page a été rechargée pendant l'enregistrement : vérifiez les fiches";
/** The fights of a game master, turn after turn, kept by their browser as the duels are. */
const SAVED_FIGHTS = "uneon.combat-table.v1";

export function savedFights(userId: string): TableFight[] {
  try {
    const saved = JSON.parse(localStorage.getItem(`${SAVED_FIGHTS}.${userId}`) ?? "null") as (TableFight & OldFight) | TableFight[] | null;
    // A single one before, not in a list.
    const list: Array<TableFight & OldFight> = Array.isArray(saved) ? saved : saved ? [saved] : [];
    return list.filter(whole).map((fight) => {
      const { encounter } = fight;
      const now = withFoes(fight, encounter ? [encounter.id] : []);
      return {
        ...now, key: now.key ?? crypto.randomUUID(), encounters: now.encounters ?? (encounter ? { [encounter.id]: encounter } : {}),
        ...(now.sheet === "pending" ? { sheet: RELOADED } : {}),
      };
    });
  } catch {
    return [];
  }
}

export function saveFights(userId: string, fights: readonly TableFight[]): void {
  try {
    if (fights.length > 0) localStorage.setItem(`${SAVED_FIGHTS}.${userId}`, JSON.stringify(fights));
    else localStorage.removeItem(`${SAVED_FIGHTS}.${userId}`);
  } catch {
    // A full storage: the fights stay on the page only.
  }
}

const wildOf = (foe: Foe, battle: BattleState) => battle.combatants.find((one) => one.id === foe.id);

/** The characters whose Ball left in this turn, caught or not: it is their turn. */
export const threwIn = ({ battle, threw, encounters }: Pick<TableFight, "battle" | "threw" | "encounters">): string[] => [...new Set([
  ...(threw?.turn === battle.turn ? threw.characters : []),
  // What it does is still to say: its last Balls are of this turn.
  ...Object.values(encounters).flatMap((one) => (one.awaiting ? (one.turnThrows ?? []).map((ball) => ball.characterId) : [])),
])];

/** Who threw a Ball since an encounter was last read. */
export const thrownSince = (before: Encounter | undefined, now: Encounter): string[] => (before && now.throws > before.throws ? (now.turnThrows ?? []).map((ball) => ball.characterId) : []);

/** Beaten or caught: it leaves an object. */
export function isTaken(foe: Foe, battle: BattleState): boolean {
  const wild = wildOf(foe, battle);
  return wild !== undefined && (wild.captured === true || wild.hp <= 0);
}

/**
 * Who gets the object a wild Pokémon leaves: the character who met it; when it has no Pokémon left in the fight, the one
 * who caught it or beat it.
 */
export function receiverOf({ characters, encounters }: Pick<TableFight, "characters" | "encounters">, foe: Foe, battle: BattleState): Character {
  const meeter = characters.find((character) => character.id === foe.meeter);
  const present = meeter && battle.combatants.some((one) => one.owner === meeter.id && one.hp > 0 && !one.fled);
  const winner = wildOf(foe, battle)?.captured ? encounters[foe.encounter]?.lastThrow?.characterId : victorOf(battle, foe.id);
  return (present ? meeter : characters.find((character) => character.id === winner)) ?? meeter ?? characters[0];
}

/** What the fight changes in an encounter that the players follow; empty when nothing did. */
export function encounterChanges(start: Written, foe: Foe, battle: BattleState, encounter: Encounter): EncounterChanges {
  const wild = wildOf(foe, battle);
  if (!wild) return {};
  const { hp, most } = hpOutOfFight(wild);
  const value = { hp: hp >= most ? null : hp, status: wild.status?.name ?? null };
  const changes: EncounterChanges = {};
  if (value.hp !== (encounter.hp ?? null)) changes.hp = value.hp;
  // A status that lasts only for the fight, set from the encounter, is left alone while the Pokémon has no other.
  const lasting = (MAJOR_STATUSES as readonly string[]).includes(encounter.status ?? "") ? encounter.status : null;
  if (value.status !== lasting) changes.status = value.status;
  const turns = Math.min(1000, Math.max(encounter.turns, foe.turnsBefore + battle.turn));
  if (turns !== encounter.turns) changes.turns = turns;
  if (!encounter.attacked && wild.hp < wild.stats.hp && value.hp !== (start[foe.id]?.hp ?? null)) changes.attacked = true;
  return changes;
}

/**
 * How an encounter that goes on ends: at once when its Pokémon fled, with the fight otherwise; null: it does not end, or a Ball did it already.
 * Who runs away from the first one of a Route goes back where they came from, unless the others beat it.
 */
export function encounterEnd(foe: Foe, battle: BattleState, { mandatory, metBy }: Encounter): EncounterAction | null {
  const wild = wildOf(foe, battle);
  if (!wild || wild.captured) return null;
  if (wild.fled) return "flee";
  if (!battle.outcome) return null;
  return mandatory === true && wild.hp > 0 && battle.combatants.some((one) => one.fled && one.owner === metBy) ? "escape" : "end";
}
