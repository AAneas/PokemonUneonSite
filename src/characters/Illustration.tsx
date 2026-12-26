import { useEffect, useState, type ChangeEvent } from "react";
import type { GameAdapter } from "../data/gameAdapter";
import { isMissingFunction } from "../data/rpc";
import DRIVE_ILLUSTRATIONS from "../data/driveIllustrations.json";
import type { IllustrationFile, IllustrationList } from "../types";

/*
 * The illustration of a character (questionnaires 63 to 66, 26/12/2026): a web address, an image of the Drive
 * folder of the proposed illustrations (« drive:<id> »), or a file sent from the device (« fichier:<uuid> »). Only
 * the files are kept in the database, made 512 px wide at most and WebP; the others are shown from where they are.
 */

const reason = (caught: unknown, fallback: string) => (caught instanceof Error ? caught.message : fallback);
const UPDATE_NEEDED = "La base n'est pas encore à jour (migration 0009).";
export const SHARE_QUESTION = "Êtes-vous sûr de vouloir rendre cette image visible par tous ?";
/** The longest side of a file sent, in pixels. */
export const ILLUSTRATION_SIZE = 512;

export type IllustrationSource = "web" | "drive" | "file";

export function illustrationSource(ref: string): IllustrationSource | null {
  const value = ref.trim();
  if (/^https:\/\/\S+$/i.test(value)) return "web";
  if (/^drive:[A-Za-z0-9_-]{10,80}$/.test(value)) return "drive";
  if (/^fichier:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) return "file";
  return null;
}

/** The address of an image of the Drive folder, as a picture of 512 px. */
export function driveImageUrl(ref: string): string {
  return `https://drive.google.com/thumbnail?id=${encodeURIComponent(ref.slice("drive:".length))}&sz=w${ILLUSTRATION_SIZE}`;
}

/** The images of the Drive folder (scripts/import-drive-illustrations.mjs), as references. */
export const DRIVE_REFS: readonly string[] = (DRIVE_ILLUSTRATIONS as string[]).map((id) => `drive:${id}`);

function mimeOf(base64: string): string {
  return base64.startsWith("/9j/") ? "image/jpeg" : "image/webp";
}

/**
 * Makes a file of the device an image of 512 px at most, in WebP; in JPEG where the browser cannot write WebP
 * (some Safari). Gives it in base64.
 */
export async function shrinkImage(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Ce fichier n'est pas une image.");
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error("Image illisible."); });
  const scale = Math.min(1, ILLUSTRATION_SIZE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Votre navigateur ne sait pas réduire cette image.");
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  const blobOf = (type: string, quality: number) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
  let blob = await blobOf("image/webp", 0.85);
  if (!blob || blob.type !== "image/webp") blob = await blobOf("image/jpeg", 0.85);
  if (!blob) throw new Error("Votre navigateur ne sait pas réduire cette image.");
  const found = blob;
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Image illisible."));
    reader.readAsDataURL(found);
  });
  return url.slice(url.indexOf(",") + 1);
}

/** The files already read, for this visit. */
const loaded = new Map<string, IllustrationFile>();

/** The views of illustrations, told when one must be read again. */
const listeners = new Set<(ref: string) => void>();
/** The hidden references, read once a visit (and again after a change), for the images of the Drive folder. */
let hiddenRefs: Promise<string[]> | null = null;

/** Forgets what was read of an illustration (shared, hidden…): the views showing it read it again. */
export function forgetIllustration(ref: string): void {
  loaded.delete(ref);
  hiddenRefs = null;
  listeners.forEach((listener) => listener(ref));
}

