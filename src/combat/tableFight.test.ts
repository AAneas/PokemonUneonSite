import { afterEach, describe, expect, it } from "vitest";
import type { BattleState, Combatant } from "../domain/combat/battle";
import { fight, mon } from "../domain/combat/fightTesting";
import type { BallThrow, Character, Encounter } from "../types";
import {
  encounterChanges, encounterEnd, isTaken, keptFight, keptOf, receiverOf, savedFights, saveFights, threwIn, thrownSince, type Foe, type TableFight,
} from "./tableFight";
import type { Written } from "./tableFighters";

// What a fight of a table changes in the encounters of its wild Pokémon, how they end, who gets what they leave; and what stays of it in the
// base and in the browser, those of before the fights against several wild Pokémon included.

const character = (id: string, name: string) => ({ id, sheet: { name } }) as Character;
const [iris, noe] = [character("iris", "Iris"), character("noe", "Noé")];
const met = (id: string, changes: Partial<Encounter> = {}): Encounter => ({
  id, state: "active", metBy: "iris", hp: null, maxHp: 400, status: null, turns: 0, attacked: false, awaiting: false, throws: 0, lastThrow: null, turnThrows: [], mandatory: false, ...changes,
}) as Encounter;
const ball = (characterId: string, n = 1) => ({ n, characterId }) as BallThrow;
const [first, second]: Foe[] = [{ id: "s1", encounter: "e1", turnsBefore: 2, meeter: "iris" }, { id: "s2", encounter: "e2", turnsBefore: 0, meeter: "noe" }];

/** Iris and Noé against two wild Pokémon, as `change` leaves each of them. */
function battle(changes: Record<string, Partial<Combatant>> = {}, rest: Partial<BattleState> = {}): BattleState {
  const state = fight([
    mon("i", ["Charge"], { side: "joueurs", owner: "iris" }), mon("n", ["Charge"], { side: "joueurs", owner: "noe" }), mon("s1", ["Charge"]), mon("s2", ["Charge"]),
  ]);
  return { ...state, combatants: state.combatants.map((one) => ({ ...one, ...changes[one.id] })), ...rest };
}
const START: Written = { s1: { hp: null, status: null }, s2: { hp: null, status: null } };

describe("what a fight changes in the encounter of a wild Pokémon", () => {
  const change = (state: BattleState, encounter = met("e1", { turns: 2 }), start = START) => encounterChanges(start, first, state, encounter);
  const asleep = { status: { name: "Sommeil" } } as Partial<Combatant>;

  it("is nothing before anything happens, then its HP, that it was attacked, its status and its turns", () => {
    expect(change(battle())).toEqual({});
    expect(change(battle({ s1: { hp: 120 } }))).toEqual({ hp: 120, attacked: true });
    // Those of the other one are no business of its encounter.
    expect(change(battle({ s2: { hp: 120 } }))).toEqual({});
    expect(change(battle({ s1: { hp: 120, ...asleep } }, { turn: 3 }), met("e1", { turns: 2, hp: 120, attacked: true }))).toEqual({ status: "Sommeil", turns: 5 });
    // Healed: all its HP are told as none lost.
    expect(change(battle(), met("e1", { turns: 2, hp: 120, attacked: true }))).toEqual({ hp: null });
  });

  it("leaves alone a status which lasts a fight only, and never takes turns back", () => {
    expect(change(battle(), met("e1", { turns: 9, status: "Confusion" }))).toEqual({});
    expect(change(battle({ s1: asleep }), met("e1", { turns: 2, status: "Confusion" }))).toEqual({ status: "Sommeil" });
    expect(change(battle(), met("e1", { turns: 2, status: "Sommeil" }))).toEqual({ status: null });
    expect(change(battle({}, { turn: 5000 })).turns).toBe(1000);
  });

  it("does not count as an attack the HP it had lost before the fight", () => {
    expect(change(battle({ s1: { hp: 120 } }), met("e1", { turns: 2, hp: 120 }), { ...START, s1: { hp: 120, status: null } })).toEqual({});
  });
});

