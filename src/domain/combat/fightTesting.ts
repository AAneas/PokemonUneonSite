/**
 * What the tests of the fight share: Pokémon without a weakness nor a STAB (a type the table does not know), dice
 * whose results are chosen by what they are rolled for, and short ways to write a turn.
 */
import capacitesData from "../../data/capacites.json";
import type { BattleDraft } from "../../types";
import type { Dice, DiceRoll } from "../dice";
import { computeDamage, type Weather } from "../rules/damage";
import type { Stats } from "../rules/stats";
import { createBattle, type BattleAction, type BattleState, type Combatant, type CombatantInput, type Move, type Season, type Side } from "./battle";
import type { MoveData } from "./moveData";
import { moveOf } from "./moveEffects";
import { shownOf, stepOf } from "./shownBattle";

const { moves } = capacitesData as unknown as { moves: MoveData[] };
const BY_NAME = new Map(moves.map((move) => [move.name, move]));

/** A move of the workbook, as the fight plays it. */
export function named(name: string): Move {
  const data = BY_NAME.get(name);
  if (!data) throw new Error(`Capacité inconnue du classeur : ${name}.`);
  return moveOf(data);
}

/** A move that only deals damage, of a type nobody has: no STAB. */
export function plain(name: string, options: Partial<Move> = {}): Move {
  return { name, type: "Sans", category: "Physique", power: 40, accuracy: 100, ...options };
}

/**
 * Dice whose results are chosen by what they are rolled for: 1 unless the label has its own (a list: one result
 * after the other, the last one from then on). With 1 everywhere a move hits, is no critical hit, and its effect happens.
 */
export function loaded(results: Record<string, number | number[]> = {}): Dice {
  const rolls: DiceRoll[] = [];
  const seen: Record<string, number> = {};
  const roll = (sides: number, label = `d${sides}`) => {
    const wanted = results[label];
    const at = seen[label] ?? 0;
    seen[label] = at + 1;
    const value = Array.isArray(wanted) ? wanted[Math.min(at, wanted.length - 1)] : wanted ?? 1;
    if (!Number.isInteger(value) || value < 1 || value > sides) throw new Error(`Résultat ${value} impossible sur un dé à ${sides} faces (${label}).`);
    rolls.push({ label, sides, value });
    return value;
  };
  return {
    seed: "dés pipés",
    get drawn() { return rolls.length; },
    rolls,
    roll,
    d20: (label) => roll(20, label ?? "d20"),
    d100: (label) => roll(100, label ?? "d100"),
    d1000: (label) => roll(1000, label ?? "d1000"),
    range: (min, max, label) => min - 1 + roll(max - min + 1, label ?? `${min} à ${max}`),
  };
}

export const STATS: Stats = { hp: 400, attack: 100, defense: 100, specialAttack: 100, specialDefense: 100, speed: 100 };
const NAMES: Record<string, string> = { a: "Alpha", b: "Bêta", c: "Charlie", d: "Delta", r: "Réserve", s: "Second" };
const SPEEDS: Record<string, number> = { a: 100, b: 90, c: 80, d: 70, r: 60, s: 50 };

type Extra = Partial<Omit<CombatantInput, "moves" | "stats">> & { stats?: Partial<Stats> };

/**
 * A Pokémon of a test: level 50, 400 HP, 100 everywhere, of a type nothing is strong or weak against. "a" and "c" are
 * the players, "b" and "d" their opponents, and they play in that order: a, b, c, d; "r" and "s" are slower still.
 */
export function mon(id: string, moveNames: ReadonlyArray<string | Move>, extra: Extra = {}): CombatantInput {
  const side: Side = extra.side ?? (id === "a" || id === "c" || id === "r" ? "joueurs" : "adversaires");
  const { stats, ...rest } = extra;
  return {
    id, name: NAMES[id] ?? id, side, level: 50, types: ["Neutre"],
    moves: moveNames.map((move) => (typeof move === "string" ? named(move) : move)),
    ...rest,
    stats: { ...STATS, speed: SPEEDS[id] ?? 40, ...stats },
  };
}

export function fight(combatants: CombatantInput[], options: { weather?: Weather; night?: boolean; season?: Season } = {}): BattleState {
  return createBattle({ combatants, seed: "essai", ...options });
}

/** A fight of a character against a trainer, as a game master starts it: for what goes on around a fight. */
export function trainerFight(character: { id: string; sheet: { name: string } }): BattleDraft {
  const state = fight([
    { ...mon("i1", [plain("Charge")], { side: "joueurs", owner: character.id }), name: "Bulbi" },
    { ...mon("w1", [plain("Charge")], { side: "adversaires" }), name: "Rival" },
  ]);
  const shown = shownOf(state, { characterOf: (one) => one.owner, speciesOf: () => "U1", trainers: { [character.id]: character.sheet.name } });
  return { kind: "dresseur", title: "Rival", encounterId: null, characters: [character.id], save: { step: stepOf(state), state, writer: "écran 1", orders: {}, shown } };
}

/** The action of a turn: the move at that place (the first one by default), at that Pokémon. */
export function act(actor: string, target: string, move = 0, extra: Partial<Extract<BattleAction, { kind: "move" }>> = {}): BattleAction {
  return { kind: "move", actor, target, move, ...extra };
}

export function get(state: BattleState, id: string): Combatant {
  const found = state.combatants.find((combatant) => combatant.id === id);
  if (!found) throw new Error(`Pokémon inconnu : ${id}.`);
  return found;
}

/** What the journal says of a turn (the last one by default). */
export function told(state: BattleState, turn = state.turn): string[] {
  return state.log.filter((event) => event.turn === turn).map((event) => event.text);
}

/** The HP each hit took, in the order of the journal: those of a turn (the last one by default), those dealt to that Pokémon if given. */
export function hits(state: BattleState, target?: string, turn = state.turn): number[] {
  return state.log.filter((event) => event.turn === turn && event.kind === "damage" && event.move && (!target || event.target === target)).map((event) => event.damage ?? 0);
}

/** What one hit deals between two Pokémon of the tests: 100 against 100 at level 50, unless said otherwise. */
export function dmg(power: number, options: { attack?: number; defense?: number; bonus?: number; type?: string; weather?: Weather; level?: number; effectiveness?: number; critical?: boolean; stab?: boolean } = {}): number {
  const result = computeDamage({
    level: options.level ?? 50, attack: options.attack ?? 100, power, moveType: options.type ?? "Sans", defense: options.defense ?? 100,
    defenderTypes: ["Neutre"], attackerTypes: options.stab ? [options.type ?? "Sans"] : ["Neutre"], bonus: options.bonus, weather: options.weather,
    ...(options.effectiveness === undefined ? {} : { effectiveness: options.effectiveness }),
  });
  return options.critical ? result.critical : result.damage;
}
