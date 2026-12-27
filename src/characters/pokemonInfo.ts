import { useEffect, useMemo } from "react";
import { resolveArtwork, sexPoses } from "../components/artworkPoses";
import type { ArtworkVariant } from "../components/PokemonArtwork";
import capacitesData from "../data/capacites.json";
import officialMovesData from "../data/capacitesOfficiels.json";
import { stagesFinder, workbookForm } from "../data/evolution";
import { parseSourceId, requestOfficials, usePokedex, workbookPokedex } from "../data/pokemonData";
import starterData from "../data/starters.json";
import { speciesName } from "../domain/character";
import { defaultMoves, learnsetOf, movesetOf, type BattleForms, type Learnset, type MoveData } from "../domain/combat/moveData";
import type { PokemonSex } from "../types";
import type { PokemonEntry } from "../types/pokemon";

/**
 * What the pages of the characters read of the Pokédex, of the moves of the workbook and of the list of the first
 * Pokémon. Heavy: only the pages of the characters load it, never « Mes tables ».
 */

/** A Pokémon a character may start with (src/data/starters.json, from the document « Scénario » and its rule). */
export interface StarterEntry {
  /** The name of the species, without what tells the form apart (« de mer », « de jour »). */
  name: string;
  types: string[];
  /** Its identifier in the Pokédex, alone in the list. */
  ids: string[];
  /** Its name in the Pokédex. */
  pokedexName: string;
  category: "uneon" | "official" | "sinnoh";
  source: string;
  text?: string;
  /** A form of day or of night: the other one, which the player may take instead (decision of 25/12/2026). */
  dayNight?: { day: string[]; night: string[] };
  note?: string;
}

/**
 * Kraknoix de Kalos, which the list of the Scénario leaves out: a first Pokémon once its table hatched its egg or met
 * it (decision of 26/12/2026).
 */
const KALOS_TRAPINCH: StarterEntry = {
  name: "Kraknoix", types: ["Insecte"], ids: ["U328K"], pokedexName: "Kraknoix de Kalos", category: "uneon", source: "règle",
};

const LISTED = starterData as StarterEntry[];
const TRAPINCH_AT = LISTED.findIndex((starter) => starter.ids[0] === "U328") + 1;
/** The first Pokémon, Kraknoix de Kalos after Kraknoix. */
export const STARTERS: StarterEntry[] = [...LISTED.slice(0, TRAPINCH_AT), KALOS_TRAPINCH, ...LISTED.slice(TRAPINCH_AT)];

/** What a table must have discovered for a first Pokémon to be offered: none for most (migration 0010). */
const DISCOVERY_OF: Record<string, string> = { S704: "S704", U328K: "U328K" };

export function discoveryNeeded(starter: StarterEntry): string | null {
  return DISCOVERY_OF[starter.ids[0]] ?? (starter.category === "sinnoh" ? "sinnoh" : null);
}

/**
 * Whether a first Pokémon is offered: the forms of Sinnoh once the table went there, Mucuscule de Sinnoh and Kraknoix
 * de Kalos once it hatched their egg or met them. A game master sees them all.
 */
export function starterOffered(starter: StarterEntry, discoveries: ReadonlySet<string>, master: boolean): boolean {
  const needed = discoveryNeeded(starter);
  return master || needed === null || discoveries.has(needed);
}

/** The national number of a first Pokémon: "U52m" → 52, "0132" → 132. */
export function starterNational(starter: StarterEntry): number {
  return Number(/\d+/.exec(starter.ids[0])?.[0] ?? 0);
}

/**
 * The forms of this role-play of an official first Pokémon: those of Uneon, of Sinnoh… of the same species, as the
 * table may have them (decision of 26/12/2026: the first character of a player starts from the official list).
 */
export function regionalForms(official: StarterEntry, discoveries: ReadonlySet<string>, master: boolean): StarterEntry[] {
  const national = starterNational(official);
  return STARTERS.filter((starter) => starter.category !== "official" && starterNational(starter) === national
    && starterOffered(starter, discoveries, master));
}

