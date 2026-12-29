import { describe, expect, it } from "vitest";
import {
  abandon, applyBattleItem, battleItemRefusal, createBattle, entryChoices, isActive, isBenched, megaEvolve, playTurn, reserveOf, sendIn, swapIn,
  swapRefusal, terastallize, withCombatant, type BattleState, type CombatantInput, type Roster, type Side,
} from "./battle";
import { act, get, mon, plain } from "./fightTesting";

// The official fights (demand of 28/12/2026): the trainers choose the number of Pokémon of the fight, then send any of
// their team as it goes, until that many different ones entered; a duo has two Pokémon of each side on the field; an
// object of the bag takes no turn, one a turn.

const tackle = plain("Charge", { power: 40 });
const players = (ids: string[]): CombatantInput[] => ids.map((id) => ({ ...mon(id, [tackle], { side: "joueurs" }), name: id.toUpperCase(), waiting: true }));
const foes = (ids: string[], field = 1): CombatantInput[] => ids.map((id, index) => ({ ...mon(id, [tackle], { side: "adversaires" }), name: id.toUpperCase(), ...(index >= field ? { waiting: true } : {}) }));
const ko = (state: BattleState, id: string) => withCombatant(state, id, (one) => { one.hp = 0; });
const ids = (state: BattleState, side: Side) => entryChoices(state, side).map((one) => one.id);

function official(mine: string[], theirs: string[], rosters: { joueurs: Roster; adversaires?: Roster }): BattleState {
  return createBattle({ combatants: [...players(mine), ...foes(theirs, rosters.adversaires?.field ?? 1)], seed: "essai", rosters });
}

