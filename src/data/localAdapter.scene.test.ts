import { afterEach, describe, expect, it } from "vitest";
import { LocalAdapter } from "./localAdapter";
import { tellSceneStory } from "./sceneTesting";

// The scene notes of a table, in the browser: the same rules and messages as the migration 0027 (src/db/scene.db.test.ts tells the
// same story to the base).

const KEY = "capture-styler.scene-notes";
const kept = (tableId: string) => (JSON.parse(localStorage.getItem(KEY) ?? "[]") as Array<{ tableId: string }>).filter((note) => note.tableId === tableId).length;

tellSceneStory("the scene notes of a table of the local adapter", async () => {
  const adapter = new LocalAdapter();
  const known = new Set<string>();
  return {
    async as(pseudonyme) {
      // Another tab, without signing out of the one before.
      await (known.has(pseudonyme) ? adapter.signIn(pseudonyme, "") : adapter.signUp(pseudonyme, ""));
      known.add(pseudonyme);
      return adapter;
    },
    kept: async (tableId) => kept(tableId),
    close: async () => localStorage.clear(),
  };
});

describe("the scene notes the browser keeps", () => {
  afterEach(() => localStorage.clear());

  it("go with a table its last member leaves, and with the account of the only one who was there", async () => {
    const adapter = new LocalAdapter();
    const master = await adapter.signUp("Meneuse", "");
    const [left, alone] = [await adapter.createTable(master.id, "Quittée"), await adapter.createTable(master.id, "Seule")];
    for (const table of [left, alone]) await adapter.saveSceneNote(table.id, null, { scenario: "campagne", zone: "", title: "Mémo", spoken: "", secret: "" }, null);
    const player = await adapter.signUp("Joueuse", "");
    await adapter.joinTable(player.id, left.inviteCode);
    // The creator goes: the first table is left to its player, without a game master, with its notes; the second one is gone.
    await adapter.signIn("Meneuse", "");
    await adapter.deleteAccount();
    expect([kept(left.id), kept(alone.id)]).toEqual([1, 0]);
    // Its last member leaves it: it is gone, and its notes with it.
    await adapter.signIn("Joueuse", "");
    await adapter.leaveTable(left.id);
    expect(kept(left.id)).toBe(0);
    expect(localStorage.getItem(KEY)).toBe("[]");
  });
});
