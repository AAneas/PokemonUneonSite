import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { blockDie, encounterBlock, fanRange, rareForms, type EncounterData } from "../data/encounterRules";
import encounters from "../data/encounters.json";
import { tellEncounterStory } from "../data/encounterTesting";
import { GROUND_CHANCE, loadGroundForms } from "../data/groundItems";
import { evolvedForms } from "../data/localRules";
import { SupabaseAdapter, type TokenStorage } from "../data/supabaseAdapter";
import { MOST_IN_SIGHT } from "../domain/map/mapRules";
import { clockAt } from "../domain/rules/clock";
import { CAPSTICK_BONUSES, capstickRefusal, NANAB_BONUS } from "../domain/rules/capture";
import { openTestDatabase, type TestDatabase } from "./testDatabase";

/**
 * Migration 0030: the encounters of a table, one by character, and what a character does with what is in sight on the map. The story is the
 * one the local adapter is told (src/data/encounterTesting.ts), through the adapter of the site, with the role of the public key only; then
 * the rules the base and the site both hold, and what the migration does to a base that was already used.
 */

class Browser implements TokenStorage {
  private readonly items = new Map<string, string>();
  getItem = (key: string) => this.items.get(key) ?? null;
  setItem = (key: string, value: string) => { this.items.set(key, value); };
  removeItem = (key: string) => { this.items.delete(key); };
}

tellEncounterStory("the encounters of the base", async () => {
  const base = await openTestDatabase();
  const adapters = new Map<string, SupabaseAdapter>();
  return {
    async as(pseudonyme) {
      const known = adapters.get(pseudonyme);
      if (known) return known;
      const adapter = new SupabaseAdapter(base.rpc, { storage: new Browser() });
      await adapter.signUp(pseudonyme, "");
      adapters.set(pseudonyme, adapter);
      return adapter;
    },
    async ground(tableId, item) {
      await base.admin("insert into public.map_items (table_id, zone, day, item) values ($1, public.table_zone($1), public.table_day($1), $2)"
        + " on conflict (table_id, zone, day) do update set item = excluded.item, taken_at = null, taken_by = null", [tableId, item]);
    },
    async disguised(yes) {
      await base.admin(`create or replace function public.ground_chance() returns numeric language sql immutable set search_path = public, pg_temp as $$ select ${yes ? "1.0" : "0.0"} $$`);
    },
    async rolls(value) {
      // The first draw after a seed is always the same: one that gives this roll.
      for (let seed = 0; seed < 5000; seed += 1) {
        await base.admin("select setseed($1)", [seed / 5000]);
        const [{ roll }] = await base.admin("select floor(random() * 100)::integer + 1 as roll");
        if (roll !== value) continue;
        await base.admin("select setseed($1)", [seed / 5000]);
        return;
      }
      throw new Error("Aucune graine ne donne ce résultat.");
    },
    async seenAgo(pseudonyme, minutes) {
      await base.admin("update public.sessions s set seen_at = now() - make_interval(mins => $2) from public.profiles p where p.id = s.user_id and p.pseudonyme = $1", [pseudonyme, minutes]);
    },
    close: () => base.close(),
  };
});

