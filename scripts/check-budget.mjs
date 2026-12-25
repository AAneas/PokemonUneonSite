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

const budgets = [
  { label: "JavaScript de la page de connexion et de « Mes tables »", prefix: "index-", max: 200 * KB },
  { label: "Pokédex (code et données de l'atelier)", prefix: "PokedexScreen-", max: 1024 * KB },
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
    const size = gzipped(file);
    const ok = size <= max;
    failed ||= !ok;
    console.log(`${ok ? "✓" : "✗"} ${label} : ${(size / KB).toFixed(1)} Ko compressés (budget ${(max / KB).toFixed(0)} Ko) — ${file}`);
  }
}

// Les gros fichiers de données ne doivent jamais être chargés d'office par la première page.
const html = readFileSync(new URL("index.html", dist), "utf8");
for (const prefix of ["PokedexScreen-", "officiels-"]) {
  if (html.includes(`assets/${prefix}`)) {
    console.error(`✗ dist/index.html charge d'office ${prefix}*.js : il doit rester chargé à la demande.`);
    failed = true;
  }
}
const entry = find("index-").map((file) => readFileSync(new URL(file, assets), "utf8")).join("\n");
if (/"Bulbizarre"/.test(entry)) {
  console.error("✗ Le Pokédex se retrouve dans le JavaScript de la première page : il doit rester dans son propre fichier.");
  failed = true;
}

if (failed) process.exit(1);
console.log("Budgets respectés.");
