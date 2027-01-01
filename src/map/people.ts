import { characterName } from "../characters/CharacterPrompts";
import { genderOf } from "../domain/character";
import { inside, standing, type ZoneMap } from "../domain/map/zoneMap";
import type { MapSpot, TableCharacter, TableMap } from "../types";

/** A character as the maps show it: that of a player, or an NPC. */
export interface Person {
  id: string;
  userId: string;
  name: string;
  npc: boolean;
  /** The one its player plays at this table. */
  active: boolean;
  /** It camps until a game master moves the clock. */
  resting: boolean;
  illustration: string;
  emoji: string;
}

export function personOf(character: TableCharacter): Person {
  const { id, userId, npc, active, resting = false } = character;
  const [name, illustration, gender] = character.full
    ? [characterName(character), character.sheet.illustration, character.sheet.gender]
    : [character.name || "Personnage sans nom", character.illustration, character.gender];
  return { id, userId, name, npc, active, resting, illustration, emoji: genderOf(gender).emoji };
}

/** Those of a table, without the drafts. */
export const peopleOf = (characters: readonly TableCharacter[] | null): Person[] => (characters ?? []).filter((one) => !one.draft).map(personOf);

/** The character a user plays at a table: their active one; else, for a player, the first of theirs. */
export function playedBy(people: readonly Person[], userId: string, master: boolean): Person | undefined {
  const own = people.filter((one) => one.userId === userId && !one.npc);
  return own.find((one) => one.active) ?? (master ? undefined : own[0]);
}

/**
 * Where everyone is on the map of the zone of a table: a character of a player always somewhere, an NPC only where a game master put
 * it. `moved`: where this page put someone, which the base does not know yet.
 */
export function placesOf(map: ZoneMap, state: TableMap, people: readonly Person[], moved: ReadonlyMap<string, MapSpot> = new Map()): Map<string, MapSpot> {
  const known = new Map(state.places.filter((one) => one.zone === state.zone).map(({ characterId, x, y }) => [characterId, { x, y }]));
  for (const [id, spot] of moved) known.set(id, spot);
  const spots = standing(map, people.filter((one) => !one.npc).map((one) => one.id), known, state.cameFrom);
  for (const { id } of people.filter((one) => one.npc)) {
    const spot = known.get(id);
    if (spot && inside(map, spot)) spots.set(id, spot);
  }
  return spots;
}