describe("the rules of the encounters, in the base and on the site", () => {
  const DATA = encounters as unknown as EncounterData;
  let base: TestDatabase;
  let adapter: SupabaseAdapter;
  let tableId: string;
  let iris: string;

  beforeAll(async () => {
    base = await openTestDatabase();
    adapter = new SupabaseAdapter(base.rpc, { storage: new Browser() });
    const { id } = await adapter.signUp("Meneuse", "");
    tableId = (await adapter.createTable(id, "Uneon")).id;
    const draft = await adapter.createCharacter({ tableId });
    await adapter.saveCharacter(draft.id, { ...draft.sheet, name: "Iris", tableId, starter: { pokemonId: "U1", nickname: "", sex: "f", shiny: false } });
    iris = (await adapter.completeCharacter(draft.id, { 5: ["Charge"] })).id;
    await adapter.setTableClock(tableId, clockAt(1, 9));
  });
  afterAll(async () => {
    await base.close();
  });

  it("have the same rare Pokémon, bonuses and refusals", async () => {
    const rows = await base.admin("select zone, place, scenario, period, phase, season, public.rare_forms(array_agg(s)) as forms from public.encounter_slots s"
      + " group by zone, place, scenario, period, phase, season");
    const key = (...parts: unknown[]) => parts.map((part) => part ?? "").join("|");
    const inBase = new Map(rows.map((row) => [key(row.zone, row.place, row.scenario, row.period, row.phase, row.season), row.forms as string[]]));
    const blocks = Object.entries(DATA).flatMap(([zone, { blocks: all }]) => all.map((block) => ({ zone, ...block })));
    expect(inBase.size).toBe(blocks.length);
    const evolved = await evolvedForms();
    for (const block of blocks) {
      const forms = [...rareForms(DATA, block.zone, block, evolved)];
      const found = inBase.get(key(block.zone, block.place, block.scenario, block.period, block.phase, block.season));
      expect([...(found ?? ["bloc absent"])].sort(), `${block.zone} ${block.label}`).toEqual(forms.sort());
    }
    const [{ bonuses }] = await base.admin("select array_agg(public.capstick_bonus(level) order by level) as bonuses from generate_series(0, 4) level");
    expect(bonuses).toEqual([...CAPSTICK_BONUSES]);
    for (const upgrades of [0, 1, 2, 3, 4]) {
      for (const types of [["Normal"], ["Vol"], ["Feu", "Vol"], ["Eau", "Sol"]]) {
        for (const water of [false, true]) {
          for (const restricted of [false, true]) {
            const [{ refusal }] = await base.admin("select public.capstick_refusal($1, $2, $3, $4) as refusal", [upgrades, types, water, restricted]);
            expect(refusal, JSON.stringify({ upgrades, types, water, restricted })).toBe(capstickRefusal(upgrades, { types, water, restricted }));
          }
        }
      }
    }
    const [{ chance, feed, attract }] = await base.admin("select public.ground_chance()::float as chance,"
      + " pg_get_functiondef('public.feed_pokemon(text, uuid, uuid, uuid)'::regprocedure) as feed, pg_get_functiondef('public.attract_pokemon(uuid, uuid)'::regprocedure) as attract");
    expect(chance).toBe(GROUND_CHANCE);
    expect(feed).toContain(`bonus + ${NANAB_BONUS}`);
    expect(attract).toContain(`>= ${MOST_IN_SIGHT}`);
  });

  it("draw a rare Pokémon of the tall grass more often for a Pokéfan", async () => {
    const draws = async (place: string, count = 3000) => (await base.admin("select (public.draw_pokemon($1, 'R1', $2, null, $3)).form_id as id from generate_series(1, $4)", [tableId, place, iris, count])).map((row) => row.id as string);
    const share = async (place: "herbes" | "visible", count?: number) => {
      const block = encounterBlock(DATA.R1, place, "jour", (await base.admin("select public.current_season() as season"))[0].season as "automne-hiver", false)!;
      const rare = rareForms(DATA, "R1", block, await evolvedForms());
      const usual = block.slots.reduce((sum, slot) => sum + (rare.has(slot.pokemonId) ? slot.max - slot.min + 1 : 0), 0);
      const found = await draws(place, count);
      return { found: found.filter((id) => rare.has(id)).length / found.length, usual: usual / blockDie(block), fan: (usual + fanRange(block, rare)) / (blockDie(block) + fanRange(block, rare)) };
    };
    await base.admin("select setseed(0.5)");
    const before = await share("herbes");
    expect(Math.abs(before.found - before.usual)).toBeLessThan(0.03);
    await adapter.updateCharacter(tableId, iris, { title: "Pokéfan" });
    // Fewer of them: each finds the rare Pokémon of the zone again.
    const after = await share("herbes", 1000);
    expect(after.fan).toBeGreaterThan(before.usual + 0.1);
    expect(Math.abs(after.found - after.fan)).toBeLessThan(0.04);
    const seen = await share("visible");
    expect(Math.abs(seen.found - seen.usual)).toBeLessThan(0.03);
  });

  it("give to an object on the ground only the Pokémon of the zone that look like it, as often as they are met there", async () => {
    const ground = async (item: string, count = 400) => (await base.admin("select to_jsonb(public.draw_ground($1, 'R1', $3)) as one from generate_series(1, $2)", [tableId, count, item]))
      .map((row) => row.one as { form_id: string | null; restricted: boolean; shiny: boolean });
    const forms = await loadGroundForms();
    for (const item of ["Baie Ceriz", "Pierre Plante", "Épice bonus"]) {
      const found = new Set((await ground(item)).map((row) => row.form_id));
      expect([...found].filter((id) => !forms.some((one) => one.item === item && one.formId === id)), item).toEqual([]);
      expect(found.size, item).toBeGreaterThan(1);
    }
    expect((await ground("Rappel", 5)).map((row) => row.form_id)).toEqual([null, null, null, null, null]);
    for (const row of await ground("Potion", 20)) expect(row).toMatchObject({ form_id: "U223", restricted: false, shiny: false });
  });

  it("draw again only what the map of the day lacks", async () => {
    const here = "m.table_id = $1 and m.zone = public.table_zone($1) and m.day = public.table_day($1)";
    const there = () => base.admin(`select m.n, m.id from public.map_pokemon m where ${here} and m.n is not null order by m.n`, [tableId]);
    const objects = () => base.admin(`select m.id from public.map_items m where ${here}`, [tableId]);
    const [first, second] = await there();
    const ground = await objects();
    await base.admin("delete from public.map_pokemon where id = $1", [second.id]);
    await base.admin("select public.fill_map($1)", [tableId]);
    const now = await there();
    expect(now.map((one) => one.n)).toEqual([1, 2]);
    expect(now[0].id).toBe(first.id);
    expect(ground).toHaveLength(1);
    expect(await objects()).toEqual(ground);
  });

  it("keep their own encounter to the tables of before, whatever number of times the migration is pasted", async () => {
    const met = await adapter.startEncounter(tableId, "R1", "herbes", null, iris);
    const other = await adapter.startEncounter(tableId, "R1", "herbes");
    const map = await adapter.tableMap(tableId);
    await base.reapply("0030_rencontres_par_personnage.sql");
    expect((await adapter.listEncounters(tableId)).map((one) => [one.id, one.state])).toEqual([[met.id, "active"], [other.id, "active"]]);
    expect(await adapter.tableMap(tableId)).toEqual(map);
    // A fight of before knows one encounter only.
    await base.admin("insert into public.table_battles (table_id, kind, title, characters, encounter_id, step, state, shown, orders, writer)"
      + " values ($1, 'rencontre', '', array[$2::uuid], $3, '1:entree', '{}', '{\"fighters\": []}', '{}', 'écran')", [tableId, iris, met.id]);
    await base.admin("update public.table_battles set encounter_ids = '{}'");
    await base.reapply("0030_rencontres_par_personnage.sql");
    expect(await base.admin("select encounter_ids from public.table_battles")).toEqual([{ encounter_ids: [met.id] }]);
  });
});
