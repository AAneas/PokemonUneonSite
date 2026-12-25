/**
 * The moves of the workbook (src/data/capacites.json, written by scripts/import_capacites.py) as the fight plays
 * them. What the import could not turn into numbers ("dépend", "Selon masse", a type that changes) stays in the
 * effect of the move, for the game master to apply by hand.
 */
import type { StatusName } from "../rules/status";
import type { Move, MoveCategory } from "./battle";

export interface MoveData {
  name: string;
  /** null: the type changes with the situation. */
  type: string | null;
  /** null: physical or special, depending on the situation. */
  category: MoveCategory | null;
  /** null: the power is not a number; `powerNote` says what it is. */
  power: number | null;
  accuracy: number | null;
  alwaysHits: boolean;
  /** "variable": several hits, or a power multiplied by something; the number is typed in, or drawn from 2 to 5. */
  hits?: number | "variable";
  powers?: number[];
  powerNote?: string;
  accuracyNote?: string;
  typeNote?: string;
  categoryNote?: string;
  effect?: string;
}

export interface LearnedMove {
  move: string;
  level?: number;
  /** Learnt otherwise than by a level: "Evo", "CT"… */
  when?: string;
  /** Only some Pokémon of the block learn it (the family of Évoli). */
  only?: string;
}

export interface Learnset {
  pokemon: string;
  /** The entries of the Pokédex this block is about; empty when none was recognised. */
  ids: string[];
  moves: LearnedMove[];
}

export const VARIABLE_HITS = { min: 2, max: 5 };

const STATUS_OF: Record<string, StatusName> = {
  brûler: "Brûlure", brûle: "Brûlure",
  geler: "Gel", gel: "Gel",
  paralyser: "Paralysie", paralyse: "Paralysie",
  empoisonner: "Poison", empoisoner: "Poison", empoisonne: "Poison",
  "empoisonner gravement": "Poison grave", "empoisoner gravement": "Poison grave", "empoisonne gravement": "Poison grave",
  confus: "Confusion", "rend confus": "Confusion", "rend cible confuse": "Confusion", "rend la cible confuse": "Confusion",
  endort: "Sommeil",
};
const CHANCE = /(\d+(?:,\d+)?)\s*%\s*(?:de chances? de |de |d')?(?:rendre )?(brûler|geler|gel|paralyser|empoisonn?er gravement|empoisonn?er|confus)(?![a-zéèêû])/gi;
const SURE = /^(endort|paralyse|brûle|empoisonne gravement|empoisonne|rend confus|rend (?:la )?cible confuse)(?: la)?(?: cible)?$/i;
const TARGET = /^(?: la)?(?: cibles?| adversaire)?$/i;

/**
 * The status a move gives, read in the effect the workbook writes: "10% brûler cible", "Paralyse cible". Only what
 * is plain is read: one status, with its chances, and no condition (a choice between statuses, the sex of the
 * target). `whole`: the effect says nothing else.
 */
export function readInflictedStatus(effect: string): { status: StatusName; chance: number; whole: boolean } | null {
  const text = effect.trim();
  if (/ ou | si |sexe/i.test(text)) return null;
  const chances = [...text.matchAll(CHANCE)];
  if (chances.length === 1) {
    const [match] = chances;
    const rest = text.slice(0, match.index) + text.slice(match.index + match[0].length);
    return { status: STATUS_OF[match[2].toLowerCase()], chance: Math.round(Number(match[1].replace(",", "."))), whole: TARGET.test(rest) };
  }
  const sure = chances.length === 0 ? SURE.exec(text) : null;
  return sure ? { status: STATUS_OF[sure[1].toLowerCase()], chance: 100, whole: true } : null;
}

/** The priority a move has, read in its effect: "Priorité +1", "attaque en priorité", "attaque en dernier". */
export function readPriority(effect: string): { priority: number; whole: boolean } | null {
  const numbered = /priorit(?:é|aire)\s*\+\s*(\d)/i.exec(effect);
  if (numbered) return { priority: Number(numbered[1]), whole: /^priorité\s*\+\s*\d$/i.test(effect.trim()) };
  // ASSUMPTION: a move said to strike first without a number has a priority of +1; one that strikes last, −1.
  if (/attaque en priorité|frappe en priorité|^prioritaire|attaque en premier/i.test(effect)) return { priority: 1, whole: false };
  if (/attaque en dernier/i.test(effect)) return { priority: -1, whole: false };
  return null;
}

export function toMove(data: MoveData): Move {
  const power = data.power ?? 0;
  const inflicted = data.effect ? readInflictedStatus(data.effect) : null;
  const priority = data.effect ? readPriority(data.effect) : null;
  // What the fight already plays by itself is not left to the game master a second time.
  const effect = !data.effect || inflicted?.whole || priority?.whole ? undefined
    : inflicted ? `${data.effect} (le site a déjà tiré : ${inflicted.status}, ${inflicted.chance} %)` : data.effect;
  const notes = [
    data.powerNote && `Force : ${data.powerNote}`,
    data.accuracyNote && `Précision : ${data.accuracyNote}`,
    data.typeNote && `Type : ${data.typeNote}`,
    data.categoryNote && `Catégorie : ${data.categoryNote}`,
    effect,
  ].filter(Boolean).join(" — ");
  return {
    name: data.name,
    type: data.type ?? "Normal",
    category: data.category ?? (power > 0 ? "Physique" : "Statut"),
    power,
    // A precision that is not written as a number and is not "always" is played as 100: the game master decides.
    accuracy: data.alwaysHits ? null : data.accuracy ?? 100,
    ...(data.powers ? { powers: data.powers } : {}),
    ...(typeof data.hits === "number" ? { hits: data.hits } : data.hits === "variable" ? { hits: VARIABLE_HITS } : {}),
    ...(priority ? { priority: priority.priority } : {}),
    ...(inflicted ? { inflicts: { status: inflicted.status, chance: inflicted.chance } } : {}),
    ...(notes ? { effect: notes } : {}),
  };
}

/** The names of the moves a Pokémon learnt by its level, in the order of its block, each one once. */
export function learntMoves(learnset: Learnset | undefined, level: number): string[] {
  if (!learnset) return [];
  const names = learnset.moves.filter((learned) => learned.level !== undefined && learned.level <= level && !learned.only).map((learned) => learned.move);
  return [...new Set(names)];
}

/** The moves a Pokémon of that level has when nobody chose: the last four it learnt. */
export function defaultMoves(learnset: Learnset | undefined, level: number, count = 4): string[] {
  return learntMoves(learnset, level).slice(-count);
}
