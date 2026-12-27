import type { CaptureContext, JournalExtractEntry, SuggestionAttachment, SuggestionCategory } from "../types";

/*
 * The attachments of a proposal (questionnaire 130, 27/12/2026), as the database checks them (migration 0011,
 * section 11): what the local adapter does the same way, and what the box shows before sending.
 */

/** At most, in a proposal. */
export const IMAGES_MAX = 3;
export const HTML_BLOCKS_MAX = 5;
export const JOURNAL_EXTRACTS_MAX = 3;
/** The longest block of HTML kept, in characters; the capture cuts a longer element to fit. */
export const HTML_MAX_LENGTH = 60000;
/** The entries of the journal joined with an error: the error, and the 10 before it for the same account. */
export const JOURNAL_ENTRIES_MAX = 11;
/** The longest side of an image sent with a proposal, in pixels: enough to read a screenshot. */
export const SUGGESTION_IMAGE_SIZE = 1600;
/** The heaviest image kept, in bytes. */
export const IMAGE_MAX_BYTES = 307200;

export const CATEGORIES: ReadonlyArray<{ value: SuggestionCategory; label: string }> = [
  { value: "bug", label: "🐞 Bug" },
  { value: "site", label: "💡 Idée pour le site" },
  { value: "regle", label: "🎲 Règle du jeu" },
  { value: "pokedex", label: "📕 Pokédex" },
  { value: "autre", label: "📌 Autre" },
];

export function categoryLabel(category: SuggestionCategory | null | undefined): string | null {
  return CATEGORIES.find((item) => item.value === category)?.label ?? null;
}

export function isCategory(value: unknown): value is SuggestionCategory {
  return CATEGORIES.some((item) => item.value === value);
}

function text(value: unknown, max: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const clean = value.trim();
  return clean ? clean.slice(0, max) : undefined;
}

function strip<T extends Record<string, unknown>>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, field]) => field !== undefined)) as T;
}

/** Whether `base64` starts as a WebP or a JPEG file, as the database requires. */
export function isWebpOrJpeg(base64: string): boolean {
  try {
    const head = atob(base64.slice(0, 16));
    return (head.startsWith("RIFF") && head.slice(8, 12) === "WEBP") || head.startsWith("\u00ff\u00d8\u00ff");
  } catch {
    return false;
  }
}

/** The size in bytes of a file given in base64. */
export function base64Bytes(base64: string): number {
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return Math.floor((base64.length * 3) / 4) - padding;
}

/**
 * An attachment as kept, with its known fields only, as `clean_suggestion_attachment` does; an image sent as a file
 * keeps its data, checked. Throws the message of the database for what it would refuse.
 */
export function cleanAttachment(item: unknown): SuggestionAttachment {
  const value = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
  if (value.kind === "image" && typeof value.url === "string") {
    const url = value.url.trim();
    if (!/^https:\/\/\S+$/i.test(url) || url.length > 2000) throw new Error("Adresse d'image invalide.");
    return { kind: "image", url };
  }
  if (value.kind === "image" && typeof value.data === "string") {
    if (base64Bytes(value.data) > IMAGE_MAX_BYTES) throw new Error("Image trop lourde (300 Ko au plus).");
    if (!isWebpOrJpeg(value.data)) throw new Error("L'image doit être au format WebP ou JPEG.");
    return { kind: "image", data: value.data };
  }
  if (value.kind === "html") {
    if (typeof value.html !== "string" || value.html.length < 1 || value.html.length > HTML_MAX_LENGTH) {
      throw new Error("Bloc HTML vide ou trop long (60 000 caractères au plus).");
    }
    const context = value.context && typeof value.context === "object" && !Array.isArray(value.context) ? value.context as CaptureContext : undefined;
    if (context && JSON.stringify(context).length > 8000) throw new Error("Contexte du bloc HTML trop long.");
    return strip({
      kind: "html" as const, html: value.html, page: text(value.page, 300), address: text(value.address, 2000), context,
      capturedAt: typeof value.capturedAt === "string" && value.capturedAt ? value.capturedAt.slice(0, 40) : undefined,
    });
  }
  if (value.kind === "journal") {
    const entries = Array.isArray(value.entries) ? value.entries as unknown[] : [];
    if (entries.length < 1 || entries.length > JOURNAL_ENTRIES_MAX) throw new Error("Extrait du journal invalide.");
    return {
      kind: "journal",
      entries: entries.map((raw) => {
        const entry = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
        const kind = entry.kind;
        if (typeof entry.message !== "string" || entry.message.length < 1 || entry.message.length > 600
          || (kind !== "action" && kind !== "erreur" && kind !== "info")
          || String(entry.details ?? "").length > 600 || String(entry.time ?? "").length > 40) {
          throw new Error("Extrait du journal invalide.");
        }
        return strip({
          time: typeof entry.time === "string" && entry.time ? entry.time : undefined, kind, message: entry.message,
          details: typeof entry.details === "string" && entry.details ? entry.details : undefined,
        }) as JournalExtractEntry;
      }),
    };
  }
  throw new Error("Pièce jointe inconnue.");
}

/** The attachments of a proposal, checked as `send_suggestion` does. */
export function cleanAttachments(items: readonly unknown[]): SuggestionAttachment[] {
  const count = (kind: string) => items.filter((item) => (item as { kind?: unknown } | null)?.kind === kind).length;
  if (count("image") > IMAGES_MAX) throw new Error("Trois images au plus par proposition.");
  if (count("html") > HTML_BLOCKS_MAX) throw new Error("Cinq blocs HTML au plus par proposition.");
  if (count("journal") > JOURNAL_EXTRACTS_MAX) throw new Error("Trois extraits du journal au plus par proposition.");
  return items.map(cleanAttachment);
}

/** The category sent, or null; throws for an unknown one. */
export function cleanCategory(category: unknown): SuggestionCategory | null {
  if (category === null || category === undefined || category === "") return null;
  if (!isCategory(category)) throw new Error("Catégorie inconnue.");
  return category;
}

/** What a player may read of the attachments: the images only. */
export function attachmentsFor(attachments: readonly SuggestionAttachment[] | undefined, master: boolean): SuggestionAttachment[] {
  return (attachments ?? []).filter((item) => master || item.kind === "image");
}
