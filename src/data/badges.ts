import TERA_BADGES from "./tera-badges.json";

/**
 * The badges of the arenas, in their order, and the types each one gives the Bracelet Téra (demand of 27/12/2026,
 * migration 0013: `tera_badges`). A game master ticks those a character won; its player then chooses the type of the
 * Bracelet among theirs.
 */
export const BADGES: ReadonlyArray<{ badge: string; types: readonly string[] }> = TERA_BADGES;

/** Known badges only, in the order of the arenas, each once. */
export function orderedBadges(badges: readonly string[] | undefined): string[] {
  const wanted = new Set(badges ?? []);
  return BADGES.filter((one) => wanted.has(one.badge)).map((one) => one.badge);
}

/** The types the badges give the Bracelet Téra, in alphabetical order. */
export function badgeTypes(badges: readonly string[] | undefined): string[] {
  const owned = new Set(badges ?? []);
  const types = new Set(BADGES.filter((one) => owned.has(one.badge)).flatMap((one) => one.types));
  return [...types].sort((a, b) => a.localeCompare(b, "fr"));
}
