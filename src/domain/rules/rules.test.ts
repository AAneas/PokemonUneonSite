import { describe, expect, it } from "vitest";
import { DIVINE_TYPE, TYPE_NAMES, typeMultiplier, typeMultiplierAgainst } from "../../data/typeEffectiveness";
import { createDice, scriptedDice } from "../dice";
import { accuracyThreshold, rollCritical, rollEffect, rollHit, rollHitCount } from "./accuracy";
import { attemptCapture, ballBonus, captureDestination, captureScore, statusBonus, type CaptureInput } from "./capture";
import { computeDamage, stabMultiplier, weatherMultiplier, type Weather } from "./damage";
import { pcAccess } from "./pc";
import { floor, round } from "./rounding";
import { confusionDamage, paralysedSpeed, rollSleepTurns, statusDamage, weatherDamage } from "./status";
import { accuracyStageMultiplier, stageMultiplier, statsAtLevel } from "./stats";
import { turnOrder } from "./turnOrder";

describe("rounding", () => {
  it("rounds as the workbook does, whatever binary fractions make of decimals", () => {
    expect(0.57 * 100).toBeLessThan(57);
    expect(floor(0.57 * 100)).toBe(57);
    expect(floor(56.9)).toBe(56);
    expect(round(31.5)).toBe(32);
    expect(round(-1.11)).toBe(-1);
    expect(round(-1.5)).toBe(-2);
  });
});

describe("statistics", () => {
  it("gives the statistics of the workbook: Gourmelet at level 5", () => {
    expect(statsAtLevel([50, 50, 45, 30, 40, 39], 5)).toEqual({
      hp: 24, attack: 12, defense: 11, specialAttack: 10, specialDefense: 11, speed: 10,
    });
  });

  it("asks for six base statistics", () => {
    expect(() => statsAtLevel([50, 50, 45], 5)).toThrow();
  });

  it("raises and lowers a statistic by stages, from −6 to +6", () => {
    expect(stageMultiplier(0)).toBe(1);
    expect(stageMultiplier(1)).toBe(1.5);
    expect(stageMultiplier(6)).toBe(4);
    expect(stageMultiplier(9)).toBe(4);
    expect(stageMultiplier(-2)).toBe(0.5);
    expect(stageMultiplier(-6)).toBe(0.25);
    expect(accuracyStageMultiplier(6)).toBe(3);
    expect(accuracyStageMultiplier(-6)).toBeCloseTo(1 / 3);
  });
});

describe("type table", () => {
  const types = [...TYPE_NAMES, DIVINE_TYPE];

  it("holds the 19 × 19 relations of the workbook", () => {
    expect(types).toHaveLength(19);
    const counts = new Map<number, number>();
    for (const attacking of types) {
      for (const defending of types) {
        const multiplier = typeMultiplier(attacking, defending);
        counts.set(multiplier, (counts.get(multiplier) ?? 0) + 1);
      }
    }
    // 💥Combats, N2:P157: 51 + 18 relations of 2, 61 + 18 of 0,5 and 8 of 0; every other pair is 1.
    expect(Object.fromEntries(counts)).toEqual({ 2: 69, 0.5: 79, 0: 8, 1: 205 });
  });

  it("gives 0, 1/2, 1 and 2 against one type", () => {
    expect(typeMultiplier("Sol", "Vol")).toBe(0);
    expect(typeMultiplier("Sol", "Plante")).toBe(0.5);
    expect(typeMultiplier("Sol", "Eau")).toBe(1);
    expect(typeMultiplier("Sol", "Acier")).toBe(2);
  });

  it("multiplies the relations of a Pokémon with two types", () => {
    expect(typeMultiplierAgainst("Roche", ["Feu", "Vol"])).toBe(4);
    expect(typeMultiplierAgainst("Plante", ["Feu", "Vol"])).toBe(0.25);
    expect(typeMultiplierAgainst("Eau", ["Plante", "Feu"])).toBe(1);
    expect(typeMultiplierAgainst("Électrique", ["Eau", "Sol"])).toBe(0);
    expect(typeMultiplierAgainst("Normal", [])).toBe(1);
  });

  it("makes Divin hit every other type twice as hard, and take half from each", () => {
    for (const type of TYPE_NAMES) {
      expect(typeMultiplier(DIVINE_TYPE, type)).toBe(2);
      expect(typeMultiplier(type, DIVINE_TYPE)).toBe(0.5);
    }
    expect(typeMultiplier(DIVINE_TYPE, DIVINE_TYPE)).toBe(1);
    // Even a type that would not touch the other type of the Pokémon.
    expect(typeMultiplierAgainst("Sol", [DIVINE_TYPE, "Vol"])).toBe(0);
  });

  it("leaves a type that the table does not hold at 1", () => {
    expect(typeMultiplier("Stellaire", "Feu")).toBe(1);
    expect(typeMultiplier("Feu", "Stellaire")).toBe(1);
    expect(typeMultiplier(DIVINE_TYPE, "Stellaire")).toBe(1);
  });

  // The twentieth type (DOCUMENT_CODAGE.md, annexe I.6): to write with the Terastallization, which says whether a
  // Pokémon is Terastallized. Until then it gives and takes 1, as above.
  it.todo("gives Stellaire 1.5 from a Terastallized Pokémon, and 1 from any other");
  it.todo("has Stellaire hit a Terastallized Pokémon twice as hard, and any other at 1");
});

