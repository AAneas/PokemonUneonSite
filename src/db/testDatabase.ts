import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { rpcFailure, type Rpc } from "../data/rpc";

/**
 * A database kept in memory (PostgreSQL compiled for Node, PGlite) with the migrations of supabase/migrations,
 * for `npm run test:db`. It starts as a project of Supabase does, so that the migrations are checked against
 * what they meet there: the roles of the API, and their rights by default on everything created in `public`.
 * Nothing here touches the real database.
 */

const MIGRATIONS = fileURLToPath(new URL("../../supabase/migrations/", import.meta.url));

/** An account created with Supabase Auth, before migration 0005: it keeps its pseudonym but can no longer sign in. */
export const OLD_ACCOUNT = { id: "00000000-0000-0000-0000-000000000001", pseudonyme: "Ancien" };

export interface TestDatabase {
  /** Calls a function as the site does: with the role `anon` of the API, and named parameters. */
  rpc: Rpc;
  /** Calls a function with its parameters in order, as the role `anon`; gives what it returns. */
  call(name: string, ...values: unknown[]): Promise<unknown>;
  /** Runs SQL as the role `anon`: what anyone holding the public key of the project can try. */
  query(sql: string, values?: unknown[]): Promise<Record<string, unknown>[]>;
  /** Runs SQL as the owner of the database: what the site can never do. */
  admin(sql: string, values?: unknown[]): Promise<Record<string, unknown>[]>;
  /** The files applied, in order. */
  migrations: string[];
  /** Applies a file of supabase/migrations once more, as the owner: to try what it does to the rows of before. */
  reapply(file: string): Promise<void>;
  close(): Promise<void>;
}

/** An empty database, as a new project of Supabase starts: the roles of the API, and their rights by default. */
export async function emptySupabaseDatabase(): Promise<PGlite> {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create schema auth;
    create schema extensions;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema public, extensions to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;
  `);
  return db;
}

export async function openTestDatabase(): Promise<TestDatabase> {
  const db = await emptySupabaseDatabase();

  const migrations = readdirSync(MIGRATIONS).filter((name) => /^\d{4}_.+\.sql$/.test(name)).sort();
  const apply = async (file: string) => db.exec(readFileSync(MIGRATIONS + file, "utf8"));
  // 0001 to 0004 are the database as it was with Supabase Auth; 0001 is not written to be applied twice.
  for (const file of migrations.filter((name) => name < "0005")) await apply(file);
  await db.query("insert into auth.users (id) values ($1)", [OLD_ACCOUNT.id]);
  await db.query("insert into public.profiles (id, pseudonyme, display_name) values ($1, $2, $2)", [OLD_ACCOUNT.id, OLD_ACCOUNT.pseudonyme]);
  // From 0005 on, each file says that it can be applied again without an error: each one is, here.
  for (const file of migrations.filter((name) => name >= "0005")) {
    await apply(file);
    await apply(file);
  }
  await db.exec("set role anon");

  const query = async (sql: string, values: unknown[] = []) => (await db.query<Record<string, unknown>>(sql, values)).rows;
  const asResult = (rows: Record<string, unknown>[]) => {
    const result = rows[0]?.result;
    // A function that returns nothing gives an empty text here, and no text at all through the API.
    return result === "" || result === undefined ? null : result;
  };

  return {
    migrations,
    query,
    async call(name, ...values) {
      return asResult(await query(`select public.${name}(${values.map((_, index) => `$${index + 1}`).join(", ")}) as result`, values));
    },
    async rpc(name, parameters) {
      const names = Object.keys(parameters);
      try {
        return asResult(await query(
          `select public.${name}(${names.map((key, index) => `${key} => $${index + 1}`).join(", ")}) as result`,
          names.map((key) => parameters[key]),
        ));
      } catch (error) {
        // As the API answers: the code of PostgreSQL and its message.
        const failure = error as { code?: string; message?: string };
        throw rpcFailure(failure.code ?? "XX000", failure.message ?? String(error));
      }
    },
    async admin(sql, values = []) {
      await db.exec("reset role");
      try {
        return await query(sql, values);
      } finally {
        await db.exec("set role anon");
      }
    },
    async reapply(file) {
      await db.exec("reset role");
      try {
        await apply(file);
      } finally {
        await db.exec("set role anon");
      }
    },
    close: () => db.close(),
  };
}
