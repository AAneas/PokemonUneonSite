/**
 * The tiles of the ground of the map of a zone (V0, step 7; DOCUMENT_CODAGE.md, S18), 16 pixels wide: our own drawings
 * (src/map/tileArt.ts), named as the editor and Tiled name them. `char` stands for the tile in the lines of a map.
 */
export interface Tile {
  id: TileId;
  char: string;
  name: string;
  /** Nobody walks there. */
  solid?: true;
  /** It stands on the ground around it: a tree in the snow stands on snow. */
  over?: true;
}

export type TileId =
  | "herbe" | "fleurs" | "hautes" | "chemin" | "paves" | "sable" | "plancher" | "meuble" | "pont" | "terrier" | "grotte" | "rails" | "neige"
  | "glace" | "boue" | "pelouse" | "eau" | "lave" | "arbre" | "buisson" | "rocher" | "eboulis" | "cloture" | "tombe" | "falaise" | "paroi";

/** In the order of the palette of the editor, which is that of the sheet of tiles given to Tiled: a new one comes last. */
export const TILES: readonly Tile[] = [
  { id: "herbe", char: ".", name: "Herbe" },
  { id: "fleurs", char: ",", name: "Fleurs" },
  { id: "hautes", char: "w", name: "Hautes herbes" },
  { id: "chemin", char: ":", name: "Chemin" },
  { id: "paves", char: "#", name: "Pavés" },
  { id: "sable", char: "s", name: "Sable" },
  { id: "plancher", char: "_", name: "Plancher" },
  { id: "meuble", char: "m", name: "Sol meuble" },
  { id: "pont", char: "=", name: "Pont" },
  { id: "terrier", char: "o", name: "Terrier", over: true },
  { id: "grotte", char: "c", name: "Sol de grotte" },
  { id: "rails", char: "r", name: "Rails", over: true },
  { id: "neige", char: "n", name: "Neige" },
  { id: "glace", char: "i", name: "Glace" },
  { id: "boue", char: "d", name: "Boue" },
  { id: "pelouse", char: "p", name: "Pelouse tondue" },
  { id: "eau", char: "~", name: "Eau", solid: true },
  { id: "lave", char: "l", name: "Lave", solid: true },
  { id: "arbre", char: "T", name: "Arbre", solid: true, over: true },
  { id: "buisson", char: "b", name: "Buisson", solid: true, over: true },
  { id: "rocher", char: "R", name: "Rocher", solid: true, over: true },
  { id: "eboulis", char: "g", name: "Éboulis", solid: true, over: true },
  { id: "cloture", char: "f", name: "Clôture", solid: true, over: true },
  { id: "tombe", char: "t", name: "Tombe", solid: true, over: true },
  { id: "falaise", char: "^", name: "Falaise", solid: true },
  { id: "paroi", char: "M", name: "Paroi de grotte", solid: true },
];

const BY_CHAR = new Map(TILES.map((tile) => [tile.char, tile]));
const BY_ID = new Map(TILES.map((tile) => [tile.id, tile]));

/** The ground where nothing is said. */
export const GRASS = TILES[0];

export const tileOfChar = (char: string): Tile | undefined => BY_CHAR.get(char);
export const tileOfId = (id: TileId): Tile => BY_ID.get(id)!;
