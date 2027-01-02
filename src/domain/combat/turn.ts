/**
 * One turn of a fight (DOCUMENT_CODAGE.md, « Slice verticale 2 — Combat minimal »; annexe I, « Effets des capacités »):
 * who plays first, what keeps a Pokémon from playing, each move with what it does besides its damage (moveEffect.ts),
 * then what the end of the turn takes and gives back. The journal says everything, with the dice rolled for it.
 */
import { createDice, type Dice } from "../dice";
import { rollCriticalStage, rollEffect, rollHit, rollHitCount, type AccuracyModifiers } from "../rules/accuracy";
import { BURN_ATTACK, computeDamage, effectivenessText, type DamageResult, type Weather } from "../rules/damage";
import {
  CONFUSION_MAX_TURNS, FREEZE_MAX_TURNS, PARALYSIS_CHANCE, THAW_CHANCE, confusionDamage, hpFraction, isMajorStatus, parityOf,
  rollSleepTurns, statusDamage, weatherDamage, type Parity, type StatusName,
} from "../rules/status";
import { clampStage, stageMultiplier, type StatName } from "../rules/stats";
import { turnOrder } from "../rules/turnOrder";
import { typeMultiplier, typeMultiplierAgainst } from "../../data/typeEffectiveness";
import { ofName } from "../words";
import {
  effectOf, type Aim, type Condition, type Hazard, type Hidden, type MoveEffect, type Screen, type StageChanges, type StageName, type Who,
} from "./moveEffect";
import {
  NO_STAGES, OUTCOME_TEXTS, SIDES, copyOf, effectiveSpeed, entryChoices, isActive, isDamaging, isGrounded, mayEnter, outcomeOf, remains, rosterOf,
  type BattleAction, type BattleEvent, type BattleEventKind, type BattleState, type Combatant, type Conditions, type Move, type Side,
} from "./state";

/** Writes a line of the journal. */
export type Tell = (kind: BattleEventKind, text: string, details?: Partial<BattleEvent>) => void;
type MoveAction = Extract<BattleAction, { kind: "move" }>;

/** In place of a move, when a Pokémon can use none of its own (workbook: « Lutte »). */
export const STRUGGLE = -1;
export const STRUGGLE_MOVE: Move = {
  name: "Lutte", type: "Normal", category: "Physique", power: 50, accuracy: null,
  effects: [{ kind: "pay", fraction: 1 / 8 }], description: "le lanceur perd 1/8e de ses PV max",
};

/** The turns a Pokémon sleeps after « Repos ». ASSUMPTION: as in the official games, the workbook gives no number. */
const REST_TURNS = 2;
/** Turns a weather, a screen, a terrain last once a move brought them (workbook: « pendant 5 tours »). */
const FIELD_TURNS = 5;
/** What a Baie Oran gives back (workbook, 🎁Objets): 10 HP + 1d5. */
const ORAN_HP = 10;
const ORAN_DIE = 5;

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

const CURED_TEXTS: Record<StatusName, string> = {
  Brûlure: "n'est plus brûlé",
  Gel: "dégèle",
  Paralysie: "n'est plus paralysé",
  Poison: "n'est plus empoisonné",
  "Poison grave": "n'est plus empoisonné",
  Sommeil: "se réveille",
  Confusion: "n'est plus confus",
  Amour: "n'est plus amoureux",
  Malédiction: "n'est plus maudit",
};

export const STAGE_NAMES: Record<StageName, string> = {
  attack: "Attaque", defense: "Défense", specialAttack: "Attaque Spéciale", specialDefense: "Défense Spéciale",
  speed: "Vitesse", accuracy: "Précision", evasion: "Esquive",
};
const STAGE_TEXTS: Record<StageName, string> = {
  attack: "L'Attaque", defense: "La Défense", specialAttack: "L'Attaque Spéciale", specialDefense: "La Défense Spéciale",
  speed: "La Vitesse", accuracy: "La Précision", evasion: "L'Esquive",
};

/**
 * The moves that reach a Pokémon out of reach while it prepares its own, with what multiplies their damage then
 * (workbook: « Vol », « Rebond », « Tunnel », « Plongée »). ASSUMPTION: « Tunnel » lists itself among those that
 * reach it; « Séisme », which says it doubles against a Pokémon under the ground, is read in its place.
 */
const REACH: Record<Hidden, Record<string, number>> = {
  Vol: { "Anti-Air": 1, Cyclone: 1, "Fatal-Foudre": 1, "Myria-Flèches": 1, Stratopercut: 1, "Vent Violent": 1, Tornade: 2, Ouragan: 2 },
  Rebond: { Ouragan: 1, "Fatal-Foudre": 1, Tornade: 1, "Vent Violent": 1, Stratopercut: 1 },
  Tunnel: { Séisme: 2, Ampleur: 2, Abîme: 1 },
  Plongée: { Surf: 1, Siphon: 1 },
  Disparu: {},
};

const HAZARD_LAYERS: Record<Hazard, number> = { Picots: 3, "Pics Toxik": 2, "Piège de Roc": 1, "Toile Gluante": 1 };
/** « Picots »: 1/8 of the maximum HP with one layer, 1/6 with two, 1/4 with three. */
const SPIKES_DIVISORS = [8, 6, 4];

/** The aims whose Pokémon are hit one by one; those somebody chooses; those a protection stops; those that hit several. */
const TARGETED: ReadonlySet<Aim> = new Set<Aim>(["adversaire", "allié", "au choix", "adversaires", "tous les autres"]);
const CHOSEN: ReadonlySet<Aim> = new Set<Aim>(["adversaire", "allié", "au choix"]);
const HOSTILE: ReadonlySet<Aim> = new Set<Aim>(["adversaire", "au choix", "adversaires", "tous les autres"]);
const SPREAD: ReadonlySet<Aim> = new Set<Aim>(["adversaires", "tous les autres"]);

/** What holds for one turn only. */
const TURN_FLAGS = ["acted", "flinched", "protect", "endure", "hurts", "raised", "lowered", "helped", "center", "landed"] as const satisfies ReadonlyArray<keyof Conditions>;
/** What runs out turn after turn, with what the journal says then. */
const COUNTDOWNS = [
  ["taunt", "n'est plus provoqué"],
  ["silenced", "peut de nouveau utiliser ses capacités sonores"],
  ["healBlock", "peut de nouveau être soigné"],
  ["levitates", "ne lévite plus"],
] as const satisfies ReadonlyArray<readonly [keyof Conditions, string]>;

const NONE: readonly MoveEffect[] = [];

/** What a move does: its effects, or for a move without any the status it was read to give. */
function effectsOf(move: Move): readonly MoveEffect[] {
  if (move.effects) return move.effects;
  return move.inflicts ? [{ kind: "status", status: move.inflicts.status, chance: move.inflicts.chance }] : NONE;
}

/** The move at that place among those of a Pokémon; « Lutte » at STRUGGLE. */
export function moveAt(actor: Combatant, index: number): Move | undefined {
  return index === STRUGGLE ? STRUGGLE_MOVE : actor.moves[index];
}

const otherSide = (side: Side): Side => (side === "joueurs" ? "adversaires" : "joueurs");
const listOf = (names: string[]) => (names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} et ${names.at(-1)}`);
/** A part of the maximum HP of a Pokémon: rounded down, 1 at least. ASSUMPTION: like the damage of a status. */
const share = (combatant: Combatant, fraction: number) => Math.max(1, Math.floor(combatant.stats.hp * fraction));
const stageLabel = (changes: StageChanges) => (Object.keys(changes) as StageName[]).map((name) => STAGE_NAMES[name]).join(", ");

/** A copy of a fight ready to be played: a fight saved before the effects of the moves has not all it needs. */
export function prepared(state: BattleState): BattleState {
  const next = copyOf(state);
  next.sides ??= { joueurs: { screens: {}, hazards: {} }, adversaires: { screens: {}, hazards: {} } };
  for (const combatant of next.combatants) combatant.conditions ??= {};
  return next;
}

/** A Pokémon that is held cannot flee nor go back in reserve. */
export function cannotLeave(state: BattleState, actor: Combatant): boolean {
  const c: Conditions = actor.conditions ?? {};
  const holder = c.bound ? state.combatants.find((other) => other.id === c.bound) : undefined;
  return Boolean(c.rooted || c.trapped || (holder && isActive(holder)));
}

/** Why a Pokémon may not use that move this turn (the move that forbids it); null when it may. */
export function refusalOf(state: BattleState, actor: Combatant, index: number): string | null {
  const move = moveAt(actor, index);
  if (!move || index === STRUGGLE) return null;
  const c: Conditions = actor.conditions ?? {};
  if (c.encore && c.encore.move !== index) return "Encore";
  if (c.taunt && !isDamaging(move)) return "Provoc";
  if (c.disabled?.name === move.name) return "Entrave";
  if (c.torment && c.last?.name === move.name) return "Tourmente";
  if (c.silenced && move.sound) return "Exécu-Son";
  const imprisoned = state.combatants.some((other) => other.side !== actor.side && isActive(other) && other.conditions?.imprisons
    && other.moves.some((known) => known.name === move.name));
  return imprisoned ? "Possessif" : null;
}

/** What a Pokémon held on the others ends when it leaves the fight or faints. */
export function release(state: BattleState, gone: Combatant) {
  for (const other of state.combatants) {
    const c = other.conditions;
    if (c.trapped?.by === gone.id) delete c.trapped;
    if (c.bound === gone.id) delete c.bound;
  }
}

/**
 * A Pokémon goes back in reserve: it loses what only lasts on the field (DOCUMENT_CODAGE.md, section 6). The types and the statistics
 * a move changed stay until the end of the fight (decision of 01/01/2027); its stages do not.
 */
export function withdraw(state: BattleState, actor: Combatant) {
  const { lasting, landed } = actor.conditions;
  // The type lost until the end of the turn only.
  if (landed) actor.types = landed;
  actor.volatile = {};
  actor.stages = { ...NO_STAGES };
  actor.conditions = lasting ? { lasting } : {};
  actor.waiting = true;
  release(state, actor);
}

/** A Pokémon enters the fight: what a wish left for it, then what was laid on its side. True when it faints from it. */
function welcome(state: BattleState, entrant: Combatant, tell: Tell, turn: number): boolean {
  const side = state.sides[entrant.side];
  if (side.healingWish) {
    delete side.healingWish;
    entrant.hp = entrant.stats.hp;
    entrant.status = null;
    tell("heal", `Vœu Soin : ${entrant.name} est entièrement soigné.`, { target: entrant.id });
  }
  const lose = (amount: number, cause: string) => {
    if (entrant.hp <= 0) return;
    const damage = Math.min(entrant.hp, amount);
    entrant.hp -= damage;
    tell("damage", `${entrant.name} perd ${damage} PV (${cause}).`, { target: entrant.id, damage });
  };
  const grounded = isGrounded(entrant);
  const spikes = Math.min(side.hazards.Picots ?? 0, SPIKES_DIVISORS.length);
  if (spikes > 0 && grounded) lose(hpFraction(entrant.stats.hp, SPIKES_DIVISORS[spikes - 1]), "Picots");
  if (side.hazards["Piège de Roc"]) {
    // 1/8 of its maximum HP, times what the Roche type does to its own.
    const factor = typeMultiplierAgainst("Roche", entrant.types);
    if (factor > 0) lose(Math.max(1, Math.floor((entrant.stats.hp * factor) / 8)), "Piège de Roc");
  }
  const toxic = side.hazards["Pics Toxik"] ?? 0;
  if (toxic > 0 && grounded && entrant.hp > 0 && !entrant.status && !entrant.types.some((type) => type === "Poison" || type === "Acier")) {
    const status = toxic >= 2 ? "Poison grave" : "Poison";
    entrant.status = { name: status, turns: 0 };
    tell("status", `${entrant.name} ${STATUS_TEXTS[status]} (Pics Toxik).`, { target: entrant.id, status });
  }
  if (side.hazards["Toile Gluante"] && entrant.hp > 0 && entrant.stages.speed > clampStage(-99)) {
    entrant.stages.speed -= 1;
    tell("stage", `${STAGE_TEXTS.speed} ${ofName(entrant.name)} baisse (−1) (Toile Gluante).`, { target: entrant.id });
  }
  if (entrant.hp > 0) return false;
  side.fell = turn;
  tell("faint", `${entrant.name} est K.O.`, { target: entrant.id });
  return true;
}

/**
 * For each side with a place left on the field (one, two in a duo), the first Pokémon in reserve that may enter does;
 * the next one if it faints as it enters. Not for a side whose trainer chooses who enters (`sendIn`).
 */
export function enterReserves(state: BattleState, tell: Tell, turn: number): void {
  for (let again = true; again;) {
    again = false;
    for (const side of SIDES) {
      const roster = rosterOf(state, side);
      if (roster.chooses) continue;
      const of = state.combatants.filter((combatant) => combatant.side === side);
      if (of.filter(isActive).length >= (roster.field ?? 1)) continue;
      const next = of.find((combatant) => mayEnter(state, combatant));
      if (!next) continue;
      delete next.waiting;
      if (state.rosters) next.entered = true;
      tell("enter", `${next.name} entre en combat.`, { actor: next.id });
      welcome(state, next, tell, turn);
      again = true;
    }
  }
}

/**
 * The trainer of a side that chooses sends this Pokémon of its reserve into the fight (demand of 28/12/2026): at the
 * start, or once one of its own fainted. What was laid on its side greets it; the fight may end there.
 */
export function sendIn(previous: BattleState, id: string): BattleState {
  if (previous.outcome) throw new Error("Ce combat est terminé.");
  const state = prepared(previous);
  const next = state.combatants.find((combatant) => combatant.id === id);
  if (!next) throw new Error(`Pokémon inconnu dans ce combat : ${id}.`);
  if (!entryChoices(state, next.side).some((combatant) => combatant.id === id)) {
    throw new Error(isActive(next) ? `${next.name} est déjà en combat.` : `${next.name} ne peut pas entrer en combat maintenant.`);
  }
  // Between two turns: the journal puts it at the end of the last one (in the first one at the start).
  const turn = Math.max(1, state.turn);
  const tell: Tell = (kind, text, details = {}) => { state.log.push({ turn, kind, text, ...details, rolls: details.rolls ?? [] }); };
  delete next.waiting;
  next.entered = true;
  tell("enter", `${next.name} entre en combat.`, { actor: next.id });
  welcome(state, next, tell, turn);
  enterReserves(state, tell, turn);
  state.outcome = outcomeOf(state);
  if (state.outcome) tell("outcome", OUTCOME_TEXTS[state.outcome]);
  return state;
}

/**
 * Why a Pokémon of the field may not be called back for one of its reserve now, or null (questionnaire 91: free, without
 * the cost of a turn). ASSUMPTION (28/12/2026), as in the official games: not while something holds it, nor while it
 * must rest, prepares a move or cannot stop one.
 */
export function swapRefusal(state: BattleState, id: string): string | null {
  if (state.outcome) return "Ce combat est terminé.";
  const out = state.combatants.find((combatant) => combatant.id === id);
  if (!out) return `Pokémon inconnu dans ce combat : ${id}.`;
  if (!isActive(out)) return `${out.name} n'est pas en combat.`;
  if (cannotLeave(state, out)) return `${out.name} ne peut pas quitter le combat.`;
  const c: Conditions = out.conditions ?? {};
  if (c.recharging) return `${out.name} doit se reposer ce tour : il reste en combat.`;
  if (c.charging || c.locked) return `${out.name} ne peut pas quitter le combat au milieu de sa capacité.`;
  return null;
}

