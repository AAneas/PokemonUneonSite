import romajiData from "./romaji.json";
import { parseSourceId } from "./pokemonData";
import type { PokemonEntry } from "../types/pokemon";

/**
 * The search of a Pokémon by its name in every language (decision of 27/12/2026): the Pokédex and the choice of the
 * first Pokémon. The names in the language of the site come first, then the English ones, then those of the other
 * languages together. In Japanese, the registered name (« Fushigisou ») and the transcription of the kanas as the list
 * of the Pokémon of Poképédia gives it (« Fushigisō ») both find it.
 */

/**
 * The transcriptions of the kanas in Latin letters (list of the Pokémon in the order of the national Pokédex, on
 * Poképédia, read on 27/12/2026), by national number: only those the registered name does not already give.
 */
const ROMAJI = romajiData as Record<string, string>;

/** Without accents, macrons nor capitals: « evoli » finds Évoli, « fushigiso » Fushigisō. */
export function searchKey(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("fr");
}

/** Where a name was found: 0 in the language of the site, 1 in English, 2 in another language. */
export type NameRank = 0 | 1 | 2;

/**
 * Whether a Pokémon of the workbook is its official species, whose names it bears in the other languages: « Miaouss
 * mâle » is Miaouss; Axolimbo, which bears the number of Maraiste, is not.
 */
function isItsSpecies(pokemon: PokemonEntry): boolean {
  const official = pokemon.species?.officialName;
  if (!official) return false;
  return pokemon.category === "official" || pokemon.nameFr === official || pokemon.nameFr.startsWith(`${official} `);
}

const KEYS = new WeakMap<PokemonEntry, [string[], string[], string[]]>();

/** The names of a Pokémon, ready for the search, by rank: French, English, then the other languages. */
function rankedKeys(pokemon: PokemonEntry): [string[], string[], string[]] {
  const known = KEYS.get(pokemon);
  if (known) return known;
  const species = isItsSpecies(pokemon) ? pokemon.species : undefined;
  const names = species?.names;
  const national = parseSourceId(pokemon.sourceId)?.national;
  const others = names
    ? [names.de, names.ja, names.jaRomaji, national !== undefined ? ROMAJI[String(national)] : null, names.ko, names.it,
      names.es, names.pt, names.zhYue, ...(names.zhCmn ?? "").split("/")]
    : [];
  const keys = (values: Array<string | null | undefined>) => [...new Set(values.map((value) => searchKey(value?.trim() ?? "")).filter(Boolean))];
  const ranked: [string[], string[], string[]] = [
    keys([pokemon.nameFr, species?.officialName]),
    keys([pokemon.nameEn, species?.officialNameEn]),
    keys(others),
  ];
  KEYS.set(pokemon, ranked);
  return ranked;
}

/** The first rank where one of the names of the Pokémon holds the search (already a `searchKey`), or null. */
export function nameRank(pokemon: PokemonEntry, key: string): NameRank | null {
  const ranked = rankedKeys(pokemon);
  for (const rank of [0, 1, 2] as const) {
    if (ranked[rank].some((name) => name.includes(key))) return rank;
  }
  return null;
}

/** The best of several ranks; null when none found the Pokémon. */
export function bestRank(ranks: ReadonlyArray<NameRank | null>): NameRank | null {
  return ranks.reduce<NameRank | null>((best, rank) => (rank !== null && (best === null || rank < best) ? rank : best), null);
}

/** The items found, the best ranked first, each rank in the order of the list. */
export function byRank<T>(items: readonly T[], rank: (item: T) => NameRank | null): T[] {
  const ranked = items.flatMap((item, index) => {
    const found = rank(item);
    return found === null ? [] : [{ item, found, index }];
  });
  return ranked.sort((a, b) => a.found - b.found || a.index - b.index).map(({ item }) => item);
}
