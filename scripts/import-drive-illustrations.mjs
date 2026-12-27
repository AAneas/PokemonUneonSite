// Lists the images of the public Drive folder of the default illustrations of trainers (questionnaire 65), its
// sub-folders included, and writes their identifiers to src/data/driveIllustrations.json, each with the group of its
// folder: « garçons » → "garcon", « filles » → "fille", the root (duos, trios, groups) → "groupe". The images are not
// downloaded: the site shows them from Drive (decision of 26/12/2026). The names of the files are not kept.
//
// The embedded view of a folder lists all its files; the page of the folder only listed the first 50 (fixed on
// 26/12/2026: 337 images instead of 122).
//
//   node scripts/import-drive-illustrations.mjs
import { writeFileSync } from "node:fs";

const ROOT = "182WVURw29FtjbdCTMUzfSf0gqcqENZ4H";
const OUT = new URL("../src/data/driveIllustrations.json", import.meta.url);
const AGENT = "pokedex-import/1.0 (script personnel, lecture ponctuelle)";
const ID = /^[A-Za-z0-9_-]{10,80}$/;
/** The group of the images of a folder, by its name; the root and any other folder: "groupe". */
const GROUPS = { "garçons": "garcon", "garcons": "garcon", "filles": "fille" };

/** The files and the sub-folders that the embedded view of a folder lists. */
async function entriesOf(folder) {
  const response = await fetch(`https://drive.google.com/embeddedfolderview?id=${folder}`, { headers: { "User-Agent": AGENT } });
  if (!response.ok) throw new Error(`Dossier ${folder} illisible : ${response.status}`);
  const html = await response.text();
  const folders = [];
  const files = [];
  for (const entry of html.split('class="flip-entry"').slice(1)) {
    const title = entry.match(/flip-entry-title">([^<]*)</)?.[1] ?? "";
    const sub = entry.match(/drive\/folders\/([A-Za-z0-9_-]{10,80})/)?.[1];
    const file = entry.match(/file\/d\/([A-Za-z0-9_-]{10,80})/)?.[1];
    if (sub && ID.test(sub)) folders.push({ id: sub, name: title.trim().toLocaleLowerCase("fr") });
    else if (file && ID.test(file) && /\.(png|jpe?g|gif|webp)$/i.test(title)) files.push(file);
  }
  return { folders, files };
}

const images = [];
const seen = new Set();
const queue = [{ id: ROOT, group: "groupe" }];
while (queue.length) {
  const { id: folder, group } = queue.shift();
  if (seen.has(folder)) continue;
  seen.add(folder);
  const { folders, files } = await entriesOf(folder);
  for (const sub of folders) queue.push({ id: sub.id, group: GROUPS[sub.name] ?? group });
  for (const id of files) if (!images.some((image) => image.id === id)) images.push({ id, group });
  await new Promise((resolve) => setTimeout(resolve, 800));
}
writeFileSync(OUT, `${JSON.stringify(images, null, 1)}\n`);
const count = (group) => images.filter((image) => image.group === group).length;
console.log(`${images.length} images dans ${seen.size} dossier(s) (${count("garcon")} garçons, ${count("fille")} filles, ${count("groupe")} groupes) → src/data/driveIllustrations.json`);
