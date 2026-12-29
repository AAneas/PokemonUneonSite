import { describe, expect, it } from "vitest";
import capacitesData from "../../data/capacites.json";
import { createBattle, playTurn, sendIn, swapIn, withCombatant, type BattleState, type CombatantInput } from "./battle";
import { act, fight, get, mon, plain } from "./fightTesting";
import { choiceText, cleanChoice, hpViewOf, seenBattle, type BattleReader, type SeenBattle } from "./sharedBattle";
import { SHOWN_TURNS, shownOf, stepOf, withoutHp } from "./shownBattle";

// What the base keeps of a fight for those who follow it (migration 0018), and what each reader sees of it: never more
// than their expertise and their Pokédex allow (S14), nor a die, nor what the other side still hides.

const tackle = plain("Charge", { power: 40 });
const { moves } = capacitesData as unknown as { moves: Array<{ name: string }> };
const show = (state: BattleState) => shownOf(state, { characterOf: (one) => one.owner ?? "iris", speciesOf: (one) => `U-${one.id}`, trainers: { iris: "Iris", noé: "Noé" }, waits: ["iris"] });
const reader = (change: Partial<BattleReader> = {}): BattleReader => ({ master: false, mine: ["iris"], expertise: "debutant", knows: () => false, ...change });
const seen = (state: BattleState, change?: Partial<BattleReader>): SeenBattle => seenBattle(show(state), reader(change));
const one = (battle: SeenBattle, id: string) => battle.fighters.find((fighter) => fighter.id === id);

/** Iris and Noé, two Pokémon each, against a trainer who hides its second one. */
function table(): BattleState {
  const of = (owner: string, ids: string[]): CombatantInput[] => ids.map((id) => ({ ...mon(id, [tackle], { side: "joueurs", owner, waiting: true }), name: id.toUpperCase() }));
  return createBattle({
    combatants: [...of("iris", ["i1", "i2"]), ...of("noé", ["n1", "n2"]), { ...mon("w1", [tackle], { side: "adversaires", types: ["Feu"], item: "Loupe" }), name: "Premier" },
      { ...mon("w2", [tackle], { side: "adversaires", waiting: true }), name: "Second" }],
    seed: "essai", rosters: { joueurs: { field: 2, chooses: true }, adversaires: { field: 1, chooses: true } },
  });
}

