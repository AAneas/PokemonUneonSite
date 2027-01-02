import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { GameAdapter } from "../data/gameAdapter";
import { loadItems } from "../data/itemsData";
import { giveLocalPokemon, layOnGround } from "../data/localTesting";
import { siteMap } from "../data/maps";
import { around, distance, isFree, sameSpot, tileAt } from "../domain/map/zoneMap";
import { clockAt } from "../domain/rules/clock";
import type { Character, ChosenEncounter, Encounter, MapMove, MapPokemon, MapSpot } from "../types";
import { IRIS, MASTER, NOE, SLOW, terrainStage } from "./terrainTesting";
import { wildPlaces } from "./wild";

// What the characters do on the map of a Route with what is in sight there (V0, step 8; migration 0030), on the local adapter: an encounter for
// each of them, the Pokémon left behind, the object on the ground, the Miel, Doux Parfum and the Repousse, a Baie Nanab, the Capstick; and the
// base of before, where the whole table has one encounter at a time.

const RATTATA: Omit<ChosenEncounter, "characterId"> = { zone: "R1", place: "herbes", formId: "U19", level: 10, sex: "m", shiny: false, types: ["Normal"], restricted: false };
/** Out of the tall grass, on the way through the Route. */
const PATH = { x: 17, y: 30 };
/** At the edge of the tall grass, whose first tile on the way is the other. */
const [EDGE, FIRST] = [{ x: 12, y: 29 }, { x: 8, y: 29 }];
const ARROWS = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] } as const;

