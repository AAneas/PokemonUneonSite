import { describe, expect, it } from "vitest";
import directions from "./directions.json";
import emojis from "./emojis.json";
import officialData from "./officiels.json";
import { buildPokedex, parseSourceId, pokedex, type OfficialPokemon } from "./pokemonData";
import type { PokemonEntry } from "../types/pokemon";

const NO_NAMES = { ja: null, jaRomaji: null, de: null, ko: null, it: null, es: null, pt: null, zhYue: null, zhCmn: null };

/** A Pokémon of the workbook, as scripts/import_pokedex.py writes it: "U" before its identifier there. */
function workbookEntry(sourceId: string, nameFr = "Pokémon", category: PokemonEntry["category"] = "uneon"): PokemonEntry {
  return {
    id: `U${sourceId}`, sourceId, category, nameFr, nameEn: null, types: ["Feu"], ability: null, starterAbility: null,
    evolution: null, movement: null, description: null, habitat: null, habitats: [], baseStats: null,
    alternateBaseStats: [], baseStatsRaw: null,
    images: {
      localFile: null, shinyLocalFile: null, alternateLocalFile: null, shinyAlternateLocalFile: null,
      drive: null, shinyDrive: null, alternateDrive: null, shinyAlternateDrive: null,
    },
    sourceRow: 1,
  };
}

/** An official Pokémon, as scripts/import_officiels.py writes it. */
function official(id: string, nameFr: string, more: Partial<OfficialPokemon> = {}): OfficialPokemon {
  return {
    id, national: Number(/\d+/.exec(id)![0]), form: null, nameFr, nameEn: null, names: NO_NAMES, types: ["Feu"],
    abilities: ["Brasier"], hiddenAbility: null, evolution: null, description: null, baseStats: [45, 65, 40, 60, 40, 70],
    heightCm: 100, massG: 10_000, eggGroups: ["Terrestre"], femaleRatio: 0.5, captureRate: 45, legendary: false,
    page: `https://www.pokepedia.fr/${nameFr}`, artwork: null, shinyArtwork: null, ...more,
  };
}

const flamiaou = official("0725", "Flamiaou", {
  nameEn: "Litten", hiddenAbility: "Intimidation", evolution: "Nv17 → Matoufeu", description: "Il se renferme sur lui-même.",
  heightCm: 40, massG: 4300, femaleRatio: 0.125, names: { ...NO_NAMES, de: "Flamiau" },
  artwork: { url: "https://www.pokepedia.fr/images/8/8e/Flamiaou-SL.png", width: 1635 },
  shinyArtwork: { url: "https://www.pokepedia.fr/images/8/86/Sprite_0725_chromatique_HOME.png", width: 512 },
});
const florizarre = official("0003", "Florizarre", { heightCm: 200, massG: 100_000, eggGroups: ["Monstrueux", "Végétal"], femaleRatio: 0.125 });
const megaFlorizarre = official("M0003", "Méga-Florizarre", { form: "Méga", heightCm: 240, massG: 155_500, captureRate: 3 });
const florizarreGigamax = official("G0003", "Florizarre Gigamax", { form: "Gigamax", heightCm: 2400, massG: null, heightIsMinimum: true });
const dracaufeu = official("0006", "Dracaufeu", { heightCm: 170, massG: 90_500 });
const megaDracaufeuX = official("MX0006", "Méga-Dracaufeu X", { form: "Méga X", heightCm: 170, massG: 110_500 });
const megaDracaufeuY = official("MY0006", "Méga-Dracaufeu Y", { form: "Méga Y", heightCm: 170, massG: 100_500 });
const caninos = official("0058", "Caninos", { heightCm: 70, massG: 19_000, femaleRatio: 0.25, captureRate: 190 });
const caninosDeHisui = official("0058H", "Caninos de Hisui", { form: "Hisui", heightCm: 80, massG: 22_700 });
const mewtwo = official("0150", "Mewtwo", { femaleRatio: null, legendary: true, eggGroups: ["Inconnu"], captureRate: 3 });
const officials = [florizarre, megaFlorizarre, florizarreGigamax, dracaufeu, megaDracaufeuX, megaDracaufeuY, caninos, caninosDeHisui, mewtwo, flamiaou];

