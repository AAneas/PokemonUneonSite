import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import pokemonData from "../data/pokedex.json";
import { PokemonArtwork } from "./PokemonArtwork";
import type { PokemonEntry } from "../types/pokemon";

const pokedex = pokemonData as PokemonEntry[];

describe("PokemonArtwork", () => {
  it("falls back to Drive and displays the next selected Pokémon after a failed image", () => {
    const missingArtwork = pokedex.find((pokemon) => !pokemon.images.localFile && !pokemon.images.drive);
    const bulbizarre = pokedex.find((pokemon) => pokemon.nameFr === "Bulbizarre");
    const carapuce = pokedex.find((pokemon) => pokemon.nameFr === "Carapuce");
    const rouclair = pokedex.find((pokemon) => pokemon.nameFr === "Rouclair");
    expect(missingArtwork).toBeDefined();
    expect(bulbizarre).toBeDefined();
    expect(carapuce).toBeDefined();
    expect(rouclair?.images.localFile).toContain("017.10-Rouclair");
    expect(rouclair?.images.shinyLocalFile).toContain("017.11-Rouclair");

    const { rerender } = render(<PokemonArtwork pokemon={missingArtwork!} />);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();

    rerender(<PokemonArtwork pokemon={bulbizarre!} />);
    expect(screen.getByRole("img", { name: "Bulbizarre" }).getAttribute("src")).toContain("/pokemon-assets/");
    fireEvent.error(screen.getByRole("img", { name: "Bulbizarre" }));
    expect(screen.getByRole("img", { name: "Bulbizarre" }).getAttribute("src")).toContain("drive.google.com/thumbnail?id=");

    rerender(<PokemonArtwork pokemon={carapuce!} />);
    expect(screen.getByRole("img", { name: "Carapuce" }).getAttribute("src")).toContain("/pokemon-assets/");
  });
});
