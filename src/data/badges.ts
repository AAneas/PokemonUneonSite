import TERA_BADGES from "./tera-badges.json";

/**
 * The badges of the arenas, in their order, and the types each one gives the Bracelet Téra (demand of 27/12/2026,
 * migration 0013: `tera_badges`). A game master ticks those a character won; its player then chooses the type of the
 * Bracelet among theirs.
 */
export const BADGES: ReadonlyArray<{ badge: string; types: readonly string[] }> = TERA_BADGES;

/**
 * The illustration of each badge: the files of the Drive folder of the badges given on 27/12/2026, not their « alter »
 * versions; shown while the buttons are emojis (the buttons written in full show their names).
 */
const BADGE_IMAGES: Record<string, string> = {
  Piment: "18djaQ_G5D7mud58PEzWZRxrLM_Y7u7Qk",
  Fossile: "1izR4dIQ3A7e_vtIc4eVzLzPrOz3mUd4J",
  Mineur: "1Mv7AV-TfWTur21yk34Q-nyvnUeOKsCXO",
  Boue: "1S8_oJuasWgpgbpKeHCfEE11TVJnnzXJD",
  Poing: "1roSfC7gxP0y_u39BIER5IQULXdwGtClR",
  Draconique: "1_HBpOE2xhOSYxzKNc-Z7bwU897CZgwxz",
  Valkyrie: "1M0nj2mG5S7pV1T7n46yIJk3xEZ3x99A5",
  Pixie: "16k7Auu6gq2UXYQogRrldMF3hEdTOybVG",
  Kunai: "17M7XUe0Y4Z-P6oBwyb8h1W8gJ-ykmBtb",
  Cinéma: "1NbDY8s4tSdne9KFvET1NoNUMknkMb3A4",
  Papillon: "1ca4nIRswt8YaZBpv2QfEuVQUvatFrOfX",
  Diadème: "1gEfurAL8IXr3_w4qfNYNgiBSBeqyUEDD",
  Microphone: "1zyLpGu6N_tWwYNbxRJf32RFAlmsc36YM",
  Masque: "1rQsVMaFQvBkh9aZR7T5N9Huy64SX19GN",
  Pensées: "1C5emR0CEW9UDViz3RXoApZGvz3slZ2SD",
};

/** The address of the illustration of `badge`, `size` pixels at most; null for a badge without one. */
export function badgeImage(badge: string, size = 96): string | null {
  const file = BADGE_IMAGES[badge];
  return file ? `https://lh3.googleusercontent.com/d/${file}=s${size}` : null;
}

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
