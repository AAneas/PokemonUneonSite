// Vérifie les budgets de poids du site (DOCUMENT_CODAGE.md, annexe M.5) sur le résultat de `vite build`.
// Usage : npm run build && npm run budget. Échoue (code 1) si un budget est dépassé.
import { readdirSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const dist = new URL("../dist/", import.meta.url);
const assets = new URL("assets/", dist);
const KB = 1024;

/** Poids compressé (gzip), comme le reçoit le navigateur. */
const gzipped = (file) => gzipSync(readFileSync(new URL(file, assets))).length;
const files = readdirSync(assets);
const find = (prefix) => files.filter((file) => file.startsWith(prefix) && file.endsWith(".js"));

/**
 * Un fichier et ceux qu'il charge d'office avec lui (imports statiques), sauf le fichier d'entrée, déjà là.
 * Les données de l'atelier sont dans un fichier partagé entre le Pokédex et le combat : il compte pour chacun.
 */
function withImports(file, seen = new Set()) {
  if (seen.has(file)) return seen;
  seen.add(file);
  const source = readFileSync(new URL(file, assets), "utf8");
  for (const [, name] of source.matchAll(/(?:from|import)\s*"\.\/([^"]+\.js)"/g)) {
    if (!name.startsWith("index-")) withImports(name, seen);
  }
  return seen;
}

const budgets = [
  { label: "JavaScript de la page de connexion et de « Mes tables »", prefix: "index-", max: 200 * KB },
  { label: "Pokédex (code et données de l'atelier)", prefix: "PokedexScreen-", max: 1024 * KB },
  { label: "Combat d'essai (code, capacités et données de l'atelier)", prefix: "CombatScreen-", max: 1024 * KB },
  { label: "Personnages (création, fiches, capacités et données de l'atelier)", prefix: "CharactersScreen-", max: 1024 * KB },
];

let failed = false;
for (const { label, prefix, max } of budgets) {
  const matches = find(prefix);
  if (!matches.length) {
    console.error(`✗ ${label} : aucun fichier ${prefix}*.js dans dist/assets.`);
    failed = true;
    continue;
  }
  for (const file of matches) {
    const size = [...withImports(file)].reduce((total, name) => total + gzipped(name), 0);
    const ok = size <= max;
    failed ||= !ok;
    console.log(`${ok ? "✓" : "✗"} ${label} : ${(size / KB).toFixed(1)} Ko compressés (budget ${(max / KB).toFixed(0)} Ko) — ${file}`);
  }
}

// Les gros fichiers de données ne doivent jamais être chargés d'office par la première page.
const html = readFileSync(new URL("index.html", dist), "utf8");
for (const prefix of ["PokedexScreen-", "CombatScreen-", "CharactersScreen-", "officiels-"]) {
  if (html.includes(`assets/${prefix}`)) {
    console.error(`✗ dist/index.html charge d'office ${prefix}*.js : il doit rester chargé à la demande.`);
    failed = true;
  }
}
// Le fichier d'entrée et ce qu'il charge d'office avec lui.
const entry = find("index-").flatMap((file) => [...withImports(file)]).map((file) => readFileSync(new URL(file, assets), "utf8")).join("\n");
if (/"Bulbizarre"/.test(entry)) {
  console.error("✗ Le Pokédex se retrouve dans le JavaScript de la première page : il doit rester dans son propre fichier.");
  failed = true;
}

if (failed) process.exit(1);
console.log("Budgets respectés.");
