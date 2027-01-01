import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import type { GameAdapter } from "./data/gameAdapter";
import { isMissingFunction } from "./data/rpc";
import { loadSpeciesNames, type NameOf } from "./data/speciesNames";
import { restorePointDate, restoreReasonText } from "./tableEvents";
import type { RestorePoint, Table } from "./types";

/**
 * The restore points of a table, for its game masters (DOCUMENT_CODAGE.md, questionnaire complet; migration 0011): the
 * site makes them by itself before what changes the table (and after each Ball thrown), and keeps the last 50. A game
 * master goes back to one after a confirmation: the data of the table and its characters go back, and the return is
 * noted in its journal.
 */

// Loaded once a point is explored: it draws Pokémon, moves and objects.
const RestorePointExplorer = lazy(() => import("./restorePoint/RestorePointExplorer"));

/** What a point is called in the list: when, and before what. */
export function restorePointLabel(point: RestorePoint, nameOf?: NameOf): string {
  const reason = restoreReasonText(point.reason, point.payload, nameOf);
  return `${restorePointDate(point.createdAt)}${reason ? ` — ${reason}` : ""}`;
}

export default function RestorePointsDialog({ adapter, table, onClose, onRestored }: {
  adapter: GameAdapter;
  table: Table;
  onClose: () => void;
  /** The table went back to a point: what the page shows of it is to read again. */
  onRestored: () => void;
}) {
  const [points, setPoints] = useState<RestorePoint[] | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  // The point explored, if any (demand of 30/12/2026).
  const [explored, setExplored] = useState<RestorePoint | null>(null);
  // The points of a capture name the wild Pokémon by its form: their names come once loaded.
  const [nameOf, setNameOf] = useState<NameOf | undefined>(undefined);
  useEffect(() => {
    let current = true;
    void loadSpeciesNames().then((found) => { if (current) setNameOf(() => found); });
    return () => { current = false; };
  }, []);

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
    // From a point explored, back to the list first.
    const close = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (explored) setExplored(null);
      else onClose();
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose, explored]);

  async function restore(point: RestorePoint) {
    const question = `Revenir au point du ${restorePointLabel(point, nameOf)} ?\n\n`
      + `Les données de la table « ${table.name} » redeviennent celles de ce moment : son scénario, sa zone, son heure, ses découvertes, les personnages qui y jouent, `
      + "le personnage actif et la montée de niveau de chaque membre, ainsi que la fiche, l'équipe et le PC, les PtdR, le sac et le Pokédex "
      + "de chacun de ses personnages (les Pokémon voulus restent). Les achats et les ventes faits depuis sont défaits. Un personnage supprimé depuis "
      + "revient. La rencontre en cours ne change pas.";
    if (!window.confirm(question)) return;
    setError("");
    setNotice("");
    setBusy(true);
    try {
      await adapter.restoreTable(point.id);
      setNotice(`La table est revenue au point du ${restorePointDate(point.createdAt)}.`);
      setExplored(null);
      onRestored();
      await read();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Retour impossible.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(point: RestorePoint) {
    if (!window.confirm(`Supprimer le point du ${restorePointLabel(point, nameOf)} ?\n\nIl ne sera plus possible d'y revenir. La table et ses personnages ne changent pas.`)) return;
    setError("");
    setNotice("");
    setBusy(true);
    try {
      await adapter.deleteRestorePoint(point.id);
      setNotice(`Le point du ${restorePointDate(point.createdAt)} est supprimé.`);
      setExplored(null);
      await read();
    } catch (caught) {
      setError(isMissingFunction(caught) ? "Mise à jour de la base à faire : supprimer un point attend la migration 0020."
        : caught instanceof Error ? caught.message : "Suppression impossible.");
    } finally {
      setBusy(false);
    }
  }

  if (explored) {
    return (
      <div className="account-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
        <div className="account-dialog restore-dialog exploring" role="dialog" aria-modal="true" aria-labelledby="restore-dialog-title">
          <header className="account-dialog-header">
            <h2 id="restore-dialog-title">Point du {restorePointLabel(explored, nameOf)}</h2>
            <span className="point-header-actions">
              <button type="button" className="secondary" onClick={() => setExplored(null)}>↩️ Tous les points</button>
              <button type="button" className="secondary" disabled={busy} onClick={() => { void restore(explored); }}>⏪ Revenir à ce point</button>
              <button type="button" className="secondary" disabled={busy} aria-label="Supprimer ce point" title="Supprimer ce point" onClick={() => { void remove(explored); }}>🗑️</button>
              <button type="button" className="secondary" aria-label="Fermer" title="Fermer" onClick={onClose}>✕</button>
            </span>
          </header>
          {error && <p className="error" role="alert">{error}</p>}
          <Suspense fallback={<section className="panel"><p className="empty" role="status">Lecture du point…</p></section>}>
            <RestorePointExplorer key={explored.id} adapter={adapter} point={explored} />
          </Suspense>
        </div>
      </div>
    );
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
            Le site crée un point avant chaque évolution, avant l'arrivée, le retrait ou la suppression d'un personnage, avant qu'un Pokémon soit
            relâché ou envoyé au PC, ou qu'un objet soit donné, avant chaque combat, chaque achat, chaque vente et chaque changement de zone, après
            chaque Ball lancée, et avant chaque retour. Les 50 derniers sont gardés.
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
                  <span>{restorePointLabel(point, nameOf)}</span>
                  <span className="restore-point-actions">
                    <button type="button" className="secondary" title="Voir la table telle qu'elle était, et ce qui a changé depuis" onClick={() => { setError(""); setNotice(""); setExplored(point); }}>Explorer</button>
                    <button type="button" className="secondary" disabled={busy} onClick={() => { void restore(point); }}>Revenir</button>
                    <button type="button" className="secondary" disabled={busy} aria-label="Supprimer" title="Supprimer ce point" onClick={() => { void remove(point); }}>🗑️</button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
