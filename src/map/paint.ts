import type { SeasonLetter } from "../data/seasonForms";
import { tileOfChar, tileOfId, TILES, type TileId } from "../domain/map/tiles";
import type { MapPlace, ZoneMap } from "../domain/map/zoneMap";
import { SEASONS, SIGN, TILE, TILE_ART, type Art } from "./tileArt";

/**
 * The map of a zone, painted pixel by pixel: the ground, its edges (the grass over the path, the banks of the water), then, from the
 * back to the front, what stands on it and the buildings of its places. Nothing here knows the page: it gives pixels, which the tests
 * read and the page puts on its canvas.
 */
export interface Pixels {
  width: number;
  height: number;
  /** One number a pixel, 0xAABBGGRR: the bytes of the image of a canvas, red first. */
  data: Uint32Array<ArrayBuffer>;
}

const blank = (width: number, height: number): Pixels => ({ width, height, data: new Uint32Array(width * height) });

/** « #rrggbb » or « #rrggbbaa », as a pixel. */
function ink(color: string): number {
  const byte = (at: number) => Number.parseInt(color.slice(at, at + 2), 16);
  const alpha = color.length > 7 ? byte(7) : 255;
  return ((alpha << 24) | (byte(5) << 16) | (byte(3) << 8) | byte(1)) >>> 0;
}

/** A color over another one, which is opaque. */
function over(top: number, under: number): number {
  const alpha = top >>> 24;
  if (alpha === 255) return top;
  const mix = (shift: number) => Math.round((((top >>> shift) & 255) * alpha + ((under >>> shift) & 255) * (255 - alpha)) / 255);
  return ((255 << 24) | (mix(16) << 16) | (mix(8) << 8) | mix(0)) >>> 0;
}

function dot(on: Pixels, x: number, y: number, color: number): void {
  if (x < 0 || y < 0 || x >= on.width || y >= on.height) return;
  const at = y * on.width + x;
  on.data[at] = over(color, on.data[at]);
}
function rect(on: Pixels, x: number, y: number, width: number, height: number, color: number): void {
  for (let j = y; j < y + height; j += 1) for (let i = x; i < x + width; i += 1) dot(on, i, j, color);
}
/** A filled rectangle with its outline. */
function box(on: Pixels, x: number, y: number, width: number, height: number, color: number, line: number): void {
  rect(on, x, y, width, height, line);
  rect(on, x + 1, y + 1, width - 2, height - 2, color);
}

/** A drawing turned into pixels for a season, kept; 0 where nothing is drawn. */
const rasters = new WeakMap<Art, Partial<Record<SeasonLetter, Uint32Array>>>();
function raster(art: Art, season: SeasonLetter): Uint32Array {
  const kept = rasters.get(art) ?? {};
  rasters.set(art, kept);
  const pixels = kept[season] ??= Uint32Array.from(art.rows.flatMap((row) => Array.from(row, (letter) => {
    const color = art.colors[letter];
    return color === undefined ? 0 : ink(SEASONS[season][color] ?? color);
  })));
  return pixels;
}

function stamp(on: Pixels, art: Art, season: SeasonLetter, x: number, y: number, { flip = false, turned = false } = {}): void {
  const pixels = raster(art, season);
  for (let j = 0; j < art.rows.length; j += 1) {
    for (let i = 0; i < TILE; i += 1) {
      const color = pixels[turned ? i * TILE + j : j * TILE + (flip ? TILE - 1 - i : i)];
      if (color) dot(on, x + i, y + j, color);
    }
  }
}

/** A number for a tile of the map, always the same. */
const dice = (x: number, y: number) => ((Math.imul(x + 1, 73856093) ^ Math.imul(y + 1, 19349663)) >>> 0) % 997;
/** A number for a name. */
const chance = (text: string, count: number) => Array.from(text).reduce((sum, letter) => (sum * 31 + letter.codePointAt(0)!) % 9973, 7) % count;

// ——— The ground ———————————————————————————————————————————————————————————————————————————————————————————————————————————

