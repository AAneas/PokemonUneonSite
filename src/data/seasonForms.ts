/**
 * Larveyette, Couverdure and Manternel of Uneon take the form of the season of France, always (demand of 28/12/2026):
 * not only when they are met, but wherever one is kept or shown. Their four forms end with the letter of their season
 * (U540P, U540E, U540A, U540H…); the migration 0015 does the same in the database (`season_letter`, `seasonal_form`).
 *
 * The four seasons hold in the two halves of the year the encounters follow (`currentSeason`): spring from 20 March to
 * 20 June, summer from 21 June to 21 September, autumn from 22 September to 20 December, winter the rest.
 */
export type SeasonLetter = "P" | "E" | "A" | "H";

export const SEASON_NAMES: Readonly<Record<SeasonLetter, string>> = { P: "printemps", E: "été", A: "automne", H: "hiver" };

/** The types of the three species in each season. */
export const SEASON_TYPES: Readonly<Record<SeasonLetter, readonly [string, string]>> = {
  P: ["Plante", "Fée"], E: ["Insecte", "Fée"], A: ["Insecte", "Plante"], H: ["Insecte", "Glace"],
};

const SEASONAL = /^U54[0-2][PEAH]$/;

export function seasonLetter(now = new Date()): SeasonLetter {
  const day = (now.getMonth() + 1) * 100 + now.getDate();
  if (day >= 320 && day <= 620) return "P";
  if (day >= 621 && day <= 921) return "E";
  if (day >= 922 && day <= 1220) return "A";
  return "H";
}

/** The Pokémon changes its form with the season. */
export function isSeasonalForm(formId: string): boolean {
  return SEASONAL.test(formId);
}

/** The form a Pokémon has now: that of the season for the three species, its own for every other. */
export function seasonalForm(formId: string, now = new Date()): string {
  return SEASONAL.test(formId) ? formId.slice(0, 4) + seasonLetter(now) : formId;
}

/** Its types now: those of its form of the season for the three species, those given for every other. */
export function seasonalTypes(formId: string, types: readonly string[], now = new Date()): string[] {
  return SEASONAL.test(formId) ? [...SEASON_TYPES[seasonLetter(now)]] : [...types];
}
