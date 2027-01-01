import { describe, expect, it } from "vitest";
import type { SeenFighter } from "../domain/combat/sharedBattle";
import type { Encounter, SharedBattle } from "../types";
import { inSight } from "./sight";

// What the scanner has before it (V0, step 7): in what order, and what it does not see.

const fighter = (id: string, side: SeenFighter["side"], changes: Partial<SeenFighter> = {}): SeenFighter => ({
  id, name: `${id} sauvage`, side, level: 5, species: "U1", place: "terrain", statuses: [], stages: [], tags: [], ...changes,
});
const battle = (id: string, mine: string[], fighters: SeenFighter[], changes: Partial<SharedBattle> = {}): SharedBattle =>
  ({ id, mine, ended: false, encounterId: null, shown: { fighters }, ...changes }) as unknown as SharedBattle;
const met = { id: "rencontre", state: "active", formId: "U4", level: 3, sex: "f", shiny: true, types: ["Feu"], typesKnown: true } as unknown as Encounter;
const keys = (...given: Parameters<typeof inSight>) => inSight(...given).map((one) => one.key);

describe("the Pokémon in sight of the scanner", () => {
  it("begins with the Pokémon of the character and its opponent, then the encounter, then the fights of the others", () => {
    const others = battle("autre", [], [fighter("x", "joueurs", { owner: "noe" }), fighter("y", "adversaires")]);
    const own = battle("mien", ["iris"], [fighter("a", "joueurs", { owner: "noe" }), fighter("b", "adversaires"), fighter("c", "joueurs", { owner: "iris" })]);
    expect(keys({ encounter: met, battles: [others, own] })).toEqual(["mien c", "mien b", "mien a", "rencontre", "autre y", "autre x"]);
    expect(inSight({ encounter: null, battles: [own] }).map((one) => one.side)).toEqual(["own", "opponent", "ally"]);
  });

  it("counts the wild Pokémon of an encounter once: where it fights", () => {
    const fight = battle("combat", ["iris"], [fighter("sauvage", "adversaires", { species: "U4" })], { encounterId: "rencontre" });
    expect(keys({ encounter: met, battles: [fight] })).toEqual(["combat sauvage"]);
    // Once the fight is over, it may still be there.
    expect(keys({ encounter: met, battles: [{ ...fight, ended: true }] })).toEqual(["rencontre"]);
    expect(keys({ encounter: { ...met, state: "fled" }, battles: [] })).toEqual([]);
  });

  it("does not see who is in reserve or K.O., nor who hides in the air, under the ground or under the water", () => {
    const fight = battle("combat", ["iris"], [
      fighter("vole", "adversaires", { tags: ["Prépare Vol (hors d'atteinte)"] }), fighter("attend", "adversaires", { place: "réserve" }), fighter("ko", "joueurs", { place: "ko" }),
      fighter("prépare", "adversaires", { tags: ["Prépare Lance-Soleil"] }),
    ]);
    expect(inSight({ encounter: null, battles: [fight] }).map(({ key, hidden }) => [key, hidden])).toEqual([["combat vole", true], ["combat prépare", false]]);
  });

  it("knows the types only of what the character has already seen", () => {
    expect(inSight({ encounter: met, battles: [] })[0]).toMatchObject({ types: ["Feu"], name: null, species: "U4", shiny: true, sex: "f" });
    expect(inSight({ encounter: { ...met, typesKnown: false, types: [] }, battles: [] })[0].types).toBeUndefined();
    const fight = battle("combat", [], [fighter("a", "adversaires"), fighter("b", "adversaires", { types: ["Plante"], art: "U1-mega" })]);
    expect(inSight({ encounter: null, battles: [fight] }).map(({ types, art }) => [types, art])).toEqual([[undefined, "U1"], [["Plante"], "U1-mega"]]);
  });
});
