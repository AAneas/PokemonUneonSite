/**
 * A fight, turn by turn (DOCUMENT_CODAGE.md, « Slice verticale 2 — Combat minimal »).
 *
 * The state of a fight is plain data: it can be saved as it is, and it holds the seed of its dice and how many rolls
 * were made, so that a saved fight goes on with the rolls it would have had. `playTurn` never changes the state it is
 * given: it returns the next one, with what happened added to its journal.
 */
import { createDice, randomSeed, type Dice, type DiceRoll } from "../dice";
import { rollCritical, rollEffect, rollHit, rollHitCount } from "../rules/accuracy";
import { attemptCapture, type Ball, type CaptureOutcome } from "../rules/capture";
import { BURN_ATTACK, computeDamage, effectivenessText, weatherMultiplier, stabMultiplier, type Weather } from "../rules/damage";
import {
  CONFUSION_MAX_TURNS, FREEZE_MAX_TURNS, PARALYSIS_CHANCE, THAW_CHANCE, confusionDamage, isMajorStatus, paralysedSpeed,
  parityOf, rollSleepTurns, statusDamage, weatherDamage, type MajorStatus, type Parity, type StatusName, type VolatileStatus,
} from "../rules/status";
import { clampStage, stageMultiplier, statsAtLevel, type Stats } from "../rules/stats";
import { turnOrder } from "../rules/turnOrder";
import { typeMultiplierAgainst } from "../../data/typeEffectiveness";

export type MoveCategory = "Physique" | "Spéciale" | "Statut";

export interface Move {
  name: string;
  type: string;
  category: MoveCategory;
  /** Power of each hit; 0 for a move that deals no damage. */
  power: number;
  /** null: the move always hits (written "-" in the workbook). */
  accuracy: number | null;
  /** Hits in one use: a number, or a range the dice choose in (2 to 5: as in the games, see rollHitCount). One when left out. */
  hits?: number | { min: number; max: number };
  /** The power of each hit when they differ ("20+40+60"): as many hits as powers. */
  powers?: number[];
  /** Moves of a higher priority are played first, whatever the Speed. 0 when left out. */
  priority?: number;
  /** A status the move may give to its target, with its chances out of 100. */
  inflicts?: { status: StatusName; chance: number };
  /** What the workbook says the move does: the game master applies it by hand. */
  effect?: string;
}

/** A Pokémon knows four moves at most in a fight. */
export const MAX_MOVES = 4;

export type Side = "joueurs" | "adversaires";
export type HeldItem = "Loupe" | "Griffe Rasoir";

export interface Stages {
  attack: number;
  defense: number;
  specialAttack: number;
  specialDefense: number;
  speed: number;
  accuracy: number;
  evasion: number;
}

export interface Combatant {
  id: string;
  name: string;
  side: Side;
  level: number;
  types: string[];
  /** Its statistics at its level; `stats.hp` is its maximum HP. */
  stats: Stats;
  hp: number;
  moves: Move[];
  /**
   * `turns`: for Sommeil, the turns it still sleeps; for Gel, the turns it already lost; for Poison grave, the ends
   * of turn it already suffered from it.
   */
  status: { name: MajorStatus; turns: number } | null;
  /** For each one, the turns the Pokémon already spent with it. */
  volatile: Partial<Record<VolatileStatus, number>>;
  stages: Stages;
  item: HeldItem | null;
  /** The multiplier of its damage typed in by the game master (held item, ability, Épice bonus…). */
  bonus: number;
  fled: boolean;
  /** Caught in this fight: it left it for the team, the PC or a closed Ball. */
  captured: boolean;
  /**
   * In reserve, for a side whose Pokémon fight one after the other (demand of 27/12/2026): it enters at the end of the
   * turn when none of its side is left in the fight.
   */
  waiting?: boolean;
}

export type BattleOutcome = "victoire" | "défaite" | "fuite" | "capture";

export type BattleEventKind =
  | "move" | "miss" | "damage" | "no-effect" | "status" | "status-end" | "status-damage" | "weather-damage"
  | "skip" | "faint" | "flee" | "effect" | "capture" | "enter" | "outcome";

export interface BattleEvent {
  turn: number;
  kind: BattleEventKind;
  /** What happened, as the journal of the fight shows it. */
  text: string;
  actor?: string;
  target?: string;
  move?: string;
  damage?: number;
  critical?: boolean;
  effectiveness?: number;
  status?: StatusName;
  /** The dice rolled for it: the game master reads them. */
  rolls: DiceRoll[];
}

