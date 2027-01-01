import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useCallback, useEffect, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PokedexLink } from "../components/Zoomable";
import { LocalAdapter } from "../data/localAdapter";
import { resetOfficials } from "../data/pokemonData";
import { emptySheet, withStarter } from "../domain/character";
import type { Character } from "../types";
import type { CharacterView } from "./CharacterPrompts";
import CharactersScreen from "./CharactersScreen";

/** The official Pokémon are loaded on demand: slow when every test runs at once. */
const SLOW = { timeout: 8000 };
const QUESTION = "Votre Pokémon de départ s'avère être chromatique, cela vous convient-il ?";

describe("the pages of the characters", () => {
  afterEach(async () => {
    vi.restoreAllMocks();
    await new LocalAdapter().signOut();
    localStorage.clear();
    resetOfficials();
  });

  it("keeps the question about a shiny first Pokémon while the characters are read again", async () => {
    const adapter = new LocalAdapter();
    const user = await adapter.signUp("Iris", "motdepasse-123");
    const table = await adapter.createTable(user.id, "Table");
    const { tables, memberships } = await adapter.listTables(user.id);
    const draft = await adapter.createCharacter({ tableId: table.id });
    const saved = await adapter.saveCharacter(draft.id, withStarter({ ...emptySheet(table.id), name: "Iris" }, { pokemonId: "U1", nickname: "", sex: "f", shiny: true }));
    // Never 777 by chance: the 🌟 of the game master makes it shiny.
    vi.spyOn(Math, "random").mockReturnValue(0);
    const onView = vi.fn();
    const props = { adapter, user, tables, memberships, view: { kind: "wizard" } as const, onView, onChanged: vi.fn(), onSignOut: vi.fn() };
    const { rerender } = render(<CharactersScreen {...props} characters={[saved]} />);
    fireEvent.click(within(screen.getByRole("navigation", { name: "Étapes de la création" })).getByRole("button", { name: /Récapitulatif/ }));
    fireEvent.click(screen.getByRole("button", { name: "Créer le personnage" }));
    await screen.findByRole("dialog", { name: QUESTION }, SLOW);

    // The site reads the characters again every few seconds: there, the character is no longer a draft.
    const read = await adapter.listCharacters();
    expect(read.map((character) => character.draft)).toEqual([false]);
    rerender(<CharactersScreen {...props} characters={read} />);
    expect(screen.getByRole("dialog", { name: QUESTION })).toBeInTheDocument();
    expect(screen.queryByText("Chargement…")).not.toBeInTheDocument();

    // The answer ends the creation: the sheet opens.
    fireEvent.click(within(screen.getByRole("dialog", { name: QUESTION })).getByRole("button", { name: "Oui" }));
    await waitFor(() => expect(onView).toHaveBeenCalledWith({ kind: "sheet", characterId: saved.id, tableId: null }));
    expect((await adapter.listCharacters())[0].pokemon[0].shiny).toBe(true);
  }, 20000);

  it("waits for the characters when the creation was opened without a draft", () => {
    const adapter = new LocalAdapter();
    const user = { id: "iris", pseudonyme: "Iris" } as Parameters<typeof CharactersScreen>[0]["user"];
    render(<CharactersScreen adapter={adapter} user={user} tables={[]} memberships={[]} characters={[]} view={{ kind: "wizard" }} onView={vi.fn()} onChanged={vi.fn()} onSignOut={vi.fn()} />);
    expect(screen.getByText("Chargement…")).toBeInTheDocument();
  });
});

