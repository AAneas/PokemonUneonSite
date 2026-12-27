import { useEffect, useState, type ChangeEvent, type ReactNode } from "react";
import type { GameAdapter } from "../data/gameAdapter";
import { isMissingFunction } from "../data/rpc";
import DRIVE_ILLUSTRATIONS from "../data/driveIllustrations.json";
import type { CharacterGender, IllustrationFile, IllustrationList } from "../types";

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

/** Whom an image of the Drive folder shows: its subfolder « garçons » or « filles », or the root (duos, groups). */
export type DriveGroup = "garcon" | "fille" | "groupe";

/** The images of the Drive folder (scripts/import-drive-illustrations.mjs), as references, with whom they show. */
export const DRIVE_IMAGES: ReadonlyArray<{ ref: string; group: DriveGroup }> = (DRIVE_ILLUSTRATIONS as Array<{ id: string; group: string }>)
  .map((image) => ({ ref: `drive:${image.id}`, group: image.group === "garcon" || image.group === "fille" ? image.group : "groupe" }));
export const DRIVE_REFS: readonly string[] = DRIVE_IMAGES.map((image) => image.ref);

/**
 * The images of the Drive folder in the order the gender of the trainer asks (decision of 26/12/2026): a boy sees the
 * boys, then the duos, then the girls; a girl the girls, the duos, the boys; otherwise the duos, the boys, the girls.
 */
export function driveRefsFor(gender: CharacterGender): string[] {
  const order: DriveGroup[] = gender === "garcon" ? ["garcon", "groupe", "fille"]
    : gender === "fille" ? ["fille", "groupe", "garcon"] : ["groupe", "garcon", "fille"];
  return order.flatMap((group) => DRIVE_IMAGES.filter((image) => image.group === group).map((image) => image.ref));
}

/** Without accents nor capitals: « garcon » finds « garçon ». */
function searchKey(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("fr").trim();
}

/** The keywords as typed: separated by commas, each once. */
export function parseKeywords(text: string): string[] {
  return [...new Set(text.split(",").map((word) => word.trim().toLocaleLowerCase("fr")).filter(Boolean))];
}

function mimeOf(base64: string): string {
  return base64.startsWith("/9j/") ? "image/jpeg" : "image/webp";
}

/**
 * Makes a file of the device an image of 512 px at most (`size`), in WebP; in JPEG where the browser cannot write WebP
 * (some Safari). Gives it in base64. With `maxBytes` (the images of the « Boîte à propositions », 1600 px), the
 * quality goes down, then the size, until the image is light enough.
 */
