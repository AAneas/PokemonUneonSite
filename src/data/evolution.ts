import evolutionNumbers from "./evolutions.json";
import type { PokemonEntry } from "../types/pokemon";

/** The national numbers each species evolves into, in the official games. */
export const EVOLUTIONS = evolutionNumbers as Record<string, number[]>;

/** "Nv16 → Herbizarre ; Pierre Eau → Aquali": each name after an arrow, with what comes before it. */
export function evolutionSteps(evolution: string | null): Array<{ condition: string | null; name: string }> {
  return (evolution ?? "").split(/\s*;\s*/).flatMap((part) => {
    const arrow = part.lastIndexOf("→");
    if (arrow < 0) return [];
    const condition = part.slice(0, arrow).trim().replace(/\s*[,:]$/, "");
    return [{ condition: condition || null, name: part.slice(arrow + 1).trim() }];
  });
}

/** The level a condition of evolution asks for ("Nv16, Pierre Plante" → 16); null when no level makes it evolve. */
export function evolutionLevel(condition: string | null): number | null {
  const found = condition?.match(/\bNv\.?\s*(\d+)/i) ?? condition?.match(/\bniveau\s*(\d+)/i);
  return found ? Number(found[1]) : null;
}

/** A condition of evolution without the level it asks for ("Nv16, Pierre Plante" → "Pierre Plante"); null when nothing is left. */
export function conditionBesidesLevel(condition: string | null): string | null {
  const text = condition ?? "";
  const level = /\bNv\.?\s*\d+/i.test(text) ? /\bNv\.?\s*\d+/i : /\bniveau\s*\d+/i;
  const rest = text.replace(level, "").replace(/\s*,\s*,\s*/g, ", ").replace(/^[\s,;:]+|[\s,;:]+$/g, "");
  return rest || null;
}

/** How an evolution a game master or the site wrote reads in a chain: « Nv20, Pierre Feu ». */
export function writtenCondition(evolution: { level: number | null; condition: string | null }): string | null {
  return [evolution.level !== null ? `Nv${evolution.level}` : null, evolution.condition].filter(Boolean).join(", ") || null;
}

/** A Pokémon a Pokémon may evolve into, how, and from which level (null: not by a level). */
export interface EvolutionStage {
  entry: PokemonEntry;
  condition: string | null;
  level: number | null;
}

/** A Pokémon of the workbook: its national number, its letters, and where it stands among the Pokémon Uneon added. */
export interface WorkbookForm {
  national: number;
  letters: string;
  /** 1 for the first evolution Uneon added to the species (« 16+1E », Rouclair), 2 for the next one; 0 otherwise. */
  stage: number;
  /** A pre-evolution Uneon added before the species (« 37-1 », Pixune before Goupix). */
  before: boolean;
}

/**
 * "52m" → 52, m; "S66", of Sinnoh → 66; "16+1E" → 16, E, stage 1; "37-1" → 37, before it. Null for an official
 * Pokémon, a Méga… ("M3"), a fusion ("383+890", "718+006") or a form of Zygarde ("718-5", "718-20").
 */
export function workbookForm(pokemon: PokemonEntry): WorkbookForm | null {
  if (pokemon.category === "official") return null;
  const sinnoh = pokemon.category === "sinnoh" ? "S?" : "";
  const found = new RegExp(`^${sinnoh}(\\d+)([A-Za-z]*)(?:([+-])(\\d)([A-Za-z]*))?$`).exec(pokemon.sourceId.replace("?", "").trim());
  if (!found) return null;
  const [, national, first, sign, step, last] = found;
  if (sign === "-" && step !== "1") return null;
  return { national: Number(national), letters: first + (last ?? ""), stage: sign === "+" ? Number(step) : 0, before: sign === "-" };
}