/** These may be drawn the other way round: nobody would see the light change side. */
const FLIPPED: ReadonlySet<TileId> = new Set(["herbe", "fleurs", "chemin", "sable", "grotte", "neige", "boue"]);
/** What grows or lies over the edge of the ground beside it: the higher, over the lower. */
const HEIGHTS: Partial<Record<TileId, number>> = { neige: 5, herbe: 4, fleurs: 4, hautes: 4, pelouse: 3, boue: 2, sable: 1 };
const FRINGES: Partial<Record<TileId, readonly [string, string]>> = {
  neige: ["#f3f7fd", "#c6d6ea"], herbe: ["g2", "g3"], fleurs: ["g2", "g3"], hautes: ["g2", "g3"], pelouse: ["m2", "g3"], boue: ["#8c6e4e", "#6e5239"], sable: ["#f2e2a8", "#dcc684"],
};
const LIQUID: ReadonlySet<TileId> = new Set(["eau", "lave"]);
/** The bank of the water, by the ground it is cut in: its edge, its side. */
const BANKS: Partial<Record<TileId, readonly [string, string]>> = {
  sable: ["#ead69a", "#c4a868"], neige: ["#f3f7fd", "#b4c8de"], paves: ["#dddce4", "#8b899a"], grotte: ["#97806a", "#64503f"], paroi: ["#64503f", "#463629"], falaise: ["#96714a", "#6e5034"],
};
const SOIL = ["#b88f60", "#7c5c38"] as const;
const SHADES: Partial<Record<TileId, string>> = { eau: "#3f78c4", lave: "#aa2e12" };
/** What the trees stand on first: not the street they line. */
const NATURAL: ReadonlySet<TileId> = new Set(["herbe", "neige", "sable", "boue", "grotte"]);
/** How far an edge comes in, pixel after pixel. */
const JAGS = [2, 2, 3, 3, 2, 1, 2, 3, 4, 3, 2, 2, 3, 2, 1, 2];

/** The ground of each tile: its own, or that around for what stands on it. */
function groundsOf(map: ZoneMap): (x: number, y: number) => TileId | null {
  const tiles = map.rows.map((row) => Array.from(row, (char) => tileOfChar(char) ?? TILES[0]));
  const plain = (id: TileId): TileId => (id === "fleurs" || id === "hautes" ? "herbe" : id);
  /** The commonest ground of some tiles, one that grows before any other. */
  const commonest = (found: readonly TileId[]) => {
    const counts = new Map<TileId, number>();
    for (const id of found) counts.set(id, (counts.get(id) ?? 0) + (NATURAL.has(id) ? 1000 : 1));
    return [...counts].reduce<[TileId, number] | null>((best, one) => (best && best[1] >= one[1] ? best : one), null)?.[0];
  };
  const bare = (x: number, y: number): TileId[] => {
    const tile = tiles[y]?.[x];
    return tile && !tile.over && !tile.solid && tile.id !== "pont" ? [plain(tile.id)] : [];
  };
  const main = commonest(tiles.flatMap((row, y) => row.flatMap((_, x) => bare(x, y)))) ?? "herbe";
  const around = (x: number, y: number): TileId => {
    for (let reach = 1; reach <= 2; reach += 1) {
      const near: TileId[] = [];
      for (let j = y - reach; j <= y + reach; j += 1) for (let i = x - reach; i <= x + reach; i += 1) near.push(...bare(i, j));
      const ground = commonest(near);
      if (ground) return ground;
    }
    return main;
  };
  const grounds = tiles.map((row, y) => row.map((tile, x) => (tile.over ? around(x, y) : tile.id)));
  return (x, y) => grounds[y]?.[x] ?? null;
}

const SIDES = [[0, -1], [-1, 0], [1, 0], [0, 1]] as const;
/** The pixel at `along` a side of a tile, `deep` pixels inside. */
function inward([dx, dy]: readonly [number, number], along: number, deep: number): [number, number] {
  if (dx === 0) return [along, dy < 0 ? deep : TILE - 1 - deep];
  return [dx < 0 ? deep : TILE - 1 - deep, along];
}