/** A Pokémon of this role-play before a species that has none in the official games: Petiplant ("U357-1"), before Tropius. */
export function isNewPreEvolution(starter: StarterEntry): boolean {
  return /\d[A-Za-z]*-\d+$/.test(starter.ids[0]);
}

/** The species a new pre-evolution evolves into, in its tab of the Pokédex: Tropius for Petiplant (« U357-1 »). */
function evolvedSpeciesEntry(starter: StarterEntry, pokedex: readonly PokemonEntry[]): PokemonEntry | undefined {
  const found = /(\d+)([A-Za-z]*)-\d+$/.exec(starter.ids[0]);
  if (!found) return undefined;
  const national = Number(found[1]);
  const candidates = pokedex.filter((pokemon) => {
    const form = pokemon.category === starter.category ? workbookForm(pokemon) : null;
    return form !== null && !form.before && form.stage === 0 && form.national === national;
  });
  return candidates.find((pokemon) => workbookForm(pokemon)?.letters === found[2]) ?? candidates[0];
}

/** The name of the species a new pre-evolution evolves into, in its tab of the Pokédex: « Tropius » for Petiplant. */
export function evolvedSpeciesName(starter: StarterEntry): string | null {
  const evolved = evolvedSpeciesEntry(starter, workbookPokedex);
  return evolved ? speciesName(evolved.nameFr) : null;
}

/**
 * What each first Pokémon evolves into, stage after stage, by its identifier: Arbok for Abo, Tropius for Petiplant.
 * The search of the first Pokémon finds it by their names too (decision of 26/12/2026: « rb » finds Abo), but only
 * along its own line, as its evolution follows it (`stagesFinder`; decision of 27/12/2026): Miaouss de Galar becomes
 * Berserkatt, the other Miaouss do not. What an official Pokémon becomes is known once the official Pokémon are loaded.
 */
export function evolutionLines(pokedex: readonly PokemonEntry[]): Map<string, PokemonEntry[]> {
  const byId = new Map(pokedex.map((pokemon) => [pokemon.id, pokemon]));
  const stagesOf = stagesFinder(pokedex);
  const next = (pokemon: PokemonEntry) => stagesOf(pokemon).map((stage) => stage.entry);
  return new Map(STARTERS.map((starter) => {
    const entry = byId.get(starter.ids[0]);
    // A new pre-evolution comes before the species whose number it bears, also when it evolves otherwise than by a level.
    const own = entry ? next(entry) : [];
    const before = isNewPreEvolution(starter) && !own.length ? evolvedSpeciesEntry(starter, pokedex) : undefined;
    const first = before ? [before] : own;
    const seen = new Set<string>(entry ? [entry.id] : []);
    const queue = [...first];
    const line: PokemonEntry[] = [];
    while (queue.length) {
      const stage = queue.shift()!;
      if (seen.has(stage.id)) continue;
      seen.add(stage.id);
      line.push(stage);
      queue.push(...next(stage));
    }
    return [starter.ids[0], line] as const;
  }));
}

/** The names of the species of `evolutionLines`, each once: « Herbizarre », « Florizarre » for Bulbizarre. */
export function evolvedNames(pokedex: readonly PokemonEntry[]): Map<string, string[]> {
  return new Map([...evolutionLines(pokedex)].map(([id, line]) => [id, [...new Set(line.map((stage) => speciesName(stage.nameFr)))]]));
}

/**
 * A box of the list of the first Pokémon: a first Pokémon, or both forms of day and of night of one, side by side, the
 * day on the left (decision of 27/12/2026). `starters` are those of the list it stands for.
 */
export interface StarterBox {
  key: string;
  /** The first Pokémon whose name and region the box shows: the one of day when both are in the list. */
  starter: StarterEntry;
  starters: StarterEntry[];
  /** The identifiers of both forms, for a Pokémon of day or of night. */
  day?: string;
  night?: string;
}