/**
 * The trainer of a side calls a Pokémon of the field back and sends one of its reserve in its place, while the turn is
 * prepared (questionnaire 91, demand of 28/12/2026): free, it takes no turn, and the Pokémon that enters plays this
 * turn. The one that leaves loses what only lasts in the fight; what was laid on its side greets the one that enters,
 * and the fight may end there.
 */
export function swapIn(previous: BattleState, outId: string, inId: string): BattleState {
  const refusal = swapRefusal(previous, outId);
  if (refusal) throw new Error(refusal);
  const state = prepared(previous);
  const out = state.combatants.find((combatant) => combatant.id === outId)!;
  const next = state.combatants.find((combatant) => combatant.id === inId);
  if (!next) throw new Error(`Pokémon inconnu dans ce combat : ${inId}.`);
  if (next.side !== out.side || next.owner !== out.owner || !mayEnter(state, next)) throw new Error(`${next.name} ne peut pas entrer en combat maintenant.`);
  // While the next turn is prepared: the journal puts it at its start.
  const turn = state.turn + 1;
  const tell: Tell = (kind, text, details = {}) => { state.log.push({ turn, kind, text, ...details, rolls: details.rolls ?? [] }); };
  withdraw(state, out);
  tell("field", `${out.name} revient en réserve.`, { actor: out.id });
  delete next.waiting;
  if (state.rosters) next.entered = true;
  tell("enter", `${next.name} entre en combat.`, { actor: next.id });
  welcome(state, next, tell, turn);
  enterReserves(state, tell, turn);
  state.outcome = outcomeOf(state);
  if (state.outcome) tell("outcome", OUTCOME_TEXTS[state.outcome]);
  return state;
}

/** One Pokémon of the turn: what it does, and when. `action` null: it rests. */
interface Entry {
  actor: Combatant;
  action: MoveAction | null;
  priority: number;
  speed: number;
}

/** One use of a move, from the choice of its targets to what it leaves behind. */
interface Use {
  actor: Combatant;
  move: Move;
  /** Its place among the moves of the Pokémon; STRUGGLE for « Lutte » and for a move that hits later. */
  index: number;
  action: MoveAction;
  effects: readonly MoveEffect[];
  /** Used by another move (« Blabla Dodo », « Photocopie »), or landing turns after it was used. */
  called: boolean;
  aim: Aim;
  targets: Combatant[];
  type: string;
  damaging: boolean;
  /** Why it fails before anything else. */
  failure?: string;
  /** It reached a target at least, or needed none. */
  landed: boolean;
  /** HP it took, those of clones included; the targets it hit. */
  dealt: number;
  struck: number;
  /** A target fainted from it. */
  felled: boolean;
  /** Hits in this use, once known. */
  hits?: number;
  /** A power the dice gave, rolled once for the whole use; 0: the dice have no say. */
  rolled?: number;
  /** « Cadeau » gives HP back this time. */
  gift?: true;
  /** The damage a move sends back. */
  returned?: number;
  /** It protected its user: the next protection is harder. */
  guarded?: true;
  /** The screens of the other side were broken once. */
  broke?: true;
}

class Turn {
  readonly state: BattleState;
  private readonly dice: Dice;
  /** The dice of the fight itself: they move forward with it. */
  private readonly own: boolean;
  private readonly number: number;
  private told: number;
  private queue: Entry[] = [];
  /** Those whose K.O. the journal already told. */
  private readonly fallen = new Set<string>();
  /** A turn played to see what the moves would deal (`rehearseTurn`): each hit is told whole and takes no HP. */
  private readonly rehearsal: boolean;

  constructor(previous: BattleState, dice?: Dice, rehearsal = false) {
    this.state = prepared(previous);
    this.rehearsal = rehearsal;
    this.own = !dice;
    this.dice = dice ?? createDice(this.state.seed, this.state.drawn);
    this.number = this.state.turn + 1;
    this.told = this.dice.rolls.length;
    for (const combatant of this.state.combatants) if (combatant.hp <= 0) this.fallen.add(combatant.id);
  }

  /** Each event takes the rolls made since the one before. */
  private readonly tell: Tell = (kind, text, details = {}) => {
    this.state.log.push({ turn: this.number, kind, text, ...details, rolls: this.dice.rolls.slice(this.told) });
    this.told = this.dice.rolls.length;
  };

  private find(id: string): Combatant | undefined {
    return this.state.combatants.find((combatant) => combatant.id === id);
  }

  private rolls(chance: number, label: string): boolean {
    return rollEffect(this.dice, chance, label).happens;
  }

  play(actions: readonly BattleAction[]): BattleState {
    const { state } = this;
    const seen = new Set<string>();
    for (const action of actions) {
      const actor = this.find(action.actor);
      if (!actor) throw new Error(`Pokémon inconnu dans ce combat : ${action.actor}.`);
      if (seen.has(action.actor)) throw new Error(`${actor.name} ne peut faire qu'une action par tour.`);
      seen.add(action.actor);
      if (action.kind === "move") {
        if (!moveAt(actor, action.move)) throw new Error(`${actor.name} ne connaît pas cette capacité.`);
        for (const id of [action.target, ...(action.targets ?? [])]) if (!this.find(id)) throw new Error(`Cible inconnue dans ce combat : ${id}.`);
      }
    }

    // Leaving comes before any attack: a Pokémon that flees keeps the HP it had.
    for (const action of actions) {
      const actor = this.find(action.actor)!;
      if (action.kind !== "flee" || !isActive(actor)) continue;
      if (cannotLeave(state, actor) && !(state.freeFlight && actor.side === "joueurs")) {
        this.tell("fail", `${actor.name} ne peut pas quitter le combat.`, { actor: actor.id });
        continue;
      }
      actor.fled = true;
      this.tell("flee", `${actor.name} prend la fuite.`, { actor: actor.id });
      release(state, actor);
      // With `whole`, its team leaves with it (its side, or its trainer where several share one: the others fight on): the
      // Pokémon in reserve do not enter. Else the next one enters at the end of the turn (demand of 27/12/2026: a click
      // makes one wild Pokémon flee, a long click its whole team).
      if (action.whole) {
        for (const other of state.combatants) {
          if (other.side === actor.side && other.owner === actor.owner && other.waiting && remains(other)) other.fled = true;
        }
      }
    }
    if (outcomeOf(state)) return this.finish();

    for (const combatant of state.combatants) if (isActive(combatant)) combatant.conditions.turns = (combatant.conditions.turns ?? 0) + 1;
    this.queue = this.order(actions);
    while (this.queue.length > 0) {
      const entry = this.queue.shift()!;
      if (!isActive(entry.actor)) continue;
      this.run(entry);
      if (outcomeOf(state)) return this.finish();
    }
    this.endOfTurn();
    return this.finish();
  }

  private finish(): BattleState {
    const { state } = this;
    for (const combatant of state.combatants) {
      const c = combatant.conditions;
      if (c.landed) combatant.types = c.landed;
      for (const flag of TURN_FLAGS) delete c[flag];
    }
    for (const side of SIDES) delete state.sides[side].wideGuard;
    enterReserves(state, this.tell, this.number);
    state.outcome = outcomeOf(state);
    if (state.outcome) this.tell("outcome", OUTCOME_TEXTS[state.outcome]);
    state.turn = this.number;
    // Results rolled on the table do not move the dice of the fight forward.
    if (this.own) state.drawn = this.dice.drawn;
    return state;
  }

  // ——— Who plays, and when ———

  /** The Pokémon that play this turn, the first one first: priority, then Speed, the slowest first under « Distorsion ». */
  private order(actions: readonly BattleAction[]): Entry[] {
    const entries: Entry[] = [];
    const chosen = new Set<string>();
    const add = (actor: Combatant, action: MoveAction | null) => {
      const entry = this.entryOf(actor, action);
      if (entry) entries.push(entry);
    };
    for (const action of actions) {
      if (action.kind !== "move") continue;
      chosen.add(action.actor);
      add(this.find(action.actor)!, action);
    }
    // What a Pokémon has to do is done even when nothing was chosen for it.
    for (const actor of this.state.combatants) if (isActive(actor) && !chosen.has(actor.id)) add(actor, null);
    return turnOrder(entries, this.dice);
  }

  private entryOf(actor: Combatant, action: MoveAction | null): Entry | null {
    const c = actor.conditions;
    const speed = effectiveSpeed(actor) * (this.state.trickRoom ? -1 : 1);
    const active = isActive(actor);
    if (active && c.recharging) return { actor, action: null, priority: 0, speed };
    // A move it prepares or cannot stop comes before what was chosen for it.
    const forced = active ? c.charging ?? c.locked : undefined;
    let planned = action;
    if (forced) {
      planned = {
        kind: "move", actor: actor.id, move: forced.move, target: forced.target,
        ...(action?.bet ? { bet: action.bet } : {}), ...(action?.hits ? { hits: action.hits } : {}),
      };
    } else if (action && active && c.encore) planned = { ...action, move: c.encore.move };
    if (!planned) return null;
    return { actor, action: planned, priority: moveAt(actor, planned.move)?.priority ?? 0, speed };
  }

  private run(entry: Entry) {
    const { actor } = entry;
    let { action } = entry;
    const c = actor.conditions;
    c.acted = true;
    if (!action) {
      delete c.recharging;
      this.tell("skip", `${actor.name} se repose.`, { actor: actor.id });
      return;
    }
    const forced = Boolean(c.charging ?? c.locked);
    // « Encore » may have come since the order of the turn was drawn.
    if (!forced && c.encore) action = { ...action, move: c.encore.move };
    const move = moveAt(actor, action.move);
    if (!move) return;
    if (!this.canAct(actor, move, action.bet ?? "impair")) {
      this.interrupt(actor);
      return;
    }
    if (c.halfTurns) {
      const skips = c.halfTurns === "skip";
      c.halfTurns = skips ? "play" : "skip";
      if (skips) {
        this.tell("skip", `${actor.name} ne peut agir qu'un tour sur deux.`, { actor: actor.id });
        this.interrupt(actor);
        return;
      }
    }
    // « Lien du Destin » holds until its user plays again.
    delete c.destiny;
    const refusal = forced ? null : refusalOf(this.state, actor, action.move);
    if (refusal) {
      this.tell("fail", `${actor.name} ne peut pas utiliser ${move.name} (${refusal}).`, { actor: actor.id, move: move.name });
      return;
    }
    if (c.encore && (c.encore.left -= 1) <= 0) delete c.encore;
    this.execute(actor, move, action.move, action, false);
  }

