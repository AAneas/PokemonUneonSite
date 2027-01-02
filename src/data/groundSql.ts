import { withBlock } from "./baseRules";
import type { GroundForm } from "./groundItems";

/**
 * The Pokémon an object on the ground may be, as the SQL that fills the base with them, between « -- <objets au sol> » and
 * « -- </objets au sol> » of the migration 0030 (npm run rules:sql, through src/data/groundItems.test.ts). Never imported by the site.
 */

export const GROUND_START = "-- <objets au sol>";
export const GROUND_END = "-- </objets au sol>";

const quote = (text: string) => `'${text.replace(/'/g, "''")}'`;

/** The lines of SQL that fill `public.ground_forms`. */
export function groundSql(forms: readonly GroundForm[]): string {
  return [
    `-- ${new Set(forms.map((one) => one.item)).size} objets, ${new Set(forms.map((one) => one.formId)).size} Pokémon.`,
    "delete from public.ground_forms;",
    "insert into public.ground_forms (item, form_id, condition) values",
    `${forms.map((one) => `(${quote(one.item)}, ${quote(one.formId)}, ${quote(one.condition ?? "")})`).join(",\n")};`,
  ].join("\n");
}

/** The migration with its block of objects on the ground replaced. */
export function withGround(migration: string, sql: string): string {
  return withBlock(migration, sql, GROUND_START, GROUND_END);
}
