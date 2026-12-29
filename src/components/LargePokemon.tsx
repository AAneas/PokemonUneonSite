import type { ReactNode } from "react";
import type { PokemonEntry } from "../types/pokemon";
import { artworkSource } from "./artworkPoses";
import { PokemonArtwork, type ArtworkVariant } from "./PokemonArtwork";
import { TypeIcon } from "./TypeIcon";

/** The pose of a variant (« base », « a » or the key of one of its poses), and whether it is shiny. */
function poseOf(variant: ArtworkVariant): { pose: string; shiny: boolean } {
  if (variant === "normal" || variant === "shiny") return { pose: "base", shiny: variant === "shiny" };
  if (variant === "alternate" || variant === "shinyAlternate") return { pose: "a", shiny: variant === "shinyAlternate" };
  return { pose: variant.slice(variant.indexOf(":") + 1), shiny: variant.startsWith("shiny") };
}

/** The page the picture of a Pokémon comes from: that of the workbook, else its page on Poképédia; null: unknown. */
export function pictureOrigin(pokemon: PokemonEntry, variant: ArtworkVariant): string | null {
  const { pose, shiny } = poseOf(variant);
  const source = artworkSource(pokemon, pose, shiny) ?? pokemon.page ?? null;
  return source && /^https?:\/\//i.test(source) ? source : null;
}

/** Under a picture shown large over the page: a name that leads to the page the picture comes from (demand of 29/12/2026). */
export function PictureCaption({ emoji, name, href, children }: { emoji?: string; name: string; href?: string | null; children?: ReactNode }) {
  return (
    <figcaption className="large-caption">
      <span>
        {emoji ? `${emoji} ` : ""}
        {href
          // The click opens the page of the picture; it does not close the picture.
          ? <a href={href} target="_blank" rel="noreferrer noopener" title="Page d'origine de l'illustration" onClick={(event) => event.stopPropagation()}>{name}</a>
          : name}
      </span>
      {children}
    </figcaption>
  );
}

/** A Pokémon shown large over the page, with « [emoji] Nom [types] » under it; `children`: another picture than its own. */
export function LargePokemon({ pokemon, variant = "normal", children }: { pokemon: PokemonEntry; variant?: ArtworkVariant; children?: ReactNode }) {
  return (
    <figure className="large-figure">
      {children ?? <PokemonArtwork pokemon={pokemon} variant={variant} full interactive={false} />}
      <PictureCaption emoji={pokemon.emoji} name={pokemon.nameFr} href={pictureOrigin(pokemon, variant)}>
        {pokemon.types.map((type) => <TypeIcon key={type} type={type} />)}
      </PictureCaption>
    </figure>
  );
}
