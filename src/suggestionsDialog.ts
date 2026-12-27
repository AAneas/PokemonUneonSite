import { useSyncExternalStore } from "react";
import type { SpeciesChanges } from "./types";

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

type SpeciesProposer = (pokemonId: string, changes: SpeciesChanges, text: string) => Promise<unknown>;
/** What proposes a change of a species for the game master signed in: set by the page of the tables. */
let speciesProposer: SpeciesProposer | null = null;

export function setSpeciesProposer(send: SpeciesProposer | null): void {
  speciesProposer = send;
}

/** Proposes a change of a species for the whole site, from the sheet of the Pokédex; nothing before the sign-in. */
export async function proposeSpeciesChange(pokemonId: string, changes: SpeciesChanges, text: string): Promise<boolean> {
  if (!speciesProposer) return false;
  await speciesProposer(pokemonId, changes, text);
  return true;
}

/**
 * The mode of edition of the Pokédex (migration 0011): what saves the changes of a species that a game master makes
 * for the tables they lead (null takes them back), and reads those they made. Set by the page of the tables.
 */
export interface SpeciesEditor {
  save(pokemonId: string, changes: SpeciesChanges | null): Promise<Record<string, SpeciesChanges>>;
  loadMine(): Promise<Record<string, SpeciesChanges>>;
}
let speciesEditor: SpeciesEditor | null = null;

export function setSpeciesEditor(editor: SpeciesEditor | null): void {
  speciesEditor = editor;
}

export function getSpeciesEditor(): SpeciesEditor | null {
  return speciesEditor;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSuggestionsOpen(): boolean {
  return useSyncExternalStore(subscribe, () => open);
}
