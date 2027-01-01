import type { MapSpot } from "../../types";
import { inside, MAP_MAX, MAP_MIN, PLACES_MAX, readZoneMap, type MapPlace, type ZoneMap } from "./zoneMap";

/**
 * What the editor of the maps does (src/map/MapEditor.tsx): each change gives another map, the one before stays as it was, for who
 * takes it back. A change that changes nothing gives the same map.
 */

/** Every spot between two others: the pointer goes faster than a tile at a time. */
export function lineBetween(from: MapSpot, to: MapSpot): MapSpot[] {
  const steps = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y));
  return Array.from({ length: steps + 1 }, (_, step) => {
    const part = steps === 0 ? 0 : step / steps;
    return { x: Math.round(from.x + (to.x - from.x) * part), y: Math.round(from.y + (to.y - from.y) * part) };
  });
}

/** Every spot of the rectangle that has these two corners. */
export function rectangleOf(a: MapSpot, b: MapSpot): MapSpot[] {
  const [left, top] = [Math.min(a.x, b.x), Math.min(a.y, b.y)];
  const [width, height] = [Math.abs(a.x - b.x) + 1, Math.abs(a.y - b.y) + 1];
  return Array.from({ length: width * height }, (_, index) => ({ x: left + (index % width), y: top + Math.floor(index / width) }));
}

/** The spots around one that have the same tile as it, side by side. */
export function sameTiles(map: ZoneMap, from: MapSpot): MapSpot[] {
  if (!inside(map, from)) return [];
  const char = map.rows[from.y][from.x];
  const seen = new Set([from.y * map.width + from.x]);
  const found = [from];
  for (let at = 0; at < found.length; at += 1) {
    const { x, y } = found[at];
    for (const next of [{ x, y: y - 1 }, { x: x - 1, y }, { x: x + 1, y }, { x, y: y + 1 }]) {
      const index = next.y * map.width + next.x;
      if (!inside(map, next) || seen.has(index) || map.rows[next.y][next.x] !== char) continue;
      seen.add(index);
      found.push(next);
    }
  }
  return found;
}

/** The same map with this tile at each of these spots. */
export function paintSpots(map: ZoneMap, spots: readonly MapSpot[], char: string): ZoneMap {
  const rows = map.rows.map((row) => Array.from(row));
  let changed = false;
  for (const spot of spots) {
    if (!inside(map, spot) || rows[spot.y][spot.x] === char) continue;
    rows[spot.y][spot.x] = char;
    changed = true;
  }
  return changed ? { ...map, rows: rows.map((row) => row.join("")) } : map;
}

export type Side = "haut" | "bas" | "gauche" | "droite";

/**
 * One line of tiles more (`by` 1) or less (-1) on a side; a new one is like the last. What stands on the map keeps its place on the
 * ground; what was on the line taken away goes with it. The same map when it would be too small or too large.
 */
export function resizeMap(map: ZoneMap, side: Side, by: 1 | -1): ZoneMap {
  const across = side === "gauche" || side === "droite";
  const size = (across ? map.width : map.height) + by;
  if (size < MAP_MIN || size > MAP_MAX) return map;
  const first = side === "haut" || side === "gauche";
  const change = <T,>(line: T[]): T[] => (by === -1 ? (first ? line.slice(1) : line.slice(0, -1)) : first ? [line[0], ...line] : [...line, line[line.length - 1]]);
  const rows = across ? map.rows.map((row) => change(Array.from(row)).join("")) : change(map.rows);
  const shift = first ? by : 0;
  const moved = <T extends MapSpot>(one: T): T => ({ ...one, x: one.x + (across ? shift : 0), y: one.y + (across ? 0 : shift) });
  // A building that loses its first line is smaller, not gone.
  const cut = (place: MapPlace): MapPlace => ({ ...place, x: Math.max(0, place.x), y: Math.max(0, place.y), w: place.w + Math.min(0, place.x), h: place.h + Math.min(0, place.y) });
  return readZoneMap({
    rows,
    places: map.places.map((place) => cut(moved(place))),
    arrivals: Object.fromEntries(Object.entries(map.arrivals).map(([zone, spot]) => [zone, moved(spot)])),
  });
}

/** The same map with this place changed, moved within its borders; null: without it. */
export function changePlace(map: ZoneMap, index: number, changes: Partial<MapPlace> | null): ZoneMap {
  if (!map.places[index]) return map;
  if (changes === null) return { ...map, places: map.places.filter((_, at) => at !== index) };
  const place = { ...map.places[index], ...changes };
  place.w = Math.max(1, Math.min(map.width, place.w));
  place.h = Math.max(1, Math.min(map.height, place.h));
  place.x = Math.max(0, Math.min(map.width - place.w, place.x));
  place.y = Math.max(0, Math.min(map.height - place.h, place.y));
  return { ...map, places: map.places.map((one, at) => (at === index ? place : one)) };
}

/** The same map with one more place, the last of the list; the same one when there is no more room for it. */
export function addPlace(map: ZoneMap, place: MapPlace): ZoneMap {
  return map.places.length >= PLACES_MAX ? map : changePlace({ ...map, places: [...map.places, place] }, map.places.length, {});
}

/** Two maps say the same: what was read again, or done then undone. */
export function sameMap(a: ZoneMap, b: ZoneMap): boolean {
  const sorted = ({ rows, places, arrivals }: ZoneMap) => JSON.stringify([
    rows,
    places.map((place) => Object.entries(place).filter(([, value]) => value !== undefined).sort(([one], [other]) => (one < other ? -1 : 1))),
    Object.entries(arrivals).map(([zone, { x, y }]) => [zone, x, y]).sort(),
  ]);
  return a === b || sorted(a) === sorted(b);
}
