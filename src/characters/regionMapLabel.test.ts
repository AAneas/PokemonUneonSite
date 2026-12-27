import { describe, expect, it } from "vitest";
import { isPokedexColumns } from "../userData";
import { dwellerLayout, mapZoneId, zoneLabelClass } from "../components/RegionMap";

describe("the names of the zones on the map of the region", () => {
  it("writes each name in the colour of its frame on black, on white when that colour reads badly on black", () => {
    expect(zoneLabelClass("#FFF200")).toBe("region-map-label");
    expect(zoneLabelClass("#22B14C")).toBe("region-map-label");
    // Black, dark grey, dark blue and purple read badly on black.
    expect(zoneLabelClass("#000000")).toBe("region-map-label on-light");
    expect(zoneLabelClass("#404040")).toBe("region-map-label on-light");
    expect(zoneLabelClass("#3F48CC")).toBe("region-map-label on-light");
    expect(zoneLabelClass("#A349A4")).toBe("region-map-label on-light");
    expect(zoneLabelClass("rainbow")).toBe("region-map-label rainbow");
    expect(zoneLabelClass("plante-eau-feu")).toBe("region-map-label trio");
    expect(zoneLabelClass(undefined)).toBe("region-map-label");
  });
});

describe("the Pokémon drawn in the zones of the map", () => {
  it("draws them as large as the zone lets them all in, almost the whole frame, then tells how many are left", () => {
    // The Plaine Conscience: 67 × 76 px of the map.
    const plaine: [number, number, number, number] = [160, 544, 67, 76];
    expect(dwellerLayout(plaine, 1)).toEqual({ size: 61, shown: 1, columns: 1, rows: 1 });
    expect(dwellerLayout(plaine, 4)).toEqual({ size: 29, shown: 4, columns: 2, rows: 2 });
    // 12 places at the smallest size (3 × 4): 11 Pokémon, then « +89 ».
    expect(dwellerLayout(plaine, 100)).toEqual({ size: 16, shown: 11, columns: 3, rows: 4 });
  });

  it("finds the zones of the map by the names of the habitats", () => {
    expect(mapZoneId("Plaine Conscience")).toBe("R1");
    // Hidden from the map, or not on it.
    expect(mapZoneId("Épave Enture")).toBeUndefined();
    expect(mapZoneId("Sinnoh")).toBeUndefined();
  });
});

describe("the widths of the columns of the Pokédex kept with the settings", () => {
  it("keeps three widths above 0, and nothing else", () => {
    expect(isPokedexColumns([2, 5, 3])).toBe(true);
    expect(isPokedexColumns([2, 5])).toBe(false);
    expect(isPokedexColumns([2, 0, 3])).toBe(false);
    expect(isPokedexColumns([2, "5", 3])).toBe(false);
    expect(isPokedexColumns(null)).toBe(false);
  });
});