describe("the end of the encounter of a wild Pokémon", () => {
  it("comes at once when it flees, with the fight otherwise, and from the Ball when it is caught", () => {
    expect(encounterEnd(first, battle(), met("e1"))).toBeNull();
    expect(encounterEnd(first, battle({ s1: { hp: 0 } }), met("e1"))).toBeNull();
    expect(encounterEnd(first, battle({ s1: { fled: true } }), met("e1"))).toBe("flee");
    expect(encounterEnd(first, battle({ s1: { captured: true } }, { outcome: "capture" }), met("e1"))).toBeNull();
    expect(encounterEnd(first, battle({ s1: { hp: 0 } }, { outcome: "victoire" }), met("e1"))).toBe("end");
    expect(encounterEnd({ ...first, id: "absent" }, battle({}, { outcome: "victoire" }), met("e1"))).toBeNull();
  });

  it("sends back who ran away from the first one of a Route, unless the others beat it", () => {
    const ran = { i: { fled: true } };
    expect(encounterEnd(first, battle(ran, { outcome: "fuite" }), met("e1", { mandatory: true }))).toBe("escape");
    expect(encounterEnd(first, battle(ran, { outcome: "fuite" }), met("e1"))).toBe("end");
    // Someone else ran away.
    expect(encounterEnd(first, battle({ n: { fled: true } }, { outcome: "fuite" }), met("e1", { mandatory: true }))).toBe("end");
    expect(encounterEnd(first, battle({ ...ran, s1: { hp: 0 } }, { outcome: "victoire" }), met("e1", { mandatory: true }))).toBe("end");
  });
});

describe("the object a wild Pokémon leaves", () => {
  const of = (encounters: Record<string, Encounter> = { e1: met("e1"), e2: met("e2") }) => ({ characters: [iris, noe], encounters });
  const hit = (actor: string, target: string) => ({ log: [{ turn: 1, kind: "damage" as const, text: "", actor, target, rolls: [] }] });

  it("is left by one beaten or caught only", () => {
    expect([{}, { hp: 0 }, { captured: true }, { fled: true }].map((state) => isTaken(first, battle({ s1: state })))).toEqual([false, true, true, false]);
  });

  it("goes to who met it, while they still fight; else to who beat it, or caught it", () => {
    expect(receiverOf(of(), first, battle({ s1: { hp: 0 } }, hit("n", "s1")))).toBe(iris);
    for (const gone of [{ hp: 0 }, { fled: true }]) expect(receiverOf(of(), first, battle({ s1: { hp: 0 }, i: gone }, hit("n", "s1"))), JSON.stringify(gone)).toBe(noe);
    const thrown = of({ e1: met("e1", { state: "captured", lastThrow: ball("noe") }) });
    expect(receiverOf(thrown, first, battle({ s1: { captured: true } }))).toBe(iris);
    expect(receiverOf(thrown, first, battle({ s1: { captured: true }, i: { hp: 0 } }))).toBe(noe);
    // Met by the whole table, and beaten by nobody in particular: the first one.
    const { meeter: _meeter, ...whole } = first;
    expect(receiverOf(of(), whole, battle({ s1: { hp: 0 } }, hit("n", "s1")))).toBe(noe);
    expect(receiverOf(of(), whole, battle({ s1: { hp: 0 } }))).toBe(iris);
  });
});

