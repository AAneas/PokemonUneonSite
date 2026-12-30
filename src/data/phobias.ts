/**
 * The phobias a user can tick (DOCUMENT_CODAGE.md, §13 and annexe L): the artworks of the Pokémon tagged with one
 * of them are blurred for that user, until a click clears them. Same keys as in src/data/phobias.json, which says
 * which Pokémon each one applies to (checked by phobias.test.ts).
 */
export const PHOBIA_CATEGORIES: ReadonlyArray<{ key: string; label: string }> = [
  { key: "araignees", label: "Araignées et scorpions" },
  { key: "insectes", label: "Insectes et bestioles" },
  { key: "vers", label: "Vers, larves, chenilles, mille-pattes" },
  { key: "serpents", label: "Serpents et anguilles" },
  { key: "clowns", label: "Clowns et mimes" },
  { key: "faucheuse", label: "Faucheuse, mort, tombes, âmes" },
  { key: "squelettes", label: "Squelettes, os, crânes" },
  { key: "poupees", label: "Poupées, marionnettes, masques" },
  { key: "fantomes", label: "Fantômes" },
  { key: "yeux", label: "Yeux isolés ou multiples" },
  { key: "trypophobie", label: "Trous et alvéoles groupés" },
  { key: "visqueux", label: "Visqueux, gluants, informes" },
  { key: "tentacules", label: "Tentacules, poulpes, méduses" },
  { key: "requins", label: "Requins et poissons à crocs" },
  { key: "rongeurs", label: "Rongeurs" },
  { key: "chauvessouris", label: "Chauves-souris" },
  { key: "renards", label: "Renards" },
  { key: "sang", label: "Sang, vampires" },
  { key: "aiguilles", label: "Aiguilles, dards, piquants" },
  { key: "oiseaux", label: "Oiseaux" },
  { key: "chiens", label: "Chiens et loups" },
];

/** What the database puts before a fear a member wrote down themselves. */
const WRITTEN_DOWN = /^Autre : /;

/**
 * The phobias of a table as its game masters read them: those of the list by their name and those written down by the
 * members among them, all in alphabetical order (demand of 30/12/2026), each one once.
 */
export function tablePhobiaLabels(phobias: readonly string[]): string[] {
  const labels = new Map<string, string>();
  for (const phobia of phobias) {
    const label = PHOBIA_CATEGORIES.find((category) => category.key === phobia)?.label ?? phobia.replace(WRITTEN_DOWN, "").trim();
    // As a line of the list, which starts with a capital letter.
    const shown = label.charAt(0).toLocaleUpperCase("fr") + label.slice(1);
    const key = shown.toLocaleLowerCase("fr");
    if (shown && !labels.has(key)) labels.set(key, shown);
  }
  return [...labels.values()].sort((a, b) => a.localeCompare(b, "fr", { sensitivity: "base" }));
}
