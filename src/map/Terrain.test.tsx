import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { GameAdapter } from "../data/gameAdapter";
import { siteMap } from "../data/maps";
import { RpcError } from "../data/rpc";
import { trainerFight } from "../domain/combat/fightTesting";
import { MAP_MISSING } from "../domain/map/mapRules";
import { distance, isFree, tileAt } from "../domain/map/zoneMap";
import { SAVE_MS } from "./Terrain";
import { IRIS, MASTER, NOE, SLOW, terrainStage } from "./terrainTesting";

// The map of the zone on the page of the table (V0, step 7), on the local adapter: who stands where, the walks of a player, the places
// where they lead, the first step in the tall grass, the Pokémon in sight, what a game master puts, sets and opens, a fight, who waits.
// What a character does with the wild Pokémon and the object on the ground: Terrain.wild.test.tsx.

describe("the map of the zone on the page of the table", () => {
  const { stage, accounts, characters, told: { opened, scanned, seen }, master, places, kept, put, Page, open, token, spotOf, click, press, place, stands, met, inSight, menu, last, end, leaveMaster } = terrainStage();

  it("shows the places of the zone, and the characters of the players where they come in", async () => {
    await open(IRIS, /Bourg Saint Fines-Herbes/);
    const map = siteMap("V1");
    for (const place of map.places.filter((one) => one.look !== "panneau")) expect(screen.getByRole("button", { name: place.name }), place.name).toBeInTheDocument();
    for (const name of ["Iris", "Noé"]) expect(isFree(map, spotOf(token(name))), name).toBe(true);
    expect(spotOf(token("Iris"))).not.toEqual(spotOf(token("Noé")));
    // An NPC is nowhere until a game master puts it somewhere.
    expect(token("Garde")).toBeUndefined();
    expect(token("Iris")).toHaveClass("is-self");
    // What only a game master does.
    for (const label of ["Météo", "Déplacer"]) expect(screen.queryByLabelText(label)).toBeNull();
    expect(screen.queryByRole("button", { name: "Modifier la carte" })).toBeNull();
  });

  it("walks to the entrance of the place clicked, which then opens", async () => {
    await put([[characters.Iris, { x: 21, y: 15 }]], "V1");
    const player = await open(IRIS, /Bourg Saint Fines-Herbes/);
    await stands("Iris", { x: 21, y: 15 });
    // A building, in front of its door.
    place("Marché");
    expect(spotOf(token("Iris"))).toEqual({ x: 26, y: 13 });
    expect(opened).toHaveBeenLastCalledWith({ kind: "shop", shop: "Marché" }, characters.Iris.id);
    place("Centre Pokémon");
    expect(spotOf(token("Iris"))).toEqual({ x: 15, y: 13 });
    expect(opened).toHaveBeenLastCalledWith({ kind: "center" }, characters.Iris.id);
    // A sign, beside it: nothing opens but what it says.
    place("Panneau");
    expect(distance(spotOf(token("Iris")), siteMap("V1").places.find((one) => one.look === "panneau")!)).toBe(1);
    const sign = within(screen.getByRole("group", { name: "🪧 Panneau" }));
    expect(sign.getByText("Nord : Plaine Conscience, menant à Forêt Alizé.")).toBeInTheDocument();
    fireEvent.click(sign.getByRole("button", { name: "Fermer" }));
    expect(screen.queryByRole("group", { name: "🪧 Panneau" })).toBeNull();
    // An area, at its nearest tile; the way out is one.
    place("Parc");
    expect(spotOf(token("Iris"))).toEqual({ x: 11, y: 26 });
    place("Plaine Conscience");
    expect(spotOf(token("Iris"))).toEqual({ x: 20, y: 0 });
    const exit = within(screen.getByRole("group", { name: "⬆️ Plaine Conscience" }));
    expect(exit.getByText("C'est un meneur qui y mène la table.")).toBeInTheDocument();
    expect(exit.queryByRole("button", { name: /Y mener la table/ })).toBeNull();
    expect(opened).toHaveBeenCalledTimes(2);
    await kept(characters.Iris.id, { x: 20, y: 0 }, "V1");
    // She cannot walk: what she clicks opens at once, and she stays where she is.
    const back = leaveMaster();
    player.news();
    await screen.findByText("Aucun meneur n'est connecté : il faut attendre son retour.", { selector: ".hint" }, SLOW);
    place("Marché");
    expect(opened).toHaveBeenCalledTimes(3);
    expect(spotOf(token("Iris"))).toEqual({ x: 20, y: 0 });
    back();
  });

  it("walks with the arrows and with a click, never through a wall, and keeps the last place only", async () => {
    await put([[characters.Iris, { x: 21, y: 15 }]], "V1");
    await open(IRIS, /Bourg Saint Fines-Herbes/);
    await waitFor(() => expect(spotOf(token("Iris"))).toEqual({ x: 21, y: 15 }), SLOW);
    const moves = vi.spyOn(accounts[IRIS].adapter, "moveOnMap");
    press("ArrowDown");
    expect(spotOf(token("Iris"))).toEqual({ x: 21, y: 16 });
    // At the pace of a step, however fast the keyboard repeats it.
    press("ArrowDown");
    expect(spotOf(token("Iris"))).toEqual({ x: 21, y: 16 });
    await act(() => new Promise((resolve) => { setTimeout(resolve, 160); }));
    press("ArrowLeft");
    expect(spotOf(token("Iris"))).toEqual({ x: 20, y: 16 });
    await kept(characters.Iris.id, { x: 20, y: 16 }, "V1");
    click({ x: 30, y: 23 });
    expect(spotOf(token("Iris"))).toEqual({ x: 30, y: 23 });
    // On a house: in front of it, as near as one can.
    const house = siteMap("V1").places.find((one) => one.name === "Maison de Rose")!;
    click({ x: house.x + 1, y: house.y + 1 });
    const beside = spotOf(token("Iris"));
    expect(isFree(siteMap("V1"), beside)).toBe(true);
    await kept(characters.Iris.id, beside, "V1");
    // Sent once it stands still.
    expect(moves.mock.calls.length).toBeLessThanOrEqual(2);
    expect(SAVE_MS).toBeLessThan(1000);
  });

  it("meets nobody in the tall grass of a town without searching it", async () => {
    await put([[characters.Iris, { x: 31, y: 17 }]], "V1");
    await open(IRIS, /Bourg Saint Fines-Herbes/);
    await stands("Iris", { x: 31, y: 17 });
    click({ x: 37, y: 18 });
    expect(spotOf(token("Iris"))).toEqual({ x: 37, y: 18 });
    await kept(characters.Iris.id, { x: 37, y: 18 }, "V1");
    expect(await last()).toBeNull();
    expect(screen.getByRole("button", { name: "🌿 Fouiller les hautes herbes" })).toBeEnabled();
  });

  it("has a game master gather the group, put an NPC, take it away, and choose who moves", async () => {
    await open(MASTER, /Bourg Saint Fines-Herbes/);
    const who = screen.getByLabelText("Déplacer");
    expect([...who.querySelectorAll("option")].map((option) => option.textContent)).toEqual(["Personne", "👥 Tout le groupe", "Iris", "Noé", "Garde (PNJ, sur aucune carte)"]);
    // Nobody is chosen: a click moves nobody.
    const before = spotOf(token("Iris"));
    click({ x: 30, y: 14 });
    expect(spotOf(token("Iris"))).toEqual(before);
    fireEvent.change(who, { target: { value: "groupe" } });
    click({ x: 30, y: 14 });
    for (const name of ["Iris", "Noé"]) expect(distance(spotOf(token(name)), { x: 30, y: 14 }), name).toBeLessThanOrEqual(1);
    await kept(characters.Noé.id, spotOf(token("Noé")), "V1");
    // On a place: they are at its entrance at once, and it opens. Without anyone chosen, it opens all the same.
    place("Centre Pokémon");
    for (const name of ["Iris", "Noé"]) expect(distance(spotOf(token(name)), { x: 15, y: 13 }), name).toBeLessThanOrEqual(1);
    expect(opened).toHaveBeenLastCalledWith({ kind: "center" }, null);
    fireEvent.change(who, { target: { value: characters.Noé.id } });
    place("Marché");
    expect(spotOf(token("Noé"))).toEqual({ x: 26, y: 13 });
    expect(opened).toHaveBeenLastCalledWith({ kind: "shop", shop: "Marché" }, characters.Noé.id);
    await kept(characters.Noé.id, { x: 26, y: 13 }, "V1");
    fireEvent.change(who, { target: { value: "" } });
    place("Centre Pokémon");
    expect(opened).toHaveBeenLastCalledWith({ kind: "center" }, null);
    expect(spotOf(token("Noé"))).toEqual({ x: 26, y: 13 });
    fireEvent.change(who, { target: { value: characters.Garde.id } });
    click({ x: 25, y: 14 });
    await kept(characters.Garde.id, { x: 25, y: 14 }, "V1");
    await waitFor(() => expect(within(who).getByRole("option", { name: "Garde (PNJ)" })).toBeInTheDocument(), SLOW);
    // A click on someone takes them, another one lets them go.
    fireEvent.click(token("Iris"));
    expect(who).toHaveValue(characters.Iris.id);
    expect(token("Iris")).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(token("Iris"));
    expect(who).toHaveValue("");
    fireEvent.change(who, { target: { value: characters.Garde.id } });
    fireEvent.click(screen.getByRole("button", { name: "🚪 Retirer de la carte" }));
    await waitFor(() => expect(token("Garde")).toBeUndefined(), SLOW);
    expect((await places()).has(characters.Garde.id)).toBe(false);
  });

  it("has a game master set the weather, which everyone sees, and take the table to the next zone", async () => {
    await open(MASTER, /Bourg Saint Fines-Herbes/);
    fireEvent.change(screen.getByLabelText("Météo"), { target: { value: "Pluie" } });
    await waitFor(() => expect(document.querySelector(".terrain-weather")).toHaveAttribute("data-weather", "Pluie"), SLOW);
    cleanup();
    const player = await open(IRIS, /Bourg Saint Fines-Herbes.*Pluie/);
    await master().setTableWeather(stage.tableId, null);
    player.news();
    await waitFor(() => expect(document.querySelector(".terrain-weather")).toBeNull(), SLOW);
    cleanup();
    await open(MASTER, /Bourg Saint Fines-Herbes/);
    fireEvent.click(screen.getByRole("button", { name: "Plaine Conscience" }));
    fireEvent.click(screen.getByRole("button", { name: "👥 Y mener la table" }));
    await screen.findByRole("region", { name: /Plaine Conscience/ }, SLOW);
    // They come in from the zone they left.
    const { x, y } = siteMap("R1").arrivals.V1;
    expect(Math.abs(spotOf(token("Iris")).x - x) + Math.abs(spotOf(token("Iris")).y - y)).toBeLessThanOrEqual(1);
  });

  it("meets a wild Pokémon at the first step in the tall grass, then with a button", async () => {
    const map = siteMap("R1");
    await put([[characters.Iris, { x: 12, y: 29 }]]);
    await open(IRIS);
    await waitFor(() => expect(spotOf(token("Iris"))).toEqual({ x: 12, y: 29 }), SLOW);
    expect(screen.queryByRole("button", { name: /Fouiller les hautes herbes/ })).toBeNull();
    // Further in the grass: she stops at its edge. She runs away: she is back out of it, and the encounter still waits for her.
    click({ x: 6, y: 29 });
    expect(spotOf(token("Iris"))).toEqual({ x: 8, y: 29 });
    await met();
    const first = (await last())!;
    expect(first).toMatchObject({ state: "active", mandatory: true, spot: { x: 8, y: 29 } });
    await master().encounterAction(first.id, "escape");
    await kept(characters.Iris.id, { x: 9, y: 29 });
    cleanup();
    await open(IRIS);
    await waitFor(() => expect(spotOf(token("Iris"))).toEqual({ x: 9, y: 29 }), SLOW);
    click({ x: 6, y: 29 });
    expect(spotOf(token("Iris"))).toEqual({ x: 8, y: 29 });
    const wild = await met();
    expect(tileAt(map, spotOf(wild))?.id).toBe("hautes");
    expect(await last()).toMatchObject({ state: "active", place: "herbes", metBy: characters.Iris.id, spot: { x: 8, y: 29 } });
    await kept(characters.Iris.id, { x: 8, y: 29 });
    // The small menu of the wild Pokémon.
    fireEvent.click(wild);
    fireEvent.click(screen.getByRole("button", { name: "📱 Scanner" }));
    expect(scanned).toHaveBeenCalledOnce();
    // Until it ends, she neither walks, searches, nor goes to a place.
    expect(screen.getByRole("button", { name: "🌿 Fouiller les hautes herbes" })).toBeDisabled();
    expect(screen.getByText("🌿 Iris fait une rencontre : il faut attendre qu'elle se termine.", { selector: ".hint" })).toBeInTheDocument();
    press("ArrowRight");
    click({ x: 12, y: 29 });
    expect(spotOf(token("Iris"))).toEqual({ x: 8, y: 29 });
    await end();
    cleanup();
    await open(IRIS);
    await waitFor(() => expect(spotOf(token("Iris"))).toEqual({ x: 8, y: 29 }), SLOW);
    click({ x: 6, y: 29 });
    expect(spotOf(token("Iris"))).toEqual({ x: 6, y: 29 });
    await kept(characters.Iris.id, { x: 6, y: 29 });
    expect((await last())?.state).not.toBe("active");
    fireEvent.click(screen.getByRole("button", { name: "🌿 Fouiller les hautes herbes" }));
    await met();
    expect(await last()).toMatchObject({ state: "active", spot: { x: 6, y: 29 } });
    await end();
  });

  it("has the character of a player meet its first Pokémon of a Route, whoever moves it, and no NPC", async () => {
    await put([[characters.Noé, { x: 12, y: 29 }]]);
    await open(MASTER);
    await stands("Noé", { x: 12, y: 29 });
    const who = screen.getByLabelText("Déplacer");
    fireEvent.change(who, { target: { value: characters.Garde.id } });
    click({ x: 6, y: 30 });
    await kept(characters.Garde.id, { x: 6, y: 30 });
    expect((await last())?.state).not.toBe("active");
    fireEvent.change(who, { target: { value: characters.Noé.id } });
    click({ x: 6, y: 29 });
    await met();
    const first = (await last())!;
    expect(first).toMatchObject({ state: "active", mandatory: true, place: "herbes", metBy: characters.Noé.id, spot: { x: 8, y: 29 } });
    // Nobody takes him out of it, alone or with the group.
    click({ x: 12, y: 29 });
    expect(screen.getByRole("alert")).toHaveTextContent("🌿 Noé fait une rencontre : il faut attendre qu'elle se termine.");
    fireEvent.change(who, { target: { value: "groupe" } });
    click({ x: 12, y: 30 });
    await kept(characters.Iris.id, { x: 12, y: 30 });
    expect(spotOf(token("Noé"))).toEqual({ x: 8, y: 29 });
    // He runs away: he is back at the edge of the tall grass.
    await master().encounterAction(first.id, "escape");
    await kept(characters.Noé.id, { x: 9, y: 29 });
    cleanup();
    // Put beyond the tall grass, he does not go over it: what waits there stops him on his way.
    await put([[characters.Noé, { x: 12, y: 29 }]]);
    await open(MASTER);
    await stands("Noé", { x: 12, y: 29 });
    fireEvent.change(screen.getByLabelText("Déplacer"), { target: { value: characters.Noé.id } });
    place("Bourg Saint Fines-Herbes");
    const edge = spotOf(token("Noé"));
    expect([edge.y - 1, edge.y].map((row) => tileAt(siteMap("R1"), { x: edge.x, y: row })?.id === "hautes")).toEqual([false, true]);
    await met();
    const crossing = (await last())!;
    expect(crossing).toMatchObject({ state: "active", mandatory: true, metBy: characters.Noé.id, spot: edge });
    expect(screen.queryByRole("group", { name: /Bourg Saint Fines-Herbes/ })).toBeNull();
    await master().encounterAction(crossing.id, "escape");
    await put([[characters.Noé, { x: 12, y: 29 }]]);
    await master().moveOnMap(stage.tableId, "R1", [{ characterId: characters.Garde.id }]);
    cleanup();
    // On his way to a place, he crosses the tall grass: it stops him there, and the place does not open.
    await open(NOE);
    await stands("Noé", { x: 12, y: 29 });
    place("Bourg Saint Fines-Herbes");
    const { x, y } = spotOf(token("Noé"));
    expect([y - 1, y].map((row) => tileAt(siteMap("R1"), { x, y: row })?.id === "hautes")).toEqual([false, true]);
    await met();
    expect(await last()).toMatchObject({ state: "active", mandatory: true, metBy: characters.Noé.id, spot: { x, y } });
    expect(screen.queryByRole("group", { name: /Bourg Saint Fines-Herbes/ })).toBeNull();
    await end();
  });

  it("shows the two Pokémon in sight, to which a player walks to meet them, one at a time", async () => {
    await end();
    await put([[characters.Iris, { x: 17, y: 30 }]]);
    await open(IRIS);
    await stands("Iris", { x: 17, y: 30 });
    const wild = await inSight();
    expect(wild).toHaveLength(2);
    const [one] = seen.mock.lastCall![0];
    expect(seen.mock.lastCall![0]).toHaveLength(2);
    const spot = spotOf(wild[0]);
    fireEvent.click(wild[0]);
    expect(menu().getByText(`Niv. ${one.level}`)).toBeInTheDocument();
    fireEvent.click(menu().getByRole("button", { name: "📱 Scanner" }));
    expect(scanned).toHaveBeenCalledOnce();
    fireEvent.click((await inSight())[0]);
    fireEvent.click(menu().getByRole("button", { name: "🐾 L'approcher" }));
    const beside = spotOf(token("Iris"));
    expect(distance(beside, spot)).toBe(1);
    expect(spotOf(await met())).toEqual(spot);
    const encounter = (await last())!;
    expect(encounter).toMatchObject({ state: "active", place: "visible", visibleId: one.id, metBy: characters.Iris.id, mandatory: false });
    await kept(characters.Iris.id, beside);
    // The other one waits for the end of this encounter.
    fireEvent.click((await inSight())[0]);
    expect(menu().getByText("🌿 Iris fait une rencontre : il faut attendre qu'elle se termine.")).toBeInTheDocument();
    expect(menu().queryByRole("button", { name: /L'approcher/ })).toBeNull();
    await master().encounterAction(encounter.id, "flee");
    cleanup();
    await open(IRIS);
    expect(await inSight()).toHaveLength(1);
    expect(screen.queryByRole("button", { name: /rencontré par/ })).toBeNull();
  });

  it("has a game master begin the encounter of one in sight for the table, or bring someone to it", async () => {
    await open(MASTER);
    fireEvent.click((await inSight())[0]);
    fireEvent.click(menu().getByRole("button", { name: "🐾 Lancer la rencontre" }));
    await met();
    const forAll = (await last())!;
    expect(forAll).toMatchObject({ state: "active", place: "visible", metBy: null });
    // The group goes away: it is still there.
    await master().encounterAction(forAll.id, "escape");
    cleanup();
    await open(MASTER);
    fireEvent.change(screen.getByLabelText("Déplacer"), { target: { value: characters.Noé.id } });
    const [wild] = await inSight();
    const spot = spotOf(wild);
    fireEvent.click(wild);
    fireEvent.click(menu().getByRole("button", { name: "🐾 L'approcher avec Noé" }));
    expect(distance(spotOf(token("Noé")), spot)).toBe(1);
    await met();
    expect(await last()).toMatchObject({ state: "active", visibleId: forAll.visibleId, metBy: characters.Noé.id });
    await end();
  });

  it("offers the types of the Capstick of who searches, to a game master too", async () => {
    await master().updateCharacter(stage.tableId, characters.Noé.id, { capstick: true, badges: ["Fossile"] });
    await put([[characters.Noé, { x: 6, y: 30 }]]);
    await open(MASTER);
    fireEvent.change(screen.getByLabelText("Déplacer"), { target: { value: characters.Noé.id } });
    fireEvent.change(await screen.findByLabelText("Type attiré au Capstick", {}, SLOW), { target: { value: "Roche" } });
    fireEvent.click(screen.getByRole("button", { name: "🌿 Fouiller les hautes herbes avec Noé" }));
    await met();
    expect(await last()).toMatchObject({ metBy: characters.Noé.id });
    await end();
  });

  it("gathers who fights around the wild Pokémon on a smaller map, and holds them there", async () => {
    await put([[characters.Iris, { x: 17, y: 30 }], [characters.Noé, { x: 17, y: 20 }]]);
    const encounter = await master().startChosenEncounter(stage.tableId, { zone: "R1", place: "herbes", formId: "0016", level: 3, sex: "m", shiny: false, types: ["Normal", "Vol"], restricted: false, characterId: characters.Iris.id });
    const [fight] = await master().startBattles(stage.tableId, [{ ...trainerFight(characters.Iris), kind: "rencontre", encounterId: encounter.id, encounterIds: [encounter.id] }]);
    await open(IRIS);
    await waitFor(() => expect(document.querySelector(".terrain")).toHaveAttribute("data-small"), SLOW);
    const wild = await met();
    await waitFor(() => expect(Math.abs(spotOf(token("Iris")).x - spotOf(wild).x) + Math.abs(spotOf(token("Iris")).y - spotOf(wild).y)).toBeLessThanOrEqual(2), SLOW);
    expect(token("Iris")).toHaveTextContent("⚔️ Iris");
    expect(spotOf(token("Noé"))).toEqual({ x: 17, y: 20 });
    expect(screen.getByText("⚔️ Iris est en combat.")).toBeInTheDocument();
    const before = spotOf(token("Iris"));
    press("ArrowDown");
    click({ x: 17, y: 25 });
    expect(spotOf(token("Iris"))).toEqual(before);
    cleanup();
    // Noé does not fight: the whole map, where he walks.
    await open(NOE);
    expect(document.querySelector(".terrain")).not.toHaveAttribute("data-small");
    await master().closeBattle(fight.id, fight.version);
    await end();
    cleanup();
    // The fight over, she is where she was.
    await open(IRIS);
    await waitFor(() => expect(spotOf(token("Iris"))).toEqual({ x: 17, y: 30 }), SLOW);
  });

  it("holds a player while no game master is there, and says why a move is refused", async () => {
    await open(IRIS);
    const back = leaveMaster();
    const before = spotOf(token("Iris"));
    press("ArrowUp");
    await screen.findByRole("alert", undefined, SLOW);
    expect(screen.getByRole("alert")).toHaveTextContent("Aucun meneur n'est connecté : il faut attendre son retour.");
    await screen.findByText("Aucun meneur n'est connecté : il faut attendre son retour.", { selector: ".hint" }, SLOW);
    await waitFor(() => expect(spotOf(token("Iris"))).toEqual(before), SLOW);
    press("ArrowUp");
    expect(spotOf(token("Iris"))).toEqual(before);
    back();
  });

  it("waits for the base to know the maps, which it tells a game master only", async () => {
    const old = (who: string) => new Proxy(accounts[who].adapter, { get: (target, key) => (key === "tableMap" ? async () => { throw new RpcError(MAP_MISSING, "PGRST202"); } : Reflect.get(target, key)) }) as GameAdapter;
    const page = render(<Page who={MASTER} adapter={old(MASTER)} />);
    await screen.findByText(/attend la mise à jour de la base \(migration 0028\)/, {}, SLOW);
    page.unmount();
    render(<Page who={IRIS} adapter={old(IRIS)} />);
    await screen.findByText("Chargement du terrain…", {}, SLOW);
    await waitFor(() => expect(document.querySelector(".terrain")).toBeNull(), SLOW);
  });

  it("does without the Pokémon in sight until the base has them, which it tells a game master only", async () => {
    const old = (who: string) => new Proxy(accounts[who].adapter, {
      get: (target, key) => (key === "tableMap" ? async (id: string) => { const { pokemon: _pokemon, ground: _ground, fights: _fights, repelled: _repelled, ...map } = await target.tableMap(id); return map; } : Reflect.get(target, key)),
    }) as GameAdapter;
    const page = render(<Page who={MASTER} adapter={old(MASTER)} />);
    await screen.findByText(/Les Pokémon visibles attendent la mise à jour de la base \(migration 0029\)/, {}, SLOW);
    page.unmount();
    render(<Page who={IRIS} adapter={old(IRIS)} />);
    await screen.findByText(/Iris$/, { selector: ".terrain-name" }, SLOW);
    expect(screen.queryByText(/migration/)).toBeNull();
    expect(screen.queryByRole("button", { name: /sauvage/ })).toBeNull();
  });
});
