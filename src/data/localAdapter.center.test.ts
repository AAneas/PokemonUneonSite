import { describe, expect, it } from "vitest";
import { tellCenterStory } from "./centerTesting";
import { LocalAdapter } from "./localAdapter";
import { loadShops } from "./zoneGoods";
import { CENTER_ZONES } from "./zoneNames";

// The Centre Pokémon and the PC, in the browser: the same rules and messages as the migration 0024 (src/db/center.db.test.ts
// tells the same story to the base).

const read = <T>(key: string, fallback: T) => JSON.parse(localStorage.getItem(key) ?? JSON.stringify(fallback)) as T;
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

tellCenterStory("the Centre Pokémon and the PC of the local adapter", async () => {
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
    async pointsAgo(minutes) {
      const points = read<Array<Record<string, unknown>>>("capture-styler.restore-points", []);
      localStorage.setItem("capture-styler.restore-points", JSON.stringify(points.map((point) => ({ ...point, createdAt: ago(minutes) }))));
    },
    close: async () => localStorage.clear(),
  };
});

describe("the zones that have a Centre Pokémon", () => {
  it("are those where the workbook places one", async () => {
    const zones = Object.entries(await loadShops()).filter(([, { places }]) => places.some((place) => place.name === "Centre Pokémon"));
    expect(zones.map(([zone]) => zone)).toEqual(CENTER_ZONES);
  });
});
