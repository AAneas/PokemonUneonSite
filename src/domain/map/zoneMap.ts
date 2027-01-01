import { ZONES } from "../../data/zoneNames";
import type { Encounter, MapSpot } from "../../types";
import { GRASS, tileOfChar, type Tile, type TileId } from "./tiles";

/**
 * The map of a zone (V0, step 7; DOCUMENT_CODAGE.md, §8, §10 and S18): the ground, a tile by character of `rows`, and what stands on
 * it. The maps of the site are in src/data/maps.ts; a game master may keep another one for their table (migration 0028), which the
 * site checks each time it reads it: the base only keeps its size. The base knows nothing of the obstacles.
 */
export interface ZoneMap {
  width: number;
  height: number;
  rows: string[];
  places: MapPlace[];
  /** Where the characters come in, by the zone they come from; "": from anywhere else. */
  arrivals: Record<string, MapSpot>;
}

/** How a place is drawn; « rien »: its emoji alone, on the ground. */
export const PLACE_LOOKS = ["maison", "centre", "magasin", "batiment", "tente", "panneau", "rien"] as const;
export type PlaceLook = typeof PLACE_LOOKS[number];
export const LOOK_NAMES: Readonly<Record<PlaceLook, string>> = {
  maison: "Maison", centre: "Centre Pokémon", magasin: "Magasin", batiment: "Grand bâtiment", tente: "Tente", panneau: "Panneau", rien: "Emoji seul",
};

export interface MapPlace {
  /** Its top left corner, its width and its height, in tiles. */
  x: number;
  y: number;
  w: number;
  h: number;
  emoji: string;
  name: string;
  /** What is told to who clicks on it. */
  note?: string;
  look: PlaceLook;
  /** « rien » only: nobody walks there. What is drawn always stands in the way. */
  solid?: true;
  /** What a click opens (`openingOf`): « centre », « atelier », « magasin:Marché », « sortie:R1 ». */
  opens?: string;
}

export type Opening = { kind: "center" } | { kind: "workshop" } | { kind: "shop"; shop: string } | { kind: "exit"; zone: string };

/** The smallest and the largest map, in tiles; the most places on one, and the longest texts. */
export const MAP_MIN = 8;
export const MAP_MAX = 100;
export const PLACES_MAX = 80;
export const PLACE_NAME_MAX = 60;
export const PLACE_NOTE_MAX = 500;
/** An emoji made of several, as the families, holds up to a dozen characters. */
const EMOJI_MAX = 16;

const isZone = (id: string) => ZONES.some((zone) => zone.id === id);

/** What a click on a place opens; null: nothing, its name and its note only. */
export function openingOf({ opens }: Pick<MapPlace, "opens">): Opening | null {
  const [, kind, value = ""] = /^([a-z]+)(?::(.+))?$/.exec(opens ?? "") ?? [];
  if (kind === "centre" && !value) return { kind: "center" };
  if (kind === "atelier" && !value) return { kind: "workshop" };
  if (kind === "magasin" && value) return { kind: "shop", shop: value };
  if (kind === "sortie" && isZone(value)) return { kind: "exit", zone: value };
  return null;
}

// ——— Reading a map ——————————————————————————————————————————————————————————————————————————————————————————————————————

const isWhole = (value: unknown, min: number, max: number): value is number => typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
const line = (value: unknown, max: number) => Array.from(typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "").slice(0, max).join("");

function readPlace(raw: unknown, width: number, height: number): MapPlace | null {
  if (!raw || typeof raw !== "object") return null;
  const { x, y, w = 1, h = 1, emoji, name, note, look, solid, opens } = raw as Record<string, unknown>;
  if (!isWhole(x, 0, width - 1) || !isWhole(y, 0, height - 1) || !isWhole(w, 1, MAP_MAX) || !isWhole(h, 1, MAP_MAX)) return null;
  const place: MapPlace = {
    x, y, w: Math.min(w, width - x), h: Math.min(h, height - y),
    emoji: line(emoji, EMOJI_MAX) || "📍", name: line(name, PLACE_NAME_MAX) || "Lieu",
    look: PLACE_LOOKS.find((one) => one === look) ?? "rien",
  };
  const told = typeof note === "string" ? Array.from(note.replace(/\r\n?/g, "\n").trim()).slice(0, PLACE_NOTE_MAX).join("") : "";
  if (told) place.note = told;
  if (place.look === "rien" && solid === true) place.solid = true;
  const opening = typeof opens === "string" ? line(opens, 80) : "";
  if (openingOf({ opens: opening })) place.opens = opening;
  return place;
}

/** Throws when no map has these sides. */
export function checkSides(...sides: readonly number[]): void {
  if (!sides.every((side) => isWhole(side, MAP_MIN, MAP_MAX))) throw new Error(`Une carte a de ${MAP_MIN} à ${MAP_MAX} tuiles de côté.`);
}

