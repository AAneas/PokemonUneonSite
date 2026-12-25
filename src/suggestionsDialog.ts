import { useSyncExternalStore } from "react";

/** Whether the "Boîte à propositions" is open: a window over the page, opened from any page with 📥. */
let open = false;
const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach((listener) => listener());
}

export function openSuggestions(): void {
  open = true;
  notify();
}

export function closeSuggestions(): void {
  open = false;
  notify();
}

/** What sends a proposal for the user signed in: set by the page of the tables, null before the sign-in. */
let proposer: ((text: string) => Promise<unknown>) | null = null;

export function setSuggestionProposer(send: ((text: string) => Promise<unknown>) | null): void {
  proposer = send;
}

/** Sends a proposal on behalf of the site (another phobia to create); nothing before the sign-in. */
export async function proposeSuggestion(text: string): Promise<boolean> {
  if (!proposer) return false;
  await proposer(text);
  return true;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSuggestionsOpen(): boolean {
  return useSyncExternalStore(subscribe, () => open);
}
