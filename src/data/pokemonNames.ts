import romajiData from "./romaji.json";
import { parseSourceId } from "./pokemonData";
import type { PokemonEntry } from "../types/pokemon";

/**
 * The search of a Pokémon by its name in every language (decision of 27/12/2026): the Pokédex and the choice of the
 * first Pokémon. In Japanese, the registered name (« Fushigisou ») and the transcription of the kanas as the list of
 * the Pokémon of Poképédia gives it (« Fushigisō ») both find it.
 *
 * The search forgives mistakes (request of 28/12/2026). Hyphens, spaces, apostrophes, dots and other signs do not
 * count, nor accents and capitals. From four letters or digits typed, it also finds the near names:
 * - those that are heard the same in their language, or that start with the same sounds: « Drakos » finds Drackhaus
 *   (French, English, German, and Japanese in Latin letters: see `SOUNDS`);
 * - those one key away, two from seven letters: a letter added, missing, replaced, or two neighbours swapped;
 * - from six letters, those whose start is one key away, two from nine letters. A number has no near name.
 *
 * The names found are sorted by how they hold the search: the name itself, then those that start with it, those that
 * hold it elsewhere, and last the near ones, the surest first. At equal closeness, the names in the language of the
 * site come first, then the English ones, then those of the other languages together.
 */

/**
 * The transcriptions of the kanas in Latin letters (list of the Pokémon in the order of the national Pokédex, on
 * Poképédia, read on 27/12/2026), by national number: only those the registered name does not already give.
 */
const ROMAJI = romajiData as Record<string, string>;

/**
 * Lower case, ligatures spelled out, then neither accents nor macrons. `spell` first rewrites the letters whose
 * accent is heard in a language: the French « ç », the German « ä ».
 */
