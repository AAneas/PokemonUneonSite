import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useCallback, useEffect, useState } from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { TestPointerEvent } from "../components/pointerTesting";
import { loadItems } from "../data/itemsData";
import { giveLocalPokemon, localAccounts, tableOf, type TestAccount } from "../data/localTesting";
import { emptySheet } from "../domain/character";
import { trainerFight } from "../domain/combat/fightTesting";
import { ShopPanel } from "../shop/ShopPanel";
import type { Character, OwnedPokemon, Table, TableCharacter } from "../types";
import { currentUserSettings, setPcDisplay, setPcHeldItem, setPcSheets, setTeamCard } from "../userData";
import PcWindow from "./PcWindow";

// The Centre Pokémon, entered from the page of the table, and the PC (slice 4; decisions of 31/12/2026), on the local adapter: the
// team healed, a Pokémon of the team and one of the PC that change places, what they hold, the closed Balls, who may do it and when.

const SLOW = { timeout: 8000 };
const MASTER = "Meneuse";
const PLAYER = "Joueur d'Iris";

describe("the Centre Pokémon and the PC", () => {
  let accounts: Record<string, TestAccount>;
  let tableId: string;
  let iris: Character;

  const master = () => accounts[MASTER].adapter;
  const sheet = async () => (await master().listTableCharacters(tableId)).find((one): one is Character & { full: true; active: boolean } => one.id === iris.id && one.full)!;
  const named = async (nickname: string) => (await sheet()).pokemon.find((one) => one.nickname === nickname)!;
  /** The team in its order, the PC, and the closed Balls. */
  const places = async () => {
    const { pokemon } = await sheet();
    const names = (kept: (one: OwnedPokemon) => boolean) => pokemon.filter(kept).map((one) => one.nickname);
    return { team: names((one) => one.slot !== null), pc: names((one) => one.slot === null && !one.sealed), balls: names((one) => one.sealed === true) };
  };

  beforeAll(async () => {
    localStorage.clear();
    await loadItems();
    accounts = await localAccounts(MASTER, PLAYER);
    const made = await tableOf(accounts, MASTER, { [PLAYER]: { name: "Iris", pokemonId: "U1", nickname: "Bulbi" } });
    tableId = made.tableId;
    iris = made.characters.Iris;
    const others: Array<Partial<OwnedPokemon> & Pick<OwnedPokemon, "formId" | "slot">> = [
      { formId: "U4", slot: 2, nickname: "Sala", heldItem: "Baie Oran" },
      { formId: "U7", slot: null, nickname: "Cara", level: 12 },
      { formId: "U25", slot: null, nickname: "Pika", level: 30 },
      { formId: "U10", slot: null, nickname: "Chenille", sealed: true },
    ];
    others.forEach((one, index) => giveLocalPokemon(iris.id, { createdAt: new Date(Date.UTC(2026, 11, 20 + index)).toISOString(), ...one }));
  });
  beforeEach(() => {
    setPcDisplay({ pcView: "list", pcPictures: true });
    setPcHeldItem(null);
    setPcSheets({ pcCard: "jeu", pcStats: "tableau" });
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
  afterAll(() => localStorage.clear());

  /** The page of the table: it reads its characters again after each change, and with each event of the journal. */
  function Page({ who, version }: { who: string; version: number }) {
    const { adapter, user } = accounts[who];
    const [table, setTable] = useState<Table | null>(null);
    const [characters, setCharacters] = useState<TableCharacter[] | null>(null);
    const read = useCallback(async () => {
      setTable((await adapter.listTables(user.id)).tables[0]);
      setCharacters(await adapter.listTableCharacters(tableId));
    }, [adapter, user.id]);
    useEffect(() => { void read(); }, [read, version]);
    return table && <ShopPanel adapter={adapter} table={table} master={who === MASTER} userId={user.id} characters={characters} version={version} onMoved={read} onTraded={() => { void read(); }} />;
  }
  /** Enters the Centre Pokémon of the zone of the table, the page of the game master open elsewhere. */
  const enter = async (who = PLAYER) => {
    await master().listTableEvents(0, null);
    const page = render(<Page who={who} version={0} />);
    fireEvent.click(await screen.findByRole("button", { name: "💖 Centre Pokémon" }, SLOW));
    await screen.findByRole("dialog", { name: /Centre Pokémon/ }, SLOW);
    let version = 0;
    return { news: () => page.rerender(<Page who={who} version={(version += 1)} />) };
  };
  const center = () => within(screen.getByRole("dialog", { name: /Centre Pokémon|PC/ }));
  const team = () => within(center().getByRole("list", { name: "Pokémon de l'équipe" }));
  const pc = () => within(center().getByRole("list", { name: "Pokémon du PC" }));
  const button = (name: string) => center().getByRole("button", { name });
  const said = (text: string) => center().findByText(text, {}, SLOW);

  it("heals the team at the Centre Pokémon of the zone, for its player", async () => {
    await master().setPokemonHp(tableId, (await named("Bulbi")).id, 0, "Bulbi");
    await master().updatePokemon(tableId, (await named("Sala")).id, { status: "Poison" });
    await enter();
    expect(screen.getByRole("dialog", { name: "💖 Centre Pokémon 🌿 Bourg Saint Fines-Herbes" })).toBeInTheDocument();
    expect(center().getByText("2 Pokémon de l'équipe ont besoin de soins.")).toBeInTheDocument();
    expect(team().getByRole("img", { name: "K.O." })).toBeInTheDocument();
    fireEvent.click(button("💖 Soigner l'équipe"));
    expect(await said("Toute l'équipe est soignée.")).toHaveAttribute("role", "status");
    expect(center().getByText("Toute l'équipe est en pleine forme.")).toBeInTheDocument();
    expect(button("💖 Soigner l'équipe")).toBeDisabled();
    expect(team().queryByRole("img", { name: "K.O." })).toBeNull();
    expect((await sheet()).pokemon.filter((one) => one.hp !== null || one.status !== null)).toEqual([]);
  }, 20_000);

  it("shows the team and the PC side by side, and the whole sheet of each one chosen", async () => {
    await enter();
    expect(center().getByRole("heading", { name: "👥 Équipe (2 / 6)" })).toBeInTheDocument();
    expect(center().getByRole("heading", { name: "💻 PC (2)" })).toBeInTheDocument();
    expect(center().getByText("Choisissez un Pokémon de l'équipe, un du PC, ou un de chaque pour les intervertir ; ou faites-les glisser.")).toBeInTheDocument();
    for (const name of ["💻 Envoyer au PC", "🔁 Intervertir", "👥 Prendre dans l'équipe"]) expect(button(name)).toBeDisabled();
    fireEvent.click(team().getByRole("button", { name: /Bulbi/ }));
    fireEvent.click(pc().getByRole("button", { name: /Cara/ }));
    expect(center().getByRole("region", { name: "Résumé : Bulbi" })).toHaveTextContent("Espèce : Bulbizarre");
    const cara = within(center().getByRole("region", { name: "Résumé : Cara" }));
    // Only read: it is changed on the sheet of its trainer.
    expect(cara.queryByRole("button", { name: /Modifier|Faire monter/ })).toBeNull();
    for (const name of ["💻 Envoyer au PC", "🔁 Intervertir", "👥 Prendre dans l'équipe"]) expect(button(name)).toBeEnabled();
    expect(center().getByText("Bulbi ⇄ Cara : leurs fiches sont plus bas.")).toBeInTheDocument();
    // A second click no longer chooses it.
    fireEvent.click(pc().getByRole("button", { name: /Cara/ }));
    expect(center().queryByRole("region", { name: "Résumé : Cara" })).toBeNull();
    expect(center().getByText("Bulbi : sa fiche est plus bas.")).toBeInTheDocument();
  }, 20_000);

  it("takes a Pokémon of the PC, sends one there, and makes two change places", async () => {
    const { news } = await enter();
    fireEvent.click(pc().getByRole("button", { name: /Pika/ }));
    fireEvent.click(button("👥 Prendre dans l'équipe"));
    expect(await said("Pika rejoint l'équipe.")).toBeInTheDocument();
    expect(await places()).toEqual({ team: ["Bulbi", "Sala", "Pika"], pc: ["Cara"], balls: ["Chenille"] });
    fireEvent.click(team().getByRole("button", { name: /Bulbi/ }));
    fireEvent.click(pc().getByRole("button", { name: /Cara/ }));
    fireEvent.click(button("🔁 Intervertir"));
    expect(await said("Cara rejoint l'équipe à la place de Bulbi, qui est au PC.")).toBeInTheDocument();
    expect(await places()).toEqual({ team: ["Cara", "Sala", "Pika"], pc: ["Bulbi"], balls: ["Chenille"] });
    // The page read again shows the same.
    news();
    fireEvent.click(team().getByRole("button", { name: /Cara/ }));
    fireEvent.click(button("💻 Envoyer au PC"));
    expect(await said("Cara est au PC.")).toBeInTheDocument();
    fireEvent.click(team().getByRole("button", { name: /Pika/ }));
    fireEvent.click(button("💻 Envoyer au PC"));
    expect(await said("Pika est au PC.")).toBeInTheDocument();
    // The last one stays, unless another takes its place.
    fireEvent.click(team().getByRole("button", { name: /Sala/ }));
    expect(button("💻 Envoyer au PC")).toBeDisabled();
    expect(center().getByText("Il faut garder au moins un Pokémon dans l'équipe : choisissez aussi celui du PC qui prend sa place.")).toBeInTheDocument();
    fireEvent.click(pc().getByRole("button", { name: /Bulbi/ }));
    expect(button("🔁 Intervertir")).toBeEnabled();
    fireEvent.click(button("👥 Prendre dans l'équipe"));
    expect(await said("Bulbi rejoint l'équipe.")).toBeInTheDocument();
    expect(await places()).toEqual({ team: ["Sala", "Bulbi"], pc: ["Cara", "Pika"], balls: ["Chenille"] });
  }, 30_000);

  it("asks what becomes of the object it holds, until « Toujours effectuer ce choix » is ticked", async () => {
    await enter();
    const question = () => within(screen.getByRole("alertdialog", { name: "Sala tient un objet : 🫐 Baie Oran" }));
    const send = (name: RegExp) => {
      fireEvent.click(team().getByRole("button", { name }));
      fireEvent.click(button("💻 Envoyer au PC"));
    };
    send(/Sala/);
    // Escape goes back to the window; so does « Annuler ».
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    fireEvent.click(button("💻 Envoyer au PC"));
    fireEvent.click(question().getByRole("button", { name: "Annuler" }));
    expect((await places()).team).toEqual(["Sala", "Bulbi"]);
    fireEvent.click(button("💻 Envoyer au PC"));
    fireEvent.click(question().getByRole("button", { name: "Il garde l'objet" }));
    expect(await said("Sala est au PC.")).toBeInTheDocument();
    expect((await named("Sala")).heldItem).toBe("Baie Oran");
    expect(center().queryByText(/sans demander/)).toBeNull();

    // Taken back, then sent again by an exchange: this time for good.
    fireEvent.click(pc().getByRole("button", { name: /Sala/ }));
    fireEvent.click(button("👥 Prendre dans l'équipe"));
    await said("Sala rejoint l'équipe.");
    fireEvent.click(team().getByRole("button", { name: /Sala/ }));
    fireEvent.click(pc().getByRole("button", { name: /Cara/ }));
    fireEvent.click(button("🔁 Intervertir"));
    fireEvent.click(question().getByRole("checkbox", { name: "Toujours effectuer ce choix" }));
    fireEvent.click(question().getByRole("button", { name: "L'objet revient au sac" }));
    expect(await said("Cara rejoint l'équipe à la place de Sala, qui est au PC. Baie Oran revient dans le sac.")).toBeInTheDocument();
    expect((await named("Sala")).heldItem).toBeNull();
    expect((await sheet()).items).toEqual([{ item: "Baie Oran", quantity: 1 }]);

    // No longer asked, for any Pokémon; until the user wants it again.
    await accounts[PLAYER].adapter.holdItem(tableId, (await named("Cara")).id, "Baie Oran", "Cara");
    cleanup();
    await enter();
    expect(center().getByText(/^Objet d'un Pokémon envoyé au PC : il revient au sac, sans demander\./)).toBeInTheDocument();
    send(/Cara/);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(await said("Cara est au PC. Baie Oran revient dans le sac.")).toBeInTheDocument();
    fireEvent.click(button("Demander à chaque fois"));
    expect(center().queryByText(/sans demander/)).toBeNull();
    expect(await places()).toEqual({ team: ["Bulbi"], pc: expect.arrayContaining(["Sala", "Cara", "Pika"]) as string[], balls: ["Chenille"] });
  }, 30_000);

  it("sends a closed Ball to the PC without the Capstick; from there its Pokémon comes in the team", async () => {
    await enter();
    const balls = within(center().getByRole("heading", { name: "🔒 Balls fermées (1)" }).parentElement!);
    expect(balls.getByText(/Une fois au PC, ils peuvent rejoindre l'équipe\./)).toBeInTheDocument();
    fireEvent.click(balls.getByRole("button", { name: "Envoyer au PC : Chenille" }));
    expect(await said("Chenille est au PC.")).toBeInTheDocument();
    expect(center().queryByRole("heading", { name: /Balls fermées/ })).toBeNull();
    fireEvent.click(pc().getByRole("button", { name: /Chenille/ }));
    fireEvent.click(button("👥 Prendre dans l'équipe"));
    expect(await said("Chenille rejoint l'équipe.")).toBeInTheDocument();
    expect(await places()).toMatchObject({ team: ["Bulbi", "Chenille"], balls: [] });
  }, 20_000);

  it("waits for a game master, for the end of a fight, and for the table to come back; tells what the base refuses", async () => {
    const { news } = await enter();
    const ready = () => ["💻 Envoyer au PC", "🔁 Intervertir", "👥 Prendre dans l'équipe"].filter((name) => !(button(name) as HTMLButtonElement).disabled);
    fireEvent.click(team().getByRole("button", { name: /Chenille/ }));
    fireEvent.click(pc().getByRole("button", { name: /Pika/ }));
    expect(ready()).toHaveLength(3);

    // A game master who left: nothing goes on; what they come back for does.
    const presence = localStorage.getItem("capture-styler.presence")!;
    localStorage.setItem("capture-styler.presence", "{}");
    // Before the page knows it, the base refuses.
    fireEvent.click(button("🔁 Intervertir"));
    expect(await center().findByRole("alert", {}, SLOW)).toHaveTextContent("Aucun meneur de la table n'est connecté : le Centre Pokémon attend son retour.");
    news();
    expect(await said("Aucun meneur de la table n'est connecté : les soins et le PC attendent son retour.")).toBeInTheDocument();
    expect(ready()).toEqual([]);
    localStorage.setItem("capture-styler.presence", presence);
    news();
    await waitFor(() => expect(ready()).toHaveLength(3), SLOW);

    const [{ id, version }] = await master().startBattles(tableId, [trainerFight(iris)]);
    news();
    expect(await said("Ce personnage est en combat : les soins et le PC attendent la fin du combat.")).toBeInTheDocument();
    expect(ready()).toEqual([]);
    fireEvent.click(button("Fermer"));
    expect(await screen.findByText("Iris est en combat : ce personnage y entrera après.", {}, SLOW)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "💖 Centre Pokémon" })).toBeDisabled();
    await master().closeBattle(id, version);
    news();
    await waitFor(() => expect(screen.getByRole("button", { name: "💖 Centre Pokémon" })).toBeEnabled(), SLOW);

    fireEvent.click(screen.getByRole("button", { name: "💖 Centre Pokémon" }));
    await screen.findByRole("dialog", { name: /Centre Pokémon/ }, SLOW);
    await master().setTableZone(tableId, "V2");
    news();
    expect(await said("La table a quitté cette zone.")).toBeInTheDocument();
    fireEvent.click(button("Fermer"));
    // The Métropole of the zone V2 has merchants, and no Centre Pokémon.
    expect(screen.queryByRole("button", { name: "💖 Centre Pokémon" })).toBeNull();
    await master().setTableZone(tableId, "V1");
  }, 30_000);

  it("waits for a game master to move the clock while the character camps, but not for the game master (V0, step 5)", async () => {
    await master().updateCharacter(tableId, iris.id, { capstick: true, capstickUpgrades: 4 });
    for (const item of ["Tente", "Miel"]) await master().addItem(tableId, iris.id, item, 1);
    const { news } = await enter();
    const ready = () => ["💻 Envoyer au PC", "🔁 Intervertir", "👥 Prendre dans l'équipe"].filter((name) => !(button(name) as HTMLButtonElement).disabled);
    fireEvent.click(team().getByRole("button", { name: /Chenille/ }));
    fireEvent.click(pc().getByRole("button", { name: /Pika/ }));
    expect(ready()).toHaveLength(3);
    await accounts[PLAYER].adapter.proposeCamp(tableId, iris.id, { food: "Miel", effects: [], score: 50 });
    await master().answerCamp(tableId, iris.id, true);
    news();
    expect(await said("⛺ Ce personnage campe : les soins et le PC attendent que le meneur avance l'heure.")).toBeInTheDocument();
    expect(ready()).toEqual([]);
    fireEvent.click(button("Fermer"));
    expect(await screen.findByText("⛺ Iris campe : ce personnage y entrera quand le meneur aura avancé l'heure.", {}, SLOW)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "💖 Centre Pokémon" })).toBeDisabled();
    cleanup();

    // The PC alone, with the Capstick.
    const alone = (who: string, character: Character) => (
      <PcWindow adapter={accounts[who].adapter} tableId={tableId} character={character} master={who === MASTER} onChanged={() => undefined} onClose={() => undefined} />
    );
    const window = render(alone(PLAYER, await sheet()));
    expect(await said("⛺ Ce personnage campe : le PC attend que le meneur avance l'heure.")).toBeInTheDocument();
    window.rerender(alone(MASTER, await sheet()));
    await waitFor(() => expect(center().queryByText(/campe/)).toBeNull(), SLOW);
    await master().setTableClock(tableId, null);
    window.rerender(alone(PLAYER, await sheet()));
    await waitFor(() => expect(center().queryByText(/campe/)).toBeNull(), SLOW);
    await master().updateCharacter(tableId, iris.id, { capstick: false, capstickUpgrades: 0 });
  }, 20_000);

  it("lets a game master of the table exchange the Pokémon of a player there", async () => {
    await enter(MASTER);
    // A game master sees the statistics.
    fireEvent.click(pc().getByRole("button", { name: /Pika/ }));
    expect(within(center().getByRole("region", { name: "Résumé : Pika" })).getByRole("button", { name: /^Affichage des statistiques/ })).toBeInTheDocument();
    fireEvent.click(team().getByRole("button", { name: /Chenille/ }));
    fireEvent.click(button("🔁 Intervertir"));
    await said("Pika rejoint l'équipe à la place de Chenille, qui est au PC.");
    expect((await places()).team).toEqual(["Bulbi", "Pika"]);
    // They may empty the team, which a player may not; then the character takes one back.
    for (const name of ["Bulbi", "Pika"]) {
      fireEvent.click(team().getByRole("button", { name: new RegExp(name) }));
      expect(button("💻 Envoyer au PC")).toBeEnabled();
      fireEvent.click(button("💻 Envoyer au PC"));
      await said(`${name} est au PC.`);
    }
    expect((await places()).team).toEqual([]);
    for (const name of ["Bulbi", "Pika"]) {
      fireEvent.click(pc().getByRole("button", { name: new RegExp(name) }));
      fireEvent.click(button("👥 Prendre dans l'équipe"));
      await said(`${name} rejoint l'équipe.`);
    }
    expect((await places()).team).toEqual(["Bulbi", "Pika"]);
  }, 20_000);

  it("opens the PC alone with the Capstick: it sends there, and brings back once upgraded at the Centre Ranger 8", async () => {
    const open = async (changes: { capstick: boolean; capstickUpgrades: number }) => {
      await master().updateCharacter(tableId, iris.id, changes);
      cleanup();
      render(<PcWindow adapter={accounts[PLAYER].adapter} tableId={null} character={await sheet()} master={false} onChanged={() => undefined} onClose={() => undefined} />);
      await waitFor(() => expect(team().getAllByRole("button")).toHaveLength(2), SLOW);
    };
    await open({ capstick: true, capstickUpgrades: 3 });
    expect(center().queryByRole("region", { name: "Soins" })).toBeNull();
    fireEvent.click(team().getByRole("button", { name: /Pika/ }));
    fireEvent.click(pc().getByRole("button", { name: /Cara/ }));
    expect(button("🔁 Intervertir")).toBeDisabled();
    expect(button("👥 Prendre dans l'équipe")).toBeDisabled();
    expect(center().getByText("Le Capstick envoie au PC ; pour en ramener un Pokémon, il faut un Centre Pokémon, ou l'amélioration du Centre Ranger 8.")).toBeInTheDocument();

    // Away from a Centre Pokémon too, a player waits for a game master, and for the end of a fight: told before any click.
    const seen = localStorage.getItem("capture-styler.presence")!;
    const readAgain = () => fireEvent(document, new Event("visibilitychange"));
    localStorage.setItem("capture-styler.presence", "{}");
    readAgain();
    expect(await said("Aucun meneur n'est connecté : le PC attend son retour.")).toBeInTheDocument();
    expect(button("💻 Envoyer au PC")).toBeDisabled();
    localStorage.setItem("capture-styler.presence", seen);
    const [{ id, version }] = await master().startBattles(tableId, [trainerFight(iris)]);
    readAgain();
    expect(await said("Ce personnage est en combat : le PC attend la fin du combat.")).toBeInTheDocument();
    expect(button("💻 Envoyer au PC")).toBeDisabled();
    await master().closeBattle(id, version);
    readAgain();
    await waitFor(() => expect(button("💻 Envoyer au PC")).toBeEnabled(), SLOW);

    fireEvent.click(button("💻 Envoyer au PC"));
    expect(await said("Pika est au PC.")).toBeInTheDocument();
    expect((await places()).team).toEqual(["Bulbi"]);
    await accounts[PLAYER].adapter.takePokemon(null, (await named("Pika")).id, null, false).then(() => undefined, (refusal: Error) => expect(refusal.message).toMatch(/amélioré au Centre Ranger 8/));

    await master().updateCharacter(tableId, iris.id, { capstick: true, capstickUpgrades: 4 });
    await accounts[PLAYER].adapter.takePokemon(null, (await named("Cara")).id, null, false);
    await open({ capstick: true, capstickUpgrades: 4 });
    fireEvent.click(team().getByRole("button", { name: /Cara/ }));
    fireEvent.click(pc().getByRole("button", { name: /Pika/ }));
    fireEvent.click(button("🔁 Intervertir"));
    expect(await said("Pika rejoint l'équipe à la place de Cara, qui est au PC.")).toBeInTheDocument();
    await master().updateCharacter(tableId, iris.id, { capstick: false, capstickUpgrades: 0 });
  }, 20_000);

  it("exchanges the Pokémon of an NPC anywhere, for its game master; a whole team asks who leaves it", async () => {
    const draft = await master().createCharacter({ npc: true, tableId });
    await master().saveCharacter(draft.id, { ...emptySheet(tableId), name: "Garde", starter: { pokemonId: "U1", nickname: "G1", sex: "f", shiny: false } });
    await master().completeCharacter(draft.id, { 5: ["Charge"] });
    for (const slot of [2, 3, 4, 5, 6]) giveLocalPokemon(draft.id, { formId: "U4", slot, nickname: `G${slot}` });
    giveLocalPokemon(draft.id, { formId: "U7", slot: null, nickname: "Réserve" });
    const guard = async () => (await master().listTableCharacters(tableId)).find((one): one is Character & { full: true; active: boolean } => one.id === draft.id)!;
    const onChanged = vi.fn();
    const onClose = vi.fn();
    const given = await guard();
    render(
      <PcWindow adapter={master()} tableId={tableId} character={given} master first={given.pokemon.find((one) => one.nickname === "Réserve")!.id} onChanged={onChanged} onClose={onClose} />,
    );
    expect(await center().findByRole("region", { name: "Résumé : Réserve" }, SLOW)).toBeInTheDocument();
    expect(center().getByRole("heading", { name: "👥 Équipe (6 / 6)" })).toBeInTheDocument();
    expect(center().getByText("L'équipe est complète : choisissez aussi le Pokémon qui part au PC.")).toBeInTheDocument();
    expect(button("👥 Prendre dans l'équipe")).toBeDisabled();
    fireEvent.click(team().getByRole("button", { name: /G3/ }));
    fireEvent.click(button("🔁 Intervertir"));
    expect(await said("Réserve rejoint l'équipe à la place de G3, qui est au PC.")).toBeInTheDocument();
    // The page is told, and the window shows it before the page gives it back.
    expect(onChanged).toHaveBeenCalledWith(expect.objectContaining({ id: draft.id }));
    expect(team().getAllByRole("button").map((tile) => tile.querySelector(".team-view-tile-name")!.textContent)).toEqual(["G1", "G2", "Réserve", "G4", "G5", "G6"]);
    expect((await guard()).pokemon.find((one) => one.nickname === "G3")!.slot).toBeNull();
    fireEvent.click(button("Fermer"));
    expect(onClose).toHaveBeenCalledTimes(1);
  }, 20_000);

  it("drags one of the team to a place of the PC, and one of the PC to a place of the team; each list in the order wanted", async () => {
    await master().setPokemonHp(tableId, (await named("Bulbi")).id, null, "Bulbi");
    await enter();
    const order = () => ({
      team: team().getAllByRole("button").map((tile) => tile.querySelector(".team-view-tile-name")!.textContent),
      pc: pc().getAllByRole("button").map((tile) => tile.querySelector(".team-view-tile-name")!.textContent),
    });
    vi.stubGlobal("PointerEvent", TestPointerEvent);
    // jsdom draws nothing: the team is on the left, the PC on the right, a tile every 100 pixels.
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function box(this: Element) {
      const at = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top }) as DOMRect;
      const panel = this.closest(".pc-team") ? 0 : this.closest(".pc-stored") ? 1000 : null;
      if (panel === null) return at(0, 0, 0, 0);
      const line = this.closest("li");
      return this.matches(".team-view-tile") && line ? at(panel, 100 * [...line.parentElement!.children].indexOf(line), 90, 90) : at(panel, 0, 900, 900);
    });
    const drag = (tile: HTMLElement, x: number, y: number) => {
      fireEvent.pointerDown(tile, { pointerId: 1, button: 0, clientX: 5, clientY: 5 });
      fireEvent.pointerMove(window, { pointerId: 1, clientX: x, clientY: y });
      return () => fireEvent.pointerUp(window, { pointerId: 1, clientX: x, clientY: y });
    };
    const start = order();
    expect(start.team.length).toBe(2);
    expect(start.pc.length).toBeGreaterThan(1);

    // Its own list, the order of the team then that of the PC: saved, and kept in the window opened again.
    drag(team().getAllByRole("button")[1], 10, 10)();
    await waitFor(async () => expect((await places()).team).toEqual([...start.team].reverse()), SLOW);
    drag(pc().getAllByRole("button")[start.pc.length - 1], 1010, 10)();
    const moved = [start.pc[start.pc.length - 1], ...start.pc.slice(0, -1)];
    await waitFor(async () => expect((await sheet()).pcOrder).toHaveLength(moved.length), SLOW);
    expect(order().pc).toEqual(moved);

    // To the second place of the PC; what is dragged is under the pointer, and the PC says that it may be dropped there.
    const gone = order().team[0]!;
    const drop = drag(team().getAllByRole("button")[0], 1010, 110);
    expect(document.querySelector(".pc-ghost")).not.toBeNull();
    expect(center().getByRole("region", { name: "PC" })).toHaveAttribute("data-drop", "over");
    drop();
    expect(document.querySelector(".pc-ghost")).toBeNull();
    await said(`${gone} est au PC.`);
    expect(order().pc).toEqual([moved[0], gone, ...moved.slice(1)]);
    // The last one of the team stays.
    drag(team().getAllByRole("button")[0], 1010, 10)();
    expect(center().getByRole("alert")).toHaveTextContent("Il faut garder au moins un Pokémon dans l'équipe.");

    // Back to the first place of the team; then dropped on its empty places, another comes last.
    drag(pc().getAllByRole("button")[1], 10, 10)();
    await said(`${gone} rejoint l'équipe.`);
    expect(order().team[0]).toBe(gone);
    const last = order().pc[0]!;
    drag(pc().getAllByRole("button")[0], 500, 500)();
    await said(`${last} rejoint l'équipe.`);
    expect(order().team).toHaveLength(3);
    expect(order().team[2]).toBe(last);
    fireEvent.click(team().getByRole("button", { name: new RegExp(last) }));
    fireEvent.click(button("💻 Envoyer au PC"));
    await said(`${last} est au PC.`);
    // Out of « Mon ordre », one is dragged away only.
    fireEvent.change(center().getByRole("combobox", { name: "Trier par" }), { target: { value: "name" } });
    const sorted = order().pc;
    drag(pc().getAllByRole("button")[1], 1010, 10)();
    expect(order().pc).toEqual(sorted);
  }, 30_000);

  it("shares the width between the two sheets with the bar between them, and keeps the choice", async () => {
    vi.stubGlobal("PointerEvent", TestPointerEvent);
    await enter();
    const bar = () => center().getByRole("separator", { name: "Largeur des deux fiches" });
    fireEvent.click(team().getAllByRole("button")[0]);
    // One sheet alone: nothing to share.
    expect(center().queryByRole("separator")).toBeNull();
    fireEvent.click(pc().getAllByRole("button")[0]);
    expect(bar()).toHaveAttribute("aria-valuetext", "Équipe 50 %, PC 50 %");
    vi.spyOn(document.querySelector(".pc-chosen")!, "getBoundingClientRect").mockReturnValue({ left: 100, width: 1000 } as DOMRect);
    vi.spyOn(bar(), "getBoundingClientRect").mockReturnValue({ left: 494, width: 12 } as DOMRect);
    const drag = (to: number) => {
      fireEvent.pointerDown(bar(), { pointerId: 1, button: 0, clientX: 502 });
      fireEvent.pointerMove(bar(), { pointerId: 1, clientX: to });
      fireEvent.pointerUp(bar(), { pointerId: 1, clientX: to });
      fireEvent.pointerMove(bar(), { pointerId: 1, clientX: 0 });
      return bar().getAttribute("aria-valuenow");
    };
    expect(drag(702)).toBe("60");
    expect(document.querySelector<HTMLElement>(".pc-chosen")!.style.getPropertyValue("--pc-team")).toBe("60.00fr");
    // Each keeps room enough to be read.
    expect(drag(0)).toBe("26");
    expect(drag(2000)).toBe("74");
    fireEvent.keyDown(bar(), { key: "ArrowLeft" });
    expect(bar()).toHaveAttribute("aria-valuenow", "72");
    // Kept from one Pokémon to the next.
    fireEvent.click(team().getAllByRole("button")[0]);
    fireEvent.click(team().getAllByRole("button")[1]);
    expect(bar()).toHaveAttribute("aria-valuenow", "72");
    cleanup();
    await enter();
    fireEvent.click(team().getAllByRole("button")[0]);
    fireEvent.click(pc().getAllByRole("button")[0]);
    expect(bar()).toHaveAttribute("aria-valuenow", "72");
    fireEvent.doubleClick(bar());
    // Right in the middle.
    expect(bar()).toHaveAttribute("aria-valuetext", "Équipe 50 %, PC 50 %");
    expect(localStorage.getItem("uneon.pc.partage")).toBe("0.5");
    localStorage.removeItem("uneon.pc.partage");
  }, 20_000);

  it("shows the Pokémon chosen in the look of the PC, whatever that of the sheets of the characters", async () => {
    setTeamCard("D");
    await enter(MASTER);
    const look = (value: string) => fireEvent.change(center().getByRole("combobox", { name: "Disposition des fiches du PC" }), { target: { value } });
    const [first] = team().getAllByRole("button");
    const nickname = first.querySelector(".team-view-tile-name")!.textContent!;
    fireEvent.click(first);
    fireEvent.click(pc().getAllByRole("button")[0]);
    expect(center().getAllByRole("region", { name: /^Résumé/ })).toHaveLength(2);
    for (const view of ["B", "C", "D", "fiches"]) {
      look(view);
      const card = within(center().getByRole("article", { name: nickname }));
      expect(card.queryByRole("button", { name: /Modifier|Faire monter|Faire tenir/ })).toBeNull();
    }
    look("tableau");
    expect(within(center().getByRole("table")).getAllByRole("row")).toHaveLength(3);
    look("jeu");
    fireEvent.click(center().getAllByRole("button", { name: "Affichage des statistiques : tableau" })[0]);
    expect(currentUserSettings()).toMatchObject({ teamCard: "D", pcCard: "jeu", pcStats: "barres" });
    expect(currentUserSettings().teamStats ?? "tableau").toBe("tableau");
  }, 20_000);

  it("finds, sorts and filters the Pokémon of the PC; Escape closes the menu of the types alone", async () => {
    await enter();
    const listed = () => pc().getAllByRole("listitem").map((line) => line.querySelector(".team-view-tile-name")!.textContent);
    const sort = (value: string) => fireEvent.change(center().getByRole("combobox", { name: "Trier par" }), { target: { value } });
    // The latest caught first.
    sort("recent");
    expect(listed()).toEqual(["Chenille", "Cara", "Sala"]);
    sort("level");
    expect(listed()).toEqual(["Chenille", "Sala", "Cara"]);
    sort("name");
    expect(listed()).toEqual(["Cara", "Chenille", "Sala"]);
    sort("number");
    expect(listed()).toEqual(["Sala", "Cara", "Chenille"]);
    sort("old");
    expect(listed()).toEqual(["Sala", "Cara", "Chenille"]);

    // By its nickname, or by its species in any language, near names too.
    const search = (value: string) => fireEvent.change(center().getByRole("searchbox", { name: "Chercher" }), { target: { value } });
    for (const query of ["cara", "Carapuce", "squirtle", "karapuss"]) {
      search(query);
      expect([query, listed()]).toEqual([query, ["Cara"]]);
    }
    search("mewtwo");
    expect(center().getByText("Aucun Pokémon ne correspond à ces filtres.")).toBeInTheDocument();
    search("");

    fireEvent.click(center().getByRole("button", { name: "Filtrer par type" }));
    fireEvent.click(center().getByRole("button", { name: "Aucun type" }));
    fireEvent.click(center().getByRole("button", { name: "Ténèbres" }));
    expect(listed()).toEqual(["Cara"]);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(center().queryByRole("group", { name: "Filtrer par type" })).toBeNull();
    expect(listed()).toEqual(["Cara"]);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  }, 20_000);
});
