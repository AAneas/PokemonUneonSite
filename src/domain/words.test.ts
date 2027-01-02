import { describe, expect, it } from "vitest";
import { listed, ofName, ofNames, thatName } from "./words";

describe("The names in a sentence", () => {
  it("lose the e of « de » and « que » before a vowel, a mute h and a y that sounds like one", () => {
    for (const name of ["Iris", "Évoli", "Âme", "Œuf", "Hugo", "Herbizarre", "Yveltal", "un Pokémon", "Ymphect"]) {
      expect(ofName(name), name).toBe(`d'${name}`);
      expect(thatName(name), name).toBe(`qu'${name}`);
    }
    for (const name of ["Zoé", "Noé", "Yanma", "Yuyu", "Hariyama", "Ho-Oh", "Hurle-Queue", "ce personnage", "🌟 Iris", "« Iris »", "3 Potions"]) {
      expect(ofName(name), name).toBe(`de ${name}`);
      expect(thatName(name), name).toBe(`que ${name}`);
    }
  });

  it("keep the names of the regions as the campaign writes them", () => {
    expect([ofName("Uneon"), ofName("Uneon, saison 2"), ofName("Hisui"), ofName("Unys")]).toEqual(["de Uneon", "de Uneon, saison 2", "de Hisui", "d'Unys"]);
  });

  it("are listed, each after its « de »", () => {
    expect([[], ["Iris"], ["Iris", "Noé"], ["Iris", "Noé", "Zoé"]].map(listed)).toEqual(["", "Iris", "Iris et Noé", "Iris, Noé et Zoé"]);
    expect(ofNames(["Iris", "Noé", "Élio"])).toBe("d'Iris, de Noé et d'Élio");
  });
});
