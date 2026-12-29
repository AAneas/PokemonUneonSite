import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import PokedexScreen from "./PokedexScreen";
import { resetOfficials } from "./data/pokemonData";
import { endUserSession } from "./userData";

// Official Pokémon written for these tests: the first ones read from Poképédia are neither legendary, nor
// without sex, nor of a single sex, and none is lighter than a kilogram or taller than ten metres.
vi.mock("./data/officiels.json", () => {
  const noNames = { ja: null, jaRomaji: null, de: null, ko: null, it: null, es: null, pt: null, zhYue: null, zhCmn: null };
  const official = (id: string, nameFr: string, more: Record<string, unknown>) => ({
    id, national: Number(id), form: null, nameFr, nameEn: nameFr, names: noNames, types: ["Normal"], abilities: ["Pression"],
    hiddenAbility: null, evolution: null, description: null, baseStats: [50, 50, 50, 50, 50, 50], eggGroups: ["Terrestre"],
    captureRate: 45, legendary: false, page: `https://www.pokepedia.fr/${nameFr}`, artwork: null, shinyArtwork: null, ...more,
  });
  return {
    default: [
      official("0092", "Fantominus", { heightCm: 130, massG: 100, femaleRatio: 0.5, eggGroups: ["Amorphe"], captureRate: 190 }),
      // The Chinese names: the Mandarin one is written "traditional / simplified". Those of Leveinard are borrowed from
      // Porygon2, which has two simplified writings, and those of Wailord from Étourvol, whose Cantonese name is another.
      official("0106", "Kicklee", {
        heightCm: 150, massG: 49_800, femaleRatio: 0, eggGroups: ["Humanoïde"],
        names: { ...noNames, zhYue: "飛腿郎", zhCmn: "飛腿郎 / 飞腿郎" },
      }),
      official("0113", "Leveinard", {
        heightCm: 110, massG: 34_600, femaleRatio: 1, eggGroups: ["Fée"], captureRate: 30,
        names: { ...noNames, zhYue: "多邊獸Ⅱ", zhCmn: "多邊獸Ⅱ / 多边兽Ⅱ / 多边兽２型" },
      }),
      official("0150", "Mewtwo", {
        heightCm: 200, massG: 122_000, femaleRatio: null, eggGroups: ["Inconnu"], captureRate: 3, legendary: true,
        names: { ...noNames, ja: "ミュウツー", jaRomaji: "Mewtwo", de: "Mewtu", zhCmn: "超夢 / 超梦" },
      }),
      official("0321", "Wailord", {
        heightCm: 1450, massG: 398_000, femaleRatio: 0.5, eggGroups: ["Terrestre", "Aquatique 2"], captureRate: 60,
        names: { ...noNames, zhYue: "姆克兒", zhCmn: "姆克鳥 / 姆克鸟" },
      }),
      // What a page of Poképédia may leave out: the sheet then says nothing of it (9999: no region known either).
      official("9999", "Inconnu des jeux", { heightCm: null, massG: null, eggGroups: [], captureRate: null }),
    ],
  };
});

