import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import PokedexScreen from "./PokedexScreen";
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
      official("0106", "Kicklee", { heightCm: 150, massG: 49_800, femaleRatio: 0, eggGroups: ["Humanoïde"] }),
      official("0113", "Leveinard", { heightCm: 110, massG: 34_600, femaleRatio: 1, eggGroups: ["Fée"], captureRate: 30 }),
      official("0150", "Mewtwo", {
        heightCm: 200, massG: 122_000, femaleRatio: null, eggGroups: ["Inconnu"], captureRate: 3, legendary: true,
        names: { ...noNames, ja: "ミュウツー", jaRomaji: "Mewtwo", de: "Mewtu", zhCmn: "超夢 / 超梦" },
      }),
      official("0321", "Wailord", { heightCm: 1450, massG: 398_000, femaleRatio: 0.5, eggGroups: ["Terrestre", "Aquatique 2"], captureRate: 60 }),
      // What a page of Poképédia may leave out: the sheet then says nothing of it.
      official("0999", "Inconnu des jeux", { heightCm: null, massG: null, eggGroups: [], captureRate: null }),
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
const otherNames = (container: HTMLElement) => [...container.querySelectorAll(".pokemon-species details dl > div")]
  .map((line) => `${line.querySelector("dt")!.textContent} : ${line.querySelector("dd")!.textContent}`);

describe("what the Pokédex says of a species in the official games", () => {
  afterEach(() => {
    localStorage.clear();
    endUserSession();
  });

  it("writes heights in centimetres or metres, masses in grams or kilograms, and the sexes a Pokémon has", () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} />);
    fireEvent.click(tabs().getByRole("button", { name: /^Pokémon officiels 6$/ }));

    openSheet("Fantominus");
    expect(speciesFacts(container)).toEqual({
      Taille: "1,3 m",
      Masse: "100 g",
      "Groupe d’Œuf": "Amorphe",
      "Ratio Sexe": "♂️ 50 % · ♀️ 50 %",
      "Taux de capture": "190",
      Légendaire: "non",
    });
    // No name in another language is known: the sheet does not offer to show them.
    expect(container.querySelector(".pokemon-species details")).not.toBeInTheDocument();

    openSheet("Kicklee");
    expect(speciesFacts(container)).toMatchObject({ Taille: "1,5 m", Masse: "49,8 kg", "Ratio Sexe": "♂️ 100 %" });
    expect(screen.getByLabelText("100 % de mâles, 0 % de femelles")).toBeInTheDocument();
    openSheet("Leveinard");
    expect(speciesFacts(container)).toMatchObject({ Taille: "1,1 m", Masse: "34,6 kg", "Ratio Sexe": "♀️ 100 %" });
    openSheet("Wailord");
    expect(speciesFacts(container)).toMatchObject({ Taille: "14,5 m", Masse: "398 kg", "Groupes d’Œuf": "Terrestre, Aquatique 2" });
  });

  it("tells a legendary Pokémon without sex, with the names known in the other languages", () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} />);
    fireEvent.click(tabs().getByRole("button", { name: /^Pokémon officiels/ }));
    openSheet("Mewtwo");
    expect(speciesFacts(container)).toEqual({
      Taille: "2 m",
      Masse: "122 kg",
      "Groupe d’Œuf": "Inconnu",
      "Ratio Sexe": "asexué",
      "Taux de capture": "3",
      Légendaire: "oui",
    });
    // In the order of the sheet; the Japanese name in katakana, then as registered in Latin letters.
    expect(otherNames(container)).toEqual(["Allemand : Mewtu", "Japonais : ミュウツー (Mewtwo)", "Chinois mandarin : 超夢 / 超梦"]);
  });

  it("leaves out what is not known of a species", () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} />);
    fireEvent.click(tabs().getByRole("button", { name: /^Pokémon officiels/ }));
    openSheet("Inconnu des jeux");
    expect(speciesFacts(container)).toEqual({ Légendaire: "non" });
    expect(container.querySelector(".pokemon-species details")).not.toBeInTheDocument();
  });

  it("tells the game master the same of the Pokémon of Uneon that bears the number of the species", () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} isMaster />);
    expect(header().getByLabelText("Passer en vue Joueur")).toBeInTheDocument();
    openSheet("Mewtwo");
    expect(container.querySelector(".pokedex-detail .eyebrow")).toHaveTextContent(/^Pokémon d’Uneon · U150$/);
    expect(container.querySelector(".pokemon-species-source")).toHaveTextContent("D’après Mewtwo (0150), dans les jeux officiels.");
    expect(speciesFacts(container)).toEqual({
      Taille: "2 m",
      Masse: "122 kg",
      "Groupe d’Œuf": "Inconnu",
      "Ratio Sexe": "asexué",
      "Taux de capture": "3",
      Légendaire: "oui",
    });

    // The official games written here have no Mega Evolution of Mewtwo: its size is not known, the rest is.
    openSheet("Méga-Mewtwo");
    expect(speciesFacts(container)).toEqual({
      "Groupe d’Œuf": "Inconnu",
      "Ratio Sexe": "asexué",
      "Taux de capture": "3",
      Légendaire: "oui",
    });
  });
});