function paintGround(on: Pixels, map: ZoneMap, season: SeasonLetter, groundAt: (x: number, y: number) => TileId | null): void {
  const color = (name: string) => ink(SEASONS[season][name] ?? name);
  for (let y = 0; y < map.height; y += 1) {
    for (let x = 0; x < map.width; x += 1) {
      const id = groundAt(x, y)!;
      const left = x * TILE;
      const top = y * TILE;
      const near = SIDES.map(([dx, dy]) => groundAt(x + dx, y + dy));
      if (id === "pont") {
        // The planks lie across the way one walks; the rail runs along the water.
        const along = [near[1], near[2]].some((one) => one && LIQUID.has(one)) || (![near[0], near[3]].some((one) => one && LIQUID.has(one)) && near[0] === "pont");
        stamp(on, TILE_ART.plancher[0], season, left, top, { turned: !along });
        SIDES.forEach((side, index) => {
          const beside = near[index];
          if (!beside || !LIQUID.has(beside)) return;
          for (let step = 0; step < TILE; step += 1) {
            const [a, b] = [inward(side, step, 0), inward(side, step, 1)];
            dot(on, left + a[0], top + a[1], ink("#5e3c20"));
            dot(on, left + b[0], top + b[1], ink(step % 8 < 2 ? "#5e3c20" : "#e2b47c"));
          }
        });
        continue;
      }
      const arts = TILE_ART[id as keyof typeof TILE_ART];
      const roll = dice(x, y);
      const art = id === "paroi" ? arts[near[3] === "paroi" || near[3] === null ? 1 : 0] : arts[roll % arts.length];
      stamp(on, art, season, left, top, { flip: FLIPPED.has(id) && roll % 2 === 1 });
      if (LIQUID.has(id)) {
        SIDES.forEach((side, index) => {
          const beside = near[index];
          if (!beside || beside === id) return;
          const [edge, face] = beside === "pont" ? [SHADES[id]!, SHADES[id]!] : BANKS[beside] ?? (NATURAL.has(beside) || HEIGHTS[beside] ? [FRINGES[beside]?.[0] ?? SOIL[0], SOIL[1]] : SOIL);
          // Seen from the front, the bank is higher at the top of the water.
          const shape = index === 0 ? [edge, edge, face, face, SHADES[id]!] : index === 3 ? [edge, SHADES[id]!] : [edge, face, SHADES[id]!];
          for (let step = 0; step < TILE; step += 1) {
            shape.forEach((name, deep) => {
              const [i, j] = inward(side, step, deep);
              dot(on, left + i, top + j, color(name));
            });
          }
        });
        continue;
      }
      const height = HEIGHTS[id] ?? 0;
      SIDES.forEach((side, index) => {
        const beside = near[index];
        const fringe = beside ? FRINGES[beside] : undefined;
        if (!beside || !fringe || (HEIGHTS[beside] ?? 0) <= height || (id === "falaise" && index !== 0) || id === "paroi") return;
        const [fill, edge] = fringe.map(color);
        for (let step = 0; step < TILE; step += 1) {
          const deep = JAGS[(step + roll) % JAGS.length];
          for (let at = 0; at <= deep; at += 1) {
            const [i, j] = inward(side, step, at);
            dot(on, left + i, top + j, at === deep ? edge : fill);
          }
        }
      });
    }
  }
}

// ——— What stands on it ————————————————————————————————————————————————————————————————————————————————————————————————————

const WOOD = { line: "#5e3c20", light: "#e2b47c", base: "#c9945e", dark: "#9c673a" };
const SHADOW = "#00000040";

/** A fence or rails go on to the same ones beside them, and out of the map. */
function links(map: ZoneMap, x: number, y: number, id: TileId): boolean[] {
  const char = tileOfId(id).char;
  return SIDES.map(([dx, dy]) => {
    const row = map.rows[y + dy];
    return row === undefined || row[x + dx] === undefined ? id === "rails" : row[x + dx] === char;
  });
}

