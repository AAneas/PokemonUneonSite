import { useEffect, useMemo, useState } from "react";
import type { GameAdapter } from "../data/gameAdapter";
import { isMissingFunction } from "../data/rpc";
import type { CaptureContext, JournalExtractEntry, SuggestionAttachment, SuggestionImage } from "../types";

/*
 * How the attachments of a proposal are shown (questionnaire 130): the images to everyone (a click shows them large;
 * anyone reports one, a game master hides it), the blocks of HTML and the extracts of the journal to the game masters
 * (folded; the code is never run: the preview is drawn in an isolated frame, without scripts nor anything loaded
 * from outside).
 */

type ImageStore = Pick<GameAdapter, "loadSuggestionImage" | "reportSuggestionImage" | "hideSuggestionImage">;
type HtmlBlock = Extract<SuggestionAttachment, { kind: "html" }>;

export function mimeOf(base64: string): string {
  return base64.startsWith("/9j/") ? "image/jpeg" : "image/webp";
}

export function dataUrl(base64: string): string {
  return `data:${mimeOf(base64)};base64,${base64}`;
}

/** The images already read, for this visit. */
const loaded = new Map<string, SuggestionImage>();

function reason(caught: unknown, fallback: string): string {
  if (isMissingFunction(caught)) return "La base n'est pas encore à jour (migration 0011).";
  return caught instanceof Error ? caught.message : fallback;
}

/**
 * An image of a proposal: by its address, or sent as a file (read from the base). Hidden by a game master, the players
 * see only that it is; the game masters see it marked, with how many reported it.
 */
export function SuggestionImageView({ adapter, attachment, master, onZoom }: {
  adapter: ImageStore;
  attachment: Extract<SuggestionAttachment, { kind: "image" }>;
  master: boolean;
  onZoom: (src: string) => void;
}) {
  const file = "file" in attachment ? attachment.file : null;
  const [image, setImage] = useState<SuggestionImage | null>(() => (file ? loaded.get(file) ?? null : null));
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [version, setVersion] = useState(0);
  const listedHidden = "hidden" in attachment ? attachment.hidden : undefined;

  useEffect(() => {
    if (!file) return undefined;
    const known = loaded.get(file);
    // A change of « hidden » in the list reads the image again.
    if (known && version === 0 && (listedHidden === undefined || known.hidden === listedHidden)) {
      setImage(known);
      return undefined;
    }
    let alive = true;
    adapter.loadSuggestionImage(file)
      .then((found) => { loaded.set(file, found); if (alive) setImage(found); })
      .catch((caught: unknown) => { if (alive) setError(reason(caught, "Image introuvable.")); });
    return () => { alive = false; };
  }, [adapter, file, version, listedHidden]);

  async function act(action: () => Promise<void>, done: string) {
    setError("");
    try {
      await action();
      if (file) loaded.delete(file);
      setVersion((count) => count + 1);
      setNotice(done);
    } catch (caught) {
      setError(reason(caught, "Action impossible."));
    }
  }

  const src = "url" in attachment ? attachment.url : "data" in attachment ? dataUrl(attachment.data) : image?.data ? dataUrl(image.data) : null;
  const hidden = Boolean(image?.hidden);
  return (
    <figure className={`suggestion-image${hidden ? " hidden" : ""}`}>
      {src ? (
        <button type="button" className="suggestion-image-button" title="Agrandir" aria-label="Agrandir l’image jointe" onClick={() => onZoom(src)}>
          <img src={src} alt="Image jointe à la proposition" loading="lazy" referrerPolicy="no-referrer" />
        </button>
      ) : (
        <div className="suggestion-image-placeholder">{error || (hidden ? "Image masquée par un meneur." : "Chargement de l’image…")}</div>
      )}
      {file && (
        <figcaption>
          {hidden && master && <span className="suggestion-image-flag">Masquée</span>}
          {master && Boolean(image?.reports) && <span className="suggestion-image-flag" title="Signalements">⚠️ {image?.reports}</span>}
          {!hidden && (
            <button type="button" className="link-button" onClick={() => {
              if (window.confirm("Signaler cette image à un meneur ?")) void act(() => adapter.reportSuggestionImage(file), "Image signalée.");
            }}>Signaler</button>
          )}
          {master && (
            <button type="button" className="link-button" onClick={() => {
              void act(() => adapter.hideSuggestionImage(file, !hidden), hidden ? "Image remontrée." : "Image masquée.");
            }}>{hidden ? "Remontrer" : "Masquer"}</button>
          )}
          {notice && <span role="status">{notice}</span>}
          {error && src && <span className="error">{error}</span>}
        </figcaption>
      )}
    </figure>
  );
}