/** The boxes of a list of first Pokémon, in its order: a form of day or of night takes the place of the first of both. */
export function starterBoxes(list: readonly StarterEntry[]): StarterBox[] {
  const boxes: StarterBox[] = [];
  const byForm = new Map<string, StarterBox>();
  for (const starter of list) {
    const forms = starter.dayNight;
    if (!forms) {
      boxes.push({ key: starter.ids[0], starter, starters: [starter] });
      continue;
    }
    const id = starter.ids[0];
    const day = forms.day.includes(id) ? id : forms.day[0];
    const night = forms.night.includes(id) ? id : forms.night[0];
    const twin = byForm.get(day) ?? byForm.get(night);
    if (twin) {
      twin.starters.push(starter);
      if (forms.day.includes(id)) twin.starter = starter;
      continue;
    }
    const box: StarterBox = { key: day, starter, starters: [starter], day, night };
    boxes.push(box);
    byForm.set(day, box);
    byForm.set(night, box);
  }
  return boxes;
}

/** « Évoli de jour » → « Évoli »: the box of both forms names neither (decision of 27/12/2026). */
export function withoutDayNight(name: string): string {
  return name.replace(/ de (jour|nuit)\b/, "");
}

/** The sex in the name of a Pokémon (« Miaouss mâle »), and its twin of the other sex among the first Pokémon. */
export function namedSex(starter: StarterEntry): "m" | "f" | null {
  return / mâle\b/.test(starter.pokedexName) ? "m" : / femelle\b/.test(starter.pokedexName) ? "f" : null;
}

export function otherSexTwin(starter: StarterEntry, among: readonly StarterEntry[]): StarterEntry | undefined {
  const sex = namedSex(starter);
  if (!sex) return undefined;
  const name = sex === "m" ? starter.pokedexName.replace(/ mâle\b/, " femelle") : starter.pokedexName.replace(/ femelle\b/, " mâle");
  return among.find((other) => other.pokedexName === name && other.category === starter.category);
}
// A form of day or of night finds its twin's entry only when it has none of its own (Évoli de jour stays itself).
const STARTER_BY_ID = new Map([
  ...STARTERS.flatMap((starter) => [...(starter.dayNight?.day ?? []), ...(starter.dayNight?.night ?? [])].map((id) => [id, starter] as const)),
  ...STARTERS.flatMap((starter) => starter.ids.map((id) => [id, starter] as const)),
]);

export function starterOf(pokemonId: string): StarterEntry | undefined {
  return STARTER_BY_ID.get(pokemonId);
}

export const STARTER_CATEGORIES: ReadonlyArray<{ value: StarterEntry["category"] | "all"; label: string }> = [
  { value: "all", label: "Tous" },
  { value: "uneon", label: "Uneon" },
  { value: "official", label: "Officiels" },
  { value: "sinnoh", label: "Sinnoh" },
];

const workbookMoves = capacitesData as unknown as { moves: MoveData[]; learnsets: Learnset[]; battleForms: BattleForms };
/**
 * The moves the official Pokémon learn in the 9th generation (Écarlate et Violet, after Poképédia), or else in the
 * latest generation they are in (8: Épée et Bouclier then Légendes Arceus; 7: Ultra-Soleil et Ultra-Lune…), by level
 * and on evolving, and the moves the workbook lacks (without their effect, still to write). The CT wait for the bag.
 */
const officialMoves = officialMovesData as unknown as { moves: MoveData[]; learnsets: Learnset[] };
const MOVES = [...workbookMoves.moves, ...officialMoves.moves];
const LEARNSETS = [...workbookMoves.learnsets, ...officialMoves.learnsets];
const BATTLE_FORMS = workbookMoves.battleForms;
const MOVES_BY_NAME = new Map(MOVES.map((move) => [move.name, move]));

export function moveData(name: string): MoveData | undefined {
  return MOVES_BY_NAME.get(name);
}

