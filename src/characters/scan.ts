import { STRENGTH_LABELS, strengthDegree, strengthOf, type StrengthDegree } from "../domain/rules/strength";
import { ofName } from "../domain/words";
import type { OwnedPokemon, TableCharacter } from "../types";
import type { PokemonEntry } from "../types/pokemon";

/*
 * What a scan says of a Pokémon beside a team (questionnaire 138: « plutôt fort ou plutôt faible par rapport à l'équipe, sur plusieurs
 * degrés »): in the panel of the encounter, and on the scanner of the Smartphone.
 */

/** The team a Pokémon is compared to. */
export interface ScanTeam {
  /** The name of its character. */
  name: string;
  pokemon: ReadonlyArray<Pick<OwnedPokemon, "formId" | "level">>;
}

/** Whose Smartphone scans: the character of the player, the one they play here first; for a game master, the active one of the table. */
export function scannerOf(characters: readonly TableCharacter[] | null, userId: string, master: boolean) {
  const all = (characters ?? []).filter((one): one is Extract<TableCharacter, { full: true }> => one.full && !one.draft);
  if (master) return all.find((one) => one.active);
  const own = all.filter((one) => one.userId === userId);
  return own.find((one) => one.active) ?? own[0];
}

/** Their team: the Pokémon they have with them. */
export function teamOf(character: ReturnType<typeof scannerOf>): ScanTeam | undefined {
  return character && { name: character.sheet.name || "votre personnage", pokemon: character.pokemon.filter((pokemon) => pokemon.slot !== null) };
}

/** « Plutôt fort par rapport à l'équipe d'Iris »; null without a team, or while the statistics are not read. */
export function strengthBeside(entries: ReadonlyMap<string, PokemonEntry>, one: ScanTeam["pokemon"][number], team: ScanTeam | undefined): { degree: StrengthDegree; text: string } | null {
  const strength = ({ formId, level }: ScanTeam["pokemon"][number]) => {
    const stats = entries.get(formId)?.baseStats;
    return stats?.length === 6 ? strengthOf(stats, level) : null;
  };
  const own = strength(one);
  const degree = team && own !== null ? strengthDegree(own, team.pokemon.flatMap((pokemon) => strength(pokemon) ?? [])) : null;
  return degree && team ? { degree, text: `${STRENGTH_LABELS[degree]} par rapport à l'équipe ${ofName(team.name)}` } : null;
}