describe("what the base keeps of a fight", () => {
  it("names the step a choice is made for: the turn to come, and whether a Pokémon must enter first", () => {
    let state = table();
    expect(stepOf(state)).toBe("1:entree");
    state = sendIn(state, "i1");
    expect(stepOf(state)).toBe("1:entree");
    state = sendIn(state, "n1");
    expect(stepOf(state)).toBe("1:action");
    // Changing Pokémon while the turn is prepared leaves the step as it is.
    expect(stepOf(swapIn(state, "i1", "i2"))).toBe("1:action");
    state = playTurn(state, [act("i1", "w1"), act("n1", "w1"), act("w1", "i1")]);
    expect(stepOf(state)).toBe("2:action");
    expect(stepOf(withCombatant(state, "w1", (fighter) => { fighter.hp = 0; }))).toBe("2:entree");
    expect(stepOf(playTurn(withCombatant(fight([mon("a", [tackle]), mon("b", [tackle])]), "b", (fighter) => { fighter.hp = 1; }), [act("a", "b")]))).toBe("fin");
  });

  it("tells no HP in numbers to those who may not read them, whatever the move", () => {
    const told: string[] = [];
    for (const { name } of moves) {
      let state = fight([
        { ...mon("a", [name, tackle], { item: "Loupe" }), owner: "iris" }, mon("b", [tackle, name]), { ...mon("r", [tackle], { waiting: true }), owner: "iris" }, mon("s", [tackle], { waiting: true }),
      ]);
      for (const id of ["a", "b"]) state = withCombatant(state, id, (fighter) => { fighter.hp = 210; });
      for (let turn = 0; turn < 3 && !state.outcome; turn += 1) {
        const playing = state.combatants.filter((fighter) => !fighter.waiting && fighter.hp > 0 && !fighter.fled);
        try {
          state = playTurn(state, playing.map((fighter) => act(fighter.id, playing.find((other) => other.side !== fighter.side)?.id ?? fighter.id, turn === 1 ? 1 : 0)));
        } catch {
          // The move may not be used that way this turn (the first turn only, held to another one).
          break;
        }
      }
      const shown = show(state);
      for (const line of shown.log) {
        if (line.plain !== undefined) told.push(line.plain);
        expect(line.plain ?? line.text, name).not.toMatch(/\d+ PV|résultat/);
        if (line.plain !== undefined) expect(line.of?.every((id) => shown.fighters.some((fighter) => fighter.id === id)), line.text).toBe(true);
      }
      const beginner = JSON.stringify(seen(state));
      expect(beginner, name).not.toMatch(/\d+ PV|"hp"|"maxHp"|"percent"/);
    }
    // The lines stay sentences.
    expect(new Set(told.map((line) => /perd des PV|récupère des PV|se blesse|équilibrent|clone|revient|perdrait des PV/.test(line)))).toEqual(new Set([true]));
    expect(told.length).toBeGreaterThan(moves.length);
  }, 30_000);

  it("puts the lines that tell HP in words", () => {
    for (const [text, plain_] of [
      ["Magicarpe perd 12 PV (coup critique).", "Magicarpe perd des PV (coup critique)."],
      ["Alpha est confus : il se blesse (12 PV).", "Alpha est confus : il se blesse."],
      ["Alpha crée un clone de 100 PV contre 100 PV.", "Alpha crée un clone."],
      ["Rappel : Alpha revient avec 200 PV.", "Rappel : Alpha revient."],
      ["Les PV de Alpha et de Bêta s'équilibrent (120 et 130).", "Les PV de Alpha et de Bêta s'équilibrent."],
      ["Alpha a déjà tous ses PV.", "Alpha a déjà tous ses PV."],
    ]) expect(withoutHp(text)).toBe(plain_);
  });

  it("says nothing of the dice, of what the other side holds nor of the Pokémon it still hides", () => {
    let state = sendIn(sendIn(table(), "i1"), "n1");
    state = playTurn(state, [act("i1", "w1"), act("n1", "w1"), act("w1", "i1")]);
    for (const change of [{}, { master: true }, { expertise: "expert" }] as Array<Partial<BattleReader>>) {
      const sent = JSON.stringify(seen(state, change));
      expect(sent).not.toMatch(/Second|Loupe|rolls|seed|sides/);
    }
    // Once it entered it was seen, even back in reserve; a player's Pokémon in reserve is told to its player only.
    state = swapIn(state, "w1", "w2");
    expect(one(seen(state), "w1")).toMatchObject({ place: "réserve", name: "Premier" });
    expect(one(seen(state), "w2")).toMatchObject({ place: "terrain", name: "Second" });
    expect(one(seen(state), "i2")).toMatchObject({ place: "réserve" });
    expect(one(seen(state), "n2")).toBeUndefined();
    expect(one(seen(state, { mine: [] }), "i2")).toBeUndefined();
    expect(one(seen(state, { master: true }), "n2")).toMatchObject({ place: "réserve", hp: 400 });
  });

  it("keeps the last turns of the journal, with the one that is prepared", () => {
    let state = createBattle({
      combatants: [mon("a", [tackle], { stats: { hp: 4000 } }), mon("r", [tackle], { waiting: true }), mon("b", [tackle], { stats: { hp: 4000 } })],
      seed: "essai", rosters: { joueurs: { field: 1, chooses: true } },
    });
    const turns = () => [...new Set(show(state).log.map((line) => line.turn))];
    for (let turn = 0; turn < 9; turn += 1) state = playTurn(state, [act("a", "b"), act("b", "a")]);
    expect(turns()).toEqual([5, 6, 7, 8, 9]);
    state = swapIn(state, "a", "r");
    expect(turns()).toEqual([5, 6, 7, 8, 9, 10]);
    expect(turns()).toHaveLength(SHOWN_TURNS);
  });
});

