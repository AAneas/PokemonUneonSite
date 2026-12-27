import { FormEvent, useCallback, useEffect, useMemo, useRef, useState, type ClipboardEvent, type DragEvent } from "react";
import { shrinkImage } from "./characters/Illustration";
import { CloseIcon } from "./components/Icons";
import { Required } from "./components/Required";
import { ANSWER_MAX_LENGTH, COMMENT_MAX_LENGTH, SUGGESTION_MAX_LENGTH, type GameAdapter } from "./data/gameAdapter";
import { setAppliedSpeciesChanges } from "./speciesChanges";
import { CATEGORIES, categoryLabel, HTML_BLOCKS_MAX, IMAGE_MAX_BYTES, IMAGES_MAX, isCategory, SUGGESTION_IMAGE_SIZE } from "./suggestions/attachments";
import { dataUrl, HtmlBlockView, JournalExtractView, SuggestionImageView } from "./suggestions/AttachmentViews";
import {
  addDraftAttachment, clearDraft, isDraftEmpty, removeDraftAttachment, setDraftCategory, setDraftText, useDraft, useDraftUnsaved, type DraftAttachment,
} from "./suggestions/draft";
import { fold, identityFoundIn } from "./suggestions/identity";
import { startInspection, takeInspectionNotice } from "./suggestions/Inspector";
import { suggestionMarkdown } from "./suggestions/markdown";
import { forgetMine, isUnseen, keyOf, markAnswersSeen, newAuthorKey, noteSuggestions, rememberMine, useMineVersion } from "./suggestions/mine";
import { similarSuggestions } from "./suggestions/similar";
import type { Suggestion, SuggestionCategory, SuggestionReaction, SuggestionStatus } from "./types";

/**
 * The "Boîte à propositions", a window over the page it was opened from: anyone signed in writes a proposal,
 * comments on one and gives it a 👍 or a 👎; a game master validates, marks done or refuses it, with a comment if they
 * wish, and deletes a refused one. Proposals and comments are anonymous, and everyone reads them with their answer
 * (DOCUMENT_CODAGE.md, §13 and S24). A change of a species proposed by a game master is accepted by « Appliquer »,
 * which applies it to the whole site (migration 0011); only game masters read what it changes.
 *
 * Questionnaire 130: the proposal being written is a draft of this browser for this account, kept when the box closes;
 * it carries a category, up to 3 images (file, address, pasting, dropping), blocks of HTML designated in the mode of
 * inspection and extracts of the journal, each taken back by its ✕. Before sending, the box asks if a block shows
 * the pseudonym or the name of a character of the user. The browser keeps the key of each proposal it sent
 * (« Mes propositions »): it edits them while unanswered, and withdraws them.
 */

type SuggestionStore = Pick<
  GameAdapter,
  "listSuggestions" | "addSuggestion" | "answerSuggestion" | "subscribeSuggestions" | "addSuggestionComment" | "reactToSuggestion" | "deleteSuggestion"
  | "applySpeciesChange" | "loadSpeciesOverrides" | "editMySuggestion" | "withdrawMySuggestion"
  | "loadSuggestionImage" | "reportSuggestionImage" | "hideSuggestionImage"
>;

const STATUS_LABELS: Record<SuggestionStatus, string> = { pending: "⏳ En attente", accepted: "✅ Validée", done: "🛠️ Faite", refused: "❌ Refusée" };
const FILTERS: Array<{ value: SuggestionStatus; label: string }> = [
  { value: "pending", label: "En attente" },
  { value: "accepted", label: "Validées" },
  { value: "done", label: "Faites" },
  { value: "refused", label: "Refusées" },
];
type Sort = "recent" | "liked";

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" });
}

function message(caught: unknown, fallback: string): string {
  return caught instanceof Error ? caught.message : fallback;
}

/** An address of a picture of Google Drive becomes the address of the picture itself. */
export function imageAddress(text: string): string | null {
  const value = text.trim();
  const drive = /^https:\/\/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=\w+&)?id=)([A-Za-z0-9_-]{10,80})/.exec(value);
  if (drive) return `https://drive.google.com/thumbnail?id=${drive[1]}&sz=w${SUGGESTION_IMAGE_SIZE}`;
  return /^https:\/\/\S+$/i.test(value) && value.length <= 2000 ? value : null;
}