/** One line of what the page looked like: theme, colour, window, language, version. */
export function contextLine(context: CaptureContext | undefined): string {
  if (!context) return "";
  return [context.theme && `thème ${context.theme}`, context.color && `couleur ${context.color}`, context.window && `fenêtre ${context.window}`,
    context.language && `langue ${context.language}`, context.version && `version ${context.version}`].filter(Boolean).join(" · ");
}

function escapeAttribute(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

/**
 * The rules of the stylesheets of the site, for the preview to look as the page did. A font the frame would have to
 * fetch is left out: the frame may load nothing, and the browser would note each refusal as an error.
 */
function siteCss(): string {
  const rules: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      for (const rule of Array.from(sheet.cssRules)) {
        if (/^@font-face/i.test(rule.cssText) && /url\(\s*["']?(?!data:)/i.test(rule.cssText)) continue;
        rules.push(rule.cssText);
      }
    } catch {
      // A stylesheet from elsewhere cannot be read: the preview goes without it.
    }
  }
  return rules.join("\n").replace(/<\/style/gi, "<\\/style");
}

/**
 * The document of the preview: the block with the styles of the site and the root as it was (theme, palette). Its
 * rules allow nothing to load from outside, and the frame that shows it runs no script.
 */
export function previewDocument(block: HtmlBlock, css = siteCss()): string {
  const rootClass = escapeAttribute(block.context?.rootClass ?? "");
  const rootStyle = escapeAttribute(block.context?.rootStyle ?? "");
  return `<!DOCTYPE html><html class="${rootClass}" style="${rootStyle}"><head><meta charset="utf-8">`
    + `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:">`
    + `<style>${css}</style><style>body{margin:8px;min-height:0}</style></head><body>${block.html}</body></html>`;
}

/** A block of HTML, for a game master: folded; unfolded, where it comes from, the preview and the code. */
export function HtmlBlockView({ block }: { block: HtmlBlock }) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"preview" | "code">("preview");
  const [copied, setCopied] = useState("");
  const source = useMemo(() => (open && view === "preview" ? previewDocument(block) : ""), [block, open, view]);
  const context = contextLine(block.context);

  async function copy() {
    try {
      await navigator.clipboard.writeText(block.html);
      setCopied("Code copié.");
    } catch {
      setCopied("Copie impossible.");
    }
  }

  return (
    <details className="suggestion-block" onToggle={(event) => setOpen((event.currentTarget as HTMLDetailsElement).open)}>
      <summary><span aria-hidden="true">🧩 </span>Élément joint{block.page ? ` : ${block.page}` : ""}</summary>
      {open && (
        <div className="suggestion-block-body">
          <dl className="suggestion-block-meta">
            {block.address && <><dt>Adresse</dt><dd>{block.address}</dd></>}
            {context && <><dt>Affichage</dt><dd>{context}</dd></>}
            {block.capturedAt && <><dt>Pris le</dt><dd>{new Date(block.capturedAt).toLocaleString("fr-FR")}</dd></>}
          </dl>
          <div className="suggestion-block-tabs" role="group" aria-label="Affichage du bloc">
            <button type="button" aria-pressed={view === "preview"} onClick={() => setView("preview")}>Aperçu</button>
            <button type="button" aria-pressed={view === "code"} onClick={() => setView("code")}>Code</button>
            <button type="button" className="link-button" onClick={() => { void copy(); }}>Copier le code</button>
            {copied && <span role="status">{copied}</span>}
          </div>
          {view === "preview"
            ? <iframe className="suggestion-block-preview" title="Aperçu de l’élément joint" sandbox="" srcDoc={source} referrerPolicy="no-referrer" />
            : <pre className="suggestion-block-code"><code>{block.html}</code></pre>}
        </div>
      )}
    </details>
  );
}

function entryTime(entry: JournalExtractEntry): string {
  if (!entry.time) return "";
  const date = new Date(entry.time);
  return Number.isNaN(date.getTime()) ? entry.time : date.toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

/** An extract of the journal, for a game master: folded, the entries in order, the error last. */
export function JournalExtractView({ entries }: { entries: readonly JournalExtractEntry[] }) {
  return (
    <details className="suggestion-block">
      <summary><span aria-hidden="true">🧾 </span>Extrait du journal ({entries.length} entrée{entries.length > 1 ? "s" : ""})</summary>
      <ol className="suggestion-journal">
        {entries.map((entry, index) => (
          <li key={index} className={`log-${entry.kind}`}>
            <time dateTime={entry.time}>{entryTime(entry)}</time> <b>{entry.kind === "erreur" ? "Erreur" : entry.kind === "info" ? "Info" : "Action"}</b> {entry.message}
            {entry.details && <pre>{entry.details}</pre>}
          </li>
        ))}
      </ol>
    </details>
  );
}
