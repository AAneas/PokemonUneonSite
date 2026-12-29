import type { EncounterPlace } from "../types";

/**
 * The encounters of the zones (src/data/encounters.json, read from the tab of each zone of the workbook by
 * scripts/import_rencontres.py), as the database draws them (migration 0011, slice 1; with the phase of the game since
 * the 0015, and the zones up to V4 since the 0016; the SQL is written by src/data/encounterSql.ts). The local mode of the site reads the same file, at first need.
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
  place: EncounterPlace;
  /** null: day and night alike. */
  period: EncounterPeriod | null;
  /** null: before and after the end of the game alike. */
  phase: EncounterPhase | null;
  /** null: every season alike. */
  season: EncounterSeason | null;
  label: string;
  /** The die of the block: the last range, and the bonus range of the Capstick of the zone. */
  sides: number;
  slots: EncounterSlot[];
}

export interface EncounterZone {
  name: string;
  /** The range the die gains with the Capstick, as the tab of the zone gives it; 0: a quarter of the die (`capstickRange`). */
  capstickBonus: number;
  blocks: EncounterBlock[];
}

export type EncounterData = Record<string, EncounterZone>;

/** The zones of src/data/encounters.json and their places, as `encounterZones` gives them (a test checks it). */
export const ENCOUNTER_ZONES: ReadonlyArray<{ id: string; name: string; places: readonly EncounterPlace[] }> = [
  { id: "V1", name: "Bourg Saint Fines-Herbes", places: ["herbes", "visible", "eau"] },
  { id: "R1", name: "Plaine Conscience", places: ["herbes", "visible", "eau"] },
  { id: "V2", name: "Coin Plante-au-feu", places: ["herbes", "visible", "eau"] },
  { id: "R2", name: "Forêt Alizé", places: ["herbes", "visible", "eau"] },
  { id: "V3", name: "Regroupement Chantier", places: ["herbes", "visible", "eau"] },
  { id: "R3", name: "Mine de rien", places: ["herbes", "visible"] },
  { id: "V4", name: "Métropole Igone", places: ["herbes", "visible", "eau"] },
];

/** What the site calls the places of a zone. */
export const PLACE_LABELS: Record<EncounterPlace, string> = { herbes: "Hautes herbes", visible: "Pokémon visibles", eau: "Dans l'eau" };

/** The zones a game master can start an encounter in, and their places. */
export function encounterZones(data: EncounterData): Array<{ id: string; name: string; places: EncounterPlace[] }> {
  return Object.entries(data).map(([id, zone]) => ({
    id, name: zone.name, places: [...new Set(zone.blocks.map((block) => block.place))],
  }));
}

/** The die of a block without the bonus range of the Capstick: its last range. */
export function blockDie(block: EncounterBlock): number {
  return Math.max(0, ...block.slots.map((slot) => slot.max));
}

/**
 * The bonus range the die gains when a type is sought with the Capstick (demand of 29/12/2026, migration 0016): that of
 * the zone in the workbook, else a quarter of the die (« d150 au lieu de d120 »); 0 when no Pokémon of the block has it.
 */
export function capstickRange(block: EncounterBlock, type: string | null): number {
  if (!type || !block.slots.some((slot) => slot.types.includes(type))) return 0;
  const die = blockDie(block);
  return block.sides > die ? block.sides - die : Math.round(die / 4);
}

export interface EncounterDraw {
  slot: EncounterSlot;
  roll: number;
  /** The faces of the die thrown, the bonus range included. */
  faces: number;
  /** The roll fell in the bonus range: the Pokémon has the type sought. */
  bonus: boolean;
}

/**
 * Draws a Pokémon of a block, as `public.start_encounter`: a roll in the bonus range of the Capstick gives one of the
 * type sought, each with its usual share. null: the block has no Pokémon for the roll.
 */
export function drawEncounterSlot(block: EncounterBlock, type: string | null = null, random: () => number = Math.random): EncounterDraw | null {
  const die = blockDie(block);
  const faces = die + capstickRange(block, type);
  const roll = Math.min(faces, Math.floor(random() * faces) + 1);
  if (roll <= die) {
    const slot = block.slots.find((item) => roll >= item.min && roll <= item.max);
    return slot ? { slot, roll, faces, bonus: false } : null;
  }
  const sought = block.slots.filter((slot) => type !== null && slot.types.includes(type));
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
 * The block of a zone for a place, a moment, a season and the phase of the game (`ended`: the table has the flag
 * « Partie terminée »): each counts only when the block depends on it (as `public.start_encounter`). null: nothing is
 * met there then.
 */
export function encounterBlock(zone: EncounterZone, place: EncounterPlace, period: EncounterPeriod | null, season: EncounterSeason,
  ended = false): EncounterBlock | null {
  const phase: EncounterPhase = ended ? "apres" : "avant";
  const fitting = zone.blocks.filter((block) => block.place === place && (block.period === null || block.period === period)
    && ((block.phase ?? null) === null || block.phase === phase) && (block.season === null || block.season === season));
  const precise = (value: unknown) => Number(value !== null && value !== undefined);
  fitting.sort((a, b) => precise(b.period) - precise(a.period) || precise(b.phase) - precise(a.phase) || precise(b.season) - precise(a.season));
  return fitting[0] ?? null;
}