describe("the Balls thrown in a fight", () => {
  it("are the turn of their throwers: in this turn, or while what the Pokémon does is still to say", () => {
    const encounters = { e1: met("e1", { awaiting: true, turnThrows: [ball("noe")] }), e2: met("e2", { turnThrows: [ball("zoe")] }) };
    expect(threwIn({ battle: battle(), encounters })).toEqual(["noe"]);
    expect(threwIn({ battle: battle({}, { turn: 4 }), threw: { turn: 4, characters: ["iris", "noe"] }, encounters }).sort()).toEqual(["iris", "noe"]);
    expect(threwIn({ battle: battle({}, { turn: 5 }), threw: { turn: 4, characters: ["iris"] }, encounters: {} })).toEqual([]);
  });

  it("are seen once the count of the encounter grew, not when it is read for the first time", () => {
    const after = met("e1", { throws: 2, turnThrows: [ball("iris"), ball("noe", 2)] });
    expect(thrownSince(met("e1"), after)).toEqual(["iris", "noe"]);
    expect(thrownSince(after, after)).toEqual([]);
    expect(thrownSince(undefined, after)).toEqual([]);
  });
});

describe("what stays of a fight", () => {
  const table: TableFight = {
    key: "k1", tableId: "t1", kind: "rencontre", name: "", official: true, battle: battle(), characters: [iris, noe], bags: {}, entries: {}, vitamins: {}, spices: {}, owned: {}, auto: false,
    foes: [first, second], start: START, written: START, encounters: { e1: met("e1"), e2: met("e2") }, sheet: "done", end: { ptdr: {}, levels: {} }, shared: { id: "b1", version: 3 } as TableFight["shared"],
  };
  const key = "uneon.combat-table.v1.meneuse";
  afterEach(() => localStorage.clear());

  it("is, in the base, what neither the sheets nor the encounters hold", () => {
    const kept = keptOf(table);
    for (const left of ["key", "written", "sheet", "encounters", "shared"]) expect(kept).not.toHaveProperty(left);
    expect(keptFight({ fight: kept }, ["e1", "e2"])).toEqual(kept);
    for (const wrong of [null, {}, { fight: null }, { fight: { battle: {} } }, { fight: { ...kept, end: undefined } }]) expect(keptFight(wrong, []), JSON.stringify(wrong)).toBeNull();
  });

  it("is read from a base which knew one wild Pokémon by fight", () => {
    const { foes: _foes, ...before } = keptOf(table);
    const now = keptFight({ fight: { ...before, meeter: "iris", turnsBefore: 2, encounter: met("e1") } }, ["e1"])!;
    expect(now.foes).toEqual([first]);
    for (const old of ["meeter", "turnsBefore", "encounter"]) expect(now).not.toHaveProperty(old);
    expect(keptFight({ fight: before }, [])!.foes).toEqual([]);
  });

  it("is kept by the browser, several at once; one whose writing was cut says so", () => {
    expect(savedFights("meneuse")).toEqual([]);
    saveFights("meneuse", [table, { ...table, key: "k2", sheet: "pending" }]);
    const [one, other] = savedFights("meneuse");
    expect(one).toEqual(JSON.parse(JSON.stringify(table)));
    expect(other).toMatchObject({ key: "k2", sheet: "la page a été rechargée pendant l'enregistrement : vérifiez les fiches" });
    expect(savedFights("autre")).toEqual([]);
    saveFights("meneuse", []);
    expect(localStorage.getItem(key)).toBeNull();
    for (const wrong of ["{", "3", "[null, {}]"]) {
      localStorage.setItem(key, wrong);
      expect(savedFights("meneuse"), wrong).toEqual([]);
    }
  });

  it("is read from a browser which kept a single one, with its encounter", () => {
    const { foes: _foes, encounters: _encounters, key: _key, ...before } = table;
    localStorage.setItem(key, JSON.stringify({ ...before, meeter: "noe", turnsBefore: 4, encounter: met("e7") }));
    const [one, ...others] = savedFights("meneuse");
    expect(others).toEqual([]);
    expect(one).toMatchObject({ key: expect.any(String), foes: [{ id: "s1", encounter: "e7", turnsBefore: 4, meeter: "noe" }], encounters: { e7: { id: "e7" } } });
  });
});
