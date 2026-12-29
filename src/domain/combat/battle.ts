/**
 * A fight, turn by turn (DOCUMENT_CODAGE.md, « Slice verticale 2 — Combat minimal »).
 *
 * The state of a fight is plain data (state.ts): it can be saved as it is, and it holds the seed of its dice and how
 * many rolls were made, so that a saved fight goes on with the rolls it would have had. `playTurn` (turn.ts) never
 * changes the state it is given: it returns the next one, with what happened added to its journal.
 */
import { createDice, type Dice } from "../dice";
import { attemptCapture, type Ball, type CaptureOutcome } from "../rules/capture";
import { stabMultiplier, weatherMultiplier } from "../rules/damage";
import { clampStage } from "../rules/stats";
import { typeMultiplierAgainst } from "../../data/typeEffectiveness";
import { effectOf } from "./moveEffect";
import {
  OUTCOME_TEXTS, copyOf, isActive, isDamaging, outcomeOf, remains, statusesOf,
  type BattleAction, type BattleState, type Combatant, type Side, type Stages,
} from "./state";
import { STRUGGLE, enterReserves, moveAt, prepared, refusalOf, release, type Tell } from "./turn";

export * from "./state";
export { conditionLabels, fieldLabels, sideLabels, stageLabels, weatherLabel } from "./summary";
export { STAGE_NAMES, STRUGGLE, STRUGGLE_MOVE, cannotLeave, moveAt, playTurn, refusalOf, rehearseTurn, sendIn, swapIn, swapRefusal } from "./turn";
export {
  BATTLE_ITEM_NAMES, TRANSFORMATION_LABELS, applyBattleItem, battleItemRefusal, hpOutOfFight, isBattleItem, megaBaseStats, megaEvolve, terastallize,
  transformRefusal, type MegaForm, type Transformation,
} from "./transform";

/** The power a move is taken to have when its own depends on the fight. */
const UNKNOWN_POWER = 60;

/**
 * The move the site proposes for a Pokémon, for the game master to accept or change: the one that should hurt the
 * most, against the opponent it would hurt the most, among those it may use. Nothing is rolled.
 */
export function suggestAction(state: BattleState, actorId: string): BattleAction | null {
  const actor = state.combatants.find((combatant) => combatant.id === actorId);
  if (!actor || !isActive(actor) || actor.moves.length === 0) return null;
  const targets = state.combatants.filter((combatant) => combatant.side !== actor.side && isActive(combatant));
  if (targets.length === 0) return null;
  const usable = actor.moves.map((move, index) => ({ move, index })).filter(({ index }) => !refusalOf(state, actor, index));
  // None of its moves is allowed: « Lutte ».
  if (usable.length === 0) return { kind: "move", actor: actor.id, move: STRUGGLE, target: targets[0].id };
  let best = { move: usable[0].index, target: targets[0].id, value: -1 };
  for (const { move, index } of usable) {
    const power = !isDamaging(move) ? 0 : move.power > 0 ? move.power : UNKNOWN_POWER;
    for (const target of targets) {
      const value = power * ((move.accuracy ?? 100) / 100)
        * stabMultiplier(move.type, actor.stabTypes ?? actor.types) * typeMultiplierAgainst(move.type, target.types) * weatherMultiplier(move.type, state.weather);
      if (value > best.value) best = { move: index, target: target.id, value };
    }
  }
  return { kind: "move", actor: actor.id, move: best.move, target: best.target };
}

/**
 * What a Pokémon has to do this turn, whatever is chosen for it: it rests after a move that asks for it, goes on with
 * the move it prepares or cannot stop (`target`: the Pokémon it was aimed at), or uses the one « Encore » holds it to.
 */
export function forcedAction(state: BattleState, actorId: string): { kind: "rest" } | { kind: "move"; move: number; target?: string } | null {
  const actor = state.combatants.find((combatant) => combatant.id === actorId);
  if (!actor || !isActive(actor)) return null;
  const c = actor.conditions ?? {};
  if (c.recharging) return { kind: "rest" };
  const forced = c.charging ?? c.locked;
  if (forced) return { kind: "move", move: forced.move, target: forced.target };
  return c.encore ? { kind: "move", move: c.encore.move } : null;
}

