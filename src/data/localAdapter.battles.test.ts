import { tellBattleStory } from "./battleTesting";
import { LocalAdapter } from "./localAdapter";

// The fights followed by the players, in the browser: the same rules and messages as the migration 0018
// (src/db/battles.db.test.ts tells the same story to the base).

tellBattleStory("the fights of the table of the local adapter", async () => {
  const adapter = new LocalAdapter();
  const known = new Set<string>();
  return {
    async as(pseudonyme) {
      await adapter.signOut();
      await (known.has(pseudonyme) ? adapter.signIn(pseudonyme, "") : adapter.signUp(pseudonyme, ""));
      known.add(pseudonyme);
      return adapter;
    },
    async endedAgo(battleId, minutes) {
      const key = "capture-styler.battles";
      const battles = JSON.parse(localStorage.getItem(key) ?? "[]") as Array<{ id: string; endedAt: string }>;
      battles.find((battle) => battle.id === battleId)!.endedAt = new Date(Date.now() - minutes * 60_000).toISOString();
      localStorage.setItem(key, JSON.stringify(battles));
    },
    close: async () => localStorage.clear(),
  };
});
