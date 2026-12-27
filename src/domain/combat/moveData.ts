/**
 * The moves of the workbook (src/data/capacites.json, written by scripts/import_capacites.py) as the fight plays
 * them. What each one does comes from the table of the effects (moveEffects.ts, `moveOf`); for a move the table does
 * not know, only what is plain is read in its effect, and the rest ("dépend", "Selon masse", a type that changes)
 * stays in the effect of the move, for the game master to apply by hand.
 */
import type { StatusName } from "../rules/status";
import type { MoveRules } from "./moveEffect";
import type { Move, MoveCategory } from "./state";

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
  /** Absent: learnt otherwise (`when`), or at a level the workbook has still to choose. */
  level?: number;
  /** Learnt otherwise than by a level: "Evo", "CT"… */
  when?: string;
  /** The Pokémon of the block that learn it, when not all of them do: a form of Motisma, a stage of a family. */
  ids?: string[];
  /** The line is kept for some Pokémon in words the import did not understand: nobody is offered the move. */
  only?: string;
}

export type Sex = "m" | "f";

/** A block of the workbook: the moves of a Pokémon, or of the forms and the stages of a family that share them. */
export interface Learnset {
  pokemon: string;
  /** The entries of the Pokédex this block is about; each entry is in one block at most, or one for each sex (`sex`). */
  ids: string[];
  /** The block of one sex, for a Pokémon the Pokédex does not split (Kidgourou: one entry, a block for each sex). */
  sex?: Sex;
  moves: LearnedMove[];
}

/**
 * A Méga-evolution or a Gigamax form → the Pokémon it may come from, the first one shown by default. It changes form
 * in a fight, not the moves it learnt: it keeps those of the very Pokémon that changes form (decision of 25/12/2026).
 */
export type BattleForms = Record<string, string[]>;

/** The Pokémon whose moves a Pokémon has: itself, or for a Méga or a Gigamax the one it comes from (`origin`, else the first). */
export function movesetOf(battleForms: BattleForms, pokemonId: string, origin?: string): string {
  const origins = battleForms[pokemonId] ?? [];
  return origin && origins.includes(origin) ? origin : origins[0] ?? pokemonId;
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

/**
 * A move of the workbook as the fight plays it. `known`: what the table of the effects gives it (moveEffects.ts): the
 * fight then plays all of it, but what the table leaves to the game master. Without it, only a plain status and the
 * priority are read in what the workbook says, and the rest is for the game master.
 */
export function toMove(data: MoveData, known?: MoveRules): Move {
  const power = known?.power ?? data.power ?? 0;
  const said = (effect: string | undefined) => [
    data.powerNote && `Force : ${data.powerNote}`,
    data.accuracyNote && `Précision : ${data.accuracyNote}`,
    data.typeNote && `Type : ${data.typeNote}`,
    data.categoryNote && `Catégorie : ${data.categoryNote}`,
    effect,
  ].filter(Boolean).join(" — ");
  const description = said(data.effect);
  const written = typeof data.hits === "number" ? data.hits : data.hits === "variable" ? VARIABLE_HITS : undefined;
  const move: Move = {
    name: data.name,
    type: data.type ?? "Normal",
    category: data.category ?? (power > 0 ? "Physique" : "Statut"),
    power,
    // A precision that is not written as a number and is not "always" is played as 100: the game master decides.
    accuracy: data.alwaysHits ? null : data.accuracy ?? 100,
    ...(data.powers ? { powers: data.powers } : {}),
  };
  if (known) {
    const hits = known.hits ?? written;
    return {
      ...move,
      ...(hits !== undefined && hits !== 1 ? { hits } : {}),
      ...(known.priority ? { priority: known.priority } : {}),
      effects: [...known.effects],
      ...(known.aim ? { aim: known.aim } : {}),
      ...(known.upTo ? { upTo: known.upTo } : {}),
      ...(known.split ? { split: true } : {}),
      ...(known.sound ? { sound: true } : {}),
      ...(known.manual ? { effect: known.manual } : {}),
      ...(description ? { description } : {}),
    };
  }
  const inflicted = data.effect ? readInflictedStatus(data.effect) : null;
  const priority = data.effect ? readPriority(data.effect) : null;
  // What the fight already plays by itself is not left to the game master a second time.
  const effect = !data.effect || inflicted?.whole || priority?.whole ? undefined
    : inflicted ? `${data.effect} (le site a déjà tiré : ${inflicted.status}, ${inflicted.chance} %)` : data.effect;
  const notes = said(effect);
  return {
    ...move,
    ...(written !== undefined ? { hits: written } : {}),
    ...(priority ? { priority: priority.priority } : {}),
    ...(inflicted ? { inflicts: { status: inflicted.status, chance: inflicted.chance } } : {}),
    ...(notes ? { effect: notes } : {}),
    ...(description ? { description } : {}),
  };
}

/**
 * The block of a Pokémon, with the lines that are about it only: the other forms and stages of its family have theirs.
 * `sex` picks the block of that sex, when the Pokémon has one for each. For a Méga or a Gigamax, ask with the Pokémon
 * it comes from (`movesetOf`).
 */
export function learnsetOf(learnsets: Learnset[], id: string, sex?: Sex): Learnset | undefined {
  const blocks = learnsets.filter((learnset) => learnset.ids.includes(id));
  const found = blocks.find((learnset) => sex !== undefined && learnset.sex === sex) ?? blocks.find((learnset) => !learnset.sex) ?? blocks[0];
  return found && { ...found, moves: found.moves.filter((learned) => !learned.only && (!learned.ids || learned.ids.includes(id))) };
}

/** The sexes that learn differently for this Pokémon (Kidgourou: both); none when its moves do not depend on its sex. */
export function sexesOf(learnsets: Learnset[], id: string): Sex[] {
  const sexes = new Set(learnsets.filter((learnset) => learnset.ids.includes(id) && learnset.sex).map((learnset) => learnset.sex!));
  return sexes.size > 1 ? [...sexes].sort().reverse() : [];
}

/** The names of the moves a Pokémon learnt by its level, in the order of its block (the one `learnsetOf` gives), each one once. */
export function learntMoves(learnset: Learnset | undefined, level: number): string[] {
  if (!learnset) return [];
  const names = learnset.moves.filter((learned) => learned.level !== undefined && learned.level <= level && !learned.only).map((learned) => learned.move);
  return [...new Set(names)];
}

/** The moves of its block a Pokémon does not learn by a level: by a CT, on evolving, or at a level still to be chosen. */
export function otherMoves(learnset: Learnset | undefined): string[] {
  if (!learnset) return [];
  return [...new Set(learnset.moves.filter((learned) => learned.level === undefined && !learned.only).map((learned) => learned.move))];
}

/** The moves a Pokémon of that level has when nobody chose: the last four it learnt. */
export function defaultMoves(learnset: Learnset | undefined, level: number, count = 4): string[] {
  return learntMoves(learnset, level).slice(-count);
}
