/**
 * What a fight is made of (DOCUMENT_CODAGE.md, « Slice verticale 2 — Combat minimal »): plain data, saved as they are.
 * battle.ts plays it, turn by turn.
 */
import { randomSeed, type DiceRoll } from "../dice";
import type { Weather } from "../rules/damage";
import { isMajorStatus, paralysedSpeed, type MajorStatus, type StatusName, type VolatileStatus } from "../rules/status";
import { stageMultiplier, statsAtLevel, type Stats } from "../rules/stats";
import type { Aim, Hazard, Hidden, MoveEffect, Screen, StageName } from "./moveEffect";

export type MoveCategory = "Physique" | "Spéciale" | "Statut";

export interface Move {
  name: string;
  type: string;
  category: MoveCategory;
  /** Power of each hit; 0 for a move that deals no damage, or whose power is worked out in the fight. */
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
  /** What the fight plays by itself, besides the damage (moveEffect.ts). */
  effects?: MoveEffect[];
  /** Whom it is aimed at; one opponent when left out. */
  aim?: Aim;
  /** For a move aimed at an opponent: how many it may hit. */
  upTo?: number;
  /** The power is divided by the number of Pokémon aimed at. */
  split?: boolean;
  /** A move made of sound: « Exécu-Son » forbids it. */
  sound?: boolean;
  /** What the workbook says the move does and the fight does not play: the game master applies it by hand. */
  effect?: string;
  /** What the workbook says the move does, whole: shown with the move. */
  description?: string;
}

/** A Pokémon knows four moves at most in a fight. */
export const MAX_MOVES = 4;

export type Side = "joueurs" | "adversaires";
export const SIDES: readonly Side[] = ["joueurs", "adversaires"];
/** « Autre objet »: an item the fight plays nothing of, but that a move may take, swap or count. */
export type HeldItem = "Loupe" | "Griffe Rasoir" | "Autre objet";
export const HELD_ITEMS: readonly HeldItem[] = ["Loupe", "Griffe Rasoir", "Autre objet"];
export type Stages = Record<StageName, number>;
/** This role-play has no Pokémon without a sex (decision of 26/12/2026). */
export type CombatantSex = "m" | "f";
export type Season = "printemps" | "été" | "automne" | "hiver";

/** What holds for a Pokémon in a fight besides its statuses: all of it but `lasting` ends when it goes back in reserve. */
export interface Conditions {
  // ——— This turn only ———
  /** It played, or lost its turn. */
  acted?: true;
  /** Afraid: it loses its turn. */
  flinched?: true;
  /** Nothing reaches it; the cost of a physical move that is stopped. */
  protect?: "plain" | "poison" | "speed" | "burn";
  /** It keeps 1 HP. */
  endure?: true;
  /** The HP it lost to moves this turn, oldest first: who dealt them, how many, with a physical move or not. */
  hurts?: Array<{ by: string; damage: number; physical: boolean }>;
  /** Its stages went up; down. */
  raised?: true;
  lowered?: true;
  /** Its moves are that many times stronger. */
  helped?: number;
  /** Every single move of its opponents goes to it. */
  center?: true;
  /** Its types before it lost one until the end of the turn. */
  landed?: string[];

  // ——— While it stays in the fight ———
  /** Turns it spent in the fight; none on the turn it entered. */
  turns?: number;
  /** It prepares a move: out of reach meanwhile when `hidden`. */
  charging?: { move: number; target: string; hidden?: Hidden; burnsPhysical?: true };
  /** It loses its next turn. */
  recharging?: true;
  /** It repeats a move: `left` more turns. */
  locked?: { move: number; target: string; left: number; confuses?: true; noSleep?: true };
  /** The move it used last, and whether it missed or failed. */
  last?: { move: number; name: string; failed?: true };
  /** How many times in a row its last move landed; how many times in a row it used it. */
  streak?: number;
  repeats?: number;
  /** The type its next move takes. */
  retyped?: string;
  /**
   * What a move changed until the end of the fight, in reserve too (decision of 01/01/2027). `types`: those it had before;
   * `stats`: what its statistics themselves won or lost, which another form of the Pokémon keeps.
   */
  lasting?: { types?: string[]; stats?: Partial<Stats> };
  /** How many times in a row it protected itself. */
  protectStreak?: number;
  /** The names of the moves it used since it entered. */
  used?: string[];
  /** Hits taken since it entered. */
  hitsTaken?: number;
  /** « Stockage »: 3 at most. */
  stockpile?: number;
  /** A clone takes the hits in its place. */
  substitute?: { hp: number; melts?: true };
  /** It loses HP at the end of each turn, `left` more times. */
  trapped?: { left: number; fraction: number; by: string };
  /** « Vampigraine »: who gets its HP. */
  seeded?: { by: string; side: Side };
  /** HP back at the end of each turn. */
  ring?: true;
  rooted?: true;
  /** « Piments ». */
  peppered?: true;
  /** « Bombe au Sirop »: turns left. */
  syrup?: number;
  /** It falls asleep when this reaches 0. */
  yawn?: number;
  /** It faints when this reaches 0. */
  perish?: number;
  /** It cannot leave the fight while that Pokémon is in it. */
  bound?: string;
  /** Stages of critical hit. */
  focus?: number;
  /** Its next Électrique move is twice as strong. */
  charged?: true;
  /** Its next move surely hits that Pokémon. */
  aimed?: string;
  /** Turns left of what it may no longer do. */
  taunt?: number;
  encore?: { move: number; left: number };
  disabled?: { name: string; left: number };
  torment?: true;
  /** Its opponents cannot use the moves it knows. */
  imprisons?: true;
  silenced?: number;
  healBlock?: number;
  /** It attacks one turn out of two: what it does on its next turn. */
  halfTurns?: "skip" | "play";
  /** It cannot fall asleep. */
  awake?: true;
  /** Turns left out of reach of the Sol moves. */
  levitates?: number;
  /** A Sol move hits it whatever its type. */
  grounded?: true;
  /** The next hit it takes is that many times as strong. */
  shield?: number;
  /** Who makes it faint with a move faints too. */
  destiny?: true;
  /** « Roulade » is twice as strong. */
  defenseCurl?: true;
}