/** A map read from the base or from a file, cleaned: an unknown tile becomes grass. Throws when it is no map at all. */
export function readZoneMap(raw: unknown): ZoneMap {
  const { rows, places, arrivals } = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (!Array.isArray(rows) || !rows.every((row) => typeof row === "string") || rows.length === 0) throw new Error("Ce n'est pas une carte de zone.");
  const width = (rows[0] as string).length;
  const height = rows.length;
  checkSides(width, height);
  const map: ZoneMap = {
    width, height,
    rows: (rows as string[]).map((row) => Array.from({ length: width }, (_, x) => (tileOfChar(row[x] ?? "") ?? GRASS).char).join("")),
    places: (Array.isArray(places) ? places : []).slice(0, PLACES_MAX).map((place) => readPlace(place, width, height)).filter((place) => place !== null),
    arrivals: {},
  };
  for (const [zone, spot] of Object.entries(arrivals && typeof arrivals === "object" ? arrivals as Record<string, unknown> : {})) {
    const { x, y } = (spot && typeof spot === "object" ? spot : {}) as Record<string, unknown>;
    if ((zone === "" || isZone(zone)) && isWhole(x, 0, width - 1) && isWhole(y, 0, height - 1)) map.arrivals[zone] = { x, y };
  }
  return map;
}

// ——— Where one may go ———————————————————————————————————————————————————————————————————————————————————————————————————

export const inside = (map: ZoneMap, { x, y }: MapSpot) => x >= 0 && y >= 0 && x < map.width && y < map.height;
export const sameSpot = (a: MapSpot, b: MapSpot) => a.x === b.x && a.y === b.y;
export const distance = (a: MapSpot, b: MapSpot) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/** The ground at a spot; outside the map: none. */
export function tileAt(map: ZoneMap, { x, y }: MapSpot): Tile | undefined {
  return inside(map, { x, y }) ? tileOfChar(map.rows[y][x]) : undefined;
}

/** What one goes to: a place, or a Pokémon in sight. */
export type Area = Pick<MapPlace, "x" | "y" | "w" | "h" | "look" | "solid">;

/** What is drawn stands in the way; an emoji alone only when the map says so. */
export const standsInTheWay = (place: Area) => place.look !== "rien" || place.solid === true;

/** The place at a spot, the last one drawn there. */
export function placeAt(map: ZoneMap, { x, y }: MapSpot): MapPlace | undefined {
  return map.places.filter((place) => x >= place.x && x < place.x + place.w && y >= place.y && y < place.y + place.h).at(-1);
}

/** 1 where nobody walks, by tile, line after line; kept for each map. */
const obstacles = new WeakMap<ZoneMap, Uint8Array>();
function obstaclesOf(map: ZoneMap): Uint8Array {
  const known = obstacles.get(map);
  if (known) return known;
  const grid = new Uint8Array(map.width * map.height);
  map.rows.forEach((row, y) => { for (let x = 0; x < map.width; x += 1) if (tileOfChar(row[x])?.solid) grid[y * map.width + x] = 1; });
  for (const place of map.places) {
    if (!standsInTheWay(place)) continue;
    for (let y = place.y; y < place.y + place.h; y += 1) for (let x = place.x; x < place.x + place.w; x += 1) grid[y * map.width + x] = 1;
  }
  obstacles.set(map, grid);
  return grid;
}

export const isFree = (map: ZoneMap, spot: MapSpot) => inside(map, spot) && obstaclesOf(map)[spot.y * map.width + spot.x] === 0;

const STEPS: readonly MapSpot[] = [{ x: 0, y: 1 }, { x: -1, y: 0 }, { x: 1, y: 0 }, { x: 0, y: -1 }];
const CORNERS: readonly MapSpot[] = [{ x: -1, y: -1 }, { x: 1, y: -1 }, { x: -1, y: 1 }, { x: 1, y: 1 }];

const spotOf = (map: ZoneMap, index: number): MapSpot => ({ x: index % map.width, y: Math.floor(index / map.width) });

/** Every spot reached on foot from `from`, nearest first, each with the one before it. `grid`: 1 where the walk does not go. */
function walk(map: ZoneMap, from: MapSpot, grid = obstaclesOf(map), steps = STEPS): { order: number[]; before: Int32Array } {
  const before = new Int32Array(map.width * map.height).fill(-1);
  const start = from.y * map.width + from.x;
  before[start] = start;
  const order = [start];
  for (let at = 0; at < order.length; at += 1) {
    const x = order[at] % map.width;
    const y = (order[at] - x) / map.width;
    for (const step of steps) {
      const next = { x: x + step.x, y: y + step.y };
      const index = next.y * map.width + next.x;
      if (!inside(map, next) || grid[index] || before[index] >= 0) continue;
      before[index] = order[at];
      order.push(index);
    }
  }
  return { order, before };
}