describe("damage", () => {
  // The eight examples of 💥Combats, rows 2 to 9: one hit each, without STAB.
  const examples: Array<[number, number, number, string, number, Weather, number, string[], number, number]> = [
    [15, 30, 50, "Eau", 1, "Zénith", 24, ["Plante", "Feu"], 8, 12],
    [18, 30, 50, "Vol", 1.1, "Rien", 35, ["Glace"], 12, 18],
    [24, 27, 60, "Ténèbres", 1.5, "Rien", 41, ["Acier", "Sol"], 21, 32],
    [11, 20, 55, "Feu", 0.8, "Rien", 13, ["Vol", "Fée"], 12, 18],
    [10, 24, 50, "Roche", 1.2, "Rien", 16, ["Feu", "Plante"], 34, 51],
    [12, 20, 40, "Eau", 1, "Rien", 17, ["Poison", "Ténèbres"], 10, 15],
    [11, 20, 40, "Eau", 1, "Rien", 17, ["Feu", "Fée"], 21, 32],
    [10, 17, 40, "Normal", 1, "Rien", 21, ["Ténèbres", "Poison"], 6, 9],
  ];

  it.each(examples)(
    "level %i, attack %i, power %i, %s, bonus %f, %s, defense %i against %j: %i, critical %i",
    (level, attack, power, moveType, bonus, weather, defense, defenderTypes, damage, critical) => {
      const result = computeDamage({ level, attack, power, moveType, bonus, weather, defense, defenderTypes });
      expect(result.damage).toBe(damage);
      expect(result.critical).toBe(critical);
    },
  );

  const charge = { level: 10, attack: 17, power: 40, moveType: "Normal", defense: 21 };

  it("adds the STAB to the bonus when the Pokémon has the type of its move", () => {
    expect(stabMultiplier("Normal", ["Normal", "Vol"])).toBe(1.25);
    expect(stabMultiplier("Normal", ["Feu"])).toBe(1);
    // (3 + 2) × 1,25 = 6,25, rounded down to 6; × 1,29 = 7,74.
    expect(computeDamage({ ...charge, defenderTypes: ["Eau"], attackerTypes: ["Normal"] }).damage).toBe(8);
    expect(computeDamage({ ...charge, defenderTypes: ["Eau"], attackerTypes: ["Feu"] }).damage).toBe(6);
    // The STAB comes on top of the bonus: (3 + 2) × 1,2 × 1,25 = 7,5, rounded down to 7; × 1,29 = 9,03.
    expect(computeDamage({ ...charge, defenderTypes: ["Eau"], attackerTypes: ["Normal"], bonus: 1.2 }).damage).toBe(9);
  });

  it("applies type multipliers of 0, 1/4, 1/2, 1, 2 and 4", () => {
    const against = (moveType: string, defenderTypes: string[]) => computeDamage({ ...charge, moveType, defenderTypes });
    expect(against("Normal", ["Spectre"])).toMatchObject({ damage: 0, critical: 0, effectiveness: 0 });
    expect(against("Plante", ["Feu", "Vol"])).toMatchObject({ damage: 1, effectiveness: 0.25 });
    expect(against("Normal", ["Roche"])).toMatchObject({ damage: 3, effectiveness: 0.5 });
    expect(against("Normal", ["Eau"])).toMatchObject({ damage: 6, effectiveness: 1 });
    expect(against("Combat", ["Normal"])).toMatchObject({ damage: 13, effectiveness: 2 });
    expect(against("Roche", ["Feu", "Vol"])).toMatchObject({ damage: 26, effectiveness: 4 });
  });

  it("deals nothing with a power of zero", () => {
    expect(computeDamage({ ...charge, power: 0, defenderTypes: ["Eau"] })).toMatchObject({ damage: 0, critical: 0 });
  });

  it("knows what each weather helps and hinders", () => {
    expect(weatherMultiplier("Feu", "Zénith")).toBe(1.5);
    expect(weatherMultiplier("Eau", "Zénith")).toBe(0.5);
    expect(weatherMultiplier("Eau", "Pluie")).toBe(1.5);
    expect(weatherMultiplier("Feu", "Pluie")).toBe(0.5);
    expect(weatherMultiplier("Glace", "Grêle")).toBe(1.5);
    expect(weatherMultiplier("Plante", "Grêle")).toBe(0.5);
    expect(weatherMultiplier("Sol", "Tempête de sable")).toBe(1.5);
    expect(weatherMultiplier("Vol", "Tempête de sable")).toBe(0.5);
    expect(weatherMultiplier("Feu", "Rien")).toBe(1);
    expect(weatherMultiplier("Normal", "Pluie")).toBe(1);
  });
});

