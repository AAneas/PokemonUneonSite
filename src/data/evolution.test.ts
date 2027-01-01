import { describe, expect, it } from "vitest";
import pokedex from "./pokedex.json";
import { evolutionHour, evolutionLevel, evolutionSteps, nextStages, stagesNow } from "./evolution";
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

  it("knows the half of the day an evolution waits for (V0, step 5)", () => {
    expect(["Nv30, Nuit", "Nv28 de nuit à Alola", "Nv39 pendant la nuit"].map((condition) => evolutionHour("0862", condition))).toEqual(["nuit", "nuit", "nuit"]);
    expect(["Nv20, Jour", "Nv34 la journée"].map((condition) => evolutionHour("0735", condition))).toEqual(["jour", "jour"]);
    // An object is no hour; the description of Girafarig and of Lilliterelle says it, not their condition (annexe H).
    expect([evolutionHour("U972J", "Nv36, Pierre Nuit"), evolutionHour("U2", "Nv16"), evolutionHour("U2", null)]).toEqual([null, null, null]);
    expect(["U981F", "U981T", "U920H", "U920N"].map((to) => evolutionHour(to, "Nv32, Pierre Éclat, Pierre Lune"))).toEqual(["jour", "nuit", "jour", "nuit"]);
  });

  it("gives the evolutions at the hour it is: in the form of the hour, and those that wait", () => {
    const at = (id: string, moment: "jour" | "nuit" | null) =>
      stagesNow(byId(id), nextStages(byId(id), ENTRIES), "f", moment, byId).map((stage) => `${stage.entry.id} = ${stage.becomes.id}${stage.waits ? ` (${stage.waits})` : ""}`);
    expect(at("U203", "jour")).toEqual(["U981F = U981F", "U981T = U981T (nuit)"]);
    expect(at("U203", "nuit")).toEqual(["U981F = U981F (jour)", "U981T = U981T"]);
    // Opermine keeps its half of the day, at the same level (01/01/2027).
    expect([at("U688J", "jour"), at("U688N", "nuit")]).toEqual([["U689J = U689J"], ["U689N = U689N"]]);
    // One Roublenard, that of the hour: what is asked of the base stays an evolution of the spreadsheet.
    expect(at("U827", "jour")).toEqual(["U828P = U828P"]);
    expect(at("U827", "nuit")).toEqual(["U828P = U828T"]);
    expect(at("U971J", "jour")).toEqual(["U972J = U972J"]);
    // Nothing is known of the hour of a trainer who plays nowhere.
    expect(at("U203", null)).toEqual(["U981F = U981F", "U981T = U981T"]);
    expect(at("U827", null)).toEqual(["U828P = U828P", "U828T = U828T"]);
    // What a game master wrote only follows its text.
    const written = { ...byId("U203")!, evolutions: [{ to: "U981T", level: 20, condition: null }, { to: "U981F", level: 20, condition: "De nuit" }] } as PokemonEntry;
    expect(stagesNow(written, nextStages(written, ENTRIES), "f", "jour", byId).map((stage) => stage.waits)).toEqual([null, "nuit"]);
  });
});
