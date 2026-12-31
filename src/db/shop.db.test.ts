import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ItemInfo } from "../data/itemsData";
import { resalePrices, type PricedMove } from "../data/shopPrices";
import { tellShopStory } from "../data/shopTesting";
import { SupabaseAdapter, type TokenStorage } from "../data/supabaseAdapter";
import type { DropTable, ZoneShops } from "../data/zoneGoods";
import moves from "../data/capacites.json";
import officialMoves from "../data/capacitesOfficiels.json";
import drops from "../data/drops.json";
import items from "../data/items.json";
import shops from "../data/shops.json";
import { openTestDatabase, type TestDatabase } from "./testDatabase";

/**
 * Migrations 0021 to 0023: the shops, the zone of a table, the journal of the PtdR, the objects made at the workshop. The story
 * is the one the local adapter is told (src/data/shopTesting.ts), through the adapter of the site, with the role of the public
 * key only; then what the migrations do to a database of before them.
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
    close: () => base.close(),
  };
});

describe("the migrations 0021 to 0023 on a database of before them", () => {
  let base: TestDatabase;
  beforeAll(async () => {
    base = await openTestDatabase();
  });
  afterAll(async () => {
    await base.close();
  });
  /** What the shops sell and give, and what the wild Pokémon leave: in the base, then in the files the site reads. */
  const inBase = async () => ({
    goods: (await base.admin("select zone, shop, rank, item, price, pokemon_id, level, shiny from public.shop_items")).map((row) => Object.values(row)),
    resale: (await base.admin("select item, price, bonus_at, crafted_price from public.resale_prices")).map((row) => Object.values(row)),
    drops: (await base.admin("select zone, first, last, item from public.zone_drops")).map((row) => Object.values(row)),
  });
  const inFiles = () => {
    const zones = shops as unknown as Record<string, ZoneShops>;
    const priced = [officialMoves, moves].flatMap((file) => (file as unknown as { moves: PricedMove[] }).moves);
    return {
      goods: Object.entries(zones).flatMap(([zone, { shops: list }]) => list.flatMap(({ name, entries }) =>
        entries.map((one, index) => [zone, name, index + 1, one.item, one.price, one.pokemonId ?? null, one.level ?? null, one.shiny === true]))),
      resale: resalePrices(items.items as unknown as ItemInfo[], zones, priced).map((one) => [one.item, one.price, one.bonusAt, one.craftedPrice]),
      drops: Object.entries(drops as unknown as Record<string, DropTable>).flatMap(([zone, { entries }]) => entries.map((one) => [zone, one.min, one.max, one.item])),
    };
  };
  const sorted = (lists: Record<string, unknown[][]>) => Object.fromEntries(Object.entries(lists).map(([name, rows]) => [name, rows.map((row) => JSON.stringify(row)).sort()]));

  it("holds the goods, the prices and the objects left that the site shows", async () => {
    // Not the same any more: put the difference in a new migration (src/data/shopSql.ts writes the lines).
    expect(sorted(await inBase())).toEqual(sorted(inFiles()));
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

  it("goes from what the 0021 left to the 0022, then to the 0023: the goods and the prices, no object made yet, only the visits without news over", async () => {
    // The test before put the 0021 back: the base is as it was before the 0022, but for its columns.
    expect(sorted(await inBase()).drops.some((row) => row.includes("CT (diverses)"))).toBe(true);
    const [table] = await base.admin("select id from public.tables where name = 'Une'");
    const [iris] = await base.admin("select id, user_id from public.characters");
    const [noe] = await base.admin("insert into public.characters (user_id, npc, draft, sheet) values ($1, true, false, '{\"name\":\"Noé\"}') returning id", [iris.user_id]);
    await base.admin("insert into public.character_items (character_id, item, quantity) values ($1, 'Potion', 3)", [iris.id]);
    for (const [character, shop, minutes] of [[iris.id, "Marché", 120], [noe.id, "Boutique", 5]]) {
      await base.admin("insert into public.shop_visits (table_id, character_id, user_id, zone, shop, seen_at) values ($1, $2, $3, 'V1', $4, now() - make_interval(mins => $5))",
        [table.id, character, iris.user_id, shop, minutes]);
    }
    for (let turn = 0; turn < 2; turn += 1) {
      await base.reapply("0022_magasin_et_objets_fabriques.sql");
      expect(await base.admin("select item, quantity, crafted from public.character_items")).toEqual([{ item: "Potion", quantity: 3, crafted: 0 }]);
      expect(await base.admin("select shop, closed_at is null as open from public.shop_visits order by shop")).toEqual([{ shop: "Boutique", open: true }, { shop: "Marché", open: false }]);
    }
    // Made, and a Pokémon bought, before the 0023: worth the cheapest recipe, and the purchase may still be undone.
    await base.admin("insert into public.character_items (character_id, item, quantity, crafted) values ($1, 'Super Ball', 3, 2)", [iris.id]);
    await base.admin("insert into public.shop_operations (table_id, character_id, zone, shop, kind, lines, total, bought_pokemon, first_owned) values ($1, $2, 'V4', 'Boutique', 'purchase', '[]', 10, $2, 'U479')", [table.id, iris.id]);
    for (let turn = 0; turn < 2; turn += 1) {
      await base.reapply("0023_valeur_des_objets_fabriques_et_motisma.sql");
      expect(sorted(await inBase())).toEqual(sorted(inFiles()));
      expect(await base.admin("select item, crafted, crafted_values from public.character_items order by item")).toEqual([
        { item: "Potion", crafted: 0, crafted_values: {} }, { item: "Super Ball", crafted: 2, crafted_values: { 300: 2 } },
      ]);
      expect(await base.admin("select bought from public.shop_operations")).toEqual([{ bought: { pokemon: [iris.id], owned: ["U479"], shiny: [] } }]);
    }
  });

  it("keeps the journal and the shops out of reach of the public key", async () => {
    for (const table of ["ptdr_ledger", "shop_items", "resale_prices", "shop_visits", "shop_operations"]) {
      await expect(base.query(`select * from public.${table}`)).rejects.toThrow("permission denied");
    }
  });
});