/** What to show for a reference: the address of the image, and for a file whose it is and whether it is hidden. */
export function useIllustration(adapter: GameAdapter, ref: string) {
  const source = illustrationSource(ref);
  const [file, setFile] = useState<IllustrationFile | null>(() => (source === "file" ? loaded.get(ref) ?? null : null));
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const [driveHidden, setDriveHidden] = useState(false);
  useEffect(() => {
    const listener = (changed: string) => { if (changed === ref) setVersion((count) => count + 1); };
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, [ref]);
  useEffect(() => {
    setError("");
    if (source === "drive") {
      let alive = true;
      hiddenRefs ??= adapter.listIllustrations().then((list) => list.hidden).catch(() => []);
      void hiddenRefs.then((hidden) => { if (alive) setDriveHidden(hidden.includes(ref)); });
      return () => { alive = false; };
    }
    setDriveHidden(false);
    if (source !== "file") { setFile(null); return; }
    const known = loaded.get(ref);
    if (known) { setFile(known); return; }
    setFile(null);
    let alive = true;
    adapter.loadIllustration(ref.slice("fichier:".length))
      .then((found) => { loaded.set(ref, found); if (alive) setFile(found); })
      .catch((caught: unknown) => { if (alive) setError(isMissingFunction(caught) ? UPDATE_NEEDED : reason(caught, "Image introuvable.")); });
    return () => { alive = false; };
  }, [adapter, ref, source, version]);
  const hidden = source === "file" ? file?.hidden ?? false : source === "drive" && driveHidden;
  const src = source === "web" ? ref.trim()
    : source === "drive" ? (driveHidden ? null : driveImageUrl(ref))
      : file?.data ? `data:${mimeOf(file.data)};base64,${file.data}` : null;
  return { source, src, hidden, file, error };
}

/** The illustration itself; a hidden one is shown to nobody but its author and the game masters, marked. */
export function IllustrationImage({ adapter, illustration, alt, className = "trainer-illustration" }: {
  adapter: GameAdapter; illustration: string; alt: string; className?: string;
}) {
  const { src, hidden, error } = useIllustration(adapter, illustration);
  if (error) return <p className="empty">{error}</p>;
  if (!src) return hidden ? <p className="empty">Illustration masquée par un meneur.</p> : null;
  return (
    <figure className={`illustration-figure${hidden ? " hidden-illustration" : ""}`}>
      <img className={className} src={src} alt={alt} referrerPolicy="no-referrer" />
      {hidden && <figcaption>Masquée par un meneur</figcaption>}
    </figure>
  );
}

/** Report (anyone but its author) and hide or show again (a game master) the illustration of a sheet. */
export function IllustrationModeration({ adapter, illustration, master }: { adapter: GameAdapter; illustration: string; master: boolean }) {
  const { source, file, hidden } = useIllustration(adapter, illustration);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  if (source !== "drive" && source !== "file") return null;

  async function act(action: () => Promise<void>, done: string) {
    setBusy(true);
    setMessage("");
    try {
      await action();
      forgetIllustration(illustration);
      setMessage(done);
    } catch (caught) {
      setMessage(isMissingFunction(caught) ? UPDATE_NEEDED : reason(caught, "Action impossible."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="illustration-moderation">
      {!file?.mine && (
        <button type="button" className="link-button" disabled={busy} onClick={() => { void act(() => adapter.reportIllustration(illustration), "Illustration signalée aux meneurs."); }}>
          Signaler l'illustration
        </button>
      )}
      {master && (
        <button type="button" className="link-button" disabled={busy}
          onClick={() => { void act(() => adapter.hideIllustration(illustration, !hidden), hidden ? "Illustration remontrée." : "Illustration masquée."); }}>
          {hidden ? "Remontrer l'illustration" : "Masquer l'illustration"}
        </button>
      )}
      {message && <span role="status">{message}</span>}
    </div>
  );
}

/** One proposed illustration, as a button: no name, as the files of the Drive folder keep theirs to themselves. */
function ProposedButton({ adapter, illustration, index, selected, reports, master, onPick, onHide }: {
  adapter: GameAdapter; illustration: string; index: number; selected: boolean; reports: number; master: boolean;
  onPick: () => void; onHide: () => void;
}) {
  const { src } = useIllustration(adapter, illustration);
  return (
    <li className={`proposed-illustration${selected ? " selected" : ""}`}>
      <button type="button" aria-label={`Illustration proposée ${index + 1}`} aria-pressed={selected} onClick={onPick}>
        {src ? <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span className="empty">…</span>}
      </button>
      {master && reports > 0 && <span className="illustration-reports" title="Signalements">⚠️ {reports}</span>}
      {master && (
        <button type="button" className="phobia-remove" aria-label={`Retirer l'illustration proposée ${index + 1}`} title="Retirer de la liste" onClick={onHide}>×</button>
      )}
    </li>
  );
}

/**
 * Chooses the illustration: a web address, a file of the device, or one of the proposed illustrations (the Drive
 * folder, then those that players shared). The author of a file may share it, after a warning; a game master takes
 * a proposed illustration out of the list.
 */
export function IllustrationPicker({ adapter, value, onChange, master, label = "Illustration du dresseur (facultatif)" }: {
  adapter: GameAdapter; value: string; onChange: (illustration: string) => void; master: boolean; label?: string;
}) {
  const current = illustrationSource(value);
  const [mode, setMode] = useState<"proposed" | "file" | "web">(current === "web" || (value.trim() && !current) ? "web" : current === "file" ? "file" : "proposed");
  const [list, setList] = useState<IllustrationList>({ shared: [], hidden: [], reports: {} });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { file } = useIllustration(adapter, value);

  const refresh = () => adapter.listIllustrations()
    .then(setList)
    .catch((caught: unknown) => { if (!isMissingFunction(caught)) setError(reason(caught, "Liste des illustrations illisible.")); });
  useEffect(() => { void refresh(); }, [adapter]); // eslint-disable-line react-hooks/exhaustive-deps

  const proposed = [...DRIVE_REFS, ...list.shared.map((item) => item.ref)].filter((ref) => !list.hidden.includes(ref));

  async function send(event: ChangeEvent<HTMLInputElement>) {
    const chosen = event.target.files?.[0];
    event.target.value = "";
    if (!chosen) return;
    setError("");
    setBusy(true);
    try {
      onChange(await adapter.uploadIllustration(await shrinkImage(chosen)));
    } catch (caught) {
      setError(isMissingFunction(caught) ? `Envoi impossible : ${UPDATE_NEEDED.toLowerCase()}` : reason(caught, "Envoi de l'image impossible."));
    } finally {
      setBusy(false);
    }
  }

  async function act(action: () => Promise<void>, failure: string) {
    setError("");
    setBusy(true);
    try {
      await action();
      forgetIllustration(value);
      await refresh();
    } catch (caught) {
      setError(isMissingFunction(caught) ? UPDATE_NEEDED : reason(caught, failure));
    } finally {
      setBusy(false);
    }
  }

  const share = () => {
    if (!window.confirm(SHARE_QUESTION)) return;
    void act(() => adapter.shareIllustration(value.slice("fichier:".length)), "Partage impossible.");
  };
  const hide = (ref: string) => {
    if (!window.confirm("Retirer cette illustration de la liste des illustrations proposées ?")) return;
    void act(async () => {
      await adapter.hideIllustration(ref, true);
      if (ref === value) onChange("");
    }, "Retrait impossible.");
  };

  return (
    <fieldset className="illustration-picker">
      <legend>{label}</legend>
      <div className="illustration-modes" role="radiogroup" aria-label="Origine de l'illustration">
        <label className="checkbox"><input type="radio" name="illustration-mode" checked={mode === "proposed"} onChange={() => setMode("proposed")} /> Illustrations proposées</label>
        <label className="checkbox"><input type="radio" name="illustration-mode" checked={mode === "file"} onChange={() => setMode("file")} /> Image de l'appareil</label>
        <label className="checkbox"><input type="radio" name="illustration-mode" checked={mode === "web"} onChange={() => setMode("web")} /> Adresse web</label>
      </div>

      {mode === "proposed" && (
        <ul className="proposed-illustrations" aria-label="Illustrations proposées">
          {proposed.map((ref, index) => (
            <ProposedButton key={ref} adapter={adapter} illustration={ref} index={index} selected={ref === value}
              reports={list.reports[ref] ?? 0} master={master} onPick={() => onChange(ref === value ? "" : ref)} onHide={() => hide(ref)} />
          ))}
        </ul>
      )}
      {mode === "file" && (
        <label>
          Choisir une image (elle est réduite à {ILLUSTRATION_SIZE} px)
          <input type="file" accept="image/*" disabled={busy} onChange={(event) => { void send(event); }} />
        </label>
      )}
      {mode === "web" && (
        <label>
          Adresse de l'image
          <input type="url" placeholder="https://…" value={current === "web" || !current ? value : ""} maxLength={2000} onChange={(event) => onChange(event.target.value)} />
        </label>
      )}
      {value.trim() && !current && <p className="error">L'adresse doit commencer par https://.</p>}

      {current && (
        <div className="illustration-chosen">
          <IllustrationImage adapter={adapter} illustration={value} alt="Illustration choisie" />
          <div className="illustration-chosen-actions">
            {current === "file" && file?.mine && !file.shared && (
              <button type="button" className="secondary" disabled={busy} onClick={share}>Ajouter aux illustrations proposées</button>
            )}
            {current === "file" && file?.shared && <span className="empty">Dans les illustrations proposées, visible de tous.</span>}
            <button type="button" className="link-button" onClick={() => onChange("")}>Sans illustration</button>
          </div>
        </div>
      )}
      {busy && <p className="loading-line">Envoi…</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </fieldset>
  );
}
