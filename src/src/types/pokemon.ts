export type PokedexCategory = "uneon" | "sinnoh" | "custom";

export interface PokemonHabitat {
  zone: string;
  encounters: Array<{
    methods: string[];
    postGame: boolean;
    casino: boolean;
  }>;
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
  };
  sourceRow: number;
}