describe("an official fight", () => {
  it("lets the trainer send any Pokémon of its team, until it sent the number of the fight", () => {
    let state = official(["p1", "p2", "p3"], ["f1", "f2"], { joueurs: { most: 2, chooses: true } });
    // Nobody of the challenger on the field: it chooses among its whole team, nothing is played meanwhile.
    expect(ids(state, "joueurs")).toEqual(["p1", "p2", "p3"]);
    expect(ids(state, "adversaires")).toEqual([]);
    state = sendIn(state, "p3");
    expect(isActive(get(state, "p3"))).toBe(true);
    expect(state.log.at(-1)?.text).toBe("P3 entre en combat.");
    expect(ids(state, "joueurs")).toEqual([]);
    expect(() => sendIn(state, "p1")).toThrow("P1 ne peut pas entrer en combat maintenant.");

    // P3 falls: the trainer chooses again, the field stays empty until then.
    state = playTurn(ko(state, "p3"), [act("f1", "p3")]);
    expect(state.outcome).toBeNull();
    expect(ids(state, "joueurs")).toEqual(["p1", "p2"]);
    state = sendIn(state, "p1");
    // Two different Pokémon entered: P2 may no longer enter this fight.
    expect(isBenched(state, get(state, "p2"))).toBe(true);
    expect(isBenched(state, get(state, "p1"))).toBe(false);

    // P1 falls: P2 is still able to fight, but the fight is lost.
    state = playTurn(ko(state, "p1"), [act("f1", "p1")]);
    expect(state.outcome).toBe("défaite");
    expect(get(state, "p2").hp).toBeGreaterThan(0);
  });

  it("fills a duo with two Pokémon of each side, the champion's by themselves, the challenger's by choice", () => {
    let state = official(["p1", "p2", "p3"], ["f1", "f2", "f3"], { joueurs: { most: 3, field: 2, chooses: true }, adversaires: { field: 2 } });
    expect(state.combatants.filter((one) => one.side === "adversaires" && isActive(one)).map((one) => one.id)).toEqual(["f1", "f2"]);
    state = sendIn(state, "p2");
    // One more place on the field: the challenger chooses again.
    expect(ids(state, "joueurs")).toEqual(["p1", "p3"]);
    state = sendIn(state, "p1");
    expect(ids(state, "joueurs")).toEqual([]);

    // F1 falls: F3 takes its place at the end of the turn, by itself.
    state = playTurn(ko(state, "f1"), [act("p1", "f2"), act("p2", "f2"), act("f2", "p1")]);
    expect(state.combatants.filter((one) => one.side === "adversaires" && isActive(one)).map((one) => one.id)).toEqual(["f2", "f3"]);
    expect(state.log.some((event) => event.text === "F3 entre en combat.")).toBe(true);
  });

  it("ends the fight when a side gives up, a Pokémon on the field or not", () => {
    const state = official(["p1", "p2"], ["f1"], { joueurs: { most: 1, chooses: true } });
    const given = abandon(state, "joueurs", "Le challenger abandonne le duel.");
    expect(given.outcome).toBe("fuite");
    expect(given.log.map((event) => event.text)).toEqual(["Le challenger abandonne le duel.", "Le combat s'arrête sur un abandon."]);
    expect(() => abandon(given, "joueurs", "Encore")).toThrow("Ce combat est terminé.");
  });

  it("swaps a Pokémon of the field for one of the reserve while the turn is prepared, without the cost of a turn (questionnaire 91)", () => {
    let state = official(["p1", "p2", "p3"], ["f1", "f2"], { joueurs: { most: 2, chooses: true }, adversaires: { chooses: true } });
    state = sendIn(state, "p1");
    // Lowered, confused: what only lasts in the fight leaves with it.
    state = withCombatant(state, "p1", (one) => { one.stages.attack = -2; one.volatile.Confusion = 0; });
    expect(reserveOf(state, "joueurs").map((one) => one.id)).toEqual(["p2", "p3"]);
    expect(swapRefusal(state, "p1")).toBeNull();
    const swapped = swapIn(state, "p1", "p2");
    expect(isActive(get(swapped, "p2"))).toBe(true);
    expect(get(swapped, "p1")).toMatchObject({ waiting: true, entered: true });
    expect(get(swapped, "p1").volatile).toEqual({});
    expect(get(swapped, "p1").stages.attack).toBe(0);
    // No turn was played: the journal puts it at the start of the turn that is prepared.
    expect(swapped.turn).toBe(0);
    expect(swapped.log.slice(-2).map((event) => [event.turn, event.text])).toEqual([[1, "P1 revient en réserve."], [1, "P2 entre en combat."]]);
    // The fight it comes from never changes.
    expect(isActive(get(state, "p1"))).toBe(true);
    // The one that entered plays this turn.
    const played = playTurn(swapped, [act("p2", "f1"), act("f1", "p2")]);
    expect(played.log.some((event) => event.text.startsWith("P2 utilise Charge"))).toBe(true);

    // Two different Pokémon entered: P3 may no longer enter, P1 may come back.
    expect(() => swapIn(swapped, "p2", "p3")).toThrow("P3 ne peut pas entrer en combat maintenant.");
    expect(isActive(get(swapIn(swapped, "p2", "p1"), "p1"))).toBe(true);
    // Nor a Pokémon of the other side, nor one that is not on the field.
    expect(() => swapIn(swapped, "p2", "f2")).toThrow("F2 ne peut pas entrer en combat maintenant.");
    expect(() => swapIn(swapped, "p1", "p2")).toThrow("P1 n'est pas en combat.");
    // The champion too, played by the game master.
    expect(isActive(get(swapIn(swapped, "f1", "f2"), "f2"))).toBe(true);
    expect(swapRefusal({ ...swapped, outcome: "victoire" }, "p2")).toBe("Ce combat est terminé.");
  });

  it("keeps on the field a Pokémon that is held, that must rest or that is in the middle of its move", () => {
    let state = official(["p1", "p2"], ["f1"], { joueurs: { chooses: true } });
    state = sendIn(state, "p1");
    const held = withCombatant(state, "p1", (one) => { one.conditions.rooted = true; });
    expect(swapRefusal(held, "p1")).toBe("P1 ne peut pas quitter le combat.");
    expect(() => swapIn(held, "p1", "p2")).toThrow("P1 ne peut pas quitter le combat.");
    const resting = withCombatant(state, "p1", (one) => { one.conditions.recharging = true; });
    expect(swapRefusal(resting, "p1")).toBe("P1 doit se reposer ce tour : il reste en combat.");
    const flying = withCombatant(state, "p1", (one) => { one.conditions.charging = { move: 0, target: "f1" }; });
    expect(swapRefusal(flying, "p1")).toBe("P1 ne peut pas quitter le combat au milieu de sa capacité.");
  });

  it("greets the Pokémon that is swapped in with what was laid on its side: the fight may end there", () => {
    let state = official(["p1", "p2"], ["f1"], { joueurs: { chooses: true } });
    state = sendIn(state, "p1");
    state = { ...state, sides: { ...state.sides, joueurs: { ...state.sides.joueurs, hazards: { "Piège de Roc": 1 } } } };
    // P2 has one HP left: the rocks take it as it enters; P1, called back, is all that is left.
    const weak = withCombatant(state, "p2", (one) => { one.hp = 1; });
    const swapped = swapIn(weak, "p1", "p2");
    expect(get(swapped, "p2").hp).toBe(0);
    expect(swapped.log.some((event) => event.text === "P2 est K.O.")).toBe(true);
    expect(swapped.outcome).toBeNull();
    expect(entryChoices(swapped, "joueurs").map((one) => one.id)).toEqual(["p1"]);
  });

  it("keeps the fights without rosters as they were: the first one in reserve enters by itself", () => {
    let state = createBattle({ combatants: [mon("a", [tackle]), { ...mon("r", [tackle]), waiting: true }, mon("b", [tackle])], seed: "essai" });
    expect(entryChoices(state, "joueurs")).toEqual([]);
    state = playTurn(ko(state, "a"), [act("b", "a")]);
    expect(isActive(get(state, "r"))).toBe(true);
    expect(get(state, "r").entered).toBeUndefined();
  });
});

