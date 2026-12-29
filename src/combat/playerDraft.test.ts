import { describe, expect, it } from "vitest";
import type { FightOrders, MoveOrder, PokemonOrders, SeenFighter } from "../domain/combat/sharedBattle";
import { NO_DRAFT, answers, composed, draftOf, effectText, enteringOf, moveOf, targetsOf, type Draft } from "./playerDraft";

// What a player prepares before they validate it, out of what they may choose: nothing here knows the engine of the fights.

const move = (index: number, change: Partial<MoveOrder> = {}): MoveOrder => ({ index, name: `Capacité ${index}`, type: "Feu", line: "Feu · 40", hurts: true, among: ["w1", "w2"], upTo: 1, ...change });
const pokemon = (id: string, change: Partial<PokemonOrders> = {}): PokemonOrders => ({ id, name: id.toUpperCase(), moves: [move(0), move(1, { refusal: "Entrave", among: undefined, upTo: undefined })], ...change });
const action = (change: Partial<FightOrders> = {}): FightOrders => ({
  asks: "action", leave: "fuir", actors: [{ ...pokemon("i1"), reserve: [pokemon("i2", { moves: [move(0, { upTo: 2 })] }), pokemon("i3", { held: "I3 serait K.O. en entrant.", moves: [] })] }], ...change,
});

