import evolutionNumbers from "./evolutions.json";

/**
 * The order of the lists of Pokémon. Uneon lists a family together, at the place of its first species in the
 * national order: Pichu before Pikachu, then Raichu, each form after its species (decision of the author, 26/12/2026).
 * The official Pokémon follow it too, unless « Ordre officiel » is ticked: then every list follows the national numbers.
 */

const EVOLUTIONS = evolutionNumbers as Record<string, number[]>;

/** The national number at the head of an identifier of the workbook or of an official one: "M26X" → 26, "16+1E" → 16. */
export function nationalOf(sourceId: string): number | null {
  const found = /\d+/.exec(sourceId);
  return found ? Number(found[0]) : null;
}

interface Family {
  /** The smallest national number of the family: where it stands in the list. */
  head: number;
  /** How many evolutions from its first stage: Pichu 0, Pikachu 1, Raichu 2. */
  depth: number;
}

let families: Map<number, Family> | null = null;

/** Each species with its family, from the evolutions of the official games. */
function familyMap(): Map<number, Family> {
  if (families) return families;
  const parent = new Map<number, number>();
  const root = new Map<number, number>();
  const find = (n: number): number => {
    let at = n;
    while (root.has(at) && root.get(at) !== at) at = root.get(at)!;
    return at;
  };
  const join = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) root.set(Math.max(ra, rb), Math.min(ra, rb));
  };
  for (const [from, targets] of Object.entries(EVOLUTIONS)) {
    const source = Number(from);
    if (!root.has(source)) root.set(source, source);
    for (const target of targets) {
      if (!root.has(target)) root.set(target, target);
      if (!parent.has(target)) parent.set(target, source);
      join(source, target);
    }
  }
  const depthOf = (n: number): number => {
    let depth = 0;
    let at = n;
    // A loop in the data would never end: no family is ten stages deep.
    while (parent.has(at) && depth < 10) {
      at = parent.get(at)!;
      depth += 1;
    }
    return depth;
  };
  families = new Map([...root.keys()].map((n) => [n, { head: find(n), depth: depthOf(n) }]));
  return families;
}

/** The place of a species in the order of the families. */
function familyKey(national: number): [number, number, number] {
  const family = familyMap().get(national);
  return family ? [family.head, family.depth, national] : [national, 0, national];
}

function compareKeys(a: readonly number[], b: readonly number[]): number {
  for (let index = 0; index < a.length; index += 1) {
    if (a[index] !== b[index]) return a[index] - b[index];
  }
  return 0;
}

/**
 * The Pokémon in the order of the families (`official` false) or of the national numbers (`official` true). Each keeps
 * its place among those of its species: the forms stay after it, as the data lists them. A Pokémon without a national
 * number keeps its place after the one before it.
 */
export function inPokedexOrder<T extends { sourceId: string }>(pokemon: readonly T[], official: boolean): T[] {
  let last = 0;
  const keyed = pokemon.map((entry, index) => {
    const national = nationalOf(entry.sourceId) ?? last;
    last = national;
    return { entry, key: [...(official ? [national, 0, national] : familyKey(national)), index] };
  });
  return keyed.sort((a, b) => compareKeys(a.key, b.key)).map((item) => item.entry);
}

/** For the tests: forgets the families computed. */
export function resetFamilies(): void {
  families = null;
}
