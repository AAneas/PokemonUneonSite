import { useEffect, useState } from "react";
import { isUniqueItem } from "../domain/rules/uniqueItems";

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
  /**
   * Its picture, large: the link of the column A of the workbook when it leads to an image, else the image its page
   * shows (DeviantArt, Danbooru), found by the import with `--fetch-images` (demands of 28/12/2026).
   */
  image?: string;
  /** A small version of its picture, when its page gives one: for the small displays. */
  thumbnail?: string;
  /** The page its picture comes from, when the link of the workbook is a page and not an image. */
  imageSource?: string;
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

/** What a berry cures, as told at its right: an emoji that recalls each status (demand of 27/12/2026). */
export interface ItemCure {
  label: string;
  emoji: string;
}

const CURES: ReadonlyArray<ItemCure & { words: RegExp }> = [
  { label: "Poison", emoji: "☠️", words: /empoisonnement|poison/i },
  { label: "Brûlure", emoji: "🔥", words: /brûlure/i },
  { label: "Paralysie", emoji: "⚡", words: /paralysie/i },
  { label: "Gel", emoji: "🧊", words: /\bgel\b/i },
  { label: "Sommeil", emoji: "💤", words: /sommeil/i },
  { label: "Confusion", emoji: "💫", words: /confusion/i },
];

/** The emoji of a major status, as those of the berries that cure it (« Poison grave » as « Poison »); null: none. */
export function statusEmoji(status: string): string | null {
  const label = status === "Poison grave" ? "Poison" : status;
  return CURES.find((cure) => cure.label === label)?.emoji ?? null;
}

/**
 * What is told at the right of an object in the lists (demand of 27/12/2026): what a berry cures, the type of an
 * evolution stone, the Pokémon a fossil gives (its first word only).
 */
export function itemExtra(info: ItemInfo | null): { cures?: ItemCure[]; type?: string; pokemon?: string } | null {
  if (!info) return null;
  if (info.name.startsWith("Baie ") && /soigne/i.test(info.effect)) {
    // In the order of its effect, as its tooltip tells it (demand of 27/12/2026).
    const at = (cure: { words: RegExp }) => info.effect.search(cure.words);
    const named = CURES.filter((cure) => at(cure) >= 0).sort((a, b) => at(a) - at(b));
    const cures = named.length > 0 ? named : /altérations d'état/i.test(info.effect) ? CURES : [];
    return cures.length > 0 ? { cures: cures.map(({ words: _words, ...cure }) => cure) } : null;
  }
  const type = /^Fait évoluer certains Pokémon en type (\S+)/.exec(info.effect)?.[1];
  if (type) return { type };
  const pokemon = /ressuscité en (\S+)/.exec(info.effect)?.[1];
  return pokemon ? { pokemon } : null;
}

/** The pocket of the objects a Pokémon holds; the berries are held too, and nothing else (demand of 27/12/2026). */
export const HELD_CATEGORY = "Objets tenus";

/** A Pokémon may hold it: a berry, or an object of the pocket « Objets tenus » (`pocket`: that of an object of no list). */
export function isHoldable(data: ItemsData | null, name: string, pocket?: string | null): boolean {
  if (/^Baie\s/i.test(name)) return true;
  return (itemInfo(data, name)?.category ?? pocket) === HELD_CATEGORY;
}

/**
 * A character has one of it at most (demand of 28/12/2026): a rare object or a lure, of the rules or of no list
 * (`pocket`: the pocket a game master chose for it). No quantity is told nor asked for it.
 */
export function isUnique(data: ItemsData | null, name: string, pocket?: string | null): boolean {
  return isUniqueItem(name, itemInfo(data, name)?.category ?? pocket);
}

/** The treasures whose price is not told as what they sell for: they are used. */
const USED_TREASURES = new Set(["repousse", "miel", "engrais"]);

/**
 * What a treasure sells for, told at its right in the list of the objects to give (demand of 27/12/2026): its price, as
 * buying and selling cost the same (DOCUMENT_CODAGE.md, section 17), without the word « revente »; not for Repousse,
 * Miel and Engrais.
 */
export function resaleText(info: ItemInfo | null): string | null {
  if (!info || info.category !== "Trésors" || info.price === null || USED_TREASURES.has(info.name.toLowerCase())) return null;
  return `${info.price.toLocaleString("fr-FR")} PtdR`;
}

