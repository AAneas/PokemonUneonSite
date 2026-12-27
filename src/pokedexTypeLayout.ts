/**
 * How the types of the rows of the Pokédex list are drawn, from the room a row has (demand of 27/12/2026):
 * - the two types one above the other when the row is tall enough for them, without growing; side by side otherwise;
 * - smaller pictures when the name of the Pokémon would not show any more;
 * - when even those leave no room, round logos (the « HOME » icons of Poképédia, a white symbol on the colour of the
 *   type).
 */

export type TypeIconSize = "full" | "small" | "round";

export interface TypeLayout {
  /** The two types one above the other. */
  stacked: boolean;
  size: TypeIconSize;
}

/** The pictures of each size, in pixels, as the stylesheet draws them (`.types-small`, `.types-round`). */
export const TYPE_ICON_SIZES: Record<TypeIconSize, { width: number; height: number }> = {
  full: { width: 81, height: 27 },
  small: { width: 57, height: 19 },
  round: { width: 22, height: 22 },
};

/** The room the name of a Pokémon needs at the least to be read, at the usual size of the text. */
export const NAME_MIN_WIDTH = 100;
/** Between the two types, side by side (`gap` of `.pokemon-type-tags`) or one above the other: overlapping by 2 px, as
 * in the choice of the first Pokémon (their pictures have a transparent edge). */
const SIDE_GAP = 4;
const STACK_GAP = -2;
/** Padding of a row (6 px each side), its three gaps of 10 px, the Poké Ball (26 px) and a little margin. */
const ROW_FIXED = 12 + 30 + 26 + 6;
/** The emoji standing for the artwork in the mode « Emoji » (1.5em), and the height of its row. */
const EMOJI_WIDTH = 21;
const EMOJI_ROW_HEIGHT = 24;

/**
 * The layout of the types for a list `listWidth` pixels wide, whose artworks are `artSize` pixels (or emojis in the
 * mode « Emoji »), with the text `fontScale` times its usual size.
 */
export function listTypeLayout(listWidth: number, artSize: number, emojiMode: boolean, fontScale = 1): TypeLayout {
  const rowHeight = emojiMode ? EMOJI_ROW_HEIGHT * fontScale : artSize;
  const fixed = ROW_FIXED + (emojiMode ? EMOJI_WIDTH * fontScale : artSize + 2);
  const nameMin = NAME_MIN_WIDTH * fontScale;
  // Not laid out yet (a test, a hidden page): the usual pictures.
  if (listWidth <= 0) return { stacked: 2 * TYPE_ICON_SIZES.full.height + STACK_GAP <= rowHeight, size: "full" };
  let layout: TypeLayout = { stacked: false, size: "round" };
  for (const size of ["full", "small", "round"] as const) {
    const { width, height } = TYPE_ICON_SIZES[size];
    const stacked = 2 * height + STACK_GAP <= rowHeight;
    layout = { stacked, size };
    const typesWidth = stacked ? width : 2 * width + SIDE_GAP;
    if (listWidth - fixed - typesWidth >= nameMin) return layout;
  }
  return layout;
}
