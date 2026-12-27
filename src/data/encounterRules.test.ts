import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { currentSeason, ENCOUNTER_ZONES, encounterBlock, encounterZones, type EncounterData } from "./encounterRules";
import { ENCOUNTERS_END, ENCOUNTERS_START, encounterSlotsSql, withEncounters } from "./encounterSql";
import encounters from "./encounters.json";
import workbook from "./pokedex.json";

/** The migration the encounters go into, while it is not applied (scripts/update-rules-sql.mjs). */
const MIGRATION = resolve(process.cwd(), "supabase/migrations/0011_export_propositions_restauration.sql");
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
        expect(next - 1 + zone.capstickBonus).toBe(block.sides);
      }
    }
  });

  it("give Bourg Saint Fines-Herbes, its places, and the block of each moment and season", () => {
    expect(encounterZones(DATA)).toEqual([{ id: "V1", name: "Bourg Saint Fines-Herbes", places: ["herbes", "visible", "eau"] }]);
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
  });

  it("follow the seasons of France", () => {
    expect(currentSeason(new Date(2026, 2, 19))).toBe("automne-hiver");
    expect(currentSeason(new Date(2026, 2, 20))).toBe("printemps-ete");
    expect(currentSeason(new Date(2026, 8, 21))).toBe("printemps-ete");
    expect(currentSeason(new Date(2026, 8, 22))).toBe("automne-hiver");
    expect(currentSeason(new Date(2026, 11, 27))).toBe("automne-hiver");
  });

  // Written into the migration 0011 while it is not applied (npm run rules:sql); once it is, into a new migration.
  it("are written in the migration 0011", () => {
    const migration = readFileSync(MIGRATION, "utf8");
    const expected = withEncounters(migration, encounterSlotsSql(DATA));
    if (process.env.WRITE_RULES === "1" && expected !== migration) writeFileSync(MIGRATION, expected);
    else expect(expected === migration, `Les rencontres de la 0011 ne sont plus celles de src/data/encounters.json : npm run rules:sql (entre « ${ENCOUNTERS_START} » et « ${ENCOUNTERS_END} »).`).toBe(true);
  });
});
