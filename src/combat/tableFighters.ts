/**
 * The Pokémon of the characters of a table in a fight, and back: what their sheets say of them, what their bracelet
 * allows, then their HP and statuses written on the sheets. Shared by the duels of the arenas (ArenaDuels) and the
 * fights of the table (TableBattle).
 */
import { badgeTypes } from "../data/badges";
import type { GameAdapter } from "../data/gameAdapter";
import { shownTypes } from "../data/workshop";
import { HELD_ITEMS, hpOutOfFight, type BattleState, type CombatantInput, type HeldItem } from "../domain/combat/battle";
import { defaultMoves, movesetOf, sexesOf } from "../domain/combat/moveData";
import { withSpice } from "../domain/rules/camping";
import { MAJOR_STATUSES, type MajorStatus } from "../domain/rules/status";
import { statsAtLevel, withVitamins } from "../domain/rules/stats";
import type { BagItem, Character, OwnedPokemon } from "../types";
import type { PokemonEntry, SpeciesData } from "../types/pokemon";
import type { SideTransforms } from "./BattleView";
import { BATTLE_FORMS, LEARNSETS, learnsetOf, movesOf, sexOf } from "./combatData";

/** The team of a character in its order: the Pokémon in the PC and those sealed in their Ball stay out of a fight. */
export function teamOf(character: Character): OwnedPokemon[] {
  return character.pokemon.filter((pokemon) => pokemon.slot !== null && !pokemon.sealed).sort((a, b) => a.slot! - b.slot!);
}

/** Its talent, as its sheet shows it: that of a starter when it is one. */
export function talentOf(entry: PokemonEntry | undefined, starter: boolean): string | null {
  return entry ? (starter && entry.starterAbility) || entry.ability || null : null;
}

/** Tells apart the Pokémon of the same name in the journal: « Wagomine 1 », « Wagomine 2 ». To call once for each, in order. */
export function namesApart(names: readonly string[]): (name: string) => string {
  const counts = new Map<string, number>();
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
  const numbers = new Map<string, number>();
  return (name) => {
    if ((counts.get(name) ?? 0) < 2) return name;
    const number = (numbers.get(name) ?? 0) + 1;
    numbers.set(name, number);
    return `${name} ${number}`;
  };
}

const asMajor = (status: string | null | undefined): MajorStatus[] => ((MAJOR_STATUSES as readonly string[]).includes(status ?? "") ? [status as MajorStatus] : []);

/** A Pokémon of a character, as its sheet says: it waits in reserve, its trainer sends it. */
export function characterFighter({ id, name, pokemon, entry, species, spice, fullHp = false }: {
  id: string; name: string; pokemon: OwnedPokemon; entry: PokemonEntry; species: SpeciesData | undefined; spice: Character["spice"]; fullHp?: boolean;
}): CombatantInput {
  // The spice of the last camping raises the statistic chosen (all with an Épice bonus), never the HP.
  const stats = withSpice(withVitamins(statsAtLevel(entry.baseStats!, pokemon.level), pokemon.vitamins), spice);
  const held: HeldItem | null = !pokemon.heldItem ? null : (HELD_ITEMS as readonly string[]).includes(pokemon.heldItem) ? pokemon.heldItem as HeldItem : "Autre objet";
  return {
    id, side: "joueurs", name, level: pokemon.level,
    types: shownTypes(entry.types, pokemon.mainType), stats, hp: fullHp ? stats.hp : pokemon.hp ?? stats.hp, moves: movesOf(pokemon.moves), status: asMajor(pokemon.status), item: held,
    sex: sexOf(entry, species, pokemon.sex), ...(species?.massG ? { massKg: species.massG / 1000 } : {}), talent: talentOf(entry, pokemon.starter),
    waiting: true,
  };
}