describe("accuracy and critical hits", () => {
  it("hits when the d100 is at most the accuracy", () => {
    expect(rollHit(scriptedDice([85]), 85)).toMatchObject({ hit: true, roll: 85 });
    expect(rollHit(scriptedDice([86]), 85)).toMatchObject({ hit: false, roll: 86 });
  });

  it("multiplies the accuracy by 1,1 with a Loupe", () => {
    expect(accuracyThreshold(80, { loupe: true })).toBeCloseTo(88);
    expect(rollHit(scriptedDice([88]), 80, { loupe: true }).hit).toBe(true);
    expect(rollHit(scriptedDice([89]), 80, { loupe: true }).hit).toBe(false);
  });

  it("always hits with an accuracy of « - », even at −6 accuracy and +6 evasion, without rolling", () => {
    const dice = scriptedDice([]);
    expect(rollHit(dice, null, { accuracyStage: -6, evasionStage: 6 })).toEqual({ hit: true, roll: null, threshold: null });
    expect(dice.rolls).toHaveLength(0);
    // The same stages make a move of 100 accuracy miss two times out of three.
    expect(accuracyThreshold(100, { accuracyStage: -6, evasionStage: 6 })).toBeCloseTo(100 / 3);
  });

  it("rolls the critical hit on a d20 of its own: 20, or 19 and 20 with a Griffe Rasoir", () => {
    const dice = scriptedDice([20, 19, 19]);
    expect(rollCritical(dice)).toEqual({ critical: true, roll: 20 });
    expect(rollCritical(dice)).toEqual({ critical: false, roll: 19 });
    expect(rollCritical(dice, { griffeRasoir: true })).toEqual({ critical: true, roll: 19 });
    expect(dice.rolls.map((roll) => roll.sides)).toEqual([20, 20, 20]);
  });

  it("rolls a secondary effect on a third die", () => {
    expect(rollEffect(scriptedDice([30]), 30).happens).toBe(true);
    expect(rollEffect(scriptedDice([31]), 30).happens).toBe(false);
    expect(rollEffect(scriptedDice([]), 100)).toEqual({ happens: true, roll: null });
  });

  it("draws the hits of a move of 2 to 5 hits as in the games: 35 %, 35 %, 15 % and 15 % on a d20", () => {
    const dice = scriptedDice([1, 7, 8, 14, 15, 17, 18, 20]);
    expect(Array.from({ length: 8 }, () => rollHitCount(dice, { min: 2, max: 5 }))).toEqual([2, 2, 3, 3, 4, 4, 5, 5]);
    expect(dice.rolls.every((roll) => roll.sides === 20 && roll.label === "Nombre de coups")).toBe(true);
    // Each face of the d20 once: 7 faces give 2 hits, 7 give 3, 3 give 4 and 3 give 5.
    const faces = scriptedDice(Array.from({ length: 20 }, (_, index) => index + 1));
    const counts = new Map<number, number>();
    for (let face = 1; face <= 20; face += 1) {
      const hits = rollHitCount(faces, { min: 2, max: 5 });
      counts.set(hits, (counts.get(hits) ?? 0) + 1);
    }
    expect([...counts]).toEqual([[2, 7], [3, 7], [4, 3], [5, 3]]);
  });
});

