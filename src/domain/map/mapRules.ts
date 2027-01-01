/**
 * What the base and the site both say of the map of a zone (migration 0028), apart from its drawing and its ways (zoneMap.ts): the
 * adapters read this on the first page, which the rest would weigh down.
 */
import type { MapMove, MapWeather } from "../../types";

/** The weathers of a zone (DOCUMENT_CODAGE.md, §8), and how the site shows them; none: « Aucune ». */
export const MAP_WEATHERS: readonly MapWeather[] = ["Zénith", "Pluie", "Grêle", "Tempête de sable"];
export const WEATHER_EMOJIS: Readonly<Record<MapWeather, string>> = { Zénith: "☀️", Pluie: "🌧️", Grêle: "🌨️", "Tempête de sable": "🌪️" };

/** The farthest spot the base keeps, and the heaviest map, in bytes. */
export const LAST_SPOT = 199;
export const MAP_WEIGHT_MAX = 65_536;

/** What the base answers, and the adapter of the browser with it. */
export const MAP_CHANGED = "Cette carte a été modifiée entre-temps.";
export const MAP_TOO_HEAVY = "Cette carte est trop lourde.";
export const MOVED_ZONE = "La table a changé de zone.";
export const NOT_YOUR_CHARACTER = "Un joueur ne déplace que son personnage.";
export const BAD_MOVE = "Déplacement illisible.";
/** What the site answers while the base does not have the maps yet. */
export const MAP_MISSING = "La base n'est pas encore à jour : la carte de zone attend la migration 0028.";

const isPlace = (value: unknown) => typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= LAST_SPOT;
/** A spot the base keeps. */
export const isSpot = ({ x, y }: Omit<MapMove, "characterId">): boolean => isPlace(x) && isPlace(y);
