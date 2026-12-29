import { describe, expect, it } from "vitest";
import capacitesData from "../data/capacites.json";
import { STRUGGLE, applyBattleItem, createBattle, isActive, playTurn, sendIn, terastallize, withCombatant, type BattleState, type CombatantInput, type Move } from "../domain/combat/battle";
import { act, get, mon, plain } from "../domain/combat/fightTesting";
import type { FightOrders } from "../domain/combat/sharedBattle";
import { ordersOf, type TrainerTools } from "./battleOrders";
import { actionOf, NO_CHOICE } from "./battlePlan";
import { choiceStands, prepareTurn } from "./playerChoices";
import { NO_DRAFT, answers, composed, type Draft } from "./playerDraft";

// What the player of a character may choose at each step of a fight, made by the browser of the game master: it must hold
// nothing that the rules would then refuse, and nothing of what the other side hides.

const tackle = plain("Charge", { power: 40 });
const of = (owner: string, ids: string[], moves: Array<string | Move> = [tackle]): CombatantInput[] =>
  ids.map((id) => ({ ...mon(id, moves, { side: "joueurs", owner, waiting: true }), name: id.toUpperCase() }));

function table(iris: CombatantInput[] = of("iris", ["i1", "i2"], [tackle, "Repos"])): BattleState {
  return createBattle({
    combatants: [...iris, ...of("noé", ["n1", "n2"]), { ...mon("w1", [tackle], { side: "adversaires" }), name: "Premier" }, { ...mon("w2", [tackle], { side: "adversaires" }), name: "Deuxième" },
      { ...mon("w3", [tackle], { side: "adversaires", waiting: true }), name: "Caché" }],
    seed: "essai", rosters: { joueurs: { field: 2, chooses: true }, adversaires: { field: 2, chooses: true } },
  });
}
const tools = (owner: string, change: Partial<TrainerTools> = {}): TrainerTools => ({
  belongs: (one) => one.owner === owner, entries: {}, lookup: () => undefined, distortion: false, duel: false, bag: [], ...change,
});
const ready = (state = table()) => sendIn(sendIn(state, "i1"), "n1");
const iris = (state: BattleState, change?: Partial<TrainerTools>, extra?: Parameters<typeof ordersOf>[2]): FightOrders => ordersOf(state, tools("iris", change), extra);

