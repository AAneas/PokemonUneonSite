import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import CombatScreen from "../CombatScreen";
import { loadItems } from "../data/itemsData";
import { LocalAdapter } from "../data/localAdapter";
import { localAccounts, tableOf, type TestAccount } from "../data/localTesting";
import { resetOfficials } from "../data/pokemonData";
import type { Character, ChosenEncounter, Encounter, FightLaunch, Table, TableMembership } from "../types";
import { hold, SLOW } from "./playersTesting";

// Several encounters in one fight of a table, and several fights at once (V0, step 8; migration 0030), in the browser (local mode): each wild
// Pokémon keeps its own Balls, its own end and its own object; each fight has its tab.

const WILD: Omit<ChosenEncounter, "characterId"> = { zone: "V1", place: "herbes", formId: "U19", level: 10, sex: "m", shiny: false, types: ["Normal"], restricted: false };

describe("the fights of a table against several wild Pokémon", () => {
  let accounts: Record<string, TestAccount>;
  let tableId: string;
  let characters: Record<string, Character>;
  let tables: Table[];
  let memberships: TableMembership[];
  const master = () => accounts.Meneuse.adapter;
  const saved = () => `uneon.combat-table.v1.${accounts.Meneuse.user.id}`;

  beforeAll(async () => {
    localStorage.clear();
    await loadItems();
    accounts = await localAccounts("Meneuse", "Joueur d'Iris", "Joueur de Noé");
    ({ tableId, characters, tables, memberships } = await tableOf(accounts, "Meneuse", {
      "Joueur d'Iris": { name: "Iris", pokemonId: "U1", nickname: "Bulbi" }, "Joueur de Noé": { name: "Noé", pokemonId: "U7", nickname: "Carapu" },
    }));
    for (const { id } of Object.values(characters)) await master().addItem(tableId, id, "Poké Ball", 9);
  });
  beforeEach(async () => {
    localStorage.removeItem(saved());
    for (const battle of await master().listBattles(tableId, {})) if (!battle.closed) await master().closeBattle(battle.id, battle.version);
    for (const one of await master().listEncounters(tableId)) if (one.state === "active") await master().encounterAction(one.id, "flee");
    for (const character of await master().listTableCharacters(tableId)) {
      if (character.full) for (const pokemon of character.pokemon) await master().setPokemonHp(tableId, pokemon.id, null, "Soin");
    }
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
  afterAll(() => {
    localStorage.clear();
    sessionStorage.clear();
    resetOfficials();
  });

  /** Iris met a Rattata unless told otherwise (one that is caught joins a team, which numbers the names), and Noé a Roucool. */
  const meet = async (formId = WILD.formId, types = WILD.types): Promise<[Encounter, Encounter]> => [
    await master().startChosenEncounter(tableId, { ...WILD, formId, types, characterId: characters.Iris.id }),
    await master().startChosenEncounter(tableId, { ...WILD, formId: "U16", types: ["Normal", "Vol"], characterId: characters.Noé.id }),
  ];
  const now = async ({ id }: Encounter) => (await master().listEncounters(tableId)).find((one) => one.id === id)!;
  const open = (launch?: Omit<FightLaunch, "tableId">, adapter = master()) => {
    render(<CombatScreen onBack={() => undefined} adapter={adapter} user={accounts.Meneuse.user} tables={tables} memberships={memberships} launch={launch && { tableId, ...launch }} />);
    if (!launch) fireEvent.click(screen.getByRole("tab", { name: "⚔️ Combat de la table" }));
  };
  /** The fight on the screen: the others stay on the page, hidden. */
  const view = async () => within(await screen.findByRole("region", { name: "Combat de la table" }, SLOW));
  const sendIn = async (...names: string[]) => {
    for (const name of names) fireEvent.click(within((await view()).getByRole("region", { name: "Pokémon qui entrent en combat" })).getByRole("button", { name: new RegExp(name) }));
  };
  const tabs = () => within(screen.getByRole("tablist", { name: "Combats de la table" })).getAllByRole("tab");
  const names = () => tabs().map((tab) => tab.textContent);
  /** What the players do elsewhere is read at once. */
  const refresh = () => act(async () => { document.dispatchEvent(new Event("visibilitychange")); await new Promise((done) => { setTimeout(done, 30); }); });
  const throwAt = async (name: string) => {
    const button = await waitFor(async () => {
      await refresh();
      const found = (await view()).getByRole("button", { name: `Lancer la Ball prête sur ${name}` });
      expect(found).toBeEnabled();
      return found;
    }, SLOW);
    fireEvent.click(button);
  };
  const adjustHp = async (name: string, hp: number) => fireEvent.change(within((await view()).getByRole("article", { name })).getByLabelText("PV"), { target: { value: String(hp) } });
  const play = async (turn: number) => {
    const shown = await view();
    fireEvent.click(shown.getByRole("button", { name: "Jouer le tour" }));
    await shown.findByText(`Tour ${turn}`, {}, SLOW);
  };
  const ready = ({ id }: Encounter, name: "Iris" | "Noé") => master().throwBall(id, characters[name].id, "Poké Ball", ["Charge"]);

  it("brings together the Pokémon of two encounters: two failed Balls in a turn, one flees, the other is caught", async () => {
    const [piafabec, roucool] = await meet("U21", ["Normal", "Vol"]);
    for (const one of [piafabec, roucool]) await master().updateEncounter(one.id, { bonus: -100 });
    open({ characters: [characters.Iris.id, characters.Noé.id], encounters: [piafabec.id, roucool.id] });
    await sendIn("Bulbi", "Carapu");
    expect(names()).toEqual(["⚔️ Iris et Noé contre Piafabec et Roucool", "➕ Autre combat"]);
    const [shared] = await master().listBattles(tableId, {});
    expect(shared).toMatchObject({ encounterIds: [piafabec.id, roucool.id], characters: [characters.Iris.id, characters.Noé.id] });

    // Each Ball at its own Pokémon; the turn waits for both.
    await ready(roucool, "Iris");
    await ready(piafabec, "Noé");
    await throwAt("Piafabec");
    const after = within(await (await view()).findByRole("region", { name: "Après la Ball ratée" }, SLOW));
    expect(after.getByRole("button", { name: "Il attaque" })).toBeDisabled();
    expect(after.getByText("🎯 Ball prête (Iris) : à lancer d'abord, ou jouez à sa place.")).toBeInTheDocument();
    await throwAt("Roucool");
    await waitFor(() => expect(after.getByRole("button", { name: "Il attaque" })).toBeEnabled(), SLOW);
    // One answer after the other, which may be taken back until the turn is played.
    fireEvent.click(after.getByRole("button", { name: "Il attaque" }));
    fireEvent.click(await after.findByRole("button", { name: "Changer ce que fait Piafabec" }));
    fireEvent.click(after.getByRole("button", { name: "Il attaque" }));
    expect(after.getByText(/^Piafabec attaque quand le tour se joue\./)).toBeInTheDocument();
    fireEvent.click(after.getByRole("button", { name: "Il s'enfuit" }));
    const shown = await view();
    await shown.findByText("Tour 1", {}, SLOW);
    const log = shown.getByRole("region", { name: "Journal du combat" });
    expect(log).toHaveTextContent("Roucool prend la fuite");
    expect(log).toHaveTextContent(/Piafabec utilise/);
    expect(log).not.toHaveTextContent(/(Bulbi|Carapu) utilise/);
    // That of Noé ends at once; that of Iris goes on with the fight.
    await waitFor(async () => expect((await now(roucool)).state).toBe("fled"), SLOW);
    await waitFor(async () => expect(await now(piafabec)).toMatchObject({ state: "active", awaiting: false, turns: 1 }), SLOW);

    await master().updateEncounter(piafabec.id, { wantsToJoin: true });
    await ready(piafabec, "Noé");
    await waitFor(async () => { await refresh(); expect((await view()).getByRole("button", { name: "Lancer la Ball prête" })).toBeEnabled(); }, SLOW);
    fireEvent.click((await view()).getByRole("button", { name: "Lancer la Ball prête" }));
    const end = within(await screen.findByRole("status", { name: "Fin du combat" }, SLOW));
    expect(await now(piafabec)).toMatchObject({ state: "captured", capturedByName: "Noé" });
    // Who met it gets what it leaves; the one that fled leaves nothing, and nobody was beaten.
    await waitFor(() => expect(within(end.getByRole("group", { name: "Objet laissé par Piafabec" })).getByText(/ à Iris\.$/)).toBeInTheDocument(), SLOW);
    expect(end.queryByRole("group", { name: /Roucool/ })).toBeNull();
    expect(end.queryByText(/PtdR/)).toBeNull();
    expect(names()).toEqual(["⚔️ Iris et Noé contre Piafabec et Roucool (fini)", "➕ Autre combat"]);
    fireEvent.click((await view()).getByRole("button", { name: "Fermer ce combat" }));
    await screen.findByRole("region", { name: "Préparer le combat de la table" }, SLOW);
    expect(localStorage.getItem(saved())).toBeNull();
  }, 40_000);

  it("lets one of them flee with the turn, and gives the PtdR of the one beaten", async () => {
    const [rattata, roucool] = await meet();
    open({ characters: [characters.Iris.id, characters.Noé.id], encounters: [rattata.id, roucool.id] });
    await sendIn("Bulbi", "Carapu");
    const shown = await view();
    fireEvent.click(shown.getByRole("button", { name: "Roucool s'enfuit ce tour" }));
    expect(shown.getByText("💨 S'enfuit quand le tour se joue.")).toBeInTheDocument();
    fireEvent.click(shown.getByRole("button", { name: "Roucool reste" }));
    fireEvent.click(shown.getByRole("button", { name: "Roucool s'enfuit ce tour" }));
    await play(1);
    await waitFor(async () => expect((await now(roucool)).state).toBe("fled"), SLOW);
    // Alone now: nothing is asked of it apart.
    expect(shown.queryByRole("button", { name: /s'enfuit ce tour$/ })).toBeNull();
    await adjustHp("Rattata", 0);
    fireEvent.click(shown.getByRole("button", { name: "Jouer le tour" }));
    const end = within(await screen.findByRole("status", { name: "Fin du combat" }, SLOW));
    await waitFor(async () => expect(await now(rattata)).toMatchObject({ state: "ended", hp: 0, loot: { characterName: "Iris" } }), SLOW);
    const given = async (name: "Iris" | "Noé") => (await master().listPtdr(characters[name].id, null)).filter((line) => line.reason === "battle" && line.amount > 0).length;
    expect(await Promise.all([given("Iris"), given("Noé")])).toEqual([0, 0]);
    fireEvent.click(await waitFor(() => {
      const button = end.getByRole("button", { name: "Donner les PtdR à chacun" });
      expect(button).toBeEnabled();
      return button;
    }, SLOW));
    await waitFor(() => expect(end.getAllByText(/PtdR donnés/)).toHaveLength(2), SLOW);
    expect(await Promise.all([given("Iris"), given("Noé")])).toEqual([1, 1]);
  }, 40_000);

  it("leads two fights at once, each in its tab, with each character in one of them only", async () => {
    const [rattata, roucool] = await meet();
    open({ characters: [characters.Iris.id], encounters: [rattata.id] });
    await sendIn("Bulbi");
    fireEvent.click(screen.getByRole("tab", { name: "➕ Autre combat" }));
    const team = within(await screen.findByRole("list", { name: "Personnages qui combattent" }, SLOW));
    expect(team.getByRole("checkbox", { name: /^Iris · ⚔️ en combat · / })).toBeDisabled();
    expect(team.getByRole("checkbox", { name: /^Noé · \d+ Pokémon/ })).toBeChecked();
    // Hers is fought already: his is the only one left.
    expect(await screen.findByText(/^❗ Roucool, niveau 10 .* rencontré par Noé$/, {}, SLOW)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Lancer le combat" }));
    await waitFor(() => expect(names()).toEqual(["⚔️ Iris contre Rattata", "⚔️ Noé contre Roucool", "➕ Autre combat"]), SLOW);
    expect(tabs()[1]).toHaveAttribute("aria-selected", "true");
    await sendIn("Carapu");
    expect((await master().listBattles(tableId, {})).filter((one) => !one.ended).map((one) => one.encounterIds)).toEqual([[rattata.id], [roucool.id]]);
    await play(1);
    expect((await now(roucool)).turns).toBe(1);

    // A Ball ready in the other one: its tab says so.
    await ready(rattata, "Iris");
    await waitFor(async () => { await refresh(); expect(within(tabs()[0]).getByRole("img", { name: "à voir" })).toBeInTheDocument(); }, SLOW);
    expect(within(tabs()[1]).queryByRole("img")).toBeNull();
    fireEvent.click(tabs()[0]);
    expect(within(tabs()[0]).queryByRole("img")).toBeNull();
    expect((await view()).getByRole("button", { name: "Lancer la Ball prête" })).toBeEnabled();
    expect((await view()).queryByRole("article", { name: "Carapu" })).toBeNull();

    // Both are there again when the page is opened again; one is stopped, the other goes on.
    cleanup();
    open();
    await view();
    expect(names()).toEqual(["⚔️ Iris contre Rattata 🔔", "⚔️ Noé contre Roucool", "➕ Autre combat"].map((name) => (name.startsWith("⚔️ Iris") ? name.replace(" 🔔", "") : name)));
    await hold((await view()).getByRole("button", { name: "Arrêter ce combat" }));
    await waitFor(() => expect(names()).toEqual(["⚔️ Noé contre Roucool", "➕ Autre combat"]), SLOW);
    await waitFor(async () => expect((await master().listBattles(tableId, {})).filter((one) => !one.ended && !one.closed)).toHaveLength(1), SLOW);
    expect((await view()).getByText("Tour 1")).toBeInTheDocument();
    // Free again, Iris may fight another one, or the same.
    fireEvent.click(screen.getByRole("tab", { name: "➕ Autre combat" }));
    expect(await screen.findByRole("checkbox", { name: /^Iris · \d+ Pokémon/ }, SLOW)).toBeChecked();
    expect(await screen.findByText(/^❗ Rattata, niveau 10/, {}, SLOW)).toBeInTheDocument();
  }, 40_000);

  it("lets nobody change the Pokémon met that is being fought", async () => {
    const [rattata, roucool] = await meet();
    // Noé fights the one Iris met.
    open({ characters: [characters.Noé.id], encounters: [rattata.id] });
    await sendIn("Carapu");
    fireEvent.click(screen.getByRole("tab", { name: "➕ Autre combat" }));
    expect(await screen.findByText(/^❗ Roucool, niveau 10/, {}, SLOW)).toBeInTheDocument();
    expect(await screen.findByRole("checkbox", { name: /^Iris · \d+ Pokémon/ }, SLOW)).toBeChecked();
    // Neither of them: he fights, and hers is fought.
    expect(screen.queryByRole("button", { name: "❗ Choisir un autre Pokémon" })).toBeNull();
    expect(screen.queryByRole("form", { name: "Choisir le Pokémon rencontré" })).toBeNull();
    expect((await now(rattata)).state).toBe("active");
    // Against the other one, or a trainer: she is free.
    fireEvent.click(screen.getByRole("button", { name: "Lancer le combat" }));
    await waitFor(() => expect(names()).toEqual(["⚔️ Noé contre Rattata", "⚔️ Iris contre Roucool", "➕ Autre combat"]), SLOW);
    expect((await now(roucool)).state).toBe("active");
  }, 40_000);

  it("prepares a fight against those ticked, and a try that stops nothing", async () => {
    const [rattata] = await meet();
    open();
    const list = within(await screen.findByRole("list", { name: "Pokémon sauvages du combat" }, SLOW));
    expect(list.getAllByRole("checkbox").map((box) => (box as HTMLInputElement).checked)).toEqual([true, false]);
    fireEvent.click(list.getByRole("checkbox", { name: /Rattata/ }));
    expect(screen.getByText("Choisissez le Pokémon rencontré.")).toBeInTheDocument();
    for (const name of [/Rattata/, /Roucool/]) fireEvent.click(list.getByRole("checkbox", { name }));
    // Each of them has met its own: nobody is to be said.
    expect(screen.queryByRole("combobox", { name: /Personnage qui rencontre/ })).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "Reporter sur les fiches" }));
    fireEvent.click(screen.getByRole("button", { name: "Lancer le combat" }));
    await sendIn("Bulbi", "Carapu");
    expect(names()).toEqual(["🧪 Iris et Noé contre Rattata et Roucool", "➕ Autre combat"]);
    expect((await master().listBattles(tableId, {})).filter((one) => !one.ended)).toEqual([]);
    await adjustHp("Rattata", 1);
    await act(async () => { await new Promise((done) => { setTimeout(done, 50); }); });
    expect((await now(rattata)).hp ?? null).toBeNull();
    // The same ones may fight for good meanwhile.
    fireEvent.click(screen.getByRole("tab", { name: "➕ Autre combat" }));
    expect(await screen.findByRole("checkbox", { name: /^Iris · \d+ Pokémon/ }, SLOW)).toBeEnabled();
    await hold(within(screen.getAllByRole("region", { name: "Combat de la table", hidden: true })[0]).getByRole("button", { name: "Quitter cet essai", hidden: true }));
    await waitFor(() => expect(screen.queryByRole("tablist", { name: "Combats de la table" })).toBeNull(), SLOW);
  }, 40_000);

  it("leads one fight at a time with the base of before", async () => {
    const [rattata] = await meet();
    /** What the migration 0029 answers: no list of encounters. */
    const before = new Proxy(master(), {
      get: (target, key) => (key === "listBattles" ? async (...given: Parameters<LocalAdapter["listBattles"]>) => (await target.listBattles(...given)).map(({ encounterIds: _ids, ...battle }) => battle) : Reflect.get(target, key)),
    });
    open({ characters: [characters.Iris.id], encounters: [rattata.id] }, before);
    await sendIn("Bulbi");
    await waitFor(() => expect(names()).toEqual(["⚔️ Iris contre Rattata"]), SLOW);
    // Stopped, another one may be prepared.
    await hold((await view()).getByRole("button", { name: "Arrêter ce combat" }));
    await screen.findByRole("region", { name: "Préparer le combat de la table" }, SLOW);
  }, 40_000);
});