function paintFence(on: Pixels, left: number, top: number, [up, before, after, down]: boolean[]): void {
  const [line, light, base] = [WOOD.line, WOOD.light, WOOD.base].map(ink);
  const bars = (x: number, width: number) => { for (const y of [5, 10]) { rect(on, left + x, top + y, width, 1, light); rect(on, left + x, top + y + 1, width, 1, base); rect(on, left + x, top + y + 2, width, 1, line); } };
  if (up) { rect(on, left + 6, top, 1, 6, line); rect(on, left + 7, top, 2, 6, base); rect(on, left + 9, top, 1, 6, line); }
  if (down) { rect(on, left + 6, top + 12, 1, 4, line); rect(on, left + 7, top + 12, 2, 4, base); rect(on, left + 9, top + 12, 1, 4, line); }
  if (before) bars(0, 6);
  if (after) bars(10, 6);
  rect(on, left + 5, top + 14, 7, 1, ink(SHADOW));
  box(on, left + 5, top + 2, 6, 12, base, line);
  rect(on, left + 6, top + 3, 1, 10, light);
}

function paintRails(on: Pixels, left: number, top: number, [up, before, after, down]: boolean[]): void {
  const [gravel, sleeper, steel, shine] = ["#9d958a60", "#74492a", "#6c7080", "#c9cdd8"].map(ink);
  const flat = before || after || !(up || down);
  const upright = up || down;
  rect(on, left, top, TILE, TILE, gravel);
  if (flat) for (const x of [1, 6, 11]) if ((x < 8 ? before || !upright : after || !upright) || x === 6) rect(on, left + x, top + 2, 3, 12, sleeper);
  if (upright) for (const y of [1, 6, 11]) if ((y < 8 ? up || !flat : down || !flat) || y === 6) rect(on, left + 2, top + y, 12, 3, sleeper);
  const from = before || !upright ? 0 : 4;
  const to = after || !upright ? TILE : 12;
  if (flat) for (const y of [4, 10]) { rect(on, left + from, top + y, to - from, 1, shine); rect(on, left + from, top + y + 1, to - from, 1, steel); }
  const start = up || !flat ? 0 : 4;
  const end = down || !flat ? TILE : 12;
  if (upright) for (const x of [4, 10]) { rect(on, left + x, top + start, 1, end - start, shine); rect(on, left + x + 1, top + start, 1, end - start, steel); }
}

// ——— The buildings ———————————————————————————————————————————————————————————————————————————————————————————————————————

interface Site { left: number; top: number; width: number; height: number; /** The first pixel of the tile of the door. */ door: number; bottom: number }

/** A roof wider at its foot, in courses. */
function paintRoof(on: Pixels, site: Site, foot: number, [light, base, dark, line]: number[]): void {
  const top = site.top + 3;
  for (let y = top; y < foot; y += 1) {
    const inset = Math.round(((foot - 1 - y) / (foot - top)) * 7);
    const [x, width] = [site.left + 1 + inset, site.width - 2 - 2 * inset];
    rect(on, x, y, width, 1, y === top || y === foot - 1 ? line : (y - top) % 4 === 0 ? dark : (y - top) % 4 === 1 ? light : base);
    dot(on, x, y, line);
    dot(on, x + width - 1, y, line);
  }
}

function paintDoor(on: Pixels, site: Site, colors: readonly string[]): void {
  const [line, base, light] = colors.map(ink);
  box(on, site.door + 3, site.bottom - 13, 10, 13, base, line);
  rect(on, site.door + 5, site.bottom - 11, 6, 4, light);
  rect(on, site.door + 11, site.bottom - 6, 1, 2, line);
}

function paintWindows(on: Pixels, site: Site, y: number, height: number): void {
  const [line, glass, shine] = ["#4c5a6c", "#8cc8ec", "#d8f0fc"].map(ink);
  for (let x = site.left; x < site.left + site.width; x += TILE) {
    if (x === site.door && y + height > site.bottom - 15) continue;
    box(on, x + 4, y, 8, height, glass, line);
    rect(on, x + 5, y + 1, 2, height - 2, shine);
  }
}

const ROOFS = [["#e88a68", "#cc6444", "#a84a30", "#642818"], ["#c9a06c", "#a87c4c", "#865e36", "#4e341c"], ["#8ab4e0", "#5e8ec8", "#4470a6", "#263f64"], ["#96cc84", "#6aa85c", "#4c8642", "#274a22"]];
const WALLS = [["#efe6d4", "#cdbfa6"], ["#dfe3ec", "#b6bccb"], ["#ecd6c2", "#c8aa92"], ["#dbe6da", "#b0c2b0"]];
const TENTS = [["#f0a050", "#f8d8a8"], ["#68b060", "#cfe8b8"], ["#5a94d0", "#c8e0f4"]];

