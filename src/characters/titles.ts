import FORMS from "../data/trainerTitleForms.json";
import type { CharacterGender } from "../types";

/**
 * The forms and the effect of each title of trainer (questionnaires 80 and 81, 26/12/2026): masculine (its name),
 * feminine, and inclusive for the gender « indéterminé » (« Éleveur·se »). A title « ??? » stays turned off. A title a
 * game master added has no other form than its name.
 */
export interface TitleForm {
  name: string;
  feminine: string;
  inclusive: string;
  effect?: string;
  condition?: string;
  disabled?: boolean;
  /** An effect in numbers, that the code applies in the brick concerned (fight, digging, mine…). */
  numeric?: Record<string, unknown>;
  /** What the game master is reminded of when giving it: a condition the site does not check yet. */
  warning?: string;
}

const BY_NAME = new Map((FORMS as TitleForm[]).map((form) => [form.name, form]));

export function titleForm(name: string): TitleForm | undefined {
  return BY_NAME.get(name);
}

/** The title as the sheet shows it, by the gender of the character. */
export function titleShown(name: string, gender: CharacterGender): string {
  const form = BY_NAME.get(name);
  if (!form) return name;
  return gender === "fille" ? form.feminine : gender === "garcon" ? form.name : form.inclusive;
}

/** What the title does, and how it is earned: the tooltip of the title on the sheet. */
export function titleTooltip(name: string): string | undefined {
  const form = BY_NAME.get(name);
  if (!form) return undefined;
  const parts = [form.effect ? `Effet : ${form.effect}` : null, form.condition ? `Obtenu quand on ${form.condition}` : null].filter(Boolean);
  return parts.length ? parts.join(" — ") : undefined;
}

/** « Maître Pokémon » is earned only by beating Athéna at the Colonnes Lance (questionnaire 93), which nothing checks yet. */
export function titleWarning(name: string): string | undefined {
  return BY_NAME.get(name)?.warning;
}

/** A title « ??? »: not given yet. */
export function titleDisabled(name: string): boolean {
  return BY_NAME.get(name)?.disabled === true;
}
