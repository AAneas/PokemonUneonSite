import { tellClockStory } from "./clockTesting";
import { LocalAdapter } from "./localAdapter";
import { withoutDrops } from "./localTesting";

// The clock of a table, in the browser: the same rules and messages as the migration 0026 (src/db/clock.db.test.ts tells the same story
// to the base).

tellClockStory("the clock of a table of the local adapter", async () => {
  const adapter = new LocalAdapter();
  const known = new Set<string>();
  await withoutDrops();
  return {
    async as(pseudonyme) {
      // Another tab, without signing out of the one before.
      await (known.has(pseudonyme) ? adapter.signIn(pseudonyme, "") : adapter.signUp(pseudonyme, ""));
      known.add(pseudonyme);
      return adapter;
    },
    close: async () => localStorage.clear(),
  };
});