describe("statuses", () => {
  it("takes its share of the maximum HP at the end of a turn, rounded down, 1 at least", () => {
    expect(statusDamage("Brûlure", 100)).toBe(6);
    expect(statusDamage("Poison", 100)).toBe(12);
    expect(statusDamage("Malédiction", 100)).toBe(25);
    expect(statusDamage("Brûlure", 10)).toBe(1);
    expect(statusDamage("Paralysie", 100)).toBe(0);
    expect(statusDamage("Sommeil", 100)).toBe(0);
  });

  it("makes Poison grave worse each turn: 1/16, 1/8, 1/4, then 1/2", () => {
    expect([0, 1, 2, 3, 4, 9].map((turns) => statusDamage("Poison grave", 160, turns))).toEqual([10, 20, 40, 80, 80, 80]);
  });

  it("hurts under Grêle and Tempête de sable, but for the types they spare", () => {
    expect(weatherDamage("Grêle", ["Feu"], 160)).toBe(10);
    expect(weatherDamage("Grêle", ["Eau", "Glace"], 160)).toBe(0);
    expect(weatherDamage("Tempête de sable", ["Plante"], 160)).toBe(10);
    for (const type of ["Roche", "Sol", "Acier"]) expect(weatherDamage("Tempête de sable", [type], 160)).toBe(0);
    expect(weatherDamage("Zénith", ["Glace"], 160)).toBe(0);
    expect(weatherDamage("Rien", ["Feu"], 160)).toBe(0);
  });

  it("knows what confusion and paralysis cost", () => {
    expect(confusionDamage(100)).toBe(8);
    expect(confusionDamage(5)).toBe(1);
    expect(paralysedSpeed(45)).toBe(22);
  });

  it("makes sleep last d3 + 1 turns, each length one time in three", () => {
    const dice = createDice("sommeil");
    const counts: Record<number, number> = {};
    for (let index = 0; index < 1000; index += 1) {
      const turns = rollSleepTurns(dice);
      counts[turns] = (counts[turns] ?? 0) + 1;
    }
    expect(Object.keys(counts).sort()).toEqual(["2", "3", "4"]);
    for (const turns of [2, 3, 4]) expect(Math.abs(counts[turns] / 1000 - 1 / 3)).toBeLessThan(0.03);
  });
});

describe("turn order", () => {
  const names = (entries: Array<{ name: string }>) => entries.map((entry) => entry.name);

  it("plays the highest priority first, then the highest Speed", () => {
    const order = turnOrder([
      { name: "lent", priority: 0, speed: 10 },
      { name: "prioritaire", priority: 1, speed: 1 },
      { name: "rapide", priority: 0, speed: 50 },
    ], scriptedDice([]));
    expect(names(order)).toEqual(["prioritaire", "rapide", "lent"]);
  });

  it("draws between equals", () => {
    const entries = [
      { name: "a", priority: 0, speed: 20 },
      { name: "b", priority: 0, speed: 20 },
      { name: "c", priority: 0, speed: 5 },
    ];
    expect(names(turnOrder(entries, scriptedDice([1])))).toEqual(["a", "b", "c"]);
    expect(names(turnOrder(entries, scriptedDice([2])))).toEqual(["b", "a", "c"]);
  });
});

