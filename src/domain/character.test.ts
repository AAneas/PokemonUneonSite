import { describe, expect, it } from "vitest";
import { cleanMoves, cleanSheet, diceOutcome, drawSex, emptySheet, hpText, keptNickname, missingFields, movesByLevel, pokemonName, POSSIBLE_STARTING_LEVELS, restsAt, rollD1000, sexOptions, SHINY_ROLL, showsStats, speciesName, startingLevel, withStarter } from "./character";

// The rules of the characters (DOCUMENT_CODAGE.md, §14, S14, I.7), as the database applies them too.

describe("the rules of the characters", () => {
  it("starts the first Pokémon at the level of the scenario of the table, the campaign without a table", () => {
    expect([startingLevel("prologue2"), startingLevel("prologue1"), startingLevel("campagne")]).toEqual([1, 2, 5]);
    expect(startingLevel(null)).toBe(5);
    expect(startingLevel(undefined)).toBe(5);
    expect(POSSIBLE_STARTING_LEVELS).toEqual([1, 2, 5]);
  });

  it("keeps the known fields of a sheet, trimmed and cut to their length", () => {
    const sheet = cleanSheet({
      name: `  ${"N".repeat(70)}  `, age: " 12 ans ", height: 140, heightCm: 140.4, gender: "dragon", story: "Une histoire.", encounter: "", origin: "R1",
      illustration: " https://exemple.org/a.png ", shell: "v2", password: "jamais", starter: { pokemonId: "0001" }, tableId: "x",
    }, false);
    // The meeting and the place of the first Pokémon are no longer kept; the height is a number of centimetres
    // (decisions of 26/12/2026).
    expect(sheet).toEqual({
      name: "N".repeat(60), age: "12 ans", gender: "indetermine", story: "Une histoire.",
      illustration: "https://exemple.org/a.png", shell: "v2", heightCm: 140,
    });
    // Nothing but an object is a sheet; the shell is the v1 until the player changes it.
    expect(cleanSheet(null, false)).toStrictEqual({
      name: "", age: "", gender: "indetermine", story: "", illustration: "", shell: "v1", heightCm: null,
    });
    expect(cleanSheet({ heightCm: 20 }, false).heightCm).toBeNull();
    expect(cleanSheet({ heightCm: "150" }, false).heightCm).toBeNull();
  });

  it("names a Pokémon without nickname by its species alone", () => {
    expect(speciesName("Miaouss mâle")).toBe("Miaouss");
    expect(speciesName("Évoli de jour")).toBe("Évoli");
    expect(speciesName("Raichu d'Alola")).toBe("Raichu");
    expect(speciesName("Mucuscule de Sinnoh")).toBe("Mucuscule");
    // Its first word only, as the official games write the species; two for the few official names of two words.
    expect(speciesName("Magicarpe de rivière femelle")).toBe("Magicarpe");
    expect(speciesName("Rhinocorne brisé")).toBe("Rhinocorne");
    expect(speciesName("Ho-Oh")).toBe("Ho-Oh");
    expect(speciesName("Nidoran♂")).toBe("Nidoran");
    expect(speciesName("Nidoran femelle")).toBe("Nidoran");
    expect(["M. Mime de Galar", "Mime Jr.", "Mime Jr", "M. Glaquette", "Mlle Mime"].map(speciesName))
      .toEqual(["M. Mime", "Mime Jr.", "Mime Jr", "M. Glaquette", "Mlle Mime"]);
    expect(pokemonName("", "Wattouat femelle")).toBe("Wattouat");
    expect(keptNickname("Miaouss", "Miaouss mâle")).toBe("");
  });

  it("keeps the first Pokémon, the table and the Nuzlocke mode during the creation only", () => {
    const table = "8F14E45F-CEEA-467F-A0E6-7B3C5D2E1F00";
    const draft = cleanSheet({
      name: "Iris", nuzlocke: true, tableId: table,
      starter: { pokemonId: " 0004 ", nickname: " Flammèche ", sex: "x", region: "Alola", shiny: "oui", extra: 1 },
    }, true);
    expect(draft).toMatchObject({ name: "Iris", nuzlocke: true, tableId: table.toLowerCase() });
    // No region of origin any more: it is told aloud, off the site (decision of 26/12/2026).
    expect(draft.starter).toEqual({ pokemonId: "0004", nickname: "Flammèche", sex: null, shiny: false });
    expect(cleanSheet({ tableId: "pas une table", starter: { pokemonId: "" } }, true)).toMatchObject({ tableId: null, starter: null, nuzlocke: false });
  });

  it("refuses an artwork that is not a web address", () => {
    expect(() => cleanSheet({ illustration: "javascript:alert(1)" }, false)).toThrow("L'illustration doit être une adresse web (https://…), une illustration proposée ou un fichier envoyé.");
    expect(() => cleanSheet({ illustration: "C:/images/iris.png" }, true)).toThrow("adresse web");
    expect(cleanSheet({ illustration: "http://exemple.org/iris.png" }, false).illustration).toBe("http://exemple.org/iris.png");
  });

  it("asks for the name of the trainer and the first Pokémon, and nothing else", () => {
    expect(missingFields(emptySheet())).toEqual(["name", "starter"]);
    expect(missingFields({ ...emptySheet(), name: "   " })).toEqual(["name", "starter"]);
    expect(missingFields(withStarter({ ...emptySheet(), name: "Iris" }, { pokemonId: "0001" }))).toEqual([]);
    expect(missingFields(withStarter({ ...emptySheet(), name: "Iris" }, null))).toEqual(["starter"]);
  });

  it("changes one field of the first Pokémon, keeping the others", () => {
    const sheet = withStarter(emptySheet(), { pokemonId: "0001" });
    expect(sheet.starter).toEqual({ pokemonId: "0001", nickname: "", sex: null, shiny: false });
    expect(withStarter(sheet, { sex: "f" }).starter).toEqual({ pokemonId: "0001", nickname: "", sex: "f", shiny: false });
  });

  it("keeps each move once, four at most, without empty names", () => {
    expect(cleanMoves(["Charge", "", " Charge ", "Rugissement", "Fouet Lianes", "Vampigraine", "Poudre Toxik"])).toEqual(["Charge", "Rugissement", "Fouet Lianes", "Vampigraine"]);
    expect(cleanMoves("Charge")).toEqual([]);
    expect(movesByLevel((level) => level === 1 ? ["Charge"] : ["Charge", "Rugissement"])).toEqual({ 1: ["Charge"], 2: ["Charge", "Rugissement"], 5: ["Charge", "Rugissement"] });
  });

  it("offers the sexes the species may have, both for a Pokémon the official games give no sex", () => {
    expect(sexOptions(null)).toEqual(["m", "f"]);
    expect(sexOptions(0)).toEqual(["m"]);
    expect(sexOptions(1)).toEqual(["f"]);
    expect(sexOptions(0.125)).toEqual(["m", "f"]);
    // Unknown until the official Pokémon are loaded: both.
    expect(sexOptions(undefined)).toEqual(["m", "f"]);
  });

  it("draws the sex nobody chose by the share of females of the species, one chance in two without it", () => {
    expect(drawSex(0.125, () => 0.1)).toBe("f");
    expect(drawSex(0.125, () => 0.2)).toBe("m");
    expect(drawSex(null, () => 0.49)).toBe("f");
    expect(drawSex(undefined, () => 0.5)).toBe("m");
    expect(drawSex(0, () => 0)).toBe("m");
    expect(drawSex(1, () => 0.999)).toBe("f");
  });

  it("drops a nickname that is the name of the species, so that it follows the evolution", () => {
    expect(keptNickname(" bulbizarre ", "Bulbizarre")).toBe("");
    expect(keptNickname(" Bubu ", "Bulbizarre")).toBe("Bubu");
  });

  it("shows the HP in words to a beginner, as numbers from « Confirmé » on and to a game master", () => {
    expect(hpText(null, 20, "debutant", false)).toBe("En pleine forme");
    expect(hpText(8, 20, "debutant", false)).toBe("Fatigué");
    expect(hpText(3, 20, "debutant", false)).toBe("À bout de forces");
    expect(hpText(0, 20, "debutant", false)).toBe("K.O.");
    expect(hpText(8, 20, "confirme", false)).toBe("8 / 20");
    expect(hpText(null, 20, "debutant", true)).toBe("20 / 20");
    expect(hpText(30, 20, "expert", false)).toBe("20 / 20");
  });

  it("shows the statistics to an expert and to a game master only", () => {
    expect(showsStats("debutant", false)).toBe(false);
    expect(showsStats("avance", false)).toBe(false);
    expect(showsStats("expert", false)).toBe(true);
    expect(showsStats("debutant", true)).toBe(true);
  });

  it("rolls a d1000 from 1 to 1000, 777 making a Pokémon shiny", () => {
    expect(rollD1000(() => 0)).toBe(1);
    expect(rollD1000(() => 0.999999)).toBe(1000);
    expect(rollD1000(() => 0.7765)).toBe(SHINY_ROLL);
  });

  it("tells a shiny on the 🌟 and a roll of the Poké Ball above 89 apart from every other roll", () => {
    expect(diceOutcome(1000, 777, "chromaticité")).toBe("shiny");
    expect(diceOutcome(1000, 776, "chromaticité")).toBeNull();
    // A plain die of a thousand faces, or of another size, is not the 🌟.
    expect(diceOutcome(1000, 777, "")).toBeNull();
    expect(diceOutcome(2000, 777, "chromaticité")).toBeNull();
    expect(diceOutcome(100, 90, "capture")).toBe("capture");
    expect(diceOutcome(100, 100, "capture")).toBe("capture");
    expect(diceOutcome(100, 89, "capture")).toBeNull();
    expect(diceOutcome(100, 95, "")).toBeNull();
    // What the journal holds is read as it comes.
    expect(diceOutcome("100", "95", "capture")).toBeNull();
  });

  it("rests at the table where it camps, at any of its own from its sheet, and never as an NPC (V0, step 5)", () => {
    const camper = { npc: false, tableIds: ["t1", "t2"], restingIn: ["t1"] };
    expect([restsAt(camper, "t1"), restsAt(camper, "t2"), restsAt(camper, null)]).toEqual([true, false, true]);
    // From a table it does not play at, as from its sheet.
    expect(restsAt(camper, "t3")).toBe(true);
    expect(restsAt({ ...camper, npc: true }, "t1")).toBe(false);
    expect([restsAt({ ...camper, restingIn: [] }, null), restsAt({ npc: false, tableIds: ["t1"] }, "t1")]).toEqual([false, false]);
  });
});
