import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ENCOUNTER_ZONES, type EncounterData } from "./encounterRules";
import { groundForms, loadGroundForms, looksLike, type GroundForm } from "./groundItems";
import { GROUND_END, GROUND_START, groundSql, withGround } from "./groundSql";
import type { DropTable } from "./zoneGoods";
import drops from "./drops.json";
import encounters from "./encounters.json";
import items from "./items.json";
import workbook from "./pokedex.json";
import officials from "./officiels.json";

/** The migration the list goes into, while it is not applied (scripts/update-rules-sql.mjs). */
const MIGRATION = resolve(process.cwd(), "supabase/migrations/0030_rencontres_par_personnage.sql");
const NAMES = new Set((items.items as Array<{ name: string }>).map((item) => item.name));
const ids = (list: unknown) => (list as Array<{ id: string }>).map((one) => one.id);

describe("The objects on the ground that are Pokémon", () => {
  it("have the names of the objects of the bags, and Pokémon of the Pokédex, each pair once", async () => {
    const forms = await loadGroundForms();
    const known = new Set([...ids(workbook), ...ids(officials)]);
    expect(forms.filter((one) => !NAMES.has(one.item)).map((one) => one.item)).toEqual([]);
    expect(forms.filter((one) => !known.has(one.formId)).map((one) => one.formId)).toEqual([]);
    expect(new Set(forms.map((one) => `${one.item}|${one.formId}`)).size).toBe(forms.length);
    const of = (item: string) => forms.filter((one) => one.item === item).map((one) => one.formId);
    // « Baies », « Pierre [évolutive] » stand for every one of them; Sapereau never looks like the two rare berries.
    expect(of("Baie Nanab")).toEqual(["U618", "U659", "0819", "U660"]);
    expect(of("Baie Prine")).toEqual(["U660"]);
    expect(of("Os Rare")).toContain("U261");
    for (const stone of ["Pierre Feu", "Pierre Nuit", "Pierre Ovale"]) expect(of(stone)).toContain("U554");
  });

  it("keep the conditions a map can tell, and leave the others out", async () => {
    const forms = await loadGroundForms();
    const told = (item: string, formId: string) => forms.find((one) => one.item === item && one.formId === formId)?.condition;
    expect([told("Pierre Feu", "U703"), told("Pierre Glace", "U703"), told("Os Rare", "U261"), told("Pierre Glace", "U219"), told("Miel", "U415")])
      .toEqual(["chromatique", "non chromatique", "mâle", "Grêle", null]);
    // « gelé », « cape Plante ».
    expect([told("Pierre Glace", "U316"), told("Pierre Plante", "0412")]).toEqual([undefined, undefined]);
    expect(groundForms([{ item: "Miel", pokemon: [{ name: "?", ids: ["U1"], condition: "endormi" }] }], [])).toEqual([]);
    const checks: Array<[GroundForm["condition"], boolean, number | null, Parameters<typeof looksLike>[3], boolean]> = [
      [null, false, 0.5, null, true], ["chromatique", false, 0.5, null, false], ["chromatique", true, 0.5, null, true],
      ["non chromatique", true, 0.5, null, false], ["mâle", false, 1, null, false], ["mâle", false, 0.5, null, true], ["Grêle", false, 0.5, "Pluie", false], ["Grêle", false, 0.5, "Grêle", true],
    ];
    for (const [condition, shiny, females, weather, expected] of checks) expect(looksLike(condition, shiny, females, weather), `${condition} ${shiny} ${females} ${weather}`).toBe(expected);
  });

  it("are met in every zone whose wild Pokémon leave objects", async () => {
    const forms = await loadGroundForms();
    for (const zone of Object.keys(drops as unknown as Record<string, DropTable>)) {
      expect(ENCOUNTER_ZONES.map((one) => one.id)).toContain(zone);
      const here = new Set((encounters as unknown as EncounterData)[zone].blocks.flatMap((block) => block.slots.map((slot) => slot.pokemonId)));
      const found = (drops as unknown as Record<string, DropTable>)[zone].entries.filter((entry) => forms.some((one) => one.item === entry.item && here.has(one.formId)));
      expect(found.length, zone).toBeGreaterThan(0);
    }
  });

  it("are in the migration 0030, written by npm run rules:sql", async () => {
    const sql = groundSql(await loadGroundForms());
    const migration = readFileSync(MIGRATION, "utf8");
    if (process.env.WRITE_RULES) writeFileSync(MIGRATION, withGround(migration, sql));
    const written = readFileSync(MIGRATION, "utf8").replace(/\r\n/g, "\n");
    expect(written.slice(written.indexOf(GROUND_START) + GROUND_START.length + 1, written.indexOf(GROUND_END) - 1)).toBe(sql);
  });
});
