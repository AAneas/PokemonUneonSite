import { around, distance, grassAt, sameSpot, sectionOf, wildSpots, type Found, type ZoneMap } from "../domain/map/zoneMap";
import type { Encounter, MapSpot, TableMap } from "../types";

/** The characters who fight together, and the encounters they fight. */
export type Fight = NonNullable<TableMap["fights"]>[number];

/** Where the Pokémon of an encounter is for a fight: its section, and the characters there who could fight beside who met it. */
export interface EncounterGround {
  section: string;
  with: string[];
}

/**
 * Where the wild Pokémon of the zone are, and the object on the ground, by their identifiers; an encounter has the place of its Pokémon. Those
 * that nobody met keep theirs, whatever happens around them.
 */
export function wildPlaces(map: ZoneMap, { zone, pokemon = [], ground }: TableMap, active: readonly Encounter[]): Map<string, MapSpot> {
  const here = active.filter((one) => one.zone === zone);
  const known = new Set(pokemon.map(({ id }) => id));
  const found: Found[] = [
    ...pokemon.filter((one) => !one.spot), ...(ground ? [{ id: ground.id }] : []), ...pokemon.filter((one) => one.spot),
    ...here.filter((one) => !known.has(one.visibleId ?? "")),
  ];
  // None is where another one was met either: those left behind stay where they were once the encounters are over.
  const spots = wildSpots(map, found, [...pokemon, ...here].flatMap(({ spot }) => spot ?? []));
  for (const { id, visibleId } of here) {
    const spot = visibleId && known.has(visibleId) ? spots.get(visibleId) : undefined;
    if (spot) spots.set(id, spot);
  }
  return spots;
}

/**
 * Who fights stands around what they met, and who joined them around the first one (sketches of 30/12/2026): `places` changes, the base keeps
 * where they were. Against a trainer, nobody moves.
 */
export function gather(map: ZoneMap, places: Map<string, MapSpot>, fights: readonly Fight[], active: readonly Encounter[], wild: ReadonlyMap<string, MapSpot>): void {
  const taken = fights.flatMap(({ encounters }) => encounters.flatMap((id) => wild.get(id) ?? []));
  for (const { characters, encounters } of fights) {
    const foes = active.filter((one) => encounters.includes(one.id) && wild.has(one.id));
    if (foes.length === 0) continue;
    const own = new Map(characters.map((id) => [id, foes.find((one) => one.metBy === id)]));
    for (const id of characters.filter((one) => places.has(one)).sort((a, b) => Number(own.get(b) !== undefined) - Number(own.get(a) !== undefined) || a.localeCompare(b))) {
      const spot = around(map, wild.get((own.get(id) ?? foes[0]).id)!, taken.length + 1).find((one) => !taken.some((other) => sameSpot(one, other)));
      if (!spot) continue;
      taken.push(spot);
      places.set(id, spot);
    }
  }
}

/** How near to a Pokémon a character is beside it, in steps. */
const BESIDE = 2;

/** The ground of each encounter. `free`: who could still come and fight; they stand beside its Pokémon, or in the same tall grass. */
export function groundsOf(map: ZoneMap, active: readonly Encounter[], wild: ReadonlyMap<string, MapSpot>, places: ReadonlyMap<string, MapSpot>, free: readonly string[]): Map<string, EncounterGround> {
  const grass = new Map(free.map((id) => [id, places.has(id) ? grassAt(map, places.get(id)!) : null]));
  return new Map(active.flatMap((one) => {
    const at = wild.get(one.id);
    if (!at) return [];
    const section = sectionOf(map, one, at);
    const near = (id: string) => (places.has(id) && distance(places.get(id)!, at) <= BESIDE) || (grass.get(id) !== null && section === `herbes ${grass.get(id)}`);
    return [[one.id, { section, with: free.filter(near) }] as const];
  }));
}
