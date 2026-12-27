import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RpcError } from "./data/rpc";
import { clearLogs, getLogs } from "./logger";
import {
  appliedSpeciesChanges, cleanSpeciesChanges, setAppliedSpeciesChanges, speciesChangeText, speciesDiff, startSpeciesChanges, subscribeSpeciesChanges,
  withSpeciesChanges,
} from "./speciesChanges";
import type { PokemonEntry } from "./types/pokemon";

const BULBI = {
  id: "U1", nameFr: "Bulbizarre", types: ["Plante", "Poison"], ability: "Engrais", description: "Une graine sur le dos.", baseStats: [45, 49, 49, 65, 65, 45],
} as unknown as PokemonEntry;

describe("cleanSpeciesChanges", () => {
  it("keeps the fields known, cleaned, as the database does", () => {
    expect(cleanSpeciesChanges({
      types: [" Plante ", "Fée"], ability: "  Chlorophylle\t", description: " Une graine. ", baseStats: [60, 49, 49, 65, 65, 45], nameFr: "Autre", evolution: "Nv 16",
    })).toEqual({ types: ["Plante", "Fée"], ability: "Chlorophylle", description: "Une graine.", baseStats: [60, 49, 49, 65, 65, 45] });
    // One type alone; a talent or a description emptied is taken away.
    expect(cleanSpeciesChanges({ types: ["Feu"], ability: "  ", description: null })).toEqual({ types: ["Feu"], ability: null, description: null });
    expect(cleanSpeciesChanges({ ability: "x".repeat(200), description: "é".repeat(2000) })).toEqual({ ability: "x".repeat(200), description: "é".repeat(2000) });
    expect(cleanSpeciesChanges({ baseStats: [1, 999, 1, 999, 1, 999] })).toEqual({ baseStats: [1, 999, 1, 999, 1, 999] });
  });

  it("refuses what the database refuses, with its messages", () => {
    for (const nothing of [{}, { nameFr: "Autre" }, null, undefined, "types", ["types"], 3]) {
      expect(() => cleanSpeciesChanges(nothing)).toThrow("La modification d'espèce est vide.");
    }
    for (const types of [[], ["Plante", "Fée", "Eau"], ["Plante", 3], [""], ["  "], "Plante", null, ["x".repeat(21)]]) {
      expect(() => cleanSpeciesChanges({ types })).toThrow("Une espèce a un ou deux types.");
    }
    expect(() => cleanSpeciesChanges({ types: ["Plante", " Plante "] })).toThrow("Les deux types d'une espèce sont différents.");
    expect(() => cleanSpeciesChanges({ ability: "x".repeat(201) })).toThrow("Le talent a 200 caractères au plus.");
    expect(() => cleanSpeciesChanges({ ability: 3 })).toThrow("Le talent a 200 caractères au plus.");
    expect(() => cleanSpeciesChanges({ description: "x".repeat(2001) })).toThrow("La description a 2 000 caractères au plus.");
    for (const baseStats of [[45, 49, 49, 65, 65], [45, 49, 49, 65, 65, 45, 45], [45, 49, 49, 65, 65, "45"], [45, 49, 49, 65, 65, 0], [45, 49, 49, 65, 65, 1000],
      [45.5, 49, 49, 65, 65, 45], [45, 49, 49, 65, 65, Number.NaN], null, "45"]) {
      expect(() => cleanSpeciesChanges({ baseStats })).toThrow("Les statistiques de base sont six nombres entiers de 1 à 999.");
    }
  });
});

describe("speciesDiff", () => {
  const draft = { types: ["Plante", "Poison"], ability: "Engrais", description: "Une graine sur le dos.", baseStats: [45, 49, 49, 65, 65, 45] };

  it("gives only what differs from the species", () => {
    expect(speciesDiff(BULBI, draft)).toEqual({});
    expect(speciesDiff(BULBI, { ...draft, ability: " Engrais ", description: "Une graine sur le dos. ", baseStats: null })).toEqual({});
    expect(speciesDiff(BULBI, { ...draft, types: ["Plante", ""] })).toEqual({ types: ["Plante"] });
    expect(speciesDiff(BULBI, { ...draft, types: ["Poison", "Plante"] })).toEqual({ types: ["Poison", "Plante"] });
    expect(speciesDiff(BULBI, { ...draft, ability: " Chlorophylle " })).toEqual({ ability: "Chlorophylle" });
    expect(speciesDiff(BULBI, { ...draft, ability: "", description: "  " })).toEqual({ ability: null, description: null });
    expect(speciesDiff(BULBI, { ...draft, baseStats: [60, 49, 49, 65, 65, 45] })).toEqual({ baseStats: [60, 49, 49, 65, 65, 45] });
  });

  it("reads a species without a talent, a description or statistics as empty", () => {
    const bare = { types: ["Feu"], ability: null, description: null, baseStats: null };
    expect(speciesDiff(bare, { types: ["Feu"], ability: "", description: "", baseStats: null })).toEqual({});
    expect(speciesDiff(bare, { types: ["Feu"], ability: "Brasier", description: "", baseStats: [1, 2, 3, 4, 5, 6] })).toEqual({ ability: "Brasier", baseStats: [1, 2, 3, 4, 5, 6] });
  });
});

