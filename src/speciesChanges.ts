import { isMissingFunction } from "./data/rpc";
import { logError } from "./logger";
import type { SpeciesChanges, SpeciesEvolution } from "./types";
import type { PokemonEntry } from "./types/pokemon";

/**
 * The changes of a species that game masters propose for the whole site (migration 0011; DOCUMENT_CODAGE.md,
 * « Proposition de modification d'espèce »): its types, its talent, its description and its base statistics. A game
 * master proposes one from the sheet of the Pokédex; it waits in the « Boîte à propositions » until a game master
 * applies it (« Appliquer »), and the Pokédex of everyone then shows it. Kept apart from the Pokédex itself, which
 * the page of the tables never loads.
 */

export const SPECIES_STAT_LABELS = ["PV", "Attaque", "Défense", "Att. spéciale", "Déf. spéciale", "Vitesse"] as const;
/** The limits of `clean_species_changes`, in the database. */
export const SPECIES_LIMITS = {
  type: 20, ability: 200, description: 2000, minStat: 1, maxStat: 999, evolutions: 10, condition: 200, maxLevel: 1000,
} as const;
const POKEMON_ID = /^[A-Za-z0-9+/&?-]{1,40}$/;
/** The longest proposal (src/data/gameAdapter.ts, SUGGESTION_MAX_LENGTH). */
const TEXT_MAX_LENGTH = 2000;

const length = (text: string) => [...text].length;

/**
 * As `clean_species_changes` of the database, with its messages: the fields known, cleaned; the rest is dropped, and
 * a change without any of them is refused.
 */
export function cleanSpeciesChanges(given: unknown): SpeciesChanges {
  const changes = (given && typeof given === "object" && !Array.isArray(given) ? given : {}) as Record<string, unknown>;
  const result: SpeciesChanges = {};
  if ("types" in changes) {
    const types = changes.types;
    if (!Array.isArray(types) || types.length < 1 || types.length > 2
      || types.some((type) => typeof type !== "string" || length(type.trim()) < 1 || length(type.trim()) > SPECIES_LIMITS.type)) {
      throw new Error("Une espèce a un ou deux types.");
    }
    const clean = (types as string[]).map((type) => type.trim());
    if (clean[0] === clean[1]) throw new Error("Les deux types d'une espèce sont différents.");
    result.types = clean;
  }
  if ("ability" in changes) {
    const ability = changes.ability ?? "";
    if (typeof ability !== "string" || length(ability.trim()) > SPECIES_LIMITS.ability) throw new Error("Le talent a 200 caractères au plus.");
    result.ability = ability.replace(/[\u0000-\u001f\u007f]/g, " ").trim() || null;
  }
  if ("description" in changes) {
    const description = changes.description ?? "";
    if (typeof description !== "string" || length(description.trim()) > SPECIES_LIMITS.description) {
      throw new Error("La description a 2 000 caractères au plus.");
    }
    result.description = description.trim() || null;
  }
  if ("baseStats" in changes) {
    const stats = changes.baseStats;
    if (!Array.isArray(stats) || stats.length !== 6
      || stats.some((stat) => typeof stat !== "number" || !Number.isInteger(stat) || stat < SPECIES_LIMITS.minStat || stat > SPECIES_LIMITS.maxStat)) {
      throw new Error("Les statistiques de base sont six nombres entiers de 1 à 999.");
    }
    result.baseStats = [...stats] as number[];
  }
  if ("evolutions" in changes) {
    const evolutions = changes.evolutions;
    const wrong = (evolution: unknown) => {
      if (!evolution || typeof evolution !== "object" || Array.isArray(evolution)) return true;
      const { to, level, condition } = evolution as Record<string, unknown>;
      if (typeof to !== "string" || !POKEMON_ID.test(to)) return true;
      if (condition !== undefined && condition !== null && (typeof condition !== "string" || length(condition.trim()) > SPECIES_LIMITS.condition)) return true;
      if (level === undefined || level === null) return false;
      return typeof level !== "number" || !Number.isInteger(level) || level < 1 || level > SPECIES_LIMITS.maxLevel;
    };
    if (!Array.isArray(evolutions) || evolutions.length > SPECIES_LIMITS.evolutions || evolutions.some(wrong)) {
      throw new Error("Une évolution mène à un Pokémon, à un niveau de 1 à 1000 ou sans niveau, avec une condition de 200 caractères au plus ; dix au plus.");
    }
    result.evolutions = (evolutions as Array<Record<string, unknown>>).map((evolution) => ({
      to: evolution.to as string,
      level: typeof evolution.level === "number" ? evolution.level : null,
      condition: typeof evolution.condition === "string" ? evolution.condition.replace(/[\u0000-\u001f\u007f]/g, " ").trim() || null : null,
    }));
  }
  if (!Object.keys(result).length) throw new Error("La modification d'espèce est vide.");
  return result;
}

