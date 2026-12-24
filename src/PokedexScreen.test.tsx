import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import PokedexScreen from "./PokedexScreen";

// The full Pokédex list renders well over a thousand buttons: page-wide
// getByRole("button") queries are very slow in jsdom, so scope them.
const tabs = () => within(screen.getByRole("navigation", { name: "Listes du Pokédex" }));
const habitatList = () => within(screen.getByRole("region", { name: "Liste des habitats" }));
const habitatPanel = () => within(screen.getByRole("region", { name: "Pokémon de l’habitat sélectionné" }));
const selectHabitat = (name: string) => fireEvent.click(habitatList().getByRole("button", { name: new RegExp(name) }));
// Match the French name only: some English names (Ho-Oh) are identical.
const habitatPokemonRow = (name: string) => habitatPanel().queryByText(name, { selector: "strong" })?.closest("button") ?? null;

describe("PokedexScreen", () => {
  afterEach(() => { vi.unstubAllGlobals(); });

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

    const themeButton = screen.getByLabelText("Passer au thème sombre");
    expect(themeButton).toHaveTextContent("🔅");
    fireEvent.click(themeButton);
    expect(container.querySelector(".pokedex-page")).toHaveClass("theme-dark");
    expect(screen.getByLabelText("Passer au thème clair")).toHaveTextContent("🌛");

    fireEvent.click(screen.getByLabelText("Passer en vue Joueur"));
    expect(tabs().queryByRole("button", { name: /^Sinnoh/ })).not.toBeInTheDocument();
  });

  it("returns to the tables when requested", () => {
    const onBack = vi.fn();
    render(<PokedexScreen onBack={onBack} />);
    fireEvent.click(screen.getByText("Retour aux tables"));
    expect(onBack).toHaveBeenCalledOnce();
  });
});
