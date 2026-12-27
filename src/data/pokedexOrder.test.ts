import { describe, expect, it } from "vitest";
import { inPokedexOrder, nationalOf } from "./pokedexOrder";

const ids = (sourceIds: string[]) => sourceIds.map((sourceId) => ({ sourceId }));
const order = (sourceIds: string[], official: boolean) => inPokedexOrder(ids(sourceIds), official).map((item) => item.sourceId);

describe("l'ordre du Pokédex", () => {
  it("lit le numéro national d'un identifiant", () => {
    expect(nationalOf("M26X")).toBe(26);
    expect(nationalOf("16+1E")).toBe(16);
    expect(nationalOf("G25")).toBe(25);
    expect(nationalOf("?")).toBeNull();
  });

  it("range une famille au niveau de son premier Pokémon, chaque forme après son espèce", () => {
    const national = ["25", "G25", "26", "26A", "M26X", "M26Y", "27", "172", "173", "35", "36"];
    expect(order(national, false)).toEqual(["172", "25", "G25", "26", "26A", "M26X", "M26Y", "27", "173", "35", "36"]);
  });

  it("garde l'ordre national quand « Ordre officiel » est coché", () => {
    expect(order(["172", "25", "G25", "26", "M26X", "27"], true)).toEqual(["25", "G25", "26", "M26X", "27", "172"]);
  });

  it("met toutes les évolutions d'Évoli après lui, y compris les plus récentes", () => {
    const sorted = order(["133", "134", "135", "136", "137", "196", "470", "700"], false);
    expect(sorted).toEqual(["133", "134", "135", "136", "196", "470", "700", "137"]);
  });
});
