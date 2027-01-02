import { afterEach, vi } from "vitest";
import { tellEncounterStory } from "./encounterTesting";
import { LocalAdapter } from "./localAdapter";
import { layOnGround } from "./localTesting";

// The encounters of a table, one by character, and what a character does with what is in sight, in the browser: the same rights and messages
// as the migration 0030 (src/db/encounters.db.test.ts tells the same story to the base).

const read = <T>(key: string, fallback: T) => JSON.parse(localStorage.getItem(key) ?? JSON.stringify(fallback)) as T;

afterEach(() => vi.restoreAllMocks());

tellEncounterStory("the encounters of the local adapter", async () => {
  const adapter = new LocalAdapter();
  const known = new Set<string>();
  const next = async (value: number) => {
    // A value that no call took does not wait for the one after.
    vi.restoreAllMocks();
    vi.spyOn(Math, "random").mockReturnValueOnce(value);
  };
  return {
    async as(pseudonyme) {
      // Another tab, without signing out of the one before.
      await (known.has(pseudonyme) ? adapter.signIn(pseudonyme, "") : adapter.signUp(pseudonyme, ""));
      known.add(pseudonyme);
      return adapter;
    },
    ground: async (tableId, item) => layOnGround(tableId, item),
    disguised: (yes) => next(yes ? 0 : 0.99),
    rolls: (value) => next((value - 0.5) / 100),
    async seenAgo(pseudonyme, minutes) {
      const user = read<Array<{ id: string; pseudonyme: string }>>("capture-styler.users", []).find((one) => one.pseudonyme === pseudonyme)!;
      const at = new Date(Date.now() - minutes * 60_000).toISOString();
      localStorage.setItem("capture-styler.presence", JSON.stringify({ ...read("capture-styler.presence", {}), [user.id]: at }));
    },
    close: async () => localStorage.clear(),
  };
});
