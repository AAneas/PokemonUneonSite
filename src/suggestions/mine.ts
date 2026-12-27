import { useSyncExternalStore } from "react";
import type { Suggestion } from "../types";

/*
 * « Mes propositions » (questionnaire 130): for each proposal sent from this browser, the key that only it knows (the
 * database keeps its print, never who wrote it), apart for each account. With it the browser finds its proposals
 * again, edits or withdraws them, and sees when a game master answers one (the mark on 📥).
 */

interface Mine {
  key: string;
  /** The answer already seen: the moment of the last one; null before any. */
  seen: string | null;
  /** When it was sent (milliseconds): a list read just before does not have it yet. */
  sentAt?: number;
}

const PREFIX = "pokemon-uneon:my-suggestions:";
let account: string | null = null;
let mine: Record<string, Mine> = {};
/** The proposals of this browser answered since it last looked. */
let unseen = 0;
const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach((listener) => listener());
}

function load(): Record<string, Mine> {
  if (!account) return {};
  try {
    const value: unknown = JSON.parse(localStorage.getItem(PREFIX + account) ?? "{}");
    if (!value || typeof value !== "object") return {};
    return Object.fromEntries(Object.entries(value as Record<string, Mine>)
      .filter(([, item]) => item && typeof item.key === "string"));
  } catch {
    return {};
  }
}

function save(): void {
  if (!account) return;
  try {
    if (Object.keys(mine).length) localStorage.setItem(PREFIX + account, JSON.stringify(mine));
    else localStorage.removeItem(PREFIX + account);
  } catch {
    // Private browsing: the proposals of this page are still known until it closes.
  }
}

function onStorage(event: StorageEvent): void {
  if (!account || event.key !== PREFIX + account) return;
  mine = load();
  notify();
}

/** Whose proposals are known: the account signed in, or nobody. */
export function setMineAccount(id: string | null): void {
  if (id === account) return;
  account = id;
  mine = load();
  unseen = 0;
  if (typeof window !== "undefined") {
    window.removeEventListener("storage", onStorage);
    if (id) window.addEventListener("storage", onStorage);
  }
  notify();
}

/** A new key for a proposal: 32 bytes drawn at random, in base64url (43 characters). */
export function newAuthorKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function rememberMine(id: string, key: string): void {
  if (!account) return;
  mine = { ...mine, [id]: { key, seen: null, sentAt: Date.now() } };
  save();
  notify();
}

export function forgetMine(id: string): void {
  if (!(id in mine)) return;
  const { [id]: _gone, ...rest } = mine;
  mine = rest;
  save();
  notify();
}

/** The key of a proposal of this browser, or null. */
export function keyOf(id: string): string | null {
  return mine[id]?.key ?? null;
}

export function hasMine(): boolean {
  return Object.keys(mine).length > 0;
}

/** Whether a game master answered a proposal of this browser since it was last looked at. */
export function isUnseen(suggestion: Suggestion): boolean {
  const item = mine[suggestion.id];
  return Boolean(item && suggestion.answeredAt && suggestion.answeredAt !== item.seen);
}

/**
 * The proposals read again: those of this browser that are gone are forgotten (withdrawn, or deleted by a game
 * master), and the answers not seen yet are counted for the mark on 📥.
 */
export function noteSuggestions(suggestions: readonly Suggestion[]): void {
  if (!account) return;
  const ids = new Set(suggestions.map((suggestion) => suggestion.id));
  const gone = Object.keys(mine).filter((id) => !ids.has(id) && Date.now() - (mine[id].sentAt ?? 0) > 60_000);
  if (gone.length) {
    mine = Object.fromEntries(Object.entries(mine).filter(([id]) => !gone.includes(id)));
    save();
  }
  const count = suggestions.filter(isUnseen).length;
  if (gone.length || count !== unseen) {
    unseen = count;
    notify();
  }
}

/** The box shows the answers: they are seen. */
export function markAnswersSeen(suggestions: readonly Suggestion[]): void {
  if (!account) return;
  let changed = false;
  for (const suggestion of suggestions) {
    const item = mine[suggestion.id];
    if (item && suggestion.answeredAt && item.seen !== suggestion.answeredAt) {
      mine = { ...mine, [suggestion.id]: { ...item, seen: suggestion.answeredAt } };
      changed = true;
    }
  }
  if (changed) save();
  if (changed || unseen) {
    unseen = 0;
    notify();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** How many proposals of this browser a game master answered since it last looked. */
export function useUnseenAnswers(): number {
  return useSyncExternalStore(subscribe, () => unseen);
}

/** The proposals of this browser, by identifier: changes when one is added or forgotten. */
export function useMineVersion(): Record<string, Mine> {
  return useSyncExternalStore(subscribe, () => mine);
}
