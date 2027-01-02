import { describe, expect, it } from "vitest";
import type { SeenFighter } from "../domain/combat/sharedBattle";
import type { Encounter, MapPokemon, SharedBattle } from "../types";
import { inSight, type Sight } from "./sight";

// What the scanner has before it (V0, step 7): in what order, and what it does not see.

const fighter = (id: string, side: SeenFighter["side"], changes: Partial<SeenFighter> = {}): SeenFighter => ({
  id, name: `${id} sauvage`, side, level: 5, species: "U1", place: "terrain", statuses: [], stages: [], tags: [], ...changes,
});
const battle = (id: string, mine: string[], fighters: SeenFighter[], changes: Partial<SharedBattle> = {}): SharedBattle =>
  ({ id, mine, ended: false, encounterId: null, shown: { fighters }, ...changes }) as unknown as SharedBattle;
const met = { id: "rencontre", state: "active", formId: "U4", level: 3, sex: "f", shiny: true, types: ["Feu"], typesKnown: true } as unknown as Encounter;
const look = (given: Partial<Sight>) => inSight({ encounters: [], battles: [], pokemon: [], ...given });
const keys = (given: Partial<Sight>) => look(given).map((one) => one.key);

describe("the Pokémon in sight of the scanner", () => {
  it("begins with the Pokémon of the character and its opponent, then the encounter, then the fights of the others", () => {
    const others = battle("autre", [], [fighter("x", "joueurs", { owner: "noe" }), fighter("y", "adversaires")]);
    const own = battle("mien", ["iris"], [fighter("a", "joueurs", { owner: "noe" }), fighter("b", "adversaires"), fighter("c", "joueurs", { owner: "iris" })]);
    expect(keys({ encounters: [met], battles: [others, own] })).toEqual(["mien c", "mien b", "mien a", "rencontre", "autre y", "autre x"]);
    expect(look({ battles: [own] }).map((one) => one.side)).toEqual(["own", "opponent", "ally"]);
  });

  it("counts the wild Pokémon of an encounter once: where it fights", () => {
    const fight = battle("combat", ["iris"], [fighter("sauvage", "adversaires", { species: "U4" })], { encounterId: "rencontre" });
    expect(keys({ encounters: [met], battles: [fight] })).toEqual(["combat sauvage"]);
    // Once the fight is over, it may still be there.
    expect(keys({ encounters: [met], battles: [{ ...fight, ended: true }] })).toEqual(["rencontre"]);
    expect(keys({ encounters: [{ ...met, state: "fled" }], battles: [] })).toEqual([]);
  });

  it("has those on the map after the encounter, and the one being met once only", () => {
    const pokemon: MapPokemon[] = [
      { id: "v1", formId: "U1", level: 7, sex: "m", shiny: false, types: null }, { id: "v2", formId: "U7", level: 9, sex: null, shiny: true, types: ["Eau"] },
    ];
    expect(keys({ encounters: [met], pokemon, battles: [battle("autre", [], [fighter("x", "joueurs")])] })).toEqual(["rencontre", "v1", "v2", "autre x"]);
    expect(look({ pokemon })[0]).toMatchObject({ from: { pokemonId: "v1" }, side: "wild", species: "U1", level: 7, types: undefined, hidden: false });
    expect(look({ pokemon })[1]).toMatchObject({ sex: null, shiny: true, types: ["Eau"] });
    expect(keys({ encounters: [{ ...met, visibleId: "v1" }], pokemon })).toEqual(["rencontre", "v2"]);
    const fight = battle("combat", ["iris"], [fighter("sauvage", "adversaires")], { encounterId: "rencontre" });
    expect(keys({ encounters: [{ ...met, visibleId: "v1" }], pokemon, battles: [fight] })).toEqual(["v2", "combat sauvage"]);
    expect(keys({ encounters: [{ ...met, visibleId: "v1", state: "ended" }], pokemon })).toEqual(["v1", "v2"]);
  });

  it("has every encounter of the table, and one left behind that is met again once only", () => {
    const his = { ...met, id: "autre", formId: "U7" } as Encounter;
    const pokemon = ["rencontre", "ancienne", "v1"].map((id): MapPokemon => ({ id, formId: "U1", level: 7, sex: "m", shiny: false, types: null }));
    // Run away from, the Pokémon stays on the map under the identifier of its encounter, which is over.
    expect(keys({ encounters: [{ ...met, state: "ended" }, his], pokemon })).toEqual(["autre", "rencontre", "ancienne", "v1"]);
    expect(keys({ encounters: [{ ...met, id: "nouvelle", visibleId: "ancienne" }, his], pokemon })).toEqual(["nouvelle", "autre", "rencontre", "v1"]);
    // A fight may bring several encounters together.
    const fight = battle("combat", ["iris"], [fighter("s1", "adversaires"), fighter("s2", "adversaires")], { encounterId: "rencontre", encounterIds: ["rencontre", "autre"] });
    expect(keys({ encounters: [met, his], battles: [fight] })).toEqual(["combat s1", "combat s2"]);
  });

  it("does not see who is in reserve or K.O., nor who hides in the air, under the ground or under the water", () => {
    const fight = battle("combat", ["iris"], [
      fighter("vole", "adversaires", { tags: ["Prépare Vol (hors d'atteinte)"] }), fighter("attend", "adversaires", { place: "réserve" }), fighter("ko", "joueurs", { place: "ko" }),
      fighter("prépare", "adversaires", { tags: ["Prépare Lance-Soleil"] }),
    ]);
    expect(look({ battles: [fight] }).map(({ key, hidden }) => [key, hidden])).toEqual([["combat vole", true], ["combat prépare", false]]);
  });

  it("knows the types only of what the character has already seen", () => {
    expect(look({ encounters: [met] })[0]).toMatchObject({ types: ["Feu"], name: null, species: "U4", shiny: true, sex: "f" });
    expect(look({ encounters: [{ ...met, typesKnown: false, types: [] }] })[0].types).toBeUndefined();
    const fight = battle("combat", [], [fighter("a", "adversaires"), fighter("b", "adversaires", { types: ["Plante"], art: "U1-mega" })]);
    expect(look({ battles: [fight] }).map(({ types, art }) => [types, art])).toEqual([[undefined, "U1"], [["Plante"], "U1-mega"]]);
  });
});
