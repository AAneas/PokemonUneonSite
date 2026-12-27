import type { Suggestion } from "../types";
import { fold } from "./identity";

/*
 * The proposals that look like the one being written (questionnaire 130): shown under the field, against duplicates.
 * Words of three letters or more, without the common ones, compared as sets.
 */

const COMMON = new Set([
  "les", "des", "une", "est", "pas", "pour", "que", "qui", "dans", "sur", "avec", "par", "plus", "mais", "son", "ses", "sont", "aux",
  "cette", "ces", "ont", "comme", "tout", "tous", "faire", "fait", "peut", "quand", "elle", "ils", "nous", "vous", "leur", "leurs",
  "etre", "avoir", "bien", "aussi", "alors", "donc", "car", "sans", "sous", "entre", "meme", "tres", "trop", "peu", "encore", "deja",
  "quoi", "dont", "ainsi", "faut", "serait", "pourrait", "pouvoir", "mettre", "ajouter", "possible", "chose", "the", "and",
]);

export function wordsOf(text: string): Set<string> {
  const words = fold(text).split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length >= 3 && !COMMON.has(word))
    // A plural and its singular are the same word here.
    .map((word) => (word.length > 4 && /[sx]$/.test(word) ? word.slice(0, -1) : word));
  return new Set(words);
}

/** How alike two sets of words are, from 0 to 1. */
function likeness(a: Set<string>, b: Set<string>): { score: number; shared: number } {
  if (!a.size || !b.size) return { score: 0, shared: 0 };
  let shared = 0;
  a.forEach((word) => { if (b.has(word)) shared += 1; });
  return { score: shared / Math.sqrt(a.size * b.size), shared };
}

/** The proposals most like `text`, the closest first: two words in common at least. */
export function similarSuggestions(text: string, suggestions: readonly Suggestion[], limit = 3): Suggestion[] {
  const words = wordsOf(text);
  if (words.size < 2) return [];
  return suggestions
    .map((suggestion) => ({ suggestion, ...likeness(words, wordsOf(suggestion.text)) }))
    .filter((item) => item.shared >= 2 && item.score >= 0.3)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((item) => item.suggestion);
}
