import { useSyncExternalStore } from "react";
import { appliedSpeciesChanges, subscribeSpeciesChanges, withSpeciesChanges } from "../speciesChanges";
import type { PokemonEntry, PokemonForm, PokemonNames, SpeciesData, WikiImage } from "../types/pokemon";
import directionData from "./directions.json";
import emojiData from "./emojis.json";
import phobiaData from "./phobias.json";
import pokemonData from "./pokedex.json";

/**
 * Every Pokémon of the site: those of the workbook (pokedex.json: Uneon, Sinnoh, custom) and the official
 * ones (officiels.json, read from Poképédia by scripts/import_officiels.py), each with its emoji and the
 * direction of its artwork. A Pokémon of the workbook also gets the data of its species in the official games.
 *
 * The official Pokémon weigh more than half of the Pokédex: they are downloaded only once asked for (their tab,
 * or the official species of a Pokémon of the workbook), see `requestOfficials`.
 */

/** Another form of an official Pokémon, as scripts/import_officiels.py writes it: what differs from the main one. */
export interface OfficialForm {
  name: string;
  types?: string[];
  abilities?: string[];
  hiddenAbility?: string | null;
  baseStats?: number[] | null;
  heightCm?: number | null;
  massG?: number | null;
  artwork: WikiImage | null;
  shinyArtwork: WikiImage | null;
}

/** An official Pokémon, as scripts/import_officiels.py writes it. */
export interface OfficialPokemon {
  /** National number on four digits, with the marks of a form: "0725", "M0003", "G0003", "0058H". */
  id: string;
  national: number;
  /** Null for the species itself; "Hisui", "Méga", "Méga X", "Gigamax"… for one of its forms. */
  form: string | null;
  nameFr: string;
  nameEn: string | null;
  names: PokemonNames;
  types: string[];
  abilities: string[];
  hiddenAbility: string | null;
  evolution: string | null;
  description: string | null;
  baseStats: number[] | null;
  heightCm: number | null;
  heightIsMinimum?: boolean;
  massG: number | null;
  eggGroups: string[];
  femaleRatio?: number | null;
  captureRate: number | null;
  legendary: boolean;
  page: string;
  artwork: WikiImage | null;
  shinyArtwork: WikiImage | null;
  /** The name of the form described above, when the species has others: "Forme Terrestre", "Motif Floraison". */
  formName?: string;
  forms?: OfficialForm[];
}

/**
 * The national number in an identifier of the workbook, and the letters written around it: "M3" is a Mega
 * Evolution of species 3, "58m" the male of species 58. Null for the Pokémon that only Uneon has ("778+1",
 * an evolution of Mimiqui) and for those made of several species ("936/937").
 */
export function parseSourceId(sourceId: string): { prefix: string; national: number; suffix: string } | null {
  const match = /^([A-Z]*)(\d+)([A-Za-z]*)$/.exec(sourceId.replace("?", "").trim());
  return match ? { prefix: match[1], national: Number(match[2]), suffix: match[3] } : null;
}

/**
 * The official Pokémon as tall and heavy as a Pokémon of the workbook: its species, or for a Mega Evolution
 * or a Gigantamax form the official one, when the official games have exactly one. Other transformations
 * ("O382", Kyogre-Omega) have no official size.
 */
function sizeSource(prefix: string, forms: OfficialPokemon[]): OfficialPokemon | null {
  // "S757": a Pokémon of Sinnoh, as tall as its species; "SM248", a Mega Evolution of Sinnoh.
  const form = prefix.replace(/^S/, "");
  if (form === "") return forms.find((official) => official.form === null) ?? null;
  const kind = form === "M" ? /^Méga/ : form === "G" ? /^Gigamax$/ : null;
  const same = kind ? forms.filter((official) => official.form !== null && kind.test(official.form)) : [];
  return same.length === 1 ? same[0] : null;
}

/**
 * `species` gives what a species is, `size` how tall and heavy, and `named` the official Pokémon after which it
 * is named: for an official form ("Méga-Florizarre"), its species ("Florizarre"), whose names it bears in the
 * other languages.
 */