/** What holds for a whole side. */
export interface SideState {
  /** Turns left. */
  screens: Partial<Record<Screen, number>>;
  /** Layers. */
  hazards: Partial<Record<Hazard, number>>;
  /** This turn: the moves that hit several Pokémon are stopped. */
  wideGuard?: true;
  /** HP that come back at the end of that turn. */
  wish?: { on: number; amount: number; by: string };
  /** The next Pokémon to enter is cured and gets all its HP. */
  healingWish?: true;
  /** The turn one of its Pokémon fainted last. */
  fell?: number;
  /** « Étrennes » was used: twice as many PtdR at the end of the fight. */
  coins?: true;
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
  conditions: Conditions;
  item: HeldItem | null;
  /** The multiplier of its damage typed in by the game master (held item, ability, Épice bonus…). */
  bonus: number;
  /** Unknown when left out: « Attraction » then works. */
  sex?: CombatantSex;
  /** Kilograms, for the moves that weigh; unknown when left out. */
  massKg?: number;
  fled: boolean;
  /** Caught in this fight: it left it for the team, the PC or a closed Ball. */
  captured: boolean;
  /**
   * In reserve, for a side whose Pokémon fight one after the other (demand of 27/12/2026): it enters at the end of the
   * turn when none of its side is left in the fight.
   */
  waiting?: boolean;
  /** Terastallized: the type of the badge it took (transform.ts); it defends with that type alone. */
  tera?: string;
  /** The types whose moves get the STAB, when they are not its types: its own and its Téra type. */
  stabTypes?: string[];
  /** Mega-evolved until the end of the fight, in reserve and after a K.O. too. */
  mega?: boolean;
  /**
   * Its maximum HP before it mega-evolved (demand of 28/12/2026: a Méga-evolution changes them): out of the fight, its
   * HP are brought back to them in proportion (`hpOutOfFight`, transform.ts).
   */
  plainHp?: number;
  /** Its talent, as the card of the fight shows it (the fight plays none of them); that of its Méga form once it took it. */
  talent?: string;
  /** The form whose illustration it shows: its Méga form, or its Gigamax form when it has no Méga one (28/12/2026). */
  form?: string;
  /**
   * Its trainer, where several share a side (a fight of the table, 29/12/2026): only a Pokémon of the same trainer takes
   * its place, and each trainer has its own bracelet and its own object of the turn.
   */
  owner?: string;
  /** It entered the fight once, for a side whose number of Pokémon is limited (`Roster.most`). */
  entered?: boolean;
}

/**
 * How a side brings its Pokémon in, in an official fight (demand of 28/12/2026): the trainers choose the number of
 * Pokémon of the fight, then send any of their team as it goes; once that many different Pokémon entered, the others
 * may no longer be chosen. A duo has two Pokémon of each side on the field.
 */
export interface Roster {
  /** How many different Pokémon may fight; any number when left out. */
  most?: number;
  /** How many are on the field at once: 1 when left out, 2 in a duo. */
  field?: number;
  /** Its trainer chooses who enters (`sendIn`); else the first one in reserve that may enter does by itself. */
  chooses?: boolean;
}

export type BattleOutcome = "victoire" | "défaite" | "fuite" | "capture";

