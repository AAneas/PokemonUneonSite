import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  blockDie, capstickRange, currentSeason, drawEncounterSlot, ENCOUNTER_ZONES, encounterBlock, encounterZones, fanRange, rareForms, zonesOfScenario, type EncounterBlock, type EncounterData,
} from "./encounterRules";
import { ENCOUNTERS_END, ENCOUNTERS_START, encounterSlotsSql, withEncounters } from "./encounterSql";
import encounters from "./encounters.json";
import evolutions from "./evolutions.json";
import { evolvedForms } from "./localRules";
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

  it("call rare, for the title Pokéfan, a quarter of the evolved Pokémon of the zone and those met nowhere else", async () => {
    const evolved = await evolvedForms();
    const rare = (zone: string, period: "jour" | "nuit", season: "automne-hiver" | "printemps-ete" = "automne-hiver") =>
      [...rareForms(DATA, zone, encounterBlock(DATA[zone], "herbes", period, season)!, evolved)].sort();
    // 20 evolved Pokémon in the Plaine Conscience by day: the five least likely, and a sixth one as likely as the fifth. And those met there
    // only, evolved or not, Shaymin among them.
    expect(rare("R1", "jour")).toEqual(["U18", "U221", "U832", "U754", "U421", "U400", "U915", "U16", "U674", "U434", "U946-1", "U906", "U17", "U492"].sort());
    // A Pokémon is the same one whatever its sex and the hour: Évoli de jour and Tournegrin femelle are met elsewhere, by night or male.
    const meadow = rare("V2", "jour", "printemps-ete");
    expect(encounterBlock(DATA.V2, "herbes", "jour", "printemps-ete")!.slots.map((slot) => slot.pokemonId)).toEqual(expect.arrayContaining(["U133J", "U191f", "U787"]));
    expect(meadow).not.toContain("U133J");
    expect(meadow).not.toContain("U191f");
    expect(meadow).toContain("U787");
    // Conjurat and Compignoble have the same number but are two Pokémon.
    expect(rare("V4", "jour")).toContain("U925J");

    const block = (shares: Record<string, number>): EncounterBlock => {
      let roll = 0;
      return { scenario: null, place: "herbes", period: null, phase: null, season: null, label: "Essai", sides: 100,
        slots: Object.entries(shares).map(([pokemonId, share]) => ({ min: roll + 1, max: (roll += share), pokemonId, level: 5, types: ["Normal"], restricted: false, femaleRatio: 0.5 })) };
    };
    const found = (shares: Record<string, number>, grown: string[], elsewhere = Object.keys(shares)) => {
      const here = block(shares);
      const data = { A: { name: "Ici", blocks: [here] }, B: { name: "Ailleurs", blocks: [block(Object.fromEntries(elsewhere.map((id) => [id, 1])))] } };
      const ids = rareForms(data, "A", here, new Set(grown));
      return { ids: [...ids], range: fanRange(here, ids) };
    };
    const shares = { U1: 1, U2: 2, U3: 3, U4: 3, U5: 5, U6: 6, U7: 7, U8: 8, U9: 9, U10: 16 };
    // Two of eight, whatever those that do not come from an evolution; a third one has the share of the second.
    expect(found(shares, ["U2", "U3", "U4", "U5", "U6", "U7", "U8", "U9"])).toEqual({ ids: ["U2", "U3", "U4"], range: 10 });
    // One at least; then those met nowhere else only; then none, and no bonus range.
    expect(found(shares, ["U9", "U10"]).ids).toEqual(["U9"]);
    expect(found(shares, [], ["U2", "U3", "U4", "U5", "U6", "U7", "U8", "U9"]).ids).toEqual(["U1", "U10"]);
    expect(found(shares, [])).toEqual({ ids: [], range: 0 });
  });

  it("make the rare Pokémon of the tall grass more likely for the title Pokéfan", async () => {
    const evolved = await evolvedForms();
    for (const [id, zone] of Object.entries(DATA)) {
      for (const block of zone.blocks) {
        const rare = rareForms(DATA, id, block, evolved);
        // « d140 au lieu de d120 », for the tall grass only, where every zone has some.
        expect(fanRange(block, rare), `${id} ${block.label}`).toBe(block.place === "herbes" ? Math.round(blockDie(block) / 6) : 0);
      }
    }
    const grass = encounterBlock(DATA.R1, "herbes", "jour", "automne-hiver")!;
    const rare = rareForms(DATA, "R1", grass, evolved);
    const rareSlots = grass.slots.filter((slot) => rare.has(slot.pokemonId));
    const [die, fan] = [blockDie(grass), fanRange(grass, rare)];
    const roll = (values: number[], type: string | null = null, level = 0, aimed: ReadonlySet<string> | undefined = rare) => drawEncounterSlot(grass, type, level, () => values.shift()!, aimed)!;
    expect(roll([(die - 0.5) / (die + fan)])).toMatchObject({ roll: die, faces: die + fan, bonus: false, slot: grass.slots.at(-1) });
    expect(roll([(die + 0.5) / (die + fan), 0])).toMatchObject({ roll: die + 1, bonus: true, slot: rareSlots[0] });
    expect(roll([0.9999, 0.9999]).slot).toBe(rareSlots.at(-1));
    expect(drawEncounterSlot(grass, null, 0, () => 0.9999)).toMatchObject({ faces: die, bonus: false });
    // After the range of the Capstick, both counting.
    const sought = capstickRange(grass, "Plante", 4);
    const faces = die + sought + fan;
    expect(roll([(die + sought - 0.5) / faces, 0], "Plante", 4).slot.types).toContain("Plante");
    expect(roll([(die + sought + 0.5) / faces, 0], "Plante", 4)).toMatchObject({ faces, bonus: true, slot: rareSlots[0] });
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
