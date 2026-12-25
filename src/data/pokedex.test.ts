import { describe, expect, it } from "vitest";
import pokemonData from "./pokedex.json";
import type { PokemonEntry } from "../types/pokemon";

const pokedex = pokemonData as PokemonEntry[];

describe("imported special Pokémon forms", () => {
  it("creates distinct requested Mega and Gigantamax entries with their type pairs", () => {
    const expectedForms: Array<[string, string[], string?]> = [
      ["Méga-Carmadura", ["Psy", "Spectre"], "custom"],
      ["Méga-Malvalame", ["Psy", "Spectre"], "custom"],
      ["Méga-Feuvalier", ["Feu", "Insecte"]],
      ["Méga-Étinsecte", ["Feu", "Insecte"]],
      ["Méga-Shinobscur", ["Ténèbres", "Électrique"]],
      ["Méga-Chevaliectre", ["Ténèbres", "Électrique"]],
      ["Méga-Fauchevalier", ["Feu", "Spectre"]],
      ["Méga-Ragnardent", ["Combat", "Dragon"]],
      ["Méga-Dragardien", ["Combat", "Dragon"]],
      ["Méga-Avalance", ["Ténèbres", "Électrique"]],
      ["Méga-Voltecteur", ["Ténèbres", "Électrique"]],
      ["Carmadura Gigamax", ["Psy", "Spectre"]],
      ["Malvalame Gigamax", ["Psy", "Spectre"]],
      ["Feuvalier Gigamax", ["Feu", "Insecte"]],
      ["Étinsecte Gigamax", ["Feu", "Insecte"]],
      ["Shinobscur Gigamax", ["Ténèbres", "Électrique"]],
      ["Chevaliectre Gigamax", ["Ténèbres", "Électrique"]],
      ["Fauchevalier Gigamax", ["Feu", "Spectre"]],
      ["Ragnardent Gigamax", ["Combat", "Dragon"]],
      ["Dragardien Gigamax", ["Combat", "Dragon"]],
      ["Avalance Gigamax", ["Ténèbres", "Électrique"]],
      ["Voltecteur Gigamax", ["Ténèbres", "Électrique"]],
    ];

    for (const [name, types, category] of expectedForms) {
      const pokemon = pokedex.find((entry) => entry.nameFr === name);
      expect(pokemon, name).toBeDefined();
      expect(pokemon?.types, name).toEqual(types);
      if (category) expect(pokemon?.category, name).toBe(category);
    }
  });

  it("splits Mega and Gigantamax Ectoplasma by form and removes the Sinnoh suffix", () => {
    const expectedForms: Array<[string, string[]]> = [
      ["Méga-Ectoplasma", ["Spectre", "Psy"]],
      ["Méga-Ectoplasma glacé", ["Spectre", "Glace"]],
      ["Méga-Ectoplasma enflamé", ["Spectre", "Feu"]],
      ["Méga-Ectoplasma électrifié", ["Spectre", "Électrique"]],
      ["Ectoplasma Gigamax", ["Spectre", "Psy"]],
      ["Ectoplasma Gigamax glacé", ["Spectre", "Glace"]],
      ["Ectoplasma Gigamax enflamé", ["Spectre", "Feu"]],
      ["Ectoplasma Gigamax électrifié", ["Spectre", "Électrique"]],
    ];

    for (const [name, types] of expectedForms) {
      expect(pokedex.find((entry) => entry.nameFr === name)?.types, name).toEqual(types);
    }
    expect(pokedex.some((entry) => entry.nameFr.includes("de Sinnoh"))).toBe(false);
  });

  it("infers English form names and groups the requested Sinnoh species in order", () => {
    const englishNames: Record<string, string> = {
      "Méga-Feuvalier": "Mega Salmaegis",
      "Méga-Ectoplasma glacé": "Mega Gengar (icy)",
      "Ectoplasma Gigamax glacé": "Gigantamax Gengar (icy)",
    };
    for (const [name, englishName] of Object.entries(englishNames)) {
      expect(pokedex.find((entry) => entry.nameFr === name)?.nameEn, name).toBe(englishName);
    }

    expect(
      pokedex.filter((entry) => entry.category === "sinnoh").slice(-13).map((entry) => entry.nameFr),
    ).toEqual([
      "Ragnardent",
      "Méga-Ragnardent",
      "Ragnardent Gigamax",
      "Avalance",
      "Méga-Avalance",
      "Avalance Gigamax",
      "Dragardien",
      "Méga-Dragardien",
      "Dragardien Gigamax",
      "Voltecteur",
      "Méga-Voltecteur",
      "Voltecteur Gigamax",
      "Valcryo",
    ]);
  });

  it("keeps the S of the Pokémon of Sinnoh once in their identifier, as the workbook writes it", () => {
    const sinnoh = pokedex.filter((entry) => entry.category === "sinnoh");
    expect(sinnoh.every((entry) => /^S(?!S)/.test(entry.id))).toBe(true);
    expect(pokedex.find((entry) => entry.id === "S66")).toMatchObject({ sourceId: "S66", nameFr: "Machoc" });
    expect(pokedex.find((entry) => entry.id === "SM248")).toMatchObject({ category: "sinnoh", nameFr: "Méga-Tyranocif" });
    expect(pokedex.find((entry) => entry.id === "S937G")).toMatchObject({ category: "sinnoh", nameFr: "Avalance" });
  });

  it("writes the condition of the zone sheet where the Habitat column disagrees with it, and only there", () => {
    const conditionsOf = (id: string, zone: string) =>
      pokedex.find((entry) => entry.id === id)?.habitats.find((habitat) => habitat.zone === zone)?.conditions;
    // Corrected in the workbook since: the column and the sheets agree everywhere.
    expect(conditionsOf("U938", "Métropole Igone")).toBeUndefined();
    expect(conditionsOf("U475C", "Métropole Igone")).toBeUndefined();
    // In the water by the column, at night in the grass by the sheet: the column no longer adds the water.
    expect(pokedex.find((entry) => entry.id === "U938")?.habitats.find((habitat) => habitat.zone === "Métropole Igone")
      ?.encounters.some((encounter) => encounter.methods.includes("Dans l'eau"))).toBe(false);
    // The sheet of Commune Hiver has no rows in the water: the column says what it does not.
    expect(conditionsOf("U393", "Commune Hiver")).toBeUndefined();
    expect(pokedex.find((entry) => entry.id === "U393")?.habitats.find((habitat) => habitat.zone === "Commune Hiver")
      ?.encounters.some((encounter) => encounter.methods.includes("Dans l'eau"))).toBe(true);
    expect(pokedex.filter((entry) => entry.habitats.some((habitat) => habitat.conditions)).map((entry) => entry.id)).toEqual([]);
  });

  it("meets the Pokémon of Sinnoh in none of the zone sheets of Uneon, even those named as one of Uneon", () => {
    for (const entry of pokedex.filter((pokemon) => pokemon.category === "sinnoh")) {
      expect(entry.habitats.map((habitat) => habitat.zone), entry.id).toEqual(["Sinnoh"]);
    }
  });

  it("uses the supplied Ectoplasma artwork and the transparent local Giratina form", () => {
    const icyEctoplasma = pokedex.find((entry) => entry.id === "U94G");
    expect(icyEctoplasma?.images.shinyDrive).toContain("1VF5MRhlKdKXGRwUnhckcl5fag7rfL_Z9");
    expect(icyEctoplasma?.images.alternateDrive).toContain("13JbAnx1E1jE7kFAujgMpfPb9roJrKJRo");
    expect(icyEctoplasma?.images.shinyAlternateDrive).toContain("1VF5MRhlKdKXGRwUnhckcl5fag7rfL_Z9");

    const originForm = pokedex.find((entry) => entry.id === "U487O+890");
    expect(originForm?.images.localFile).toContain("487+890.2-Giratina");
    expect(originForm?.images.shinyLocalFile).toContain("487+890.3-Giratina");
    expect(originForm?.images.alternateLocalFile).toContain("487+890.4-Giratina");
  });

  it("imports ordered habitat zones with encounter restrictions", () => {
    const germignon = pokedex.find((entry) => entry.nameFr === "Germignon");
    const coin = germignon?.habitats.find((habitat) => habitat.zone === "Coin Plante-au-feu");
    expect(coin?.encounters.flatMap((encounter) => encounter.methods)).toEqual(expect.arrayContaining([
      "Hautes Herbes",
      "Visible",
      "De jour",
      "De nuit",
    ]));

    const salamèche = pokedex.find((entry) => entry.id === "U4");
    expect(salamèche?.habitats.find((habitat) => habitat.zone === "Métropole Igone")?.encounters)
      .toContainEqual({ methods: [], postGame: false, casino: true });

    const hoOh = pokedex.find((entry) => entry.id === "U250");
    expect(hoOh?.habitats.find((habitat) => habitat.zone === "Plaine Conscience")?.encounters
      .every((encounter) => encounter.postGame)).toBe(true);
    expect(pokedex.filter((entry) => entry.category === "sinnoh")
      .every((entry) => entry.habitats.some((habitat) => habitat.zone === "Sinnoh"))).toBe(true);
  });
});
