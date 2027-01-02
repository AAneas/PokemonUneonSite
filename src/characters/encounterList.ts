import { badgeTypes } from "../data/badges";
import type { Encounter, TableCharacter } from "../types";

/*
 * The encounters of a table, one for each character (migration 0030); before it, one at a time for the whole table, whoever meets it: what it does
 * not say of a Baie Nanab tells it apart.
 */

/** That of the same character in a list, as the base keeps one for each; `metBy` null: that of the whole table. */
export function sameMeeter(list: readonly Encounter[], { fed, metBy }: Encounter): Encounter | undefined {
  return fed === undefined ? list[0] : list.find((one) => (one.metBy ?? null) === (metBy ?? null));
}

/** The list, the oldest first, once one of them changed, or began: it takes the place of that of its character. */
export function keptEncounters(list: readonly Encounter[], next: Encounter): Encounter[] {
  if (next.fed === undefined) return [next];
  if (list.some((one) => one.id === next.id)) return list.map((one) => (one.id === next.id ? next : one));
  const last = sameMeeter(list, next);
  return [...list.filter((one) => one !== last), next];
}

/** It is K.O.: nobody catches it any more, and it goes away with the end of its encounter. */
export const isBeaten = ({ hp, hpPercent, hpWord }: Pick<Encounter, "hp" | "hpPercent" | "hpWord">): boolean => (hp != null ? hp <= 0 : hp === undefined && (hpPercent === 0 || hpWord === "K.O."));

/** A character whose sheet the user reads. */
export type Thrower = Extract<TableCharacter, { full: true }>;

/** The characters of the table whose Balls the user may throw: theirs, every one for a game master; the active first. */
export const throwers = (characters: TableCharacter[] | null, userId: string, master: boolean): Thrower[] => (characters ?? [])
  .filter((character): character is Thrower => character.full && !character.draft && (character.userId === userId || master))
  .sort((a, b) => Number(b.userId === userId) - Number(a.userId === userId) || Number(b.active) - Number(a.active));

/** The types a character of the table can seek with the Capstick: those of the badges of each one who has it (migration 0016). */
export function soughtTypes(characters: readonly TableCharacter[] | null): string[] {
  const types = (characters ?? []).flatMap((character) => (character.full && !character.draft && character.capstick ? badgeTypes(character.badges) : []));
  return [...new Set(types)].sort((a, b) => a.localeCompare(b, "fr"));
}
