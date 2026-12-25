import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { workbookPokedex } from "../data/pokemonData";
import { endUserSession, togglePhobia, useUserData } from "../userData";
import { PokemonArtwork } from "./PokemonArtwork";

const mimigal = workbookPokedex.find((pokemon) => pokemon.id === "U167")!;
const bulbizarre = workbookPokedex.find((pokemon) => pokemon.id === "U1")!;

function Revealed() {
  const { revealed } = useUserData();
  return <output>{[...revealed].join(",")}</output>;
}

describe("PokemonArtwork and the phobias", () => {
  afterEach(() => {
    localStorage.clear();
    endUserSession();
  });

  it("blurs a Pokémon tagged with a ticked phobia, until a click clears it, and keeps that choice", () => {
    expect(mimigal.phobias).toContain("araignees");
    render(<><PokemonArtwork pokemon={mimigal} /><PokemonArtwork pokemon={bulbizarre} /><Revealed /></>);
    const spider = screen.getByAltText("Mimigal");
    expect(spider).not.toHaveClass("phobia-blurred");

    act(() => togglePhobia("araignees"));
    expect(screen.getByAltText("Mimigal")).toHaveClass("phobia-blurred");
    expect(screen.getByAltText("Bulbizarre")).not.toHaveClass("phobia-artwork");

    fireEvent.click(screen.getByRole("button", { name: "Mimigal" }));
    expect(screen.getByAltText("Mimigal")).not.toHaveClass("phobia-blurred");
    expect(screen.getByRole("status")).toHaveTextContent("U167");

    fireEvent.keyDown(screen.getByRole("button", { name: "Mimigal" }), { key: "Enter" });
    expect(screen.getByAltText("Mimigal")).toHaveClass("phobia-blurred");

    act(() => togglePhobia("araignees"));
    expect(screen.getByAltText("Mimigal")).not.toHaveClass("phobia-artwork");
  });
});