const tabs = () => within(document.querySelector<HTMLElement>(".pokedex-tabs")!);
const header = () => within(document.querySelector<HTMLElement>(".pokedex-header")!);
const search = (value: string) => fireEvent.change(document.querySelector<HTMLInputElement>('.pokedex-filters input[type="search"]')!, { target: { value } });
const openSheet = (name: string) => {
  search(name);
  fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${name} ·`) }));
};
/** What the sheet says of the species in the official games: each line by its label, with ordinary spaces. */
const speciesFacts = (container: HTMLElement) => Object.fromEntries(
  [...container.querySelectorAll(".pokemon-species > dl > div")].map((line) => [
    line.querySelector("dt")!.textContent,
    line.querySelector("dd")!.textContent!.replace(/\u00a0/g, " "),
  ]),
);
/** The names in the other languages, shown on hover of the English name: the language, then the name. */
const otherNames = (container: HTMLElement) => [...container.querySelectorAll(".other-names .other-name")]
  .map((line) => `${line.querySelector(".flag")!.getAttribute("aria-label")} : ${line.textContent!.replace(/^\S+ /, "")}`);
/** Opens the tab of the official Pokémon and waits for them: they are only downloaded then. */
const openOfficials = async () => {
  fireEvent.click(tabs().getByRole("button", { name: /^Pokémon officiels/ }));
  await waitFor(() => expect(tabs().getByRole("button", { name: /^Pokémon officiels/ })).toHaveTextContent(/^Pokémon officiels 6$/));
};

describe("what the Pokédex says of a species in the official games", () => {
  afterEach(() => {
    localStorage.clear();
    endUserSession();
    cleanup();
    resetOfficials();
  });

  it("writes heights in centimetres or metres, masses in grams or kilograms, and the sexes a Pokémon has", async () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} />);
    await openOfficials();

    // The capture rate is for the game master; a Pokémon that is not legendary has no line to say so.
    openSheet("Fantominus");
    expect(speciesFacts(container)).toEqual({
      Taille: "1,3 m",
      Masse: "100 g",
      "Groupe d’œuf": "Amorphe",
      // Where the games let one get it, after Poképédia (decision of 26/12/2026).
      Régions: "Kanto, Johto, Sinnoh, Hisui, Unys, Kalos, Alola, Galar, Paldea, Septentria, Fiore, Almia, Oblivia, Ransei, Île Trois-Dès",
      Ratio: "♂️ 50 % · ♀️ 50 %",
    });
    expect(container.querySelector(".pokemon-legendary")).not.toBeInTheDocument();
    // No name in another language is known: hovering the English name shows nothing.
    expect(container.querySelector(".other-names")).not.toBeInTheDocument();

    openSheet("Kicklee");
    expect(speciesFacts(container)).toMatchObject({ Taille: "1,5 m", Masse: "49,8 kg", Ratio: "♂️ 100 %" });
    expect(screen.getByLabelText("100 % de mâles, 0 % de femelles")).toBeInTheDocument();
    openSheet("Leveinard");
    expect(speciesFacts(container)).toMatchObject({ Taille: "1,1 m", Masse: "34,6 kg", Ratio: "♀️ 100 %" });
    openSheet("Wailord");
    expect(speciesFacts(container)).toMatchObject({ Taille: "14,5 m", Masse: "398 kg", "Groupes d’œuf": "Terrestre, Aquatique 2" });
  });

  it("tells a legendary Pokémon without sex, with the names known in the other languages", async () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} />);
    await openOfficials();
    openSheet("Mewtwo");
    // Neither the egg group "Inconnu" nor the sexes of a Pokémon without sex: only that it is legendary.
    expect(speciesFacts(container)).toEqual({ Taille: "2 m", Masse: "122 kg", Régions: "Kanto, Sinnoh, Kalos, Alola, Galar, Oblivia, Ransei, Île Trois-Dès" });
    expect(container.querySelector(".pokemon-legendary")).toHaveTextContent(/^Légendaire$/);
    // In the order of the sheet; the Japanese name in katakana, then as registered in Latin letters.
    expect(otherNames(container)).toEqual(["Allemand : Mewtu", "Japonais : ミュウツー (Mewtwo)", "Chinois mandarin : 超夢 / 超梦"]);
  });

  it("does not repeat on the Mandarin line the writing the Cantonese line already gives", async () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} />);
    await openOfficials();
    // "Traditional / simplified", the traditional one being the Cantonese name: the Mandarin line keeps the simplified.
    openSheet("Kicklee");
    expect(otherNames(container)).toEqual(["Chinois cantonais : 飛腿郎", "Chinois mandarin : 飞腿郎"]);
    // Two simplified writings: both are kept.
    openSheet("Leveinard");
    expect(otherNames(container)).toEqual(["Chinois cantonais : 多邊獸Ⅱ", "Chinois mandarin : 多边兽Ⅱ / 多边兽２型"]);
    // The Cantonese name is another one: nothing is left out.
    openSheet("Wailord");
    expect(otherNames(container)).toEqual(["Chinois cantonais : 姆克兒", "Chinois mandarin : 姆克鳥 / 姆克鸟"]);
    // No Cantonese name: the Mandarin line is whole (the same name in both, see Flamiaou in PokedexScreen.test.tsx).
    openSheet("Mewtwo");
    expect(otherNames(container)).toContain("Chinois mandarin : 超夢 / 超梦");
  });

  it("leaves out what is not known of a species", async () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} />);
    await openOfficials();
    openSheet("Inconnu des jeux");
    // Nothing to tell: no section.
    expect(container.querySelector(".pokemon-species")).not.toBeInTheDocument();
    expect(container.querySelector(".other-names")).not.toBeInTheDocument();
  });

  it("tells the game master the same of the Pokémon of Uneon that bears the number of the species, once the official ones are loaded", async () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} isMaster />);
    expect(header().getByLabelText("Passer en vue Joueur")).toBeInTheDocument();
    // The sheet of a Pokémon of Uneon does not download the official Pokémon: their tab does.
    openSheet("Mewtwo");
    expect(container.querySelector(".pokemon-species-source")).not.toBeInTheDocument();
    expect(tabs().getByRole("button", { name: /^Pokémon officiels/ })).toHaveTextContent(/^Pokémon officiels$/);
    await openOfficials();
    fireEvent.click(tabs().getByRole("button", { name: /^Uneon/ }));
    openSheet("Mewtwo");
    expect(container.querySelector(".pokedex-detail .eyebrow")).toHaveTextContent(/^Pokémon d’Uneon · U150 · \S+ ·$/);
    await waitFor(() => expect(container.querySelector(".pokemon-species-source")).toHaveTextContent("D’après Mewtwo (0150), dans les jeux officiels."));
    expect(speciesFacts(container)).toEqual({ Taille: "2 m", Masse: "122 kg", "Taux de capture": "3" });
    expect(container.querySelector(".pokemon-legendary")).toHaveTextContent(/^Légendaire$/);

    // The official games written here have no Mega Evolution of Mewtwo: its size is not known, the rest is.
    openSheet("Méga-Mewtwo");
    expect(speciesFacts(container)).toEqual({ "Taux de capture": "3" });
    expect(container.querySelector(".pokemon-legendary")).toHaveTextContent(/^Légendaire$/);
  });
});
