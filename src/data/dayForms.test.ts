import { describe, expect, it } from "vitest";
import { DAY_FORMS, hourForm, hourTypes, isDayNightForm } from "./dayForms";
import workbook from "./pokedex.json";

const entry = (id: string) => workbook.find((pokemon) => pokemon.id === id);

describe("The forms of day and night", () => {
  it("are those of the Pokédex, with their types", () => {
    for (const pair of DAY_FORMS) {
      expect([pair.day, entry(pair.day)?.types, entry(pair.day)?.nameFr]).toEqual([pair.day, pair.dayTypes, expect.stringContaining("jour")]);
      expect([pair.night, entry(pair.night)?.types, entry(pair.night)?.nameFr]).toEqual([pair.night, pair.nightTypes, expect.stringContaining("nuit")]);
      const hp = [pair.day, pair.night].map((id) => entry(id)?.baseStats?.[0]);
      expect([pair.day, pair.hp ?? [hp[0], hp[0]]]).toEqual([pair.day, hp]);
    }
    // Each Pokémon whose name says « de jour » or « de nuit » is in a pair, except the Méga, which only last a fight.
    const named = workbook.filter((pokemon) => !pokemon.id.startsWith("UM") && /\b(de jour|de nuit)\b/.test(pokemon.nameFr));
    expect(named.map((pokemon) => pokemon.id).filter((id) => !isDayNightForm(id))).toEqual([]);
    expect(new Set(DAY_FORMS.map((pair) => pair.day)).size).toBe(29);
  });

  it("follow the hour", () => {
    expect(hourForm("U133J", "f", "jour")).toBe("U133J");
    expect(hourForm("U133J", "f", "nuit")).toBe("U133N");
    expect(hourForm("U133N", "f", "jour")).toBe("U133J");
    // No clock, or a Pokémon like the others: nothing changes.
    expect(hourForm("U133N", "f", null)).toBe("U133N");
    expect(hourForm("U4", "m", "nuit")).toBe("U4");
    // By their names, not their letters.
    expect(entry(hourForm("U958J", "f", "jour"))?.nameFr).toBe("Forgella de jour");
    expect(entry(hourForm("U958N", "f", "nuit"))?.nameFr).toBe("Forgella de nuit");
  });

  it("depend on the sex for Feuforêve, by night", () => {
    expect([hourForm("U200J", "m", "nuit"), hourForm("U200J", "f", "nuit"), hourForm("U200J", null, "nuit")]).toEqual(["U200Nm", "U200Nf", "U200Nm"]);
    expect([hourForm("U200Nf", null, "nuit"), hourForm("U200Nf", "m", "nuit"), hourForm("U200Nf", "f", "jour")]).toEqual(["U200Nf", "U200Nm", "U200J"]);
  });

  it("change their types", () => {
    expect(hourTypes("U133N", ["Normal"])).toEqual(["Normal", "Ténèbres"]);
    expect(hourTypes("U133J", ["Normal"])).toEqual(["Normal", "Fée"]);
    expect(hourTypes("U200Nf", [])).toEqual(["Spectre", "Feu"]);
    expect(hourTypes("U4", ["Feu"])).toEqual(["Feu"]);
  });
});
