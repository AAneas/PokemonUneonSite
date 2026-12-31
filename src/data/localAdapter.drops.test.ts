import { tellDropStory } from "./dropTesting";
import { LocalAdapter } from "./localAdapter";
import { loadDrops } from "./zoneGoods";

// What the wild Pokémon leave and the workshop of the Regroupement Chantier, in the browser: the same rules and messages as
// the migration 0021 (src/db/drops.db.test.ts tells the same story to the base).

tellDropStory("what the wild Pokémon leave, in the local adapter", async () => {
  const adapter = new LocalAdapter();
  const known = new Set<string>();
  return {
    async as(pseudonyme) {
      // Another tab, without signing out of the one before.
      await (known.has(pseudonyme) ? adapter.signIn(pseudonyme, "") : adapter.signUp(pseudonyme, ""));
      known.add(pseudonyme);
      return adapter;
    },
    async dropsOf(zone, entries) {
      let die = 0;
      const table = entries.map(([item, faces]) => ({ item, emoji: "🎁", min: die + 1, max: (die += faces) }));
      // The same object for every reader of the file.
      (await loadDrops())[zone] = { die, entries: table };
    },
    close: async () => localStorage.clear(),
  };
});
