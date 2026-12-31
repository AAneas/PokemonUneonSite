import recipesData from "./recipes.json";
import { TYPE_NAMES } from "./typeEffectiveness";
import type { BagItem } from "../types";

/** An ingredient of a recipe of the workshop, and how many; « Leurre » is any lure. */
export interface Ingredient {
  item: string;
  quantity: number;
}

/** An object the workshop makes, and its ways to make it, each with its ingredients. */
export interface Recipe {
  result: string;
  options: Ingredient[][];
}

/** The portable workshop, which serves everywhere. */
export const WORKSHOP_ITEM = "Atelier Pokéball";
/** The Regroupement Chantier: its workshop serves to the characters of a table that is there, without the object (migration 0021). */
export const WORKSHOP_ZONE = "V3";
/** What only the portable workshop makes (DOCUMENT_CODAGE.md, section 17). */
export const PORTABLE_ONLY: readonly string[] = ["Miel"];

/**
 * The recipes of the workshop (DOCUMENT_CODAGE §17, demand of 27/12/2026); not yet the lure of a type, made of a badge. As
 * `workshop_recipes` (migration 0013).
 */
export const WORKSHOP_RECIPES: Recipe[] = (recipesData as Recipe[]).filter((recipe) => !recipe.result.startsWith("Leurre"));

/** The object of the bag an ingredient takes, or null when the bag lacks it: for « Leurre », the most numerous lure. */
export function ingredientInBag(bag: readonly BagItem[], ingredient: Ingredient): string | null {
  if (ingredient.item === "Leurre") {
    const lures = bag.filter((line) => /^Leurre\s/i.test(line.item) && line.quantity >= ingredient.quantity)
      .sort((a, b) => b.quantity - a.quantity || a.item.localeCompare(b.item));
    return lures[0]?.item ?? null;
  }
  return (bag.find((line) => line.item === ingredient.item)?.quantity ?? 0) >= ingredient.quantity ? ingredient.item : null;
}

/** The bag holds every ingredient of this way to make an object. */
export function canCraft(bag: readonly BagItem[], option: readonly Ingredient[]): boolean {
  return option.every((ingredient) => ingredientInBag(bag, ingredient) !== null);
}

/** The objects that change the form of some Pokémon (demand of 27/12/2026), and the forms they change. */
export const FORM_ITEMS: Readonly<Record<string, RegExp>> = {
  "Cartouche de jeu vidéo": /^U479[A-Z]?$/,
  // On Silvallié robot, which has no other form, the Clé USB changes its first type instead.
  "Clé USB": /^(U649[A-Z]?|U773R)$/,
};

/** Silvallié robot, Psy and Acier: the Clé USB changes its first type (demand of 27/12/2026, migration 0014). */
export const SILVALLY_ROBOT = "U773R";
/** The types it may take: every type but Acier, its second one (nor Divin, nor Téracristal, which are not among them). */
export const SILVALLY_TYPES: readonly string[] = TYPE_NAMES.filter((type) => type !== "Acier");

/** The types of a Pokémon, its first one changed when it has one of its own (Silvallié robot). */
export function shownTypes(types: readonly string[], mainType: string | null | undefined): string[] {
  if (!mainType || types.length === 0) return [...types];
  return [...new Set([mainType, ...types.slice(1)])];
}

/** The families of forms one of these objects moves between: Motisma, Genesect. */
const FORM_FAMILIES = [/^U479[A-Z]?$/, /^U649[A-Z]?$/];

/** The forms a Pokémon of the form `formId` may take with one of these objects, among `ids`, but its own. */
export function otherForms(formId: string, ids: readonly string[]): string[] {
  const family = FORM_FAMILIES.find((pattern) => pattern.test(formId));
  return family ? ids.filter((id) => family.test(id) && id !== formId) : [];
}

/** A Scalpion or a Scalproie: its evolution by level makes it brave or coward, one chance in two (27/12/2026). */
export const SCALPION_LINE = /^U62[45][BL]$/;
