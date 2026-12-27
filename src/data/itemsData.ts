import { useEffect, useState } from "react";

/**
 * The objects of the rules (src/data/items.json, read from the workbook by scripts/import_objets.py): downloaded with
 * the first bag shown, never with the first page.
 */

export interface ItemInfo {
  name: string;
  nameEn: string;
  emoji: string;
  /** In Poké Dollars; null: not sold. */
  price: number | null;
  category: string;
  effect: string;
  recipe: string;
  where: string;
  /** What a care or a berry gives back: « 20 PV », « 10 PV + 1d5 », « Tous les PV ». */
  heals?: string;
}

export interface ItemsData {
  /** The categories in the order of the bag, the Balls first; « Divers » for an object of no list. */
  categories: string[];
  items: ItemInfo[];
  /** By name, case aside. */
  byName: ReadonlyMap<string, ItemInfo>;
  /** What a CT is (« CT Lance-Flammes »: one for each move of the game), from the line « CT (diverses) » of the workbook. */
  ct: { emoji: string; effect: string };
}

/** The category of an object that is in no list: one that a game master named. */
export const OTHER_CATEGORY = "Divers";
/** The pocket of the CT: a CT is named after its move (« CT Lance-Flammes »). */
export const CT_CATEGORY = "CT";
const CT_PREFIX = /^CT\s+/i;

/** The emoji at the left of each pocket of the bag (decision of 27/12/2026). */
export const CATEGORY_EMOJIS: Readonly<Record<string, string>> = {
  Balls: "🔴",
  Soins: "🥤",
  "Objets tenus": "🎀",
  Améliorations: "💊",
  Évolution: "🪨",
  CT: "📀",
  Leurres: "🎣",
  Trésors: "💰",
  Fossiles: "🐚",
  "Objets rares": "🗝️",
  Divers: "📦",
};

/** « 🔴 Balls »: a pocket with its emoji. */
export function categoryLabel(category: string): string {
  const emoji = CATEGORY_EMOJIS[category];
  return emoji ? `${emoji} ${category}` : category;
}

/** The name of the CT of a move. */
export function ctName(move: string): string {
  return `CT ${move}`;
}

let loading: Promise<ItemsData> | null = null;
let loaded: ItemsData | null = null;

export function loadItems(): Promise<ItemsData> {
  loading ??= import("./items.json").then(({ default: data }) => {
    const items = data.items as unknown as ItemInfo[];
    const ct = (data as { ct?: { emoji: string; effect: string } }).ct ?? { emoji: "📀", effect: "" };
    loaded = {
      categories: data.categories.includes(OTHER_CATEGORY) ? data.categories : [...data.categories, OTHER_CATEGORY],
      items,
      byName: new Map(items.map((item) => [item.name.toLowerCase(), item])),
      ct,
    };
    return loaded;
  }, (caught: unknown) => {
    // Tried again at the next need.
    loading = null;
    throw caught;
  });
  return loading;
}

/** The objects, once downloaded; null until then (or when they cannot be). */
export function useItems(): ItemsData | null {
  const [data, setData] = useState<ItemsData | null>(loaded);
  useEffect(() => {
    if (data) return;
    let current = true;
    loadItems().then((found) => { if (current) setData(found); }, () => undefined);
    return () => { current = false; };
  }, [data]);
  return data;
}

/** What an object is, from the rules: null for one of no list. A CT (« CT Lance-Flammes ») is in the pocket of the CT. */
export function itemInfo(data: ItemsData | null, name: string): ItemInfo | null {
  if (!data) return null;
  const found = data.byName.get(name.toLowerCase());
  if (found) return found;
  if (!CT_PREFIX.test(name)) return null;
  return { name, nameEn: "", emoji: data.ct.emoji, price: null, category: CT_CATEGORY, effect: data.ct.effect, recipe: "", where: "" };
}

/**
 * The lines of a bag in the order of the list of the objects (Poké Ball, Super Ball, Hyper Ball…); the objects of no
 * list after, by name (demand of 27/12/2026).
 */
export function sortedBag<T extends { item: string }>(lines: readonly T[], data: ItemsData | null): T[] {
  const order = new Map((data?.items ?? []).map((item, index) => [item.name.toLowerCase(), index]));
  const rank = (name: string) => order.get(name.toLowerCase()) ?? Number.MAX_SAFE_INTEGER;
  return [...lines].sort((a, b) => rank(a.item) - rank(b.item) || a.item.localeCompare(b.item, "fr"));
}

/** What a berry cures, as told at its right: a type for the statuses that recall one, an emoji for the others. */
export interface ItemCure {
  label: string;
  type?: string;
  emoji?: string;
}

const CURES: ReadonlyArray<ItemCure & { words: RegExp }> = [
  { label: "Poison", type: "Poison", words: /empoisonnement|poison/i },
  { label: "Brûlure", type: "Feu", words: /brûlure/i },
  { label: "Paralysie", type: "Électrique", words: /paralysie/i },
  { label: "Gel", type: "Glace", words: /\bgel\b/i },
  { label: "Sommeil", emoji: "💤", words: /sommeil/i },
  { label: "Confusion", emoji: "💫", words: /confusion/i },
];

/**
 * What is told at the right of an object in the lists (demand of 27/12/2026): what a berry cures, the type of an
 * evolution stone, the Pokémon a fossil gives (its first word only).
 */
export function itemExtra(info: ItemInfo | null): { cures?: ItemCure[]; type?: string; pokemon?: string } | null {
  if (!info) return null;
  if (info.name.startsWith("Baie ") && /soigne/i.test(info.effect)) {
    const named = CURES.filter((cure) => cure.words.test(info.effect));
    const cures = named.length > 0 ? named : /altérations d'état/i.test(info.effect) ? CURES : [];
    return cures.length > 0 ? { cures: cures.map(({ words: _words, ...cure }) => cure) } : null;
  }
  const type = /^Fait évoluer certains Pokémon en type (\S+)/.exec(info.effect)?.[1];
  if (type) return { type };
  const pokemon = /ressuscité en (\S+)/.exec(info.effect)?.[1];
  return pokemon ? { pokemon } : null;
}

/** The name of an object with its emoji (« 🔴 Poké Ball »). */
export function itemLabel(data: ItemsData | null, name: string): string {
  const emoji = itemInfo(data, name)?.emoji;
  return emoji ? `${emoji} ${name}` : name;
}
