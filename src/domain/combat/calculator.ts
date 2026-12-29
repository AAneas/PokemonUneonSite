/**
 * The damage calculator of the game master (DOCUMENT_CODAGE.md, section 6; questionnaire 162, 28/12/2026): what a move
 * of a Pokémon would deal to another one, from the least to the most. Nothing is worked out here: the turn of the fight
 * itself is rehearsed (`rehearseTurn`, turn.ts) with dice that give what is asked of them for each thing they are
 * rolled for, so that the calculator always follows the rules of the fight, whatever becomes of them.
 *
 * What the dice are asked: the move always hits (the calculator tells damage, not accuracy) and its user always acts,
 * as far as dice decide it (paralysis, thaw, confusion, love); then every way the rest may fall — a critical hit or
 * none, the fewest hits or the most, the secondary effects happening or not, and each face of the die a move rolls for
 * itself (« Ampleur », « Cadeau »). Its chance to hit is told apart (`hitChance`): the results of the d100 of accuracy
 * the fight counts as a hit, with the stages, the weather and whatever else it looks at.
 */
import type { Dice, DiceRoll } from "../dice";
import type { Weather } from "../rules/damage";
import { clampStage } from "../rules/stats";
import { createBattle, rehearseTurn, type BattleEvent, type BattleEventKind, type BattleState, type CombatantInput, type Season, type Side, type Stages } from "./battle";

/** One Pokémon of the calculation: what a fight needs of it, and the stages it would have then. */
export interface DamageSide extends Omit<CombatantInput, "id" | "side" | "waiting"> {
  stages?: Partial<Stages>;
}

export interface DamageQuestion {
  attacker: DamageSide;
  target: DamageSide;
  /** The place of the move among those of the attacker; the first one when left out. */
  move?: number;
  weather?: Weather;
  night?: boolean;
  season?: Season;
}

/** From the least to the most. */
export interface Span {
  min: number;
  max: number;
}

export interface DamageEstimate {
  /** What one use deals without a critical hit, every hit landing; null when it never deals damage so. */
  usual: Span | null;
  /** What it deals when every hit is a critical one; null for damage a critical hit does not change. */
  critical: Span | null;
  /** How many hits one use makes; null when it deals nothing. */
  hits: Span | null;
  /** The multiplier of the types (0, 0.25, 0.5, 1, 2 or 4); null when the types had no say. */
  effectiveness: number | null;
  /** Some results of its dice make the move deal nothing (« Cadeau », which may give HP back). */
  mayDealNothing: boolean;
  /** What the journal of the fight says when the move deals nothing: why. */
  told: string[];
  /** The chance of the move to hit, from 0 to 100; null when it always hits: no die is rolled for it. */
  hitChance: number | null;
  /** The HP the target has then, and its maximum HP. */
  targetHp: number;
  targetMaxHp: number;
}

const ATTACKER = "attaquant";
const TARGET = "cible";
/** A move that is prepared, or that lands turns later, hits within that many more turns (« Prescience »: two). */
const MORE_TURNS = 4;
/** No die a move rolls for itself has more faces (a d100). */
const MOST_FACES = 100;
const CRITICAL_ROLL = "Critique";
const ACCURACY_ROLL = "Précision";
const HITS_ROLL = "Nombre de coups";
const PARALYSIS_ROLL = "Paralysie";
const EFFECT_ROLL = "Effet";
/** What the journal says of a move that deals nothing, among all it says of the turn. */
const REASONS: ReadonlySet<BattleEventKind> = new Set<BattleEventKind>(["fail", "no-effect", "skip", "miss", "heal"]);
const MOST_REASONS = 3;

/** How the dice fall in one rehearsal. */
interface Fall {
  critical: boolean;
  /** The most hits the move may make; the fewest otherwise. */
  mostHits: boolean;
  /** The secondary effects happen. */
  effects: boolean;
  /** The face of the die the move rolls for itself. */
  face: number;
  /** The result of the d100 of accuracy; 1 when left out: the move hits. */
  accuracy?: number;
}

/** Dice that give, for each thing they are rolled for, what this rehearsal asks. */
function diceFor(fall: Fall, moveName: string): Dice {
  const rolls: DiceRoll[] = [];
  const roll = (sides: number, label = `d${sides}`) => {
    let value = 1;
    if (label === CRITICAL_ROLL) value = fall.critical ? sides : 1;
    else if (label === HITS_ROLL) value = fall.mostHits ? sides : 1;
    else if (label === ACCURACY_ROLL) value = Math.min(sides, fall.accuracy ?? 1);
    else if (label === moveName) value = Math.min(sides, fall.face);
    // The highest result: a paralysed Pokémon acts. With 1, the others: the move hits, a frozen Pokémon thaws, a
    // confused one does not hurt itself (it bets on odd), a Pokémon in love attacks.
    else if (label === PARALYSIS_ROLL) value = sides;
    else if (label.startsWith(EFFECT_ROLL)) value = fall.effects ? 1 : sides;
    rolls.push({ label, sides, value });
    return value;
  };
  return {
    seed: "calculateur",
    get drawn() { return rolls.length; },
    rolls,
    roll,
    d20: (label) => roll(20, label ?? "d20"),
    d100: (label) => roll(100, label ?? "d100"),
    d1000: (label) => roll(1000, label ?? "d1000"),
    range: (min, max, label) => min - 1 + roll(max - min + 1, label ?? `${min} à ${max}`),
  };
}

