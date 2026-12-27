import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { CloseIcon } from "./components/Icons";
import { ANSWER_MAX_LENGTH, COMMENT_MAX_LENGTH, SUGGESTION_MAX_LENGTH, type GameAdapter } from "./data/gameAdapter";
import { setAppliedSpeciesChanges } from "./speciesChanges";
import type { Suggestion, SuggestionReaction, SuggestionStatus } from "./types";

/**
 * The "Boîte à propositions", a window over the page it was opened from: anyone signed in writes a proposal,
 * comments on one and gives it a 👍 or a 👎; a game master validates or refuses it, with a comment if they wish,
 * and deletes a refused one. Proposals and comments are anonymous, and everyone reads them with their answer
 * (DOCUMENT_CODAGE.md, §13 and S24). A change of a species proposed by a game master is accepted by « Appliquer »,
 * which applies it to the whole site (migration 0011); only game masters read what it changes.
 */

type SuggestionStore = Pick<
  GameAdapter,
  "listSuggestions" | "addSuggestion" | "answerSuggestion" | "subscribeSuggestions" | "addSuggestionComment" | "reactToSuggestion" | "deleteSuggestion"
  | "applySpeciesChange"
  | "loadSpeciesOverrides"
>;

const STATUS_LABELS: Record<SuggestionStatus, string> = { pending: "⏳ En attente", accepted: "✅ Validée", refused: "❌ Refusée" };
const FILTERS: Array<{ value: SuggestionStatus; label: string }> = [
  { value: "pending", label: "En attente" },
  { value: "accepted", label: "Validées" },
  { value: "refused", label: "Refusées" },
];

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" });
}

function message(caught: unknown, fallback: string): string {
  return caught instanceof Error ? caught.message : fallback;
}

/**
 * For a game master: the comment, then "Valider" and "Refuser". An answered proposal may be answered again; a
 * refused one is deleted instead of being refused again. A change of a species is accepted by « Appliquer », asked
 * to be confirmed as it holds for the whole site at once; refused once applied (confirmed too), it is taken out of the
 * species again (decision of 27/12/2026).
 */
