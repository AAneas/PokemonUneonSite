import { useCallback, useEffect, useState } from "react";
import type { GameAdapter } from "./data/gameAdapter";
import { isMissingFunction } from "./data/rpc";
import { restorePointDate, restoreReasonText } from "./tableEvents";
import type { RestorePoint, Table } from "./types";

/**
 * The restore points of a table, for its game masters (DOCUMENT_CODAGE.md, questionnaire complet; migration 0011): the
 * site makes them by itself before what changes the table, and keeps the last 50. A game master goes back to one
 * after a confirmation; only the data of the table go back, and the return is noted in its journal.
 */

type RestoreStore = Pick<GameAdapter, "listRestorePoints" | "restoreTable">;

/** What a point is called in the list: when, and before what. */
export function restorePointLabel(point: RestorePoint): string {
  const reason = restoreReasonText(point.reason, point.payload);
  return `${restorePointDate(point.createdAt)}${reason ? ` — ${reason}` : ""}`;
}

export default function RestorePointsDialog({ adapter, table, onClose, onRestored }: {
  adapter: RestoreStore;
  table: Table;
  onClose: () => void;
  /** The table went back to a point: what the page shows of it is to read again. */
  onRestored: () => void;
}) {
  const [points, setPoints] = useState<RestorePoint[] | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const read = useCallback(async () => {
    try {
      setPoints(await adapter.listRestorePoints(table.id));
    } catch (caught) {
      setPoints((current) => current ?? []);
      setError(isMissingFunction(caught)
        ? "Mise à jour de la base à faire : les points de restauration ne sont pas encore disponibles (migration 0011)."
        : caught instanceof Error ? caught.message : "Lecture des points de restauration impossible.");
    }
  }, [adapter, table.id]);

  useEffect(() => {
    void read();
  }, [read]);

  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose]);

  async function restore(point: RestorePoint) {
    const question = `Revenir au point du ${restorePointLabel(point)} ?\n\n`
      + `Les données de la table « ${table.name} » redeviennent celles de ce moment : son scénario, ses découvertes, les personnages qui y jouent, `
      + "le personnage actif et la montée de niveau de chaque membre. Les fiches, les équipes et les PtdR ne changent pas.";
    if (!window.confirm(question)) return;
    setError("");
    setNotice("");
    setBusy(true);
    try {
      await adapter.restoreTable(point.id);
      setNotice(`La table est revenue au point du ${restorePointDate(point.createdAt)}.`);
      onRestored();
      await read();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Retour impossible.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="account-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="account-dialog restore-dialog" role="dialog" aria-modal="true" aria-labelledby="restore-dialog-title">
        <header className="account-dialog-header">
          <h2 id="restore-dialog-title">Points de restauration — {table.name}</h2>
          <button type="button" className="secondary" aria-label="Fermer" title="Fermer" onClick={onClose}>✕</button>
        </header>
        <section className="panel restore-points">
          <p className="hint">
            Le site crée un point avant chaque évolution, avant l'arrivée, le retrait ou la suppression d'un personnage, et avant chaque retour.
            Les 50 derniers sont gardés. Un retour ne touche que les données de la table.
          </p>
          {notice && <p className="success" role="status">{notice}</p>}
          {error && <p className="error" role="alert">{error}</p>}
          {points === null ? (
            <p className="empty" role="status">Chargement des points de restauration…</p>
          ) : points.length === 0 ? (
            <p className="empty">Aucun point de restauration pour le moment.</p>
          ) : (
            <ul className="restore-point-list" aria-label="Points de restauration">
              {points.map((point) => (
                <li key={point.id}>
                  <span>{restorePointLabel(point)}</span>
                  <button type="button" className="secondary" disabled={busy} onClick={() => { void restore(point); }}>Revenir</button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
