import { describe, expect, it } from "vitest";
import pokedex from "./pokedex.json";
import phobias from "./phobias.json";
import { PHOBIA_CATEGORIES } from "./phobias";

describe("phobias", () => {
  it("lists in the site the same categories as the data", () => {
    expect(PHOBIA_CATEGORIES.map(({ key }) => key)).toEqual(Object.keys(phobias.categories));
  });

  it("only uses known categories", () => {
    const keys = new Set(Object.keys(phobias.categories));
    const used = [...Object.values(phobias.pokemon), ...Object.values(phobias.species)].flat();
    expect(used.filter((key) => !keys.has(key))).toEqual([]);
  });

  it("is copied into each sheet of the Pokédex by the import", () => {
    const entries = pokedex as Array<{ id: string; phobias?: string[] }>;
    const byId = phobias.pokemon as Record<string, string[]>;
    expect(entries.filter((entry) => JSON.stringify(entry.phobias ?? []) !== JSON.stringify(byId[entry.id] ?? [])).map((entry) => entry.id)).toEqual([]);
  });
});
