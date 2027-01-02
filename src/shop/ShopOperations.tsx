import { shopName, zoneName } from "../data/zoneNames";
import { basketText, signedPtdr } from "../domain/rules/shop";
import { ofName } from "../domain/words";
import type { ShopOperation } from "../types";

/** « l'achat de Poké Ball ×5, Potion »: what « Annuler » is about. */
export function operationText({ kind, lines }: ShopOperation): string {
  return `${kind === "purchase" ? "l'achat" : "la vente"} ${ofName(basketText(lines, 4))}`;
}

/**
 * Purchases and sales, the latest first, with « Annuler » for who may (`onCancel` null: nobody here); `everywhere`: those of the
 * table, so who, when and where too.
 */
export function ShopOperations({ operations, everywhere = false, busy, onCancel }: {
  operations: readonly ShopOperation[];
  everywhere?: boolean;
  busy: boolean;
  onCancel: ((operation: ShopOperation) => void) | null;
}) {
  return (
    <ul className="shop-operations">
      {operations.map((operation) => (
        <li key={operation.id} data-cancelled={operation.cancelledAt !== null || undefined}>
          {everywhere && <time dateTime={operation.createdAt}>{new Date(operation.createdAt).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}</time>}
          <span className="shop-operation-goods">
            {everywhere && <strong>{operation.characterName || "Personnage sans nom"} </strong>}
            {operation.kind === "purchase" ? "🛒 Achat" : "💰 Vente"} : {basketText(operation.lines)}
            {everywhere && <small> ({shopName(operation.shop)}, {zoneName(operation.zone)})</small>}
          </span>
          <b>{signedPtdr(operation.kind === "purchase" ? -operation.total : operation.total)}</b>
          {operation.cancelledAt !== null && <small className="shop-cancelled">{operation.cancelReason === "restore" ? "défait par un retour de la table" : "annulé"}</small>}
          {onCancel && operation.cancellable && (
            <button type="button" className="link-button" disabled={busy} aria-label={`Annuler ${operationText(operation)}`} onClick={() => onCancel(operation)}>Annuler</button>
          )}
        </li>
      ))}
    </ul>
  );
}