describe("the objects of the bag in a fight (V1)", () => {
  it("take no turn: the Pokémon still plays its move; one object a turn for each side", () => {
    let state = createBattle({ combatants: [mon("a", [tackle]), mon("b", [tackle])], seed: "essai" });
    state = withCombatant(state, "a", (one) => { one.hp = 100; });
    state = applyBattleItem(state, "Potion", "a");
    expect(get(state, "a").hp).toBe(120);
    expect(battleItemRefusal(state, "Potion", "a")).toBe("Un seul objet par tour : il faut attendre le tour suivant.");
    // The other side has its own object this turn.
    expect(battleItemRefusal(withCombatant(state, "b", (one) => { one.hp = 1; }), "Potion", "b")).toBeNull();
    state = playTurn(state, [act("a", "b"), act("b", "a")]);
    expect(state.log.some((event) => event.text.startsWith("Alpha utilise Charge"))).toBe(true);
    expect(battleItemRefusal(state, "Potion", "a")).toBeNull();
  });
});

describe("a Pokémon an object brings back in an official fight", () => {
  it("waits in reserve for its trainer to send it again: another took its place on the field", () => {
    let state = official(["p1", "p2"], ["f1"], { joueurs: { most: 2, chooses: true } });
    state = sendIn(state, "p1");
    state = playTurn(ko(state, "p1"), [act("f1", "p1")]);
    state = sendIn(state, "p2");
    const revived = applyBattleItem(state, "Rappel", "p1");
    expect(get(revived, "p1")).toMatchObject({ hp: 200, waiting: true, entered: true });
    expect(revived.combatants.filter((one) => one.side === "joueurs" && isActive(one)).map((one) => one.id)).toEqual(["p2"]);
    // Its trainer may send it again, in the place of the other, without the cost of a turn.
    expect(reserveOf(revived, "joueurs").map((one) => one.id)).toEqual(["p1"]);
    expect(isActive(get(swapIn(revived, "p2", "p1"), "p1"))).toBe(true);
    // Without a roster (all the Pokémon of a side at once), it is back in the fight as before.
    const free = createBattle({ combatants: [mon("a", [tackle]), mon("c", [tackle]), mon("b", [tackle])], seed: "essai" });
    expect(isActive(get(applyBattleItem(ko(free, "c"), "Rappel", "c"), "c"))).toBe(true);
  });
});

describe("the Méga-evolution and the Téracristallisation on the card of the fight", () => {
  it("takes the talent and the illustration of the Méga form", () => {
    const state = createBattle({ combatants: [{ ...mon("a", [tackle]), talent: "Brasier" }, mon("b", [tackle])], seed: "essai" });
    expect(get(state, "a").talent).toBe("Brasier");
    const evolved = megaEvolve(state, "a", [78, 84, 78, 109, 85, 100], { id: "UM6", name: "Méga-Dracaufeu", types: ["Dragon", "Feu"], baseStats: [78, 104, 78, 159, 115, 100], talent: "Griffe Dure" });
    expect(get(evolved, "a")).toMatchObject({ mega: true, form: "UM6", talent: "Griffe Dure", types: ["Dragon", "Feu"] });
    // Without a talent in the Pokédex, it keeps its own.
    const plainForm = megaEvolve(state, "a", [78, 84, 78, 109, 85, 100], { id: "UM6", name: "Méga-Dracaufeu", types: ["Dragon", "Feu"], baseStats: [78, 104, 78, 159, 115, 100] });
    expect(get(plainForm, "a").talent).toBe("Brasier");
    expect(get(terastallize(state, "a", "Eau"), "a").tera).toBe("Eau");
  });
});