describe("capture", () => {
  const base: CaptureInput = { roll: 51, ball: "Poké Ball", hp: 10, maxHp: 10, level: 10 };

  // 💥Combats, rows 17 to 38, with the d100 of C15: 51. HP, maximum HP, status, level, bonus, result. The results are
  // those of 40 × HP lost / max HP (demand of 27/12/2026); the workbook, with HP lost / 2,7, gave 102, 94, 97, 101,
  // 98, 89, 106, 97, 95, 90 and 90.
  const examples: Array<[number, number, "Paralysie" | "Brûlure" | null, number, number, number]> = [
    [5, 35, null, 10, 10, 125],
    [7, 51, null, 18, 0, 113],
    [100, 100, null, 15, 18, 97],
    [2, 61, null, 15, 0, 118],
    [19, 38, "Paralysie", 8, 0, 111],
    [1, 18, null, 3, 0, 121],
    [8, 44, "Brûlure", 14, 9, 126],
    [8, 60, null, 18, 0, 113],
    [2, 23, null, 5, 5, 124],
    [17, 45, null, 12, 0, 105],
    [2, 24, null, 5, 0, 119],
  ];

  it.each(examples)("%i HP out of %i, status %s, level %i, bonus %i: %i", (hp, maxHp, status, level, bonus, result) => {
    expect(captureScore({ roll: 51, ball: "Poké Ball", hp, maxHp, level, bonus, statuses: status ? [status] : [] })).toBe(result);
  });

  it("succeeds from 90", () => {
    // ⌊51 + round(40 × 3 / 45) + 88 / 3⌋ = ⌊83,3⌋ = 83, + 7 (bonus) = 90; one less fails.
    expect(attemptCapture({ roll: 51, ball: "Poké Ball", hp: 42, maxHp: 45, level: 12, bonus: 7 })).toEqual({ outcome: "captured", score: 90 });
    expect(attemptCapture({ roll: 51, ball: "Poké Ball", hp: 42, maxHp: 45, level: 12, bonus: 6 })).toEqual({ outcome: "failed", score: 89 });
  });

  it("counts the wounds at 100 %, 50 % and nearly 0 % of the HP: 40 × HP lost / max HP", () => {
    const at = (hp: number) => captureScore({ ...base, hp, maxHp: 100, level: 10 });
    expect(at(100)).toBe(51 + 0 + 30);
    expect(at(50)).toBe(51 + 20 + 30);
    expect(at(1)).toBe(51 + 40 + 30);
    // Max HP of 0 count as 1.
    expect(captureScore({ ...base, hp: 0, maxHp: 0, level: 10 })).toBe(51 + 0 + 30);
  });

  it("adds the bonus of the status: only the best one", () => {
    expect(statusBonus(["Sommeil"])).toBe(15);
    expect(statusBonus(["Paralysie"])).toBe(10);
    expect(statusBonus(["Gel"])).toBe(10);
    for (const status of ["Poison", "Brûlure", "Confusion", "Amour"] as const) expect(statusBonus([status])).toBe(5);
    expect(statusBonus(["Confusion", "Sommeil"])).toBe(15);
    expect(statusBonus([])).toBe(0);
  });

  it("adds the bonus of each Ball", () => {
    expect(ballBonus({ ball: "Poké Ball", level: 10 })).toBe(0);
    expect(ballBonus({ ball: "Super Ball", level: 10 })).toBe(10);
    expect(ballBonus({ ball: "Hyper Ball", level: 10 })).toBe(20);
    expect(ballBonus({ ball: "Master Ball", level: 10 })).toBe(100);
  });

  it("gives the Rapide Ball its bonus before any attack only", () => {
    expect(ballBonus({ ball: "Rapide Ball", level: 10 })).toBe(25);
    expect(ballBonus({ ball: "Rapide Ball", level: 10, attacked: true })).toBe(0);
  });

  it("gives the Filet Ball its bonus against Insecte, Eau and Fée only", () => {
    for (const type of ["Insecte", "Eau", "Fée"]) expect(ballBonus({ ball: "Filet Ball", level: 10, types: ["Normal", type] })).toBe(25);
    expect(ballBonus({ ball: "Filet Ball", level: 10, types: ["Feu", "Vol"] })).toBe(0);
  });

  it("gives the Faiblo Ball +30 at level 5, +20 at level 10, +10 at level 20 and nothing at level 21", () => {
    expect([5, 10, 20, 21].map((level) => ballBonus({ ball: "Faiblo Ball", level }))).toEqual([30, 20, 10, 0]);
  });

  it("gives the Chrono Ball +5 for each turn, +30 at most", () => {
    expect([0, 1, 4, 6, 12].map((turns) => ballBonus({ ball: "Chrono Ball", level: 10, turns }))).toEqual([0, 5, 20, 30, 30]);
  });

  it("adds the bonus of the Capstick, the level and the title", () => {
    expect([0, 1, 2, 3, 4].map((capstickLevel) => captureScore({ ...base, capstickLevel }) - captureScore(base))).toEqual([0, 5, 10, 10, 15]);
    expect(captureScore({ ...base, level: 40 })).toBe(51 + 20);
    expect(captureScore({ ...base, bonus: 15 }) - captureScore(base)).toBe(15);
  });

  it("never fails with a Master Ball", () => {
    expect(attemptCapture({ ...base, roll: 1, ball: "Master Ball", level: 100 }).outcome).toBe("captured");
  });

  it("refuses a Pokémon that fainted", () => {
    expect(attemptCapture({ ...base, hp: 0, ball: "Master Ball" }).outcome).toBe("impossible");
  });

  it("catches a Pokémon that wants to join the team without a roll", () => {
    expect(attemptCapture({ ...base, roll: 1, level: 100, wantsToJoin: true })).toMatchObject({ outcome: "captured", score: null });
  });

  it("refuses a legendary Pokémon until the last upgrade of the Capstick", () => {
    const legendary = { ...base, roll: 100, hp: 1, restricted: true };
    expect(attemptCapture(legendary).outcome).toBe("impossible");
    expect(attemptCapture({ ...legendary, trainerCapstickLevel: 3 }).outcome).toBe("impossible");
    expect(attemptCapture({ ...legendary, ball: "Master Ball" }).outcome).toBe("impossible");
    expect(attemptCapture({ ...legendary, trainerCapstickLevel: 4 }).outcome).toBe("captured");
  });

  it("exchanges with the PC at a Centre Pokémon; elsewhere the Capstick sends there, and brings back after the Centre Ranger 8", () => {
    const trainer = { npc: false, capstick: false, capstickUpgrades: 0 };
    expect(pcAccess(trainer)).toEqual({ store: false, take: false });
    expect(pcAccess(trainer, true)).toEqual({ store: true, take: true });
    expect(pcAccess({ ...trainer, capstick: true, capstickUpgrades: 3 })).toEqual({ store: true, take: false });
    expect(pcAccess({ ...trainer, capstick: true, capstickUpgrades: 4 })).toEqual({ store: true, take: true });
    // Upgrades noted before the Capstick itself: none.
    expect(pcAccess({ ...trainer, capstickUpgrades: 4 })).toEqual({ store: false, take: false });
    expect(pcAccess({ ...trainer, npc: true })).toEqual({ store: true, take: true });
  });

  it("keeps the seventh Pokémon in a closed Ball until the Capstick sends it to the PC", () => {
    expect(captureDestination(5, false)).toBe("team");
    expect(captureDestination(6, false)).toBe("closed-ball");
    expect(captureDestination(6, true)).toBe("pc");
  });
});
