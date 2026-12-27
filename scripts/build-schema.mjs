// Writes supabase/schema.sql anew from the migrations of supabase/migrations, in order: the whole database, to
// install a new project of Supabase in one go (DOCUMENT_CODAGE.md, annexe M.3). To run after each new migration.
// `npm run test:db` checks that the file is up to date, and that it installs on an empty database.
//
//   npm run schema:sql
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const MIGRATIONS = fileURLToPath(new URL("../supabase/migrations/", import.meta.url));
const SCHEMA = fileURLToPath(new URL("../supabase/schema.sql", import.meta.url));

/** The migration files, in the order they are applied. */
export function migrationFiles() {
  return readdirSync(MIGRATIONS).filter((name) => /^\d{4}_.+\.sql$/.test(name)).sort();
}

/** The text of supabase/schema.sql: every migration, one after the other. */
export function buildSchema() {
  const files = migrationFiles();
  const parts = files.map((file) => {
    const text = readFileSync(MIGRATIONS + file, "utf8").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").trimEnd();
    return `-- ${"=".repeat(105)}\n-- ${file}\n-- ${"=".repeat(105)}\n\n${text}\n`;
  });
  const header = [
    "-- La base complète du site, pour installer un projet Supabase neuf en une fois : à coller dans l'éditeur SQL d'un",
    "-- projet vide. Une base qui existe déjà reçoit plutôt les migrations de supabase/migrations, une par une.",
    "--",
    `-- Fichier écrit par \`npm run schema:sql\`, à partir des migrations ${files[0].slice(0, 4)} à ${files.at(-1).slice(0, 4)} : ne pas le modifier à la main.`,
    "",
  ].join("\n");
  return `${header}\n${parts.join("\n")}`;
}

if (process.argv[1]?.endsWith("build-schema.mjs")) {
  writeFileSync(SCHEMA, buildSchema());
  console.log(`supabase/schema.sql écrit (${migrationFiles().length} migrations).`);
}
