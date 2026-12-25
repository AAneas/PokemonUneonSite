/**
 * Status conditions (DOCUMENT_CODAGE.md, « Slice verticale 2 », the "workbook" version of Mecaniques.docx).
 * Damage of a status is rounded down, with a minimum of 1 HP.
 */
import type { Dice } from "../dice";
import type { Weather } from "./damage";

/** A Pokémon has one of these at most; it keeps it after the fight. */
export const MAJOR_STATUSES = ["Brûlure", "Gel", "Paralysie", "Poison", "Poison grave", "Sommeil"] as const;
export type MajorStatus = typeof MAJOR_STATUSES[number];

/** These add up, and end with the fight or when the Pokémon is called back. */
export const VOLATILE_STATUSES = ["Confusion", "Amour", "Malédiction"] as const;
export type VolatileStatus = typeof VOLATILE_STATUSES[number];

export type StatusName = MajorStatus | VolatileStatus;

export function isMajorStatus(status: string): status is MajorStatus {
  return (MAJOR_STATUSES as readonly string[]).includes(status);
}

/** A part of the maximum HP, rounded down, 1 at least. */
export function hpFraction(maxHp: number, divisor: number): number {
  return Math.max(1, Math.floor(maxHp / divisor));
}

/** Poison grave: 1/16 of the maximum HP, then 1/8, 1/4 and 1/2. ASSUMPTION: 1/2 on every turn after the fourth. */
const BAD_POISON_DIVISORS = [16, 8, 4, 2];

/**
 * HP lost at the end of a turn to a status. `turns`: how many ends of turn the Pokémon already spent with it
 * (only Poison grave reads it). 0 for a status that does not hurt.
 */
export function statusDamage(status: StatusName, maxHp: number, turns = 0): number {
  switch (status) {
    case "Brûlure": return hpFraction(maxHp, 16);
    case "Poison": return hpFraction(maxHp, 8);
    case "Poison grave": return hpFraction(maxHp, BAD_POISON_DIVISORS[Math.min(Math.max(turns, 0), BAD_POISON_DIVISORS.length - 1)]);
    case "Malédiction": return hpFraction(maxHp, 4);
    default: return 0;
  }
}

const WEATHER_SHELTERED: Partial<Record<Weather, string[]>> = {
  Grêle: ["Glace"],
  "Tempête de sable": ["Roche", "Sol", "Acier"],
};

/**
 * HP lost at the end of a turn to the weather: 1/16 of the maximum HP under Grêle (but for Glace) and under
 * Tempête de sable (but for Roche, Sol and Acier). ASSUMPTION: rounded like the damage of a status.
 */
export function weatherDamage(weather: Weather, types: readonly string[], maxHp: number): number {
  const sheltered = WEATHER_SHELTERED[weather];
  if (!sheltered || types.some((type) => sheltered.includes(type))) return 0;
  return hpFraction(maxHp, 16);
}

/** What a confused Pokémon loses when it hurts itself: 1/12 of its maximum HP. */
export function confusionDamage(maxHp: number): number {
  return hpFraction(maxHp, 12);
}

/** Sleep lasts d3 + 1 turns. */
export function rollSleepTurns(dice: Dice): number {
  return dice.roll(3, "Sommeil (d3 + 1 tours)") + 1;
}

export const THAW_CHANCE = 20;
/** A frozen Pokémon thaws on its own after that many turns at most. */
export const FREEZE_MAX_TURNS = 5;
export const PARALYSIS_CHANCE = 25;
/** Confusion ends after that many turns at most. */
export const CONFUSION_MAX_TURNS = 5;

/** The Speed of a paralysed Pokémon: half, rounded down (FLOOR in the character sheets). */
export function paralysedSpeed(speed: number): number {
  return Math.floor(speed / 2);
}

export type Parity = "pair" | "impair";

export function parityOf(roll: number): Parity {
  return roll % 2 === 0 ? "pair" : "impair";
}
