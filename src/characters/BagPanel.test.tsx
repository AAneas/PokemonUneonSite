import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { GameAdapter } from "../data/gameAdapter";
import { loadItems } from "../data/itemsData";
import { RpcError } from "../data/rpc";
import { emptySheet } from "../domain/character";
import type { BagItem, Character, Table, TableCharacter } from "../types";
import { BagPanel, bagAfterHold } from "./BagPanel";

// The bag of a character (migration 0011, questionnaire 79): its objects by category, a game master fills it, its
// player gives objects to another character of the table.

const TABLES: Table[] = [{ id: "t1", name: "Uneon" } as Table, { id: "t2", name: "Sinnoh" } as Table];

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
      .querySelectorAll(".bag-line > span:first-child")].map((label) => label.firstChild!.textContent!.replace(/^[^\p{L}]+ /u, ""));
    expect(named("🔴 Balls")).toEqual(["Poké Ball", "Super Ball", "Hyper Ball"]);
    expect(named("🥤 Soins")).toEqual(["Super Potion", "Lait Meumeu", "Hyper Potion", "Baie Fraive"]);
    expect(named("💰 Trésors")).toEqual(["Antique pièce", "Zèbre de bois"]);
    const line = (name: string) => screen.getByText(name, { exact: false, selector: ".bag-line > span" });
    // The Baie Fraive: the logos of poison and fire, and the emoji of the confusion.
    const cures = line("Baie Fraive").querySelector(".item-extra")!;
    expect(cures).toHaveAttribute("title", "Soigne : poison, brûlure, confusion");
    expect([...cures.querySelectorAll(".pokemon-type-icon")].map((icon) => icon.getAttribute("title"))).toEqual(["Poison", "Feu"]);
    expect(cures.textContent).toBe("💫");
    expect(line("Pierre Feu").querySelector(".item-extra")!.textContent).toBe(" Feu");
    expect(line("Fossile Dôme").querySelector(".item-extra")!.textContent).toBe("Kabuto");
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
    // The list of the rules, by category, without the Capstick: drawn under the field once it has the focus.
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
    expect(names()).not.toContain("Capstick");
    // The objects the game masters of this table named, after those of the list, with their pocket.
    await waitFor(() => expect(adapter.listTableItems).toHaveBeenCalledWith("t1"));
    await waitFor(() => expect(options().at(-1)).toBe("Carte routièreCartes"));
    // A stone tells its type, a fossil its Pokémon.
    expect(options().find((text) => text.includes("Pierre Feu"))).toMatch(/Pierre Feu Feu$/u);
    expect(options().find((text) => text.includes("Fossile Dôme"))).toMatch(/Fossile DômeKabuto$/u);
    // Every pocket at once: its emoji at the left, its pocket at the right.
    expect(options().find((text) => text.includes("Super Ball"))).toMatch(/^\S+Super BallBalls$/u);
    fireEvent.change(form.getByRole("combobox", { name: "Catégorie" }), { target: { value: "Balls" } });
    expect(names()).toContain("Super Ball");
    expect(names()).not.toContain("Baie Oran");
    // The cares and the berries: what they give back.
    fireEvent.change(form.getByRole("combobox", { name: "Catégorie" }), { target: { value: "Soins" } });
    expect(options()).toEqual(expect.arrayContaining([expect.stringMatching(/Potion20 PV$/), expect.stringMatching(/Baie Oran10 PV \+ 1d5$/)]));
    // The pocket of the CT: its own window (CtPicker.test.tsx); a move chosen there names the CT.
    fireEvent.change(form.getByRole("combobox", { name: "Catégorie" }), { target: { value: "CT" } });
    fireEvent.focus(form.getByRole("textbox", { name: "Objet" }));
    const picker = within(screen.getByRole("dialog", { name: "Choisir une CT" }));
    fireEvent.change(form.getByRole("textbox", { name: "Objet" }), { target: { value: "lance-flamme" } });
    fireEvent.click(picker.getByRole("option", { name: /^Lance-Flammes/ }));
    expect(form.getByRole("textbox", { name: "Objet" })).toHaveValue("CT Lance-Flammes");
    fireEvent.change(form.getByRole("textbox", { name: "Objet" }), { target: { value: "" } });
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

  it("gives the bag after a Pokémon holds an object, as the base does", () => {
    const bag = [{ item: "Baie Oran", quantity: 1 }, { item: "Potion", quantity: 2 }];
    expect(bagAfterHold(bag, "Baie Oran", null)).toEqual([{ item: "Potion", quantity: 2 }]);
    expect(bagAfterHold(bag, "Potion", "Restes")).toEqual([{ item: "Baie Oran", quantity: 1 }, { item: "Potion", quantity: 1 }, { item: "Restes", quantity: 1 }]);
    expect(bagAfterHold(bag, null, "Potion")).toEqual([{ item: "Baie Oran", quantity: 1 }, { item: "Potion", quantity: 3 }]);
  });
});
