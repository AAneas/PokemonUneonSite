import { describe, expect, it } from "vitest";
import directions from "./directions.json";
import emojis from "./emojis.json";
import officialData from "./officiels.json";
import workbookData from "./pokedex.json";
import { buildPokedex, type OfficialPokemon } from "./pokemonData";
import { byRank, holdsSearch, isLiteral, looseKey, nameRank, nameSearch, searchKey, textRank } from "./pokemonNames";
import type { PokemonEntry } from "../types/pokemon";

// The whole Pokédex, official Pokémon included: the names in the other languages come with them.
const pokedex = buildPokedex(
  workbookData as PokemonEntry[],
  officialData as unknown as OfficialPokemon[],
  emojis as Record<string, string>,
  directions as Record<string, boolean>,
);

/** What a search finds in the whole Pokédex, in the order of the list: each French name once, with its rank. */
function find(query: string): Array<{ name: string; rank: number }> {
  const search = nameSearch(query);
  if (!search) return [];
  const ranks = new Map(pokedex.map((pokemon) => [pokemon, nameRank(pokemon, search)]));
  const found = byRank(pokedex, (pokemon) => ranks.get(pokemon) ?? null);
  const seen = new Set<string>();
  return found.flatMap((pokemon) => {
    if (seen.has(pokemon.nameFr)) return [];
    seen.add(pokemon.nameFr);
    return [{ name: pokemon.nameFr, rank: ranks.get(pokemon)! }];
  });
}
const names = (query: string) => find(query).map(({ name }) => name);
/** Those that hold the search as typed, and those that only come near it. */
const typed = (query: string) => find(query).filter(({ rank }) => isLiteral(rank)).map(({ name }) => name);
const near = (query: string) => find(query).filter(({ rank }) => !isLiteral(rank)).map(({ name }) => name);

