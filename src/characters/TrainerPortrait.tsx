import { useCallback, useState, type CSSProperties } from "react";
import type { ArtworkVariant } from "../components/PokemonArtwork";
import { PokemonArtwork } from "../components/PokemonArtwork";
import type { GameAdapter } from "../data/gameAdapter";
import { cleanHeight, TRAINER_HEIGHT } from "../domain/character";
import type { CharacterGender } from "../types";
import type { PokemonEntry } from "../types/pokemon";
import { IllustrationImage, illustrationSource } from "./Illustration";

/** Which of the two keeps its size on the screen while the height of the trainer changes. */
export type FixedSize = "trainer" | "pokemon";

/**
 * The heights in pixels of the trainer and of their Pokémon. Without `fixed`, the taller one stands at full height.
 * With it, the one fixed keeps the same size whatever the height of the trainer, and the other follows the slider: its
 * size is chosen so that, from the smallest height of the slider to the largest, neither goes over `height`; or it is
 * `kept`, the size it had when it became the one fixed (both then shrink together only if the other would go over).
 */
export function portraitHeights(trainerCm: number, pokemonCm: number, height: number, fixed?: FixedSize, kept?: number): { trainer: number; pokemon: number } {
  const pixels = (value: number) => Math.max(24, Math.round(value));
  if (fixed && kept !== undefined && kept > 0) {
    const ratio = fixed === "pokemon" ? trainerCm / pokemonCm : pokemonCm / trainerCm;
    const scale = Math.min(1, height / kept, height / (kept * ratio));
    const own = kept * scale;
    return fixed === "pokemon"
      ? { pokemon: pixels(own), trainer: pixels(own * ratio) }
      : { trainer: pixels(own), pokemon: pixels(own * ratio) };
  }
  if (fixed === "pokemon") {
    const pokemon = (height * pokemonCm) / Math.max(pokemonCm, TRAINER_HEIGHT.max);
    return { pokemon: pixels(pokemon), trainer: pixels((pokemon * trainerCm) / pokemonCm) };
  }
  if (fixed === "trainer") {
    const trainer = Math.min(height, (height * TRAINER_HEIGHT.min) / pokemonCm);
    return { trainer: pixels(trainer), pokemon: pixels((trainer * pokemonCm) / trainerCm) };
  }
  const tallest = Math.max(trainerCm, pokemonCm);
  return { trainer: pixels((height * trainerCm) / tallest), pokemon: pixels((height * pokemonCm) / tallest) };
}

/**
 * The heights in pixels of the portrait of a trainer and of their Pokémon, from their heights in centimetres as the
 * sheet keeps them (none: the initial height of a trainer; a Pokémon of height unknown stands at half the trainer's
 * height, or, when one of the two keeps its size, at half the initial height of a trainer, so that it does not follow
 * the slider).
 */
export function portraitSizes(trainerHeightCm: number | null | undefined, pokemonHeightCm: number | null | undefined, height: number, fixed?: FixedSize, kept?: number) {
  const trainer = cleanHeight(trainerHeightCm) ?? TRAINER_HEIGHT.initial;
  const pokemon = pokemonHeightCm || (fixed ? TRAINER_HEIGHT.initial : trainer) / 2;
  return portraitHeights(trainer, pokemon, height, fixed, kept);
}

/**
 * « Taille fixe » and the size kept: switching from one to the other, the one that followed the slider keeps the size
 * it has at that moment (decision of 27/12/2026); `now` gives the sizes shown.
 */
export function useFixedSize(initial: FixedSize = "pokemon") {
  const [state, setState] = useState<{ fixed: FixedSize; kept?: number }>({ fixed: initial });
  const choose = useCallback((fixed: FixedSize, now: { trainer: number; pokemon: number }) => {
    setState((current) => (current.fixed === fixed ? current : { fixed, kept: now[fixed] }));
  }, []);
  return { ...state, choose };
}

/**
 * The trainer and their first Pokémon at their feet, each at their height (decision of 26/12/2026): the taller one at
 * full height, or, where the height of the trainer is chosen, the one that the switch « Taille fixe » keeps. In the
 * recap of the creation, and where the illustration is chosen.
 */
export function TrainerPortrait({ adapter, illustration, trainerHeightCm, pokemon, alt, height = 260, fixed, kept }: {
  adapter: GameAdapter;
  illustration: string;
  trainerHeightCm: number | null | undefined;
  pokemon: { entry: PokemonEntry; variant: ArtworkVariant } | null;
  alt: string;
  /** The height, in pixels, of the taller of the two. */
  height?: number;
  /** The one that keeps its size while the slider of the height moves. */
  fixed?: FixedSize;
  /** The size, in pixels, that the one fixed keeps (useFixedSize). */
  kept?: number;
}) {
  const withTrainer = Boolean(illustrationSource(illustration));
  if (!withTrainer && !pokemon) return null;
  const both = withTrainer && pokemon !== null;
  const pixels = portraitSizes(trainerHeightCm, pokemon?.entry.species?.heightCm, height, both ? fixed : undefined, both ? kept : undefined);
  return (
    <div
      className={`recap-portrait${withTrainer ? "" : " without-trainer"}`}
      style={{
        "--trainer-height": `${pixels.trainer}px`,
        "--pokemon-height": `${pixels.pokemon}px`,
      } as CSSProperties}
    >
      {withTrainer && <IllustrationImage adapter={adapter} illustration={illustration} alt={alt} className="recap-trainer" />}
      {pokemon && <PokemonArtwork pokemon={pokemon.entry} variant={pokemon.variant} className="recap-pokemon" interactive={false} />}
    </div>
  );
}

/**
 * « Taille fixe »: which of the trainer and of their Pokémon keeps its size while the slider of the height moves, the
 * other changing with it (decision of 26/12/2026). A small switch that slides from one to the other, right of the
 * height of the Pokémon (decision of 27/12/2026). Pressed anywhere, even on the side already chosen, it changes side
 * (demand of 27/12/2026).
 */
export function FixedSizeSwitch({ value, onChange, gender }: { value: FixedSize; onChange: (value: FixedSize) => void; gender: CharacterGender }) {
  const trainer = gender === "fille" ? "Dresseuse" : gender === "garcon" ? "Dresseur" : "Dresseur·se";
  const flip = () => onChange(value === "trainer" ? "pokemon" : "trainer");
  return (
    <div className="fixed-size">
      <span className="fixed-size-title" id="fixed-size-title">Taille fixe</span>
      <div className={`fixed-size-switch${value === "pokemon" ? " right" : ""}`} role="radiogroup" aria-labelledby="fixed-size-title">
        <span className="fixed-size-knob" aria-hidden="true" />
        <button type="button" role="radio" aria-checked={value === "trainer"} onClick={flip}>{trainer}</button>
        <button type="button" role="radio" aria-checked={value === "pokemon"} onClick={flip}>Pokémon</button>
      </div>
    </div>
  );
}
