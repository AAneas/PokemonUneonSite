/**
 * The French names of the Pokémon of the workbook, for what names a Pokémon by its identifier only: the journal of the
 * tables notes the wild Pokémon met and caught by their form (migration 0011). Loaded at first need, never with the
 * first page: the Pokédex of the workbook weighs.
 */

export type NameOf = (formId: string) => string | undefined;

let loading: Promise<NameOf> | null = null;

/** The names, once loaded; out of reach (no network), none: the texts then say « un Pokémon ». */
export function loadSpeciesNames(): Promise<NameOf> {
  loading ??= import("./pokemonData").then(
    ({ workbookPokedex }) => {
      const names = new Map(workbookPokedex.map((pokemon) => [pokemon.id, pokemon.nameFr]));
      return (formId: string) => names.get(formId);
    },
    () => {
      loading = null;
      return () => undefined;
    },
  );
  return loading;
}
