import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { LocalAdapter } from "./data/localAdapter";
import { localAccounts, tableOf } from "./data/localTesting";
import { clockAt } from "./domain/rules/clock";
import { endUserSession } from "./userData";

// The hour of a table in the site (V0, step 5): the bar over the page of the table, what it changes there, and how the others see it
// without doing anything.

const MASTER = "Meneuse";
const PLAYER = "Joueur d'Iris";
/** The pages of a table are loaded on demand, and its journal is read again every few seconds. */
const SLOW = { timeout: 8000 };
/** The first time, all the code of the page of a table is read as well. */
const FIRST = { timeout: 20_000 };
const SESSION_KEY = "capture-styler.session";

/** What someone does in another tab: this one is hidden meanwhile, then shown again, and reads the base at once. */
async function elsewhere(act: () => Promise<unknown>) {
  const session = sessionStorage.getItem(SESSION_KEY)!;
  const hidden = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  await act();
  sessionStorage.setItem(SESSION_KEY, session);
  hidden.mockRestore();
  document.dispatchEvent(new Event("visibilitychange"));
}

describe("The hour of a table", () => {
  afterEach(async () => {
    await new LocalAdapter().signOut();
    localStorage.clear();
    endUserSession();
    vi.restoreAllMocks();
  });

  const bar = () => within(screen.getByRole("region", { name: "Heure de la table" }));
  const offer = () => bar().queryByRole("group", { name: /avancer l'heure/ });

  it("is set by a game master over the page of the table, told by its journal, and proposes time after a rest at the camp", async () => {
    const accounts = await localAccounts(MASTER, PLAYER);
    const { tableId, characters: { Iris: iris } } = await tableOf(accounts, MASTER, { [PLAYER]: { name: "Iris", pokemonId: "U1", nickname: "Bulbi" } });
    for (const item of ["Tente", "Miel"]) await accounts[MASTER].adapter.addItem(tableId, iris.id, item, 1);
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Personnages de la table (Uneon)" }, SLOW));
    const title = await screen.findByRole("heading", { name: "Personnages de « Uneon »" }, FIRST);
    // Over all that is played at the table: only the header of the page comes before.
    const region = screen.getByRole("region", { name: "Heure de la table" });
    expect(region.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(region.previousElementSibling?.tagName).toBe("HEADER");
    expect(bar().getByRole("button", { name: "🕒 Jour 1, 7 h" })).toBeInTheDocument();
    expect(offer()).toBeNull();

    fireEvent.click(bar().getByRole("button", { name: "20 h" }));
    fireEvent.click(bar().getByRole("button", { name: "Mettre à cette heure" }));
    expect(await bar().findByRole("button", { name: "🕒 Jour 1, 20 h" }, SLOW)).toBeInTheDocument();
    const journal = within(screen.getByRole("heading", { name: "Journal de la table" }).closest("section")!);
    expect(await journal.findByText("🕒 13 h plus tard : Jour 1, 20 h — la nuit tombe 🌙", {}, SLOW)).toBeInTheDocument();
    fireEvent.click(journal.getByRole("checkbox", { name: "🕒 Heure" }));
    expect(journal.getAllByRole("listitem")).toHaveLength(1);

    // Iris eats at the camp: the page says it by itself, and the bar proposes the eight hours of the rest.
    const card = () => screen.getByText(/^Joué par/);
    expect(card()).toHaveTextContent(/personnage actif$/);
    await elsewhere(async () => {
      await accounts[PLAYER].adapter.proposeCamp(tableId, iris.id, { food: "Miel", effects: [], score: 50 });
      await accounts[MASTER].adapter.answerCamp(tableId, iris.id, true);
    });
    await waitFor(() => expect(offer()).toBeInTheDocument(), SLOW);
    await waitFor(() => expect(card()).toHaveTextContent(/personnage actif · ⛺ au camp$/), SLOW);
    fireEvent.click(within(offer()!).getByRole("button", { name: "⏩ +8 h" }));
    expect(await bar().findByRole("button", { name: "🕒 Jour 2, 4 h" }, SLOW)).toBeInTheDocument();
    expect(offer()).toBeNull();
    await waitFor(() => expect(card()).toHaveTextContent(/personnage actif$/), SLOW);
    await waitFor(() => expect(journal.getAllByRole("listitem")).toHaveLength(2), SLOW);
  }, 40_000);

  it("is read by a player, who sees it change by itself", async () => {
    const accounts = await localAccounts(MASTER, PLAYER);
    const { tableId } = await tableOf(accounts, MASTER, { [PLAYER]: { name: "Iris", pokemonId: "U1" } });
    await accounts[PLAYER].adapter.currentUser();
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Personnages de la table (Uneon)" }, SLOW));
    await screen.findByRole("heading", { name: "Personnages de « Uneon »" }, SLOW);
    expect(bar().getByText("🕒 Jour 1, 7 h")).toBeInTheDocument();
    expect(bar().queryByRole("button")).toBeNull();
    await elsewhere(() => accounts[MASTER].adapter.setTableClock(tableId, clockAt(3, 2)));
    expect(await bar().findByText("🕒 Jour 3, 2 h", {}, SLOW)).toBeInTheDocument();
  }, 40_000);
});