export interface BattleState {
  seed: string;
  /** Rolls made with the seed so far. */
  drawn: number;
  /** Turns played. */
  turn: number;
  weather: Weather;
  combatants: Combatant[];
  /** Somebody attacked: a Rapide Ball lost its bonus. */
  attacked: boolean;
  outcome: BattleOutcome | null;
  log: BattleEvent[];
}

export type BattleAction =
  /** `hits`: the number of hits when the game master decides it; `bet`: what a confused Pokémon bets on. */
  | { kind: "move"; actor: string; move: number; target: string; hits?: number; bet?: Parity }
  /** The game master accepted that this Pokémon leaves the fight. */
  | { kind: "flee"; actor: string };

export interface CombatantInput {
  id: string;
  name: string;
  side: Side;
  level: number;
  types: readonly string[];
  /** Its base statistics, as in the Pokédex; or `stats`, its statistics at its level. */
  baseStats?: readonly number[];
  stats?: Stats;
  /** Its HP at the start; its maximum when left out. */
  hp?: number;
  moves: readonly Move[];
  status?: StatusName[];
  item?: HeldItem | null;
  bonus?: number;
  /** In reserve: it enters when none of its side is left in the fight. */
  waiting?: boolean;
}

const NO_STAGES: Stages = { attack: 0, defense: 0, specialAttack: 0, specialDefense: 0, speed: 0, accuracy: 0, evasion: 0 };

export function createCombatant(input: CombatantInput): Combatant {
  if (input.moves.length > MAX_MOVES) throw new Error(`${input.name} : ${MAX_MOVES} capacités au maximum.`);
  const stats = input.stats ?? (input.baseStats ? statsAtLevel(input.baseStats, input.level) : null);
  if (!stats) throw new Error(`${input.name} : statistiques manquantes.`);
  const combatant: Combatant = {
    id: input.id,
    name: input.name,
    side: input.side,
    level: input.level,
    types: [...input.types],
    stats: { ...stats },
    hp: Math.max(0, Math.min(stats.hp, input.hp ?? stats.hp)),
    moves: input.moves.map((move) => ({ ...move })),
    status: null,
    volatile: {},
    stages: { ...NO_STAGES },
    item: input.item ?? null,
    bonus: input.bonus ?? 1,
    fled: false,
    captured: false,
    ...(input.waiting ? { waiting: true } : {}),
  };
  for (const status of input.status ?? []) {
    // A fight that starts with a sleeping Pokémon: the game master sets the turns afterwards if needed.
    if (isMajorStatus(status)) combatant.status ??= { name: status, turns: status === "Sommeil" ? 2 : 0 };
    else combatant.volatile[status] = 0;
  }
  return combatant;
}

export function createBattle(options: { combatants: readonly CombatantInput[]; weather?: Weather; seed?: string }): BattleState {
  const ids = new Set(options.combatants.map((combatant) => combatant.id));
  if (ids.size !== options.combatants.length) throw new Error("Deux Pokémon du combat ont le même identifiant.");
  return {
    seed: options.seed ?? randomSeed(),
    drawn: 0,
    turn: 0,
    weather: options.weather ?? "Rien",
    combatants: options.combatants.map(createCombatant),
    attacked: false,
    outcome: null,
    log: [],
  };
}

export function isActive(combatant: Combatant): boolean {
  return combatant.hp > 0 && !combatant.fled && !combatant.captured && !combatant.waiting;
}

/** In the fight, or in reserve and able to enter it. */
function remains(combatant: Combatant): boolean {
  return combatant.hp > 0 && !combatant.fled && !combatant.captured;
}

/** For each side with nobody left in the fight, the first Pokémon in reserve enters it. Gives the ones that entered. */
function bringIn(state: BattleState): Combatant[] {
  const entered: Combatant[] = [];
  for (const side of ["joueurs", "adversaires"] as const) {
    const of = state.combatants.filter((combatant) => combatant.side === side);
    if (of.some(isActive)) continue;
    const next = of.find((combatant) => combatant.waiting && remains(combatant));
    if (!next) continue;
    delete next.waiting;
    entered.push(next);
  }
  return entered;
}

/** The statuses of a Pokémon, the one it keeps after the fight first. */
export function statusesOf(combatant: Combatant): StatusName[] {
  return [...(combatant.status ? [combatant.status.name] : []), ...(Object.keys(combatant.volatile) as VolatileStatus[])];
}

