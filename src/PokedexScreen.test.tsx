import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import PokedexScreen from "./PokedexScreen";
import { startArtworkDirections } from "./artworkDirections";
import officials from "./data/officiels.json";
import { searchKey } from "./data/pokemonNames";
import { resetOfficials, workbookPokedex } from "./data/pokemonData";
import { DEFAULT_SITE_COLOR } from "./palette";
import { setAppliedSpeciesChanges } from "./speciesChanges";
import { setSpeciesProposer } from "./suggestionsDialog";
import { setSiteColor, setTheme } from "./theme";
import { endUserSession, setSpoilers, startUserSession } from "./userData";
import type { UserSettings } from "./types";

// The full Pokédex list renders well over a thousand buttons: page-wide
// getByRole("button") queries are very slow in jsdom, so scope them.
// Each test draws the 1 400 rows of the list, some of them several times: half a minute on a busy computer.
vi.setConfig({ testTimeout: 90_000 });

const tabs = () => within(document.querySelector<HTMLElement>(".pokedex-tabs")!);
// Every tab lists its habitats beside its Pokémon: "Tous" for the whole region of the tab, then each place.
const habitatList = () => within(document.querySelector<HTMLElement>(".habitat-list")!);
const results = () => within(document.querySelector<HTMLElement>(".pokedex-list-panel")!);
const selectHabitat = (name: string) => fireEvent.click(habitatList().getByRole("button", { name: new RegExp(name) }));
const zoneButtons = () => [...document.querySelectorAll<HTMLElement>(".habitat-zones button")];
/** The names of the habitats listed, without their emoji. */
const zoneNames = () => zoneButtons().map((button) => button.querySelector(".habitat-name")!.textContent!.replace(/^\S+ /, ""));
const foldButton = () => habitatList().getByRole("button", { name: "Par habitat" });
/** The habitat whose Pokémon are listed, and how many they are. */
const listTitle = () => document.querySelector<HTMLElement>(".pokedex-list-header h2")!;
const resultCount = () => document.querySelector<HTMLElement>(".pokedex-result-count")!;
// Match the French name only: some English names (Ho-Oh) are identical.
const habitatPokemonRow = (name: string) => results().queryByText(name, { selector: "strong" })?.closest<HTMLElement>(".pokemon-row") ?? null;
// The buttons of the header, without going through the rows of the lists.
const header = () => within(document.querySelector<HTMLElement>(".pokedex-header")!);
const spoilerButton = () => header().getByRole("button", { name: /^Mode spoiler/ });
const searchBox = () => document.querySelector<HTMLInputElement>('.pokedex-filters input[type="search"]')!;
/** Opens the tab of the official Pokémon and waits for them: they are only downloaded then. */
const openOfficials = async () => {
  fireEvent.click(tabs().getByRole("button", { name: /^Pokémon officiels/ }));
  await waitFor(() => expect(screen.queryByText("Chargement des Pokémon officiels…")).not.toBeInTheDocument());
};
const search = (value: string) => fireEvent.change(searchBox(), { target: { value } });
const typeMenu = () => within(screen.getByRole("group", { name: "Filtrer par type" }));
const listedNames = (container: HTMLElement) => [...container.querySelectorAll(".pokemon-list strong")].map((name) => name.textContent);
const sheetImage = (container: HTMLElement) => container.querySelector("img.pokemon-detail-art")?.getAttribute("src");
/** The lines of the "Habitats" section of the sheet, without their emoji. */
const habitatTexts = (container: HTMLElement) => [...container.querySelectorAll(".pokemon-habitats li")]
  .map((line) => [...line.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE).map((node) => node.textContent).join(""));
