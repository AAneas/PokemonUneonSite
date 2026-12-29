/**
 * The unique objects (demand of 28/12/2026): a character has one of each rare object and of each lure at most. So no
 * quantity is told nor asked for them, and a game master takes one out of a bag with a cross. As `item_is_unique`
 * (migration 0015): the objects of the pockets « Objets rares » and « Leurres », for an object of no list too, that a
 * game master put in one of them.
 */

/** The pockets whose objects are unique. */
export const UNIQUE_POCKETS: readonly string[] = ["Objets rares", "Leurres"];

/**
 * The rare objects of the rules (src/data/items.json, pocket « Objets rares »): the list `use_item` keeps in the bag
 * (migrations 0013 and 0014), and that of `item_is_unique` (0015).
 */
export const RARE_ITEMS: readonly string[] = ["Smartphone", "Capstick", "Bracelet Téra", "Bracelet Téra-Méga", "Tente",
  "Atelier Pokéball", "Canne à Pêche", "Nectar", "Cartouche de jeu vidéo", "Clé USB", "Vase Scellé", "Orbe Platiné", "Orbe Adamant",
  "Orbe Perlé", "Plaque Légende", "Gracidée", "Miroir Sacré", "Masques"];

const RARE_LOWER: ReadonlySet<string> = new Set(RARE_ITEMS.map((name) => name.toLowerCase()));

/** A lure (« Leurre Eau ») or a rare object of the rules, whatever its case. */
export function isUniqueName(name: string): boolean {
  return /^Leurre\s/i.test(name) || RARE_LOWER.has(name.toLowerCase());
}

/** A unique object: one of the rules, or one whose pocket (`pocket`) is a unique one. */
export function isUniqueItem(name: string, pocket?: string | null): boolean {
  return isUniqueName(name) || (typeof pocket === "string" && UNIQUE_POCKETS.includes(pocket));
}

/** What a bag answers to a second one, as `bag_add`. */
export function uniqueRefusal(name: string): string {
  return `« ${name} » est unique : un sac n'en garde qu'un.`;
}
