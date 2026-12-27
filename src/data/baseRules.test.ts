import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ADDED_EVOLUTIONS_END, ADDED_EVOLUTIONS_START, addedEvolutionsSql, evolutionRows, formRows, generatedBlock, rulesSql, withAddedEvolutions,
  writtenEvolutions,
} from "./baseRules";
import { buildPokedex, type OfficialPokemon } from "./pokemonData";
import officials from "./officiels.json";
import workbook from "./pokedex.json";
import type { PokemonEntry } from "../types/pokemon";

const MIGRATION = resolve(process.cwd(), "supabase/migrations/0010_journal_des_tables.sql");
/** The migration the evolutions found since 0010 go into, while it is not applied (scripts/update-rules-sql.mjs). */
const ADDED_IN = resolve(process.cwd(), "supabase/migrations/0011_export_propositions_restauration.sql");
const POKEDEX = buildPokedex(workbook as unknown as PokemonEntry[], officials as unknown as OfficialPokemon[], {}, {});
/** The inserts of `public.pokemon_forms` of a block. */
const formsOf = (sql: string) => sql.slice(sql.indexOf("insert into public.pokemon_forms"), sql.indexOf("insert into public.allowed_evolutions"));

describe("The rules the database checks", () => {
  it("knows the base HP of the Pokémon and the evolutions of their lines", () => {
    expect(formRows(POKEDEX)).toContainEqual(["U4", POKEDEX.find((pokemon) => pokemon.id === "U4")!.baseStats![0]]);
    const rows = evolutionRows(POKEDEX);
    expect(rows).toContainEqual(expect.objectContaining({ from: "U4", to: "U5", level: 16 }));
    expect(rows).toContainEqual(expect.objectContaining({ from: "U52m", to: "U53m", level: 29, items: ["Pierre Ovale", "Protecteur"] }));
    expect(rows).toContainEqual(expect.objectContaining({ from: "U328K", to: "U329K" }));
    expect(rows).toContainEqual(expect.objectContaining({ from: "0001", to: "0002", level: 16 }));
    expect(rows).toContainEqual(expect.objectContaining({ from: "0025", to: "0026", level: null, items: ["Pierre Foudre"] }));
    // Found since 0010 (27/12/2026): the forms of Sinnoh, a species that splits into several forms, the evolutions and
    // pre-evolutions Uneon added.
    expect(rows).toContainEqual(expect.objectContaining({ from: "S66", to: "S67", level: 28 }));
    expect(rows).toContainEqual(expect.objectContaining({ from: "U23", to: "U24E", level: 22 }));
    expect(rows).toContainEqual(expect.objectContaining({ from: "U23", to: "U24F", level: 22 }));
    expect(rows).toContainEqual(expect.objectContaining({ from: "U49", to: "U49+1", level: 40 }));
    expect(rows).toContainEqual(expect.objectContaining({ from: "U16", to: "U16+1E", level: 18 }));
    expect(rows).toContainEqual(expect.objectContaining({ from: "U16+1E", to: "U16+2E", level: 40 }));
    expect(rows).toContainEqual(expect.objectContaining({ from: "U37-1", to: "U37", level: 10 }));
    expect(rows).toContainEqual(expect.objectContaining({ from: "U621-1S", to: "U621S", level: 20 }));
    // Muciole de nuit evolves no more than in the workbook, Zygarde 5 % is no pre-evolution, a fusion no evolution.
    expect(rows.filter((row) => row.from === "U313A")).toEqual([]);
    expect(rows.filter((row) => row.from === "U718-5")).toEqual([]);
    expect(rows.filter((row) => row.to === "U383+890")).toEqual([]);
  });

  // The migration 0010 is applied (26/12/2026) and no longer written: its base HP stay those of the Pokédex, and each
  // evolution it allows still is one. Those found since go into 0011 while it is not applied (npm run rules:sql).
  it("are written in the migration 0010, and the evolutions found since in the migration 0011", () => {
    const written = generatedBlock(readFileSync(MIGRATION, "utf8"));
    expect(formsOf(written) === formsOf(rulesSql(POKEDEX)), "Le Pokédex a changé les PV de base depuis la 0010, qui est appliquée : ils vont dans une nouvelle migration.").toBe(true);
    const rows = evolutionRows(POKEDEX);
    const found = new Set(rows.map((row) => `${row.from}→${row.to}`));
    const allowed = writtenEvolutions(written);
    expect([...allowed].filter((pair) => !found.has(pair)), "Évolutions de la 0010 que le Pokédex ne donne plus").toEqual([]);
    const added = addedEvolutionsSql(rows.filter((row) => !allowed.has(`${row.from}→${row.to}`)));
    const migration = readFileSync(ADDED_IN, "utf8");
    const expected = withAddedEvolutions(migration, added);
    if (process.env.WRITE_RULES === "1" && expected !== migration) writeFileSync(ADDED_IN, expected);
    else expect(expected === migration, `Les évolutions ajoutées de la 0011 ne sont plus celles du Pokédex : npm run rules:sql (entre « ${ADDED_EVOLUTIONS_START} » et « ${ADDED_EVOLUTIONS_END} »).`).toBe(true);
  });
});
