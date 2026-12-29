/**
 * What the fights of the site share (the fight to try the rules, the duels of the arenas): the moves and what the
 * workbook gives each Pokémon to learn, the Pokémon that may fight, their Méga forms, and how a move is written. The
 * official Pokémon the workbook does not teach (most of those of the champions) learn what Poképédia gives them, as on
 * the sheets. In the duels of the arenas, where nobody chooses the moves of the champion, a Pokémon of Uneon the workbook
 * does not teach yet (126 of the 165 of the champions on 28/12/2026) learns what Poképédia gives the official Pokémon of
 * its number: without that, it could only use Lutte. The fight to try the rules lets the game master choose them.
 */
import type { ComboOption } from "../components/ComboBox";
import capacitesData from "../data/capacites.json";
import officialMovesData from "../data/capacitesOfficiels.json";
import type { EncounterSeason } from "../data/encounterRules";
import { workbookPokedex } from "../data/pokemonData";
import { drawSex, sexOptions } from "../domain/character";
import { megaBaseStats, type CombatantSex, type MegaForm, type Move, type Season } from "../domain/combat/battle";
import { learnsetOf as blockOf, movesetOf, type BattleForms, type Learnset, type MoveData, type Sex } from "../domain/combat/moveData";
import { moveOf } from "../domain/combat/moveEffects";
import type { PokemonEntry, SpeciesData } from "../types/pokemon";

const workbookMoves = capacitesData as unknown as { moves: MoveData[]; learnsets: Learnset[]; battleForms: BattleForms };
const officialMoves = officialMovesData as unknown as { moves: MoveData[]; learnsets: Learnset[] };
/** The moves and the blocks of the workbook first: they win over those of Poképédia (none is in both today). */
export const MOVES: MoveData[] = [...workbookMoves.moves, ...officialMoves.moves.filter((move) => !workbookMoves.moves.some((one) => one.name === move.name))];
export const LEARNSETS: Learnset[] = [...workbookMoves.learnsets, ...officialMoves.learnsets];
export const BATTLE_FORMS: BattleForms = workbookMoves.battleForms;
export const MOVES_BY_NAME = new Map(MOVES.map((move) => [move.name, move]));
// A fight needs statistics: the Pokémon whose base statistics are still to be written are left out.
export const FIGHTERS = workbookPokedex.filter((pokemon) => pokemon.baseStats?.length === 6);
export const FIGHTERS_BY_ID = new Map(FIGHTERS.map((pokemon) => [pokemon.id, pokemon]));
export const labelOf = (pokemon: PokemonEntry) => `${pokemon.nameFr} [${pokemon.id}]`;
export const FIGHTERS_BY_LABEL = new Map(FIGHTERS.map((pokemon) => [labelOf(pokemon), pokemon]));
/** The list of the field « Pokémon »: each one with its emoji at the left of its name (decision of 27/12/2026). */
export const FIGHTER_OPTIONS: ComboOption[] = FIGHTERS.map((pokemon) => ({ value: labelOf(pokemon), emoji: pokemon.emoji ?? undefined }));
/** Every move of the workbook, for « Toutes les capacités ». */
export const MOVE_OPTIONS: ComboOption[] = [...MOVES].sort((a, b) => a.name.localeCompare(b.name, "fr"))
  .map((move) => ({ value: move.name, hint: [move.type, move.category].filter(Boolean).join(" · ") || undefined, title: move.effect }));
const LEARNSET_BY_ID = new Map<string, Learnset | undefined>();
/**
 * What the workbook gives a Pokémon to learn, read once: its block, without the lines kept for others of its family;
 * that of its sex when each sex has one. A Méga-evolution or a Gigamax form keeps the moves of the Pokémon that
 * changes form: `origin`, one of those it may come from, the first by default. With `standIn`, for a champion, the
 * block of the official Pokémon of its number when the workbook has none for it.
 */
export function learnsetOf(pokemonId: string, sex?: Sex, origin?: string, standIn = false) {
  const id = movesetOf(BATTLE_FORMS, pokemonId, origin);
  const key = `${id}|${sex ?? ""}|${standIn ? "prêt" : ""}`;
  if (!LEARNSET_BY_ID.has(key)) LEARNSET_BY_ID.set(key, blockOf(LEARNSETS, id, sex) ?? (standIn ? standInBlock(id, sex) : undefined));
  return LEARNSET_BY_ID.get(key);
}

/** The block of the official Pokémon whose number a Pokémon of Uneon bears (« 130Rf » → « 0130 »), until the workbook teaches it. */
function standInBlock(pokemonId: string, sex?: Sex): Learnset | undefined {
  const national = /^\d+/.exec(workbookEntry(pokemonId)?.sourceId ?? "")?.[0];
  return national ? blockOf(officialMoves.learnsets, national.padStart(4, "0"), sex) : undefined;
}
export const SEX_LABELS: Record<Sex, string> = { m: "Mâle", f: "Femelle" };
export const SEX_SIGNS: Record<CombatantSex, string> = { m: "♂️", f: "♀️" };
/** The seasons the moves of the workbook follow, by halves of the year as the encounters do. */
export const SEASONS: ReadonlyArray<{ value: EncounterSeason; label: string; season: Season }> = [
  { value: "printemps-ete", label: "Printemps-été", season: "printemps" },
  { value: "automne-hiver", label: "Automne-hiver", season: "automne" },
];
export const seasonLabel = (season: Season | undefined) => SEASONS[season === "automne" || season === "hiver" ? 1 : 0].label;

