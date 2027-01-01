import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { LocalAdapter } from "./data/localAdapter";
import { localAccounts, tableOf } from "./data/localTesting";
import { NOTES_FOR_MASTERS } from "./domain/rules/sceneNotes";
import { endUserSession } from "./userData";

// The scene notes of a table in the site (V0, step 6): their panel on the page of the table, for its game masters, and nothing of
// them for a player. Every text here is invented.

const MASTER = "Meneuse";
const PLAYER = "Joueur d'Iris";
/** The pages of a table are loaded on demand. */
const SLOW = { timeout: 8000 };

describe("The scene notes of a table", () => {
  afterEach(async () => {
    await new LocalAdapter().signOut();
    localStorage.clear();
    endUserSession();
    vi.restoreAllMocks();
  });

  const toTable = async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Personnages de la table (Uneon)" }, SLOW));
    await screen.findByRole("heading", { name: "Personnages de « Uneon »" }, SLOW);
  };

  it("are written by a game master on the page of the table, between its places and its journal, and never told to it", async () => {
    const accounts = await localAccounts(MASTER, PLAYER);
    const { tableId } = await tableOf(accounts, MASTER, { [PLAYER]: { name: "Iris", pokemonId: "U1", nickname: "Bulbi" } });
    const before = await accounts[PLAYER].adapter.listTableEvents(0, tableId);
    await accounts[MASTER].adapter.currentUser();
    await toTable();
    const region = screen.getByRole("region", { name: /Notes de scène/ });
    const places = screen.getByRole("heading", { name: /Lieux/ });
    const journal = screen.getByRole("heading", { name: "Journal de la table" });
    expect(places.compareDocumentPosition(region) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(region.compareDocumentPosition(journal) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const panel = within(region);
    fireEvent.click(panel.getByRole("button", { name: "Afficher" }));
    await waitFor(() => expect(panel.getByRole("button", { name: /Ajouter une note/ })).toBeEnabled(), SLOW);
    fireEvent.click(panel.getByRole("button", { name: /Ajouter une note/ }));
    const form = within(screen.getByRole("form", { name: "➕ Nouvelle note" }));
    fireEvent.change(form.getByRole("textbox", { name: /^Titre/ }), { target: { value: "Arrivée au village" } });
    fireEvent.change(form.getByRole("textbox", { name: /À dire aux joueurs/ }), { target: { value: "Bonjour !" } });
    fireEvent.click(form.getByRole("button", { name: "Enregistrer" }));
    expect(await panel.findByText("Note enregistrée.", {}, SLOW)).toBeInTheDocument();
    expect(panel.getByRole("button", { name: "Arrivée au village" })).toHaveAttribute("aria-expanded", "true");
    expect(panel.getByRole("region", { name: "À dire aux joueurs" })).toHaveTextContent("Bonjour !");
    // Nothing of it in the journal of the table, for anyone.
    expect(await accounts[PLAYER].adapter.listTableEvents(0, tableId)).toEqual(before);
    expect((await accounts[MASTER].adapter.listSceneNotes(tableId)).map((note) => note.title)).toEqual(["Arrivée au village"]);
  }, 40_000);

  it("are nowhere on the page of a player, who is told nothing of them", async () => {
    const accounts = await localAccounts(MASTER, PLAYER);
    const { tableId } = await tableOf(accounts, MASTER, { [PLAYER]: { name: "Iris", pokemonId: "U1" } });
    await accounts[MASTER].adapter.saveSceneNote(tableId, null, { scenario: "campagne", zone: "V1", title: "Secret de la meneuse", spoken: "", secret: "Chut." }, null);
    // Even with a panel a game master left open in this browser.
    localStorage.setItem("pokemon-uneon:scene-notes-open", "1");
    await accounts[PLAYER].adapter.currentUser();
    await toTable();
    expect(screen.getByRole("heading", { name: /Lieux/ })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: /Notes de scène/ })).toBeNull();
    expect(screen.queryByText(/Notes de scène/)).toBeNull();
    expect(screen.queryByText(/Secret de la meneuse/)).toBeNull();
    await expect(accounts[PLAYER].adapter.listSceneNotes(tableId)).rejects.toThrow(NOTES_FOR_MASTERS);
  }, 40_000);
});
