import { describe, expect, it } from "vitest";
import { applyBattleItem, createBattle, sendIn, withCombatant, type BattleState, type CombatantInput } from "../domain/combat/battle";
import { get, mon, plain } from "../domain/combat/fightTesting";
import type { PlayerChoice } from "../domain/combat/sharedBattle";
import type { TrainerTools } from "./battleOrders";
import { choiceStands, enterChosen, prepareTurn, type Chosen } from "./playerChoices";

// What the players chose on their own screen, in the browser of the game master: a choice only asks, the rules decide.

const tackle = plain("Charge", { power: 40 });
const of = (owner: string, ids: string[]): CombatantInput[] => ids.map((id) => ({ ...mon(id, [tackle, plain("Griffe")], { side: "joueurs", owner, waiting: true }), name: id.toUpperCase() }));
const table = (): BattleState => createBattle({
  combatants: [...of("iris", ["i1", "i2"]), ...of("noé", ["n1", "n2"]), { ...mon("w1", [tackle], { side: "adversaires" }), name: "Sauvage" }],
  seed: "essai", rosters: { joueurs: { field: 2, chooses: true }, adversaires: { field: 1 } },
});
const ready = () => sendIn(sendIn(table(), "i1"), "n1");
const tools = (owner: string, change: Partial<TrainerTools> = {}): TrainerTools => ({
  belongs: (one) => one.owner === owner, entries: {}, lookup: () => undefined, distortion: false, duel: false, bag: [{ item: "Potion", quantity: 1 }], ...change,
});
const chose = (owner: string, choice: PlayerChoice, change?: Partial<TrainerTools>): Chosen => ({ character: owner, name: owner === "iris" ? "Iris" : "Noé", choice, tools: tools(owner, change) });
const hurt = (state: BattleState, id: string, hp = 100) => withCombatant(state, id, (one) => { one.hp = hp; });

describe("whether a choice still stands", () => {
  const stands = (state: BattleState, choice: PlayerChoice, owner = "iris") => choiceStands(state, chose(owner, choice));
  it("follows the fight as the game master changes it", () => {
    const attack = { actors: [{ id: "i1", move: 0, targets: ["w1"] }] };
    expect(stands(ready(), attack)).toBe(true);
    expect(stands(ready(), attack, "noé")).toBe(false);
    expect(stands(ready(), {})).toBe(false);
    // The game master called her Pokémon back meanwhile; the one she would send fell.
    expect(stands(ready(), { actors: [{ id: "i2", move: 0 }] })).toBe(false);
    expect(stands(ready(), { actors: [{ id: "i1", swap: "i2", move: 0 }] })).toBe(true);
    expect(stands(hurt(ready(), "i2", 0), { actors: [{ id: "i1", swap: "i2", move: 0 }] })).toBe(false);
    expect(stands(ready(), { actors: [{ id: "i1", swap: "n2", move: 0 }] })).toBe(false);
    // A Pokémon must enter first.
    expect(stands(table(), attack)).toBe(false);
    expect(stands(table(), { enter: ["i2"] })).toBe(true);
    expect(stands(table(), { enter: ["n1"] })).toBe(false);
    expect(stands(ready(), { enter: ["i2"] })).toBe(false);
    // The flight, as long as she has a Pokémon in the fight; an object, with nobody left.
    expect(stands(ready(), { leave: true })).toBe(true);
    const down = hurt(hurt(ready(), "i1", 0), "i2", 0);
    expect(stands(down, { leave: true })).toBe(false);
    expect(stands(down, { item: { item: "Rappel", on: "i1" } })).toBe(true);
    expect(stands(down, { item: { item: "Potion", on: "i1" } })).toBe(false);
  });
});

describe("the Pokémon the players send in", () => {
  it("enter each at the place of its trainer, and tell who sent one", () => {
    const { state, sent } = enterChosen(table(), [chose("iris", { enter: ["i2"] }), chose("noé", { enter: ["i1"] })]);
    // Noé may not send the Pokémon of Iris.
    expect(sent).toEqual(["iris"]);
    expect(get(state, "i2").waiting).toBeFalsy();
    expect(["i1", "n1", "n2"].every((id) => get(state, id).waiting)).toBe(true);
    const next = enterChosen(state, [chose("iris", { enter: ["i1"] }), chose("noé", { enter: ["n1"] })]);
    expect(next.sent).toEqual(["noé"]);
  });
});

