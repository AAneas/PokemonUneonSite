/**
 * The trade of Sapereau and Excavarenne (DOCUMENT_CODAGE.md, slice 14; questionnaire 148): when the Pokémon of the
 * encounter is one of them, it offers an object against a Baie Nanab instead of fighting at once. As many trades as the
 * player has Baies Nanab; the objects of Excavarenne of which it has one only are given once by the same Excavarenne
 * (another one met has all its stock again). As `barter` (migration 0015).
 *
 * Refused before any trade, or without a Baie Nanab, the Pokémon flees without a fight (answer of 25/12/2026); after a
 * trade, it stays while a player is in the zone: the trade goes on, or the fight, the Ball, the Capstick.
 *
 * Those of the market of the Coin Plante-au-feu are not wild: they belong to trainers, NPC (answer of 28/12/2026). So
 * the same trade is made without an encounter too, by a game master, from the bag of a character (`market_barter`,
 * migration 0015): nothing keeps there what an Excavarenne already gave, the game master judges it.
 */

/** What every trade costs. */
export const BARTER_PRICE = "Baie Nanab";

/** What both offer, as many as wanted. */
export const COMMON_OFFER: readonly string[] = ["Baie Oran", "Baie Fraive", "Baie Ceriz", "Petit Champignon"];

/** What Excavarenne offers besides, one of each, as in the rules. */
export const DIGGER_OFFER: readonly string[] = ["Baie Sitrus", "Baie Prine", "Double Extra", "Esquive Extra", "Épice bonus"];

export type Trader = "sapereau" | "excavarenne";

/** The form of each merchant, for a trade without an encounter: what the journal names. */
export const TRADER_FORMS: Readonly<Record<Trader, string>> = { sapereau: "U659", excavarenne: "U660" };

/** The name of each merchant. */
export const TRADER_NAMES: Readonly<Record<Trader, string>> = { sapereau: "Sapereau", excavarenne: "Excavarenne" };

/** Sapereau (U659, 0659) or Excavarenne (U660, 0660), whatever their form; null for any other Pokémon. */
export function traderOf(formId: string): Trader | null {
  if (!/^(U|0)6(59|60)(?!\d)/.test(formId)) return null;
  return /^(U|0)660/.test(formId) ? "excavarenne" : "sapereau";
}

/** What the Pokémon still offers, once it gave `bartered`. */
export function barterOffer(formId: string, bartered: readonly string[]): string[] {
  const trader = traderOf(formId);
  if (!trader) return [];
  return [...COMMON_OFFER, ...(trader === "excavarenne" ? DIGGER_OFFER.filter((item) => !bartered.includes(item)) : [])];
}

/** What keeps this trade from being made, or null: a Pokémon that does not trade, an object it does not offer, no Baie Nanab. */
export function barterRefusal(formId: string, bartered: readonly string[], item: string, nanabs: number): string | null {
  const trader = traderOf(formId);
  if (!trader) return "Seuls Sapereau et Excavarenne proposent un troc.";
  if (DIGGER_OFFER.includes(item) && trader === "excavarenne" && bartered.includes(item)) return `Ce Pokémon a déjà donné son « ${item} ».`;
  if (!barterOffer(formId, bartered).includes(item)) return `Ce Pokémon ne propose pas « ${item} ».`;
  if (nanabs < 1) return "Il faut une Baie Nanab dans le sac pour ce troc.";
  return null;
}
