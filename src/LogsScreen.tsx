import { useState } from "react";
import { clearLogs, closeLogs, formatLogs, logUserName, useLogs, type LogEntry, type LogKind } from "./logger";
import { addDraftAttachment, useDraftAccount } from "./suggestions/draft";
import { journalExtract } from "./suggestions/journal";
import { openSuggestions } from "./suggestionsDialog";

const KIND_LABELS: Record<LogKind, string> = { action: "Action", erreur: "Erreur", info: "Info" };

function formatTime(time: string): string {
  const date = new Date(time);
  return Number.isNaN(date.getTime()) ? time : date.toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

/** Every action and error recorded in this browser, the latest first, to understand what led to a bug. */
export default function LogsScreen() {
  const entries = useLogs();
  const [errorsOnly, setErrorsOnly] = useState(false);
  const [message, setMessage] = useState("");
  const errorCount = entries.filter((entry) => entry.kind === "erreur").length;
  const shown = (errorsOnly ? entries.filter((entry) => entry.kind === "erreur") : entries).slice().reverse();
  // Signed in, an error of the account (or from before any sign-in) goes into the « Boîte à propositions » with the
  // entries before it (questionnaire 130).
  const account = useDraftAccount();
  const proposable = (entry: LogEntry) => Boolean(account) && entry.kind === "erreur" && (entry.userId ? entry.userId === account : !entry.user);

  function propose(entry: LogEntry) {
    const error = addDraftAttachment(journalExtract(entries, entries.indexOf(entry)));
    if (error) {
      setMessage(error);
      return;
    }
    closeLogs();
    openSuggestions();
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(formatLogs(entries));
      setMessage("Journal copié.");
    } catch {
      setMessage("Copie impossible : utilisez « Télécharger ».");
    }
  }

  function download() {
    const url = URL.createObjectURL(new Blob([formatLogs(entries)], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `journal-pokemon-uneon-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <main className="logs-page">
      <header className="pokedex-header">
        <h1>Journal</h1>
        <div className="pokedex-header-actions">
          <button className="secondary" type="button" aria-pressed={errorsOnly} onClick={() => setErrorsOnly((current) => !current)}>Erreurs seulement</button>
          {/* The emoji are a decoration: the buttons are named by their words. */}
          <button className="secondary" type="button" onClick={() => { void copy(); }}><span aria-hidden="true">📋 </span>Copier</button>
          <button className="secondary" type="button" onClick={download}><span aria-hidden="true">💾 </span>Télécharger</button>
          <button className="secondary" type="button" onClick={() => { clearLogs(); setMessage("Journal effacé."); }}><span aria-hidden="true">🗑️ </span>Effacer</button>
          <button className="secondary" type="button" aria-label="Fermer le journal" title="Fermer le journal" onClick={closeLogs}>↩️</button>
        </div>
      </header>
      <p className="logs-summary" role="status">
        {entries.length} entrée{entries.length > 1 ? "s" : ""}, dont {errorCount} erreur{errorCount > 1 ? "s" : ""}.
        {" "}Le journal reste dans ce navigateur : rien n'est envoyé. {message}
      </p>
      {shown.length ? (
        <ol className="logs-list panel" aria-label="Entrées du journal">
          {shown.map((entry, index) => (
            <li className={`log-entry log-${entry.kind}`} key={`${entry.time}-${shown.length - index}`}>
              <time dateTime={entry.time}>{formatTime(entry.time)}</time>
              <b>{KIND_LABELS[entry.kind] ?? entry.kind}</b>
              <span className="log-user" title="Qui était connecté">{logUserName(entry) ?? "Non connecté"}</span>
              <span className="log-message">{entry.message}</span>
              {proposable(entry) && (
                <button
                  type="button"
                  className="secondary log-propose"
                  title="Joindre cette erreur et les entrées qui la précèdent à une proposition"
                  onClick={() => propose(entry)}
                >
                  <span aria-hidden="true">📥 </span>Proposer
                </button>
              )}
              {entry.details && <pre>{entry.details}</pre>}
            </li>
          ))}
        </ol>
      ) : (
        <p className="empty">{errorsOnly ? "Aucune erreur enregistrée." : "Le journal est vide."}</p>
      )}
    </main>
  );
}