describe("the search of a Pokémon by its name", () => {
  it("leaves out accents, capitals, ligatures and signs", () => {
    expect(searchKey("Évoli")).toBe("evoli");
    expect(searchKey("Fushigisō")).toBe("fushigiso");
    expect(searchKey("Nœunœuf")).toBe("noeunoeuf");
    expect(looseKey("Porygon-Z")).toBe("porygonz");
    expect(looseKey("M. Mime")).toBe("mmime");
    expect(looseKey("Miaouss d'Alola")).toBe("miaoussdalola");
    expect(nameSearch("   ")).toBeNull();

    expect(typed("porygon z")).toEqual(["Porygon-Z"]);
    expect(typed("PORYGONZ")).toEqual(["Porygon-Z"]);
    expect(typed("m mime")[0]).toBe("M. Mime");
    expect(typed("hooh")[0]).toBe("Ho-Oh");
    expect(typed("ho oh")[0]).toBe("Ho-Oh");
    expect(typed("type 0")).toEqual(["Type:0"]);
    expect(typed("evoli-de jour")).toEqual(["Évoli de jour"]);
    // A search made of signs only is looked for as it is.
    expect(typed("-").length).toBeGreaterThan(10);
    expect(typed("-")).toContain("Porygon-Z");
    expect(typed("-")).not.toContain("Pikachu");
  });

  it("lists the name itself first, then those that start with the search, those that hold it, and the near ones last", () => {
    // Under four letters, nothing but the names that hold the search.
    const mew = find("mew");
    expect(mew.every(({ rank }) => isLiteral(rank))).toBe(true);
    expect(mew[0].name).toBe("Mew");
    expect(names("mew").indexOf("Mewtwo")).toBeGreaterThan(names("mew").indexOf("Mew Gigamax"));
    expect(names("mew").indexOf("Méga-Mew")).toBeGreaterThan(names("mew").indexOf("Mewtwo"));
    expect(names("mwe")).toEqual([]);

    // From four letters: Mewtwo starts with « mewt », Méga-Mewtwo holds it, and Mew is one key away.
    expect(names("mewt").slice(0, 4)).toEqual(["Mewtwo", "Méga-Mewtwo X", "Méga-Mewtwo Y", "Méga-Mewtwo"]);
    expect(typed("mewt")).not.toContain("Mew");
    expect(near("mewt")).toContain("Mew");

    // A form bears the names of its species: the species and its forms come together.
    expect(names("miaouss").slice(0, 2)).toEqual(["Miaouss", "Miaouss d'Alola"]);
    expect(find("miaouss").every(({ rank }) => rank === 0)).toBe(true);
  });

  it("puts the names in the language of the site first, then the English ones, then the other languages, at equal closeness", () => {
    // « Golem » is the English name of Grolem: the name itself, before the French names that start with it or hold it.
    const golem = names("golem");
    expect(golem[0]).toBe("Grolem");
    expect(golem.indexOf("Golemastoc")).toBeGreaterThan(golem.indexOf("Grolem d'Alola"));
    expect(golem.indexOf("Gringolem")).toBeGreaterThan(golem.indexOf("Golemastoc"));

    // « char »: the French names that start with it, then the English ones (Charmander is Salamèche), then those
    // that hold it elsewhere.
    const char = find("char");
    const rankOf = (name: string) => char.find((found) => found.name === name)?.rank;
    expect(rankOf("Charmina")).toBe(3);
    expect(rankOf("Salamèche")).toBe(4);
    expect(rankOf("Dracaufeu")).toBe(4);
    expect(names("char").indexOf("Salamèche")).toBeGreaterThan(names("char").indexOf("Charmina"));
    // Four letters and a name that only starts nearly the same: none is brought (« Chapignon », « Carapuce »…).
    expect(near("char")).toEqual([]);
    expect(near("evol")).toEqual([]);
    expect(near("saur")).toEqual([]);

    // In another language: the German « Bisasam », the Japanese « フシギダネ ».
    expect(find("Bisasam")).toEqual([{ name: "Bulbizarre", rank: 2 }]);
    expect(find("bisa")[0]).toEqual({ name: "Bulbizarre", rank: 5 });
    expect(find("フシギダネ")[0]).toEqual({ name: "Bulbizarre", rank: 2 });
    expect(find("이상해씨")[0]).toEqual({ name: "Bulbizarre", rank: 2 });
  });

  it("finds the names heard the same in their language", () => {
    // The example asked for: « ck » is « k », the « h » is silent, « au » is « o », the last « s » is silent.
    expect(names("Drakos")).toEqual(["Draco", "Drackhaus", "Krakos"]);
    expect(typed("Drakos")).toEqual([]);

    // French.
    expect(names("Dracofeu")[0]).toBe("Dracaufeu");
    expect(names("Dracofeux")[0]).toBe("Dracaufeu");
    expect(names("Salamaiche")).toEqual(["Salamèche"]);
    expect(names("Bulbisar")).toEqual(["Bulbizarre"]);
    expect(names("Filali")[0]).toBe("Phyllali");
    expect(names("Tortenk")[0]).toBe("Tortank");
    expect(names("Lempéroi")).toEqual(["Lampéroie"]);
    expect(names("Jermignon")).toEqual(["Germignon"]);
    expect(names("Karapus")).toEqual(["Carapuce"]);
    expect(names("Akali")[0]).toBe("Aquali");
    expect(names("Rondoudoux")).toEqual(["Rondoudou"]);
    expect(names("Evoly")[0]).toBe("Évoli");
    expect(names("Aivoli")[0]).toBe("Évoli");
    expect(names("Pikatchu")[0]).toBe("Pikachu");
    // English: « ph » and « f », « ck » and « k », « ee » and « i », doubled letters.
    expect(names("Fantump")).toEqual(["Brocélôme"]);
    expect(names("Pikipeck")).toEqual(["Picassaut"]);
    expect(names("Eevi")[0]).toBe("Évoli");
    expect(names("Charizzard")[0]).toBe("Dracaufeu");
    // German: « ae » for « ä ».
    expect(names("Maehikel")[0]).toBe("Cabriolaine");
    // Japanese in Latin letters: « Fushigidane ».
    expect(names("Husigidane")).toEqual(["Bulbizarre"]);
    // Sounds that are not the same: « saint » is not « zen ».
    expect(names("saint")).toEqual([]);
  });

  it("forgives one wrong key from four letters, two from seven", () => {
    // A letter missing, added, replaced, and two neighbours swapped.
    for (const typo of ["Bulbzarre", "Bulbiazarre", "Bulbixarre", "Bulbiazrre"]) expect(names(typo)).toEqual(["Bulbizarre"]);
    // Two wrong keys in a long name.
    expect(names("Bublizarer")).toEqual(["Bulbizarre"]);
    // One only in a short one.
    expect(names("Evloi")[0]).toBe("Évoli");
    expect(names("Evlio")).toEqual([]);
    expect(names("Mewto")[0]).toBe("Mewtwo");
    expect(names("Miaosus")[0]).toBe("Miaouss");
    // In another language too, and in other letters: one kana is wrong.
    expect(names("Tapu Kokko")).toEqual(["Tokorico"]);
    expect(names("フシギダメ")[0]).toBe("Bulbizarre");
    // A number has no near name.
    expect(names("0157")).toEqual([]);
    expect(nameSearch("0157")).toMatchObject({ typos: 0, startTypos: 0 });
    expect(nameSearch("bulb")).toMatchObject({ typos: 1, startTypos: 0 });
    expect(nameSearch("bulbiz")).toMatchObject({ typos: 1, startTypos: 1 });
    expect(nameSearch("bulbiza")).toMatchObject({ typos: 2, startTypos: 1 });
    expect(nameSearch("bulbizarr")).toMatchObject({ typos: 2, startTypos: 2 });
  });

  it("finds a name still being typed: its start heard the same, and from six letters its start one key away", () => {
    // « Drako » is Draco and Drackhaus, and the start of Dracaufeu and Dracolosse as they are heard.
    const drako = names("Drako");
    expect(drako.slice(0, 2)).toEqual(["Draco", "Drackhaus"]);
    expect(drako).toContain("Dracaufeu");
    expect(drako).toContain("Dracolosse");
    expect(near("kara")).toEqual(expect.arrayContaining(["Carapuce", "Carabaffe"]));
    expect(names("Fila")).toEqual(expect.arrayContaining(["Phyllali", "Filentrappe"]));
    // The start heard the same comes before a whole name two keys away.
    const dracofe = names("Dracofe");
    expect(dracofe[0]).toBe("Dracaufeu");
    expect(dracofe.indexOf("Draco")).toBeGreaterThan(dracofe.indexOf("Dracaufeu"));

    // A wrong key at the start of a longer name: not under six letters.
    expect(names("bulbz")).toEqual([]);
    expect(names("bulbza")).toContain("Bulbizarre");
    expect(names("Karap")).toEqual(["Carapuce", "Carapagos"]);
  });

  it("compares the first words of a name with the search as it does a whole name", () => {
    const search = (query: string) => nameSearch(query)!;
    // Heard the same, one key away: « Miaouss mâle » has no other name before the official Pokémon are downloaded.
    expect(textRank("Miaouss mâle", search("Myaousse"))).toBe(12);
    expect(textRank("Miaouss mâle", search("Miaosus"))).toBe(12);
    expect(textRank("Évoli de jour", search("Evloi"))).toBe(12);
    expect(textRank("Évoli de jour", search("Evlio"))).toBeNull();
    // The whole name comes before: « Miaous mal » is « Miaouss mâle ».
    expect(textRank("Miaouss mâle", search("Miaous mal"))).toBe(9);
    // Short first words are not compared: « meta » is not « Méga », nor « tape » « Tapu ».
    expect(textRank("Méga-Dracaufeu", search("meta"))).toBeNull();
    expect(textRank("Tapu Koko", search("tape"))).toBeNull();
    expect(near("meta").filter((name) => name.startsWith("Méga-"))).toEqual([]);
    expect(names("Myaousse")).toEqual(expect.arrayContaining(["Miaouss", "Miaouss mâle", "Miaouss femelle"]));
  });

  it("finds a later word of a name the same way", () => {
    // « Méga-Dracaufeu », of the workbook, is not its species: found by its second word.
    expect(names("Dracofeu")).toContain("Méga-Dracaufeu");
    expect(names("Méga Dracofeu")[0]).toBe("Méga-Dracaufeu");
    expect(names("mâles")).toContain("Miaouss mâle");
    expect(names("de jours")).toContain("Évoli de jour");
    expect(names("alolla")).toContain("Raichu d'Alola");
    expect(names("gigamaxe")).toContain("Pikachu Gigamax");
  });

  it("ranks a name that is not that of a Pokémon of the Pokédex, and tells whether a text holds the search", () => {
    const search = (query: string) => nameSearch(query)!;
    expect(textRank("Évoli", search("evoli"))).toBe(0);
    expect(textRank("Évoli", search("evo"))).toBe(3);
    expect(textRank("Évoli", search("voli"))).toBe(6);
    expect(isLiteral(textRank("Évoli", search("Evloi")))).toBe(false);
    expect(textRank("Évoli", search("Evloi"))).not.toBeNull();
    expect(textRank("Évoli", search("pika"))).toBeNull();
    expect(isLiteral(null)).toBe(false);

    expect(holdsSearch("Coin Plante-au-feu", search("plante au feu"))).toBe(true);
    expect(holdsSearch("Coin Plante-au-feu", search("PLANTEAUFEU"))).toBe(true);
    expect(holdsSearch("Forêt Alizé", search("foret alize"))).toBe(true);
    // Only as typed: a habitat has no near name.
    expect(holdsSearch("Forêt Alizé", search("forret"))).toBe(false);
  });
});