/** The Speed that decides who plays first: stages, then half for a paralysed Pokémon. */
export function effectiveSpeed(combatant: Combatant): number {
  const speed = Math.floor(combatant.stats.speed * stageMultiplier(combatant.stages.speed));
  return combatant.status?.name === "Paralysie" ? paralysedSpeed(speed) : speed;
}

/** The fight is over when a side has nobody left: fainted or gone. */
export function outcomeOf(state: BattleState): BattleOutcome | null {
  const side = (name: Side) => state.combatants.filter((combatant) => combatant.side === name);
  // The Pokémon in reserve still count: the fight goes on with them.
  if (!side("joueurs").some(remains)) return side("joueurs").some((combatant) => combatant.fled) ? "fuite" : "défaite";
  if (!side("adversaires").some(remains)) {
    if (side("adversaires").some((combatant) => combatant.captured)) return "capture";
    return side("adversaires").some((combatant) => combatant.hp <= 0) ? "victoire" : "fuite";
  }
  return null;
}

const OUTCOME_TEXTS: Record<BattleOutcome, string> = {
  victoire: "Victoire !",
  défaite: "Défaite…",
  fuite: "Le combat s'arrête sur une fuite.",
  capture: "Le combat s'arrête sur une capture.",
};

const STATUS_TEXTS: Record<StatusName, string> = {
  Brûlure: "est brûlé",
  Gel: "est gelé",
  Paralysie: "est paralysé",
  Poison: "est empoisonné",
  "Poison grave": "est gravement empoisonné",
  Sommeil: "s'endort",
  Confusion: "est confus",
  Amour: "est amoureux",
  Malédiction: "est maudit",
};

/**
 * Plays one turn: the Pokémon that flee leave first, then the moves are played by priority and Speed, then statuses
 * and weather take their toll. `dice`: other dice than those of the fight (results rolled on the table, or a test).
 */
