/**
 * The rules of the shops (DOCUMENT_CODAGE.md, slice 5 and section 17): an object is bought and sold at the same price; a
 * fossil sold to the museum gives half as much again (S29), and so does a nugget (questionnaire 135); the CT the workbook
 * gives no price to costs what its power says (S28). A unique object is bought once and never sold back; the PtdR may go
 * under 0. The base holds these prices (migration 0021, written from them by src/data/shopSql.ts) and decides: what is here
 * plays the local mode and tells the rules on the screen.
 */

export type TradeKind = "purchase" | "sale";

/** Objects of a basket: how many of each. */
export interface BasketLine {
  item: string;
  quantity: number;
}

/** The merchant who pays more for some objects, and how much more. */
export const MUSEUM = "Musée";
const NUGGETS: ReadonlySet<string> = new Set(["Pépite", "Maxi Pépite"]);

/** The merchant who pays half as much again for an object; null: none does. */
export function bonusMerchant(item: string, category: string | null | undefined): string | null {
  return category === "Fossiles" || NUGGETS.has(item) ? MUSEUM : null;
}

/** What one object brings back in a shop, from its price and the merchant who pays more for it. */
export function resaleIn(shop: string, price: number, bonusAt: string | null): number {
  return bonusAt === shop ? Math.floor((price * 3) / 2) : price;
}

/** The price of a CT the workbook gives none to (S28): 1 000 for a status move; null: its power is not a number. */
export function ctPrice(category: string | null | undefined, power: number | null | undefined): number | null {
  if (category === "Statut") return 1000;
  return power ? Math.round((400 + power * (power - 30)) / 50) * 50 : null;
}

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

/** « Poké Ball ×5 », « Potion ». */
export function goodsText({ item, quantity }: BasketLine): string {
  return quantity > 1 ? `${item} ×${quantity.toLocaleString("fr-FR")}` : item;
}

/** « Poké Ball ×5, Potion et 3 autres objets »: the first `most` lines of a basket, then how many are left. */
export function basketText(lines: readonly BasketLine[], most = Infinity): string {
  const shown = lines.slice(0, most).map(goodsText).join(", ");
  const left = lines.length - most;
  return left > 0 ? `${shown} et ${left === 1 ? "un autre objet" : `${left} autres objets`}` : shown;
}
