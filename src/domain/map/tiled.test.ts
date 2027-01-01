import { describe, expect, it } from "vitest";
import { ZONES } from "../../data/zoneNames";
import { siteMap } from "../../data/maps";
import { addPlace, changePlace, lineBetween, paintSpots, rectangleOf, resizeMap, sameMap, sameTiles } from "./editMap";
import { fromTiled, toTiled } from "./tiled";
import { MAP_MAX, MAP_MIN, PLACES_MAX, readZoneMap, type MapPlace, type ZoneMap } from "./zoneMap";

const meadow = (width = 10, height = 8, extra: Partial<ZoneMap> = {}): ZoneMap => ({ width, height, rows: Array.from({ length: height }, () => ".".repeat(width)), places: [], arrivals: {}, ...extra });
const house: MapPlace = { x: 2, y: 3, w: 4, h: 4, emoji: "🏠", name: "Maison", look: "maison" };
const copy = (value: unknown) => JSON.parse(JSON.stringify(value));
/** What a test changes in the file of Tiled. */
type Changing = { layers: Array<Record<string, unknown>>; tilesets: Array<Record<string, unknown>> } & Record<string, unknown>;

describe("a map in the format of Tiled", () => {
  it.each(ZONES.map((zone) => zone.id))("gives back the map of %s as it was", (zone) => {
    expect(fromTiled(copy(toTiled(siteMap(zone))))).toEqual(siteMap(zone));
  });

  it("keeps the note, the obstacle, the opening and the arrival from anywhere", () => {
    const map = meadow(10, 8, {
      places: [{ x: 1, y: 1, w: 1, h: 1, emoji: "🗿", name: "Statue", note: "Deux\nlignes « é »", look: "rien", solid: true }, { ...house, opens: "magasin:Marché" }],
      arrivals: { "": { x: 4, y: 7 }, R1: { x: 0, y: 0 } },
    });
    expect(fromTiled(copy(toTiled(map)))).toEqual(map);
  });

  it("reads a map made in Tiled: several layers, other tiles, turned ones, base 64, objects that are tiles", () => {
    const file = copy(toTiled(meadow())) as Changing;
    const data = Array.from({ length: 80 }, () => 0);
    data[12] = 17; // « eau », the 17th of the sheet
    data[13] = 0x80000000 + 17;
    file.layers.push({ type: "group", layers: [{ type: "tilelayer", data }, { type: "tilelayer", visible: false, data: data.map(() => 17) }] });
    const second = new Uint8Array(new Uint32Array(Array.from({ length: 80 }, (_, index) => (index === 0 ? 101 : index === 1 ? 117 : 0))).buffer);
    file.layers.push({ type: "tilelayer", encoding: "base64", data: btoa(String.fromCharCode(...second)) });
    // Another sheet: its tiles are known by their class, else by their place.
    file.tilesets.push({ firstgid: 101, tiles: [{ id: 0, class: "lave" }] });
    file.tilewidth = 32;
    file.tileheight = 32;
    file.layers.push({ type: "objectgroup", objects: [{ name: "Chalet", class: "maison", x: 66, y: 190, width: 130, height: 126, gid: 3 }, { name: "V1", type: "arrivee", x: 300, y: 40 }] });
    const map = fromTiled(file);
    expect(map.rows[0]).toBe("l~........");
    expect(map.rows[1]).toBe("..~~......");
    expect(map.places).toEqual([{ x: 2, y: 2, w: 4, h: 4, emoji: "📍", name: "Chalet", look: "maison" }]);
    expect(map.arrivals).toEqual({ V1: { x: 9, y: 1 } });
  });

  it("reads a map as the site keeps it, and says what it cannot read", () => {
    expect(fromTiled(copy(meadow()))).toEqual(meadow());
    expect(() => fromTiled("carte")).toThrow("Ce fichier n'est pas une carte.");
    expect(() => fromTiled({ notes: [] })).toThrow("Ce fichier n'est pas une carte de Tiled.");
    const file = copy(toTiled(meadow())) as Changing;
    expect(() => fromTiled({ ...file, orientation: "hexagonal" })).toThrow("orthogonales");
    expect(() => fromTiled({ ...file, layers: [] })).toThrow("aucun calque de tuiles");
    expect(() => fromTiled({ ...file, layers: [{ type: "tilelayer", chunks: [] }] })).toThrow("infinie");
    expect(() => fromTiled({ ...file, layers: [{ type: "tilelayer", data: "eJw=", encoding: "base64", compression: "zlib" }] })).toThrow("CSV");
    expect(() => fromTiled({ ...file, layers: [{ type: "tilelayer", data: "é ?", encoding: "base64" }] })).toThrow("CSV");
    expect(() => fromTiled({ ...file, width: 4 })).toThrow("de 8 à 100 tuiles");
    expect(() => fromTiled({ ...file, width: 1e9, height: 1e9 })).toThrow("de 8 à 100 tuiles");
  });
});