/**
 * For a game master: the comment, then "Valider", "Faite" and "Refuser". An answered proposal may be answered again; a
 * refused one is deleted instead of being refused again. A change of a species is accepted by « Appliquer », asked
 * to be confirmed as it holds for the whole site at once; refused once applied (confirmed too), it is taken out of the
 * species again (decision of 27/12/2026). It is never « Faite ».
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
        {!suggestion.speciesChange && (
          <button className="secondary" type="button" disabled={sending} title="La proposition est faite sur le site ou dans le jeu" onClick={() => { void run(() => onAnswer("done", answer)); }}>
            {suggestion.status === "done" ? "Faite à nouveau" : "Faite"}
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

function CategorySelect({ id, value, onChange }: { id: string; value: SuggestionCategory | null; onChange: (value: SuggestionCategory | null) => void }) {
  return (
    <select id={id} value={value ?? ""} onChange={(event) => onChange(isCategory(event.target.value) ? event.target.value : null)}>
      <option value="">Sans catégorie</option>
      {CATEGORIES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
    </select>
  );
}

/** « Mes propositions »: the author's browser edits its proposal while no game master answered, or withdraws it. */
function MineActions({ suggestion, onEdit, onWithdraw }: {
  suggestion: Suggestion;
  onEdit: (text: string, category: SuggestionCategory | null) => Promise<void>;
  onWithdraw: () => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(suggestion.text);
  const [category, setCategory] = useState<SuggestionCategory | null>(suggestion.category ?? null);
  const [sending, setSending] = useState(false);
  const pending = suggestion.status === "pending";

  async function run(action: () => Promise<void>, after?: () => void) {
    setSending(true);
    try {
      await action();
      after?.();
    } catch {
      // Shown at the top of the window.
    } finally {
      setSending(false);
    }
  }

  if (editing) {
    return (
      <form className="suggestion-mine-edit" onSubmit={(event) => { event.preventDefault(); void run(() => onEdit(text, category), () => setEditing(false)); }}>
        <label htmlFor={`mine-text-${suggestion.id}`}>Ma proposition <Required /></label>
        <textarea id={`mine-text-${suggestion.id}`} value={text} maxLength={SUGGESTION_MAX_LENGTH} rows={3} required onChange={(event) => setText(event.target.value)} />
        <label htmlFor={`mine-category-${suggestion.id}`}>Catégorie</label>
        <CategorySelect id={`mine-category-${suggestion.id}`} value={category} onChange={setCategory} />
        <div className="suggestion-actions">
          <button className="primary" type="submit" disabled={sending || !text.trim()}>Enregistrer</button>
          <button className="secondary" type="button" onClick={() => { setEditing(false); setText(suggestion.text); setCategory(suggestion.category ?? null); }}>Annuler</button>
        </div>
      </form>
    );
  }
  return (
    <div className="suggestion-mine-actions">
      {pending
        ? <button className="link-button" type="button" onClick={() => setEditing(true)}>Modifier</button>
        : <span className="suggestion-hint">Un meneur a répondu : elle ne se modifie plus.</span>}
      <button className="link-button danger" type="button" disabled={sending} onClick={() => {
        if (window.confirm("Retirer votre proposition, avec ses commentaires et ses images ?")) void run(onWithdraw);
      }}>Retirer</button>
    </div>
  );
}

/** What the draft carries, each with its ✕. */
function DraftAttachments({ attachments }: { attachments: readonly DraftAttachment[] }) {
  if (!attachments.length) return null;
  return (
    <ul className="suggestion-draft-attachments" aria-label="Pièces jointes">
      {attachments.map((item) => {
        const remove = (
          <button type="button" className="attachment-remove" aria-label="Retirer cette pièce jointe" title="Retirer" onClick={() => removeDraftAttachment(item.id)}>
            <CloseIcon />
          </button>
        );
        if (item.kind === "image") {
          const src = "url" in item ? item.url : "data" in item ? dataUrl(item.data) : null;
          return (
            <li key={item.id} className="draft-image">
              {src && <img src={src} alt="Image jointe" referrerPolicy="no-referrer" />}
              {remove}
            </li>
          );
        }
        if (item.kind === "html") {
          return (
            <li key={item.id} className="draft-block">
              <details>
                <summary><span aria-hidden="true">🧩 </span>Élément : {item.page || "page"}</summary>
                <pre><code>{item.html}</code></pre>
              </details>
              {remove}
            </li>
          );
        }
        return (
          <li key={item.id} className="draft-block">
            <details>
              <summary><span aria-hidden="true">🧾 </span>Extrait du journal ({item.entries.length} entrée{item.entries.length > 1 ? "s" : ""})</summary>
              <ol>{item.entries.map((entry, index) => <li key={index}>{entry.message}</li>)}</ol>
            </details>
            {remove}
          </li>
        );
      })}
    </ul>
  );
}

export default function SuggestionsScreen({ adapter, isMaster, onClose }: { adapter: SuggestionStore; isMaster: boolean; onClose: () => void }) {
  const [suggestions, setSuggestions] = useState<Suggestion[] | null>(null);
  const draft = useDraft();
  const unsaved = useDraftUnsaved();
  const mine = useMineVersion();
  // The statuses shown: several may be chosen, and add up; none chosen shows them all.
  const [filters, setFilters] = useState<ReadonlySet<SuggestionStatus>>(() => new Set());
  const [onlyMine, setOnlyMine] = useState(false);
  const [category, setCategory] = useState<SuggestionCategory | "">("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<Sort>("recent");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [sending, setSending] = useState(false);
  const [busy, setBusy] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [urlOpen, setUrlOpen] = useState(false);
  const [zoom, setZoom] = useState<string | null>(null);
  const [highlight, setHighlight] = useState<string | null>(null);
  // The answers not seen when the box opened, marked « Nouvelle réponse » while it stays open.
  const [fresh, setFresh] = useState<ReadonlySet<string>>(() => new Set());
  const freshTaken = useRef(false);
  const dialog = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    try {
      const list = await adapter.listSuggestions();
      setSuggestions(list);
      noteSuggestions(list);
      if (!freshTaken.current) {
        freshTaken.current = true;
        setFresh(new Set(list.filter(isUnseen).map((item) => item.id)));
      }
      markAnswersSeen(list);
    } catch (caught) {
      setSuggestions((current) => current ?? []);
      setError(message(caught, "Impossible de lire les propositions."));
    }
  }, [adapter]);

  useEffect(() => {
    void refresh();
    return adapter.subscribeSuggestions(() => { void refresh(); });
  }, [adapter, refresh]);

  // Back from the mode of inspection: what happened to the element.
  useEffect(() => {
    const found = takeInspectionNotice();
    if (found) (found.error ? setError : setNotice)(found.text);
  }, []);

  // The Escape key closes the large image, then the window; the focus goes into it when it opens.
  useEffect(() => {
    dialog.current?.focus();
    const close = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (zoom) setZoom(null);
      else onClose();
    };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [onClose, zoom]);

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

  const imageCount = draft.attachments.filter((item) => item.kind === "image").length;
  const blockCount = draft.attachments.filter((item) => item.kind === "html").length;

  async function addFiles(files: readonly File[]) {
    const images = files.filter((file) => file.type.startsWith("image/"));
    if (!images.length) return;
    setError("");
    setNotice("");
    for (const file of images) {
      setBusy("Réduction de l’image…");
      try {
        const data = await shrinkImage(file, SUGGESTION_IMAGE_SIZE, IMAGE_MAX_BYTES);
        const refused = addDraftAttachment({ kind: "image", data });
        if (refused) {
          setError(refused);
          break;
        }
      } catch (caught) {
        setError(message(caught, "Image illisible."));
        break;
      } finally {
        setBusy("");
      }
    }
  }

  function addAddress(event: FormEvent) {
    event.preventDefault();
    const url = imageAddress(imageUrl);
    if (!url) {
      setError("L’adresse de l’image doit commencer par https://.");
      return;
    }
    const refused = addDraftAttachment({ kind: "image", url });
    if (refused) setError(refused);
    else {
      setError("");
      setImageUrl("");
      setUrlOpen(false);
    }
  }

  function onPaste(event: ClipboardEvent) {
    const files = Array.from(event.clipboardData.files).filter((file) => file.type.startsWith("image/"));
    if (!files.length) return;
    event.preventDefault();
    void addFiles(files);
  }

  function onDrop(event: DragEvent) {
    const files = Array.from(event.dataTransfer.files);
    if (!files.some((file) => file.type.startsWith("image/"))) return;
    event.preventDefault();
    void addFiles(files);
  }

  function inspect() {
    startInspection();
    onClose();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const found = identityFoundIn(draft.attachments);
    if (found.length && !window.confirm(
      `Ce que vous joignez contient ${found.map((name) => `« ${name} »`).join(", ")} : on pourrait reconnaître que vous êtes l’auteur de cette proposition anonyme. L’envoyer quand même ?`,
    )) return;
    setSending(true);
    try {
      const key = newAuthorKey();
      const attachments = draft.attachments.map(({ id: _id, ...item }) => item);
      await change(async () => {
        const sent = await adapter.addSuggestion(draft.text, { category: draft.category, attachments: attachments as typeof attachments, authorKey: key });
        rememberMine(sent.id, key);
      }, "Envoi impossible.");
      clearDraft();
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

  async function copyForClaude(suggestion: Suggestion) {
    try {
      await navigator.clipboard.writeText(suggestionMarkdown(suggestion));
      setError("");
      setNotice("Proposition copiée en Markdown : collez-la dans Claude Code.");
    } catch {
      setError("Copie impossible dans ce navigateur.");
    }
  }

  /** Shows a proposal of the list, found under the field: the filters that would hide it are taken off. */
  function show(id: string) {
    setFilters(new Set());
    setOnlyMine(false);
    setCategory("");
    setSearch("");
    setHighlight(id);
    window.setTimeout(() => document.getElementById(`suggestion-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 0);
  }

  const all = suggestions ?? [];
  const similar = useMemo(() => similarSuggestions(draft.text, all), [draft.text, all]);
  const count = (value: SuggestionStatus) => all.filter((suggestion) => suggestion.status === value).length;
  const query = fold(search.trim());
  const shown = all
    .filter((suggestion) => filters.size === 0 || filters.has(suggestion.status))
    .filter((suggestion) => !onlyMine || suggestion.id in mine)
    .filter((suggestion) => !category || suggestion.category === category)
    .filter((suggestion) => !query || fold([suggestion.text, suggestion.answer ?? "", ...suggestion.comments.map((comment) => comment.text)].join("\n")).includes(query))
    .sort((a, b) => (sort === "liked" ? b.reactions.up - a.reactions.up : 0) || b.createdAt.localeCompare(a.createdAt));
  const hasMine = all.some((suggestion) => suggestion.id in mine);

  return (
    <div className="suggestions-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="suggestions-dialog" role="dialog" aria-modal="true" aria-labelledby="suggestions-title" tabIndex={-1} ref={dialog}>
        <header className="suggestions-dialog-header">
          <h1 id="suggestions-title">Boîte à propositions</h1>
          <button className="secondary close-button" type="button" aria-label="Fermer la boîte à propositions" title="Fermer" onClick={onClose}><CloseIcon /></button>
        </header>

        <section className="panel suggestion-new" aria-labelledby="suggestion-new-title" onPaste={onPaste} onDragOver={(event) => event.preventDefault()} onDrop={onDrop}>
          <h2 id="suggestion-new-title">Proposer une idée</h2>
          <form onSubmit={submit}>
            <div className="suggestion-new-fields">
              <div>
                <label htmlFor="suggestion-text">Votre proposition <Required /></label>
                <textarea
                  id="suggestion-text"
                  value={draft.text}
                  onChange={(event) => setDraftText(event.target.value)}
                  maxLength={SUGGESTION_MAX_LENGTH}
                  rows={3}
                  required
                  placeholder="Une idée pour le site ou pour le jeu, une correction à faire… Vous pouvez y coller ou y déposer une image."
                />
              </div>
              <div>
                <label htmlFor="suggestion-category">Catégorie</label>
                <CategorySelect id="suggestion-category" value={draft.category} onChange={setDraftCategory} />
              </div>
            </div>

            {similar.length > 0 && (
              <div className="suggestion-similar" role="status">
                <p>Ces propositions ressemblent à la vôtre : un 👍 ou un commentaire suffit peut-être.</p>
                <ul>
                  {similar.map((item) => (
                    <li key={item.id}>
                      <button type="button" className="link-button" onClick={() => show(item.id)}>{item.text.length > 120 ? `${item.text.slice(0, 120)}…` : item.text}</button>
                      {" "}<span className="suggestion-status">{STATUS_LABELS[item.status]}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <DraftAttachments attachments={draft.attachments} />

            <div className="suggestion-tools">
              <button type="button" className="secondary" disabled={imageCount >= IMAGES_MAX || Boolean(busy)} title={`Joindre une image de l’appareil (${IMAGES_MAX} au plus)`} onClick={() => fileInput.current?.click()}>
                <span aria-hidden="true">🖼️ </span>Image
              </button>
              <input
                ref={fileInput}
                className="visually-hidden"
                type="file"
                accept="image/*"
                multiple
                tabIndex={-1}
                aria-label="Image à joindre"
                onChange={(event) => { void addFiles(Array.from(event.target.files ?? [])); event.target.value = ""; }}
              />
              <button type="button" className="secondary" disabled={imageCount >= IMAGES_MAX} aria-expanded={urlOpen} title="Joindre une image par son adresse" onClick={() => setUrlOpen((current) => !current)}>
                <span aria-hidden="true">🔗 </span>Lien d’image
              </button>
              <button type="button" className="secondary" disabled={blockCount >= HTML_BLOCKS_MAX} title="Désigner un élément de la page : maintenir le clic dessus joint son HTML" onClick={inspect}>
                <span aria-hidden="true">🔍 </span>Désigner un élément
              </button>
              {busy && <span role="status">{busy}</span>}
            </div>
            {urlOpen && (
              <div className="suggestion-url">
                <label className="visually-hidden" htmlFor="suggestion-image-url">Adresse de l’image</label>
                <input
                  id="suggestion-image-url"
                  type="url"
                  value={imageUrl}
                  placeholder="https://…"
                  onChange={(event) => setImageUrl(event.target.value)}
                  onKeyDown={(event) => { if (event.key === "Enter") addAddress(event); }}
                />
                <button type="button" className="secondary" disabled={!imageUrl.trim()} onClick={addAddress}>Ajouter</button>
              </div>
            )}

            <p className="suggestion-hint">
              Les propositions et les commentaires sont anonymes : votre pseudonyme n’est pas enregistré. Tout le monde peut les lire, avec la réponse du
              meneur ; les éléments de page et les extraits du journal ne sont lus que des meneurs.
              {!isDraftEmpty(draft) && !unsaved && " Brouillon gardé dans ce navigateur pour votre compte."}
            </p>
            {!isDraftEmpty(draft) && unsaved && (
              <p className="suggestion-warning" role="status">Ce navigateur ne peut pas garder votre brouillon : il sera perdu à la fermeture de la page.</p>
            )}
            <div className="suggestion-actions">
              <button className="primary" type="submit" disabled={sending || Boolean(busy) || !draft.text.trim()}>{sending ? "Envoi…" : "Envoyer"}</button>
              {!isDraftEmpty(draft) && (
                <button type="button" className="secondary" onClick={() => { if (window.confirm("Effacer tout le brouillon (texte, images, éléments) ?")) clearDraft(); }}>
                  Tout effacer
                </button>
              )}
            </div>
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
              {hasMine && (
                <button type="button" className={onlyMine ? "active" : ""} aria-pressed={onlyMine} title="Les propositions envoyées depuis ce navigateur" onClick={() => setOnlyMine((current) => !current)}>
                  Mes propositions
                </button>
              )}
            </div>
          </div>
          <div className="suggestion-search">
            <label className="visually-hidden" htmlFor="suggestion-search">Rechercher</label>
            <input id="suggestion-search" type="search" value={search} placeholder="Rechercher…" onChange={(event) => setSearch(event.target.value)} />
            <label className="visually-hidden" htmlFor="suggestion-category-filter">Filtrer par catégorie</label>
            <select id="suggestion-category-filter" value={category} onChange={(event) => setCategory(isCategory(event.target.value) ? event.target.value : "")}>
              <option value="">Toutes les catégories</option>
              {CATEGORIES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
            <label className="visually-hidden" htmlFor="suggestion-sort">Trier</label>
            <select id="suggestion-sort" value={sort} onChange={(event) => setSort(event.target.value === "liked" ? "liked" : "recent")}>
              <option value="recent">Plus récentes</option>
              <option value="liked">Plus de 👍</option>
            </select>
          </div>
          {suggestions === null ? (
            <p className="empty" role="status">Chargement des propositions…</p>
          ) : shown.length === 0 ? (
            <p className="empty">{suggestions.length ? "Aucune proposition ne correspond." : "Aucune proposition pour le moment."}</p>
          ) : (
            <ul className="suggestion-list">
              {shown.map((suggestion) => {
                const key = keyOf(suggestion.id);
                const label = categoryLabel(suggestion.category);
                const attachments = suggestion.attachments ?? [];
                return (
                  <li key={suggestion.id} id={`suggestion-${suggestion.id}`} className={`suggestion suggestion-${suggestion.status}${highlight === suggestion.id ? " highlighted" : ""}`}>
                    <div className="suggestion-meta">
                      <span className="suggestion-status">{STATUS_LABELS[suggestion.status]}</span>
                      <span className="suggestion-tags">
                        <time dateTime={suggestion.createdAt}>{formatDate(suggestion.createdAt)}</time>
                        {suggestion.editedAt && <span className="suggestion-edited" title={formatDate(suggestion.editedAt)}>modifiée</span>}
                        {label && <span className="suggestion-category">{label}</span>}
                        {key && <span className="suggestion-mine" title="Envoyée depuis ce navigateur">Ma proposition</span>}
                        {fresh.has(suggestion.id) && <span className="suggestion-fresh">Nouvelle réponse</span>}
                      </span>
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
                    {attachments.some((item) => item.kind === "image") && (
                      <div className="suggestion-images">
                        {attachments.map((item, index) => item.kind === "image" && (
                          <SuggestionImageView key={index} adapter={adapter} attachment={item} master={isMaster} onZoom={setZoom} />
                        ))}
                      </div>
                    )}
                    {attachments.map((item, index) => (item.kind === "html"
                      ? <HtmlBlockView key={index} block={item} />
                      : item.kind === "journal" ? <JournalExtractView key={index} entries={item.entries} /> : null))}
                    {suggestion.appliedAt && (
                      <p className="suggestion-applied">🧬 Modification appliquée à tout le site le {formatDate(suggestion.appliedAt)}.</p>
                    )}
                    {suggestion.answer && (
                      <p className="suggestion-answer"><b>Réponse du meneur :</b> {suggestion.answer}</p>
                    )}
                    {key && (
                      <MineActions
                        suggestion={suggestion}
                        onEdit={(text, nextCategory) => change(() => adapter.editMySuggestion(suggestion.id, key, text, nextCategory), "Modification impossible.")}
                        onWithdraw={() => change(async () => {
                          await adapter.withdrawMySuggestion(suggestion.id, key);
                          forgetMine(suggestion.id);
                        }, "Retrait impossible.")}
                      />
                    )}
                    <Comments suggestion={suggestion} onComment={(comment) => change(() => adapter.addSuggestionComment(suggestion.id, comment), "Commentaire impossible.")} />
                    {isMaster && (
                      <>
                        <button type="button" className="link-button suggestion-copy" title="Copie la proposition, ses images et ses éléments en Markdown" onClick={() => { void copyForClaude(suggestion); }}>
                          <span aria-hidden="true">📋 </span>Copier pour Claude
                        </button>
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
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
      {zoom && (
        <div className="artwork-zoom" role="dialog" aria-modal="true" aria-label="Image jointe" onClick={() => setZoom(null)}>
          <img src={zoom} alt="Image jointe à la proposition" referrerPolicy="no-referrer" />
        </div>
      )}
    </div>
  );
}