describe("parseSourceId", () => {
  it("reads the national number in an identifier of the workbook, and the letters written around it", () => {
    expect(parseSourceId("725")).toEqual({ prefix: "", national: 725, suffix: "" });
    expect(parseSourceId("M3")).toEqual({ prefix: "M", national: 3, suffix: "" });
    expect(parseSourceId("G59m")).toEqual({ prefix: "G", national: 59, suffix: "m" });
    expect(parseSourceId("58fG")).toEqual({ prefix: "", national: 58, suffix: "fG" });
    expect(parseSourceId("S757")).toEqual({ prefix: "S", national: 757, suffix: "" });
    // A number the workbook is not sure of.
    expect(parseSourceId("1026 ?")).toEqual({ prefix: "", national: 1026, suffix: "" });
  });

  it("finds no species in the Pokémon that only Uneon has, nor in those made of several species", () => {
    for (const sourceId of ["778+1", "37-1", "M87f+1", "936/937", "935+1&697", "487O+890", ""]) {
      expect(parseSourceId(sourceId), sourceId).toBeNull();
    }
  });
});

describe("buildPokedex", () => {
  const build = (workbook: PokemonEntry[], emojiOf: Record<string, string> = {}, directionOf: Record<string, boolean> = {}) =>
    buildPokedex(workbook, officials, emojiOf, directionOf);
  /** What a Pokémon of the workbook is told of its species: found by its own identifier, not the official one. */
  const speciesOf = (sourceId: string, category: PokemonEntry["category"] = "uneon") =>
    build([workbookEntry(sourceId, "Pokémon", category)]).find((pokemon) => pokemon.id === `U${sourceId}`)!.species;

  it("lists the official Pokémon before those of the workbook, as entries of the Pokédex", () => {
    const built = build([workbookEntry("725", "Flamiaou")]);
    expect(built.map((pokemon) => pokemon.id)).toEqual([...officials.map((pokemon) => pokemon.id), "U725"]);
    expect(built.find((pokemon) => pokemon.id === "0725")).toMatchObject({
      sourceId: "725",
      category: "official",
      nameFr: "Flamiaou",
      nameEn: "Litten",
      types: ["Feu"],
      ability: "Brasier",
      hiddenAbility: "Intimidation",
      starterAbility: null,
      evolution: "Nv17 → Matoufeu",
      description: "Il se renferme sur lui-même.",
      habitats: [],
      baseStats: [45, 65, 40, 60, 40, 70],
      page: "https://www.pokepedia.fr/Flamiaou",
      images: {
        drive: null,
        localFile: null,
        wiki: { url: "https://www.pokepedia.fr/images/8/8e/Flamiaou-SL.png", width: 1635 },
        shinyWiki: { url: "https://www.pokepedia.fr/images/8/86/Sprite_0725_chromatique_HOME.png", width: 512 },
      },
      species: {
        officialId: "0725", officialName: "Flamiaou", heightCm: 40, heightIsMinimum: false, massG: 4300,
        eggGroups: ["Terrestre"], femaleRatio: 0.125, captureRate: 45, legendary: false, names: { de: "Flamiau" },
      },
    });
  });

  it("writes the talents of an official Pokémon as the workbook writes several talents", () => {
    const talents = (abilities: string[]) => buildPokedex([], [official("0125", "Élektek", { abilities })], {}, {})[0].ability;
    expect(talents(["Statik"])).toBe("Statik");
    expect(talents(["Statik", "Esprit Vital"])).toBe("Statik ; Esprit Vital");
    expect(talents([])).toBeNull();
  });

  it("keeps the number of an official Pokémon without its leading zeros for the search, with the marks of its form", () => {
    const sourceIds = Object.fromEntries(build([]).map((pokemon) => [pokemon.id, pokemon.sourceId]));
    expect(sourceIds).toMatchObject({ "0003": "3", M0003: "M3", G0003: "G3", MX0006: "MX6", "0058H": "58H", "0150": "150", "0725": "725" });
    expect(buildPokedex([], [official("1000", "Gromago"), official("0100", "Voltorbe")], {}, {}).map((pokemon) => pokemon.sourceId))
      .toEqual(["1000", "100"]);
  });

  it("gives a Pokémon of the workbook what its species is in the official games, by its national number", () => {
    expect(speciesOf("725")).toMatchObject({ officialId: "0725", officialName: "Flamiaou", heightCm: 40, massG: 4300, femaleRatio: 0.125 });
    // A male, a female or a form of Uneon: as its species, never as a regional form of the official games.
    expect(speciesOf("58m")).toMatchObject({ officialId: "0058", officialName: "Caninos", heightCm: 70, massG: 19_000, captureRate: 190 });
    expect(speciesOf("58fG")).toMatchObject({ officialId: "0058", heightCm: 70 });
    // A Pokémon of Sinnoh too.
    expect(speciesOf("S725", "sinnoh")).toMatchObject({ officialId: "0725", heightCm: 40 });
    // A Pokémon without sex, a legendary one.
    expect(speciesOf("150")).toMatchObject({ femaleRatio: null, legendary: true, eggGroups: ["Inconnu"], captureRate: 3 });
  });

  it("gives a Mega Evolution or a Gigantamax form the size of the official one, when the games have exactly one", () => {
    // Egg groups, sexes and capture rate stay those of the species: a form is caught and hatches as its species.
    expect(speciesOf("M3")).toMatchObject({
      officialId: "0003", officialName: "Florizarre", heightCm: 240, heightIsMinimum: false, massG: 155_500,
      eggGroups: ["Monstrueux", "Végétal"], captureRate: 45,
    });
    expect(speciesOf("G3")).toMatchObject({ officialId: "0003", heightCm: 2400, heightIsMinimum: true, massG: null });
    // Dracaufeu has two Mega Evolutions, Flamiaou none, and Kyogre-Omega ("O382") is another kind of form: no size.
    expect(speciesOf("M6")).toMatchObject({ officialId: "0006", heightCm: null, heightIsMinimum: false, massG: null });
    expect(speciesOf("M725")).toMatchObject({ officialId: "0725", heightCm: null, massG: null });
    expect(speciesOf("G725")).toMatchObject({ heightCm: null, massG: null });
    // "SM3": a Mega Evolution of Sinnoh, as the workbook now writes the Pokémon of Sinnoh.
    expect(speciesOf("SM3", "sinnoh")).toMatchObject({ officialId: "0003", heightCm: 240, massG: 155_500 });
    expect(speciesOf("SG3", "sinnoh")).toMatchObject({ officialId: "0003", heightCm: 2400, heightIsMinimum: true });
    expect(speciesOf("O3")).toMatchObject({ officialId: "0003", heightCm: null, massG: null, eggGroups: ["Monstrueux", "Végétal"] });
  });

  it("leaves a Pokémon without official species as it is", () => {
    // Only Uneon has it, its species was not read yet, or only a form of its species was.
    expect(speciesOf("778+1")).toBeUndefined();
    expect(speciesOf("4")).toBeUndefined();
    const onlyAForm = buildPokedex([workbookEntry("58m")], [caninosDeHisui], {}, {});
    expect(onlyAForm.find((pokemon) => pokemon.id === "U58m")?.species).toBeUndefined();
    expect(build([workbookEntry("778+1", "Attaqui")]).at(-1)).toEqual(workbookEntry("778+1", "Attaqui"));
  });

  it("tells an unknown share of females from a Pokémon without sex", () => {
    const { femaleRatio, ...caninosOfUnknownSexes } = caninos;
    const built = buildPokedex([workbookEntry("58m"), workbookEntry("150")], [caninosOfUnknownSexes, mewtwo], {}, {});
    expect(femaleRatio).toBe(0.25);
    expect(built.find((pokemon) => pokemon.id === "U58m")?.species).not.toHaveProperty("femaleRatio");
    expect(built.find((pokemon) => pokemon.id === "0058")?.species).not.toHaveProperty("femaleRatio");
    expect(built.find((pokemon) => pokemon.id === "U150")?.species).toHaveProperty("femaleRatio", null);
  });

  it("adds the emoji of each Pokémon and the direction of its artwork, by its identifier", () => {
    const built = build(
      [workbookEntry("725", "Flamiaou"), workbookEntry("726", "Matoufeu")],
      { U725: "🐈", "0725": "🐱" },
      { U725: true, "0725": false },
    );
    const entry = (id: string) => built.find((pokemon) => pokemon.id === id)!;
    expect(entry("U725")).toMatchObject({ emoji: "🐈", facesRight: true });
    expect(entry("0725")).toMatchObject({ emoji: "🐱", facesRight: false });
    // Neither an emoji nor a direction noted: nothing is made up.
    expect(entry("U726")).not.toHaveProperty("emoji");
    expect(entry("U726")).not.toHaveProperty("facesRight");
    expect(entry("0003")).not.toHaveProperty("emoji");
  });

  it("ignores a direction that is not true or false", () => {
    const built = build([workbookEntry("725")], {}, { U725: "droite" } as unknown as Record<string, boolean>);
    expect(built.find((pokemon) => pokemon.id === "U725")).not.toHaveProperty("facesRight");
  });
});

