import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { loadItems } from "../data/itemsData";
import { LocalAdapter } from "../data/localAdapter";
import { resetOfficials } from "../data/pokemonData";
import { emptySheet } from "../domain/character";
import { barterOffer, barterRefusal, traderOf } from "../domain/rules/barter";
import { EncounterPanel } from "./EncounterPanel";

// The trade of Sapereau and Excavarenne (DOCUMENT_CODAGE.md, slice 14; questionnaire 148; migration 0015).

const ENCOUNTERS_KEY = "capture-styler.encounters";
const SLOW = { timeout: 8000 };

describe("the offer of Sapereau and Excavarenne", () => {
  it("knows the two traders, whatever their form", () => {
    expect(traderOf("U659")).toBe("sapereau");
    expect(traderOf("U660")).toBe("excavarenne");
    expect(traderOf("0660")).toBe("excavarenne");
    expect(traderOf("U6590")).toBeNull();
    expect(traderOf("U1")).toBeNull();
  });

  it("never offers an Épice bonus with Sapereau; Excavarenne gives its Baie Prine once", () => {
    expect(barterOffer("U659", [])).toEqual(["Baie Oran", "Baie Fraive", "Baie Ceriz", "Petit Champignon"]);
    expect(barterRefusal("U659", [], "Épice bonus", 3)).toBe("Ce Pokémon ne propose pas « Épice bonus ».");
    expect(barterOffer("U660", [])).toContain("Baie Prine");
    expect(barterOffer("U660", ["Baie Prine"])).not.toContain("Baie Prine");
    expect(barterRefusal("U660", ["Baie Prine"], "Baie Prine", 3)).toBe("Ce Pokémon a déjà donné son « Baie Prine ».");
    // As many Baies Oran as wanted.
    expect(barterRefusal("U660", ["Baie Oran", "Baie Oran"], "Baie Oran", 1)).toBeNull();
    expect(barterRefusal("U660", [], "Baie Oran", 0)).toBe("Il faut une Baie Nanab dans le sac pour ce troc.");
  });
});