  /** A Pokémon that loses its turn stops what it prepared or repeated; its protections are no longer in a row. */
  private interrupt(actor: Combatant) {
    delete actor.conditions.charging;
    delete actor.conditions.locked;
    delete actor.conditions.protectStreak;
  }

  /** What keeps a Pokémon from playing this turn; true when it can play. */
  private canAct(actor: Combatant, move: Move, bet: Parity): boolean {
    const effects = effectsOf(move);
    if (actor.status?.name === "Sommeil") {
      if (actor.status.turns > 0) {
        actor.status.turns -= 1;
        // Some moves are used asleep (« Ronflement », « Blabla Dodo »).
        if (!effects.some((effect) => effect.kind === "needs" && effect.what === "asleep")) {
          this.tell("skip", `${actor.name} dort.`, { actor: actor.id, status: "Sommeil" });
          return false;
        }
      } else {
        actor.status = null;
        this.tell("status-end", `${actor.name} se réveille.`, { actor: actor.id, status: "Sommeil" });
      }
    }
    if (actor.status?.name === "Gel") {
      // A move that thaws its user is used frozen (« Ébullition »).
      const thaws = effects.some((effect) => effect.kind === "cure" && effect.on === "lanceur" && effect.status === "Gel")
        || actor.status.turns >= FREEZE_MAX_TURNS || this.dice.d100("Dégel") <= THAW_CHANCE;
      if (!thaws) {
        actor.status.turns += 1;
        this.tell("skip", `${actor.name} est gelé : il ne peut pas agir.`, { actor: actor.id, status: "Gel" });
        return false;
      }
      actor.status = null;
      this.tell("status-end", `${actor.name} dégèle.`, { actor: actor.id, status: "Gel" });
    }
    if (actor.conditions.flinched) {
      this.tell("skip", `${actor.name} a peur : il ne peut pas agir.`, { actor: actor.id });
      return false;
    }
    if (actor.status?.name === "Paralysie" && this.dice.d100("Paralysie") <= PARALYSIS_CHANCE) {
      this.tell("skip", `${actor.name} est paralysé : il ne peut pas agir.`, { actor: actor.id, status: "Paralysie" });
      return false;
    }
    if (actor.volatile.Amour !== undefined) {
      actor.volatile.Amour += 1;
      if (parityOf(this.dice.d100("Amour")) === "pair") {
        this.tell("skip", `${actor.name} est amoureux : il n'attaque pas.`, { actor: actor.id, status: "Amour" });
        return false;
      }
    }
    if (actor.volatile.Confusion !== undefined) {
      if (actor.volatile.Confusion >= CONFUSION_MAX_TURNS) {
        delete actor.volatile.Confusion;
        this.tell("status-end", `${actor.name} n'est plus confus.`, { actor: actor.id, status: "Confusion" });
      } else {
        actor.volatile.Confusion += 1;
        if (parityOf(this.dice.d100("Confusion")) !== bet) {
          const damage = Math.min(actor.hp, confusionDamage(actor.stats.hp));
          actor.hp -= damage;
          this.tell("skip", `${actor.name} est confus : il se blesse (${damage} PV).`, { actor: actor.id, status: "Confusion", damage });
          this.faint(actor);
          return false;
        }
      }
    }
    return true;
  }

  // ——— What happens to a Pokémon ———

  private faint(combatant: Combatant) {
    if (combatant.hp > 0 || this.fallen.has(combatant.id)) return;
    combatant.hp = 0;
    this.fallen.add(combatant.id);
    this.state.sides[combatant.side].fell = this.number;
    release(this.state, combatant);
    this.tell("faint", `${combatant.name} est K.O.`, { target: combatant.id });
  }

  /** HP lost otherwise than to the damage of a move. Gives what was lost. */
  private lose(combatant: Combatant, amount: number, kind: BattleEventKind, cause: string, status?: StatusName): number {
    if (amount <= 0 || combatant.hp <= 0) return 0;
    const damage = Math.min(combatant.hp, amount);
    combatant.hp -= damage;
    this.tell(kind, `${combatant.name} perd ${damage} PV (${cause}).`, { target: combatant.id, damage, ...(status ? { status } : {}) });
    return damage;
  }

  /** HP given back. `quiet`: nothing is said when nothing comes back. Gives what came back. */
  private heal(target: Combatant, amount: number, quiet = false): number {
    if (target.hp <= 0 || amount <= 0) return 0;
    if (target.conditions.healBlock) {
      if (!quiet) this.tell("no-effect", `${target.name} ne peut pas être soigné.`, { target: target.id });
      return 0;
    }
    const healed = Math.min(target.stats.hp - target.hp, Math.floor(amount));
    if (healed <= 0) {
      if (!quiet) this.tell("no-effect", `Les PV ${ofName(target.name)} sont déjà au maximum.`, { target: target.id });
      return 0;
    }
    target.hp += healed;
    this.tell("heal", `${target.name} récupère ${healed} PV.`, { target: target.id });
    return healed;
  }

  /** Nobody falls asleep while a Pokémon repeats « Brouhaha ». */
  private noSleep(): boolean {
    return this.state.combatants.some((other) => isActive(other) && other.conditions.locked?.noSleep);
  }

  /** `by`: the Pokémon whose move gives it. `turns`: how long a sleep lasts, when the dice do not say. */
  private giveStatus(target: Combatant, status: StatusName, by?: Combatant, turns?: number): boolean {
    if (target.hp <= 0) return false;
    const details = { target: target.id, status };
    // A Pokémon keeps the status it has: a second one does not replace it.
    const already = isMajorStatus(status) ? target.status?.name : target.volatile[status] !== undefined ? status : undefined;
    if (already) {
      this.tell("no-effect", `${target.name} a déjà un statut (${already}) : ${status} n'a pas d'effet.`, details);
      return false;
    }
    if (by && by.side !== target.side && status !== "Amour" && status !== "Malédiction" && this.state.sides[target.side].screens["Rune Protect"]) {
      this.tell("no-effect", `Rune Protect protège ${target.name} : ${status} n'a pas d'effet.`, details);
      return false;
    }
    if (status === "Sommeil" && (target.conditions.awake || this.noSleep())) {
      this.tell("no-effect", `${target.name} ne peut pas s'endormir.`, details);
      return false;
    }
    if (isMajorStatus(status)) target.status = { name: status, turns: status === "Sommeil" ? turns ?? rollSleepTurns(this.dice) : 0 };
    else target.volatile[status] = 0;
    this.tell("status", `${target.name} ${STATUS_TEXTS[status]}.`, details);
    return true;
  }

  /** Cures that status, or the one that lasts when none is named. Says nothing when there is nothing to cure. */
  private cure(target: Combatant, status?: StatusName): boolean {
    if (target.hp <= 0) return false;
    if (status && !isMajorStatus(status)) {
      if (target.volatile[status] === undefined) return false;
      delete target.volatile[status];
      this.tell("status-end", `${target.name} ${CURED_TEXTS[status]}.`, { target: target.id, status });
      return true;
    }
    if (!target.status || (status && target.status.name !== status)) return false;
    const cured = target.status.name;
    target.status = null;
    this.tell("status-end", `${target.name} ${CURED_TEXTS[cured]}.`, { target: target.id, status: cured });
    return true;
  }

  /** `by`: the Pokémon whose move changes them; « Brume » keeps those of the other side from going down. */
  private changeStages(target: Combatant, changes: StageChanges, by?: Combatant) {
    if (target.hp <= 0) return;
    const misty = Boolean(by && by.side !== target.side && this.state.sides[target.side].screens.Brume);
    let kept = false;
    for (const [name, change] of Object.entries(changes) as Array<[StageName, number]>) {
      if (!change) continue;
      if (change < 0 && misty) {
        kept = true;
        continue;
      }
      const before = target.stages[name];
      const after = clampStage(before + change);
      const label = `${STAGE_TEXTS[name]} ${ofName(target.name)}`;
      if (after === before) {
        this.tell("stage", `${label} ne peut plus ${change > 0 ? "augmenter" : "baisser"}.`, { target: target.id });
        continue;
      }
      target.stages[name] = after;
      if (after > before) target.conditions.raised = true;
      else target.conditions.lowered = true;
      const size = Math.abs(after - before);
      const much = size >= 3 ? " énormément" : size === 2 ? " beaucoup" : "";
      this.tell("stage", `${label} ${after > before ? "augmente" : "baisse"}${much} (${after > before ? "+" : "−"}${size}).`, { target: target.id });
    }
    if (kept) this.tell("no-effect", `La Brume protège ${target.name}.`, { target: target.id });
  }

  private changeTypes(one: Combatant, effect: Extract<MoveEffect, { kind: "types" }>) {
    const c = one.conditions;
    const change = (types: string[]) => {
      if (effect.rule === "lose") return types.filter((type) => type !== effect.type);
      return effect.second ? [...types.slice(0, 1), effect.type] : [...types, effect.type];
    };
    // Until the end of the fight: those a type lost for this turn only gives back change too.
    const lasts = () => {
      (c.lasting ??= {}).types ??= [...(c.landed ?? one.types)];
      if (c.landed) c.landed = change(c.landed);
    };
    if (effect.rule === "lose") {
      if (!one.types.includes(effect.type)) return;
      if (effect.turn) c.landed ??= [...one.types];
      else lasts();
      one.types = change(one.types);
      this.tell("effect", `${one.name} perd le type ${effect.type}${effect.turn ? " jusqu'à la fin du tour" : ""}.`, { target: one.id });
      return;
    }
    if (one.types.includes(effect.type)) {
      this.tell("no-effect", `${one.name} a déjà le type ${effect.type}.`, { target: one.id });
      return;
    }
    lasts();
    one.types = change(one.types);
    this.tell("effect", `${one.name} prend le type ${effect.type}.`, { target: one.id });
  }

  private setWeather(weather: Weather, details: Partial<BattleEvent>) {
    const { state } = this;
    if (state.weather === weather) {
      this.tell("fail", `La météo est déjà ${weather}.`, details);
      return;
    }
    // The weather of the place comes back afterwards.
    state.zoneWeather ??= state.weather;
    state.weather = weather;
    state.weatherTurns = FIELD_TURNS;
    this.tell("field", `La météo devient ${weather} pour ${FIELD_TURNS} tours.`, details);
  }

  /** The user goes back in reserve, and the next Pokémon of its trainer enters at once. */
  private switchOut(actor: Combatant) {
    const { state } = this;
    // ASSUMPTION (28/12/2026): for a side whose trainer chooses, the first of its reserve that may still enter.
    const next = state.combatants.find((other) => other.side === actor.side && other.owner === actor.owner && other !== actor && mayEnter(state, other));
    if (!next) return;
    if (cannotLeave(state, actor)) {
      this.tell("fail", `${actor.name} ne peut pas quitter le combat.`, { actor: actor.id });
      return;
    }
    withdraw(state, actor);
    this.tell("field", `${actor.name} revient en réserve.`, { actor: actor.id });
    delete next.waiting;
    if (state.rosters) next.entered = true;
    this.tell("enter", `${next.name} entre en combat.`, { actor: next.id });
    if (welcome(state, next, this.tell, this.number)) this.fallen.add(next.id);
  }

  // ——— A move ———

  private execute(actor: Combatant, move: Move, index: number, action: MoveAction, called: boolean) {
    const { state } = this;
    const c = actor.conditions;
    const effects = effectsOf(move);

    const charge = effectOf(effects, "charge");
    if (charge && !called) {
      // Second turn: the move goes on below.
      if (c.charging) delete c.charging;
      else if (charge.skipUnder !== state.weather) {
        c.charging = {
          move: index, target: action.target,
          ...(charge.hidden ? { hidden: charge.hidden } : {}), ...(charge.burnsPhysical ? { burnsPhysical: true as const } : {}),
        };
        this.tell("move", `${actor.name} prépare ${move.name}${charge.hidden ? " : il est hors d'atteinte" : ""}.`, { actor: actor.id, move: move.name });
        if (charge.stages) this.changeStages(actor, charge.stages);
        return;
      }
    }

    const use = this.useOf(actor, move, index, action, effects, called);
    // Nobody left to aim at: nothing happens.
    if (TARGETED.has(use.aim) && use.targets.length === 0 && !use.failure) return;
    const named = CHOSEN.has(use.aim) ? use.targets : [];
    const details = { actor: actor.id, ...(named.length > 0 ? { target: named[0].id } : {}), move: move.name };
    this.tell("move", `${actor.name} utilise ${move.name}${named.length > 0 ? ` sur ${listOf(named.map((target) => target.name))}` : ""}.`, details);

    const failure = use.failure ?? this.failureOf(use);
    if (failure) {
      this.tell("fail", `${move.name} échoue : ${failure}.`, details);
      this.remember(use, false);
      return;
    }

    const copy = effectOf(effects, "copy");
    if (copy && copy.rule !== "mimic") {
      this.callAnother(use, copy.rule);
      return;
    }
    state.lastUsed = { by: actor.id, move: { ...move } };

    const later = effectOf(effects, "future");
    if (later && !called) {
      const target = use.targets[0];
      if (state.future?.some((item) => item.target === target.id)) {
        this.tell("fail", `${move.name} échoue : une attaque est déjà en route vers ${target.name}.`, details);
        this.remember(use, false);
        return;
      }
      (state.future ??= []).push({ on: this.number + later.turns, by: actor.id, target: target.id, move: { ...move } });
      this.tell("effect", `${move.name} frappera ${target.name} dans ${later.turns} tours.`, details);
      this.remember(use, true);
      return;
    }

    if (use.damaging) this.strikeAll(use);
    else this.affectAll(use);
    this.conclude(use);
  }

