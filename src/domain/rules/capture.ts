/**
 * Capture (workbook, 💥Combats, A17; Mecaniques.docx; DOCUMENT_CODAGE.md, « Slice verticale 1 » and annexe A.6):
 *
 *   result = ⌊d100 + Ball + round(40 × (max HP − HP) / max HP) + status + Capstick + (100 − level) / 3⌋ + bonus
 *
 * The HP lost count 40 × HP lost / max HP since the demand of 27/12/2026 (before: HP lost / 2,7); max HP of 0 count as
 * 1. The capture succeeds from 90.
 */
import { floor, round } from "./rounding";
import type { StatusName } from "./status";

export const BALLS = ["Poké Ball", "Super Ball", "Hyper Ball", "Master Ball", "Rapide Ball", "Filet Ball", "Faiblo Ball", "Chrono Ball"] as const;
export type Ball = typeof BALLS[number];

export const CAPTURE_THRESHOLD = 90;
/** The types a Filet Ball is better against. */
export const FILET_TYPES = ["Insecte", "Eau", "Fée"];
/**
 * The upgrades of the Capstick, one by Centre Ranger (questionnaire 138, 27/12/2026): R2 brings the control of a
 * Pokémon (+5 to catch it), R5 the Pokémon under water and with two types (+10), R6 the laser for the flying ones, R8
 * the capture of the legendary ones (+15). Index 0: no upgrade yet (level 1), the Capstick controls no Pokémon.
 */
export const CAPSTICK_CENTERS = ["", "R2", "R5", "R6", "R8"] as const;
/** What a Pokémon the Capstick took control of adds, by the upgrade of the Capstick (0: not controlled). */
export const CAPSTICK_BONUSES = [0, 5, 10, 10, 15];
/** The upgrade of the Capstick that lets legendary Pokémon be caught: that of the Centre Ranger 8. */
export const CAPSTICK_FINAL_LEVEL = CAPSTICK_CENTERS.length - 1;

/** The name of an upgrade of the Capstick: « Centre Ranger 5 »; « Sans amélioration » for none. */
export function capstickUpgradeLabel(upgrades: number): string {
  const center = CAPSTICK_CENTERS[Math.max(0, Math.min(CAPSTICK_FINAL_LEVEL, Math.floor(upgrades)))];
  return center ? `Centre Ranger ${center.slice(1)}` : "Sans amélioration";
}

/** What a Baie Nanab adds to the capture of the Pokémon that ate it (« 🎒Sac » of the workbook). */
export const NANAB_BONUS = 15;

/**
 * Why the Capstick cannot take control of a Pokémon with these upgrades, or null (questionnaire 138): not before R2;
 * under water and with two types from R5; the flying Pokémon (type Vol) from R6, with its laser; the legendary ones from R8. As
 * `capstick_refusal` (migration 0030).
 */
export function capstickRefusal(upgrades: number, target: { types: readonly string[]; water?: boolean; restricted?: boolean }): string | null {
  if (upgrades < 1) return "Le Capstick ne prend le contrôle d'un Pokémon qu'après l'amélioration du Centre Ranger 2.";
  if (target.water && upgrades < 2) return "Sous l'eau, il faut l'amélioration du Centre Ranger 5.";
  if (target.types.length >= 2 && upgrades < 2) return "Un Pokémon à deux types demande l'amélioration du Centre Ranger 5.";
  if (target.types.includes("Vol") && upgrades < 3) return "Un Pokémon volant demande le laser du Centre Ranger 6.";
  if (target.restricted && upgrades < CAPSTICK_FINAL_LEVEL) return "Un Pokémon légendaire demande l'amélioration du Centre Ranger 8.";
  return null;
}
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
  /** 0: the Capstick did not take control of the Pokémon; 1 to 4: it did, with the upgrades of R2 to R8 (+5 to +15). */
  capstickLevel?: number;
  /** What is added after rounding: a title, a Baie Nanab (`NANAB_BONUS`)… */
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
  const wounds = round((40 * Math.max(0, input.maxHp - input.hp)) / Math.max(input.maxHp, 1));
  const beforeBonus = input.roll + ballBonus(input) + wounds + statusBonus(input.statuses) + capstickBonus(input.capstickLevel)
    + (100 - input.level) / 3;
  return floor(beforeBonus) + (input.bonus ?? 0);
}

export interface CaptureAttempt extends CaptureInput {
  /** The Pokémon wants to join the team: it is caught without a roll. */
  wantsToJoin?: boolean;
  /** Legendary or Mythical Pokémon, Paradox Pokémon, Ultra Beast. */
  restricted?: boolean;
  /** The upgrades of the Capstick of the trainer, from 0 (no Capstick or no upgrade) to 4 (R8). */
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
