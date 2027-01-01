import data from "./zones.json";
import type { Scenario } from "../types";

/** The zones of the journey, in its order (src/data/zones.json). The base knows the same ones (`tables_zone_check`, migration 0021). */
export const ZONES: ReadonlyArray<{ id: string; name: string; emoji: string; kind: string }> = data;

/** « 🌲 Forêt Alizé », as the workbook names a zone. */
export function zoneLabel(id: string): string {
  const zone = ZONES.find((one) => one.id === id);
  return zone ? `${zone.emoji} ${zone.name}` : id;
}

/** On a Route, the tall grass has an encounter that nobody escapes, and bars the way between its exits. As `search_grass` (0029). */
export const isRoute = (id: string): boolean => ZONES.find((one) => one.id === id)?.kind === "route";

/** « Forêt Alizé », in a sentence. */
export function zoneName(id: string): string {
  return ZONES.find((one) => one.id === id)?.name ?? id;
}

/** The merchants of the workbook: their picture, and their full name (« Boutique » is that of the Centre Pokémon of the zone). */
const SHOPS: Readonly<Record<string, { emoji: string; name: string }>> = {
  Marché: { emoji: "🏪", name: "Marché" },
  Boutique: { emoji: "🏪", name: "Boutique du Centre Pokémon" },
  Musée: { emoji: "🏛️", name: "Musée" },
};

/** « 🏪 Boutique du Centre Pokémon ». */
export function shopLabel(shop: string): string {
  return `${SHOPS[shop]?.emoji ?? "🏪"} ${shopName(shop)}`;
}

/** « Boutique du Centre Pokémon », in a sentence. */
export function shopName(shop: string): string {
  return SHOPS[shop]?.name ?? shop;
}

/** The zones that have a Centre Pokémon, by the « places » of src/data/shops.json. As `has_center` (0024). */
export const CENTER_ZONES: readonly string[] = ["V1", "V3", "V4", "V8"];

/** Where a table is until a game master says otherwise: the zone its scenario begins in. As `start_zone` (0021). */
export function startZone(scenario: Scenario | undefined): string {
  return scenario === "prologue2" ? "V9" : scenario === "prologue1" ? "V8" : "V1";
}
