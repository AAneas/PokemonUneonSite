/**
 * The quiet advice to raise the levels of a team (décision du 29/12/2026): it grows along the way, so that the team is
 * almost at the level of the next champion when it faces them. Each zone between two arenas has the level a team should
 * have there; the furthest one the table met wild Pokémon in counts. The XP of a spice makes the advice show sooner, and
 * it names the strength of that bonus. The numbers were accepted on 29/12/2026.
 */
import zones from "../../data/zones.json";

/** The level of the teams of the arenas, with 0 to 7 badges (the level of the arena reached with that many badges). */
export const BADGE_LEVELS: readonly number[] = [11, 22, 38, 49, 57, 66, 73, 77];
/** The town of each of these arenas. */
export const ARENA_ZONES: readonly string[] = ["V2", "V3", "V5", "V6", "V7", "V8", "V9", "V10"];
/** The towns of the prologues too: a table was perhaps there long before their arena. */
const PROLOGUE_ZONES: readonly string[] = ["V8", "V9"];
/** The level of a team that starts the campaign. */
const FIRST_LEVEL = 5;

/** The trainer whose title is « Éleveur » is advised sooner (DOCUMENT_CODAGE.md, « Titres de dresseurs »). */
export const BREEDER_TITLE = "Éleveur";
/** How many levels under that of the zone the advice shows from, without a bonus. */
export const ADVICE_GAP = 2;

export interface LevelAdvice {
  /** The average level of the team, rounded down. */
  average: number;
  /** The level to have at this step of the way. */
  aim: number;
  /** The level of the next arena. */
  target: number;
  /** The XP bonus of the spice, in per cent; 0 without one. */
  bonus: number;
}

/** The gap the advice shows from: one level less for each 10 % of XP, one less with the title « Éleveur »; never none. */
export function adviceGap(bonus: number, breeder: boolean): number {
  return Math.max(0, ADVICE_GAP - Math.floor(Math.max(0, bonus) / 10) - (breeder ? 1 : 0));
}

/**
 * The level a team should have with these badges, in the furthest of the zones its table was in: that of the arena before
 * at first, one level under the next champion in the town of the arena. Null once every badge is owned.
 */
export function stepLevel(badges: number, visited: readonly string[]): number | null {
  const step = Math.max(0, Math.floor(badges));
  const target = BADGE_LEVELS[step];
  if (target === undefined) return null;
  const at = (id: string) => zones.findIndex((zone) => zone.id === id);
  const from = step === 0 ? -1 : at(ARENA_ZONES[step - 1]);
  const to = at(ARENA_ZONES[step]);
  const start = step === 0 ? FIRST_LEVEL : BADGE_LEVELS[step - 1];
  const reached = visited.filter((id) => at(id) <= to || !PROLOGUE_ZONES.includes(id)).map(at);
  const furthest = Math.min(to, Math.max(from, ...reached));
  return Math.round(start + ((target - 1 - start) * (furthest - from)) / (to - from));
}

/** The advice to show for a team, or none: no team, every badge owned, or levels close enough to those of the step. */
export function levelAdvice(levels: readonly number[], badges: number, visited: readonly string[], bonus = 0, breeder = false): LevelAdvice | null {
  const aim = stepLevel(badges, visited);
  if (!levels.length || aim === null) return null;
  const mean = levels.reduce((sum, level) => sum + level, 0) / levels.length;
  if (mean >= aim || aim - mean < adviceGap(bonus, breeder)) return null;
  return { average: Math.floor(mean), aim, target: BADGE_LEVELS[Math.max(0, Math.floor(badges))], bonus };
}

export function levelAdviceText({ average, aim, target, bonus }: LevelAdvice): string {
  const spice = bonus > 0 ? ` Bonus d'XP de l'épice : +${bonus} %.` : "";
  return `💡 Montée de niveau conseillée : l'équipe est au niveau ${average} en moyenne, visez le niveau ${aim} à cette étape (prochaine arène au niveau ${target}).${spice}`;
}