describe("what the players do before the moves", () => {
  it("changes Pokémon, then uses the object, then the bracelet; the move is for the one that entered", () => {
    const state = hurt(ready(), "i2");
    const turn = prepareTurn(state, [
      chose("iris", { actors: [{ id: "i1", swap: "i2", move: 1, targets: ["w1"], tera: "Feu", bet: "pair" }], item: { item: "Potion", on: "i2" } }, { rights: { teraTypes: ["Feu"], mega: () => false } }),
      chose("noé", { actors: [{ id: "n1", move: 0, targets: ["w1"] }] }),
    ]);
    expect(turn).toMatchObject({ notes: [], stopped: false, spent: [{ character: "iris", item: "Potion" }] });
    expect(turn.moves).toEqual({ i2: { move: 1, targets: ["w1"], hits: "", bet: "pair" }, n1: { move: 0, targets: ["w1"], hits: "", bet: "impair" } });
    expect(get(turn.state, "i2")).toMatchObject({ tera: "Feu", hp: 120 });
    expect(get(turn.state, "i1").waiting).toBe(true);
    // The fight it started from did not change.
    expect(get(state, "i2")).toMatchObject({ waiting: true, hp: 100 });
  });

  it("leaves out what the rules, the bag or the bracelet refuse, and says so to the game master", () => {
    const state = hurt(ready(), "i1");
    const attack = { actors: [{ id: "i1", move: 0 }] };
    const notes = (choice: PlayerChoice, change?: Partial<TrainerTools>, from = state) => prepareTurn(from, [chose("iris", choice, change)]);
    let turn = notes({ ...attack, item: { item: "Potion", on: "i1" } }, { bag: [] });
    expect(turn).toMatchObject({ spent: [], notes: ["Iris — Potion : il n'y en a plus dans le sac."] });
    // The move is played all the same.
    expect(turn.moves).toHaveProperty("i1");
    turn = notes({ ...attack, item: { item: "Potion", on: "i1" } }, {}, applyBattleItem(state, "Potion", "i1"));
    expect(turn.notes).toEqual(["Iris — Potion : Un seul objet par tour : il faut attendre le tour suivant."]);
    turn = notes({ actors: [{ id: "i1", move: 0, tera: "Feu", mega: "" }] });
    expect(turn.notes).toEqual(["Iris — Téracristallisation : le bracelet ne permet pas le type Feu.", "Iris — Méga-évolution : le bracelet ne la permet pas."]);
    turn = notes({ actors: [{ id: "i1", swap: "i2", move: 0 }] }, {}, hurt(state, "i2", 0));
    expect(turn.notes).toHaveLength(1);
    // What was chosen was for the one that could not enter.
    expect(turn.moves).toEqual({});
  });

  it("never touches the Pokémon nor the bag of another trainer", () => {
    const state = hurt(hurt(ready(), "i1"), "n1");
    const turn = prepareTurn(state, [chose("iris", { actors: [{ id: "n1", move: 0 }, { id: "i1", swap: "n2", move: 0 }], item: { item: "Potion", on: "n1" } })]);
    expect(turn).toMatchObject({ moves: {}, spent: [], notes: [] });
    expect(turn.state).toBe(state);
  });

  it("keeps the turn of those whose object could not leave the bag", () => {
    const turn = prepareTurn(hurt(ready(), "i1"), [chose("iris", { actors: [{ id: "i1", move: 0 }], item: { item: "Potion", on: "i1" } })], new Set(["iris"]));
    expect(turn).toMatchObject({ spent: [], notes: [], stopped: false });
    expect(get(turn.state, "i1").hp).toBe(100);
    expect(turn.moves).toHaveProperty("i1");
  });

  it("stops when a Pokémon must enter first: one that faints as it enters, one an object brings back", () => {
    let state = hurt(ready(), "i2", 1);
    state.sides.joueurs.hazards["Piège de Roc"] = 1;
    expect(prepareTurn(state, [chose("iris", { actors: [{ id: "i1", swap: "i2", move: 0 }] })])).toMatchObject({ stopped: true });
    state = hurt(hurt(ready(), "i1", 0), "i2", 0);
    const back = prepareTurn(state, [chose("iris", { item: { item: "Rappel", on: "i1" } }, { bag: [{ item: "Rappel", quantity: 1 }] })]);
    expect(back).toMatchObject({ stopped: true, spent: [{ character: "iris", item: "Rappel" }] });
    expect(get(back.state, "i1")).toMatchObject({ hp: 200, waiting: true });
  });
});