/**
 * The way from a spot to another, without the first one; empty when one is already there. Where nobody walks (a house, the water), as
 * near as one can.
 */
export function pathTo(map: ZoneMap, from: MapSpot, to: MapSpot): MapSpot[] {
  if (!inside(map, from) || !inside(map, to)) return [];
  const { order, before } = walk(map, from);
  let end = to.y * map.width + to.x;
  if (before[end] < 0) {
    // The nearest in a straight line, then on foot: `order` already goes from the nearest to the farthest.
    const far = (index: number) => { const spot = spotOf(map, index); return (spot.x - to.x) ** 2 + (spot.y - to.y) ** 2; };
    end = order.reduce((best, index) => (far(index) < far(best) ? index : best));
  }
  const path: MapSpot[] = [];
  for (let index = end; before[index] !== index; index = before[index]) path.unshift(spotOf(map, index));
  return path;
}

/** The free spot nearest to another, itself when it is free; outside the map, from its border. */
export function nearestFree(map: ZoneMap, spot: MapSpot): MapSpot {
  const near = { x: Math.max(0, Math.min(map.width - 1, spot.x)), y: Math.max(0, Math.min(map.height - 1, spot.y)) };
  if (isFree(map, near)) return near;
  const grid = obstaclesOf(map);
  let best: MapSpot | null = null;
  for (let index = 0; index < grid.length; index += 1) {
    const one = spotOf(map, index);
    if (grid[index] === 0 && (!best || distance(one, near) < distance(best, near))) best = one;
  }
  return best ?? near;
}

/** `count` free spots around another, the nearest on foot first: a group that stands together. Fewer when there is no more room. */
export function around(map: ZoneMap, center: MapSpot, count: number): MapSpot[] {
  return walk(map, nearestFree(map, center)).order.slice(0, count).map((index) => spotOf(map, index));
}

/** Where the characters come in from a zone. */
export function arrivalOf(map: ZoneMap, from: string | null | undefined): MapSpot {
  return nearestFree(map, map.arrivals[from ?? ""] ?? map.arrivals[""] ?? { x: Math.floor(map.width / 2), y: Math.floor(map.height / 2) });
}

/** In front of a place: the free spot under the middle of it, where its door is; for one that is walked on, its middle. */
export function doorOf(map: ZoneMap, place: Area): MapSpot {
  const middle = place.x + Math.floor((place.w - 1) / 2);
  return nearestFree(map, standsInTheWay(place) ? { x: middle, y: place.y + place.h } : { x: middle, y: place.y + Math.floor((place.h - 1) / 2) });
}

/** How far a spot is from a place, in steps; 0: in it. */
const gap = ({ x, y, w, h }: Area, spot: MapSpot) => Math.max(x - spot.x, 0, spot.x - x - w + 1) + Math.max(y - spot.y, 0, spot.y - y - h + 1);

/**
 * Where a character goes from `from` when its user clicks a place (demand of 01/01/2027): to the door of a building; else to the spot of the
 * place that it reaches first, or beside it when nobody walks there.
 */
export function entranceOf(map: ZoneMap, place: Area, from: MapSpot): MapSpot {
  if (place.look === "rien" || place.look === "panneau") {
    const { order } = walk(map, from);
    for (const near of standsInTheWay(place) ? [1] : [0, 1]) {
      const index = order.find((one) => gap(place, spotOf(map, one)) <= near);
      if (index !== undefined) return spotOf(map, index);
    }
  }
  return doorOf(map, place);
}

/**
 * The ways out of a map between which one walks without any tall grass, two by two: on a Route, there should be none (demand of
 * 01/01/2027). `corners`: even by steps in diagonal.
 */
export function grasslessWays(map: ZoneMap, corners = false): Array<[zone: string, other: string]> {
  const closed = obstaclesOf(map).slice();
  map.rows.forEach((row, y) => { for (let x = 0; x < map.width; x += 1) if (tileOfChar(row[x])?.id === "hautes") closed[y * map.width + x] = 1; });
  const exits = map.places.flatMap((place) => { const opening = openingOf(place); return opening?.kind === "exit" ? [{ place, zone: opening.zone }] : []; });
  const ways = new Map<string, [string, string]>();
  for (const { zone } of exits) {
    const { order } = walk(map, arrivalOf(map, zone), closed, corners ? [...STEPS, ...CORNERS] : STEPS);
    for (const { place, zone: other } of exits) {
      if (other === zone || ways.has(`${other} ${zone}`)) continue;
      if (order.some((index) => gap(place, spotOf(map, index)) <= (standsInTheWay(place) ? 1 : 0))) ways.set(`${zone} ${other}`, [zone, other]);
    }
  }
  return [...ways.values()];
}

