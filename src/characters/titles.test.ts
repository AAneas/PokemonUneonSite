import { describe, expect, it } from "vitest";
import { titleDisabled, titleShown, titleTooltip } from "./titles";

describe("the titles of trainer", () => {
  it("shows the form of the gender of the character, inclusive for « indéterminé », with its effect in the tooltip", () => {
    expect(titleShown("Éleveur", "garcon")).toBe("Éleveur");
    expect(titleShown("Éleveur", "fille")).toBe("Éleveuse");
    expect(titleShown("Éleveur", "indetermine")).toBe("Éleveur·se");
    expect(titleTooltip("Éleveur")).toMatch(/^Effet : montée de niveau plus rapide/);
    // A title a game master added has only its name.
    expect(titleShown("Gamine", "fille")).toBe("Gamine");
    expect(titleTooltip("Gamine")).toBeUndefined();
  });

  it("keeps the titles « ??? » turned off", () => {
    expect(titleDisabled("Partenaire")).toBe(true);
    expect(titleDisabled("Artiste")).toBe(true);
    expect(titleDisabled("Combattant")).toBe(false);
  });
});
