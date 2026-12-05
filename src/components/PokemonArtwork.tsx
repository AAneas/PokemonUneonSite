import { useState } from "react";
import type { PokemonEntry } from "../types/pokemon";

export type ArtworkVariant = "normal" | "shiny" | "alternate" | "shinyAlternate";

function artworkSources(pokemon: PokemonEntry, variant: ArtworkVariant): [string | null, string | null] {
  const { images } = pokemon;
  const isProd = import.meta.env.PROD;

  const sourceByVariant = {
    normal: isProd ? [images.drive, images.localFile] : [images.localFile, images.drive],
    shiny: isProd ? [images.shinyDrive, images.shinyLocalFile] : [images.shinyLocalFile, images.shinyDrive],
    alternate: isProd ? [images.alternateDrive, images.alternateLocalFile] : [images.alternateLocalFile, images.alternateDrive],
    shinyAlternate: isProd ? [images.shinyAlternateDrive, images.shinyAlternateLocalFile] : [images.shinyAlternateLocalFile, images.shinyAlternateDrive],
  }[variant];

  const [first, second] = sourceByVariant;
  return [
    first ? (first.startsWith("http") ? first : `/pokemon-assets/${encodeURIComponent(first)}`) : null,
    second ? (second.startsWith("http") ? second : `/pokemon-assets/${encodeURIComponent(second)}`) : null,
  ];
}

export function hasArtworkVariant(pokemon: PokemonEntry, variant: ArtworkVariant): boolean {
  return artworkSources(pokemon, variant).some(Boolean);
}

export function PokemonArtwork({
  pokemon,
  className,
  variant = "normal",
}: {
  pokemon: PokemonEntry;
  className?: string;
  variant?: ArtworkVariant;
}) {
  const [localUrl, remoteUrl] = artworkSources(pokemon, variant);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const imageUrl = failedUrl === remoteUrl && remoteUrl
    ? null
    : failedUrl === localUrl && localUrl
      ? remoteUrl
      : localUrl ?? remoteUrl;

  if (!imageUrl) {
    return <span className={`pokemon-art-placeholder ${className ?? ""}`} aria-hidden="true">?</span>;
  }

  return (
    <img
      className={`pokemon-artwork ${className ?? ""}`}
      src={imageUrl}
      alt={pokemon.nameFr}
      loading="lazy"
      onError={() => setFailedUrl(imageUrl)}
    />
  );
}
