/**
 * What a move does besides its damage (DOCUMENT_CODAGE.md, annexe I, « Effets des capacités »): general functions with
 * parameters (« chance de brûlure » called with 10 or 20 %), and each move, by its name, is the function or the chain
 * of functions it needs (moveEffects.ts). An effect is plain data: it is kept with the move in a saved fight, and the
 * fight (turn.ts) plays it.
 */
import type { Weather } from "../rules/damage";
import type { StatusName } from "../rules/status";

export type StageName = "attack" | "defense" | "specialAttack" | "specialDefense" | "speed" | "accuracy" | "evasion";
export type StageChanges = Partial<Record<StageName, number>>;

/**
 * Whom an effect is for: the Pokémon the move hit, the one that used it, the others of its side, its whole side
 * (itself included), or every Pokémon of the fight.
 */
export type Who = "cible" | "lanceur" | "alliés" | "équipe" | "tous";

/**
 * Whom a move is aimed at. "adversaire": one opponent, chosen (several with `upTo`); "allié": another Pokémon of its
 * side; "au choix": any other Pokémon; "lanceur", "équipe", "alliés", "tous", "terrain": nobody is chosen.
 */
export type Aim = "adversaire" | "allié" | "au choix" | "adversaires" | "tous les autres" | "lanceur" | "alliés" | "équipe" | "tous" | "terrain";

/** Where a Pokémon that prepares its move is out of reach. */
export type Hidden = "Vol" | "Rebond" | "Tunnel" | "Plongée" | "Disparu";

export type Screen = "Protection" | "Mur Lumière" | "Voile Aurore" | "Rune Protect" | "Brume";
export type Hazard = "Picots" | "Pics Toxik" | "Piège de Roc" | "Toile Gluante";

/** When a conditional effect applies, or a power is multiplied. */
export type Condition =
  /** The target has a status that lasts (burn, poison…). */
  | "target-status"
  | "target-poisoned"
  /** The user is poisoned, paralysed or burnt. */
  | "user-ailing"
  /** The target has half its HP or less. */
  | "target-half"
  | "no-item"
  /** The target already lost HP to a move this turn. */
  | "target-hurt"
  /** The user lost HP to a move this turn. */
  | "user-hurt"
  /** The target already played this turn. */
  | "after-target"
  /** A Pokémon of its side fainted during the turn before. */
  | "ally-fainted"
  | "user-lowered"
  /** The stages of the target went up this turn. */
  | "target-raised"
  /** Its move of the turn before missed or failed. */
  | "last-failed"
  | "any-weather"
  | "rain"
  | "sun"
  /** Another Pokémon used the same move earlier this turn. */
  | "same-turn"
  | "defense-curl"
  | "psychic-terrain"
  /** The target fainted from this move. */
  | "target-fainted";

