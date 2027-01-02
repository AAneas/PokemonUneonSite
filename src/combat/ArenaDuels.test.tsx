import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import CombatScreen from "../CombatScreen";
import { loadItems } from "../data/itemsData";
import { CHARACTERS_KEY, LocalAdapter } from "../data/localAdapter";
import { resetOfficials } from "../data/pokemonData";
import { emptySheet } from "../domain/character";
import { clockAt } from "../domain/rules/clock";
import { statsAtLevel } from "../domain/rules/stats";
import type { BattleState } from "../domain/combat/state";
import { ofName } from "../domain/words";
import type { AppUser, Character, OwnedPokemon, Table, TableMembership } from "../types";
import workbook from "../data/pokedex.json";
import { FIGHTERS_BY_ID } from "./combatData";

// The duels of an arena (questionnaires 144 to 146, demands of 28/12/2026), in the browser (local mode): Iris challenges
// the champions one by one, each chosen by its frame. In an official fight, she sends her Pokémon as it goes, those of
// the champion stay out of sight until they enter, every change of HP reaches her sheet at once, the winner gets the
// badge and the site proposes PtdR and levels; a simulation touches her sheet only with « Reporter sur la fiche ».

const SLOW = { timeout: 8000 };
const hpText = (name: string) => within(screen.getByRole("article", { name })).getByText(/^PV \d+ \//).textContent ?? "";
const hpOf = (name: string) => Number(/PV (\d+) \//.exec(hpText(name))?.[1]);
const maxOf = (name: string) => Number(/\/ (\d+)/.exec(hpText(name))?.[1]);

describe("the duels of an arena", () => {
  const adapter = new LocalAdapter();
  let master: AppUser;
  let tableId: string;
  let irisId: string;
  let tables: Table[];
  let memberships: TableMembership[];
  const iris = async () => (await adapter.listTableCharacters(tableId)).find((one) => one.id === irisId) as Character & { full: true };
  const sheetHp = async (formId: string) => (await iris()).pokemon.find((pokemon) => pokemon.formId === formId)!.hp;

  beforeAll(async () => {
    localStorage.clear();
    await loadItems();
    master = await adapter.signUp("Meneuse", "");
    const table = await adapter.createTable(master.id, "Uneon");
    tableId = table.id;
    await adapter.signOut();
    const player = await adapter.signUp("Joueur", "");
    await adapter.joinTable(player.id, table.inviteCode);
    const draft = await adapter.createCharacter({ tableId });
    await adapter.saveCharacter(draft.id, { ...emptySheet(tableId), name: "Iris", starter: { pokemonId: "U1", nickname: "", sex: "f", shiny: false } });
    irisId = (await adapter.completeCharacter(draft.id, { 5: ["Charge"] })).id;
    // A Dracaufeu of level 100 second in her team, that wins any duel of the first arena.
    const dracaufeu: OwnedPokemon = {
      id: crypto.randomUUID(), formId: "U6", nickname: "", sex: "m", level: 100, hp: null, status: null, shiny: false, moves: ["Lance-Flammes"],
      heldItem: null, slot: 2, starter: false, region: "", createdAt: new Date().toISOString(),
    };
    const rows = JSON.parse(localStorage.getItem(CHARACTERS_KEY)!) as Array<{ id: string; pokemon: OwnedPokemon[]; spice?: Character["spice"] }>;
    const row = rows.find((one) => one.id === irisId)!;
    row.pokemon.push(dracaufeu);
    // The spice of her last camping: +30 % in Attaque for all her Pokémon.
    row.spice = { effect: "Attaque", bonus: 30, food: "Baie Oran", score: 90, at: new Date().toISOString() };
    localStorage.setItem(CHARACTERS_KEY, JSON.stringify(rows));
    await adapter.signOut();
    master = await adapter.signIn("Meneuse", "");
    await adapter.addItem(tableId, irisId, "Potion", 2);
    await adapter.addItem(tableId, irisId, "Bracelet Téra-Méga", 1);
    await adapter.addItem(tableId, irisId, "Tente", 1);
    ({ tables, memberships } = await adapter.listTables(master.id));
  });
  afterEach(() => cleanup());
  afterAll(async () => {
    await adapter.signOut();
    localStorage.clear();
    resetOfficials();
  });

  /** The page reads the tables again once the hour changed, as the site does. */
  function Page() {
    const [found, setFound] = useState({ tables, memberships });
    return <CombatScreen onBack={() => undefined} adapter={adapter} user={master} {...found} onTablesChanged={async () => { setFound(await adapter.listTables(master.id)); }} />;
  }
  const show = () => {
    render(<Page />);
    fireEvent.click(screen.getByRole("tab", { name: "🏟️ Duels d'arène" }));
  };
  const open = async () => {
    localStorage.removeItem(`uneon.duels.v1.${master.id}`);
    show();
    return within(await screen.findByRole("list", { name: "Challengers" }, SLOW));
  };
  const official = () => fireEvent.click(screen.getByRole("radio", { name: "⚔️ Combat officiel" }));
  /** The base keeps an official duel before it starts. */
  const launch = async () => {
    fireEvent.click(screen.getByRole("button", { name: "Lancer le duel" }));
    await screen.findByRole("tabpanel", {}, SLOW);
  };
  const adjustHp = (name: string, hp: number) => fireEvent.change(within(screen.getByRole("article", { name })).getByLabelText("PV"), { target: { value: String(hp) } });
  const sendIn = (name: RegExp) => fireEvent.click(within(screen.getByRole("region", { name: "Pokémon qui entrent en combat" })).getByRole("button", { name }));
  /** The frame of a champion in the list of Iris. */
  const frameOf = (name: RegExp | string) => within(screen.getByRole("list", { name: "Champion d'Iris" })).getByRole("button", { name });
  const choose = (name: RegExp) => fireEvent.click(frameOf(name));
  /** The Pokémon of the champion shown on the field, in their order. */
  const foes = () => Array.from(document.querySelectorAll(".combat-side-adversaires article"), (card) => card.getAttribute("aria-label") ?? "");
  const logText = () => screen.getByRole("tabpanel").querySelector(".combat-log")?.textContent ?? "";

  it("proposes each champion on its own, its « vraie équipe », a duo against a pair, and the settings of a simulation", async () => {
    const challengers = await open();
    expect(screen.getByRole("radio", { name: "🧪 Simulation" })).toBeChecked();
    expect(challengers.getByText("Iris")).toBeInTheDocument();
    // Every champion in its frame, each with its team: the first whose badge she lacks is chosen.
    expect(within(challengers.getByRole("list", { name: "Champion d'Iris" })).getAllByRole("button")).toHaveLength(16);
    const solal = frameOf("Solal, arène 1, badge Piment");
    expect(solal).toHaveAttribute("aria-pressed", "true");
    expect(challengers.getByText("Champion : Solal · arène 1, badge Piment")).toBeInTheDocument();
    // In its frame: its illustration of the Drive folder, the number of its arena with its badge, its name, its favourite types.
    expect(solal.querySelector(".arena-champion-art")).toHaveAttribute("src", expect.stringMatching(/^https:\/\/lh3\.googleusercontent\.com\/d\/[\w-]+=s192$/));
    expect(solal.querySelector(".arena-champion-badge")).toHaveAttribute("src", expect.stringContaining("lh3.googleusercontent.com/d/"));
    expect(solal).toHaveTextContent(/Arène 1.*Solal/);
    expect(Array.from(solal.querySelectorAll(".arena-champion-types img"), (icon) => icon.getAttribute("title"))).toEqual(["Plante", "Eau", "Feu"]);
    // Both faces side by side for the champions who have two; the initials of those without an illustration.
    expect(frameOf("Éole/Carolina, arène 4, badge Valkyrie").querySelectorAll(".arena-champion-art")).toHaveLength(2);
    expect(frameOf("Drago/Roy, arène 4, badge Draconique").querySelectorAll(".arena-champion-art")).toHaveLength(2);
    expect(frameOf("Adèle et Arthéon, arène 8, badge Masque").querySelectorAll(".arena-champion-art")).toHaveLength(1);
    expect(Array.from(frameOf("Lévy et Tatia, arène 8, badge Pensées").querySelectorAll(".arena-champion-initial"), (one) => one.textContent)).toEqual(["L", "T"]);
    // A picture that does not load gives way to the initial.
    fireEvent.error(frameOf("Dwayne, arène 2, badge Fossile").querySelector(".arena-champion-art")!);
    expect(frameOf("Dwayne, arène 2, badge Fossile").querySelector(".arena-champion-initial")).toHaveTextContent("D");
    // Rose stands for Solal at the first arena, with her own team and no « vraie équipe ».
    choose(/^Rose, arène 1, badge Piment, à la place de Solal$/);
    expect(challengers.getByText("Champion : Rose · arène 1, badge Piment (à la place de Solal)")).toBeInTheDocument();
    expect(challengers.getByText(/Copie de Rose au niveau 11, son dernier Pokémon deux niveaux au-dessus ; 2 Pokémon au plus\./)).toBeInTheDocument();
    expect(challengers.queryByRole("checkbox", { name: /^Vraie équipe/ })).not.toBeInTheDocument();
    choose(/^Solal,/);
    expect(challengers.getByText(/Copie de Solal au niveau 11, son dernier Pokémon deux niveaux au-dessus ; 2 Pokémon au plus\./)).toBeInTheDocument();
    expect(challengers.getByRole("spinbutton", { name: "Nombre de Pokémon d'Iris" })).toHaveValue(2);
    expect(challengers.getByText(/une fois 2 Pokémon engagés, les autres ne peuvent plus entrer/)).toBeInTheDocument();

    // The simulation takes the badges it is given into account.
    fireEvent.change(challengers.getByRole("spinbutton", { name: "Badges pris en compte pour Iris" }), { target: { value: "3" } });
    expect(challengers.getByText(/Copie de Solal au niveau 49/)).toBeInTheDocument();
    fireEvent.click(challengers.getByRole("checkbox", { name: "Vraie équipe de Solal" }));
    expect(challengers.getByText(/Vraie équipe de Solal au niveau 90, son dernier Pokémon deux niveaux au-dessus, Téracristallisation libre ; 6 Pokémon au plus\./)).toBeInTheDocument();

    // An official fight takes the sheet as it is: no setting.
    official();
    expect(challengers.queryByRole("group", { name: "Simulation" })).not.toBeInTheDocument();
    // A pair of champions: a duo.
    choose(/^Adèle et Arthéon,/);
    expect(frameOf(/^Adèle et Arthéon,/)).toHaveAttribute("aria-pressed", "true");
    expect(challengers.getByRole("checkbox", { name: "Combat duo (2 Pokémon de chaque camp sur le terrain)" })).toBeChecked();
  });

  it("plays an official duel: the challenger sends its Pokémon, every change of HP reaches the sheet, the winner gets the badge", async () => {
    const challengers = await open();
    official();
    fireEvent.change(challengers.getByRole("spinbutton", { name: "Nombre de Pokémon d'Iris" }), { target: { value: "1" } });
    await launch();

    expect(screen.getByRole("tab", { name: "⚔️ Iris contre Solal" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("⚔️ Combat officiel : chaque changement de PV ou de statut est reporté aussitôt sur la fiche d'Iris.")).toBeInTheDocument();
    // She chooses the one who enters, among her whole team; nothing is played meanwhile.
    expect(screen.queryByRole("button", { name: "Jouer le tour" })).not.toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Le challenger choisit le Pokémon qui entre en combat" })).toBeInTheDocument();
    sendIn(/^Dracaufeu/);
    // One Pokémon for this duel: Bulbizarre may no longer enter it.
    expect(within(screen.getByRole("article", { name: "Bulbizarre" })).getByText("Ne peut plus entrer (nombre de Pokémon atteint)")).toBeInTheDocument();

    // The spice of her camping raises the Attaque of Dracaufeu, not its HP (the duel as the browser keeps it).
    const kept = () => JSON.parse(localStorage.getItem(`uneon.duels.v1.${master.id}`)!) as Array<{ battle: BattleState }>;
    const fighter = kept()[0].battle.combatants.find((one) => one.name === "Dracaufeu")!;
    const plain = statsAtLevel((workbook as unknown as Array<{ id: string; baseStats: number[] }>).find((one) => one.id === "U6")!.baseStats, 100);
    expect(fighter.stats.attack).toBe(Math.floor(plain.attack * 1.3));
    expect(fighter.stats.hp).toBe(plain.hp);
    expect(screen.getByRole("article", { name: "Tritonde" })).toHaveTextContent("Nv 11");
    // A duel: no Ball, and the challenger gives up instead of fleeing.
    expect(screen.queryByRole("button", { name: "Lancer la Ball" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Abandonner" })).toBeInTheDocument();
    // The objects of the bag that serve in a fight only, under the choice of the move: never the Tente.
    const items = () => within(within(screen.getByRole("group", { name: "Capacité de Dracaufeu" })).getByRole("group", { name: "Objet du sac" }));
    expect(items().getByRole("option", { name: "Potion (2)" })).toBeInTheDocument();
    expect(items().queryByRole("option", { name: /Tente/ })).not.toBeInTheDocument();

    // Her Bracelet Téra-Méga: no type without a badge, but the Méga-evolution, into the form of the Pokédex.
    const bracelet = within(screen.getByRole("group", { name: "Bracelet de Dracaufeu" }));
    expect(bracelet.queryByRole("button", { name: /Téracristalliser/ })).not.toBeInTheDocument();
    fireEvent.click(bracelet.getByRole("button", { name: "🧬 Méga-évoluer (Méga-Dracaufeu)" }));
    expect(screen.getByRole("tabpanel").querySelector(".combat-log")?.textContent).toContain("Dracaufeu méga-évolue en Méga-Dracaufeu.");
    // It takes the illustration of its Méga form, kept with the fight.
    expect(kept()[0].battle.combatants.find((one) => one.name === "Dracaufeu")!.form).toBe("UM6");
    // Solal may still terastallize into the types of his arena.
    expect(within(screen.getByRole("group", { name: "Bracelet de Tritonde" })).getByRole("combobox", { name: "Type Téra de Tritonde" })).toHaveTextContent(/Eau.*Feu/);

    // The browser of the game master keeps the duel: a reload of the page loses no turn (slice 2).
    cleanup();
    show();
    expect(await screen.findByRole("tab", { name: "⚔️ Iris contre Solal" }, SLOW)).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel").querySelector(".combat-log")?.textContent).toContain("Dracaufeu méga-évolue en Méga-Dracaufeu.");
    expect(within(screen.getByRole("article", { name: "Dracaufeu" })).getByText(/Méga/)).toBeInTheDocument();

    // A loss of HP reaches her sheet at once.
    adjustHp("Dracaufeu", 100);
    await waitFor(async () => expect(await sheetHp("U6")).toBe(100));
    // A Potion: spent from her bag, without taking the turn of Dracaufeu; one object a turn.
    fireEvent.change(items().getByLabelText("Objet"), { target: { value: "Potion" } });
    fireEvent.click(items().getByRole("button", { name: "Utiliser" }));
    await waitFor(async () => expect((await iris()).items?.find((item) => item.item === "Potion")?.quantity).toBe(1));
    expect(await items().findByText("Un seul objet par tour : il faut attendre le tour suivant.")).toBeInTheDocument();
    await waitFor(async () => expect(await sheetHp("U6")).toBe(120));
    // « Auto » over the choice of the moves of the champion.
    fireEvent.click(screen.getByRole("checkbox", { name: "Auto : le site joue le champion" }));
    expect(screen.getByRole("group", { name: "Tritonde (joué par le site)" })).toBeInTheDocument();

    // Down to its last HP, Tritonde falls: the duel is won.
    adjustHp("Tritonde", 0);
    fireEvent.click(screen.getByRole("button", { name: "Jouer le tour" }));
    expect(await screen.findByText("🏅 Badge Piment remis à Iris.", {}, SLOW)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("PV et statuts enregistrés sur la fiche d'Iris.")).toBeInTheDocument());
    expect(screen.getByRole("tab", { name: "🏅 Iris contre Solal" })).toBeInTheDocument();
    const after = await iris();
    expect(after.badges).toEqual(["Piment"]);
    const saved = after.pokemon.find((pokemon) => pokemon.formId === "U6")!.hp;
    // Its HP of the end of the duel, on its sheet: null when they are all there.
    expect(saved === null ? maxOf("Dracaufeu") : saved).toBe(hpOf("Dracaufeu"));

    // The PtdR of a victory against a champion (questionnaire 95): the site proposes, the game master changes or confirms.
    // Dracaufeu is far above Tritonde: a tenth of the base.
    const ptdr = within(screen.getByRole("group", { name: "PtdR d'Iris" }));
    expect(ptdr.getByRole("spinbutton", { name: "PtdR gagnés par Iris" })).toHaveValue(50);
    expect(ptdr.getByText(/Proposition du site : 50 PtdR \(victoire contre un champion, base 500, niveau 11 contre 100\)/)).toBeInTheDocument();
    const before = after.ptdr;
    fireEvent.change(ptdr.getByRole("spinbutton", { name: "PtdR gagnés par Iris" }), { target: { value: "120" } });
    fireEvent.click(ptdr.getByRole("button", { name: "Donner les PtdR" }));
    expect(await screen.findByText(`💰 120 PtdR donnés à Iris (${before + 120} PtdR désormais).`, {}, SLOW)).toBeInTheDocument();
    expect((await iris()).ptdr).toBe(before + 120);
    expect(screen.queryByRole("button", { name: "Donner les PtdR" })).not.toBeInTheDocument();
    // The levels: nothing by itself, the game master raises the team as on its sheet, towards the next champion.
    const levels = within(screen.getByRole("group", { name: "Niveaux de l'équipe d'Iris" }));
    expect(levels.getByText(/Niveau conseillé contre le prochain champion : 22\. Le meneur décide\./)).toBeInTheDocument();
    fireEvent.click(levels.getByRole("button", { name: "⬆️ Monter l'équipe d'un niveau" }));
    expect(await screen.findByText(/Équipe d'Iris montée de 1 niveau\./, {}, SLOW)).toBeInTheDocument();
    expect((await iris()).pokemon.find((pokemon) => pokemon.formId === "U1")!.level).toBe(6);

    // Once every duel is over, others are prepared with what the duels changed: the next champion.
    fireEvent.click(screen.getByRole("button", { name: "Nouveaux duels" }));
    await screen.findByRole("list", { name: "Challengers" }, SLOW);
    await waitFor(() => expect(frameOf(/^Dwayne,/)).toHaveAttribute("aria-pressed", "true"));
  });

  it("offers the badge after an official defeat at the first arena, for the game master to give or not", async () => {
    const challengers = await open();
    official();
    choose(/^Solal,/);
    fireEvent.change(challengers.getByRole("spinbutton", { name: "Nombre de Pokémon d'Iris" }), { target: { value: "1" } });
    await launch();
    sendIn(/^Bulbizarre/);
    // Iris already has the badge of Solal: no badge to win again.
    adjustHp("Bulbizarre", 0);
    fireEvent.click(screen.getByRole("button", { name: "Jouer le tour" }));
    expect(await screen.findByText(/Défaite : pas de badge\. Le meneur décide quand Iris peut retenter\./, {}, SLOW)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("PV et statuts enregistrés sur la fiche d'Iris.")).toBeInTheDocument());
    expect(await sheetHp("U1")).toBe(0);
    // A defeat: the site proposes to take back half the PtdR of a victory, and no level; nothing is taken by itself.
    const lost = within(screen.getByRole("group", { name: "PtdR d'Iris" }));
    expect(lost.getByText(/Proposition du site : \d+ PtdR \(défaite : la moitié d'une victoire contre un champion, base 500, niveau 22 contre 6\)/)).toBeInTheDocument();
    expect(lost.getByRole("spinbutton", { name: "PtdR perdus par Iris" })).toHaveValue(450);
    expect(lost.getByRole("button", { name: "Retirer les PtdR" })).toBeEnabled();
    expect(screen.queryByRole("group", { name: "Niveaux de l'équipe d'Iris" })).not.toBeInTheDocument();

    // Without the badge, the site offers it after a defeat at the first arena.
    await adapter.updateCharacter(tableId, irisId, { badges: [] });
    fireEvent.click(screen.getByRole("button", { name: "Nouveaux duels" }));
    const again = within(await screen.findByRole("list", { name: "Challengers" }, SLOW));
    // Bulbizarre is K.O.: it may not fight before being healed; Dracaufeu goes.
    await waitFor(() => expect(again.getByText(/Bulbizarre · niv\. 6 \(K\.O\. : à soigner avant le combat\)/)).toBeInTheDocument());
    await launch();
    expect(within(screen.getByRole("region", { name: "Pokémon qui entrent en combat" })).queryByRole("button", { name: /^Bulbizarre/ })).not.toBeInTheDocument();
    sendIn(/^Dracaufeu/);
    adjustHp("Dracaufeu", 0);
    fireEvent.click(screen.getByRole("button", { name: "Jouer le tour" }));
    expect(await screen.findByText("Défaite à la 1re arène : le site propose de donner quand même le badge Piment à Iris.", {}, SLOW)).toBeInTheDocument();
    expect((await iris()).badges ?? []).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Donner le badge Piment" }));
    expect(await screen.findByText("🏅 Badge Piment donné à Iris malgré la défaite.", {}, SLOW)).toBeInTheDocument();
    expect((await iris()).badges).toEqual(["Piment"]);
  });

  it("touches no sheet in a simulation, until the game master writes it with « Reporter sur la fiche »", async () => {
    const challengers = await open();
    // Both of her Pokémon are K.O. on her sheet: the simulation gives them all their HP.
    expect(await sheetHp("U1")).toBe(0);
    fireEvent.change(challengers.getByRole("combobox", { name: "PV de départ d'Iris" }), { target: { value: "max" } });
    choose(/^Solal,/);
    fireEvent.change(challengers.getByRole("spinbutton", { name: "Nombre de Pokémon d'Iris" }), { target: { value: "1" } });
    await launch();
    expect(screen.getByText(/^🧪 Simulation \(1 badge\) : la fiche d'Iris ne change pas\.$/)).toBeInTheDocument();
    sendIn(/^Bulbizarre/);
    expect(hpOf("Bulbizarre")).toBe(maxOf("Bulbizarre"));

    // Neither the HP nor the bag of her sheet change.
    adjustHp("Bulbizarre", 3);
    const items = within(within(screen.getByRole("group", { name: "Capacité de Bulbizarre" })).getByRole("group", { name: "Objet du sac" }));
    fireEvent.change(items.getByLabelText("Objet"), { target: { value: "Potion" } });
    fireEvent.click(items.getByRole("button", { name: "Utiliser" }));
    await waitFor(() => expect(hpOf("Bulbizarre")).toBeGreaterThan(3));
    expect(await sheetHp("U1")).toBe(0);
    expect((await iris()).items?.find((item) => item.item === "Potion")?.quantity).toBe(1);

    // Written on her sheet once asked: Dracaufeu, out of the simulation, keeps what it had.
    fireEvent.click(screen.getByRole("button", { name: "Reporter sur la fiche" }));
    expect(await screen.findByText("PV et statuts reportés sur la fiche d'Iris.", {}, SLOW)).toBeInTheDocument();
    const shown = hpOf("Bulbizarre");
    expect(await sheetHp("U1")).toBe(shown === maxOf("Bulbizarre") ? null : shown);
    expect(await sheetHp("U6")).toBe(0);
  });

  it("plays a duo against a pair of champions: two Pokémon of each side on the field", async () => {
    const challengers = await open();
    fireEvent.change(challengers.getByRole("combobox", { name: "PV de départ d'Iris" }), { target: { value: "max" } });
    choose(/^Adèle et Arthéon,/);
    expect(challengers.getByRole("spinbutton", { name: "Nombre de Pokémon d'Iris" })).toHaveValue(2);
    await launch();
    expect(screen.getByRole("group", { name: "Le challenger choisit les 2 Pokémon qui entrent en combat" })).toBeInTheDocument();
    sendIn(/^Dracaufeu/);
    expect(screen.getByRole("group", { name: "Le challenger choisit le Pokémon qui entre en combat" })).toBeInTheDocument();
    sendIn(/^Bulbizarre/);
    // Each of her two Pokémon chooses its move; the pair sends one Pokémon each.
    expect(screen.getByRole("group", { name: "Capacité de Dracaufeu" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Capacité de Bulbizarre" })).toBeInTheDocument();
    expect(screen.getAllByRole("group", { name: /^Capacité de Kangourex (mâle|femelle) \(jouée par le meneur\)$/ })).toHaveLength(2);
    // The object of the bag once for her side, under the first of her moves.
    expect(screen.getAllByRole("group", { name: "Objet du sac" })).toHaveLength(1);
    // The pair only shows: one team of two Pokémon for this duel, nothing more in reserve.
    expect(foes()).toHaveLength(2);
    expect(screen.queryByText(/en réserve : montrés?/)).not.toBeInTheDocument();
  });

  it("keeps the Pokémon of the champion out of sight in an official fight, and changes Pokémon without the cost of a turn", async () => {
    // Both of her Pokémon healed: two Pokémon each for this duel against Solal.
    for (const pokemon of (await iris()).pokemon) await adapter.setPokemonHp(tableId, pokemon.id, null, "Soin");
    const challengers = await open();
    official();
    choose(/^Solal,/);
    expect(challengers.getByRole("spinbutton", { name: "Nombre de Pokémon d'Iris" })).toHaveValue(2);
    await launch();

    // Only the Pokémon of the champion that is in the fight is shown: the other waits out of sight.
    expect(foes()).toHaveLength(1);
    const [first] = foes();
    expect(screen.getByText("🫥 1 autre Pokémon en réserve : montré à son entrée en combat.")).toBeInTheDocument();

    // A click in the frame of a Pokémon sends it in.
    const card = screen.getByRole("article", { name: "Dracaufeu" });
    expect(within(card).getByRole("button", { name: "Envoyer Dracaufeu en combat" })).toBeInTheDocument();
    fireEvent.click(within(card).getByRole("heading"));
    expect(screen.getByRole("group", { name: "Capacité de Dracaufeu" })).toBeInTheDocument();

    // While the turn is prepared, she changes Pokémon without its cost: from the panel of the one that leaves…
    const swap = within(screen.getByRole("group", { name: "Changer Dracaufeu" }));
    expect(swap.getByRole("combobox", { name: "Remplaçant de Dracaufeu" })).toHaveTextContent(/^Bulbizarre · Nv 6 · PV \d+ \/ \d+$/);
    fireEvent.click(swap.getByRole("button", { name: "🔄 Changer" }));
    expect(logText()).toContain("Dracaufeu revient en réserve.");
    expect(logText()).toContain("Bulbizarre entre en combat.");
    expect(screen.getByRole("group", { name: "Capacité de Bulbizarre" })).toBeInTheDocument();
    expect(screen.getByRole("tabpanel").querySelector(".combat-intro")?.textContent).toMatch(/^Tour 1 ·/);
    // … or by a click in the frame of the one that enters.
    fireEvent.click(within(screen.getByRole("article", { name: "Dracaufeu" })).getByRole("button", { name: "Envoyer Dracaufeu à la place de Bulbizarre" }));
    expect(screen.getByRole("group", { name: "Capacité de Dracaufeu" })).toBeInTheDocument();

    // The champion changes too: its reserve is proposed there, by its name, to the game master who plays it.
    const theirs = within(screen.getByRole("group", { name: `Changer ${first}` }));
    const hidden = /^(.+?) · Nv/.exec(theirs.getByRole("combobox", { name: `Remplaçant ${ofName(first)}` }).textContent ?? "")?.[1] ?? "";
    expect(hidden).not.toBe("");
    expect(foes()).toEqual([first]);

    // Its Pokémon falls: the game master chooses the next one among those proposed, which is then shown.
    adjustHp(first, 0);
    const entering = within(screen.getByRole("group", { name: "Le champion choisit le Pokémon qui entre en combat" }));
    expect(screen.queryByRole("button", { name: "Jouer le tour" })).not.toBeInTheDocument();
    fireEvent.click(entering.getByRole("button", { name: new RegExp(`^${hidden}`) }));
    expect(foes()).toEqual([first, hidden]);
    expect(screen.queryByText(/en réserve : montré/)).not.toBeInTheDocument();
    expect(screen.getByRole("group", { name: `Capacité ${ofName(hidden)} (jouée par le meneur)` })).toBeInTheDocument();
    expect(await sheetHp("U6")).toBeNull();

    // A simulation shows the whole team of the champion; with « Auto », the site sends its next Pokémon by itself.
    cleanup();
    await open();
    choose(/^Solal,/);
    await launch();
    expect(foes()).toEqual([first, hidden]);
    expect(screen.queryByText(/en réserve : montré/)).not.toBeInTheDocument();
    sendIn(/^Dracaufeu/);
    fireEvent.click(screen.getByRole("checkbox", { name: "Auto : le site joue le champion" }));
    adjustHp(first, 0);
    expect(logText()).toContain(`${hidden} entre en combat.`);
    expect(screen.getByRole("group", { name: `${hidden} (joué par le site)` })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Le champion choisit le Pokémon qui entre en combat" })).not.toBeInTheDocument();
  });

  it("is fought at the hour of the table, the champion with its forms of the night, and who camps stays aside (V0, step 5)", async () => {
    const nameOf = (id: string) => FIGHTERS_BY_ID.get(id)!.nameFr;
    const clock = (label: string) => within(screen.getByRole("region", { name: "Heure de la table" })).getByRole("button", { name: `🕒 ${label}` });
    /** Lévy et Tatia with their whole team, in a simulation: their Roublenard changes with the hour. */
    const fightThem = async () => {
      cleanup();
      ({ tables, memberships } = await adapter.listTables(master.id));
      const challengers = await open();
      choose(/^Lévy et Tatia,/);
      fireEvent.change(challengers.getByRole("spinbutton", { name: "Badges pris en compte pour Iris" }), { target: { value: "8" } });
      const count = challengers.getByRole("spinbutton", { name: "Nombre de Pokémon d'Iris" });
      fireEvent.change(count, { target: { value: count.getAttribute("max") } });
      await launch();
    };
    await adapter.setTableClock(tableId, clockAt(1, 14));
    await fightThem();
    expect(clock("Jour 1, 14 h")).toBeInTheDocument();
    expect(foes()).toHaveLength(6);
    expect(foes()).toContain(nameOf("U828P"));
    expect(screen.getByText(/ · Jour · /)).toBeInTheDocument();

    // The night falls during the duel: they change there too.
    fireEvent.click(within(screen.getByRole("region", { name: "Heure de la table" })).getByRole("button", { name: "20 h" }));
    fireEvent.click(screen.getByRole("button", { name: "Mettre à cette heure" }));
    await waitFor(() => expect(screen.getByText(/ · Nuit · /)).toBeInTheDocument(), { timeout: 5000 });
    expect(logText()).toContain("La nuit tombe.");
    expect(foes()).toContain(nameOf("U828T"));
    expect(foes()).not.toContain(nameOf("U828P"));

    await fightThem();
    expect(clock("Jour 1, 20 h")).toBeInTheDocument();
    expect(foes()).toContain(nameOf("U828T"));
    expect(foes()).not.toContain(nameOf("U828P"));
    expect(screen.getByText(/ · Nuit · /)).toBeInTheDocument();

    // Iris eats at the camp: she takes part only if the game master ticks her.
    await adapter.addItem(tableId, irisId, "Miel", 1);
    await adapter.signIn("Joueur", "");
    await adapter.proposeCamp(tableId, irisId, { food: "Miel", effects: [], score: 50 });
    await adapter.signIn("Meneuse", "");
    await adapter.answerCamp(tableId, irisId, true);
    cleanup();
    const challengers = await open();
    const iris = challengers.getByRole("checkbox", { name: /^Iris · ⛺ au camp/ });
    expect(iris).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Lancer le duel" })).toBeDisabled();
    fireEvent.click(iris);
    expect(screen.getByRole("button", { name: "Lancer le duel" })).toBeEnabled();
  }, 30_000);
});