/** Every move of the game, by name, in the order of the alphabet: those a CT may hold. */
export function allMoveNames(): string[] {
  return [...MOVES_BY_NAME.keys()].sort((a, b) => a.localeCompare(b, "fr"));
}

function blockOf(formId: string, sex: PokemonSex | null): Learnset | undefined {
  return learnsetOf(LEARNSETS, movesetOf(BATTLE_FORMS, formId), sex ?? undefined);
}

/** The moves a Pokémon of that level starts with: the last four it learnt by its level. */
export function startingMoves(formId: string, sex: PokemonSex | null, level: number): string[] {
  return defaultMoves(blockOf(formId, sex), level);
}

/**
 * A Pokémon may learn the move of a CT (demand of 27/12/2026): one of its block, learnt by a CT, a level or otherwise
 * (S27: a Pokémon of level 10 learns by CT a move of its level 50). True when its block is not known.
 */
export function ctLearnable(formId: string, sex: PokemonSex | null, move: string): boolean {
  const block = blockOf(formId, sex);
  return block === undefined || block.moves.some((learned) => learned.move === move);
}

/** A move a Pokémon may learn, as its sheet lists it: by a level, or otherwise (an evolution…). */
export interface LearnableMove {
  name: string;
  level?: number;
  /** How it is learnt without a level: "Evo"…; absent with neither, when the workbook has still to choose the level. */
  when?: string;
}

/**
 * The moves of its block, each once, in the order of the workbook. Those learnt by a CT are left out: they only tell
 * whether the Pokémon may learn it; those learnt on evolving are shown with the others (decision of 26/12/2026).
 */
export function learnableMoves(formId: string, sex: PokemonSex | null): LearnableMove[] {
  const seen = new Set<string>();
  return (blockOf(formId, sex)?.moves ?? []).flatMap((learned) => {
    if (learned.when === "CT" || seen.has(learned.move)) return [];
    seen.add(learned.move);
    return [{ name: learned.move, ...(learned.level !== undefined ? { level: learned.level } : {}), ...(learned.when ? { when: learned.when } : {}) }];
  });
}

/** The moves it may use at that level, out of a fight: those of its level or below, and those learnt otherwise. */
export function equipableMoves(formId: string, sex: PokemonSex | null, level: number): string[] {
  return learnableMoves(formId, sex).filter((move) => move.level === undefined || move.level <= level).map((move) => move.name);
}

/** How a move is learnt, written short: « Niv. 12 », « Évolution »… */
export function learnedHow(move: LearnableMove): string {
  if (move.level !== undefined) return move.level === 0 ? "Départ" : `Niv. ${move.level}`;
  if (move.when === "Evo") return "Évolution";
  return move.when ?? "Niveau à préciser";
}

/**
 * The entry of the Pokédex of a Pokémon, by its identifier. An official one is downloaded at first need (the official
 * Pokémon are loaded on demand); undefined until then, or when the Pokédex no longer has it.
 */
export function usePokemonEntries(ids: readonly string[]): Map<string, PokemonEntry> {
  const { pokedex, officials } = usePokedex();
  const byId = useMemo(() => new Map(pokedex.map((pokemon) => [pokemon.id, pokemon])), [pokedex]);
  const missing = ids.some((id) => !byId.has(id));
  useEffect(() => {
    if (missing && officials === "idle") requestOfficials();
  }, [missing, officials]);
  return byId;
}

/** The artwork of a first Pokémon: of its sex when it has one of its own (Bulbizarre femelle), shiny or not. */
export function starterVariant(entry: PokemonEntry, sex: PokemonSex | null | undefined, shiny: boolean): ArtworkVariant {
  return resolveArtwork(entry, sex && sexPoses(entry).includes(sex) ? sex : "base", shiny).variant;
}

/** The talent a first Pokémon has: its « Starter » talent when it has one, its usual talent otherwise. */
export function talentOf(pokemon: PokemonEntry | undefined, starter: boolean): string | null {
  if (!pokemon) return null;
  return (starter && pokemon.starterAbility) || pokemon.ability;
}