describe("the NPCs of a table, from its page", () => {
  afterEach(async () => {
    vi.restoreAllMocks();
    await new LocalAdapter().signOut();
    localStorage.clear();
    resetOfficials();
  });

  it("come from those of the account, or from a creation which leads back to the table", async () => {
    const adapter = new LocalAdapter();
    const user = await adapter.signUp("Meneuse", "motdepasse-123");
    const table = await adapter.createTable(user.id, "Uneon");
    const draft = await adapter.createCharacter({ npc: true, tableId: null });
    await adapter.saveCharacter(draft.id, withStarter({ ...emptySheet(null), name: "Garde" }, { pokemonId: "U4", nickname: "", sex: "f", shiny: false }));
    await adapter.completeCharacter(draft.id, { 5: ["Charge"] });
    const { tables, memberships } = await adapter.listTables(user.id);
    function Page() {
      const [characters, setCharacters] = useState<Character[]>([]);
      const [view, setView] = useState<CharacterView>({ kind: "table", tableId: table.id });
      const read = useCallback(async () => setCharacters(await adapter.listCharacters()), []);
      useEffect(() => { void read(); }, [read]);
      return <CharactersScreen adapter={adapter} user={user} tables={tables} memberships={memberships} characters={characters} view={view} onView={setView} onChanged={read} onSignOut={vi.fn()} />;
    }
    render(<Page />);
    const panel = () => within(screen.getByRole("region", { name: "Personnages de « Uneon »" }));
    fireEvent.click(await screen.findByText("🎭 Ajouter un PNJ", {}, SLOW));
    expect(await panel().findByText("Aucun personnage ne joue encore à cette table.", {}, SLOW)).toBeInTheDocument();
    fireEvent.click(await panel().findByRole("button", { name: "Garde" }, SLOW));
    expect(await panel().findByText(/Garde \(PNJ\)/, {}, SLOW)).toBeInTheDocument();
    // It plays there now: the menu is closed, and has only those who do not.
    const npcs = document.querySelector<HTMLDetailsElement>(".npc-menu")!;
    await waitFor(() => expect(npcs.open).toBe(false), SLOW);
    expect(within(npcs).queryByText("Garde")).toBeNull();

    // A new one: its creation, for this table, then back to its page.
    fireEvent.click(screen.getByText("🎭 Ajouter un PNJ"));
    fireEvent.click(panel().getByRole("button", { name: "➕ Nouveau PNJ" }));
    await screen.findByRole("navigation", { name: "Étapes de la création" }, SLOW);
    expect((await adapter.listCharacters()).find((one) => one.draft)).toMatchObject({ npc: true, sheet: { tableId: table.id } });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Abandonner" }));
    await screen.findByText("🎭 Ajouter un PNJ", {}, SLOW);
    expect((await adapter.listCharacters()).map((one) => one.sheet.name)).toEqual(["Garde"]);
  }, 30000);
});

describe("the sheet of a character", () => {
  afterEach(async () => {
    await new LocalAdapter().signOut();
    localStorage.clear();
    resetOfficials();
  });

  it("shows its illustrations large after a click, closed by a second one, and opens the Pokédex on its Pokémon", async () => {
    const adapter = new LocalAdapter();
    const user = await adapter.signUp("Iris", "motdepasse-123");
    const draft = await adapter.createCharacter({ tableId: null });
    await adapter.saveCharacter(draft.id, withStarter({ ...emptySheet(null), name: "Iris", illustration: "https://example.com/iris.png" }, { pokemonId: "U1", nickname: "", sex: "f", shiny: false }));
    const iris = await adapter.completeCharacter(draft.id, { 1: ["Charge"], 2: ["Charge"], 5: ["Charge"] });
    const open = vi.fn();
    render(
      <PokedexLink.Provider value={open}>
        <CharactersScreen adapter={adapter} user={user} tables={[]} memberships={[]} characters={[iris]}
          view={{ kind: "sheet", characterId: iris.id, tableId: null }} onView={vi.fn()} onChanged={vi.fn()} onSignOut={vi.fn()} />
      </PokedexLink.Provider>,
    );

    // The trainer: large over the page, then closed by a click anywhere.
    fireEvent.click(await screen.findByRole("button", { name: "Agrandir l’illustration de Iris" }));
    const trainer = screen.getByRole("dialog", { name: "Illustration de Iris" });
    expect(within(trainer).getByRole("img", { name: "Illustration de Iris" })).toHaveAttribute("src", "https://example.com/iris.png");
    fireEvent.click(trainer);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    // The Pokémon too; the Escape key closes it as well.
    fireEvent.click(screen.getByRole("button", { name: "Agrandir l’illustration de Bulbizarre" }));
    expect(screen.getByRole("dialog", { name: "Illustration de Bulbizarre" })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // The name of its species opens its sheet in the Pokédex, that of the character (migration 0011).
    fireEvent.click(within(screen.getByRole("article", { name: "Bulbizarre" })).getByRole("button", { name: "Bulbizarre" }));
    expect(open).toHaveBeenCalledWith("U1", iris.id);
  }, 20000);
});