/** A Pokémon of the other side, with the moves its species knows at its level unless others are given. */
export function opposingFighter({ id, name, entry, species, level, moves, sex, waiting = false }: {
  id: string; name: string; entry: PokemonEntry; species: SpeciesData | undefined; level: number; moves?: readonly string[]; sex?: "m" | "f"; waiting?: boolean;
}): CombatantInput {
  const origin = BATTLE_FORMS[entry.id]?.[0];
  const learnt = sexesOf(LEARNSETS, movesetOf(BATTLE_FORMS, entry.id, origin));
  const known = learnt.find((one) => one === sex) ?? learnt[0];
  return {
    id, side: "adversaires", name, level, types: entry.types, baseStats: entry.baseStats!,
    moves: movesOf(moves ? [...moves] : defaultMoves(learnsetOf(entry.id, known, origin, true), level)), sex: sexOf(entry, species, sex ?? known),
    ...(species?.massG ? { massKg: species.massG / 1000 } : {}), talent: entry.ability ?? null,
    ...(waiting ? { waiting: true } : {}),
  };
}

/** HP (null: all of them) and status of the Pokémon of the characters, as written on their sheets or as the fight started. */
export type Written = Record<string, { hp: number | null; status: string | null }>;

/**
 * HP and status of each Pokémon of a character in a fight: null for all its HP, as on the sheet. A Pokémon that
 * mega-evolved has other maximum HP in the fight: its HP go back to those of its sheet, in proportion.
 */
export function fightValues(battle: BattleState, owned: Record<string, OwnedPokemon>): Written {
  return Object.fromEntries(battle.combatants.filter((one) => one.side === "joueurs" && owned[one.id]).map((one) => {
    const { hp, most } = hpOutOfFight(one);
    return [one.id, { hp: hp >= most ? null : hp, status: one.status?.name ?? null }];
  }));
}

/** What the sheets hold before the fight writes anything on them. */
export function sheetValues(owned: Record<string, OwnedPokemon>): Written {
  return Object.fromEntries(Object.entries(owned).map(([id, pokemon]) => [id, { hp: pokemon.hp, status: pokemon.status ?? null }]));
}

/**
 * Writes on the sheets the HP and status their Pokémon have in the fight, when they differ from what the sheets hold:
 * those that entered the fight, or that the game master changed. The others, which a simulation may have given all their
 * HP, are left as they are. `onWritten` hears of each Pokémon once written: a failure later on loses nothing of it.
 */
export async function writeFighters({ adapter, tableId, battle, owned, entries, start, before, onWritten }: {
  adapter: GameAdapter; tableId: string; battle: BattleState; owned: Record<string, OwnedPokemon>; entries: Record<string, PokemonEntry>;
  start: Written | undefined; before: Written; onWritten: (written: Written) => void;
}): Promise<void> {
  const written = { ...before };
  for (const [id, value] of Object.entries(fightValues(battle, owned))) {
    const begun = start?.[id];
    const fought = battle.combatants.find((one) => one.id === id)?.entered || !begun || begun.hp !== value.hp || begun.status !== value.status;
    if (!fought) continue;
    const pokemon = owned[id];
    const was = written[id] ?? { hp: pokemon.hp, status: pokemon.status ?? null };
    const label = pokemon.nickname.trim() || entries[id].nameFr;
    if (value.hp !== was.hp) await adapter.setPokemonHp(tableId, pokemon.id, value.hp, label);
    if (value.status !== was.status) await adapter.updatePokemon(tableId, pokemon.id, { status: value.status });
    written[id] = value;
    onWritten({ ...written });
  }
}

/** What the bracelet in the bag of a character allows (Bracelet Téra, Bracelet Téra-Méga). */
export function braceletOf(character: Character, bag: readonly BagItem[]): SideTransforms {
  const held = new Set(bag.filter((item) => item.quantity > 0).map((item) => item.item));
  const mega = held.has("Bracelet Téra-Méga");
  const types = held.has("Bracelet Téra") || mega ? badgeTypes(character.badges) : [];
  // The type chosen on the sheet first: the badge in the bracelet, changed during a fight if the player wants.
  const chosen = character.teraType;
  const teraTypes = chosen && types.includes(chosen) ? [chosen, ...types.filter((type) => type !== chosen)] : types;
  return { teraTypes, mega: () => mega };
}
