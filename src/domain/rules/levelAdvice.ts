/**
 * The quiet advice to raise the levels of a team (décision du 29/12/2026: the XP of a spice makes it show more often,
 * and it names the strength of that bonus): shown when the team is, on average, too far below the level of the arena its
 * trainer is heading for. The thresholds are a PROPOSAL.
 */

/** The level of the teams of the arenas, with 0 to 7 badges (the level of the arena reached with that many badges). */
export const BADGE_LEVELS: readonly number[] = [11, 22, 38, 49, 57, 66, 73, 77];

/** The trainer whose title is « Éleveur » is advised sooner (DOCUMENT_CODAGE.md, « Titres de dresseurs »). */
export const BREEDER_TITLE = "Éleveur";
/** How many levels under the next arena the advice shows from, without a bonus. */
export const ADVICE_GAP = 8;
/** What the title takes off this gap. */
const BREEDER_GAIN = 2;

export interface LevelAdvice {
  /** The average level of the team, rounded down. */
  average: number;
  /** The level of the next arena. */
  target: number;
  /** The XP bonus of the spice, in per cent; 0 without one. */
  bonus: number;
}

/** The gap the advice shows from: one level less for each 10 % of XP, two less with the title « Éleveur ». */
export function adviceGap(bonus: number, breeder: boolean): number {
  return ADVICE_GAP - Math.floor(Math.max(0, bonus) / 10) - (breeder ? BREEDER_GAIN : 0);
}

/** The advice to show for a team, or none: no team, every badge owned, or levels close enough. */
export function levelAdvice(levels: readonly number[], badges: number, bonus = 0, breeder = false): LevelAdvice | null {
  const target = BADGE_LEVELS[Math.max(0, Math.floor(badges))];
  if (!levels.length || target === undefined) return null;
  const mean = levels.reduce((sum, level) => sum + level, 0) / levels.length;
  if (target - mean < adviceGap(bonus, breeder)) return null;
  return { average: Math.floor(mean), target, bonus };
}

export function levelAdviceText({ average, target, bonus }: LevelAdvice): string {
  const spice = bonus > 0 ? ` Bonus d'XP de l'épice : +${bonus} %.` : "";
  return `💡 Montée de niveau conseillée : l'équipe est au niveau ${average} en moyenne, la prochaine arène au niveau ${target}.${spice}`;
}
