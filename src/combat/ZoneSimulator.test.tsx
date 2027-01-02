import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import CombatScreen from "../CombatScreen";

const SLOW = { timeout: 8000 };

/** The page of the trial fight, on one of the tabs of the zones. */
async function open(tab: string, field: string) {
  render(<CombatScreen onBack={() => undefined} />);
  fireEvent.click(screen.getByRole("tab", { name: tab }));
  return screen.findByRole("combobox", { name: field }, SLOW);
}
const pick = (name: string, value: string) => fireEvent.change(screen.getByRole("combobox", { name }), { target: { value } });

describe("the zones for the game master (29/12/2026)", () => {
  afterEach(() => vi.restoreAllMocks());

  it("draws encounters of a place: the die, the chromatic one and the object left", async () => {
    const zone = await open("❗ Rencontres", "Lieu");
    expect(within(zone).getAllByRole("option").map((option) => option.textContent)).toEqual([
      "🌿 Bourg Saint Fines-Herbes", "⛺️ Plaine Conscience", "🏕️ Coin Plante-au-feu", "🌲 Forêt Alizé",
      "👷🏼‍♂️ Regroupement Chantier", "⛏️ Mine de rien", "🏙️ Métropole Igone", "🌃 Cité Les Viseurs", "☃️ Commune Hiver",
    ]);
    pick("Lieu", "V1");
    pick("Milieu", "herbes");
    pick("Saison", "printemps-ete");
    pick("Nombre", "3");
    // Every die at its highest: beyond the last range with the Capstick, the type sought; 1000 on the d1000.
    vi.spyOn(Math, "random").mockReturnValue(0.99999);
    fireEvent.click(screen.getByRole("button", { name: "🎲 Lancer" }));
    const met = () => within(within(screen.getByRole("region", { name: "Pokémon rencontrés" })).getByRole("list")).getAllByRole("listitem");
    expect(met()).toHaveLength(3);
    expect(met()[0]).toHaveTextContent(/Chromaticité : 1000 \/ 1000/);
    expect(met()[0]).toHaveTextContent(/Objet laissé : .+ 309 \/ 309/);
    expect(within(met()[0]).queryByTitle("Chromatique")).toBeNull();
    expect(met()[0]).not.toHaveTextContent("zone bonus");

    pick("Type cherché au Capstick", "Insecte");
    fireEvent.click(screen.getByRole("checkbox", { name: "Charme Chroma" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Titre Dénicheur" }));
    pick("Nombre", "1");
    fireEvent.click(screen.getByRole("button", { name: "🎲 Lancer" }));
    expect(met()).toHaveLength(1);
    expect(met()[0]).toHaveTextContent("zone bonus du Capstick");
    expect(within(met()[0]).getByTitle(/Insecte/)).toBeInTheDocument();
    expect(within(met()[0]).getByTitle("Chromatique")).toBeInTheDocument();
    expect(met()[0]).toHaveTextContent("309 puis 309 / 309");
    // The Pokémon of the place, with their chance; those of the type sought stand out.
    expect(document.querySelectorAll(".zone-table tr[data-sought]").length).toBeGreaterThan(0);
  }, 20000);

  it("adds to the tall grass the range of the rare Pokémon of the title Pokéfan, and marks them", async () => {
    await open("❗ Rencontres", "Lieu");
    pick("Lieu", "R1");
    pick("Milieu", "herbes");
    pick("Moment", "jour");
    pick("Saison", "automne-hiver");
    pick("Nombre", "1");
    const die = () => Number(/^Dé à (\d+) faces/.exec(screen.getByText(/^Dé à \d+ faces/).textContent!)![1]);
    const faces = die();
    const marked = () => screen.queryAllByTitle("Rare, pour le titre Pokéfan").map((star) => star.closest("td")!.textContent!);
    expect(screen.queryByText(/titre Pokéfan :/)).toBeNull();
    expect(marked()).toEqual([]);
    fireEvent.click(screen.getByRole("checkbox", { name: "Titre Pokéfan" }));
    expect(screen.getByText(/^Dé à/)).toHaveTextContent(`Dé à ${faces} faces, ${faces + Math.round(faces / 6)} avec le titre Pokéfan : les derniers résultats donnent un Pokémon rare (⭐ dans la liste).`);
    expect(marked()).toHaveLength(14);
    expect(marked()).toEqual(expect.arrayContaining([expect.stringContaining("Roucarnage ⭐"), expect.stringContaining("Shaymin ⭐")]));
    vi.spyOn(Math, "random").mockReturnValue(0.99999);
    fireEvent.click(screen.getByRole("button", { name: "🎲 Lancer" }));
    const drawn = within(within(screen.getByRole("region", { name: "Pokémon rencontrés" })).getByRole("list")).getByRole("listitem");
    expect(drawn).toHaveTextContent(`Dé : ${faces + Math.round(faces / 6)} / ${faces + Math.round(faces / 6)} · zone bonus du titre Pokéfan`);
    // Under water, the title does nothing.
    pick("Milieu", "eau");
    expect(screen.queryByText(/titre Pokéfan :/)).toBeNull();
    expect(marked()).toEqual([]);
  }, 20000);

  it("lists the objects the Pokémon of a zone leave, and rolls them", async () => {
    await open("🎁 Drops", "Lieu");
    pick("Lieu", "V1");
    expect(screen.getByRole("row", { name: /^1 à 53 17,2 % 🫐 Baie Oran/ })).toBeInTheDocument();
    // The line of the workbook that only told there are CT to buy is no object (31/12/2026).
    expect(screen.queryByText(/CT \(diverses\)/)).toBeNull();
    vi.spyOn(Math, "random").mockReturnValue(0);
    pick("Nombre", "2");
    fireEvent.click(screen.getByRole("button", { name: "🎲 Lancer" }));
    const drawn = within(screen.getByRole("region", { name: "Objets tirés" })).getAllByRole("listitem");
    expect(drawn.map((line) => line.textContent)).toEqual(["🫐 Baie Oran 1 / 309", "🫐 Baie Oran 1 / 309"]);
  }, 20000);

  it("shows the places and the shops of a zone, the prices accepted and what is left to set", async () => {
    await open("🏪 Magasins", "Lieu");
    pick("Lieu", "V3");
    expect(screen.getByRole("region", { name: "Boutique" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Musée" })).toBeInTheDocument();
    fireEvent.change(screen.getByRole("searchbox", { name: "Rechercher un objet" }), { target: { value: "poke ball" } });
    expect(within(screen.getByRole("region", { name: "Boutique" })).getByRole("row", { name: /^🔴 Poké Ball 200 PtdR/ })).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Musée" })).getByText("Aucun objet de ce nom.")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("searchbox", { name: "Rechercher un objet" }), { target: { value: "" } });
    pick("Lieu", "V4");
    // The prices of the CT the workbook leaves out were accepted (29/12/2026): none is an estimate.
    expect(screen.getByRole("row", { name: /CT Soin 3.600 PtdR/ })).toBeInTheDocument();
    expect(screen.queryByText(/^≈/)).toBeNull();
    expect(screen.queryByText("à fixer")).toBeNull();
    expect(screen.getByRole("row", { name: /Motisma 10.000 PtdR Un Pokémon de niveau 25, sous sa forme de base$/ })).toBeInTheDocument();
    expect(screen.getByRole("row", { name: /Motisma chromatique 50.000 PtdR Un Pokémon de niveau 25, sous sa forme de base, chromatique$/ })).toBeInTheDocument();
    pick("Lieu", "V8");
    expect(screen.getByText("Aucun magasin dans le classeur pour ce lieu.")).toBeInTheDocument();
  }, 20000);
});