export type MoveEffect =
  // ——— What it takes to use the move ———
  /** The move fails otherwise. "others-used": it used each of its other moves since it entered the fight. */
  | { kind: "needs"; what: "first-turn" | "target-attacking" | "asleep" | "others-used" | "hail" | "no-sun" | "not-twice" }
  /**
   * A turn to prepare, the move on the turn after. `hidden`: out of reach meanwhile; `skipUnder`: no turn to prepare
   * under that weather; `stages`: what the preparation changes for the user; `burnsPhysical`: a physical move against
   * the Pokémon that prepares burns the one that used it.
   */
  | { kind: "charge"; hidden?: Hidden; skipUnder?: Weather; stages?: StageChanges; burnsPhysical?: true }
  /** After a move that landed, the user loses its next turn. */
  | { kind: "recharge" }
  /**
   * The user repeats the move for `turns` turns in all (drawn between the two numbers). `confuses`: it is confused
   * afterwards; `noSleep`: nobody sleeps meanwhile.
   */
  | { kind: "lock"; turns: [number, number]; confuses?: true; noSleep?: true }

  // ——— How it hits ———
  /** The move never misses under that weather. */
  | { kind: "sure-under"; weather: Weather }
  /** Its accuracy is `base` plus the level of the user minus that of the target. */
  | { kind: "level-accuracy"; base: number }
  /** `stage`: stages of critical hit added (1: « haut taux critique »); "always": every hit is one. */
  | { kind: "critical"; stage: number | "always" }
  /** The power when it is not a number of the workbook. */
  | {
    kind: "power";
    rule:
      /** `max` × HP of the user / its maximum. */
      | "user-hp"
      /** `max` × HP of the target / its maximum. */
      | "target-hp"
      /** The fewer HP the user has left, the stronger: 20 to 200. */
      | "low-hp"
      /** 25 × Speed of the target / Speed of the user, `max` at most. */
      | "slower"
      /** The faster than the target, the stronger: 40 to 150. */
      | "faster"
      /** The heavier the target, the stronger: 20 to 120. */
      | "target-mass"
      /** The heavier than the target, the stronger: 40 to 120. */
      | "mass-ratio"
      /** `base` + `step` for each stage raised of the user. */
      | "raised-stages"
      /** The level of the user + `base`. */
      | "level"
      /** A d20: 10, 30, 50, 70, 90, 110 or 150. */
      | "magnitude"
      /** A d100: 40, 80 or 120, or 80 HP given back to the target. */
      | "present"
      /** `base` + `step` for each hit taken in the fight, `max` at most. */
      | "hits-taken"
      /** `base` + `step` for each Pokémon of its side that fainted. */
      | "fainted-allies"
      /** `base` for each Pokémon of its side that can still fight. */
      | "team"
      /** `base` for each « Stockage ». */
      | "stockpile"
      /** `base` + `step` for each use in a row before this one, `max` at most. */
      | "streak-add"
      /** `base` doubled for each use in a row that landed before this one, `max` at most. */
      | "streak-double";
    base?: number;
    step?: number;
    max?: number;
  }
  /** The power is multiplied when the condition holds. */
  | { kind: "times"; factor: number; when: Condition }
  /** Damage that the formula does not give. */
  | {
    kind: "damage";
    rule:
      | "fixed"
      /** As many HP as the level of the user. */
      | "level"
      /** Half the HP the target has left. */
      | "half"
      /** The HP of the target go down to those of the user. */
      | "level-down"
      /** As many HP as the user has left. */
      | "user-hp"
      /** The target faints. */
      | "ko"
      /** `factor` × the HP it lost to a move this turn (`of`: a physical move, a special one, any), back to who dealt them. */
      | "return";
    amount?: number;
    of?: "physical" | "special" | "any";
    factor?: number;
  }
  /**
   * The statistics the damage is worked out with. "target-defense": the Defense of the target for a special move;
   * "own-defense": the Defense of the user in place of its Attack; "target-attack": the Attack of the target;
   * "best": Attack or Special Attack, the highest; "ignore-stages": the stages of the target are left out.
   */
  | { kind: "stat"; use: "target-defense" | "own-defense" | "target-attack" | "best" | "ignore-stages" }
  /** The type of the move changes: with the weather, by day and by night, with the season. */
  | { kind: "type"; rule: "weather"; types: Partial<Record<Weather, string>> }
  | { kind: "type"; rule: "day-night"; types: [day: string, night: string] }
  | { kind: "type"; rule: "season"; types: [coldSeasons: string, warmSeasons: string] }
  /** Twice as strong against that type, whatever the table says. */
  | { kind: "super-effective"; against: string }
  /** × 1,5 under that weather instead of what the weather does to its type. */
  | { kind: "weather-boost"; weather: Weather }
  /** Goes through a protection (« Abri »…) or a clone. */
  | { kind: "pierces"; what: "protection" | "substitute" }
  /** A move in several hits stops at the first one that misses. */
  | { kind: "stops-on-miss" }
  /** Leaves 1 HP to its target. */
  | { kind: "spares" }
  /** Used on a Pokémon of its side, it gives back that part of its maximum HP instead. */
  | { kind: "heals-ally"; fraction: number }

  // ——— What it does to those it hits, at each hit ———
  /** `sex`: only between a male and a female. */
  | { kind: "status"; status: StatusName; chance: number; on?: "cible" | "lanceur"; when?: Condition; sex?: true }
  /** One of them, drawn. */
  | { kind: "status-among"; statuses: StatusName[]; chance: number }
  /** The target loses its turn if it has not played yet. */
  | { kind: "flinch"; chance: number }
  | { kind: "stages"; on: Who; changes: StageChanges; chance?: number; when?: Condition }
  /** A statistic drawn among the seven goes up. */
  | { kind: "random-stage"; amount: number }
  /** Cures a status (any when left out). */
  | { kind: "cure"; on: Who; status?: StatusName }
  /** The target loses a part of its maximum HP at the end of each turn, for 4 or 5 turns. */
  | { kind: "trap"; fraction: number }
  /** « Vampigraine ». */
  | { kind: "seed" }
  /** « Piments »: 1/8 lost at the end of each turn, given back instead to a Feu Pokémon. */
  | { kind: "pepper" }
  /** « Bombe au Sirop »: the Speed goes down at the end of each of the 3 next turns. */
  | { kind: "syrup" }
  /** The target falls asleep at the end of the next turn. */
  | { kind: "yawn" }
  /** The target cannot leave the fight; `both`: the user neither. */
  | { kind: "binds"; both?: true }
  /** What the target may no longer do. */
  | { kind: "restrict"; rule: "taunt" | "encore" | "disable" | "torment" | "silence" | "heal-block" | "half-turns" | "no-sleep"; turns?: number }
  /** The target plays last this turn. */
  | { kind: "last" }
  /** The held items. */
  | { kind: "item"; rule: "steal" | "swap" | "remove" }
  /** The types of the target or of the user. `second`: in place of its second type; `turn`: until the end of the turn. */
  | { kind: "types"; on: "cible" | "lanceur"; rule: "add" | "lose"; type: string; second?: true; turn?: true }
  /** The next move of the target is of that type. */
  | { kind: "retypes"; type: string }
  /** A Sol move can hit the target whatever its type. */
  | { kind: "grounds" }
  /** What changes in the statistics and their stages. */
  | {
    kind: "stats";
    rule:
      /** Attack and Defense of the user change places. */
      | "swap-own"
      /** Attack and Special Attack of both become their average; "share-defense": the two Defenses. */
      | "share-attack" | "share-defense"
      /** The stages of both change places: all, those of the attacks, those of the defenses; "swap-speed": their Speed. */
      | "swap-stages" | "swap-attack-stages" | "swap-defense-stages" | "swap-speed"
      /** The user takes the stages of the target. */
      | "copy-stages"
      | "reset-target" | "reset-all"
      /** Each stage of the target becomes its opposite. */
      | "invert";
  }
  /** The move of the target is copied: "mimic" in place of this one, "copycat" used at once. */
  | { kind: "copy"; rule: "mimic" | "copycat" | "sleep-talk" }
  /** The HP of both become their average. */
  | { kind: "balance" }
  /** Its next move surely hits this target. */
  | { kind: "aim" }

  // ——— What it does to the user or to the field, once ———
  /** A part of the damage dealt comes back as HP; `several`: that part instead when it hit several Pokémon. */
  | { kind: "drain"; fraction: number; several?: number }
  /** A part of the damage dealt is lost by the user. */
  | { kind: "recoil"; fraction: number }
  /** The move missed: the user loses that part of its maximum HP. */
  | { kind: "crash"; fraction: number }
  /** The user loses that part of its maximum HP; `needed`: the move fails when it has not got them. */
  | { kind: "pay"; fraction: number; needed?: true }
  /** The user faints. */
  | { kind: "faints" }
  /**
   * HP given back, as a part of the maximum HP of who gets them. "weather": 1/2, 2/3 under Zénith, 1/4 under another
   * weather; "synthesis": the same, 1/3 by night; "stockpile": 1/4, 1/2 or all for 1, 2 or 3 « Stockage »;
   * "full-rest": all of them, and the user falls asleep.
   */
  | { kind: "heal"; on: Who; fraction: number | "weather" | "synthesis" | "stockpile" | "full-rest" }
  | { kind: "weather"; weather: Weather }
  | { kind: "terrain"; terrain: "Champ Psychique" }
  /** The slowest play first, for 5 turns. */
  | { kind: "trick-room" }
  /**
   * Nothing reaches the user this turn. `variant`: what a physical move that is stopped costs ("poison", "speed",
   * "burn"); "wide": its whole side, against the moves that hit several Pokémon.
   */
  | { kind: "protect"; variant?: "poison" | "speed" | "burn" | "wide" }
  /** The user keeps 1 HP this turn. */
  | { kind: "endure" }
  | { kind: "screen"; screen: Screen }
  /** « Protection » and « Mur Lumière » of the side of the target end. */
  | { kind: "breaks-screens" }
  | { kind: "hazard"; hazard: Hazard }
  /**
   * What is taken off the field. "own": what holds the user (traps, « Vampigraine ») and the hazards of its side;
   * "all": the hazards and the clones of both sides; "defog": hazards, screens and terrain of both sides.
   */
  | { kind: "clears"; what: "own" | "all" | "defog" }
  /** HP back at the end of each turn: "ring" 1/16; "roots" 1/16, and it cannot leave the fight. */
  | { kind: "regen"; rule: "ring" | "roots" }
  /**
   * A clone takes the hits. `cost`: the part of its maximum HP the user gives for it; `fraction`: the HP of the
   * clone; `hail`: the same under Grêle; `melts`: a Feu move ends it.
   */
  | { kind: "substitute"; cost?: number; fraction: number; hail?: number; melts?: true }
  /** « Malédiction »: for a Spectre, half its HP against a curse on the target; else Speed −1, Attack and Defense +1. */
  | { kind: "curse" }
  /** Every Pokémon of the fight faints in 3 turns; `spares`: but those of that type. */
  | { kind: "perish"; spares?: string }
  /** At the end of the next turn, half the maximum HP of the user come back to its side. */
  | { kind: "wish" }
  /** The user faints; the next Pokémon of its side enters cured, with all its HP. */
  | { kind: "healing-wish" }
  /** The damage is dealt at the end of the turn after the next. */
  | { kind: "future"; turns: number }
  /** If the user faints from a move before it plays again, who made it faint faints too. */
  | { kind: "destiny-bond" }
  /** The opponents cannot use the moves the user knows too. */
  | { kind: "imprison" }
  /** Every single move of the opponents goes to the user this turn. */
  | { kind: "center" }
  /** The moves of who gets it are `factor` times stronger this turn. */
  | { kind: "help"; on: "cible" | "alliés"; factor: number }
  /** « Étrennes »: the side of the user earns twice as many PtdR at the end of the fight. */
  | { kind: "coins" }
  /** The next Électrique move of the user is twice as strong. */
  | { kind: "charged" }
  /** Stages of critical hit while it stays in the fight; `dragon`: for a Dragon Pokémon instead. */
  | { kind: "focus"; on: Who; stages: number; dragon?: number }
  /** The Pokémon of its side take nothing from the Sol moves, for 5 turns. */
  | { kind: "levitate"; on: Who }
  /** « Stockage »: one more, three at most, with Defense and Special Defense. */
  | { kind: "stockpile" }
  /** « Stockage » goes back to none. */
  | { kind: "unstock" }
  /** The user goes back in reserve: the next Pokémon of its side enters. */
  | { kind: "switch" }
  /** A berry: "fetch" for the target, good or rotten; "sniff" cures the status of the user, else gives HP back. */
  | { kind: "berry"; rule: "fetch" | "sniff" }
  /** The next hit it takes is `factor` times as strong. */
  | { kind: "shield"; factor: number }
  /** « Roulade » is twice as strong from then on. */
  | { kind: "defense-curl" };

