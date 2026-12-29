import { describe, expect, it } from "vitest";
import { adviceGap, levelAdvice, levelAdviceText } from "./levelAdvice";

describe("levelAdvice", () => {
  it("shows when the team is far enough below the next arena", () => {
    expect(levelAdvice([14, 14], 1)).toEqual({ average: 14, target: 22, bonus: 0 });
    expect(levelAdvice([15, 15], 1)).toBeNull();
    expect(levelAdvice([], 1)).toBeNull();
  });

  it("shows sooner with the XP of a spice, and with the title « Éleveur »", () => {
    expect([0, 10, 20, 30].map((bonus) => adviceGap(bonus, false))).toEqual([8, 7, 6, 5]);
    expect(adviceGap(30, true)).toBe(3);
    expect(levelAdvice([17], 1)).toBeNull();
    expect(levelAdvice([17], 1, 30)).toEqual({ average: 17, target: 22, bonus: 30 });
    expect(levelAdvice([19], 1, 30, true)).toMatchObject({ average: 19 });
  });

  it("has nothing to say once every badge is owned", () => {
    expect(levelAdvice([5], 8)).toBeNull();
  });

  it("names the strength of the bonus, only with one", () => {
    expect(levelAdviceText({ average: 12, target: 22, bonus: 20 })).toBe("💡 Montée de niveau conseillée : l'équipe est au niveau 12 en moyenne, la prochaine arène au niveau 22. Bonus d'XP de l'épice : +20 %.");
    expect(levelAdviceText({ average: 12, target: 22, bonus: 0 })).not.toContain("Bonus");
  });
});