/** The Pokémon a move may be aimed at, the opponents first, and how many of them; none when nobody is to be chosen. */
export function targetChoices(state: BattleState, actorId: string, index: number): { among: Combatant[]; upTo: number } {
  const actor = state.combatants.find((combatant) => combatant.id === actorId);
  const move = actor && moveAt(actor, index);
  const none = { among: [], upTo: 0 };
  if (!actor || !move) return none;
  const actives = state.combatants.filter(isActive);
  const foes = actives.filter((other) => other.side !== actor.side);
  const allies = actives.filter((other) => other.side === actor.side && other !== actor);
  // The fight chooses for a move that sends damage back, and for « Malédiction » but for a Spectre Pokémon.
  if (effectOf(move.effects, "damage")?.rule === "return") return none;
  if (effectOf(move.effects, "curse") && !actor.types.includes("Spectre")) return none;
  switch (move.aim ?? "adversaire") {
    case "adversaire": return { among: foes, upTo: move.upTo ?? 1 };
    case "allié": return { among: allies, upTo: 1 };
    case "au choix": return { among: [...foes, ...allies], upTo: move.upTo ?? 1 };
    default: return none;
  }
}

export interface BallThrow {
  ball: Ball;
  /** What is added after rounding: a title, a Baie Nanab… */
  bonus?: number;
  /** 0: the Capstick did not take control of the Pokémon; 1 to 4: it did, and was upgraded that far. */
  capstickLevel?: number;
  /** The upgrades of the Capstick of the trainer, for legendary Pokémon. */
  trainerCapstickLevel?: number;
  /** Legendary or Mythical Pokémon, Paradox Pokémon, Ultra Beast. */
  restricted?: boolean;
  wantsToJoin?: boolean;
}

/**
 * A Ball thrown at a wild Pokémon of the fight (DOCUMENT_CODAGE.md, « Slice verticale 1 »): the fight rolls the d100
 * and writes the result in its journal, failed captures included. It is not a turn: after a failure, the game
 * master decides whether the wild Pokémon stays, attacks or flees.
 */
export function throwBall(previous: BattleState, targetId: string, options: BallThrow, dice?: Dice): { state: BattleState; result: CaptureOutcome } {
  if (previous.outcome) throw new Error("Ce combat est terminé.");
  const state = prepared(previous);
  const target = state.combatants.find((combatant) => combatant.id === targetId);
  if (!target) throw new Error(`Cible inconnue dans ce combat : ${targetId}.`);
  // A Pokémon is caught once: a second Ball cannot make another one of it.
  if (target.captured) throw new Error(`${target.name} est déjà capturé.`);
  if (target.fled) throw new Error(`${target.name} a quitté le combat.`);
  // Nothing is aimed at a Pokémon in the air, under the ground or under water (DOCUMENT_CODAGE.md, section 6).
  if (target.conditions.charging?.hidden) throw new Error(`${target.name} est hors d'atteinte : impossible de lui lancer une Ball.`);
  const rolled = dice ?? createDice(state.seed, state.drawn);
  const decided = target.hp <= 0 || options.wantsToJoin
    || (options.restricted && attemptCapture({ roll: 1, ball: options.ball, hp: target.hp, maxHp: target.stats.hp, level: target.level, restricted: true, trainerCapstickLevel: options.trainerCapstickLevel }).outcome === "impossible");
  const result = attemptCapture({
    // No die is rolled when the answer does not depend on it.
    roll: decided ? 1 : rolled.d100("Capture"),
    ball: options.ball,
    hp: target.hp,
    maxHp: target.stats.hp,
    level: target.level,
    statuses: statusesOf(target),
    types: target.types,
    attacked: state.attacked,
    turns: state.turn,
    bonus: options.bonus,
    capstickLevel: options.capstickLevel,
    trainerCapstickLevel: options.trainerCapstickLevel,
    restricted: options.restricted,
    wantsToJoin: options.wantsToJoin,
  });
  const turn = state.turn + 1;
  const tell: Tell = (kind, text, details = {}) => { state.log.push({ turn, kind, text, ...details, rolls: details.rolls ?? [] }); };
  const score = result.score === null ? "" : ` (résultat ${result.score}, il faut 90)`;
  if (result.outcome === "impossible") tell("capture", `${options.ball} sur ${target.name} : ${result.reason}`, { target: target.id });
  else if (result.outcome === "failed") tell("capture", `${options.ball} sur ${target.name} : raté${score}.`, { target: target.id, rolls: [...rolled.rolls] });
  else {
    target.captured = true;
    tell("capture", `${options.ball} sur ${target.name} : capturé${score} !${result.reason ? ` ${result.reason}` : ""}`, { target: target.id, rolls: [...rolled.rolls] });
    enterReserves(state, tell, turn);
    state.outcome = outcomeOf(state);
    if (state.outcome) tell("outcome", OUTCOME_TEXTS[state.outcome], { target: target.id });
  }
  if (!dice) state.drawn = rolled.drawn;
  return { state, result };
}

