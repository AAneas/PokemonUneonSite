import type { Moment } from "../domain/rules/clock";
import type { PokemonEntry } from "../types/pokemon";
import { evolutionHour } from "./evolution";

/**
 * The rules of the Pokédex that the local adapter applies as the database does (migration 0010): the base HP of the
 * Pokémon and the evolutions of their lines. The page of the zones reads the evolved Pokémon too. The Pokédex is loaded at first need,
 * never with « Mes tables ».
 */

let loading: Promise<{ baseHp: Map<string, number>; evolutions: Map<string, { level: number | null; items: string[]; condition: string | null }> }> | null = null;

function rules() {
  loading ??= (async () => {
    const [{ buildPokedex }, workbook, officials, { evolutionRows, formRows }] = await Promise.all([
      import("./pokemonData"), import("./pokedex.json"), import("./officiels.json"), import("./baseRules"),
    ]);
    const pokedex = buildPokedex(workbook.default as unknown as PokemonEntry[], officials.default as never, {}, {});
    return {
      baseHp: new Map(formRows(pokedex)),
      evolutions: new Map(evolutionRows(pokedex).map((row) => [`${row.from}→${row.to}`, { level: row.level, items: row.items, condition: row.condition }])),
    };
  })();
  return loading;
}

/** The base HP of a Pokémon; undefined when the Pokédex does not give its statistics. */
export async function baseHpOf(formId: string): Promise<number | undefined> {
  return (await rules()).baseHp.get(formId);
}

/** The Pokémon that another one evolves into. */
export async function evolvedForms(): Promise<ReadonlySet<string>> {
  return new Set([...(await rules()).evolutions.keys()].map((pair) => pair.split("→")[1]));
}

/** True when `from` evolves into `to` within its line by a level, reached at `level`. */
export async function evolvesByLevel(from: string, to: string, level: number): Promise<boolean> {
  const found = (await rules()).evolutions.get(`${from}→${to}`);
  return found !== undefined && found.level !== null && found.level <= level;
}

/** The half of the day this evolution waits for (`evolution_hour`, 0026); null: any hour. */
export async function evolutionHourOf(from: string, to: string): Promise<Moment | null> {
  return evolutionHour(to, (await rules()).evolutions.get(`${from}→${to}`)?.condition ?? null);
}

/** As use_item (0013): `from` evolves into `to` with the object `item`, its level (if any) reached at `level`. */
export async function evolvesByItem(from: string, to: string, item: string, level: number): Promise<boolean> {
  const found = (await rules()).evolutions.get(`${from}→${to}`);
  return found !== undefined && (found.items.includes(item) || (found.condition ?? "").toLowerCase().includes(item.toLowerCase()))
    && (found.level === null || found.level <= level);
}
