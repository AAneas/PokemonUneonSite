import type { PokemonEntry } from "../types/pokemon";
import { artworkVariant, hasArtworkVariant, type ArtworkVariant } from "./PokemonArtwork";

/**
 * The artwork of a Pokémon shown in its sheet. A pose is "base" (main artwork), "a" (attacking) or the key of
 * one of `images.variants`: "m" or "f" for the other sex, any other letter for a special artwork.
 */

export type Sex = "m" | "f";

const SEX_LABELS: Record<Sex, string> = { m: "mâle", f: "femelle" };

export function sexLabel(sex: Sex): string {
  return SEX_LABELS[sex];
}

function variantKeys(pokemon: PokemonEntry): string[] {
  return (pokemon.images.variants ?? []).map(({ key }) => key);
}

/** The sexes that have an artwork of their own, besides the main one. */
export function sexPoses(pokemon: PokemonEntry): Sex[] {
  return variantKeys(pokemon).filter((key): key is Sex => key === "m" || key === "f");
}

/**
 * The appearance that a pose of Métamorph shows, attacking or not: the key of that appearance.
 * Null for the artworks of the Pokémon itself.
 */
export function poseAppearance(pokemon: PokemonEntry, pose: string): string | null {
  const variant = pokemon.images.variants?.find(({ key }) => key === pose);
  return variant?.of ?? (variant?.kind === "transformation" ? variant.key : null);
}

/**
 * The attacking artworks offered while `pose` is shown: the one noted "a" in the workbook, then the poses
 * used the same way (charged, flying, swimming, totem, defence…). While Métamorph looks like another Pokémon,
 * only the attacking artwork of that appearance, if there is one.
 */
export function attackPoses(pokemon: PokemonEntry, pose = "base"): string[] {
  const variants = pokemon.images.variants ?? [];
  const appearance = poseAppearance(pokemon, pose);
  if (appearance) return variants.filter(({ kind, of }) => kind === "attack" && of === appearance).map(({ key }) => key);
  return [
    ...(hasArtworkVariant(pokemon, "alternate") || hasArtworkVariant(pokemon, "shinyAlternate") ? ["a"] : []),
    ...variants.filter(({ kind, of }) => kind === "attack" && !of).map(({ key }) => key),
  ];
}

/** The special artworks: neither attacking nor of a sex. */
export function otherPoses(pokemon: PokemonEntry): string[] {
  return (pokemon.images.variants ?? []).filter(({ key, kind }) => key !== "m" && key !== "f" && kind !== "attack").map(({ key }) => key);
}

/** What a special artwork shows, as noted for it: "brillant", "percé"… */
export function poseLabel(pokemon: PokemonEntry, pose: string): string | null {
  return pokemon.images.variants?.find(({ key }) => key === pose)?.label ?? null;
}

/** The workbook notes the artwork of one sex only: the main artwork then shows the other one. */
export function baseSex(pokemon: PokemonEntry): Sex | null {
  const sexes = sexPoses(pokemon);
  return sexes.length === 1 ? (sexes[0] === "m" ? "f" : "m") : null;
}

/**
 * The pose after `pose` among `rest` (the main artwork, unless told otherwise) and `poses`; a pose out of
 * the list leads to the first of them.
 */
export function nextPose(pose: string, poses: string[], rest = "base"): string {
  const cycle = [rest, ...poses];
  const index = cycle.indexOf(pose);
  return index === -1 ? cycle[1] ?? rest : cycle[(index + 1) % cycle.length];
}

export function hasShinyArtwork(pokemon: PokemonEntry): boolean {
  return ["base", "a", ...variantKeys(pokemon)].some((pose) => hasArtworkVariant(pokemon, artworkVariant(pose, true)));
}

export interface ShownArtwork {
  variant: ArtworkVariant;
  pose: string;
  shiny: boolean;
  /** Why the artwork shown is not the one asked for, if so. */
  notice: string | null;
}

/** The artwork to show for a pose and colours; when it does not exist, the closest one, with a word about it. */
export function resolveArtwork(pokemon: PokemonEntry, pose: string, shiny: boolean): ShownArtwork {
  const has = (candidatePose: string, candidateShiny: boolean) => hasArtworkVariant(pokemon, artworkVariant(candidatePose, candidateShiny));
  const shown = (shownPose: string, shownShiny: boolean, notice: string | null): ShownArtwork =>
    ({ variant: artworkVariant(shownPose, shownShiny), pose: shownPose, shiny: shownShiny, notice });

  if (has(pose, shiny)) return shown(pose, shiny, null);
  if (has(pose, !shiny)) {
    return shown(pose, !shiny, shiny
      ? pose === "a"
        ? "La version attaquante chromatique n’est pas disponible pour cette forme."
        : "La version chromatique de cette illustration n’est pas disponible."
      : "Cette illustration n’existe qu’en version chromatique.");
  }
  if (shiny && has("base", true)) return shown("base", true, pose === "base" ? null : "Cette illustration n’est pas disponible.");
  return shown("base", false, shiny ? "La version chromatique n’est pas disponible pour cette forme." : null);
}

/**
 * The address the artwork shown comes from: the one of its letter in the workbook ("n" usual, "m" male,
 * "f" female, "a" attacking, "*" shiny…), otherwise the one of the main artwork.
 */
export function artworkSource(pokemon: PokemonEntry, pose: string, shiny: boolean): string | null {
  const sources = pokemon.sources ?? [];
  if (!sources.length) return null;
  const addressOf = (letter: string) => sources.find(([sourceLetter]) => sourceLetter === letter)?.[1];
  const main = baseSex(pokemon);
  const letter = pose === "base" ? main ?? "n" : pose;
  const candidates = [
    ...(shiny ? [`${letter}*`, `*${letter}`, "*"] : []),
    letter,
    ...(main ? [main] : []),
    "n",
    "",
  ];
  for (const candidate of candidates) {
    const address = addressOf(candidate);
    if (address) return address;
  }
  return sources[0][1];
}
