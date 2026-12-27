import { describe, expect, it } from "vitest";
import { strengthDegree, strengthOf } from "./strength";

describe("the strength of a wild Pokémon beside the team", () => {
  it("sums its six statistics at its level", () => {
    // Bulbizarre (45, 49, 49, 65, 65, 45) at level 10: 35 PV, then 17, 17, 22, 22 and 17.
    expect(strengthOf([45, 49, 49, 65, 65, 45], 10)).toBe(130);
  });

  it("tells five degrees from the mean of the team", () => {
    const team = [100, 120, 80];
    expect(strengthDegree(50, team)).toBe("very-weak");
    expect(strengthDegree(60, team)).toBe("weak");
    expect(strengthDegree(85, team)).toBe("even");
    expect(strengthDegree(115, team)).toBe("even");
    expect(strengthDegree(150, team)).toBe("strong");
    expect(strengthDegree(151, team)).toBe("very-strong");
    // Without a team, nothing to compare.
    expect(strengthDegree(100, [])).toBeNull();
  });
});