export type BattleEventKind =
  | "move" | "miss" | "damage" | "no-effect" | "status" | "status-end" | "status-damage" | "weather-damage"
  | "skip" | "faint" | "flee" | "effect" | "capture" | "enter" | "outcome"
  /** HP given back; a stage that changes; what changes for a side or for the whole fight; a move that fails. */
  | "heal" | "stage" | "field" | "fail";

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
  /** The weather of the place: a weather a move brought gives way to it after `weatherTurns` turns. */
  zoneWeather?: Weather;
  weatherTurns?: number;
  /** By night: some moves change. Day when left out. */
  night?: boolean;
  /** The season, for the moves that follow it. */
  season?: Season;
  combatants: Combatant[];
  sides: Record<Side, SideState>;
  terrain?: { name: "Champ Psychique"; left: number };
  /** Turns left during which the slowest play first. */
  trickRoom?: number;
  /** Moves that hit later: at the end of the turn `on`. */
  future?: Array<{ on: number; by: string; target: string; move: Move }>;
  /** The last move used in the fight, and by whom. */
  lastUsed?: { by: string; move: Move };
  /** « Chant Canon » was used on that turn. */
  roundTurn?: number;
  /** The players may always flee, even a Pokémon that is held: against a legendary that cannot be caught (29/12/2026). */
  freeFlight?: true;
  /** Somebody attacked: a Rapide Ball lost its bonus. */
  attacked: boolean;
  /** The transformations each side already made with its bracelet in this fight (transform.ts). */
  transforms?: Partial<Record<TrainerKey, Array<"tera" | "mega">>>;
  /** How each side brings its Pokémon in; as always when left out (the first one in reserve, one on the field). */
  rosters?: Partial<Record<Side, Roster>>;
  /** The last turn (`turn` then) each side used an object of the bag: one a turn (V1, demand of 28/12/2026). */
  itemTurns?: Partial<Record<TrainerKey, number>>;
  outcome: BattleOutcome | null;
  log: BattleEvent[];
}

export type BattleAction =
  /**
   * `targets`: the other Pokémon aimed at, for a move that may hit several; `hits`: the number of hits when the game
   * master decides it; `bet`: what a confused Pokémon bets on.
   */
  | { kind: "move"; actor: string; move: number; target: string; targets?: string[]; hits?: number; bet?: "pair" | "impair" }
  /**
   * The game master accepted that this Pokémon leaves the fight; `whole`: its whole team leaves with it, the Pokémon in
   * reserve too (else the next one enters, demand of 27/12/2026): its side, or its trainer where several share one.
   */
  | { kind: "flee"; actor: string; whole?: boolean };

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
  sex?: CombatantSex;
  massKg?: number;
  /** In reserve: it enters when none of its side is left in the fight. */
  waiting?: boolean;
  /** Its talent, shown on its card. */
  talent?: string | null;
  /** Its trainer, where several share a side. */
  owner?: string;
}

export const NO_STAGES: Stages = { attack: 0, defense: 0, specialAttack: 0, specialDefense: 0, speed: 0, accuracy: 0, evasion: 0 };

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
    conditions: {},
    item: input.item ?? null,
    bonus: input.bonus ?? 1,
    ...(input.sex ? { sex: input.sex } : {}),
    ...(input.massKg ? { massKg: input.massKg } : {}),
    fled: false,
    captured: false,
    ...(input.waiting ? { waiting: true } : {}),
    ...(input.talent ? { talent: input.talent } : {}),
    ...(input.owner ? { owner: input.owner } : {}),
  };
  for (const status of input.status ?? []) {
    // A fight that starts with a sleeping Pokémon: the game master sets the turns afterwards if needed.
    if (isMajorStatus(status)) combatant.status ??= { name: status, turns: status === "Sommeil" ? 2 : 0 };
    else combatant.volatile[status] = 0;
  }
  return combatant;
}

export function createBattle(options: {
  combatants: readonly CombatantInput[]; weather?: Weather; seed?: string; night?: boolean; season?: Season; rosters?: Partial<Record<Side, Roster>>;
  freeFlight?: boolean;
}): BattleState {
  const ids = new Set(options.combatants.map((combatant) => combatant.id));
  if (ids.size !== options.combatants.length) throw new Error("Deux Pokémon du combat ont le même identifiant.");
  const combatants = options.combatants.map(createCombatant);
  // Those on the field at the start count among the Pokémon of a side whose number is limited.
  if (options.rosters) for (const combatant of combatants) if (!combatant.waiting) combatant.entered = true;
  return {
    seed: options.seed ?? randomSeed(),
    drawn: 0,
    turn: 0,
    weather: options.weather ?? "Rien",
    ...(options.night ? { night: true } : {}),
    ...(options.season ? { season: options.season } : {}),
    ...(options.freeFlight ? { freeFlight: true as const } : {}),
    combatants,
    ...(options.rosters ? { rosters: options.rosters } : {}),
    sides: { joueurs: { screens: {}, hazards: {} }, adversaires: { screens: {}, hazards: {} } },
    attacked: false,
    outcome: null,
    log: [],
  };
}