describe("what a player prepares", () => {
  it("sends the first Pokémon of the team when none is chosen", () => {
    const orders: FightOrders = { asks: "entree", enter: { among: ["i1", "i2", "i3"], places: 1 }, leave: "fuir" };
    expect(composed(orders, NO_DRAFT)).toEqual({ choice: { enter: ["i1"] }, missing: "" });
    expect(composed(orders, { ...NO_DRAFT, enter: ["i3"] })).toEqual({ choice: { enter: ["i3"] }, missing: "" });
    const two: FightOrders = { ...orders, enter: { among: ["i1", "i2", "i3"], places: 2 } };
    expect(enteringOf(two, NO_DRAFT)).toEqual(["i1", "i2"]);
    expect(composed(two, { ...NO_DRAFT, enter: ["i3"] })).toEqual({ choice: { enter: ["i3"] }, missing: "Choisissez 2 Pokémon." });
    // Fallen since: it is no longer among those who may enter.
    expect(composed(orders, { ...NO_DRAFT, enter: ["i9"] }).missing).toBe("Choisissez un Pokémon.");
  });

  it("asks for a move that may be used, aimed at the first opponent unless another one is chosen", () => {
    expect(composed(action(), NO_DRAFT)).toEqual({ choice: { actors: [{ id: "i1" }] }, missing: "Choisissez la capacité de I1." });
    expect(composed(action(), { swaps: {}, plays: { i1: { move: 1 } } }).missing).toBe("Choisissez la capacité de I1.");
    expect(composed(action(), { swaps: {}, plays: { i1: { move: 0 } } })).toEqual({ choice: { actors: [{ id: "i1", move: 0, targets: ["w1"] }] }, missing: "" });
    expect(composed(action(), { swaps: {}, plays: { i1: { move: 0, targets: ["w2", "w1"] } } }).choice.actors).toEqual([{ id: "i1", move: 0, targets: ["w2"] }]);
    expect(targetsOf(move(0, { upTo: 2 }), ["w9", "w2", "w1"])).toEqual(["w2", "w1"]);
    expect(targetsOf(move(0, { among: undefined }))).toEqual([]);
    expect(moveOf(pokemon("i1"), 1)).toBeUndefined();
  });

  it("plays with the Pokémon sent in the place of the one of the field, and asks nothing for one that is held", () => {
    const swapped = { swaps: { i1: "i2" }, plays: { i1: { move: 0 }, i2: { move: 0, targets: ["w2", "w1"] } } };
    expect(composed(action(), swapped)).toEqual({ choice: { actors: [{ id: "i1", swap: "i2", move: 0, targets: ["w2", "w1"] }] }, missing: "" });
    expect(composed(action(), { swaps: { i1: "i3" }, plays: {} })).toEqual({ choice: { actors: [{ id: "i1", swap: "i3" }] }, missing: "" });
    expect(composed(action({ actors: [{ ...pokemon("i1", { held: "I1 doit se reposer ce tour.", moves: [] }), reserve: [] }] }), NO_DRAFT)).toEqual({ choice: { actors: [{ id: "i1" }] }, missing: "" });
  });

  it("adds the bet, the bracelet and the object of the bag only where they are allowed", () => {
    const orders = action({
      actors: [{ ...pokemon("i1", { bets: true, tera: { types: ["Feu", "Eau"] }, mega: { forms: [], refusal: "Le bracelet doit recharger." } }), reserve: [] }],
      items: [{ item: "Potion", quantity: 1, on: ["i1"] }],
    });
    const draft = { swaps: {}, plays: { i1: { move: 0, tera: "Eau", mega: "" } }, item: { item: "Potion", on: "i1" } };
    expect(composed(orders, draft).choice).toEqual({ actors: [{ id: "i1", tera: "Eau", move: 0, targets: ["w1"], bet: "impair" }], item: { item: "Potion", on: "i1" } });
    // The object no longer serves on that Pokémon.
    expect(composed({ ...orders, items: [{ item: "Potion", quantity: 1, on: ["i2"] }] }, draft).choice.item).toBeUndefined();
    // Nobody on the field: only an object may be used.
    const waiting: FightOrders = { asks: "rien", why: "…", items: [{ item: "Rappel", quantity: 1, on: ["i1"] }] };
    expect(composed(waiting, NO_DRAFT)).toEqual({ choice: {}, missing: "Choisissez un objet." });
    expect(composed(waiting, { ...NO_DRAFT, item: { item: "Rappel", on: "i1" } })).toEqual({ choice: { item: { item: "Rappel", on: "i1" } }, missing: "" });
  });

  it("goes back from a choice to its draft", () => {
    const drafts: Draft[] = [{ swaps: {}, plays: { i1: { move: 0, targets: ["w2"] } } }, { swaps: { i1: "i2" }, plays: { i2: { move: 0, targets: ["w1"] } } }];
    for (const draft of drafts) {
      const { choice } = composed(action(), draft);
      expect(composed(action(), draftOf(choice)).choice).toEqual(choice);
    }
    expect(draftOf({ enter: ["i2"] })).toMatchObject({ enter: ["i2"] });
  });

  it("knows whether a choice still answers what is asked", () => {
    const chosen = { actors: [{ id: "i1", move: 0, targets: ["w1"] }] };
    expect(answers(action(), chosen)).toBe(true);
    // Another Pokémon took the field, the move is forbidden, the reserve changed, an entry is asked instead.
    expect(answers(action(), { actors: [{ id: "i9", move: 0 }] })).toBe(false);
    expect(answers(action(), { actors: [{ id: "i1", move: 1 }] })).toBe(false);
    expect(answers(action(), { actors: [{ id: "i1", swap: "i9", move: 0 }] })).toBe(false);
    expect(answers(action(), { actors: [{ id: "i1", swap: "i3" }] })).toBe(true);
    expect(answers({ asks: "entree", enter: { among: ["i2"], places: 1 } }, chosen)).toBe(false);
    expect(answers({ asks: "entree", enter: { among: ["i2"], places: 1 } }, { enter: ["i2"] })).toBe(true);
    // The flight: asked for, then refused by the game master for this step.
    expect(answers(action(), { leave: true })).toBe(true);
    expect(answers(action({ refused: true }), { leave: true })).toBe(false);
    expect(answers({ asks: "rien" }, { leave: true })).toBe(false);
    expect(answers({ asks: "rien", items: [{ item: "Rappel", quantity: 1, on: ["i1"] }] }, { item: { item: "Rappel", on: "i1" } })).toBe(true);
  });

  it("tells how effective the type of a move is, for the opponents whose types are known", () => {
    const foe = (id: string, types: string[] | undefined, place: SeenFighter["place"] = "terrain"): SeenFighter => ({
      id, name: id.toUpperCase(), side: "adversaires", level: 5, species: "U1", place, statuses: [], stages: [], tags: [], ...(types ? { types } : {}),
    });
    const text = (types: Array<string[] | undefined>, change: Partial<MoveOrder> = {}, master = false) => effectText(move(0, { among: undefined, ...change }), { fighters: types.map((one, index) => foe(`w${index + 1}`, one)) }, master);
    expect(text([["Plante"]])).toBe("Super efficace (×2)");
    expect(text([["Plante", "Acier"]])).toBe("Super efficace (×4)");
    expect(text([["Eau"]])).toBe("Peu efficace (×0,5)");
    expect(text([["Normal"]], { type: "Spectre" })).toBe("Sans effet");
    expect(text([["Normal"]])).toBe("");
    // Types unknown to the player, or « Divin »: nothing is said.
    expect(text([undefined])).toBe("");
    expect(text([["Divin"]])).toBe("");
    // Several opponents: each by its name, among those the move may reach; one only, without it.
    expect(text([["Plante"], ["Eau"]])).toBe("Super efficace (×2) sur W1, peu efficace (×0,5) sur W2");
    expect(text([["Plante"], ["Eau"]], { among: ["w2"] })).toBe("Peu efficace (×0,5)");
    expect(effectText(move(0), { fighters: [foe("w1", ["Plante"], "réserve")] }, false)).toBe("");
    // A move that deals no damage, « Lutte ».
    expect(text([["Plante"]], { hurts: undefined })).toBe("");
    expect(text([["Plante"]], { index: -1 })).toBe("");
  });
});
