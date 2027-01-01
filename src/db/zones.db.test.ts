import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { encounterBlock, type EncounterData } from "../data/encounterRules";
import encounters from "../data/encounters.json";
import { clockAt } from "../domain/rules/clock";
import { openTestDatabase, type TestDatabase } from "./testDatabase";

/**
 * Migration 0016 (29/12/2026): the « Baie Citrus » renamed « Baie Sitrus », the encounters of the zones up to the
 * Métropole Igone, and the bonus range of the Capstick. With the role of the public key only.
 */

type Opened = { token: string; user: { id: string } };
type Character = { id: string; items: Array<{ item: string; quantity: number }>; pokemon: Array<{ id: string; heldItem: string | null }> };
type Table = { id: string; inviteCode: string };
type Encounter = { formId: string; types: string[]; season: string; zone: string };

const DATA = encounters as unknown as EncounterData;
let base: TestDatabase;
const call = (name: string, ...values: unknown[]) => base.call(name, ...values);

describe("migration 0016: the zones up to the Métropole Igone and the Capstick", () => {
  let master: Opened;
  let player: Opened;
  let table: Table;
  let iris: Character;
  const read = async () => ((await call("list_table_characters", master.token, table.id)) as Character[]).find((one) => one.id === iris.id)!;

  beforeAll(async () => {
    base = await openTestDatabase();
    master = (await call("sign_up", "Meneuse", "")) as Opened;
    player = (await call("sign_up", "Joueur", "")) as Opened;
    table = (await call("create_table", master.token, "Uneon")) as Table;
    await call("join_table", player.token, table.inviteCode);
    const draft = (await call("create_character", player.token, false, table.id)) as { id: string };
    await call("save_character", player.token, draft.id, { name: "Iris", tableId: table.id, starter: { pokemonId: "U1", sex: "f" } });
    iris = (await call("complete_character", player.token, draft.id, { 5: ["Charge"] })) as Character;
  });
  afterAll(async () => {
    await base.close();
  });

  it("renames the Baie Citrus of the bags, of the Pokémon and of the restore points", async () => {
    await call("add_item", master.token, table.id, iris.id, "Baie Sitrus", 1);
    await base.admin("insert into public.character_items (character_id, item, quantity) values ($1, 'Baie Citrus', 2)", [iris.id]);
    await base.admin("update public.character_pokemon set held_item = 'Baie Citrus' where character_id = $1", [iris.id]);
    const text = readFileSync(resolve(process.cwd(), "supabase/migrations/0016_zones_et_capstick.sql"), "utf8").replace(/\r\n/g, "\n");
    // The part of the names alone, as the whole migration is already applied: it can be played again.
    const part = text.slice(text.indexOf("-- 1. La « Baie Sitrus »"), text.indexOf("-- Comme en 0013."));
    for (const statement of part.split(/;\n/).map((one) => one.trim()).filter((one) => /^(?!--[^\n]*$)[\s\S]*\w/.test(one))) await base.admin(statement);
    const after = await read();
    expect(after.items.filter((line) => /^Baie (Citrus|Sitrus)$/.test(line.item))).toEqual([{ item: "Baie Sitrus", quantity: 3 }]);
    expect(after.pokemon[0].heldItem).toBe("Baie Sitrus");
    // It heals, as before.
    await base.admin("update public.character_pokemon set hp = 1, level = 60 where character_id = $1", [iris.id]);
    await call("use_item", player.token, table.id, iris.id, "Baie Sitrus", after.pokemon[0].id, "Bulbizarre", null);
    expect((await read()).items.find((line) => line.item === "Baie Sitrus")?.quantity).toBe(2);
  });

  it("draws the wild Pokémon of the zones up to the Métropole Igone", async () => {
    await call("set_table_clock", master.token, table.id, clockAt(1, 23));
    for (const [zone, place] of [["V2", "visible"], ["R2", "eau"], ["V3", "eau"], ["R3", "herbes"], ["V4", "visible"]] as const) {
      // The hour of the table counts, not the moment an older page would send (migration 0026).
      const met = (await call("start_encounter", master.token, table.id, zone, place, "jour")) as Encounter;
      expect(met).toMatchObject({ zone, period: "nuit" });
      const block = encounterBlock(DATA[zone], place, "nuit", met.season === "" ? "automne-hiver" : met.season as "automne-hiver")!;
      expect(block.slots.length).toBeGreaterThan(0);
    }
    await call("set_table_clock", master.token, table.id, clockAt(2, 9));
    await expect(call("start_encounter", master.token, table.id, "R3", "eau", "jour")).rejects.toThrow("Aucun Pokémon ne se rencontre ici à ce moment.");
  });

  it("makes a Pokémon of the type sought with the Capstick more likely, for a type of the badges of a character who has it", async () => {
    const seek = (type: string | null) => call("start_encounter", master.token, table.id, "V3", "eau", "jour", type) as Promise<Encounter>;
    const refusal = "Le Capstick n'attire que les types des badges d'un personnage de la table qui l'a.";
    await expect(seek("Eau")).rejects.toThrow(refusal);
    await base.admin("update public.characters set badges = array['Piment'] where id = $1", [iris.id]);
    // The badge without the Capstick does nothing.
    await expect(seek("Eau")).rejects.toThrow(refusal);
    await base.admin("update public.characters set capstick = true where id = $1", [iris.id]);
    const type = ((await base.admin("select unnest(public.badge_types(array['Piment'])) as type")) as Array<{ type: string }>)[0].type;
    await expect(seek("Spectre")).rejects.toThrow(refusal);
    // A block whose usual range hardly ever gives the type: with the last upgrade, a fifth of the results are in the bonus range.
    await base.admin(`insert into public.encounter_slots (zone, place, period, phase, season, sides, roll_min, roll_max, form_id, level, types, restricted, female_ratio)
      values ('MD', 'herbes', '', '', '', 10000, 1, 1, 'U1', 5, array[$1], false, 0.5),
      ('MD', 'herbes', '', '', '', 10000, 2, 10000, 'U4', 5, array['Spectre'], false, 0.5)`, [type]);
    const drawn = async () => {
      let found = 0;
      for (let turn = 0; turn < 150; turn += 1) {
        if ((await call("start_encounter", master.token, table.id, "MD", "herbes", "jour", type) as Encounter).formId === "U1") found += 1;
      }
      return found;
    };
    // The range follows the level of the Capstick (migration 0017): 5 % of the die at first, 25 % with the last upgrade.
    expect((await base.admin("select array_agg(public.capstick_share(level) order by level) as shares from generate_series(-1, 5) level") as Array<{ shares: number[] }>)[0].shares)
      .toEqual([5, 5, 10, 15, 20, 25, 25]);
    await base.admin("update public.characters set capstick_upgrades = 4 where id = $1", [iris.id]);
    // 30 expected in 150.
    expect(await drawn()).toBeGreaterThanOrEqual(8);
    await base.admin("update public.characters set capstick_upgrades = 0 where id = $1", [iris.id]);
    // 7 expected in 150.
    expect(await drawn()).toBeLessThanOrEqual(22);
    // Without a type, the die has its usual range.
    const met = new Set<string>();
    for (let turn = 0; turn < 60 && !met.has("U4"); turn += 1) met.add((await call("start_encounter", master.token, table.id, "MD", "herbes", "jour") as Encounter).formId);
    expect(met.has("U4")).toBe(true);
    await base.admin("delete from public.encounter_slots where zone = 'MD'");
  });

  it("can apply the migration 0017 again", async () => {
    const count = "select count(*)::integer as slots from public.encounter_slots";
    const before = await base.admin(count);
    await base.reapply("0017_scenarios_et_capstick.sql");
    expect(await base.admin(count)).toEqual(before);
  });

  it("follows the scenario of the table, and tells the zones it was in (migration 0017)", async () => {
    const start = (zone: string, place = "herbes") => call("start_encounter", master.token, table.id, zone, place, "jour") as Promise<Encounter & { level: number }>;
    const nobody = "Aucun Pokémon ne se rencontre ici à ce moment.";
    expect((await start("V8")).level).toBeGreaterThanOrEqual(54);
    await expect(start("V9")).rejects.toThrow(nobody);
    await call("set_table_scenario", master.token, table.id, "prologue1");
    expect((await start("V8")).level).toBe(3);
    await call("set_table_scenario", master.token, table.id, "prologue2");
    await expect(start("V8")).rejects.toThrow(nobody);
    expect((await start("V9")).level).toBe(3);
    const zones = (await call("table_zones", player.token, table.id)) as string[];
    expect(zones).toEqual(expect.arrayContaining(["V3", "V8", "V9"]));
    const stranger = (await call("sign_up", "Passant", "")) as Opened;
    await expect(call("table_zones", stranger.token, table.id)).rejects.toThrow("Vous n'êtes pas dans cette table.");
    // Petiaupe, at level 3 whatever the season.
    expect(await base.admin("select distinct level from public.encounter_slots where zone = 'V1' and form_id = 'U529-1'")).toEqual([{ level: 3 }]);
  });
});