/**
 * Who beat a Pokémon: the owner of the last one of the other side that hurt it, or gave it a status (a poisoned Pokémon
 * may fall on its own); none when nobody did (HP changed by the game master).
 */
export function victorOf(state: BattleState, id: string): string | undefined {
  const target = state.combatants.find((combatant) => combatant.id === id);
  for (const event of [...state.log].reverse()) {
    if (event.target !== id || !event.actor || (event.kind !== "damage" && event.kind !== "status")) continue;
    const actor = state.combatants.find((combatant) => combatant.id === event.actor);
    if (actor?.owner && actor.side !== target?.side) return actor.owner;
  }
  return undefined;
}

/**
 * A Pokémon caught by a Ball the fight did not throw itself: those of an encounter of the table, thrown from the bags of
 * the characters (29/12/2026). `text` tells who caught it.
 */
export function markCaptured(previous: BattleState, id: string, text: string): BattleState {
  if (previous.outcome) throw new Error("Ce combat est terminé.");
  const state = prepared(previous);
  const target = state.combatants.find((combatant) => combatant.id === id);
  if (!target) throw new Error(`Pokémon inconnu dans ce combat : ${id}.`);
  const turn = state.turn + 1;
  const tell: Tell = (kind, line, details = {}) => { state.log.push({ turn, kind, text: line, ...details, rolls: details.rolls ?? [] }); };
  target.captured = true;
  tell("capture", text, { target: id });
  enterReserves(state, tell, turn);
  state.outcome = outcomeOf(state);
  if (state.outcome) tell("outcome", OUTCOME_TEXTS[state.outcome], { target: id });
  return state;
}

/** How a fight against a trainer ends once it is given up: nobody fled. */
const GIVEN_UP = "Le combat s'arrête sur un abandon.";

/**
 * A side gives up the fight (a duel: the challenger abandons it), between two turns, with or without a Pokémon on the
 * field: all its Pokémon still able to fight leave it, whatever holds them. `owner`: only those of that trainer, where
 * several share the side; the others fight on. `flees`: from a wild Pokémon, a flight.
 */
export function abandon(previous: BattleState, side: Side, text: string, { owner, flees = false }: { owner?: string; flees?: boolean } = {}): BattleState {
  if (previous.outcome) throw new Error("Ce combat est terminé.");
  const state = prepared(previous);
  const turn = state.turn + 1;
  for (const combatant of state.combatants) {
    if (combatant.side !== side || !remains(combatant) || (owner !== undefined && combatant.owner !== owner)) continue;
    combatant.fled = true;
    // Those who fight on are no longer held by the one that left.
    release(state, combatant);
  }
  state.log.push({ turn, kind: "flee", text, rolls: [] });
  state.outcome = outcomeOf(state);
  if (state.outcome) state.log.push({ turn, kind: "outcome", text: state.outcome === "fuite" && !flees ? GIVEN_UP : OUTCOME_TEXTS[state.outcome], rolls: [] });
  return state;
}

/** Changes a Pokémon of the fight by hand: the game master sets its HP, its statuses, its stages or its bonus. */
export function withCombatant(state: BattleState, combatantId: string, change: (combatant: Combatant) => void): BattleState {
  const next = copyOf(state);
  const combatant = next.combatants.find((item) => item.id === combatantId);
  if (!combatant) throw new Error(`Pokémon inconnu dans ce combat : ${combatantId}.`);
  change(combatant);
  combatant.hp = Math.max(0, Math.min(combatant.stats.hp, Math.floor(combatant.hp)));
  return next;
}

/** Changes a stage of a Pokémon, between −6 and +6: the game master applies the effect of a move by hand. */
export function withStage(state: BattleState, combatantId: string, stat: keyof Stages, change: number): BattleState {
  const next = copyOf(state);
  const combatant = next.combatants.find((item) => item.id === combatantId);
  if (!combatant) throw new Error(`Pokémon inconnu dans ce combat : ${combatantId}.`);
  combatant.stages[stat] = clampStage(combatant.stages[stat] + change);
  return next;
}
