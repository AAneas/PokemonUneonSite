import { useSyncExternalStore } from "react";
import { ARTWORK_DIRECTIONS_KEY, readLocalArtworkDirections } from "./data/localAdapter";
import { logError } from "./logger";
import type { PokemonEntry } from "./types/pokemon";

/**
 * Which way the main artwork of each Pokémon faces: right or left. A fight will need it, to turn every
 * Pokémon towards its opponent. The direction is first noted by eye (src/data/directions.json); a game master
 * who sees it wrong turns it round in the Pokédex, which is saved at once and for everyone.
 */

/** What keeps the artworks turned round: the adapter of the site. */
export interface ArtworkDirectionStore {
  loadArtworkDirections(): Promise<Record<string, boolean>>;
  saveArtworkDirection(pokemonId: string, facesRight: boolean): Promise<void>;
}

export interface ArtworkDirection {
  facesRight: boolean;
  /** False while nobody looked at the artwork: it is then taken to face left. */
  checked: boolean;
}

const listeners = new Set<() => void>();
let store: ArtworkDirectionStore | null = null;
/** Identifier of a Pokémon → true when its artwork faces right, for those a game master turned round. */
let turned: Record<string, boolean> = {};
/** The artworks turned round on this page while the saved ones were still being read. */
let turnedMeanwhile: Record<string, boolean> = {};
/** Counts the readings: one that ends after a later one started is dropped. */
let readings = 0;

function replace(next: Record<string, boolean>): void {
  turned = next;
  listeners.forEach((listener) => listener());
}

/** To call once a user is signed in: reads the artworks that game masters turned round. */
export async function startArtworkDirections(next: ArtworkDirectionStore): Promise<void> {
  const reading = ++readings;
  store = next;
  turnedMeanwhile = {};
  try {
    const saved = await next.loadArtworkDirections();
    if (reading === readings) replace({ ...saved, ...turnedMeanwhile });
  } catch (error) {
    logError("Lecture du sens des illustrations impossible", error);
  }
}

// An artwork turned round in another tab is turned here too.
window.addEventListener("storage", (event) => {
  if (event.key === ARTWORK_DIRECTIONS_KEY) replace(readLocalArtworkDirections());
});

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The direction of the artwork of a Pokémon: as a game master left it, otherwise as first noted. */
export function artworkDirection(pokemon: PokemonEntry, changes: Record<string, boolean> = turned): ArtworkDirection {
  const changed = changes[pokemon.id];
  if (typeof changed === "boolean") return { facesRight: changed, checked: true };
  return { facesRight: pokemon.facesRight ?? false, checked: pokemon.facesRight !== undefined };
}

export function useArtworkDirection(pokemon: PokemonEntry): ArtworkDirection {
  return artworkDirection(pokemon, useSyncExternalStore(subscribe, () => turned));
}

/** Turns the artwork of a Pokémon round, and saves it at once. */
export function turnArtwork(pokemon: PokemonEntry): void {
  const facesRight = !artworkDirection(pokemon).facesRight;
  turnedMeanwhile = { ...turnedMeanwhile, [pokemon.id]: facesRight };
  replace({ ...turned, [pokemon.id]: facesRight });
  // A failure is written in the journal by the adapter (see `withLogging` in App.tsx); the artwork stays
  // turned on this page.
  store?.saveArtworkDirection(pokemon.id, facesRight).catch(() => undefined);
}
