import { describe, expect, it } from "vitest";
import {
  abandon, applyBattleItem, battleItemRefusal, createBattle, entryChoices, isActive, markCaptured, playTurn, replacementsOf, sendIn, swapIn, swapRefusal,
  terastallize, transformRefusal, trainerKey, victorOf, withCombatant, type BattleState, type CombatantInput,
} from "./battle";
import { act, get, mon, plain } from "./fightTesting";

// Several trainers share the side of the players (29/12/2026): each has one Pokémon on the field, sends its own, and
// has its own bracelet and its own object of the turn.

const tackle = plain("Charge", { power: 40 });
const of = (owner: string, ids: string[]): CombatantInput[] => ids.map((id) => ({ ...mon(id, [tackle], { side: "joueurs" }), name: id.toUpperCase(), owner, waiting: true }));
const ids = (state: BattleState) => entryChoices(state, "joueurs").map((one) => one.id);

function table(): BattleState {
  return createBattle({
    combatants: [...of("iris", ["i1", "i2"]), ...of("noé", ["n1", "n2"]), { ...mon("w", [tackle], { side: "adversaires" }), name: "Sauvage" }],
    seed: "essai", rosters: { joueurs: { field: 2, chooses: true }, adversaires: { field: 1 } },
  });
}

describe("several trainers on the side of the players", () => {
  it("lets each trainer send one of its own Pokémon", () => {
    let state = table();
    expect(ids(state)).toEqual(["i1", "i2", "n1", "n2"]);
    state = sendIn(state, "i2");
    // Iris has a Pokémon on the field: the place left is for the other trainer.
    expect(ids(state)).toEqual(["n1", "n2"]);
    state = sendIn(state, "n1");
    expect(ids(state)).toEqual([]);
    expect(replacementsOf(state, get(state, "i2")).map((one) => one.id)).toEqual(["i1"]);
    expect(() => swapIn(state, "i2", "n2")).toThrow();
    state = swapIn(state, "i2", "i1");
    expect(isActive(get(state, "i1"))).toBe(true);
    expect(swapRefusal(state, "n1")).toBeNull();
  });

  it("goes on with those left when a trainer has no Pokémon left", () => {
    let state = sendIn(sendIn(table(), "i1"), "n1");
    for (const id of ["i1", "i2"]) state = withCombatant(state, id, (one) => { one.hp = 0; });
    state = playTurn(state, [act("n1", "w")]);
    expect(state.outcome).toBeNull();
    // Nobody of the other trainer takes the place left.
    expect(ids(state)).toEqual([]);
    for (const id of ["n1", "n2"]) state = withCombatant(state, id, (one) => { one.hp = 0; });
    expect(playTurn(state, [act("w", "n1")]).outcome).toBe("défaite");
  });

  it("tells whose Pokémon beat another", () => {
    let state = sendIn(sendIn(table(), "i1"), "n1");
    expect(victorOf(state, "w")).toBeUndefined();
    state = withCombatant(state, "w", (one) => { one.hp = 1; });
    state = playTurn(state, [act("n1", "w")]);
    expect(state.outcome).toBe("victoire");
    expect(victorOf(state, "w")).toBe("noé");
  });

  it("never holds back the players who flee a legendary that cannot be caught", () => {
    const held = (freeFlight: boolean) => {
      const state = sendIn(sendIn(createBattle({ ...table(), rosters: table().rosters, freeFlight, combatants: [
        ...of("iris", ["i1"]), ...of("noé", ["n1"]), { ...mon("w", [tackle], { side: "adversaires" }), name: "Sauvage" }] }), "i1"), "n1");
      return playTurn(withCombatant(state, "i1", (one) => { one.conditions = { ...one.conditions, bound: "w" }; }),
        ["i1", "n1"].map((actor) => ({ kind: "flee" as const, actor, whole: true })));
    };
    expect(held(false).outcome).toBeNull();
    expect(held(true).outcome).toBe("fuite");
  });

  it("gives each trainer its bracelet and its object of the turn", () => {
    let state = sendIn(sendIn(table(), "i1"), "n1");
    state = terastallize(state, "i1", "Feu");
    expect(transformRefusal(state, trainerKey(get(state, "i1")), "tera", false)).not.toBeNull();
    expect(transformRefusal(state, trainerKey(get(state, "n1")), "tera", false)).toBeNull();
    for (const id of ["i1", "n1"]) state = withCombatant(state, id, (one) => { one.hp = 100; });
    state = applyBattleItem(state, "Potion", "i1");
    expect(battleItemRefusal(state, "Potion", "i1")).not.toBeNull();
    expect(battleItemRefusal(state, "Potion", "n1")).toBeNull();
  });

  it("lets one trainer flee with all its Pokémon while the others fight on", () => {
    let state = sendIn(sendIn(table(), "i1"), "n1");
    // The wild Pokémon was held by the one that leaves.
    state = withCombatant(state, "w", (one) => { one.conditions = { ...one.conditions, trapped: { by: "i1", left: 4, fraction: 8 } }; });
    state = playTurn(state, [{ kind: "flee", actor: "i1", whole: true }, act("n1", "w"), act("w", "n1")]);
    expect(state.outcome).toBeNull();
    expect(["i1", "i2", "n1", "n2"].map((id) => get(state, id).fled ?? false)).toEqual([true, true, false, false]);
    expect(get(state, "w").conditions.trapped).toBeUndefined();
    // Nobody takes the place left; the other trainer still changes Pokémon.
    expect(ids(state)).toEqual([]);
    expect(replacementsOf(state, get(state, "n1")).map((one) => one.id)).toEqual(["n2"]);
    expect(playTurn(state, [{ kind: "flee", actor: "n1", whole: true }]).outcome).toBe("fuite");
  });

  it("lets one trainer give up between two turns, with nobody on the field or not", () => {
    let state = sendIn(sendIn(table(), "i1"), "n1");
    state = withCombatant(state, "i1", (one) => { one.hp = 0; });
    expect(ids(state)).toEqual(["i2"]);
    state = abandon(state, "joueurs", "Iris prend la fuite.", { owner: "iris", flees: true });
    expect(state.outcome).toBeNull();
    expect(ids(state)).toEqual([]);
    expect(["i1", "i2", "n1", "n2"].map((id) => get(state, id).fled ?? false)).toEqual([false, true, false, false]);
    expect(state.log.at(-1)).toMatchObject({ kind: "flee", text: "Iris prend la fuite." });
    const given = abandon(state, "joueurs", "Noé abandonne le combat.", { owner: "noé" });
    expect([given.outcome, given.log.at(-1)?.text]).toEqual(["fuite", "Le combat s'arrête sur un abandon."]);
    state = abandon(state, "joueurs", "Noé prend la fuite.", { owner: "noé", flees: true });
    expect([state.outcome, state.log.at(-1)?.text]).toEqual(["fuite", "Le combat s'arrête sur une fuite."]);
    expect(() => abandon(state, "joueurs", "", { owner: "noé" })).toThrow("Ce combat est terminé.");
  });

  it("ends on a capture made by a Ball of the encounter", () => {
    const state = markCaptured(sendIn(sendIn(table(), "i1"), "n1"), "w", "Sauvage est capturé par Iris !");
    expect(state.outcome).toBe("capture");
    expect(state.log.some((event) => event.text === "Sauvage est capturé par Iris !")).toBe(true);
    expect(() => markCaptured(state, "w", "")).toThrow("Ce combat est terminé.");
  });
});
