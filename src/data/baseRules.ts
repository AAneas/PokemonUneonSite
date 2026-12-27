import { evolutionItems, stagesFinder } from "./evolution";
import type { PokemonEntry } from "../types/pokemon";

/**
 * What the database must know of the Pokédex to check the players (migration 0010, questionnaire 68): the base HP of
 * each Pokémon, to keep the share of the HP at a rise of level, and the evolutions of each line, by level or by an
 * object. Written into the migration 0010 while it was not applied (scripts/update-rules-sql.mjs says what to do once
 * the Pokédex changes them); never imported by the site.
 */

export interface EvolutionRow {
  from: string;
  to: string;
  level: number | null;
  items: string[];
  condition: string | null;
}

/** Each Pokémon whose six base statistics are known: its identifier and its base HP. */
export function formRows(pokedex: readonly PokemonEntry[]): Array<[string, number]> {
  return pokedex
    .filter((pokemon) => pokemon.baseStats?.length === 6 && Number.isInteger(pokemon.baseStats[0]))
    .map((pokemon) => [pokemon.id, pokemon.baseStats![0]] as [string, number]);
}

/** Each evolution of the Pokédex, once by pair of forms (the first condition found). */
export function evolutionRows(pokedex: readonly PokemonEntry[]): EvolutionRow[] {
  const rows = new Map<string, EvolutionRow>();
  const stagesOf = stagesFinder(pokedex);
  for (const pokemon of pokedex) {
    for (const stage of stagesOf(pokemon)) {
      const key = `${pokemon.id}→${stage.entry.id}`;
      if (!rows.has(key)) {
        rows.set(key, { from: pokemon.id, to: stage.entry.id, level: stage.level, items: evolutionItems(stage.condition), condition: stage.condition });
      }
    }
  }
  return [...rows.values()];
}

const quote = (text: string) => `'${text.replace(/'/g, "''")}'`;
const textArray = (items: string[]) => (items.length ? `array[${items.map(quote).join(", ")}]` : "'{}'");

/** The lines of SQL that fill the two tables, between the markers of the migration. */
export function rulesSql(pokedex: readonly PokemonEntry[]): string {
  const forms = formRows(pokedex);
  const evolutions = evolutionRows(pokedex);
  const chunks = <T,>(items: T[], size: number) => Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, index * size + size));
  const lines: string[] = [`-- ${forms.length} Pokémon, ${evolutions.length} évolutions.`];
  for (const chunk of chunks(forms, 200)) {
    lines.push("insert into public.pokemon_forms (form_id, base_hp) values");
    lines.push(`${chunk.map(([id, hp]) => `(${quote(id)}, ${hp})`).join(",\n")};`);
  }
  for (const chunk of chunks(evolutions, 200)) {
    lines.push("insert into public.allowed_evolutions (from_form, to_form, level, items, condition) values");
    lines.push(`${chunk.map((row) => `(${quote(row.from)}, ${quote(row.to)}, ${row.level ?? "null"}, ${textArray(row.items)}, ${row.condition === null ? "null" : quote(row.condition)})`).join(",\n")};`);
  }
  return lines.join("\n");
}

export const RULES_START = "-- <données générées>";
export const RULES_END = "-- </données générées>";

/** The migration with the block between two markers replaced. */
export function withBlock(migration: string, sql: string, startMarker: string, endMarker: string): string {
  const start = migration.indexOf(startMarker);
  const end = migration.indexOf(endMarker);
  if (start < 0 || end < start) throw new Error("Marqueurs des données générées introuvables.");
  const newline = migration.includes("\r\n") ? "\r\n" : "\n";
  return `${migration.slice(0, start + startMarker.length)}${newline}${sql.replace(/\n/g, newline)}${newline}${migration.slice(end)}`;
}

/** The migration with its generated block replaced. */
export function withRules(migration: string, sql: string): string {
  return withBlock(migration, sql, RULES_START, RULES_END);
}

/** The pairs of forms a block of generated SQL lets evolve: "U4→U5". */
export function writtenEvolutions(sql: string): Set<string> {
  const pairs = new Set<string>();
  for (const part of sql.split("insert into public.allowed_evolutions").slice(1)) {
    const values = part.split(";")[0];
    for (const found of values.matchAll(/^\('((?:[^']|'')*)', '((?:[^']|'')*)', /gm)) pairs.add(`${found[1]}→${found[2]}`);
  }
  return pairs;
}

export const ADDED_EVOLUTIONS_START = "-- <évolutions ajoutées>";
export const ADDED_EVOLUTIONS_END = "-- </évolutions ajoutées>";

/**
 * The lines of SQL that add to `public.allowed_evolutions` the evolutions the Pokédex gives and an applied migration
 * lacks (migration 0011: those that `stagesFinder` found once it knew the forms of Sinnoh, the species that split into
 * several forms, and the evolutions and pre-evolutions Uneon added).
 */
export function addedEvolutionsSql(rows: readonly EvolutionRow[]): string {
  const chunks = Array.from({ length: Math.ceil(rows.length / 200) }, (_, index) => rows.slice(index * 200, index * 200 + 200));
  const lines = [`-- ${rows.length} évolutions de plus.`];
  for (const chunk of chunks) {
    lines.push("insert into public.allowed_evolutions (from_form, to_form, level, items, condition) values");
    lines.push(chunk.map((row) => `(${quote(row.from)}, ${quote(row.to)}, ${row.level ?? "null"}, ${textArray(row.items)}, ${row.condition === null ? "null" : quote(row.condition)})`).join(",\n"));
    lines.push("on conflict (from_form, to_form) do update set level = excluded.level, items = excluded.items, condition = excluded.condition;");
  }
  return lines.join("\n");
}

/** The migration with its block of added evolutions replaced. */
export function withAddedEvolutions(migration: string, sql: string): string {
  return withBlock(migration, sql, ADDED_EVOLUTIONS_START, ADDED_EVOLUTIONS_END);
}

/** The block of SQL between two markers of a migration, without them. */
export function generatedBlock(migration: string, startMarker = RULES_START, endMarker = RULES_END): string {
  const start = migration.indexOf(startMarker);
  const end = migration.indexOf(endMarker);
  if (start < 0 || end < start) throw new Error("Marqueurs des données générées introuvables.");
  return migration.slice(start + startMarker.length, end).replace(/\r\n/g, "\n").trim();
}