describe("the trade in the encounter of a table", () => {
  const adapter = new LocalAdapter();
  /** Another tab: the account before stays connected. */
  const as = (pseudonyme: string) => adapter.signIn(pseudonyme, "");
  let tableId: string;
  let inviteCode: string;
  let irisId: string;
  let encounterId: string;
  const bag = async () => (await adapter.listTableCharacters(tableId)).find((one) => one.id === irisId)!.items ?? [];
  const quantity = async (item: string) => (await bag()).find((line) => line.item === item)?.quantity ?? 0;
  /** Makes the encounter of the table be this Pokémon, as the tests of the database change a table by hand. */
  const meet = (formId: string) => {
    const rows = JSON.parse(localStorage.getItem(ENCOUNTERS_KEY) ?? "[]") as Array<{ id: string; formId: string }>;
    rows.find((row) => row.id === encounterId)!.formId = formId;
    localStorage.setItem(ENCOUNTERS_KEY, JSON.stringify(rows));
  };

  beforeAll(async () => {
    localStorage.clear();
    await loadItems();
    const master = await adapter.signUp("Meneuse", "");
    const table = await adapter.createTable(master.id, "Uneon");
    tableId = table.id;
    inviteCode = table.inviteCode;
    await adapter.signOut();
    const player = await adapter.signUp("Joueur", "");
    await adapter.joinTable(player.id, table.inviteCode);
    const draft = await adapter.createCharacter({ tableId });
    await adapter.saveCharacter(draft.id, { ...emptySheet(tableId), name: "Iris", starter: { pokemonId: "U1", nickname: "", sex: "f", shiny: false } });
    irisId = (await adapter.completeCharacter(draft.id, { 5: ["Charge"] })).id;
    await as("Meneuse");
    await adapter.addItem(tableId, irisId, "Baie Nanab", 3);
    encounterId = (await adapter.startEncounter(tableId, "V1", "herbes")).id;
  });
  afterEach(() => cleanup());
  afterAll(async () => {
    await adapter.signOut();
    localStorage.clear();
    resetOfficials();
  });

  it("trades a Baie Nanab against an object of the offer, its unique objects once, and notes it in the journal", async () => {
    await as("Joueur");
    meet("U1");
    await expect(adapter.barter(encounterId, irisId, "Baie Oran")).rejects.toThrow("Seuls Sapereau et Excavarenne proposent un troc.");
    meet("U660");
    const after = await adapter.barter(encounterId, irisId, "Baie Prine");
    expect(after.bartered).toEqual(["Baie Prine"]);
    expect(await quantity("Baie Nanab")).toBe(2);
    expect(await quantity("Baie Prine")).toBe(1);
    await expect(adapter.barter(encounterId, irisId, "Baie Prine")).rejects.toThrow("Ce Pokémon a déjà donné son « Baie Prine ».");
    await adapter.barter(encounterId, irisId, "Baie Oran");
    await adapter.barter(encounterId, irisId, "Baie Oran");
    expect(await quantity("Baie Oran")).toBe(2);
    await expect(adapter.barter(encounterId, irisId, "Baie Oran")).rejects.toThrow("Il faut une Baie Nanab dans le sac pour ce troc.");
    const lines = (await adapter.listTableEvents(0, tableId)).filter((event) => event.type === "encounter" && event.payload.action === "barter");
    expect(lines.map((event) => event.payload.item)).toEqual(["Baie Prine", "Baie Oran", "Baie Oran"]);
    // Only its player, or a game master of the table, trades for a character.
    await adapter.signOut();
    const other = await adapter.signUp("Autre", "");
    await adapter.joinTable(other.id, inviteCode);
    await expect(adapter.barter(encounterId, irisId, "Baie Oran")).rejects.toThrow("Seul son joueur, ou un meneur de la table, fait le troc d'un personnage.");
  });

  it("offers the trade in the encounter: the player trades, the game master says it flees on a refusal", async () => {
    await as("Meneuse");
    await adapter.addItem(tableId, irisId, "Baie Nanab", 1);
    encounterId = (await adapter.startEncounter(tableId, "V1", "herbes")).id;
    meet("U659");
    await as("Joueur");
    const characters = await adapter.listTableCharacters(tableId);
    const me = (await adapter.currentUser())!;
    render(<EncounterPanel adapter={adapter} tableId={tableId} master={false} userId={me.id} characters={characters} onThrown={vi.fn()} />);
    const form = within(await screen.findByRole("form", { name: "Troc" }, SLOW));
    expect(form.getByText(/propose un objet contre une Baie Nanab\./)).toBeInTheDocument();
    expect(within(form.getByRole("combobox", { name: "Objet proposé" })).queryByRole("option", { name: /Épice bonus/ })).not.toBeInTheDocument();
    expect(form.getByText("Iris a 1 Baie Nanab.")).toBeInTheDocument();
    fireEvent.change(form.getByRole("combobox", { name: "Objet proposé" }), { target: { value: "Baie Ceriz" } });
    fireEvent.click(form.getByRole("button", { name: "Échanger une Baie Nanab" }));
    expect(await screen.findByText(/Déjà échangé : Baie Ceriz\./, {}, SLOW)).toBeInTheDocument();
    expect(await quantity("Baie Ceriz")).toBe(1);
    // A player never sends it away: the game master does, before any trade.
    expect(screen.queryByRole("button", { name: "Refus : il s'enfuit" })).not.toBeInTheDocument();
    cleanup();

    // Who camps trades nothing until a game master moves the clock (V0, step 5).
    await as("Meneuse");
    await adapter.addItem(tableId, irisId, "Baie Nanab", 1);
    await as("Joueur");
    const camping = (await adapter.listTableCharacters(tableId)).map((one) => (one.full ? { ...one, restingIn: [tableId] } : one));
    render(<EncounterPanel adapter={adapter} tableId={tableId} master={false} userId={me.id} characters={camping} onThrown={vi.fn()} />);
    const waiting = within(await screen.findByRole("form", { name: "Troc" }, SLOW));
    expect(waiting.getByText("⛺ Ce personnage campe jusqu'à ce que le meneur avance l'heure.")).toBeInTheDocument();
    expect(waiting.getByRole("button", { name: "Échanger une Baie Nanab" })).toBeDisabled();
    cleanup();

    await as("Meneuse");
    encounterId = (await adapter.startEncounter(tableId, "V1", "herbes")).id;
    meet("U660");
    const master = (await adapter.currentUser())!;
    render(<EncounterPanel adapter={adapter} tableId={tableId} master userId={master.id} characters={await adapter.listTableCharacters(tableId)} onThrown={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Refus : il s'enfuit" }, SLOW));
    await waitFor(() => expect(screen.queryByRole("form", { name: "Troc" })).not.toBeInTheDocument());
    expect((await adapter.getTableEncounter(tableId))?.state).toBe("fled");
  });
});
