import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { tellMapStory } from "../data/mapTesting";
import { SupabaseAdapter, type TokenStorage } from "../data/supabaseAdapter";
import { LAST_SPOT, MAP_WEATHERS, MAP_WEIGHT_MAX } from "../domain/map/mapRules";
import { MAP_MAX } from "../domain/map/zoneMap";
import { isRoute, ZONES } from "../data/zoneNames";
import { openTestDatabase, type TestDatabase } from "./testDatabase";

/**
 * Migrations 0028 and 0029: the map of the zone of a table, its weather, what it visited, its Pokémon in sight. The story is the one the
 * local adapter is told (src/data/mapTesting.ts), through the adapter of the site, with the role of the public key only; then what a table
 * of before the migrations is given.
 */

class Browser implements TokenStorage {
  private readonly items = new Map<string, string>();
  getItem = (key: string) => this.items.get(key) ?? null;
  setItem = (key: string, value: string) => { this.items.set(key, value); };
  removeItem = (key: string) => { this.items.delete(key); };
}

tellMapStory("the map of the zone of the base", async () => {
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
    async seenAgo(pseudonyme, minutes) {
      await base.admin("update public.sessions s set seen_at = now() - make_interval(mins => $2) from public.profiles p where p.id = s.user_id and p.pseudonyme = $1", [pseudonyme, minutes]);
    },
    async kept(tableId) {
      const [row] = await base.admin("select (select count(*) from public.map_places where table_id = $1)::integer as places,"
        + " (select count(*) from public.zone_maps where table_id = $1)::integer as maps,"
        + " (select count(*) from public.map_pokemon where table_id = $1)::integer as pokemon,"
        + " (select count(*) from public.map_items where table_id = $1)::integer as items", [tableId]);
      return row as { places: number; maps: number; pokemon: number; items: number };
    },
    close: () => base.close(),
  };
});

describe("the migrations 0028 and 0029 on a base that was already used", () => {
  let base: TestDatabase;
  beforeAll(async () => {
    base = await openTestDatabase();
  });
  afterAll(async () => {
    await base.close();
  });

  it("knows where a table of before it went: its journal, its encounters, its restore points", async () => {
    const adapter = new SupabaseAdapter(base.rpc, { storage: new Browser() });
    const master = await adapter.signUp("Meneuse", "");
    const table = await adapter.createTable(master.id, "Uneon");
    const other = await adapter.createTable(master.id, "Autre");
    await adapter.setTableZone(table.id, "R1");
    await base.admin("insert into public.table_encounters (table_id, zone, place, period, season, form_id, level, max_hp, state)"
      + " select $1, 'V2', 'herbes', 'jour', '', f.form_id, 5, 20, 'ended' from public.pokemon_forms f limit 1", [table.id]);
    await base.admin("insert into public.restore_points (table_id, reason, payload, snapshot)"
      + " values ($1, 'zone', '{\"from\": \"D3\", \"to\": \"V1\"}', '{}')", [table.id]);
    // As a base the first version of this migration was given to, or none: pasting it, twice if need be, changes nothing else.
    await base.admin("update public.tables set visited = '{}'");
    await base.reapply("0028_carte_de_zone.sql");
    await base.reapply("0028_carte_de_zone.sql");
    const visited = async (id: string) => (await adapter.tableMap(id)).visited;
    expect(await visited(table.id)).toEqual(["D3", "R1", "V1", "V2"]);
    expect(await visited(other.id)).toEqual(["V1"]);
  });

  it("gives a table of before the 0029 its two Pokémon in sight, once however often it is pasted", async () => {
    const adapter = new SupabaseAdapter(base.rpc, { storage: new Browser() });
    const master = await adapter.signUp("Autre meneuse", "");
    const table = await adapter.createTable(master.id, "Uneon");
    await base.admin("delete from public.map_pokemon");
    await base.reapply("0029_pokemon_visibles.sql");
    const first = (await adapter.tableMap(table.id)).pokemon;
    expect(first).toHaveLength(2);
    await base.reapply("0029_pokemon_visibles.sql");
    expect((await adapter.tableMap(table.id)).pokemon).toEqual(first);
  });

  it("has the same Routes as the site, where the first encounter is mandatory", async () => {
    const [{ code }] = await base.admin("select pg_get_functiondef(p.oid) as code from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'search_grass'");
    const rule = /p_zone ~ '([^']+)'/.exec(String(code))![1];
    for (const { id } of ZONES) expect(new RegExp(rule).test(id), id).toBe(isRoute(id));
  });

  it("writes down the same limits as the site", async () => {
    const [{ code }] = await base.admin("select string_agg(pg_get_functiondef(p.oid), '') as code from pg_proc p"
      + " where p.pronamespace = 'public'::regnamespace and p.proname in ('move_on_map', 'search_grass', 'save_zone_map', 'set_table_weather')");
    expect(code).toContain(String(MAP_WEIGHT_MAX));
    expect(code).toContain(`> ${LAST_SPOT}`);
    expect(MAP_MAX).toBeLessThanOrEqual(LAST_SPOT + 1);
    const [{ check }] = await base.admin("select pg_get_constraintdef(oid) as check from pg_constraint"
      + " where conrelid = 'public.tables'::regclass and pg_get_constraintdef(oid) like '%weather%'");
    for (const weather of MAP_WEATHERS) expect(check).toContain(`'${weather}'`);
  });
});