/** What the table gives a move: its effects, and what they need around them. */
export interface MoveRules {
  effects: MoveEffect[];
  /** The power before what multiplies it, when the workbook does not write it as one number (« 50/100 »). */
  power?: number;
  priority?: number;
  aim?: Aim;
  /** For a move aimed at an opponent: how many it may hit. */
  upTo?: number;
  /** The power is divided by the number of Pokémon aimed at. */
  split?: boolean;
  /** In place of the hits of the workbook. */
  hits?: number | { min: number; max: number };
  /** A move made of sound: « Exécu-Son » forbids it. */
  sound?: boolean;
  /** What is left for the game master to apply by hand. */
  manual?: string;
}

type Part = MoveEffect | Partial<MoveRules>;

/** The rules of a move: its effects in the order they are played, with what else is given. */
export function rules(...parts: Part[]): MoveRules {
  const result: MoveRules = { effects: [] };
  for (const part of parts) {
    if ("kind" in part) result.effects.push(part);
    else {
      const { effects, ...rest } = part;
      if (effects) result.effects.push(...effects);
      Object.assign(result, rest);
    }
  }
  return result;
}

// ——— The general functions ———

export const status = (name: StatusName, chance = 100): MoveEffect => ({ kind: "status", status: name, chance });
export const burn = (chance = 100) => status("Brûlure", chance);
export const freeze = (chance = 100) => status("Gel", chance);
export const paralyse = (chance = 100) => status("Paralysie", chance);
export const poison = (chance = 100) => status("Poison", chance);
export const badPoison = (chance = 100) => status("Poison grave", chance);
export const sleep = (chance = 100) => status("Sommeil", chance);
export const confuse = (chance = 100) => status("Confusion", chance);
export const flinch = (chance: number): MoveEffect => ({ kind: "flinch", chance });

