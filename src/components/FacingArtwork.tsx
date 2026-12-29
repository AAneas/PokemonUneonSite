import { useArtworkDirection } from "../artworkDirections";
import type { PokemonEntry } from "../types/pokemon";
import { PokemonArtwork } from "./PokemonArtwork";

/**
 * The artwork of a Pokémon of a fight, turned towards the other side (« Illustrations face à face »): the players are on
 * the left and look to the right, the others look to the left.
 */
export function FacingArtwork({ pokemon, side, className, size }: {
  pokemon: PokemonEntry;
  side: "joueurs" | "adversaires";
  className?: string;
  /** The width it is shown with, in pixels. */
  size: number;
}) {
  const { facesRight } = useArtworkDirection(pokemon);
  return (
    <span className={`combat-facing${(side === "joueurs") === facesRight ? "" : " is-turned"}`}>
      <PokemonArtwork pokemon={pokemon} className={className} thumbnail={size} />
    </span>
  );
}
