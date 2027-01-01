import type { Moment } from "../domain/rules/clock";
import type { PokemonSex } from "../types";

/**
 * The Pokémon of Uneon that have a form by day and another by night: type, illustration and statistics follow the clock of their
 * table, wherever they are kept or shown (V0, step 5), as the four forms of a season do (src/data/seasonForms.ts). The migration
 * 0026 does the same in the database (`day_night_forms`, `hour_form`).
 *
 * The pairs follow the names of the Pokédex (« de jour », « de nuit »), not the letter that ends their identifiers: those of
 * Forgella (U958) are the wrong way round in the workbook.
 */
export interface DayForm {
  day: string;
  night: string;
  /** Feuforêve has one night form by sex. */
  sex?: PokemonSex;
  dayTypes: readonly string[];
  nightTypes: readonly string[];
  /** Their base HP by day and by night, where they differ: its HP keep the same share. */
  hp?: readonly [number, number];
}

export const DAY_FORMS: readonly DayForm[] = [
  { day: "U96J", night: "U96N", dayTypes: ["Ténèbres"], nightTypes: ["Ténèbres", "Spectre"] },
  { day: "U133J", night: "U133N", dayTypes: ["Normal", "Fée"], nightTypes: ["Normal", "Ténèbres"] },
  { day: "U200J", night: "U200Nm", sex: "m", dayTypes: ["Spectre", "Ténèbres"], nightTypes: ["Spectre", "Fée"], hp: [70, 60] },
  { day: "U200J", night: "U200Nf", sex: "f", dayTypes: ["Spectre", "Ténèbres"], nightTypes: ["Spectre", "Feu"], hp: [70, 60] },
  { day: "U216", night: "U216N", dayTypes: ["Spectre"], nightTypes: ["Spectre", "Psy"] },
  { day: "U217", night: "U217N", dayTypes: ["Spectre"], nightTypes: ["Spectre", "Psy"] },
  { day: "U901", night: "U901N", dayTypes: ["Spectre", "Sol"], nightTypes: ["Spectre", "Psy"] },
  { day: "U313F", night: "U313A", dayTypes: ["Fée", "Électrique"], nightTypes: ["Acier", "Électrique"] },
  { day: "U314I", night: "U314T", dayTypes: ["Fée", "Insecte"], nightTypes: ["Fée", "Ténèbres"] },
  { day: "U621-1S", night: "U621-1R", dayTypes: ["Dragon", "Sol"], nightTypes: ["Dragon", "Roche"] },
  { day: "U621S", night: "U621R", dayTypes: ["Dragon", "Sol"], nightTypes: ["Dragon", "Roche"], hp: [77, 85] },
  { day: "U682J", night: "U682N", dayTypes: ["Fée", "Normal"], nightTypes: ["Ténèbres"], hp: [80, 78] },
  { day: "U688J", night: "U688N", dayTypes: ["Roche"], nightTypes: ["Roche", "Spectre"] },
  { day: "U689J", night: "U689N", dayTypes: ["Roche"], nightTypes: ["Roche", "Spectre"] },
  { day: "U828P", night: "U828T", dayTypes: ["Normal", "Psy"], nightTypes: ["Normal", "Ténèbres"] },
  { day: "U859J", night: "U859N", dayTypes: ["Ténèbres", "Roche"], nightTypes: ["Ténèbres"] },
  { day: "U860J", night: "U860N", dayTypes: ["Ténèbres", "Roche"], nightTypes: ["Ténèbres"] },
  { day: "U861J", night: "U861N", dayTypes: ["Ténèbres", "Roche"], nightTypes: ["Ténèbres"] },
  { day: "U877J", night: "U877N", dayTypes: ["Normal"], nightTypes: ["Ténèbres"] },
  { day: "U877+1J", night: "U877+1N", dayTypes: ["Normal", "Ténèbres"], nightTypes: ["Combat", "Ténèbres"] },
  { day: "U924J", night: "U924N", dayTypes: ["Normal", "Psy"], nightTypes: ["Spectre", "Poison"], hp: [50, 45] },
  { day: "U957J", night: "U957N", dayTypes: ["Ténèbres", "Acier"], nightTypes: ["Spectre", "Acier"] },
  { day: "U958N", night: "U958J", dayTypes: ["Ténèbres", "Acier"], nightTypes: ["Spectre", "Acier"] },
  { day: "U959J", night: "U959N", dayTypes: ["Ténèbres", "Acier"], nightTypes: ["Spectre", "Acier"] },
  { day: "U971J", night: "U971N", dayTypes: ["Spectre", "Feu"], nightTypes: ["Spectre", "Roche"] },
  { day: "U972J", night: "U972N", dayTypes: ["Spectre", "Feu"], nightTypes: ["Spectre", "Roche"] },
  { day: "U999", night: "U999N", dayTypes: ["Fée"], nightTypes: ["Fée", "Spectre"], hp: [55, 45] },
  { day: "U1014J", night: "U1014N", dayTypes: ["Fée", "Normal"], nightTypes: ["Ténèbres", "Normal"] },
  { day: "U1015J", night: "U1015N", dayTypes: ["Fée", "Psy"], nightTypes: ["Ténèbres", "Psy"] },
  { day: "U1016J", night: "U1016N", dayTypes: ["Fée", "Vol"], nightTypes: ["Ténèbres", "Vol"] },
];

const BY_FORM = new Map<string, DayForm[]>();
for (const pair of DAY_FORMS) {
  const sisters = DAY_FORMS.filter((other) => other.day === pair.day);
  BY_FORM.set(pair.day, sisters);
  BY_FORM.set(pair.night, sisters);
}

/** The Pokémon changes its form with the hour. */
export function isDayNightForm(formId: string): boolean {
  return BY_FORM.has(formId);
}

/**
 * The form a Pokémon has by day or by night; its own when it has only one, or when it follows no clock (null). Without a known sex it
 * keeps its night form, or takes that of the male.
 */
export function hourForm(formId: string, sex: PokemonSex | null, moment: Moment | null): string {
  const pairs = BY_FORM.get(formId);
  if (!pairs || moment === null) return formId;
  if (moment === "jour") return pairs[0].day;
  return (pairs.find((pair) => pair.sex === undefined || pair.sex === sex) ?? pairs.find((pair) => pair.night === formId) ?? pairs[0]).night;
}

/** Its types, from its form: those given for every other Pokémon. */
export function hourTypes(formId: string, types: readonly string[]): string[] {
  const pairs = BY_FORM.get(formId);
  if (!pairs) return [...types];
  const night = pairs.find((pair) => pair.night === formId);
  return [...(night ? night.nightTypes : pairs[0].dayTypes)];
}

/** Its base HP, for a Pokémon whose two forms do not have the same; undefined for every other. */
export function hourBaseHp(formId: string): number | undefined {
  const pairs = BY_FORM.get(formId);
  const hp = pairs?.[0].hp;
  return hp?.[pairs?.some((pair) => pair.night === formId) ? 1 : 0];
}