/** The stages of the target go down. */
export function lower(stats: StageName | StageName[], amount = 1, chance = 100): MoveEffect {
  const changes = Object.fromEntries([stats].flat().map((stat) => [stat, -amount])) as StageChanges;
  return { kind: "stages", on: "cible", changes, ...(chance < 100 ? { chance } : {}) };
}

/** The stages of the user go up; a negative amount: down. */
export function raise(stats: StageName | StageName[], amount = 1, chance = 100): MoveEffect {
  const changes = Object.fromEntries([stats].flat().map((stat) => [stat, amount])) as StageChanges;
  return { kind: "stages", on: "lanceur", changes, ...(chance < 100 ? { chance } : {}) };
}

export const stages = (on: Who, changes: StageChanges, chance = 100): MoveEffect => ({ kind: "stages", on, changes, ...(chance < 100 ? { chance } : {}) });

export const priority = (value: number): Partial<MoveRules> => ({ priority: value });
export const aim = (value: Aim, upTo?: number): Partial<MoveRules> => ({ aim: value, ...(upTo ? { upTo } : {}) });
/** The game master applies the rest by hand. */
export const manual = (text: string): Partial<MoveRules> => ({ manual: text });
export const SOUND: Partial<MoveRules> = { sound: true };
/** No turn is lost to aim: the move is for the user alone. */
export const SELF = aim("lanceur");

