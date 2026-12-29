import { cleanup, fireEvent, render, waitFor, within } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import CombatScreen from "../CombatScreen";
import { loadItems } from "../data/itemsData";
import { LocalAdapter } from "../data/localAdapter";
import { giveLocalPokemon, localAccounts, tableOf, type TestAccount } from "../data/localTesting";
import { resetOfficials } from "../data/pokemonData";
import { RpcError } from "../data/rpc";
import type { BattleState } from "../domain/combat/state";
import type { Character, Table, TableMembership } from "../types";
import { SLOW, attacks, choiceOf, hold, openPlayer, seat, sendsIn, until, type View } from "./playersTesting";

// The fight of a table on every screen at once (step 2 of the V0, migration 0018), in the browser (local mode): the page of
// the game master, who plays it, and that of each player, who chooses there what their character does.

describe("the fight of a table on the screen of each player", () => {
  let accounts: Record<string, TestAccount>;
  let tableId: string;
  let characters: Record<string, Character>;
  let tables: Table[];
  let memberships: TableMembership[];
  const master = () => accounts.Meneuse.adapter;
  const sheet = async (name: string) => (await master().listTableCharacters(tableId)).find((one) => one.id === characters[name].id) as Character & { full: true };

  beforeAll(async () => {
    localStorage.clear();
    await loadItems();
    accounts = await localAccounts("Meneuse", "Joueur d'Iris", "Joueur de Noé", "Joueuse de Zoé");
    ({ tableId, characters, tables, memberships } = await tableOf(accounts, "Meneuse", {
      "Joueur d'Iris": { name: "Iris", pokemonId: "U1", nickname: "Bulbi" }, "Joueur de Noé": { name: "Noé", pokemonId: "U7", nickname: "Carapu" }, "Joueuse de Zoé": { name: "Zoé", pokemonId: "U4" },
    }));
    giveLocalPokemon(characters.Iris.id, { formId: "U6", slot: 2, level: 20, moves: ["Lance-Flammes", "Griffe"] });
    await master().addItem(tableId, characters.Noé.id, "Potion", 2);
    await master().addItem(tableId, characters.Noé.id, "Poké Ball", 5);
    await master().updateCharacter(tableId, characters.Iris.id, { expertise: "confirme" });
  });
  beforeEach(async () => {
    localStorage.removeItem(`uneon.combat-table.v1.${accounts.Meneuse.user.id}`);
    for (const battle of await master().listBattles(tableId, {})) if (!battle.closed) await master().closeBattle(battle.id, battle.version);
    const current = await master().getTableEncounter(tableId);
    if (current?.state === "active") await master().encounterAction(current.id, "end");
    for (const name of ["Iris", "Noé"]) for (const pokemon of (await sheet(name)).pokemon) await master().setPokemonHp(tableId, pokemon.id, null, "Soin");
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
    fireEvent.click(view.getByRole("tab", { name: "⚔️ Combat de la table" }));
    return { ...page, view };
  };
  /** The encounter of the table: far above the Pokémon of the players, and asleep. */
  const meet = async () => {
    const drawn = await master().startEncounter(tableId, "V1", "herbes", "jour");
    return master().updateEncounter(drawn.id, { level: 60, status: "Sommeil" });
  };
  const launch = async (view: View) => {
    await view.findByRole("list", { name: "Personnages qui combattent" }, SLOW);
    fireEvent.click(view.getByRole("checkbox", { name: /Zoé/ }));
    const button = view.getByRole("button", { name: "Lancer le combat" });
    await waitFor(() => expect(button).toBeEnabled(), SLOW);
    fireEvent.click(button);
    await view.findByRole("region", { name: "Combat de la table" }, SLOW);
  };
  const wildName = (view: View) => view.getAllByRole("article").at(-1)!.getAttribute("aria-label")!;
  const play = async (view: View, turn: number) => {
    fireEvent.click(view.getByRole("button", { name: "Jouer le tour" }));
    await view.findByText(`Tour ${turn}`, {}, SLOW);
  };
  /** A fight with a Pokémon of Iris and one of Noé on the field, and their two screens. */
  const begin = async () => {
    const encounter = await meet();
    const page = openMaster();
    await launch(page.view);
    const [iris, noe] = ["Joueur d'Iris", "Joueur de Noé"].map((name) => openPlayer(accounts[name], tableId));
    await sendsIn(iris, "Iris", /Dracaufeu/);
    await sendsIn(noe, "Noé");
    await until(() => expect(page.view.getByRole("region", { name: "Actions du tour" })).toBeInTheDocument());
    return { ...page, iris, noe, encounter };
  };

  it("sends in the Pokémon of the players, plays the turn with their choices and shows each one what they may see", async () => {
    await meet();
    const { view } = openMaster();
    await launch(view);
    const [iris, noe, zoe] = ["Joueur d'Iris", "Joueur de Noé", "Joueuse de Zoé"].map((name) => openPlayer(accounts[name], tableId));
    await until(() => expect(seat(view, "Iris")).toContain("⏳ choisit le Pokémon à envoyer…"));
    // The first of the team is chosen by default.
    await until(() => expect(choiceOf(iris, "Iris").getByRole("radio", { name: /Bulbi/ })).toBeChecked());
    await sendsIn(iris, "Iris", /Dracaufeu/);
    // It enters by itself on the page of the game master; the others still wait for Noé.
    await until(() => expect(within(view.getByRole("article", { name: "Dracaufeu" })).queryByText(/En réserve/)).toBeNull());
    await until(() => expect(choiceOf(iris, "Iris").getByText("Un autre Pokémon doit d'abord entrer en combat.")).toBeInTheDocument());
    expect(seat(view, "Noé")).toContain("⏳ choisit le Pokémon à envoyer…");
    await sendsIn(noe, "Noé");
    await until(() => expect(view.getByRole("region", { name: "Actions du tour" })).toBeInTheDocument());

    // Zoé watches: both sides, no choice.
    await until(() => expect(zoe.getByRole("article", { name: "Dracaufeu" })).toBeInTheDocument());
    expect(zoe.queryByRole("region", { name: /^Choix de/ })).toBeNull();
    expect(zoe.getByText(/En pleine forme/, { selector: "article[aria-label=\"Dracaufeu\"] *" })).toBeInTheDocument();
    expect(zoe.queryByText(/\d+ \/ \d+/)).toBeNull();
    // Iris is « Confirmé »: the numbers of her own Pokémon, a bar for the others.
    const wild = wildName(view);
    expect(iris.getByRole("article", { name: "Dracaufeu" })).toHaveTextContent(/PV \d+ \/ \d+/);
    expect(iris.getByRole("article", { name: wild })).not.toHaveTextContent(/PV \d+/);
    expect(within(iris.getByRole("article", { name: wild })).getByRole("progressbar")).toHaveAttribute("max", "100");

    await attacks(iris, "Iris", /^Lance-Flammes/);
    await until(() => expect(seat(view, "Iris")).toMatch(/📱 Lance-Flammes sur /));
    expect(seat(view, "Noé")).toContain("⏳ choisit sur son écran…");
    expect(view.getByText("⏳ Sans attendre Noé : ce qui est affiché ici sera joué.")).toBeInTheDocument();
    // The others know that she chose, not what.
    await until(() => expect(within(noe.getByRole("list", { name: "Choix des joueurs" })).getByText(/✅ Iris a choisi/)).toBeInTheDocument());
    expect(noe.queryByText(/Lance-Flammes/)).toBeNull();

    // Noé hurts: a Potion with the move, which does not take the turn.
    fireEvent.change(within(view.getByRole("article", { name: "Carapu" })).getByLabelText("PV"), { target: { value: "5" } });
    await until(() => expect(choiceOf(noe, "Noé").getByRole("combobox", { name: "Objet" })).toBeInTheDocument());
    fireEvent.change(choiceOf(noe, "Noé").getByRole("combobox", { name: "Objet" }), { target: { value: "Potion" } });
    await attacks(noe, "Noé", /^Charge/);
    await until(() => expect(seat(view, "Noé")).toMatch(/📱 Charge sur .* · 🎒 Potion sur Carapu/));
    fireEvent.click(view.getByRole("button", { name: "Jouer le tour" }));
    await waitFor(() => expect(view.getByText("Tour 1")).toBeInTheDocument(), SLOW);
    const log = view.getByRole("region", { name: "Journal du combat" });
    expect(log).toHaveTextContent("Potion : Carapu récupère");
    expect(log).toHaveTextContent("Dracaufeu utilise Lance-Flammes");
    expect(log).toHaveTextContent("Carapu utilise Charge");
    await waitFor(async () => expect((await sheet("Noé")).items?.find((line) => line.item === "Potion")?.quantity).toBe(1), SLOW);

    // The turn on the screens of the players: in words for a « Débutant », and what they choose next.
    await until(() => expect(noe.getByRole("region", { name: "Journal du combat" })).toHaveTextContent("Dracaufeu utilise Lance-Flammes"));
    expect(noe.getByRole("region", { name: "Journal du combat" })).not.toHaveTextContent(/\d+ PV/);
    expect(noe.getByRole("region", { name: "Journal du combat" })).toHaveTextContent(/Carapu récupère des PV/);
  }, 40_000);

  it("lets a player ask to flee: the game master refuses, then accepts, and the others fight on", async () => {
    const { view, iris, noe } = await begin();
    await attacks(iris, "Iris", /^Griffe/);
    await until(() => expect(choiceOf(noe, "Noé").getByRole("button", { name: "🏳️ Demander à fuir" })).toBeEnabled());
    fireEvent.click(choiceOf(noe, "Noé").getByRole("button", { name: "🏳️ Demander à fuir" }));
    expect(await choiceOf(noe, "Noé").findByText("🏳️ Vous demandez à fuir : le meneur accepte ou refuse.", {}, SLOW)).toBeInTheDocument();
    // The turn waits for the answer of the game master.
    await until(() => expect(seat(view, "Noé")).toContain("🏳️ demande à fuir"));
    expect(view.getByRole("button", { name: "Jouer le tour" })).toBeDisabled();
    expect(view.getByText("🏳️ Répondez d'abord à la demande de Noé.")).toBeInTheDocument();
    fireEvent.click(view.getByRole("button", { name: "Refuser (Noé)" }));
    expect(view.getByRole("button", { name: "Jouer le tour" })).toBeEnabled();
    await until(() => expect(choiceOf(noe, "Noé").getByText("🏳️ Le meneur a refusé : choisissez autre chose pour ce tour.")).toBeInTheDocument());
    expect(choiceOf(noe, "Noé").getByRole("button", { name: "🏳️ Demander à fuir" })).toBeDisabled();
    await attacks(noe, "Noé", /^Charge/);
    await until(() => expect(seat(view, "Noé")).toContain("📱 Charge"));
    await play(view, 1);

    // The next turn, it is accepted: he leaves with the turn, before any move.
    await until(() => expect(choiceOf(noe, "Noé").getByRole("button", { name: "🏳️ Demander à fuir" })).toBeEnabled());
    fireEvent.click(choiceOf(noe, "Noé").getByRole("button", { name: "🏳️ Demander à fuir" }));
    await until(() => expect(view.getByRole("button", { name: "Accepter (Noé)" })).toBeInTheDocument());
    fireEvent.click(view.getByRole("button", { name: "Accepter (Noé)" }));
    expect(seat(view, "Noé")).toContain("🏳️ quitte le combat quand le tour se joue");
    await attacks(iris, "Iris", /^Griffe/);
    await until(() => expect(seat(view, "Iris")).toContain("📱 Griffe"));
    await play(view, 2);
    expect(view.getByRole("region", { name: "Journal du combat" })).toHaveTextContent("Carapu prend la fuite.");
    await until(() => expect(choiceOf(noe, "Noé").getByText("Vos Pokémon ont quitté le combat.")).toBeInTheDocument());
    await until(() => expect(choiceOf(iris, "Iris").getByRole("button", { name: /^Griffe/ })).toBeInTheDocument());
    expect(view.queryByText(/Fin du combat/)).toBeNull();

    // Nobody else stays: accepted, the flight ends the fight at once; the players read how it ended.
    fireEvent.click(choiceOf(iris, "Iris").getByRole("button", { name: "🏳️ Demander à fuir" }));
    await until(() => expect(view.getByRole("button", { name: "Accepter (Iris)" })).toBeInTheDocument());
    fireEvent.click(view.getByRole("button", { name: "Accepter (Iris)" }));
    await waitFor(async () => expect((await master().getTableEncounter(tableId))?.state).toBe("ended"), SLOW);
    await until(() => expect(iris.getByText(/fuite/i, { selector: ".combat-outcome" })).toBeInTheDocument());
    expect(iris.queryByRole("region", { name: "Choix de Iris" })).toBeNull();
  }, 40_000);

  it("lets the game master play in the place of a player, then follow their choice again", async () => {
    const { view, iris } = await begin();
    await attacks(iris, "Iris", /^Griffe/);
    await until(() => expect(seat(view, "Iris")).toContain("📱 Griffe sur "));
    const moves = within(view.getByRole("group", { name: "Capacité de Dracaufeu (Iris)" }));
    expect(moves.getByRole("button", { name: /^Griffe/ })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(moves.getByRole("button", { name: /^Lance-Flammes/ }));
    expect(seat(view, "Iris")).toMatch(/🎲 vous jouez à la place du joueur \(son choix : Griffe sur .*\)/);
    fireEvent.click(view.getByRole("button", { name: "Suivre son choix (Iris)" }));
    expect(moves.getByRole("button", { name: /^Griffe/ })).toHaveAttribute("aria-pressed", "true");
    // Again in her place, and in that of Noé, who has not chosen.
    fireEvent.click(moves.getByRole("button", { name: /^Lance-Flammes/ }));
    await play(view, 1);
    const log = view.getByRole("region", { name: "Journal du combat" });
    expect(log).toHaveTextContent("Dracaufeu utilise Lance-Flammes");
    expect(log).toHaveTextContent("Carapu utilise Charge");
    // What she had chosen is not played later: she chooses again, on the next turn.
    await until(() => expect(choiceOf(iris, "Iris").getByRole("button", { name: "Valider" })).toBeDisabled());
    expect(seat(view, "Iris")).toContain("⏳ choisit sur son écran…");
  }, 40_000);

  it("lets a player change their Pokémon and take their choice back before the turn", async () => {
    const { view, iris } = await begin();
    await until(() => expect(choiceOf(iris, "Iris").getByRole("combobox", { name: /Pokémon qui joue/ })).toBeEnabled());
    fireEvent.change(choiceOf(iris, "Iris").getByRole("combobox", { name: /Pokémon qui joue/ }), { target: { value: "j1" } });
    await attacks(iris, "Iris", /^Charge/);
    await until(() => expect(seat(view, "Iris")).toMatch(/📱 🔄 Bulbi à la place de Dracaufeu · Charge sur /));
    fireEvent.click(choiceOf(iris, "Iris").getByRole("button", { name: "Changer mon choix" }));
    await until(() => expect(seat(view, "Iris")).toContain("⏳ choisit sur son écran…"));
    // What was prepared is still there: only the target changes.
    expect(choiceOf(iris, "Iris").getByRole("group", { name: "Bulbi" })).toBeInTheDocument();
    fireEvent.click(choiceOf(iris, "Iris").getByRole("button", { name: "Valider" }));
    await until(() => expect(seat(view, "Iris")).toContain("Bulbi à la place de Dracaufeu"));
    await play(view, 1);
    const log = view.getByRole("region", { name: "Journal du combat" });
    expect(log).toHaveTextContent("Dracaufeu revient en réserve.");
    expect(log).toHaveTextContent("Bulbi utilise Charge");
  }, 40_000);

  it("throws the Ball of a player before the turn: failed, the others play with the wild Pokémon", async () => {
    const { view, iris, noe, encounter } = await begin();
    await master().updateEncounter(encounter.id, { bonus: -100 });
    await attacks(iris, "Iris", /^Griffe/);
    await accounts["Joueur de Noé"].adapter.throwBall(encounter.id, characters.Noé.id, "Poké Ball", []);
    await until(() => expect(choiceOf(noe, "Noé").getByText(/🎯 Votre Ball est prête : elle tient lieu de tour/)).toBeInTheDocument());
    await until(() => expect(seat(view, "Noé")).toContain("🎯 Ball prête : elle tient lieu de tour"));
    expect(view.getByRole("button", { name: "Jouer le tour" })).toBeDisabled();
    expect(view.getByText("🎯 Ball prête (Noé) : à lancer d'abord, ou jouez à sa place.")).toBeInTheDocument();
    await until(() => expect(within(iris.getByRole("list", { name: "Choix des joueurs" })).getByText(/🎯 Noé prépare une Ball/)).toBeInTheDocument());

    fireEvent.click(view.getByRole("button", { name: "Lancer la Ball prête" }));
    const after = within(await view.findByRole("region", { name: "Après la Ball ratée" }, SLOW));
    // Noé played his Ball; Iris plays in the same turn as the wild Pokémon.
    expect(after.getByRole("group", { name: "Capacité de Dracaufeu (Iris)" })).toBeInTheDocument();
    expect(after.queryByRole("group", { name: /Carapu/ })).toBeNull();
    await until(() => expect(choiceOf(noe, "Noé").getByText("Votre Ball est partie : votre tour est joué.")).toBeInTheDocument());
    await until(() => expect(seat(view, "Iris")).toContain("📱 Griffe"));
    fireEvent.click(after.getByRole("button", { name: "Il attaque" }));
    await view.findByText("Tour 1", {}, SLOW);
    const log = view.getByRole("region", { name: "Journal du combat" });
    expect(log).toHaveTextContent("Dracaufeu utilise Griffe");
    expect(log).not.toHaveTextContent("Carapu utilise");
    await until(() => expect(choiceOf(noe, "Noé").getByRole("button", { name: /^Charge/ })).toBeInTheDocument());
    await waitFor(async () => expect(await master().getTableEncounter(tableId)).toMatchObject({ awaiting: false, turns: 1 }), SLOW);
  }, 40_000);

  it("goes on with a fight from another device, and stops it for everybody", async () => {
    const { unmount, view, iris } = await begin();
    await attacks(iris, "Iris", /^Griffe/);
    await until(() => expect(seat(view, "Iris")).toContain("📱 Griffe"));
    await play(view, 1);
    await until(() => expect(iris.getByText("Tour 1")).toBeInTheDocument());
    unmount();
    // Another browser knows nothing of it.
    localStorage.removeItem(`uneon.combat-table.v1.${accounts.Meneuse.user.id}`);
    const again = openMaster().view;
    const elsewhere = within(await again.findByRole("list", { name: "Combats déjà lancés" }, SLOW));
    expect(elsewhere.getByRole("listitem")).toHaveTextContent("Iris et Noé contre la rencontre en cours");
    fireEvent.click(elsewhere.getByRole("button", { name: "Reprendre" }));
    await again.findByRole("region", { name: "Combat de la table" }, SLOW);
    expect(again.getByRole("region", { name: "Journal du combat" })).toHaveTextContent("Dracaufeu utilise Griffe");
    await attacks(iris, "Iris", /^Griffe/);
    await until(() => expect(seat(again, "Iris")).toContain("📱 Griffe"));
    await play(again, 2);
    await until(() => expect(iris.getByText("Tour 2")).toBeInTheDocument());

    // Left with a long click: it is over for the players too.
    await hold(again.getByRole("button", { name: "Nouveau combat" }));
    await again.findByRole("list", { name: "Personnages qui combattent" }, SLOW);
    await until(() => expect(iris.queryByRole("region", { name: /contre/ })).toBeNull());
    expect(again.queryByRole("list", { name: "Combats déjà lancés" })).toBeNull();
  }, 40_000);

  it("follows the fight that another screen went on with, and says so when it was stopped", async () => {
    const { view } = await begin();
    // Those that ended a few minutes ago are still told: the last one is the one going on.
    const last = async () => (await master().listBattles(tableId, {})).at(-1)!;
    const shared = await last();
    await waitFor(async () => expect((await last()).step).toBe("1:action"), SLOW);
    const loaded = await master().loadBattle(shared.id);
    const state = loaded.state as { fight: { battle: BattleState } };
    state.fight.battle.combatants.find((one) => one.name === "Dracaufeu")!.hp = 7;
    const { shown, orders } = await last();
    await master().saveBattle(shared.id, loaded.version, { step: loaded.step, state, shown: shown as never, orders: orders!, writer: "tablette" });
    await until(() => expect(view.getByText("🔄 Ce combat a continué sur un autre écran : le voici tel qu'il y est.")).toBeInTheDocument());
    expect(within(view.getByRole("article", { name: "Dracaufeu" })).getByText(/^PV 7 \//)).toBeInTheDocument();
    // What is played here from now on is saved from there.
    fireEvent.change(within(view.getByRole("article", { name: "Dracaufeu" })).getByLabelText("PV"), { target: { value: "9" } });
    await waitFor(async () => expect(((await master().loadBattle(shared.id)).state as typeof state).fight.battle.combatants.find((one) => one.name === "Dracaufeu")!.hp).toBe(9), SLOW);
    expect(view.queryByText(/a continué sur un autre écran/)).toBeNull();

    // The table goes back to its restore point: the players no longer follow this fight.
    await master().restoreTable((await master().listRestorePoints(tableId))[0].id);
    await until(() => expect(view.getByText(/Les joueurs ne suivent pas ce combat sur leur écran : ce combat a été arrêté/)).toBeInTheDocument());
  }, 40_000);

  it("plays the fight on this page alone while the base cannot share it, and refuses to start one it refuses", async () => {
    await meet();
    const refused = vi.spyOn(LocalAdapter.prototype, "startBattles").mockRejectedValue(new Error("Cette rencontre est terminée."));
    const { view } = openMaster();
    await view.findByRole("list", { name: "Personnages qui combattent" }, SLOW);
    fireEvent.click(view.getByRole("checkbox", { name: /Zoé/ }));
    await waitFor(() => expect(view.getByRole("button", { name: "Lancer le combat" })).toBeEnabled(), SLOW);
    fireEvent.click(view.getByRole("button", { name: "Lancer le combat" }));
    expect(await view.findByText("Cette rencontre est terminée.", {}, SLOW)).toBeInTheDocument();
    expect(view.queryByRole("region", { name: "Combat de la table" })).toBeNull();

    refused.mockRejectedValue(new RpcError("Could not find the function", "PGRST202"));
    fireEvent.click(view.getByRole("button", { name: "Lancer le combat" }));
    await view.findByRole("region", { name: "Combat de la table" }, SLOW);
    expect(view.getByText("📱 Les joueurs ne suivent pas ce combat sur leur écran : la base n'est pas encore à jour (migration 0018).")).toBeInTheDocument();
    expect(view.queryByRole("list", { name: "Choix des joueurs" })).toBeNull();
    fireEvent.click(within(view.getByRole("region", { name: "Pokémon qui entrent en combat" })).getByRole("button", { name: /Dracaufeu/ }));
    fireEvent.click(within(view.getByRole("region", { name: "Pokémon qui entrent en combat" })).getByRole("button", { name: /Carapu/ }));
    await play(view, 1);
  }, 40_000);
});
