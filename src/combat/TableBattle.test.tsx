import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import CombatScreen from "../CombatScreen";
import { loadItems } from "../data/itemsData";
import { CHARACTERS_KEY, LocalAdapter } from "../data/localAdapter";
import { resetOfficials, workbookPokedex } from "../data/pokemonData";
import { emptySheet } from "../domain/character";
import { clockAt } from "../domain/rules/clock";
import type { AppUser, Character, OwnedPokemon, Table, TableMembership } from "../types";
import { FIGHTERS_BY_ID, labelOf } from "./combatData";

// The fight of a table (step 2 of the V0), in the browser (local mode): two characters against the current encounter or a
// trainer; what the fight does reaches their sheets and the encounter at once.

const SLOW = { timeout: 8000 };

describe("the fight of a table", () => {
  const adapter = new LocalAdapter();
  let master: AppUser;
  let tableId: string;
  const chars: Record<string, string> = {};
  let tables: Table[];
  let memberships: TableMembership[];
  const sheet = async (name: string) => (await adapter.listTableCharacters(tableId)).find((one) => one.id === chars[name]) as Character & { full: true };

  beforeAll(async () => {
    localStorage.clear();
    await loadItems();
    master = await adapter.signUp("Meneuse", "");
    const table = await adapter.createTable(master.id, "Uneon");
    tableId = table.id;
    for (const name of ["Iris", "Noé"]) {
      await adapter.signOut();
      const player = await adapter.signUp(`Joueur ${name}`, "");
      await adapter.joinTable(player.id, table.inviteCode);
      const draft = await adapter.createCharacter({ tableId });
      await adapter.saveCharacter(draft.id, { ...emptySheet(tableId), name, starter: { pokemonId: "U1", nickname: `Petit ${name}`, sex: "f", shiny: false } });
      chars[name] = (await adapter.completeCharacter(draft.id, { 5: ["Charge"] })).id;
    }
    const rows = JSON.parse(localStorage.getItem(CHARACTERS_KEY)!) as Array<{ id: string; pokemon: OwnedPokemon[] }>;
    rows.find((one) => one.id === chars.Iris)!.pokemon.push({
      id: crypto.randomUUID(), formId: "U6", nickname: "", sex: "m", level: 100, hp: null, status: null, shiny: false, moves: ["Lance-Flammes"],
      heldItem: null, slot: 2, starter: false, region: "", createdAt: new Date().toISOString(),
    });
    localStorage.setItem(CHARACTERS_KEY, JSON.stringify(rows));
    await adapter.signOut();
    master = await adapter.signIn("Meneuse", "");
    await adapter.addItem(tableId, chars.Iris, "Poké Ball", 3);
    await adapter.addItem(tableId, chars.Noé, "Potion", 2);
    ({ tables, memberships } = await adapter.listTables(master.id));
  });
  beforeEach(async () => {
    localStorage.removeItem(`uneon.combat-table.v1.${master.id}`);
    // A character is in one fight at a time: none of the test before goes on.
    for (const battle of await adapter.listBattles(tableId, {})) if (!battle.closed) await adapter.closeBattle(battle.id, battle.version);
    for (const one of await adapter.listEncounters(tableId)) if (one.state === "active") await adapter.encounterAction(one.id, "end");
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });
  afterAll(async () => {
    await adapter.signOut();
    localStorage.clear();
    resetOfficials();
  });

  const open = async () => {
    render(<CombatScreen onBack={() => undefined} adapter={adapter} user={master} tables={tables} memberships={memberships} />);
    fireEvent.click(screen.getByRole("tab", { name: "⚔️ Combat de la table" }));
    await screen.findByRole("list", { name: "Personnages qui combattent" }, SLOW);
  };
  const launch = async () => {
    const button = screen.getByRole("button", { name: "Lancer le combat" });
    await waitFor(() => expect(button).toBeEnabled(), SLOW);
    fireEvent.click(button);
    // The base keeps an official fight before it starts.
    await screen.findByRole("region", { name: "Combat de la table" }, SLOW);
  };
  const view = () => within(screen.getByRole("region", { name: "Combat de la table" }));
  const sendIn = (name: RegExp) => fireEvent.click(within(view().getByRole("region", { name: "Pokémon qui entrent en combat" })).getByRole("button", { name }));
  const adjustHp = (name: string, hp: number) => fireEvent.change(within(view().getByRole("article", { name })).getByLabelText("PV"), { target: { value: String(hp) } });
  const wildName = () => document.querySelector(".combat-side-adversaires article")!.getAttribute("aria-label")!;
  /** The encounter of the table, of level 5. */
  const meet = async () => {
    const drawn = await adapter.startEncounter(tableId, "V1", "herbes");
    return adapter.updateEncounter(drawn.id, { level: 5 });
  };

  it("plays the current encounter with a Pokémon of each character, and writes the sheets and the encounter", async () => {
    const encounter = await meet();
    await open();
    await launch();
    // Each character sends one of its own: once Dracaufeu is in, the other Pokémon of Iris is no longer proposed.
    sendIn(/Dracaufeu/);
    expect(within(view().getByRole("region", { name: "Pokémon qui entrent en combat" })).queryByRole("button", { name: /Petit Iris/ })).toBeNull();
    sendIn(/Petit Noé/);
    adjustHp("Petit Noé", 3);
    await waitFor(async () => expect((await sheet("Noé")).pokemon[0].hp).toBe(3), SLOW);
    adjustHp(wildName(), 1);
    await waitFor(async () => expect((await adapter.getTableEncounter(tableId))?.hp).toBe(1), SLOW);

    // The object of a bag serves the Pokémon of its trainer: the Potion of Noé.
    const items = view().getByRole("option", { name: "Potion (2) · Noé" });
    expect(items).toBeInTheDocument();

    adjustHp(wildName(), 0);
    fireEvent.click(view().getByRole("button", { name: "Jouer le tour" }));
    await waitFor(async () => expect((await adapter.getTableEncounter(tableId))?.state).toBe("ended"), SLOW);
    expect((await adapter.getTableEncounter(tableId))?.id).toBe(encounter.id);

    const end = within(await screen.findByRole("status", { name: "Fin du combat" }));
    // The object it leaves is in the bag of one of them already: nobody drew it on the page.
    await waitFor(async () => expect((await adapter.getTableEncounter(tableId))?.loot).toMatchObject({ item: expect.any(String) }), SLOW);
    const { item, characterName } = (await adapter.getTableEncounter(tableId))!.loot!;
    await waitFor(() => expect(within(end.getByRole("group", { name: "Objet laissé" })).getByText(/laisse/)).toHaveTextContent(`🎁 ${wildName()} laisse ${item} à ${characterName}.`), SLOW);
    expect((await sheet(characterName!)).items?.some((line) => line.item === item)).toBe(true);
    const before = { Iris: (await sheet("Iris")).ptdr, Noé: (await sheet("Noé")).ptdr };
    const won = Number((end.getByRole("spinbutton", { name: /PtdR gagnés par chacun/ }) as HTMLInputElement).value);
    expect(won).toBeGreaterThan(0);
    fireEvent.click(await waitFor(() => {
      const button = end.getByRole("button", { name: "Donner les PtdR à chacun" });
      expect(button).toBeEnabled();
      return button;
    }, SLOW));
    // The same for both, though their Pokémon have not the same level.
    await waitFor(async () => expect((await sheet("Noé")).ptdr).toBe(before.Noé + won), SLOW);
    expect((await sheet("Iris")).ptdr).toBe(before.Iris + won);
    const level = (await sheet("Iris")).pokemon[0].level;
    const raise = within(end.getByRole("group", { name: "Récompenses d'Iris" })).getByRole("button", { name: /Monter l'équipe/ });
    await waitFor(() => expect(raise).toBeEnabled(), SLOW);
    fireEvent.click(raise);
    await waitFor(async () => expect((await sheet("Iris")).pokemon[0].level).toBe(level + 1), SLOW);
  });

  it("throws the Balls the players made ready: failed, the wild Pokémon attacks; caught, the fight is over", async () => {
    const encounter = await meet();
    await adapter.updateEncounter(encounter.id, { bonus: -100 });
    await adapter.throwBall(encounter.id, chars.Iris, "Poké Ball", []);
    await open();
    // Noé meets the wild Pokémon: the object is for them, though Iris catches it.
    fireEvent.change(await screen.findByRole("combobox", { name: /Personnage qui rencontre le Pokémon/ }, SLOW), { target: { value: chars.Noé } });
    await launch();
    sendIn(/Petit Iris/);
    sendIn(/Petit Noé/);
    const ready = await waitFor(() => {
      const button = view().getByRole("button", { name: "Lancer la Ball prête" });
      expect(button).toBeEnabled();
      return button;
    }, SLOW);
    fireEvent.click(ready);
    fireEvent.click(await view().findByRole("button", { name: "Il attaque" }, SLOW));
    await waitFor(async () => expect(await adapter.getTableEncounter(tableId)).toMatchObject({ awaiting: false, turns: 1 }), SLOW);

    await adapter.updateEncounter(encounter.id, { wantsToJoin: true });
    await adapter.throwBall(encounter.id, chars.Iris, "Poké Ball", []);
    const again = await waitFor(() => {
      const button = view().getByRole("button", { name: "Lancer la Ball prête" });
      expect(button).toBeEnabled();
      return button;
    }, SLOW);
    fireEvent.click(again);
    const end = within(await screen.findByRole("status", { name: "Fin du combat" }, SLOW));
    expect(await adapter.getTableEncounter(tableId)).toMatchObject({ state: "captured", capturedByName: "Iris" });

    // The object left goes by itself to who met it.
    const told = await waitFor(() => within(end.getByRole("group", { name: "Objet laissé" })).getByText(/ à Noé\.$/), SLOW);
    const { item, characterId } = (await adapter.getTableEncounter(tableId))!.loot!;
    expect(characterId).toBe(chars.Noé);
    expect(told).toHaveTextContent(`laisse ${item} à Noé.`);
    expect((await sheet("Noé")).items?.some((line) => line.item === item)).toBe(true);
    expect(end.queryByText(/Dénicheur/)).toBeNull();
  }, 20_000);

  it("says when the object left could not be given, and gives it on a click, twice drawn for a Dénicheur", async () => {
    await adapter.updateCharacter(tableId, chars.Noé, { title: "Dénicheur" });
    const give = vi.spyOn(LocalAdapter.prototype, "giveDrop").mockRejectedValueOnce(new Error("Le serveur ne répond pas."));
    await meet();
    await open();
    fireEvent.change(await screen.findByRole("combobox", { name: /Personnage qui rencontre le Pokémon/ }, SLOW), { target: { value: chars.Noé } });
    await launch();
    sendIn(/Petit Iris/);
    sendIn(/Petit Noé/);
    adjustHp(wildName(), 0);
    fireEvent.click(view().getByRole("button", { name: "Jouer le tour" }));
    const end = within(await screen.findByRole("status", { name: "Fin du combat" }, SLOW));
    expect(await end.findByText("Objet laissé : Le serveur ne répond pas.", {}, SLOW)).toHaveAttribute("role", "alert");
    expect((await adapter.getTableEncounter(tableId))?.loot).toBeNull();
    fireEvent.click(end.getByRole("button", { name: "🎁 Donner l'objet laissé à Noé" }));
    await waitFor(() => expect(within(end.getByRole("group", { name: "Objet laissé" })).getByText(/ à Noé\.$/)).toBeInTheDocument(), SLOW);
    expect(end.getByText("Titre Dénicheur : deux tirages, le plus rare est gardé.")).toBeInTheDocument();
    expect(end.queryByText(/ne répond pas/)).toBeNull();
    expect(give).toHaveBeenCalledTimes(2);
    await adapter.updateCharacter(tableId, chars.Noé, { title: null });
  }, 20_000);

  it("lets the game master choose who meets which Pokémon, and sees an encounter started elsewhere", async () => {
    await open();
    fireEvent.click(await screen.findByRole("radio", { name: "❗ Rencontre" }));
    const form = within(await screen.findByRole("form", { name: "Choisir le Pokémon rencontré" }, SLOW));
    expect(form.getByRole("button", { name: "❗ Faire la rencontre" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Lancer le combat" })).toBeDisabled();
    fireEvent.change(form.getByLabelText("Dresseur"), { target: { value: chars.Noé } });
    fireEvent.change(form.getByRole("combobox", { name: "Pokémon rencontré" }), { target: { value: workbookPokedex.find((one) => one.id === "U6") && `${workbookPokedex.find((one) => one.id === "U6")!.nameFr} [U6]` } });
    fireEvent.change(form.getByLabelText("Niveau"), { target: { value: "12" } });
    fireEvent.change(form.getByLabelText("Sexe"), { target: { value: "f" } });
    fireEvent.click(form.getByRole("button", { name: "❗ Faire la rencontre" }));
    expect(await screen.findByRole("radio", { name: "❗ Rencontre en cours" }, SLOW)).toBeChecked();
    expect(screen.getByText(/niveau 12 .*rencontré par Noé/)).toBeInTheDocument();
    // It is the encounter of the table, and Noé gets the object it leaves.
    expect(await adapter.getTableEncounter(tableId)).toMatchObject({ formId: "U6", level: 12, sex: "f", state: "active", metBy: chars.Noé, metByName: "Noé" });
    expect(screen.getByRole("combobox", { name: /Personnage qui rencontre/ })).toHaveValue(chars.Noé);
    expect(screen.getByRole("button", { name: "Lancer le combat" })).toBeEnabled();
    // Another one drawn on the page of the table joins it here by itself: the fight is still against the first one.
    const drawn = await adapter.startEncounter(tableId, "V1", "herbes", null, chars.Iris);
    document.dispatchEvent(new Event("visibilitychange"));
    const list = within(await screen.findByRole("list", { name: "Pokémon sauvages du combat" }, SLOW));
    expect(list.getAllByRole("checkbox").map((box) => (box as HTMLInputElement).checked)).toEqual([true, false]);
    expect(list.getAllByRole("listitem")[1]).toHaveTextContent(`niveau ${drawn.level} `);
    expect(list.getAllByRole("listitem")[1]).toHaveTextContent("rencontré par Iris");
  }, 20_000);

  it("starts at once the fight asked for from the page of the table, with its characters; a second time, it says it goes on", async () => {
    const met = await adapter.startEncounter(tableId, "V1", "herbes");
    const launch = { tableId, characters: [chars.Noé], encounters: [met.id] };
    const { unmount } = render(<CombatScreen onBack={() => undefined} adapter={adapter} user={master} tables={tables} memberships={memberships} launch={launch} />);
    await screen.findByRole("region", { name: "Combat de la table" }, SLOW);
    const [battle] = (await adapter.listBattles(tableId, {})).filter((one) => one.encounterId === met.id);
    expect(battle.characters).toEqual([chars.Noé]);
    unmount();
    localStorage.removeItem(`uneon.combat-table.v1.${master.id}`);
    render(<CombatScreen onBack={() => undefined} adapter={adapter} user={master} tables={tables} memberships={memberships} launch={launch} />);
    expect(await screen.findByText("Le combat contre ce Pokémon est déjà lancé : reprenez-le ci-dessus.", {}, SLOW)).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Combat de la table" })).toBeNull();
    expect((await adapter.listBattles(tableId, {})).filter((one) => one.encounterId === met.id)).toHaveLength(1);
    cleanup();
    // « Mener le combat » on the page of the table: this screen goes on with it.
    render(<CombatScreen onBack={() => undefined} adapter={adapter} user={master} tables={tables} memberships={memberships} launch={{ ...launch, characters: [] }} />);
    await screen.findByRole("region", { name: "Combat de la table" }, SLOW);
    expect(screen.queryByRole("list", { name: "Combats déjà lancés" })).toBeNull();
    expect((await adapter.listBattles(tableId, {})).filter((one) => one.encounterId === met.id)).toHaveLength(1);
  }, 20_000);

  it("sends back the character who runs away from the first encounter of a Route, and leaves the next ones where they are (V0, step 7)", async () => {
    const act = vi.spyOn(adapter, "encounterAction");
    await adapter.setTableZone(tableId, "R1");
    const [grass, edge] = [{ x: 5, y: 5 }, { x: 5, y: 6 }];
    const place = async () => (await adapter.tableMap(tableId)).places.find((one) => one.characterId === chars.Iris);
    const runAway = async (mandatory: boolean) => {
      const met = await adapter.searchGrass(tableId, chars.Iris, "R1", grass, null, edge);
      expect(met.mandatory).toBe(mandatory);
      await open();
      await launch();
      sendIn(/Dracaufeu/);
      sendIn(/Petit Noé/);
      fireEvent.click(view().getByRole("button", { name: "Fuir" }));
      await waitFor(async () => expect((await adapter.getTableEncounter(tableId))?.state).toBe("ended"), SLOW);
      cleanup();
      localStorage.removeItem(`uneon.combat-table.v1.${master.id}`);
      return met.id;
    };
    const first = await runAway(true);
    expect(act).toHaveBeenLastCalledWith(first, "escape");
    expect(await place()).toMatchObject({ ...edge, searched: false });
    // Faced once.
    await adapter.encounterAction((await adapter.searchGrass(tableId, chars.Iris, "R1", grass, null, edge)).id, "end");
    const next = await runAway(false);
    expect(act).toHaveBeenLastCalledWith(next, "end");
    expect(await place()).toMatchObject({ ...grass, searched: true });
    await adapter.setTableZone(tableId, "V1");
  }, 20_000);

  it("plays a trainer, as a try that touches no sheet", async () => {
    await open();
    expect(screen.getByRole("radio", { name: "🧑 Dresseur" })).toBeChecked();
    fireEvent.click(within(screen.getByRole("list", { name: "Personnages qui combattent" })).getByRole("checkbox", { name: /Noé/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Reporter sur les fiches" }));
    expect(within(screen.getByRole("region", { name: "Préparer le combat de la table" })).getByRole("button", { name: "Lancer le combat" })).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox", { name: "Nom du dresseur" }), { target: { value: "Gamin Léo" } });
    // Its bracelet.
    fireEvent.change(screen.getByRole("combobox", { name: /Téracristallisation/ }), { target: { value: "Eau" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "Méga-évolution" }));
    fireEvent.click(within(screen.getByRole("region", { name: "Préparer le combat de la table" })).getByRole("button", { name: "Lancer le combat" }));
    const before = (await sheet("Iris")).pokemon.map((pokemon) => pokemon.hp);
    sendIn(/Dracaufeu/);
    // Against a trainer: no Ball.
    expect(view().queryByText("Capture")).toBeNull();
    expect(JSON.parse(localStorage.getItem(`uneon.combat-table.v1.${master.id}`)!)).toMatchObject([{ bracelet: { tera: ["Eau"], mega: true } }]);
    adjustHp("Dracaufeu", 5);
    adjustHp(wildName(), 0);
    fireEvent.click(view().getByRole("button", { name: "Jouer le tour" }));
    expect(await screen.findByText(/Fin de l'essai/)).toBeInTheDocument();
    expect((await sheet("Iris")).pokemon.map((pokemon) => pokemon.hp)).toEqual(before);
  });

  it("begins with the weather of the zone of the table, unless the game master chooses another one (V0, step 7)", async () => {
    await adapter.setTableWeather(tableId, "Pluie");
    const before = tables;
    tables = (await adapter.listTables(master.id)).tables;
    await open();
    const weather = () => within(screen.getByRole("button", { name: "Lancer le combat" }).closest("section")!).getByLabelText("Météo");
    expect(weather()).toHaveValue("Pluie");
    fireEvent.change(weather(), { target: { value: "Rien" } });
    expect(weather()).toHaveValue("Rien");
    fireEvent.change(weather(), { target: { value: "Grêle" } });
    expect(weather()).toHaveValue("Grêle");
    tables = before;
    await adapter.setTableWeather(tableId, null);
  });

  it("follows the hour of the table: the night of the clock, the forms of the night for a trainer, and who camps stays aside (V0, step 5)", async () => {
    /** The page reads the tables again once the hour changed, as the site does. */
    function Page() {
      const [found, setFound] = useState({ tables, memberships });
      return <CombatScreen onBack={() => undefined} adapter={adapter} user={master} {...found} onTablesChanged={async () => { setFound(await adapter.listTables(master.id)); }} />;
    }
    const show = async () => {
      render(<Page />);
      fireEvent.click(screen.getByRole("tab", { name: "⚔️ Combat de la table" }));
      return within(await screen.findByRole("list", { name: "Personnages qui combattent" }, SLOW));
    };
    const [day, night] = ["U877J", "U877N"].map((id) => FIGHTERS_BY_ID.get(id)!);
    // Met by day, then the night falls and Noé rests at the camp.
    await adapter.setTableClock(tableId, clockAt(1, 14));
    const met = await meet();
    expect(met.period).toBe("jour");
    await adapter.setTableClock(tableId, clockAt(1, 20));
    for (const item of ["Tente", "Miel"]) await adapter.addItem(tableId, chars.Noé, item, 1);
    await adapter.signIn("Joueur Noé", "");
    await adapter.proposeCamp(tableId, chars.Noé, { food: "Miel", effects: [], score: 50 });
    await adapter.signIn("Meneuse", "");
    await adapter.answerCamp(tableId, chars.Noé, true);
    ({ tables, memberships } = await adapter.listTables(master.id));

    const fighters = await show();
    const clock = () => within(screen.getByRole("region", { name: "Heure de la table" }));
    expect(clock().getByRole("button", { name: "🕒 Jour 1, 20 h" })).toBeInTheDocument();
    expect(fighters.getByRole("checkbox", { name: /^Iris · \d+ Pokémon/ })).toBeChecked();
    expect(fighters.getByRole("checkbox", { name: /^Noé · ⛺ au camp · \d+ Pokémon/ })).not.toBeChecked();
    // The encounter is fought at the hour it is, whenever it began.
    await launch();
    expect(view().getByText(/ · Nuit · /)).toBeInTheDocument();
    cleanup();
    localStorage.removeItem(`uneon.combat-table.v1.${master.id}`);
    await adapter.encounterAction(met.id, "end");

    // A trainer: no moment to choose any more, and its Pokémon have the form of the hour.
    await show();
    await waitFor(() => expect(screen.getByRole("radio", { name: "🧑 Dresseur" })).toBeChecked(), SLOW);
    const setup = within(screen.getByRole("region", { name: "Préparer le combat de la table" }));
    expect(setup.queryByText("Moment")).toBeNull();
    expect(setup.queryByText(/Il fait nuit/)).toBeNull();
    fireEvent.change(setup.getByRole("textbox", { name: "Nom du dresseur" }), { target: { value: "Gamin Léo" } });
    fireEvent.change(setup.getByRole("combobox", { name: "Pokémon" }), { target: { value: labelOf(day) } });
    // The workbook does not say yet what it learns.
    fireEvent.change(setup.getByRole("combobox", { name: "Pokémon du dresseur 1 : autre capacité" }), { target: { value: "Charge" } });
    expect(setup.getByText(`🌙 Il fait nuit : ${night.nameFr}.`)).toBeInTheDocument();
    fireEvent.click(setup.getByRole("checkbox", { name: "Reporter sur les fiches" }));
    await launch();
    expect(wildName()).toBe(night.nameFr);
    expect(view().getByText(/ · Nuit · /)).toBeInTheDocument();

    // The bar stays over the fight: the hour changes there, and the Pokémon change their form in the fight (01/01/2027).
    fireEvent.click(clock().getByRole("button", { name: "6 h : le jour se lève" }));
    fireEvent.click(clock().getByRole("button", { name: "Mettre à cette heure" }));
    expect(await screen.findByRole("button", { name: "🕒 Jour 2, 6 h" }, SLOW)).toBeInTheDocument();
    await waitFor(() => expect(wildName()).toBe(day.nameFr), SLOW);
    expect(view().getByText(/ · Jour · /)).toBeInTheDocument();

    // The next one is prepared by day: who camped is back, and the Pokémon keeps its form of the day.
    cleanup();
    localStorage.removeItem(`uneon.combat-table.v1.${master.id}`);
    ({ tables, memberships } = await adapter.listTables(master.id));
    expect((await show()).getByRole("checkbox", { name: /^Noé · \d+ Pokémon/ })).toBeChecked();
    fireEvent.change(screen.getByRole("textbox", { name: "Nom du dresseur" }), { target: { value: "Gamin Léo" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Pokémon" }), { target: { value: labelOf(night) } });
    fireEvent.change(screen.getByRole("combobox", { name: "Pokémon du dresseur 1 : autre capacité" }), { target: { value: "Charge" } });
    expect(screen.getByText(`☀️ Il fait jour : ${day.nameFr}.`)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "Reporter sur les fiches" }));
    await launch();
    expect(wildName()).toBe(day.nameFr);
    expect(view().getByText(/ · Jour · /)).toBeInTheDocument();
  }, 30_000);
});
