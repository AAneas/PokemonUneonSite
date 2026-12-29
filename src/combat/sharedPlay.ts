/**
 * A fight that the page of the game master shares (sharing.ts), whatever it is: the one of a table (TableBattle) or a duel
 * of an arena (ArenaDuels). What the base keeps of it each time it changes, and what its players chose.
 */
import type { BattleState } from "../domain/combat/battle";
import { shownOf, stepOf } from "../domain/combat/shownBattle";
import type { Character, SharedBattle } from "../types";
import type { PokemonEntry } from "../types/pokemon";
import { ordersOf, type TrainerTools } from "./battleOrders";
import type { BattlePlayers } from "./PlayerSeats";
import { freshChoices, takeChoices, type SharedFight, type SharedLink } from "./sharing";

export interface PlayedFight {
  battle: BattleState;
  /** Those who fight: several against an encounter or a trainer, the challenger alone in a duel. */
  characters: readonly Character[];
  entries: Readonly<Record<string, PokemonEntry>>;
  toolsOf: (character: Character) => TrainerTools;
  /** None before it is shared. */
  link?: SharedLink;
  /** The game master who plays it here. */
  leader: string;
}

/** Its player chooses on their own screen: the NPC and the characters of the game master are played on this page. */
const awaited = (character: Character, leader: string) => !character.npc && character.userId !== leader;

/**
 * What is saved of a fight: all of it for a game master (`state`), what the players see of it, what each one may choose.
 * `threw`: the characters whose Ball left in this turn, and failed.
 */
export function saveOf({ battle, characters, entries, toolsOf, link, leader }: PlayedFight, state: unknown, threw: readonly string[] = []): ReturnType<SharedFight["save"]> {
  const step = stepOf(battle);
  const orders = Object.fromEntries(characters.filter((character) => !character.npc).map((character) => [character.id, ordersOf(battle, toolsOf(character), {
    refused: link?.refused[character.id] === step, threw: threw.includes(character.id),
  })]));
  return {
    step, state, orders,
    shown: shownOf(battle, {
      // The Pokémon of a duel name no trainer: they are all those of its challenger.
      characterOf: (one) => one.owner ?? characters[0].id, speciesOf: (one) => entries[one.id].id,
      trainers: Object.fromEntries(characters.map((character) => [character.id, character.sheet.name])),
      waits: characters.filter((character) => awaited(character, leader) && orders[character.id].asks !== "rien").map((character) => character.id),
    }),
  };
}

/**
 * The characters of a shared fight, with what their players chose for this step of it (`battles`: as last read) and whether
 * they have a Ball ready (`balls`); none for a fight that is not shared.
 */
export function playersOf({ battle, characters, toolsOf, link, leader }: PlayedFight, { battles, balls = [], onLink }: {
  battles: readonly SharedBattle[];
  balls?: readonly string[];
  onLink: (change: (link: SharedLink) => SharedLink) => void;
}): BattlePlayers | undefined {
  if (!link) return undefined;
  const step = stepOf(battle);
  const chosen = freshChoices(battles.find((one) => one.id === link.id), link, step);
  return {
    seats: characters.map((character) => ({
      character: character.id, name: character.sheet.name, tools: toolsOf(character), awaited: awaited(character, leader),
      choice: chosen.get(character.id)?.choice, ball: balls.includes(character.id),
    })),
    onTaken: (ids, refused) => onLink((current) => takeChoices(current, chosen, ids, refused ? step : undefined)),
  };
}
