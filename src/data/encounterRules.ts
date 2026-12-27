import type { EncounterPlace } from "../types";

/**
 * The encounters of the zones (src/data/encounters.json, read from the tab of each zone of the workbook by
 * scripts/import_rencontres.py), as the database draws them (migration 0011, slice 1; the SQL is written by
 * src/data/encounterSql.ts). The local mode of the site reads the same file, at first need.
 */

export type { EncounterPlace };
export type EncounterPeriod = "jour" | "nuit";
export type EncounterSeason = "printemps-ete" | "automne-hiver";

export interface EncounterSlot {
  /** The range of the die of the block that gives this Pokémon. */
  min: number;
  max: number;
  pokemonId: string;
  level: number;
  types: string[];
  /** Legendary, Mythical or Paradox Pokémon: impossible to catch before the last upgrade of the Capstick. */
  restricted: boolean;
  /** The share of females, 0 to 1; null: genderless. */
  femaleRatio: number | null;
}

export interface EncounterBlock {
  place: EncounterPlace;
  /** null: day and night alike. */
  period: EncounterPeriod | null;
  /** null: every season alike. */
  season: EncounterSeason | null;
  label: string;
  /** The die of the block: the last range, and the bonus range of the Capstick of the zone. */
  sides: number;
  slots: EncounterSlot[];
}

export interface EncounterZone {
  name: string;
  /** The range the die gains with the Capstick (not used yet: 0 at Bourg Saint Fines-Herbes). */
  capstickBonus: number;
  blocks: EncounterBlock[];
}

export type EncounterData = Record<string, EncounterZone>;

/** The zones of src/data/encounters.json and their places, as `encounterZones` gives them (a test checks it). */
export const ENCOUNTER_ZONES: ReadonlyArray<{ id: string; name: string; places: readonly EncounterPlace[] }> = [
  { id: "V1", name: "Bourg Saint Fines-Herbes", places: ["herbes", "visible", "eau"] },
];

/** What the site calls the places of a zone. */
export const PLACE_LABELS: Record<EncounterPlace, string> = { herbes: "Hautes herbes", visible: "Pokémon visibles", eau: "Dans l'eau" };

/** The zones a game master can start an encounter in, and their places. */
export function encounterZones(data: EncounterData): Array<{ id: string; name: string; places: EncounterPlace[] }> {
  return Object.entries(data).map(([id, zone]) => ({
    id, name: zone.name, places: [...new Set(zone.blocks.map((block) => block.place))],
  }));
}

/** The encounters of the zones, loaded at first need (never with the first page). */
export async function loadEncounters(): Promise<EncounterData> {
  return (await import("./encounters.json")).default as unknown as EncounterData;
}

/** The season of France the encounters follow: spring and summer from 20 March to 21 September. */
export function currentSeason(now = new Date()): EncounterSeason {
  const day = (now.getMonth() + 1) * 100 + now.getDate();
  return day >= 320 && day <= 921 ? "printemps-ete" : "automne-hiver";
}

/**
 * The block of a zone for a place, a moment and a season: the moment and the season count only when the block depends
 * on them (as `public.start_encounter`). null: nothing is met there then.
 */
export function encounterBlock(zone: EncounterZone, place: EncounterPlace, period: EncounterPeriod | null, season: EncounterSeason): EncounterBlock | null {
  const fitting = zone.blocks.filter((block) => block.place === place
    && (block.period === null || block.period === period) && (block.season === null || block.season === season));
  fitting.sort((a, b) => Number(b.period !== null) - Number(a.period !== null) || Number(b.season !== null) - Number(a.season !== null));
  return fitting[0] ?? null;
}