export function playTurn(previous: BattleState, actions: readonly BattleAction[], dice?: Dice): BattleState {
  if (previous.outcome) throw new Error("Ce combat est terminé.");
  const state = JSON.parse(JSON.stringify(previous)) as BattleState;
  const rolled = dice ?? createDice(state.seed, state.drawn);
  const turn = state.turn + 1;
  const find = (id: string) => state.combatants.find((combatant) => combatant.id === id);
  // Each event takes the rolls made since the one before.
  let told = rolled.rolls.length;
  const tell = (kind: BattleEventKind, text: string, details: Partial<BattleEvent> = {}) => {
    state.log.push({ turn, kind, text, ...details, rolls: rolled.rolls.slice(told) });
    told = rolled.rolls.length;
  };
  const finish = () => {
    for (const entered of bringIn(state)) tell("enter", `${entered.name} entre en combat.`, { actor: entered.id });
    state.outcome = outcomeOf(state);
    if (state.outcome) tell("outcome", OUTCOME_TEXTS[state.outcome]);
    state.turn = turn;
    // Results rolled on the table do not move the dice of the fight forward.
    if (!dice) state.drawn = rolled.drawn;
    return state;
  };

  const seen = new Set<string>();
  for (const action of actions) {
    const actor = find(action.actor);
    if (!actor) throw new Error(`Pokémon inconnu dans ce combat : ${action.actor}.`);
    if (seen.has(action.actor)) throw new Error(`${actor.name} ne peut faire qu'une action par tour.`);
    seen.add(action.actor);
    if (action.kind === "move") {
      if (!actor.moves[action.move]) throw new Error(`${actor.name} ne connaît pas cette capacité.`);
      if (!find(action.target)) throw new Error(`Cible inconnue dans ce combat : ${action.target}.`);
    }
  }

  // Leaving comes before any attack: a Pokémon that flees keeps the HP it had.
  for (const action of actions) {
    const actor = find(action.actor)!;
    if (action.kind !== "flee" || !isActive(actor)) continue;
    actor.fled = true;
    tell("flee", `${actor.name} prend la fuite.`, { actor: actor.id });
    // Its side leaves with it: the Pokémon in reserve do not enter.
    for (const other of state.combatants) if (other.side === actor.side && other.waiting && remains(other)) other.fled = true;
  }
  if (outcomeOf(state)) return finish();

  const faint = (combatant: Combatant) => {
    if (combatant.hp > 0) return;
    combatant.hp = 0;
    tell("faint", `${combatant.name} est K.O.`, { target: combatant.id });
  };

  const giveStatus = (target: Combatant, status: StatusName) => {
    // A Pokémon keeps the status it has: a second one does not replace it.
    const already = isMajorStatus(status) ? target.status?.name : target.volatile[status] !== undefined ? status : undefined;
    if (already) {
      tell("no-effect", `${target.name} a déjà un statut (${already}) : ${status} n'a pas d'effet.`, { target: target.id, status });
      return;
    }
    if (isMajorStatus(status)) target.status = { name: status, turns: status === "Sommeil" ? rollSleepTurns(rolled) : 0 };
    else target.volatile[status] = 0;
    tell("status", `${target.name} ${STATUS_TEXTS[status]}.`, { target: target.id, status });
  };

  /** What keeps a Pokémon from playing this turn; true when it can play. */
  const canAct = (actor: Combatant, bet: Parity): boolean => {
    if (actor.status?.name === "Sommeil") {
      if (actor.status.turns > 0) {
        actor.status.turns -= 1;
        tell("skip", `${actor.name} dort.`, { actor: actor.id, status: "Sommeil" });
        return false;
      }
      actor.status = null;
      tell("status-end", `${actor.name} se réveille.`, { actor: actor.id, status: "Sommeil" });
    }
    if (actor.status?.name === "Gel") {
      const thaws = actor.status.turns >= FREEZE_MAX_TURNS || rolled.d100("Dégel") <= THAW_CHANCE;
      if (!thaws) {
        actor.status.turns += 1;
        tell("skip", `${actor.name} est gelé : il ne peut pas agir.`, { actor: actor.id, status: "Gel" });
        return false;
      }
      actor.status = null;
      tell("status-end", `${actor.name} dégèle.`, { actor: actor.id, status: "Gel" });
    }
    if (actor.status?.name === "Paralysie" && rolled.d100("Paralysie") <= PARALYSIS_CHANCE) {
      tell("skip", `${actor.name} est paralysé : il ne peut pas agir.`, { actor: actor.id, status: "Paralysie" });
      return false;
    }
    if (actor.volatile.Amour !== undefined) {
      actor.volatile.Amour += 1;
      if (parityOf(rolled.d100("Amour")) === "pair") {
        tell("skip", `${actor.name} est amoureux : il n'attaque pas.`, { actor: actor.id, status: "Amour" });
        return false;
      }
    }
    if (actor.volatile.Confusion !== undefined) {
      if (actor.volatile.Confusion >= CONFUSION_MAX_TURNS) {
        delete actor.volatile.Confusion;
        tell("status-end", `${actor.name} n'est plus confus.`, { actor: actor.id, status: "Confusion" });
      } else {
        actor.volatile.Confusion += 1;
        if (parityOf(rolled.d100("Confusion")) !== bet) {
          const damage = Math.min(actor.hp, confusionDamage(actor.stats.hp));
          actor.hp -= damage;
          tell("skip", `${actor.name} est confus : il se blesse (${damage} PV).`, { actor: actor.id, status: "Confusion", damage });
          faint(actor);
          return false;
        }
      }
    }
    return true;
  };

  const useMove = (actor: Combatant, target: Combatant, move: Move, hitsAsked?: number) => {
    tell("move", `${actor.name} utilise ${move.name} sur ${target.name}.`, { actor: actor.id, target: target.id, move: move.name });
    const modifiers = { loupe: actor.item === "Loupe", accuracyStage: actor.stages.accuracy, evasionStage: target.stages.evasion };
    const damaging = move.category !== "Statut" && move.power > 0;
    let landed = false;

    if (!damaging) {
      // A status move: the accuracy roll, then its effect, without any damage.
      if (!rollHit(rolled, move.accuracy, modifiers).hit) {
        tell("miss", `${actor.name} rate sa capacité.`, { actor: actor.id, target: target.id, move: move.name });
        return;
      }
      landed = true;
      if (move.inflicts && rollEffect(rolled, move.inflicts.chance, `Effet : ${move.inflicts.status}`).happens) giveStatus(target, move.inflicts.status);
    } else {
      state.attacked = true;
      const hits = hitsAsked ?? move.powers?.length
        ?? (typeof move.hits === "number" ? move.hits : move.hits ? rollHitCount(rolled, move.hits) : 1);
      const physical = move.category === "Physique";
      for (let hit = 1; hit <= hits && target.hp > 0; hit += 1) {
        const label = hits > 1 ? ` (coup ${hit} sur ${hits})` : "";
        // Accuracy, critical hit and effect are rolled for each hit.
        if (!rollHit(rolled, move.accuracy, modifiers).hit) {
          tell("miss", `${actor.name} rate son attaque${label}.`, { actor: actor.id, target: target.id, move: move.name });
          continue;
        }
        const attackStat = physical ? actor.stats.attack * stageMultiplier(actor.stages.attack) : actor.stats.specialAttack * stageMultiplier(actor.stages.specialAttack);
        const defenseStat = physical ? target.stats.defense * stageMultiplier(target.stages.defense) : target.stats.specialDefense * stageMultiplier(target.stages.specialDefense);
        const result = computeDamage({
          level: actor.level,
          // ASSUMPTION: the Attack of a burnt Pokémon is rounded down.
          attack: Math.floor(attackStat * (actor.status?.name === "Brûlure" ? BURN_ATTACK : 1)),
          power: move.powers?.[hit - 1] ?? move.power,
          moveType: move.type,
          defense: Math.floor(defenseStat),
          defenderTypes: target.types,
          attackerTypes: actor.types,
          bonus: actor.bonus,
          weather: state.weather,
        });
        if (result.effectiveness === 0) {
          tell("no-effect", `Ça n'a aucun effet sur ${target.name}.`, { actor: actor.id, target: target.id, move: move.name, effectiveness: 0, damage: 0 });
          break;
        }
        landed = true;
        const { critical } = rollCritical(rolled, { griffeRasoir: actor.item === "Griffe Rasoir" });
        const damage = Math.min(target.hp, critical ? result.critical : result.damage);
        target.hp -= damage;
        const remarks = [critical ? "Coup critique !" : "", effectivenessText(result.effectiveness)].filter(Boolean).join(" ");
        tell("damage", `${target.name} perd ${damage} PV${label}.${remarks ? ` ${remarks}` : ""}`, {
          actor: actor.id, target: target.id, move: move.name, damage, critical, effectiveness: result.effectiveness,
        });
        if (target.status?.name === "Gel" && move.type === "Feu" && target.hp > 0) {
          target.status = null;
          tell("status-end", `${target.name} dégèle.`, { target: target.id, status: "Gel" });
        }
        if (move.inflicts && target.hp > 0 && rollEffect(rolled, move.inflicts.chance, `Effet : ${move.inflicts.status}`).happens) {
          giveStatus(target, move.inflicts.status);
        }
      }
      faint(target);
    }
    if (landed && move.effect) {
      tell("effect", `Effet à appliquer par le meneur : ${move.effect}`, { actor: actor.id, target: target.id, move: move.name });
    } else if (told < rolled.rolls.length) {
      // Dice that changed nothing (an effect that did not happen) are written all the same, under the move they are of.
      tell("effect", damaging ? "Pas d'effet supplémentaire." : `${move.name} réussit.`, { actor: actor.id, target: target.id, move: move.name });
    }
  };

  const moves = actions
    .filter((action): action is Extract<BattleAction, { kind: "move" }> => action.kind === "move")
    .map((action) => {
      const actor = find(action.actor)!;
      return { action, actor, priority: actor.moves[action.move].priority ?? 0, speed: effectiveSpeed(actor) };
    });
  for (const { action, actor } of turnOrder(moves, rolled)) {
    if (!isActive(actor)) continue;
    if (!canAct(actor, action.bet ?? "impair")) {
      if (outcomeOf(state)) return finish();
      continue;
    }
    // A target that left or fainted since the move was chosen: the next opponent that is still there, if any.
    const chosen = find(action.target)!;
    const target = isActive(chosen) ? chosen : state.combatants.find((combatant) => combatant.side !== actor.side && isActive(combatant));
    if (!target) continue;
    useMove(actor, target, actor.moves[action.move], action.hits);
    if (outcomeOf(state)) return finish();
  }

  // End of the turn: statuses, then the weather.
  for (const combatant of state.combatants) {
    if (!isActive(combatant)) continue;
    const lose = (kind: BattleEventKind, cause: string, amount: number, status?: StatusName) => {
      if (amount <= 0 || combatant.hp <= 0) return;
      const damage = Math.min(combatant.hp, amount);
      combatant.hp -= damage;
      tell(kind, `${combatant.name} perd ${damage} PV (${cause}).`, { target: combatant.id, damage, status });
    };
    if (combatant.status) {
      lose("status-damage", combatant.status.name, statusDamage(combatant.status.name, combatant.stats.hp, combatant.status.turns), combatant.status.name);
      if (combatant.status.name === "Poison grave") combatant.status.turns += 1;
    }
    if (combatant.volatile.Malédiction !== undefined) {
      combatant.volatile.Malédiction += 1;
      lose("status-damage", "Malédiction", statusDamage("Malédiction", combatant.stats.hp), "Malédiction");
    }
    lose("weather-damage", state.weather, weatherDamage(state.weather, combatant.types, combatant.stats.hp));
    faint(combatant);
  }
  return finish();
}