/**
 * The sex a Pokémon enters the fight with: the one chosen for its moves, the one its name tells (« Miaouss mâle »), the
 * only one its species has; else drawn by the share of females of its species, as at the creation of a character
 * (decision of 26/12/2026: a Pokémon always has a sex). The game master changes it in the fight.
 */
export function sexOf(pokemon: PokemonEntry, species: SpeciesData | undefined, chosen: Sex | undefined | null): CombatantSex {
  if (chosen) return chosen;
  if (/ mâle\b|♂/.test(pokemon.nameFr)) return "m";
  if (/ femelle\b|♀/.test(pokemon.nameFr)) return "f";
  const possible = sexOptions(species?.femaleRatio);
  return possible.length === 1 ? possible[0] : drawSex(species?.femaleRatio);
}
const ENTRIES_BY_ID = new Map(workbookPokedex.map((pokemon) => [pokemon.id, pokemon]));
/** A Pokémon of the workbook, by its identifier. */
export const workbookEntry = (id: string): PokemonEntry | undefined => ENTRIES_BY_ID.get(id);
/** An official Pokémon ("0493") is not in the workbook: it is named by its number. */
export const originName = (id: string) => ENTRIES_BY_ID.get(id)?.nameFr ?? `Pokémon officiel n° ${id}`;

/** The moves of the workbook of these names, each with what the fight plays of it by itself (moveEffects.ts). */
export function movesOf(names: readonly string[]): Move[] {
  return names.flatMap((name) => {
    const data = MOVES_BY_NAME.get(name);
    return data ? [moveOf(data)] : [];
  });
}

/** A Méga form of the Pokédex that a Pokémon may take: its identifier, for its illustration, and what it changes. */
export interface MegaChoice {
  id: string;
  form: MegaForm;
}

/** A Pokémon of the Pokédex by its identifier: those of the workbook, the official ones too once they are loaded. */
export type EntryLookup = (id: string) => PokemonEntry | undefined;

/** An official Pokémon (« 0006 »): its forms are named after its number (« M0006X », « G0006 », officiels.json). */
const OFFICIAL = /^\d{4}$/;

/**
 * The forms of the Pokédex a Pokémon may take in a fight, of a kind: those the workbook links to it (« Méga-Dracaufeu »,
 * « Dracaufeu Gigamax »), or for an official Pokémon those of its number (« M0006X », « G0006 »).
 */
function formsOf(pokemonId: string, kind: "mega" | "gigamax", lookup: EntryLookup): PokemonEntry[] {
  if (OFFICIAL.test(pokemonId)) {
    const ids = kind === "mega" ? ["", "X", "Y", "Z"].map((letter) => `M${pokemonId}${letter}`) : [`G${pokemonId}`];
    return ids.flatMap((id) => lookup(id) ?? []);
  }
  const named = kind === "mega" ? /^Méga-/ : /Gigamax/;
  return Object.entries(BATTLE_FORMS).flatMap(([formId, origins]) => {
    const form = lookup(formId) ?? ENTRIES_BY_ID.get(formId);
    return origins.includes(pokemonId) && form && named.test(form.nameFr) ? [form] : [];
  });
}

/** The Gigamax form of a Pokémon, for the illustration of a Méga-evolution when it has no Méga form (28/12/2026). */
export function gigamaxOf(pokemonId: string, lookup: EntryLookup = workbookEntry): string | null {
  return formsOf(pokemonId, "gigamax", lookup)[0]?.id ?? null;
}

/**
 * The Méga forms of the Pokédex a Pokémon may take (« Méga-Dracaufeu », « Méga-Dracaufeu X » or « Y »): those of its
 * sex when the forms tell one (« Méga-Mistigrix femelle »). It takes their statistics, types, talent and illustration
 * (demand of 28/12/2026). A form whose statistics are still to be written gets 100 points more shared by those of the
 * Pokémon, as a Pokémon without a Méga form (questionnaire 131). None: it mega-evolves without changing form.
 */
export function megaFormsOf(pokemonId: string, sex?: CombatantSex, lookup: EntryLookup = workbookEntry): MegaChoice[] {
  const own = (lookup(pokemonId) ?? ENTRIES_BY_ID.get(pokemonId))?.baseStats;
  const forms = formsOf(pokemonId, "mega", lookup).flatMap((form) => {
    const baseStats = form.baseStats?.length === 6 ? form.baseStats : own?.length === 6 ? megaBaseStats(own) : null;
    return baseStats ? [{ id: form.id, form: { id: form.id, name: form.nameFr, types: form.types, baseStats, talent: form.ability ?? null } }] : [];
  });
  const sexWord = sex === "m" ? / mâle\b/ : sex === "f" ? / femelle\b/ : null;
  const ofSex = sexWord ? forms.filter((choice) => sexWord.test(choice.form.name)) : [];
  return ofSex.length > 0 ? ofSex : forms.filter((choice) => !/ (mâle|femelle)\b/.test(choice.form.name) || !sexWord);
}

/** A move on a button of the fight: its type, its power (none for a status move), its category, its accuracy. */
export function moveLine(move: Move): string {
  const power = move.category === "Statut" ? "" : move.powers ? move.powers.join("+") : move.power > 0 ? String(move.power) : "—";
  return [move.type, power, move.category, move.accuracy === null ? "—" : `${move.accuracy} %`].filter(Boolean).join(" · ");
}

/** What a move does, for the pointer: what the workbook says, then what is left for the game master to apply. */
export function tipOf(move: Move): string | undefined {
  return [move.description, move.effect && `À appliquer par le meneur : ${move.effect}`].filter(Boolean).join("\n") || undefined;
}