describe("the Pokédex of the site", () => {
  const all = officialData as OfficialPokemon[];
  const ids = new Set(pokedex.map((pokemon) => pokemon.id));

  it("never has the same identifier twice, official Pokémon included", () => {
    expect(ids.size).toBe(pokedex.length);
    expect(pokedex.filter((pokemon) => pokemon.category === "official")).toHaveLength(all.length);
  });

  it("numbers each official Pokémon on four digits, with the marks of its form", () => {
    for (const pokemon of all) {
      const match = /^([A-Z]*)(\d{4})([A-Za-z]*)$/.exec(pokemon.id);
      expect(match, pokemon.id).not.toBeNull();
      expect(Number(match![2]), pokemon.id).toBe(pokemon.national);
      // The species itself has neither mark nor form.
      expect(pokemon.form === null, pokemon.id).toBe(match![1] === "" && match![3] === "");
    }
    // Each form comes with its species.
    const species = new Set(all.filter((pokemon) => pokemon.form === null).map((pokemon) => pokemon.national));
    expect(all.filter((pokemon) => !species.has(pokemon.national)).map((pokemon) => pokemon.id)).toEqual([]);
  });

  it("has what the sheet of each official Pokémon shows", () => {
    for (const pokemon of all) {
      const { id } = pokemon;
      expect(pokemon.nameFr, id).toBeTruthy();
      expect(pokemon.nameEn, id).toBeTruthy();
      expect(pokemon.page, id).toMatch(/^https:\/\/www\.pokepedia\.fr\/\S+$/);
      expect(pokemon.types.length, id).toBeGreaterThanOrEqual(1);
      expect(pokemon.types.length, id).toBeLessThanOrEqual(2);
      expect(pokemon.abilities.length, id).toBeGreaterThanOrEqual(1);
      expect(pokemon.baseStats, id).toHaveLength(6);
      expect(pokemon.baseStats!.every((stat) => Number.isInteger(stat) && stat > 0 && stat <= 255), id).toBe(true);
      expect(pokemon.heightCm, id).toBeGreaterThan(0);
      // Nobody weighed a Gigantamax Pokémon.
      if (pokemon.form === "Gigamax") expect(pokemon.massG, id).toBeNull();
      else expect(pokemon.massG, id).toBeGreaterThan(0);
      expect(Boolean(pokemon.heightIsMinimum), id).toBe(pokemon.form === "Gigamax");
      expect(pokemon.eggGroups.length, id).toBeGreaterThanOrEqual(1);
      expect(pokemon.captureRate, id).toBeGreaterThanOrEqual(3);
      expect(pokemon.captureRate, id).toBeLessThanOrEqual(255);
      if (typeof pokemon.femaleRatio === "number") {
        expect(pokemon.femaleRatio, id).toBeGreaterThanOrEqual(0);
        expect(pokemon.femaleRatio, id).toBeLessThanOrEqual(1);
      }
      expect(typeof pokemon.legendary, id).toBe("boolean");
      for (const picture of [pokemon.artwork, pokemon.shinyArtwork]) {
        expect(picture?.url, id).toMatch(/^https:\/\/www\.pokepedia\.fr\/images\/[0-9a-f]\/[0-9a-f]{2}\/[^/]+\.png$/);
        expect(picture?.width, id).toBeGreaterThan(0);
      }
    }
  });

  it("only gives an emoji or a direction to Pokémon it lists", () => {
    expect(Object.keys(emojis).filter((id) => !ids.has(id))).toEqual([]);
    expect(Object.keys(directions).filter((id) => !ids.has(id))).toEqual([]);
    expect(Object.values(emojis).every((emoji) => typeof emoji === "string" && emoji.trim() !== "")).toBe(true);
    expect(Object.values(directions).every((facesRight) => typeof facesRight === "boolean")).toBe(true);
  });

  it("joins the species, the emoji and the direction of the Pokémon read first", () => {
    const entry = (id: string) => pokedex.find((pokemon) => pokemon.id === id)!;
    // The user chose a tiger for the official one, a cat for that of Uneon.
    expect(entry("0725")).toMatchObject({ nameFr: "Flamiaou", category: "official", emoji: "🐅", facesRight: false, page: "https://www.pokepedia.fr/Flamiaou" });
    expect(entry("U725")).toMatchObject({ nameFr: "Flamiaou", category: "uneon", emoji: "🐈", facesRight: false });
    expect([entry("U58m").emoji, entry("0058").emoji]).toEqual(["🐶", "🐅"]);
    expect(entry("U725").species).toMatchObject({ officialId: "0725", heightCm: 40, massG: 4300, eggGroups: ["Terrestre"], captureRate: 45, legendary: false });
    expect(entry("U725").page).toBeUndefined();
    // Herbizarre looks right, in the official games as in Uneon.
    expect(entry("0002").facesRight).toBe(true);
    expect(entry("U2").facesRight).toBe(true);
    expect(entry("UM3").species).toMatchObject({ officialName: "Florizarre", heightCm: 240, massG: 155_500 });
    expect(entry("U778+1")).toMatchObject({ nameFr: "Attaqui", emoji: "🎭" });
    expect(entry("U778+1").species).toBeUndefined();
  });
});
