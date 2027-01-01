import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { PokedexLink } from "../components/Zoomable";
import { loadItems } from "../data/itemsData";
import { CHARACTERS_KEY, LocalAdapter } from "../data/localAdapter";
import { resetOfficials } from "../data/pokemonData";
import { emptySheet } from "../domain/character";
import type { Character, OwnedPokemon, Table } from "../types";
import { CharacterSheetView } from "./CharacterSheet";

// The sheet with the bag (migration 0011, questionnaire 79): a Pokémon holds an object of the bag and gives it back,
// its trainer releases it, the Pokémon of a closed Ball go to the PC with the Capstick, the PC opens the whole card of each
// (migration 0024). In the browser (local mode).

const SLOW = { timeout: 8000 };

/** A Pokémon put by hand with a character: in the team at `slot`, or out of it. */
function extra(formId: string, slot: number | null, sealed = false): OwnedPokemon {
  return {
    id: crypto.randomUUID(), formId, nickname: "", sex: null, level: 7, hp: null, status: null, shiny: false, moves: [], heldItem: null,
    slot, starter: false, region: "", sealed, createdAt: new Date().toISOString(),
  };
}

/** The sheet, changed as the site changes it: with what the adapter gave back. */
function Sheet({ adapter, initial, own, masterTable, tableId, tables }: {
  adapter: LocalAdapter; initial: Character; own: boolean; masterTable: string | null; tableId: string; tables: Table[];
}) {
  const [character, setCharacter] = useState(initial);
  return (
    <CharacterSheetView adapter={adapter} character={character} own={own} masterTable={masterTable} contextTable={tableId}
      masteredTables={masterTable ? [masterTable] : []} tables={tables} onChanged={setCharacter} onDeleted={vi.fn()} />
  );
}

