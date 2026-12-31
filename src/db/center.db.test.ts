import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { tellCenterStory } from "../data/centerTesting";
import { SupabaseAdapter, type TokenStorage } from "../data/supabaseAdapter";
import { CENTER_ZONES, ZONES } from "../data/zoneNames";
import { openTestDatabase, type TestDatabase } from "./testDatabase";

/**
 * Migration 0024: the Centre Pokémon and the PC. The story is the one the local adapter is told (src/data/centerTesting.ts),
 * through the adapter of the site, with the role of the public key only.
 */

class Browser implements TokenStorage {
  private readonly items = new Map<string, string>();
  getItem = (key: string) => this.items.get(key) ?? null;
  setItem = (key: string, value: string) => { this.items.set(key, value); };
  removeItem = (key: string) => { this.items.delete(key); };
}

tellCenterStory("the Centre Pokémon and the PC of the base", async () => {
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
    async pointsAgo(minutes) {
      await base.admin("update public.restore_points set created_at = now() - make_interval(mins => $1)", [minutes]);
    },
    close: () => base.close(),
  };
});

describe("the zones that have a Centre Pokémon, in the base", () => {
  let base: TestDatabase;
  beforeAll(async () => {
    base = await openTestDatabase();
  });
  afterAll(async () => {
    await base.close();
  });

  it("are those of the site", async () => {
    const rows = await base.admin("select z as zone, public.has_center(z) as center from unnest($1::text[]) z", [ZONES.map((zone) => zone.id)]);
    expect(rows.filter((row) => row.center).map((row) => row.zone)).toEqual(CENTER_ZONES);
    expect((await base.admin("select public.has_center(null) as center"))[0].center).toBe(false);
  });
});