  private useOf(actor: Combatant, move: Move, index: number, action: MoveAction, effects: readonly MoveEffect[], called: boolean): Use {
    // « Malédiction » is for its user alone, but for a Spectre Pokémon.
    const aim: Aim = effectOf(effects, "curse") && !actor.types.includes("Spectre") ? "lanceur" : move.aim ?? "adversaire";
    const use: Use = {
      actor, move, index, action, effects, called, aim, targets: [],
      type: this.typeOf(actor, move, effects), damaging: isDamaging(move), landed: false, dealt: 0, struck: 0, felled: false,
    };
    const back = effectOf(effects, "damage");
    if (back?.rule === "return") {
      // The damage goes back to the last Pokémon that hurt it this turn, with a move of the right kind.
      const hurts = (actor.conditions.hurts ?? []).filter((hurt) => !back.of || back.of === "any" || (back.of === "physical") === hurt.physical);
      const last = hurts.at(-1);
      const source = last ? this.find(last.by) : undefined;
      if (last && source && isActive(source)) {
        use.targets = [source];
        use.returned = Math.max(1, Math.floor(last.damage * (back.factor ?? 1)));
      } else use.failure = "aucun dégât à renvoyer";
      return use;
    }
    use.targets = this.targetsOf(actor, aim, move, action);
    const alone = !this.state.combatants.some((other) => other.side === actor.side && other !== actor && isActive(other));
    if ((aim === "allié" && use.targets.length === 0) || (aim === "alliés" && alone)) use.failure = "aucun allié au combat";
    return use;
  }

  private targetsOf(actor: Combatant, aim: Aim, move: Move, action: MoveAction): Combatant[] {
    const actives = this.state.combatants.filter(isActive);
    const foes = actives.filter((other) => other.side !== actor.side);
    const allies = actives.filter((other) => other.side === actor.side && other !== actor);
    switch (aim) {
      case "adversaires": return foes;
      case "tous les autres": return actives.filter((other) => other !== actor);
      case "adversaire":
      case "au choix":
      case "allié": {
        const pool = aim === "allié" ? allies : aim === "au choix" ? actives.filter((other) => other !== actor) : actives;
        const wanted = [action.target, ...(action.targets ?? [])].slice(0, Math.max(1, move.upTo ?? 1));
        const picked: Combatant[] = [];
        for (const id of wanted) {
          const found = pool.find((other) => other.id === id);
          if (found && !picked.includes(found)) picked.push(found);
        }
        // A target that left or fainted since the move was chosen: the next Pokémon that is still there, if any.
        const fallback = aim === "allié" ? allies[0] : foes[0];
        if (picked.length === 0 && fallback) picked.push(fallback);
        // « Par Ici »: a move for one opponent goes to the one that calls for it.
        const centre = foes.find((foe) => foe.conditions.center);
        return centre && picked.length === 1 && picked[0].side !== actor.side ? [centre] : picked;
      }
      default: return [];
    }
  }

  private typeOf(actor: Combatant, move: Move, effects: readonly MoveEffect[]): string {
    const { state } = this;
    if (actor.conditions.retyped) return actor.conditions.retyped;
    for (const effect of effects) {
      if (effect.kind !== "type") continue;
      if (effect.rule === "weather") return effect.types[state.weather] ?? move.type;
      if (effect.rule === "day-night") return effect.types[state.night ? 1 : 0];
      return effect.types[state.season === "automne" || state.season === "hiver" ? 0 : 1];
    }
    return move.type;
  }

  /** Why the move fails before it does anything; null when it goes on. */
  private failureOf(use: Use): string | null {
    const { actor, move, effects } = use;
    const c = actor.conditions;
    for (const effect of effects) {
      if (effect.kind === "needs") {
        if (effect.what === "first-turn" && (c.turns ?? 0) > 1) return `ce n'est plus le premier tour ${ofName(actor.name)} au combat`;
        if (effect.what === "target-attacking" && !use.targets.some((target) => this.attacksLater(target))) return "la cible ne prépare pas d'attaque";
        if (effect.what === "asleep" && actor.status?.name !== "Sommeil") return `${actor.name} ne dort pas`;
        if (effect.what === "others-used") {
          const others = actor.moves.filter((known) => known.name !== move.name);
          if (others.length === 0 || others.some((known) => !c.used?.includes(known.name))) return `${actor.name} n'a pas encore utilisé toutes ses autres capacités`;
        }
        if (effect.what === "hail" && this.state.weather !== "Grêle") return "il ne grêle pas";
        if (effect.what === "no-sun" && this.state.weather === "Zénith") return "impossible sous Zénith";
        if (effect.what === "not-twice" && c.last?.name === move.name && !c.last.failed) return "impossible deux tours de suite";
      } else if (effect.kind === "pay") {
        if (effect.needed && actor.hp <= share(actor, effect.fraction)) return `${actor.name} n'a pas assez de PV`;
      } else if ((effect.kind === "power" && effect.rule === "stockpile") || (effect.kind === "heal" && effect.fraction === "stockpile")) {
        if (!c.stockpile) return "aucun Stockage";
      }
    }
    return null;
  }

  /** The target has still to play this turn, and with a move that deals damage. */
  private attacksLater(target: Combatant): boolean {
    const entry = this.queue.find((other) => other.actor === target);
    const move = entry?.action ? moveAt(target, entry.action.move) : undefined;
    return Boolean(move && isDamaging(move));
  }

  /** « Blabla Dodo » uses another move of its user, drawn; « Photocopie », the last move another Pokémon used. */
  private callAnother(use: Use, rule: "copycat" | "sleep-talk") {
    const { actor, move } = use;
    let called: { move: Move; index: number } | undefined;
    if (rule === "sleep-talk") {
      const others = actor.moves.map((known, index) => ({ move: known, index })).filter((known) => known.move.name !== move.name && !effectOf(known.move.effects, "copy"));
      if (others.length > 0) called = others[others.length === 1 ? 0 : this.dice.roll(others.length, move.name) - 1];
    } else {
      const last = this.state.lastUsed;
      if (last && last.by !== actor.id && !effectOf(last.move.effects, "copy")) called = { move: last.move, index: use.index };
    }
    this.remember(use, Boolean(called));
    if (!called) {
      this.tell("fail", `${move.name} échoue.`, { actor: actor.id, move: move.name });
      return;
    }
    this.execute(actor, called.move, called.index, use.action, true);
  }

  /** What the Pokémon will know of this use at its next turns. */
  private remember(use: Use, landed: boolean) {
    const { actor, move } = use;
    const c = actor.conditions;
    if (!use.guarded) delete c.protectStreak;
    delete c.retyped;
    if (!effectOf(use.effects, "aim")) delete c.aimed;
    if (use.called) return;
    const same = c.last?.name === move.name;
    c.repeats = same ? (c.repeats ?? 1) + 1 : 1;
    c.streak = landed ? (same ? (c.streak ?? 0) + 1 : 1) : 0;
    c.last = { move: use.index, name: move.name, ...(landed ? {} : { failed: true as const }) };
    if (!c.used?.includes(move.name)) c.used = [...(c.used ?? []), move.name];
  }

  /** A clone takes the hits of the others in place of its Pokémon, and stops what their moves would do to it. */
  private cloneOf(use: Use, target: Combatant) {
    if (target === use.actor || (!use.damaging && target.side === use.actor.side)) return undefined;
    if (use.effects.some((effect) => effect.kind === "pierces" && effect.what === "substitute")) return undefined;
    return target.conditions.substitute;
  }

  /** Whether the move gets to that Pokémon at all; the journal says what stops it. */
  private reaches(use: Use, target: Combatant): boolean {
    const { actor, move, effects } = use;
    if (target === actor) return true;
    const details = { actor: actor.id, target: target.id, move: move.name };
    const hidden = target.conditions.charging?.hidden;
    if (hidden && REACH[hidden][move.name] === undefined) {
      this.tell("miss", `${target.name} est hors d'atteinte.`, details);
      return false;
    }
    if (!HOSTILE.has(use.aim)) return true;
    const foe = target.side !== actor.side;
    if (foe && this.state.terrain && (move.priority ?? 0) > 0 && isGrounded(target)) {
      this.tell("no-effect", `${this.state.terrain.name} protège ${target.name} des capacités prioritaires.`, details);
      return false;
    }
    if (effects.some((effect) => effect.kind === "pierces" && effect.what === "protection")) return true;
    const protection = target.conditions.protect;
    if (protection) {
      this.tell("no-effect", `${target.name} se protège.`, details);
      // What a physical move costs against some protections.
      if (use.damaging && move.category === "Physique") {
        if (protection === "poison") this.giveStatus(actor, "Poison", target);
        if (protection === "burn") this.giveStatus(actor, "Brûlure", target);
        if (protection === "speed") this.changeStages(actor, { speed: -1 }, target);
      }
      return false;
    }
    if (foe && this.state.sides[target.side].wideGuard && (use.targets.length > 1 || SPREAD.has(use.aim))) {
      this.tell("no-effect", `Garde Large protège ${target.name}.`, details);
      return false;
    }
    return true;
  }

  private accuracyOf(use: Use, target: Combatant): { accuracy: number | null; modifiers: AccuracyModifiers } {
    const { actor, move, effects } = use;
    const sure = move.accuracy === null || actor.conditions.aimed === target.id
      || effects.some((effect) => effect.kind === "sure-under" && effect.weather === this.state.weather);
    if (sure) return { accuracy: null, modifiers: {} };
    const level = effectOf(effects, "level-accuracy");
    if (level) return { accuracy: level.base + actor.level - target.level, modifiers: {} };
    const ignores = effects.some((effect) => effect.kind === "stat" && effect.use === "ignore-stages");
    return {
      accuracy: move.accuracy,
      modifiers: { loupe: actor.item === "Loupe", accuracyStage: actor.stages.accuracy, evasionStage: ignores ? 0 : target.stages.evasion },
    };
  }

  /** A move that deals no damage: its accuracy roll for each Pokémon it is aimed at, then what it does. */
  private affectAll(use: Use) {
    const { actor, move } = use;
    if (!TARGETED.has(use.aim)) {
      use.landed = true;
      return;
    }
    const several = use.targets.length > 1;
    for (const target of use.targets) {
      if (!isActive(target)) continue;
      const details = { actor: actor.id, target: target.id, move: move.name };
      if (!this.reaches(use, target)) continue;
      if (this.cloneOf(use, target)) {
        this.tell("no-effect", `Le clone protège ${target.name}.`, details);
        continue;
      }
      const { accuracy, modifiers } = this.accuracyOf(use, target);
      if (!rollHit(this.dice, accuracy, modifiers).hit) {
        this.tell("miss", several ? `${actor.name} rate ${target.name}.` : `${actor.name} rate sa capacité.`, details);
        continue;
      }
      use.landed = true;
      use.struck += 1;
      this.affect(use, target);
      this.faint(target);
    }
  }

  /** A move that deals damage, against each Pokémon it is aimed at. */
  private strikeAll(use: Use) {
    const { actor } = use;
    this.state.attacked = true;
    const gentle = effectOf(use.effects, "heals-ally");
    for (const target of use.targets) {
      if (!isActive(target)) continue;
      if (gentle && target.side === actor.side && target !== actor) {
        use.landed = true;
        this.heal(target, share(target, gentle.fraction));
        continue;
      }
      if (this.reaches(use, target)) this.strike(use, target);
    }
  }

