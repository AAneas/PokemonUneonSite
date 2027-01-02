import type { EncounterPlace, Scenario } from "../types";
import { hourForm } from "./dayForms";
import { seasonalForm } from "./seasonForms";

/**
 * The encounters of the zones (src/data/encounters.json, read from the tab of each zone of the workbook by
 * scripts/import_rencontres.py), as the database draws them (migration 0011, slice 1; with the phase of the game since
 * the 0015, the zones up to V4 since the 0016, and the scenario since the 0017; the SQL is written by src/data/encounterSql.ts). The local mode of the site reads the same file, at first need.
 */

export type { EncounterPlace };
export type EncounterPeriod = "jour" | "nuit";
export type EncounterSeason = "printemps-ete" | "automne-hiver";
/** Before or after the end of the game: the flag « Partie terminée » of the table (discovery « apres-jeu »). */
export type EncounterPhase = "avant" | "apres";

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
  /** null: whatever the scenario of the table. */
  scenario: Scenario | null;
  place: EncounterPlace;
  /** null: day and night alike. */
  period: EncounterPeriod | null;
  /** null: before and after the end of the game alike. */
  phase: EncounterPhase | null;
  /** null: every season alike. */
  season: EncounterSeason | null;
  label: string;
  /** The die of the block: its last range. */
  sides: number;
  slots: EncounterSlot[];
}

export interface EncounterZone {
  name: string;
  blocks: EncounterBlock[];
}

export type EncounterData = Record<string, EncounterZone>;

/** A zone encounters can start in, its places, and the scenarios it is met in (null: every one). */
export interface ZoneOfEncounters {
  id: string;
  name: string;
  places: readonly EncounterPlace[];
  scenarios: readonly Scenario[] | null;
}

/** The zones of src/data/encounters.json and their places, as `encounterZones` gives them (a test checks it). */
export const ENCOUNTER_ZONES: readonly ZoneOfEncounters[] = [
  { id: "V1", name: "Bourg Saint Fines-Herbes", places: ["herbes", "visible", "eau"], scenarios: null },
  { id: "R1", name: "Plaine Conscience", places: ["herbes", "visible", "eau"], scenarios: null },
  { id: "V2", name: "Coin Plante-au-feu", places: ["herbes", "visible", "eau"], scenarios: null },
  { id: "R2", name: "Forêt Alizé", places: ["herbes", "visible", "eau"], scenarios: null },
  { id: "V3", name: "Regroupement Chantier", places: ["herbes", "visible", "eau"], scenarios: null },
  { id: "R3", name: "Mine de rien", places: ["herbes", "visible"], scenarios: null },
  { id: "V4", name: "Métropole Igone", places: ["herbes", "visible", "eau"], scenarios: null },
  { id: "V8", name: "Cité Les Viseurs", places: ["herbes", "visible", "eau"], scenarios: ["campagne", "prologue1"] },
  { id: "V9", name: "Commune Hiver", places: ["herbes"], scenarios: ["prologue2"] },
];

/** The Paradox Pokémon, by their national number (as scripts/import_rencontres.py). */
const isParadox = (national: number) => (national >= 984 && national <= 995) || [1005, 1006, 1009, 1010, 1020, 1021, 1022, 1023].includes(national);
/** Impossible to catch before the last upgrade of the Capstick. */
export const isRestricted = (legendary: boolean, national: number | undefined): boolean => legendary || (national !== undefined && isParadox(national));

/** What the site calls the places of a zone. */
export const PLACE_LABELS: Record<EncounterPlace, string> = { herbes: "Hautes herbes", visible: "Pokémon visibles", eau: "Dans l'eau" };

/** The zones a game master can start an encounter in, and their places. */
export function encounterZones(data: EncounterData): ZoneOfEncounters[] {
  return Object.entries(data).map(([id, zone]) => ({
    id, name: zone.name, places: [...new Set(zone.blocks.map((block) => block.place))],
    scenarios: zone.blocks.every((block) => block.scenario) ? [...new Set(zone.blocks.map((block) => block.scenario!))] : null,
  }));
}

/** The zones a table of this scenario can start an encounter in. */
export function zonesOfScenario(scenario: Scenario): ZoneOfEncounters[] {
  return ENCOUNTER_ZONES.filter((zone) => !zone.scenarios || zone.scenarios.includes(scenario));
}

/** The zone offered first: the one the table is in, when wild Pokémon are met there; else the one its scenario begins in. */
export function firstZone(scenario: Scenario, tableZone?: string): ZoneOfEncounters | undefined {
  const zones = zonesOfScenario(scenario);
  return zones.find((one) => one.id === tableZone) ?? (scenario === "campagne" ? undefined : zones.find((one) => one.scenarios)) ?? zones[0];
}

/** The die of a block, without the bonus range of the Capstick. */
export function blockDie(block: EncounterBlock): number {
  return Math.max(0, ...block.slots.map((slot) => slot.max));
}

/**
 * What the Capstick adds to the die, in per cent, by its level (its upgrades, 0 to 4), accepted on 29/12/2026: it ends on the « d150
 * au lieu de d120 » of the last upgrade (DOCUMENT_CODAGE.md, slice 13). As `public.capstick_share`.
 */
export const CAPSTICK_SHARES: readonly number[] = [5, 10, 15, 20, 25];

