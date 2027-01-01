import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { loadItems } from "../data/itemsData";
import { CHARACTERS_KEY, LocalAdapter } from "../data/localAdapter";
import { resetOfficials } from "../data/pokemonData";
import { giveLocalPokemon } from "../data/localTesting";
import { emptySheet } from "../domain/character";
import { clockAt } from "../domain/rules/clock";
import type { Character, OwnedPokemon, Table } from "../types";
import { currentUserSettings, setTeamCard, setTeamStats, setTeamStrip } from "../userData";
import { CharacterSheetView } from "./CharacterSheet";

// The team on the sheet of a character (demands of 28/12/2026): a game master changes the level, the status and the sex
// of a Pokémon where they are shown; its player raises one Pokémon by one level; at 0 HP it is K.O. and has no status;
// the views and their strips are chosen each on its own; the quiet advice to raise the levels. In the browser (local mode).

const SLOW = { timeout: 8000 };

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

describe("the team on the sheet of a character", () => {
  const adapter = new LocalAdapter();
  /** Another tab: the account before stays connected. */
  const as = (pseudonyme: string) => adapter.signIn(pseudonyme, "");
  let tableId: string;
  let playerId: string;
  let irisId: string;
  let tables: Table[];
  let masterTables: Table[];
  const characterOf = async () => (await adapter.listTableCharacters(tableId)).find((one) => one.id === irisId) as Character & { full: true };
  const tadmorv = async () => (await characterOf()).pokemon.find((one) => one.formId === "U88")!;
  /** The sheet as its player sees it, or as a game master of its table does. */
  const show = async (who: "Joueur" | "Meneuse") => {
    await as(who);
    const master = who === "Meneuse";
    return render(<Sheet adapter={adapter} initial={await characterOf()} own={!master} masterTable={master ? tableId : null} tableId={tableId} tables={master ? masterTables : tables} />);
  };
  const card = (name = "Tadmorv") => within(screen.getByRole("article", { name }));

  beforeAll(async () => {
    localStorage.clear();
    await loadItems();
    const master = await adapter.signUp("Meneuse", "");
    const table = await adapter.createTable(master.id, "Uneon");
    tableId = table.id;
    masterTables = (await adapter.listTables(master.id)).tables;
    await adapter.signOut();
    const player = await adapter.signUp("Joueur", "");
    playerId = player.id;
    await adapter.joinTable(player.id, table.inviteCode);
    tables = (await adapter.listTables(player.id)).tables;
    const draft = await adapter.createCharacter({ tableId });
    await adapter.saveCharacter(draft.id, { ...emptySheet(tableId), name: "Iris", starter: { pokemonId: "U1", nickname: "", sex: "f", shiny: false } });
    irisId = (await adapter.completeCharacter(draft.id, { 5: ["Charge"] })).id;
    // A second Pokémon in the team, of fire: Tadmorv of Uneon.
    const rows = JSON.parse(localStorage.getItem(CHARACTERS_KEY)!) as Array<{ id: string; pokemon: OwnedPokemon[] }>;
    rows.find((row) => row.id === irisId)!.pokemon.push({
      id: crypto.randomUUID(), formId: "U88", nickname: "", sex: "m", level: 7, hp: null, status: null, shiny: false, moves: [], heldItem: null,
      slot: 2, starter: false, region: "", sealed: false, createdAt: new Date().toISOString(),
    });
    localStorage.setItem(CHARACTERS_KEY, JSON.stringify(rows));
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    setTeamCard("B");
    setTeamStrip("aucun");
    setTeamStats("tableau");
  });
  afterAll(async () => {
    await adapter.signOut();
    localStorage.clear();
    resetOfficials();
  });

  it("lets a game master change the level, the status and the sex of a Pokémon where they are shown", async () => {
    await show("Meneuse");
    fireEvent.click(await card().findByRole("button", { name: "Modifier le Pokémon" }, SLOW));
    // Its level in the line of its level; no field « Niveau », « Statut » or « Sexe » under the moves any longer.
    const level = card().getByRole("spinbutton", { name: "Niveau" });
    expect(level).toHaveValue(7);
    expect(level.closest(".team-card-level")).not.toBeNull();
    expect(card().getAllByLabelText("Niveau")).toHaveLength(1);
    expect(card().queryByRole("combobox", { name: /Statut/ })).toBeNull();
    expect(card().queryByRole("combobox", { name: /Sexe/ })).toBeNull();
    expect(document.querySelector(".pokemon-editor .wizard-row")).toBeNull();
    fireEvent.change(level, { target: { value: "9" } });

    // Its sex after its name: a click changes it.
    const sex = card().getByRole("button", { name: "Sexe : ♂️ Mâle" });
    expect(sex.closest("h3")).not.toBeNull();
    fireEvent.click(sex);
    expect(card().getByRole("button", { name: "Sexe : ♀️ Femelle" })).toHaveTextContent("♀️");

    // Its status where it is shown, among the large labels; no burn for a Pokémon of fire.
    fireEvent.click(card().getByRole("button", { name: "Statut de Tadmorv : aucun" }));
    expect(within(card().getByRole("listbox", { name: "Statut" })).getAllByRole("option").map((option) => option.getAttribute("aria-label")))
      .toEqual(["Aucun statut", "Gel", "Paralysie", "Poison", "Poison grave", "Sommeil"]);
    fireEvent.click(card().getByRole("option", { name: "Poison" }));
    expect(card().getByRole("button", { name: "Statut de Tadmorv : Poison" })).toBeInTheDocument();

    fireEvent.click(card().getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(card().queryByRole("spinbutton", { name: "Niveau" })).toBeNull(), SLOW);
    expect(await tadmorv()).toMatchObject({ level: 9, sex: "f", status: "Poison" });
    expect(card().getByText(/Niv\. 9/)).toBeInTheDocument();
    expect(card().getByRole("img", { name: "Poison" })).toHaveClass("status-beside");
    // « Annuler » forgets what was typed.
    fireEvent.click(card().getByRole("button", { name: "Modifier le Pokémon" }));
    fireEvent.change(card().getByRole("spinbutton", { name: "Niveau" }), { target: { value: "40" } });
    fireEvent.click(card().getByRole("button", { name: "Annuler" }));
    fireEvent.click(card().getByRole("button", { name: "Modifier le Pokémon" }));
    expect(card().getByRole("spinbutton", { name: "Niveau" })).toHaveValue(9);
    expect((await tadmorv()).level).toBe(9);
  }, 30000);

  it("shows a Pokémon at 0 HP as K.O., without its status, and offers a game master none meanwhile", async () => {
    await as("Meneuse");
    const pokemon = await tadmorv();
    await adapter.updatePokemon(tableId, pokemon.id, { status: "Poison" });
    await adapter.setPokemonHp(tableId, pokemon.id, 0, "Tadmorv");
    expect(await tadmorv()).toMatchObject({ hp: 0, status: null });
    await show("Meneuse");
    expect(await card().findByRole("img", { name: "K.O." }, SLOW)).toBeInTheDocument();
    expect(card().queryByRole("img", { name: "Poison" })).toBeNull();
    fireEvent.click(card().getByRole("button", { name: "Modifier le Pokémon" }));
    expect(card().queryByRole("button", { name: /^Statut de Tadmorv/ })).toBeNull();
    expect(card().getByTitle("K.O. : aucun statut tant qu'il est à 0 PV")).toBeInTheDocument();
    cleanup();
    await adapter.setPokemonHp(tableId, pokemon.id, null, "Tadmorv");
  }, 30000);

  it("lets its player raise one Pokémon by one level, until a game master turns the rise off", async () => {
    const before = (await tadmorv()).level;
    await show("Joueur");
    // Each Pokémon has its own ⬆️, beside the rise of the whole team.
    expect(await screen.findByRole("button", { name: "⬆️ Monter toute l'équipe d'un niveau" }, SLOW)).toBeInTheDocument();
    expect(card("Bulbizarre").getByRole("button", { name: "Faire monter Bulbizarre d'un niveau" })).toBeInTheDocument();
    fireEvent.click(card().getByRole("button", { name: "Faire monter Tadmorv d'un niveau" }));
    await waitFor(() => expect(card().getByText(new RegExp(`Niv\\. ${before + 1}`))).toBeInTheDocument(), SLOW);
    const iris = await characterOf();
    expect(iris.pokemon.find((one) => one.formId === "U88")!.level).toBe(before + 1);
    // The other Pokémon of the team did not move.
    expect(iris.pokemon.find((one) => one.formId === "U1")!.level).toBe(5);
    cleanup();

    await as("Meneuse");
    await adapter.setTeamLevelUp(tableId, playerId, false);
    await show("Joueur");
    expect(await screen.findByText("Un meneur de votre table a désactivé la montée de niveau de toute l'équipe.", undefined, SLOW)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Faire monter .* d'un niveau$/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "⬆️ Monter toute l'équipe d'un niveau" })).toBeNull();
    cleanup();
    // The game master keeps theirs.
    await show("Meneuse");
    expect(await card().findByRole("button", { name: "Faire monter Tadmorv d'un niveau" }, SLOW)).toBeInTheDocument();
    cleanup();
    await adapter.setTeamLevelUp(tableId, playerId, true);
  }, 30000);

  it("makes an evolution of the night wait for it, and shows the one of two forms the hour gives (V0, step 5)", async () => {
    const before = localStorage.getItem(CHARACTERS_KEY)!;
    giveLocalPokemon(irisId, { formId: "U203", slot: 3, level: 40, nickname: "Gira" });
    giveLocalPokemon(irisId, { formId: "U827", slot: 4, level: 40, nickname: "Goupi" });
    const evolutions = (name: string) => card(name).getAllByRole("button", { name: /^Faire évoluer/ }).map((button) => `${button.textContent}${(button as HTMLButtonElement).disabled ? " : attend" : ""}`);
    await show("Joueur");
    await card("Gira").findByRole("button", { name: /Nirikirin/ }, SLOW);
    expect(evolutions("Gira")).toEqual(["Faire évoluer en Nirikirin", "Faire évoluer en Kirinirik (la nuit) : attend"]);
    expect(evolutions("Goupi")).toEqual(["Faire évoluer en Roublenard de jour"]);
    cleanup();
    // A game master does not wait.
    await show("Meneuse");
    await card("Gira").findByRole("button", { name: /Nirikirin/ }, SLOW);
    expect(evolutions("Gira")).toEqual(["Faire évoluer en Nirikirin", "Faire évoluer en Kirinirik (la nuit)"]);
    cleanup();
    await adapter.setTableClock(tableId, clockAt(1, 21));
    await show("Joueur");
    await card("Gira").findByRole("button", { name: /Nirikirin/ }, SLOW);
    expect(evolutions("Gira")).toEqual(["Faire évoluer en Nirikirin (le jour) : attend", "Faire évoluer en Kirinirik"]);
    expect(evolutions("Goupi")).toEqual(["Faire évoluer en Roublenard de nuit"]);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    fireEvent.click(card("Goupi").getByRole("button", { name: /^Faire évoluer/ }));
    await waitFor(async () => expect((await characterOf()).pokemon.find((one) => one.nickname === "Goupi")!.formId).toBe("U828T"), SLOW);
    await as("Meneuse");
    await adapter.setTableClock(tableId, clockAt(2, 9));
    expect((await characterOf()).pokemon.find((one) => one.nickname === "Goupi")!.formId).toBe("U828P");
    localStorage.setItem(CHARACTERS_KEY, before);
  }, 30_000);

  it("chooses the view and the strip in two lists, each on its own, and keeps them with the settings", async () => {
    await as("Meneuse");
    await adapter.updatePokemon(tableId, (await tadmorv()).id, { status: "Poison" });
    await show("Joueur");
    const view = await screen.findByRole("combobox", { name: "Disposition des fiches" }, SLOW);
    expect(within(view).getAllByRole("option").map((option) => option.textContent)).toEqual(["🔳 Compacte", "🎴 Carte", "📋 Liste", "🎮 Façon jeu", "📊 Tableau", "🗂️ Fiches"]);
    const strip = () => screen.getByRole("combobox", { name: "Bandeau de l'équipe" });
    expect(within(strip()).getAllByRole("option").map((option) => option.textContent))
      .toEqual(["Sans bandeau", "Bandeau : une ligne", "Bandeau : colonne", "Bandeau : pastilles", "Bandeau : façon jeu"]);
    const pick = (list: HTMLElement, value: string) => fireEvent.change(list, { target: { value } });
    // The three layouts of the card.
    for (const layout of ["C", "D", "B"]) {
      pick(view, layout);
      expect(document.querySelectorAll(`.team-grid.team-cards-${layout.toLowerCase()} > .team-view-card`)).toHaveLength(2);
    }

    // Without a strip, every Pokémon of the team has its sheet.
    pick(view, "fiches");
    expect(document.querySelectorAll(".team-view-list .team-view-sheet")).toHaveLength(2);
    // A strip of small tiles: one sheet under it, the level in a star.
    pick(strip(), "ligne");
    expect(document.querySelectorAll(".team-view-strip-wrap.strip-ligne .team-view-sheet")).toHaveLength(1);
    expect(document.querySelectorAll(".team-view-tile-level")).toHaveLength(2);
    expect(document.querySelector(".team-view-tile-level-text")).toBeNull();
    pick(strip(), "pastilles");
    expect(document.querySelectorAll(".team-view-tile-level")).toHaveLength(2);
    // In the column, « Niv. 12 » under the name.
    pick(strip(), "colonne");
    expect(document.querySelector(".team-view-tile-level")).toBeNull();
    expect(document.querySelector(".team-view-tile-level-text")).toHaveTextContent(/^Niv\. \d+$/);
    // The strip stays when the view changes; as in the games, the label of the status at the right of the level.
    pick(view, "jeu");
    expect(strip()).toHaveValue("colonne");
    pick(strip(), "jeu");
    const slot = within(document.querySelector<HTMLElement>(".strip-jeu .team-view-party-slots")!).getByRole("button", { name: /Tadmorv/ });
    expect(within(slot.querySelector<HTMLElement>(".team-view-slot-level")!).getByRole("img", { name: "Poison" })).toBeInTheDocument();
    expect(slot.querySelector(".team-view-small-art")!.querySelector(".status-icon-small")).toBeNull();
    // A layout of the card with a strip: the card of the one chosen.
    pick(view, "C");
    expect(document.querySelectorAll(".team-view-strip-card .team-cards-c .team-view-card")).toHaveLength(1);
    // The table has no strip.
    pick(view, "tableau");
    expect(screen.queryByRole("combobox", { name: "Bandeau de l'équipe" })).toBeNull();
    expect(screen.getByRole("table")).toBeInTheDocument();

    // Kept: found again when the sheet is opened later.
    expect(currentUserSettings()).toMatchObject({ teamCard: "tableau", teamStrip: "jeu" });
    cleanup();
    await show("Joueur");
    expect(await screen.findByRole("combobox", { name: "Disposition des fiches" }, SLOW)).toHaveValue("tableau");
    cleanup();
    await as("Meneuse");
    await adapter.updatePokemon(tableId, (await tadmorv()).id, { status: null });
  }, 30000);

  it("advises quietly to raise the levels, sooner and naming its strength with the XP of a spice", async () => {
    await as("Meneuse");
    const iris = await characterOf();
    const team = (level: number) => iris.pokemon.map((pokemon) => ({ ...pokemon, level }));
    const advice = (changes: Partial<Character>, own = true) => {
      const view = render(<Sheet adapter={adapter} initial={{ ...iris, ...changes }} own={own} masterTable={null} tableId={tableId} tables={tables} />);
      const text = document.querySelector(".level-advice")?.textContent ?? null;
      view.unmount();
      return text;
    };
    const badges = ["Piment"];
    expect(advice({ pokemon: team(9), badges })).toBe("💡 Montée de niveau conseillée : l'équipe est au niveau 9 en moyenne, visez le niveau 11 à cette étape (prochaine arène au niveau 22).");
    expect(advice({ pokemon: team(10), badges })).toBeNull();
    expect(advice({ pokemon: team(10), badges, spice: { effect: "XP", bonus: 20 } as Character["spice"] })).toMatch(/ Bonus d'XP de l'épice : \+20 %\.$/);
    expect(advice({ pokemon: team(10), badges, spice: { effect: "Attaque", bonus: 20 } as Character["spice"] })).toBeNull();
    // Only for who may raise the levels.
    expect(advice({ pokemon: team(9), badges }, false)).toBeNull();
    // Further on the way, a higher level: the zones the table met wild Pokémon in.
    const zones = vi.spyOn(adapter, "tableZones").mockResolvedValue(["V2", "R2"]);
    render(<Sheet adapter={adapter} initial={{ ...iris, pokemon: team(12), badges }} own masterTable={null} tableId={tableId} tables={tables} />);
    expect(await screen.findByText(/visez le niveau 16 à cette étape/, undefined, SLOW)).toBeInTheDocument();
    zones.mockRestore();
  }, 30000);

  it("shows the statistics as a table first, and takes the number typed away once « + » or « - » used it", async () => {
    await show("Meneuse");
    // The table by default; the button tells the view shown, not the next one.
    const view = await card().findByRole("button", { name: "Affichage des statistiques : tableau" }, SLOW);
    expect(view).toHaveAttribute("title", "Affichage des statistiques : tableau");
    expect(card().getByRole("columnheader", { name: "Attaque spéciale" })).toBeInTheDocument();
    fireEvent.click(view);
    expect(card().getByRole("button", { name: "Affichage des statistiques : barres" })).toBeInTheDocument();
    // One choice for the whole team.
    expect(card("Bulbizarre").getByRole("button", { name: "Affichage des statistiques : barres" })).toBeInTheDocument();

    const pokemon = await tadmorv();
    const max = Number(card().getByRole("spinbutton", { name: "PV actuels de Tadmorv" }).getAttribute("max"));
    const amount = card().getByRole("spinbutton", { name: "Nombre de PV à ajouter ou retirer à Tadmorv" });
    fireEvent.change(amount, { target: { value: "12" } });
    fireEvent.click(card().getByRole("button", { name: "Retirer" }));
    // The number left its field, and the HP followed.
    expect(amount).toHaveValue(null);
    await waitFor(async () => expect((await tadmorv()).hp).toBe(max - 12), SLOW);
    await waitFor(() => expect(card().getByRole("spinbutton", { name: "PV actuels de Tadmorv" })).toHaveValue(max - 12), SLOW);
    fireEvent.change(amount, { target: { value: "5" } });
    fireEvent.click(card().getByRole("button", { name: "Ajouter" }));
    expect(amount).toHaveValue(null);
    await waitFor(async () => expect((await tadmorv()).hp).toBe(max - 7), SLOW);
    cleanup();
    await adapter.setPokemonHp(tableId, pokemon.id, null, "Tadmorv");
  }, 30000);
});
