import { describe, expect, it } from "vitest";
import type { Encounter } from "../../types";
import { TILES, tileOfChar, tileOfId } from "./tiles";
import {
  around, arrivalOf, distance, doorOf, entranceOf, grassAt, grasslessWays, isFree, MAP_MAX, nearestFree, openingOf, pathTo, placeAt, PLACE_NAME_MAX, PLACE_NOTE_MAX, PLACES_MAX, readZoneMap, sectionOf,
  standing, tileAt, wildSpots,
  type Found, type MapPlace, type ZoneMap,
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

describe("where a click on a place leads", () => {
  const rows = ["........", "........", "........", "........", "....~~~~", "........", "........", "........"];
  const map = mapOf(rows, { places: [
    place({ x: 2, y: 1, w: 3, h: 2, look: "maison", name: "Chez soi" }), place({ x: 5, y: 5, w: 3, h: 3, name: "Parc" }), place({ x: 0, y: 5, look: "panneau", name: "Panneau" }),
    place({ x: 4, y: 4, w: 4, name: "Lac" }), place({ x: 7, y: 0, solid: true, name: "Statue" }),
  ] });
  const [house, park, sign, lake, statue] = map.places;
  const from = (x: number, y: number) => ({ x, y });

  it("is the door of a building, wherever one comes from", () => {
    for (const spot of [from(0, 0), from(7, 7), from(3, 0)]) expect(entranceOf(map, house, spot)).toEqual({ x: 3, y: 3 });
    expect(entranceOf(map, { ...house, look: "tente" }, from(0, 0))).toEqual({ x: 3, y: 3 });
  });

  it("is the spot of an area that one reaches first, and where one already stands in it", () => {
    expect(entranceOf(map, park, from(3, 6))).toEqual({ x: 5, y: 6 });
    expect(entranceOf(map, park, from(0, 7))).toEqual({ x: 5, y: 7 });
    expect(entranceOf(map, park, from(6, 6))).toEqual({ x: 6, y: 6 });
  });

  it("is beside what nobody walks on: a sign, a statue, water", () => {
    expect(entranceOf(map, sign, from(7, 5))).toEqual({ x: 1, y: 5 });
    expect(entranceOf(map, sign, from(0, 0))).toEqual({ x: 0, y: 4 });
    expect(entranceOf(map, statue, from(0, 0))).toEqual({ x: 6, y: 0 });
    expect(entranceOf(map, lake, from(7, 2))).toEqual({ x: 7, y: 3 });
    expect(entranceOf(map, lake, from(7, 7))).toEqual({ x: 7, y: 5 });
  });

  it("is where nobody else stands, as long as there is another spot, and never on what one goes to", () => {
    const wild = { x: 2, y: 6, w: 1, h: 1, look: "rien", solid: true } as const;
    expect(entranceOf(map, wild, from(1, 6))).toEqual({ x: 1, y: 6 });
    const other = entranceOf(map, wild, from(1, 6), [from(1, 6)]);
    expect(other).not.toEqual({ x: 1, y: 6 });
    expect(distance(other, wild)).toBe(1);
    const all = [from(1, 6), from(3, 6), from(2, 5), from(2, 7)];
    expect(entranceOf(map, wild, from(1, 6), all)).toEqual({ x: 1, y: 6 });
    expect(distance(entranceOf(map, wild, from(2, 6)), wild)).toBe(1);
  });

  it("is as near as one can when no way leads there", () => {
    const shut = mapOf(["..T.....", "..T.....", ...Array.from({ length: 6 }, () => "TTT.....")], { places: [place({ x: 5, y: 3, name: "Île" })] });
    expect(pathTo(shut, from(0, 0), entranceOf(shut, shut.places[0], from(0, 0))).at(-1)).toEqual({ x: 1, y: 1 });
  });
});

describe("the ways of a Route without tall grass", () => {
  const exits = [place({ x: 0, y: 3, name: "Ouest", opens: "sortie:V1" }), place({ x: 7, y: 3, name: "Est", opens: "sortie:V2" }), place({ x: 3, y: 0, name: "Nord", opens: "sortie:R2" })];
  const arrivals = { "": { x: 4, y: 4 }, V1: { x: 1, y: 3 }, V2: { x: 6, y: 3 }, R2: { x: 3, y: 1 } };
  const routeOf = (rows: string[], places = exits) => mapOf(rows, { places, arrivals });

  it("are those between two exits which nothing bars", () => {
    expect(grasslessWays(routeOf(Array.from({ length: 8 }, () => "........")))).toEqual([["V1", "V2"], ["V1", "R2"], ["V2", "R2"]]);
    // A band of grass beyond the first exit; the two others are still joined.
    expect(grasslessWays(routeOf(Array.from({ length: 8 }, () => "..w.....")))).toEqual([["V2", "R2"]]);
    expect(grasslessWays(routeOf(Array.from({ length: 8 }, (_, y) => (y === 2 ? "wwwwwwww" : "..w....."))))).toEqual([]);
  });

  it("go through a hole, and by its corners once one walks in diagonal", () => {
    const rows = ["..w.....", "..w.....", "...w....", "...w....", "...w....", "...w....", "...w....", "...w...."];
    const way = routeOf(rows, exits.slice(0, 2));
    expect(grasslessWays(way)).toEqual([]);
    expect(grasslessWays(way, true)).toEqual([["V1", "V2"]]);
  });

  it("reach a way out that nobody walks on, a sign for instance", () => {
    const sign = [exits[0], { ...exits[1], look: "panneau" as const }];
    expect(grasslessWays(routeOf(Array.from({ length: 8 }, () => "........"), sign))).toEqual([["V1", "V2"]]);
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
  const one = (found: Omit<Found, "id">, id = "e1", on = map) => wildSpots(on, [{ id, ...found }]).get(id)!;
  const ids = Array.from({ length: 40 }, (_, index) => `rencontre ${index}`);

  it("is beside who met it, in the tall grass or in the water when there is some", () => {
    for (const id of ids) {
      expect(["0,1", "1,0"]).toContain(spots([one({ place: "herbes", spot: { x: 0, y: 0 } }, id)]));
      expect(["1,5", "0,6", "2,6", "1,7"]).toContain(spots([one({ place: "herbes", spot: { x: 1, y: 6 } }, id)]));
      expect(spots([one({ place: "eau", spot: { x: 5, y: 6 } }, id)])).toBe("6,6");
      // Far from the water, it is in the water all the same.
      expect(one({ place: "eau", spot: { x: 1, y: 6 } }, id).x).toBe(6);
    }
  });

  it("is on the ground of its place when nobody in particular met it, the same for everyone", () => {
    const tiles = (place?: Encounter["place"]) => new Set(ids.map((id) => tileAt(map, one({ place }, id))!.id));
    expect(tiles("herbes")).toEqual(new Set(["hautes"]));
    expect(tiles("eau")).toEqual(new Set(["eau"]));
    expect(tiles("visible")).toEqual(new Set(["herbe"]));
    expect(tiles()).toEqual(new Set(["herbe"]));
    // Near the bank, and never behind the trees, where nobody would go.
    for (const id of ids) {
      expect(one({ place: "eau" }, id).x).toBe(6);
      expect(one({ place: "visible" }, id)).not.toEqual({ x: 3, y: 3 });
      expect(one({ place: "visible", spot: null }, id)).toEqual(one({ place: "visible" }, id));
    }
    expect(new Set(ids.map((id) => spots([one({ place: "visible" }, id)]))).size).toBeGreaterThan(10);
  });

  it("is, when it was in sight, where nobody walks by: away from the roads, from the places and from where one comes in", () => {
    const rows = Array.from({ length: 20 }, (_, y) => (y < 3 ? "w".repeat(30) : `${".".repeat(12)}::${".".repeat(16)}`));
    const wide = mapOf(rows, { arrivals: { "": { x: 12, y: 19 }, V1: { x: 2, y: 4 } }, places: [place({ x: 20, y: 10, w: 4, h: 3, look: "maison" })] });
    const seen = ids.map((id) => one({}, id, wide));
    for (const spot of seen) {
      expect(tileAt(wide, spot)?.id).toBe("herbe");
      for (const arrival of Object.values(wide.arrivals)) expect(distance(arrival, spot)).toBeGreaterThanOrEqual(4);
      expect(spot.x >= 19 && spot.x <= 24 && spot.y >= 9 && spot.y <= 13 && distance(spot, { x: 21, y: 11 }) <= 2, spots([spot])).toBe(false);
    }
    expect(new Set(seen.map(({ x, y }) => `${x},${y}`)).size).toBeGreaterThan(25);
    // The same place for everyone; never one on another, however little room there is.
    expect(wildSpots(wide, ids.slice(0, 2).map((id) => ({ id }))).get(ids[0])).toEqual(seen[0]);
    const tight = mapOf(["TTTTTTTT", "T..TTTTT", "T.TTTTTT", ...Array.from({ length: 5 }, () => "TTTTTTTT")], { arrivals: { "": { x: 1, y: 1 } } });
    const all = wildSpots(tight, ids.slice(0, 5).map((id) => ({ id })));
    expect(all.size).toBe(3);
    expect(new Set([...all.values()].map(({ x, y }) => `${x},${y}`)).size).toBe(3);
  });

  it("is never on another, nor on a character who met one: farther when there is no room beside its own", () => {
    const beside = { x: 1, y: 6 };
    const near = ids.slice(0, 12).map((id) => ({ id, place: "herbes" as const, spot: beside }));
    const taken = [beside, { x: 1, y: 5 }];
    const found = [...wildSpots(map, near, taken).values()];
    expect(new Set(found.map((spot) => spots([spot]))).size).toBe(12);
    expect(found).not.toContainEqual(taken[0]);
    expect(found).not.toContainEqual(taken[1]);
    // The first ones right beside it; the next ones as near as they can.
    expect(new Set(found.slice(0, 3).map((spot) => distance(spot, beside)))).toEqual(new Set([1]));
    expect(Math.max(...found.map((spot) => distance(spot, beside)))).toBeLessThanOrEqual(4);
    // Those that nobody met do not move because of a character.
    expect(wildSpots(map, [{ id: ids[0] }], [one({}, ids[0])]).get(ids[0])).toEqual(one({}, ids[0]));
  });

  it("is on open ground where the map has neither grass nor water", () => {
    const bare = mapOf(Array.from({ length: 8 }, () => "::::::::"));
    for (const place of ["herbes", "eau", "visible"] as const) expect(tileAt(bare, one({ place }, "e1", bare))?.id).toBe("chemin");
  });
});

describe("the sections of a fight", () => {
  const map = mapOf([
    "ww..ww..",
    "ww..ww..",
    "....w...",
    "........",
    "...~~...",
    "........",
    "........",
    "ww......",
  ]);
  const met = (found: Partial<Encounter>) => ({ id: "e1", place: "herbes", spot: null, ...found }) as Encounter;

  it("are each stretch of tall grass, those in sight together, and each Pokémon fished", () => {
    expect([{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 4, y: 0 }, { x: 4, y: 2 }, { x: 1, y: 7 }, { x: 3, y: 3 }].map((spot) => grassAt(map, spot))).toEqual([0, 0, 4, 4, 56, null]);
    expect(sectionOf(map, met({}), { x: 1, y: 1 })).toBe(sectionOf(map, met({ id: "e2" }), { x: 0, y: 0 }));
    expect(sectionOf(map, met({}), { x: 1, y: 1 })).not.toBe(sectionOf(map, met({ id: "e2" }), { x: 4, y: 2 }));
    expect(sectionOf(map, met({ place: "visible" }), { x: 1, y: 1 })).toBe(sectionOf(map, met({ id: "e2", place: "visible" }), { x: 7, y: 7 }));
    expect(sectionOf(map, met({ place: "eau" }), { x: 3, y: 4 })).not.toBe(sectionOf(map, met({ id: "e2", place: "eau" }), { x: 4, y: 4 }));
  });

  it("follow the character when its Pokémon found no room in the grass; without any grass, each is alone", () => {
    expect(sectionOf(map, met({ spot: { x: 4, y: 2 } }), { x: 3, y: 2 })).toBe("herbes 4");
    expect(sectionOf(map, met({ spot: { x: 3, y: 3 } }), { x: 3, y: 2 })).toBe("e1");
    expect(sectionOf(map, met({}), undefined)).toBe("e1");
  });
});
