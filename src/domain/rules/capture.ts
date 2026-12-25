/**
 * Capture (workbook, 💥Combats, A17; Mecaniques.docx; DOCUMENT_CODAGE.md, « Slice verticale 1 » and annexe A.6):
 *
 *   result = ⌊d100 + Ball + round((max HP − HP) / 2,7) + status + Capstick + (100 − level) / 3⌋ + bonus
 *
 * The capture succeeds from 90.
 */
import { floor, round } from "./rounding";
import type { StatusName } from "./status";

export const BALLS = ["Poké Ball", "Super Ball", "Hyper Ball", "Master Ball", "Rapide Ball", "Filet Ball", "Faiblo Ball", "Chrono Ball"] as const;
export type Ball = typeof BALLS[number];

export const CAPTURE_THRESHOLD = 90;
/** The types a Filet Ball is better against. */
export const FILET_TYPES = ["Insecte", "Eau", "Fée"];
/** A Pokémon the Capstick took control of is easier to catch: +5, then +10, +15 and +20 with its upgrades. */
export const CAPSTICK_BONUSES = [0, 5, 10, 15, 20];
/** The upgrade of the Capstick that lets legendary Pokémon be caught. ASSUMPTION: the last one, that gives +20. */
export const CAPSTICK_FINAL_LEVEL = CAPSTICK_BONUSES.length - 1;
export const TEAM_SIZE = 6;

const STATUS_BONUSES: Record<StatusName, number> = {
  Sommeil: 15,
  Paralysie: 10,
  Gel: 10,
  Poison: 5,
  "Poison grave": 5,
  Brûlure: 5,
  Confusion: 5,
  Amour: 5,
  Malédiction: 0,
};

export interface CaptureInput {
  /** The d100. */
  roll: number;
  ball: Ball;
  hp: number;
  maxHp: number;
  level: number;
  /** The statuses of the wild Pokémon. ASSUMPTION: with several, only the best bonus counts (the workbook has one). */
  statuses?: readonly StatusName[];
  /** 0: the Capstick did not take control of the Pokémon; 1 to 4: it did, and the Capstick was upgraded that far (+5 to +20). */
  capstickLevel?: number;
  /** What is added after rounding: a title, a Baie Nanab (+15)… */
  bonus?: number;
  /** The types of the wild Pokémon, for the Filet Ball. */
  types?: readonly string[];
  /** Somebody already attacked in this fight: the Rapide Ball lost its bonus. */
  attacked?: boolean;
  /** Turns elapsed in this fight, for the Chrono Ball. */
  turns?: number;
}

/** What the Ball adds. The Master Ball adds 100: it cannot fail. */
export function ballBonus(input: Pick<CaptureInput, "ball" | "level" | "types" | "attacked" | "turns">): number {
  switch (input.ball) {
    case "Super Ball": return 10;
    case "Hyper Ball": return 20;
    case "Master Ball": return 100;
    case "Rapide Ball": return input.attacked ? 0 : 25;
    case "Filet Ball": return (input.types ?? []).some((type) => FILET_TYPES.includes(type)) ? 25 : 0;
    case "Faiblo Ball": return input.level <= 5 ? 30 : input.level <= 10 ? 20 : input.level <= 20 ? 10 : 0;
    case "Chrono Ball": return Math.min(30, 5 * Math.max(0, Math.floor(input.turns ?? 0)));
    default: return 0;
  }
}

export function statusBonus(statuses: readonly StatusName[] = []): number {
  return statuses.reduce((best, status) => Math.max(best, STATUS_BONUSES[status] ?? 0), 0);
}

export function capstickBonus(capstickLevel = 0): number {
  return CAPSTICK_BONUSES[Math.max(0, Math.min(CAPSTICK_BONUSES.length - 1, Math.floor(capstickLevel)))];
}

/** The result to compare with 90. */
export function captureScore(input: CaptureInput): number {
  const wounds = round((input.maxHp - input.hp) / 2.7);
  const beforeBonus = input.roll + ballBonus(input) + wounds + statusBonus(input.statuses) + capstickBonus(input.capstickLevel)
    + (100 - input.level) / 3;
  return floor(beforeBonus) + (input.bonus ?? 0);
}

export interface CaptureAttempt extends CaptureInput {
  /** The Pokémon wants to join the team: it is caught without a roll. */
  wantsToJoin?: boolean;
  /** Legendary or Mythical Pokémon, Paradox Pokémon, Ultra Beast. */
  restricted?: boolean;
  /** The upgrades of the Capstick of the trainer, from 0 (no Capstick or no upgrade) to 4. */
  trainerCapstickLevel?: number;
}

export type CaptureOutcome =
  | { outcome: "captured"; score: number | null; reason?: string }
  | { outcome: "failed"; score: number }
  | { outcome: "impossible"; score: null; reason: string };

/**
 * A Ball thrown at a wild Pokémon. A Pokémon that fainted cannot be caught; neither can a legendary Pokémon before
 * the last upgrade of the Capstick. ASSUMPTION: that holds for the Master Ball too.
 */
export function attemptCapture(attempt: CaptureAttempt): CaptureOutcome {
  if (attempt.hp <= 0) return { outcome: "impossible", score: null, reason: "Un Pokémon K.O. ne peut pas être capturé." };
  if (attempt.restricted && (attempt.trainerCapstickLevel ?? 0) < CAPSTICK_FINAL_LEVEL) {
    return { outcome: "impossible", score: null, reason: "Ce Pokémon ne peut pas être capturé avant l'amélioration finale du Capstick." };
  }
  if (attempt.wantsToJoin) return { outcome: "captured", score: null, reason: "Le Pokémon veut rejoindre l'équipe." };
  const score = captureScore(attempt);
  if (attempt.ball === "Master Ball") return { outcome: "captured", score, reason: "La Master Ball ne rate jamais." };
  return score >= CAPTURE_THRESHOLD ? { outcome: "captured", score } : { outcome: "failed", score };
}

/**
 * Where a caught Pokémon goes: the team while it holds fewer than six Pokémon; beyond, its Ball stays closed until
 * the Capstick sends it to the PC (or the Centre Ranger).
 */
export function captureDestination(teamSize: number, hasCapstick: boolean): "team" | "pc" | "closed-ball" {
  if (teamSize < TEAM_SIZE) return "team";
  return hasCapstick ? "pc" : "closed-ball";
}