  /** The hits of a move on one Pokémon: accuracy, critical hit and effect are rolled for each hit. */
  private strike(use: Use, target: Combatant) {
    const { actor, move, effects } = use;
    const details = { actor: actor.id, target: target.id, move: move.name };
    const several = use.targets.length > 1;
    const fixed = effectOf(effects, "damage");
    use.hits ??= fixed ? 1 : use.action.hits ?? move.powers?.length
      ?? (typeof move.hits === "number" ? move.hits : move.hits ? rollHitCount(this.dice, move.hits) : 1);
    const hits = use.hits;
    const stops = effects.some((effect) => effect.kind === "stops-on-miss");
    const { accuracy, modifiers } = this.accuracyOf(use, target);
    let taken = 0;
    let reached = false;
    for (let hit = 1; hit <= hits && target.hp > 0; hit += 1) {
      const label = hits > 1 ? ` (coup ${hit} sur ${hits})` : "";
      if (!rollHit(this.dice, accuracy, modifiers).hit) {
        this.tell("miss", several ? `${actor.name} rate ${target.name}${label}.` : `${actor.name} rate son attaque${label}.`, details);
        if (stops) break;
        continue;
      }
      if (use.rolled === undefined) this.rollPower(use);
      if (use.gift) {
        use.landed = true;
        this.heal(target, 80);
        break;
      }
      if (!use.broke && effects.some((effect) => effect.kind === "breaks-screens")) this.breakScreens(use, target);

      let raw: number;
      let critical = false;
      let effectiveness: number;
      let physical = move.category === "Physique";
      let remark = "";
      if (fixed) {
        effectiveness = this.effectivenessOf(use, target);
        raw = effectiveness === 0 ? 0 : this.fixedDamage(use, target, fixed);
        if (raw <= 0) {
          this.tell("no-effect", `Ça n'a aucun effet sur ${target.name}.`, { ...details, ...(effectiveness === 0 ? { effectiveness: 0 } : {}), damage: 0 });
          break;
        }
        // Damage that the formula does not give: neither the types nor a critical hit change it.
        effectiveness = 1;
        if (fixed.rule === "ko") remark = "K.O. en un coup !";
      } else {
        const worked = this.damageOf(use, target, hit);
        ({ physical } = worked);
        effectiveness = worked.result.effectiveness;
        if (effectiveness === 0) {
          this.tell("no-effect", `Ça n'a aucun effet sur ${target.name}.`, { ...details, effectiveness: 0, damage: 0 });
          break;
        }
        critical = this.criticalOf(use);
        raw = critical ? worked.result.critical : worked.result.damage;
      }
      use.landed = true;
      reached = true;
      const dealt = this.hurt(use, target, raw, label, critical, effectiveness, remark);
      use.dealt += dealt.damage;
      if (fixed?.rule === "user-hp") actor.hp = 0;
      if (dealt.clone) continue;
      taken += dealt.damage;
      const tc = target.conditions;
      (tc.hurts ??= []).push({ by: actor.id, damage: dealt.damage, physical });
      tc.hitsTaken = (tc.hitsTaken ?? 0) + 1;
      if (target.status?.name === "Gel" && use.type === "Feu" && target.hp > 0) {
        target.status = null;
        this.tell("status-end", `${target.name} dégèle.`, { target: target.id, status: "Gel" });
      }
      // « Bec-Canon »: a physical move against the Pokémon that prepares it burns the one that used it.
      if (tc.charging?.burnsPhysical && physical && target !== actor) this.giveStatus(actor, "Brûlure", target);
      if (target.hp > 0) this.affect(use, target);
      else if (tc.destiny && actor.hp > 0 && target.side !== actor.side) {
        actor.hp = 0;
        this.tell("effect", `Lien du Destin : ${actor.name} tombe avec ${target.name}.`, { actor: target.id, target: actor.id });
      }
    }
    if (reached) use.struck += 1;
    if (taken > 0) delete target.conditions.shield;
    if (target.hp <= 0) use.felled = true;
    this.faint(target);
  }

  /** Takes HP from a Pokémon, or from its clone. Gives what was taken, and from which. */
  private hurt(use: Use, target: Combatant, raw: number, label: string, critical: boolean, effectiveness: number, remark: string): { damage: number; clone: boolean } {
    const { actor, move } = use;
    const remarks = [critical ? "Coup critique !" : "", effectivenessText(effectiveness), remark].filter(Boolean).join(" ");
    const tail = `${label}.${remarks ? ` ${remarks}` : ""}`;
    const details = { actor: actor.id, target: target.id, move: move.name, critical, effectiveness };
    if (this.rehearsal) {
      // The damage calculator: the hit is told as the formula gives it, whatever HP its target has left, and takes none.
      this.tell("damage", `${target.name} perdrait ${raw} PV${tail}`, { ...details, damage: raw });
      return { damage: raw, clone: false };
    }
    const clone = this.cloneOf(use, target);
    if (clone) {
      const damage = Math.min(clone.hp, raw);
      clone.hp -= damage;
      this.tell("damage", `Le clone ${ofName(target.name)} perd ${damage} PV${tail}`, { ...details, damage });
      const melts = Boolean(clone.melts) && use.type === "Feu";
      if (clone.hp <= 0 || melts) {
        delete target.conditions.substitute;
        this.tell("effect", `Le clone ${ofName(target.name)} ${melts ? "fond" : "disparaît"}.`, { target: target.id });
      }
      return { damage, clone: true };
    }
    let damage = Math.min(target.hp, raw);
    if (use.effects.some((effect) => effect.kind === "spares")) damage = Math.min(damage, target.hp - 1);
    const endures = damage >= target.hp && Boolean(target.conditions.endure);
    if (endures) damage = target.hp - 1;
    target.hp -= damage;
    this.tell("damage", `${target.name} perd ${damage} PV${tail}`, { ...details, damage });
    if (endures) this.tell("effect", `${target.name} tient bon.`, { target: target.id });
    return { damage, clone: false };
  }

  /** The dice that choose a power are rolled once for the whole use (« Ampleur », « Cadeau »). */
  private rollPower(use: Use) {
    const { actor, move } = use;
    const rule = effectOf(use.effects, "power")?.rule;
    use.rolled = 0;
    if (rule === "magnitude") {
      const roll = this.dice.d20(move.name);
      use.rolled = roll <= 1 ? 10 : roll <= 3 ? 30 : roll <= 7 ? 50 : roll <= 13 ? 70 : roll <= 17 ? 90 : roll <= 19 ? 110 : 150;
    } else if (rule === "present") {
      const roll = this.dice.d100(move.name);
      if (roll > 80) use.gift = true;
      else use.rolled = roll <= 40 ? 40 : roll <= 70 ? 80 : 120;
    }
    if (use.rolled > 0) this.tell("effect", `${move.name} : puissance ${use.rolled}.`, { actor: actor.id, move: move.name });
  }

  private breakScreens(use: Use, target: Combatant) {
    use.broke = true;
    const screens = this.state.sides[target.side].screens;
    const broken = (["Protection", "Mur Lumière"] as const).filter((screen) => screens[screen]);
    if (broken.length === 0 || target.side === use.actor.side) return;
    for (const screen of broken) delete screens[screen];
    this.tell("field", `${use.actor.name} brise ${listOf([...broken])}.`, { actor: use.actor.id, move: use.move.name });
  }

  /** What the types of the target do to the move. */
  private effectivenessOf(use: Use, target: Combatant): number {
    const tc = target.conditions;
    if (use.type === "Sol" && tc.levitates && !tc.grounded) return 0;
    const strong = effectOf(use.effects, "super-effective")?.against;
    return target.types.reduce((result, type) => {
      // Brought down to the ground: its Vol type no longer saves it from a Sol move.
      if (use.type === "Sol" && type === "Vol" && tc.grounded) return result;
      return result * (type === strong ? 2 : typeMultiplier(use.type, type));
    }, 1);
  }

  private fixedDamage(use: Use, target: Combatant, fixed: Extract<MoveEffect, { kind: "damage" }>): number {
    const { actor } = use;
    switch (fixed.rule) {
      case "fixed": return fixed.amount ?? 0;
      case "level": return actor.level;
      case "half": return Math.max(1, Math.floor(target.hp / 2));
      case "level-down": return target.hp - actor.hp;
      case "user-hp": return actor.hp;
      case "ko": return this.cloneOf(use, target)?.hp ?? target.hp;
      case "return": return use.returned ?? 0;
    }
  }

  private criticalOf(use: Use): boolean {
    const { actor } = use;
    let stage = (actor.item === "Griffe Rasoir" ? 1 : 0) + (actor.conditions.focus ?? 0);
    for (const effect of use.effects) {
      if (effect.kind !== "critical") continue;
      if (effect.stage === "always") return true;
      stage += effect.stage;
    }
    return rollCriticalStage(this.dice, stage).critical;
  }

  private powerOf(use: Use, target: Combatant, hit: number): number {
    const { move } = use;
    let power = move.powers?.[hit - 1] ?? (use.rolled || this.ruledPower(use, target) || move.power);
    for (const effect of use.effects) if (effect.kind === "times" && this.holds(effect.when, use, target)) power *= effect.factor;
    if (move.split && use.targets.length > 1) power /= use.targets.length;
    return power;
  }

  /** The power a rule gives in place of a number of the workbook; 0 without a rule. */
  private ruledPower(use: Use, target: Combatant): number {
    const { actor, move } = use;
    const rule = effectOf(use.effects, "power");
    if (!rule) return 0;
    const c = actor.conditions;
    const { base = 0, step = 0, max = Infinity } = rule;
    const side = this.state.combatants.filter((other) => other.side === actor.side);
    const same = c.last?.name === move.name;
    switch (rule.rule) {
      case "user-hp": return Math.max(1, Math.floor((max * actor.hp) / actor.stats.hp));
      case "target-hp": return Math.max(1, Math.floor((max * target.hp) / target.stats.hp));
      case "low-hp": {
        // ASSUMPTION: the table of the official games, the workbook only says « plus puissant si peu de PV ».
        const left = Math.floor((48 * actor.hp) / actor.stats.hp);
        return left < 2 ? 200 : left < 5 ? 150 : left < 10 ? 100 : left < 17 ? 80 : left < 33 ? 40 : 20;
      }
      case "slower": return Math.min(max, Math.max(1, Math.floor((25 * effectiveSpeed(target)) / Math.max(1, effectiveSpeed(actor)))));
      case "faster": {
        // ASSUMPTION: the table of the official games.
        const ratio = effectiveSpeed(actor) / Math.max(1, effectiveSpeed(target));
        return ratio >= 4 ? 150 : ratio >= 3 ? 120 : ratio >= 2 ? 80 : ratio >= 1 ? 60 : 40;
      }
      case "target-mass": {
        // ASSUMPTION: the table of the official games; 60 for a Pokémon whose mass is unknown.
        const kg = target.massKg;
        if (!kg) return 60;
        return kg < 10 ? 20 : kg < 25 ? 40 : kg < 50 ? 60 : kg < 100 ? 80 : kg < 200 ? 100 : 120;
      }
      case "mass-ratio": {
        // ASSUMPTION: the table of the official games; 60 when a mass is unknown.
        if (!actor.massKg || !target.massKg) return 60;
        const ratio = actor.massKg / target.massKg;
        return ratio >= 5 ? 120 : ratio >= 4 ? 100 : ratio >= 3 ? 80 : ratio >= 2 ? 60 : 40;
      }
      case "raised-stages": return base + step * Object.values(actor.stages).reduce((sum, stage) => sum + Math.max(0, stage), 0);
      case "level": return actor.level + base;
      case "hits-taken": return Math.min(max, base + step * (c.hitsTaken ?? 0));
      case "fainted-allies": return base + step * side.filter((other) => other.hp <= 0 && !other.captured && !other.fled).length;
      case "team": return base * side.filter(remains).length;
      case "stockpile": return base * (c.stockpile ?? 0);
      case "streak-add": return Math.min(max, base + step * (same ? c.repeats ?? 0 : 0));
      case "streak-double": return Math.min(max, base * 2 ** (same ? c.streak ?? 0 : 0));
      default: return 0;
    }
  }

  private damageOf(use: Use, target: Combatant, hit: number): { result: DamageResult; physical: boolean } {
    const { actor, move, effects } = use;
    const c = actor.conditions;
    const uses = new Set(effects.flatMap((effect) => (effect.kind === "stat" ? [effect.use] : [])));
    const staged = (one: Combatant, name: Exclude<StageName, "accuracy" | "evasion">) => one.stats[name] * stageMultiplier(one.stages[name]);
    let physical = move.category === "Physique";
    let attack: number;
    if (uses.has("best")) {
      physical = staged(actor, "attack") >= staged(actor, "specialAttack");
      attack = Math.max(staged(actor, "attack"), staged(actor, "specialAttack"));
    } else if (uses.has("own-defense")) attack = staged(actor, "defense");
    else if (uses.has("target-attack")) attack = staged(target, "attack");
    else attack = staged(actor, physical ? "attack" : "specialAttack");
    const against = physical || uses.has("target-defense") ? "defense" : "specialDefense";
    const defense = uses.has("ignore-stages") ? target.stats[against] : staged(target, against);

    // What the fight adds to the multiplier of the game master.
    let bonus = actor.bonus * (c.helped ?? 1);
    if (use.type === "Électrique" && c.charged) bonus *= 2;
    if (this.state.terrain && use.type === "Psy" && isGrounded(actor)) bonus *= 1.3;
    const screens = this.state.sides[target.side].screens;
    if (target.side !== actor.side && (screens["Voile Aurore"] || screens[physical ? "Protection" : "Mur Lumière"])) bonus *= 0.5;
    bonus *= target.conditions.shield ?? 1;
    const hidden = target.conditions.charging?.hidden;
    if (hidden) bonus *= REACH[hidden][move.name] ?? 1;

    const boosted = effects.some((effect) => effect.kind === "weather-boost" && effect.weather === this.state.weather);
    const result = computeDamage({
      level: actor.level,
      // ASSUMPTION: the Attack of a burnt Pokémon is rounded down.
      attack: Math.floor(attack * (actor.status?.name === "Brûlure" ? BURN_ATTACK : 1)),
      power: this.powerOf(use, target, hit),
      moveType: use.type,
      defense: Math.floor(defense),
      defenderTypes: target.types,
      attackerTypes: actor.stabTypes ?? actor.types,
      bonus,
      weather: this.state.weather,
      effectiveness: this.effectivenessOf(use, target),
      ...(boosted ? { weatherFactor: 1.5 } : {}),
    });
    return { result, physical };
  }

