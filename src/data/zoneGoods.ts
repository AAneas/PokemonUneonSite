/**
 * What the wild Pokémon of a zone leave behind (src/data/drops.json, the tabs « Drops V1 »… of the workbook, read by
 * scripts/import_drops.py) and what its shops sell (src/data/shops.json, the tabs « Magasin V1 »…, read by
 * scripts/import_magasins.py). Loaded at first need, never with the first page.
 */

export interface DropEntry {
  /** The range of the die of the zone that gives this object. */
  min: number;
  max: number;
  emoji: string;
  item: string;
}

export interface DropTable {
  die: number;
  entries: DropEntry[];
}

export interface ShopEntry {
  emoji: string;
  item: string;
  /** null: the workbook gives none, the game master sets it. */
  price: number | null;
  /** The workbook gives none: the price of the CT is a proposal, from the power and the effect of its move. */
  estimated?: boolean;
  /** A Pokémon sold, not an object: « Motisma », at the Métropole Igone. */
  pokemonId?: string;
}

export interface ZoneShops {
  places: Array<{ emoji: string; name: string; note: string }>;
  shops: Array<{ name: string; entries: ShopEntry[] }>;
}

export async function loadDrops(): Promise<Record<string, DropTable>> {
  return (await import("./drops.json")).default as unknown as Record<string, DropTable>;
}

export async function loadShops(): Promise<Record<string, ZoneShops>> {
  return (await import("./shops.json")).default as unknown as Record<string, ZoneShops>;
}

/** The title that rolls the die of the objects twice, and keeps the rarest. */
export const FINDER_TITLE = "Dénicheur";

/** How many faces of the die give an object: the fewer, the rarer. */
export function dropShare(entry: DropEntry): number {
  return entry.max - entry.min + 1;
}

export interface DropRoll {
  /** Each result of the die: one, or two for a Dénicheur. */
  rolls: number[];
  /** The object kept, or none: no object has that result. */
  entry: DropEntry | null;
}

/** What stands for the CT a zone sells, in its list of objects (DOCUMENT_CODAGE.md, section 17). */
export const ANY_CT = "CT (diverses)";

/** The object a wild Pokémon leaves: a roll of the die of the zone, two for a Dénicheur, who keeps the rarest. */
export function rollDrop(table: DropTable, finder = false, random: () => number = Math.random): DropRoll {
  const rolls = Array.from({ length: finder ? 2 : 1 }, () => Math.min(table.die, Math.floor(random() * table.die) + 1));
  const found = rolls.map((roll) => table.entries.find((entry) => roll >= entry.min && roll <= entry.max)).filter((entry) => entry !== undefined);
  found.sort((a, b) => dropShare(a) - dropShare(b));
  return { rolls, entry: found[0] ?? null };
}

/**
 * The object a character gets from a wild Pokémon of a zone, as `draw_drop` (migration 0021): a unique object they have
 * already is not on their die, and `ANY_CT` becomes one of the CT the zone sells. null: the zone has no object.
 */
export function drawDrop(table: DropTable | undefined, { finder, refused, cts }: {
  finder: boolean;
  /** The unique objects the character has already. */
  refused: (item: string) => boolean;
  cts: readonly string[];
}, random: () => number = Math.random): string | null {
  let die = 0;
  const entries = (table?.entries ?? []).filter((entry) => !refused(entry.item)).map((entry) => {
    const min = die + 1;
    die += dropShare(entry);
    return { ...entry, min, max: die };
  });
  if (die === 0) return null;
  const item = rollDrop({ die, entries }, finder, random).entry?.item ?? null;
  return item === ANY_CT ? cts[Math.min(cts.length - 1, Math.floor(random() * cts.length))] ?? null : item;
}

/** The CT the shops of a zone sell, in their order. */
export function soldCts(shops: ZoneShops | undefined): string[] {
  return (shops?.shops ?? []).flatMap((shop) => shop.entries).filter((entry) => entry.item.startsWith("CT ")).map((entry) => entry.item);
}
