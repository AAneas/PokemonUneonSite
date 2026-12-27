import { describe, expect, it } from "vitest";
import pokedex from "./pokedex.json";
import { evolutionLevel, evolutionSteps, nextStages } from "./evolution";
import type { PokemonEntry } from "../types/pokemon";

const ENTRIES = pokedex as unknown as PokemonEntry[];
const byId = (id: string) => ENTRIES.find((entry) => entry.id === id);

describe("The evolutions", () => {
  it("reads the level a condition asks for", () => {
    expect(evolutionLevel("Nv16, Pierre Plante")).toBe(16);
    expect(evolutionLevel("Pierre Lune")).toBeNull();
    expect(evolutionLevel(null)).toBeNull();
    expect(evolutionSteps("Nv16 → Herbizarre ; Pierre Eau → Aquali")).toEqual([
      { condition: "Nv16", name: "Herbizarre" }, { condition: "Pierre Eau", name: "Aquali" },
    ]);
  });

  it("finds what a Pokémon of the workbook evolves into, and from which level", () => {
    expect(nextStages(byId("U1"), ENTRIES).map((stage) => [stage.entry.id, stage.level])).toEqual([["U2", 16]]);
    expect(nextStages(byId("U3"), ENTRIES)).toEqual([]);
    expect(nextStages(undefined, ENTRIES)).toEqual([]);
  });

  it("follows what an official Pokémon says it evolves into", () => {
    const official = (id: string, nameFr: string, evolution: string | null) => ({ ...byId("U1")!, id, sourceId: id, category: "official", nameFr, evolution }) as PokemonEntry;
    const list = [official("0001", "Bulbizarre", "Nv16 → Herbizarre"), official("0002", "Herbizarre", "Nv32 → Florizarre")];
    expect(nextStages(list[0], list).map((stage) => [stage.entry.id, stage.level, stage.condition])).toEqual([["0002", 16, "Nv16"]]);
  });
});
