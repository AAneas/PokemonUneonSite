/**
 * Statistics of a Pokémon at a level, from its base statistics (workbook, 📊Stats, rows 1 to 9; DOCUMENT_CODAGE.md,
 * annexe A.3). These formulas are those of the project, not those of the official games; no EV, IV or nature in V1.
 */

export interface Stats {
  hp: number;
  attack: number;
  defense: number;
  specialAttack: number;
  specialDefense: number;
  speed: number;
}

export type StatName = keyof Stats;

/** PV = ⌊(⌊2 × base × level / 100⌋ + level + 10) × 1,23⌋. */
export function hpAtLevel(base: number, level: number): number {
  return Math.floor(((Math.floor((2 * base * level) / 100) + level + 10) * 123) / 100);
}

/** The HP of a Pokémon whose most HP change with its form: the same share of them, and never K.O. because of it. */
export function sameShare(hp: number, from: number, to: number): number {
  return hp <= 0 || from <= 0 ? hp : Math.max(1, Math.min(to, Math.round((hp * to) / from)));
}

/** The same statistics, with what each one won or lost besides: never under 1. */
export function withGains(stats: Stats, gains: Partial<Stats> | undefined): Stats {
  if (!gains) return stats;
  const changed = { ...stats };
  for (const name of Object.keys(gains) as StatName[]) changed[name] = Math.max(1, stats[name] + (gains[name] ?? 0));
  return changed;
}

/** Any other statistic = ⌊(⌊2 × base × level / 100⌋ + 5) × 1,27⌋. */
export function statAtLevel(base: number, level: number): number {
  return Math.floor(((Math.floor((2 * base * level) / 100) + 5) * 127) / 100);
}

/** `baseStats`: HP, Attack, Defense, Special Attack, Special Defense, Speed, as in the Pokédex. */
export function statsAtLevel(baseStats: readonly number[], level: number): Stats {
  if (baseStats.length !== 6) throw new Error("Six statistiques de base sont attendues.");
  const [hp, attack, defense, specialAttack, specialDefense, speed] = baseStats;
  return {
    hp: hpAtLevel(hp, level),
    attack: statAtLevel(attack, level),
    defense: statAtLevel(defense, level),
    specialAttack: statAtLevel(specialAttack, level),
    specialDefense: statAtLevel(specialDefense, level),
    speed: statAtLevel(speed, level),
  };
}

/** What one vitamin adds to its statistic, and how many of each a Pokémon takes at most (migration 0013; ASSUMPTION). */
export const VITAMIN_POINTS = 2;
export const VITAMIN_MOST = 10;

/** The statistics with the vitamins a Pokémon took (demand of 27/12/2026): 2 points each. */
export function withVitamins(stats: Stats, vitamins: Partial<Record<StatName, number>> | undefined): Stats {
  if (!vitamins) return stats;
  const raised = { ...stats };
  for (const name of Object.keys(raised) as StatName[]) raised[name] += VITAMIN_POINTS * Math.max(0, Math.floor(vitamins[name] ?? 0));
  return raised;
}

export const MIN_STAGE = -6;
export const MAX_STAGE = 6;

export function clampStage(stage: number): number {
  return Math.max(MIN_STAGE, Math.min(MAX_STAGE, Math.trunc(stage)));
}

/**
 * What a raised or lowered statistic is multiplied by: 1,5 at +1, 2 at +2… 4 at +6; 2/3 at −1… 1/4 at −6.
 * ASSUMPTION: the document asks for stages without giving their values; these are those of the official games.
 */
export function stageMultiplier(stage: number): number {
  const value = clampStage(stage);
  return value >= 0 ? (2 + value) / 2 : 2 / (2 - value);
}

/**
 * The same for accuracy and evasion: 4/3 at +1… 3 at +6; 3/4 at −1… 1/3 at −6.
 * ASSUMPTION: values of the official games, as above.
 */
export function accuracyStageMultiplier(stage: number): number {
  const value = clampStage(stage);
  return value >= 0 ? (3 + value) / 3 : 3 / (3 - value);
}
