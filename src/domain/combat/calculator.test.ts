import { describe, expect, it } from "vitest";
import { playTurn, rehearseTurn, withStage, type Move } from "./battle";
import { estimateDamage, type DamageSide } from "./calculator";
import { act, dmg, fight, get, hits, loaded, mon, named, plain, told } from "./fightTesting";

/** A Pokémon of the tests (fightTesting.ts: level 50, 400 HP, 100 everywhere, no weakness nor STAB), for the calculator. */
function side(id: string, moves: ReadonlyArray<string | Move> = [], extra: Parameters<typeof mon>[2] & Pick<DamageSide, "stages"> = {}): DamageSide {
  const { stages, ...rest } = extra;
  const { id: _id, side: _side, ...input } = mon(id, moves, rest);
  return { ...input, ...(stages ? { stages } : {}) };
}

const ask = (move: string | Move, attacker: Parameters<typeof side>[2] = {}, target: Parameters<typeof side>[2] = {}, field: { weather?: "Zénith" | "Pluie" } = {}) =>
  estimateDamage({ attacker: side("a", [move], attacker), target: side("b", [], target), ...field });

describe("rehearseTurn", () => {
  it("tells each hit whole and takes no HP, where the fight cuts it down to the HP left", () => {
    const start = fight([mon("a", [plain("Coup")]), mon("b", [], { hp: 10 })]);
    const played = playTurn(start, [act("a", "b")], loaded());
    expect(hits(played, "b")).toEqual([10]);
    expect(get(played, "b").hp).toBe(0);

    const rehearsed = rehearseTurn(start, [act("a", "b")], loaded());
    expect(hits(rehearsed, "b")).toEqual([dmg(40)]);
    expect(get(rehearsed, "b").hp).toBe(10);
    expect(told(rehearsed)).toContain(`Bêta perdrait ${dmg(40)} PV.`);
    // The fight it was given is not changed.
    expect(get(start, "b").hp).toBe(10);
  });
});