  private holds(when: Condition, use: Use, target?: Combatant): boolean {
    const { actor } = use;
    const c = actor.conditions;
    const tc = target?.conditions;
    switch (when) {
      case "target-status": return Boolean(target?.status);
      case "target-poisoned": return target?.status?.name === "Poison" || target?.status?.name === "Poison grave";
      case "user-ailing": return ["Poison", "Poison grave", "Paralysie", "Brûlure"].includes(actor.status?.name ?? "");
      case "target-half": return Boolean(target && target.hp * 2 <= target.stats.hp);
      case "no-item": return !actor.item;
      case "target-hurt": return Boolean(tc?.hurts?.length);
      case "user-hurt": return Boolean(c.hurts?.length);
      case "after-target": return Boolean(tc?.acted);
      case "ally-fainted": return (this.state.sides[actor.side].fell ?? -1) >= this.number - 1;
      case "user-lowered": return Boolean(c.lowered);
      case "target-raised": return Boolean(tc?.raised);
      case "last-failed": return Boolean(c.last?.failed);
      case "any-weather": return this.state.weather !== "Rien";
      case "rain": return this.state.weather === "Pluie";
      case "sun": return this.state.weather === "Zénith";
      case "same-turn": return this.state.roundTurn === this.number;
      case "defense-curl": return Boolean(c.defenseCurl);
      case "psychic-terrain": return Boolean(this.state.terrain);
      case "target-fainted": return use.felled;
    }
  }

  private whoOf(on: Who, actor: Combatant, target?: Combatant): Combatant[] {
    const actives = this.state.combatants.filter(isActive);
    switch (on) {
      case "cible": return target ? [target] : [];
      case "lanceur": return actor.hp > 0 ? [actor] : [];
      case "alliés": return actives.filter((other) => other.side === actor.side && other !== actor);
      case "équipe": return actives.filter((other) => other.side === actor.side);
      case "tous": return actives;
    }
  }

  private help(one: Combatant, factor: number) {
    one.conditions.helped = (one.conditions.helped ?? 1) * factor;
    this.tell("effect", `Les capacités ${ofName(one.name)} sont renforcées ce tour.`, { target: one.id });
  }

  private focus(one: Combatant, effect: Extract<MoveEffect, { kind: "focus" }>) {
    if (one.conditions.focus) {
      this.tell("no-effect", `${one.name} est déjà concentré.`, { target: one.id });
      return;
    }
    one.conditions.focus = effect.dragon && one.types.includes("Dragon") ? effect.dragon : effect.stages;
    this.tell("effect", `${one.name} se concentre : ses coups critiques seront plus fréquents.`, { target: one.id });
  }

  /** A protection used again and again holds half as often each time (workbook: « Abri », « Détection »). */
  private holdsOn(use: Use): boolean {
    const c = use.actor.conditions;
    const streak = c.protectStreak ?? 0;
    if (!this.rolls(100 / 2 ** streak, use.move.name)) {
      this.tell("fail", `${use.move.name} échoue.`, { actor: use.actor.id, move: use.move.name });
      return false;
    }
    c.protectStreak = streak + 1;
    use.guarded = true;
    return true;
  }

  /** What the move does to a Pokémon it reached: at each hit of a move that deals damage. */
  private affect(use: Use, target: Combatant) {
    const { actor, move } = use;
    const tc = target.conditions;
    const details = { actor: actor.id, target: target.id, move: move.name };
    const foe = target.side !== actor.side;
    for (const effect of use.effects) {
      if (target.hp <= 0) return;
      switch (effect.kind) {
        case "status": {
          if ((effect.on ?? "cible") !== "cible") break;
          if (effect.when && !this.holds(effect.when, use, target)) break;
          // Only between a male and a female; a sex that is not known does not prevent it.
          if (effect.sex && actor.sex && target.sex && actor.sex === target.sex) {
            if (effect.chance >= 100) this.tell("no-effect", `${target.name} y reste insensible.`, details);
            break;
          }
          if (this.rolls(effect.chance, `Effet : ${effect.status}`)) this.giveStatus(target, effect.status, actor);
          break;
        }
        case "status-among":
          if (this.rolls(effect.chance, "Effet : statut")) this.giveStatus(target, effect.statuses[this.dice.roll(effect.statuses.length, "Statut tiré") - 1], actor);
          break;
        case "flinch":
          // Only a Pokémon that has still to play can lose its turn.
          if (!tc.acted && this.rolls(effect.chance, "Effet : peur")) {
            tc.flinched = true;
            this.tell("effect", `${target.name} a peur.`, details);
          }
          break;
        case "stages":
          if (effect.on !== "cible") break;
          if (effect.when && !this.holds(effect.when, use, target)) break;
          if (this.rolls(effect.chance ?? 100, `Effet : ${stageLabel(effect.changes)}`)) this.changeStages(target, effect.changes, actor);
          break;
        case "cure":
          if (effect.on === "cible") this.cure(target, effect.status);
          break;
        case "trap":
          if (!tc.trapped) {
            const left = this.dice.range(4, 5, "Durée du piège");
            tc.trapped = { left, fraction: effect.fraction, by: actor.id };
            this.tell("effect", `${target.name} est pris au piège pour ${left} tours.`, details);
          }
          break;
        case "seed":
          if (tc.seeded) this.tell("no-effect", `${target.name} est déjà infecté.`, details);
          else {
            tc.seeded = { by: actor.id, side: actor.side };
            this.tell("effect", `${target.name} est infecté : il perdra des PV à chaque tour.`, details);
          }
          break;
        case "pepper":
          if (tc.peppered) this.tell("no-effect", `${target.name} est déjà couvert de piments.`, details);
          else {
            tc.peppered = true;
            this.tell("effect", `${target.name} est couvert de piments.`, details);
          }
          break;
        case "syrup":
          tc.syrup = 3;
          this.tell("effect", `${target.name} est englué : sa Vitesse baissera pendant 3 tours.`, details);
          break;
        case "yawn":
          if (target.status || tc.yawn) this.tell("no-effect", `${target.name} ne peut pas s'assoupir.`, details);
          else if (foe && this.state.sides[target.side].screens["Rune Protect"]) this.tell("no-effect", `Rune Protect protège ${target.name}.`, details);
          else {
            tc.yawn = 2;
            this.tell("effect", `${target.name} bâille : il s'endormira à la fin du prochain tour.`, details);
          }
          break;
        case "binds":
          tc.bound = actor.id;
          if (effect.both) actor.conditions.bound = target.id;
          this.tell("effect", effect.both ? `${actor.name} et ${target.name} ne peuvent plus quitter le combat.` : `${target.name} ne peut plus quitter le combat.`, details);
          break;
        case "restrict":
          this.restrict(use, target, effect);
          break;
        case "last": {
          const at = this.queue.findIndex((entry) => entry.actor === target);
          if (at < 0) this.tell("fail", `${move.name} échoue : ${target.name} a déjà joué.`, details);
          else {
            this.queue.push(...this.queue.splice(at, 1));
            this.tell("effect", `${target.name} jouera en dernier.`, details);
          }
          break;
        }
        case "item":
          if (effect.rule === "swap") {
            if (!actor.item && !target.item) break;
            [actor.item, target.item] = [target.item, actor.item];
            this.tell("effect", `${actor.name} et ${target.name} échangent leurs objets.`, details);
          } else if (!target.item) break;
          else if (effect.rule === "remove") {
            this.tell("effect", `${target.name} perd son objet (${target.item}).`, details);
            target.item = null;
          } else if (!actor.item) {
            actor.item = target.item;
            target.item = null;
            this.tell("effect", `${actor.name} vole l'objet ${ofName(target.name)} (${actor.item}).`, details);
          }
          break;
        case "types":
          if (effect.on === "cible") this.changeTypes(target, effect);
          break;
        case "retypes":
          tc.retyped = effect.type;
          this.tell("effect", `La prochaine capacité ${ofName(target.name)} sera de type ${effect.type}.`, details);
          break;
        case "grounds":
          if (!tc.grounded) {
            tc.grounded = true;
            delete tc.levitates;
            this.tell("effect", `${target.name} est cloué au sol : les capacités Sol l'atteignent.`, details);
          }
          break;
        case "stats":
          this.shareStats(use, target, effect.rule);
          break;
        case "copy": {
          if (effect.rule !== "mimic") break;
          const copied = tc.last && tc.last.move >= 0 ? target.moves[tc.last.move] : undefined;
          if (use.called || use.index < 0 || !copied || actor.moves.some((known) => known.name === copied.name)) {
            this.tell("fail", `${move.name} échoue.`, details);
            break;
          }
          actor.moves[use.index] = { ...copied };
          this.tell("effect", `${actor.name} copie ${copied.name} pour la durée du combat.`, details);
          break;
        }
        case "balance": {
          const even = Math.floor((actor.hp + target.hp) / 2);
          actor.hp = Math.min(actor.stats.hp, even);
          target.hp = Math.min(target.stats.hp, even);
          this.tell("effect", `Les PV ${ofName(actor.name)} et ${ofName(target.name)} s'équilibrent (${actor.hp} et ${target.hp}).`, details);
          break;
        }
        case "aim":
          actor.conditions.aimed = target.id;
          this.tell("effect", `${actor.name} vise ${target.name} : sa prochaine capacité le touchera.`, details);
          break;
        case "help":
          if (effect.on === "cible") this.help(target, effect.factor);
          break;
        case "heal":
          if (effect.on === "cible" && typeof effect.fraction === "number") this.heal(target, share(target, effect.fraction));
          break;
        case "focus":
          if (effect.on === "cible") this.focus(target, effect);
          break;
        case "berry": {
          if (effect.rule !== "fetch") break;
          const good = this.dice.roll(2, "Baie Oran (1 : bonne, 2 : pourrie)") === 1;
          const amount = ORAN_HP + this.dice.roll(ORAN_DIE, `Baie Oran (${ORAN_HP} + 1d${ORAN_DIE})`);
          if (good) this.heal(target, amount);
          else this.lose(target, amount, "damage", "baie pourrie");
          break;
        }
        case "curse":
          // A Spectre Pokémon gives half its HP to curse its target.
          if (this.giveStatus(target, "Malédiction", actor)) this.lose(actor, share(actor, 1 / 2), "damage", "Malédiction");
          break;
        default:
          break;
      }
    }
  }

  /** What the target may no longer do. `turns`: one more when it already played this turn, which then does not count. */
  private restrict(use: Use, target: Combatant, effect: Extract<MoveEffect, { kind: "restrict" }>) {
    const { actor, move } = use;
    const tc = target.conditions;
    const details = { actor: actor.id, target: target.id, move: move.name };
    const turns = (count: number) => (tc.acted ? count + 1 : count);
    switch (effect.rule) {
      case "taunt":
        tc.taunt = turns(effect.turns ?? 3);
        this.tell("effect", `${target.name} ne peut plus utiliser que des capacités qui infligent des dégâts (${effect.turns ?? 3} tours).`, details);
        break;
      case "encore": {
        const last = tc.last;
        if (!last || last.move < 0 || tc.encore) {
          this.tell("fail", `${move.name} échoue.`, details);
          break;
        }
        tc.encore = { move: last.move, left: effect.turns ?? 3 };
        this.tell("effect", `${target.name} doit réutiliser ${last.name} ${effect.turns ?? 3} fois.`, details);
        break;
      }
      case "disable": {
        const last = tc.last;
        if (!last || tc.disabled) {
          this.tell("fail", `${move.name} échoue.`, details);
          break;
        }
        tc.disabled = { name: last.name, left: turns(effect.turns ?? 4) };
        this.tell("effect", `${target.name} ne peut plus utiliser ${last.name} (${effect.turns ?? 4} tours).`, details);
        break;
      }
      case "torment":
        tc.torment = true;
        this.tell("effect", `${target.name} ne peut plus utiliser deux fois de suite la même capacité.`, details);
        break;
      case "silence":
        tc.silenced = turns(effect.turns ?? 2);
        this.tell("effect", `${target.name} ne peut plus utiliser de capacité sonore (${effect.turns ?? 2} tours).`, details);
        break;
      case "heal-block":
        tc.healBlock = turns(effect.turns ?? 2);
        this.tell("effect", `${target.name} ne peut plus être soigné (${effect.turns ?? 2} tours).`, details);
        break;
      case "half-turns":
        if (tc.halfTurns) this.tell("no-effect", `${target.name} n'agit déjà qu'un tour sur deux.`, details);
        else {
          tc.halfTurns = "skip";
          this.tell("effect", `${target.name} n'agira plus qu'un tour sur deux.`, details);
        }
        break;
      case "no-sleep":
        // « Pluie de bonbons »: neither its user nor its target can fall asleep.
        tc.awake = true;
        actor.conditions.awake = true;
        this.tell("effect", `${actor.name} et ${target.name} ne peuvent plus s'endormir.`, details);
        break;
    }
  }

