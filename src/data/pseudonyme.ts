/**
 * The rules of a pseudonym, the same as the database applies (supabase/migrations/0006, `clean_pseudonyme` and
 * `pseudonyme_key`): any visible text of 2 to 30 characters, and two pseudonyms that only differ by capitals,
 * accents or spaces are the same one. The local adapter uses them; the database stays the judge for its accounts.
 */

/** Spaces of every kind: each run of them is kept as one ordinary space. */
const SPACES = /[ \u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]+/g;
/** Control characters, soft hyphen, direction marks, zero-width spaces, blanks of Korean and Braille: nothing to see. */
const INVISIBLE = /[\u0000-\u001F\u007F-\u009F\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B\u200C\u200E\u200F\u2028-\u202E\u2060-\u206F\u2800\u3164\uFEFF\uFFA0\uFFF9-\uFFFB]/;
/** Accents once split from their letter, and what emoji are built with (joiner, variation selectors, tags). */
const IGNORED = /[\u0300-\u036F\u200D\uFE00-\uFE0F\u{E0000}-\u{E0FFF}]/gu;

function collapse(value: string): string {
  return value.replace(SPACES, " ").replace(/^ | $/g, "");
}

/**
 * What makes a pseudonym unique: « Élodie », « elodie » and « ELODIE  » have the same key. The spaces are counted
 * once what cannot be seen is left out: two spaces around an invisible joiner are one space.
 */
export function pseudonymeKey(value: string): string {
  // Lower case one character at a time, as the database does: taken as a whole, a Greek word would end with
  // another sigma (« ΣΑΣ » → « σας »), and would no longer have the key that the database gives it.
  return [...collapse(value.normalize("NFD").replace(IGNORED, ""))].map((character) => character.toLowerCase()).join("");
}

/** The pseudonym as it is kept: without spaces around it nor doubled; an error when it breaks a rule. */
export function cleanPseudonyme(value: string): string {
  const clean = collapse(value);
  if (INVISIBLE.test(clean)) throw new Error("Le pseudonyme contient un caractère invisible.");
  // Counted in characters, not in UTF-16 units: an emoji is one.
  if ([...pseudonymeKey(clean)].length < 2 || [...clean].length > 30) {
    throw new Error("Le pseudonyme doit contenir de 2 à 30 caractères.");
  }
  return clean;
}
