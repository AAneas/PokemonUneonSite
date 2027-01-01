import { describe, expect, it } from "vitest";
import type { Encounter } from "../../types";
import { TILES, tileOfChar, tileOfId } from "./tiles";
import {
  around, arrivalOf, doorOf, encounterSpot, isFree, MAP_MAX, nearestFree, openingOf, pathTo, placeAt, PLACE_NAME_MAX, PLACE_NOTE_MAX, PLACES_MAX, readZoneMap, standing, tileAt,
  type MapPlace, type ZoneMap,
} from "./zoneMap";

const place = (one: Partial<MapPlace>): MapPlace => ({ x: 0, y: 0, w: 1, h: 1, emoji: "📍", name: "Lieu", look: "rien", ...one });
const mapOf = (rows: string[], extra: Partial<ZoneMap> = {}): ZoneMap => ({ width: rows[0].length, height: rows.length, rows, places: [], arrivals: {}, ...extra });
const spots = (found: ReadonlyArray<{ x: number; y: number }>) => found.map(({ x, y }) => `${x},${y}`).join(" ");

describe("the tiles", () => {
  it("each have their own name, letter and identifier", () => {
    for (const key of ["id", "char", "name"] as const) expect(new Set(TILES.map((tile) => tile[key])).size).toBe(TILES.length);
    expect(TILES.every((tile) => tile.char.length === 1)).toBe(true);
    expect(tileOfChar("~")).toBe(tileOfId("eau"));
    expect(tileOfChar("?")).toBeUndefined();
  });
});

describe("a map read from the base or from a file", () => {
  const rows = Array.from({ length: 8 }, () => "........");

  it("is cleaned: unknown tiles, places outside, texts too long, openings that open nothing", () => {
    const read = readZoneMap({
      rows: ["~~~~~~~~", "?.é.....", "..", ...rows.slice(3)],
      places: [
        { x: 1, y: 1, w: 20, h: 20, emoji: "🏪", name: `  Le\n  grand   marché ${"é".repeat(90)}`, note: `Ouvert\r\nle matin${"!".repeat(600)}`, look: "magasin", opens: "magasin:Marché" },
        { x: 2, y: 2, look: "château", solid: true, opens: "javascript:alert(1)" },
        { x: 3, y: 3, look: "maison", solid: true, opens: "sortie:X9", emoji: "👨‍👩‍👧‍👦", name: "Chez soi" },
        { x: 8, y: 0 }, { x: 0, y: -1 }, { x: 0.5, y: 0 }, { x: 0, y: 0, w: 0 }, null, "un lieu",
      ],
      arrivals: { "": { x: 1, y: 1 }, V1: { x: 7, y: 7 }, X9: { x: 1, y: 1 }, R1: { x: 8, y: 1 }, V2: null },
    });
    expect(read.rows).toEqual(["~~~~~~~~", "........", "........", ...rows.slice(3)]);
    expect(read.places).toHaveLength(3);
    expect(read.places[0]).toMatchObject({ x: 1, y: 1, w: 7, h: 7, look: "magasin", opens: "magasin:Marché" });
    expect(read.places[0].name).toBe(`Le grand marché ${"é".repeat(PLACE_NAME_MAX - 16)}`);
    expect(Array.from(read.places[0].note!)).toHaveLength(PLACE_NOTE_MAX);
    expect(read.places[0].note).toMatch(/^Ouvert\nle matin/);
    expect(read.places[1]).toEqual({ x: 2, y: 2, w: 1, h: 1, emoji: "📍", name: "Lieu", look: "rien", solid: true });
    expect(read.places[2]).toEqual({ x: 3, y: 3, w: 1, h: 1, emoji: "👨‍👩‍👧‍👦", name: "Chez soi", look: "maison" });
    expect(read.arrivals).toEqual({ "": { x: 1, y: 1 }, V1: { x: 7, y: 7 } });
    // What was read reads the same again.
    expect(readZoneMap(JSON.parse(JSON.stringify(read)))).toEqual(read);
  });

  it("keeps so many places only", () => {
    expect(readZoneMap({ rows, places: Array.from({ length: PLACES_MAX + 5 }, () => place({})) }).places).toHaveLength(PLACES_MAX);
  });

  it("is refused when it is none", () => {
    for (const wrong of [null, 3, "carte", {}, { rows: [] }, { rows: [1, 2] }, { rows: "........" }]) expect(() => readZoneMap(wrong), JSON.stringify(wrong)).toThrow("Ce n'est pas une carte de zone.");
    for (const wrong of [rows.slice(1), rows.map((row) => row.slice(1)), Array.from({ length: MAP_MAX + 1 }, () => "........")]) expect(() => readZoneMap({ rows: wrong })).toThrow("Une carte a de 8 à 100 tuiles de côté.");
  });
});

