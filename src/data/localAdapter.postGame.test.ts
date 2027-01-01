import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { clockAt } from "../domain/rules/clock";
import { currentSeason, encounterBlock, type EncounterData } from "./encounterRules";
import encounters from "./encounters.json";
import { LocalAdapter } from "./localAdapter";

// The encounters of after the end of the game in the browser, as `public.start_encounter` of the migration 0015 (tried
// by src/db/barter.db.test.ts): the flag « Partie terminée » of the table changes the visible Pokémon of the Plaine
// Conscience by day (questionnaire 138).

const DATA = encounters as unknown as EncounterData;

describe("the encounters of after the end of the game of the local adapter", () => {
  const adapter = new LocalAdapter();
  let tableId: string;

  beforeAll(async () => {
    localStorage.clear();
    const master = await adapter.signUp("Meneuse", "");
    tableId = (await adapter.createTable(master.id, "Uneon")).id;
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** The visible Pokémon of the Plaine Conscience met by day when the die of `sides` faces falls on `face`. */
  const meetOn = (face: number, sides: number) => {
    vi.spyOn(Math, "random").mockReturnValue((face - 0.5) / sides);
    return adapter.startEncounter(tableId, "R1", "visible");
  };

  it("meets Ho-Oh among the visible Pokémon of the Plaine Conscience by day only once the game is over", async () => {
    const season = currentSeason();
    const before = encounterBlock(DATA.R1, "visible", "jour", season)!;
    const after = encounterBlock(DATA.R1, "visible", "jour", season, true)!;
    const sides = Math.max(...after.slots.map((slot) => slot.max));
    const hoOh = after.slots.find((slot) => slot.pokemonId === "U250")!;
    expect(before.slots.some((slot) => slot.pokemonId === "U250")).toBe(false);

    const early = await meetOn(hoOh.min, sides);
    expect(early.formId).not.toBe("U250");
    expect(before.slots.map((slot) => slot.pokemonId)).toContain(early.formId);

    await adapter.setTableDiscovery(tableId, "apres-jeu", true);
    expect(await meetOn(hoOh.min, sides)).toMatchObject({ formId: "U250", level: 80, restricted: true, state: "active" });
    // The other places and the night do not depend on it.
    vi.restoreAllMocks();
    await adapter.setTableClock(tableId, clockAt(1, 22));
    const night = await adapter.startEncounter(tableId, "R1", "visible");
    expect(encounterBlock(DATA.R1, "visible", "nuit", season)!.slots.map((slot) => slot.pokemonId)).toContain(night.formId);
    await adapter.setTableClock(tableId, clockAt(2, 8));

    await adapter.setTableDiscovery(tableId, "apres-jeu", false);
    expect((await meetOn(hoOh.min, sides)).formId).not.toBe("U250");
  });

  it("knows no Pokémon yet in the zones the workbook has not given", async () => {
    await expect(adapter.startEncounter(tableId, "R4", "herbes")).rejects.toThrow("Aucun Pokémon ne se rencontre ici à ce moment.");
  });
});
