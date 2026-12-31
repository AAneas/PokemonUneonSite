import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { tellShopStory } from "../data/shopTesting";
import { SupabaseAdapter, type TokenStorage } from "../data/supabaseAdapter";
import { openTestDatabase, type TestDatabase } from "./testDatabase";

/**
 * Migration 0021: the shops, the zone of a table, the journal of the PtdR. The story is the one the local adapter is told
 * (src/data/shopTesting.ts), through the adapter of the site, with the role of the public key only; then what the migration
 * does to a database of before it.
 */

class Browser implements TokenStorage {
  private readonly items = new Map<string, string>();
  getItem = (key: string) => this.items.get(key) ?? null;
  setItem = (key: string, value: string) => { this.items.set(key, value); };
  removeItem = (key: string) => { this.items.delete(key); };
}

tellShopStory("the shops of the base", async () => {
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
    async visitAgo(visitId, minutes) {
      await base.admin("update public.shop_visits set seen_at = now() - make_interval(mins => $2) where id = $1", [visitId, minutes]);
    },
    close: () => base.close(),
  };
});

describe("the migration 0021 on a database of before it", () => {
  let base: TestDatabase;
  beforeAll(async () => {
    base = await openTestDatabase();
  });
  afterAll(async () => {
    await base.close();
  });

  it("opens the journal of the PtdR of each character on its balance, and puts each table where it met its last wild Pokémon", async () => {
    const master = (await base.call("sign_up", "Meneuse", "")) as { token: string; user: { id: string } };
    const tables = (await Promise.all(["Une", "Deux"].map((name) => base.call("create_table", master.token, name)))) as Array<{ id: string }>;
    for (const zone of ["V3", "R1"]) await base.call("start_encounter", master.token, tables[0].id, zone, "herbes", "jour");
    const [character] = await base.admin("insert into public.characters (user_id, npc, draft, sheet, ptdr) values ($1, false, false, '{\"name\":\"Iris\"}', 750) returning id", [master.user.id]);
    await base.admin("delete from public.ptdr_ledger");
    await base.admin("update public.tables set zone = null");
    for (let turn = 0; turn < 2; turn += 1) {
      await base.reapply("0021_boutique.sql");
      expect(await base.admin("select character_id as id, amount::integer, reason, author_id, table_id from public.ptdr_ledger")).toEqual([
        { id: character.id, amount: 750, reason: "opening", author_id: null, table_id: null },
      ]);
      expect(await base.admin("select name, zone from public.tables order by name")).toEqual([{ name: "Deux", zone: null }, { name: "Une", zone: "R1" }]);
    }
    const listed = (await base.call("list_tables", master.token)) as { tables: Array<{ name: string; zone: string }> };
    expect(Object.fromEntries(listed.tables.map((table) => [table.name, table.zone]))).toEqual({ Une: "R1", Deux: "V1" });
  });

  it("keeps the journal and the shops out of reach of the public key", async () => {
    for (const table of ["ptdr_ledger", "shop_items", "resale_prices", "shop_visits", "shop_operations"]) {
      await expect(base.query(`select * from public.${table}`)).rejects.toThrow("permission denied");
    }
  });
});
