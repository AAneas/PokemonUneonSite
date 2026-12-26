import { useEffect, useMemo } from "react";
import capacitesData from "../data/capacites.json";
import { requestOfficials, usePokedex } from "../data/pokemonData";
import starterData from "../data/starters.json";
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

export const STARTERS = starterData as StarterEntry[];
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

const { moves: MOVES, learnsets: LEARNSETS, battleForms: BATTLE_FORMS } = capacitesData as unknown as {
  moves: MoveData[]; learnsets: Learnset[]; battleForms: BattleForms;
};
const MOVES_BY_NAME = new Map(MOVES.map((move) => [move.name, move]));

export function moveData(name: string): MoveData | undefined {
  return MOVES_BY_NAME.get(name);
}

function blockOf(formId: string, sex: PokemonSex | null): Learnset | undefined {
  return learnsetOf(LEARNSETS, movesetOf(BATTLE_FORMS, formId), sex ?? undefined);
}

/** The moves a Pokémon of that level starts with: the last four it learnt by its level. */
export function startingMoves(formId: string, sex: PokemonSex | null, level: number): string[] {
  return defaultMoves(blockOf(formId, sex), level);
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

/** The talent a first Pokémon has: its « Starter » talent when it has one, its usual talent otherwise. */
export function talentOf(pokemon: PokemonEntry | undefined, starter: boolean): string | null {
  if (!pokemon) return null;
  return (starter && pokemon.starterAbility) || pokemon.ability;
}
