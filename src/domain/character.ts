/**
 * The rules of the characters (DOCUMENT_CODAGE.md, §14, S14 and annexe I.7), shared by the pages and by the local
 * adapter, which applies them as the functions of the database do (supabase/migrations/0007_personnages.sql). Nothing
 * here reads the Pokédex: « Mes tables » uses it, and must stay light.
 */
import type { CharacterGender, CharacterSheet, Expertise, PokemonSex, Scenario, StarterChoice } from "../types";

/** The starting level given by the scenario of the table (decision of 25/12/2026); the campaign without a table. */
export const STARTING_LEVELS: Record<Scenario, number> = { prologue2: 1, prologue1: 2, campagne: 5 };
export const DEFAULT_SCENARIO: Scenario = "campagne";

export const SCENARIOS: ReadonlyArray<{ value: Scenario; label: string }> = [
  { value: "campagne", label: "Campagne (niveau 5)" },
  { value: "prologue1", label: "Prologue 1 (niveau 2)" },
  { value: "prologue2", label: "Prologue 2 (niveau 1)" },
];

export function startingLevel(scenario: Scenario | null | undefined): number {
  return STARTING_LEVELS[scenario ?? DEFAULT_SCENARIO] ?? STARTING_LEVELS[DEFAULT_SCENARIO];
}

/** Every level a first Pokémon may start at: the site sends its moves for each, and the database keeps the right ones. */
export const POSSIBLE_STARTING_LEVELS = [...new Set(Object.values(STARTING_LEVELS))].sort((a, b) => a - b);

export const GENDERS: ReadonlyArray<{ value: CharacterGender; label: string; emoji: string }> = [
  { value: "fille", label: "Fille", emoji: "👧" },
  { value: "garcon", label: "Garçon", emoji: "👦" },
  { value: "indetermine", label: "Indéterminé", emoji: "🧒" },
];

export function genderOf(value: string): { value: CharacterGender; label: string; emoji: string } {
  return GENDERS.find((gender) => gender.value === value) ?? GENDERS[2];
}

export const EXPERTISES: ReadonlyArray<{ value: Expertise; label: string }> = [
  { value: "debutant", label: "Débutant" },
  { value: "confirme", label: "Confirmé" },
  { value: "avance", label: "Avancé" },
  { value: "expert", label: "Expert" },
];

export function expertiseLabel(value: Expertise): string {
  return EXPERTISES.find((expertise) => expertise.value === value)?.label ?? value;
}

/** Where a first Pokémon comes from: a mere origin, written on the sheet (decision of 25/12/2026). */
export const REGIONS = ["Uneon", "Classique", "Alola", "Galar", "Paldea", "Hisui"] as const;

/**
 * The looks of the Smartphone (§9: the v1 and v2 of the folder « Objets », and the three models of the Drive cited by
 * a_coder.pdf). ASSUMPTION: their pictures come with the Smartphone; the choice is kept until then.
 */
export const SHELLS: ReadonlyArray<{ value: string; label: string }> = [
  { value: "v1", label: "Apparence v1" },
  { value: "v2", label: "Apparence v2" },
  { value: "modele1", label: "Modèle 1 du Drive" },
  { value: "modele2", label: "Modèle 2 du Drive" },
  { value: "modele3", label: "Modèle 3 du Drive" },
];
export const DEFAULT_SHELL = "v1";

/** The origin of a first Pokémon met outside Uneon. */
export const FOREIGN_ORIGIN = "etrangere";

/** The roll of the d1000 that makes a Pokémon shiny. */
export const SHINY_ROLL = 777;

export function rollD1000(random: () => number = Math.random): number {
  return Math.min(1000, Math.floor(random() * 1000) + 1);
}

/** The longest texts of a sheet, as the database keeps them. */
export const SHEET_LIMITS = {
  name: 60, age: 40, height: 40, story: 4000, encounter: 2000, origin: 60, illustration: 2000, shell: 30, nickname: 30, region: 20, title: 60,
} as const;

export function emptySheet(tableId: string | null = null): CharacterSheet {
  return {
    name: "", age: "", height: "", gender: "indetermine", story: "", encounter: "", origin: "", illustration: "", shell: "",
    nuzlocke: false, tableId, starter: null,
  };
}

