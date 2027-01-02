import type { MapWeather } from "../types";

/**
 * The objects on the ground that may be a Pokémon (src/data/ground-items.json, DOCUMENT_CODAGE.md, §7): a Terracool looks like a Petit
 * Champignon. Each form is written here under the names of the objects of the bags; the base holds the same list (migration 0030,
 * src/data/groundSql.ts).
 */

/** What the Pokémon, or the weather, must be for it to look like the object. */
export type GroundCondition = "chromatique" | "non chromatique" | "mâle" | "Grêle";

export interface GroundForm {
  item: string;
  formId: string;
  condition: GroundCondition | null;
}

interface GroundEntry {
  item: string;
  pokemon: ReadonlyArray<{ name: string; ids: readonly string[]; condition?: string | null }>;
}

/** The odds that an object on the ground is the Pokémon that looks like it, when one is met in the zone (decision of 31/12/2026). */
export const GROUND_CHANCE = 0.1;

/** The labels of the file that are not the name of an object of the bags. */
const LABELS: Readonly<Record<string, readonly string[]>> = {
  "Petit champignon": ["Petit Champignon"],
  "Grand champignon": ["Gros Champignon"],
  "Grand Os": ["Os Rare"],
  "Rappel Max ou Morceau d'Étoile": ["Rappel Max", "Morceau d'Étoile"],
  "Super Bonbon ou Bonbon [de zone]": ["Super Bonbon"],
};
const BUT_TWO = ["Baie Prine", "Baie Sitrus"];

/** The objects a label of the file stands for, among `names`, those of the bags. */
function itemsOf(label: string, names: readonly string[]): readonly string[] {
  if (label === "Pierre [évolutive]") return names.filter((name) => /^Pierre /.test(name));
  if (/^Baies\b/.test(label)) return names.filter((name) => /^Baie /.test(name) && !(/sauf/.test(label) && BUT_TWO.includes(name)));
  if (/^Poké Ball ou autre/.test(label)) return ["Poké Ball"];
  return LABELS[label] ?? [label];
}

/** What a condition of the file asks for; undefined: nobody can tell on a map (« gelé », « cape Plante »). */
function conditionOf(text: string | null | undefined): GroundCondition | null | undefined {
  switch (text ?? "") {
    case "": case "sauf Baie Prine et Baie Sitrus": return null;
    case "chromatique": case "mâle": return text as GroundCondition;
    case "non chromatique": case "pas chromatique": return "non chromatique";
    case "sous la grêle": return "Grêle";
    default: return undefined;
  }
}

/** The forms that look like an object, each pair once; `names`: the objects of the bags. */
export function groundForms(entries: readonly GroundEntry[], names: readonly string[]): GroundForm[] {
  const forms = new Map<string, GroundForm>();
  for (const { item: label, pokemon } of entries) {
    for (const { ids, condition: text } of pokemon) {
      const condition = conditionOf(text);
      if (condition === undefined) continue;
      for (const item of itemsOf(label, names)) {
        if (/^sauf/.test(text ?? "") && BUT_TWO.includes(item)) continue;
        for (const formId of ids) if (!forms.has(`${item}|${formId}`)) forms.set(`${item}|${formId}`, { item, formId, condition });
      }
    }
  }
  return [...forms.values()];
}

/** Whether a wild Pokémon, chromatic or not, looks like the object under this weather; a male one: it is then drawn male. */
export function looksLike(condition: GroundCondition | null, shiny: boolean, femaleRatio: number | null, weather: MapWeather | null): boolean {
  switch (condition) {
    case "chromatique": return shiny;
    case "non chromatique": return !shiny;
    case "mâle": return (femaleRatio ?? 0) < 1;
    case "Grêle": return weather === "Grêle";
    default: return true;
  }
}

let loaded: Promise<GroundForm[]> | null = null;
/** The list, loaded at first need (the browser's own base only: the other one has it). */
export function loadGroundForms(): Promise<GroundForm[]> {
  loaded ??= Promise.all([import("./ground-items.json"), import("./items.json")]).then(([ground, items]) =>
    groundForms(ground.default as unknown as GroundEntry[], (items.default.items as Array<{ name: string }>).map((item) => item.name)));
  return loaded;
}