function paintHouse(on: Pixels, site: Site, place: MapPlace): void {
  const kind = place.look;
  const roof = kind === "centre" ? ["#f6948a", "#e4544c", "#bc3a36", "#6c1c1c"] : kind === "magasin" ? ["#8ab4f4", "#4a7ed8", "#3460b0", "#1c3468"] : ROOFS[chance(place.name, ROOFS.length)];
  const foot = site.top + Math.round(place.h * TILE * 0.52);
  const wall = ink(kind === "maison" ? "#f2e6c8" : "#fbf7f2");
  rect(on, site.left + 3, site.bottom, site.width - 5, 1, ink(SHADOW));
  box(on, site.left + 3, foot - 2, site.width - 6, site.bottom - foot + 2, wall, ink("#6e5c4c"));
  rect(on, site.left + 4, site.bottom - 3, site.width - 8, 2, ink(kind === "maison" ? "#c8a87c" : "#c6c8d4"));
  paintRoof(on, site, foot, roof.map(ink));
  paintWindows(on, site, Math.min(foot + 4, site.bottom - 10), 7);
  if (kind === "magasin") {
    for (let x = site.left + 4; x < site.left + site.width - 4; x += 1) rect(on, x, foot, 1, 3, ink(Math.floor((x - site.left) / 4) % 2 ? "#ffffff" : "#4a7ed8"));
  }
  paintDoor(on, site, kind === "maison" ? ["#4e341c", "#a06c3c", "#c9945e"] : ["#34506c", "#a4d8f4", "#e4f6ff"]);
  if (kind === "centre") {
    // A ball in the middle of the roof.
    const [x, y] = [site.left + site.width / 2, site.top + 3 + Math.round((foot - site.top - 3) / 2)];
    for (let j = -7; j <= 7; j += 1) {
      for (let i = -7; i < 7; i += 1) {
        const far = Math.hypot(i + 0.5, j);
        if (far > 7) continue;
        dot(on, x + i, y + j, ink(far > 6 || (j === 0 && far > 2) ? "#3a2020" : far <= 2 ? "#ffffff" : j < 0 ? "#f03c34" : "#ffffff"));
      }
    }
  } else if (kind === "maison" && place.w > 2) {
    box(on, site.left + site.width - 15, site.top, 6, 10, ink("#b8a898"), ink("#5e5044"));
  }
}

function paintTower(on: Pixels, site: Site, place: MapPlace): void {
  const [wall, dark] = WALLS[chance(place.name, WALLS.length)].map(ink);
  const line = ink("#54565e");
  rect(on, site.left + 2, site.bottom, site.width - 3, 1, ink(SHADOW));
  box(on, site.left + 2, site.top + 3, site.width - 4, site.bottom - site.top - 3, wall, line);
  box(on, site.left + 1, site.top + 1, site.width - 2, 7, dark, line);
  rect(on, site.left + 2, site.top + 2, site.width - 4, 2, wall);
  rect(on, site.left + 3, site.bottom - 3, site.width - 6, 2, dark);
  for (let y = site.top + 12; y + 8 <= site.bottom - 3; y += 13) paintWindows(on, site, y, 8);
  paintDoor(on, site, ["#3c3e48", "#7c8ca4", "#c4dcf0"]);
}

