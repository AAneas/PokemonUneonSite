import type { PokemonEntry, PokemonNames, SpeciesData, WikiImage } from "../types/pokemon";
import directionData from "./directions.json";
import emojiData from "./emojis.json";
import officialData from "./officiels.json";
import pokemonData from "./pokedex.json";

/**
 * Every Pokémon of the site: those of the workbook (pokedex.json: Uneon, Sinnoh, custom) and the official
 * ones (officiels.json, read from Poképédia by scripts/import_officiels.py), each with its emoji and the
 * direction of its artwork. A Pokémon of the workbook also gets the data of its species in the official games.
 */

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

function speciesData(species: OfficialPokemon, size: OfficialPokemon | null): SpeciesData {
  return {
    officialId: species.id,
    officialName: species.nameFr,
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

function officialEntry(official: OfficialPokemon): PokemonEntry {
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
    baseStats: official.baseStats,
    alternateBaseStats: [],
    baseStatsRaw: null,
    images: {
      localFile: null, shinyLocalFile: null, alternateLocalFile: null, shinyAlternateLocalFile: null,
      drive: null, shinyDrive: null, alternateDrive: null, shinyAlternateDrive: null,
      wiki: official.artwork, shinyWiki: official.shinyArtwork,
    },
    sourceRow: 0,
    page: official.page,
    // What the page of the form itself says: a form is caught and hatches as its species.
    species: speciesData(official, official),
  };
}

export function buildPokedex(
  workbook: PokemonEntry[],
  officials: OfficialPokemon[],
  emojis: Record<string, string>,
  directions: Record<string, boolean>,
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
  return [...officials.map(officialEntry), ...workbook.map(withSpecies)].map(withExtras);
}

export const pokedex: PokemonEntry[] = buildPokedex(
  pokemonData as PokemonEntry[],
  officialData as OfficialPokemon[],
  emojiData as Record<string, string>,
  directionData as Record<string, boolean>,
);
