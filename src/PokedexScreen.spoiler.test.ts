import { describe, expect, it } from "vitest";
import { emojiModeAnimal } from "./PokedexScreen";

describe("l'animal du mode spoiler « Emoji »", () => {
  it("est une souris, ou le premier animal dont la phobie n'est pas cochée", () => {
    expect(emojiModeAnimal(new Set())).toBe("🐭");
    expect(emojiModeAnimal(new Set(["rongeurs"]))).toBe("🐶");
    expect(emojiModeAnimal(new Set(["rongeurs", "chiens"]))).toBe("🐱");
    expect(emojiModeAnimal(new Set(["chiens"]))).toBe("🐭");
  });
});
