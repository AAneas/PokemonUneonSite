import { describe, expect, it } from "vitest";
import { siteMap } from "../data/maps";
import { ZONES } from "../data/zoneNames";
import { TILES } from "../domain/map/tiles";
import { PLACE_LOOKS, type MapPlace, type PlaceLook, type ZoneMap } from "../domain/map/zoneMap";
import { paintMap, paintSheet, paintTile, SHEET_COLUMNS, type Pixels } from "./paint";
import { SEASONS, SIGN, TILE, TILE_ART } from "./tileArt";

const LETTERS = Object.keys(SEASONS) as Array<keyof typeof SEASONS>;
const mapOf = (rows: string[], places: MapPlace[] = []): ZoneMap => ({ width: rows[0].length, height: rows.length, rows, places, arrivals: {} });
const place = (look: PlaceLook, x: number, y: number, w: number, h: number, name = "Lieu"): MapPlace => ({ x, y, w, h, emoji: "📍", name, look });
/** The pixels of some tiles, as a text that two of them share when they look alike. */
const cut = ({ data, width }: Pixels, x: number, y: number, w = 1, h = 1) => Array.from({ length: h * TILE }, (_, j) => data.subarray((y * TILE + j) * width + x * TILE, (y * TILE + j) * width + (x + w) * TILE).join()).join("\n");
/** Every pixel is painted, and none lets the page be seen through it. */
const opaque = ({ data }: Pixels) => data.every((pixel) => pixel >>> 24 === 255);

describe("the drawings of the tiles", () => {
  it("are sixteen pixels wide, in colors that exist in every season", () => {
    for (const art of [...Object.values(TILE_ART).flat(), SIGN]) {
      expect(art.rows.every((row) => row.length === TILE)).toBe(true);
      for (const letter of new Set(art.rows.join("").replace(/[. ]/g, ""))) {
        const color = art.colors[letter];
        expect(color, letter).toBeDefined();
        for (const season of LETTERS) expect(SEASONS[season][color] ?? color).toMatch(/^#[\da-f]{6}([\da-f]{2})?$/i);
      }
    }
  });

  it("do not look like one another, on the sheet given to Tiled as in the palette", () => {
    for (const season of LETTERS) {
      const sheet = paintSheet(season);
      expect([sheet.width, sheet.height]).toEqual([SHEET_COLUMNS * TILE, Math.ceil(TILES.length / SHEET_COLUMNS) * TILE]);
      const looks = TILES.map((tile, index) => {
        const alone = cut(paintTile(tile.id, season), 0, 0);
        expect(cut(sheet, index % SHEET_COLUMNS, Math.floor(index / SHEET_COLUMNS)), tile.name).toBe(alone);
        expect(opaque(paintTile(tile.id, season)), tile.name).toBe(true);
        return alone;
      });
      expect(new Set(looks).size).toBe(TILES.length);
    }
  });
});

describe("the map painted", () => {
  it("covers the whole ground of every zone, the same way each time", () => {
    for (const { id } of ZONES) {
      const map = siteMap(id);
      const painted = paintMap(map, "P");
      expect([painted.width, painted.height]).toEqual([map.width * TILE, map.height * TILE]);
      expect(opaque(painted), id).toBe(true);
    }
    expect(cut(paintMap(siteMap("V1"), "P"), 0, 0, 42, 32)).toBe(cut(paintMap(siteMap("V1"), "P"), 0, 0, 42, 32));
  });

  it("changes its grass with the season", () => {
    const meadow = mapOf(Array.from({ length: 8 }, () => "........"));
    expect(new Set(LETTERS.map((season) => cut(paintMap(meadow, season), 0, 0, 8, 8))).size).toBe(LETTERS.length);
  });

  it("draws a bank around the water, and joins the rails and the fences", () => {
    const pond = paintMap(mapOf(["........", ".~~~~~~.", ".~~~~~~.", ".~~~~~~.", "........"]), "P");
    const [edge, middle] = [cut(pond, 1, 2), cut(pond, 3, 2)];
    expect(edge).not.toBe(middle);
    const fences = paintMap(mapOf(["........", ".fff....", "...f....", "......f."]), "P");
    expect(new Set([cut(fences, 1, 1), cut(fences, 2, 1), cut(fences, 3, 1), cut(fences, 3, 2), cut(fences, 6, 3)]).size).toBe(5);
  });

  it("draws any place whatever its size, inside its tiles; an emoji alone is not drawn", () => {
    const rows = Array.from({ length: 12 }, () => ".".repeat(12));
    const bare = paintMap(mapOf(rows), "P");
    for (const look of PLACE_LOOKS) {
      for (let w = 1; w <= 9; w += 1) {
        for (let h = 1; h <= 9; h += 1) {
          const painted = paintMap(mapOf(rows, [place(look, 1, 1, w, h)]), "P");
          const changed: number[] = [];
          painted.data.forEach((pixel, index) => { if (pixel !== bare.data[index]) changed.push(index); });
          if (look === "rien") expect(changed).toEqual([]);
          else expect(changed.length, `${look} ${w}×${h}`).toBeGreaterThan(20);
          expect(changed.every((index) => {
            const [x, y] = [index % painted.width, Math.floor(index / painted.width)];
            return x >= TILE && x < (1 + w) * TILE && y >= TILE && y < (1 + h) * TILE;
          }), `${look} ${w}×${h} déborde`).toBe(true);
        }
      }
    }
  });

  it("gives two houses of other names other roofs, and a house hides the tree behind it", () => {
    const rows = Array.from({ length: 10 }, () => ".".repeat(10));
    const roofs = new Set(["Maison de Rose", "Maison de Luther", "Chez soi", "Maison d'à côté", "École"].map((name) => cut(paintMap(mapOf(rows, [place("maison", 2, 2, 4, 4, name)]), "P"), 2, 2, 4, 4)));
    expect(roofs.size).toBeGreaterThan(1);
    const wooded = rows.map((row, y) => (y === 2 || y === 6 ? "..TTTT...." : row));
    const house = paintMap(mapOf(wooded, [place("batiment", 2, 3, 4, 3)]), "P");
    // The tree in front of it stands half a tile over its foot.
    expect(cut(house, 3, 5)).not.toBe(cut(paintMap(mapOf(rows, [place("batiment", 2, 3, 4, 3)]), "P"), 3, 5));
  });
});
