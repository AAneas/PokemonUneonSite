import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import type { PokemonEntry, WikiImage } from "../types/pokemon";
import { isPhobic, toggleRevealed, useUserData } from "../userData";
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

/**
 * Widths in pixels of the reduced images of Poképédia, smallest first. It only keeps those its own pages
 * show: 250 for the artwork of every Pokémon, and twice that for sharp screens; 120 for most of them.
 */
const WIKI_THUMBNAIL_SIZES = [120, 250, 500];
/** The width that every artwork has a reduced image of: tried when the one asked for does not exist. */
const WIKI_SAFE_SIZE = 250;
/** In a sheet the artwork is at most 200 pixels wide: this width stays sharp on a high-density screen. */
const WIKI_SHEET_SIZE = 500;

/** "…/images/8/8e/Name.png" → "…/images/thumb/8/8e/Name.png/250px-Name.png": how MediaWiki names a reduced image. */
function wikiThumbnail(url: string, width: number): string {
  return `${url.replace("/images/", "/images/thumb/")}/${width}px-${url.slice(url.lastIndexOf("/") + 1)}`;
}

/**
 * The addresses to try for a picture of Poképédia, in order: a reduced image, since the originals weigh up to
 * several megabytes, then the original. `displayedSize` is the width of a list artwork, null in a sheet.
 */
function buildWikiUrls(image: WikiImage | null, displayedSize: number | null, full = false): string[] {
  if (!image) return [];
  if (full) return [image.url];
  const wanted = displayedSize === null
    ? WIKI_SHEET_SIZE
    : WIKI_THUMBNAIL_SIZES.find((size) => size >= displayedSize * 2) ?? WIKI_SHEET_SIZE;
  // An original hardly wider than what is wanted is used as it is: the shiny pictures, 512 pixels wide.
  if (image.width <= wanted * 1.5) return [image.url];
  const widths = wanted < WIKI_SAFE_SIZE ? [wanted, WIKI_SAFE_SIZE] : [wanted];
  return [...widths.map((width) => wikiThumbnail(image.url, width)), image.url];
}

function artworkSources(
  pokemon: PokemonEntry,
  variant: ArtworkVariant,
): { local: string | null; drive: string | null; wiki: WikiImage | null; mirrored?: boolean } {
  const { images } = pokemon;
  const isProd = import.meta.env.PROD;

  const pose = /^(pose|shinyPose):(.*)$/.exec(variant);
  if (pose) {
    const found = images.variants?.find(({ key }) => key === pose[2]);
    return { local: null, drive: (pose[1] === "shinyPose" ? found?.shinyDrive : found?.drive) ?? null, wiki: null, mirrored: found?.mirrored };
  }

  const sourceByVariant = {
    normal: { local: images.localFile, drive: images.drive, wiki: images.wiki ?? null },
    shiny: { local: images.shinyLocalFile, drive: images.shinyDrive, wiki: images.shinyWiki ?? null },
    alternate: { local: images.alternateLocalFile, drive: images.alternateDrive, wiki: null },
    shinyAlternate: { local: images.shinyAlternateLocalFile, drive: images.shinyAlternateDrive, wiki: null },
  }[variant as "normal" | "shiny" | "alternate" | "shinyAlternate"];

  // Always prefer drive URLs when available; only use local in dev as last resort
  const local = isProd ? null : getLocalUrl(sourceByVariant.local);
  const drive = sourceByVariant.drive;

  return { local, drive, wiki: sourceByVariant.wiki };
}

export function hasArtworkVariant(pokemon: PokemonEntry, variant: ArtworkVariant): boolean {
  const { local, drive, wiki } = artworkSources(pokemon, variant);
  return Boolean(local || drive || wiki);
}

export function PokemonArtwork({
  pokemon,
  className,
  variant = "normal",
  lazy = false,
  thumbnail = false,
  full = false,
  interactive = true,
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
  /** Shown large, over the page: the original picture of Poképédia rather than a reduced one. */
  full?: boolean;
  /** False inside another button (the forms of a sheet): a phobic artwork stays blurred, but the click is not its own. */
  interactive?: boolean;
}) {
  const { local, drive, wiki, mirrored } = artworkSources(pokemon, variant);
  // A Pokémon tagged with a phobia the user ticked is blurred, until a click clears it (DOCUMENT_CODAGE.md, §13).
  const { phobias, revealed } = useUserData();
  const phobic = isPhobic(pokemon, phobias);
  const blurred = phobic && !revealed.has(pokemon.id);
  const driveFileId = useMemo(() => extractDriveFileId(drive), [drive]);
  const displayedSize = thumbnail === false ? null : thumbnail === true ? DEFAULT_DISPLAYED_SIZE : thumbnail;
  const reducedSize = displayedSize === null ? null : thumbnailSize(displayedSize);
  const driveUrls = useMemo(() => buildDriveUrls(driveFileId, reducedSize), [driveFileId, reducedSize]);
  const wikiUrls = useMemo(() => buildWikiUrls(wiki, displayedSize, full), [wiki, displayedSize, full]);
  const [failedUrls, setFailedUrls] = useState<Set<string>>(new Set());

  // Fallback chain: Google's copies (the reduced one first when asked for) or those of Poképédia, then the
  // local file (dev only)
  const fallbackChain = useMemo(() => [
    ...driveUrls,
    ...wikiUrls,
    local,
  ].filter(Boolean) as string[], [driveUrls, wikiUrls, local]);

  const imageUrl = fallbackChain.find((url) => !failedUrls.has(url)) ?? null;
  const giveUp = (url: string) => setFailedUrls((prev) => new Set(prev).add(url));
  const reduced = reducedSize !== null && imageUrl !== null && imageUrl === driveUrls[0];
  const fromWiki = imageUrl !== null && wikiUrls.includes(imageUrl);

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
      className={`pokemon-artwork${mirrored ? " mirrored" : ""}${phobic ? " phobia-artwork" : ""}${blurred ? " phobia-blurred" : ""} ${className ?? ""}`}
      {...(phobic && interactive ? {
        role: "button",
        tabIndex: 0,
        "aria-pressed": !blurred,
        title: blurred ? "Illustration floutée (phobie) : cliquer pour l'afficher" : "Cliquer pour flouter à nouveau",
        // The click is for the artwork only: it neither opens nor closes the sheet around it.
        onClick: (event: MouseEvent) => { event.stopPropagation(); event.preventDefault(); toggleRevealed(pokemon.id); },
        onKeyDown: (event: KeyboardEvent) => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.stopPropagation();
          event.preventDefault();
          toggleRevealed(pokemon.id);
        },
      } : {})}
      src={imageUrl}
      alt={pokemon.nameFr}
      // A lazy image is only rendered once it is close: the browser must not delay it further.
      loading={lazy ? undefined : "lazy"}
      // Poképédia does not allow its pictures to be read by another site: asked for that way, they would not load.
      crossOrigin={fromWiki ? undefined : "anonymous"}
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
