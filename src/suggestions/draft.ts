import { useSyncExternalStore } from "react";
import type { SuggestionAttachment, SuggestionCategory } from "../types";
import { HTML_BLOCKS_MAX, IMAGES_MAX, isCategory, JOURNAL_EXTRACTS_MAX } from "./attachments";

/*
 * The proposal being written (questionnaire 130, 27/12/2026): a draft for its user only, kept in this browser apart
 * for each account (nothing in the database, so that the proposal stays anonymous), the same in every tab. It
 * outlives the closing of the box and the reloading of the page, and goes only once its text, its images and its
 * blocks are all emptied, or once it is sent.
 */

/** An attachment of the draft, with an identifier of its own for its ✕. */
export type DraftAttachment = SuggestionAttachment & { id: string };

export interface SuggestionDraft {
  text: string;
  category: SuggestionCategory | null;
  attachments: DraftAttachment[];
}

const PREFIX = "pokemon-uneon:suggestion-draft:";
export const EMPTY_DRAFT: SuggestionDraft = Object.freeze({ text: "", category: null, attachments: [] }) as SuggestionDraft;

let account: string | null = null;
let draft: SuggestionDraft = EMPTY_DRAFT;
/** True when this browser refused to keep the draft (too heavy, private browsing): it lasts until the page closes. */
let unsaved = false;
const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach((listener) => listener());
}

/** Whether nothing is left to keep: the category alone is not worth a draft. */
export function isDraftEmpty(value: SuggestionDraft): boolean {
  return !value.text.trim() && value.attachments.length === 0;
}

function parse(raw: string | null): SuggestionDraft {
  if (!raw) return EMPTY_DRAFT;
  try {
    const value = JSON.parse(raw) as Partial<SuggestionDraft>;
    return {
      text: typeof value.text === "string" ? value.text : "",
      category: isCategory(value.category) ? value.category : null,
      attachments: Array.isArray(value.attachments)
        ? value.attachments.filter((item): item is DraftAttachment => Boolean(item && typeof item === "object" && typeof item.id === "string" && typeof item.kind === "string"))
        : [],
    };
  } catch {
    return EMPTY_DRAFT;
  }
}

function load(): SuggestionDraft {
  if (!account) return EMPTY_DRAFT;
  try {
    return parse(localStorage.getItem(PREFIX + account));
  } catch {
    return EMPTY_DRAFT;
  }
}

function save(): void {
  if (!account) return;
  try {
    if (isDraftEmpty(draft)) localStorage.removeItem(PREFIX + account);
    else localStorage.setItem(PREFIX + account, JSON.stringify(draft));
    unsaved = false;
  } catch {
    unsaved = true;
  }
}

/** Another tab of the same account changed the draft: this one follows. */
function onStorage(event: StorageEvent): void {
  if (!account || event.key !== PREFIX + account) return;
  draft = parse(event.newValue);
  notify();
}

/** Whose draft is shown: the account signed in, or nobody once signed out. Set by the « Boîte à propositions ». */
export function setDraftAccount(id: string | null): void {
  if (id === account) return;
  account = id;
  draft = load();
  unsaved = false;
  if (typeof window !== "undefined") {
    window.removeEventListener("storage", onStorage);
    if (id) window.addEventListener("storage", onStorage);
  }
  notify();
}

export function draftAccount(): string | null {
  return account;
}

export function getDraft(): SuggestionDraft {
  return draft;
}

/** Changes the draft and keeps it, or forgets it once everything is emptied. */
export function updateDraft(change: (current: SuggestionDraft) => SuggestionDraft): void {
  // Without an account (before the sign-in), the draft lasts in this page only.
  draft = change(draft);
  save();
  notify();
}

export function setDraftText(text: string): void {
  updateDraft((current) => ({ ...current, text }));
}

export function setDraftCategory(category: SuggestionCategory | null): void {
  updateDraft((current) => ({ ...current, category }));
}

const LIMITS: Record<SuggestionAttachment["kind"], { max: number; message: string }> = {
  image: { max: IMAGES_MAX, message: `${IMAGES_MAX} images au plus par proposition.` },
  html: { max: HTML_BLOCKS_MAX, message: `${HTML_BLOCKS_MAX} blocs HTML au plus par proposition.` },
  journal: { max: JOURNAL_EXTRACTS_MAX, message: `${JOURNAL_EXTRACTS_MAX} extraits du journal au plus par proposition.` },
};

/** Joins an attachment to the draft; gives the reason when it cannot (too many of its kind). */
export function addDraftAttachment(attachment: SuggestionAttachment): string | null {
  const limit = LIMITS[attachment.kind];
  if (draft.attachments.filter((item) => item.kind === attachment.kind).length >= limit.max) return limit.message;
  updateDraft((current) => ({ ...current, attachments: [...current.attachments, { ...attachment, id: crypto.randomUUID() } as DraftAttachment] }));
  return null;
}

export function removeDraftAttachment(id: string): void {
  updateDraft((current) => ({ ...current, attachments: current.attachments.filter((item) => item.id !== id) }));
}

/** Once sent: nothing is left. */
export function clearDraft(): void {
  updateDraft(() => EMPTY_DRAFT);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useDraft(): SuggestionDraft {
  return useSyncExternalStore(subscribe, () => draft);
}

/** Whether this browser could not keep the draft: it is then lost when the page closes. */
export function useDraftUnsaved(): boolean {
  return useSyncExternalStore(subscribe, () => unsaved);
}

/** The account whose draft is shown, or null before the sign-in. */
export function useDraftAccount(): string | null {
  return useSyncExternalStore(subscribe, () => account);
}

/** Whether the account signed in has a proposal being written, for the mark on 📥. */
export function useHasDraft(): boolean {
  return useSyncExternalStore(subscribe, () => !isDraftEmpty(draft));
}