/**
 * The move the site proposes for a Pokémon, for the game master to accept or change: the one that should hurt the
 * most, against the opponent it would hurt the most. Nothing is rolled.
 */
export function suggestAction(state: BattleState, actorId: string): BattleAction | null {
  const actor = state.combatants.find((combatant) => combatant.id === actorId);
  if (!actor || !isActive(actor) || actor.moves.length === 0) return null;
  const targets = state.combatants.filter((combatant) => combatant.side !== actor.side && isActive(combatant));
  if (targets.length === 0) return null;
  let best = { move: 0, target: targets[0].id, value: -1 };
  actor.moves.forEach((move, index) => {
    for (const target of targets) {
      const value = move.category === "Statut" || move.power <= 0 ? 0 : move.power * ((move.accuracy ?? 100) / 100)
        * stabMultiplier(move.type, actor.types) * typeMultiplierAgainst(move.type, target.types) * weatherMultiplier(move.type, state.weather);
      if (value > best.value) best = { move: index, target: target.id, value };
    }
  });
  return { kind: "move", actor: actor.id, move: best.move, target: best.target };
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
  const state = JSON.parse(JSON.stringify(previous)) as BattleState;
  const target = state.combatants.find((combatant) => combatant.id === targetId);
  if (!target) throw new Error(`Cible inconnue dans ce combat : ${targetId}.`);
  // A Pokémon is caught once: a second Ball cannot make another one of it.
  if (target.captured) throw new Error(`${target.name} est déjà capturé.`);
  if (target.fled) throw new Error(`${target.name} a quitté le combat.`);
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
  const tell = (kind: BattleEventKind, text: string, rolls: DiceRoll[] = []) => state.log.push({ turn, kind, text, target: target.id, rolls });
  const score = result.score === null ? "" : ` (résultat ${result.score}, il faut 90)`;
  if (result.outcome === "impossible") tell("capture", `${options.ball} sur ${target.name} : ${result.reason}`);
  else if (result.outcome === "failed") tell("capture", `${options.ball} sur ${target.name} : raté${score}.`, [...rolled.rolls]);
  else {
    target.captured = true;
    tell("capture", `${options.ball} sur ${target.name} : capturé${score} !${result.reason ? ` ${result.reason}` : ""}`, [...rolled.rolls]);
    for (const entered of bringIn(state)) state.log.push({ turn, kind: "enter", text: `${entered.name} entre en combat.`, actor: entered.id, rolls: [] });
    state.outcome = outcomeOf(state);
    if (state.outcome) tell("outcome", OUTCOME_TEXTS[state.outcome]);
  }
  if (!dice) state.drawn = rolled.drawn;
  return { state, result };
}

/** Changes a Pokémon of the fight by hand: the game master sets its HP, its statuses or its bonus. */
export function withCombatant(state: BattleState, combatantId: string, change: (combatant: Combatant) => void): BattleState {
  const next = JSON.parse(JSON.stringify(state)) as BattleState;
  const combatant = next.combatants.find((item) => item.id === combatantId);
  if (!combatant) throw new Error(`Pokémon inconnu dans ce combat : ${combatantId}.`);
  change(combatant);
  combatant.hp = Math.max(0, Math.min(combatant.stats.hp, Math.floor(combatant.hp)));
  return next;
}

/** Changes a stage of a Pokémon, between −6 and +6: the game master applies the effect of a move by hand. */
export function withStage(state: BattleState, combatantId: string, stat: keyof Stages, change: number): BattleState {
  const next = JSON.parse(JSON.stringify(state)) as BattleState;
  const combatant = next.combatants.find((item) => item.id === combatantId);
  if (!combatant) throw new Error(`Pokémon inconnu dans ce combat : ${combatantId}.`);
  combatant.stages[stat] = clampStage(combatant.stages[stat] + change);
  return next;
}