describe("the wild Pokémon and the object of a Route", () => {
  const { stage, accounts, characters, told: { asked, bags, grounds }, master, put, kept, open, token, spotOf, click, press, stands, met, inSight, menu, last, going, end } = terrainStage();
  beforeAll(async () => { await loadItems(); });
  let day = 1;
  /** Another day: nobody meets anything nor has searched yet, and its two Pokémon alone are in sight. */
  beforeEach(async () => {
    await end();
    await master().setTableZone(stage.tableId, "V1");
    await master().setTableClock(stage.tableId, clockAt((day += 1), 9));
    await master().setTableZone(stage.tableId, "R1");
  });

  const meet = (character: Character, change: Partial<ChosenEncounter> = {}) => master().startChosenEncounter(stage.tableId, { ...RATTATA, characterId: character.id, ...change });
  const give = (character: Character, item: string, quantity = 1) => master().addItem(stage.tableId, character.id, item, quantity);
  const bag = async (character: Character) => Object.fromEntries(((await master().listTableCharacters(stage.tableId)).find((one) => one.id === character.id)?.items ?? []).map(({ item, quantity }) => [item, quantity]));
  /** It goes through the tall grass without meeting anything. */
  const spare = async (character: Character) => {
    await give(character, "Repousse");
    await master().applyItem(stage.tableId, character.id, "Repousse", null, "");
  };
  const status = (text: string | RegExp) => screen.findByText(text, { selector: "[role=status]" }, SLOW);
  const choose = (who: string) => fireEvent.change(screen.getByLabelText("Déplacer"), { target: { value: who } });
  /** A step, at the pace of the map. */
  const step = async (key: string, from?: HTMLElement) => {
    await act(() => new Promise((resolve) => { setTimeout(resolve, 160); }));
    if (from) fireEvent.keyDown(from, { key });
    else press(key);
  };
  /** An object laid on the ground where the test needs it, and there. */
  const lay = async <T,>(fits: (spot: MapSpot) => T | undefined): Promise<T> => {
    for (;;) {
      layOnGround(stage.tableId, "Potion");
      const state = await master().tableMap(stage.tableId);
      const found = fits(wildPlaces(siteMap("R1"), state, []).get(state.ground!.id)!);
      if (found) return found;
    }
  };

  it("keeps on the map the Pokémon a character ran away from, as hurt as it is, until it is beaten", async () => {
    await put([[characters.Iris, PATH]]);
    const first = await meet(characters.Iris);
    await master().updateEncounter(first.id, { hp: 5 });
    const page = await open(IRIS);
    const spot = spotOf(await met(", rencontré par Iris"));
    expect(await inSight()).toHaveLength(2);
    await master().encounterAction(first.id, "escape");
    page.news();
    await waitFor(async () => expect(await inSight()).toHaveLength(3), SLOW);
    expect(screen.queryByRole("button", { name: /rencontré par/ })).toBeNull();
    const left = (await inSight()).find((one) => sameSpot(spotOf(one), spot))!;
    expect(left).toHaveAccessibleName("Rattata sauvage, niv. 10");
    fireEvent.click(left);
    expect(menu().getByText("🏃 Déjà rencontré")).toBeInTheDocument();
    fireEvent.click(menu().getByRole("button", { name: "🐾 L'approcher" }));
    expect(spotOf(await met(", rencontré par Iris"))).toEqual(spot);
    const again = (await last())!;
    expect(again).toMatchObject({ visibleId: first.id, metBy: characters.Iris.id, hp: 5, level: 10 });
    // Beaten, it is there until its encounter ends, then gone.
    await master().updateEncounter(again.id, { hp: 0 });
    page.news();
    await met(", rencontré par Iris, K\\.O\\.");
    await master().encounterAction(again.id, "end");
    page.news();
    await waitFor(async () => expect(await inSight()).toHaveLength(2), SLOW);
  });

  it("leaves the map where it is while a menu is open on it, then follows the character again", async () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(400);
    const scrolled = vi.fn();
    Object.defineProperty(Element.prototype, "scrollTo", { configurable: true, value: scrolled });
    try {
      await put([[characters.Iris, PATH]]);
      const page = await open(IRIS);
      await stands("Iris", PATH);
      fireEvent.click((await inSight())[0]);
      scrolled.mockClear();
      // A game master takes her elsewhere meanwhile.
      await put([[characters.Iris, { x: 17, y: 34 }]]);
      page.news();
      await stands("Iris", { x: 17, y: 34 });
      expect(scrolled).not.toHaveBeenCalled();
      fireEvent.click(menu().getByRole("button", { name: "Fermer" }));
      expect(scrolled).toHaveBeenCalledTimes(1);
    } finally {
      Reflect.deleteProperty(Element.prototype, "scrollTo");
    }
  });

  it("lets each player meet theirs at the same time, or come beside that of another", async () => {
    await spare(characters.Noé);
    await put([[characters.Iris, PATH], [characters.Noé, EDGE]]);
    const hers = await meet(characters.Iris);
    await open(NOE);
    const wild = await met(", rencontré par Iris");
    expect(grounds.mock.lastCall![0]!.get(hers.id)).toEqual({ section: expect.any(String), with: [] });
    fireEvent.click(wild);
    expect(menu().getByText("Rencontré par Iris.")).toBeInTheDocument();
    fireEvent.click(menu().getByRole("button", { name: "🌿 Voir la rencontre" }));
    expect(asked).toHaveBeenLastCalledWith(hers.id);
    fireEvent.click(wild);
    fireEvent.click(menu().getByRole("button", { name: "🐾 Le rejoindre" }));
    await status("🐾 Noé rejoint cette rencontre : le meneur lance le combat.");
    expect(distance(spotOf(token("Noé")), spotOf(wild))).toBe(1);
    expect(grounds.mock.lastCall![0]!.get(hers.id)!.with).toEqual([characters.Noé.id]);
    // His own, which Iris goes on without.
    fireEvent.click((await inSight())[0]);
    fireEvent.click(menu().getByRole("button", { name: "🐾 L'approcher" }));
    await met(", rencontré par Noé");
    expect((await going()).map((one) => one.metByName)).toEqual(["Iris", "Noé"]);
    await met(", rencontré par Iris");
    expect(grounds.mock.lastCall![0]!.get(hers.id)!.with).toEqual([]);
    fireEvent.click(wild);
    expect(menu().queryByRole("button", { name: /rejoindre/ })).toBeNull();
  });

  it("leads beside a Pokémon where nobody stands yet", async () => {
    await spare(characters.Noé);
    await put([[characters.Iris, PATH], [characters.Noé, PATH]]);
    await meet(characters.Iris);
    await open(NOE);
    const wild = await met(", rencontré par Iris");
    fireEvent.click(wild);
    fireEvent.click(menu().getByRole("button", { name: "🐾 Le rejoindre" }));
    await status("🐾 Noé rejoint cette rencontre : le meneur lance le combat.");
    expect(spotOf(token("Noé"))).not.toEqual(PATH);
    expect(distance(spotOf(token("Noé")), spotOf(wild))).toBe(1);
  });

  it("opens the menu of what someone walks on, which shows behind them, and lets the arrows walk on", async () => {
    await spare(characters.Iris);
    const map = siteMap("R1");
    const { key, from, spot, past } = await lay((found) => Object.entries(ARROWS)
      .map(([arrow, [x, y]]) => ({ key: arrow, from: { x: found.x - x, y: found.y - y }, spot: found, past: { x: found.x + x, y: found.y + y } }))
      .find((way) => isFree(map, way.from) && isFree(map, way.past)));
    await put([[characters.Iris, from]]);
    const page = await open(IRIS);
    await stands("Iris", from);
    const object = await screen.findByRole("button", { name: "Potion, au sol" }, SLOW);
    expect(object).not.toHaveAttribute("data-under");
    await step(key);
    await stands("Iris", spot);
    expect(object).toHaveAttribute("data-under");
    const take = menu().getByRole("button", { name: "🎒 Le ramasser" });
    expect(take).toHaveFocus();
    await step(key, take);
    await stands("Iris", past);
    expect(document.querySelector(".terrain-menu")).toBeNull();
    expect(object).not.toHaveAttribute("data-under");
    await kept(characters.Iris.id, past);

    const wild = (await inSight())[0];
    const there = spotOf(wild);
    const [arrow, [x, y]] = Object.entries(ARROWS).find(([, [dx, dy]]) => isFree(map, { x: there.x - dx, y: there.y - dy }))!;
    await put([[characters.Iris, { x: there.x - x, y: there.y - y }]]);
    page.news();
    await stands("Iris", { x: there.x - x, y: there.y - y });
    await step(arrow);
    await stands("Iris", there);
    // To meet it, she steps back beside it.
    fireEvent.click(menu().getByRole("button", { name: "🐾 L'approcher" }));
    await met(", rencontré par Iris");
    await waitFor(() => expect(distance(spotOf(token("Iris")), there)).toBe(1), SLOW);
  });

  it("puts a group beside what is on the map, never on it", async () => {
    await spare(characters.Iris);
    await spare(characters.Noé);
    await put([[characters.Iris, PATH], [characters.Noé, EDGE]]);
    const map = siteMap("R1");
    // Where the second one would be on the object.
    const { spot, near } = await lay((found) => around(map, found, 5).slice(1).filter((one) => distance(one, found) === 1 && sameSpot(around(map, one, 2)[1], found))
      .map((one) => ({ spot: found, near: one }))[0]);
    await open(MASTER);
    await screen.findByRole("button", { name: "Potion, au sol" }, SLOW);
    choose("groupe");
    click(near);
    await waitFor(() => expect([spotOf(token("Iris")), spotOf(token("Noé"))]).toContainEqual(near), SLOW);
    const [iris, noe] = [spotOf(token("Iris")), spotOf(token("Noé"))];
    expect(iris).not.toEqual(noe);
    expect([iris, noe]).not.toContainEqual(spot);
  });

  it("gives each of the group put in the tall grass its own encounter, on its own tile", async () => {
    await put([[characters.Iris, EDGE], [characters.Noé, { x: 12, y: 30 }]]);
    await open(MASTER);
    await stands("Iris", EDGE);
    choose("groupe");
    click({ x: 6, y: 29 });
    await waitFor(async () => expect(await going()).toHaveLength(2), SLOW);
    for (const name of ["Iris", "Noé"]) {
      const wild = await met(`, rencontré par ${name}`);
      const found = (await going()).find((one) => one.metByName === name)!;
      expect(found).toMatchObject({ mandatory: true, place: "herbes", metBy: characters[name].id });
      expect(tileAt(siteMap("R1"), found.spot!)?.id).toBe("hautes");
      await stands(name, found.spot!);
      expect(tileAt(siteMap("R1"), spotOf(wild))?.id).toBe("hautes");
    }
    const [one, other] = await going();
    expect(one.spot).not.toEqual(other.spot);
  });

  it("puts in the bag of the first who takes it the object on the ground, or begins the encounter of the Pokémon it was", async () => {
    await spare(characters.Iris);
    await put([[characters.Iris, PATH]]);
    layOnGround(stage.tableId, "Potion");
    const page = await open(IRIS);
    await stands("Iris", PATH);
    const before = (await bag(characters.Iris)).Potion ?? 0;
    const take = async (chance: number) => {
      const object = await screen.findByRole("button", { name: "Potion, au sol" }, SLOW);
      fireEvent.click(object);
      vi.spyOn(Math, "random").mockReturnValueOnce(chance);
      fireEvent.click(menu().getByRole("button", { name: "🎒 Le ramasser" }));
      return spotOf(object);
    };
    const spot = await take(0.99);
    await status(/^🎒 Iris ramasse .*Potion\.$/);
    expect(spotOf(token("Iris"))).toEqual(spot);
    expect(bags).toHaveBeenCalledOnce();
    expect((await bag(characters.Iris)).Potion).toBe(before + 1);
    expect(screen.queryByRole("button", { name: /au sol$/ })).toBeNull();

    layOnGround(stage.tableId, "Potion");
    page.news();
    await take(0);
    await status("❗ « Potion » était en fait un Pokémon sauvage !");
    await met(", rencontré par Iris");
    expect(await last()).toMatchObject({ metBy: characters.Iris.id, place: "visible", carries: "Potion" });
    expect((await bag(characters.Iris)).Potion).toBe(before + 1);
    expect(bags).toHaveBeenCalledOnce();
    cleanup();
    // A game master says who takes it; nobody, without a character.
    layOnGround(stage.tableId, "Potion");
    await open(MASTER);
    fireEvent.click(await screen.findByRole("button", { name: "Potion, au sol" }, SLOW));
    expect(menu().getByText("Choisissez d'abord qui le ramasse, dans « Déplacer ».")).toBeInTheDocument();
    choose(characters.Garde.id);
    vi.spyOn(Math, "random").mockReturnValueOnce(0.99);
    fireEvent.click(menu().getByRole("button", { name: "🎒 Le ramasser avec Garde" }));
    await status(/^🎒 Garde ramasse .*Potion\.$/);
  });

  it("makes one more Pokémon come for a Miel, and for Doux Parfum as often as wanted", async () => {
    await give(characters.Iris, "Miel");
    giveLocalPokemon(characters.Noé.id, { formId: "U43", nickname: "Odile", slot: 2, moves: ["Doux Parfum"] });
    await put([[characters.Iris, PATH], [characters.Noé, EDGE]]);
    await open(IRIS);
    expect(await inSight()).toHaveLength(2);
    expect(screen.queryByRole("button", { name: /Doux Parfum/ })).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: /Miel \(1\)$/ }, SLOW));
    await status("🍯 Le Miel d'Iris attire un Pokémon.");
    await waitFor(async () => expect(await inSight()).toHaveLength(3), SLOW);
    expect(bags).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("button", { name: /Miel/ })).toBeNull(), SLOW);
    cleanup();

    const page = await open(NOE);
    for (const count of [4, 5]) {
      fireEvent.click(await screen.findByRole("button", { name: "🌸 Doux Parfum" }, SLOW));
      await waitFor(async () => expect(await inSight()).toHaveLength(count), SLOW);
    }
    await status("🌸 Le Doux Parfum d'Odile attire un Pokémon.");
    // K.O., it does nothing any more.
    const his = (await master().listTableCharacters(stage.tableId)).find((one) => one.id === characters.Noé.id)!;
    const scented = (his as Character).pokemon.find((one) => one.nickname === "Odile")!;
    await master().setPokemonHp(stage.tableId, scented.id, 0, "Odile");
    page.news();
    await waitFor(() => expect(screen.queryByRole("button", { name: /Doux Parfum/ })).toBeNull(), SLOW);
  });

  it("spares its user alone the first encounter of the Route, for a Repousse", async () => {
    await give(characters.Iris, "Repousse");
    await put([[characters.Iris, EDGE], [characters.Noé, EDGE]]);
    await open(IRIS);
    await stands("Iris", EDGE);
    fireEvent.click(await screen.findByRole("button", { name: /Repousse \(1\)$/ }, SLOW));
    await status(/^🍾 Iris utilise une Repousse/);
    await screen.findByText("🍾 Repousse active pour Iris, jusqu'à la sortie de la zone.", {}, SLOW);
    await waitFor(() => expect(screen.queryByRole("button", { name: /Repousse/ })).toBeNull(), SLOW);
    click({ x: 6, y: 29 });
    expect(spotOf(token("Iris"))).toEqual({ x: 6, y: 29 });
    await kept(characters.Iris.id, { x: 6, y: 29 });
    expect(await going()).toEqual([]);
    expect(screen.getByRole("button", { name: "🌿 Fouiller les hautes herbes" })).toBeEnabled();
    cleanup();
    await open(NOE);
    await stands("Noé", EDGE);
    click({ x: 6, y: 29 });
    await met(", rencontré par Noé");
    expect(await last()).toMatchObject({ mandatory: true, spot: FIRST });
  });

  it("gives a Baie Nanab to a Pokémon in sight, once", async () => {
    await spare(characters.Noé);
    await give(characters.Noé, "Baie Nanab", 2);
    await put([[characters.Noé, PATH]]);
    await open(NOE);
    await stands("Noé", PATH);
    const wild = (await inSight())[0];
    fireEvent.click(wild);
    fireEvent.click(menu().getByRole("button", { name: "🍌 Lui donner une Baie Nanab (2)" }));
    await status(/^🍌 Noé donne une Baie Nanab à .* sauvage\.$/);
    expect(distance(spotOf(token("Noé")), spotOf(wild))).toBe(1);
    expect((await bag(characters.Noé))["Baie Nanab"]).toBe(1);
    await waitFor(async () => {
      fireEvent.click((await inSight())[0]);
      expect(menu().getByText("🍌 +15 à la capture")).toBeInTheDocument();
    }, SLOW);
    expect(menu().queryByRole("button", { name: /Nanab/ })).toBeNull();
    fireEvent.click(menu().getByRole("button", { name: "🐾 L'approcher" }));
    await met(", rencontré par Noé");
    expect(await last()).toMatchObject({ fed: true, bonus: 15 });
  });

  it("has a game master say what the Capstick of a player gives, who keeps the Pokémon until it is freed", async () => {
    const upgrade = (capstickUpgrades: number) => master().updateCharacter(stage.tableId, characters.Iris.id, { capstick: true, capstickUpgrades });
    await upgrade(0);
    await spare(characters.Iris);
    await put([[characters.Iris, PATH]]);
    const left = await meet(characters.Iris);
    await master().encounterAction(left.id, "end");
    const mine = () => screen.findByRole("button", { name: "Rattata sauvage, niv. 10" }, SLOW);
    const page = await open(IRIS);
    await stands("Iris", PATH);
    fireEvent.click(await mine());
    expect(menu().getByRole("button", { name: "🌀 Le capsticker" })).toBeDisabled();
    expect(menu().getByText(/Centre Ranger 2/)).toBeInTheDocument();
    await upgrade(1);
    page.news();
    await waitFor(() => expect(menu().getByRole("button", { name: "🌀 Le capsticker" })).toBeEnabled(), SLOW);
    fireEvent.click(menu().getByRole("button", { name: "🌀 Le capsticker" }));
    const hers = within(await screen.findByRole("group", { name: "Capstick d'Iris" }, SLOW));
    expect(hers.getByText(/Jouez le mini-jeu, puis dites au meneur ce qu'il donne\.$/)).toBeInTheDocument();
    expect(hers.getByRole("link", { name: "🌀 Ouvrir le mini-jeu" })).toHaveAttribute("href", expect.stringMatching(/capture-styler-autonome\.html$/));
    expect(hers.getAllByRole("button").map((one) => one.textContent)).toEqual(["✖ Renoncer"]);
    fireEvent.click(hers.getByRole("button"));
    await waitFor(() => expect(screen.queryByRole("group", { name: /^Capstick/ })).toBeNull(), SLOW);
    cleanup();

    // What a game master answers, whoever tries.
    const attempt = async (answer: string) => {
      await accounts[IRIS].adapter.capstickPokemon(stage.tableId, left.id, "try", characters.Iris.id);
      await open(MASTER);
      const notice = within(await screen.findByRole("group", { name: "Capstick d'Iris" }, SLOW));
      expect(notice.getAllByRole("button").map((one) => one.textContent)).toEqual(["✅ Réussi", "⚔️ Raté : il attaque", "💨 Raté : il s'enfuit", "🐾 Raté : il reste là"]);
      fireEvent.click(notice.getByRole("button", { name: answer }));
      await waitFor(() => expect(screen.queryByRole("group", { name: /^Capstick/ })).toBeNull(), SLOW);
    };
    await attempt("🐾 Raté : il reste là");
    expect(await mine()).not.toHaveAttribute("data-held");
    cleanup();
    await attempt("✅ Réussi");
    await status("🌀 Rattata sauvage obéit à Iris.");
    await waitFor(async () => expect(await mine()).toHaveAttribute("data-held", "true"), SLOW);
    fireEvent.click(await mine());
    expect(menu().getByText("🌀 Sous le contrôle d'Iris")).toBeInTheDocument();
    expect(menu().getByText("🌀 +5 à la capture")).toBeInTheDocument();
    fireEvent.click(menu().getByRole("button", { name: "🌀 Le libérer" }));
    await waitFor(async () => expect(await mine()).not.toHaveAttribute("data-held"), SLOW);
    cleanup();
    await attempt("⚔️ Raté : il attaque");
    await met(", rencontré par Iris");
    expect(await last()).toMatchObject({ visibleId: left.id, metBy: characters.Iris.id, capstick: 1 });
  });

  it("has a game master act with the one they move, whatever it has in its bag", async () => {
    await give(characters.Noé, "Baie Nanab");
    await spare(characters.Noé);
    await put([[characters.Noé, PATH]]);
    await open(MASTER);
    await stands("Noé", PATH);
    fireEvent.click((await inSight())[0]);
    expect(menu().getAllByRole("button").map((one) => one.textContent)).toEqual(["✕", "🐾 Lancer la rencontre", "📱 Scanner"]);
    choose(characters.Noé.id);
    expect(menu().getByRole("button", { name: "🐾 L'approcher avec Noé" })).toBeEnabled();
    fireEvent.click(menu().getByRole("button", { name: /^🍌 Lui donner une Baie Nanab/ }));
    await status(/^🍌 Noé donne une Baie Nanab à/);
    await waitFor(async () => expect((await master().tableMap(stage.tableId)).pokemon![0].fed).toBe(true), SLOW);
  });

  it("has one encounter at a time for the whole table with the base of before", async () => {
    /** What the migration 0029 answers. */
    const before = new Proxy(accounts[NOE].adapter, {
      get(target, key) {
        if (key === "tableMap" || key === "moveOnMap") {
          return async (...given: [string, string, MapMove[]]) => {
            const { ground: _ground, fights: _fights, repelled: _repelled, pokemon = [], ...map } = await target[key](...given);
            return { ...map, pokemon: pokemon.map(({ id, formId, level, sex, shiny, types }): MapPokemon => ({ id, formId, level, sex, shiny, types })) };
          };
        }
        if (key === "listEncounters") {
          return async (id: string) => {
            const found = await target.getTableEncounter(id);
            const { fed: _fed, capstick: _capstick, carries: _carries, ...encounter } = found ?? ({} as Encounter);
            return found ? [encounter] : [];
          };
        }
        return Reflect.get(target, key);
      },
    }) as GameAdapter;
    await give(characters.Noé, "Miel");
    await put([[characters.Iris, PATH], [characters.Noé, EDGE]]);
    await meet(characters.Iris);
    await open(NOE, undefined, before);
    fireEvent.click(await met());
    expect(menu().getAllByRole("button").map((one) => one.textContent)).toEqual(["✕", "📱 Scanner", "🌿 Voir la rencontre"]);
    fireEvent.click((await inSight())[0]);
    expect(menu().getByText("Une rencontre est déjà en cours : il faut attendre sa fin.")).toBeInTheDocument();
    expect(menu().getAllByRole("button").map((one) => one.textContent)).toEqual(["✕", "📱 Scanner"]);
    expect(screen.queryByRole("button", { name: /Miel/ })).toBeNull();
    expect(grounds.mock.lastCall![0]).toBeNull();
    // He walks through the tall grass: its first Pokémon waits for the end of hers.
    click({ x: 6, y: 29 });
    await stands("Noé", { x: 6, y: 29 });
    await kept(characters.Noé.id, { x: 6, y: 29 });
    expect(await going()).toHaveLength(1);
    expect(screen.getByRole("button", { name: "🌿 Fouiller les hautes herbes" })).toBeDisabled();
  });
});
