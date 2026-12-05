import { describe, expect, it } from "vitest";
import { getTypeLabel } from "../components/TypeIcon";
import { getTypeMatchups } from "./typeEffectiveness";

describe("getTypeMatchups", () => {
  it("calculates combined weaknesses and resistances for dual types", () => {
    const matchups = getTypeMatchups(["Feu", "Vol"]);

    expect(matchups.weaknesses).toContainEqual({ type: "Roche", multiplier: 4 });
    expect(matchups.resistances).toContainEqual({ type: "Plante", multiplier: 0.25 });
  });

  it("returns immunities from either defending type", () => {
    const matchups = getTypeMatchups(["Sol", "Eau"]);

    expect(matchups.immunities).toContainEqual({ type: "Électrique", multiplier: 0 });
  });

  it("shows the Divin type as Inconnu to players only", () => {
    expect(getTypeLabel("Divin", false)).toBe("Inconnu");
    expect(getTypeLabel("Divin", true)).toBe("Divin");
  });
});
