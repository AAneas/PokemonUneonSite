import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useCallback, useEffect, useState } from "react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { loadItems } from "../data/itemsData";
import { localAccounts, tableOf, type TestAccount } from "../data/localTesting";
import { ZONES } from "../data/zoneNames";
import type { Character, Table, TableCharacter } from "../types";
import { ShopPanel } from "./ShopPanel";

// The shops on the page of the table (slice 5; decisions of 30/12/2026), on the local adapter: a basket validated at once, the
// question of a shop left with something in its basket, what is cancelled, the zone of the table, the workshop.

const SLOW = { timeout: 8000 };
const PLAYER = "Joueur d'Iris";
const MASTER = "Meneuse";

describe("the shops on the page of the table", () => {
  let accounts: Record<string, TestAccount>;
  let tableId: string;
  let iris: Character;

  beforeAll(async () => {
    localStorage.clear();
    await loadItems();
    accounts = await localAccounts(MASTER, PLAYER, "Joueur de Noé");
    const made = await tableOf(accounts, MASTER, { [PLAYER]: { name: "Iris", pokemonId: "U1" }, "Joueur de Noé": { name: "Noé", pokemonId: "U7" } });
    tableId = made.tableId;
    iris = made.characters.Iris;
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });
  afterAll(() => localStorage.clear());

  const master = () => accounts[MASTER].adapter;
  const sheet = async (id = iris.id) => (await master().listTableCharacters(tableId)).find((one): one is Character & { full: true; active: boolean } => one.id === id && one.full)!;
  const bag = async () => Object.fromEntries(((await sheet()).items ?? []).map((line) => [line.item, line.quantity]));

  /** The page of the table: it reads its characters again after each purchase, and the table once it moved. */
  function Page({ who, on, version }: { who: string; on?: Partial<Table>; version: number }) {
    const { adapter, user } = accounts[who];
    const [table, setTable] = useState<Table | null>(null);
    const [characters, setCharacters] = useState<TableCharacter[] | null>(null);
    const read = useCallback(async () => {
      setTable((await adapter.listTables(user.id)).tables[0]);
      setCharacters(await adapter.listTableCharacters(tableId));
    }, [adapter, user.id]);
    useEffect(() => { void read(); }, [read, version]);
    return table && (
      <ShopPanel adapter={adapter} table={{ ...table, ...on }} master={who === MASTER} userId={user.id} characters={characters} version={version} onMoved={read} onTraded={() => { void read(); }} />
    );
  }
  const open = async (who = PLAYER, on?: Partial<Table>) => {
    // The page of the game master, open elsewhere, tells it is there.
    await master().listTableEvents(0, null);
    const page = render(<Page who={who} on={on} version={0} />);
    await screen.findByRole("region", { name: /Magasins/ }, SLOW);
    let version = 0;
    return { news: () => page.rerender(<Page who={who} on={on} version={(version += 1)} />) };
  };
  const enter = async (name = "🏪 Marché") => {
    fireEvent.click(await screen.findByRole("button", { name }, SLOW));
    await screen.findByRole("region", { name: "Panier" }, SLOW);
    return shop();
  };
  const shop = () => within(screen.getByRole("dialog", { name: /Marché|Boutique|Musée/ }));
  const count = (item: string) => shop().getByRole("textbox", { name: `Quantité : ${item}` });
  const type = (item: string, value: string) => fireEvent.change(count(item), { target: { value } });
  const basket = () => within(shop().getByRole("region", { name: "Panier" }));
  const more = (item: string) => shop().getByRole("button", { name: `Un de plus : ${item}` });

  it("buys what is in the basket at once, for the character of the player", async () => {
    await open();
    expect(screen.getByRole("heading", { name: "🏪 Magasins 🌿 Bourg Saint Fines-Herbes" })).toBeInTheDocument();
    // A player takes their only character, and does not say where the table is.
    expect(screen.queryByRole("combobox")).toBeNull();
    await enter();
    const balance = () => document.querySelector(".shop-balance")!.textContent!.replace(/\s/g, " ");
    expect(balance()).toBe("Iris · ⭐ 2 000 PtdR");
    expect(basket().getByText("Le panier est vide.")).toBeInTheDocument();
    expect(basket().getByRole("button", { name: "Acheter" })).toBeDisabled();

    // Set with the buttons, or typed: only its digits are kept.
    fireEvent.click(more("Poké Ball"));
    fireEvent.click(more("Poké Ball"));
    fireEvent.click(shop().getByRole("button", { name: "Un de moins : Poké Ball" }));
    expect(count("Poké Ball")).toHaveValue("1");
    type("Poké Ball", "5a");
    expect(count("Poké Ball")).toHaveValue("5");
    type("Potion", "2");
    expect(basket().getAllByRole("listitem").map((line) => line.textContent!.replace(/\s/g, " "))).toEqual(["Poké Ball ×51 000 PtdR✕", "Potion ×2400 PtdR✕"]);
    fireEvent.click(basket().getByRole("button", { name: "Retirer du panier : Potion" }));
    expect(count("Potion")).toHaveValue("");
    expect(basket().getByText(/^Total/).textContent!.replace(/\s/g, " ")).toBe("Total : 1 000 PtdR. Solde après l'achat : 1 000 PtdR.");
    expect(shop().getByRole("tab", { name: "🛒 Acheter (1)" })).toHaveAttribute("aria-selected", "true");
    fireEvent.click(basket().getByRole("button", { name: /^Acheter pour 1\s000 PtdR$/ }));

    expect(await shop().findByText(/^Acheté : Poké Ball ×5, pour 1\s000 PtdR\.$/, {}, SLOW)).toHaveAttribute("role", "status");
    expect(balance()).toBe("Iris · ⭐ 1 000 PtdR");
    expect(count("Poké Ball")).toHaveValue("");
    expect(shop().getByText("×5 dans le sac")).toBeInTheDocument();
    expect(basket().getByText("Le panier est vide.")).toBeInTheDocument();
    expect(await sheet()).toMatchObject({ ptdr: 1000, items: [{ item: "Poké Ball", quantity: 5 }] });

    // What was bought here is cancelled at once, without a question.
    const done = within(shop().getByRole("region", { name: "Pendant cette visite" }));
    expect(done.getByRole("listitem").textContent!.replace(/\s/g, " ")).toBe("🛒 Achat : Poké Ball ×5−1 000 PtdRAnnuler");
    fireEvent.click(done.getByRole("button", { name: "Annuler l'achat de Poké Ball ×5" }));
    expect(await shop().findByText("Annulé : l'achat de Poké Ball ×5.", {}, SLOW)).toBeInTheDocument();
    expect(await sheet()).toMatchObject({ ptdr: 2000, items: [] });
    expect(done.getByText("annulé")).toBeInTheDocument();
    expect(done.queryByRole("button")).toBeNull();
  }, 20_000);

  it("finds an object by its pocket, its name or the type of a CT, and puts a unique one in the basket or not", async () => {
    await open();
    await enter();
    const rows = () => shop().getAllByRole("list").filter((list) => list.className === "shop-rows").flatMap((list) => within(list).getAllByRole("listitem"));
    expect(rows()).toHaveLength(89);
    const pockets = within(shop().getByRole("group", { name: "Poche" }));
    expect(pockets.getByRole("button", { name: "Tout" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(pockets.getByRole("button", { name: /Leurres/ }));
    expect(rows().every((row) => /Leurre/.test(row.textContent!))).toBe(true);
    const search = shop().getByRole("searchbox", { name: "Chercher un objet" });
    fireEvent.change(search, { target: { value: "electr" } });
    expect(rows().map((row) => row.querySelector("strong")!.textContent)).toEqual(["Leurre Électrique"]);
    fireEvent.click(pockets.getByRole("button", { name: "Tout" }));
    // With the CT of this type.
    expect(rows().length).toBeGreaterThan(1);
    expect(rows()[1]).toHaveTextContent(/CT/);
    fireEvent.change(search, { target: { value: "zzz" } });
    expect(shop().getByText("Aucun objet de ce nom.")).toBeInTheDocument();

    fireEvent.change(search, { target: { value: "leurre feu" } });
    expect(shop().queryByRole("textbox", { name: /Quantité/ })).toBeNull();
    fireEvent.click(shop().getByRole("button", { name: "Mettre dans le panier : Leurre Feu" }));
    fireEvent.click(shop().getByRole("button", { name: "Retirer du panier : Leurre Feu", description: "" }));
    expect(basket().getByText("Le panier est vide.")).toBeInTheDocument();
    fireEvent.click(shop().getByRole("button", { name: "Mettre dans le panier : Leurre Feu" }));
    fireEvent.click(basket().getByRole("button", { name: /^Acheter pour/ }));
    expect(await shop().findByText("déjà dans le sac", {}, SLOW)).toBeInTheDocument();
    // It does not go back: the shop buys no unique object.
    fireEvent.click(shop().getByRole("tab", { name: "💰 Vendre" }));
    expect(shop().getByText("Rien à vendre dans le sac.")).toBeInTheDocument();
    expect(shop().getByText("Les objets uniques et ceux qui n'ont pas de prix ne se revendent pas.")).toBeInTheDocument();
  }, 20_000);

  it("asks whether to buy when the character leaves with something in the basket", async () => {
    await open();
    await enter();
    const cross = () => shop().getByRole("button", { name: "Quitter le magasin" });
    const question = () => screen.queryByRole("alertdialog", { name: "Le panier n'est pas vide" });
    type("Potion", "2");
    fireEvent.click(cross());
    expect(question()).toHaveFocus();
    expect(question()).toHaveTextContent(/🛒 À acheter : Potion ×2, pour 400 PtdR\.Acheter avant de partir \? Sinon, le panier est vidé\./);
    // Back to the shop: with its button, or Escape, which leaves the basket as it is.
    fireEvent.click(within(question()!).getByRole("button", { name: "Rester dans le magasin" }));
    expect(question()).toBeNull();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(question()).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(question()).toBeNull();
    expect(count("Potion")).toHaveValue("2");

    // No: the basket is lost.
    fireEvent.click(cross());
    fireEvent.click(within(question()!).getByRole("button", { name: "Non" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull(), SLOW);
    expect(await bag()).toEqual({ "Leurre Feu": 1 });

    // Yes: both baskets, what is sold first.
    await master().addItem(tableId, iris.id, "Baie Oran", 2);
    await enter();
    type("Potion", "1");
    fireEvent.click(shop().getByRole("tab", { name: "💰 Vendre" }));
    type("Baie Oran", "9");
    expect(count("Baie Oran"), "no more than the bag holds").toHaveValue("2");
    const before = (await sheet()).ptdr;
    fireEvent.click(cross());
    expect(question()).toHaveTextContent(/Vendre et acheter avant de partir \?/);
    fireEvent.click(within(question()!).getByRole("button", { name: "Oui" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull(), SLOW);
    expect(await bag()).toEqual({ "Leurre Feu": 1, Potion: 1 });
    const [bought, sold] = (await master().tableShopping(tableId)).operations;
    expect([bought.kind, sold.kind]).toEqual(["purchase", "sale"]);
    expect((await sheet()).ptdr).toBe(before + sold.total - bought.total);

    // Nothing in the basket: it closes at once.
    await enter();
    fireEvent.click(cross());
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull(), SLOW);
  }, 30_000);

  it("lets look but not buy without a game master, nor once the table is elsewhere", async () => {
    const { news } = await open();
    await enter();
    type("Potion", "1");
    const presence = JSON.parse(localStorage.getItem("capture-styler.presence")!) as Record<string, string>;
    localStorage.setItem("capture-styler.presence", JSON.stringify({ ...presence, [accounts[MASTER].user.id]: new Date(Date.now() - 61 * 60_000).toISOString() }));
    news();
    expect(await shop().findByText(/^Aucun meneur de la table n'est connecté/, {}, SLOW)).toHaveAttribute("role", "status");
    expect(basket().getByRole("button", { name: /^Acheter pour/ })).toBeDisabled();
    expect(screen.getByText(/^Aucun meneur connecté/)).toBeInTheDocument();
    fireEvent.click(shop().getByRole("button", { name: "Quitter le magasin" }));
    const question = within(screen.getByRole("alertdialog"));
    expect(question.getByRole("button", { name: "Oui" })).toBeDisabled();
    fireEvent.click(question.getByRole("button", { name: "Rester dans le magasin" }));

    await master().setTableZone(tableId, "V2");
    news();
    expect(await shop().findByText(/^Iris n'est plus dans ce magasin/, {}, SLOW)).toHaveAttribute("role", "alert");
    expect(basket().getByRole("button", { name: /^Acheter pour/ })).toBeDisabled();
    fireEvent.click(shop().getByRole("button", { name: "Y retourner" }));
    expect(await shop().findByText("La table n'est plus dans cette zone.", {}, SLOW)).toHaveAttribute("role", "alert");
    // No question: nothing can be bought any more.
    fireEvent.click(shop().getByRole("button", { name: "Quitter le magasin" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull(), SLOW);
    expect(screen.getByRole("heading", { name: /Coin Plante-au-feu/ })).toBeInTheDocument();
  }, 20_000);

  it("tells why a purchase is refused, and keeps the basket", async () => {
    await open();
    // The table is at the Coin Plante-au-feu.
    await enter("🏪 Marché");
    const [first] = shop().getAllByRole("textbox", { name: /Quantité/ });
    const item = first.getAttribute("aria-label")!.replace("Quantité : ", "");
    type(item, "3");
    vi.spyOn(accounts[PLAYER].adapter, "tradeInShop").mockRejectedValueOnce(new Error("Les prix ont changé : rouvrez le magasin."));
    fireEvent.click(basket().getByRole("button", { name: /^Acheter pour/ }));
    expect(await shop().findByText("Les prix ont changé : rouvrez le magasin.", {}, SLOW)).toHaveAttribute("role", "alert");
    expect(count(item)).toHaveValue("3");
    fireEvent.click(basket().getByRole("button", { name: "Vider" }));
    expect(count(item)).toHaveValue("");
  }, 20_000);

  it("lets a game master take the table elsewhere, choose who shops, and cancel what was bought, after a question", async () => {
    await open(MASTER);
    const zone = screen.getByRole("combobox", { name: "Zone de la table" });
    expect(zone).toHaveValue("V2");
    expect(within(zone).getAllByRole("option")).toHaveLength(ZONES.length);
    expect(screen.queryByRole("button", { name: "Y aller" })).toBeNull();
    fireEvent.change(zone, { target: { value: "R1" } });
    fireEvent.click(screen.getByRole("button", { name: "Y aller" }));
    expect(await screen.findByText("Aucun magasin dans cette zone.", {}, SLOW)).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: /Plaine Conscience/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "🛠️ Recettes de l'atelier" })).toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox", { name: "Zone de la table" }), { target: { value: "V3" } });
    fireEvent.click(screen.getByRole("button", { name: "Y aller" }));

    // At the Regroupement Chantier: two merchants, and the museum pays more for a fossil.
    const who = await screen.findByRole("combobox", { name: "Personnage qui y va" }, SLOW);
    expect(await screen.findByRole("button", { name: "🏛️ Musée" }, SLOW)).toBeInTheDocument();
    expect(within(who).getAllByRole("option").map((option) => option.textContent).sort()).toEqual(["Iris", "Noé"]);
    fireEvent.change(who, { target: { value: iris.id } });
    await master().addItem(tableId, iris.id, "Nautile", 2);
    await enter("🏛️ Musée");
    fireEvent.click(shop().getByRole("tab", { name: /Vendre/ }));
    const fossil = shop().getByRole("textbox", { name: "Quantité : Nautile" }).closest("li")!;
    expect(fossil.querySelector(".shop-price")!.textContent!.replace(/\s/g, " ")).toBe("10 500 PtdR×1,5");
    fireEvent.click(shop().getByRole("button", { name: "Tout vendre : Nautile" }));
    expect(count("Nautile")).toHaveValue("2");
    fireEvent.click(basket().getByRole("button", { name: /^Vendre pour/ }));
    await shop().findByText(/^Vendu : Nautile ×2/, {}, SLOW);
    fireEvent.click(shop().getByRole("button", { name: "Quitter le magasin" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull(), SLOW);

    // The journal of the purchases of the table: who, where, how much.
    const journal = await waitFor(() => {
      const found = document.querySelector<HTMLElement>(".shop-journal")!;
      expect(found).toHaveTextContent(/Nautile ×2/);
      return within(found);
    }, SLOW);
    const [last] = journal.getAllByRole("listitem");
    expect(last.textContent!.replace(/\s/g, " ")).toMatch(/Iris 💰 Vente : Nautile ×2 \(Musée, Regroupement Chantier\)\+21 000 PtdRAnnuler$/);
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValue(true);
    const undo = within(last).getByRole("button", { name: "Annuler la vente de Nautile ×2" });
    fireEvent.click(undo);
    expect(confirm.mock.calls[0][0]!.replace(/\s+/g, " ")).toBe("Annuler la vente de Nautile ×2 ? Les objets reviennent dans le sac de Iris, qui rend 21 000 PtdR.");
    expect((await bag()).Nautile).toBeUndefined();
    fireEvent.click(undo);
    await waitFor(async () => expect((await bag()).Nautile).toBe(2), SLOW);
    await waitFor(() => expect(within(journal.getAllByRole("listitem")[0]).getByText("annulé")).toBeInTheDocument(), SLOW);
  }, 30_000);

  it("makes objects at the workshop of the zone, for the character chosen, and says what it refuses", async () => {
    await open();
    fireEvent.click(await screen.findByRole("button", { name: "🛠️ Atelier" }, SLOW));
    const workshop = within(await screen.findByRole("dialog", { name: "🛠️ Atelier du Regroupement Chantier" }, SLOW));
    expect(workshop.getByText("Hors combat, avec les ingrédients du sac. Le Miel demande l'Atelier Pokéball.")).toBeInTheDocument();
    const recipes = () => workshop.getAllByRole("listitem").map((one) => one.querySelector("strong")!.textContent!.replace(/^\P{L}+/u, ""));
    fireEvent.click(workshop.getByRole("checkbox"));
    expect(recipes()).not.toContain("Miel");
    expect(recipes()).toContain("Super Potion");
    expect(workshop.getByRole("button", { name: "Fabriquer Super Potion avec Potion + Baie Sitrus" })).toBeDisabled();
    fireEvent.click(workshop.getByRole("checkbox"));
    // The lure of the bag stands for « Leurre ».
    fireEvent.click(workshop.getByRole("button", { name: "Fabriquer Filet Ball avec Leurre Feu" }));
    expect(await workshop.findByText("Fabriqué : Filet Ball.", {}, SLOW)).toHaveAttribute("role", "status");
    expect(await bag()).toMatchObject({ "Filet Ball": 1 });
    expect(await bag()).not.toHaveProperty("Leurre Feu");
    fireEvent.click(workshop.getByRole("button", { name: "Fermer" }));
    expect(screen.queryByRole("dialog")).toBeNull();

    // Elsewhere, with the Atelier Pokéball of the bag: honey too.
    await master().setTableZone(tableId, "R1");
    await master().addItem(tableId, iris.id, "Atelier Pokéball", 1);
    await master().addItem(tableId, iris.id, "Baie Nanab", 1);
    cleanup();
    await open();
    fireEvent.click(await screen.findByRole("button", { name: "🛠️ Atelier Pokéball" }, SLOW));
    const portable = within(await screen.findByRole("dialog", { name: "🛠️ Atelier Pokéball" }, SLOW));
    vi.spyOn(accounts[PLAYER].adapter, "craftItem").mockRejectedValueOnce(new Error("Le serveur ne répond pas."));
    fireEvent.click(portable.getByRole("button", { name: "Fabriquer Miel avec Baie Nanab" }));
    expect(await portable.findByText("Le serveur ne répond pas.", {}, SLOW)).toHaveAttribute("role", "alert");
    fireEvent.click(portable.getByRole("button", { name: "Fabriquer Miel avec Baie Nanab" }));
    expect(await portable.findByText("Fabriqué : Miel.", {}, SLOW)).toBeInTheDocument();
  }, 20_000);

  it("reads the recipes where nothing can be made, with their prices", async () => {
    await master().addItem(tableId, iris.id, "Atelier Pokéball", -1);
    await open();
    fireEvent.click(await screen.findByRole("button", { name: "🛠️ Recettes de l'atelier" }, SLOW));
    const recipes = within(await screen.findByRole("dialog", { name: "🛠️ Recettes de l'atelier" }, SLOW));
    expect(recipes.getByText(/^Pour fabriquer, hors combat/)).toBeInTheDocument();
    const row = recipes.getAllByRole("row").find((one) => /Filet Ball/.test(one.querySelector("th")!.textContent!))!;
    expect(row.textContent!.replace(/\s/g, " ")).toMatch(/Filet Ball \(1 000 PtdR\).*Engrais \(200 PtdR\) ou un leurre, au choix$/);
    expect(recipes.queryByRole("button", { name: /^Fabriquer/ })).toBeNull();
  }, 20_000);

  it("waits for the migration 0021 on a base that has no zone yet: told to a game master only", async () => {
    await open(MASTER, { zone: undefined });
    expect(screen.getByText("Les magasins attendent la mise à jour de la base (migration 0021).")).toBeInTheDocument();
    cleanup();
    const page = render(<Page who={PLAYER} on={{ zone: undefined }} version={0} />);
    await waitFor(async () => expect((await accounts[PLAYER].adapter.listTables(accounts[PLAYER].user.id)).tables).toHaveLength(1));
    expect(page.container).toBeEmptyDOMElement();
  });
});