/**
 * What each Pokémon may evolve into, among the Pokémon of the Pokédex, found once for many. An official Pokémon says
 * it. A Pokémon of the workbook only says how, so its next stages follow the national numbers of the official games,
 * in its own tab (Sinnoh's too): the form with the same letters (« Miaouss mâle » → « Persian mâle », « Kraknoix de
 * Kalos » → « Vibraninf de Kalos »), or else the species itself, or else each of its forms (Abo → Arbok noble, Arbok
 * aventurier). With a condition of evolution, it also evolves into the evolution Uneon added to it (Aéromite →
 * Millusion, « 49+1 »; Roucool → Rouclair, Roucuisson, Rouglacial), and a pre-evolution Uneon added into its species
 * (Pixune, « 37-1 » → Goupix).
 */
export function stagesFinder(pokedex: readonly PokemonEntry[]): (pokemon: PokemonEntry | undefined) => EvolutionStage[] {
  const byId = new Map(pokedex.map((other) => [other.id, other]));
  const officialByName = new Map<string, PokemonEntry>();
  const workbook = new Map<string, Array<{ entry: PokemonEntry; letters: string }>>();
  for (const other of pokedex) {
    if (other.category === "official") {
      if (!officialByName.has(other.nameFr)) officialByName.set(other.nameFr, other);
      continue;
    }
    const form = workbookForm(other);
    if (!form || form.before) continue;
    const key = `${other.category}:${form.national}:${form.stage}`;
    workbook.set(key, [...(workbook.get(key) ?? []), { entry: other, letters: form.letters }]);
  }
  const forms = (category: string, national: number, stage: number, letters: string): PokemonEntry[] => {
    const candidates = workbook.get(`${category}:${national}:${stage}`) ?? [];
    const same = candidates.find((candidate) => candidate.letters === letters) ?? candidates.find((candidate) => candidate.letters === "");
    return same ? [same.entry] : candidates.map((candidate) => candidate.entry);
  };
  return (pokemon) => {
    if (!pokemon) return [];
    // Game masters changed what it evolves into (migration 0011): that replaces what the Pokédex says.
    if (pokemon.evolutions) {
      return pokemon.evolutions.flatMap((evolution) => {
        const entry = byId.get(evolution.to);
        return entry ? [{ entry, condition: evolution.condition, level: evolution.level }] : [];
      });
    }
    if (pokemon.category === "official") {
      return evolutionSteps(pokemon.evolution).flatMap((step) => {
        const entry = officialByName.get(step.name);
        return entry ? [{ entry, condition: step.condition, level: evolutionLevel(step.condition) }] : [];
      });
    }
    const form = workbookForm(pokemon);
    if (form === null) return [];
    const condition = pokemon.evolution;
    const targets = form.before
      ? (condition ? forms(pokemon.category, form.national, 0, form.letters) : [])
      : [
        ...(form.stage === 0 ? (EVOLUTIONS[String(form.national)] ?? []).flatMap((target) => forms(pokemon.category, target, 0, form.letters)) : []),
        ...(condition ? forms(pokemon.category, form.national, form.stage + 1, form.letters) : []),
      ];
    return targets.map((entry) => ({ entry, condition, level: evolutionLevel(condition) }));
  };
}

/** What a Pokémon may evolve into (`stagesFinder`), for one Pokémon. */
export function nextStages(pokemon: PokemonEntry | undefined, pokedex: readonly PokemonEntry[]): EvolutionStage[] {
  return stagesFinder(pokedex)(pokemon);
}

/** Objects that make a Pokémon evolve, in a condition of evolution (« Nv30, Pierre Lune, Protecteur »). */
const ITEM = /^(Pierre|Roche|Écaille|Peau|Protecteur|Joyau|Bloc|Sachet|Câble|Améliorator|CD Douteux|Magmariseur|Électriseur|Griffe Rasoir|Croc Rasoir|Ruban|Encens|Vieux Manteau|Galet|Pomme|Théière|Coupe|Chaudron|Bonbon|Cœur|Mailles|Armure|Lame|Casque|Métal)/;

/** The objects named by a condition of evolution: what comes between its commas and looks like an object. */
export function evolutionItems(condition: string | null): string[] {
  return (condition ?? "").split(/\s*,\s*/).map((part) => part.trim().replace(/ à .*$/, "")).filter((part) => ITEM.test(part));
}