describe("the bag on the sheet of a character", () => {
  const adapter = new LocalAdapter();
  /** Another tab: the account before stays connected. */
  const as = (pseudonyme: string) => adapter.signIn(pseudonyme, "");
  let tableId: string;
  let irisId: string;
  let tables: Table[];
  const characterOf = async () => (await adapter.listTableCharacters(tableId)).find((one) => one.id === irisId) as Character & { full: true };

  beforeAll(async () => {
    localStorage.clear();
    await loadItems();
    const master = await adapter.signUp("Meneuse", "");
    const table = await adapter.createTable(master.id, "Uneon");
    tableId = table.id;
    await adapter.signOut();
    const player = await adapter.signUp("Joueur", "");
    await adapter.joinTable(player.id, table.inviteCode);
    tables = (await adapter.listTables(player.id)).tables;
    const draft = await adapter.createCharacter({ tableId });
    await adapter.saveCharacter(draft.id, { ...emptySheet(tableId), name: "Iris", starter: { pokemonId: "U1", nickname: "", sex: "f", shiny: false } });
    irisId = (await adapter.completeCharacter(draft.id, { 5: ["Charge"] })).id;
    // A Pokémon at the PC, one in its closed Ball (caught while the team was full, without the Capstick).
    const rows = JSON.parse(localStorage.getItem(CHARACTERS_KEY)!) as Array<{ id: string; pokemon: OwnedPokemon[] }>;
    rows.find((row) => row.id === irisId)!.pokemon.push(extra("U7", null), extra("U4", null, true));
    localStorage.setItem(CHARACTERS_KEY, JSON.stringify(rows));
    await as("Meneuse");
    await adapter.addItem(tableId, irisId, "Baie Oran", 2);
    await adapter.addItem(tableId, irisId, "Restes", 1);
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });
  afterAll(async () => {
    await adapter.signOut();
    localStorage.clear();
    resetOfficials();
  });

  it("lets its trainer give a Pokémon an object of the bag and take it back, release a Pokémon, and open its Pokédex", async () => {
    await as("Joueur");
    const open = vi.fn();
    render(
      <PokedexLink.Provider value={open}>
        <Sheet adapter={adapter} initial={await characterOf()} own masterTable={null} tableId={tableId} tables={tables} />
      </PokedexLink.Provider>,
    );
    const card = () => within(screen.getByRole("article", { name: "Bulbizarre" }));
    const bag = () => [...document.querySelectorAll(".bag-line")].map((line) => line.textContent);
    await waitFor(() => expect(bag()).toEqual(["🫐 Baie Oran×2", "🍎 Restes×1"]));

    const holdChoice = card().getByRole("combobox", { name: "Faire tenir un objet à Bulbizarre" });
    // « — » (nothing) first in the list (demands of 28/12/2026), and nothing to take back yet.
    expect(within(holdChoice).getAllByRole("option", { hidden: true }).map((option) => option.textContent)).toEqual(["🎀", "—", "🫐 Baie Oran (×2)", "🍎 Restes (×1)"]);
    expect(within(holdChoice).getByRole("option", { name: "—" })).toBeDisabled();
    fireEvent.change(holdChoice, { target: { value: "Restes" } });
    expect(await card().findByText("Tient : 🍎 Restes")).toBeInTheDocument();
    expect(bag()).toEqual(["🫐 Baie Oran×2"]);
    let iris = await characterOf();
    expect(iris.pokemon.find((one) => one.slot === 1)!.heldItem).toBe("Restes");
    expect(iris.items).toEqual([{ item: "Baie Oran", quantity: 2 }]);

    // Another object instead: the one it held goes back to the bag.
    fireEvent.change(card().getByRole("combobox", { name: "Faire tenir un objet à Bulbizarre" }), { target: { value: "Baie Oran" } });
    expect(await card().findByText("Tient : 🫐 Baie Oran")).toBeInTheDocument();
    expect(bag()).toEqual(["🫐 Baie Oran×1", "🍎 Restes×1"]);
    // « — » gives the object back to the bag, instead of a button « Reprendre » (demands of 28/12/2026).
    const again = card().getByRole("combobox", { name: "Faire tenir un objet à Bulbizarre" });
    fireEvent.change(again, { target: { value: (within(again).getByRole("option", { name: "—" }) as HTMLOptionElement).value } });
    await waitFor(() => expect(card().queryByText(/^Tient :/)).not.toBeInTheDocument());
    expect(bag()).toEqual(["🫐 Baie Oran×2", "🍎 Restes×1"]);
    iris = await characterOf();
    expect(iris.pokemon.find((one) => one.slot === 1)!.heldItem).toBeNull();

    // Out of the team: the closed Ball waits for the Capstick or a Centre Pokémon, as the exchange with the team does.
    const pc = within(screen.getByRole("region", { name: "💻 PC (1)" }));
    expect(pc.getByRole("heading", { name: "🔒 Balls fermées (1)" })).toBeInTheDocument();
    expect(pc.getByText(/Le Capstick les envoie au PC ; sans lui, c'est au Centre Pokémon\./)).toBeInTheDocument();
    expect(pc.queryByRole("button", { name: /^Envoyer au PC/ })).not.toBeInTheDocument();
    expect(pc.getByText("On intervertit l'équipe et le PC au Centre Pokémon, sur la page de la table.")).toBeInTheDocument();
    expect(pc.queryByRole("button", { name: "🔁 Intervertir avec l'équipe" })).not.toBeInTheDocument();

    // A click on a Pokémon of the PC opens its whole card; its player raises the level of those of the team only.
    fireEvent.click(pc.getByRole("button", { name: /Carapuce/ }));
    const opened = within(screen.getByRole("dialog", { name: "Carapuce" }));
    expect(opened.getByRole("article", { name: "Carapuce" })).toHaveTextContent("Niv. 7");
    expect(opened.queryByRole("button", { name: "Faire monter Carapuce d'un niveau" })).not.toBeInTheDocument();
    expect(card().getByRole("button", { name: "Faire monter Bulbizarre d'un niveau" })).toBeInTheDocument();
    expect(opened.queryByRole("button", { name: "👥 Prendre dans l'équipe…" })).not.toBeInTheDocument();

    // Released after a confirmation, as those of the team: it is gone, and a restore point comes first.
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    fireEvent.click(opened.getByRole("button", { name: "Modifier le Pokémon" }));
    fireEvent.click(opened.getByRole("button", { name: "🕊️ Relâcher" }));
    expect(confirm).toHaveBeenCalledWith(expect.stringMatching(/^Relâcher Carapuce \? Il quitte Iris pour de bon\./));
    fireEvent.click(opened.getByRole("button", { name: "🕊️ Relâcher" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("heading", { name: "💻 PC (0)" })).toBeInTheDocument();
    expect((await characterOf()).pokemon.map((one) => one.formId)).toEqual(["U1", "U4"]);

    // The name of the species opens the Pokédex of the character.
    fireEvent.click(card().getByRole("button", { name: "Bulbizarre" }));
    expect(open).toHaveBeenCalledWith("U1", irisId);
  }, 20000);

  it("lets a game master of its table fill the bag and, with the Capstick, send a Pokémon of a closed Ball to the PC", async () => {
    await as("Meneuse");
    await adapter.updateCharacter(tableId, irisId, { capstick: true });
    const masterTables = (await adapter.listTables((await adapter.currentUser())!.id)).tables;
    render(<Sheet adapter={adapter} initial={await characterOf()} own={false} masterTable={tableId} tableId={tableId} tables={masterTables} />);
    // The Capstick is a rare object of the bag; the game master fills the bag, but releases nothing.
    await waitFor(() => expect([...document.querySelectorAll(".bag-line")].map((line) => line.textContent)).toContain("🌀 Capstick"));
    expect(screen.getByRole("form", { name: "Remplir le sac" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "🕊️ Relâcher" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Relâcher" })).not.toBeInTheDocument();
    expect(within(screen.getByRole("article", { name: "Bulbizarre" })).getByRole("combobox", { name: "Faire tenir un objet à Bulbizarre" })).toBeInTheDocument();

    fireEvent.click(await screen.findByRole("button", { name: "Envoyer au PC : Salamèche" }, SLOW));
    await waitFor(() => expect(screen.queryByRole("heading", { name: /Balls fermées/ })).not.toBeInTheDocument());
    const pc = within(screen.getByRole("region", { name: "💻 PC (1)" }));
    expect((await characterOf()).pokemon.find((one) => one.formId === "U4")).toMatchObject({ slot: null, sealed: false });

    // Its card, whose level a game master raises; Escape closes the picture shown large, then the card.
    fireEvent.click(pc.getByRole("button", { name: /Salamèche/ }));
    const opened = () => within(screen.getByRole("dialog", { name: "Salamèche" }));
    fireEvent.click(opened().getByRole("button", { name: "Faire monter Salamèche d'un niveau" }));
    await waitFor(() => expect(opened().getByRole("article", { name: "Salamèche" })).toHaveTextContent("Niv. 8"), SLOW);
    // The Capstick does not bring it back yet.
    expect(opened().queryByRole("button", { name: "👥 Prendre dans l'équipe…" })).not.toBeInTheDocument();
    fireEvent.click(opened().getByRole("button", { name: "Agrandir l’illustration de Salamèche" }));
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Illustration de Salamèche" })).not.toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // The exchange with the team opens from the sheet, with the Pokémon of the card once the Capstick brings it back.
    fireEvent.click(pc.getByRole("button", { name: "🔁 Intervertir avec l'équipe" }));
    const window = within(await screen.findByRole("dialog", { name: "💻 PC" }, SLOW));
    expect(window.getByText(/pour en ramener un Pokémon, il faut un Centre Pokémon, ou l'amélioration du Centre Ranger 8\./)).toBeInTheDocument();
    fireEvent.click(window.getByRole("button", { name: "Fermer" }));
    cleanup();
    await adapter.updateCharacter(tableId, irisId, { capstick: true, capstickUpgrades: 4 });
    render(<Sheet adapter={adapter} initial={await characterOf()} own={false} masterTable={tableId} tableId={tableId} tables={masterTables} />);
    fireEvent.click(within(await screen.findByRole("region", { name: "💻 PC (1)" }, SLOW)).getByRole("button", { name: /Salamèche/ }));
    fireEvent.click(opened().getByRole("button", { name: "👥 Prendre dans l'équipe…" }));
    const again = within(await screen.findByRole("dialog", { name: "💻 PC" }, SLOW));
    fireEvent.click(again.getByRole("button", { name: "👥 Prendre dans l'équipe" }));
    expect(await again.findByText("Salamèche rejoint l'équipe.", {}, SLOW)).toHaveAttribute("role", "status");
    fireEvent.click(again.getByRole("button", { name: "Fermer" }));
    expect((await characterOf()).pokemon.map((one) => [one.formId, one.slot])).toEqual([["U1", 1], ["U4", 2]]);
    expect(screen.getByRole("region", { name: "💻 PC (0)" })).toHaveTextContent("Aucun Pokémon au PC.");
    expect(within(screen.getByRole("region", { name: "Équipe" })).getByRole("article", { name: "Salamèche" })).toBeInTheDocument();
  }, 20000);

  it("lets its player use an object of the bag with a click, and hold only a berry or an object held (migration 0013)", async () => {
    await as("Meneuse");
    const bulbizarre = (await characterOf()).pokemon.find((one) => one.slot === 1)!;
    await adapter.setPokemonHp(tableId, bulbizarre.id, 2, "Bulbizarre");
    await adapter.addItem(tableId, irisId, "Potion", 1);
    await as("Joueur");
    render(<Sheet adapter={adapter} initial={await characterOf()} own masterTable={null} tableId={tableId} tables={tables} />);
    const card = () => within(screen.getByRole("article", { name: "Bulbizarre" }));
    // A Potion is not held: only the berries and the objects held.
    const holdChoice = await card().findByRole("combobox", { name: "Faire tenir un objet à Bulbizarre" }, SLOW);
    expect(within(holdChoice).getAllByRole("option", { hidden: true }).map((option) => option.textContent)).toEqual(["🎀", "—", "🫐 Baie Oran (×2)", "🍎 Restes (×1)"]);
    // The name of an object opens its menu (demands of 28/12/2026). The Restes are held, not used; the Potion is used
    // on a Pokémon of the team.
    fireEvent.click(await screen.findByRole("button", { name: "Restes" }, SLOW));
    expect(screen.queryByRole("menuitem", { name: "Utiliser…" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Potion" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Utiliser…" }));
    const use = within(screen.getByRole("group", { name: "Utiliser Potion" }));
    expect(use.getByRole("combobox", { name: "Pokémon sur qui utiliser Potion" })).toHaveValue(bulbizarre.id);
    fireEvent.click(use.getByRole("button", { name: "Utiliser" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Potion" })).not.toBeInTheDocument());
    expect((await characterOf()).pokemon.find((one) => one.id === bulbizarre.id)!.hp).toBe(22);
    // A refusal of the rules is told: at full HP, a berry that gives back HP is refused.
    await as("Meneuse");
    await adapter.setPokemonHp(tableId, bulbizarre.id, null, "Bulbizarre");
    await as("Joueur");
    fireEvent.click(screen.getByRole("button", { name: "Baie Oran" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Utiliser…" }));
    fireEvent.click(within(screen.getByRole("group", { name: "Utiliser Baie Oran" })).getByRole("button", { name: "Utiliser" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Ce Pokémon a déjà tous ses PV.");
  }, 20000);

  it("leaves to its player the order and the nicknames alone while no game master is connected, and shows the PC even empty (migration 0025)", async () => {
    await as("Meneuse");
    await adapter.updateCharacter(tableId, irisId, { capstick: false, capstickUpgrades: 0 });
    await adapter.addItem(tableId, irisId, "Baie Oran", 1);
    const { id } = (await adapter.currentUser())!;
    await as("Joueur");
    const seen = (minutes: number) => localStorage.setItem("capture-styler.presence", JSON.stringify({
      ...JSON.parse(localStorage.getItem("capture-styler.presence") ?? "{}") as object, [id]: new Date(Date.now() - minutes * 60_000).toISOString(),
    }));
    const waiting = /^Aucun meneur n'est connecté : les objets, les niveaux/;
    seen(61);
    const iris = await characterOf();
    const alone = { ...iris, pokemon: iris.pokemon.filter((one) => one.slot !== null) };
    render(<Sheet adapter={adapter} initial={alone} own masterTable={null} tableId={tableId} tables={tables} />);
    expect(screen.getByRole("region", { name: "💻 PC (0)" })).toHaveTextContent("On intervertit l'équipe et le PC au Centre Pokémon, sur la page de la table.");
    expect(await screen.findByText(waiting, {}, SLOW)).toBeInTheDocument();
    expect(screen.getByText("Aucun meneur n'est connecté : le sac se lit, ses objets attendent son retour.")).toBeInTheDocument();
    for (const name of [/Monter toute l'équipe/, /^Faire monter/, "🎁 Donner…"]) expect(screen.queryByRole("button", { name })).toBeNull();
    expect(screen.queryByRole("combobox", { name: /^Faire tenir/ })).toBeNull();
    // Its nickname changes, not its moves; it is not released.
    const card = () => within(screen.getByRole("article", { name: "Bulbizarre" }));
    fireEvent.click(card().getByRole("button", { name: /Modifier/ }));
    expect(card().getByText("Aucun meneur n'est connecté : seul le surnom change pour l'instant.")).toBeInTheDocument();
    expect(card().getByRole("group", { name: /^Capacités/ })).toBeDisabled();
    expect(card().queryByRole("button", { name: "🕊️ Relâcher" })).toBeNull();
    fireEvent.change(card().getByRole("textbox", { name: "Surnom" }), { target: { value: "Bulbi" } });
    fireEvent.click(card().getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(screen.getByRole("article", { name: "Bulbi" })).toBeInTheDocument(), SLOW);
    cleanup();

    // One is back: everything too.
    seen(1);
    await adapter.updatePokemon(null, alone.pokemon[0].id, { nickname: "" });
    render(<Sheet adapter={adapter} initial={await characterOf()} own masterTable={null} tableId={tableId} tables={tables} />);
    expect(await screen.findByRole("button", { name: "🎁 Donner…" }, SLOW)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Monter toute l'équipe/ })).toBeInTheDocument();
    expect(screen.queryByText(waiting)).toBeNull();
  }, 20_000);

  it("leaves to its player the order, the nicknames and the cooking while it camps, until a game master moves the clock (V0, step 5)", async () => {
    await as("Meneuse");
    for (const item of ["Tente", "Miel"]) await adapter.addItem(tableId, irisId, item, 1);
    await adapter.setPokemonHp(tableId, (await characterOf()).pokemon[0].id, 1, "Bulbizarre");
    await as("Joueur");
    await adapter.proposeCamp(tableId, irisId, { food: "Miel", effects: [], score: 50 });
    await as("Meneuse");
    await adapter.answerCamp(tableId, irisId, true);
    await adapter.addItem(tableId, irisId, "Miel", 1);
    const waiting = /^⛺ Iris campe : les objets, les niveaux.*attendent que le meneur avance l'heure/;
    await as("Joueur");
    const sheet = async (own = true) => render(<Sheet adapter={adapter} initial={await characterOf()} own={own} masterTable={own ? null : tableId} tableId={tableId} tables={tables} />);
    await sheet();
    expect(await screen.findByText(waiting, {}, SLOW)).toBeInTheDocument();
    expect(screen.getByText("⛺ Ce personnage campe : il peut cuisiner, mais les objets du sac attendent que le meneur avance l'heure.")).toBeInTheDocument();
    for (const name of [/Monter toute l'équipe/, /^Faire monter/, "🎁 Donner…"]) expect(screen.queryByRole("button", { name })).toBeNull();
    const card = () => within(screen.getByRole("article", { name: "Bulbizarre" }));
    fireEvent.click(card().getByRole("button", { name: /Modifier/ }));
    expect(card().getByText("⛺ Ce personnage campe : seul le surnom change pour l'instant.")).toBeInTheDocument();
    expect(card().getByRole("group", { name: /^Capacités/ })).toBeDisabled();
    fireEvent.click(card().getByRole("button", { name: "Annuler" }));
    // It cooks again, and nothing else of its bag is used.
    expect(screen.queryByRole("button", { name: "Miel" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Tente" }));
    expect(screen.getAllByRole("menuitem").map((one) => one.textContent)).toEqual(["Utiliser…"]);
    fireEvent.click(screen.getByRole("menuitem", { name: "Utiliser…" }));
    expect(await screen.findByRole("dialog", {}, SLOW)).toHaveTextContent("Un repas a déjà rendu des PV aujourd'hui : celui-ci n'en rendra pas.");
    cleanup();

    // A game master does what they want with it.
    await as("Meneuse");
    await sheet(false);
    expect(await screen.findByRole("button", { name: "Miel" }, SLOW)).toBeInTheDocument();
    expect(screen.queryByText(/campe :/)).toBeNull();
    cleanup();

    await adapter.setTableClock(tableId, null);
    await as("Joueur");
    await sheet();
    expect(await screen.findByRole("button", { name: "🎁 Donner…" }, SLOW)).toBeInTheDocument();
    expect(screen.queryByText(/campe :/)).toBeNull();
  }, 20_000);

  it("shows the moves of a Pokémon in tiles, all each is under the pointer, never an empty tile", async () => {
    await as("Joueur");
    render(<Sheet adapter={adapter} initial={await characterOf()} own masterTable={null} tableId={tableId} tables={tables} />);
    const grid = document.querySelector(".team-grid")!;
    // The compact cards by default; the other views are chosen in a list (CharacterSheet.team.test.tsx).
    expect(grid).toHaveClass("team-cards-b");
    const moves = grid.querySelectorAll(".team-view-moves > li");
    expect(moves.length).toBeGreaterThan(0);
    expect(grid.querySelectorAll("li.team-view-move[title]")).toHaveLength(moves.length);
    expect(moves[0].getAttribute("title")).toMatch(/^Charge · Normal · Puissance /);
    // The round logo of its type before its name (« Pokémon Home »).
    expect(moves[0].querySelector("img.pokemon-type-icon.round")!.getAttribute("src")).toMatch(/Normal_HOME/);
  });

  it("ticks the badges by their illustrations, then shows them, as a game master of the table", async () => {
    await as("Meneuse");
    render(<Sheet adapter={adapter} initial={await characterOf()} own={false} masterTable={tableId} tableId={tableId} tables={tables} />);
    fireEvent.click(screen.getByRole("button", { name: "Modifier la fiche" }));
    const badges = within(screen.getByRole("group", { name: "Badges d'arène" }));
    expect(badges.getByRole("button", { name: "Piment" }).querySelector("img.badge-picture")!.getAttribute("src")).toMatch(/^https:\/\/lh3\.googleusercontent\.com\/d\/18djaQ/);
    fireEvent.click(badges.getByRole("button", { name: "Fossile" }));
    fireEvent.click(badges.getByRole("button", { name: "Piment" }));
    expect(badges.getByRole("button", { name: "Piment" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    // Saved: their illustrations, in the order of the arenas, not in buttons.
    const shown = await screen.findByRole("img", { name: "Piment" }, SLOW);
    expect([...shown.closest("dd")!.querySelectorAll("img")].map((img) => img.getAttribute("alt"))).toEqual(["Piment", "Fossile"]);
    expect(shown.closest("dd")!.querySelector("button")).toBeNull();
  });
});
