import { cleanup, fireEvent, render, waitFor, within } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import CombatScreen from "../CombatScreen";
import { loadItems } from "../data/itemsData";
import { giveLocalPokemon, localAccounts, tableOf, type TestAccount } from "../data/localTesting";
import { resetOfficials } from "../data/pokemonData";
import type { Character, Table, TableMembership } from "../types";
import { SLOW, attacks, choiceOf, hold, openPlayer, refresh, seat, sendsIn, until, type View } from "./playersTesting";
import { ofName } from "../domain/words";

// The official duels of an arena on the screen of each challenger (migration 0018), in the browser (local mode): the game
// master leads several of them at once, each player chooses for their own.

describe("the duels of an arena on the screen of each challenger", () => {
  let accounts: Record<string, TestAccount>;
  let tableId: string;
  let characters: Record<string, Character>;
  let tables: Table[];
  let memberships: TableMembership[];
  const master = () => accounts.Meneuse.adapter;
  const sheet = async (name: string) => (await master().listTableCharacters(tableId)).find((one) => one.id === characters[name].id) as Character & { full: true };
  const kept = () => `uneon.duels.v1.${accounts.Meneuse.user.id}`;

  beforeAll(async () => {
    localStorage.clear();
    await loadItems();
    accounts = await localAccounts("Meneuse", "Joueur d'Iris", "Joueur de Noé");
    ({ tableId, characters, tables, memberships } = await tableOf(accounts, "Meneuse", {
      "Joueur d'Iris": { name: "Iris", pokemonId: "U1", nickname: "Bulbi" }, "Joueur de Noé": { name: "Noé", pokemonId: "U7", nickname: "Carapu" },
    }));
    giveLocalPokemon(characters.Iris.id, { formId: "U6", slot: 2, level: 100, moves: ["Lance-Flammes", "Griffe"] });
  });
  beforeEach(async () => {
    localStorage.removeItem(kept());
    for (const battle of await master().listBattles(tableId, {})) if (!battle.closed) await master().closeBattle(battle.id, battle.version);
    for (const name of ["Iris", "Noé"]) {
      for (const pokemon of (await sheet(name)).pokemon) await master().setPokemonHp(tableId, pokemon.id, null, "Soin");
      await master().updateCharacter(tableId, characters[name].id, { badges: [] });
    }
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
  afterAll(() => {
    localStorage.clear();
    sessionStorage.clear();
    resetOfficials();
  });

  const openMaster = () => {
    const page = render(<CombatScreen onBack={() => undefined} adapter={master()} user={accounts.Meneuse.user} tables={tables} memberships={memberships} />);
    const view = within(page.container);
    fireEvent.click(view.getByRole("tab", { name: "🏟️ Duels d'arène" }));
    return { ...page, view };
  };
  /** Both challenge the first champion, one Pokémon each. */
  const begin = async () => {
    const page = openMaster();
    const list = within(await page.view.findByRole("list", { name: "Challengers" }, SLOW));
    fireEvent.click(page.view.getByRole("radio", { name: "⚔️ Combat officiel" }));
    for (const name of ["Iris", "Noé"]) fireEvent.change(list.getByRole("spinbutton", { name: `Nombre de Pokémon ${ofName(name)}` }), { target: { value: name === "Iris" ? "2" : "1" } });
    fireEvent.click(page.view.getByRole("button", { name: "Lancer les 2 duels" }));
    await page.view.findByRole("tab", { name: "⚔️ Iris contre Solal" }, SLOW);
    return { ...page, iris: openPlayer(accounts["Joueur d'Iris"], tableId), noe: openPlayer(accounts["Joueur de Noé"], tableId) };
  };
  const panel = (view: View) => within(view.getByRole("tabpanel"));

  it("lets each challenger lead their own duel, and watch the other", async () => {
    const { view, iris, noe } = await begin();
    // Each one sees their own duel first; the other is one click away.
    await until(() => expect(iris.getByRole("heading", { name: "⚔️ Iris contre Solal" })).toBeInTheDocument());
    await until(() => expect(noe.getByRole("heading", { name: "⚔️ Noé contre Solal" })).toBeInTheDocument());
    expect(within(noe.getByRole("tablist", { name: "Combats de la table" })).getAllByRole("tab").map((tab) => [tab.textContent, tab.getAttribute("aria-selected")])).toEqual([
      ["⚔️ Noé contre Solal", "true"], ["⚔️ Iris contre Solal", "false"],
    ]);
    // Noé sends his Pokémon, though the page of the game master shows the duel of Iris.
    await sendsIn(noe, "Noé");
    fireEvent.click(noe.getByRole("tab", { name: "⚔️ Iris contre Solal" }));
    expect(noe.queryByRole("region", { name: /^Choix de/ })).toBeNull();
    // His turn comes while he watches: the tab of his duel says so.
    await until(() => expect(noe.getByRole("tab", { name: "⚔️ Noé contre Solal · à vous de choisir" })).toBeInTheDocument());
    expect(noe.getByRole("heading", { name: "⚔️ Iris contre Solal" })).toBeInTheDocument();
    fireEvent.click(noe.getByRole("tab", { name: /Noé contre Solal/ }));
    await until(() => expect(choiceOf(noe, "Noé").getByRole("button", { name: /^Charge/ })).toBeInTheDocument());

    await sendsIn(iris, "Iris", /Dracaufeu/);
    await until(() => expect(panel(view).getByRole("group", { name: "Capacité de Dracaufeu" })).toBeInTheDocument());
    // The Pokémon the champion still hides is told to nobody.
    await until(() => expect(iris.getByRole("article", { name: "Dracaufeu" })).toBeInTheDocument());
    const [foe] = within(document.querySelector<HTMLElement>(".player-field .combat-side-adversaires")!).getAllByRole("article").map((card) => card.getAttribute("aria-label")!);
    expect(iris.queryByRole("list", { name: "Autres Pokémon adverses" })).toBeNull();

    // She gives up nothing yet: her attack beats the first Pokémon of the champion.
    await attacks(iris, "Iris", /^Lance-Flammes/);
    await until(() => expect(seat(panel(view), "Iris")).toContain("📱 Lance-Flammes sur "));
    fireEvent.click(panel(view).getByRole("button", { name: "Jouer le tour" }));
    await panel(view).findByRole("group", { name: "Le champion choisit le Pokémon qui entre en combat" }, SLOW);
    await until(() => expect(choiceOf(iris, "Iris").getByText("Un autre Pokémon doit d'abord entrer en combat.")).toBeInTheDocument());
    fireEvent.click(within(panel(view).getByRole("group", { name: "Le champion choisit le Pokémon qui entre en combat" })).getAllByRole("button")[0]);
    // The second one is shown as it enters.
    await until(() => expect(within(iris.getByRole("list", { name: "Autres Pokémon adverses" })).getByRole("listitem")).toHaveTextContent(new RegExp(`^${foe} .*K\\.O\\.`)));
    await attacks(iris, "Iris", /^Lance-Flammes/);
    await until(() => expect(seat(panel(view), "Iris")).toContain("📱 Lance-Flammes sur "));
    fireEvent.click(panel(view).getByRole("button", { name: "Jouer le tour" }));
    expect(await panel(view).findByText("🏅 Badge Piment remis à Iris.", {}, SLOW)).toBeInTheDocument();
    expect((await sheet("Iris")).badges).toEqual(["Piment"]);
    // The end of her duel stays on her screen, though that of Noé goes on.
    await until(() => expect(iris.getByText(/Victoire/, { selector: ".combat-outcome" })).toBeInTheDocument());
    await refresh();
    expect(within(iris.getByRole("tablist", { name: "Combats de la table" })).getAllByRole("tab").map((tab) => [tab.textContent, tab.getAttribute("aria-selected")])).toEqual([
      ["⚔️ Noé contre Solal", "false"], ["🏁 Iris contre Solal", "true"],
    ]);
  }, 40_000);

  it("ends the duel of a challenger who gives up, once the game master accepts", async () => {
    const { view, iris } = await begin();
    await until(() => expect(choiceOf(iris, "Iris").getByRole("button", { name: "🏳️ Demander à abandonner" })).toBeEnabled());
    fireEvent.click(choiceOf(iris, "Iris").getByRole("button", { name: "🏳️ Demander à abandonner" }));
    await until(() => expect(seat(panel(view), "Iris")).toContain("🏳️ demande à abandonner"));
    fireEvent.click(panel(view).getByRole("button", { name: "Accepter (Iris)" }));
    expect(await view.findByRole("tab", { name: "🏳️ Iris contre Solal" }, SLOW)).toBeInTheDocument();
    expect(await panel(view).findByText(/Duel abandonné : pas de badge/, {}, SLOW)).toBeInTheDocument();
    await until(() => expect(iris.getByText("Le combat s'arrête sur un abandon.", { selector: ".combat-outcome" })).toBeInTheDocument());
  }, 40_000);

  it("tells a player whose choice comes too late, and lets them choose again", async () => {
    const { view, iris } = await begin();
    await sendsIn(iris, "Iris", /Bulbi/);
    await until(() => expect(choiceOf(iris, "Iris").getByRole("button", { name: /^Charge/ })).toBeInTheDocument());
    fireEvent.click(choiceOf(iris, "Iris").getByRole("button", { name: /^Charge/ }));
    // The game master did not wait; the page of Iris has not read it yet.
    fireEvent.click(panel(view).getByRole("button", { name: "Jouer le tour" }));
    await waitFor(async () => expect((await master().listBattles(tableId, {})).find((one) => one.characters.includes(characters.Iris.id))?.step).toMatch(/^2:/), SLOW);
    fireEvent.click(choiceOf(iris, "Iris").getByRole("button", { name: "Valider" }));
    expect(await iris.findByText("Le combat a continué pendant que vous choisissiez.", {}, SLOW)).toBeInTheDocument();
    await until(() => expect(iris.getByText("Tour 1")).toBeInTheDocument());
  }, 40_000);

  it("goes on with the duels from another device, one after the other, then stops them all", async () => {
    const { unmount, noe } = await begin();
    await sendsIn(noe, "Noé");
    await until(() => expect(choiceOf(noe, "Noé").getByRole("button", { name: /^Charge/ })).toBeInTheDocument());
    unmount();
    localStorage.removeItem(kept());
    const { view } = openMaster();
    await until(() => expect(within(view.getByRole("list", { name: "Combats déjà lancés" })).getAllByRole("listitem").map((line) => line.textContent)).toEqual([
      expect.stringContaining("Iris contre Solal"), expect.stringContaining("Noé contre Solal"),
    ]));
    fireEvent.click(within(view.getAllByRole("listitem").find((line) => line.textContent?.includes("Noé contre Solal"))!).getByRole("button", { name: "Reprendre" }));
    expect(await view.findByRole("tab", { name: "⚔️ Noé contre Solal" }, SLOW)).toHaveAttribute("aria-selected", "true");
    expect(panel(view).getByRole("region", { name: "Journal du combat" })).toHaveTextContent("Carapu entre en combat.");
    // The other one is still proposed over the first.
    fireEvent.click(within(view.getByRole("list", { name: "Combats déjà lancés" })).getByRole("button", { name: "Reprendre" }));
    expect(await view.findByRole("tab", { name: "⚔️ Iris contre Solal" }, SLOW)).toHaveAttribute("aria-selected", "true");
    expect(view.queryByRole("list", { name: "Combats déjà lancés" })).toBeNull();
    fireEvent.click(view.getByRole("tab", { name: "⚔️ Noé contre Solal" }));
    await attacks(noe, "Noé", /^Charge/);
    await until(() => expect(seat(panel(view), "Noé")).toContain("📱 Charge sur "));

    await hold(view.getByRole("button", { name: "Nouveaux duels" }));
    await view.findByRole("list", { name: "Challengers" }, SLOW);
    await waitFor(async () => expect((await master().listBattles(tableId, {})).filter((one) => !one.closed)).toEqual([]), SLOW);
    await until(() => expect(noe.queryByRole("heading", { name: /contre/ })).toBeNull());
    expect(view.queryByRole("list", { name: "Combats déjà lancés" })).toBeNull();
  }, 40_000);

  it("keeps a simulation on the page of the game master", async () => {
    const { view } = openMaster();
    await view.findByRole("list", { name: "Challengers" }, SLOW);
    fireEvent.click(view.getByRole("button", { name: "Lancer les 2 duels" }));
    expect(view.getByRole("tab", { name: "⚔️ Iris contre Solal" })).toBeInTheDocument();
    expect(view.queryByRole("list", { name: "Choix des joueurs" })).toBeNull();
    expect((await master().listBattles(tableId, {})).filter((one) => !one.closed)).toEqual([]);
  });
});