// ——— Who stands where ———————————————————————————————————————————————————————————————————————————————————————————————————

/** A number drawn from a text, always the same for the same one. */
function hash(text: string): number {
  let value = 0x811c9dc5;
  for (let at = 0; at < text.length; at += 1) value = Math.imul(value ^ text.charCodeAt(at), 0x01000193);
  return value >>> 0;
}

/**
 * Where each character of `ids` stands: where `placed` says, as long as it is on the map (a game master puts someone on the water, or
 * on a roof); else where the table came in, one beside the other. The same for everyone: nothing is written until somebody moves.
 */
export function standing(map: ZoneMap, ids: readonly string[], placed: ReadonlyMap<string, MapSpot>, from: string | null | undefined): Map<string, MapSpot> {
  const coming = [...ids].sort();
  const spots = around(map, arrivalOf(map, from), coming.length);
  return new Map(coming.map((id, index) => {
    const spot = placed.get(id);
    return [id, spot && inside(map, spot) ? spot : spots[index % spots.length]];
  }));
}

/** Not in the way of who walks there: neither a road, nor a bridge, nor the floor of a house. */
const WILD_GROUND: ReadonlySet<TileId | undefined> = new Set<TileId>(["herbe", "fleurs", "sable", "meuble", "terrier", "grotte", "neige", "glace", "boue", "pelouse"]);
/** The fewest spots to choose one among, and how far from where one comes in, in steps. */
const ROOM = 12;
const APART = 4;

/** Where a wild Pokémon may stand out of the tall grass: where one walks from where a table comes in, rather away from it, from the places and from the roads. */
function openGround(map: ZoneMap): MapSpot[] {
  const open = around(map, arrivalOf(map, null), map.width * map.height).filter((spot) => tileAt(map, spot)?.id !== "hautes" && !placeAt(map, spot));
  const arrivals = Object.values(map.arrivals);
  const quiet = open.filter((spot) => map.places.every((place) => gap(place, spot) > 1) && arrivals.every((one) => distance(one, spot) >= APART));
  return [quiet.filter((spot) => WILD_GROUND.has(tileAt(map, spot)?.id)), quiet].find((spots) => spots.length >= ROOM) ?? open;
}

/** Where the Pokémon in sight stand, by their identifiers: always the same place for everyone, one place each. */
export function visibleSpots(map: ZoneMap, ids: readonly string[]): Map<string, MapSpot> {
  const spots = openGround(map);
  const taken = new Set<number>();
  return new Map(ids.slice(0, spots.length).map((id) => {
    let at = hash(id) % spots.length;
    while (taken.has(at)) at = (at + 1) % spots.length;
    taken.add(at);
    return [id, spots[at]];
  }));
}

/**
 * Where the wild Pokémon of an encounter stands. In the tall grass, beside who met it (decision of 30/12/2026); else anywhere on the
 * map, always the same place for everyone: in the water near a bank, or on open ground. Null when it is met in another zone. One that was
 * in sight stays where it was (`visibleSpots`).
 */
export function encounterSpot(map: ZoneMap, zone: string, encounter: Pick<Encounter, "id" | "zone" | "place" | "spot" | "visibleId">): MapSpot | null {
  if (encounter.zone !== zone) return null;
  const { spot, visibleId } = encounter;
  if (visibleId) return visibleSpots(map, [visibleId]).get(visibleId) ?? null;
  if (spot && inside(map, spot)) {
    const beside = STEPS.map((step) => ({ x: spot.x + step.x, y: spot.y + step.y })).filter((one) => isFree(map, one));
    const grass = beside.filter((one) => tileAt(map, one)?.id === "hautes");
    const choice = grass.length > 0 ? grass : beside;
    return choice.length > 0 ? choice[hash(encounter.id) % choice.length] : spot;
  }
  const spots = (fits: (one: MapSpot, tile: Tile) => boolean) => map.rows.flatMap((row, y) => Array.from(row, (char, x) => ({ x, y, tile: tileOfChar(char)! })))
    .filter(({ tile, ...one }) => fits(one, tile)).map(({ x, y }) => ({ x, y }));
  const grounds: Record<Encounter["place"], Array<typeof openGround>> = {
    herbes: [() => spots((one, tile) => tile.id === "hautes" && isFree(map, one))],
    eau: [
      () => spots((one, tile) => tile.id === "eau" && STEPS.some((step) => isFree(map, { x: one.x + step.x, y: one.y + step.y }))),
      () => spots((_, tile) => tile.id === "eau"),
    ],
    visible: [],
  };
  for (const found of [...grounds[encounter.place], openGround]) {
    const choice = found(map);
    if (choice.length > 0) return choice[hash(encounter.id) % choice.length];
  }
  return null;
}