function text(value: unknown, max: number): string {
  return typeof value === "string" ? [...value.trim()].slice(0, max).join("") : "";
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The sheet as it is kept: the known fields only, without the spaces around them and cut to their length. During
 * the creation, also the first Pokémon, the table and the Nuzlocke mode. As `clean_character_sheet` does.
 */
export function cleanSheet(value: unknown, draft: boolean): CharacterSheet {
  const sheet = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const gender = text(sheet.gender, 20);
  const illustration = text(sheet.illustration, SHEET_LIMITS.illustration);
  // A web address, an image of the Drive folder or a file sent (migration 0009).
  if (illustration && !/^https?:\/\//i.test(illustration) && !/^drive:[A-Za-z0-9_-]{10,80}$/.test(illustration)
    && !/^fichier:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(illustration)) {
    throw new Error("L'illustration doit être une adresse web (https://…), une illustration proposée ou un fichier envoyé.");
  }
  const cleaned: CharacterSheet = {
    name: text(sheet.name, SHEET_LIMITS.name),
    age: text(sheet.age, SHEET_LIMITS.age),
    height: text(sheet.height, SHEET_LIMITS.height),
    gender: GENDERS.some((item) => item.value === gender) ? gender as CharacterGender : "indetermine",
    story: text(sheet.story, SHEET_LIMITS.story),
    encounter: text(sheet.encounter, SHEET_LIMITS.encounter),
    origin: text(sheet.origin, SHEET_LIMITS.origin),
    illustration,
    shell: text(sheet.shell, SHEET_LIMITS.shell),
  };
  if (!draft) return cleaned;
  const starter = (sheet.starter && typeof sheet.starter === "object" ? sheet.starter : null) as Record<string, unknown> | null;
  const pokemonId = text(starter?.pokemonId, 20);
  const tableId = text(sheet.tableId, 40);
  return {
    ...cleaned,
    nuzlocke: sheet.nuzlocke === true,
    tableId: UUID.test(tableId) ? tableId.toLowerCase() : null,
    starter: starter && pokemonId ? {
      pokemonId,
      nickname: text(starter.nickname, SHEET_LIMITS.nickname),
      sex: starter.sex === "m" || starter.sex === "f" ? starter.sex : null,
      region: text(starter.region, SHEET_LIMITS.region),
    } : null,
  };
}

/** A list of moves: names that are not empty, each once, in order, `max` at most. As `character_moves` does. */
export function cleanMoves(value: unknown, max = 4): string[] {
  const names = (Array.isArray(value) ? value : []).map((name) => text(typeof name === "string" ? name : String(name), 60)).filter(Boolean);
  return [...new Set(names)].slice(0, max);
}

/** The fields still to fill before the creation ends (decision of 25/12/2026: the name and the first Pokémon). */
export type MissingField = "name" | "starter";

export function missingFields(sheet: CharacterSheet): MissingField[] {
  return [
    ...(!sheet.name.trim() ? ["name" as const] : []),
    ...(!sheet.starter?.pokemonId ? ["starter" as const] : []),
  ];
}

export const MISSING_LABELS: Record<MissingField, string> = {
  name: "le nom du dresseur",
  starter: "le premier Pokémon",
};

/**
 * The sexes a Pokémon may have, from the share of females of its species: none for a Pokémon without sex, one
 * when the species has only males or only females, both otherwise or when the share is unknown.
 */
export function sexOptions(femaleRatio: number | null | undefined): PokemonSex[] {
  if (femaleRatio === null) return [];
  if (femaleRatio === 0) return ["m"];
  if (femaleRatio === 1) return ["f"];
  return ["m", "f"];
}

export const SEX_LABELS: Record<PokemonSex, string> = { m: "♂️ Mâle", f: "♀️ Femelle" };

/** The name a Pokémon goes by: its nickname, or the name of its species (which follows the evolution). */
export function pokemonName(nickname: string, speciesName: string): string {
  return nickname.trim() || speciesName;
}

/**
 * The nickname as kept: empty when it is the name of the species, so that it follows the evolution (decision of
 * 25/12/2026: a nickname left equal to the name of the species follows it).
 */
export function keptNickname(nickname: string, speciesName: string): string {
  const clean = text(nickname, SHEET_LIMITS.nickname);
  return clean.toLocaleLowerCase("fr") === speciesName.trim().toLocaleLowerCase("fr") ? "" : clean;
}

/**
 * How the HP of one of their Pokémon are shown to a player (S14): in words for a beginner, as numbers from
 * « Confirmé » on. A game master always sees the numbers.
 */
export function hpText(hp: number | null, maxHp: number, expertise: Expertise, master: boolean): string {
  const current = hp === null ? maxHp : Math.min(hp, maxHp);
  if (master || expertise !== "debutant") return `${current} / ${maxHp}`;
  if (current <= 0) return "K.O.";
  const share = current / maxHp;
  return share > 0.5 ? "En pleine forme" : share > 0.2 ? "Fatigué" : "À bout de forces";
}

/** The statistics of their Pokémon are shown to an expert trainer only (S14); a game master always sees them. */
export function showsStats(expertise: Expertise, master: boolean): boolean {
  return master || expertise === "expert";
}

/** The moves of the first Pokémon for every possible starting level, as `complete_character` expects them. */
export function movesByLevel(movesAt: (level: number) => string[]): Record<number, string[]> {
  return Object.fromEntries(POSSIBLE_STARTING_LEVELS.map((level) => [level, cleanMoves(movesAt(level))]));
}

/** A copy of the starter choice with one field changed: the choice is kept whole in the sheet. */
export function withStarter(sheet: CharacterSheet, change: Partial<StarterChoice> | null): CharacterSheet {
  if (change === null) return { ...sheet, starter: null };
  const current = sheet.starter ?? { pokemonId: "", nickname: "", sex: null, region: REGIONS[0] };
  return { ...sheet, starter: { ...current, ...change } };
}

/** A text as kept: without the spaces around it, cut to `max` characters; empty when it is not a text. */
export const cleanText = text;
