/**
 * Accuracy and critical hits (DOCUMENT_CODAGE.md, « Slice verticale 2 », decisions of 25/12/2026):
 * a d100 for accuracy, then a separate d20 for the critical hit; the roll of a secondary effect is a third one.
 */
import type { Dice } from "../dice";
import { accuracyStageMultiplier, clampStage } from "./stats";

export interface AccuracyModifiers {
  /** The Pokémon that attacks holds a Loupe: accuracy × 1,1. */
  loupe?: boolean;
  /** Stages of accuracy of the Pokémon that attacks, from −6 to +6. */
  accuracyStage?: number;
  /** Stages of evasion of its target, from −6 to +6. */
  evasionStage?: number;
}

/** The highest d100 result that still hits. */
export function accuracyThreshold(accuracy: number, modifiers: AccuracyModifiers = {}): number {
  const stage = clampStage((modifiers.accuracyStage ?? 0) - (modifiers.evasionStage ?? 0));
  return accuracy * (modifiers.loupe ? 1.1 : 1) * accuracyStageMultiplier(stage);
}

export interface HitRoll {
  hit: boolean;
  /** The d100; null for a move that always hits: no die is rolled. */
  roll: number | null;
  threshold: number | null;
}

/**
 * The move hits when the d100 is at most its accuracy. `accuracy` null (written "-"): it always hits, whatever the
 * stages of accuracy and evasion.
 */
export function rollHit(dice: Dice, accuracy: number | null, modifiers: AccuracyModifiers = {}): HitRoll {
  if (accuracy === null) return { hit: true, roll: null, threshold: null };
  const threshold = accuracyThreshold(accuracy, modifiers);
  const roll = dice.d100("Précision");
  return { hit: roll <= threshold + 1e-9, roll, threshold };
}

export interface CriticalRoll {
  critical: boolean;
  roll: number;
}

/** A critical hit on 20 of the d20; on 19 or 20 with a Griffe Rasoir. */
export function rollCritical(dice: Dice, options: { griffeRasoir?: boolean } = {}): CriticalRoll {
  const roll = dice.d20("Critique");
  return { critical: roll >= (options.griffeRasoir ? 19 : 20), roll };
}

/** The third roll: a secondary effect that has `chance` chances out of 100 happens when the d100 is at most `chance`. */
export function rollEffect(dice: Dice, chance: number, label = "Effet"): { happens: boolean; roll: number | null } {
  if (chance >= 100) return { happens: true, roll: null };
  if (chance <= 0) return { happens: false, roll: null };
  const roll = dice.d100(label);
  return { happens: roll <= chance, roll };
}
