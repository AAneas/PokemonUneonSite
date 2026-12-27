import { describe, expect, it } from "vitest";
import { listTypeLayout } from "./pokedexTypeLayout";

describe("listTypeLayout", () => {
  it("puts the two types one above the other when the row is tall enough for them", () => {
    // Two pictures of 27 px and 2 px between them: 56 px.
    expect(listTypeLayout(600, 60, false)).toEqual({ stacked: true, size: "full" });
    expect(listTypeLayout(600, 40, false)).toEqual({ stacked: false, size: "full" });
  });

  it("draws smaller pictures, then round logos, when the name of the Pokémon would not show", () => {
    // 300 px: the usual pictures side by side leave the name 18 px; the smaller ones fit one above the other.
    expect(listTypeLayout(300, 40, false)).toEqual({ stacked: true, size: "small" });
    // A row of 30 px holds neither the smaller pictures one above the other nor beside the name: round logos.
    expect(listTypeLayout(250, 30, false)).toEqual({ stacked: false, size: "round" });
    // Narrower still, round logos all the same: nothing smaller would be readable.
    expect(listTypeLayout(150, 30, false)).toEqual({ stacked: false, size: "round" });
  });

  it("counts the emoji of the mode « Emoji » and the size of the text", () => {
    expect(listTypeLayout(400, 40, true)).toEqual({ stacked: false, size: "full" });
    expect(listTypeLayout(320, 40, true)).toEqual({ stacked: false, size: "small" });
    // A larger text needs more room for the name.
    expect(listTypeLayout(320, 40, true, 1.4)).toEqual({ stacked: false, size: "round" });
  });

  it("keeps the usual pictures while the list is not laid out", () => {
    expect(listTypeLayout(0, 40, false)).toEqual({ stacked: false, size: "full" });
    expect(listTypeLayout(0, 80, false)).toEqual({ stacked: true, size: "full" });
  });
});
