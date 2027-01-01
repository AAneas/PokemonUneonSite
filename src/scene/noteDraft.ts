import { ZONES } from "../data/zoneNames";
import { GENERAL, NOTE_SCENARIOS } from "../domain/rules/sceneNotes";
import type { SceneNoteDraft } from "../types";

/*
 * The scene note being written (decision of 01/01/2027): a draft of this browser, for its account and its table, as that of the
 * « Boîte à propositions » (suggestions/draft.ts). It outlives the closing and the reloading of the page, and goes once the note is
 * saved or given up. Nothing of it is in the base.
 */

export interface NoteForm {
  /** Tells this draft from another, written in another tab: each one clears its own only. */
  key: string;
  /** Null: a new note. */
  id: string | null;
  /** The version of the note this screen read; null: written whatever it became. */
  version: number | null;
  draft: SceneNoteDraft;
  /** What the form started from: tells whether something was typed, and whether someone else wrote the note since. */
  from: SceneNoteDraft;
}

const keyOf = (userId: string, tableId: string) => `pokemon-uneon:scene-draft:${userId}:${tableId}`;

export const sameDraft = (a: SceneNoteDraft, b: SceneNoteDraft) =>
  a.scenario === b.scenario && a.zone === b.zone && a.title === b.title && a.spoken === b.spoken && a.secret === b.secret;

/** A note as this browser kept it; null when it is not one. */
function noteIn(value: unknown): SceneNoteDraft | null {
  if (!value || typeof value !== "object") return null;
  const { scenario, zone, title, spoken, secret } = value as Partial<Record<keyof SceneNoteDraft, unknown>>;
  const known = NOTE_SCENARIOS.find((one) => one.value === scenario)?.value;
  if (!known || typeof zone !== "string" || !(zone === GENERAL || ZONES.some((one) => one.id === zone))) return null;
  if (typeof title !== "string" || typeof spoken !== "string" || typeof secret !== "string") return null;
  return { scenario: known, zone, title, spoken, secret };
}

/** The note this account was writing for this table in this browser, or null. */
export function readDraft(userId: string, tableId: string): NoteForm | null {
  try {
    const value = JSON.parse(localStorage.getItem(keyOf(userId, tableId)) ?? "null") as Partial<NoteForm> | null;
    const [draft, from] = [noteIn(value?.draft), noteIn(value?.from)];
    if (!value || !draft || !from || typeof value.key !== "string") return null;
    return { key: value.key, id: typeof value.id === "string" ? value.id : null, version: typeof value.version === "number" ? value.version : null, draft, from };
  } catch {
    return null;
  }
}

/** False when this browser cannot keep it (private browsing, no room left): it then lasts as long as the page. */
export function keepDraft(userId: string, tableId: string, form: NoteForm): boolean {
  try {
    localStorage.setItem(keyOf(userId, tableId), JSON.stringify(form));
    return true;
  } catch {
    return false;
  }
}

/** Saved, or given up: this draft goes, not the one another tab wrote since. */
export function dropDraft(userId: string, tableId: string, key: string): void {
  try {
    if (readDraft(userId, tableId)?.key === key) localStorage.removeItem(keyOf(userId, tableId));
  } catch {
    // Nothing could be kept.
  }
}
