// Lists the images of the public Drive folder of the default illustrations of trainers (questionnaire 65), its
// sub-folders included, and writes their identifiers to src/data/driveIllustrations.json. The images are not
// downloaded: the site shows them from Drive (decision of 26/12/2026). The names of the files are not kept.
//
//   node scripts/import-drive-illustrations.mjs
import { writeFileSync } from "node:fs";

const ROOT = "182WVURw29FtjbdCTMUzfSf0gqcqENZ4H";
const OUT = new URL("../src/data/driveIllustrations.json", import.meta.url);
const AGENT = "pokedex-import/1.0 (script personnel, lecture ponctuelle)";
const ID = /^[A-Za-z0-9_-]{10,80}$/;

/** The items that the page of a folder lists, from the data it embeds: [id, parents, name, mime type, …]. */
async function itemsOf(folder) {
  const response = await fetch(`https://drive.google.com/drive/folders/${folder}`, { headers: { "User-Agent": AGENT } });
  if (!response.ok) throw new Error(`Dossier ${folder} illisible : ${response.status}`);
  const html = await response.text();
  const found = html.match(/window\['_DRIVE_ivd'\]\s*=\s*'((?:[^'\\]|\\.)*)'/);
  if (!found) throw new Error(`Dossier ${folder} : liste introuvable dans la page.`);
  const text = found[1]
    .replace(/\\x([0-9a-fA-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\\//g, "/")
    // Escapes of JavaScript that JSON does not know, such as « \= ».
    .replace(/\\([^"\\/bfnrtu])/g, "$1");
  const data = JSON.parse(text);
  return (Array.isArray(data?.[0]) ? data[0] : []).filter((item) => Array.isArray(item) && typeof item[0] === "string");
}

const images = [];
const seen = new Set();
const folders = [ROOT];
while (folders.length) {
  const folder = folders.shift();
  if (seen.has(folder)) continue;
  seen.add(folder);
  for (const [id, , , mime] of await itemsOf(folder)) {
    if (!ID.test(id)) continue;
    if (mime === "application/vnd.google-apps.folder") folders.push(id);
    else if (typeof mime === "string" && mime.startsWith("image/") && !images.includes(id)) images.push(id);
  }
}
writeFileSync(OUT, `${JSON.stringify(images, null, 2)}\n`);
console.log(`${images.length} images dans ${seen.size} dossier(s) → src/data/driveIllustrations.json`);
