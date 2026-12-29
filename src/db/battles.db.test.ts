import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { tellBattleStory } from "../data/battleTesting";
import { SupabaseAdapter, type TokenStorage } from "../data/supabaseAdapter";
import { createBattle, playTurn, swapIn, terastallize, type BattleAction, type BattleState } from "../domain/combat/battle";
import { mon, named } from "../domain/combat/fightTesting";
import { seenBattle } from "../domain/combat/sharedBattle";
import { shownOf } from "../domain/combat/shownBattle";
import { EXPERTISES } from "../domain/character";
import { openTestDatabase, type TestDatabase } from "./testDatabase";

/**
 * Migration 0018: the fights followed by the players on their own screen. The story is the one the local adapter is told
 * (src/data/battleTesting.ts), through the adapter of the site, with the role of the public key only; then the base and the
 * site are shown to hide the same things from every reader.
 */

class Browser implements TokenStorage {
  private readonly items = new Map<string, string>();
  getItem = (key: string) => this.items.get(key) ?? null;
  setItem = (key: string, value: string) => { this.items.set(key, value); };
  removeItem = (key: string) => { this.items.delete(key); };
}

tellBattleStory("the fights of the table in the base", async () => {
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
    async endedAgo(battleId, minutes) {
      await base.admin("update public.table_battles set ended_at = now() - make_interval(mins => $2) where id = $1", [battleId, minutes]);
    },
    close: () => base.close(),
  };
});

describe("what the base hides from each reader of a fight", () => {
  let base: TestDatabase;
  const IRIS = "11111111-1111-4111-8111-111111111111";
  const NOE = "22222222-2222-4222-8222-222222222222";
  const SPECIES: Record<string, string> = { a: "U1", r: "U4", c: "U7", b: "U16", d: "U19", s: "U25" };

  beforeAll(async () => {
    base = await openTestDatabase();
    const { user } = (await base.call("sign_up", "Joueur", "")) as { user: { id: string } };
    await base.admin("insert into public.characters (id, user_id, npc, draft, sheet) values ($1, $2, false, false, '{\"name\":\"Iris\"}')", [IRIS, user.id]);
    // Seen, owned, wanted only: this last one is not known.
    await base.admin("insert into public.character_pokedex (character_id, pokemon_id, seen, owned, wanted) values ($1, 'U16', true, false, false), ($1, 'U25', false, false, true)", [IRIS]);
  });
  afterAll(async () => {
    await base.close();
  });

  /** Fights whose journal tells HP in every way: a drain, a clone, a share of the HP, a weather, a poison, a trap. */
  function* states(): Generator<BattleState> {
    const moves = {
      a: ["Vampigraine", "Giga-Sangsue", "Clonage", "Soin"], r: ["Flammèche", "Danse Flammes", "Charge", "Repos"], c: ["Balance", "Pistolet à O", "Anneau Hydro", "Tout ou Rien"],
      b: ["Tempête de Sable", "Tornade", "Damoclès", "Atterrissage"], d: ["Croc Fatal", "Toxik", "Requiem", "Charge"], s: ["Tonnerre", "Cage Éclair", "Vœu", "Charge"],
    };
    let state = createBattle({
      seed: "parité", rosters: { joueurs: { field: 2, chooses: false }, adversaires: { field: 2, chooses: false } },
      combatants: (["a", "c", "r", "b", "d", "s"] as const).map((id) => mon(id, moves[id], {
        owner: id === "a" || id === "r" ? IRIS : id === "c" ? NOE : undefined, waiting: id === "r" || id === "s", stats: { hp: 160 }, item: id === "a" ? "Restes" as never : null,
      })),
    });
    yield state;
    state = terastallize(terastallize(state, "a", "Feu"), "d", "Eau");
    yield state;
    for (let turn = 0; turn < 9 && !state.outcome; turn += 1) {
      if (turn === 2 && state.combatants.find((one) => one.id === "a")!.hp > 0) { try { state = swapIn(state, "a", "r"); yield state; } catch { /* Held: it stays. */ } }
      const actions = state.combatants.filter((one) => one.hp > 0 && !one.waiting && !one.fled).map((one, index): BattleAction => {
        const foes = state.combatants.filter((other) => other.side !== one.side && other.hp > 0 && !other.waiting && !other.fled);
        return { kind: "move", actor: one.id, move: (turn + index) % 4, target: foes[turn % foes.length].id };
      });
      state = playTurn(state, actions);
      yield state;
    }
  }

  it("is what the site hides (`seenBattle`), whoever reads", async () => {
    const readers = [
      { master: true, mine: [], character: null }, { master: false, mine: [IRIS], character: IRIS }, { master: false, mine: [NOE], character: NOE },
      { master: false, mine: [IRIS, NOE], character: IRIS }, { master: false, mine: [], character: null }, { master: true, mine: [NOE], character: NOE },
    ];
    let compared = 0;
    let numbers = 0;
    for (const state of states()) {
      const shown = JSON.parse(JSON.stringify(shownOf(state, { characterOf: (one) => one.owner, speciesOf: (one) => SPECIES[one.id], trainers: { [IRIS]: "Iris", [NOE]: "Noé" } }))) as ReturnType<typeof shownOf>;
      numbers += shown.log.filter((line) => line.plain).length;
      for (const { master, mine, character } of readers) {
        for (const { value: expertise } of master ? EXPERTISES.slice(0, 1) : EXPERTISES) {
          const [{ seen }] = await base.admin("select public.battle_shown($1::jsonb, $2::boolean, $3::text::uuid[], $4::text, $5::text::uuid) as seen",
            [JSON.stringify(shown), master, `{${mine.join(",")}}`, expertise, character]);
          expect(seen).toEqual(seenBattle(shown, { master, mine, expertise, knows: (species) => character === IRIS && species === "U16" }));
          compared += 1;
        }
      }
    }
    expect(compared).toBeGreaterThan(150);
    expect(numbers).toBeGreaterThan(20);
  });
});
