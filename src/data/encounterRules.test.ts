import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { blockDie, capstickRange, currentSeason, drawEncounterSlot, ENCOUNTER_ZONES, encounterBlock, encounterZones, zonesOfScenario, type EncounterData } from "./encounterRules";
import { ENCOUNTERS_END, ENCOUNTERS_START, encounterSlotsSql, withEncounters } from "./encounterSql";
import encounters from "./encounters.json";
import evolutions from "./evolutions.json";
import workbook from "./pokedex.json";

/** The migration the encounters go into, while it is not applied (scripts/update-rules-sql.mjs): the 0011 is. */
const MIGRATION = resolve(process.cwd(), "supabase/migrations/0017_scenarios_et_capstick.sql");
const DATA = encounters as unknown as EncounterData;
const POKEDEX = new Map((workbook as unknown as Array<{ id: string; baseStats?: number[] | null }>).map((pokemon) => [pokemon.id, pokemon]));

describe("The encounters of the zones", () => {
  it("cover each face of the die of each block once, with Pokémon of the Pokédex whose base HP are known", () => {
    for (const zone of Object.values(DATA)) {
      for (const block of zone.blocks) {
        let next = 1;
        for (const slot of block.slots) {
          expect(slot.min, `${zone.name}, ${block.label}`).toBe(next);
          expect(slot.max).toBeGreaterThanOrEqual(slot.min);
          next = slot.max + 1;
          expect(POKEDEX.get(slot.pokemonId)?.baseStats?.[0], slot.pokemonId).toBeGreaterThan(0);
          if (slot.femaleRatio !== null) expect(slot.femaleRatio).toBeGreaterThanOrEqual(0);
        }
        expect(next - 1).toBe(block.sides);
      }
    }
  });

  it("give Bourg Saint Fines-Herbes, its places, and the block of each moment and season", () => {
    expect(encounterZones(DATA).map((zone) => `${zone.id} ${zone.places.length}`)).toEqual(["V1 3", "R1 3", "V2 3", "R2 3", "V3 3", "R3 2", "V4 3", "V8 3", "V9 1"]);
    // The site knows them without loading the encounters.
    expect(encounterZones(DATA)).toEqual(ENCOUNTER_ZONES);
    const zone = DATA.V1;
    expect(encounterBlock(zone, "herbes", "nuit", "automne-hiver")?.label).toBe("Hautes herbes de nuit en hiver ou automne");
    expect(encounterBlock(zone, "visible", "jour", "printemps-ete")?.label).toBe("Visibles de jour");
    // In the water, day and night alike.
    expect(encounterBlock(zone, "eau", "nuit", "printemps-ete")?.label).toBe("Dans l'eau");
    expect(encounterBlock(zone, "eau", null, "automne-hiver")?.sides).toBe(12);
    // Legendary Pokémon are marked.
    expect(encounterBlock(zone, "visible", "jour", "printemps-ete")?.slots.filter((slot) => slot.restricted).map((slot) => slot.pokemonId))
      .toEqual(["U1001", "U380", "U381"]);
    // The end of the game changes nothing there.
    expect(encounterBlock(zone, "visible", "jour", "printemps-ete", true)?.label).toBe("Visibles de jour");
  });

  it("give the Plaine Conscience its Pokémon of after the end of the game, once the table has the flag « Partie terminée »", () => {
    const zone = DATA.R1;
    const restricted = (block: ReturnType<typeof encounterBlock>) => block?.slots.filter((slot) => slot.restricted).map((slot) => slot.pokemonId);
    for (const [season, label] of [["printemps-ete", "en été ou printemps"], ["automne-hiver", "en hiver ou automne"]] as const) {
      const before = encounterBlock(zone, "visible", "jour", season);
      const after = encounterBlock(zone, "visible", "jour", season, true);
      expect(before?.label).toBe(`Visibles de jour avant avoir fini le jeu ${label}`);
      expect(after?.label).toBe(`Visibles de jour après avoir fini le jeu ${label}`);
      // Ho-Oh, only after; Latias and Latios, before and after.
      expect(restricted(before)).toEqual(["U380", "U381"]);
      expect(restricted(after)).toEqual(["U250", "U380", "U381"]);
      // The night and the tall grass do not depend on it.
      expect(encounterBlock(zone, "visible", "nuit", season, true)?.label).toBe(`Visibles de nuit ${label}`);
      expect(encounterBlock(zone, "herbes", "jour", season, true)).toBe(encounterBlock(zone, "herbes", "jour", season));
    }
  });

  it("give the Cité Les Viseurs its levels of the campaign, and Pokémon of level 3 that never evolved in the prologue 1", () => {
    const zone = DATA.V8;
    const evolved = new Set(Object.values(evolutions as Record<string, number[]>).flat());
    for (const place of ["herbes", "visible", "eau"] as const) {
      for (const period of ["jour", "nuit"] as const) {
        const campaign = encounterBlock(zone, place, period, "printemps-ete")!;
        const prologue = encounterBlock(zone, place, period, "printemps-ete", false, "prologue1")!;
        expect(campaign.scenario).toBe("campagne");
        expect(prologue.slots.map((slot) => slot.min)).toEqual(campaign.slots.map((slot) => slot.min));
        for (const slot of campaign.slots) expect(slot.level, slot.pokemonId).toBeGreaterThanOrEqual(54);
        for (const slot of campaign.slots) expect(slot.level === 80, slot.pokemonId).toBe(slot.restricted);
        for (const slot of prologue.slots) {
          expect(slot.level, slot.pokemonId).toBe(slot.restricted ? 80 : 3);
          // « U962-1 », Estamplume: a pre-evolution Uneon added.
          if (!slot.pokemonId.includes("-1")) expect(evolved.has(Number(/\d+/.exec(slot.pokemonId)![0])), slot.pokemonId).toBe(false);
        }
      }
    }
    expect(encounterBlock(zone, "herbes", "jour", "printemps-ete", false, "prologue2")).toBeNull();
    // The Commune Hiver, as the prologue 2 plays it.
    expect(encounterBlock(DATA.V9, "herbes", "jour", "printemps-ete")).toBeNull();
    expect(new Set(encounterBlock(DATA.V9, "herbes", "jour", "automne-hiver", false, "prologue2")!.slots.map((slot) => slot.level))).toEqual(new Set([3]));
    expect(zonesOfScenario("campagne").map((one) => one.id)).not.toContain("V9");
    expect(zonesOfScenario("prologue2").map((one) => one.id)).not.toContain("V8");
  });

  it("make a Pokémon of the type sought with the Capstick more likely", () => {
    // The higher the level of the Capstick, the wider its range: a quarter of the die at the end (« d150 au lieu de d120 »).
    const plain = encounterBlock(DATA.R1, "eau", null, "automne-hiver")!;
    expect([blockDie(plain), capstickRange(plain, null, 4)]).toEqual([58, 0]);
    expect([0, 1, 2, 3, 4, 9].map((level) => capstickRange(plain, "Fée", level))).toEqual([3, 6, 9, 12, 15, 15]);
    // No Pokémon of this type in the block: the range does not count.
    expect(plain.slots.some((slot) => slot.types.includes("Feu"))).toBe(false);
    expect(capstickRange(plain, "Feu", 4)).toBe(0);
    const water = encounterBlock(DATA.V3, "eau", null, "automne-hiver")!;
    const type = water.slots[0].types[0];
    expect(capstickRange(water, type, 4)).toBe(Math.round(blockDie(water) / 4));
    // The last face of the die gives the last Pokémon; the first of the bonus range, one of the type sought.
    const faces = blockDie(plain) + 15;
    expect(drawEncounterSlot(plain, "Fée", 4, () => (blockDie(plain) - 0.5) / faces)).toMatchObject({ roll: 58, faces, bonus: false, slot: plain.slots.at(-1) });
    const values = [(blockDie(plain) + 0.5) / faces, 0];
    const drawn = drawEncounterSlot(plain, "Fée", 4, () => values.shift()!)!;
    expect(drawn).toMatchObject({ roll: 59, bonus: true });
    expect(drawn.slot).toBe(plain.slots.find((slot) => slot.types.includes("Fée")));
    // The share of each in the bonus range follows its usual one: the last of them at the very end.
    const high = [0.9999, 0.9999];
    expect(drawEncounterSlot(plain, "Fée", 4, () => high.shift()!)!.slot).toBe(plain.slots.filter((slot) => slot.types.includes("Fée")).at(-1));
  });

  it("follow the seasons of France", () => {
    expect(currentSeason(new Date(2026, 2, 19))).toBe("automne-hiver");
    expect(currentSeason(new Date(2026, 2, 20))).toBe("printemps-ete");
    expect(currentSeason(new Date(2026, 8, 21))).toBe("printemps-ete");
    expect(currentSeason(new Date(2026, 8, 22))).toBe("automne-hiver");
    expect(currentSeason(new Date(2026, 11, 27))).toBe("automne-hiver");
  });

  // Written into the migration 0011 while it was not applied, then into the 0015 and the 0016, and now the 0017 (npm run rules:sql); once it is
  // applied, into a new migration.
  it("are written in the migration 0017", () => {
    const migration = readFileSync(MIGRATION, "utf8");
    const expected = withEncounters(migration, encounterSlotsSql(DATA));
    if (process.env.WRITE_RULES === "1" && expected !== migration) writeFileSync(MIGRATION, expected);
    else expect(expected === migration, `Les rencontres de la 0017 ne sont plus celles de src/data/encounters.json : npm run rules:sql (entre « ${ENCOUNTERS_START} » et « ${ENCOUNTERS_END} »).`).toBe(true);
  });
});