export async function shrinkImage(file: Blob, size = ILLUSTRATION_SIZE, maxBytes = Infinity): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Ce fichier n'est pas une image.");
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error("Image illisible."); });
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Votre navigateur ne sait pas réduire cette image.");
  const blobOf = (type: string, quality: number) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
  let blob: Blob | null = null;
  for (let side = size; !blob || blob.size > maxBytes; side = Math.round(side * 0.75)) {
    const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of maxBytes === Infinity ? [0.85] : [0.85, 0.7, 0.55]) {
      blob = await blobOf("image/webp", quality);
      if (!blob || blob.type !== "image/webp") blob = await blobOf("image/jpeg", quality);
      if (!blob) throw new Error("Votre navigateur ne sait pas réduire cette image.");
      if (blob.size <= maxBytes) break;
    }
    if (side < 64) break;
  }
  bitmap.close?.();
  if (!blob || blob.size > maxBytes) throw new Error("Image trop lourde, même réduite.");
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

  /** `done`: what is told once it is done; empty: nothing, the button itself changes (demand of 27/12/2026). */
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
          onClick={() => { void act(() => adapter.hideIllustration(illustration, !hidden), ""); }}>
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
export function IllustrationPicker({ adapter, value, onChange, master, label = "Illustration du dresseur", gender = "indetermine", initialMode, preview, below, beside }: {
  adapter: GameAdapter; value: string; onChange: (illustration: string) => void; master: boolean; label?: string;
  /** The gender of the trainer: the proposed illustrations that show one like them come first. */
  gender?: CharacterGender;
  /** The way of choosing shown first: on a sheet already made, « Adresse web » (decision of 26/12/2026). */
  initialMode?: "proposed" | "file" | "web";
  /** What shows the illustration chosen, instead of the image alone: the trainer with their Pokémon at their feet. */
  preview?: ReactNode;
  /** What goes right under the image, inside the frame: the height of the trainer (decision of 26/12/2026). */
  below?: ReactNode;
  /** What goes right of the image chosen, before its actions: the switch « Taille fixe » (decision of 26/12/2026). */
  beside?: ReactNode;
}) {
  const current = illustrationSource(value);
  const [mode, setMode] = useState<"proposed" | "file" | "web">(
    initialMode ?? (current === "web" || (value.trim() && !current) ? "web" : current === "file" ? "file" : "proposed"),
  );
  // The address being typed: the illustration changes only once it is a whole address, the current one staying until
  // then (decision of 26/12/2026).
  const [address, setAddress] = useState(current === "web" || (value.trim() && !current) ? value : "");
  useEffect(() => {
    if (illustrationSource(value) === "web") setAddress((typed) => (typed.trim() === value.trim() ? typed : value));
    else if (!value.trim()) setAddress("");
  }, [value]);
  const addressValid = illustrationSource(address.trim()) === "web";
  const [list, setList] = useState<IllustrationList>({ shared: [], hidden: [], reports: {} });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [keywordDraft, setKeywordDraft] = useState<{ ref: string; text: string } | null>(null);
  const [keywordMessage, setKeywordMessage] = useState("");
  const { file } = useIllustration(adapter, value);

  const refresh = () => adapter.listIllustrations()
    .then(setList)
    .catch((caught: unknown) => { if (!isMissingFunction(caught)) setError(reason(caught, "Liste des illustrations illisible.")); });
  useEffect(() => { void refresh(); }, [adapter]); // eslint-disable-line react-hooks/exhaustive-deps

  const keywords = list.keywords ?? {};
  const wanted = searchKey(search);
  const proposed = [...driveRefsFor(gender), ...list.shared.map((item) => item.ref)]
    .filter((ref) => !list.hidden.includes(ref))
    .filter((ref) => !wanted || (keywords[ref] ?? []).some((word) => searchKey(word).includes(wanted)));
  // A game master gives keywords to the proposed illustration chosen (migration 0010).
  const keywordsEditable = master && (illustrationSource(value) === "drive" || list.shared.some((item) => item.ref === value));
  const keywordText = keywordDraft?.ref === value ? keywordDraft.text : (keywords[value] ?? []).join(", ");

  async function saveKeywords() {
    setKeywordMessage("");
    setBusy(true);
    try {
      const saved = await adapter.setIllustrationKeywords(value, parseKeywords(keywordText));
      setList((current) => ({ ...current, keywords: { ...(current.keywords ?? {}), [value]: saved } }));
      setKeywordDraft(null);
      setKeywordMessage("Mots-clés enregistrés.");
    } catch (caught) {
      setKeywordMessage(isMissingFunction(caught) ? "La base n'est pas encore à jour (migration 0010)." : reason(caught, "Enregistrement des mots-clés impossible."));
    } finally {
      setBusy(false);
    }
  }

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
        <label className="checkbox"><input type="radio" name="illustration-mode" checked={mode === "web"} onChange={() => setMode("web")} /> Adresse web</label>
        <label className="checkbox"><input type="radio" name="illustration-mode" checked={mode === "file"} onChange={() => setMode("file")} /> Image de l'appareil</label>
      </div>

      {mode === "proposed" && (
        <>
          <label className="illustration-search">
            Rechercher par mot-clé
            <input type="search" value={search} placeholder="ranger, duo, aventurier…" onChange={(event) => setSearch(event.target.value)} />
          </label>
          <ul className="proposed-illustrations" aria-label="Illustrations proposées">
            {proposed.map((ref, index) => (
              <ProposedButton key={ref} adapter={adapter} illustration={ref} index={index} selected={ref === value}
                reports={list.reports[ref] ?? 0} master={master} onPick={() => onChange(ref === value ? "" : ref)} onHide={() => hide(ref)} />
            ))}
          </ul>
          {wanted && proposed.length === 0 && <p className="empty">Aucune illustration n'a ce mot-clé.</p>}
        </>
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
          <input
            type="url"
            placeholder="https://…"
            value={address}
            maxLength={2000}
            onChange={(event) => {
              setAddress(event.target.value);
              if (illustrationSource(event.target.value.trim()) === "web") onChange(event.target.value.trim());
            }}
          />
        </label>
      )}
      {((mode === "web" && address.trim() && !addressValid) || (value.trim() && !current)) && <p className="error">L'adresse doit commencer par https://.</p>}

      {current && (
        <div className="illustration-chosen">
          <div className="illustration-shown">
            {preview ?? <IllustrationImage adapter={adapter} illustration={value} alt="Illustration choisie" />}
            {below}
          </div>
          <div className="illustration-chosen-actions">
            {beside}
            {current === "file" && file?.mine && !file.shared && (
              <button type="button" className="secondary" disabled={busy} onClick={share}>Ajouter aux illustrations proposées</button>
            )}
            {current === "file" && file?.shared && <span className="empty">Dans les illustrations proposées, visible de tous.</span>}
            <button type="button" className="link-button" onClick={() => onChange("")}>Sans illustration</button>
          </div>
          {keywordsEditable && (
            <div className="illustration-keywords">
              <label>
                Mots-clés de l'illustration (séparés par des virgules)
                <input value={keywordText} maxLength={700} onChange={(event) => setKeywordDraft({ ref: value, text: event.target.value })} />
              </label>
              <button type="button" className="secondary" disabled={busy} onClick={() => { void saveKeywords(); }}>Enregistrer les mots-clés</button>
              {keywordMessage && <span role="status">{keywordMessage}</span>}
            </div>
          )}
        </div>
      )}
      {/* No illustration yet: what goes under it stays in the frame. */}
      {!current && below}
      {busy && <p className="loading-line">Envoi…</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </fieldset>
  );
}
