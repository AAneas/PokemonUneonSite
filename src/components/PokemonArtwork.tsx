import { useState } from "react";
import type { PokemonEntry } from "../types/pokemon";

export type ArtworkVariant = "normal" | "shiny" | "alternate" | "shinyAlternate";

function driveImageUrl(url: string | null): string | null {
  if (!url) return null;
  const match = url.match(/\/d\/([^/]+)/) ?? url.match(/[?&]id=([^&]+)/);
  return match ? `https://drive.google.com/thumbnail?id=${match[1]}&sz=w500` : url;
}

function artworkSources(pokemon: PokemonEntry, variant: ArtworkVariant): [string | null, string | null] {
  const { images } = pokemon;
  const sourceByVariant = {
    normal: [images.localFile, images.drive],
    shiny: [images.shinyLocalFile, images.shinyDrive],
    alternate: [images.alternateLocalFile, images.alternateDrive],
    shinyAlternate: [images.shinyAlternateLocalFile, images.shinyAlternateDrive],
  }[variant];

  const [localFile, driveFile] = sourceByVariant;
  return [
    localFile ? `/pokemon-assets/${encodeURIComponent(localFile)}` : null,
    driveImageUrl(driveFile),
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