export const HIGH_CRITICAL: MoveEffect = { kind: "critical", stage: 1 };
export const ALWAYS_CRITICAL: MoveEffect = { kind: "critical", stage: "always" };
export const RECHARGE: MoveEffect = { kind: "recharge" };
export const drain = (fraction = 1 / 2, several?: number): MoveEffect => ({ kind: "drain", fraction, ...(several ? { several } : {}) });
export const recoil = (fraction: number): MoveEffect => ({ kind: "recoil", fraction });
export const heal = (fraction: Extract<MoveEffect, { kind: "heal" }>["fraction"], on: Who = "lanceur"): MoveEffect => ({ kind: "heal", on, fraction });
export const times = (factor: number, when: Condition): MoveEffect => ({ kind: "times", factor, when });
export const double = (when: Condition) => times(2, when);
export const weather = (name: Weather): MoveEffect => ({ kind: "weather", weather: name });
export const sureUnder = (name: Weather): MoveEffect => ({ kind: "sure-under", weather: name });
export const charge = (options: Omit<Extract<MoveEffect, { kind: "charge" }>, "kind"> = {}): MoveEffect => ({ kind: "charge", ...options });
/** 2 or 3 turns of the same move, then confusion. */
export const RAMPAGE: MoveEffect = { kind: "lock", turns: [2, 3], confuses: true };
export const trap = (fraction = 1 / 8): MoveEffect => ({ kind: "trap", fraction });
export const power = (rule: Extract<MoveEffect, { kind: "power" }>["rule"], numbers: { base?: number; step?: number; max?: number } = {}): MoveEffect => ({ kind: "power", rule, ...numbers });
/** Two to five hits, drawn as in the games. */
export const TWO_TO_FIVE: Partial<MoveRules> = { hits: { min: 2, max: 5 } };

/** The first effect of that kind a move has. */
export function effectOf<K extends MoveEffect["kind"]>(effects: readonly MoveEffect[] | undefined, kind: K): Extract<MoveEffect, { kind: K }> | undefined {
  return effects?.find((effect): effect is Extract<MoveEffect, { kind: K }> => effect.kind === kind);
}
