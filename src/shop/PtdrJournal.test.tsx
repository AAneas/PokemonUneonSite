import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GameAdapter } from "../data/gameAdapter";
import { emptySheet } from "../domain/character";
import type { Character, PtdrLine } from "../types";
import PtdrJournal from "./PtdrJournal";
import { ptdrReasonText } from "./ptdrText";

// The journal of the PtdR of a character (S30, migration 0021): its lines for its player, and what a game master gives or takes.

const plain = (text: string | null) => text!.replace(/\s/g, " ");
const BASKET = { zone: "V2", shop: "Marché", lines: [{ item: "Poké Ball", quantity: 5 }, { item: "Potion", quantity: 2 }] };

function line(id: number, overrides: Partial<PtdrLine> = {}): PtdrLine {
  return { id, amount: 100, balance: 2100, reason: "master", detail: {}, tableName: "Uneon", authorName: "Meneuse", createdAt: new Date(2026, 11, 30, 14, 3).toISOString(), ...overrides };
}

describe("the journal of the PtdR", () => {
  afterEach(cleanup);

  it("says why a balance changed", () => {
    const said = (reason: PtdrLine["reason"], detail: Record<string, unknown> = {}, amount = 100) => ptdrReasonText({ reason, amount, detail });
    expect(said("creation")).toBe("🌱 Solde de départ");
    expect(said("opening")).toBe("📖 Solde à l'ouverture de ce journal");
    expect([said("master"), said("master", { note: "Mission" }), said("master", { note: "Vol" }, -50)])
      .toEqual(["➕ Donnés par le meneur", "➕ Donnés par le meneur : Mission", "➖ Retirés par le meneur : Vol"]);
    expect([said("battle", { note: "Combat contre Marion" }), said("battle")]).toEqual(["⚔️ Combat contre Marion", "⚔️ Combat"]);
    expect(said("title", { title: "Richard" })).toBe("🏷️ Titre « Richard »");
    expect([said("pokedex", { kind: "owned", count: 20 }), said("pokedex", { kind: "seen", count: 10 })]).toEqual(["📕 Pokédex : 20 Pokémon possédés", "📕 Pokédex : 10 Pokémon vus"]);
    expect(said("purchase", BASKET, -1400)).toBe("🛒 Achat : Poké Ball ×5, Potion ×2 (Marché, Coin Plante-au-feu)");
    expect(said("sale", BASKET)).toBe("💰 Vente : Poké Ball ×5, Potion ×2 (Marché, Coin Plante-au-feu)");
    expect(said("purchase_cancelled", BASKET)).toBe("↩️ Achat annulé : Poké Ball ×5, Potion ×2 (Marché, Coin Plante-au-feu)");
    expect(said("sale_cancelled", BASKET)).toBe("↩️ Vente annulée : Poké Ball ×5, Potion ×2 (Marché, Coin Plante-au-feu)");
    expect(said("restore", { pointAt: new Date(2026, 11, 30, 14, 3).toISOString() })).toBe("⏪ Retour de la table au point du 30/12/2026 à 14:03");
    expect(said("autre" as never)).toBe("Autre changement");
  });

  function open(lines: PtdrLine[], masterTable: string | null = null) {
    const character = { id: "iris", sheet: { ...emptySheet("t1"), name: "Iris" }, ptdr: 2100 } as Character;
    const all = [...lines];
    const adapter = {
      listPtdr: vi.fn(async (_id: string, before: number | null) => all.filter((one) => before === null || one.id < before).slice(0, 50)),
      changePtdr: vi.fn(async (_table: string, _id: string, amount: number) => {
        const balance = all[0].balance + amount;
        all.unshift(line(all[0].id + 1, { amount, balance }));
        return { ...character, ptdr: balance };
      }),
    };
    const onChanged = vi.fn();
    const onClose = vi.fn();
    const page = (of: Character) => <PtdrJournal adapter={adapter as unknown as GameAdapter} character={of} masterTable={masterTable} onChanged={onChanged} onClose={onClose} />;
    const { rerender } = render(page(character));
    return { adapter, onChanged, onClose, show: (ptdr: number) => rerender(page({ ...character, ptdr })) };
  }
  const lines = () => within(screen.getByRole("list", { name: "Du plus récent au plus ancien" })).getAllByRole("listitem");

  it("lists the gains and the losses for the player, the latest first, and the older ones on demand", async () => {
    const { adapter, onClose } = open([
      line(120, { amount: -1400, balance: 2100, reason: "purchase", detail: BASKET, authorName: "Joueur" }),
      ...Array.from({ length: 60 }, (_, index) => line(119 - index, { authorName: null, tableName: null })),
    ]);
    expect(screen.getByRole("dialog", { name: "🧾 Journal des PtdR" })).toBeInTheDocument();
    await waitFor(() => expect(lines()).toHaveLength(50));
    expect(plain(lines()[0].textContent)).toBe("🛒 Achat : Poké Ball ×5, Potion ×2 (Marché, Coin Plante-au-feu)−1 400 PtdR30/12/2026 14:03 · Joueur · Uneon2 100 PtdR");
    expect(lines()[0].querySelector("b")).toHaveAttribute("data-loss", "true");
    expect(lines()[1].querySelector("b")).not.toHaveAttribute("data-loss");
    // Only a game master of its table changes them.
    expect(screen.queryByRole("form")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Voir les plus anciennes" }));
    await waitFor(() => expect(lines()).toHaveLength(61));
    expect(adapter.listPtdr.mock.calls).toEqual([["iris", null], ["iris", 71]]);
    expect(screen.queryByRole("button", { name: "Voir les plus anciennes" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Fermer" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("lets a game master give PtdR or take some, with the reason, and reads the journal again", async () => {
    const { adapter, onChanged, show } = open([line(3, { reason: "creation", amount: 2100 })], "t1");
    await waitFor(() => expect(lines()).toHaveLength(1));
    const form = within(screen.getByRole("form", { name: "Donner ou retirer des PtdR" }));
    const [give, take] = [form.getByRole("button", { name: "➕ Donner" }), form.getByRole("button", { name: "➖ Retirer" })];
    const amount = form.getByRole("spinbutton", { name: "Montant" });
    const type = (value: string) => fireEvent.change(amount, { target: { value } });
    for (const wrong of ["", "0", "-5", "1.5", "1000000001"]) {
      type(wrong);
      expect([give, take].map((button) => (button as HTMLButtonElement).disabled), wrong).toEqual([true, true]);
    }
    type("150");
    fireEvent.change(form.getByRole("textbox", { name: "Motif" }), { target: { value: " Mission " } });
    fireEvent.click(give);
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(expect.objectContaining({ ptdr: 2250 })));
    expect(adapter.changePtdr).toHaveBeenLastCalledWith("t1", "iris", 150, "master", "Mission");
    expect([amount, form.getByRole("textbox", { name: "Motif" })].map((field) => (field as HTMLInputElement).value)).toEqual(["", ""]);
    show(2250);
    await waitFor(() => expect(lines()).toHaveLength(2));

    type("50");
    fireEvent.click(take);
    await waitFor(() => expect(adapter.changePtdr).toHaveBeenLastCalledWith("t1", "iris", -50, "master", ""));
    // Refused: said, and what was typed stays.
    await waitFor(() => expect(amount).toHaveValue(null));
    adapter.changePtdr.mockRejectedValueOnce(new Error("Un solde reste entre -1 000 000 000 et 1 000 000 000 PtdR."));
    type("999999999");
    fireEvent.click(give);
    expect(await screen.findByRole("alert")).toHaveTextContent("Un solde reste entre");
    expect(amount).toHaveValue(999_999_999);
  });

  it("says when the journal cannot be read, or is empty", async () => {
    const adapter = { listPtdr: vi.fn(async (): Promise<PtdrLine[]> => { throw new Error("La base n'est pas encore à jour."); }) };
    const character = { id: "iris", sheet: { ...emptySheet("t1"), name: "Iris" }, ptdr: 0 } as Character;
    render(<PtdrJournal adapter={adapter as unknown as GameAdapter} character={character} masterTable={null} onChanged={vi.fn()} onClose={vi.fn()} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("La base n'est pas encore à jour.");
    cleanup();
    open([]);
    expect(await screen.findByText("Aucun PtdR gagné ni dépensé.")).toBeInTheDocument();
  });
});
