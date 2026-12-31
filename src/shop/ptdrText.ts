import { goodsOf, restorePointDate, shopOf } from "../tableEvents";
import type { PtdrLine } from "../types";

const text = (value: unknown) => (typeof value === "string" ? value : "");

/** Why the PtdR of a character changed, as its journal says it (S30, migration 0021). */
export function ptdrReasonText({ reason, amount, detail }: Pick<PtdrLine, "reason" | "amount" | "detail">): string {
  const note = text(detail.note);
  const goods = `${goodsOf(detail.lines, Infinity)}${shopOf(detail)}`;
  switch (reason) {
    case "creation":
      return "🌱 Solde de départ";
    case "opening":
      return "📖 Solde à l'ouverture de ce journal";
    case "master":
      return `${amount < 0 ? "➖ Retirés" : "➕ Donnés"} par le meneur${note ? ` : ${note}` : ""}`;
    case "battle":
      return `⚔️ ${note || "Combat"}`;
    case "title":
      return `🏷️ Titre « ${text(detail.title) || "?"} »`;
    case "pokedex":
      return `📕 Pokédex : ${String(detail.count ?? "?")} Pokémon ${detail.kind === "owned" ? "possédés" : "vus"}`;
    case "purchase":
      return `🛒 Achat : ${goods}`;
    case "sale":
      return `💰 Vente : ${goods}`;
    case "purchase_cancelled":
      return `↩️ Achat annulé : ${goods}`;
    case "sale_cancelled":
      return `↩️ Vente annulée : ${goods}`;
    case "restore":
      return `⏪ Retour de la table au point du ${restorePointDate(detail.pointAt)}`;
    default:
      return "Autre changement";
  }
}
