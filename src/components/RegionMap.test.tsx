import { describe, expect, it } from "vitest";
import { besideZone, regionSpot, ZONE_MAP } from "./RegionMap";

// Where the map of the Smartphone puts a character, and the menu of a zone, on the map of the region.

const { width, height, zones } = ZONE_MAP;
const pixels = (at: { left: string; top: string }) => [(parseFloat(at.left) / 100) * width, (parseFloat(at.top) / 100) * height].map(Math.round);

describe("the places on the map of the region", () => {
  it("follow the place in the zone, from one corner of its frame to the other", () => {
    const [left, top, w, h] = zones.V1;
    expect(pixels(regionSpot("V1", 0, 0)!)).toEqual([left, top]);
    expect(pixels(regionSpot("V1", 1, 1)!)).toEqual([left + w, top + h]);
    expect(pixels(regionSpot("V1", 0.5, 0.25)!)).toEqual([left + w / 2, top + h / 4].map(Math.round));
  });

  it("turn with the Canal Terre, which crosses the map", () => {
    const [left, top, w, h, turn] = zones.R5;
    expect(turn).toBe(44);
    expect(pixels(regionSpot("R5", 0.5, 0.5)!)).toEqual([left + w / 2, top + h / 2].map(Math.round));
    // Its west end is above, its east end below.
    const [west, east] = [pixels(regionSpot("R5", 0, 0.5)!), pixels(regionSpot("R5", 1, 0.5)!)];
    expect(west[1]).toBeLessThan(top);
    expect(east[1]).toBeGreaterThan(top + h);
    expect(east[0] - west[0]).toBeLessThan(w);
  });

  it("do not exist for a zone kept out of the map", () => expect(regionSpot("D2", 0.5, 0.5)).toBeNull());

  it("open a menu beside the frame, toward the middle of the map", () => {
    expect(Object.keys(besideZone("V1"))).toEqual(["left", "bottom"]);
    expect(Object.keys(besideZone("V8"))).toEqual(["right", "top"]);
    expect(Object.keys(besideZone("V5"))).toEqual(["right", "bottom"]);
    const [left, , w] = zones.V1;
    expect(Math.round((parseFloat((besideZone("V1") as { left: string }).left) / 100) * width)).toBe(left + w);
  });
});