/** Searches a Pokémon by its French name, opens its sheet and gives the lines of its habitats. */
const habitatsOf = (container: HTMLElement, name: string) => {
  search(name);
  fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${name} ·`) }));
  return habitatTexts(container);
};
/** Opens the sheet of a Pokémon of the tab shown, found by its French name. */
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
/** The button of the sheet that tells which way the artwork faces, and turns it round. */
const directionButton = (container: HTMLElement) =>
  within(container.querySelector<HTMLElement>(".artwork-toggles")!).queryByRole("button", { name: /^Sens de l’illustration/ });
/** Settings kept in memory, as the adapter of the site keeps them for each account. */
function fakeStore(initial: Record<string, UserSettings> = {}) {
  const saved = { ...initial };
  return {
    saved,
    loadUserSettings: async (userId: string) => saved[userId] ?? null,
    saveUserSettings: async (userId: string, settings: UserSettings) => { saved[userId] = settings; },
  };
}

const evolutionText = (el: Element) => [...el.querySelectorAll(".evolution-stage, .evolution-arrow")]
  .map((e) => e.classList.contains("evolution-arrow") ? `→ ${e.querySelector("small")?.textContent ?? ""}`.trim() : e.textContent);

describe("PokedexScreen", () => {
  afterEach(async () => {
    vi.unstubAllGlobals();
    // Theme, colour, artwork size, spoiler mode and captures are kept from one visit to the next: start each test afresh.
    setTheme("light");
    setSiteColor(DEFAULT_SITE_COLOR);
    localStorage.clear();
    endUserSession();
    // The official Pokémon are downloaded again by the next test that needs them, once its screen is gone.
    cleanup();
    resetOfficials();
    // And the species that game masters changed for the whole site.
    setAppliedSpeciesChanges({});
    setSpeciesProposer(null);
    // So are the artworks that a game master turned round.
    await startArtworkDirections({ loadArtworkDirections: async () => ({}), saveArtworkDirection: async () => undefined });
  });

  it("defers the images of the list until its rows are near, in every habitat, but not the image of the sheet", () => {
    // A browser that never reports any row as near: no list image may be downloaded.
    const scrollAreas: unknown[] = [];
    vi.stubGlobal("IntersectionObserver", class {
      constructor(_callback: IntersectionObserverCallback, options?: IntersectionObserverInit) { scrollAreas.push(options?.root); }
      observe() {}
      unobserve() {}
    });
    setSpoilers("shown");
    const { container } = render(<PokedexScreen onBack={vi.fn()} />);

    const pokedexRows = container.querySelector(".pokedex-list-panel .pokemon-list")!;
    expect(pokedexRows.querySelectorAll(".pokemon-row").length).toBeGreaterThan(1000);
    expect(pokedexRows.querySelector("img.pokemon-list-art")).not.toBeInTheDocument();
    // A single observer for the whole list, measuring against the list's own scroll area.
    expect(scrollAreas).toHaveLength(1);
    expect(scrollAreas[0]).toBe(pokedexRows);

    fireEvent.change(screen.getByRole("searchbox", { name: "Rechercher un Pokémon" }), { target: { value: "Bulbasaur" } });
    fireEvent.click(screen.getByRole("button", { name: /^Bulbizarre/ }));
    expect(container.querySelector("img.pokemon-detail-art")).toHaveAttribute("alt", "Bulbizarre");

    // The same list shows the Pokémon of a habitat: their images wait in the same way, with the same observer.
    search("");
    selectHabitat("Plaine Conscience");
    expect(container.querySelector(".pokedex-list-panel .pokemon-list")).toBe(pokedexRows);
    expect(pokedexRows.querySelectorAll(".pokemon-row").length).toBeGreaterThan(10);
    expect(pokedexRows.querySelectorAll(".pokemon-row").length).toBeLessThan(1000);
    expect(pokedexRows.querySelector("img.pokemon-list-art")).not.toBeInTheDocument();
    expect(scrollAreas).toHaveLength(1);
  });

  it("uses reduced images in the lists and the full image in the sheet", () => {
    setSpoilers("shown");
    const { container } = render(<PokedexScreen onBack={vi.fn()} />);
    fireEvent.change(screen.getByRole("searchbox", { name: "Rechercher un Pokémon" }), { target: { value: "Bulbasaur" } });
    expect(container.querySelector("img.pokemon-list-art")?.getAttribute("src")).toMatch(/=s96$/);

    fireEvent.click(screen.getByRole("button", { name: /^Bulbizarre/ }));
    expect(container.querySelector("img.pokemon-detail-art")?.getAttribute("src")).toMatch(/\/d\/[^=]+$/);

    search("");
    selectHabitat("Plaine Conscience");
    expect(habitatPokemonRow("Roucool")?.querySelector("img.pokemon-list-art")?.getAttribute("src")).toMatch(/=s96$/);
  });

  it("fits the page in the window while no Pokémon sheet is open", async () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} />);
    const page = container.querySelector(".pokedex-page");
    expect(screen.getByText("Sélectionne un Pokémon pour consulter sa fiche.")).toBeInTheDocument();
    expect(page).toHaveClass("fits-window");
    expect(page).not.toHaveClass("shows-sheet");

    // An open sheet sets the height of the lists, and may be taller than the window: the page scrolls again.
    fireEvent.change(screen.getByRole("searchbox", { name: "Rechercher un Pokémon" }), { target: { value: "Bulbasaur" } });
    fireEvent.click(screen.getByRole("button", { name: /^Bulbizarre/ }));
    expect(page).not.toHaveClass("fits-window");
    expect(page).toHaveClass("shows-sheet");

    // Another search closes the sheet, and so does another habitat.
    search("");
    expect(page).toHaveClass("fits-window");
    selectHabitat("Plaine Conscience");
    fireEvent.click(within(habitatPokemonRow("Roucool")!).getByRole("button", { name: /^Roucool/ }));
    expect(page).not.toHaveClass("fits-window");
    expect(page).toHaveClass("shows-sheet");
    selectHabitat("Tous");
    expect(page).toHaveClass("fits-window");
    expect(page).not.toHaveClass("shows-sheet");

    // The official tab has the same lists: the page fits the window until one of its sheets is open.
    await openOfficials();
    expect(habitatPokemonRow("Flamiaou")).toBeInTheDocument();
    expect(page).toHaveClass("fits-window");
    expect(page).not.toHaveClass("shows-sheet");
  });

  it("writes the Pokémon count of a habitat in full, with shorter and shorter forms for narrow rows", () => {
    render(<PokedexScreen onBack={vi.fn()} />);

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
    // The list of habitats is open at first (the header is watched too, for the count of the Pokémon).
    expect(observed.filter((target) => target.matches(".habitat-list"))).toEqual([document.querySelector(".habitat-list")]);

    // Folded away, it has no name left to measure.
    fireEvent.click(foldButton());
    expect(disconnect).toHaveBeenCalledOnce();
  });

  it("searches Pokémon names, and lists the habitats beside the Pokémon instead of in a tab of their own", () => {
    render(<PokedexScreen onBack={vi.fn()} />);

    fireEvent.change(screen.getByRole("searchbox", { name: "Rechercher un Pokémon" }), { target: { value: "Bulbasaur" } });
    expect(resultCount()).toHaveTextContent(/^1 Pokémon$/);
    fireEvent.click(screen.getByRole("button", { name: /^Bulbizarre/ }));
    expect(screen.getByRole("heading", { name: "Bulbizarre" })).toBeInTheDocument();
    expect(screen.getByText("Pente Nue")).toBeInTheDocument();
    expect(screen.queryByText(/Route 8/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Échange avec Crystal/)).not.toBeInTheDocument();
    expect(screen.queryByText("Aucune")).not.toBeInTheDocument();

    // No tab of their own any more: the habitats are listed beside the Pokémon, "Tous" first.
    expect(tabs().queryByRole("button", { name: "Par habitat" })).not.toBeInTheDocument();
    expect(habitatList().getByRole("heading", { name: "Par habitat" })).toBeInTheDocument();
    expect(zoneButtons()[0]).toHaveAccessibleName(/Tous 1 Pokémon$/);
    expect(zoneButtons()[0]).toHaveAttribute("aria-pressed", "true");
    expect(listTitle()).toHaveTextContent(/Tous$/);
    // With a search, the counts tell where its Pokémon are found.
    expect(habitatList().getByRole("button", { name: /Pente Nue 1 Pokémon$/ })).toBeInTheDocument();
    expect(habitatList().getByRole("button", { name: /Plaine Conscience 0 Pokémon$/ })).toHaveClass("without-pokemon");
  });

  it("opens the map of the region from the emoji of the habitat, with the Pokémon of the list where they live", () => {
    render(<PokedexScreen onBack={vi.fn()} />);
    search("Roucool");
    // « Tous »: the zones where the Pokémon found live in colour, the others greyed; no sheet open, no Pokémon drawn.
    fireEvent.click(within(listTitle()).getByRole("button", { name: "Voir sur la carte où vivent ces Pokémon" }));
    let map = screen.getByRole("dialog", { name: "Carte de la région : où vivent les Pokémon de la liste" });
    expect(map.querySelector('.region-map-zone[title="Plaine Conscience"]:not(.absent)')).toBeInTheDocument();
    expect(within(map).queryByRole("listitem")).not.toBeInTheDocument();
    expect(map.querySelectorAll(".region-map-zone.absent").length).toBeGreaterThan(0);
    fireEvent.keyDown(document, { key: "Escape" });
    // With the sheet of Roucool open: only its zones are framed, with Roucool alone, as its emoji (mode « Emoji »).
    fireEvent.click(screen.getByRole("button", { name: /^Roucool ·/ }));
    fireEvent.click(within(listTitle()).getByRole("button", { name: "Voir sur la carte où vivent ces Pokémon" }));
    map = screen.getByRole("dialog", { name: "Carte de la région : où vivent les Pokémon de la liste" });
    expect([...map.querySelectorAll(".region-map-zone:not(.absent)")].map((zone) => zone.getAttribute("title"))).toEqual(["Plaine Conscience"]);
    const plaine = within(map).getByRole("list", { name: "Pokémon de Plaine Conscience" });
    expect(within(plaine).getAllByRole("listitem").map((item) => item.getAttribute("aria-label"))).toEqual(["Roucool"]);
    expect(within(plaine).getByRole("listitem", { name: "Roucool" }).querySelector("img")).not.toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // A habitat chosen: only it is framed, more boldly, with its Pokémon.
    search("");
    selectHabitat("Plaine Conscience");
    expect(listTitle()).toHaveTextContent(/Plaine Conscience$/);
    fireEvent.click(within(listTitle()).getByRole("button", { name: "Voir Plaine Conscience sur la carte" }));
    const zoneMap = screen.getByRole("dialog", { name: "Carte de la région : Plaine Conscience et ses Pokémon" });
    expect(zoneMap.querySelectorAll(".region-map-zone:not(.absent)")).toHaveLength(1);
    expect(zoneMap.querySelector(".region-map-zone.chosen")).toHaveAttribute("title", "Plaine Conscience");
    expect(within(zoneMap).queryByRole("listitem")).not.toBeInTheDocument();
    // A click anywhere closes it.
    fireEvent.click(zoneMap);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // A habitat chosen and a sheet open: the Pokémon in every zone where it lives, the habitat the boldest.
    selectHabitat("Pente Nue");
    fireEvent.click(screen.getByRole("button", { name: /^Bulbizarre ·/ }));
    fireEvent.click(within(listTitle()).getByRole("button", { name: "Voir Pente Nue sur la carte" }));
    const both = screen.getByRole("dialog", { name: "Carte de la région : Pente Nue et ses Pokémon" });
    expect([...both.querySelectorAll(".region-map-zone:not(.absent)")].map((zone) => zone.getAttribute("title")).sort()).toEqual(["Commune Hiver", "Pente Nue"]);
    expect(both.querySelector(".region-map-zone.chosen")).toHaveAttribute("title", "Pente Nue");
    expect(within(both).getAllByRole("listitem", { name: "Bulbizarre" })).toHaveLength(2);
  });

  it("opens the map from the sheet: the zones where the Pokémon lives, with its artwork outside the mode « Emoji »", () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} isMaster />);
    openSheet("Roucool");
    fireEvent.click(within(container.querySelector<HTMLElement>(".pokemon-habitats")!).getByRole("button", { name: "Voir sur la carte où vit Roucool" }));
    const map = screen.getByRole("dialog", { name: "Carte de la région : où vit Roucool" });
    const here = within(map).getByRole("list", { name: "Pokémon de Plaine Conscience" });
    expect(within(here).getByRole("listitem", { name: "Roucool" }).querySelector("img, .pokemon-art-pending, .pokemon-art-placeholder")).toBeInTheDocument();
    expect(map.querySelectorAll(".region-map-zone.absent").length).toBeGreaterThan(0);
  });

  it("searches Pokémon inside the selected habitat before filtering habitats", () => {
    render(<PokedexScreen onBack={vi.fn()} />);
    const allZones = zoneButtons().length;
    selectHabitat("Plaine Conscience");

    search("Roucool");
    expect(listTitle()).toHaveTextContent(/Plaine Conscience$/);
    expect(habitatPokemonRow("Roucool")).toBeInTheDocument();
    expect(zoneButtons()).toHaveLength(allZones);

    // No Pokémon of that name there: the search is the name of a habitat, whose Pokémon are listed.
    search("Forêt");
    expect(listTitle()).toHaveTextContent(/Forêt Alizé$/);
    expect(zoneNames()).toEqual(["Forêt Alizé"]);
    expect(listedNames(document.body).length).toBeGreaterThan(10);

    // A click on the habitat found chooses it: the search has done its work.
    fireEvent.click(zoneButtons()[0]);
    expect(searchBox()).toHaveValue("");
    expect(listTitle()).toHaveTextContent(/Forêt Alizé$/);
    expect(zoneButtons()).toHaveLength(allZones);

    // A Pokémon found elsewhere: the counts tell where it is, and a button looks in every habitat.
    search("Bulbasaur");
    expect(results().getByText("Aucun Pokémon trouvé dans cet habitat.")).toBeInTheDocument();
    expect(zoneButtons()).toHaveLength(allZones);
    expect(habitatList().getByRole("button", { name: /Pente Nue 1 Pokémon$/ })).toBeInTheDocument();
    fireEvent.click(results().getByRole("button", { name: "Chercher dans tous les habitats (1)" }));
    expect(listTitle()).toHaveTextContent(/Tous$/);
    expect(listedNames(document.body)).toEqual(["Bulbizarre"]);
    expect(searchBox()).toHaveValue("Bulbasaur");
  });

  it("gives every tab its own habitats after Tous, and its own choice among them", async () => {
    render(<PokedexScreen onBack={vi.fn()} isMaster />);
    expect(document.querySelector(".pokedex-tabs")).toHaveAttribute("aria-label", "Listes du Pokédex");
    expect(document.querySelector(".habitat-list")).toHaveAttribute("aria-label", "Liste des habitats");
    expect(document.querySelector(".pokedex-list-panel")).toHaveAttribute("aria-label", "Résultats du Pokédex");
    expect(zoneNames().slice(0, 3)).toEqual(["Tous", "Bourg Saint Fines-Herbes", "Plaine Conscience"]);
    expect(zoneButtons()[0]).toHaveAttribute("aria-pressed", "true");
    selectHabitat("Plaine Conscience");
    expect(listTitle()).toHaveTextContent(/Plaine Conscience$/);
    expect(resultCount()).toHaveTextContent(/^119 Pokémon$/);

    // Sinnoh: its own places, the only ones where its Pokémon are met, and which Uneon has not. It opens on all of them.
    expect(zoneNames()).not.toContain("Colonnes Lance");
    expect(zoneNames()).not.toContain("Monde distorsion");
    fireEvent.click(tabs().getByRole("button", { name: /^Sinnoh/ }));
    expect(zoneNames()).toEqual(["Tous", "Colonnes Lance", "Monde distorsion"]);
    expect(zoneButtons()[0]).toHaveAccessibleName(/Tous 38 Pokémon$/);
    expect(zoneButtons()[0]).toHaveAttribute("aria-pressed", "true");
    expect(listTitle()).toHaveTextContent(/Tous$/);
    // Its places list whoever is met there: the Pokémon of Sinnoh, and Dialga fatigué or Créhelf of Uneon.
    selectHabitat("Colonnes Lance");
    expect(resultCount()).toHaveTextContent(/^38 Pokémon$/);
    expect(habitatPokemonRow("Machoc")).toBeInTheDocument();
    expect(habitatPokemonRow("Dialga fatigué")).toBeInTheDocument();
    selectHabitat("Monde distorsion");
    expect(resultCount()).toHaveTextContent(/^41 Pokémon$/);
    expect(habitatPokemonRow("Créhelf")).toBeInTheDocument();
    selectHabitat("Colonnes Lance");

    // The official Pokémon are listed by the region where they first appeared; custom Pokémon have no habitat.
    await openOfficials();
    expect(zoneButtons()[0]).toHaveAccessibleName(new RegExp(`Tous ${officials.length} Pokémon$`));
    fireEvent.click(tabs().getByRole("button", { name: /^Pokémon personnalisés/ }));
    expect(zoneNames()).toEqual(["Tous"]);
    expect(resultCount()).toHaveTextContent(/^2 Pokémon$/);

    // Back on a tab, whatever the tabs seen in between: the habitat chosen there, with its Pokémon.
    fireEvent.click(tabs().getByRole("button", { name: /^Uneon/ }));
    expect(listTitle()).toHaveTextContent(/Plaine Conscience$/);
    expect(resultCount()).toHaveTextContent(/^119 Pokémon$/);
    expect(habitatPokemonRow("Roucool")).toBeInTheDocument();
    fireEvent.click(tabs().getByRole("button", { name: /^Sinnoh/ }));
    expect(listTitle()).toHaveTextContent(/Colonnes Lance$/);
    expect(resultCount()).toHaveTextContent(/^38 Pokémon$/);
  }, 20000);

  it("lists the official Pokémon by the region where they first appeared, regional forms in their own region", async () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} isMaster />);
    await openOfficials();
    const regions = () => zoneButtons().map((button) => button.querySelector(".habitat-name")!.textContent);
    expect(regions()).toEqual([
      "🗺️ Tous", "1G · Kanto", "2G · Johto", "3G · Hoenn", "4G · Sinnoh", "4G · Hisui", "5G · Unys", "6G · Kalos",
      "7G · Alola", "8G · Galar", "9G · Paldea", "10G · Vents&Vagues",
    ]);
    // Poussifeu first appeared in Rubis and Saphir; a Mega Evolution stays with its species.
    selectHabitat("3G · Hoenn");
    expect(habitatPokemonRow("Poussifeu")).toBeInTheDocument();
    selectHabitat("1G · Kanto");
    expect(habitatPokemonRow("Méga-Florizarre")).toBeInTheDocument();
    expect(habitatPokemonRow("Raichu d'Alola")).not.toBeInTheDocument();
    selectHabitat("7G · Alola");
    expect(habitatPokemonRow("Raichu d'Alola")).toBeInTheDocument();
    selectHabitat("4G · Hisui");
    expect(listedNames(container)).toContain("Caninos de Hisui");
    expect(listedNames(container).every((name) => /de Hisui$/.test(name!))).toBe(true);
    selectHabitat("10G · Vents&Vagues");
    expect(listedNames(container)).toEqual(["Broussatif", "Caloulou", "Ogéko"]);
    // Their names are found by the search, as the places of Uneon.
    search("Paldea");
    expect(listTitle()).toHaveTextContent(/9G · Paldea$/);
  }, 20000);

  it("folds the list of habitats away with its arrow, and remembers it", () => {
    const first = render(<PokedexScreen onBack={vi.fn()} />);
    const layout = () => document.querySelector(".pokedex-layout")!;
    expect(foldButton()).toHaveAttribute("aria-expanded", "true");
    expect(foldButton()).toHaveAttribute("title", "Replier la liste des habitats");
    expect(foldButton().querySelector(".habitat-fold-arrow")).toHaveAttribute("aria-hidden", "true");
    selectHabitat("Plaine Conscience");

    fireEvent.click(foldButton());
    expect(foldButton()).toHaveAttribute("aria-expanded", "false");
    expect(foldButton()).toHaveAttribute("title", "Déplier la liste des habitats");
    expect(zoneButtons()).toHaveLength(0);
    expect(layout()).toHaveClass("zones-folded");
    // The habitat chosen stays chosen: its name is above its Pokémon.
    expect(listTitle()).toHaveTextContent(/Plaine Conscience$/);
    expect(habitatPokemonRow("Roucool")).toBeInTheDocument();
    first.unmount();

    // Folded on the next visit too, until the arrow unfolds it.
    render(<PokedexScreen onBack={vi.fn()} />);
    expect(foldButton()).toHaveAttribute("aria-expanded", "false");
    expect(zoneButtons()).toHaveLength(0);
    fireEvent.click(foldButton());
    expect(zoneButtons().length).toBeGreaterThan(10);
    expect(layout()).not.toHaveClass("zones-folded");
    expect(localStorage.getItem("pokemon-uneon:habitats-folded")).toBe("0");
  }, 20000);

  it("starts with the habitats folded away on a narrow screen, where the lists are cramped or stacked", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === "(max-width: 1000px)" }));
    render(<PokedexScreen onBack={vi.fn()} />);
    expect(foldButton()).toHaveAttribute("aria-expanded", "false");
    expect(zoneButtons()).toHaveLength(0);
    expect(localStorage.getItem("pokemon-uneon:habitats-folded")).toBeNull();
  });

  it("shows the Sinnoh subset only to a master, and the official Pokémon to everyone", async () => {
    const playerView = render(<PokedexScreen onBack={vi.fn()} />);
    expect(tabs().queryByRole("button", { name: /^Sinnoh/ })).not.toBeInTheDocument();
    await openOfficials();
    expect(habitatPokemonRow("Flamiaou")).toBeInTheDocument();
    playerView.unmount();

    render(<PokedexScreen onBack={vi.fn()} isMaster />);
    fireEvent.click(tabs().getByRole("button", { name: /^Sinnoh/ }));
    expect(resultCount()).toHaveTextContent(/^38 Pokémon$/);
    expect(screen.queryByText("Carmadura de Sinnoh")).not.toBeInTheDocument();
    await openOfficials();
    expect(resultCount()).toHaveTextContent(new RegExp(`^${officials.length} Pokémon$`));

    const labels = tabs().getAllByRole("button").map((button) => button.textContent ?? "");
    expect(labels.findIndex((label) => label.startsWith("Pokémon officiels")))
      .toBeLessThan(labels.findIndex((label) => label.startsWith("Pokémon personnalisés")));
  });

  it("forgives a name mistyped or written as it is heard, and still lists a habitat by its name", () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} />);
    // « Drakos »: no Pokémon bears that name, Drackhaus is heard the same (request of 28/12/2026).
    search("Drakos");
    expect(listedNames(container)).toContain("Drackhaus");
    expect(listTitle()).toHaveTextContent(/Tous$/);
    // One wrong key, two letters swapped.
    search("Bulbixarre");
    expect(listedNames(container)).toEqual(["Bulbizarre"]);
    search("Bulbiazrre");
    expect(listedNames(container)).toEqual(["Bulbizarre"]);
    // The name itself first, then those that start with the search, and the near ones last.
    search("mewt");
    const names = listedNames(container) as string[];
    expect(names[0]).toBe("Mewtwo");
    expect(names.indexOf("Mew")).toBeGreaterThan(names.indexOf("Mewtwo"));

    // « Plaine » is nearly the start of Lainergie, but no Pokémon bears it: the habitat of that name is listed.
    const allZones = zoneButtons().length;
    search("plaine");
    expect(zoneNames()).toEqual(["Plaine Conscience"]);
    expect(listTitle()).toHaveTextContent(/Plaine Conscience$/);
    expect(listedNames(container)).not.toContain("Lainergie mâle");
    // A habitat is found whatever its signs and accents.
    search("foret-alize");
    expect(zoneNames()).toEqual(["Forêt Alizé"]);
    search("");
    expect(zoneButtons()).toHaveLength(allZones);
  });

  it("opens on the sheet of a Pokémon of a character sheet, in its tab, an official one once downloaded", async () => {
    const back = vi.fn();
    const view = render(<PokedexScreen onBack={back} backLabel="Retour à la fiche" initialPokemonId="U4" />);
    expect(await screen.findByRole("heading", { level: 2, name: "Salamèche" })).toBeInTheDocument();
    expect(tabs().getByRole("button", { name: /^Uneon/ })).toHaveClass("active");
    // The button ↩️ says where it leads: back to the sheet.
    fireEvent.click(screen.getByRole("button", { name: "Retour à la fiche" }));
    expect(back).toHaveBeenCalledOnce();
    view.unmount();
    render(<PokedexScreen onBack={vi.fn()} initialPokemonId="0025" />);
    expect(await screen.findByRole("heading", { level: 2, name: "Pikachu" }, { timeout: 8000 })).toBeInTheDocument();
    expect(tabs().getByRole("button", { name: /^Pokémon officiels/ })).toHaveClass("active");
  });

  it("finds a Pokémon by its name in every language: French first, then English, then the others mixed", async () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} />);
    // The names in the other languages come with the official Pokémon, which a search downloads.
    search("フシギダネ");
    await waitFor(() => expect(listedNames(container)).toContain("Bulbizarre"));
    // In Japanese: the registered name, and the romaji of the katakana when it differs (« Fushigisō »).
    search("Fushigidane");
    expect(listedNames(container)).toContain("Bulbizarre");
    search("fushigisō");
    expect(listedNames(container)).toContain("Herbizarre");
    search("Bisasam");
    expect(listedNames(container)).toContain("Bulbizarre");
    // « char »: the French names first (Charmina…), then the English ones (Charmander is Salamèche), then the others.
    search("char");
    const names = listedNames(container) as string[];
    const french = names.filter((name) => searchKey(name).includes("char"));
    expect(french.length).toBeGreaterThan(0);
    expect(names.slice(0, french.length)).toEqual(french);
    expect(names.indexOf("Salamèche")).toBeGreaterThanOrEqual(french.length);
  });

  it("downloads the official Pokémon with their tab, lists them without their number for players, and finds them by it", async () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} />);
    // Not counted before they are downloaded.
    expect(tabs().getByRole("button", { name: /^Pokémon officiels/ })).toHaveTextContent(/^Pokémon officiels$/);
    fireEvent.click(tabs().getByRole("button", { name: /^Pokémon officiels/ }));
    expect(screen.getByRole("status")).toHaveTextContent("Chargement des Pokémon officiels…");
    await waitFor(() => expect(screen.queryByText("Chargement des Pokémon officiels…")).not.toBeInTheDocument());
    expect(tabs().getByRole("button", { name: /^Pokémon officiels/ })).toHaveTextContent(/^Pokémon officiels \d+$/);
    expect(searchBox()).toHaveAttribute("placeholder", "Nom (toutes langues) ou numéro");
    // Identifiers, official numbers too, are for the game master.
    expect(container.querySelector(".pokedex-list-panel .pokemon-list-name")?.textContent).toBe("Bulbizarre · Bulbasaur");
    // Regional forms are listed with their species; Mega and Gigantamax ones are not for a player, even with "vignettes".
    expect(habitatPokemonRow("Caninos de Hisui")).toBeInTheDocument();
    expect(habitatPokemonRow("Méga-Florizarre")).not.toBeInTheDocument();
    fireEvent.click(spoilerButton());
    expect(spoilerButton()).toHaveAccessibleName("Mode spoiler : Vignettes");
    expect(habitatPokemonRow("Méga-Florizarre")).not.toBeInTheDocument();
    const withoutForms = officials.filter((pokemon) => !/^Méga-/i.test(pokemon.nameFr) && !/\bGigamax\b/i.test(pokemon.nameFr));
    expect(resultCount()).toHaveTextContent(new RegExp(`^${withoutForms.length} Pokémon$`));

    search("0725");
    expect(listedNames(container)).toEqual(["Flamiaou"]);
    search("litten");
    expect(listedNames(container)).toEqual(["Flamiaou"]);
    search("0157");
    expect(listedNames(container)).toEqual(["Typhlosion", "Typhlosion de Hisui"]);
  });

  it("opens the sheet of an official Pokémon: its page on Poképédia, emoji, talents and characteristics", async () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} />);
    await openOfficials();
    openSheet("Flamiaou");
    const sheet = within(container.querySelector<HTMLElement>(".pokedex-detail")!);

    // Above the name: what it is, its emoji (a decoration), then the capture logo; its number is for the game master.
    const eyebrow = container.querySelector<HTMLElement>(".pokedex-detail .eyebrow")!;
    // The capture logo comes after the emoji, with a middle dot between them.
    expect(eyebrow).toHaveTextContent(/^Pokémon officiel · 🐅 ·$/);
    expect(eyebrow.querySelector(".pokemon-emoji")).toHaveAttribute("aria-hidden", "true");
    expect(eyebrow.lastElementChild).toBe(sheet.getByRole("button", { name: "Voulu : Flamiaou" }));
    // The heading is the name alone, which leads to the page of the Pokémon.
    const heading = sheet.getByRole("heading", { level: 2, name: "Flamiaou" });
    expect(heading.querySelector(".pokemon-emoji")).not.toBeInTheDocument();
    const link = within(heading).getByRole("link", { name: "Flamiaou" });
    expect(link).toHaveAttribute("href", "https://www.pokepedia.fr/Flamiaou");
    expect(link).toHaveAttribute("title", "Voir sa page sur Poképédia");
    expect(sheet.getByText("Talent :").parentElement).toHaveTextContent("Talent : Brasier · Talent caché : Intimidation");
    // Its evolution chain, from its first stage: the other Pokémon of it open their sheet.
    expect(evolutionText(sheet.getByText("Évolution :").parentElement!)).toEqual(["Flamiaou", "→ Nv17", "Matoufeu", "→ Nv34", "Félinferno"]);
    expect(sheet.getByText("Flamiaou", { selector: ".evolution-current" })).toHaveAttribute("aria-current", "true");
    expect(sheet.getByRole("button", { name: "Matoufeu" })).toHaveClass("evolution-link");
    expect(sheet.getByText("Information :").parentElement).toHaveTextContent(/^Information : Il se renferme sur lui-même/);

    // What the species is in the games is told to everyone.
    expect(sheet.getByRole("heading", { name: "Caractéristiques" })).toBeInTheDocument();
    expect(container.querySelector(".pokemon-species-source")).not.toBeInTheDocument();
    // The capture rate is for the game master; a Pokémon that is not legendary has no line to say so.
    expect(speciesFacts(container)).toEqual({
      Taille: "40 cm",
      Masse: "4,3 kg",
      "Groupe d’œuf": "Terrestre",
      Ratio: "♂️ 87,5 % · ♀️ 12,5 %",
      Régions: "Unys, Alola, Galar",
    });
    expect(sheet.getByLabelText("87,5 % de mâles, 12,5 % de femelles")).toBeInTheDocument();
    expect(container.querySelector(".pokemon-legendary")).not.toBeInTheDocument();
    // The English name leads to Bulbapedia; hovered, it shows the names in the other languages, each after a flag,
    // but those written as in French or English ("Litten" in Italian, Spanish and Portuguese).
    const english = sheet.getByRole("link", { name: "Litten" });
    expect(english).toHaveAttribute("href", "https://bulbapedia.bulbagarden.net/wiki/Litten_(Pok%C3%A9mon)");
    expect(english).toHaveAttribute("target", "_blank");
    expect(english).toHaveAccessibleDescription(/Flamiau/);
    const names = [...container.querySelectorAll(".other-names .other-name")]
      .map((line) => `${line.querySelector(".flag")!.getAttribute("aria-label")} ${line.querySelector(".flag")!.textContent} ${line.textContent!.replace(/^\S+ /, "")}`);
    expect(names).toEqual([
      "Allemand 🇩🇪 Flamiau",
      "Japonais 🇯🇵 ニャビー (Nyabby)",
      "Coréen 🇰🇷 냐오불",
      // Written the same in Cantonese: said once, on the Mandarin line (decision of 28/12/2026).
      "Chinois mandarin 🇨🇳 火斑喵",
    ]);
    expect(container.querySelector(".pokemon-species details")).not.toBeInTheDocument();
    // Its statistics and the direction of its artwork are for the game master.
    expect(sheet.queryByRole("heading", { name: "Statistiques de base" })).not.toBeInTheDocument();
    expect(directionButton(container)).not.toBeInTheDocument();

    // Its pictures are those of Poképédia: a reduced artwork, and the sprite of Pokémon HOME for the shiny one.
    expect(sheetImage(container)).toBe("https://www.pokepedia.fr/images/thumb/8/8e/Flamiaou-SL.png/500px-Flamiaou-SL.png");
    fireEvent.click(sheet.getByRole("button", { name: "Version chromatique" }));
    expect(sheetImage(container)).toBe("https://www.pokepedia.fr/images/8/86/Sprite_0725_chromatique_HOME.png");
  });

  it("tells of a Gigantamax form, for a game master, no mass and the least it is tall", async () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} isMaster />);
    await openOfficials();
    openSheet("Pyrobut Gigamax");
    expect(speciesFacts(container)).toMatchObject({ Taille: "plus de 27 m", "Groupes d’œuf": "Terrestre, Humanoïde" });
    expect(speciesFacts(container)).not.toHaveProperty("Masse");
  });

  it("changes the form of an official Pokémon, with its own types, artwork and statistics", async () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} isMaster />);
    await openOfficials();
    openSheet("Motisma");
    const sheet = within(container.querySelector<HTMLElement>(".pokedex-detail")!);
    const group = sheet.getByRole("group", { name: "Forme" });
    expect(within(group).getAllByRole("button").map((button) => button.textContent)).toEqual([
      "Motisma", "Motisma Chaleur", "Motisma Froid", "Motisma Hélice", "Motisma Lavage", "Motisma Tonte",
    ]);
    expect(within(group).getByRole("button", { name: "Motisma" })).toHaveAttribute("aria-pressed", "true");
    const types = () => container.querySelector(".pokedex-detail .detail-types")!.getAttribute("aria-label");
    const before = sheetImage(container);
    expect(types()).toBe("Types : Électrique, Spectre");
    fireEvent.click(within(group).getByRole("button", { name: "Motisma Lavage" }));
    expect(within(group).getByRole("button", { name: "Motisma Lavage" })).toHaveAttribute("aria-pressed", "true");
    expect(types()).toBe("Types : Électrique, Eau");
    expect(sheetImage(container)).not.toBe(before);
    // The heading keeps the name of the species.
    expect(sheet.getByRole("heading", { level: 2 })).toHaveTextContent(/^Motisma$/);

    // A form that only looks different changes the artwork alone.
    openSheet("Prismillon");
    const patterns = sheet.getByRole("combobox", { name: "Forme" });
    expect(patterns.querySelector("option")).toHaveTextContent("Motif Floraison");
    fireEvent.change(patterns, { target: { value: "1" } });
    expect(patterns).toHaveDisplayValue("Motif Archipel");
    expect(sheetImage(container)).toMatch(/Archipel/);
  });

  it("draws the evolution chain of the sheet, whose other Pokémon open their sheet", async () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} />);
    const chain = () => container.querySelector<HTMLElement>(".pokemon-evolution")!;
    // A Pokémon of Uneon: the chain of the official games, each step with how it evolves in Uneon.
    openSheet("Herbizarre");
    expect(evolutionText(chain())).toEqual(["Bulbizarre", "→ Nv16, Pierre Plante", "Herbizarre", "→ Nv32, Pierre Plante", "Florizarre"]);
    fireEvent.click(within(chain()).getByRole("button", { name: "Florizarre" }));
    expect(screen.getByRole("heading", { level: 2, name: "Florizarre" })).toBeInTheDocument();
    expect(within(chain()).getByText("Florizarre", { selector: ".evolution-current" })).toBeInTheDocument();

    // An official Pokémon: as Poképédia writes it, branches included.
    await openOfficials();
    openSheet("Pyroli");
    expect(within(chain()).getByRole("button", { name: "Évoli" })).toBeInTheDocument();
    expect(chain().querySelector(".evolution-branches")!.children).toHaveLength(8);
    fireEvent.click(within(chain()).getByRole("button", { name: "Évoli" }));
    expect(screen.getByRole("heading", { level: 2, name: "Évoli" })).toBeInTheDocument();
  });

  it("lists the forms of Zarbi in the order of the alphabet, its main F among them, then ! and ?", async () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} />);
    await openOfficials();
    openSheet("Zarbi");
    const select = within(container.querySelector<HTMLElement>(".pokedex-detail")!).getByRole("combobox", { name: "Forme" });
    const names = [...select.querySelectorAll("option")].map((option) => option.textContent);
    expect(names).toEqual([..."ABCDEFGHIJKLMNOPQRSTUVWXYZ", "!", "?"]);
    // The main form is the one shown first.
    expect(select).toHaveDisplayValue("F");
  });

  it("tells a game master what the species of a Pokémon of the workbook is in the official games", async () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} isMaster />);
    const source = () => container.querySelector(".pokemon-species-source")?.textContent;

    // Told once the official Pokémon are downloaded: the sheet downloads them, without their tab, for the names in
    // the other languages, the size and the egg groups come from them.
    openSheet("Flamiaou");
    expect(source()).toBeUndefined();
    await waitFor(() => expect(source()).toBe("D’après Flamiaou (0725), dans les jeux officiels."));
    expect(within(container.querySelector<HTMLElement>(".pokemon-species")!).getByRole("heading", { name: "Espèce officielle" })).toBeInTheDocument();
    expect(source()).toBe("D’après Flamiaou (0725), dans les jeux officiels.");
    expect(speciesFacts(container)).toEqual({
      Taille: "40 cm",
      Masse: "4,3 kg",
      "Groupe d’œuf": "Terrestre",
      Ratio: "♂️ 87,5 % · ♀️ 12,5 %",
      "Taux de capture": "45",
    });
    // Its English name is not an official one: no link, but the names of the official species on hover.
    expect(container.querySelector(".pokemon-name-en a")).not.toBeInTheDocument();
    expect(container.querySelector(".other-names")).toHaveTextContent("Flamiau");
    // The name of a Pokémon of Uneon still leads to where its artwork comes from, not to Poképédia.
    expect(container.querySelector(".pokedex-detail h2 a")?.getAttribute("href") ?? "").not.toContain("pokepedia");

    // A Mega Evolution is as tall and heavy as the official one; a male or a female, as its species.
    openSheet("Méga-Florizarre");
    expect(source()).toBe("D’après Florizarre (0003), dans les jeux officiels.");
    expect(speciesFacts(container)).toMatchObject({ Taille: "2,4 m", Masse: "155,5 kg", "Groupes d’œuf": "Monstrueux, Végétal" });
    openSheet("Caninos mâle");
    expect(speciesFacts(container)).toMatchObject({ Taille: "70 cm", Masse: "19 kg", "Taux de capture": "190" });
    // The official games have no Gigantamax Arcanin: nothing tells how tall this one is.
    openSheet("Arcanin mâle Gigamax");
    expect(source()).toBe("D’après Arcanin (0059), dans les jeux officiels.");
    expect(Object.keys(speciesFacts(container))).toEqual(["Groupe d’œuf", "Ratio", "Taux de capture"]);

    // Attaqui evolves from Mimiqui in Uneon alone: no official species.
    openSheet("Attaqui");
    expect(container.querySelector(".pokedex-detail .pokemon-emoji")).toHaveTextContent("🎭");
    expect(container.querySelector(".pokemon-species")).not.toBeInTheDocument();

    // Players are not told: the Pokémon of Uneon are theirs to discover.
    fireEvent.click(header().getByLabelText("Passer en vue Joueur"));
    openSheet("Flamiaou");
    expect(container.querySelector(".pokedex-detail .pokemon-emoji")).toHaveTextContent("🐈");
    expect(container.querySelector(".pokemon-species")).not.toBeInTheDocument();
    expect(container.querySelector(".other-names")).not.toBeInTheDocument();
  }, 20000);

  it("lets a game master turn the artwork of a Pokémon round, which is saved at once", async () => {
    const saved: Array<[string, boolean]> = [];
    await startArtworkDirections({
      // A game master found that Herbizarre, noted as facing right, faces left.
      loadArtworkDirections: async () => ({ U2: false }),
      saveArtworkDirection: async (pokemonId, facesRight) => { saved.push([pokemonId, facesRight]); },
    });
    const { container } = render(<PokedexScreen onBack={vi.fn()} isMaster />);

    // As noted by eye, in src/data/directions.json.
    openSheet("Flamiaou");
    expect(directionButton(container)).toHaveAccessibleName("Sens de l’illustration : vers la gauche. Inverser");
    expect(directionButton(container)).toHaveTextContent("⬅️");
    expect(directionButton(container)).not.toHaveClass("unchecked");
    fireEvent.click(directionButton(container)!);
    expect(directionButton(container)).toHaveAccessibleName("Sens de l’illustration : vers la droite. Inverser");
    expect(directionButton(container)).toHaveTextContent("➡️");
    expect(saved).toEqual([["U725", true]]);
    fireEvent.click(directionButton(container)!);
    expect(directionButton(container)).toHaveAccessibleName("Sens de l’illustration : vers la gauche. Inverser");
    expect(saved).toEqual([["U725", true], ["U725", false]]);

    // What a game master saved comes before what was noted.
    expect(workbookPokedex.find((pokemon) => pokemon.id === "U2")?.facesRight).toBe(true);
    openSheet("Herbizarre");
    expect(directionButton(container)).toHaveAccessibleName("Sens de l’illustration : vers la gauche. Inverser");

    // Nobody looked at this one yet: it is taken to face left, and marked as unchecked until a game master says.
    const unseen = workbookPokedex.find((pokemon) => /^U\d+$/.test(pokemon.id) && pokemon.facesRight === undefined)!;
    search(unseen.id);
    fireEvent.click(results().getByRole("button", { name: new RegExp(` · ${unseen.id}$`) }));
    expect(directionButton(container)).toHaveAccessibleName("Sens de l’illustration : vers la gauche (non vérifié). Inverser");
    expect(directionButton(container)).toHaveClass("unchecked");
    fireEvent.click(directionButton(container)!);
    expect(directionButton(container)).toHaveAccessibleName("Sens de l’illustration : vers la droite. Inverser");
    expect(directionButton(container)).not.toHaveClass("unchecked");
    expect(saved.at(-1)).toEqual([unseen.id, true]);

    // An official Pokémon has its direction too; a player does not see the button.
    await openOfficials();
    openSheet("Typhlosion de Hisui");
    expect(directionButton(container)).toHaveAccessibleName("Sens de l’illustration : vers la droite. Inverser");
    fireEvent.click(header().getByLabelText("Passer en vue Joueur"));
    openSheet("Typhlosion de Hisui");
    expect(directionButton(container)).not.toBeInTheDocument();
  }, 20000);

  it("shortens embedded Route and Ville habitat labels for players", () => {
    render(<PokedexScreen onBack={vi.fn()} />);
    fireEvent.change(screen.getByRole("searchbox", { name: "Rechercher un Pokémon" }), { target: { value: "Germignon" } });
    fireEvent.click(screen.getByRole("button", { name: /^Germignon/ }));

    expect(screen.getByText("Plaine Conscience")).toBeInTheDocument();
    expect(screen.getByText("Coin Plante-au-feu")).toBeInTheDocument();
    expect(screen.queryByText(/Route 1|Ville arène/)).not.toBeInTheDocument();

    const habitats = zoneButtons().map((button) => button.textContent ?? "");
    expect(habitats.length).toBeGreaterThan(10);
    expect(habitats.some((habitat) => /Route 1|Ville arène/.test(habitat))).toBe(false);
  });

  it("uses type logos in the filter and makes Mega Carmadura a custom Psy/Ghost form", () => {
    render(<PokedexScreen onBack={vi.fn()} isMaster />);
    fireEvent.click(tabs().getByRole("button", { name: /^Pokémon personnalisés/ }));
    fireEvent.change(screen.getByRole("searchbox", { name: "Rechercher un Pokémon" }), { target: { value: "Méga-Carmadura" } });
    fireEvent.click(screen.getByRole("button", { name: /^Méga-Carmadura/ }));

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
    selectHabitat("Coin Plante-au-feu");

    const germignon = habitatPokemonRow("Germignon");
    expect(germignon).toHaveTextContent("Hautes Herbes");
    expect(germignon).toHaveTextContent("Visible");
    expect(germignon).toHaveTextContent("De jour");
    expect(germignon).toHaveTextContent("De nuit");
  });

  it("omits an empty habitat section", () => {
    render(<PokedexScreen onBack={vi.fn()} isMaster />);
    fireEvent.change(screen.getByRole("searchbox", { name: "Rechercher un Pokémon" }), { target: { value: "Méga-Florizarre" } });
    fireEvent.click(screen.getByRole("button", { name: /^Méga-Florizarre/ }));

    expect(screen.queryByRole("heading", { name: "Habitats" })).not.toBeInTheDocument();
    expect(screen.queryByText("Habitat non renseigné.")).not.toBeInTheDocument();
  });

  it("hides Casino and post-game encounters from players but shows them to masters", () => {
    render(<PokedexScreen onBack={vi.fn()} isMaster />);
    fireEvent.click(header().getByLabelText("Passer en vue Joueur"));

    selectHabitat("Métropole Igone");
    expect(habitatPokemonRow("Salamèche")).not.toBeInTheDocument();
    // Met in a scenario: for the game master only.
    expect(habitatPokemonRow("Mewtwo")).not.toBeInTheDocument();

    fireEvent.click(header().getByLabelText("Passer en vue Meneur"));
    expect(habitatPokemonRow("Salamèche")).toHaveTextContent("Casino");
    expect(habitatPokemonRow("Mewtwo")).toHaveTextContent("Mewtwo · Mewtwo · U150 · Après la fin du jeu, Scénario");
    selectHabitat("Plaine Conscience");
    expect(habitatPokemonRow("Ho-Oh")).toHaveTextContent("Après la fin du jeu");

    fireEvent.click(header().getByLabelText("Passer en vue Joueur"));
    expect(habitatPokemonRow("Ho-Oh")).not.toBeInTheDocument();
  });

  it("scales the longest stat bar to Cadavroc's maximum of 320", () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} isMaster />);
    fireEvent.change(screen.getByRole("searchbox", { name: "Rechercher un Pokémon" }), { target: { value: "Cadavroc" } });
    fireEvent.click(screen.getByRole("button", { name: /^Cadavroc/ }));

    const bars = container.querySelectorAll(".pokemon-stat-bar i");
    expect(bars[2]).toHaveStyle({ width: "100%" });
    expect(bars[4]).toHaveStyle({ width: "100%" });
  });

  it("links talents and shows level-based stats only to masters", () => {
    const masterView = render(<PokedexScreen onBack={vi.fn()} isMaster />);
    fireEvent.change(screen.getByRole("searchbox", { name: "Rechercher un Pokémon" }), { target: { value: "Salamèche" } });
    fireEvent.click(screen.getByRole("button", { name: /^Salamèche/ }));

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
    fireEvent.click(screen.getByRole("button", { name: /^Salamèche/ }));
    expect(screen.queryByRole("heading", { name: "Statistiques de base" })).not.toBeInTheDocument();
  });

  it("lets a game master propose a change of a species from its sheet, which shows it once applied", async () => {
    const proposed = vi.fn(async () => undefined);
    setSpeciesProposer(proposed);
    const masterView = render(<PokedexScreen onBack={vi.fn()} isMaster />);
    const openSalameche = () => {
      fireEvent.change(screen.getByRole("searchbox", { name: "Rechercher un Pokémon" }), { target: { value: "Salamèche" } });
      fireEvent.click(screen.getByRole("button", { name: /^Salamèche/ }));
    };
    const proposal = { name: "✏️ Modifier l'espèce" };
    openSalameche();
    fireEvent.click(screen.getByRole("button", proposal));
    fireEvent.change(screen.getByLabelText("Talent"), { target: { value: "Brasier" } });
    fireEvent.click(screen.getByRole("button", { name: "Proposer pour tout le site" }));
    await waitFor(() => expect(proposed).toHaveBeenCalledWith("U4", { ability: "Brasier" }, "Modification d'espèce — Salamèche (U4)\nTalent : Intimidation → Brasier"));
    // Proposed is not applied: the sheet stays as it is until a game master applies the change, then shows it at once.
    expect(screen.getByRole("link", { name: "Intimidation" })).toBeInTheDocument();
    act(() => setAppliedSpeciesChanges({ U4: { ability: "Brasier" } }));
    expect(screen.getByRole("link", { name: "Brasier" })).toHaveAttribute("href", "https://www.pokepedia.fr/Brasier");
    expect(screen.queryByRole("link", { name: "Intimidation" })).not.toBeInTheDocument();
    // What it evolves into, once changed: its chain follows the change, here and in the sheet of what it evolves into.
    const chain = () => evolutionText(screen.getByText("Évolution :").parentElement!);
    expect(chain()).toEqual(["Salamèche", "→ Nv16, Écaille Draco", "Reptincel", "→ Nv36, Écaille Draco", "Dracaufeu"]);
    act(() => setAppliedSpeciesChanges({ U4: { ability: "Brasier", evolutions: [{ to: "U6", level: 30, condition: "Pierre Feu" }] } }));
    expect(chain()).toEqual(["Salamèche", "→ Nv30, Pierre Feu", "Dracaufeu"]);
    fireEvent.click(screen.getByRole("button", { name: "Dracaufeu" }));
    expect(chain()).toEqual(["Salamèche", "→ Nv30, Pierre Feu", "Dracaufeu"]);
    act(() => setAppliedSpeciesChanges({ U4: { ability: "Brasier", evolutions: [] } }));
    openSalameche();
    expect(screen.getByText("Évolution :").parentElement).toHaveTextContent("Évolution : n’évolue pas.");

    // Neither in the player view of a game master, nor for a player.
    fireEvent.click(header().getByLabelText("Passer en vue Joueur"));
    expect(screen.queryByRole("button", proposal)).not.toBeInTheDocument();
    masterView.unmount();
    render(<PokedexScreen onBack={vi.fn()} />);
    openSalameche();
    expect(screen.queryByRole("button", proposal)).not.toBeInTheDocument();
  });

  it("toggles the role preview and page theme", () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} isMaster />);
    // Each toggle re-renders the visible list: use the small custom list to keep it fast.
    fireEvent.click(tabs().getByRole("button", { name: /^Pokémon personnalisés/ }));
    // A game master starts in the master view.
    expect(header().getByLabelText("Passer en vue Joueur")).toHaveTextContent("Vue Meneur");
    expect(tabs().getByRole("button", { name: /^Sinnoh/ })).toBeInTheDocument();

    // The theme belongs to the whole site: it is set on the root element, not on the Pokédex page.
    // Its switch is in the menu of the colours of the site: off on the sun, at the top; on once down on the moon.
    expect(header().queryByRole("switch")).not.toBeInTheDocument();
    fireEvent.click(header().getByRole("button", { name: "Apparence du site" }));
    const themeSwitch = header().getByRole("switch", { name: "Thème sombre" });
    expect([...themeSwitch.children].map((child) => child.textContent)).toEqual(["🔅", "🌛"]);
    expect(themeSwitch).toHaveAttribute("aria-checked", "false");
    expect(themeSwitch).toHaveAttribute("title", "Passer au thème sombre");
    expect(document.documentElement).not.toHaveClass("theme-dark");
    fireEvent.click(themeSwitch);
    expect(document.documentElement).toHaveClass("theme-dark");
    expect(container.querySelector(".pokedex-page")).not.toHaveClass("theme-dark");
    expect(themeSwitch).toHaveAttribute("aria-checked", "true");
    expect(themeSwitch).toHaveAttribute("title", "Passer au thème clair");
    expect(localStorage.getItem("pokemon-uneon:theme")).toBe("dark");

    fireEvent.click(header().getByLabelText("Passer en vue Joueur"));
    expect(tabs().queryByRole("button", { name: /^Sinnoh/ })).not.toBeInTheDocument();
    fireEvent.click(header().getByLabelText("Passer en vue Meneur"));
    expect(tabs().getByRole("button", { name: /^Sinnoh/ })).toBeInTheDocument();
  });

  it("keeps a user who masters no table in the player view, without the button to change it", () => {
    render(<PokedexScreen onBack={vi.fn()} />);
    expect(header().queryByLabelText(/^Passer en vue/)).not.toBeInTheDocument();
    expect(header().queryByText(/^Vue (Meneur|Joueur)$/)).not.toBeInTheDocument();
    expect(tabs().queryByRole("button", { name: /^Sinnoh/ })).not.toBeInTheDocument();
    expect(screen.getByRole("searchbox", { name: "Rechercher un Pokémon" })).toHaveAttribute("placeholder", "Nom (toutes langues) ou habitat");
  });

  it("no longer shows the name of the site above the title", () => {
    render(<PokedexScreen onBack={vi.fn()} />);
    expect(screen.getByRole("heading", { level: 1, name: "Pokédex" })).toBeInTheDocument();
    expect(screen.queryByText("Pokémon Uneon")).not.toBeInTheDocument();
  });

  it("separates names and identifier with a middle dot, and shows identifiers only to masters", () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} isMaster />);
    const searchBox = () => screen.getByRole("searchbox", { name: "Rechercher un Pokémon" });
    const rowText = () => container.querySelector(".pokedex-list-panel .pokemon-list-name")?.textContent;

    fireEvent.change(searchBox(), { target: { value: "Bulbasaur" } });
    fireEvent.click(header().getByLabelText("Passer en vue Joueur"));
    expect(rowText()).toBe("Bulbizarre · Bulbasaur");
    expect(searchBox()).toHaveAttribute("placeholder", "Nom (toutes langues) ou habitat");
    fireEvent.click(screen.getByRole("button", { name: /^Bulbizarre/ }));
    expect(container.querySelector(".pokedex-detail .eyebrow")).toHaveTextContent(/^Pokémon d’Uneon · 🐸 ·$/);

    fireEvent.click(header().getByLabelText("Passer en vue Meneur"));
    expect(rowText()).toBe("Bulbizarre · Bulbasaur · U1");
    expect(searchBox()).toHaveAttribute("placeholder", "Nom (toutes langues), ID ou habitat");
    expect(container.querySelector(".pokedex-detail .eyebrow")).toHaveTextContent(/^Pokémon d’Uneon · U1 · 🐸 ·$/);
  });

  it("separates the conditions of a habitat with commas, after the names", () => {
    render(<PokedexScreen onBack={vi.fn()} isMaster />);
    fireEvent.click(header().getByLabelText("Passer en vue Joueur"));
    selectHabitat("Coin Plante-au-feu");
    const germignon = habitatPokemonRow("Germignon")!;
    expect(germignon.querySelector(".pokemon-list-name")?.textContent).toBe("Germignon · Chikorita · Hautes Herbes, Visible, De jour, De nuit");
    expect(germignon).toHaveAttribute("title", "Hautes Herbes, Visible, De jour, De nuit");

    fireEvent.click(header().getByLabelText("Passer en vue Meneur"));
    expect(habitatPokemonRow("Germignon")!.querySelector(".pokemon-list-name")?.textContent)
      .toBe("Germignon · Chikorita · U152 · Hautes Herbes, Visible, De jour, De nuit");
  });

  it("hides the kind of place before Métropole Igone from players", () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} isMaster />);
    const habitats = () => [...container.querySelectorAll(".pokemon-habitats li")].map((line) => line.textContent);
    fireEvent.change(screen.getByRole("searchbox", { name: "Rechercher un Pokémon" }), { target: { value: "Wigglytuff" } });
    fireEvent.click(header().getByLabelText("Passer en vue Joueur"));
    fireEvent.click(screen.getByRole("button", { name: /^Grodoudou/ }));
    expect(habitats()).toEqual(["🏙️ Métropole Igone"]);

    fireEvent.click(header().getByLabelText("Passer en vue Meneur"));
    expect(habitats()).toEqual(["🏙️ Grande ville : Métropole Igone", "Échange avec Crystal si 6 badges"]);
  });

  it("lists the places of the Habitat column that have no sheet of their own, for masters only", () => {
    render(<PokedexScreen onBack={vi.fn()} isMaster />);
    fireEvent.click(header().getByLabelText("Passer en vue Joueur"));
    // Latios and Latias roam the Hameau de Lait too.
    const masterZones = { "Échanges Crystal": 1164, "Repère φ2": 635, Casino: 144, "Hameau de Lait": 912 };
    for (const zone of Object.keys(masterZones)) {
      expect(habitatList().queryByRole("button", { name: new RegExp(zone) })).not.toBeInTheDocument();
    }

    fireEvent.click(header().getByLabelText("Passer en vue Meneur"));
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
    selectHabitat("Hameau de Lait");
    search("Latios");
    expect(habitatPokemonRow("Latios")).toHaveTextContent("Parcourt Uneon");
    search("");

    // A place of the game master is not listed in the player view: the whole region again.
    fireEvent.click(header().getByLabelText("Passer en vue Joueur"));
    expect(habitatList().queryByRole("button", { name: /Casino/ })).not.toBeInTheDocument();
    expect(listTitle()).toHaveTextContent(/Tous$/);
    expect(zoneButtons()[0]).toHaveAttribute("aria-pressed", "true");
  });

  it("sizes the artwork of the lists with a slider, and remembers the size", () => {
    setSpoilers("shown");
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
    fireEvent.click(screen.getByRole("button", { name: /^Bulbizarre/ }));

    const intro = container.querySelector(".pokedex-detail .pokemon-detail-intro")!;
    const figure = intro.querySelector(".pokemon-detail-figure")!;
    expect(intro).toContainElement(screen.getByRole("heading", { level: 2, name: "Bulbizarre" }));
    expect(intro).toContainElement(screen.getByText("Évolution :"));
    expect([...figure.children].map((child) => child.classList[0])).toEqual(["pokemon-detail-art-wrap", "artwork-toggles"]);
    expect(within(figure.querySelector<HTMLElement>(".artwork-toggles")!).getByRole("button", { name: "Version chromatique" })).toBeInTheDocument();
    expect(within(figure.querySelector<HTMLElement>(".artwork-toggles")!).getByRole("button", { name: "Version attaquante" })).toBeInTheDocument();
    // Habitats and type matchups stay under the artwork, on the full width.
    expect(intro).not.toContainElement(screen.getByRole("heading", { name: "Habitats" }));
  });

  it("filters on several types at once: a Pokémon stays when one of its types is ticked", () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} />);
    const trigger = () => container.querySelector(".type-filter-trigger")!;
    search("Charizard");
    expect(listedNames(container)).toContain("Dracaufeu");

    // Every type is ticked at first: the first button then unticks them all.
    expect(trigger()).toHaveTextContent("Tous");
    fireEvent.click(trigger());
    expect(typeMenu().getByRole("button", { name: "Dragon" })).toHaveAttribute("aria-pressed", "true");
    const all = container.querySelector(".type-filter-all")!;
    expect(all).toHaveTextContent(/^Aucun$/);

    // A click unticks a type, and the menu stays open. Dracaufeu (Dragon, Feu) stays for its other type.
    fireEvent.click(typeMenu().getByRole("button", { name: "Dragon" }));
    expect(typeMenu().getByRole("button", { name: "Dragon" })).toHaveAttribute("aria-pressed", "false");
    expect(all).toHaveTextContent(/^Tous$/);
    expect(all).toHaveAccessibleName("Tous les types");
    expect(listedNames(container)).toContain("Dracaufeu");
    fireEvent.click(typeMenu().getByRole("button", { name: "Feu" }));
    expect(listedNames(container)).not.toContain("Dracaufeu");
    expect(trigger()).toHaveTextContent(/^\d+ types/);

    // "Tous" ticks them all again, "Aucun" unticks them all.
    fireEvent.click(all);
    expect(all).toHaveTextContent(/^Aucun$/);
    expect(all).toHaveAccessibleName("Aucun type");
    expect(listedNames(container)).toContain("Dracaufeu");
    fireEvent.click(all);
    expect(trigger()).toHaveTextContent("Aucun");
    expect(screen.getByText("Aucun Pokémon ne correspond à cette recherche.")).toBeInTheDocument();

    // A single ticked type is shown by its logo on the button of the filter.
    fireEvent.click(typeMenu().getByRole("button", { name: "Feu" }));
    expect(trigger().querySelector("img")).toHaveAttribute("title", "Feu");
    expect(trigger()).toHaveAccessibleName("Filtrer par type : Feu");
    expect(listedNames(container)).toContain("Dracaufeu");
    fireEvent.click(typeMenu().getByRole("button", { name: "Feu" }));
    fireEvent.click(typeMenu().getByRole("button", { name: "Glace" }));
    expect(listedNames(container)).not.toContain("Dracaufeu");

    // The Escape key closes the menu; the ticked types stay.
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("group", { name: "Filtrer par type" })).not.toBeInTheDocument();
    expect(trigger()).toHaveAccessibleName("Filtrer par type : Glace");
  });

  it("shows the emoji of each Pokémon in the mode « Emoji », and the types of those a character of the account has only", () => {
    const view = render(<PokedexScreen onBack={vi.fn()} />);
    expect(spoilerButton()).toHaveAccessibleName("Mode spoiler : Emoji");
    search("Bulbasaur");
    const row = () => habitatPokemonRow("Bulbizarre")!;
    const bulbizarre = workbookPokedex.find((pokemon) => pokemon.nameFr === "Bulbizarre")!;
    // Its emoji stands for its artwork.
    expect(bulbizarre.emoji).toBeTruthy();
    expect(row().querySelector(".pokemon-list-emoji")).toHaveTextContent(bulbizarre.emoji!);
    // Not possessed (its ball is not red), even wanted: neither its types nor their colours around the row.
    fireEvent.click(within(row()).getByRole("button", { name: "Voulu : Bulbizarre" }));
    expect(row()).not.toHaveClass("type-frame");
    expect(row().style.getPropertyValue("--type-1")).toBe("");
    expect(row().querySelector(".pokemon-type-tags")).not.toBeInTheDocument();
    // Possessed by a character of the account: both.
    view.rerender(<PokedexScreen onBack={vi.fn()} owned={new Set([bulbizarre.id])} />);
    expect(row()).toHaveClass("type-frame");
    expect(row().style.getPropertyValue("--type-1")).not.toBe("");
    expect(row().querySelector(".pokemon-type-tags")).toBeInTheDocument();
    // With the artworks of the lists, every Pokémon shows its types, possessed or not.
    view.rerender(<PokedexScreen onBack={vi.fn()} />);
    expect(row()).not.toHaveClass("type-frame");
    fireEvent.click(spoilerButton());
    expect(spoilerButton()).toHaveAccessibleName("Mode spoiler : Vignettes");
    expect(row()).toHaveClass("type-frame");
    expect(row().querySelector(".pokemon-type-tags")).toBeInTheDocument();
    expect(row().querySelector(".pokemon-list-emoji")).not.toBeInTheDocument();
  });

  it("frames rows and sheet with the colours of the types, from the first to the second", () => {
    // In the mode « Emoji », only a Pokémon possessed has a frame of its types.
    setSpoilers("thumbnails");
    const { container } = render(<PokedexScreen onBack={vi.fn()} />);
    const frame = (element: Element | null) => {
      const style = (element as HTMLElement).style;
      return [style.getPropertyValue("--type-1"), style.getPropertyValue("--type-2")];
    };
    search("Charizard");
    const row = screen.getByRole("button", { name: /^Dracaufeu ·/ }).closest(".pokemon-row")!;
    expect(row).toHaveClass("type-frame");
    expect(frame(row)).toEqual(["#5060e1", "#e62829"]);

    const sheet = container.querySelector(".pokedex-detail")!;
    expect(sheet).not.toHaveClass("type-frame");
    fireEvent.click(screen.getByRole("button", { name: /^Dracaufeu ·/ }));
    expect(sheet).toHaveClass("type-frame");
    expect(frame(sheet)).toEqual(["#5060e1", "#e62829"]);

    // A single type gives a frame of one colour.
    search("Bulbasaur");
    expect(frame(container.querySelector(".pokemon-row"))).toEqual(["#3fd8ff", "#3fd8ff"]);
  });

  it("hides list artwork, Mega and Gigantamax forms while the spoiler mode hides them", () => {
    const first = render(<PokedexScreen onBack={vi.fn()} />);
    // Hidden for a player until they choose.
    const button = spoilerButton;
    expect(button()).toHaveAccessibleName("Mode spoiler : Emoji");
    // The button shows the emoji of the mode in use, never greyed out: a mouse for « Emoji ».
    expect(button()).toHaveTextContent(/^🐭$/);
    expect(button()).not.toHaveAttribute("aria-pressed");
    expect(button()).not.toHaveClass("spoiler-off");
    expect(first.container.querySelector(".list-art-size")).not.toBeInTheDocument();
    search("Charizard");
    expect(listedNames(first.container)).toContain("Dracaufeu");
    expect(listedNames(first.container).some((name) => /Méga-|Gigamax/.test(name ?? ""))).toBe(false);
    expect(first.container.querySelector(".pokemon-row")).toHaveClass("without-art");
    expect(first.container.querySelector(".pokemon-list .pokemon-list-art")).not.toBeInTheDocument();
    // The sheet keeps its artwork.
    fireEvent.click(screen.getByRole("button", { name: /^Dracaufeu ·/ }));
    expect(first.container.querySelector("img.pokemon-detail-art")).toHaveAttribute("alt", "Dracaufeu");

    // "Vignettes": the artworks of the lists, still without the Mega and Gigantamax forms.
    fireEvent.click(button());
    expect(button()).toHaveAccessibleName("Mode spoiler : Vignettes");
    expect(button()).toHaveTextContent(/^🖼️$/);
    expect(screen.getByRole("slider", { name: "Taille des vignettes" })).toBeInTheDocument();
    expect(first.container.querySelector(".pokemon-list img.pokemon-list-art")).toBeInTheDocument();
    expect(listedNames(first.container).some((name) => /Méga-|Gigamax/.test(name ?? ""))).toBe(false);

    // A player has no "affichés": back to "cachés".
    fireEvent.click(button());
    expect(button()).toHaveAccessibleName("Mode spoiler : Emoji");
    expect(listedNames(first.container).some((name) => /Méga-|Gigamax/.test(name ?? ""))).toBe(false);

    // The choice is kept, and replaces the default of a game master (shown).
    first.unmount();
    const second = render(<PokedexScreen onBack={vi.fn()} isMaster />);
    expect(button()).toHaveAccessibleName("Mode spoiler : Emoji");
    // "Affichés", for a game master: the Mega and Gigantamax forms too.
    fireEvent.click(button());
    fireEvent.click(button());
    expect(button()).toHaveAccessibleName("Mode spoiler : Affichés");
    expect(button()).toHaveTextContent(/^👀$/);
    search("Charizard");
    expect(listedNames(second.container)).toContain("Dracaufeu Gigamax");
    expect(listedNames(second.container).some((name) => /^Méga-Dracaufeu/.test(name ?? ""))).toBe(true);
    expect(second.container.querySelector(".pokemon-list img.pokemon-list-art")).toBeInTheDocument();

    // Hiding again closes the sheet of a form that is no longer listed.
    fireEvent.click(screen.getByRole("button", { name: /^Dracaufeu Gigamax ·/ }));
    expect(screen.getByRole("heading", { name: "Dracaufeu Gigamax" })).toBeInTheDocument();
    fireEvent.click(button());
    expect(screen.queryByRole("heading", { name: "Dracaufeu Gigamax" })).not.toBeInTheDocument();
    expect(screen.getByText("Sélectionne un Pokémon pour consulter sa fiche.")).toBeInTheDocument();
  });

  it("shows \"vignettes\" to a player who had chosen \"affichés\", and \"affichés\" again to a game master", () => {
    setSpoilers("shown");
    const first = render(<PokedexScreen onBack={vi.fn()} />);
    expect(spoilerButton()).toHaveAccessibleName("Mode spoiler : Vignettes");
    search("Charizard");
    expect(listedNames(first.container).some((name) => /Méga-|Gigamax/.test(name ?? ""))).toBe(false);
    expect(first.container.querySelector(".pokemon-list img.pokemon-list-art")).toBeInTheDocument();
    first.unmount();
    render(<PokedexScreen onBack={vi.fn()} isMaster />);
    expect(spoilerButton()).toHaveAccessibleName("Mode spoiler : Affichés");
  });

  it("shows spoilers to a game master until they choose otherwise, and the tab of Sinnoh with them", () => {
    render(<PokedexScreen onBack={vi.fn()} isMaster />);
    expect(spoilerButton()).toHaveAccessibleName("Mode spoiler : Affichés");
    search("Méga-Florizarre");
    expect(resultCount()).toHaveTextContent(/^1 Pokémon$/);
    fireEvent.click(tabs().getByRole("button", { name: /^Sinnoh/ }));
    expect(listTitle()).toHaveTextContent(/Tous$/);

    // "Cachés" and "vignettes" hide the tab of Sinnoh: Uneon is shown instead.
    fireEvent.click(spoilerButton());
    expect(spoilerButton()).toHaveAccessibleName("Mode spoiler : Emoji");
    expect(tabs().queryByRole("button", { name: /^Sinnoh/ })).not.toBeInTheDocument();
    expect(tabs().getByRole("button", { name: /^Uneon/ })).toHaveClass("active");
    fireEvent.click(spoilerButton());
    expect(spoilerButton()).toHaveAccessibleName("Mode spoiler : Vignettes");
    expect(tabs().queryByRole("button", { name: /^Sinnoh/ })).not.toBeInTheDocument();
    fireEvent.click(spoilerButton());
    expect(tabs().getByRole("button", { name: /^Sinnoh/ })).toBeInTheDocument();
  });

  it("marks a Pokémon as wanted with its Poké Ball (blue), shows those of the characters of the account in red, and filters on them", () => {
    const salameche = workbookPokedex.find((pokemon) => pokemon.nameFr === "Salamèche")!;
    const first = render(<PokedexScreen onBack={vi.fn()} owned={new Set([salameche.id])} />);
    search("Bulbasaur");
    const ball = () => screen.getAllByRole("button", { name: "Voulu : Bulbizarre" });
    expect(ball()).toHaveLength(1);
    expect(ball()[0]).toHaveAttribute("aria-pressed", "false");
    expect(ball()[0]).toHaveAttribute("data-state", "none");
    // The ball comes before the French name.
    expect(ball()[0].nextElementSibling).toBe(screen.getByRole("button", { name: /^Bulbizarre ·/ }));

    // A click marks it as wanted, blue with a small heart, without opening the sheet.
    fireEvent.click(ball()[0]);
    expect(ball()[0]).toHaveAttribute("aria-pressed", "true");
    expect(ball()[0]).toHaveAttribute("data-state", "wanted");
    expect(ball()[0].querySelector(".capture-symbol")).toHaveTextContent("♥");
    expect(screen.getByText("Sélectionne un Pokémon pour consulter sa fiche.")).toBeInTheDocument();
    // Wanted is not possessed: the count does not tell of it.
    expect(resultCount()).toHaveTextContent(/^1 Pokémon$/);

    // The sheet has the same ball, in the same state.
    fireEvent.click(screen.getByRole("button", { name: /^Bulbizarre ·/ }));
    expect(ball()).toHaveLength(2);
    expect(first.container.querySelector(".pokemon-detail-eyebrow .capture-toggle")).toHaveAttribute("data-state", "wanted");

    // A Pokémon of a character of the account is possessed: red with ✓, which a click does not take away.
    search("Charmander");
    const row = within(habitatPokemonRow("Salamèche")!);
    const owned = row.getByRole("img", { name: "Possédé : Salamèche" });
    expect(owned).toHaveAttribute("data-state", "owned");
    expect(owned.querySelector(".capture-symbol")).toHaveTextContent("✓");
    expect(row.queryByRole("button", { name: /^Voulu/ })).not.toBeInTheDocument();
    expect(resultCount()).toHaveTextContent(/^1 Pokémon, dont 1 possédé$/);

    // « Possession »: several choices at once, with « Tous » / « Aucun » as the filter of the types; « Non possédés » last.
    search("");
    fireEvent.click(screen.getByRole("button", { name: "Filtrer : Possession" }));
    const menu = within(screen.getByRole("group", { name: "Filtrer : Possession" }));
    // One column, the Poké Ball of each choice at its left (demand of 27/12/2026).
    expect(menu.getAllByRole("button").map((button) => button.querySelector(".choice-filter-text")?.textContent ?? button.textContent)).toEqual(["Aucun", "Possédés", "Voulus", "Non possédés"]);
    expect(menu.getAllByRole("button").slice(1).map((button) => button.querySelector(".capture-legend")?.getAttribute("data-state"))).toEqual(["owned", "wanted", "none"]);
    /** Only these choices ticked. */
    const only = (...labels: string[]) => {
      // « Tous » ticks them all, then « Aucun » unticks them all.
      if (menu.getAllByRole("button")[0].textContent === "Tous") fireEvent.click(menu.getByRole("button", { name: "Tous" }));
      fireEvent.click(menu.getByRole("button", { name: "Aucun" }));
      for (const label of labels) fireEvent.click(menu.getByRole("button", { name: label }));
    };
    only();
    expect(listedNames(first.container)).toEqual([]);
    only("Possédés");
    expect(listedNames(first.container)).toEqual(["Salamèche"]);
    expect(resultCount()).toHaveTextContent(/^1 Pokémon$/);
    only("Voulus");
    expect(listedNames(first.container)).toEqual(["Bulbizarre"]);
    only("Possédés", "Voulus");
    expect(listedNames(first.container)).toEqual(["Bulbizarre", "Salamèche"]);
    only("Non possédés");
    expect(listedNames(first.container)).not.toContain("Salamèche");
    expect(listedNames(first.container)).toContain("Bulbizarre");
    expect(listedNames(first.container).length).toBeGreaterThan(1000);

    // The filter also applies to the habitats.
    only("Voulus");
    expect(habitatList().getByRole("button", { name: /Tous 1 Pokémon$/ })).toBeInTheDocument();
    expect(habitatList().getByRole("button", { name: /Pente Nue 1 Pokémon$/ })).toBeInTheDocument();
    expect(habitatList().getByRole("button", { name: /Plaine Conscience 0 Pokémon$/ })).toBeInTheDocument();

    // What is wanted is kept from one visit to the next; a second click greys the ball again.
    first.unmount();
    render(<PokedexScreen onBack={vi.fn()} />);
    search("Bulbasaur");
    expect(ball()[0]).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(ball()[0]);
    expect(ball()[0]).toHaveAttribute("aria-pressed", "false");
  });

  it("keeps the Pokémon wanted and the spoiler mode of each account, and gives the former marks « capturé » up", async () => {
    const store = fakeStore({ sacha: { wanted: ["U1"], spoilers: "thumbnails", captured: ["U7"] } as UserSettings });
    await startUserSession(store, "sacha");
    const first = render(<PokedexScreen onBack={vi.fn()} />);
    expect(spoilerButton()).toHaveAccessibleName("Mode spoiler : Vignettes");
    search("Squirtle");
    expect(screen.getByRole("button", { name: "Voulu : Carapuce" })).toHaveAttribute("aria-pressed", "false");
    search("Charmander");
    fireEvent.click(screen.getByRole("button", { name: "Voulu : Salamèche" }));
    expect(new Set(store.saved.sacha.wanted)).toEqual(new Set(["U1", "U4"]));
    expect(store.saved.sacha).not.toHaveProperty("captured");
    first.unmount();

    // Another account of the same browser wants its own Pokémon.
    await startUserSession(store, "ondine");
    render(<PokedexScreen onBack={vi.fn()} />);
    expect(spoilerButton()).toHaveAccessibleName("Mode spoiler : Emoji");
    search("Charmander");
    expect(screen.getByRole("button", { name: "Voulu : Salamèche" })).toHaveAttribute("aria-pressed", "false");
    expect(store.saved.sacha.wanted).toHaveLength(2);
  });

  it("switches between the male and female artworks, in usual or shiny colours", () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} />);
    search("Bulbasaur");
    fireEvent.click(screen.getByRole("button", { name: /^Bulbizarre ·/ }));
    const toggles = within(container.querySelector<HTMLElement>(".artwork-toggles")!);
    const shownSex = () => container.querySelector(".sex-toggle")?.textContent;

    // The main artwork of Bulbizarre is the male; the workbook notes the female apart.
    expect(sheetImage(container)).toContain("1ReBxfl_E4k3Qs7kIAOhCMPYvpAhuLfPp");
    expect(shownSex()).toBe("♂️");
    fireEvent.click(toggles.getByRole("button", { name: "Afficher l’illustration femelle" }));
    expect(sheetImage(container)).toContain("11ObIBuFg6QHri3_bwntAMObaMD2UNkeH");
    expect(shownSex()).toBe("♀️");

    // Same rule as the attacking artwork: the star gives the shiny colours of the artwork shown.
    fireEvent.click(toggles.getByRole("button", { name: "Version chromatique" }));
    expect(sheetImage(container)).toContain("1rRzfFjUHE0sCtgmpedzYjWvdBNJvzqvp");
    fireEvent.click(toggles.getByRole("button", { name: "Afficher l’illustration mâle" }));
    expect(sheetImage(container)).toContain("155kSnEd_izQE-Uc1dFEOeB9imLiDnqqZ");
    expect(shownSex()).toBe("♂️");
    fireEvent.click(toggles.getByRole("button", { name: "Version attaquante" }));
    expect(sheetImage(container)).toContain("1o9fTymn1X_Yz5QXuZpQNJIWVDS1zn_z2");

    // A Pokémon with a single artwork has no such button.
    search("Charmander");
    fireEvent.click(screen.getByRole("button", { name: /^Salamèche ·/ }));
    expect(container.querySelector(".sex-toggle")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Autre illustration" })).not.toBeInTheDocument();
  });

  it("goes through the other artworks of a Pokémon with a single button", () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} />);
    search("Galopa");
    fireEvent.click(screen.getByRole("button", { name: /^Galopa ·/ }));
    const other = screen.getByRole("button", { name: "Autre illustration" });
    const main = sheetImage(container);
    expect(other).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(other);
    expect(sheetImage(container)).toContain("1cXU99NdGs-MNnlBFhdasbenKVDHBTldR");
    expect(other).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Version chromatique" }));
    expect(sheetImage(container)).toContain("1n8uPmmw2UeX0uUhzr7EG21JH54hLBGbM");

    // After the last one, the main artwork again.
    fireEvent.click(other);
    expect(other).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(screen.getByRole("button", { name: "Version chromatique" }));
    expect(sheetImage(container)).toBe(main);
  });

  it("links the name of the sheet to where the artwork shown comes from, in a new tab", () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} />);
    search("Bulbasaur");
    fireEvent.click(screen.getByRole("button", { name: /^Bulbizarre ·/ }));
    const link = () => within(screen.getByRole("heading", { level: 2, name: "Bulbizarre" })).getByRole("link", { name: "Bulbizarre" });
    const toggles = within(container.querySelector<HTMLElement>(".artwork-toggles")!);

    expect(link()).toHaveAttribute("href", "https://youtu.be/aTtWJxgSi0w?si=9TQzxXyKZO5DodkL&t=66");
    expect(link()).toHaveAttribute("target", "_blank");
    fireEvent.click(toggles.getByRole("button", { name: "Afficher l’illustration femelle" }));
    expect(link()).toHaveAttribute("href", "https://youtu.be/qBAZk6aQ4n8?si=8-1RC9Gf-UjpaeT5&t=45");
    fireEvent.click(toggles.getByRole("button", { name: "Version attaquante" }));
    expect(link()).toHaveAttribute("href", "https://idontbeau.files.wordpress.com/2014/11/ice-cie-baby.jpg");

    // "n" is the usual artwork, another letter the artwork of that letter.
    search("Galopa");
    fireEvent.click(screen.getByRole("button", { name: /^Galopa ·/ }));
    const galopa = () => within(screen.getByRole("heading", { level: 2, name: "Galopa" })).getByRole("link");
    expect(galopa()).toHaveAttribute("href", "https://www.instagram.com/p/CSuVpxRL31a");
    fireEvent.click(screen.getByRole("button", { name: "Autre illustration" }));
    expect(galopa().getAttribute("href")).toMatch(/^https:\/\/www\.reddit\.com\//);
  });

  it("finds the codes that start with what follows the leading zeros of a search", () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} isMaster />);
    const codes = () => [...container.querySelectorAll(".pokemon-list small")].map((details) => details.textContent!.split(" · ").pop()!);

    search("011");
    // 11, 110 to 119 and their forms; U1011 holds "011" as before.
    expect(codes()).toEqual(expect.arrayContaining(["U11", "U111", "U111S", "U119", "UM110+1", "U1011"]));
    expect(codes()).not.toEqual(expect.arrayContaining(["U211"]));
    expect(codes().every((code) => /^\D*11/.test(code) || code.includes("011"))).toBe(true);
    expect(codes()).toHaveLength(21);

    // Without the zero, the search finds the code anywhere, as before.
    search("11");
    expect(codes()).toEqual(expect.arrayContaining(["U11", "U211", "U311"]));
  });

  it("offers the colours of the site as small circles without names, and the journal as a newspaper", () => {
    render(<PokedexScreen onBack={vi.fn()} />);
    fireEvent.click(header().getByRole("button", { name: "Apparence du site" }));
    const colors = within(header().getByRole("group", { name: "Couleur du site" }));
    const circles = colors.getAllByRole("button").filter((circle) => !circle.classList.contains("color-custom"));
    expect(circles).toHaveLength(17);
    // No name under the circles: it is their accessible name and their tooltip.
    expect(circles.every((circle) => circle.textContent === "" && circle.title !== "")).toBe(true);
    // Each circle is ringed by the colour that the borders take with it.
    expect(colors.getByRole("button", { name: "Violet" }).style.borderColor).not.toBe("");
    // The last one opens the free choice among all colours.
    expect(colors.getByRole("button", { name: "Couleur personnalisée" })).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(colors.getByRole("button", { name: "Violet" }));
    expect(localStorage.getItem("pokemon-uneon:color")).toBe("#7a2fc2");
    expect(colors.getByRole("button", { name: "Violet" })).toHaveAttribute("aria-pressed", "true");
    expect(header().getByRole("button", { name: "Journal" })).toHaveTextContent(/^📰$/);
  });

  it("hides the kind of every place from players, Détour included, and names Mont Struosité", () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} isMaster />);
    const sheet = () => container.querySelector<HTMLElement>(".pokemon-habitats")!.textContent ?? "";
    search("Herbizarre");
    fireEvent.click(screen.getByRole("button", { name: /^Herbizarre ·/ }));
    // The game master reads where the place is.
    expect(sheet()).toMatch(/Détour 3 : 🗻\s?Mont Struosité|🗻\s?Détour 3 : Mont Struosité/);
    expect(sheet()).not.toContain("Mont Strueux");

    fireEvent.click(header().getByLabelText("Passer en vue Joueur"));
    expect(sheet()).toMatch(/🗻\s?Mont Struosité/);
    expect(sheet()).not.toMatch(/Détour|Route 8|Mont Strueux/);

    // After a condition too, even without its colon: "Dans l'eau Route 8 : Pente Nue".
    expect(habitatsOf(container, "Limagma glacé")).toEqual(["Pente Nue", "Pente Nue (dans l'eau)"]);
    // Inside a sentence: "Plateau Mnipotence près de Détour 3 : Mont Strueux".
    expect(habitatsOf(container, "Éthernatos")).toEqual(["Plateau Mnipotence près de Mont Struosité"]);
  });

  it("writes the conditions of a place after its name, in brackets, for that place and the next ones", () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} isMaster />);
    // "De nuit : Grande ville : Métropole Igone, Route 4 : Ligne Ifuge, De jour : Ville arène ténèbres : Cité Les Viseurs, …":
    // a condition written before a place also holds for the next ones, until another condition.
    // The entries that close the list (the town built, the lair, the trades) take none.
    expect(habitatsOf(container, "Caninos mâle")).toEqual([
      "Grande ville : Métropole Igone (de nuit)",
      "Route 4 : Ligne Ifuge (de nuit)",
      "Ville arène ténèbres : Cité Les Viseurs (de jour)",
      // Listed as the habitats beside the Pokémon are: the trades, the lair, then the town built.
      "Échange avec Crystal si 2 badges",
      "Empruntable Nv 1 : Repère Team des Teams : Repère φ2 (Phi-deux)",
      "Ville que l'on crée : Hameau De Lait - Zone Électrique : Salle d'arcade",
    ]);

    fireEvent.click(header().getByLabelText("Passer en vue Joueur"));
    expect(habitatTexts(container)).toEqual(["Métropole Igone (de nuit)", "Ligne Ifuge (de nuit)", "Cité Les Viseurs (de jour)"]);
    expect(habitatsOf(container, "Stari")).toEqual(["Regroupement Chantier (de nuit)", "Val Sahérienne (de nuit)"]);
    // The same place twice, on land and in the water: side by side, in the order of the list of habitats.
    expect(habitatsOf(container, "Ptitard")).toEqual([
      "Bourg Saint Fines-Herbes (dans l'eau)", "Plaine Conscience (dans l'eau)", "Coin Plante-au-feu (dans l'eau)",
      "Côte Eau (dans l'eau)", "Bourgade Âge-Lointain", "Bourgade Âge-Lointain (dans l'eau)", "Marais Veur", "Marais Veur (dans l'eau)",
    ]);
    // A condition cut by a comma: "Dans l'eau, de nuit : Route 5 : Canal Terre".
    expect(habitatsOf(container, "Sharpedo")).toEqual(["Canal Terre (dans l'eau, de nuit)", "Épave Enture (dans l'eau)"]);
    // "Casino de Métropole Igone", kept for the game master, neither takes the condition nor ends it.
    expect(habitatsOf(container, "Tarsal Yin")).toEqual(["Métropole Igone (de jour)", "Bourgade Âge-Lointain (de jour)"]);
    // The other conditions of the column are written the same way.
    expect(habitatsOf(container, "Fouinette")).toEqual([
      "Bourg Saint Fines-Herbes (en hiver)", "Plaine Conscience (en hiver)", "Coin Plante-au-feu (en hiver)", "Pente Nue",
    ]);
    expect(habitatsOf(container, "Amonita")).toEqual(["Regroupement Chantier (à faire revivre)"]);
    expect(habitatsOf(container, "Rayquaza")).toEqual(["Val Sahérienne (unique)", "Désert aux ions (unique)"]);
  }, 20000);

  it("keeps the places met after the end of the game or in a scenario for the game master", () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} isMaster />);
    expect(habitatsOf(container, "Ho-Oh")).toEqual(["Route 1 : Plaine Conscience (après la fin du jeu, de jour)"]);
    expect(habitatsOf(container, "Celebi")).toEqual(["Route 7 : Marais Veur (après la fin du jeu)"]);
    expect(habitatsOf(container, "Genesect")).toEqual(["Fondation Æther (spécifique à un scénario)"]);
    expect(habitatsOf(container, "Mewtwo")).toEqual(["Grande ville : Métropole Igone (spécifique à un scénario post-game)"]);

    fireEvent.click(header().getByLabelText("Passer en vue Joueur"));
    for (const name of ["Ho-Oh", "Celebi", "Genesect", "Mewtwo"]) {
      expect(habitatsOf(container, name)).toEqual([]);
      // The sheet is the one of that Pokémon, without any section of habitats.
      expect(container.querySelector(".pokedex-detail h2")).toHaveTextContent(name);
      expect(container.querySelector(".pokemon-habitats")).not.toBeInTheDocument();
    }
  }, 20000);

  it("lists the habitats of the sheet in the order of the list of habitats beside the Pokémon", () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} isMaster />);
    const order = zoneNames().slice(1);
    const special: Array<[RegExp, string]> = [[/Casino/, "Casino"], [/Hameau De Lait/, "Hameau de Lait"], [/Repère φ2/, "Repère φ2"], [/Crystal/, "Échanges Crystal"]];
    const rank = (line: string) => {
      const zone = special.find(([pattern]) => pattern.test(line))?.[1]
        ?? order.find((name) => line.toLowerCase().includes(name.toLowerCase()));
      return zone ? order.indexOf(zone) : order.length;
    };
    // The column writes Plaine Conscience after Marais Veur and Côte Eau for Mystherbe, among others.
    for (const name of ["Têtampoule", "Mystherbe", "Caninos mâle", "Tiplouf", "Ptitard", "Salamèche"]) {
      const ranks = habitatsOf(container, name).map(rank);
      expect(ranks, name).toEqual([...ranks].sort((a, b) => a - b));
    }
    // "Casino de Métropole Igone" comes with the Casino, after the places of the region.
    const salameche = habitatsOf(container, "Salamèche");
    expect(salameche.findIndex((line) => /Casino/.test(line))).toBeGreaterThan(salameche.findIndex((line) => /Crystal/.test(line)));
  });

  it("says that Latios and Latias roam Uneon", () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} />);
    expect(habitatsOf(container, "Latios")).toEqual(["Parcourt Uneon"]);
    expect(habitatsOf(container, "Latias")).toEqual(["Parcourt Uneon"]);
  });

  it("counts Latios and Latias in every habitat of Uneon, up to the Hameau Diable", () => {
    render(<PokedexScreen onBack={vi.fn()} />);
    const roamed = [
      "Bourg Saint Fines-Herbes", "Plaine Conscience", "Coin Plante-au-feu", "Forêt Alizé", "Regroupement Chantier",
      "Mine de rien", "Métropole Igone", "Ligne Ifuge", "Volcan Fer", "Côte Eau", "Canal Terre", "Épave Enture",
      "Val Sahérienne", "Désert aux ions", "Bourgade Âge-Lointain", "Marais Veur", "Cité Les Viseurs", "Pente Nue",
      "Commune Hiver", "Mont Struosité", "Cimetière Rance", "Hameau Diable",
    ];
    search("Latios");
    // The name typed first; Latias, one key away from it, is found after it (request of 28/12/2026).
    expect(listedNames(document.body)).toEqual(["Latios", "Latias"]);
    const found = zoneButtons().slice(1).filter((button) => !button.classList.contains("without-pokemon"));
    expect(found.map((button) => button.querySelector(".habitat-name")!.textContent!.replace(/^\S+ /, ""))).toEqual(roamed);
    found.forEach((button) => expect(button).toHaveAccessibleName(/ 2 Pokémon$/));

    // Where no zone sheet lists them, the row says that they roam the region; elsewhere, how the sheet meets them.
    search("");
    selectHabitat("Hameau Diable");
    search("Lati");
    expect(listedNames(document.body)).toEqual(expect.arrayContaining(["Latias", "Latios"]));
    expect(habitatPokemonRow("Latios")).toHaveTextContent("Parcourt Uneon");
    search("");
    selectHabitat("Plaine Conscience");
    search("Latios");
    expect(habitatPokemonRow("Latios")).not.toHaveTextContent("Parcourt Uneon");
  });

  it("lists the Colonnes Lance just before the Monde distorsion, among the places of Sinnoh only", () => {
    render(<PokedexScreen onBack={vi.fn()} isMaster />);
    expect(zoneNames()).not.toContain("Colonnes Lance");
    fireEvent.click(tabs().getByRole("button", { name: /^Sinnoh/ }));
    expect(zoneNames()).toEqual(["Tous", "Colonnes Lance", "Monde distorsion"]);
  });

  it("takes the condition of the zone sheet where the Habitat column says otherwise", () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} isMaster />);
    // "De nuit : Grande ville : Métropole Igone, Dans l'eau : Route 1 : Plaine Conscience, …", as the sheet of
    // Métropole Igone says since the workbook was corrected.
    const tetampoule = habitatsOf(container, "Têtampoule");
    expect(tetampoule).toContain("Route 1 : Plaine Conscience (dans l'eau)");
    expect(tetampoule).toContain("Grande ville : Métropole Igone (de nuit)");
    // Where both agree, the column is written as it is.
    expect(habitatsOf(container, "Gallame Yin")[0]).toBe("Grande ville : Métropole Igone (de jour)");
    expect(habitatsOf(container, "Mogpeko de nuit")[0]).toBe("Ville arène ténèbres : Cité Les Viseurs (de nuit)");
    // The sheet of Commune Hiver has no rows in the water nor at night yet: what the column says stays.
    expect(habitatsOf(container, "Tiplouf")).toContain("Ville arène glace : Commune hiver (dans l'eau)");

    // The rows of the habitat agree with the sheet.
    search("");
    selectHabitat("Métropole Igone");
    search("Têtampoule");
    expect(habitatPokemonRow("Têtampoule")).toHaveTextContent("Hautes Herbes, Visible, De nuit");
    expect(habitatPokemonRow("Têtampoule")).not.toHaveTextContent("Dans l'eau");
  }, 20000);

  it("gives each talent its own link, after the sign of its sex, and leaves the question mark out of the address", () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} />);
    const talent = () => [...container.querySelectorAll<HTMLElement>(".pokemon-detail-intro p")].find((line) => line.textContent?.startsWith("Talent"))!;
    const links = () => within(talent()).getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")]);
    search("Houndour");
    fireEvent.click(screen.getByRole("button", { name: /^Malosse ·/ }));
    // "M : Rivalité ; F : Cran" in the workbook.
    expect(talent()).toHaveTextContent(/^Talent : ♂️ Rivalité ; ♀️ Cran$/);
    expect(within(talent()).getByRole("img", { name: "mâle" })).toHaveTextContent("♂️");
    expect(within(talent()).getByRole("img", { name: "femelle" })).toHaveTextContent("♀️");
    expect(links()).toEqual([["Rivalité", "https://www.pokepedia.fr/Rivalit%C3%A9"], ["Cran", "https://www.pokepedia.fr/Cran"]]);

    // "Puanteur ?": the talent is not certain; the question mark is neither in the link nor in its address.
    search("Moufflair mâle");
    fireEvent.click(screen.getByRole("button", { name: /^Moufflair mâle ·/ }));
    expect(talent()).toHaveTextContent(/^Talent : Puanteur \?$/);
    expect(links()).toEqual([["Puanteur", "https://www.pokepedia.fr/Puanteur"]]);
  });

  it("lists the types without a picture of their own once, as Inconnu", () => {
    // The Mega forms of the list are for a game master (spoilers shown).
    const { container } = render(<PokedexScreen onBack={vi.fn()} isMaster />);
    search("Terapagos");
    fireEvent.click(container.querySelector(".type-filter-trigger")!);
    const menu = within(container.querySelector<HTMLElement>(".type-filter-menu")!);
    // Divin and Stellaire are both drawn with the picture of the unknown type: one entry for them.
    expect(menu.getAllByRole("button", { name: "Inconnu" })).toHaveLength(1);
    expect(menu.getAllByRole("button").filter((button) => button.querySelector('img[src*="Type_Inconnu"]'))).toHaveLength(1);
    expect(menu.queryByRole("button", { name: /Divin|Stellaire/ })).not.toBeInTheDocument();

    // That entry stands for all of them.
    fireEvent.click(container.querySelector(".type-filter-all")!);
    expect(listedNames(container)).toEqual([]);
    fireEvent.click(menu.getByRole("button", { name: "Inconnu" }));
    // The name itself, then the one that starts with it, then the one that holds it (request of 28/12/2026).
    expect(listedNames(container)).toEqual(["Terapagos", "Terapagos Gigamax", "Méga-Terapagos"]);
    search("Silvallié");
    expect(listedNames(container)).toEqual(["Silvallié primordial", "Méga-Silvallié"]);
  });

  it("uses the charged, flying or defending artworks as attacking artworks", () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} />);
    const attack = () => within(container.querySelector<HTMLElement>(".artwork-toggles")!).getByRole("button", { name: "Version attaquante" });
    search("Tropius mâle");
    fireEvent.click(screen.getByRole("button", { name: /^Tropius mâle ·/ }));
    const main = sheetImage(container);
    // No other button for it: the flying artwork is the attacking one.
    expect(screen.queryByRole("button", { name: "Autre illustration" })).not.toBeInTheDocument();
    fireEvent.click(attack());
    expect(sheetImage(container)).toContain("1_-bmw_BO1GKiUAKcfFHaKIY0o-e-eTU5");
    expect(attack()).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Illustration : volant")).toBeInTheDocument();
    fireEvent.click(attack());
    expect(sheetImage(container)).toBe(main);
    expect(attack()).toHaveAttribute("aria-pressed", "false");

    // With an attacking artwork already, the button goes through both before the usual artwork.
    search("Altaria orageux");
    fireEvent.click(screen.getByRole("button", { name: /^Altaria orageux ·/ }));
    const usual = sheetImage(container);
    fireEvent.click(attack());
    expect(sheetImage(container)).toContain("10C504j3NvLLkfsTrH9beQVZHdKodp0eC");
    fireEvent.click(attack());
    expect(screen.getByText("Illustration : chargé")).toBeInTheDocument();
    expect(attack()).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(attack());
    expect(sheetImage(container)).toBe(usual);

    // "Percé" is after an attack received: it stays an other artwork.
    search("Bekaglaçon");
    fireEvent.click(screen.getByRole("button", { name: /^Bekaglaçon ·/ }));
    fireEvent.click(screen.getByRole("button", { name: "Autre illustration" }));
    expect(sheetImage(container)).toContain("1bQucLd57dDL0GEbDrcV0VZFqGh-eNPpM");
    expect(screen.getByText("Illustration : percé")).toBeInTheDocument();
  });

  it("lists the Pokémon that Métamorph can look like, and ignores the letter of Bouquetagne", () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} />);
    search("Métamorph");
    fireEvent.click(screen.getByRole("button", { name: /^Métamorph ·/ }));
    const list = screen.getByRole("combobox", { name: "Autre illustration" });
    const options = within(list).getAllByRole("option").map((option) => option.textContent ?? "");
    expect(options).toHaveLength(91);
    // The file of the second "Luxray" of the Drive folder was renamed: it is Carchacrok.
    expect(options.filter((name) => name === "Luxray")).toHaveLength(1);
    expect(options).toContain("Carchacrok");
    // The attacking artworks are not appearances of their own.
    expect(options.some((name) => /attaquant/.test(name))).toBe(false);
    const main = sheetImage(container);
    const attack = () => screen.queryByRole("button", { name: "Version attaquante" });
    // Métamorph itself has no attacking artwork: the button only comes with an appearance that has one.
    expect(attack()).not.toBeInTheDocument();

    fireEvent.change(list, { target: { value: "t047" } });
    expect(sheetImage(container)).toContain("1XhhttP5P2jnpGG97qHfJqp2v75S2rpRB");
    expect(attack()).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(attack()!);
    expect(sheetImage(container)).toContain("1vQW5GxFPdsNiGcmL4sydzz5wHy_BBi3G");
    expect(screen.getByText("Illustration : Parasect attaquant")).toBeInTheDocument();
    expect(attack()).toHaveAttribute("aria-pressed", "true");
    // The list still names the appearance, and a second click comes back to it, not to Métamorph.
    expect(list).toHaveValue("t047");
    fireEvent.click(attack()!);
    expect(sheetImage(container)).toContain("1XhhttP5P2jnpGG97qHfJqp2v75S2rpRB");
    expect(screen.getByText("Illustration : Parasect")).toBeInTheDocument();
    expect(attack()).toHaveAttribute("aria-pressed", "false");

    // Florizarre has none: no button while Métamorph looks like it.
    fireEvent.change(list, { target: { value: "t003" } });
    expect(attack()).not.toBeInTheDocument();
    expect(sheetImage(container)).toContain("1nbDiIYlS6-V9YEONE5K9Rcg1-DXOWnJJ");
    expect(screen.getByText("Illustration : Florizarre")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Version chromatique" }));
    expect(sheetImage(container)).toContain("1IqMOAC27yp-UHIdS1jKZ2C2JuTn3bneU");
    fireEvent.click(screen.getByRole("button", { name: "Version chromatique" }));
    fireEvent.change(list, { target: { value: "base" } });
    expect(sheetImage(container)).toBe(main);

    search("Bouquetagne");
    fireEvent.click(screen.getByRole("button", { name: /^Bouquetagne/ }));
    expect(screen.queryByRole("button", { name: "Autre illustration" })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Autre illustration" })).not.toBeInTheDocument();
  });

  it("returns to the tables when requested", () => {
    const onBack = vi.fn();
    render(<PokedexScreen onBack={onBack} />);
    // An emoji, its name in the tooltip.
    expect(header().getByRole("button", { name: "Retour aux tables" })).toHaveTextContent("↩️");
    expect(header().getByRole("button", { name: "Retour aux tables" })).toHaveAttribute("title", "Retour aux tables");
    fireEvent.click(header().getByRole("button", { name: "Retour aux tables" }));
    expect(onBack).toHaveBeenCalledOnce();
  });

  it("lets the user draw the base statistics as a radar, and keeps that choice", () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} isMaster />);
    fireEvent.click(screen.getByRole("button", { name: /^Bulbizarre/ }));
    expect(container.querySelector(".pokemon-stat-bar")).not.toBeNull();
    expect(container.querySelector(".stats-radar")).toBeNull();
    fireEvent.click(within(container.querySelector<HTMLElement>(".pokemon-stats")!).getByRole("button", { name: "Afficher les statistiques en radar" }));
    expect(container.querySelector(".stats-radar")).toHaveAttribute("aria-label", expect.stringMatching(/^Radar : PV \d+/));
    expect(container.querySelector(".pokemon-stat-bar")).toBeNull();
    expect(localStorage.getItem("pokemon-uneon:guest-settings")).toContain('"statsView":"radar"');
    fireEvent.click(within(container.querySelector<HTMLElement>(".pokemon-stats")!).getByRole("button", { name: "Afficher les statistiques en barres" }));
    expect(container.querySelector(".stats-radar")).toBeNull();
    // Each change redraws the whole page: about fifteen seconds in jsdom, more on a busy machine.
  }, 60_000);

  it("shows the artwork of the sheet large in the middle of the page, until Escape", () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /^Bulbizarre/ }));
    // Looked for by their attributes: a search by role in the whole page, with its 1 400 rows, takes seconds each time.
    fireEvent.click(container.querySelector<HTMLElement>('[aria-label="Agrandir l’illustration de Bulbizarre"]')!);
    expect(container.querySelector('[role="dialog"]')).toHaveAttribute("aria-label", "Illustration de Bulbizarre");
    // « [emoji] Nom [types] » under it, the name leading to the page of the picture (demand of 29/12/2026).
    const caption = container.querySelector('[role="dialog"] figcaption')!;
    expect(caption.textContent).toMatch(/^\S+ Bulbizarre/u);
    expect(caption.querySelector("a")).toHaveAttribute("href", expect.stringMatching(/^https?:/));
    expect(caption.querySelectorAll("img").length).toBeGreaterThan(0);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    // Opening and closing redraw the whole page twice: more than ten seconds in jsdom, twice that on a busy machine.
  }, 60_000);

  it("shows, for exactly ten forms, the nine that are not drawn under the artwork", async () => {
    const { container } = render(<PokedexScreen onBack={vi.fn()} />);
    await openOfficials();
    openSheet("Couafarel");
    const sheet = within(container.querySelector<HTMLElement>(".pokedex-detail")!);
    const buttons = () => within(sheet.getByRole("group", { name: "Forme" })).getAllByRole("button");
    expect(buttons()).toHaveLength(9);
    expect(sheet.getByRole("group", { name: "Forme" })).toHaveClass("form-thumbnails-nine");
    const labels = () => buttons().map((button) => button.getAttribute("aria-label"));
    const before = labels();
    expect(before).not.toContain("Forme Sauvage");
    fireEvent.click(buttons()[0]);
    expect(labels()).toHaveLength(9);
    expect(labels()).not.toContain(before[0]);
    expect(labels()).toContain("Forme Sauvage");
  });
});
