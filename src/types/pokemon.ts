export type PokedexCategory = "uneon" | "sinnoh" | "custom";

export interface PokemonHabitat {
  zone: string;
  encounters: Array<{
    methods: string[];
    postGame: boolean;
    casino: boolean;
    /** Met in a scenario of the game master only: players are not told. */
    scenario?: boolean;
  }>;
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
}

export interface PokemonEntry {
  id: string;
  sourceId: string;
  category: PokedexCategory;
  nameFr: string;
  nameEn: string | null;
  types: string[];
  ability: string | null;
  starterAbility: string | null;
  evolution: string | null;
  movement: string | null;
  description: string | null;
  habitat: string | null;
  habitats: PokemonHabitat[];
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
  };
  /**
   * Where the artwork comes from, as [letter, address] pairs: "n" usual, "*" shiny, "m" male, "f" female,
   * "a" attacking… The letter is empty when the address stands for every artwork.
   */
  sources?: string[][];
  sourceRow: number;
}