describe("what a player may choose", () => {
  it("asks for the Pokémon that enters, among those of the character, one each where several share the side", () => {
    expect(iris(table())).toEqual({ asks: "entree", enter: { among: ["i1", "i2"], places: 1 }, leave: "fuir" });
    const one = sendIn(table(), "i1");
    // Iris is on the field: she waits for Noé.
    expect(iris(one)).toEqual({ asks: "rien", why: "Un autre Pokémon doit d'abord entrer en combat." });
    expect(ordersOf(one, tools("noé"))).toMatchObject({ asks: "entree", enter: { among: ["n1", "n2"], places: 1 } });
    expect(iris(table(), { duel: true })).toMatchObject({ leave: "abandonner" });
  });

  it("asks for the two Pokémon of a duo at once, then for the one that is missing", () => {
    const alone = (id: string): CombatantInput => ({ ...mon(id, [tackle], { side: "joueurs", waiting: true }), name: id.toUpperCase() });
    const duo = createBattle({ combatants: [alone("j1"), alone("j2"), alone("j3"), mon("b", [tackle]), mon("d", [tackle])], seed: "essai", rosters: { joueurs: { field: 2, chooses: true }, adversaires: { field: 2 } } });
    const mine = tools("", { belongs: (one) => one.side === "joueurs", duel: true });
    expect(ordersOf(duo, mine)).toMatchObject({ asks: "entree", enter: { among: ["j1", "j2", "j3"], places: 2 } });
    expect(ordersOf(sendIn(duo, "j2"), mine)).toMatchObject({ enter: { among: ["j1", "j3"], places: 1 } });
    // Each of the two then chooses, with the same reserve.
    const actors = ordersOf(sendIn(sendIn(duo, "j2"), "j1"), mine).actors!;
    expect(actors.map((actor) => [actor.id, actor.reserve.map((one) => one.id)])).toEqual([["j1", ["j3"]], ["j2", ["j3"]]]);
  });

  it("gives the moves with whom they may be aimed at, for the Pokémon of the field and those of the reserve", () => {
    const orders = iris(ready());
    expect(orders).toMatchObject({ asks: "action", leave: "fuir" });
    expect(orders.actors).toHaveLength(1);
    const [actor] = orders.actors!;
    expect(actor).toMatchObject({ id: "i1", name: "I1", reserve: [{ id: "i2", name: "I2" }] });
    expect(actor.moves.map((move) => [move.index, move.name, move.hurts ?? false])).toEqual([[0, "Charge", true], [1, "Repos", false]]);
    expect(actor.moves[0]).toMatchObject({ type: "Sans", upTo: 1 });
    expect(actor.moves[0].among).toEqual(expect.arrayContaining(["w1", "w2"]));
    expect(actor.reserve[0].moves.map((move) => move.name)).toEqual(["Charge", "Repos"]);
    // Neither the Pokémon the other side hides, nor what it knows.
    expect(JSON.stringify(orders)).not.toMatch(/w3|Caché|Premier/);
  });

  it("says what holds a Pokémon: a move forbidden, a rest, « Lutte », no way to leave the field", () => {
    let state = ready();
    state = withCombatant(state, "i1", (one) => { one.conditions = { ...one.conditions, disabled: { name: "Charge", left: 3 }, bound: "w1" } as typeof one.conditions; });
    let [actor] = iris(state).actors!;
    expect(actor.moves[0]).toMatchObject({ refusal: expect.stringContaining("Entrave") });
    expect(actor.moves[0]).not.toHaveProperty("among");
    expect(actor).toMatchObject({ stays: "I1 ne peut pas quitter le combat.", reserve: [] });

    [actor] = iris(withCombatant(ready(), "i1", (one) => { one.conditions = { ...one.conditions, recharging: true }; })).actors!;
    expect(actor).toMatchObject({ held: "I1 doit se reposer ce tour.", moves: [] });

    [actor] = iris(withCombatant(ready(table(of("iris", ["i1", "i2"]))), "i1", (one) => { one.conditions = { ...one.conditions, disabled: { name: "Charge", left: 3 } } as typeof one.conditions; })).actors!;
    expect(actor).toMatchObject({ note: "I1 ne peut utiliser aucune de ses capacités : il utilise Lutte.", moves: [{ index: STRUGGLE, name: "Lutte" }] });

    [actor] = iris(withCombatant(ready(), "i1", (one) => { one.volatile.Confusion = 0; })).actors!;
    expect(actor.bets).toBe(true);
  });

  it("counts what greets a Pokémon as it enters", () => {
    const state = withCombatant(ready(), "i2", (one) => { one.hp = 1; });
    state.sides.joueurs.hazards["Piège de Roc"] = 1;
    expect(iris(state).actors![0].reserve).toEqual([{ id: "i2", name: "I2", held: "I2 serait K.O. en entrant.", moves: [] }]);
    // Asking changed nothing of the fight.
    expect(get(state, "i2")).toMatchObject({ hp: 1, waiting: true });
    expect(state.log).toEqual(ready().log);
  });

  it("gives the bracelet with what keeps it from being used", () => {
    const rights = { teraTypes: ["Feu", "Eau"], mega: () => true };
    const state = ready();
    expect(iris(state, { rights }).actors![0]).toMatchObject({ tera: { types: ["Feu", "Eau"] }, mega: { forms: [] } });
    expect(iris(state).actors![0]).not.toHaveProperty("tera");
    const changed = terastallize(state, "i1", "Feu");
    expect(iris(changed, { rights }).actors![0]).toMatchObject({ tera: { refusal: "I1 est déjà téracristallisé." }, mega: { refusal: expect.stringContaining("recharger") } });
    // Each trainer has its own bracelet.
    expect(ordersOf(changed, tools("noé", { rights })).actors![0].tera).toEqual({ types: ["Feu", "Eau"] });
  });

  it("proposes the objects of the bag that would do something, once everybody is on the field", () => {
    const bag = [{ item: "Potion", quantity: 2 }, { item: "Tente", quantity: 1 }, { item: "Rappel", quantity: 1 }, { item: "Antidote", quantity: 0 }];
    expect(iris(ready(), { bag }).items).toBeUndefined();
    let state = withCombatant(ready(), "i1", (one) => { one.hp = 100; });
    state = withCombatant(state, "n1", (one) => { one.hp = 100; });
    expect(iris(state, { bag }).items).toEqual([{ item: "Potion", quantity: 2, on: ["i1"] }]);
    // One object a turn for each trainer.
    const used = applyBattleItem(state, "Potion", "i1");
    expect(iris(used, { bag })).toMatchObject({ itemUsed: true });
    expect(iris(used, { bag }).items).toBeUndefined();
    expect(ordersOf(used, tools("noé", { bag })).items).toEqual([{ item: "Potion", quantity: 2, on: ["n1"] }]);
    // Her last Pokémon is K.O.: an object may still bring one back; nothing else is asked.
    for (const id of ["i1", "i2"]) state = withCombatant(state, id, (one) => { one.hp = 0; });
    expect(iris(state, { bag })).toEqual({ asks: "rien", why: "Vous n'avez plus de Pokémon en état de combattre.", items: [{ item: "Rappel", quantity: 1, on: ["i1", "i2"] }] });
  });

  it("waits after a flight or a Ball, tells a refused flight, and asks nothing once the fight is over", () => {
    const state = ready();
    expect(iris(state, {}, { refused: true })).toMatchObject({ asks: "action", leave: "fuir", refused: true });
    expect(iris(state, {}, { threw: true })).toEqual({ asks: "rien", why: "Votre Ball est partie : votre tour est joué." });
    const left = playTurn(state, [{ kind: "flee", actor: "i1", whole: true }, act("n1", "w1")]);
    expect(iris(left)).toEqual({ asks: "rien", why: "Vos Pokémon ont quitté le combat." });
    expect(iris(playTurn(left, [{ kind: "flee", actor: "n1", whole: true }]))).toEqual({ asks: "rien" });
  });

  it("asks for nothing that the turn would refuse: whatever is chosen is played as it is, with every move of the workbook", () => {
    const names = (capacitesData as unknown as { moves: Array<{ name: string }> }).moves.map((move) => move.name);
    const bag = [{ item: "Potion", quantity: 9 }, { item: "Rappel", quantity: 9 }];
    const rights = { teraTypes: ["Feu"], mega: () => false };
    let played = 0;
    for (let first = 0; first < names.length; first += 4) {
      const moves = names.slice(first, first + 4);
      let state = createBattle({
        combatants: [...of("iris", ["i1", "i2"], moves), ...of("noé", ["n1", "n2"], moves), ...["w1", "w2", "w3"].map((id, index) => ({ ...mon(id, moves, { side: "adversaires", waiting: index > 1 }), name: id.toUpperCase() }))],
        seed: moves.join(), rosters: { joueurs: { field: 2, chooses: true }, adversaires: { field: 2 } },
      });
      for (let step = 0; step < 7 && !state.outcome; step += 1) {
        const at = first / 4 + step;
        const chosen = ["iris", "noé"].flatMap((owner) => {
          const mine = tools(owner, { bag, rights });
          const orders = ordersOf(state, mine);
          if (orders.asks === "rien" && !orders.items) return [];
          // A choice among all that is proposed, another one at each step.
          const actor = orders.actors?.[0];
          const playing = actor && (at % 3 === 1 ? actor.reserve[0] ?? actor : actor);
          const usable = playing?.moves.filter((move) => !move.refusal) ?? [];
          const move = usable[at % Math.max(1, usable.length)];
          const object = orders.items && (orders.asks === "rien" || at % 4 === 0) ? { item: orders.items[0].item, on: orders.items[0].on.at(-1)! } : undefined;
          const draft: Draft = {
            swaps: actor && playing && playing.id !== actor.id ? { [actor.id]: playing.id } : {},
            plays: playing ? { [playing.id]: { move: move?.index, tera: step === 2 ? "Feu" : undefined, targets: move?.among?.slice(-(move.upTo ?? 1)) } } : {},
            ...(object ? { item: object } : {}),
          };
          const { choice, missing } = composed(orders, draft);
          const label = `${moves.join()} · ${step} · ${owner}`;
          expect(missing, label).toBe("");
          expect(answers(orders, choice), label).toBe(true);
          expect(choiceStands(state, { choice, tools: mine }), label).toBe(true);
          return [{ character: owner, name: owner, choice, tools: mine }];
        });
        const entering = chosen.flatMap((one) => one.choice.enter ?? []);
        if (entering.length > 0) {
          for (const id of entering) state = sendIn(state, id);
          continue;
        }
        const turn = prepareTurn(state, chosen);
        expect(turn.notes, moves.join()).toEqual([]);
        state = turn.state;
        if (turn.stopped) continue;
        state = playTurn(state, state.combatants.filter(isActive).flatMap((one) => actionOf(state, one, turn.moves[one.id] ?? NO_CHOICE) ?? []));
        played += 1;
      }
    }
    expect(played).toBeGreaterThan(names.length / 2);
  }, 30_000);
});
