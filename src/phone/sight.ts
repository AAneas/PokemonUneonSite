import { encountersOf, outOfReach } from "../domain/combat/sharedBattle";
import type { Encounter, MapPokemon, PokemonSex, SharedBattle } from "../types";

/** A Pokémon the scanner has before it. */
export interface Target {
  key: string;
  from: { encounterId: string } | { pokemonId: string } | { battleId: string; fighterId: string };
  /** The Pokémon it is in the Pokédex, and the form whose picture it shows. */
  species: string;
  art: string;
  /** As the fight names it; the wild Pokémon of the encounter has the name of its species. */
  name: string | null;
  side: "own" | "ally" | "opponent" | "wild";
  level: number;
  sex: PokemonSex | null;
  shiny: boolean;
  /** Undefined while the character does not know them: it has never scanned this species. */
  types: readonly string[] | undefined;
  /** In the air, under the ground or under the water: the scanner does not see it until it comes back. */
  hidden: boolean;
}

/** What is to be seen around a character: the fights of the table, its encounters and the Pokémon on its map, as the page last read them. */
export interface Sight {
  encounters: readonly Encounter[];
  battles: readonly SharedBattle[];
  pokemon: readonly MapPokemon[];
}

/** In a fight: the Pokémon of the character, their opponents, then those who fight beside them (DOCUMENT_CODAGE.md, §9). */
const ORDER: readonly Target["side"][] = ["own", "opponent", "ally"];

function fightersOf(battle: SharedBattle): Target[] {
  return (battle.shown?.fighters ?? []).filter((one) => one.place === "terrain").map((one): Target => ({
    key: `${battle.id} ${one.id}`,
    from: { battleId: battle.id, fighterId: one.id },
    species: one.species,
    art: one.art ?? one.species,
    name: one.name,
    side: one.side === "adversaires" ? "opponent" : one.owner !== undefined && battle.mine.includes(one.owner) ? "own" : "ally",
    level: one.level,
    sex: one.sex ?? null,
    shiny: false,
    types: one.types,
    hidden: outOfReach(one),
  })).sort((a, b) => ORDER.indexOf(a.side) - ORDER.indexOf(b.side));
}

/**
 * The Pokémon in sight, in the order of the scanner: the fights of the character first, then the encounters, then those on the map, then the
 * fights of the others. A wild Pokémon is there only once: where it fights, else where it is met. Neither the characters nor the NPCs are
 * scanned.
 */
export function inSight({ encounters, battles, pokemon }: Sight): Target[] {
  const going = battles.filter((battle) => !battle.ended && battle.shown);
  const fights = going.map(fightersOf);
  const own = fights.filter((fight) => fight.some((one) => one.side === "own"));
  const active = encounters.filter((one) => one.state === "active");
  const met = active.filter((one) => !going.some((battle) => encountersOf(battle).includes(one.id)));
  // One approached is its encounter, and one left behind has the identifier of its own, which is over.
  const hidden = new Set(active.flatMap((one) => [one.id, one.visibleId]));
  const wild = ({ id, formId, level, sex, shiny }: Pick<MapPokemon, "id" | "formId" | "level" | "sex" | "shiny">, from: Target["from"], types: Target["types"]): Target =>
    ({ key: id, from, species: formId, art: formId, name: null, side: "wild", level, sex, shiny, types, hidden: false });
  return [
    ...own.flat(),
    ...met.map((one) => wild(one, { encounterId: one.id }, one.typesKnown === false ? undefined : one.types)),
    ...pokemon.filter((one) => !hidden.has(one.id)).map((one) => wild(one, { pokemonId: one.id }, one.types ?? undefined)),
    ...fights.filter((fight) => !own.includes(fight)).flat(),
  ];
}
