import { useEffect, useMemo, useRef, useState } from "react";
import type { PokemonEntry } from "../types/pokemon";
import { hasOpaqueCorners } from "./imageTransparency";
import { canWatchVisibility, whenNearby } from "./lazyVisibility";

/**
 * Which artwork of a Pokémon: the main one, the attacking one ("alternate"), or one of `images.variants`
 * named by its key ("pose:f"), each in usual or shiny colours.
 */
export type ArtworkVariant = "normal" | "shiny" | "alternate" | "shinyAlternate" | `pose:${string}` | `shinyPose:${string}`;

/** `pose` is "base", "a" (attacking) or the key of one of `images.variants`. */
export function artworkVariant(pose: string, shiny: boolean): ArtworkVariant {
  if (pose === "base") return shiny ? "shiny" : "normal";
  if (pose === "a") return shiny ? "shinyAlternate" : "alternate";
  return shiny ? `shinyPose:${pose}` : `pose:${pose}`;
}

function extractDriveFileId(url: string | null): string | null {
  if (!url) return null;
  const match = url.match(/\/d\/([^/]+)/) ?? url.match(/[?&]id=([^&]+)/) ?? url.match(/id=([^&]+)/);
  return match ? match[1] : null;
}

/** Sizes in pixels of the reduced images Google is asked for, smallest first. */
const THUMBNAIL_SIZES = [96, 192, 256];
/** Width in pixels at which list artwork is displayed when no size is given. */
const DEFAULT_DISPLAYED_SIZE = 40;

/** The smallest reduced image that stays sharp on a high-density screen: twice the displayed size. */
function thumbnailSize(displayedSize: number): number {
  return THUMBNAIL_SIZES.find((size) => size >= displayedSize * 2) ?? THUMBNAIL_SIZES[THUMBNAIL_SIZES.length - 1];
}

function buildDriveUrls(fileId: string | null, reducedSize: number | null): string[] {
  if (!fileId) return [];
  const fullSize = `https://lh3.googleusercontent.com/d/${fileId}`;
  return [
    // Google resizes the image on request: a few kilobytes instead of several hundred.
    ...(reducedSize ? [`${fullSize}=s${reducedSize}`] : []),
    fullSize,
    `https://drive.google.com/thumbnail?id=${fileId}&sz=w800`,
  ];
}

function getLocalUrl(localFile: string | null): string | null {
  return localFile ? `/pokemon-assets/${encodeURIComponent(localFile)}` : null;
}

function artworkSources(pokemon: PokemonEntry, variant: ArtworkVariant): { local: string | null; drive: string | null } {
  const { images } = pokemon;
  const isProd = import.meta.env.PROD;

  const pose = /^(pose|shinyPose):(.*)$/.exec(variant);
  if (pose) {
    const found = images.variants?.find(({ key }) => key === pose[2]);
    return { local: null, drive: (pose[1] === "shinyPose" ? found?.shinyDrive : found?.drive) ?? null };
  }

  const sourceByVariant = {
    normal: { local: images.localFile, drive: images.drive },
    shiny: { local: images.shinyLocalFile, drive: images.shinyDrive },
    alternate: { local: images.alternateLocalFile, drive: images.alternateDrive },
    shinyAlternate: { local: images.shinyAlternateLocalFile, drive: images.shinyAlternateDrive },
  }[variant as "normal" | "shiny" | "alternate" | "shinyAlternate"];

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
  lazy = false,
  thumbnail = false,
}: {
  pokemon: PokemonEntry;
  className?: string;
  variant?: ArtworkVariant;
  /** In a long list: download the image only once it is visible in the list, or close to it. */
  lazy?: boolean;
  /**
   * For small artwork: download a reduced version of the image, and the full one only if that fails or comes
   * without transparency. Give the width in pixels at which the artwork is displayed when it is not the usual 40.
   */
  thumbnail?: boolean | number;
}) {
  const { local, drive } = artworkSources(pokemon, variant);
  const driveFileId = useMemo(() => extractDriveFileId(drive), [drive]);
  const reducedSize = thumbnail === false ? null : thumbnailSize(thumbnail === true ? DEFAULT_DISPLAYED_SIZE : thumbnail);
  const driveUrls = useMemo(() => buildDriveUrls(driveFileId, reducedSize), [driveFileId, reducedSize]);
  const [failedUrls, setFailedUrls] = useState<Set<string>>(new Set());

  // Fallback chain: Google's copies (the reduced one first when asked for), then the local file (dev only)
  const fallbackChain = useMemo(() => [
    ...driveUrls,
    local,
  ].filter(Boolean) as string[], [driveUrls, local]);

  const imageUrl = fallbackChain.find((url) => !failedUrls.has(url)) ?? null;
  const giveUp = (url: string) => setFailedUrls((prev) => new Set(prev).add(url));
  const reduced = reducedSize !== null && imageUrl !== null && imageUrl === driveUrls[0];

  // A lazy image starts as an empty box of the same size, replaced by the image once it gets close.
  const pendingRef = useRef<HTMLSpanElement>(null);
  const [nearby, setNearby] = useState(false);
  const pending = lazy && !nearby && Boolean(imageUrl) && canWatchVisibility();
  useEffect(() => {
    if (!pending || !pendingRef.current) return;
    return whenNearby(pendingRef.current, () => setNearby(true));
  }, [pending]);

  if (!imageUrl) {
    return <span className={`pokemon-art-placeholder ${className ?? ""}`} aria-hidden="true">?</span>;
  }

  if (pending) {
    return <span ref={pendingRef} className={`pokemon-art-pending ${className ?? ""}`} aria-hidden="true" />;
  }

  return (
    <img
      // A new element for each source: nothing of a rejected image stays on screen.
      key={imageUrl}
      className={`pokemon-artwork ${className ?? ""}`}
      src={imageUrl}
      alt={pokemon.nameFr}
      // A lazy image is only rendered once it is close: the browser must not delay it further.
      loading={lazy ? undefined : "lazy"}
      crossOrigin="anonymous"
      // Google throttles Drive images (HTTP 429) by referring page: never send it.
      referrerPolicy="no-referrer"
      onError={() => giveUp(imageUrl)}
      // Google reduces some see-through images to a JPEG on a black background: use the full image for those.
      onLoad={reduced ? (event) => {
        if (!hasOpaqueCorners(event.currentTarget)) return;
        event.currentTarget.style.visibility = "hidden";
        giveUp(imageUrl);
      } : undefined}
    />
  );
}
