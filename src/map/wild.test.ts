import { describe, expect, it } from "vitest";
import { distance, tileAt, type ZoneMap } from "../domain/map/zoneMap";
import type { Encounter, MapPokemon, MapSpot, TableMap } from "../types";
import { gather, groundsOf, wildPlaces } from "./wild";

// Where the wild Pokémon of a zone are on its map, those met and those in sight, and who could fight beside whom (migration 0030).

/** Two stretches of tall grass, apart from each other. */
const ROWS = ["wwww......", "wwww......", "..........", "..........", "..........", "..........", "..........", "......wwww", "......wwww", ".........."];
const map: ZoneMap = { width: 10, height: 10, rows: ROWS, places: [], arrivals: {} };
const inSight = (id: string, changes: Partial<MapPokemon> = {}) => ({ id, formId: "U1", level: 5, sex: "m", shiny: false, types: null, place: "visible", spot: null, left: false, ...changes }) as MapPokemon;
const met = (id: string, changes: Partial<Encounter> = {}) => ({ id, zone: "R1", place: "herbes", state: "active", metBy: null, visibleId: null, spot: null, ...changes }) as Encounter;
const zone = (changes: Partial<TableMap> = {}) => ({ zone: "R1", pokemon: [], ground: null, ...changes }) as TableMap;
const places = (given: Record<string, MapSpot>) => new Map(Object.entries(given));

describe("the places of the wild Pokémon", () => {
  const two = [inSight("v1"), inSight("v2")];

  it("are their own, whatever is met or left around them; the object on the ground has its own too", () => {
    const alone = wildPlaces(map, zone({ pokemon: two }), []);
    const ground = { id: "objet", item: "Potion" };
    const crowded = wildPlaces(map, zone({ pokemon: [...two, inSight("resté", { place: "herbes", spot: { x: 1, y: 1 }, left: true })], ground }), [
      met("e1", { metBy: "iris", spot: alone.get("v1") }), met("e2", { metBy: "noe", spot: { x: 7, y: 8 } }),
    ]);
    for (const id of ["v1", "v2"]) expect(crowded.get(id), id).toEqual(alone.get(id));
    expect([...crowded.keys()].sort()).toEqual(["e1", "e2", "objet", "resté", "v1", "v2"]);
    expect(new Set([...crowded.values()].map(({ x, y }) => `${x},${y}`)).size).toBe(6);
    expect(tileAt(map, crowded.get("e2")!)?.id).toBe("hautes");
  });

  it("are that of the Pokémon in sight for the encounter of one approached, and none for an encounter of elsewhere", () => {
    const found = wildPlaces(map, zone({ pokemon: two }), [met("e1", { visibleId: "v2", spot: { x: 5, y: 5 } }), met("e2", { visibleId: "parti", spot: { x: 5, y: 5 } }), met("e3", { zone: "V1" })]);
    expect(found.get("e1")).toEqual(found.get("v2"));
    expect(distance(found.get("e2")!, { x: 5, y: 5 })).toBe(1);
    expect(found.has("e3")).toBe(false);
  });
});

describe("the Pokémon left behind", () => {
  it("stay where they were met, never where someone else met another", () => {
    const stood = [{ x: 1, y: 1 }, { x: 2, y: 1 }];
    for (let turn = 0; turn < 30; turn += 1) {
      const ids = [`a${turn}`, `b${turn}`];
      const going = wildPlaces(map, zone(), ids.map((id, index) => met(id, { metBy: id, spot: stood[index] })));
      const left = wildPlaces(map, zone({ pokemon: ids.map((id, index) => inSight(id, { place: "herbes", spot: stood[index], left: true })) }), []);
      expect(left, ids[0]).toEqual(going);
      for (const spot of left.values()) expect(stood, ids[0]).not.toContainEqual(spot);
    }
  });
});

describe("the characters of a fight", () => {
  it("stand around what each of them met, who joined them around the first one, and never on each other", () => {
    const active = [met("e1", { metBy: "iris" }), met("e2", { metBy: "noe" })];
    const wild = places({ e1: { x: 1, y: 1 }, e2: { x: 7, y: 7 } });
    const stood = places({ iris: { x: 5, y: 3 }, noe: { x: 5, y: 4 }, zoe: { x: 9, y: 9 }, autre: { x: 0, y: 5 } });
    gather(map, stood, [{ characters: ["zoe", "noe", "iris", "absente"], encounters: ["e1", "e2"] }], active, wild);
    for (const [who, where] of [["iris", "e1"], ["zoe", "e1"], ["noe", "e2"]]) expect(distance(stood.get(who)!, wild.get(where)!), who).toBeLessThanOrEqual(2);
    expect(stood.get("autre")).toEqual({ x: 0, y: 5 });
    expect(stood.has("absente")).toBe(false);
    expect(new Set([...stood.values(), ...wild.values()].map(({ x, y }) => `${x},${y}`)).size).toBe(6);
  });

  it("stay where they are against a trainer, or when nobody knows where their Pokémon is", () => {
    const stood = places({ iris: { x: 5, y: 3 } });
    gather(map, stood, [{ characters: ["iris"], encounters: [] }, { characters: ["iris"], encounters: ["e9"] }], [], places({}));
    expect(stood).toEqual(places({ iris: { x: 5, y: 3 } }));
  });
});

describe("the ground of an encounter", () => {
  it("has beside who met it those who stand in the same tall grass or near its Pokémon", () => {
    const active = [met("e1", { metBy: "iris" }), met("e2", { metBy: "noe" }), met("v", { place: "visible" }), met("perdue")];
    const wild = places({ e1: { x: 0, y: 0 }, e2: { x: 7, y: 7 }, v: { x: 5, y: 4 } });
    const stood = places({ zoe: { x: 3, y: 1 }, leo: { x: 5, y: 6 }, max: { x: 9, y: 2 } });
    const grounds = groundsOf(map, active, wild, stood, ["zoe", "leo", "max", "absente"]);
    expect([...grounds.keys()]).toEqual(["e1", "e2", "v"]);
    expect(grounds.get("e1")).toEqual({ section: "herbes 0", with: ["zoe"] });
    expect(grounds.get("e2")).toEqual({ section: "herbes 76", with: [] });
    expect(grounds.get("v")).toEqual({ section: "visible", with: ["leo"] });
  });
});
