import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import PokedexScreen from "./PokedexScreen";
import { endUserSession } from "./userData";
import type { PokedexMark } from "./types";

// The Pokédex of each character (migration 0011, questionnaires 70 to 76): a selector, the colours of the Poké Balls,
// the filters « Vus » and « Possédés », the count of the list and a click on a Poké Ball.

const CHARACTERS = [{ id: "iris", name: "Iris" }, { id: "zoe", name: "Zoé" }];

const mark = (pokemonId: string, flags: Partial<Omit<PokedexMark, "pokemonId">>): PokedexMark => ({
  pokemonId, seen: false, owned: false, current: false, shiny: false, wanted: false, ...flags,
});

/** Iris has a shiny Bulbizarre, saw Salamèche and had a Carapuce; Zoé wants Herbizarre and has a Salamèche. */
function marks(): Record<string, PokedexMark[]> {
  return {
    iris: [
      mark("U1", { seen: true, owned: true, current: true, shiny: true }),
      mark("U4", { seen: true }),
      mark("U7", { seen: true, owned: true }),
    ],
    zoe: [
      mark("U2", { wanted: true }),
      mark("U4", { seen: true, owned: true, current: true }),
    ],
  };
}

function fakeAdapter(found: Record<string, PokedexMark[]> = marks()) {
  return {
    loadPokedex: vi.fn(async () => structuredClone(found)),
    setPokedexWanted: vi.fn(async (_characterId: string | null, _pokemonId: string, _wanted: boolean) => undefined),
  };
}

const rowOf = (name: string) => [...document.querySelectorAll<HTMLElement>(".pokedex-list-panel .pokemon-row")]
  .find((row) => row.querySelector("strong")?.textContent === name) ?? null;
/** The state its Poké Ball shows in the list: owned, wanted, previous, seen or none. */
const stateOf = (name: string) => rowOf(name)?.querySelector(".capture-toggle")?.getAttribute("data-state");
const starsOf = (name: string) => rowOf(name)?.querySelector(".capture-stars") !== null;
const ballOf = (name: string) => rowOf(name)!.querySelector<HTMLElement>(".capture-toggle")!;
// Found by their label in the page itself: a search by role reads the styles of the whole list, seconds each time.
const findPokedexSelect = () => [...document.querySelectorAll("label")].find((label) => label.querySelector("span")?.textContent === "Pokédex de")?.querySelector("select") ?? null;
const pokedexSelect = () => findPokedexSelect()!;
/** The menu of the filter « Possession », opened. */
function marksMenu() {
  const group = () => document.querySelector<HTMLElement>('[role="group"][aria-label="Filtrer : Possession"]');
  if (!group()) fireEvent.click(document.querySelector('button[aria-label^="Filtrer : Possession"]')!);
  return within(group()!);
}
/** Only these choices of « Possession » ticked: « Tous » ticks them all, then « Aucun » unticks them all. */
/** Leaves only these choices ticked, a click on each that differs (« Tous » would draw the whole Pokédex each time). */
function onlyMarks(...labels: string[]) {
  const menu = marksMenu();
  const choices = menu.getAllByRole("button").filter((button) => button.hasAttribute("aria-pressed"));
  // Unticks first: a list that empties is quick to draw, a list of every Pokémon is not.
  const labelOf = (button: HTMLElement) => button.querySelector(".choice-filter-text")?.textContent ?? "";
  for (const button of choices) if (!labels.includes(labelOf(button)) && button.getAttribute("aria-pressed") === "true") fireEvent.click(button);
  for (const button of choices) if (labels.includes(labelOf(button)) && button.getAttribute("aria-pressed") !== "true") fireEvent.click(button);
}
/** Each choice of the filter draws the Pokédex again, nearly whole for « Non possédés »: slow when every test runs. */
const SLOW = 60_000;
const listedNames = () => [...document.querySelectorAll(".pokemon-list strong")].map((name) => name.textContent);
const resultCount = () => document.querySelector<HTMLElement>(".pokedex-result-count")!.textContent;
const showPokedexOf = (value: string) => fireEvent.change(pokedexSelect(), { target: { value } });

