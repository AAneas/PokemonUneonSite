import { describe, expect, it } from "vitest";
import { adviceGap, ARENA_ZONES, BADGE_LEVELS, levelAdvice, levelAdviceText, stepLevel } from "./levelAdvice";

describe("levelAdvice", () => {
  it("rises along the way, up to one level under the next champion in the town of the arena", () => {
    expect(stepLevel(0, [])).toBe(5);
    expect(["V1", "R1", "V2"].map((zone) => stepLevel(0, [zone]))).toEqual([7, 8, 10]);
    // With the first badge: from the level of the arena won to that of the next one.
    expect([["V2"], ["V2", "R2"], ["V2", "R2", "V3"]].map((zones) => stepLevel(1, zones))).toEqual([11, 16, 21]);
    for (const [badges, town] of ARENA_ZONES.entries()) expect(stepLevel(badges, [town])).toBe(BADGE_LEVELS[badges] - 1);
    // A table that went further than the arena; the towns of the prologues do not count before their arena.
    expect(stepLevel(1, ["V4"])).toBe(21);
    expect(stepLevel(0, ["V8", "V9"])).toBe(5);
    expect(stepLevel(8, ["V10"])).toBeNull();
  });

  it("shows when the team is below the level of the step", () => {
    expect(levelAdvice([14, 14], 1, ["R2"])).toEqual({ average: 14, aim: 16, target: 22, bonus: 0 });
    expect(levelAdvice([15, 15], 1, ["R2"])).toBeNull();
    expect(levelAdvice([15, 15], 1, ["R2", "V3"])).toMatchObject({ aim: 21 });
    expect(levelAdvice([], 1, ["R2"])).toBeNull();
    expect(levelAdvice([5], 8, [])).toBeNull();
  });

  it("shows sooner with the XP of a spice, and with the title « Éleveur »", () => {
    expect([0, 10, 20, 30].map((bonus) => adviceGap(bonus, false))).toEqual([2, 1, 0, 0]);
    expect(adviceGap(0, true)).toBe(1);
    expect(levelAdvice([15], 1, ["R2"], 10)).toMatchObject({ average: 15, bonus: 10 });
    expect(levelAdvice([15], 1, ["R2"], 0, true)).toMatchObject({ average: 15 });
    // Never at the level of the step.
    expect(levelAdvice([16], 1, ["R2"], 30, true)).toBeNull();
  });

  it("names the strength of the bonus, only with one", () => {
    expect(levelAdviceText({ average: 12, aim: 16, target: 22, bonus: 20 })).toBe("💡 Montée de niveau conseillée : l'équipe est au niveau 12 en moyenne, visez le niveau 16 à cette étape (prochaine arène au niveau 22). Bonus d'XP de l'épice : +20 %.");
    expect(levelAdviceText({ average: 12, aim: 16, target: 22, bonus: 0 })).not.toContain("Bonus");
  });
});