/** The objects of the pocket « Objets rares » used on a Pokémon: they change its form or its type. */
const RARE_ON_POKEMON = /\b(Plumeline|Motisma|Genesect|Silvallié|Hoopa|Giratina|Dialga|Palkia|Arceus|Shaymin|Avatar|Totem|Ogerpon)\b/;

/** How an object of the bag is used with a click on it (demand of 27/12/2026). */
export interface ItemUse {
  /** It stays in the bag once used: the CT, the lures and the rare objects (demand of 27/12/2026). */
  keep: boolean;
  /**
   * On whom: one Pokémon of the team, the whole team, nobody (`none`: Repousse, Miel, the lures), or one Pokémon if
   * the player names one (`optional`).
   */
  target: "pokemon" | "team" | "optional" | "none";
}

/** The vitamins (demand of 27/12/2026): each raises a statistic of the Pokémon it is used on. */
export const VITAMINS: Readonly<Record<string, "hp" | "attack" | "defense" | "specialAttack" | "specialDefense" | "speed">> = {
  "pv plus": "hp",
  "protéine": "attack",
  "fer": "defense",
  "calcium": "specialAttack",
  "zinc": "specialDefense",
  "carbone": "speed",
};

/** What one vitamin adds to its statistic, and how many of each a Pokémon takes at most (ASSUMPTION, to validate). */
export { VITAMIN_MOST, VITAMIN_POINTS } from "../domain/rules/stats";

/** The name of each statistic a vitamin raises. */
export const VITAMIN_LABELS: Readonly<Record<(typeof VITAMINS)[string], string>> = {
  hp: "PV", attack: "Attaque", defense: "Défense", specialAttack: "Attaque spéciale", specialDefense: "Défense spéciale", speed: "Vitesse",
};

/** The statistic a vitamin raises, or null. */
export function vitaminStat(name: string): (typeof VITAMINS)[string] | null {
  return VITAMINS[name.toLowerCase()] ?? null;
}

/** The lure an object is (« Leurre Eau » → « Eau »), or null. */
export function lureType(data: ItemsData | null, name: string): string | null {
  if (itemInfo(data, name)?.category !== "Leurres") return null;
  return /^Leurre\s+(.+)$/i.exec(name)?.[1] ?? null;
}

/**
 * How an object is used from the bag, or null when it is not (demand of 27/12/2026): neither the Balls, the objects
 * held, the Épice bonus, the treasures (but Repousse and Miel), the fossils, the Canne à Pêche nor the Capstick. The
 * CT, the lures and the rare objects (the Nectar too: it is used without end) stay in the bag.
 */
export function itemUse(data: ItemsData | null, name: string): ItemUse | null {
  const info = itemInfo(data, name);
  const lower = name.toLowerCase();
  if (["épice bonus", "canne à pêche", "capstick"].includes(lower)) return null;
  const category = info?.category;
  if (category === "Balls" || category === HELD_CATEGORY || category === "Fossiles") return null;
  if (category === "Trésors") return lower === "repousse" || lower === "miel" ? { keep: false, target: "none" } : null;
  if (lower === "cendres sacrées") return { keep: false, target: "team" };
  if (category === CT_CATEGORY) return { keep: true, target: "pokemon" };
  if (category === "Leurres") return { keep: true, target: "none" };
  if (category === "Soins" || category === "Améliorations" || category === "Évolution") return { keep: false, target: "pokemon" };
  if (category === "Objets rares") return { keep: true, target: RARE_ON_POKEMON.test(info?.effect ?? "") ? "pokemon" : "optional" };
  return { keep: false, target: "optional" };
}

/** The effect told of an object, without what a game master alone does with it (the Bracelet Téra changed). */
export function itemEffectText(info: ItemInfo | null): string {
  return (info?.effect ?? "").replace(/\s*Amélioré, il devient le Bracelet Téra-Méga\.?/u, "").trim();
}

/** The Bracelet Téra, that a game master changes into the Bracelet Téra-Méga (demand of 27/12/2026). */
export const TERA_BRACELET = "Bracelet Téra";
export const TERA_MEGA_BRACELET = "Bracelet Téra-Méga";

/** The name of an object with its emoji (« 🔴 Poké Ball »). */
export function itemLabel(data: ItemsData | null, name: string): string {
  const emoji = itemInfo(data, name)?.emoji;
  return emoji ? `${emoji} ${name}` : name;
}
