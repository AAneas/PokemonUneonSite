import { LocalAdapter } from "./localAdapter";
import { withoutDrops } from "./localTesting";
import { tellMapStory } from "./mapTesting";

// The map of the zone of a table, in the browser: the same rights and messages as the migrations 0028 and 0029 (src/db/map.db.test.ts tells
// the same story to the base).

const read = <T>(key: string, fallback: T) => JSON.parse(localStorage.getItem(key) ?? JSON.stringify(fallback)) as T;

tellMapStory("the map of the zone of the local adapter", async () => {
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
    async seenAgo(pseudonyme, minutes) {
      const user = read<Array<{ id: string; pseudonyme: string }>>("capture-styler.users", []).find((one) => one.pseudonyme === pseudonyme)!;
      const at = new Date(Date.now() - minutes * 60_000).toISOString();
      localStorage.setItem("capture-styler.presence", JSON.stringify({ ...read("capture-styler.presence", {}), [user.id]: at }));
    },
    async kept(tableId) {
      const count = (key: string) => read<Array<{ tableId: string }>>(key, []).filter((one) => one.tableId === tableId).length;
      return { places: count("capture-styler.map-places"), maps: count("capture-styler.zone-maps"), pokemon: count("capture-styler.map-pokemon") };
    },
    close: async () => localStorage.clear(),
  };
});
