/*
 * PROVISOIRE (demande de l'utilisateur du 27/12/2026), à retirer quand il dira que le Pokédex fonctionne : lancer un
 * combat d'essai fait voir dans le Pokédex les Pokémon de l'équipe de gauche « possédés précédemment » (s'ils ne le sont
 * pas actuellement) et ceux de droite « vus ». Gardé dans ce navigateur seulement : la base n'en sait rien, et rien
 * n'est rapporté (ni PtdR, ni palier). Pour retirer : ce fichier, son appel dans CombatScreen.tsx et dans
 * PokedexScreen.tsx (« trialMarks »).
 */

const KEY = "uneon.combat-trial-pokedex";

export interface TrialMarks {
  owned: ReadonlySet<string>;
  seen: ReadonlySet<string>;
}

export function readTrialMarks(): TrialMarks {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? "null") as { owned?: unknown; seen?: unknown } | null;
    const list = (value: unknown) => new Set(Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []);
    return { owned: list(stored?.owned), seen: list(stored?.seen) };
  } catch {
    return { owned: new Set(), seen: new Set() };
  }
}

export function addTrialMarks(owned: readonly string[], seen: readonly string[]): void {
  const marks = readTrialMarks();
  try {
    localStorage.setItem(KEY, JSON.stringify({ owned: [...new Set([...marks.owned, ...owned])], seen: [...new Set([...marks.seen, ...seen])] }));
  } catch {
    // A browser that keeps nothing: the test fight marks nothing.
  }
}
