import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import pokemonData from "../data/pokedex.json";
import { PokemonArtwork } from "./PokemonArtwork";
import type { PokemonEntry } from "../types/pokemon";

const pokedex = pokemonData as PokemonEntry[];

function driveFileId(pokemon: PokemonEntry): string {
  const id = pokemon.images.drive?.match(/[?&]id=([^&]+)/)?.[1];
  expect(id).toBeDefined();
  return id!;
}

describe("PokemonArtwork", () => {
  it("tries Drive first, then the local file, and displays the next selected Pokémon after a failed image", () => {
    const missingArtwork = pokedex.find((pokemon) => !pokemon.images.localFile && !pokemon.images.drive);
    const bulbizarre = pokedex.find((pokemon) => pokemon.nameFr === "Bulbizarre");
    const carapuce = pokedex.find((pokemon) => pokemon.nameFr === "Carapuce");
    const rouclair = pokedex.find((pokemon) => pokemon.nameFr === "Rouclair");
    expect(missingArtwork).toBeDefined();
    expect(bulbizarre?.images.localFile).toBeTruthy();
    expect(carapuce).toBeDefined();
    expect(rouclair?.images.localFile).toContain("017.10-Rouclair");
    expect(rouclair?.images.shinyLocalFile).toContain("017.11-Rouclair");

    const { rerender } = render(<PokemonArtwork pokemon={missingArtwork!} />);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();

    rerender(<PokemonArtwork pokemon={bulbizarre!} />);
    const image = () => screen.getByRole("img", { name: "Bulbizarre" });
    const bulbizarreId = driveFileId(bulbizarre!);
    // Google answers 429 to Drive images when the referring page is sent.
    expect(image()).toHaveAttribute("referrerpolicy", "no-referrer");

    // Every Drive URL is tried before the local file.
    const driveAttempts: string[] = [];
    while (!(image().getAttribute("src") ?? "").includes("/pokemon-assets/") && driveAttempts.length < 5) {
      const src = image().getAttribute("src") ?? "";
      expect(src).toContain(bulbizarreId);
      driveAttempts.push(src);
      fireEvent.error(image());
    }
    expect(driveAttempts.some((src) => src.includes("lh3.googleusercontent.com/d/"))).toBe(true);
    expect(driveAttempts.some((src) => src.includes("drive.google.com/thumbnail?id="))).toBe(true);
    expect(image().getAttribute("src")).toContain("/pokemon-assets/");

    // When every source fails, a placeholder replaces the image.
    fireEvent.error(image());
    expect(screen.queryByRole("img")).not.toBeInTheDocument();

    // Failures belong to Bulbizarre's URLs: the next Pokémon still loads from Drive.
    rerender(<PokemonArtwork pokemon={carapuce!} />);
    expect(screen.getByRole("img", { name: "Carapuce" }).getAttribute("src")).toContain(driveFileId(carapuce!));
  });
});
