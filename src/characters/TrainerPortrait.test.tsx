import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { TRAINER_HEIGHT } from "../domain/character";
import type { CharacterGender } from "../types";
import { FixedSizeSwitch, portraitHeights, portraitSizes, useFixedSize, type FixedSize } from "./TrainerPortrait";

// The trainer and their first Pokémon side by side, and the switch « Taille fixe » that chooses which of the two keeps
// its size while the slider of the height moves (decision of 26/12/2026).

describe("The heights of the portrait", () => {
  it("puts the taller of the two at full height when neither is fixed", () => {
    expect(portraitHeights(150, 70, 220)).toEqual({ trainer: 220, pokemon: 103 });
    expect(portraitHeights(150, 300, 220)).toEqual({ trainer: 110, pokemon: 220 });
  });

  it("keeps the Pokémon at the same size whatever the height of the trainer, who follows the slider", () => {
    const sizes = [TRAINER_HEIGHT.min, 120, 150, 200, TRAINER_HEIGHT.max].map((trainer) => portraitHeights(trainer, 70, 220, "pokemon"));
    expect(new Set(sizes.map((size) => size.pokemon)).size).toBe(1);
    expect(sizes.map((size) => size.trainer)).toEqual([...sizes.map((size) => size.trainer)].sort((a, b) => a - b));
    // At the largest height of the slider, the trainer just fits.
    expect(sizes.at(-1)?.trainer).toBe(220);
  });

  it("keeps the trainer at the same size, the Pokémon following the slider, and never goes over the frame", () => {
    const sizes = [TRAINER_HEIGHT.min, 100, 150, TRAINER_HEIGHT.max].map((trainer) => portraitHeights(trainer, 70, 220, "trainer"));
    expect(new Set(sizes.map((size) => size.trainer)).size).toBe(1);
    // A smaller trainer makes the Pokémon look bigger beside them, up to the height of the frame.
    expect(sizes[0].pokemon).toBe(220);
    expect(sizes.every((size) => size.trainer <= 220 && size.pokemon <= 220)).toBe(true);
    // A tiny Pokémon: the trainer at full height.
    expect(portraitHeights(150, 30, 220, "trainer").trainer).toBe(220);
  });

  it("keeps the size given to the one fixed, both shrinking only when the other would go over the frame", () => {
    expect(portraitHeights(150, 70, 220, "trainer", 180)).toEqual({ trainer: 180, pokemon: 84 });
    expect(portraitHeights(100, 70, 220, "trainer", 180)).toEqual({ trainer: 180, pokemon: 126 });
    // A Pokémon taller than the trainer: it would go over, so both shrink together.
    expect(portraitHeights(60, 120, 220, "trainer", 180)).toEqual({ trainer: 110, pokemon: 220 });
    expect(portraitHeights(150, 70, 220, "pokemon", 90)).toEqual({ pokemon: 90, trainer: 193 });
  });
});

function Sizes() {
  const [height, setHeight] = useState(150);
  const fixed = useFixedSize("pokemon");
  const now = portraitSizes(height, 70, 220, fixed.fixed, fixed.kept);
  return (
    <>
      <FixedSizeSwitch value={fixed.fixed} onChange={(next) => fixed.choose(next, now)} gender="fille" />
      <button type="button" onClick={() => setHeight(100)}>Plus petite</button>
      <output data-testid="sizes">{`${now.trainer}/${now.pokemon}`}</output>
    </>
  );
}

describe("Switching « Taille fixe »", () => {
  it("keeps, for the one that followed the slider, the size it had at that moment", () => {
    render(<Sizes />);
    const before = screen.getByTestId("sizes").textContent!;
    const [trainer] = before.split("/").map(Number);
    fireEvent.click(screen.getByRole("radio", { name: "Dresseuse" }));
    // Nothing moves when switching.
    expect(screen.getByTestId("sizes")).toHaveTextContent(before);
    // Then the trainer keeps that size, and the Pokémon follows the slider.
    fireEvent.click(screen.getByRole("button", { name: "Plus petite" }));
    const [after, pokemon] = screen.getByTestId("sizes").textContent!.split("/").map(Number);
    expect(after).toBe(trainer);
    expect(pokemon).toBe(Math.round((trainer * 70) / 100));
  });
});

function Switch({ gender }: { gender: CharacterGender }) {
  const [value, setValue] = useState<FixedSize>("pokemon");
  return (
    <>
      <FixedSizeSwitch value={value} onChange={setValue} gender={gender} />
      <output data-testid="fixed">{value}</output>
    </>
  );
}

describe("The switch « Taille fixe »", () => {
  it("slides from the trainer to the Pokémon, named after the gender of the trainer", () => {
    const { unmount } = render(<Switch gender="fille" />);
    const group = screen.getByRole("radiogroup", { name: "Taille fixe" });
    expect(screen.getByRole("radio", { name: "Pokémon" })).toHaveAttribute("aria-checked", "true");
    expect(group).toHaveClass("right");
    fireEvent.click(screen.getByRole("radio", { name: "Dresseuse" }));
    expect(screen.getByTestId("fixed")).toHaveTextContent("trainer");
    expect(screen.getByRole("radio", { name: "Dresseuse" })).toHaveAttribute("aria-checked", "true");
    expect(group).not.toHaveClass("right");
    // Pressed on the side already chosen, it changes side all the same.
    fireEvent.click(screen.getByRole("radio", { name: "Dresseuse" }));
    expect(screen.getByTestId("fixed")).toHaveTextContent("pokemon");
    fireEvent.click(screen.getByRole("radio", { name: "Dresseuse" }));
    expect(screen.getByTestId("fixed")).toHaveTextContent("trainer");
    unmount();

    render(<Switch gender="garcon" />);
    expect(screen.getByRole("radio", { name: "Dresseur" })).toBeInTheDocument();
  });

  it("says « Dresseur·se » for a trainer of undetermined gender", () => {
    render(<Switch gender="indetermine" />);
    expect(screen.getByRole("radio", { name: "Dresseur·se" })).toHaveAttribute("aria-checked", "false");
  });
});