/** What a game master typed for a species: every field, as the form holds it. */
export interface SpeciesDraft {
  types: string[];
  ability: string;
  description: string;
  /** Six numbers, or none when the statistics are left empty. */
  baseStats: number[] | null;
  /** What it evolves into, as typed. */
  evolutions?: SpeciesEvolution[];
}

const sameList = (a: readonly unknown[], b: readonly unknown[]) => a.length === b.length && a.every((value, index) => value === b[index]);
const sameEvolutions = (a: readonly SpeciesEvolution[], b: readonly SpeciesEvolution[]) => a.length === b.length
  && a.every((evolution, index) => evolution.to === b[index].to && evolution.level === b[index].level
    && (evolution.condition?.trim() || null) === (b[index].condition?.trim() || null));

/**
 * What differs between a species and what was typed for it: only that is proposed. `evolutions`: what it evolves into
 * now, on the sheet.
 */
export function speciesDiff(
  pokemon: Pick<PokemonEntry, "types" | "ability" | "description" | "baseStats">,
  draft: SpeciesDraft,
  evolutions: readonly SpeciesEvolution[] = [],
): SpeciesChanges {
  const changes: SpeciesChanges = {};
  const types = draft.types.map((type) => type.trim()).filter(Boolean);
  if (!sameList(types, pokemon.types)) changes.types = types;
  if ((draft.ability.trim() || null) !== (pokemon.ability?.trim() || null)) changes.ability = draft.ability.trim() || null;
  if ((draft.description.trim() || null) !== (pokemon.description?.trim() || null)) changes.description = draft.description.trim() || null;
  if (draft.baseStats && !sameList(draft.baseStats, pokemon.baseStats ?? [])) changes.baseStats = draft.baseStats;
  if (draft.evolutions && !sameEvolutions(draft.evolutions, evolutions)) changes.evolutions = draft.evolutions;
  return changes;
}

/** An evolution as the text of a proposal says it: « Herbizarre (niv. 16, Pierre Plante) ». */
export function evolutionText(evolution: SpeciesEvolution, nameOf: (id: string) => string): string {
  const how = [evolution.level !== null ? `niv. ${evolution.level}` : null, evolution.condition].filter(Boolean).join(", ");
  return `${nameOf(evolution.to)}${how ? ` (${how})` : ""}`;
}

/**
 * The text of the proposal, as game masters read it in the « Boîte à propositions »: the Pokémon, then each field
 * that changes, before → after. Cut to the length of a proposal; the change itself goes whole beside it.
 */