interface Rehearsal {
  /** Each hit the move landed on the target. */
  hits: BattleEvent[];
  events: BattleEvent[];
  rolls: readonly DiceRoll[];
}

const hitsOf = (state: BattleState) => state.log.filter((event) => event.kind === "damage" && event.actor === ATTACKER && event.target === TARGET && event.move !== undefined);

function rehearse(start: BattleState, move: number, moveName: string, fall: Fall): Rehearsal {
  const dice = diceFor(fall, moveName);
  let state = rehearseTurn(start, [{ kind: "move", actor: ATTACKER, move, target: TARGET }], dice);
  // A move that is prepared (« Lance-Soleil ») or that lands later (« Prescience »): the turns until it hits.
  for (let turn = 0; turn < MORE_TURNS && !state.outcome && hitsOf(state).length === 0; turn += 1) {
    const attacker = state.combatants.find((combatant) => combatant.id === ATTACKER);
    if (!attacker?.conditions.charging && !state.future?.length) break;
    state = rehearseTurn(state, [], dice);
  }
  return { hits: hitsOf(state), events: state.log, rolls: dice.rolls };
}

/** The highest result of the d100 of accuracy that still hits, as the fight decides it; null when it rolls none. */
function hitChanceOf(start: BattleState, move: number, moveName: string): number | null {
  const missed = (accuracy: number) => {
    const run = rehearse(start, move, moveName, { critical: false, mostHits: false, effects: false, face: 1, accuracy });
    return { rolled: run.rolls.some((roll) => roll.label === ACCURACY_ROLL), missed: run.events.some((event) => event.kind === "miss" && event.actor === ATTACKER) };
  };
  if (!missed(1).rolled) return null;
  if (missed(1).missed) return 0;
  // Halving: every result up to the threshold hits, every one above it misses.
  let [hits, misses] = [1, 101];
  while (misses - hits > 1) {
    const middle = Math.floor((hits + misses) / 2);
    if (missed(middle).missed) misses = middle;
    else hits = middle;
  }
  return hits;
}

const total = (run: Rehearsal) => run.hits.reduce((sum, hit) => sum + (hit.damage ?? 0), 0);
const allCritical = (run: Rehearsal) => run.hits.every((hit) => hit.critical);
const spanOf = (values: number[]): Span | null => (values.length === 0 ? null : { min: Math.min(...values), max: Math.max(...values) });

function inputOf(one: DamageSide, id: string, side: Side): CombatantInput {
  const { stages: _stages, ...input } = one;
  return { ...input, id, side };
}

/**
 * What one use of a move of the attacker would deal to the target: its damage from the least to the most, without and
 * with a critical hit, as the fight itself would play it.
 */
export function estimateDamage(question: DamageQuestion): DamageEstimate {
  const index = question.move ?? 0;
  const move = question.attacker.moves[index];
  if (!move) throw new Error("L'attaquant ne connaît pas cette capacité.");
  const start = createBattle({
    combatants: [inputOf(question.attacker, ATTACKER, "joueurs"), inputOf(question.target, TARGET, "adversaires")],
    weather: question.weather, night: question.night, season: question.season, seed: "calculateur",
  });
  const [attacker, target] = start.combatants;
  for (const [combatant, stages] of [[attacker, question.attacker.stages], [target, question.target.stages]] as const) {
    for (const name of Object.keys(stages ?? {}) as Array<keyof Stages>) combatant.stages[name] = clampStage(stages?.[name] ?? 0);
  }

  // Which dice the move rolls at all: with everything at its lowest, then at its highest.
  const seen = [
    rehearse(start, index, move.name, { critical: false, mostHits: false, effects: true, face: 1 }),
    rehearse(start, index, move.name, { critical: true, mostHits: true, effects: false, face: MOST_FACES }),
  ].flatMap((run) => run.rolls);
  const rolls = (test: (roll: DiceRoll) => boolean) => seen.some(test);
  const criticals = rolls((roll) => roll.label === CRITICAL_ROLL) ? [false, true] : [false];
  const counts = rolls((roll) => roll.label === HITS_ROLL) ? [false, true] : [false];
  const effects = rolls((roll) => roll.label.startsWith(EFFECT_ROLL)) ? [true, false] : [true];
  const faces = Math.min(MOST_FACES, Math.max(1, ...seen.filter((roll) => roll.label === move.name).map((roll) => roll.sides)));

  const runs: Rehearsal[] = [];
  for (const critical of criticals) {
    for (const mostHits of counts) {
      for (const happen of effects) {
        for (let face = 1; face <= faces; face += 1) runs.push(rehearse(start, index, move.name, { critical, mostHits, effects: happen, face }));
      }
    }
  }

  const dealing = runs.filter((run) => run.hits.length > 0);
  const idle = runs.find((run) => run.hits.length === 0);
  const refused = idle?.events.find((event) => event.effectiveness === 0);
  return {
    usual: spanOf(dealing.filter((run) => !allCritical(run)).map(total)),
    critical: spanOf(dealing.filter(allCritical).map(total)),
    hits: spanOf(dealing.map((run) => run.hits.length)),
    effectiveness: dealing[0]?.hits[0].effectiveness ?? (refused ? 0 : null),
    mayDealNothing: dealing.length > 0 && Boolean(idle),
    told: idle ? [...new Set(idle.events.filter((event) => REASONS.has(event.kind)).map((event) => event.text))].slice(0, MOST_REASONS) : [],
    hitChance: hitChanceOf(start, index, move.name),
    targetHp: target.hp,
    targetMaxHp: target.stats.hp,
  };
}