describe("what a place opens", () => {
  it("is a shop, the Centre, the workshop, another zone or nothing", () => {
    expect(openingOf({ opens: "centre" })).toEqual({ kind: "center" });
    expect(openingOf({ opens: "atelier" })).toEqual({ kind: "workshop" });
    expect(openingOf({ opens: "magasin:Marché" })).toEqual({ kind: "shop", shop: "Marché" });
    expect(openingOf({ opens: "sortie:R1" })).toEqual({ kind: "exit", zone: "R1" });
    for (const opens of [undefined, "", "centre:V1", "magasin", "sortie:", "sortie:X9", "autre", "Centre"]) expect(openingOf({ opens }), String(opens)).toBeNull();
  });
});

describe("a walk on a map", () => {
  const map = mapOf([
    ".....~..",
    ".TTT.~..",
    ".T...~..",
    ".T.TT=..",
    ".T...~..",
    ".TTT.~..",
    ".....~..",
    "........",
  ]);

  it("goes round what stands in the way, one tile at a time", () => {
    expect(spots(pathTo(map, { x: 0, y: 0 }, { x: 2, y: 2 }))).toBe("1,0 2,0 3,0 4,0 4,1 4,2 3,2 2,2");
    expect(pathTo(map, { x: 3, y: 2 }, { x: 3, y: 2 })).toEqual([]);
    // Across the bridge from the other side, or through the bottom: the shortest.
    expect(pathTo(map, { x: 4, y: 2 }, { x: 6, y: 3 }).at(-1)).toEqual({ x: 6, y: 3 });
    for (const [at, next] of pathTo(map, { x: 0, y: 0 }, { x: 7, y: 0 }).map((spot, index, all) => [index ? all[index - 1] : { x: 0, y: 0 }, spot])) {
      expect(Math.abs(at.x - next.x) + Math.abs(at.y - next.y)).toBe(1);
      expect(isFree(map, next)).toBe(true);
    }
  });

  it("goes as near as it can when nobody walks there", () => {
    expect(pathTo(map, { x: 0, y: 2 }, { x: 1, y: 2 })).toEqual([]);
    expect(pathTo(map, { x: 4, y: 0 }, { x: 5, y: 0 })).toEqual([]);
    expect(pathTo(map, { x: 0, y: 7 }, { x: 5, y: 6 }).at(-1)).toEqual({ x: 5, y: 7 });
    expect(pathTo(map, { x: 0, y: 0 }, { x: 8, y: 0 })).toEqual([]);
  });

  it("leaves a character that stands in the way free to come out", () => {
    expect(pathTo(map, { x: 1, y: 1 }, { x: 0, y: 0 }).length).toBeGreaterThan(0);
  });

  it("is stopped by what is drawn, and by an emoji only if the map says so", () => {
    const rows = Array.from({ length: 8 }, () => "........");
    const house = mapOf(rows, { places: [place({ x: 2, y: 2, w: 3, h: 2, look: "maison", name: "Chez soi" }), place({ x: 6, y: 6, name: "Parc" }), place({ x: 7, y: 7, solid: true, name: "Statue" })] });
    expect([{ x: 2, y: 2 }, { x: 4, y: 3 }, { x: 7, y: 7 }].map((spot) => isFree(house, spot))).toEqual([false, false, false]);
    expect(isFree(house, { x: 6, y: 6 })).toBe(true);
    expect(placeAt(house, { x: 4, y: 3 })?.name).toBe("Chez soi");
    expect(placeAt(house, { x: 5, y: 3 })).toBeUndefined();
    // In front of the door; in the middle of a place one walks on.
    expect(doorOf(house, house.places[0])).toEqual({ x: 3, y: 4 });
    expect(doorOf(house, place({ x: 0, y: 0, w: 3, h: 3 }))).toEqual({ x: 1, y: 1 });
    // At the bottom of the map: as near as one can.
    expect(isFree(house, doorOf(mapOf(rows, { places: [place({ x: 0, y: 6, w: 2, h: 2, look: "maison" })] }), place({ x: 0, y: 6, w: 2, h: 2, look: "maison" })))).toBe(true);
  });
});

