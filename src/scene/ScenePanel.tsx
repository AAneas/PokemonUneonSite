import { lazy, Suspense, useState } from "react";
import type { GameAdapter } from "../data/gameAdapter";
import type { Table } from "../types";
import "./scene.css";

/**
 * The scene notes of a table, on its page, for its game masters only (DOCUMENT_CODAGE.md, annexe I.6): texts of the scenario, each
 * with a part to say to the players. Nothing happens by itself. The panel is closed until a game master opens it, then stays as it
 * was left in this browser: what it shows is not for the players, who may look at the screen of a game master. The notes are read
 * when it opens.
 */

const SceneNotes = lazy(() => import("./SceneNotes"));

/** Whether the panel was left open in this browser. */
const OPEN_KEY = "pokemon-uneon:scene-notes-open";

function wasOpen(): boolean {
  try {
    return localStorage.getItem(OPEN_KEY) === "1";
  } catch {
    return false;
  }
}

function keepOpen(open: boolean): void {
  try {
    if (open) localStorage.setItem(OPEN_KEY, "1");
    else localStorage.removeItem(OPEN_KEY);
  } catch {
    // Private browsing: closed next time.
  }
}

export function ScenePanel({ adapter, table, userId }: {
  adapter: GameAdapter;
  table: Table;
  /** The game master who reads them. */
  userId: string;
}) {
  const [open, setOpen] = useState(wasOpen);
  return (
    <section className="panel scene-panel" aria-labelledby="scene-title">
      <header className="sheet-header">
        <h2 id="scene-title">📜 Notes de scène <small>pour les meneurs seulement</small></h2>
        <div className="sheet-actions">
          <button type="button" className="secondary" aria-expanded={open} onClick={() => { keepOpen(!open); setOpen(!open); }}>{open ? "Masquer" : "Afficher"}</button>
        </div>
      </header>
      {open && (
        <Suspense fallback={<p role="status">Chargement des notes de scène…</p>}>
          <SceneNotes key={`${userId} ${table.id}`} adapter={adapter} table={table} userId={userId} />
        </Suspense>
      )}
    </section>
  );
}