describe("speciesChangeText", () => {
  it("names the Pokémon, then each field that changes, before → after", () => {
    expect(speciesChangeText(BULBI, { types: ["Plante", "Fée"], ability: null, baseStats: [60, 49, 49, 65, 65, 45], description: "Une fleur." })).toBe([
      "Modification d'espèce — Bulbizarre (U1)",
      "Types : Plante, Poison → Plante, Fée",
      "Talent : Engrais → aucun",
      "Statistiques de base (PV / Attaque / Défense / Att. spéciale / Déf. spéciale / Vitesse) : 45 / 49 / 49 / 65 / 65 / 45 → 60 / 49 / 49 / 65 / 65 / 45",
      "Description : Une fleur.",
    ].join("\n"));
    expect(speciesChangeText({ ...BULBI, ability: null, baseStats: null }, { ability: "Brasier", baseStats: [1, 2, 3, 4, 5, 6], description: null })).toBe([
      "Modification d'espèce — Bulbizarre (U1)",
      "Talent : aucun → Brasier",
      "Statistiques de base (PV / Attaque / Défense / Att. spéciale / Déf. spéciale / Vitesse) : non renseignées → 1 / 2 / 3 / 4 / 5 / 6",
      "Description : aucune",
    ].join("\n"));
  });

  it("is cut to the length of a proposal", () => {
    const text = speciesChangeText(BULBI, { description: "é".repeat(2000) });
    expect([...text]).toHaveLength(2000);
    expect(text.endsWith("…")).toBe(true);
  });
});

describe("withSpeciesChanges", () => {
  it("gives the same entry without a change, and a new one with the fields changed", () => {
    expect(withSpeciesChanges(BULBI, undefined)).toBe(BULBI);
    const changed = withSpeciesChanges(BULBI, { types: ["Plante", "Fée"], ability: null, baseStats: [60, 49, 49, 65, 65, 45] });
    expect(changed).toMatchObject({ id: "U1", nameFr: "Bulbizarre", types: ["Plante", "Fée"], ability: null, description: "Une graine sur le dos.", baseStats: [60, 49, 49, 65, 65, 45] });
    expect(BULBI.types).toEqual(["Plante", "Poison"]);
    expect(withSpeciesChanges(BULBI, { description: null })).toMatchObject({ types: ["Plante", "Poison"], ability: "Engrais", description: null });
    // What is not readable is left out, rather than breaking the sheet.
    expect(withSpeciesChanges(BULBI, { types: [], baseStats: [1, 2] })).toMatchObject({ types: ["Plante", "Poison"], baseStats: [45, 49, 49, 65, 65, 45] });
  });
});

describe("the changes of species applied to the whole site", () => {
  beforeEach(() => {
    clearLogs();
  });
  afterEach(() => {
    setAppliedSpeciesChanges({});
  });

  it("keeps what is readable, and tells who listens only when something changed", () => {
    const listener = vi.fn();
    const stop = subscribeSpeciesChanges(listener);
    setAppliedSpeciesChanges({ U1: { types: ["Plante"] }, U2: null, U3: "Feu", U4: ["Feu"] });
    expect(appliedSpeciesChanges()).toEqual({ U1: { types: ["Plante"] } });
    expect(listener).toHaveBeenCalledTimes(1);
    // Read again every few seconds: the same changes tell no one.
    setAppliedSpeciesChanges({ U1: { types: ["Plante"] } });
    expect(listener).toHaveBeenCalledTimes(1);
    for (const unreadable of [null, undefined, "U1", [{ types: ["Plante"] }]]) {
      setAppliedSpeciesChanges(unreadable);
      expect(appliedSpeciesChanges()).toEqual({});
    }
    expect(listener).toHaveBeenCalledTimes(2);
    stop();
    setAppliedSpeciesChanges({ U1: { types: ["Plante"] } });
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("reads them once a user is signed in; a database without them yet has none, in silence", async () => {
    await startSpeciesChanges({ loadSpeciesOverrides: async () => ({ U1: { ability: "Chlorophylle" } }) });
    expect(appliedSpeciesChanges()).toEqual({ U1: { ability: "Chlorophylle" } });
    await startSpeciesChanges({ loadSpeciesOverrides: async () => { throw new RpcError("La base de données n'est pas à jour.", "PGRST202"); } });
    expect(appliedSpeciesChanges()).toEqual({ U1: { ability: "Chlorophylle" } });
    expect(getLogs()).toEqual([]);
    await startSpeciesChanges({ loadSpeciesOverrides: async () => { throw new Error("Réseau coupé"); } });
    expect(getLogs().map((entry) => entry.message)).toEqual([expect.stringContaining("Lecture des modifications d'espèce impossible")]);
    expect(appliedSpeciesChanges()).toEqual({ U1: { ability: "Chlorophylle" } });
  });

  it("drops a reading that ends after a later one started", async () => {
    let answerFirst: (value: Record<string, never>) => void = () => undefined;
    const first = startSpeciesChanges({ loadSpeciesOverrides: () => new Promise((resolve) => { answerFirst = resolve; }) });
    await startSpeciesChanges({ loadSpeciesOverrides: async () => ({ U7: { types: ["Eau"] } }) });
    answerFirst({});
    await first;
    expect(appliedSpeciesChanges()).toEqual({ U7: { types: ["Eau"] } });
  });
});