describe("who stands where", () => {
  const map = mapOf(["........", "........", "...TTT..", "...TTT..", "...TTT..", "........", "........", "........"], { arrivals: { "": { x: 4, y: 3 }, R1: { x: 0, y: 0 } } });

  it("is where the characters were placed, or where they come in, one beside the other", () => {
    expect(arrivalOf(map, "R1")).toEqual({ x: 0, y: 0 });
    // A tree grew there: beside it. From a zone the map does not know: as from anywhere.
    expect(isFree(map, arrivalOf(map, "V4"))).toBe(true);
    const found = standing(map, ["c", "a", "b"], new Map([["b", { x: 6, y: 6 }], ["c", { x: 40, y: 40 }]]), "R1");
    expect(found.get("b")).toEqual({ x: 6, y: 6 });
    expect(found.get("a")).toEqual({ x: 0, y: 0 });
    expect(found.get("c")).not.toEqual(found.get("a"));
    // The same for everyone, in whatever order the characters come.
    expect(standing(map, ["b", "c", "a"], new Map([["b", { x: 6, y: 6 }]]), "R1").get("c")).toEqual(found.get("c"));
  });

  it("finds room for a group, and what is free beside a spot", () => {
    expect(spots(around(map, { x: 0, y: 0 }, 3))).toBe("0,0 0,1 1,0");
    expect(around(map, { x: 0, y: 0 }, 1000)).toHaveLength(64 - 9);
    expect(nearestFree(map, { x: -5, y: 3 })).toEqual({ x: 0, y: 3 });
    expect(nearestFree(map, { x: 3, y: 3 })).toEqual({ x: 2, y: 3 });
  });

  it("shows more characters than there is room one on another, not nowhere", () => {
    const tight = mapOf(["TTTTTTTT", "T.TTTTTT", ...Array.from({ length: 6 }, () => "TTTTTTTT")], { arrivals: { "": { x: 1, y: 1 } } });
    expect([...standing(tight, ["a", "b"], new Map(), null).values()]).toEqual([{ x: 1, y: 1 }, { x: 1, y: 1 }]);
  });
});

describe("where a wild Pokémon stands", () => {
  const map = mapOf([
    "ww....~~",
    "ww....~~",
    "..TTTT~~",
    "..T..T~~",
    "..TTTT~~",
    "......~~",
    "......~~",
    "......~~",
  ], { arrivals: { "": { x: 0, y: 7 } } });
  const met = (one: Partial<Encounter>) => ({ id: "e1", zone: "R1", place: "herbes", spot: null, ...one }) as Encounter;
  const ids = Array.from({ length: 40 }, (_, index) => `rencontre ${index}`);

  it("is beside who met it, in the tall grass when there is some", () => {
    for (const id of ids) {
      expect(["0,1", "1,0"]).toContain(spots([encounterSpot(map, "R1", met({ id, spot: { x: 0, y: 0 } }))!]));
      expect(["1,5", "0,6", "2,6", "1,7"]).toContain(spots([encounterSpot(map, "R1", met({ id, spot: { x: 1, y: 6 } }))!]));
    }
  });

  it("is on the ground of its place when nobody in particular met it, the same for everyone", () => {
    const tiles = (place: Encounter["place"]) => new Set(ids.map((id) => tileAt(map, encounterSpot(map, "R1", met({ id, place }))!)!.id));
    expect(tiles("herbes")).toEqual(new Set(["hautes"]));
    expect(tiles("eau")).toEqual(new Set(["eau"]));
    expect(tiles("visible")).toEqual(new Set(["herbe"]));
    // Near the bank, and never behind the trees, where nobody would go.
    for (const id of ids) {
      expect(encounterSpot(map, "R1", met({ id, place: "eau" }))!.x).toBe(6);
      expect(encounterSpot(map, "R1", met({ id, place: "visible" }))).not.toEqual({ x: 3, y: 3 });
      expect(encounterSpot(map, "R1", met({ id, place: "visible" }))).toEqual(encounterSpot(map, "R1", met({ id, place: "visible" })));
    }
    expect(new Set(ids.map((id) => spots([encounterSpot(map, "R1", met({ id, place: "visible" }))!]))).size).toBeGreaterThan(10);
  });

  it("is nowhere on the map of another zone, and on open ground where the map has neither grass nor water", () => {
    expect(encounterSpot(map, "V1", met({}))).toBeNull();
    const bare = mapOf(Array.from({ length: 8 }, () => "::::::::"));
    for (const place of ["herbes", "eau", "visible"] as const) expect(tileAt(bare, encounterSpot(bare, "R1", met({ place }))!)?.id).toBe("chemin");
  });
});