  /** A move sets a statistic itself, until the end of the fight: what it won or lost is noted, for another form to keep it. */
  private setStat(one: Combatant, name: StatName, value: number) {
    const gains = ((one.conditions.lasting ??= {}).stats ??= {});
    gains[name] = (gains[name] ?? 0) + value - one.stats[name];
    one.stats[name] = value;
  }

  /** What a move changes in the statistics of its user and of its target, or in their stages. */
  private shareStats(use: Use, target: Combatant, rule: Extract<MoveEffect, { kind: "stats" }>["rule"]) {
    const { actor, move } = use;
    const details = { actor: actor.id, target: target.id, move: move.name };
    const swap = (names: StageName[]) => {
      for (const name of names) [actor.stages[name], target.stages[name]] = [target.stages[name], actor.stages[name]];
    };
    const average = (first: "attack" | "defense", second: "specialAttack" | "specialDefense") => {
      for (const name of [first, second] as const) {
        const even = Math.floor((actor.stats[name] + target.stats[name]) / 2);
        this.setStat(actor, name, even);
        this.setStat(target, name, even);
      }
    };
    switch (rule) {
      case "share-attack":
        average("attack", "specialAttack");
        this.tell("effect", `${actor.name} et ${target.name} partagent leur Attaque et leur Attaque Spéciale.`, details);
        break;
      case "share-defense":
        average("defense", "specialDefense");
        this.tell("effect", `${actor.name} et ${target.name} partagent leur Défense et leur Défense Spéciale.`, details);
        break;
      case "swap-stages":
        swap(Object.keys(NO_STAGES) as StageName[]);
        this.tell("effect", `${actor.name} et ${target.name} échangent leurs changements de statistiques.`, details);
        break;
      case "swap-attack-stages":
        swap(["attack", "specialAttack"]);
        this.tell("effect", `${actor.name} et ${target.name} échangent leurs changements d'Attaque et d'Attaque Spéciale.`, details);
        break;
      case "swap-defense-stages":
        swap(["defense", "specialDefense"]);
        this.tell("effect", `${actor.name} et ${target.name} échangent leurs changements de Défense et de Défense Spéciale.`, details);
        break;
      case "swap-speed": {
        const { speed } = actor.stats;
        this.setStat(actor, "speed", target.stats.speed);
        this.setStat(target, "speed", speed);
        this.tell("effect", `${actor.name} et ${target.name} échangent leur Vitesse.`, details);
        break;
      }
      case "copy-stages":
        actor.stages = { ...target.stages };
        this.tell("effect", `${actor.name} copie les changements de statistiques ${ofName(target.name)}.`, details);
        break;
      case "reset-target":
        target.stages = { ...NO_STAGES };
        this.tell("effect", `Les changements de statistiques ${ofName(target.name)} sont annulés.`, details);
        break;
      case "invert":
        for (const name of Object.keys(NO_STAGES) as StageName[]) target.stages[name] = target.stages[name] === 0 ? 0 : -target.stages[name];
        this.tell("effect", `Les changements de statistiques ${ofName(target.name)} sont inversés.`, details);
        break;
      default:
        break;
    }
  }

  /** After the move: what it does to its user and to the field, once; then what the journal still owes. */
  private conclude(use: Use) {
    const { actor, move, effects } = use;
    const c = actor.conditions;
    const first = use.targets[0];
    const details = { actor: actor.id, ...(first && CHOSEN.has(use.aim) ? { target: first.id } : {}), move: move.name };
    for (const effect of effects) this.settle(use, effect, details);

    if (use.landed && !use.called && effectOf(effects, "recharge")) c.recharging = true;
    const lock = effectOf(effects, "lock");
    if (lock && !use.called) {
      if (c.locked) {
        c.locked.left -= 1;
        const over = c.locked.left <= 0;
        if (over || !use.landed) {
          const { confuses } = c.locked;
          delete c.locked;
          // The count of the hits in a row starts again (« Roulade »).
          c.streak = 0;
          if (over && confuses) this.giveStatus(actor, "Confusion");
        }
      } else if (use.landed && actor.hp > 0) {
        const [least, most] = lock.turns;
        const total = least === most ? least : this.dice.range(least, most, `Durée : ${move.name}`);
        if (total > 1 && first) {
          c.locked = {
            move: use.index, target: first.id, left: total - 1,
            ...(lock.confuses ? { confuses: true as const } : {}), ...(lock.noSleep ? { noSleep: true as const } : {}),
          };
          this.tell("effect", `${actor.name} ne peut plus s'arrêter : ${move.name} pendant ${total} tours.`, details);
        }
        // Nobody sleeps through « Brouhaha ».
        if (lock.noSleep) for (const other of this.state.combatants) if (isActive(other)) this.cure(other, "Sommeil");
      }
    }

    // A series that ends, or never started: the count of the hits in a row starts again (« Roulade » goes back to 30).
    const ended = Boolean(lock) && !c.locked;
    this.remember(use, use.landed);
    if (ended) c.streak = 0;
    if (use.damaging && use.type === "Électrique" && !effectOf(effects, "charged")) delete c.charged;
    if (effects.some((effect) => effect.kind === "times" && effect.when === "same-turn")) this.state.roundTurn = this.number;

    this.faint(actor);
    if (use.landed && move.effect) this.tell("effect", `Effet à appliquer par le meneur : ${move.effect}`, details);
    // Dice that changed nothing (an effect that did not happen) are written all the same, under the move they are of.
    else if (this.told < this.dice.rolls.length) this.tell("effect", use.damaging ? "Pas d'effet supplémentaire." : `${move.name} réussit.`, details);
    if (use.landed && actor.hp > 0 && effectOf(effects, "switch")) this.switchOut(actor);
  }

  /** One effect on the user or on the field. What the move costs is paid whether it lands or not. */
  private settle(use: Use, effect: MoveEffect, details: Partial<BattleEvent>) {
    const { actor, move } = use;
    const { state } = this;
    const c = actor.conditions;
    if (effect.kind === "pay") {
      this.lose(actor, share(actor, effect.fraction), "damage", move.name);
      return;
    }
    if (effect.kind === "faints") {
      actor.hp = 0;
      return;
    }
    if (effect.kind === "crash") {
      if (!use.landed) this.lose(actor, share(actor, effect.fraction), "damage", "attaque manquée");
      return;
    }
    if (!use.landed) return;
    switch (effect.kind) {
      case "status":
        if (effect.on === "lanceur" && this.rolls(effect.chance, `Effet : ${effect.status}`)) this.giveStatus(actor, effect.status);
        break;
      case "stages":
        if (effect.on === "cible") break;
        if (effect.when && !this.holds(effect.when, use, use.targets[0])) break;
        if (!this.rolls(effect.chance ?? 100, `Effet : ${stageLabel(effect.changes)}`)) break;
        for (const one of this.whoOf(effect.on, actor)) this.changeStages(one, effect.changes, actor);
        break;
      case "random-stage": {
        const names = Object.keys(NO_STAGES) as StageName[];
        this.changeStages(actor, { [names[this.dice.roll(names.length, move.name) - 1]]: effect.amount });
        break;
      }
      case "cure":
        if (effect.on !== "cible") for (const one of this.whoOf(effect.on, actor)) this.cure(one, effect.status);
        break;
      case "stats":
        if (effect.rule === "swap-own") {
          const { attack, defense } = actor.stats;
          this.setStat(actor, "attack", defense);
          this.setStat(actor, "defense", attack);
          this.tell("effect", `${actor.name} échange son Attaque et sa Défense.`, details);
        } else if (effect.rule === "reset-all") {
          for (const other of state.combatants) if (isActive(other)) other.stages = { ...NO_STAGES };
          this.tell("field", "Tous les changements de statistiques sont annulés.", details);
        }
        break;
      case "drain":
        if (use.dealt > 0) this.heal(actor, Math.max(1, Math.floor(use.dealt * (use.struck > 1 && effect.several ? effect.several : effect.fraction))), true);
        break;
      case "recoil":
        if (use.dealt > 0) this.lose(actor, Math.max(1, Math.floor(use.dealt * effect.fraction)), "damage", "contrecoup");
        break;
      case "heal": {
        if (effect.on === "cible") break;
        if (effect.fraction === "full-rest") {
          this.rest(use, details);
          break;
        }
        const part = this.healShare(effect.fraction, actor);
        for (const one of this.whoOf(effect.on, actor)) this.heal(one, share(one, part));
        break;
      }
      case "weather":
        this.setWeather(effect.weather, details);
        break;
      case "terrain":
        if (state.terrain) this.tell("fail", `${effect.terrain} est déjà là.`, details);
        else {
          state.terrain = { name: effect.terrain, left: FIELD_TURNS };
          this.tell("field", `${effect.terrain} s'étend sur le terrain pour ${FIELD_TURNS} tours.`, details);
        }
        break;
      case "trick-room":
        if (state.trickRoom) {
          delete state.trickRoom;
          this.tell("field", "L'ordre des tours redevient normal.", details);
        } else {
          state.trickRoom = FIELD_TURNS;
          this.tell("field", `Les plus lents jouent en premier pendant ${FIELD_TURNS} tours.`, details);
        }
        break;
      case "protect":
        if (effect.variant === "wide") {
          state.sides[actor.side].wideGuard = true;
          this.tell("field", `Garde Large protège le camp ${ofName(actor.name)} ce tour.`, details);
        } else if (this.holdsOn(use)) {
          c.protect = effect.variant ?? "plain";
          this.tell("effect", `${actor.name} se protège.`, details);
        }
        break;
      case "endure":
        if (this.holdsOn(use)) {
          c.endure = true;
          this.tell("effect", `${actor.name} se prépare à tenir bon.`, details);
        }
        break;
      case "screen": {
        const screens = state.sides[actor.side].screens;
        if (screens[effect.screen]) this.tell("fail", `${effect.screen} est déjà en place.`, details);
        else {
          screens[effect.screen] = FIELD_TURNS;
          this.tell("field", `${effect.screen} protège le camp ${ofName(actor.name)} pendant ${FIELD_TURNS} tours.`, details);
        }
        break;
      }
      case "hazard": {
        const hazards = state.sides[otherSide(actor.side)].hazards;
        const layers = hazards[effect.hazard] ?? 0;
        if (layers >= HAZARD_LAYERS[effect.hazard]) this.tell("fail", `${effect.hazard} ne peut plus être posé.`, details);
        else {
          hazards[effect.hazard] = layers + 1;
          this.tell("field", `${effect.hazard} est posé dans le camp adverse${layers > 0 ? ` (${layers + 1} couches)` : ""}.`, details);
        }
        break;
      }
      case "clears":
        if (effect.what === "own") {
          delete c.trapped;
          delete c.seeded;
          delete c.bound;
          state.sides[actor.side].hazards = {};
          this.tell("field", `${actor.name} se libère de ce qui le retenait, et des pièges posés dans son camp.`, details);
        } else {
          for (const side of SIDES) {
            state.sides[side].hazards = {};
            if (effect.what === "defog") state.sides[side].screens = {};
          }
          if (effect.what === "defog") delete state.terrain;
          else for (const other of state.combatants) delete other.conditions.substitute;
          this.tell("field", effect.what === "defog" ? "Les pièges, les écrans et les champs disparaissent." : "Les pièges et les clones disparaissent.", details);
        }
        break;
      case "regen": {
        const key = effect.rule === "ring" ? "ring" : "rooted";
        if (c[key]) this.tell("fail", `${move.name} échoue.`, details);
        else {
          c[key] = true;
          this.tell("effect", effect.rule === "ring" ? `${actor.name} s'entoure d'un anneau d'eau.` : `${actor.name} s'enracine : il ne peut plus quitter le combat.`, details);
        }
        break;
      }
      case "substitute": {
        const cost = effect.cost ? share(actor, effect.cost) : 0;
        if (c.substitute) {
          this.tell("fail", `${actor.name} a déjà un clone.`, details);
          break;
        }
        if (cost >= actor.hp) {
          this.tell("fail", `${actor.name} n'a pas assez de PV.`, details);
          break;
        }
        actor.hp -= cost;
        c.substitute = { hp: share(actor, effect.hail && state.weather === "Grêle" ? effect.hail : effect.fraction), ...(effect.melts ? { melts: true as const } : {}) };
        this.tell("effect", `${actor.name} crée un clone de ${c.substitute.hp} PV${cost > 0 ? ` contre ${cost} PV` : ""}.`, details);
        break;
      }
      case "curse":
        if (!actor.types.includes("Spectre")) this.changeStages(actor, { speed: -1, attack: 1, defense: 1 });
        break;
      case "perish": {
        const doomed = state.combatants.filter((other) => isActive(other) && !other.conditions.perish && !(effect.spares && other.types.includes(effect.spares)));
        if (doomed.length === 0) {
          this.tell("fail", `${move.name} échoue.`, details);
          break;
        }
        // One more than the three turns: the end of this turn takes the first one.
        for (const other of doomed) other.conditions.perish = 4;
        this.tell("field", `${listOf(doomed.map((other) => other.name))} ${doomed.length > 1 ? "tomberont" : "tombera"} K.O. dans 3 tours, à moins de quitter le combat.`, details);
        break;
      }
      case "wish": {
        const side = state.sides[actor.side];
        if (side.wish) this.tell("fail", `${move.name} échoue : un vœu est déjà fait.`, details);
        else {
          side.wish = { on: this.number + 1, amount: share(actor, 1 / 2), by: actor.id };
          this.tell("field", `${actor.name} fait un vœu.`, details);
        }
        break;
      }
      case "healing-wish":
        if (!state.combatants.some((other) => other.side === actor.side && other.owner === actor.owner && other !== actor && mayEnter(state, other))) {
          this.tell("fail", `${move.name} échoue : personne n'attend en réserve.`, details);
          break;
        }
        state.sides[actor.side].healingWish = true;
        actor.hp = 0;
        this.tell("field", `${actor.name} se sacrifie : le prochain Pokémon de son camp entrera soigné.`, details);
        break;
      case "destiny-bond":
        c.destiny = true;
        this.tell("effect", `${actor.name} lie son destin à celui qui le mettra K.O.`, details);
        break;
      case "imprison":
        c.imprisons = true;
        this.tell("effect", `Les adversaires ${ofName(actor.name)} ne peuvent plus utiliser les capacités qu'il connaît.`, details);
        break;
      case "center":
        c.center = true;
        this.tell("effect", `${actor.name} attire les capacités adverses.`, details);
        break;
      case "coins":
        this.state.sides[actor.side].coins = true;
        this.tell("field", `Les PtdR gagnés à la fin du combat seront doublés.`, details);
        break;
      case "help":
        if (effect.on === "alliés") for (const ally of this.whoOf("alliés", actor)) this.help(ally, effect.factor);
        break;
      case "charged":
        c.charged = true;
        this.tell("effect", `${actor.name} se charge : sa prochaine capacité Électrique sera deux fois plus puissante.`, details);
        break;
      case "focus":
        if (effect.on !== "cible") for (const one of this.whoOf(effect.on, actor)) this.focus(one, effect);
        break;
      case "levitate":
        for (const one of this.whoOf(effect.on, actor)) {
          one.conditions.levitates = FIELD_TURNS;
          this.tell("effect", `${one.name} lévite pendant ${FIELD_TURNS} tours : les capacités Sol ne l'atteignent plus.`, { target: one.id });
        }
        break;
      case "stockpile":
        if ((c.stockpile ?? 0) >= 3) this.tell("fail", `${move.name} échoue : trois stockages au plus.`, details);
        else {
          c.stockpile = (c.stockpile ?? 0) + 1;
          this.tell("effect", `${actor.name} stocke (${c.stockpile} sur 3).`, details);
          this.changeStages(actor, { defense: 1, specialDefense: 1 });
        }
        break;
      case "unstock":
        delete c.stockpile;
        break;
      case "berry":
        if (effect.rule !== "sniff") break;
        // A berry for its status first; else a Baie Oran.
        if (!this.cure(actor)) this.heal(actor, ORAN_HP + this.dice.roll(ORAN_DIE, `Baie Oran (${ORAN_HP} + 1d${ORAN_DIE})`));
        break;
      case "shield":
        c.shield = effect.factor;
        this.tell("effect", `${actor.name} se met en garde : les prochains dégâts qu'il subira seront réduits.`, details);
        break;
      case "defense-curl":
        c.defenseCurl = true;
        break;
      case "types":
        if (effect.on === "lanceur") this.changeTypes(actor, effect);
        break;
      default:
        break;
    }
  }

