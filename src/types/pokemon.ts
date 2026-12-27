export type PokedexCategory = "official" | "uneon" | "sinnoh" | "custom";

export interface PokemonHabitat {
  zone: string;
  encounters: Array<{
    methods: string[];
    postGame: boolean;
    casino: boolean;
    /** Met in a scenario of the game master only: players are not told. */
    scenario?: boolean;
  }>;
  /**
   * Where the "Habitat" column and the zone sheet disagree on how the Pokémon is met in this zone ("de nuit"),
   * what the zone sheet says: written after the place instead of what the column says. Empty: at any time.
   */
  conditions?: string[];
}

/** A picture kept by a MediaWiki site: the address of the original file and its width in pixels. */
export interface WikiImage {
  url: string;
  width: number;
}

/** One more artwork of a Pokémon, in usual and shiny colours: its other sex ("m", "f") or a special pose. */
export interface ArtworkVariantImages {
  /** The letter of the artwork in the workbook. */
  key: string;
  drive: string | null;
  shinyDrive: string | null;
  /** What a special artwork shows: "brillant", "sans masque", the Pokémon that Métamorph looks like… */
  label?: string;
  /** "attack": shown as an attacking artwork; "hurt": after it was hit by an attack; "transformation": Métamorph. */
  kind?: "attack" | "hurt" | "transformation";
  /** For an attacking artwork of Métamorph: the key of the appearance it attacks with. */
  of?: string;
  /** Drawn facing the other way from the usual artwork of the Pokémon: shown flipped. */
  mirrored?: boolean;
}

/** The names of a Pokémon in the other languages; null for a name that the sources do not give. */
export interface PokemonNames {
  /** In katakana. */
  ja: string | null;
  /** The Japanese name as registered in Latin letters: not a transcription of the katakana. */
  jaRomaji: string | null;
  de: string | null;
  ko: string | null;
  it: string | null;
  es: string | null;
  pt: string | null;
  /** Cantonese. */
  zhYue: string | null;
  /** Mandarin; "traditional / simplified" when they differ. */
  zhCmn: string | null;
}

/**
 * What a species is in the official games. For a Pokémon of Uneon or Sinnoh, the data of the official Pokémon
 * that bears its national number: only the game master reads them.
 */
export interface SpeciesData {
  /** The official Pokémon these data are those of. */
  officialId: string;
  /** Its names in French and English; for an official form ("Méga-Florizarre"), those of its species. */
  officialName: string;
  officialNameEn: string | null;
  /** Centimetres; null when the official games have no such form (a Mega Evolution of Uneon only). */
  heightCm: number | null;
  /** A Gigantamax Pokémon is at least that tall. */
  heightIsMinimum: boolean;
  /** Grams; null as for the height, and for a Gigantamax Pokémon. */
  massG: number | null;
  eggGroups: string[];
  /** The share of females, from 0 to 1; null for a Pokémon without sex, undefined when unknown. */
  femaleRatio?: number | null;
  captureRate: number | null;
  /** Legendary or Mythical Pokémon, or Ultra Beast. */
  legendary: boolean;
  names: PokemonNames;
}

/**
 * Another form of an official Pokémon, chosen in its sheet: what differs from the main form. A value left out is
 * that of the main form; a purely cosmetic form (Motif Archipel of Prismillon) only has its name and pictures.
 */
export interface PokemonForm {
  /** As Poképédia names it: "Forme Céleste", "Motif Archipel", "Motisma Chaleur". */
  name: string;
  types?: string[];
  /** The usual talents, written as `PokemonEntry.ability`. */
  ability?: string | null;
  hiddenAbility?: string | null;
  baseStats?: number[] | null;
  heightCm?: number | null;
  massG?: number | null;
  wiki: WikiImage | null;
  shinyWiki: WikiImage | null;
}

export interface PokemonEntry {
  id: string;
  sourceId: string;
  category: PokedexCategory;
  nameFr: string;
  nameEn: string | null;
  types: string[];
  ability: string | null;
  /** Official Pokémon: the talent that few of them have. */
  hiddenAbility?: string | null;
  starterAbility: string | null;
  evolution: string | null;
  movement: string | null;
  description: string | null;
  habitat: string | null;
  habitats: PokemonHabitat[];
  /** Official Pokémon: the regions where the games let one get it, after Poképédia (src/data/regionsOfficiels.json). */
  regions?: string[];
  baseStats: number[] | null;
  alternateBaseStats: number[][];
  baseStatsRaw: string | null;
  images: {
    localFile: string | null;
    shinyLocalFile: string | null;
    alternateLocalFile: string | null;
    shinyAlternateLocalFile: string | null;
    drive: string | null;
    shinyDrive: string | null;
    alternateDrive: string | null;
    shinyAlternateDrive: string | null;
    variants?: ArtworkVariantImages[];
    /** Official Pokémon: the artwork kept by Poképédia, with its width in pixels. */
    wiki?: WikiImage | null;
    shinyWiki?: WikiImage | null;
  };
  /**
   * Where the artwork comes from, as [letter, address] pairs: "n" usual, "*" shiny, "m" male, "f" female,
   * "a" attacking… The letter is empty when the address stands for every artwork.
   */
  sources?: string[][];
  sourceRow: number;
  /** Official Pokémon: its page on Poképédia, where its name leads. */
  page?: string;
  /**
   * Keys of the phobias its design calls up (src/data/phobias.ts): copied from src/data/phobias.json by the import
   * for the workbook, taken from its species for an official Pokémon.
   */
  phobias?: string[];
  /** The emoji that stands for the Pokémon (src/data/emojis.json). */
  emoji?: string;
  /** Height, mass, egg groups… of the species in the official games (see src/data/pokemonData.ts). */
  species?: SpeciesData;
  /**
   * What it evolves into once game masters changed its species (src/speciesChanges.ts), instead of what the Pokédex
   * says: the identifier of each Pokémon, the level (null: not by a level) and how.
   */
  evolutions?: Array<{ to: string; level: number | null; condition: string | null }>;
  /** Official Pokémon with other forms: the name of the one described above, and the others. */
  formName?: string;
  forms?: PokemonForm[];
  /**
   * True when the main artwork faces right, as first noted (src/data/directions.json); undefined when nobody
   * looked yet. Game masters correct it on the site: see src/artworkDirections.ts.
   */
  facesRight?: boolean;
}
