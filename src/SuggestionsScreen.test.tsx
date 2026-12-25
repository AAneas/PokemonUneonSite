import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import SuggestionsScreen from "./SuggestionsScreen";
import { LocalAdapter, SUGGESTIONS_KEY } from "./data/localAdapter";

/** Signs up a user in this browser; a game master once they create a table. */
async function signUp(name: string, master: boolean) {
  const adapter = new LocalAdapter();
  const user = await adapter.signUp(name, "motdepasse-123");
  if (master) await adapter.createTable(user.id, "Campagne");
  return adapter;
}

const list = () => within(document.querySelector<HTMLElement>(".suggestion-list")!);
const texts = () => [...document.querySelectorAll(".suggestion-text")].map((text) => text.textContent);
const card = (text: string) => within(screen.getByText(text, { selector: ".suggestion-text" }).closest<HTMLElement>(".suggestion")!);

describe("SuggestionsScreen", () => {
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("opens as a window over the page, where anyone writes a proposal, saved without its author", async () => {
    const adapter = await signUp("Sacha", false);
    const onClose = vi.fn();
    render(<SuggestionsScreen adapter={adapter} isMaster={false} onClose={onClose} />);
    expect(screen.getByRole("dialog", { name: "Boîte à propositions" })).toHaveAttribute("aria-modal", "true");
    expect(await screen.findByText("Aucune proposition pour le moment.")).toBeInTheDocument();

    const field = screen.getByLabelText("Votre proposition");
    const send = screen.getByRole("button", { name: "Envoyer" });
    expect(send).toBeDisabled();
    fireEvent.change(field, { target: { value: "  Un mini-jeu de pêche à la ligne  " } });
    fireEvent.click(send);
    expect(await screen.findByRole("status")).toHaveTextContent("Merci ! Votre proposition est enregistrée.");
    fireEvent.change(field, { target: { value: "Des cartes des régions" } });
    fireEvent.click(screen.getByRole("button", { name: "Envoyer" }));
    await waitFor(() => expect(document.querySelectorAll(".suggestion")).toHaveLength(2));

    expect(texts()).toEqual(["Des cartes des régions", "Un mini-jeu de pêche à la ligne"]);
    expect(list().getAllByText("⏳ En attente")).toHaveLength(2);
    // Anonymous: neither the account nor its name is kept.
    const saved = localStorage.getItem(SUGGESTIONS_KEY)!;
    expect(saved).not.toContain("Sacha");
    expect(saved).not.toContain((await adapter.currentUser())!.id);
    // A player can neither validate nor refuse.
    expect(screen.queryByRole("button", { name: "Valider" })).not.toBeInTheDocument();

    // The cross, the Escape key or a click beside the window closes it.
    fireEvent.click(screen.getByRole("button", { name: "Fermer la boîte à propositions" }));
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.mouseDown(document.querySelector(".suggestions-overlay")!);
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it("lets a player comment on a proposal and give it a 👍 or a 👎, one at most", async () => {
    const adapter = await signUp("Sacha", false);
    await adapter.addSuggestion("Ajouter les baies");
    render(<SuggestionsScreen adapter={adapter} isMaster={false} onClose={vi.fn()} />);
    await waitFor(() => expect(document.querySelectorAll(".suggestion")).toHaveLength(1));

    fireEvent.change(card("Ajouter les baies").getByLabelText("Ajouter un commentaire"), { target: { value: "Oui, les baies Oran !" } });
    fireEvent.click(card("Ajouter les baies").getByRole("button", { name: "Commenter" }));
    expect(await card("Ajouter les baies").findByText("Oui, les baies Oran !")).toBeInTheDocument();
    expect(card("Ajouter les baies").getByLabelText("Ajouter un commentaire")).toHaveValue("");
    // Anonymous too.
    expect(localStorage.getItem(SUGGESTIONS_KEY)).not.toContain("Sacha");

    fireEvent.click(card("Ajouter les baies").getByRole("button", { name: "J’aime (0)" }));
    await waitFor(() => expect(card("Ajouter les baies").getByRole("button", { name: "J’aime (1)" })).toHaveAttribute("aria-pressed", "true"));
    // The other one replaces it; a second click takes it back.
    fireEvent.click(card("Ajouter les baies").getByRole("button", { name: "Je n’aime pas (0)" }));
    await waitFor(() => expect(card("Ajouter les baies").getByRole("button", { name: "Je n’aime pas (1)" })).toHaveAttribute("aria-pressed", "true"));
    expect(card("Ajouter les baies").getByRole("button", { name: "J’aime (0)" })).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(card("Ajouter les baies").getByRole("button", { name: "Je n’aime pas (1)" }));
    await waitFor(() => expect(card("Ajouter les baies").getByRole("button", { name: "Je n’aime pas (0)" })).toHaveAttribute("aria-pressed", "false"));
  });

  it("lets a game master validate or refuse a proposal with a comment, then delete a refused one", async () => {
    const adapter = await signUp("Pierre", true);
    await adapter.addSuggestion("Ajouter les baies");
    await adapter.addSuggestion("Supprimer les combats");
    await adapter.addSuggestion("Un nouveau type");
    const view = render(<SuggestionsScreen adapter={adapter} isMaster onClose={vi.fn()} />);
    await waitFor(() => expect(document.querySelectorAll(".suggestion")).toHaveLength(3));

    fireEvent.change(card("Ajouter les baies").getByLabelText("Commentaire du meneur (facultatif)"), { target: { value: "Prévu pour l'été" } });
    fireEvent.click(card("Ajouter les baies").getByRole("button", { name: "Valider" }));
    await waitFor(() => expect(card("Ajouter les baies").getByText("✅ Validée")).toBeInTheDocument());
    expect(card("Ajouter les baies").getByText(/Réponse du meneur/).closest(".suggestion-answer")).toHaveTextContent("Réponse du meneur : Prévu pour l'été");
    // Without a comment too.
    fireEvent.click(card("Supprimer les combats").getByRole("button", { name: "Refuser" }));
    await waitFor(() => expect(card("Supprimer les combats").getByText("❌ Refusée")).toBeInTheDocument());

    // The filters add up; none chosen shows them all, and there is no "Toutes".
    const filters = within(screen.getByRole("group", { name: "Filtrer les propositions" }));
    expect(filters.queryByRole("button", { name: /^Toutes/ })).not.toBeInTheDocument();
    fireEvent.click(filters.getByRole("button", { name: "Refusées 1" }));
    expect(texts()).toEqual(["Supprimer les combats"]);
    fireEvent.click(filters.getByRole("button", { name: "Validées 1" }));
    // Written in the same millisecond: their order is not the point here.
    expect(texts().sort()).toEqual(["Ajouter les baies", "Supprimer les combats"]);
    fireEvent.click(filters.getByRole("button", { name: "Validées 1" }));
    fireEvent.click(filters.getByRole("button", { name: "Refusées 1" }));
    expect(texts()).toHaveLength(3);

    // A refused proposal is deleted rather than refused again.
    vi.spyOn(window, "confirm").mockReturnValue(true);
    expect(card("Supprimer les combats").queryByRole("button", { name: "Refuser" })).not.toBeInTheDocument();
    fireEvent.click(card("Supprimer les combats").getByRole("button", { name: "Supprimer" }));
    await waitFor(() => expect(texts().sort()).toEqual(["Ajouter les baies", "Un nouveau type"]));
    view.unmount();

    // A player reads the answer.
    await adapter.signOut();
    const player = await signUp("Ondine", false);
    render(<SuggestionsScreen adapter={player} isMaster={false} onClose={vi.fn()} />);
    expect(await screen.findByText(/Prévu pour l'été/)).toBeInTheDocument();
  });

  it("refuses an empty proposal or comment, and an answer or a deletion from someone who masters no table", async () => {
    const adapter = await signUp("Sacha", false);
    await expect(adapter.addSuggestion("   ")).rejects.toThrow("La proposition est vide.");
    const suggestion = await adapter.addSuggestion("Une idée");
    await expect(adapter.addSuggestionComment(suggestion.id, "  ")).rejects.toThrow("Le commentaire est vide.");
    await expect(adapter.answerSuggestion(suggestion.id, "accepted", "")).rejects.toThrow("Seul un meneur");
    await expect(adapter.deleteSuggestion(suggestion.id)).rejects.toThrow("Seul un meneur");
    expect((await adapter.listSuggestions())[0]).toMatchObject({
      status: "pending", answer: null, answeredAt: null, comments: [], reactions: { up: 0, down: 0, mine: null },
    });
  });
});
