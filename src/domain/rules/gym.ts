/**
 * The fights of the arenas (DOCUMENT_CODAGE.md, slice 12; questionnaires 112, 113, 144, 145 and 146; demands of
 * 28/12/2026: each champion on its own, its « vraie équipe », a duo against a pair of champions).
 *
 * The champion adapts its team to the badges of its challenger: each challenger fights its own copy of the champion,
 * whose team follows its badges. The number of Pokémon is fixed before the fight: the challenger proposes it, the game
 * master changes or validates it. Only the winner of a duel gets the badge; at the first arena, the site still offers
 * the badge after a defeat and the game master validates it (questionnaire 145); from the second, no badge on a defeat.
 *
 * The teams come from Pokemon_idees.txt (src/data/champions.json, a proposal to validate, questionnaire 112): their
 * Pokémon of the arena, then their substitutes. The file gives one level a team; the level for each number of badges is
 * that of the arena reached with that many badges (questionnaire 113: with two badges, the level 38 is wanted).
 *
 * A rival may propose the fight of an arena in the place of its champion (questionnaires 145 and 146; demand of
 * 28/12/2026: Rose at the first arena, with her own Pokémon of a type of the arena, then those of Solal). A pair of
 * champions is one team (demand of 28/12/2026): the pair only shows, its Pokémon fight as those of one trainer.
 *
 * Beating a champion is also worth PtdR (questionnaire 95): the site proposes the amount, the game master confirms or
 * changes it.
 */
import championsData from "../../data/champions.json";
import { seasonalForm } from "../../data/seasonForms";
import { BADGE_LEVELS } from "./levelAdvice";
import { round } from "./rounding";

export { BADGE_LEVELS };

export interface ChampionMember {
  id: string;
  /** It may mega-evolve (« [Méga-] » in the file). */
  mega?: boolean;
}

export interface Champion {
  id: string;
  name: string;
  /** 1 to 8, in the order of the route. */
  arena: number;
  city: string;
  badge: string;
  /** The types it may terastallize a Pokémon into, once a fight; « tout »: any. */
  tera: readonly string[] | "tout";
  level: number | null;
  team: readonly ChampionMember[];
  alternates: readonly ChampionMember[];
  /** Empty for a rival: the file gives it none. */
  trueTeam: readonly ChampionMember[];
  /** A rival: the champion whose place it takes at its arena, with its badge. */
  standsFor?: string;
  /** The files of its illustrations in the Drive folder of the characters: one, two side by side, none when it has none. */
  art?: readonly string[];
}

export const CHAMPIONS: readonly Champion[] = (championsData as unknown as { champions: Champion[] }).champions;

/** How many Pokémon a copy of the champion may send, with 0 to 7 badges: two at the first arena, up to six. */
export const BADGE_TEAM_SIZES: readonly number[] = [2, 4, 4, 5, 5, 6, 6, 6];

function clampBadges(badges: number): number {
  return Math.max(0, Math.min(BADGE_LEVELS.length - 1, Math.floor(badges)));
}

export function championLevel(badges: number): number {
  return BADGE_LEVELS[clampBadges(badges)];
}

export function championTeamSize(badges: number): number {
  return BADGE_TEAM_SIZES[clampBadges(badges)];
}

/** One Pokémon of a copy of the champion. */
export interface ChampionPick {
  pokemonId: string;
  level: number;
  mega: boolean;
}

/** What a Pokémon evolves into at a level: the first form whose level is reached, or none. */
export type EvolveAt = (pokemonId: string, level: number) => string | null;

/** The form a Pokémon has at that level: evolved as long as a level of evolution is reached. */
export function evolvedAt(pokemonId: string, level: number, evolveAt: EvolveAt): string {
  let current = pokemonId;
  for (let step = 0; step < 4; step += 1) {
    const next = evolveAt(current, level);
    if (!next || next === current) break;
    current = next;
  }
  return current;
}

/**
 * The team of the copy of the champion that fights a challenger with `badges` badges: `count` Pokémon (the number fixed
 * before the fight, within what the champion may send), its Pokémon of the arena first, then its substitutes, at the
 * level of those badges and evolved as far as that level allows; the last one, its « Ace », two levels higher.
 * Larveyette, Couverdure and Manternel fight in the form of the season, as everywhere (demand of 28/12/2026).
 */
