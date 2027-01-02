/**
 * A name before which « de » and « que » lose their e. It starts with a vowel, with a y before a consonant (« d'Yveltal », but « de Yanma »)
 * or with a mute h (« d'Hugo », but « de Hariyama » and « de Ho-Oh »). « de Uneon » and « de Hisui » are the names of their regions.
 */
const ELIDED = /^(?!(?:uneon|hisui)\b)(?:[aeiouâàäéèêëîïôöûüœæ]|y(?![aeiouâàäéèêëîïôöûü])|h(?![aâ]|eatran|éros|o-oh|otte|urle))/i;
/** « d'Iris », « de Zoé » : a name after « de ». */
export const ofName = (name: string): string => (ELIDED.test(name) ? `d'${name}` : `de ${name}`);
/** « qu'Iris », « que Zoé » : a name after « que ». */
export const thatName = (name: string): string => (ELIDED.test(name) ? `qu'${name}` : `que ${name}`);
/** « Iris », « Iris et Noé », « Iris, Noé et Zoé ». */
export const listed = (names: readonly string[]): string => (names.length > 1 ? `${names.slice(0, -1).join(", ")} et ${names[names.length - 1]}` : names[0] ?? "");
/** « d'Iris et de Noé » : names after « de ». */
export const ofNames = (names: readonly string[]): string => listed(names.map(ofName));
