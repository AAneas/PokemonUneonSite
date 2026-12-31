import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { tellDropStory } from "../data/dropTesting";
import { SupabaseAdapter, type TokenStorage } from "../data/supabaseAdapter";
import { openTestDatabase, type TestDatabase } from "./testDatabase";

/**
 * Migration 0021: what the wild Pokémon leave, and the workshop of the Regroupement Chantier. The story is the one the local
 * adapter is told (src/data/dropTesting.ts), through the adapter of the site, with the role of the public key only; then the
 * draw of the base itself.
 */

class Browser implements TokenStorage {
  private readonly items = new Map<string, string>();
  getItem = (key: string) => this.items.get(key) ?? null;
  setItem = (key: string, value: string) => { this.items.set(key, value); };
  removeItem = (key: string) => { this.items.delete(key); };
}

/** What a zone gives from now on: each object, and its share of the faces of the die. */
async function dropsOf(base: TestDatabase, zone: string, entries: ReadonlyArray<readonly [item: string, faces: number]>) {
  await base.admin("delete from public.zone_drops where zone = $1", [zone]);
  let die = 0;
  for (const [item, faces] of entries) {
    await base.admin("insert into public.zone_drops (zone, first, last, item) values ($1, $2, $3, $4)", [zone, die + 1, die += faces, item]);
  }
}

tellDropStory("what the wild Pokémon leave, in the base", async () => {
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
    dropsOf: (zone, entries) => dropsOf(base, zone, entries),
    close: () => base.close(),
  };
});

describe("the draw of the base", () => {
  let base: TestDatabase;
  let characterId: string;

  beforeAll(async () => {
    base = await openTestDatabase();
    const { user } = (await base.call("sign_up", "Joueur", "")) as { user: { id: string } };
    const [character] = await base.admin("insert into public.characters (user_id, npc, draft, sheet) values ($1, false, false, '{\"name\":\"Iris\"}') returning id", [user.id]);
    characterId = character.id as string;
  });
  afterAll(async () => {
    await base.close();
  });

  const draws = async (zone: string, count: number) =>
    (await base.admin("select public.draw_drop($1, $2) as item from generate_series(1, $3) n", [zone, characterId, count])).map((row) => row.item as string | null);

  it("gives the same object with the same seed", async () => {
    const seeded = async (seed: number) => {
      await base.admin("select setseed($1)", [seed]);
      return draws("V4", 20);
    };
    const first = await seeded(0.42);
    expect(await seeded(0.42)).toEqual(first);
    expect(await seeded(0.43)).not.toEqual(first);
    expect(new Set(first).size).toBeGreaterThan(5);
  });

  it("draws every face of the die, evenly", async () => {
    await dropsOf(base, "V1", [["Baie Oran", 1], ["Miel", 2], ["Potion", 1]]);
    await base.admin("select setseed(0.5)");
    const found = await draws("V1", 4000);
    const share = (item: string) => found.filter((one) => one === item).length / found.length;
    expect(share("Baie Oran")).toBeCloseTo(0.25, 1);
    expect(share("Miel")).toBeCloseTo(0.5, 1);
    expect(share("Potion")).toBeCloseTo(0.25, 1);
    expect(share("Baie Oran") + share("Miel") + share("Potion")).toBe(1);
    // The title Dénicheur: two draws, the rarest kept. It keeps the honey only when both give it.
    await base.admin("update public.characters set title = 'Dénicheur' where id = $1", [characterId]);
    expect((await draws("V1", 4000)).filter((one) => one === "Miel").length / 4000).toBeCloseTo(0.25, 1);
    await base.admin("update public.characters set title = null where id = $1", [characterId]);
  });

  it("gives none in a zone without objects, and leaves alone the encounters of before the migration", async () => {
    expect(await draws("PZ", 3)).toEqual([null, null, null]);
    const master = (await base.call("sign_up", "Meneuse", "")) as { token: string };
    const table = (await base.call("create_table", master.token, "Uneon")) as { id: string };
    const old = (await base.call("start_encounter", master.token, table.id, "V3", "herbes", "jour")) as { id: string };
    await base.call("encounter_action", master.token, old.id, "end");
    const active = (await base.call("start_encounter", master.token, table.id, "V3", "herbes", "jour")) as { id: string };
    await base.admin("alter table public.table_encounters drop column loot");
    for (let turn = 0; turn < 2; turn += 1) {
      await base.reapply("0021_boutique.sql");
      const loot = Object.fromEntries((await base.admin("select id, loot from public.table_encounters")).map((row) => [row.id, row.loot]));
      expect(loot).toEqual({ [old.id]: { item: null }, [active.id]: null });
    }
  });

  it("keeps the objects of the zones out of reach of the public key", async () => {
    await expect(base.query("select * from public.zone_drops")).rejects.toThrow("permission denied");
    for (const call of ["draw_drop('V1', gen_random_uuid())", "leave_drop(gen_random_uuid(), gen_random_uuid(), gen_random_uuid())"]) {
      await expect(base.query(`select public.${call}`)).rejects.toThrow("permission denied");
    }
  });
});