describe("estimateDamage", () => {
  it("gives what the fight deals, without and with a critical hit", () => {
    const estimate = ask(plain("Coup"));
    expect(estimate.usual).toEqual({ min: dmg(40), max: dmg(40) });
    expect(estimate.critical).toEqual({ min: dmg(40, { critical: true }), max: dmg(40, { critical: true }) });
    expect(estimate.hits).toEqual({ min: 1, max: 1 });
    expect(estimate.effectiveness).toBe(1);
    expect(estimate.mayDealNothing).toBe(false);
    expect(estimate.told).toEqual([]);
    expect([estimate.targetHp, estimate.targetMaxHp]).toEqual([400, 400]);

    // The very numbers of a fight between the same Pokémon.
    const start = fight([mon("a", [plain("Coup")]), mon("b", [])]);
    expect(hits(playTurn(start, [act("a", "b")], loaded()), "b")).toEqual([estimate.usual!.min]);
    expect(hits(playTurn(start, [act("a", "b")], loaded({ Critique: 20 })), "b")).toEqual([estimate.critical!.min]);
  });

  it("is not cut down to the HP the target has left", () => {
    const estimate = ask(plain("Coup"), {}, { hp: 10 });
    expect(estimate.usual).toEqual({ min: dmg(40), max: dmg(40) });
    expect([estimate.targetHp, estimate.targetMaxHp]).toEqual([10, 400]);
  });

  it("supposes the move hits, whatever its accuracy", () => {
    expect(ask(plain("Coup", { accuracy: 30 })).usual).toEqual({ min: dmg(40), max: dmg(40) });
  });

  it("goes from the fewest hits to the most", () => {
    const several = ask(plain("Rafale", { power: 15, hits: { min: 2, max: 5 } }));
    expect(several.hits).toEqual({ min: 2, max: 5 });
    expect(several.usual).toEqual({ min: 2 * dmg(15), max: 5 * dmg(15) });
    expect(several.critical).toEqual({ min: 2 * dmg(15, { critical: true }), max: 5 * dmg(15, { critical: true }) });

    const growing = ask(plain("Triple", { power: 20, powers: [20, 40, 60] }));
    expect(growing.hits).toEqual({ min: 3, max: 3 });
    expect(growing.usual).toEqual({ min: dmg(20) + dmg(40) + dmg(60), max: dmg(20) + dmg(40) + dmg(60) });
    expect(ask(named("Furie")).hits).toEqual({ min: 2, max: 5 });
  });

  it("tries every face of the die a move rolls for its power", () => {
    const magnitude = ask(named("Ampleur"));
    expect(magnitude.usual).toEqual({ min: dmg(10, { type: "Sol" }), max: dmg(150, { type: "Sol" }) });
    expect(magnitude.mayDealNothing).toBe(false);

    // « Cadeau »: 40, 80 or 120 of power, or HP given back to the target.
    const present = ask(named("Cadeau"), {}, { hp: 100 });
    expect(present.usual).toEqual({ min: dmg(40, { type: "Normal" }), max: dmg(120, { type: "Normal" }) });
    expect(present.mayDealNothing).toBe(true);
    expect(present.told.join(" ")).toMatch(/Bêta récupère 80 PV/);
  });

  it("follows the stages, the statuses, the bonus of the game master and the weather, as the fight does", () => {
    const start = fight([mon("a", [plain("Coup")]), mon("b", [])]);
    const raised = withStage(withStage(start, "a", "attack", 2), "b", "defense", -1);
    const played = hits(playTurn(raised, [act("a", "b")], loaded()), "b")[0];
    expect(ask(plain("Coup"), { stages: { attack: 2 } }, { stages: { defense: -1 } }).usual).toEqual({ min: played, max: played });
    expect(played).toBeGreaterThan(dmg(40));

    // A burnt Pokémon attacks with three quarters of its Attack; a paralysed one acts all the same here.
    expect(ask(plain("Coup"), { status: ["Brûlure"] }).usual?.min).toBe(dmg(40, { attack: 75 }));
    expect(ask(plain("Coup"), { status: ["Paralysie"] }).usual?.min).toBe(dmg(40));
    expect(ask(plain("Coup"), { bonus: 1.5 }).usual?.min).toBe(dmg(40, { bonus: 1.5 }));
    expect(ask(plain("Braise", { type: "Feu", category: "Spéciale" }), {}, {}, { weather: "Zénith" }).usual?.min).toBe(dmg(40, { type: "Feu", weather: "Zénith" }));
    expect(ask(plain("Braise", { type: "Feu", category: "Spéciale" }), { types: ["Feu"] }).usual?.min).toBe(dmg(40, { type: "Feu", stab: true }));
  });

  it("reads the types of the target", () => {
    const strong = ask(plain("Braise", { type: "Feu", category: "Spéciale" }), {}, { types: ["Plante"] });
    expect(strong.effectiveness).toBe(2);
    expect(strong.usual?.min).toBe(dmg(40, { type: "Feu", effectiveness: 2 }));

    const none = ask(plain("Coup", { type: "Normal" }), {}, { types: ["Spectre"] });
    expect(none).toMatchObject({ usual: null, critical: null, hits: null, effectiveness: 0, mayDealNothing: false });
    expect(none.told).toEqual(["Ça n'a aucun effet sur Bêta."]);
  });

  it("knows the damage the formula does not give, and the critical hits that always are", () => {
    const fixed = ask(plain("Fixe", { power: 0, effects: [{ kind: "damage", rule: "fixed", amount: 20 }] }));
    expect(fixed).toMatchObject({ usual: { min: 20, max: 20 }, critical: null });
    // Half of the HP the target has left, not of those it would have in a fight that went on.
    expect(ask(named("Croc Fatal"), {}, { hp: 101 }).usual).toEqual({ min: 50, max: 50 });

    const always = ask(plain("Sûr", { effects: [{ kind: "critical", stage: "always" }] }));
    expect(always.usual).toBeNull();
    expect(always.critical).toEqual({ min: dmg(40, { critical: true }), max: dmg(40, { critical: true }) });
  });

  it("waits for a move that is prepared, or that lands turns later", () => {
    expect(ask(named("Lance-Soleil")).usual).toEqual({ min: dmg(120, { type: "Plante" }), max: dmg(120, { type: "Plante" }) });
    expect(ask(named("Prescience")).usual).toEqual({ min: dmg(120, { type: "Psy" }), max: dmg(120, { type: "Psy" }) });
  });

  it("says why a move deals nothing", () => {
    const status = ask(named("Rugissement"));
    expect(status).toMatchObject({ usual: null, critical: null, hits: null, effectiveness: null });

    expect(ask(plain("Coup"), { status: ["Sommeil"] }).told).toEqual(["Alpha dort."]);
    expect(ask(named("Riposte")).told).toEqual(["Riposte échoue : aucun dégât à renvoyer."]);
    // « Ronflement » is used asleep.
    expect(ask(named("Ronflement"), { status: ["Sommeil"] }).usual).toEqual({ min: dmg(50, { type: "Normal" }), max: dmg(50, { type: "Normal" }) });
  });

  it("tells the chance to hit as the fight decides it: the accuracy, the stages, or a move that always hits", () => {
    expect(ask(plain("Coup", { accuracy: 85 })).hitChance).toBe(85);
    expect(ask(plain("Coup", { accuracy: 100 })).hitChance).toBe(100);
    expect(ask(plain("Coup", { accuracy: null })).hitChance).toBeNull();
    // One stage less of accuracy, or one more of evasion: three quarters.
    expect(ask(plain("Coup", { accuracy: 100 }), { stages: { accuracy: -1 } }).hitChance).toBe(75);
    expect(ask(plain("Coup", { accuracy: 100 }), {}, { stages: { evasion: 1 } }).hitChance).toBe(75);
    // The damage does not change: it is that of a move that hits.
    expect(ask(plain("Coup", { accuracy: 30 })).usual).toEqual(ask(plain("Coup", { accuracy: 100 })).usual);
  });

  it("refuses a move the attacker does not know", () => {
    expect(() => estimateDamage({ attacker: side("a", []), target: side("b") })).toThrow("L'attaquant ne connaît pas cette capacité.");
  });
});