describe("the changes of the editor", () => {
  it("draws without a hole between two points, and a whole rectangle", () => {
    expect(lineBetween({ x: 1, y: 1 }, { x: 4, y: 2 })).toEqual([{ x: 1, y: 1 }, { x: 2, y: 1 }, { x: 3, y: 2 }, { x: 4, y: 2 }]);
    expect(lineBetween({ x: 2, y: 2 }, { x: 2, y: 2 })).toEqual([{ x: 2, y: 2 }]);
    expect(rectangleOf({ x: 3, y: 2 }, { x: 2, y: 1 })).toEqual([{ x: 2, y: 1 }, { x: 3, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 2 }]);
  });

  it("paints inside the map only, and gives the same map when nothing changes", () => {
    const map = meadow();
    const painted = paintSpots(map, [{ x: 0, y: 0 }, { x: 9, y: 7 }, { x: 10, y: 0 }, { x: 0, y: -1 }], "~");
    expect([painted.rows[0], painted.rows[7]]).toEqual(["~.........", ".........~"]);
    expect(map.rows[0]).toBe("..........");
    expect(paintSpots(map, [{ x: 3, y: 3 }], ".")).toBe(map);
  });

  it("fills what touches, not what is across", () => {
    const map = paintSpots(meadow(), rectangleOf({ x: 4, y: 0 }, { x: 4, y: 7 }), "~");
    expect(sameTiles(map, { x: 0, y: 0 })).toHaveLength(4 * 8);
    expect(sameTiles(map, { x: 4, y: 3 })).toHaveLength(8);
    expect(sameTiles(map, { x: -1, y: 0 })).toEqual([]);
  });

  it("adds and takes away a line on each side: what stands there follows", () => {
    const map = meadow(10, 9, { places: [house], arrivals: { V1: { x: 0, y: 0 }, "": { x: 9, y: 8 } } });
    const wider = resizeMap(paintSpots(map, [{ x: 0, y: 1 }], "~"), "gauche", 1);
    expect([wider.width, wider.rows[1]]).toEqual([11, "~~........."]);
    expect([wider.places[0].x, wider.arrivals.V1, wider.arrivals[""]]).toEqual([3, { x: 1, y: 0 }, { x: 10, y: 8 }]);
    const shorter = resizeMap(map, "haut", -1);
    expect([shorter.height, shorter.places[0].y, shorter.arrivals]).toEqual([8, 2, { "": { x: 9, y: 7 } }]);
    expect(resizeMap(map, "bas", 1)).toMatchObject({ height: 10, places: [house], arrivals: map.arrivals });
    expect(resizeMap(map, "droite", -1).arrivals).toEqual({ V1: { x: 0, y: 0 } });
    // A building on the line taken away is one tile smaller; one that had only this line is gone.
    const edge = { ...house, x: 0, y: 0 };
    expect(resizeMap({ ...map, places: [edge, { ...edge, w: 1 }] }, "gauche", -1).places).toEqual([{ ...edge, w: 3 }]);
    for (const size of [MAP_MIN, MAP_MAX]) {
      const limit = meadow(size, size);
      for (const side of ["haut", "bas", "gauche", "droite"] as const) expect(resizeMap(limit, side, size === MAP_MIN ? -1 : 1)).toBe(limit);
    }
  });

  it("moves, changes, adds and takes away a place, always inside the map", () => {
    const map = meadow(10, 8, { places: [house] });
    expect(changePlace(map, 0, { x: 20, y: -3 }).places).toEqual([{ ...house, x: 6, y: 0 }]);
    expect(changePlace(map, 0, { w: 40, h: 0 }).places).toEqual([{ ...house, x: 0, w: 10, h: 1 }]);
    expect(changePlace(map, 0, null).places).toEqual([]);
    expect(changePlace(map, 3, { name: "Ailleurs" })).toBe(map);
    expect(addPlace(map, { ...house, x: 9, name: "Autre" }).places[1]).toEqual({ ...house, x: 6, name: "Autre" });
    const full = { ...map, places: Array.from({ length: PLACES_MAX }, () => house) };
    expect(addPlace(full, house)).toBe(full);
  });

  it("knows two maps that say the same", () => {
    const map = meadow(10, 8, { places: [{ ...house, note: undefined }], arrivals: { V1: { x: 1, y: 1 }, "": { x: 2, y: 2 } } });
    const again = { ...map, places: [{ look: "maison", name: "Maison", emoji: "🏠", h: 4, w: 4, y: 3, x: 2 } as MapPlace], arrivals: { "": { x: 2, y: 2 }, V1: { x: 1, y: 1 } } };
    expect(sameMap(map, again)).toBe(true);
    expect(sameMap(map, readZoneMap(copy(map)))).toBe(true);
    expect(sameMap(map, paintSpots(map, [{ x: 0, y: 0 }], "~"))).toBe(false);
    expect(sameMap(map, changePlace(map, 0, { name: "Autre" }))).toBe(false);
  });
});
