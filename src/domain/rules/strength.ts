import { statsAtLevel, type Stats } from "./stats";

/**
 * How strong a wild Pokémon is beside the team of the one who scanned it (questionnaire 138, 27/12/2026: « plutôt
 * fort ou plutôt faible par rapport à l'équipe, sur plusieurs degrés »). Hypothesis of « Code », to be confirmed: the
 * sum of its six statistics at its level, beside the mean of those of the Pokémon of the team, in five degrees.
 */

export type StrengthDegree = "very-weak" | "weak" | "even" | "strong" | "very-strong";

export const STRENGTH_LABELS: Record<StrengthDegree, string> = {
  "very-weak": "Très faible",
  weak: "Plutôt faible",
  even: "De force égale",
  strong: "Plutôt fort",
  "very-strong": "Très fort",
};

/** The sum of the six statistics of a Pokémon at its level. */
export function strengthOf(baseStats: readonly number[], level: number): number {
  const stats: Stats = statsAtLevel(baseStats, level);
  return stats.hp + stats.attack + stats.defense + stats.specialAttack + stats.specialDefense + stats.speed;
}

/** The degree of a Pokémon of strength `wild` beside a team of the strengths `team`; null without a team. */
export function strengthDegree(wild: number, team: readonly number[]): StrengthDegree | null {
  if (team.length === 0) return null;
  const mean = team.reduce((sum, one) => sum + one, 0) / team.length;
  if (mean <= 0) return null;
  // Under 0.6 of the mean: « très faible »; under 0.85: « plutôt faible »; up to 1.15: « de force égale »; up to 1.5:
  // « plutôt fort »; above: « très fort ».
  const ratio = wild / mean;
  if (ratio < 0.6) return "very-weak";
  if (ratio < 0.85) return "weak";
  if (ratio <= 1.15) return "even";
  if (ratio <= 1.5) return "strong";
  return "very-strong";
}