function fold(text: string, spell?: (lower: string) => string): string {
  const lower = text.normalize("NFC").toLocaleLowerCase("fr").replace(/œ/g, "oe").replace(/æ/g, "ae").replace(/ß/g, "ss");
  return (spell ? spell(lower) : lower).normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

/** Without accents, macrons nor capitals: « evoli » finds Évoli, « fushigiso » Fushigisō, « noeunoeuf » Nœunœuf. */
export function searchKey(text: string): string {
  return fold(text);
}

/** What separates the words of a name: all but letters, digits, and the marks that some scripts write beside them. */
const SIGNS = /[^\p{L}\p{N}\p{M}]+/u;

/** The letters and digits alone: « porygon z » finds Porygon-Z, « m mime » M. Mime. */
export function looseKey(text: string): string {
  return fold(text).split(SIGNS).join("");
}

/** The languages whose usual misspellings are known. */
type Rule = "fr" | "en" | "de" | "ja";

/** Doubled letters are heard once: « Ratata ». */
const single = (word: string) => word.replace(/(.)\1+/g, "$1");

/**
 * A French word as it is heard, roughly: « Drackhaus » and « Drakos » both give « drako ». The capital letters stand
 * for a sound written with several letters. `ended`: the word is whole, so the letters that end it are silent; a
 * search still being typed may stop in the middle of a word.
 */
function frenchSound(word: string, ended: boolean): string {
  let sound = word
    .replace(/oeu/g, "eu")
    .replace(/eau|au/g, "o")
    .replace(/ph/g, "f")
    .replace(/tch|sch|ch|sh/g, "C")
    // Elsewhere the h is silent.
    .replace(/h/g, "")
    .replace(/qu?/g, "k")
    .replace(/c(?=[eiy])/g, "s")
    .replace(/c/g, "k")
    .replace(/gu(?=[eiy])/g, "G")
    .replace(/g(?=[eiy])/g, "j")
    .replace(/G/g, "g")
    .replace(/y/g, "i")
    .replace(/m(?=[bp])/g, "n")
    // « an », « en », « am » and « em » before a consonant or at the end; « ain » is another sound, left as it is.
    .replace(/[ae]n(?![aeioun])/g, "an")
    .replace(/[ae]i/g, "e")
    .replace(/z/g, "s");
  // The letters that are silent at the end of a word, as long as something is left of it.
  while (ended && sound.length > 2 && /[sxtde]$/.test(sound)) sound = sound.slice(0, -1);
  return single(sound.replace(/x/g, "ks"));
}

/** An English word as it is heard, roughly: « Eevee » and « Ivi ». */
function englishSound(word: string): string {
  return single(word.replace(/ph/g, "f").replace(/ck/g, "k").replace(/ee|ea/g, "i"));
}

/** A Japanese word in Latin letters, whichever way it was transcribed: « Fushigisou », « Husigiso ». */
function romajiSound(word: string): string {
  return single(word.replace(/ou/g, "o").replace(/tsu/g, "tu").replace(/shi/g, "si").replace(/chi/g, "ti")
    .replace(/fu/g, "hu").replace(/ji/g, "zi"));
}

const SOUNDS: Record<Rule, { spell?: (lower: string) => string; word: (word: string, ended: boolean) => string }> = {
  fr: { spell: (lower) => lower.replace(/ç/g, "s"), word: frenchSound },
  en: { word: englishSound },
  // German letters are also written with two: « Maehikel » for Mähikel, « ss » for « ß ».
  de: { spell: (lower) => lower.replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue"), word: (word) => word },
  ja: { word: romajiSound },
};

/** The words of a text as its language hears them; `ended`: each word is whole. */
function soundWords(text: string, rule: Rule, ended: boolean): string[] {
  const { spell, word } = SOUNDS[rule];
  return fold(text, spell).split(SIGNS).filter(Boolean).map((part) => word(part, ended));
}

/** A sound shorter than this would be that of too many names; and of too many starts of names. */
const SOUND_LENGTH = 3;
const SOUND_START_LENGTH = 4;

/** From this many letters or digits typed, the near names are looked for too. */
const NEAR_LENGTH = 4;

/** Up to this many letters, one wrong key is forgiven in a whole name; beyond, two. */
const ONE_TYPO_LENGTH = 6;

/**
 * A wrong key at the start of a longer name is forgiven from this many letters, and two beyond the second length.
 * With fewer letters, too many names start nearly the same: measured on the whole Pokédex, « char » brought 112
 * names that only start with « cha… », « car… » or « har… », and five letters still brought twenty to forty.
 */
const START_TYPO_LENGTH = 6;
const START_ONE_TYPO_LENGTH = 8;

/**
 * The first words of a name are compared with the search as a whole name is, when they have this many letters:
 * « Evloi » finds « Évoli de jour », but « meta » does not bring every « Méga-… », nor « tape » the four « Tapu ».
 */
const HEAD_LENGTH = 5;

/**
 * How close a name is to the search, then in which language: 0 to 2 for the name itself (in the language of the site,
 * in English, in another language), 3 to 5 for a name that starts with it, 6 to 8 for one that holds it, and from
 * `NEAR` on for the near names.
 */
export type NameRank = number;

const LANGUAGES = 3;
/**
 * The name itself, one that starts with the search, one that holds it; then the near names, the surest first:
 * - a name heard the same or one key away;
 * - one whose first words are (« Myaousse » for « Miaouss mâle »), or whose start is heard the same;
 * - a name two keys away;
 * - one whose start is a few keys away;
 * - one of which a later word is near the search, or starts nearly the same (« Méga-Dracaufeu » for « Dracofeu »).
 */
const [EXACT, START, INSIDE, NEAR_WHOLE, NEAR_HEAD, FAR_WHOLE, NEAR_START, NEAR_WORD] = [0, 1, 2, 3, 4, 5, 6, 7];

/** The first rank of the names that only come near the search. */
const NEAR = NEAR_WHOLE * LANGUAGES;

/** Whether the name holds the search as typed, signs, accents and capitals apart: not only a name that comes near. */
export function isLiteral(rank: NameRank | null): boolean {
  return rank !== null && rank < NEAR;
}

/** A name of a Pokémon, ready for the search. */
interface SearchedName {
  name: string;
  /** 0 in the language of the site, 1 in English, 2 in another language. */
  language: 0 | 1 | 2;
  /** Its `searchKey`: what a search made of signs only is looked for in. */
  plain: string;
  /** Its words: their letters and digits. */
  words: string[];
  /** The same in one piece; then what is left of it from each later word. */
  starts: string[];
  /**
   * The language whose misspellings are known, if any. Then its words as that language hears them, and its starts
   * as it writes their sounds (the letters that end a word are silent, but a search may stop before the end): both
   * worked out at the first search that needs them.
   */
  rule?: Rule;
  heard?: string[];
  sounds?: string[];
}

/** What is left of a name from each of its words on. */
const startsOf = (words: string[]) => (words.length ? words.map((_, index) => words.slice(index).join("")) : [""]);

function searchedName(name: string, language: 0 | 1 | 2, rule?: Rule): SearchedName {
  const plain = fold(name);
  const words = plain.split(SIGNS).filter(Boolean);
  return { name, language, plain, words, starts: startsOf(words), rule };
}

/** The words of a name as its language hears them, and its starts as that language writes their sounds. */
function soundsOf(name: SearchedName, rule: Rule): { heard: string[]; sounds: string[] } {
  if (!name.heard || !name.sounds) {
    name.heard = soundWords(name.name, rule, true);
    name.sounds = startsOf(soundWords(name.name, rule, false));
  }
  return { heard: name.heard, sounds: name.sounds };
}

/** A search, prepared once for all the names it is compared with. */
export interface NameSearch {
  /** Its `searchKey`. */
  plain: string;
  /** Its letters and digits. */
  loose: string;
  /** How many wrong keys are forgiven in a whole name: none for a search too short, or made of digits only (a number). */
  typos: number;
  /** The same at the start of a longer name. */
  startTypos: number;
  /** The search as each language hears it when it is a whole name, and as it writes its sounds: when long enough. */
  heard: Partial<Record<Rule, string>>;
  sounds: Partial<Record<Rule, string>>;
}

/** The search typed in a field; null when nothing is typed. */
export function nameSearch(query: string): NameSearch | null {
  const typed = query.trim();
  const plain = fold(typed);
  if (!plain) return null;
  const loose = plain.split(SIGNS).join("");
  const near = loose.length >= NEAR_LENGTH && !/^\p{N}+$/u.test(loose);
  const heard: NameSearch["heard"] = {};
  const sounds: NameSearch["sounds"] = {};
  if (near) {
    for (const rule of Object.keys(SOUNDS) as Rule[]) {
      const whole = soundWords(typed, rule, true).join("");
      if (whole.length >= SOUND_LENGTH) heard[rule] = whole;
      const start = soundWords(typed, rule, false).join("");
      if (start.length >= SOUND_START_LENGTH) sounds[rule] = start;
    }
  }
  return {
    plain,
    loose,
    typos: !near ? 0 : loose.length <= ONE_TYPO_LENGTH ? 1 : 2,
    startTypos: !near || loose.length < START_TYPO_LENGTH ? 0 : loose.length <= START_ONE_TYPO_LENGTH ? 1 : 2,
    heard,
    sounds,
  };
}

/** Whether a text, such as the name of a habitat, holds the search as typed: signs, accents and capitals apart. */
export function holdsSearch(text: string, search: NameSearch): boolean {
  return search.loose ? looseKey(text).includes(search.loose) : fold(text).includes(search.plain);
}

/**
 * How many keys away the search is from each start of a name, by the length of that start: a letter added, missing,
 * replaced, or two neighbours swapped, count for one each. Only the starts that may be within `limit` keys are
 * counted, so the list stops `limit` letters after the length of the search; null when none is within the limit.
 */
function typos(search: string, name: string, limit: number): number[] | null {
  // A start much longer than the search cannot be near it; nor can a name much shorter.
  const width = Math.min(name.length, search.length + limit);
  if (width < search.length - limit) return null;
  let before: number[] = [];
  let last = Array.from({ length: width + 1 }, (_, column) => column);
  for (let row = 1; row <= search.length; row += 1) {
    const current = [row];
    let least = row;
    for (let column = 1; column <= width; column += 1) {
      const same = search[row - 1] === name[column - 1];
      let cost = Math.min(last[column] + 1, current[column - 1] + 1, last[column - 1] + (same ? 0 : 1));
      if (row > 1 && column > 1 && search[row - 1] === name[column - 2] && search[row - 2] === name[column - 1]) {
        cost = Math.min(cost, before[column - 2] + 1);
      }
      current.push(cost);
      if (cost < least) least = cost;
    }
    if (least > limit) return null;
    before = last;
    last = current;
  }
  return last;
}

/** How the name holds the search as typed, or null. */
function literalTier(name: SearchedName, search: NameSearch): number | null {
  if (!search.loose) return name.plain.includes(search.plain) ? INSIDE : null;
  const [whole] = name.starts;
  if (whole === search.loose) return EXACT;
  if (whole.startsWith(search.loose)) return START;
  return whole.includes(search.loose) ? INSIDE : null;
}

/** How the name comes near the search: heard the same in its language, or a few keys away. Null when it does not. */
function nearTier(name: SearchedName, search: NameSearch): number | null {
  let tier: number | null = null;
  const keep = (found: number) => {
    if (tier === null || found < tier) tier = found;
  };

  if (name.rule && (search.heard[name.rule] || search.sounds[name.rule])) {
    const { heard, sounds: [whole, ...later] } = soundsOf(name, name.rule);
    // Words of the name that are heard as the search is: all of them, the first ones, or later ones.
    const same = search.heard[name.rule];
    for (let first = 0; same && first < heard.length; first += 1) {
      let run = "";
      for (let last = first; last < heard.length && run.length < same.length; last += 1) {
        run += heard[last];
        if (run === same) keep(first > 0 ? NEAR_WORD : last === heard.length - 1 ? NEAR_WHOLE : NEAR_HEAD);
      }
    }
    // The search may stop in the middle of a word: its sounds start the name, or one of its later words.
    const sound = search.sounds[name.rule];
    if (sound && whole.startsWith(sound)) keep(NEAR_HEAD);
    else if (sound && later.some((start) => start.startsWith(sound))) keep(NEAR_WORD);
  }
  if (tier === NEAR_WHOLE) return tier;

  const [whole, ...later] = name.starts;
  const row = typos(search.loose, whole, search.typos);
  if (row) {
    const all = row.length > whole.length ? row[whole.length] : search.typos + 1;
    if (all <= 1) return NEAR_WHOLE;
    if (all <= search.typos) keep(FAR_WHOLE);
    // Its first words, when long enough, are compared as a whole name is.
    let end = 0;
    for (const word of name.words.slice(0, -1)) {
      end += word.length;
      if (end >= row.length) break;
      if (end >= HEAD_LENGTH && row[end] <= search.typos) keep(row[end] <= 1 ? NEAR_HEAD : NEAR_START);
    }
    if (search.startTypos && Math.min(...row) <= search.startTypos) keep(NEAR_START);
  }
  if (tier !== null || !search.startTypos) return tier;
  const nearStart = (start: string) => Math.min(...(typos(search.loose, start, search.startTypos) ?? [search.startTypos + 1])) <= search.startTypos;
  return later.some(nearStart) ? NEAR_WORD : null;
}

/** The best rank of the search among names. The near names are only looked for when none holds it as typed. */
function rankAmong(names: readonly SearchedName[], search: NameSearch): NameRank | null {
  let best: NameRank | null = null;
  for (const tierOf of [literalTier, nearTier]) {
    for (const name of names) {
      const tier = tierOf(name, search);
      if (tier === null) continue;
      const rank = tier * LANGUAGES + name.language;
      if (best === null || rank < best) best = rank;
    }
    if (best !== null || !search.typos) break;
  }
  return best;
}

/**
 * Whether a Pokémon of the workbook is its official species, whose names it bears in the other languages: « Miaouss
 * mâle » is Miaouss; Axolimbo, which bears the number of Maraiste, is not.
 */
function isItsSpecies(pokemon: PokemonEntry): boolean {
  const official = pokemon.species?.officialName;
  if (!official) return false;
  return pokemon.category === "official" || pokemon.nameFr === official || pokemon.nameFr.startsWith(`${official} `);
}

const NAMES = new WeakMap<PokemonEntry, SearchedName[]>();

/** The names of a Pokémon, ready for the search: French, English, then the other languages. */
function searchedNames(pokemon: PokemonEntry): SearchedName[] {
  const known = NAMES.get(pokemon);
  if (known) return known;
  const species = isItsSpecies(pokemon) ? pokemon.species : undefined;
  const names = species?.names;
  const national = parseSourceId(pokemon.sourceId)?.national;
  const listed: Array<[string | null | undefined, 0 | 1 | 2, Rule?]> = [
    [pokemon.nameFr, 0, "fr"],
    [species?.officialName, 0, "fr"],
    [pokemon.nameEn, 1, "en"],
    [species?.officialNameEn, 1, "en"],
  ];
  if (names) {
    listed.push(
      [names.de, 2, "de"], [names.ja, 2], [names.jaRomaji, 2, "ja"],
      [national !== undefined ? ROMAJI[String(national)] : null, 2, "ja"],
      [names.ko, 2], [names.it, 2], [names.es, 2], [names.pt, 2], [names.zhYue, 2],
      ...(names.zhCmn ?? "").split("/").map((name): [string, 2] => [name, 2]),
    );
  }
  const found: SearchedName[] = [];
  // A name written the same in a language listed before (the Italian « Pikachu ») would be found no better.
  const seen = new Set<string>();
  for (const [name, language, rule] of listed) {
    const text = name?.trim();
    if (!text) continue;
    const searched = searchedName(text, language, rule);
    if (!searched.plain || seen.has(searched.plain)) continue;
    seen.add(searched.plain);
    found.push(searched);
  }
  NAMES.set(pokemon, found);
  return found;
}

/** How one of the names of the Pokémon holds the search, or comes near it; null when none does. */
export function nameRank(pokemon: PokemonEntry, search: NameSearch): NameRank | null {
  return rankAmong(searchedNames(pokemon), search);
}

const TEXTS = new Map<string, SearchedName>();

/** The same for a name in the language of the site that is not that of a Pokémon of the Pokédex. */
export function textRank(text: string, search: NameSearch): NameRank | null {
  let name = TEXTS.get(text);
  if (!name) {
    name = searchedName(text.trim(), 0, "fr");
    TEXTS.set(text, name);
  }
  return name.plain ? rankAmong([name], search) : null;
}

/** The best of several ranks; null when none found the Pokémon. */
export function bestRank(ranks: ReadonlyArray<NameRank | null>): NameRank | null {
  return ranks.reduce<NameRank | null>((best, rank) => (rank !== null && (best === null || rank < best) ? rank : best), null);
}

/** The items found, the best ranked first, each rank in the order of the list. */
export function byRank<T>(items: readonly T[], rank: (item: T) => NameRank | null): T[] {
  const ranked = items.flatMap((item, index) => {
    const found = rank(item);
    return found === null ? [] : [{ item, found, index }];
  });
  return ranked.sort((a, b) => a.found - b.found || a.index - b.index).map(({ item }) => item);
}