/**
 * The bonus range the die gains when a type is sought with the Capstick: it depends on the level of the Capstick, not on
 * the zone (demand of 29/12/2026, migration 0017); 0 when no Pokémon of the block has the type.
 */
export function capstickRange(block: EncounterBlock, type: string | null, level = 0): number {
  if (!type || !block.slots.some((slot) => slot.types.includes(type))) return 0;
  const share = CAPSTICK_SHARES[Math.max(0, Math.min(CAPSTICK_SHARES.length - 1, Math.floor(level)))];
  return Math.max(1, Math.round((blockDie(block) * share) / 100));
}

/** What the title Pokéfan adds to the die of the tall grass: a sixth of it, as « d140 au lieu de d120 » for Pokémon Ranger. */
export const FAN_TITLE = "Pokéfan";
const FAN_SHARE = 6;

/** One Pokémon, whatever its sex, the hour and the season: Évoli de jour and Évoli de nuit are the same (as `public.form_kind`). */
const kindOf = (formId: string) => hourForm(seasonalForm(formId), null, "jour").replace(/[mf]$/, "");

/**
 * The rare Pokémon of a block of a zone, for the title Pokéfan (as `public.rare_forms`; rule of 02/01/2027): the quarter of its evolved
 * Pokémon with the smallest shares of the die (one at least, with those that have the same share as the last of them), and those met in no
 * other zone. `evolved`: the Pokémon that another one evolves into (`evolvedForms`).
 */
export function rareForms(data: EncounterData, zoneId: string, block: EncounterBlock, evolved: ReadonlySet<string>): Set<string> {
  const shares = new Map<string, number>();
  for (const slot of block.slots) shares.set(slot.pokemonId, (shares.get(slot.pokemonId) ?? 0) + slot.max - slot.min + 1);
  const grown = [...shares].filter(([id]) => evolved.has(id)).map(([, share]) => share).sort((a, b) => a - b);
  const most = grown[Math.max(1, Math.floor(grown.length / 4)) - 1] ?? 0;
  const elsewhere = new Set(Object.entries(data).flatMap(([id, zone]) => (id === zoneId ? [] : zone.blocks.flatMap((other) => other.slots.map((slot) => kindOf(slot.pokemonId))))));
  return new Set([...shares].filter(([id, share]) => (evolved.has(id) && share <= most) || !elsewhere.has(kindOf(id))).map(([id]) => id));
}

/** The bonus range of the title Pokéfan: for the tall grass only; 0 when the block has none of the rare Pokémon. */
export function fanRange(block: EncounterBlock, rare: ReadonlySet<string>): number {
  return block.place === "herbes" && block.slots.some((slot) => rare.has(slot.pokemonId)) ? Math.max(1, Math.round(blockDie(block) / FAN_SHARE)) : 0;
}

export interface EncounterDraw {
  slot: EncounterSlot;
  roll: number;
  /** The faces of the die thrown, the bonus range included. */
  faces: number;
  /** The roll fell in a bonus range: the Pokémon has the type sought, or is a rare one of the title Pokéfan. */
  bonus: boolean;
}

/**
 * Draws a Pokémon of a block, as `public.draw_pokemon`: a roll in the bonus range of the Capstick gives one of the
 * type sought, one in that of the title Pokéfan one of the rare ones (`rare`: `rareForms` for who has the title, else none), each with its
 * usual share. null: the block has no Pokémon for the roll.
 */
export function drawEncounterSlot(block: EncounterBlock, type: string | null = null, level = 0, random: () => number = Math.random, rare: ReadonlySet<string> = new Set()): EncounterDraw | null {
  const die = blockDie(block);
  const sides = die + capstickRange(block, type, level);
  const faces = sides + fanRange(block, rare);
  const roll = Math.min(faces, Math.floor(random() * faces) + 1);
  if (roll <= die) {
    const slot = block.slots.find((item) => roll >= item.min && roll <= item.max);
    return slot ? { slot, roll, faces, bonus: false } : null;
  }
  const sought = block.slots.filter((slot) => (roll <= sides ? type !== null && slot.types.includes(type) : rare.has(slot.pokemonId)));
  let left = random() * sought.reduce((sum, slot) => sum + slot.max - slot.min + 1, 0);
  const slot = sought.find((one) => (left -= one.max - one.min + 1) < 0) ?? sought.at(-1)!;
  return { slot, roll, faces, bonus: true };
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
 * The block of a zone for a place, a moment, a season, the phase of the game (`ended`: the table has the flag « Partie
 * terminée ») and the scenario of the table: each counts only when the block depends on it (as `public.start_encounter`). null: nothing is
 * met there then.
 */
export function encounterBlock(zone: EncounterZone, place: EncounterPlace, period: EncounterPeriod | null, season: EncounterSeason,
  ended = false, scenario: Scenario = "campagne"): EncounterBlock | null {
  const phase: EncounterPhase = ended ? "apres" : "avant";
  const fitting = zone.blocks.filter((block) => block.place === place && ((block.scenario ?? null) === null || block.scenario === scenario)
    && (block.period === null || block.period === period)
    && ((block.phase ?? null) === null || block.phase === phase) && (block.season === null || block.season === season));
  const precise = (value: unknown) => Number(value !== null && value !== undefined);
  fitting.sort((a, b) => precise(b.scenario) - precise(a.scenario) || precise(b.period) - precise(a.period) || precise(b.phase) - precise(a.phase) || precise(b.season) - precise(a.season));
  return fitting[0] ?? null;
}