  /** The part of its maximum HP a Pokémon gets back. */
  private healShare(fraction: number | "weather" | "synthesis" | "stockpile", actor: Combatant): number {
    const { weather, night } = this.state;
    if (typeof fraction === "number") return fraction;
    if (fraction === "stockpile") return [0, 1 / 4, 1 / 2, 1][Math.min(3, actor.conditions.stockpile ?? 0)];
    if (weather === "Zénith") return 2 / 3;
    if (weather !== "Rien") return 1 / 4;
    return fraction === "synthesis" && night ? 1 / 3 : 1 / 2;
  }

  /** « Repos »: all its HP, and it falls asleep whatever its status was. */
  private rest(use: Use, details: Partial<BattleEvent>) {
    const { actor, move } = use;
    const c = actor.conditions;
    const reason = actor.hp >= actor.stats.hp ? "ses PV sont déjà au maximum"
      : c.healBlock ? `${actor.name} ne peut pas être soigné`
      : c.awake || this.noSleep() ? `${actor.name} ne peut pas s'endormir` : null;
    if (reason) {
      this.tell("fail", `${move.name} échoue : ${reason}.`, details);
      return;
    }
    actor.hp = actor.stats.hp;
    actor.status = { name: "Sommeil", turns: REST_TURNS };
    this.tell("heal", `${actor.name} récupère tous ses PV et s'endort.`, { target: actor.id, status: "Sommeil" });
  }

  // ——— The end of the turn ———

  /** A move used turns ago lands (« Prescience »). */
  private land(item: { by: string; target: string; move: Move }) {
    const actor = this.find(item.by);
    const target = this.find(item.target);
    if (!actor || !target || !isActive(target)) return;
    const move: Move = { ...item.move, effects: (item.move.effects ?? []).filter((effect) => effect.kind !== "future") };
    this.tell("move", `${move.name} ${ofName(actor.name)} frappe ${target.name}.`, { actor: actor.id, target: target.id, move: move.name });
    const use: Use = {
      actor, move, index: STRUGGLE, action: { kind: "move", actor: actor.id, move: STRUGGLE, target: target.id }, effects: move.effects ?? NONE,
      called: true, aim: "adversaire", targets: [target], type: move.type, damaging: true, landed: false, dealt: 0, struck: 0, felled: false,
    };
    this.strike(use, target);
  }

  private endOfTurn() {
    const { state } = this;
    const due = (state.future ?? []).filter((item) => item.on <= this.number);
    if (state.future) {
      state.future = state.future.filter((item) => item.on > this.number);
      if (state.future.length === 0) delete state.future;
    }
    for (const item of due) this.land(item);

    for (const name of SIDES) {
      const side = state.sides[name];
      if (!side.wish || side.wish.on > this.number) continue;
      const { by, amount } = side.wish;
      delete side.wish;
      // The wish is for the Pokémon in the fight then, whoever made it.
      const maker = this.find(by);
      const receiver = maker && isActive(maker) ? maker : state.combatants.find((combatant) => combatant.side === name && isActive(combatant));
      if (!receiver) continue;
      this.tell("field", `Le vœu ${ofName(maker?.name ?? "son camp")} se réalise.`, { target: receiver.id });
      this.heal(receiver, amount);
    }

    // Statuses, then the weather, then what the moves left on each Pokémon.
    for (const combatant of state.combatants) {
      if (!isActive(combatant)) continue;
      const c = combatant.conditions;
      const max = combatant.stats.hp;
      if (combatant.status) {
        this.lose(combatant, statusDamage(combatant.status.name, max, combatant.status.turns), "status-damage", combatant.status.name, combatant.status.name);
        if (combatant.status.name === "Poison grave") combatant.status.turns += 1;
      }
      if (combatant.volatile.Malédiction !== undefined) {
        combatant.volatile.Malédiction += 1;
        this.lose(combatant, statusDamage("Malédiction", max), "status-damage", "Malédiction", "Malédiction");
      }
      this.lose(combatant, weatherDamage(state.weather, combatant.types, max), "weather-damage", state.weather);
      if (c.trapped) {
        this.lose(combatant, share(combatant, c.trapped.fraction), "status-damage", "piège");
        if ((c.trapped.left -= 1) <= 0) {
          delete c.trapped;
          if (combatant.hp > 0) this.tell("status-end", `${combatant.name} est libéré du piège.`, { target: combatant.id });
        }
      }
      if (c.seeded) {
        const taken = this.lose(combatant, hpFraction(max, 8), "status-damage", "Vampigraine");
        // The HP go to the Pokémon in the place of the one that sowed, whichever it is now.
        const sower = this.find(c.seeded.by);
        const side = c.seeded.side;
        const receiver = sower && isActive(sower) ? sower : state.combatants.find((other) => other.side === side && isActive(other));
        if (receiver && taken > 0) this.heal(receiver, taken, true);
      }
      if (c.peppered && combatant.hp > 0) {
        if (combatant.types.includes("Feu")) this.heal(combatant, hpFraction(max, 8), true);
        else this.lose(combatant, hpFraction(max, 8), "status-damage", "Piments");
      }
      if (combatant.hp > 0) {
        if (c.ring) this.heal(combatant, hpFraction(max, 16), true);
        if (c.rooted) this.heal(combatant, hpFraction(max, 16), true);
      }
      if (c.syrup && combatant.hp > 0) {
        this.changeStages(combatant, { speed: -1 });
        if ((c.syrup -= 1) <= 0) delete c.syrup;
      }
      if (c.yawn && combatant.hp > 0 && (c.yawn -= 1) <= 0) {
        delete c.yawn;
        if (!combatant.status) this.giveStatus(combatant, "Sommeil");
      }
      if (c.perish && combatant.hp > 0) {
        c.perish -= 1;
        if (c.perish <= 0) {
          delete c.perish;
          combatant.hp = 0;
          this.tell("effect", `${combatant.name} succombe au requiem.`, { target: combatant.id });
        } else this.tell("effect", `Requiem : ${combatant.name} tombera K.O. dans ${c.perish} tour${c.perish > 1 ? "s" : ""}.`, { target: combatant.id });
      }
      this.faint(combatant);
    }

    // What runs out.
    for (const name of SIDES) {
      const { screens } = state.sides[name];
      for (const screen of Object.keys(screens) as Screen[]) {
        const left = (screens[screen] ?? 0) - 1;
        if (left > 0) screens[screen] = left;
        else {
          delete screens[screen];
          this.tell("field", `${screen} prend fin (${name === "joueurs" ? "camp des joueurs" : "camp adverse"}).`);
        }
      }
    }
    if (state.weatherTurns !== undefined && (state.weatherTurns -= 1) <= 0) {
      state.weather = state.zoneWeather ?? "Rien";
      delete state.weatherTurns;
      delete state.zoneWeather;
      this.tell("field", state.weather === "Rien" ? "La météo redevient normale." : `La météo redevient ${state.weather}.`);
    }
    if (state.terrain && (state.terrain.left -= 1) <= 0) {
      this.tell("field", `${state.terrain.name} prend fin.`);
      delete state.terrain;
    }
    if (state.trickRoom !== undefined && (state.trickRoom -= 1) <= 0) {
      delete state.trickRoom;
      this.tell("field", "L'ordre des tours redevient normal.");
    }
    for (const combatant of state.combatants) {
      if (!isActive(combatant)) continue;
      const c = combatant.conditions;
      for (const [key, text] of COUNTDOWNS) {
        const left = c[key];
        if (left === undefined) continue;
        if (left > 1) c[key] = left - 1;
        else {
          delete c[key];
          this.tell("status-end", `${combatant.name} ${text}.`, { target: combatant.id });
        }
      }
      if (c.disabled && (c.disabled.left -= 1) <= 0) {
        this.tell("status-end", `${combatant.name} peut de nouveau utiliser ${c.disabled.name}.`, { target: combatant.id });
        delete c.disabled;
      }
    }
  }
}

/**
 * Plays one turn: the Pokémon that flee leave first, then the moves are played by priority and Speed, then statuses,
 * weather and what the moves left take their toll. `dice`: other dice than those of the fight (results rolled on the
 * table, or a test). The state it is given is never changed.
 */
export function playTurn(previous: BattleState, actions: readonly BattleAction[], dice?: Dice): BattleState {
  if (previous.outcome) throw new Error("Ce combat est terminé.");
  return new Turn(previous, dice).play(actions);
}

/**
 * A turn played to see what the moves would deal, for the damage calculator (questionnaire 162, 28/12/2026): as
 * `playTurn` plays it, with the same rules, but each hit is told whole and takes no HP — every hit of a move is
 * played, and none is cut down to the HP its target has left. What it gives is not a fight to go on with: only its
 * journal is read. The dice are always given: those of the calculator choose what each roll gives.
 */
export function rehearseTurn(previous: BattleState, actions: readonly BattleAction[], dice: Dice): BattleState {
  if (previous.outcome) throw new Error("Ce combat est terminé.");
  return new Turn(previous, dice, true).play(actions);
}