function paintTent(on: Pixels, site: Site, place: MapPlace): void {
  const big = place.w >= 6;
  const [color, pale] = (big ? ["#d84840", "#fbeed8"] : TENTS[chance(`${place.name} ${place.x}`, TENTS.length)]).map(ink);
  const line = ink(big ? "#6c1c1c" : "#4a4038");
  const middle = site.door + TILE / 2;
  const reach = Math.min(middle - site.left, site.left + site.width - middle) - 2;
  const top = site.top + (big ? 8 : 3);
  const stripe = Math.max(4, Math.round(reach / (big ? 5 : 2)));
  rect(on, middle - reach, site.bottom, reach * 2, 1, ink(SHADOW));
  for (let y = top; y < site.bottom; y += 1) {
    // A big top falls straight from half its height.
    const share = (y - top + 1) / (site.bottom - top);
    const half = Math.max(1, Math.round(reach * (big ? Math.min(1, share * 1.8) : share)));
    for (let x = -half; x < half; x += 1) {
      const side = x < 0 ? -x - 1 : x;
      const edge = side === half - 1 || y === site.bottom - 1;
      dot(on, middle + x, y, edge ? line : Math.floor((side * reach) / half / stripe) % 2 ? pale : color);
    }
  }
  for (let y = site.bottom - 13; y < site.bottom; y += 1) {
    const half = Math.ceil((y - (site.bottom - 14)) * 0.42);
    rect(on, middle - half, y, half * 2, 1, ink("#3a2c24"));
  }
  if (big) {
    rect(on, middle - 1, site.top + 1, 1, 8, line);
    rect(on, middle, site.top + 1, 7, 4, ink("#f8c838"));
  }
}

function paintPlace(on: Pixels, place: MapPlace, season: SeasonLetter): void {
  if (place.look === "rien") return;
  const [left, top, width, height] = [place.x, place.y, place.w, place.h].map((side) => side * TILE);
  if (place.look === "panneau") {
    stamp(on, SIGN, season, left + Math.floor((place.w - 1) / 2) * TILE, top + height - TILE);
    return;
  }
  const site = { left, top, width, height, door: left + Math.floor((place.w - 1) / 2) * TILE, bottom: top + height - 1 };
  (place.look === "tente" ? paintTent : place.look === "batiment" ? paintTower : paintHouse)(on, site, place);
}

/** The map, sixteen pixels a tile. */
export function paintMap(map: ZoneMap, season: SeasonLetter): Pixels {
  const pixels = blank(map.width * TILE, map.height * TILE);
  paintGround(pixels, map, season, groundsOf(map));
  for (let y = 0; y < map.height; y += 1) {
    for (let x = 0; x < map.width; x += 1) {
      const tile = tileOfChar(map.rows[y][x]);
      if (!tile?.over) continue;
      const [left, top] = [x * TILE, y * TILE];
      if (tile.id === "cloture") paintFence(pixels, left, top, links(map, x, y, tile.id));
      else if (tile.id === "rails") paintRails(pixels, left, top, links(map, x, y, tile.id));
      else {
        const [art] = TILE_ART[tile.id as keyof typeof TILE_ART];
        stamp(pixels, art, season, left, top + TILE - art.rows.length);
      }
    }
    for (const place of map.places) if (place.y + place.h - 1 === y) paintPlace(pixels, place, season);
  }
  return pixels;
}

/** How many tiles a line of the sheet holds. */
export const SHEET_COLUMNS = 8;

/** Every tile in the order of the palette, what stands on the ground being on grass: the buttons of the editor, and the sheet for Tiled. */
export function paintSheet(season: SeasonLetter): Pixels {
  const sheet = blank(SHEET_COLUMNS * TILE, Math.ceil(TILES.length / SHEET_COLUMNS) * TILE);
  TILES.forEach((tile, index) => {
    const one = paintTile(tile.id, season);
    const [left, top] = [(index % SHEET_COLUMNS) * TILE, Math.floor(index / SHEET_COLUMNS) * TILE];
    for (let y = 0; y < TILE; y += 1) sheet.data.set(one.data.subarray(y * TILE, (y + 1) * TILE), (top + y) * sheet.width + left);
  });
  return sheet;
}

/** One tile alone. */
export function paintTile(id: TileId, season: SeasonLetter): Pixels {
  const pixels = blank(TILE, TILE);
  const tile = tileOfId(id);
  if (tile.over) stamp(pixels, TILE_ART.herbe[1], season, 0, 0);
  if (id === "cloture") paintFence(pixels, 0, 0, [false, true, true, false]);
  else if (id === "rails") paintRails(pixels, 0, 0, [false, true, true, false]);
  else {
    const [art] = TILE_ART[id === "pont" ? "plancher" : id as keyof typeof TILE_ART];
    // Of a tree, its top rather than its foot.
    stamp(pixels, art, season, 0, Math.ceil((TILE - art.rows.length) / 4), { turned: id === "pont" });
  }
  return pixels;
}
