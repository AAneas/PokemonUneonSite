import { describe, expect, it } from "vitest";
import { createDice, randomSeed, scriptedDice } from "./dice";

describe("dice", () => {
  it("gives the same rolls for the same seed, and others for another seed", () => {
    const rolls = (seed: string) => {
      const dice = createDice(seed);
      return Array.from({ length: 50 }, () => dice.d100());
    };
    expect(rolls("table-1")).toEqual(rolls("table-1"));
    expect(rolls("table-1")).not.toEqual(rolls("table-2"));
  });

  it("goes on where a saved fight stopped", () => {
    const whole = createDice("reprise");
    const first = [whole.d20(), whole.d100(), whole.d1000()];
    const rest = [whole.d100(), whole.range(2, 5)];
    expect(whole.drawn).toBe(5);

    const resumed = createDice("reprise", first.length);
    expect([resumed.d100(), resumed.range(2, 5)]).toEqual(rest);
    expect(resumed.drawn).toBe(5);
  });

  it("stays within each die and reaches both ends", () => {
    const dice = createDice("bornes");
    const d20 = Array.from({ length: 2000 }, () => dice.d20());
    expect(Math.min(...d20)).toBe(1);
    expect(Math.max(...d20)).toBe(20);
    const range = Array.from({ length: 500 }, () => dice.range(2, 5));
    expect(new Set(range)).toEqual(new Set([2, 3, 4, 5]));
    const d1000 = Array.from({ length: 500 }, () => dice.d1000());
    expect(d1000.every((value) => Number.isInteger(value) && value >= 1 && value <= 1000)).toBe(true);
  });

  it("is fair: each face of a d20 comes out about one time in twenty", () => {
    const dice = createDice("équité");
    const counts = new Array(21).fill(0);
    for (let index = 0; index < 20_000; index += 1) counts[dice.d20()] += 1;
    for (let face = 1; face <= 20; face += 1) expect(Math.abs(counts[face] / 20_000 - 0.05)).toBeLessThan(0.01);
  });

  it("keeps every roll with what it was for", () => {
    const dice = createDice("journal");
    const accuracy = dice.d100("Précision");
    const critical = dice.d20("Critique");
    expect(dice.rolls).toEqual([
      { label: "Précision", sides: 100, value: accuracy },
      { label: "Critique", sides: 20, value: critical },
    ]);
  });

  it("refuses a die that does not exist", () => {
    const dice = createDice("erreurs");
    expect(() => dice.roll(0)).toThrow();
    expect(() => dice.roll(2.5)).toThrow();
    expect(() => dice.range(5, 2)).toThrow();
  });

  it("draws a new seed each time", () => {
    expect(randomSeed()).not.toBe(randomSeed());
  });

  it("gives the results rolled on the table, in order", () => {
    const dice = scriptedDice([51, 20, 3]);
    expect([dice.d100(), dice.d20(), dice.range(2, 5)]).toEqual([51, 20, 4]);
    expect(() => dice.d20()).toThrow("Plus de résultat");
    expect(() => scriptedDice([21]).d20()).toThrow("impossible");
  });
});
