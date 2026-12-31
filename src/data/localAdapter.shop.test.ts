import { describe, expect, it } from "vitest";
import { CHARACTERS_KEY, LocalAdapter } from "./localAdapter";
import { tellShopStory } from "./shopTesting";

// The shops and the journal of the PtdR, in the browser: the same rules and messages as the migration 0021
// (src/db/shop.db.test.ts tells the same story to the base).

const read = <T>(key: string, fallback: T) => JSON.parse(localStorage.getItem(key) ?? JSON.stringify(fallback)) as T;
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

tellShopStory("the shops of the local adapter", async () => {
  const adapter = new LocalAdapter();
  const known = new Set<string>();
  return {
    async as(pseudonyme) {
      // Another tab, without signing out of the one before.
      await (known.has(pseudonyme) ? adapter.signIn(pseudonyme, "") : adapter.signUp(pseudonyme, ""));
      known.add(pseudonyme);
      return adapter;
    },
    async seenAgo(pseudonyme, minutes) {
      const user = read<Array<{ id: string; pseudonyme: string }>>("capture-styler.users", []).find((one) => one.pseudonyme === pseudonyme)!;
      localStorage.setItem("capture-styler.presence", JSON.stringify({ ...read("capture-styler.presence", {}), [user.id]: ago(minutes) }));
    },
    async visitAgo(visitId, minutes) {
      const visits = read<Array<{ id: string; seenAt: string }>>("capture-styler.shop-visits", []);
      visits.find((one) => one.id === visitId)!.seenAt = ago(minutes);
      localStorage.setItem("capture-styler.shop-visits", JSON.stringify(visits));
    },
    close: async () => localStorage.clear(),
  };
});

describe("a character this browser kept before the migration 0021", () => {
  it("opens its journal of the PtdR on the balance it has", async () => {
    localStorage.clear();
    const adapter = new LocalAdapter();
    const master = await adapter.signUp("Meneuse", "");
    const table = await adapter.createTable(master.id, "Uneon");
    const draft = await adapter.createCharacter({ npc: false, tableId: table.id });
    const characters = read<Array<{ ptdr: number }>>(CHARACTERS_KEY, []);
    characters[0].ptdr = 1234;
    localStorage.setItem(CHARACTERS_KEY, JSON.stringify(characters));
    localStorage.removeItem("capture-styler.ptdr-ledger");
    expect(await adapter.listPtdr(draft.id, null)).toMatchObject([{ reason: "opening", amount: 1234, balance: 1234, authorName: null, tableName: null }]);
    localStorage.clear();
  });

  it("is no longer connected once signed out", async () => {
    const adapter = new LocalAdapter();
    const master = await adapter.signUp("Meneuse", "");
    const table = await adapter.createTable(master.id, "Uneon");
    await adapter.listTableEvents(0, null);
    await adapter.signOut();
    const player = await adapter.signUp("Joueur", "");
    await adapter.joinTable(player.id, table.inviteCode);
    expect((await adapter.tableShopping(table.id)).masterOnline).toBe(false);
    localStorage.clear();
  });
});
