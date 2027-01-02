import { describe, expect, it } from "vitest";
import { distance, doorOf, grasslessWays, isFree, openingOf, pathTo, placeAt, standsInTheWay, tileAt, wildSpots, type MapPlace, type ZoneMap } from "../domain/map/zoneMap";
import { ENCOUNTER_ZONES } from "./encounterRules";
import data from "./maps.json";
import { siteMap } from "./maps";
import shops from "./shops.json";
import { WORKSHOP_ZONE } from "./workshop";
import { CENTER_ZONES, isRoute, ZONES } from "./zoneNames";

/** Everything one reaches on foot from where a table comes in. */
function reached(map: ZoneMap): (spot: { x: number; y: number }) => boolean {
  const from = map.arrivals[""];
  return (spot) => (spot.x === from.x && spot.y === from.y) || pathTo(map, from, spot).some((step, index, path) => index === path.length - 1 && step.x === spot.x && step.y === spot.y);
}
const exits = (map: ZoneMap) => map.places.flatMap((place) => { const opening = openingOf(place); return opening?.kind === "exit" ? [{ place, zone: opening.zone }] : []; });
const opened = (map: ZoneMap) => map.places.map((place) => place.opens).filter((opens) => opens && !opens.startsWith("sortie"));

describe("the maps of the site", () => {
  it("are one for each zone, written as the site reads them", () => {
    expect(Object.keys(data).sort()).toEqual(ZONES.map((zone) => zone.id).sort());
    for (const [id, raw] of Object.entries(data)) {
      const map = siteMap(id);
      expect(JSON.parse(JSON.stringify({ rows: map.rows, places: map.places, arrivals: map.arrivals })), id).toEqual(raw);
      expect(new Set(raw.rows.map((row) => row.length)).size, id).toBe(1);
    }
    expect(siteMap("X9")).toMatchObject({ width: 32, height: 24, places: [] });
  });

  it.each(ZONES.map((zone) => zone.id))("%s lets a table in, to all its places and out of it", (id) => {
    const map = siteMap(id);
    const reach = reached(map);
    expect(isFree(map, map.arrivals[""])).toBe(true);
    for (const place of map.places) {
      // Its door is really in front of it, not somewhere near.
      const door = doorOf(map, place);
      const under = standsInTheWay(place) ? { x: place.x + Math.floor((place.w - 1) / 2), y: place.y + place.h } : door;
      expect([place.name, door, reach(door)]).toEqual([place.name, under, true]);
    }
    // Two buildings never share a tile.
    const built = map.places.filter((place) => place.look !== "rien");
    for (const one of built) for (let y = one.y; y < one.y + one.h; y += 1) for (let x = one.x; x < one.x + one.w; x += 1) expect(placeAt({ ...map, places: built }, { x, y })?.name).toBe(one.name);
    for (const { place, zone } of exits(map)) {
      // On the border, and the characters who come back from there come in beside it.
      expect(place.x === 0 || place.y === 0 || place.x + place.w === map.width || place.y + place.h === map.height, zone).toBe(true);
      expect(map.arrivals[zone], zone).toBeDefined();
      expect(reach(map.arrivals[zone]), zone).toBe(true);
      const near = pathTo(map, map.arrivals[zone], doorOf(map, place));
      expect(near.length, zone).toBeLessThanOrEqual(3);
      expect(exits(siteMap(zone)).map((back) => back.zone), `${zone} → ${id}`).toContain(id);
    }
  });

  it("bar every way between the exits of a Route with tall grass, even for who would walk in diagonal", () => {
    const routes = ZONES.filter(({ id }) => isRoute(id)).map(({ id }) => id);
    expect(routes).toEqual(["R1", "R2", "R3", "R4", "R5", "R6", "R7", "R8", "R9"]);
    for (const id of routes) {
      const map = siteMap(id);
      expect(exits(map).length, id).toBeGreaterThanOrEqual(2);
      expect(grasslessWays(map, true), id).toEqual([]);
      // Nobody comes in right in the grass: the first step there is their own.
      for (const [from, spot] of Object.entries(map.arrivals)) expect(tileAt(map, spot)?.id, `${id}, de ${from}`).not.toBe("hautes");
    }
    // Nothing bars the way in a town.
    expect(grasslessWays(siteMap("V5"))).toEqual([["R4", "R5"]]);
  });

  it("have room for the Pokémon in sight, away from where one comes in", () => {
    for (const { id } of ZONES) {
      const map = siteMap(id);
      const ids = Array.from({ length: 40 }, (_, index) => `${id} ${index}`);
      const spots = [...wildSpots(map, ids.map((id) => ({ id }))).values()];
      expect(spots, id).toHaveLength(ids.length);
      for (const spot of spots) for (const arrival of Object.values(map.arrivals)) expect(distance(arrival, spot), id).toBeGreaterThanOrEqual(4);
    }
  });

  it("have the ground where the wild Pokémon of their zone are met, and nobody behind a wall", () => {
    for (const { id, places } of ENCOUNTER_ZONES) {
      const map = siteMap(id);
      const reach = reached(map);
      const tiles = (tile: string) => map.rows.flatMap((_, y) => Array.from({ length: map.width }, (__, x) => ({ x, y }))).filter((spot) => tileAt(map, spot)?.id === tile);
      if (places.includes("herbes")) expect(tiles("hautes").filter(reach).length, id).toBeGreaterThanOrEqual(30);
      if (places.includes("eau")) expect(tiles("eau").length, id).toBeGreaterThanOrEqual(10);
    }
  });

  it("open the shops, the Centres Pokémon and the workshop of the site, each where it is", () => {
    for (const { id } of ZONES) {
      const shopsHere = (shops as unknown as Record<string, { shops: Array<{ name: string }> }>)[id]?.shops.map((shop) => shop.name) ?? [];
      const wanted = [...shopsHere.map((shop) => `magasin:${shop}`), ...(CENTER_ZONES.includes(id) ? ["centre"] : []), ...(id === WORKSHOP_ZONE ? ["atelier"] : [])];
      expect(opened(siteMap(id)).sort(), id).toEqual(wanted.sort());
    }
  });

  it("name the places of the workbook", () => {
    // Those that are the ground itself, or what one does there.
    const ground = new Set(["Hautes herbes", "Points d'eau", "Rivière", "Rivières"]);
    const plain = (name: string) => name.replaceAll("’", "'");
    for (const [id, { places }] of Object.entries(shops as unknown as Record<string, { places: Array<Pick<MapPlace, "name">> }>)) {
      const names = siteMap(id).places.map((place) => place.name);
      expect(places.map((place) => plain(place.name)).filter((name) => !ground.has(name) && !names.includes(name)), id).toEqual([]);
    }
  });
});