function speciesData(species: OfficialPokemon, size: OfficialPokemon | null, named: OfficialPokemon = species): SpeciesData {
  return {
    officialId: species.id,
    officialName: named.nameFr,
    officialNameEn: named.nameEn,
    heightCm: size?.heightCm ?? null,
    heightIsMinimum: size?.heightIsMinimum ?? false,
    massG: size?.massG ?? null,
    eggGroups: species.eggGroups,
    ...("femaleRatio" in species ? { femaleRatio: species.femaleRatio } : {}),
    captureRate: species.captureRate,
    legendary: species.legendary,
    names: species.names,
  };
}

/** A form of an official Pokémon, as the sheet shows it: its talents written as those of the main form. */
function officialForm(form: OfficialForm): PokemonForm {
  return {
    name: form.name,
    ...(form.types ? { types: form.types } : {}),
    ...(form.abilities ? { ability: form.abilities.join(" ; ") || null } : {}),
    ...("hiddenAbility" in form ? { hiddenAbility: form.hiddenAbility } : {}),
    ...("baseStats" in form ? { baseStats: form.baseStats } : {}),
    ...("heightCm" in form ? { heightCm: form.heightCm } : {}),
    ...("massG" in form ? { massG: form.massG } : {}),
    wiki: form.artwork,
    shinyWiki: form.shinyArtwork,
  };
}

/**
 * Official Pokémon drawn anew for Uneon (decision of the author, 25/12/2026): these artworks of the Drive become the
 * main ones, and those of Poképédia a form of their own, named as here.
 */
const DRIVE = (id: string) => `https://drive.google.com/uc?export=view&id=${id}`;
const OWN_ARTWORKS: Record<string, { drive: string; shinyDrive: string; formName: string }> = {
  "0493": { drive: DRIVE("1M0uU0kwRI9E6Lmx156pZhEYjgUFGn8QV"), shinyDrive: DRIVE("1OOUegKDj4gxCl0Eh69sKBZmMwr1vZQLk"), formName: "Arceus Normal" },
};

function officialEntry(official: OfficialPokemon, species: OfficialPokemon, regions: readonly string[] | undefined): PokemonEntry {
  const own = OWN_ARTWORKS[official.id];
  const forms = [
    ...(own ? [{ name: own.formName, wiki: official.artwork, shinyWiki: official.shinyArtwork }] : []),
    ...(official.forms ?? []).map(officialForm),
  ];
  return {
    id: official.id,
    // As in the workbook, without the leading zeros: a search for "011" finds 11 and 111.
    sourceId: official.id.replace(/^([A-Z]*)0+(?=\d)/, "$1"),
    category: "official",
    nameFr: official.nameFr,
    nameEn: official.nameEn,
    types: official.types,
    ability: official.abilities.join(" ; ") || null,
    hiddenAbility: official.hiddenAbility,
    starterAbility: null,
    evolution: official.evolution,
    movement: null,
    description: official.description,
    habitat: null,
    habitats: [],
    ...(regions?.length ? { regions: [...regions] } : {}),
    baseStats: official.baseStats,
    alternateBaseStats: [],
    baseStatsRaw: null,
    images: {
      localFile: null, shinyLocalFile: null, alternateLocalFile: null, shinyAlternateLocalFile: null,
      drive: own?.drive ?? null, shinyDrive: own?.shinyDrive ?? null, alternateDrive: null, shinyAlternateDrive: null,
      wiki: official.artwork, shinyWiki: official.shinyArtwork,
    },
    sourceRow: 0,
    page: official.page,
    phobias: speciesPhobias[String(official.national)] ?? [],
    // What the page of the form itself says: a form is caught and hatches as its species.
    species: speciesData(official, official, species),
    ...(forms.length ? { formName: official.formName ?? "Forme de base", forms } : {}),
  };
}

export function buildPokedex(
  workbook: PokemonEntry[],
  officials: OfficialPokemon[],
  emojis: Record<string, string>,
  directions: Record<string, boolean>,
  regions: Record<string, string[]> = {},
): PokemonEntry[] {
  const formsOf = new Map<number, OfficialPokemon[]>();
  for (const official of officials) formsOf.set(official.national, [...(formsOf.get(official.national) ?? []), official]);

  const withSpecies = (pokemon: PokemonEntry): PokemonEntry => {
    const parsed = parseSourceId(pokemon.sourceId);
    const forms = parsed ? formsOf.get(parsed.national) : undefined;
    const species = forms?.find((official) => official.form === null);
    return parsed && forms && species ? { ...pokemon, species: speciesData(species, sizeSource(parsed.prefix, forms)) } : pokemon;
  };
  const withExtras = (pokemon: PokemonEntry): PokemonEntry => ({
    ...pokemon,
    ...(emojis[pokemon.id] ? { emoji: emojis[pokemon.id] } : {}),
    ...(typeof directions[pokemon.id] === "boolean" ? { facesRight: directions[pokemon.id] } : {}),
  });
  const officialEntries = officials.map((official) =>
    officialEntry(official, formsOf.get(official.national)?.find((form) => form.form === null) ?? official, regions[official.id]));
  return [...officialEntries, ...workbook.map(withSpecies)].map(withExtras);
}