export function speciesChangeText(
  pokemon: Pick<PokemonEntry, "id" | "nameFr" | "types" | "ability" | "description" | "baseStats">,
  changes: SpeciesChanges,
  nameOf: (id: string) => string = (id) => id,
  evolutions: readonly SpeciesEvolution[] = [],
): string {
  const lines = [`Modification d'espèce — ${pokemon.nameFr} (${pokemon.id})`];
  if (changes.types) lines.push(`Types : ${pokemon.types.join(", ") || "aucun"} → ${changes.types.join(", ")}`);
  if ("ability" in changes) lines.push(`Talent : ${pokemon.ability || "aucun"} → ${changes.ability || "aucun"}`);
  if (changes.baseStats) {
    lines.push(`Statistiques de base (${SPECIES_STAT_LABELS.join(" / ")}) : ${pokemon.baseStats?.join(" / ") ?? "non renseignées"} → ${changes.baseStats.join(" / ")}`);
  }
  if ("description" in changes) lines.push(`Description : ${changes.description || "aucune"}`);
  if (changes.evolutions) {
    const said = (list: readonly SpeciesEvolution[]) => list.map((evolution) => evolutionText(evolution, nameOf)).join(" ; ") || "aucune";
    lines.push(`Évolutions : ${said(evolutions)} → ${said(changes.evolutions)}`);
  }
  const text = lines.join("\n");
  return length(text) > TEXT_MAX_LENGTH ? `${[...text].slice(0, TEXT_MAX_LENGTH - 1).join("")}…` : text;
}

/** A Pokémon as the site shows it once game masters changed its species: the same entry when nothing changes. */
export function withSpeciesChanges(pokemon: PokemonEntry, changes: SpeciesChanges | undefined): PokemonEntry {
  if (!changes) return pokemon;
  return {
    ...pokemon,
    ...(Array.isArray(changes.types) && changes.types.length ? { types: changes.types } : {}),
    ...("ability" in changes ? { ability: changes.ability ?? null } : {}),
    ...("description" in changes ? { description: changes.description ?? null } : {}),
    ...(Array.isArray(changes.baseStats) && changes.baseStats.length === 6 ? { baseStats: changes.baseStats } : {}),
    ...(Array.isArray(changes.evolutions) ? { evolutions: changes.evolutions } : {}),
  };
}

/** What is kept of what the database, or the browser, gives: an object for each Pokémon. */
function readable(given: unknown): Record<string, SpeciesChanges> {
  if (!given || typeof given !== "object" || Array.isArray(given)) return {};
  return Object.fromEntries(Object.entries(given).filter(([, changes]) => changes && typeof changes === "object" && !Array.isArray(changes))) as Record<string, SpeciesChanges>;
}

/** Identifier of a Pokémon → what game masters changed in its species, for the whole site. */
let applied: Record<string, SpeciesChanges> = {};
const listeners = new Set<() => void>();
/** Counts the readings: one that ends after a later one started is dropped. */
let readings = 0;

export function appliedSpeciesChanges(): Record<string, SpeciesChanges> {
  return applied;
}

/**
 * The changes now applied. Read again every few seconds (decision of 27/12/2026: a change applied shows at once to
 * every account signed in): the pages are told only when something changed.
 */
export function setAppliedSpeciesChanges(next: unknown): void {
  const changes = readable(next);
  if (JSON.stringify(changes) === JSON.stringify(applied)) return;
  applied = changes;
  listeners.forEach((listener) => listener());
}

export function subscribeSpeciesChanges(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** What keeps the changes applied: the adapter of the site. */
export interface SpeciesChangeStore {
  loadSpeciesOverrides(): Promise<Record<string, SpeciesChanges>>;
}

/**
 * To call once a user is signed in, and again every few seconds: reads the changes of species applied to the whole
 * site, and those of the game masters of the tables of the user. A database that does not keep them yet (migration
 * 0011 not applied) has none: the Pokédex stays as it is.
 */
export async function startSpeciesChanges(store: SpeciesChangeStore): Promise<void> {
  const reading = ++readings;
  try {
    const saved = await store.loadSpeciesOverrides();
    if (reading === readings) setAppliedSpeciesChanges(saved);
  } catch (error) {
    if (!isMissingFunction(error)) logError("Lecture des modifications d'espèce impossible", error);
  }
}