export function championTeam(
  champion: Champion, badges: number, count: number, evolveAt: EvolveAt = () => null, now = new Date(),
): ChampionPick[] {
  const level = championLevel(badges);
  const size = Math.max(1, Math.min(6, Math.floor(count)));
  const members = [...champion.team, ...champion.alternates].slice(0, size);
  return members.map((member, index) => {
    const at = index === members.length - 1 && members.length > 1 ? level + 2 : level;
    return { pokemonId: seasonalForm(evolvedAt(member.id, at, evolveAt), now), level: at, mega: member.mega === true };
  });
}

/**
 * The team of the « vraie équipe » of a champion (DOCUMENT_CODAGE.md, « Champions : équipes » and « Boss : niveaux »):
 * for the rematches and the last fight, around the level 90, its last Pokémon two levels higher, Téracristallisation
 * free; `count` of them, in the order of the file.
 */
export const TRUE_TEAM_LEVEL = 90;

export function championTrueTeam(champion: Champion, count: number, now = new Date()): ChampionPick[] {
  const members = champion.trueTeam.slice(0, Math.max(1, Math.min(6, Math.floor(count))));
  return members.map((member, index) => ({
    pokemonId: seasonalForm(member.id, now),
    level: index === members.length - 1 && members.length > 1 ? TRUE_TEAM_LEVEL + 2 : TRUE_TEAM_LEVEL,
    mega: member.mega === true,
  }));
}

/** The most Pokémon a copy of the champion may send: what the badges allow and it has; its whole « vraie équipe ». */
export function championMost(champion: Champion, badges: number, trueTeam: boolean): number {
  if (trueTeam) return Math.max(1, Math.min(6, champion.trueTeam.length));
  return Math.max(1, Math.min(championTeamSize(badges), champion.team.length + champion.alternates.length));
}

/**
 * The champions who fight as a pair (Adèle et Arthéon, Lévy et Tatia): a duo, two Pokémon of each side on the field.
 * The pair only shows (demand of 28/12/2026): it has one team, sent as that of one trainer.
 */
export function isPair(champion: Champion): boolean {
  return / et /.test(champion.name);
}

/** The names a champion is shown with: both of a pair, both of a champion the scenario hesitates on (« Éole/Carolina »). */
export function championFaces(champion: Champion): string[] {
  return champion.name.split(/\s+et\s+|\//).map((name) => name.trim()).filter(Boolean);
}

/** The champions of a city: at the arenas with two of them, the challenger chooses which one to fight. */
export function championsOf(arena: number): Champion[] {
  return CHAMPIONS.filter((champion) => champion.arena === arena);
}

/**
 * What the end of a duel gives: the badge to its winner; after a defeat at the first arena, the badge offered all the
 * same, for the game master to validate (questionnaire 145); nothing otherwise.
 */
export function duelReward(champion: Champion, outcome: "victoire" | "défaite" | "fuite" | "capture", owned: readonly string[]): "badge" | "offered" | "owned" | null {
  if (owned.includes(champion.badge)) return outcome === "victoire" ? "owned" : null;
  if (outcome === "victoire") return "badge";
  if (outcome === "défaite" && champion.arena === 1) return "offered";
  return null;
}

/** What a victory is worth in PtdR, for each kind of opponent (questionnaire 95). */
export const PTDR_BASES = { sauvage: 20, dresseur: 100, champion: 500, boss: 1000 } as const;

/**
 * The PtdR the site proposes after a fight, for the game master to confirm or change (questionnaire 95): the base of
 * the opponent, 5 % more for each level the opponent is ahead, 5 % less for each level it is behind, a tenth of the
 * base at least; after a defeat, a loss (a negative number) of half what the victory would have given.
 */
export function ptdrProposal(base: number, opponentLevel: number, level: number, outcome: "victoire" | "défaite"): number {
  const gain = Math.max(round(base / 10), round((base * (20 + Math.floor(opponentLevel) - Math.floor(level))) / 20));
  return outcome === "victoire" ? gain : -round(gain / 2);
}
