import { withBlock } from "./baseRules";
import type { EncounterData } from "./encounterRules";

/**
 * The encounters of the zones written into the migration that is not applied yet (0011 at first, then 0015 with the
 * phase of the game, 0016, and 0017 now, with the scenario), between « -- <rencontres> » and « -- </rencontres> » (npm run rules:sql, through
 * src/data/encounterRules.test.ts). Never imported by the site.
 */

export const ENCOUNTERS_START = "-- <rencontres>";
export const ENCOUNTERS_END = "-- </rencontres>";

const quote = (text: string) => `'${text.replace(/'/g, "''")}'`;
const textArray = (items: readonly string[]) => (items.length ? `array[${items.map(quote).join(", ")}]` : "'{}'");

/** The lines of SQL that fill `public.encounter_slots`. */
export function encounterSlotsSql(data: EncounterData): string {
  const rows = Object.entries(data).flatMap(([zone, value]) => value.blocks.flatMap((block) => block.slots.map((slot) =>
    `(${quote(zone)}, ${quote(block.scenario ?? "")}, ${quote(block.place)}, ${quote(block.period ?? "")}, ${quote(block.phase ?? "")}, ${quote(block.season ?? "")}, ${block.sides}, `
    + `${slot.min}, ${slot.max}, ${quote(slot.pokemonId)}, ${slot.level}, ${textArray(slot.types)}, ${slot.restricted}, `
    + `${slot.femaleRatio === null ? "null" : slot.femaleRatio})`)));
  return [
    `-- ${rows.length} rencontres (${Object.entries(data).map(([zone, value]) => `${value.name}, ${zone}`).join(" ; ")}).`,
    "delete from public.encounter_slots;",
    "insert into public.encounter_slots (zone, scenario, place, period, phase, season, sides, roll_min, roll_max, form_id, level, types, restricted, female_ratio) values",
    `${rows.join(",\n")};`,
  ].join("\n");
}

/** The migration with its block of encounters replaced. */
export function withEncounters(migration: string, sql: string): string {
  return withBlock(migration, sql, ENCOUNTERS_START, ENCOUNTERS_END);
}
