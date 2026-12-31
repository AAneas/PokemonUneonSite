/**
 * The rules of the shops (DOCUMENT_CODAGE.md, slice 5 and section 17): an object is bought and sold at the same price; a
 * fossil sold to the museum gives half as much again (S29), and so do the nuggets (questionnaire 135), the pearls and a few
 * other treasures (31/12/2026); a CT brings back half its price, an object made at the workshop the price of its ingredients
 * (31/12/2026). The CT the workbook gives no price to costs what its power says (S28). A unique object is bought once and never
 * sold back; a purchase does not take the PtdR under −5 000. The base holds these prices (migrations 0021 and 0022) and decides:
 * what is here plays the local mode and tells the rules on the screen.
 */

export type TradeKind = "purchase" | "sale";

/** Objects of a basket: how many of each. */
export interface BasketLine {
  item: string;
  quantity: number;
  /** Made at the workshop: sold back apart from the others, at the price of its ingredients. */
  crafted?: boolean;
  /** The level of a Pokémon bought. */
  level?: number;
}

/** A line of a basket bought or sold: a Pokémon bought comes with the moves it starts with. */
export interface TradeLine extends BasketLine {
  moves?: string[];
}

/** The merchant who pays more for some objects, and the treasures among them. */
export const MUSEUM = "Musée";
const MUSEUM_TREASURES: ReadonlySet<string> = new Set([
  "Pépite", "Maxi Pépite", "Perle", "Os Rare", "Grande Perle", "Morceau d'Étoile", "Perle Triple", "Morceau de Comète",
]);

/** The merchant who pays half as much again for an object; null: none does. */
export function bonusMerchant(item: string, category: string | null | undefined): string | null {
  return category === "Fossiles" || MUSEUM_TREASURES.has(item) ? MUSEUM : null;
}

/** What one object brings back in a shop: its price, half of it for a CT, half as much again for the merchant who looks for it. */
export function resaleIn(shop: string, { item, price, bonusAt }: { item: string; price: number; bonusAt: string | null }): number {
  if (item.startsWith("CT ")) return Math.floor(price / 2);
  return bonusAt === shop ? Math.floor((price * 3) / 2) : price;
}

/**
 * What each object of the workshop brings back once made there: the price of the ingredients of its cheapest recipe (one made
 * there too counts for what it brings back), and never more than the object bought.
 */
export function craftedPrices(
  recipes: ReadonlyArray<{ result: string; options: ReadonlyArray<ReadonlyArray<{ item: string; quantity: number }>> }>,
  priceOf: (item: string) => number | null,
): Map<string, number> {
  const found = new Map<string, number>();
  // An ingredient may be made of others: each round knows one step more.
  for (let round = 0; round <= recipes.length; round += 1) {
    for (const { result, options } of recipes) {
      const costs = options.map((option) => option.reduce((sum, one) => sum + (found.get(one.item) ?? priceOf(one.item) ?? Infinity) * one.quantity, 0));
      const least = Math.min(...costs, priceOf(result) ?? Infinity);
      if (Number.isFinite(least)) found.set(result, least);
    }
  }
  return found;
}

/** The price of a CT the workbook gives none to (S28): 1 000 for a status move; null: its power is not a number. */
export function ctPrice(category: string | null | undefined, power: number | null | undefined): number | null {
  if (category === "Statut") return 1000;
  return power ? Math.round((400 + power * (power - 30)) / 50) * 50 : null;
}

/** A purchase does not take a balance under it (decision of 31/12/2026). */
export const LEAST_AFTER_PURCHASE = -5000;

/** The most of one object in a basket, and the furthest from 0 a balance goes, as the base. */
export const MOST_IN_BASKET = 1_000_000;
export const MOST_PTDR = 1_000_000_000;

/** « 1 400 PtdR », « −200 PtdR ». */
export function ptdrText(amount: number): string {
  return `${amount < 0 ? "−" : ""}${Math.abs(amount).toLocaleString("fr-FR")} PtdR`;
}

/** What a balance gains or loses: « +1 400 PtdR », « −200 PtdR ». */
export function signedPtdr(amount: number): string {
  return `${amount > 0 ? "+" : ""}${ptdrText(amount)}`;
}

/** « Poké Ball ×5 », « Potion », « Potion ×2 (fabriqués) », « Motisma (niveau 25) ». */
export function goodsText({ item, quantity, crafted, level }: BasketLine): string {
  const many = quantity > 1;
  return `${item}${many ? ` ×${quantity.toLocaleString("fr-FR")}` : ""}${crafted ? ` (fabriqué${many ? "s" : ""})` : ""}${level ? ` (niveau ${level})` : ""}`;
}

/** « Poké Ball ×5, Potion et 3 autres objets »: the first `most` lines of a basket, then how many are left. */
export function basketText(lines: readonly BasketLine[], most = Infinity): string {
  const shown = lines.slice(0, most).map(goodsText).join(", ");
  const left = lines.length - most;
  return left > 0 ? `${shown} et ${left === 1 ? "un autre objet" : `${left} autres objets`}` : shown;
}