describe("PokedexScreen with the Pokédex of each character", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
    endUserSession();
  });

  it("shows owned now, wanted, owned before, seen and the stars of a shiny one, for every character or one of them", async () => {
    const adapter = fakeAdapter();
    render(<PokedexScreen onBack={vi.fn()} adapter={adapter} characters={CHARACTERS} />);
    await waitFor(() => expect(pokedexSelect()).toBeInTheDocument());
    expect(within(pokedexSelect()).getAllByRole("option").map((option) => option.textContent)).toEqual(["Pokédex total", "Iris", "Zoé"]);

    // Every character together: the marks add up, owned now first.
    expect(stateOf("Bulbizarre")).toBe("owned");
    expect(starsOf("Bulbizarre")).toBe(true);
    expect(stateOf("Herbizarre")).toBe("wanted");
    expect(stateOf("Salamèche")).toBe("owned");
    expect(stateOf("Carapuce")).toBe("previous");
    expect(stateOf("Reptincel")).toBe("none");
    expect(starsOf("Carapuce")).toBe(false);
    // Owned now is said, with its stars, but it is no button: a click does not take it away.
    expect(screen.getByRole("img", { name: "Possédé, chromatique : Bulbizarre" })).toBeInTheDocument();
    // A species owned, even before, counts as seen.
    expect(resultCount()).toMatch(/^\d+ Pokémon, dont 2 possédés et 3 vus$/);

    showPokedexOf("iris");
    expect(stateOf("Bulbizarre")).toBe("owned");
    expect(stateOf("Herbizarre")).toBe("none");
    expect(stateOf("Salamèche")).toBe("seen");
    expect(stateOf("Carapuce")).toBe("previous");
    expect(resultCount()).toMatch(/^\d+ Pokémon, dont 1 possédé et 3 vus$/);

    showPokedexOf("zoe");
    expect(stateOf("Bulbizarre")).toBe("none");
    expect(starsOf("Bulbizarre")).toBe(false);
    expect(stateOf("Herbizarre")).toBe("wanted");
    expect(stateOf("Salamèche")).toBe("owned");
    expect(resultCount()).toMatch(/^\d+ Pokémon, dont 1 possédé et 1 vu$/);
    expect(adapter.loadPokedex).toHaveBeenCalledOnce();
  });

  it("filters the Pokémon seen, owned (now or before), never owned and wanted, several choices at once", async () => {
    render(<PokedexScreen onBack={vi.fn()} adapter={fakeAdapter()} characters={CHARACTERS} />);
    await waitFor(() => expect(pokedexSelect()).toBeInTheDocument());

    expect(marksMenu().getAllByRole("button").map((button) => button.querySelector(".choice-filter-text")?.textContent ?? button.textContent)).toEqual(["Aucun", "Possédés", "Voulus", "Vus", "Non possédés"]);
    onlyMarks("Vus");
    expect(listedNames()).toEqual(["Bulbizarre", "Salamèche", "Carapuce"]);
    // Owned before (Carapuce) is owned too.
    onlyMarks("Possédés");
    expect(listedNames()).toEqual(["Bulbizarre", "Salamèche", "Carapuce"]);
    onlyMarks("Voulus");
    expect(listedNames()).toEqual(["Herbizarre"]);
    onlyMarks("Voulus", "Vus");
    expect(listedNames()).toEqual(["Bulbizarre", "Herbizarre", "Salamèche", "Carapuce"]);
    onlyMarks("Non possédés");
    expect(listedNames()).not.toContain("Bulbizarre");
    expect(listedNames()).not.toContain("Carapuce");
    expect(listedNames()).toContain("Reptincel");
  }, SLOW);

  it("filters on the marks of one character", async () => {
    render(<PokedexScreen onBack={vi.fn()} adapter={fakeAdapter()} characters={CHARACTERS} />);
    await waitFor(() => expect(pokedexSelect()).toBeInTheDocument());
    // In the Pokédex of Iris, Salamèche is only seen.
    showPokedexOf("iris");
    onlyMarks("Possédés");
    expect(listedNames()).toEqual(["Bulbizarre", "Carapuce"]);
    onlyMarks("Vus");
    expect(listedNames()).toEqual(["Bulbizarre", "Salamèche", "Carapuce"]);
  }, SLOW);

  it("opens on the Pokédex of the character it comes from", async () => {
    render(<PokedexScreen onBack={vi.fn()} adapter={fakeAdapter()} characters={CHARACTERS} initialCharacterId="zoe" />);
    await waitFor(() => expect(pokedexSelect()).toHaveValue("zoe"));
    expect(stateOf("Bulbizarre")).toBe("none");
    expect(stateOf("Herbizarre")).toBe("wanted");
  });

  it("marks a Pokémon wanted in the Pokédex of one character, and no longer, keeping what it was before", async () => {
    const adapter = fakeAdapter();
    render(<PokedexScreen onBack={vi.fn()} adapter={adapter} characters={CHARACTERS} initialCharacterId="iris" />);
    await waitFor(() => expect(pokedexSelect()).toHaveValue("iris"));

    fireEvent.click(ballOf("Reptincel"));
    expect(adapter.setPokedexWanted).toHaveBeenLastCalledWith("iris", "U5", true);
    expect(stateOf("Reptincel")).toBe("wanted");
    // Only in the Pokédex of Iris.
    showPokedexOf("zoe");
    expect(stateOf("Reptincel")).toBe("none");
    showPokedexOf("all");
    expect(stateOf("Reptincel")).toBe("wanted");
    showPokedexOf("iris");
    fireEvent.click(ballOf("Reptincel"));
    expect(adapter.setPokedexWanted).toHaveBeenLastCalledWith("iris", "U5", false);
    expect(stateOf("Reptincel")).toBe("none");

    // A species seen becomes wanted, then seen again.
    fireEvent.click(ballOf("Salamèche"));
    expect(stateOf("Salamèche")).toBe("wanted");
    fireEvent.click(ballOf("Salamèche"));
    expect(stateOf("Salamèche")).toBe("seen");
    // A click on a Pokémon owned now does nothing.
    fireEvent.click(rowOf("Bulbizarre")!.querySelector(".capture-toggle")!);
    expect(adapter.setPokedexWanted).toHaveBeenCalledTimes(4);
  });

  it("marks a Pokémon wanted for every character at once, and in the list of the account", async () => {
    const adapter = fakeAdapter();
    render(<PokedexScreen onBack={vi.fn()} adapter={adapter} characters={CHARACTERS} />);
    await waitFor(() => expect(pokedexSelect()).toBeInTheDocument());

    fireEvent.click(ballOf("Reptincel"));
    expect(adapter.setPokedexWanted).toHaveBeenLastCalledWith(null, "U5", true);
    for (const pokedex of ["iris", "zoe", "all"]) {
      showPokedexOf(pokedex);
      expect(stateOf("Reptincel")).toBe("wanted");
    }
    fireEvent.click(ballOf("Reptincel"));
    expect(adapter.setPokedexWanted).toHaveBeenLastCalledWith(null, "U5", false);
    for (const pokedex of ["iris", "zoe", "all"]) {
      showPokedexOf(pokedex);
      expect(stateOf("Reptincel")).toBe("none");
    }
  });

  it("reads the Pokédex again when a change is refused", async () => {
    const adapter = fakeAdapter();
    adapter.setPokedexWanted.mockRejectedValueOnce(new Error("Refusé"));
    render(<PokedexScreen onBack={vi.fn()} adapter={adapter} characters={CHARACTERS} initialCharacterId="iris" />);
    await waitFor(() => expect(pokedexSelect()).toHaveValue("iris"));

    await act(async () => { fireEvent.click(ballOf("Reptincel")); });
    await waitFor(() => expect(adapter.loadPokedex).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(stateOf("Reptincel")).toBe("none"));
  });

  it("hides the types of a Pokémon only seen in the mode Emoji, not those of one owned before", async () => {
    render(<PokedexScreen onBack={vi.fn()} adapter={fakeAdapter()} characters={CHARACTERS} initialCharacterId="iris" />);
    await waitFor(() => expect(pokedexSelect()).toHaveValue("iris"));
    // The mode Emoji is that of a player at first: no artwork in the list.
    expect(rowOf("Salamèche")).toHaveClass("without-art");
    expect(rowOf("Salamèche")).not.toHaveClass("type-frame");
    expect(rowOf("Carapuce")).toHaveClass("type-frame");
    expect(rowOf("Bulbizarre")).toHaveClass("type-frame");
  });

  it("puts the stars of a shiny one on the Poké Ball of its sheet", async () => {
    render(<PokedexScreen onBack={vi.fn()} adapter={fakeAdapter()} characters={CHARACTERS} initialPokemonId="U1" />);
    expect(await screen.findByRole("heading", { level: 2, name: "Bulbizarre" })).toBeInTheDocument();
    await waitFor(() => expect(document.querySelector(".pokedex-detail .capture-stars")).toBeInTheDocument());
  });

  it("shows what the account owns and wants, as before, when the Pokédex of the characters cannot be read", async () => {
    const adapter = fakeAdapter();
    adapter.loadPokedex.mockRejectedValue(new Error("La base n'est pas à jour"));
    render(<PokedexScreen onBack={vi.fn()} adapter={adapter} characters={CHARACTERS} owned={new Set(["U7"])} />);
    await waitFor(() => expect(adapter.loadPokedex).toHaveBeenCalled());
    expect(findPokedexSelect()).toBeNull();
    expect(marksMenu().queryByRole("button", { name: "Vus" })).not.toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(stateOf("Carapuce")).toBe("owned");
    expect(stateOf("Bulbizarre")).toBe("none");
    // A click marks the Pokémon wanted in the list of the account only.
    fireEvent.click(ballOf("Reptincel"));
    expect(stateOf("Reptincel")).toBe("wanted");
    expect(adapter.setPokedexWanted).not.toHaveBeenCalled();
    expect(resultCount()).toMatch(/^\d+ Pokémon, dont 1 possédé$/);
  });
});