export function isActive(combatant: Combatant): boolean {
  return combatant.hp > 0 && !combatant.fled && !combatant.captured && !combatant.waiting;
}

/** In the fight, or in reserve and able to enter it. */
export function remains(combatant: Combatant): boolean {
  return combatant.hp > 0 && !combatant.fled && !combatant.captured;
}

/** How a side brings its Pokémon in. */
export function rosterOf(state: BattleState, side: Side): Roster {
  return state.rosters?.[side] ?? {};
}

/** How many different Pokémon of a side entered the fight. */
export function enteredCount(state: BattleState, side: Side): number {
  return state.combatants.filter((combatant) => combatant.side === side && combatant.entered).length;
}

/** A Pokémon in reserve that may enter: it entered before, or its side did not send its number of Pokémon yet. */
export function mayEnter(state: BattleState, combatant: Combatant): boolean {
  if (!combatant.waiting || !remains(combatant)) return false;
  const most = state.rosters?.[combatant.side]?.most;
  return most === undefined || combatant.entered === true || enteredCount(state, combatant.side) < most;
}

/** In reserve, able to fight, but its side already sent its number of Pokémon: it stays out of this fight. */
export function isBenched(state: BattleState, combatant: Combatant): boolean {
  return Boolean(combatant.waiting) && remains(combatant) && !mayEnter(state, combatant);
}

/** A trainer in a fight: its side, and which one of its side where several share it. */
export type TrainerKey = Side | `${Side}:${string}`;

export function trainerKey(combatant: Pick<Combatant, "side" | "owner">): TrainerKey {
  return combatant.owner ? `${combatant.side}:${combatant.owner}` : combatant.side;
}

/** The Pokémon in reserve that may take the place of this one: those of the same trainer. */
export function replacementsOf(state: BattleState, combatant: Combatant): Combatant[] {
  return reserveOf(state, combatant.side).filter((one) => one.owner === combatant.owner);
}

/** The Pokémon of a side that wait in reserve and may enter the fight now. */
export function reserveOf(state: BattleState, side: Side): Combatant[] {
  return state.combatants.filter((combatant) => combatant.side === side && mayEnter(state, combatant));
}

/**
 * The Pokémon of a side its trainer must choose among to fill the field, before the next turn; none when nothing is to
 * choose (the side does not choose, its field is full, nobody may enter, or the fight is over). Where several trainers
 * share a side, each has one Pokémon on the field: only those who have none left on it choose.
 */
export function entryChoices(state: BattleState, side: Side): Combatant[] {
  const roster = rosterOf(state, side);
  if (!roster.chooses || state.outcome) return [];
  const on = state.combatants.filter((combatant) => combatant.side === side && isActive(combatant));
  if (on.length >= (roster.field ?? 1)) return [];
  return reserveOf(state, side).filter((combatant) => !combatant.owner || !on.some((one) => one.owner === combatant.owner));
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
  // The Pokémon in reserve still count: the fight goes on with them; not those that may no longer enter it.
  const stays = (combatant: Combatant) => isActive(combatant) || mayEnter(state, combatant);
  if (!side("joueurs").some(stays)) return side("joueurs").some((combatant) => combatant.fled) ? "fuite" : "défaite";
  if (!side("adversaires").some(stays)) {
    if (side("adversaires").some((combatant) => combatant.captured)) return "capture";
    return side("adversaires").some((combatant) => combatant.hp <= 0) ? "victoire" : "fuite";
  }
  return null;
}

export const OUTCOME_TEXTS: Record<BattleOutcome, string> = {
  victoire: "Victoire !",
  défaite: "Défaite…",
  fuite: "Le combat s'arrête sur une fuite.",
  capture: "Le combat s'arrête sur une capture.",
};

/** A copy of a fight that can be changed without touching the one it comes from. */
export function copyOf(state: BattleState): BattleState {
  return JSON.parse(JSON.stringify(state)) as BattleState;
}

/** A Pokémon on the ground: a Sol move, the spikes and the terrain reach it. */
export function isGrounded(combatant: Combatant): boolean {
  if (combatant.conditions.grounded) return true;
  return !combatant.types.includes("Vol") && !combatant.conditions.levitates;
}

/** A damaging move: it has a power, or the fight works its damage out. */
export function isDamaging(move: Move): boolean {
  if (move.effects?.some((effect) => effect.kind === "damage")) return true;
  return move.category !== "Statut" && (move.power > 0 || Boolean(move.powers?.length) || Boolean(move.effects?.some((effect) => effect.kind === "power")));
}
