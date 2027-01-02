import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { StageNow } from "../data/evolution";
import type { GameAdapter } from "../data/gameAdapter";
import { loadItems } from "../data/itemsData";
import { RpcError } from "../data/rpc";
import { emptySheet } from "../domain/character";
import { ofName } from "../domain/words";
import type { BagItem, Character, OwnedPokemon, Table, TableCharacter } from "../types";
import { BagPanel, bagAfterHold } from "./BagPanel";

// The bag of a character (migration 0011, questionnaire 79): its objects by category, a game master fills it, its
// player gives objects to another character of the table. Since 28/12/2026: the emoji of an object shows its picture,
// its name opens a small menu (use it, make a Pokémon hold it); the rare objects and the lures are unique; a game master
// opens the trade of the market from the top right of the frame.

const TABLES: Table[] = [{ id: "t1", name: "Uneon" } as Table, { id: "t2", name: "Sinnoh" } as Table];

/** A click on the name of an object opens its menu; « Utiliser… » opens its use under its pocket. */
function openUse(name: string | RegExp) {
  fireEvent.click(screen.getByRole("button", { name }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Utiliser…" }));
}

function character(overrides: Partial<Character> = {}): Character {
  return {
    id: "iris", userId: "u1", ownerName: "Alex", npc: false, draft: false, sheet: { ...emptySheet("t1"), name: "Iris" },
    ptdr: 0, expertise: "confirme", nuzlocke: false, title: null, capstick: false, tableIds: ["t1"], activeIn: ["t1"],
    pokemon: [], items: [{ item: "Baie Oran", quantity: 2 }, { item: "Objet perdu", quantity: 1 }, { item: "Poké Ball", quantity: 5 }],
    createdAt: "", updatedAt: "", ...overrides,
  };
}

function tableCharacter(id: string, name: string, extra: Partial<TableCharacter> = {}): TableCharacter {
  return { id, userId: `u-${id}`, ownerName: "Sam", npc: false, draft: false, title: null, name, gender: "indetermine", illustration: "", full: false, active: true, ...extra } as TableCharacter;
}

function fakeAdapter() {
  return {
    addItem: vi.fn(async (_table: string, _character: string, item: string, quantity: number): Promise<BagItem[]> => [{ item, quantity }]),
    setItemPocket: vi.fn(async () => undefined),
    listTableItems: vi.fn(async () => [{ item: "Plume dorée", category: "Trésors" }, { item: "Carte routière", category: "Cartes" }]),
    giveItem: vi.fn(async (): Promise<BagItem[]> => [{ item: "Baie Oran", quantity: 1 }, { item: "Poké Ball", quantity: 5 }]),
    listTableCharacters: vi.fn(async (): Promise<TableCharacter[]> => [
      tableCharacter("iris", "Iris"),
      tableCharacter("zoe", "Zoé"),
      tableCharacter("pnj", "Garde", { npc: true }),
      tableCharacter("draft", "", { draft: true }),
    ]),
  };
}

const groups = () => [...document.querySelectorAll(".bag-group")].map((group) => ({
  category: group.querySelector("h3")!.textContent,
  lines: [...group.querySelectorAll(".bag-line")].map((line) => line.textContent),
}));

describe("the bag of a character", () => {
  beforeAll(async () => { await loadItems(); });
  afterEach(cleanup);

  it("lists its objects by category in the order of the rules, the Capstick among the rare objects, the effect under the pointer", () => {
    render(<BagPanel adapter={fakeAdapter() as unknown as GameAdapter} character={character({ capstick: true })} own masterTable={null} contextTable={null} tables={TABLES} onChanged={vi.fn()} />);
    expect(groups()).toEqual([
      { category: "🔴 Balls", lines: [expect.stringMatching(/Poké Ball×5$/)] },
      { category: "🥤 Soins", lines: [expect.stringMatching(/Baie Oran×2$/)] },
      { category: "🗝️ Objets rares", lines: ["🌀 Capstick"] },
      { category: "📦 Divers", lines: ["Objet perdu×1"] },
    ]);
    expect(screen.getByText(/Poké Ball$/).closest("li")!.title).not.toBe("");
    // Not filled by its player: no triangles either.
    expect(screen.queryByRole("form", { name: "Remplir le sac" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ajouter un exemplaire/ })).not.toBeInTheDocument();
  });

  it("puts each pocket in the order of the list of the objects, the objects of no list after, and tells what a berry cures, a stone and a fossil give", () => {
    const items = [
      { item: "Hyper Ball", quantity: 1 }, { item: "Poké Ball", quantity: 1 }, { item: "Super Ball", quantity: 1 },
      { item: "Hyper Potion", quantity: 1 }, { item: "Lait Meumeu", quantity: 1 }, { item: "Super Potion", quantity: 1 }, { item: "Baie Fraive", quantity: 1 },
      { item: "Pierre Feu", quantity: 1 }, { item: "Fossile Dôme", quantity: 1 },
      { item: "Zèbre de bois", quantity: 1, category: "Trésors" }, { item: "Antique pièce", quantity: 1, category: "Trésors" },
    ];
    render(<BagPanel adapter={fakeAdapter() as unknown as GameAdapter} character={character({ items })} own={false} masterTable={null} contextTable={null} tables={TABLES} onChanged={vi.fn()} />);
    // The names alone: without the emoji at the left, nor what is told at the right.
    const named = (category: string) => [...[...document.querySelectorAll(".bag-group")].find((group) => group.querySelector("h3")!.textContent === category)!
      .querySelectorAll(".bag-item > :last-child")].map((label) => label.firstChild!.textContent);
    expect(named("🔴 Balls")).toEqual(["Poké Ball", "Super Ball", "Hyper Ball"]);
    expect(named("🥤 Soins")).toEqual(["Super Potion", "Lait Meumeu", "Hyper Potion", "Baie Fraive"]);
    expect(named("💰 Trésors")).toEqual(["Antique pièce", "Zèbre de bois"]);
    const line = (name: string) => screen.getByText(name, { exact: false, selector: ".bag-item > span" });
    // The Baie Fraive: an emoji for each status it cures (demand of 27/12/2026).
    const cures = line("Baie Fraive").querySelector(".item-extra")!;
    expect(cures).toHaveAttribute("title", "Soigne : poison, brûlure, confusion");
    expect(cures.querySelector(".pokemon-type-icon")).toBeNull();
    expect(cures.textContent).toBe("☠️🔥💫");
    // A stone: the logo of its type is enough.
    expect(line("Pierre Feu").querySelector(".item-extra")!.textContent).toBe("");
    expect(line("Pierre Feu").querySelector(".item-extra .pokemon-type-icon")!.getAttribute("title")).toBe("Feu");
    expect(line("Fossile Dôme").querySelector(".item-extra")!.textContent).toBe("Kabuto");
    // In the order of its effect, as the tooltip tells it.
    cleanup();
    render(<BagPanel adapter={fakeAdapter() as unknown as GameAdapter} character={character({ items: [{ item: "Baie Ceriz", quantity: 1 }] })} own={false} masterTable={null} contextTable={null} tables={TABLES} onChanged={vi.fn()} />);
    const ceriz = line("Baie Ceriz").querySelector(".item-extra")!;
    expect(ceriz).toHaveAttribute("title", "Soigne : sommeil, gel, paralysie");
    expect(ceriz.textContent).toBe("💤🧊⚡");
  });

  it("lets a game master take one more or one less of an object with the triangles of its line, 0 taking it out", async () => {
    const adapter = fakeAdapter();
    const onChanged = vi.fn();
    const iris = character();
    render(<BagPanel adapter={adapter as unknown as GameAdapter} character={iris} own={false} masterTable="t1" contextTable="t1" tables={TABLES} onChanged={onChanged} />);
    fireEvent.click(screen.getByRole("button", { name: "Ajouter un exemplaire : Poké Ball" }));
    await waitFor(() => expect(adapter.addItem).toHaveBeenCalledWith("t1", "iris", "Poké Ball", 1));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "Retirer un exemplaire : Objet perdu" }));
    await waitFor(() => expect(adapter.addItem).toHaveBeenLastCalledWith("t1", "iris", "Objet perdu", -1));
    // No triangles for the Capstick, given by the box of the sheet.
    expect(screen.queryByRole("button", { name: /exemplaire : Capstick/ })).not.toBeInTheDocument();
  });

  it("says when the bag is empty, and tells only a game master when the base gives no bag yet", () => {
    const { unmount } = render(<BagPanel adapter={fakeAdapter() as unknown as GameAdapter} character={character({ items: [] })} own masterTable={null} contextTable={null} tables={TABLES} onChanged={vi.fn()} />);
    expect(screen.getByText("Le sac est vide.")).toBeInTheDocument();
    // Nothing to give.
    expect(screen.queryByRole("button", { name: "🎁 Donner…" })).not.toBeInTheDocument();
    unmount();
    const before = render(<BagPanel adapter={fakeAdapter() as unknown as GameAdapter} character={character({ items: undefined })} own masterTable={null} contextTable={null} tables={TABLES} onChanged={vi.fn()} />);
    expect(before.container).toBeEmptyDOMElement();
    before.unmount();
    render(<BagPanel adapter={fakeAdapter() as unknown as GameAdapter} character={character({ items: undefined })} own={false} masterTable="t1" contextTable="t1" tables={TABLES} onChanged={vi.fn()} />);
    expect(screen.getByText("Le sac attend la mise à jour de la base (migration 0011).")).toBeInTheDocument();
  });

  it("lets a game master of its table put objects in it, of the list or named, and take some out", async () => {
    const adapter = fakeAdapter();
    const onChanged = vi.fn();
    const iris = character();
    render(<BagPanel adapter={adapter as unknown as GameAdapter} character={iris} own={false} masterTable="t1" contextTable="t1" tables={TABLES} onChanged={onChanged} />);
    const form = within(screen.getByRole("form", { name: "Remplir le sac" }));
    // The list of the rules, by category, the Capstick too (demand of 29/12/2026): drawn under the field once it has the focus.
    const listed = (part: string) => {
      const field = form.getByRole("combobox", { name: "Objet" });
      fireEvent.focus(field);
      const found = [...document.querySelectorAll(`[role='listbox'] [role='option']${part}`)].map((option) => option.textContent ?? "");
      fireEvent.blur(field);
      return found;
    };
    const names = () => listed(" .combo-label");
    const options = () => listed("");
    expect(names()).toContain("Super Ball");
    expect(names()).toContain("Capstick");
    // The objects the game masters of this table named, after those of the list, with their pocket.
    await waitFor(() => expect(adapter.listTableItems).toHaveBeenCalledWith("t1"));
    await waitFor(() => expect(options().at(-1)).toBe("Carte routièreCartes"));
    // A stone tells its type by its logo alone, a fossil its Pokémon, a treasure what it sells for (but Repousse, Miel
    // and Engrais); the Bracelet Téra-Méga is not listed: a game master makes it of the Bracelet Téra.
    expect(options().find((text) => text.includes("Pierre Feu"))).toMatch(/Pierre Feu$/u);
    expect(options().find((text) => text.includes("Perle Triple"))).toMatch(/Perle Triple15\s000 PtdR$/u);
    expect(options().find((text) => text.includes("Repousse"))).toMatch(/RepousseTrésors$/u);
    expect(names()).toContain("Bracelet Téra");
    expect(names()).not.toContain("Bracelet Téra-Méga");
    expect(options().find((text) => text.includes("Fossile Dôme"))).toMatch(/Fossile DômeKabuto$/u);
    // Every pocket at once: its emoji at the left, its pocket at the right.
    expect(options().find((text) => text.includes("Super Ball"))).toMatch(/^\S+Super BallBalls$/u);
    fireEvent.change(form.getByRole("combobox", { name: "Catégorie" }), { target: { value: "Balls" } });
    expect(names()).toContain("Super Ball");
    expect(names()).not.toContain("Baie Oran");
    // The cares and the berries: what they give back.
    fireEvent.change(form.getByRole("combobox", { name: "Catégorie" }), { target: { value: "Soins" } });
    expect(options()).toEqual(expect.arrayContaining([expect.stringMatching(/Potion20 PV$/), expect.stringMatching(/Baie Oran10 PV \+ 1d5$/)]));
    // Not the emojis of what a berry cures (demand of 29/12/2026); the lines of the bag keep them.
    expect(options()).toEqual(expect.arrayContaining([expect.stringMatching(/^\S+Baie Fraive$/u), expect.stringMatching(/^\S+Baie Prine$/u)]));
    // The pocket of the CT: its own window (CtPicker.test.tsx); a move chosen there names the CT.
    fireEvent.change(form.getByRole("combobox", { name: "Catégorie" }), { target: { value: "CT" } });
    fireEvent.focus(form.getByRole("textbox", { name: "Objet" }));
    const picker = within(screen.getByRole("dialog", { name: "Choisir une CT" }));
    fireEvent.change(form.getByRole("textbox", { name: "Objet" }), { target: { value: "lance-flamme" } });
    fireEvent.click(picker.getByRole("option", { name: /^Lance-Flammes/ }));
    expect(form.getByRole("textbox", { name: "Objet" })).toHaveValue("CT Lance-Flammes");
    fireEvent.change(form.getByRole("textbox", { name: "Objet" }), { target: { value: "" } });
    // « CT » typed alone in the field of the objects, whatever its case, opens that window; « CT 1 » does not.
    fireEvent.change(form.getByRole("combobox", { name: "Catégorie" }), { target: { value: "" } });
    fireEvent.change(form.getByRole("combobox", { name: "Objet" }), { target: { value: "C t" } });
    expect(screen.queryByRole("dialog", { name: "Choisir une CT" })).not.toBeInTheDocument();
    fireEvent.change(form.getByRole("combobox", { name: "Objet" }), { target: { value: "cT" } });
    expect(screen.getByRole("dialog", { name: "Choisir une CT" })).toBeInTheDocument();
    expect(form.getByRole("combobox", { name: "Catégorie" })).toHaveValue("CT");
    expect(form.getByRole("textbox", { name: "Objet" })).toHaveValue("");
    fireEvent.change(form.getByRole("combobox", { name: "Catégorie" }), { target: { value: "Balls" } });

    fireEvent.change(form.getByRole("combobox", { name: "Objet" }), { target: { value: "Super Ball" } });
    fireEvent.change(form.getByRole("spinbutton", { name: "Quantité" }), { target: { value: "3" } });
    fireEvent.click(form.getByRole("button", { name: "Ajouter" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith({ ...iris, items: [{ item: "Super Ball", quantity: 3 }] }));
    expect(adapter.addItem).toHaveBeenCalledWith("t1", "iris", "Super Ball", 3);
    // Cleared for the next object.
    expect(form.getByRole("combobox", { name: "Objet" })).toHaveValue("");

    fireEvent.change(form.getByRole("combobox", { name: "Objet" }), { target: { value: "  Carte au trésor  " } });
    fireEvent.change(form.getByRole("spinbutton", { name: "Quantité" }), { target: { value: "2" } });
    fireEvent.click(form.getByRole("button", { name: "Retirer" }));
    await waitFor(() => expect(adapter.addItem).toHaveBeenLastCalledWith("t1", "iris", "Carte au trésor", -2));

    // An object of no list: the game master chooses its pocket first for this table, a pocket ticked or a new one typed.
    fireEvent.change(form.getByRole("combobox", { name: "Objet" }), { target: { value: "Carte au trésor" } });
    fireEvent.click(form.getByRole("button", { name: "Ajouter" }));
    let dialog = within(screen.getByRole("dialog", { name: "Poche de « Carte au trésor »" }));
    expect(dialog.getByRole("radio", { name: "💰 Trésors" })).toBeInTheDocument();
    // The pockets the game masters of this table created are offered too.
    expect(dialog.getByRole("radio", { name: "Cartes" })).toBeInTheDocument();
    expect(dialog.queryByRole("button", { name: "Ajouter" })).not.toBeInTheDocument();
    expect(dialog.getByRole("button", { name: "Ranger et ajouter" })).toBeDisabled();
    fireEvent.change(dialog.getByRole("searchbox", { name: "Rechercher ou créer une poche" }), { target: { value: "Plans" } });
    expect(dialog.getByText("Nouvelle poche : « Plans »")).toBeInTheDocument();
    fireEvent.click(dialog.getByRole("button", { name: "Ranger et ajouter" }));
    await waitFor(() => expect(adapter.addItem).toHaveBeenLastCalledWith("t1", "iris", "Carte au trésor", 1));
    expect(adapter.setItemPocket).toHaveBeenCalledWith("t1", "Carte au trésor", "Plans");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    // Its pocket known now, it is not asked again.
    fireEvent.change(form.getByRole("combobox", { name: "Objet" }), { target: { value: "Carte au trésor" } });
    fireEvent.click(form.getByRole("button", { name: "Ajouter" }));
    await waitFor(() => expect(adapter.addItem).toHaveBeenCalledTimes(4));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    // Enter in the field of the pocket stores the object, a pocket ticked first; the form of the bag is not sent.
    fireEvent.change(form.getByRole("combobox", { name: "Objet" }), { target: { value: "Boussole" } });
    fireEvent.click(form.getByRole("button", { name: "Ajouter" }));
    dialog = within(screen.getByRole("dialog", { name: "Poche de « Boussole »" }));
    fireEvent.click(dialog.getByRole("radio", { name: "💰 Trésors" }));
    fireEvent.keyDown(dialog.getByRole("searchbox", { name: "Rechercher ou créer une poche" }), { key: "Enter" });
    await waitFor(() => expect(adapter.setItemPocket).toHaveBeenLastCalledWith("t1", "Boussole", "Trésors"));
    expect(adapter.addItem).toHaveBeenLastCalledWith("t1", "iris", "Boussole", 1);

    // A refusal of the base is told; one that lacks the migration says so.
    adapter.addItem.mockRejectedValueOnce(new Error("Il n'y a pas assez de « Potion » dans le sac."));
    fireEvent.change(form.getByRole("combobox", { name: "Objet" }), { target: { value: "Potion" } });
    fireEvent.click(form.getByRole("button", { name: "Retirer" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Il n'y a pas assez de « Potion » dans le sac.");
    adapter.addItem.mockRejectedValueOnce(new RpcError("Could not find the function", "PGRST202"));
    fireEvent.click(form.getByRole("button", { name: "Ajouter" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Ajout impossible : la base n'est pas encore à jour (migration 0011)."));
  });

  it("lets its player give objects to another character of the table, an NPC too", async () => {
    const adapter = fakeAdapter();
    const onChanged = vi.fn();
    const iris = character({ tableIds: ["t1", "t2"], activeIn: ["t2"] });
    render(<BagPanel adapter={adapter as unknown as GameAdapter} character={iris} own masterTable={null} contextTable="t1" tables={TABLES} onChanged={onChanged} />);
    fireEvent.click(screen.getByRole("button", { name: "🎁 Donner…" }));
    const form = within(screen.getByRole("form", { name: "Donner un objet" }));
    // The table the sheet was opened from comes first; the others are offered.
    expect(form.getByRole("combobox", { name: "Table" })).toHaveValue("t1");
    await waitFor(() => expect(form.getByRole("combobox", { name: "À" })).toBeEnabled());
    expect(adapter.listTableCharacters).toHaveBeenCalledWith("t1");
    // Neither itself nor a draft.
    expect(within(form.getByRole("combobox", { name: "À" })).getAllByRole("option").map((option) => option.textContent)).toEqual(["Zoé", "Garde (PNJ)"]);

    fireEvent.change(form.getByRole("combobox", { name: "Objet à donner" }), { target: { value: "Baie Oran" } });
    // Not more than the bag holds.
    fireEvent.change(form.getByRole("spinbutton", { name: "Quantité à donner" }), { target: { value: "3" } });
    expect(form.getByRole("button", { name: "Donner" })).toBeDisabled();
    fireEvent.change(form.getByRole("spinbutton", { name: "Quantité à donner" }), { target: { value: "1" } });
    fireEvent.change(form.getByRole("combobox", { name: "À" }), { target: { value: "pnj" } });
    fireEvent.click(form.getByRole("button", { name: "Donner" }));
    await waitFor(() => expect(adapter.giveItem).toHaveBeenCalledWith("t1", "iris", "Baie Oran", 1, "pnj"));
    expect(onChanged).toHaveBeenCalledWith({ ...iris, items: [{ item: "Baie Oran", quantity: 1 }, { item: "Poké Ball", quantity: 5 }] });
    // The form closes.
    expect(screen.queryByRole("form", { name: "Donner un objet" })).not.toBeInTheDocument();
  });

  it("uses an object from the menu of its name, but the Balls, the objects held, the Épice bonus, most treasures, the fossils and the rod", async () => {
    const adapter = { ...fakeAdapter(), applyItem: vi.fn(async (): Promise<Character> => character({ items: [] })) };
    const onChanged = vi.fn();
    const pokemon = { id: "p1", formId: "U1", nickname: "Bubu", slot: 1, sealed: false } as OwnedPokemon;
    const items = ["Poké Ball", "Baie Oran", "Restes", "Épice bonus", "Perle", "Repousse", "Fossile Dôme", "Canne à Pêche", "Smartphone", "Objet perdu"]
      .map((item) => ({ item, quantity: 1 }));
    render(<BagPanel adapter={adapter as unknown as GameAdapter} character={character({ items, pokemon: [pokemon] })} own masterTable={null} contextTable="t1"
      tables={TABLES} labelOf={(one) => `${one.nickname} (Bulbizarre)`} onChanged={onChanged} />);
    // The names that open a menu: the objects used, and those a Pokémon holds (the Restes).
    expect([...document.querySelectorAll(".bag-item-use")].map((button) => button.textContent)).toEqual(["Baie Oran", "Restes", "Repousse", "Smartphone", "Objet perdu"]);
    const offered = (name: string) => {
      fireEvent.click(screen.getByRole("button", { name }));
      const lines = within(screen.getByRole("menu", { name: `Actions : ${name}` })).getAllByRole("menuitem").map((line) => line.textContent);
      fireEvent.click(screen.getByRole("button", { name }));
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
      return lines;
    };
    // A berry is used or held; the Restes are held only; Repousse and the Smartphone are used only.
    expect(offered("Baie Oran")).toEqual(["Utiliser…", "Donner à Bubu (Bulbizarre)"]);
    expect(offered("Restes")).toEqual(["Donner à Bubu (Bulbizarre)"]);
    expect(offered("Repousse")).toEqual(["Utiliser…"]);
    expect(offered("Smartphone")).toEqual(["Utiliser…"]);
    // A click on the name uses nothing: the menu comes first.
    fireEvent.click(screen.getByRole("button", { name: "Baie Oran" }));
    expect(screen.queryByRole("group", { name: "Utiliser Baie Oran" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Baie Oran" }));

    // On a Pokémon of the team: it is chosen first.
    openUse("Baie Oran");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    let use = within(screen.getByRole("group", { name: "Utiliser Baie Oran" }));
    expect(use.getByText("Restaure 10 PV + 1D5")).toBeInTheDocument();
    fireEvent.click(use.getByRole("button", { name: "Utiliser" }));
    await waitFor(() => expect(adapter.applyItem).toHaveBeenCalledWith("t1", "iris", "Baie Oran", "p1", "Bubu (Bulbizarre)", {}));
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(character({ items: [] })));
    expect(screen.queryByRole("group", { name: "Utiliser Baie Oran" })).not.toBeInTheDocument();
    // A rare object stays in the bag, on nobody unless a Pokémon is chosen.
    openUse("Smartphone");
    use = within(screen.getByRole("group", { name: "Utiliser Smartphone" }));
    expect(use.getByRole("combobox", { name: "Pokémon sur qui utiliser Smartphone" })).toHaveValue("");
    fireEvent.click(use.getByRole("button", { name: "Utiliser" }));
    await waitFor(() => expect(adapter.applyItem).toHaveBeenLastCalledWith("t1", "iris", "Smartphone", null, "", {}));
    // Repousse names no Pokémon. Without the migration 0013, it says so.
    adapter.applyItem.mockRejectedValueOnce(new RpcError("Could not find the function", "PGRST202"));
    openUse("Repousse");
    expect(within(screen.getByRole("group", { name: "Utiliser Repousse" })).queryByRole("combobox")).not.toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("group", { name: "Utiliser Repousse" })).getByRole("button", { name: "Utiliser" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Impossible d'utiliser cet objet : la base n'est pas encore à jour (migration 0013).");
  });

  it("says what the Miel and the Repousse do out of a fight, for the map of the zone (V0, step 8)", async () => {
    const adapter = { ...fakeAdapter(), applyItem: vi.fn(async (): Promise<Character> => character({ items: [] })) };
    render(<BagPanel adapter={adapter as unknown as GameAdapter} character={character({ items: [{ item: "Miel", quantity: 2 }, { item: "Repousse", quantity: 1 }] })} own masterTable={null} contextTable="t1"
      tables={TABLES} onChanged={vi.fn()} />);
    openUse("Repousse");
    expect(within(screen.getByRole("group", { name: "Utiliser Repousse" })).getByText(/^Pour ce personnage, jusqu'à ce que la table change de zone : pas de rencontre obligatoire/)).toBeInTheDocument();
    openUse("Miel");
    const use = within(screen.getByRole("group", { name: "Utiliser Miel" }));
    expect(use.getByText("Hors combat : un Pokémon visible de plus apparaît dans la zone de la table.")).toBeInTheDocument();
    fireEvent.click(use.getByRole("button", { name: "Utiliser" }));
    await waitFor(() => expect(adapter.applyItem).toHaveBeenCalledWith("t1", "iris", "Miel", null, "", {}));
  });

  it("lets a game master change the Bracelet Téra into the Bracelet Téra-Méga from its menu", async () => {
    const adapter = fakeAdapter();
    const onChanged = vi.fn();
    render(<BagPanel adapter={adapter as unknown as GameAdapter} character={character({ items: [{ item: "Bracelet Téra", quantity: 1 }] })} own={false}
      masterTable="t1" contextTable="t1" tables={TABLES} onChanged={onChanged} />);
    openUse("Bracelet Téra");
    fireEvent.click(within(screen.getByRole("group", { name: "Utiliser Bracelet Téra" })).getByRole("button", { name: "Changer en Bracelet Téra-Méga" }));
    await waitFor(() => expect(adapter.addItem).toHaveBeenLastCalledWith("t1", "iris", "Bracelet Téra", -1));
    expect(adapter.addItem).toHaveBeenNthCalledWith(1, "t1", "iris", "Bracelet Téra-Méga", 1);
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it("teaches a CT to a Pokémon that may learn it, which forgets a move beyond four", async () => {
    const adapter = { ...fakeAdapter(), applyItem: vi.fn(async (): Promise<Character> => character()) };
    const full = { id: "p1", formId: "U1", nickname: "Bubu", slot: 1, sealed: false, moves: ["Charge", "Rugissement", "Fouet Lianes", "Vampigraine"] } as OwnedPokemon;
    const other = { id: "p2", formId: "U4", nickname: "Sala", slot: 2, sealed: false, moves: ["Griffe"] } as OwnedPokemon;
    const knows = { id: "p3", formId: "U7", nickname: "Cara", slot: 3, sealed: false, moves: ["Lance-Soleil"] } as OwnedPokemon;
    render(<BagPanel adapter={adapter as unknown as GameAdapter} character={character({ items: [{ item: "CT Lance-Soleil", quantity: 1 }], pokemon: [full, other, knows] })}
      own masterTable={null} contextTable="t1" tables={TABLES} labelOf={(one) => one.nickname} learnsCt={(one) => one.id !== "p2"} onChanged={vi.fn()} />);
    openUse("CT Lance-Soleil");
    const use = within(screen.getByRole("group", { name: "Utiliser CT Lance-Soleil" }));
    // Sala cannot learn it, Cara knows it: Bubu alone, named without a list; it forgets one of its four moves.
    expect(use.queryByRole("combobox", { name: "Pokémon sur qui utiliser CT Lance-Soleil" })).not.toBeInTheDocument();
    expect(use.getByText("Sur Bubu.")).toBeInTheDocument();
    expect(use.getByRole("button", { name: "Apprendre" })).toBeDisabled();
    fireEvent.change(use.getByRole("combobox", { name: "Capacité que Bubu oublie" }), { target: { value: "Rugissement" } });
    fireEvent.click(use.getByRole("button", { name: "Apprendre" }));
    await waitFor(() => expect(adapter.applyItem).toHaveBeenCalledWith("t1", "iris", "CT Lance-Soleil", "p1", "Bubu", { forget: "Rugissement" }));
  });

  it("makes evolve with a stone the Pokémon it makes evolve, tells a vitamin, and puts a lure in the fishing game", async () => {
    const adapter = { ...fakeAdapter(), applyItem: vi.fn(async (): Promise<Character> => character()) };
    const nido = { id: "p1", formId: "0030", nickname: "Nini", slot: 1, sealed: false, moves: [], vitamins: { attack: 3 } } as unknown as OwnedPokemon;
    const bulbi = { id: "p2", formId: "U1", nickname: "Bubu", slot: 2, sealed: false, moves: [] } as unknown as OwnedPokemon;
    const stage = (id: string, nameFr: string, condition: string) => ({ entry: { id, nameFr }, becomes: { id, nameFr }, condition, level: null, waits: null }) as unknown as StageNow;
    const items = [{ item: "Pierre Lune", quantity: 1 }, { item: "Protéine", quantity: 1 }, { item: "Leurre Eau", quantity: 1 }];
    render(<BagPanel adapter={adapter as unknown as GameAdapter} character={character({ items, pokemon: [nido, bulbi] })} own masterTable={null} contextTable="t1"
      tables={TABLES} labelOf={(one) => one.nickname} onChanged={vi.fn()}
      stagesOf={(one) => (one.id === "p1" ? [stage("0031", "Nidoqueen", "Pierre Lune"), stage("0032", "Autre", "Nv20")] : [stage("0002", "Herbizarre", "Nv16")])} />);
    openUse("Pierre Lune");
    let use = within(screen.getByRole("group", { name: "Utiliser Pierre Lune" }));
    expect(use.getByText("Nini évolue en Nidoqueen.")).toBeInTheDocument();
    expect(use.getAllByRole("option").map((option) => option.textContent)).toEqual(["Nini"]);
    fireEvent.click(use.getByRole("button", { name: "Utiliser" }));
    await waitFor(() => expect(adapter.applyItem).toHaveBeenCalledWith("t1", "iris", "Pierre Lune", "p1", "Nini", { to: "0031", toLabel: "Nidoqueen" }));

    openUse("Protéine");
    use = within(screen.getByRole("group", { name: "Utiliser Protéine" }));
    expect(use.getByText("+2 en Attaque (3 sur 10 déjà pris).")).toBeInTheDocument();

    openUse("Leurre Eau");
    use = within(screen.getByRole("group", { name: "Utiliser Leurre Eau" }));
    expect(use.queryByRole("combobox")).not.toBeInTheDocument();
    fireEvent.click(use.getByRole("button", { name: "Utiliser" }));
    await waitFor(() => expect(adapter.applyItem).toHaveBeenLastCalledWith("t1", "iris", "Leurre Eau", null, "", {}));
    expect(localStorage.getItem("pokemon-uneon:fishing-lure:u1")).toBe("Eau");
  });

  it("gives the Bracelet Téra the type of a badge, and does not tell what a game master alone does with it", async () => {
    const adapter = { ...fakeAdapter(), applyItem: vi.fn(async (): Promise<Character> => character()) };
    const { rerender } = render(<BagPanel adapter={adapter as unknown as GameAdapter} character={character({ items: [{ item: "Bracelet Téra", quantity: 1 }] })} own
      masterTable={null} contextTable="t1" tables={TABLES} onChanged={vi.fn()} />);
    openUse("Bracelet Téra");
    let use = within(screen.getByRole("group", { name: "Utiliser Bracelet Téra" }));
    expect(use.getByText("Permet de téracristalliser une fois par combat, dans un type choisi parmi ceux des badges d'arène obtenus.")).toBeInTheDocument();
    expect(use.queryByRole("combobox", { name: "Type Téra" })).not.toBeInTheDocument();
    expect(use.queryByRole("button", { name: "Choisir ce type" })).not.toBeInTheDocument();
    rerender(<BagPanel adapter={adapter as unknown as GameAdapter} character={character({ items: [{ item: "Bracelet Téra", quantity: 1 }], badges: ["Piment", "Fossile"] })} own
      masterTable={null} contextTable="t1" tables={TABLES} onChanged={vi.fn()} />);
    use = within(screen.getByRole("group", { name: "Utiliser Bracelet Téra" }));
    expect(use.getAllByRole("option").map((option) => option.textContent)).toEqual(["Eau", "Feu", "Plante", "Roche"]);
    fireEvent.change(use.getByRole("combobox", { name: "Type Téra" }), { target: { value: "Roche" } });
    fireEvent.click(use.getByRole("button", { name: "Choisir ce type" }));
    await waitFor(() => expect(adapter.applyItem).toHaveBeenCalledWith("t1", "iris", "Bracelet Téra", null, "", { type: "Roche" }));
  });

  it("changes the form of Motisma with the Cartouche, and tells that the Tente waits for its game", async () => {
    const adapter = { ...fakeAdapter(), applyItem: vi.fn(async (): Promise<Character> => character()) };
    const motisma = { id: "p1", formId: "U479", nickname: "Moto", slot: 1, sealed: false, moves: [] } as unknown as OwnedPokemon;
    const bulbi = { id: "p2", formId: "U1", nickname: "Bubu", slot: 2, sealed: false, moves: [] } as unknown as OwnedPokemon;
    const items = [{ item: "Cartouche de jeu vidéo", quantity: 1 }, { item: "Clé USB", quantity: 1 }, { item: "Tente", quantity: 1 }];
    render(<BagPanel adapter={adapter as unknown as GameAdapter} character={character({ items, pokemon: [motisma, bulbi] })} own masterTable={null} contextTable="t1"
      tables={TABLES} labelOf={(one) => one.nickname} onChanged={vi.fn()} />);
    openUse("Cartouche de jeu vidéo");
    let use = within(screen.getByRole("group", { name: "Utiliser Cartouche de jeu vidéo" }));
    // Motisma alone, and its other forms.
    expect(use.getByRole("combobox", { name: "Pokémon sur qui utiliser Cartouche de jeu vidéo" })).toHaveTextContent("Moto");
    expect(use.getByRole("combobox", { name: "Pokémon sur qui utiliser Cartouche de jeu vidéo" })).not.toHaveTextContent("Bubu");
    const forms = within(use.getByRole("combobox", { name: "Forme" })).getAllByRole("option").map((option) => option.textContent);
    expect(forms).toContain("Motisma Course");
    expect(forms).not.toContain("Motisma");
    fireEvent.change(use.getByRole("combobox", { name: "Forme" }), { target: { value: "U479F" } });
    fireEvent.click(use.getByRole("button", { name: "Changer de forme" }));
    await waitFor(() => expect(adapter.applyItem).toHaveBeenCalledWith("t1", "iris", "Cartouche de jeu vidéo", "p1", "Moto", { form: "U479F", formLabel: "Motisma Course" }));

    openUse("Clé USB");
    use = within(screen.getByRole("group", { name: "Utiliser Clé USB" }));
    expect(use.getByText("Aucun Pokémon de l'équipe ne change de forme avec Clé USB.")).toBeInTheDocument();

    // The Tente opens the game of camping and cooking (src/characters/CampingPanel.test.tsx), not « Utiliser ».
    openUse("Tente");
    expect(screen.getByLabelText("Camping d'Iris")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: /^Utiliser / })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Utiliser" })).not.toBeInTheDocument();
  });

  it("changes the first type of Silvallié robot with the Clé USB, any type but Acier and its own", async () => {
    const adapter = { ...fakeAdapter(), applyItem: vi.fn(async (): Promise<Character> => character()) };
    const robot = { id: "p1", formId: "U773R", nickname: "Robo", slot: 1, sealed: false, moves: [], mainType: "Feu" } as unknown as OwnedPokemon;
    render(<BagPanel adapter={adapter as unknown as GameAdapter} character={character({ items: [{ item: "Clé USB", quantity: 1 }], pokemon: [robot] })} own
      masterTable={null} contextTable="t1" tables={TABLES} labelOf={(one) => one.nickname} onChanged={vi.fn()} />);
    openUse("Clé USB");
    const use = within(screen.getByRole("group", { name: "Utiliser Clé USB" }));
    const types = await waitFor(() => within(use.getByRole("combobox", { name: "Type principal" })).getAllByRole("option").map((option) => option.textContent));
    expect(types).toHaveLength(16);
    expect(types).toContain("Psy");
    expect(types).not.toContain("Feu");
    expect(types).not.toContain("Acier");
    fireEvent.change(use.getByRole("combobox", { name: "Type principal" }), { target: { value: "Dragon" } });
    fireEvent.click(use.getByRole("button", { name: "Changer de type" }));
    await waitFor(() => expect(adapter.applyItem).toHaveBeenCalledWith("t1", "iris", "Clé USB", "p1", "Robo", { type: "Dragon" }));
  });

  it("gives and takes the Capstick from the form of the bag, as the box of the sheet", async () => {
    const given = character({ capstick: true, capstickUpgrades: 1 });
    const adapter = { ...fakeAdapter(), updateCharacter: vi.fn(async (_table: string, _id: string, changes: { capstick?: boolean }): Promise<Character> => (changes.capstick ? given : character())) };
    const onChanged = vi.fn();
    const { rerender } = render(<BagPanel adapter={adapter as unknown as GameAdapter} character={character()} own={false} masterTable="t1" contextTable="t1" tables={TABLES} onChanged={onChanged} />);
    const form = within(screen.getByRole("form", { name: "Remplir le sac" }));
    const type = (value: string) => fireEvent.change(form.getByRole("combobox", { name: "Objet" }), { target: { value } });
    // The triangles come before the field, away from those of the number (demand of 29/12/2026).
    const field = form.getByRole("combobox", { name: "Objet" });
    expect(form.getByRole("button", { name: "Proposition suivante" }).compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    type("Capstick");
    // Unique: no quantity.
    expect(form.queryByRole("spinbutton", { name: "Quantité" })).not.toBeInTheDocument();
    fireEvent.click(form.getByRole("button", { name: "Ajouter" }));
    await waitFor(() => expect(adapter.updateCharacter).toHaveBeenCalledWith("t1", "iris", { capstick: true }));
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(given));
    expect(adapter.addItem).not.toHaveBeenCalled();
    rerender(<BagPanel adapter={adapter as unknown as GameAdapter} character={given} own={false} masterTable="t1" contextTable="t1" tables={TABLES} onChanged={onChanged} />);
    type("Capstick");
    expect(form.getByRole("button", { name: "Ajouter" })).toBeDisabled();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    fireEvent.click(form.getByRole("button", { name: "Retirer" }));
    await waitFor(() => expect(adapter.updateCharacter).toHaveBeenLastCalledWith("t1", "iris", { capstick: false, capstickUpgrades: 0 }));
    expect(confirm).toHaveBeenCalled();
    confirm.mockRestore();
  });

  it("makes objects with the Atelier Pokéball, of the ingredients of the bag", async () => {
    const adapter = { ...fakeAdapter(), craftItem: vi.fn(async (): Promise<Character> => character()) };
    const items = [{ item: "Atelier Pokéball", quantity: 1 }, { item: "Baie Oran", quantity: 2 }, { item: "Leurre Feu", quantity: 1 }];
    render(<BagPanel adapter={adapter as unknown as GameAdapter} character={character({ items })} own masterTable={null} contextTable="t1" tables={TABLES} onChanged={vi.fn()} />);
    // A click on it opens the workshop at once, without a menu, and another closes it (demand of 31/12/2026).
    const opener = screen.getByRole("button", { name: "Atelier Pokéball" });
    expect(opener).not.toHaveAttribute("aria-haspopup");
    fireEvent.click(opener);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(opener).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(opener);
    expect(screen.queryByRole("group", { name: "Fabriquer avec l'Atelier Pokéball" })).toBeNull();
    fireEvent.click(opener);
    const workshop = within(screen.getByRole("group", { name: "Fabriquer avec l'Atelier Pokéball" }));
    // What the bag allows only, at first, in the order of the recipes: the Potion and the Soin Ball of a Baie Oran, the
    // Filet Ball of the lure.
    expect(workshop.getAllByRole("button", { name: /^Fabriquer/ }).map((button) => button.getAttribute("aria-label"))).toEqual([
      "Fabriquer Potion avec Baie Oran", "Fabriquer Soin Ball avec Baie Oran", "Fabriquer Filet Ball avec Leurre Feu",
    ]);
    fireEvent.click(workshop.getByRole("checkbox", { name: "Seulement ce que le sac permet" }));
    expect(workshop.getByRole("button", { name: "Fabriquer Hyper Potion avec 4 Super Potion" })).toBeDisabled();
    fireEvent.click(workshop.getByRole("button", { name: "Fabriquer Filet Ball avec Leurre Feu" }));
    await waitFor(() => expect(adapter.craftItem).toHaveBeenCalledWith("t1", "iris", "Filet Ball", 2));
  });

  it("shows the picture of an object with a click on its emoji, or says that it has none", async () => {
    const data = await loadItems();
    const ball = data.byName.get("poké ball")!;
    const items = [{ item: "Poké Ball", quantity: 1 }, { item: "Masques", quantity: 1 }, { item: "CT Lance-Soleil", quantity: 1 }, { item: "Objet perdu", quantity: 1 }];
    render(<BagPanel adapter={fakeAdapter() as unknown as GameAdapter} character={character({ items })} own={false} masterTable={null} contextTable={null} tables={TABLES} onChanged={vi.fn()} />);
    // An emoji for each object of the rules; an object of no list has none, so no picture.
    expect(screen.getAllByRole("button", { name: /^Voir l'illustration : / }).map((button) => button.getAttribute("aria-label"))).toEqual([
      "Voir l'illustration : Poké Ball", "Voir l'illustration : CT Lance-Soleil", "Voir l'illustration : Masques",
    ]);
    const emoji = screen.getByRole("button", { name: "Voir l'illustration : Poké Ball" });
    expect(emoji.textContent).toBe("🔴");
    fireEvent.click(emoji);
    const picture = screen.getByRole("dialog", { name: "Illustration de Poké Ball" });
    // The large image of the list of the objects, asked without telling the site it is shown on; the page it comes from.
    const image = within(picture).getByRole("img", { name: "Poké Ball" });
    expect(image).toHaveAttribute("src", ball.image);
    expect(image).toHaveAttribute("referrerpolicy", "no-referrer");
    expect(within(picture).getByRole("link", { name: "Poké Ball" })).toHaveAttribute("href", ball.imageSource);
    expect(picture.querySelector("figcaption")).toHaveTextContent(/^🔴 Poké Ball$/);
    // Escape closes it; the focus goes back to the emoji.
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(emoji).toHaveFocus();
    // An image that cannot be loaded: it says so. A click anywhere closes it.
    fireEvent.click(emoji);
    fireEvent.error(within(screen.getByRole("dialog", { name: "Illustration de Poké Ball" })).getByRole("img"));
    expect(screen.getByText("L'illustration de cet objet n'a pas pu être chargée.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("dialog", { name: "Illustration de Poké Ball" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    // No picture yet (the Masques, a CT): said soberly.
    for (const name of ["Masques", "CT Lance-Soleil"]) {
      fireEvent.click(screen.getByRole("button", { name: `Voir l'illustration : ${name}` }));
      const none = screen.getByRole("dialog", { name: `Illustration ${ofName(name)}` });
      expect(within(none).getByText("Pas encore d'illustration pour cet objet.")).toBeInTheDocument();
      expect(within(none).queryByRole("img")).not.toBeInTheDocument();
      fireEvent.click(none);
    }
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens the menu of an object under its name: the arrows move in it, Escape, Tab or a click out of it closes it", () => {
    const pokemon = { id: "p1", formId: "U1", nickname: "Bubu", slot: 1, sealed: false, heldItem: null } as OwnedPokemon;
    render(<BagPanel adapter={fakeAdapter() as unknown as GameAdapter} character={character({ pokemon: [pokemon] })} own masterTable={null} contextTable="t1" tables={TABLES}
      labelOf={(one) => one.nickname} onChanged={vi.fn()} />);
    const name = screen.getByRole("button", { name: "Baie Oran" });
    expect(name).toHaveAttribute("aria-haspopup", "menu");
    expect(name).toHaveAttribute("aria-expanded", "false");
    // Nothing is done with a Ball from the bag: its name is no button.
    expect(screen.queryByRole("button", { name: "Poké Ball" })).not.toBeInTheDocument();
    fireEvent.click(name);
    expect(name).toHaveAttribute("aria-expanded", "true");
    const menu = screen.getByRole("menu", { name: "Actions : Baie Oran" });
    const [use, give] = within(menu).getAllByRole("menuitem");
    // The focus on its first line; the arrows turn in it.
    expect(use).toHaveFocus();
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(give).toHaveFocus();
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(use).toHaveFocus();
    fireEvent.keyDown(menu, { key: "ArrowUp" });
    expect(give).toHaveFocus();
    fireEvent.keyDown(menu, { key: "Home" });
    expect(use).toHaveFocus();
    fireEvent.keyDown(menu, { key: "End" });
    expect(give).toHaveFocus();
    // Escape closes it, the focus back on the name.
    fireEvent.keyDown(give, { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(name).toHaveFocus();
    expect(name).toHaveAttribute("aria-expanded", "false");
    // A click out of it closes it; so does Tab; the menu of another object replaces it.
    fireEvent.click(name);
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    fireEvent.click(name);
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Tab" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    fireEvent.click(name);
    const other = screen.getByRole("button", { name: "Objet perdu" });
    fireEvent.mouseDown(other);
    fireEvent.click(other);
    expect(screen.getByRole("menu", { name: "Actions : Objet perdu" })).toBeInTheDocument();
    expect(screen.getAllByRole("menu")).toHaveLength(1);
    // The use chosen in the menu takes the focus, for the keyboard to go on in it.
    fireEvent.click(screen.getByRole("menuitem", { name: "Utiliser…" }));
    expect(screen.getByRole("group", { name: "Utiliser Objet perdu" }).parentElement).toHaveFocus();
  });

  it("makes a Pokémon of the team hold an object from the menu of its name, the one it held going back to the bag", async () => {
    const bubu = { id: "p1", formId: "U1", nickname: "Bubu", slot: 1, sealed: false, heldItem: null } as OwnedPokemon;
    const sala = { id: "p2", formId: "U4", nickname: "Sala", slot: 2, sealed: false, heldItem: "Restes" } as OwnedPokemon;
    const closed = { id: "p3", formId: "U7", nickname: "Cara", slot: 3, sealed: true, heldItem: null } as OwnedPokemon;
    const stored = { id: "p4", formId: "U10", nickname: "Chen", slot: null, sealed: false, heldItem: null } as OwnedPokemon;
    const items = [{ item: "Baie Oran", quantity: 2 }, { item: "Restes", quantity: 1 }];
    const adapter = {
      ...fakeAdapter(),
      holdItem: vi.fn(async (_table: string | null, id: string, item: string | null): Promise<OwnedPokemon> => ({ ...(id === "p1" ? bubu : sala), heldItem: item })),
    };
    const onChanged = vi.fn();
    const iris = character({ items, pokemon: [bubu, sala, closed, stored] });
    render(<BagPanel adapter={adapter as unknown as GameAdapter} character={iris} own masterTable={null} contextTable="t1" tables={TABLES} labelOf={(one) => one.nickname} onChanged={onChanged} />);
    // Several Pokémon in the team: they are listed after « Donner à un Pokémon… », neither the one of a closed Ball nor
    // the one of the PC. Sala holds the Restes already.
    fireEvent.click(screen.getByRole("button", { name: "Restes" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Donner à un Pokémon…" }));
    const lines = (item: string) => within(screen.getByRole("group", { name: `Donner ${item} à` })).getAllByRole("menuitem");
    expect(lines("Restes").map((line) => line.textContent)).toEqual(["Bubu", "Sala (tient Restes)"]);
    expect(lines("Restes")[1]).toBeDisabled();
    expect(lines("Restes")[0]).toHaveFocus();
    // « Retour » comes back to the first list.
    fireEvent.click(screen.getByRole("menuitem", { name: "‹ Retour" }));
    expect(screen.getByRole("menuitem", { name: "Donner à un Pokémon…" })).toHaveFocus();
    fireEvent.click(screen.getByRole("menuitem", { name: "Donner à un Pokémon…" }));
    fireEvent.click(lines("Restes")[0]);
    await waitFor(() => expect(adapter.holdItem).toHaveBeenCalledWith("t1", "p1", "Restes", "Bubu"));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith({
      ...iris, items: [{ item: "Baie Oran", quantity: 2 }], pokemon: [{ ...bubu, heldItem: "Restes" }, sala, closed, stored],
    }));
    // A berry to Sala: its Restes go back to the bag.
    fireEvent.click(screen.getByRole("button", { name: "Baie Oran" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Donner à un Pokémon…" }));
    expect(lines("Baie Oran")[1]).toHaveAttribute("title", "Restes, qu'il tient, retourne dans le sac.");
    fireEvent.click(lines("Baie Oran")[1]);
    await waitFor(() => expect(adapter.holdItem).toHaveBeenLastCalledWith("t1", "p2", "Baie Oran", "Sala"));
    await waitFor(() => expect(onChanged).toHaveBeenLastCalledWith({
      ...iris, items: [{ item: "Baie Oran", quantity: 1 }, { item: "Restes", quantity: 2 }], pokemon: [bubu, { ...sala, heldItem: "Baie Oran" }, closed, stored],
    }));
    // A refusal of the base is told.
    adapter.holdItem.mockRejectedValueOnce(new Error("Ce Pokémon est dans une Ball fermée."));
    fireEvent.click(screen.getByRole("button", { name: "Baie Oran" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Donner à un Pokémon…" }));
    fireEvent.click(lines("Baie Oran")[0]);
    expect(await screen.findByRole("alert")).toHaveTextContent("Ce Pokémon est dans une Ball fermée.");

    // A team of one Pokémon: it is named at once. A game master of the table does it too.
    cleanup();
    render(<BagPanel adapter={adapter as unknown as GameAdapter} character={character({ items, pokemon: [bubu, stored] })} own={false} masterTable="t2" contextTable="t1" tables={TABLES}
      labelOf={(one) => one.nickname} onChanged={onChanged} />);
    fireEvent.click(screen.getByRole("button", { name: "Restes" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Donner à Bubu" }));
    await waitFor(() => expect(adapter.holdItem).toHaveBeenLastCalledWith("t2", "p1", "Restes", "Bubu"));
  });

  it("tells no quantity of the rare objects and of the lures, unique: a game master takes one out with a cross", async () => {
    const adapter = { ...fakeAdapter(), updateCharacter: vi.fn(async (): Promise<Character> => character({ capstick: false })) };
    const onChanged = vi.fn();
    const items = [
      { item: "Poké Ball", quantity: 5 }, { item: "Leurre Eau", quantity: 1 }, { item: "Smartphone", quantity: 1 },
      // An object of no list in a unique pocket; an object kept in several copies before the migration 0015.
      { item: "Clé du phare", quantity: 1, category: "Objets rares" }, { item: "Tente", quantity: 3 },
    ];
    const iris = character({ items, capstick: true });
    const shown = [
      { category: "🔴 Balls", lines: ["🔴 Poké Ball×5"] },
      { category: "🎣 Leurres", lines: ["🎣 Leurre Eau"] },
      { category: "🗝️ Objets rares", lines: ["🌀 Capstick", "📱 Smartphone", expect.stringMatching(/^\S+ Tente$/u), "Clé du phare"] },
    ];
    const { rerender } = render(<BagPanel adapter={adapter as unknown as GameAdapter} character={iris} own masterTable={null} contextTable="t1" tables={TABLES} onChanged={onChanged} />);
    expect(groups()).toEqual(shown);
    // Its player has no cross.
    expect(screen.queryByRole("button", { name: /^Retirer du sac/ })).not.toBeInTheDocument();
    // A game master: the triangles for the Balls, a cross for each unique object, the Capstick too; the lines read the same.
    rerender(<BagPanel adapter={adapter as unknown as GameAdapter} character={iris} own={false} masterTable="t1" contextTable="t1" tables={TABLES} onChanged={onChanged} />);
    expect(groups().slice(1)).toEqual(shown.slice(1));
    expect(screen.getAllByRole("button", { name: /^Retirer du sac : / }).map((button) => button.getAttribute("aria-label"))).toEqual([
      "Retirer du sac : Leurre Eau", "Retirer du sac : Capstick", "Retirer du sac : Smartphone", "Retirer du sac : Tente", "Retirer du sac : Clé du phare",
    ]);
    expect(screen.getByRole("button", { name: "Ajouter un exemplaire : Poké Ball" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /exemplaire : (Leurre Eau|Capstick|Smartphone|Tente|Clé du phare)/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retirer du sac : Smartphone" }));
    await waitFor(() => expect(adapter.addItem).toHaveBeenCalledWith("t1", "iris", "Smartphone", -1));
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    // The copies of before the migration leave together.
    fireEvent.click(screen.getByRole("button", { name: "Retirer du sac : Tente" }));
    await waitFor(() => expect(adapter.addItem).toHaveBeenLastCalledWith("t1", "iris", "Tente", -3));
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(2));
    // The Capstick is no object of the bag: its cross unticks the box of the sheet.
    fireEvent.click(screen.getByRole("button", { name: "Retirer du sac : Capstick" }));
    await waitFor(() => expect(adapter.updateCharacter).toHaveBeenCalledWith("t1", "iris", { capstick: false, capstickUpgrades: 0 }));
    await waitFor(() => expect(onChanged).toHaveBeenLastCalledWith(character({ capstick: false })));
    // With improvements, a confirmation first.
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    rerender(<BagPanel adapter={adapter as unknown as GameAdapter} character={character({ items, capstick: true, capstickUpgrades: 2 })} own={false} masterTable="t1" contextTable="t1"
      tables={TABLES} onChanged={onChanged} />);
    fireEvent.click(screen.getByRole("button", { name: "Retirer du sac : Capstick" }));
    expect(confirm).toHaveBeenCalledWith("Retirer le Capstick d'Iris ? Ses améliorations seront perdues.");
    expect(adapter.updateCharacter).toHaveBeenCalledTimes(1);
    confirm.mockRestore();
  });

  it("asks no quantity for a unique object, to put it in the bag or to give it", async () => {
    const adapter = fakeAdapter();
    const onChanged = vi.fn();
    const iris = character({ items: [{ item: "Baie Oran", quantity: 2 }, { item: "Leurre Eau", quantity: 1 }] });
    const { unmount } = render(<BagPanel adapter={adapter as unknown as GameAdapter} character={iris} own={false} masterTable="t1" contextTable="t1" tables={TABLES} onChanged={onChanged} />);
    const filler = within(screen.getByRole("form", { name: "Remplir le sac" }));
    expect(filler.getByRole("spinbutton", { name: "Quantité" })).toBeInTheDocument();
    fireEvent.change(filler.getByRole("combobox", { name: "Objet" }), { target: { value: "Smartphone" } });
    expect(filler.queryByRole("spinbutton", { name: "Quantité" })).not.toBeInTheDocument();
    fireEvent.click(filler.getByRole("button", { name: "Ajouter" }));
    await waitFor(() => expect(adapter.addItem).toHaveBeenCalledWith("t1", "iris", "Smartphone", 1));
    await waitFor(() => expect(filler.getByRole("combobox", { name: "Objet" })).toHaveValue(""));
    // One the bag has already: no second one; it is taken out without a quantity.
    fireEvent.change(filler.getByRole("combobox", { name: "Objet" }), { target: { value: "Leurre Eau" } });
    expect(filler.getByRole("button", { name: "Ajouter" })).toBeDisabled();
    expect(filler.getByRole("button", { name: "Ajouter" })).toHaveAttribute("title", "Cet objet est unique : le sac en a déjà un.");
    fireEvent.click(filler.getByRole("button", { name: "Retirer" }));
    await waitFor(() => expect(adapter.addItem).toHaveBeenLastCalledWith("t1", "iris", "Leurre Eau", -1));
    await waitFor(() => expect(filler.getByRole("combobox", { name: "Objet" })).toHaveValue(""));
    // An object of no list put in a unique pocket: one only, whatever the quantity typed before.
    fireEvent.change(filler.getByRole("spinbutton", { name: "Quantité" }), { target: { value: "4" } });
    fireEvent.change(filler.getByRole("combobox", { name: "Objet" }), { target: { value: "Clé du phare" } });
    fireEvent.click(filler.getByRole("button", { name: "Ajouter" }));
    const dialog = within(screen.getByRole("dialog", { name: "Poche de « Clé du phare »" }));
    fireEvent.click(dialog.getByRole("radio", { name: "🗝️ Objets rares" }));
    fireEvent.click(dialog.getByRole("button", { name: "Ranger et ajouter" }));
    await waitFor(() => expect(adapter.addItem).toHaveBeenLastCalledWith("t1", "iris", "Clé du phare", 1));
    unmount();

    // Given by its player: no quantity either, in the list nor asked.
    render(<BagPanel adapter={adapter as unknown as GameAdapter} character={iris} own masterTable={null} contextTable="t1" tables={TABLES} onChanged={onChanged} />);
    fireEvent.click(screen.getByRole("button", { name: "🎁 Donner…" }));
    const gift = within(screen.getByRole("form", { name: "Donner un objet" }));
    await waitFor(() => expect(gift.getByRole("combobox", { name: "À" })).toBeEnabled());
    expect(within(gift.getByRole("combobox", { name: "Objet à donner" })).getAllByRole("option").map((option) => option.textContent)).toEqual(["🫐 Baie Oran (×2)", "🎣 Leurre Eau"]);
    expect(gift.getByRole("spinbutton", { name: "Quantité à donner" })).toBeInTheDocument();
    fireEvent.change(gift.getByRole("combobox", { name: "Objet à donner" }), { target: { value: "Leurre Eau" } });
    expect(gift.queryByRole("spinbutton", { name: "Quantité à donner" })).not.toBeInTheDocument();
    fireEvent.click(gift.getByRole("button", { name: "Donner" }));
    await waitFor(() => expect(adapter.giveItem).toHaveBeenCalledWith("t1", "iris", "Leurre Eau", 1, "zoe"));
  });

  it("opens the trade of the market from the top right of the bag, for a game master only", async () => {
    const adapter = {
      ...fakeAdapter(),
      marketBarter: vi.fn(async (_table: string, _character: string, _trader: string, item: string): Promise<BagItem[]> => [{ item, quantity: 1 }, { item: "Baie Nanab", quantity: 1 }]),
    };
    const onChanged = vi.fn();
    const iris = character({ items: [{ item: "Baie Nanab", quantity: 2 }] });
    const { rerender } = render(<BagPanel adapter={adapter as unknown as GameAdapter} character={iris} own masterTable={null} contextTable="t1" tables={TABLES} onChanged={onChanged} />);
    // Not for its player.
    expect(screen.queryByRole("button", { name: "🔁 Troc" })).not.toBeInTheDocument();
    rerender(<BagPanel adapter={adapter as unknown as GameAdapter} character={iris} own={false} masterTable="t1" contextTable="t1" tables={TABLES} onChanged={onChanged} />);
    // In the header of the frame, after its title: at its top right.
    const open = screen.getByRole("button", { name: "🔁 Troc" });
    expect(open.previousElementSibling).toBe(screen.getByRole("heading", { name: "🎒 Sac" }));
    expect(open).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(open);
    expect(open).toHaveAttribute("aria-expanded", "true");
    const form = within(screen.getByRole("form", { name: "Troc du marché" }));
    const offer = () => within(form.getByRole("combobox", { name: "Objet proposé" })).getAllByRole("option").map((option) => option.textContent);
    // Sapereau first, with what both offer; Excavarenne offers its own objects too.
    expect(form.getByRole("combobox", { name: "Marchand" })).toHaveValue("sapereau");
    expect(within(form.getByRole("combobox", { name: "Marchand" })).getAllByRole("option").map((option) => option.textContent)).toEqual(["Sapereau", "Excavarenne"]);
    expect(offer()).toEqual(["🫐 Baie Oran", "🍓 Baie Fraive", "🍒 Baie Ceriz", "🍄 Petit Champignon"]);
    fireEvent.change(form.getByRole("combobox", { name: "Marchand" }), { target: { value: "excavarenne" } });
    expect(offer()).toHaveLength(9);
    expect(form.getByRole("status")).toHaveTextContent("Iris a 2 Baies Nanab.");
    fireEvent.change(form.getByRole("combobox", { name: "Objet proposé" }), { target: { value: "Baie Sitrus" } });
    fireEvent.click(form.getByRole("button", { name: "Échanger une Baie Nanab" }));
    await waitFor(() => expect(adapter.marketBarter).toHaveBeenCalledWith("t1", "iris", "excavarenne", "Baie Sitrus"));
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith({ ...iris, items: [{ item: "Baie Sitrus", quantity: 1 }, { item: "Baie Nanab", quantity: 1 }] }));
    // What this Excavarenne gave is offered no more, until another one comes.
    await waitFor(() => expect(form.getByRole("status")).toHaveTextContent("Reçu : 🍐 Baie Sitrus."));
    expect(offer()).not.toContain("🍐 Baie Sitrus");
    expect(offer()).toHaveLength(8);
    expect(form.getByText(/Déjà donné par cet Excavarenne : Baie Sitrus\./)).toBeInTheDocument();
    fireEvent.click(form.getByRole("button", { name: "Autre Excavarenne" }));
    expect(offer()).toContain("🍐 Baie Sitrus");
    // A refusal of the base is told in the form; a base without the migration 0015 says so.
    adapter.marketBarter.mockRejectedValueOnce(new Error("Seul un meneur d'une table où joue ce personnage fait le troc du marché."));
    fireEvent.click(form.getByRole("button", { name: "Échanger une Baie Nanab" }));
    expect(await form.findByRole("alert")).toHaveTextContent("Seul un meneur d'une table où joue ce personnage fait le troc du marché.");
    adapter.marketBarter.mockRejectedValueOnce(new RpcError("Could not find the function", "PGRST202"));
    fireEvent.click(form.getByRole("button", { name: "Échanger une Baie Nanab" }));
    await waitFor(() => expect(form.getByRole("alert")).toHaveTextContent("Troc impossible : la base n'est pas encore à jour (migration 0015)."));
    // Without a Baie Nanab in the bag, no trade.
    rerender(<BagPanel adapter={adapter as unknown as GameAdapter} character={character({ items: [] })} own={false} masterTable="t1" contextTable="t1" tables={TABLES} onChanged={onChanged} />);
    expect(form.getByRole("button", { name: "Échanger une Baie Nanab" })).toBeDisabled();
    expect(form.getByRole("status")).toHaveTextContent("Il faut une Baie Nanab dans le sac pour ce troc.");
    fireEvent.click(form.getByRole("button", { name: "Fermer" }));
    expect(screen.queryByRole("form", { name: "Troc du marché" })).not.toBeInTheDocument();
    expect(open).toHaveAttribute("aria-expanded", "false");
  });

  it("gives the bag after a Pokémon holds an object, as the base does", () => {
    const bag = [{ item: "Baie Oran", quantity: 1 }, { item: "Potion", quantity: 2 }];
    expect(bagAfterHold(bag, "Baie Oran", null)).toEqual([{ item: "Potion", quantity: 2 }]);
    expect(bagAfterHold(bag, "Potion", "Restes")).toEqual([{ item: "Baie Oran", quantity: 1 }, { item: "Potion", quantity: 1 }, { item: "Restes", quantity: 1 }]);
    expect(bagAfterHold(bag, null, "Potion")).toEqual([{ item: "Baie Oran", quantity: 1 }, { item: "Potion", quantity: 3 }]);
    // The pocket of an object of no list stays on its line.
    expect(bagAfterHold([{ item: "Ruban doré", quantity: 2, category: "Objets tenus" }], "Ruban doré", null)).toEqual([{ item: "Ruban doré", quantity: 1, category: "Objets tenus" }]);
  });
});
