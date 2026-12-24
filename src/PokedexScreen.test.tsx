import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import PokedexScreen from "./PokedexScreen";
import { setTheme } from "./theme";

// The full Pokédex list renders well over a thousand buttons: page-wide
// getByRole("button") queries are very slow in jsdom, so scope them.
const tabs = () => within(screen.getByRole("navigation", { name: "Listes du Pokédex" }));
const habitatList = () => within(screen.getByRole("region", { name: "Liste des habitats" }));
const habitatPanel = () => within(screen.getByRole("region", { name: "Pokémon de l’habitat sélectionné" }));
const selectHabitat = (name: string) => fireEvent.click(habitatList().getByRole("button", { name: new RegExp(name) }));
// Match the French name only: some English names (Ho-Oh) are identical.
const habitatPokemonRow = (name: string) => habitatPanel().queryByText(name, { selector: "strong" })?.closest("button") ?? null;

describe("PokedexScreen", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    // Theme and artwork size are kept from one visit to the next: start each test afresh.
    setTheme("light");
    localStorage.clear();
  });

  it("defers the images of both lists until their rows are near, but not the image of the sheet", () => {
    // A browser that never reports any row as near: no list image may be downloaded.
    const scrollAreas: unknown[] = [];
    vi.stubGlobal("IntersectionObserver", class {
      constructor(_callback: IntersectionObserverCallback, options?: IntersectionObserverInit) { scrollAreas.push(options?.root); }
      observe() {}
      unobserve() {}
    });
    const { container } = render(<PokedexScreen onBack={vi.fn()} />);

    const pokedexRows = container.querySelector(".pokedex-list-panel .pokemon-list")!;
    expect(pokedexRows.querySelectorAll(".pokemon-row").length).toBeGreaterThan(1000);
    expect(pokedexRows.querySelector("img.pokemon-list-art")).not.toBeInTheDocument();
    // A single observer for the whole list, measuring against the list's own scroll area.
    expect(scrollAreas).toHaveLength(1);
    expect(scrollAreas[0]).toBe(pokedexRows);

    fireEvent.change(screen.getByRole("searchbox", { name: "Rechercher un Pokémon" }), { target: { value: "Bulbasaur" } });
    fireEvent.click(screen.getByRole("button", { name: /Bulbizarre/ }));
    expect(container.querySelector("img.pokemon-detail-art")).toHaveAttribute("alt", "Bulbizarre");

    fireEvent.click(tabs().getByRole("button", { name: "Par habitat" }));
    selectHabitat("Plaine Conscience");
    const habitatRows = container.querySelector(".habitat-pokemon .pokemon-list")!;
    expect(habitatRows.querySelectorAll(".pokemon-row").length).toBeGreaterThan(10);
    expect(habitatRows.querySelector("img.pokemon-list-art")).not.toBeInTheDocument();
    expect(scrollAreas).toHaveLength(2);
    expect(scrollAreas[1]).toBe(habitatRows);
  });

  it("uses reduced images in the lists and the full image in the sheet", () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} />);
    fireEvent.change(screen.getByRole("searchbox", { name: "Rechercher un Pokémon" }), { target: { value: "Bulbasaur" } });
    expect(container.querySelector("img.pokemon-list-art")?.getAttribute("src")).toMatch(/=s96$/);

    fireEvent.click(screen.getByRole("button", { name: /Bulbizarre/ }));
    expect(container.querySelector("img.pokemon-detail-art")?.getAttribute("src")).toMatch(/\/d\/[^=]+$/);

    fireEvent.click(tabs().getByRole("button", { name: "Par habitat" }));
    selectHabitat("Plaine Conscience");
    expect(habitatPokemonRow("Roucool")?.querySelector("img.pokemon-list-art")?.getAttribute("src")).toMatch(/=s96$/);
  });

  it("fits the page in the window while no Pokémon sheet is open", () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} />);
    const page = container.querySelector(".pokedex-page");
    expect(screen.getByText("Sélectionne un Pokémon pour consulter sa fiche.")).toBeInTheDocument();
    expect(page).toHaveClass("fits-window");
    expect(page).not.toHaveClass("shows-sheet");

    // An open sheet sets the height of the lists, and may be taller than the window: the page scrolls again.
    fireEvent.change(screen.getByRole("searchbox", { name: "Rechercher un Pokémon" }), { target: { value: "Bulbasaur" } });
    fireEvent.click(screen.getByRole("button", { name: /Bulbizarre/ }));
    expect(page).not.toHaveClass("fits-window");
    expect(page).toHaveClass("shows-sheet");

    // Changing tab closes the sheet.
    fireEvent.click(tabs().getByRole("button", { name: "Par habitat" }));
    expect(page).toHaveClass("fits-window");
    selectHabitat("Plaine Conscience");
    fireEvent.click(habitatPokemonRow("Roucool")!);
    expect(page).not.toHaveClass("fits-window");
    expect(page).toHaveClass("shows-sheet");

    // The official tab has no list to fit: it only holds a notice.
    fireEvent.click(tabs().getByRole("button", { name: "Pokémon officiels" }));
    expect(screen.getByText(/ne figurent pas dans le classeur importé/)).toBeInTheDocument();
    expect(page).not.toHaveClass("fits-window");
    expect(page).not.toHaveClass("shows-sheet");
  });

  it("writes the Pokémon count of a habitat in full, with shorter and shorter forms for narrow rows", () => {
    render(<PokedexScreen onBack={vi.fn()} />);
    fireEvent.click(tabs().getByRole("button", { name: "Par habitat" }));

    // Long names used to be given "Pkmn": every habitat is now announced in full.
    const row = habitatList().getByRole("button", { name: /^🌿 Bourg Saint Fines-Herbes \d+ Pokémon$/ });
    const count = row.querySelector("small")!.querySelector("span > span")!.textContent!.replace(" Pokémon", "");
    // The stylesheet shows the first of these that fits beside the name, or none.
    const forms = [...row.querySelectorAll("small span:not(.fitting-text)")].map((form) => form.textContent);
    expect(forms).toEqual([`${count} Pokémon`, `${count} Pkmn`, `${count} Pk`, `${count}P`, count]);
  });

  it("watches the width of the habitat list, to narrow the names that wrap", () => {
    const observed: Element[] = [];
    const disconnect = vi.fn();
    vi.stubGlobal("ResizeObserver", class {
      observe(target: Element) { observed.push(target); }
      disconnect = disconnect;
    });
    render(<PokedexScreen onBack={vi.fn()} />);
    expect(observed).toHaveLength(0);

    fireEvent.click(tabs().getByRole("button", { name: "Par habitat" }));
    expect(observed).toHaveLength(1);
    expect(observed[0]).toBe(screen.getByRole("region", { name: "Liste des habitats" }));

    fireEvent.click(tabs().getByRole("button", { name: /^Uneon/ }));
    expect(disconnect).toHaveBeenCalledOnce();
  });

  it("searches Pokémon names and keeps habitat lookup in its own tab", () => {
    render(<PokedexScreen onBack={vi.fn()} />);

    fireEvent.change(screen.getByRole("searchbox", { name: "Rechercher un Pokémon" }), { target: { value: "Bulbasaur" } });
    expect(screen.getByText("1 Pokémon")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Bulbizarre/ }));
    expect(screen.getByRole("heading", { name: "Bulbizarre" })).toBeInTheDocument();
    expect(screen.getByText("Pente Nue")).toBeInTheDocument();
    expect(screen.queryByText(/Route 8/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Échange avec Crystal/)).not.toBeInTheDocument();
    expect(screen.queryByText("Aucune")).not.toBeInTheDocument();

    fireEvent.click(tabs().getByRole("button", { name: "Par habitat" }));
    expect(screen.getByRole("heading", { name: "Par habitat" })).toBeInTheDocument();
    expect(screen.getByRole("searchbox", { name: "Rechercher un Pokémon ou un habitat" })).toBeInTheDocument();
    expect(habitatList().getByRole("button", { name: /^🏔️ Pente Nue \d+ Pokémon$/ })).toBeInTheDocument();
  });

  it("searches Pokémon inside the selected habitat before filtering habitats", () => {
    render(<PokedexScreen onBack={vi.fn()} />);
    fireEvent.click(tabs().getByRole("button", { name: "Par habitat" }));
    selectHabitat("Plaine Conscience");

    const search = screen.getByRole("searchbox", { name: "Rechercher un Pokémon ou un habitat" });
    fireEvent.change(search, { target: { value: "Roucool" } });
    expect(screen.getByRole("heading", { name: "Plaine Conscience" })).toBeInTheDocument();
    expect(habitatPokemonRow("Roucool")).toBeInTheDocument();

    fireEvent.change(search, { target: { value: "Forêt" } });
    expect(screen.getByRole("heading", { name: "Forêt Alizé" })).toBeInTheDocument();
    expect(habitatList().getAllByRole("button").map((button) => button.textContent ?? ""))
      .toEqual([expect.stringContaining("Forêt Alizé")]);
  });

  it("shows the Sinnoh subset and official-data notice only to a master", () => {
    const playerView = render(<PokedexScreen onBack={vi.fn()} />);
    expect(tabs().queryByRole("button", { name: /^Sinnoh/ })).not.toBeInTheDocument();
    playerView.unmount();

    render(<PokedexScreen onBack={vi.fn()} isMaster />);
    fireEvent.click(tabs().getByRole("button", { name: /^Sinnoh/ }));
    expect(screen.getByText("38 Pokémon")).toBeInTheDocument();
    expect(screen.queryByText("Carmadura de Sinnoh")).not.toBeInTheDocument();
    fireEvent.click(tabs().getByRole("button", { name: "Pokémon officiels" }));
    expect(screen.getByText(/ne figurent pas dans le classeur importé/)).toBeInTheDocument();

    const labels = tabs().getAllByRole("button").map((button) => button.textContent ?? "");
    expect(labels.findIndex((label) => label.startsWith("Pokémon officiels")))
      .toBeLessThan(labels.findIndex((label) => label.startsWith("Pokémon personnalisés")));
  });

  it("shortens embedded Route and Ville habitat labels for players", () => {
    render(<PokedexScreen onBack={vi.fn()} />);
    fireEvent.change(screen.getByRole("searchbox", { name: "Rechercher un Pokémon" }), { target: { value: "Germignon" } });
    fireEvent.click(screen.getByRole("button", { name: /Germignon/ }));

    expect(screen.getByText("Plaine Conscience")).toBeInTheDocument();
    expect(screen.getByText("Coin Plante-au-feu")).toBeInTheDocument();
    expect(screen.queryByText(/Route 1|Ville arène/)).not.toBeInTheDocument();

    fireEvent.click(tabs().getByRole("button", { name: "Par habitat" }));
    const habitats = habitatList().getAllByRole("button").map((button) => button.textContent ?? "");
    expect(habitats.length).toBeGreaterThan(0);
    expect(habitats.some((habitat) => /Route 1|Ville arène/.test(habitat))).toBe(false);
  });

  it("uses type logos in the filter and makes Mega Carmadura a custom Psy/Ghost form", () => {
    render(<PokedexScreen onBack={vi.fn()} isMaster />);
    fireEvent.click(tabs().getByRole("button", { name: /^Pokémon personnalisés/ }));
    fireEvent.change(screen.getByRole("searchbox", { name: "Rechercher un Pokémon" }), { target: { value: "Méga-Carmadura" } });
    fireEvent.click(screen.getByRole("button", { name: /Méga-Carmadura/ }));

    expect(screen.getByRole("heading", { name: "Méga-Carmadura" })).toBeInTheDocument();
    expect(screen.getAllByLabelText("Types : Psy, Spectre")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Filtrer par type" }));
    expect(screen.getByRole("button", { name: "Psy" }).querySelector("img")).toHaveAttribute(
      "src",
      "https://www.pokepedia.fr/images/8/81/Miniature_Type_Psy_EV.png",
    );
  });

  it("groups habitats by area and displays encounter methods", () => {
    render(<PokedexScreen onBack={vi.fn()} />);
    fireEvent.click(tabs().getByRole("button", { name: "Par habitat" }));
    selectHabitat("Coin Plante-au-feu");

    const germignon = habitatPokemonRow("Germignon");
    expect(germignon).toHaveTextContent("Hautes Herbes");
    expect(germignon).toHaveTextContent("Visible");
    expect(germignon).toHaveTextContent("De jour");
    expect(germignon).toHaveTextContent("De nuit");
  });

  it("omits an empty habitat section", () => {
    render(<PokedexScreen onBack={vi.fn()} />);
    fireEvent.change(screen.getByRole("searchbox", { name: "Rechercher un Pokémon" }), { target: { value: "Méga-Florizarre" } });
    fireEvent.click(screen.getByRole("button", { name: /Méga-Florizarre/ }));

    expect(screen.queryByRole("heading", { name: "Habitats" })).not.toBeInTheDocument();
    expect(screen.queryByText("Habitat non renseigné.")).not.toBeInTheDocument();
  });

  it("hides Casino and post-game encounters from players but shows them to masters", () => {
    render(<PokedexScreen onBack={vi.fn()} />);
    fireEvent.click(tabs().getByRole("button", { name: "Par habitat" }));

    selectHabitat("Métropole Igone");
    expect(habitatPokemonRow("Salamèche")).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Passer en vue Meneur"));
    expect(habitatPokemonRow("Salamèche")).toHaveTextContent("Casino");
    selectHabitat("Plaine Conscience");
    expect(habitatPokemonRow("Ho-Oh")).toHaveTextContent("Après la fin du jeu");

    fireEvent.click(screen.getByLabelText("Passer en vue Joueur"));
    expect(habitatPokemonRow("Ho-Oh")).not.toBeInTheDocument();
  });

  it("scales the longest stat bar to Cadavroc's maximum of 320", () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} isMaster />);
    fireEvent.change(screen.getByRole("searchbox", { name: "Rechercher un Pokémon" }), { target: { value: "Cadavroc" } });
    fireEvent.click(screen.getByRole("button", { name: /Cadavroc/ }));

    const bars = container.querySelectorAll(".pokemon-stat-bar i");
    expect(bars[2]).toHaveStyle({ width: "100%" });
    expect(bars[4]).toHaveStyle({ width: "100%" });
  });

  it("links talents and shows level-based stats only to masters", () => {
    const masterView = render(<PokedexScreen onBack={vi.fn()} isMaster />);
    fireEvent.change(screen.getByRole("searchbox", { name: "Rechercher un Pokémon" }), { target: { value: "Salamèche" } });
    fireEvent.click(screen.getByRole("button", { name: /Salamèche/ }));

    expect(screen.getByRole("link", { name: "Intimidation" })).toHaveAttribute("href", "https://www.pokepedia.fr/Intimidation");
    const level = screen.getByRole("slider", { name: "Niveau avec le curseur" });
    fireEvent.change(level, { target: { value: "10" } });
    expect(screen.getByLabelText("Attaque au niveau 10")).toHaveTextContent("19");
    const levelInput = screen.getByRole("spinbutton", { name: "Niveau :" });
    fireEvent.change(levelInput, { target: { value: "20" } });
    expect(level).toHaveValue("20");

    masterView.unmount();
    render(<PokedexScreen onBack={vi.fn()} />);
    fireEvent.change(screen.getByRole("searchbox", { name: "Rechercher un Pokémon" }), { target: { value: "Salamèche" } });
    fireEvent.click(screen.getByRole("button", { name: /Salamèche/ }));
    expect(screen.queryByRole("heading", { name: "Statistiques de base" })).not.toBeInTheDocument();
  });

  it("toggles the role preview and page theme", () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} />);
    // Each toggle re-renders the visible list: use the small custom list to keep it fast.
    fireEvent.click(tabs().getByRole("button", { name: /^Pokémon personnalisés/ }));
    fireEvent.click(screen.getByLabelText("Passer en vue Meneur"));
    expect(tabs().getByRole("button", { name: /^Sinnoh/ })).toBeInTheDocument();

    // The theme belongs to the whole site: it is set on the root element, not on the Pokédex page.
    const themeButton = screen.getByLabelText("Passer au thème sombre");
    expect(themeButton).toHaveTextContent("🔅");
    expect(document.documentElement).not.toHaveClass("theme-dark");
    fireEvent.click(themeButton);
    expect(document.documentElement).toHaveClass("theme-dark");
    expect(container.querySelector(".pokedex-page")).not.toHaveClass("theme-dark");
    expect(screen.getByLabelText("Passer au thème clair")).toHaveTextContent("🌛");
    expect(localStorage.getItem("pokemon-uneon:theme")).toBe("dark");

    fireEvent.click(screen.getByLabelText("Passer en vue Joueur"));
    expect(tabs().queryByRole("button", { name: /^Sinnoh/ })).not.toBeInTheDocument();
  });

  it("no longer shows the name of the site above the title", () => {
    render(<PokedexScreen onBack={vi.fn()} />);
    expect(screen.getByRole("heading", { level: 1, name: "Pokédex" })).toBeInTheDocument();
    expect(screen.queryByText("Pokémon Uneon")).not.toBeInTheDocument();
  });

  it("separates names and identifier with a middle dot, and shows identifiers only to masters", () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} />);
    const search = () => screen.getByRole("searchbox", { name: "Rechercher un Pokémon" });
    const rowText = () => container.querySelector(".pokedex-list-panel .pokemon-list-name")?.textContent;

    fireEvent.change(search(), { target: { value: "Bulbasaur" } });
    expect(rowText()).toBe("Bulbizarre · Bulbasaur");
    expect(search()).toHaveAttribute("placeholder", "Nom français ou anglais");
    fireEvent.click(screen.getByRole("button", { name: /Bulbizarre/ }));
    expect(container.querySelector(".pokedex-detail .eyebrow")).toHaveTextContent(/^Pokémon d’Uneon$/);

    fireEvent.click(screen.getByLabelText("Passer en vue Meneur"));
    expect(rowText()).toBe("Bulbizarre · Bulbasaur · U1");
    expect(search()).toHaveAttribute("placeholder", "Nom français, anglais ou ID");
    expect(container.querySelector(".pokedex-detail .eyebrow")).toHaveTextContent(/^Pokémon d’Uneon · U1$/);
  });

  it("separates the conditions of a habitat with commas, after the names", () => {
    render(<PokedexScreen onBack={vi.fn()} />);
    fireEvent.click(tabs().getByRole("button", { name: "Par habitat" }));
    selectHabitat("Coin Plante-au-feu");
    const germignon = habitatPokemonRow("Germignon")!;
    expect(germignon.querySelector(".pokemon-list-name")?.textContent).toBe("Germignon · Chikorita · Hautes Herbes, Visible, De jour, De nuit");
    expect(germignon).toHaveAttribute("title", "Hautes Herbes, Visible, De jour, De nuit");

    fireEvent.click(screen.getByLabelText("Passer en vue Meneur"));
    expect(habitatPokemonRow("Germignon")!.querySelector(".pokemon-list-name")?.textContent)
      .toBe("Germignon · Chikorita · U152 · Hautes Herbes, Visible, De jour, De nuit");
  });

  it("hides the kind of place before Métropole Igone from players", () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} />);
    const habitats = () => [...container.querySelectorAll(".pokemon-habitats li")].map((line) => line.textContent);
    fireEvent.change(screen.getByRole("searchbox", { name: "Rechercher un Pokémon" }), { target: { value: "Wigglytuff" } });
    fireEvent.click(screen.getByRole("button", { name: /^Grodoudou/ }));
    expect(habitats()).toEqual(["🏙️ Métropole Igone"]);

    fireEvent.click(screen.getByLabelText("Passer en vue Meneur"));
    expect(habitats()).toEqual(["🏙️ Grande ville : Métropole Igone", "Échange avec Crystal si 6 badges"]);
  });

  it("lists the places of the Habitat column that have no sheet of their own, for masters only", () => {
    render(<PokedexScreen onBack={vi.fn()} />);
    fireEvent.click(tabs().getByRole("button", { name: "Par habitat" }));
    const masterZones = { "Colonnes Lance": 4, "Échanges Crystal": 1161, "Repère φ2": 635, Casino: 144, "Hameau de Lait": 910 };
    for (const zone of Object.keys(masterZones)) {
      expect(habitatList().queryByRole("button", { name: new RegExp(zone) })).not.toBeInTheDocument();
    }

    fireEvent.click(screen.getByLabelText("Passer en vue Meneur"));
    for (const [zone, count] of Object.entries(masterZones)) {
      expect(habitatList().getByRole("button", { name: new RegExp(`${zone} ${count} Pokémon$`) })).toBeInTheDocument();
    }

    // What the column says besides the name of the place is kept as the conditions of the encounter.
    selectHabitat("Hameau de Lait");
    expect(habitatPokemonRow("Bulbizarre")).toHaveTextContent("Bulbizarre · Bulbasaur · U1 · Zone Glace : Patinoire");
    selectHabitat("Échanges Crystal");
    expect(habitatPokemonRow("Bulbizarre")).toHaveTextContent("Bulbizarre · Bulbasaur · U1 · 6 badges");
    selectHabitat("Casino");
    expect(habitatPokemonRow("Salamèche")).toHaveTextContent("Métropole Igone");
    selectHabitat("Colonnes Lance");
    expect(habitatPanel().getByText("4 Pokémon")).toBeInTheDocument();
    expect(habitatPokemonRow("Dialga fatigué")).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Passer en vue Joueur"));
    expect(habitatList().queryByRole("button", { name: /Colonnes Lance/ })).not.toBeInTheDocument();
  });

  it("sizes the artwork of the lists with a slider, and remembers the size", () => {
    const first = render(<PokedexScreen onBack={vi.fn()} />);
    fireEvent.change(screen.getByRole("searchbox", { name: "Rechercher un Pokémon" }), { target: { value: "Bulbasaur" } });
    const slider = () => screen.getByRole("slider", { name: "Taille des vignettes" });
    const page = (view: typeof first) => view.container.querySelector<HTMLElement>(".pokedex-page")!;
    const listImage = (view: typeof first) => view.container.querySelector("img.pokemon-list-art")!;
    expect(slider()).toHaveValue("40");
    expect(page(first).style.getPropertyValue("--list-art-size")).toBe("40px");
    expect(listImage(first).getAttribute("src")).toMatch(/=s96$/);

    // Larger artwork asks Google for a larger reduced image, to stay sharp.
    fireEvent.change(slider(), { target: { value: "80" } });
    expect(page(first).style.getPropertyValue("--list-art-size")).toBe("80px");
    expect(listImage(first).getAttribute("src")).toMatch(/=s192$/);
    first.unmount();

    const second = render(<PokedexScreen onBack={vi.fn()} />);
    expect(slider()).toHaveValue("80");
    expect(page(second).style.getPropertyValue("--list-art-size")).toBe("80px");
  });

  it("puts the artwork beside the first information of the sheet, with its buttons under it", () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} />);
    fireEvent.change(screen.getByRole("searchbox", { name: "Rechercher un Pokémon" }), { target: { value: "Bulbasaur" } });
    fireEvent.click(screen.getByRole("button", { name: /Bulbizarre/ }));

    const intro = container.querySelector(".pokedex-detail .pokemon-detail-intro")!;
    const figure = intro.querySelector(".pokemon-detail-figure")!;
    expect(intro).toContainElement(screen.getByRole("heading", { level: 2, name: "Bulbizarre" }));
    expect(intro).toContainElement(screen.getByText("Évolution :"));
    expect([...figure.children].map((child) => child.className)).toEqual(["pokemon-detail-art-wrap", "artwork-toggles"]);
    expect(within(figure.querySelector<HTMLElement>(".artwork-toggles")!).getByRole("button", { name: "Version chromatique" })).toBeInTheDocument();
    expect(within(figure.querySelector<HTMLElement>(".artwork-toggles")!).getByRole("button", { name: "Version attaquante" })).toBeInTheDocument();
    // Habitats and type matchups stay under the artwork, on the full width.
    expect(intro).not.toContainElement(screen.getByRole("heading", { name: "Habitats" }));
  });

  it("returns to the tables when requested", () => {
    const onBack = vi.fn();
    render(<PokedexScreen onBack={onBack} />);
    fireEvent.click(screen.getByText("Retour aux tables"));
    expect(onBack).toHaveBeenCalledOnce();
  });
});