const workbookData = pokemonData as PokemonEntry[];
/** National number → phobias of the official species (DOCUMENT_CODAGE.md, annexe L). */
const speciesPhobias = phobiaData.species as Record<string, string[]>;
const emojis = emojiData as Record<string, string>;
const directions = directionData as Record<string, boolean>;

/** The Pokémon of the workbook, without the data of their official species: what the site has at first. */
export const workbookPokedex: PokemonEntry[] = buildPokedex(workbookData, [], emojis, directions);

/** How far the official Pokémon are: not asked for yet, downloading, there, or out of reach (no network). */
export type OfficialsStatus = "idle" | "loading" | "loaded" | "failed";

interface PokedexState {
  /** Every Pokémon the site has for now: those of the workbook, then also the official ones once loaded. */
  pokedex: PokemonEntry[];
  officials: OfficialsStatus;
}

/** The Pokédex as the files give it, before what game masters changed in the species (migration 0011). */
let unchanged: PokemonEntry[] = workbookPokedex;

/** The Pokédex as the site shows it: with the changes of species applied to the whole site; the same list without any. */
function changed(pokedex: PokemonEntry[]): PokemonEntry[] {
  const changes = appliedSpeciesChanges();
  return Object.keys(changes).length ? pokedex.map((pokemon) => withSpeciesChanges(pokemon, changes[pokemon.id])) : pokedex;
}

/** A Pokémon as the files give it, without what game masters changed in its species; undefined when not loaded. */
export function pokedexEntry(id: string): PokemonEntry | undefined {
  return unchanged.find((pokemon) => pokemon.id === id);
}

let state: PokedexState = { pokedex: changed(unchanged), officials: "idle" };
const listeners = new Set<() => void>();
/** Counts the downloads: one that ends after `resetOfficials` is dropped. */
let downloads = 0;

function setState(next: PokedexState): void {
  state = next;
  listeners.forEach((listener) => listener());
}

/** Downloads the official Pokémon, once; asked again after a failure, it tries again. */
export function requestOfficials(): void {
  if (state.officials === "loading" || state.officials === "loaded") return;
  setState({ ...state, officials: "loading" });
  const download = ++downloads;
  // The regions of the official Pokémon come with them: only their sheet and the creation of a character read them.
  Promise.all([import("./officiels.json"), import("./regionsOfficiels.json")]).then(
    ([module, regions]) => {
      if (download !== downloads) return;
      unchanged = buildPokedex(workbookData, module.default as OfficialPokemon[], emojis, directions, regions.default as Record<string, string[]>);
      setState({ pokedex: changed(unchanged), officials: "loaded" });
    },
    () => {
      if (download === downloads) setState({ ...state, officials: "failed" });
    },
  );
}

/**
 * The whole Pokédex, once the official Pokémon are there: for what is not a page and cannot wait for them to show
 * (an export). Out of reach (no network), it gives what the site has: the Pokémon of the workbook.
 */
export function loadPokedex(): Promise<PokemonEntry[]> {
  requestOfficials();
  return new Promise((resolve) => {
    const settled = () => {
      if (state.officials === "loading") return false;
      resolve(state.pokedex);
      return true;
    };
    if (settled()) return;
    const listener = () => { if (settled()) listeners.delete(listener); };
    listeners.add(listener);
  });
}

/** The whole Pokédex as loaded so far: a new list, with new entries, once the official Pokémon arrive. */
export function usePokedex(): PokedexState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
}

// A change of a species applied here or elsewhere shows at once, on every page that reads the Pokédex.
subscribeSpeciesChanges(() => setState({ ...state, pokedex: changed(unchanged) }));

/** For the tests: back to what the site has at first. */
export function resetOfficials(): void {
  downloads += 1;
  unchanged = workbookPokedex;
  setState({ pokedex: changed(unchanged), officials: "idle" });
}