describe("what each reader sees of a fight", () => {
  it("tells the HP by expertise: words, then a bar, then numbers (S14)", () => {
    const own = { side: "joueurs" as const, owner: "iris" };
    const ally = { side: "joueurs" as const, owner: "noé" };
    const foe = { side: "adversaires" as const };
    const views = (change: Partial<BattleReader>) => [own, ally, foe].map((fighter) => hpViewOf(fighter, reader(change)));
    expect(views({ expertise: "debutant" })).toEqual([0, 0, 0]);
    expect(views({ expertise: "confirme" })).toEqual([2, 1, 1]);
    expect(views({ expertise: "avance" })).toEqual([2, 2, 1]);
    expect(views({ expertise: "expert" })).toEqual([2, 2, 2]);
    expect(views({ expertise: "debutant", master: true })).toEqual([2, 2, 2]);
    // Who watches without a character in the fight reads the others as allies.
    expect(views({ expertise: "confirme", mine: [] })).toEqual([1, 1, 1]);

    let state = sendIn(sendIn(table(), "i1"), "n1");
    state = withCombatant(state, "i1", (fighter) => { fighter.hp = 60; });
    state = withCombatant(state, "w1", (fighter) => { fighter.hp = 1; });
    expect(one(seen(state), "i1")).toMatchObject({ word: "À bout de forces" });
    expect(one(seen(state, { expertise: "confirme" }), "i1")).toMatchObject({ hp: 60, maxHp: 400 });
    // One HP left is not 0 %.
    expect(one(seen(state, { expertise: "confirme" }), "w1")).toMatchObject({ percent: 1 });
    expect(one(seen(state, { expertise: "expert" }), "w1")).toMatchObject({ hp: 1, maxHp: 400 });
    for (const change of [{}, { expertise: "confirme" }, { expertise: "expert" }] as Array<Partial<BattleReader>>) {
      for (const fighter of seen(state, change).fighters) {
        expect(["hp", "percent", "word"].filter((key) => key in fighter)).toHaveLength(1);
      }
    }
  });

  it("tells a line in numbers only when all the HP it tells are for the reader", () => {
    let state = sendIn(sendIn(table(), "i1"), "n1");
    state = playTurn(state, [act("i1", "w1"), act("n1", "w1"), act("w1", "i1")]);
    const numbers = (change: Partial<BattleReader>) => seen(state, change).log.filter((line) => /\d+ PV/.test(line.text)).map((line) => /^\S+/.exec(line.text)?.[0]);
    expect(numbers({ expertise: "debutant" })).toEqual([]);
    expect(numbers({ expertise: "confirme" })).toEqual(["I1"]);
    expect(numbers({ expertise: "confirme", mine: ["noé"] })).toEqual([]);
    expect(numbers({ expertise: "expert" }).sort()).toEqual(["I1", "Premier", "Premier"]);
  });

  it("tells the types of an opponent once its species is in the Pokédex of the character, or when a crystal shows them", () => {
    let state = sendIn(sendIn(table(), "i1"), "n1");
    expect(one(seen(state), "w1")).not.toHaveProperty("types");
    expect(one(seen(state, { knows: (species) => species === "U-w1" }), "w1")).toMatchObject({ types: ["Feu"] });
    expect(one(seen(state, { master: true }), "w1")).toMatchObject({ types: ["Feu"] });
    expect(one(seen(state), "n1")).toMatchObject({ types: ["Neutre"] });
    state = withCombatant(state, "w1", (fighter) => { fighter.tera = "Eau"; fighter.types = ["Eau"]; });
    expect(one(seen(state), "w1")).toMatchObject({ types: ["Eau"], tera: "Eau" });
  });
});

describe("what a player answers", () => {
  it("keeps of what was sent only what a choice is made of", () => {
    expect(cleanChoice(null)).toEqual({});
    expect(cleanChoice("i1")).toEqual({});
    expect(cleanChoice(["i1"])).toEqual({});
    expect(cleanChoice({ enter: ["i1", 2, "i2", "i3"], leave: "oui", autre: 1 })).toEqual({ enter: ["i1", "i2"] });
    expect(cleanChoice({ leave: true })).toEqual({ leave: true });
    expect(cleanChoice({ item: { item: "Potion" } })).toEqual({});
    expect(cleanChoice({
      item: { item: "Potion", on: "i1" },
      actors: [{ id: "i1", swap: "i2", tera: "Feu", mega: "", move: 1, targets: ["w1", null], bet: "pair", hits: 5 }, { id: "x".repeat(81) }, { id: "i3" }],
    })).toEqual({ item: { item: "Potion", on: "i1" }, actors: [{ id: "i1", swap: "i2", tera: "Feu", mega: "", move: 1, targets: ["w1"], bet: "pair" }] });
    expect(cleanChoice({ actors: [{ id: "i1", move: 1.5, bet: "nul" }] })).toEqual({ actors: [{ id: "i1" }] });
  });

  it("tells a choice in words", () => {
    const words = (choice: Parameters<typeof choiceText>[0], leave?: "fuir" | "abandonner") => choiceText(choice, {
      nameOf: (id) => id.toUpperCase(), moveOf: (_, index) => ["Charge", "Trempette"][index], leave,
    });
    expect(words({ enter: ["i1"] })).toBe("➡️ I1 entre en combat");
    expect(words({ enter: ["i1", "i2"] })).toBe("➡️ I1 et I2 entrent en combat");
    expect(words({ leave: true })).toBe("🏳️ demande à fuir");
    expect(words({ leave: true }, "abandonner")).toBe("🏳️ demande à abandonner");
    expect(words({ actors: [{ id: "i1", move: 0, targets: ["w1"] }], item: { item: "Potion", on: "i1" } })).toBe("Charge sur W1 · 🎒 Potion sur I1");
    expect(words({ actors: [{ id: "i1", swap: "i2", tera: "Feu", move: 1, bet: "pair" }] })).toBe("🔄 I2 à la place de I1 · 💎 Téra Feu · Trempette (pari pair)");
    expect(words({ actors: [{ id: "i1", move: 0 }, { id: "i2" }] })).toBe("I1 : Charge · I2 : continue sa capacité");
  });
});

it("leaves the fight as it was", () => {
  const state = sendIn(sendIn(table(), "i1"), "n1");
  const before = JSON.stringify(state);
  show(state);
  expect(JSON.stringify(state)).toBe(before);
  expect(get(state, "w1").item).toBe("Loupe");
});
