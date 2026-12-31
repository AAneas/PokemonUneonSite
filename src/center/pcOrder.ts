import type { TeamMember } from "../characters/TeamViews";
import { getTypeGroup } from "../components/TypeIcon";
import { nationalOf } from "../data/pokedexOrder";
import { bestRank, byRank, nameRank, nameSearch, textRank } from "../data/pokemonNames";

/** The list of a PC: how it is sorted, and what its search and its types leave in it. */

export const PC_SORTS = [
  { id: "own", label: "Mon ordre" },
  { id: "recent", label: "Plus récents" },
  { id: "old", label: "Plus anciens" },
  { id: "level", label: "Niveau" },
  { id: "name", label: "Nom" },
  { id: "number", label: "Numéro" },
  { id: "type", label: "Type" },
] as const;
export type PcSort = typeof PC_SORTS[number]["id"];

const byName = (a: TeamMember, b: TeamMember) => a.name.localeCompare(b.name, "fr") || a.pokemon.level - b.pokemon.level;
const caughtAt = (member: TeamMember) => Date.parse(member.pokemon.createdAt) || 0;
const number = (member: TeamMember) => nationalOf(member.entry?.sourceId ?? member.pokemon.formId) ?? Infinity;

/** The order its trainer gave the PC (`Character.pcOrder`); those not in it yet come first, the latest caught before. */
export function pcOrdered<T extends { id: string; createdAt: string }>(pokemon: readonly T[], order: readonly string[]): T[] {
  const place = new Map(order.map((id, index) => [id, index]));
  return [...pokemon].sort((a, b) => (place.get(a.id) ?? -1) - (place.get(b.id) ?? -1) || (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
}

const ORDERS: Readonly<Record<Exclude<PcSort, "own">, (a: TeamMember, b: TeamMember) => number>> = {
  recent: (a, b) => caughtAt(b) - caughtAt(a),
  old: (a, b) => caughtAt(a) - caughtAt(b),
  level: (a, b) => b.pokemon.level - a.pokemon.level,
  name: () => 0,
  number: (a, b) => (number(a) === number(b) ? a.species.localeCompare(b.species, "fr") : number(a) - number(b)),
  type: (a, b) => a.types.join(" ").localeCompare(b.types.join(" "), "fr"),
};

/** The types of these Pokémon, as the filter of the Pokédex lists them. */
export function pcTypes(members: readonly TeamMember[]): string[] {
  return [...new Set(members.flatMap((member) => member.types.map(getTypeGroup)))].sort((a, b) => a.localeCompare(b, "fr"));
}

/** Those the filters keep, in the order asked; a search finds a nickname or a species as the Pokédex does, the closest names first. */
export function pcShown(members: readonly TeamMember[], query: string, excluded: ReadonlySet<string>, sort: PcSort, order: readonly string[] = []): TeamMember[] {
  const typed = members.filter((member) => excluded.size === 0 || member.types.some((type) => !excluded.has(getTypeGroup(type))));
  const kept = sort === "own"
    ? pcOrdered(typed.map(({ pokemon }) => pokemon), order).map((pokemon) => typed.find((member) => member.pokemon === pokemon)!)
    : typed.sort((a, b) => ORDERS[sort](a, b) || byName(a, b));
  const search = nameSearch(query);
  if (!search) return kept;
  return byRank(kept, ({ name, species, entry }) => bestRank([textRank(name, search), textRank(species, search), entry ? nameRank(entry, search) : null]));
}
