import type { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildSchema } from "../../scripts/build-schema.mjs";
import { emptySupabaseDatabase, openTestDatabase, type TestDatabase } from "./testDatabase";

/**
 * supabase/schema.sql, the whole database to install a new project in one go: written by `npm run schema:sql` from
 * the migrations, it must give the same database as the migrations applied one by one.
 */

const SCHEMA = fileURLToPath(new URL("../../supabase/schema.sql", import.meta.url));

/** What makes the database: its functions (and their text), columns, rights of the public key, rules by row, data. */
const CATALOG = {
  functions: `select p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ') ' || md5(pg_get_functiondef(p.oid)) as item
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' order by 1`,
  columns: `select table_name || '.' || column_name || ' ' || data_type || ' ' || is_nullable || ' ' || coalesce(column_default, '') as item
    from information_schema.columns where table_schema = 'public' order by 1`,
  anon: `select p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as item
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute') order by 1`,
  tables: `select c.relname || ' ' || c.relrowsecurity || ' ' || has_table_privilege('anon', c.oid, 'select') as item
    from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' order by 1`,
  policies: "select tablename || ' ' || policyname || ' ' || cmd || ' ' || coalesce(qual, '') as item from pg_policies where schemaname = 'public' order by 1",
  indexes: "select indexname || ' ' || indexdef as item from pg_indexes where schemaname = 'public' order by 1",
  data: `select 'pokemon_forms ' || count(*) as item from public.pokemon_forms
    union all select 'allowed_evolutions ' || count(*) from public.allowed_evolutions
    union all select 'trainer_titles ' || count(*) from public.trainer_titles`,
} as const;

async function catalog(run: (sql: string) => Promise<Record<string, unknown>[]>) {
  const result: Record<string, unknown[]> = {};
  for (const [key, sql] of Object.entries(CATALOG)) result[key] = (await run(sql)).map((row) => row.item);
  return result;
}

describe("supabase/schema.sql", () => {
  let migrated: TestDatabase;
  let installed: PGlite;

  beforeAll(async () => {
    migrated = await openTestDatabase();
    installed = await emptySupabaseDatabase();
  }, 60000);

  afterAll(async () => {
    await migrated?.close();
    await installed?.close();
  });

  it("is up to date with the migrations (npm run schema:sql)", () => {
    expect(readFileSync(SCHEMA, "utf8")).toBe(buildSchema());
  });

  it("installs on an empty database the same database as the migrations applied one by one", async () => {
    await installed.exec(readFileSync(SCHEMA, "utf8"));
    const fromSchema = await catalog(async (sql) => (await installed.query<Record<string, unknown>>(sql)).rows);
    const fromMigrations = await catalog((sql) => migrated.admin(sql));
    expect(fromSchema.functions.length).toBeGreaterThan(50);
    expect(fromSchema).toEqual(fromMigrations);
  }, 60000);
});