function AnswerForm({ suggestion, onAnswer, onApply, onDelete }: {
  suggestion: Suggestion;
  onAnswer: (status: Exclude<SuggestionStatus, "pending">, answer: string) => Promise<void>;
  onApply: (answer: string) => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const [answer, setAnswer] = useState(suggestion.answer ?? "");
  const [sending, setSending] = useState(false);
  const fieldId = `answer-${suggestion.id}`;
  const refused = suggestion.status === "refused";
  const toApply = Boolean(suggestion.speciesChange) && !suggestion.appliedAt;
  const applied = Boolean(suggestion.appliedAt);

  async function run(action: () => Promise<void>) {
    setSending(true);
    try {
      await action();
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="suggestion-answer-form">
      <label htmlFor={fieldId}>Commentaire du meneur</label>
      <textarea id={fieldId} value={answer} maxLength={ANSWER_MAX_LENGTH} rows={2} onChange={(event) => setAnswer(event.target.value)} />
      <div className="suggestion-actions">
        {toApply ? (
          <button
            className="primary"
            type="button"
            disabled={sending}
            title="Applique cette modification d'espèce à tout le site"
            onClick={() => { if (window.confirm("Appliquer cette modification d'espèce à tout le site ?")) void run(() => onApply(answer)); }}
          >
            Appliquer
          </button>
        ) : (
          <button className="primary" type="button" disabled={sending} onClick={() => { void run(() => onAnswer("accepted", answer)); }}>
            {suggestion.status === "accepted" ? "Valider à nouveau" : "Valider"}
          </button>
        )}
        {applied ? (
          <button
            className="secondary"
            type="button"
            disabled={sending}
            title="Retire cette modification de l'espèce, pour tout le site"
            onClick={() => { if (window.confirm("Refuser cette modification déjà appliquée ? Elle sera retirée de l'espèce pour tout le site.")) void run(() => onAnswer("refused", answer)); }}
          >
            Refuser
          </button>
        ) : refused ? (
          <button
            className="secondary danger"
            type="button"
            disabled={sending}
            onClick={() => { if (window.confirm("Supprimer cette proposition, avec ses commentaires ?")) void run(onDelete); }}
          >
            Supprimer
          </button>
        ) : (
          <button className="secondary" type="button" disabled={sending} onClick={() => { void run(() => onAnswer("refused", answer)); }}>
            Refuser
          </button>
        )}
      </div>
    </div>
  );
}

/** The comments of a proposal, the oldest first, and the field to add one. */
function Comments({ suggestion, onComment }: { suggestion: Suggestion; onComment: (text: string) => Promise<void> }) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const fieldId = `comment-${suggestion.id}`;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSending(true);
    try {
      await onComment(text);
      setText("");
    } catch {
      // The error is shown at the top of the window.
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="suggestion-comments">
      {suggestion.comments.length > 0 && (
        <ul aria-label="Commentaires">
          {suggestion.comments.map((comment) => (
            <li key={comment.id} className="suggestion-comment">
              <time dateTime={comment.createdAt}>{formatDate(comment.createdAt)}</time>
              <span>{comment.text}</span>
            </li>
          ))}
        </ul>
      )}
      <form className="suggestion-comment-form" onSubmit={submit}>
        <label className="visually-hidden" htmlFor={fieldId}>Ajouter un commentaire</label>
        <input id={fieldId} value={text} maxLength={COMMENT_MAX_LENGTH} placeholder="Ajouter un commentaire…" onChange={(event) => setText(event.target.value)} />
        <button className="secondary" type="submit" disabled={sending || !text.trim()}>Commenter</button>
      </form>
    </div>
  );
}

export default function SuggestionsScreen({ adapter, isMaster, onClose }: { adapter: SuggestionStore; isMaster: boolean; onClose: () => void }) {
  const [suggestions, setSuggestions] = useState<Suggestion[] | null>(null);
  const [text, setText] = useState("");
  // The statuses shown: several may be chosen, and add up; none chosen shows them all.
  const [filters, setFilters] = useState<ReadonlySet<SuggestionStatus>>(() => new Set());
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [sending, setSending] = useState(false);
  const dialog = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => {
    try {
      setSuggestions(await adapter.listSuggestions());
    } catch (caught) {
      setSuggestions((current) => current ?? []);
      setError(message(caught, "Impossible de lire les propositions."));
    }
  }, [adapter]);

  useEffect(() => {
    void refresh();
    return adapter.subscribeSuggestions(() => { void refresh(); });
  }, [adapter, refresh]);

  // The Escape key closes the window; the focus goes into it when it opens.
  useEffect(() => {
    dialog.current?.focus();
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [onClose]);

  /** Runs a change, then reads the proposals again; a failure is shown at the top of the window. */
  async function change(action: () => Promise<unknown>, fallback: string) {
    setError("");
    setNotice("");
    try {
      await action();
      await refresh();
    } catch (caught) {
      setError(message(caught, fallback));
      throw caught;
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSending(true);
    try {
      await change(() => adapter.addSuggestion(text), "Envoi impossible.");
      setText("");
      setNotice("Merci ! Votre proposition est enregistrée.");
    } catch {
      // Already shown.
    } finally {
      setSending(false);
    }
  }

  function react(suggestion: Suggestion, reaction: SuggestionReaction) {
    // A second click on the same one takes it back.
    void change(() => adapter.reactToSuggestion(suggestion.id, suggestion.reactions.mine === reaction ? null : reaction), "Réaction impossible.")
      .catch(() => undefined);
  }

  function toggleFilter(value: SuggestionStatus) {
    setFilters((current) => {
      const next = new Set(current);
      if (!next.delete(value)) next.add(value);
      return next;
    });
  }

  const count = (value: SuggestionStatus) => (suggestions ?? []).filter((suggestion) => suggestion.status === value).length;
  const shown = (suggestions ?? []).filter((suggestion) => filters.size === 0 || filters.has(suggestion.status));

  return (
    <div className="suggestions-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="suggestions-dialog" role="dialog" aria-modal="true" aria-labelledby="suggestions-title" tabIndex={-1} ref={dialog}>
        <header className="suggestions-dialog-header">
          <h1 id="suggestions-title">Boîte à propositions</h1>
          <button className="secondary close-button" type="button" aria-label="Fermer la boîte à propositions" title="Fermer" onClick={onClose}><CloseIcon /></button>
        </header>

        <section className="panel suggestion-new" aria-labelledby="suggestion-new-title">
          <h2 id="suggestion-new-title">Proposer une idée</h2>
          <form onSubmit={submit}>
            <label htmlFor="suggestion-text">Votre proposition</label>
            <textarea
              id="suggestion-text"
              value={text}
              onChange={(event) => setText(event.target.value)}
              maxLength={SUGGESTION_MAX_LENGTH}
              rows={3}
              required
              placeholder="Une idée pour le site ou pour le jeu, une correction à faire…"
            />
            <p className="suggestion-hint">Les propositions et les commentaires sont anonymes : votre pseudonyme n’est pas enregistré. Tout le monde peut les lire, avec la réponse du meneur.</p>
            <button className="primary" type="submit" disabled={sending || !text.trim()}>{sending ? "Envoi…" : "Envoyer"}</button>
          </form>
          {notice && <p className="success" role="status">{notice}</p>}
          {error && <p className="error" role="alert">{error}</p>}
        </section>

        <section className="panel suggestion-list-panel" aria-labelledby="suggestion-list-title">
          <div className="suggestion-list-header">
            <h2 id="suggestion-list-title">Propositions</h2>
            <div className="suggestion-filters" role="group" aria-label="Filtrer les propositions">
              {FILTERS.map(({ value, label }) => (
                <button key={value} type="button" className={filters.has(value) ? "active" : ""} aria-pressed={filters.has(value)} onClick={() => toggleFilter(value)}>
                  {label} <span>{count(value)}</span>
                </button>
              ))}
            </div>
          </div>
          {suggestions === null ? (
            <p className="empty" role="status">Chargement des propositions…</p>
          ) : shown.length === 0 ? (
            <p className="empty">{suggestions.length ? "Aucune proposition dans ces catégories." : "Aucune proposition pour le moment."}</p>
          ) : (
            <ul className="suggestion-list">
              {shown.map((suggestion) => (
                <li key={suggestion.id} className={`suggestion suggestion-${suggestion.status}`}>
                  <div className="suggestion-meta">
                    <span className="suggestion-status">{STATUS_LABELS[suggestion.status]}</span>
                    <time dateTime={suggestion.createdAt}>{formatDate(suggestion.createdAt)}</time>
                    <span className="suggestion-reactions">
                      {(["up", "down"] as const).map((reaction) => (
                        <button
                          key={reaction}
                          type="button"
                          className="suggestion-reaction"
                          aria-pressed={suggestion.reactions.mine === reaction}
                          aria-label={`${reaction === "up" ? "J’aime" : "Je n’aime pas"} (${suggestion.reactions[reaction]})`}
                          onClick={() => react(suggestion, reaction)}
                        >
                          {reaction === "up" ? "👍" : "👎"} {suggestion.reactions[reaction]}
                        </button>
                      ))}
                    </span>
                  </div>
                  <p className="suggestion-text">{suggestion.text}</p>
                  {suggestion.appliedAt && (
                    <p className="suggestion-applied">🧬 Modification appliquée à tout le site le {formatDate(suggestion.appliedAt)}.</p>
                  )}
                  {suggestion.answer && (
                    <p className="suggestion-answer"><b>Réponse du meneur :</b> {suggestion.answer}</p>
                  )}
                  <Comments suggestion={suggestion} onComment={(comment) => change(() => adapter.addSuggestionComment(suggestion.id, comment), "Commentaire impossible.")} />
                  {isMaster && (
                    <AnswerForm
                      suggestion={suggestion}
                      onAnswer={(status, comment) => change(async () => {
                        await adapter.answerSuggestion(suggestion.id, status, comment);
                        // Refused once applied: the species loses it at once on this page.
                        if (status === "refused" && suggestion.appliedAt) setAppliedSpeciesChanges(await adapter.loadSpeciesOverrides());
                      }, "Réponse impossible.").catch(() => undefined)}
                      // The Pokédex of this page shows the change at once; the others within a few seconds.
                      onApply={(comment) => change(async () => setAppliedSpeciesChanges(await adapter.applySpeciesChange(suggestion.id, comment)), "Application impossible.").catch(() => undefined)}
                      onDelete={() => change(() => adapter.deleteSuggestion(suggestion.id), "Suppression impossible.").catch(() => undefined)}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
