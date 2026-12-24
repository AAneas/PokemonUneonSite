import { useState, useMemo } from "react";
import type { PokemonEntry } from "../types/pokemon";

export type ArtworkVariant = "normal" | "shiny" | "alternate" | "shinyAlternate";

function extractDriveFileId(url: string | null): string | null {
  if (!url) return null;
  const match = url.match(/\/d\/([^/]+)/) ?? url.match(/[?&]id=([^&]+)/) ?? url.match(/id=([^&]+)/);
  return match ? match[1] : null;
}

function buildDriveUrls(fileId: string | null): string[] {
  if (!fileId) return [];
  return [
    `https://lh3.googleusercontent.com/d/${fileId}`,
    `https://drive.google.com/thumbnail?id=${fileId}&sz=w800`,
  ];
}

function getLocalUrl(localFile: string | null): string | null {
  return localFile ? `/pokemon-assets/${encodeURIComponent(localFile)}` : null;
}

function artworkSources(pokemon: PokemonEntry, variant: ArtworkVariant): { local: string | null; drive: string | null } {
  const { images } = pokemon;
  const isProd = import.meta.env.PROD;

  const sourceByVariant = {
    normal: { local: images.localFile, drive: images.drive },
    shiny: { local: images.shinyLocalFile, drive: images.shinyDrive },
    alternate: { local: images.alternateLocalFile, drive: images.alternateDrive },
    shinyAlternate: { local: images.shinyAlternateLocalFile, drive: images.shinyAlternateDrive },
  }[variant];

  // Always prefer drive URLs when available; only use local in dev as last resort
  const local = isProd ? null : getLocalUrl(sourceByVariant.local);
  const drive = sourceByVariant.drive;

  return { local, drive };
}

export function hasArtworkVariant(pokemon: PokemonEntry, variant: ArtworkVariant): boolean {
  const { local, drive } = artworkSources(pokemon, variant);
  return Boolean(local || drive);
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
  const { local, drive } = artworkSources(pokemon, variant);
  const driveFileId = useMemo(() => extractDriveFileId(drive), [drive]);
  const driveUrls = useMemo(() => buildDriveUrls(driveFileId), [driveFileId]);
  const [failedUrls, setFailedUrls] = useState<Set<string>>(new Set());

  // Build complete fallback chain: Drive thumbnail → lh3 direct → uc?export=view → local (dev)
  const fallbackChain = useMemo(() => [
    ...driveUrls,
    local,
  ].filter(Boolean) as string[], [driveUrls, local]);

  const imageUrl = fallbackChain.find((url) => !failedUrls.has(url)) ?? null;

  if (!imageUrl) {
    return <span className={`pokemon-art-placeholder ${className ?? ""}`} aria-hidden="true">?</span>;
  }

  return (
    <img
      className={`pokemon-artwork ${className ?? ""}`}
      src={imageUrl}
      alt={pokemon.nameFr}
      loading="lazy"
      crossOrigin="anonymous"
      // Google throttles Drive images (HTTP 429) by referring page: never send it.
      referrerPolicy="no-referrer"
      onError={() => setFailedUrls((prev) => new Set(prev).add(imageUrl))}
    />
  );
}
