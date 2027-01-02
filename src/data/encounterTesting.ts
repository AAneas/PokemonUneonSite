/**
 * The story of the encounters of a table, one by character, and of what a character does with what is in sight on the map (migration 0030),
 * told once to both adapters: that of the browser (localAdapter.encounters.test.ts) and that of the base, on the migrations kept in memory
 * (src/db/encounters.db.test.ts). The same rights, the same Pokémon left behind, the same messages.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { emptySheet } from "../domain/character";
import { createBattle, type BattleState } from "../domain/combat/battle";
import { mon, plain } from "../domain/combat/fightTesting";
import { shownOf, stepOf } from "../domain/combat/shownBattle";
import {
  BAD_MOVE, BUSY, FED, FEED_BEFORE, FEED_TRADER, FIGHTING, FOUGHT, GONE, HONEY, IN_ENCOUNTER, NO_GROUND, NOT_YOURS, NOTHING_COMES, NOTHING_TO_REPEL, REPEL, REPELLED, TABLE_BUSY, TAKEN,
} from "../domain/map/mapRules";
import { clockAt } from "../domain/rules/clock";
import type {
  BattleDraft, CapstickAction, Character, ChosenEncounter, Encounter, EncounterAction, EncounterChanges, MapPokemon, MapSpot, Table, TableMap,
} from "../types";
import type { GameAdapter } from "./gameAdapter";

export interface EncounterStage {
  /** The adapter of an account, created the first time it is called for, signed in. */
  as: (pseudonyme: string) => Promise<GameAdapter>;
  /** The object on the ground of the zone where a table is, this game day, from now on. */
  ground: (tableId: string, item: string) => Promise<void>;
  /** Whether the next object taken is the Pokémon that looks like it. */
  disguised: (yes: boolean) => Promise<void>;
  /** The d100 of the next Ball thrown. */
  rolls: (value: number) => Promise<void>;
  /** As if an account had not called the base for that many minutes. */
  seenAgo: (pseudonyme: string, minutes: number) => Promise<void>;
  close: () => Promise<void>;
}

const tackle = plain("Charge", { power: 40 });
const NOT_HERE = "Ce personnage ne joue pas à cette table.";
const STRANGER = "Vous n'êtes pas dans cette table.";
const AWAY = "Aucun meneur n'est connecté : il faut attendre son retour.";
/** A wild Pokémon a game master chooses: the same one on both sides, whatever the dice. */
const WILD: Omit<ChosenEncounter, "characterId"> = { zone: "R1", place: "herbes", formId: "U19", level: 10, sex: "m", shiny: false, types: ["Normal"], restricted: false };

export function tellEncounterStory(name: string, open: () => Promise<EncounterStage>): void {
  describe(name, () => {
    let stage: EncounterStage;
    let table: Table;
    let iris: Character;
    let noe: Character;
    let guard: Character;

    const as = (pseudonyme: string) => stage.as(pseudonyme);
    const MASTER = "Meneuse";
    const IRIS = "Joueur d'Iris";
    const NOE = "Joueur de Noé";
    const OTHER = "Inconnu";
    const create = async (pseudonyme: string, character: string, pokemonId: string, npc = false): Promise<Character> => {
      const adapter = await as(pseudonyme);
      const draft = await adapter.createCharacter({ npc, tableId: table.id });
      await adapter.saveCharacter(draft.id, { ...emptySheet(table.id), name: character, starter: { pokemonId, nickname: "", sex: "f", shiny: false } });
      return adapter.completeCharacter(draft.id, { 5: ["Charge"] });
    };
    const map = async (pseudonyme = MASTER): Promise<TableMap> => (await as(pseudonyme)).tableMap(table.id);
    /** Those of the map that are neither of the two of the day. */
    const others = async (pseudonyme = MASTER): Promise<MapPokemon[]> => (await map(pseudonyme)).pokemon!.slice(2);
    const put = async (character: Character, x: number, y: number, zone = "R1") => (await as(MASTER)).moveOnMap(table.id, zone, [{ characterId: character.id, x, y }]);
    const go = async (zone: string) => (await as(MASTER)).setTableZone(table.id, zone);
    const search = async (character: Character, pseudonyme: string, spot: MapSpot = { x: 9, y: 8 }, from: MapSpot | null = null, zone = "R1") =>
      (await as(pseudonyme)).searchGrass(table.id, character.id, zone, spot, null, from);
    const meet = async (character: Character, change: Partial<ChosenEncounter> = {}) => (await as(MASTER)).startChosenEncounter(table.id, { ...WILD, characterId: character.id, ...change });
    const act = async (id: string, action: EncounterAction) => (await as(MASTER)).encounterAction(id, action);
    const update = async (id: string, changes: EncounterChanges) => (await as(MASTER)).updateEncounter(id, changes);
    /** Met by this character, then left there as it is: in sight from then on. */
    const leave = async (character: Character, change: Partial<ChosenEncounter> = {}, state: EncounterChanges = {}): Promise<MapPokemon> => {
      const met = await meet(character, change);
      if (Object.keys(state).length > 0) await update(met.id, state);
      await act(met.id, "end");
      return (await map()).pokemon!.find((one) => one.id === met.id)!;
    };
    const approach = async (id: string, character: Character | null, pseudonyme = MASTER) =>
      (await as(pseudonyme)).approachPokemon(table.id, id, character?.id ?? null, character ? { x: 1, y: 1 } : null);
    const listed = async (pseudonyme = MASTER): Promise<Encounter[]> => (await as(pseudonyme)).listEncounters(table.id);
    const going = async (pseudonyme = MASTER) => (await listed(pseudonyme)).filter((one) => one.state === "active");
    /** « Iris U19 » for each encounter that goes on, from the oldest to the newest. */
    const told = async () => (await going()).map((one) => `${one.metByName ?? "table"} ${one.formId}`);
    const oneOf = async (id: string) => (await listed()).find((one) => one.id === id);
    const bag = async (character: Character): Promise<Record<string, number>> => {
      const found = (await (await as(MASTER)).listTableCharacters(table.id)).find((one) => one.id === character.id);
      if (!found?.full) throw new Error("Absent.");
      return Object.fromEntries((found.items ?? []).map((line) => [line.item, line.quantity]));
    };
    const give = async (character: Character, item: string, quantity = 1) => (await as(MASTER)).addItem(table.id, character.id, item, quantity);
    const use = async (character: Character, item: string, pseudonyme: string, tableId: string | null = table.id) => (await as(pseudonyme)).applyItem(tableId, character.id, item, null, "");
    /** Takes the object on the ground, or another one: the Pokémon that looks like it, or not. */
    const take = async (character: Character, pseudonyme: string, { disguised = false, spot = { x: 8, y: 2 }, id }: { disguised?: boolean; spot?: MapSpot; id?: string } = {}) => {
      const ground = id ?? (await map()).ground?.id ?? crypto.randomUUID();
      const adapter = await as(pseudonyme);
      await stage.disguised(disguised);
      return adapter.takeGround(table.id, ground, character.id, spot);
    };
    const events = async (type: "item" | "encounter" | "battle") => (await (await as(NOE)).listTableEvents(0, table.id)).filter((event) => event.type === type).map((event) => event.payload);
    const last = async (type: "item" | "encounter" | "battle" = "encounter") => (await events(type)).at(-1);
    /** The fight of these characters against the Pokémon of these encounters, as the browser of the game master writes it. */
    const draftOf = (characters: Character[], encounters: string[], change: Partial<BattleDraft> = {}): BattleDraft => {
      const faced = Math.max(1, encounters.length);
      const fight: BattleState = createBattle({
        seed: "essai", rosters: { joueurs: { field: characters.length }, adversaires: { field: faced } },
        combatants: [
          ...characters.map((one, index) => ({ ...mon(`j${index + 1}`, [tackle], { side: "joueurs", owner: one.id }), name: `Allié ${index + 1}` })),
          ...Array.from({ length: faced }, (_, index) => ({ ...mon(`s${index + 1}`, [tackle], { side: "adversaires" }), name: `Adversaire ${index + 1}` })),
        ],
      });
      return {
        kind: "rencontre", title: "", encounterId: encounters[0] ?? null, encounterIds: encounters, characters: characters.map((one) => one.id),
        save: {
          step: stepOf(fight), state: fight, writer: "écran", orders: {},
          shown: shownOf(fight, { characterOf: (one) => one.owner, speciesOf: () => "U19", trainers: Object.fromEntries(characters.map((one) => [one.id, one.sheet.name])) }),
        },
        ...change,
      };
    };
    const fight = async (characters: Character[], encounters: string[], change: Partial<BattleDraft> = {}) =>
      (await (await as(MASTER)).startBattles(table.id, [draftOf(characters, encounters, change)]))[0];
    const over = async ({ id, version }: { id: string; version: number }) => (await as(MASTER)).closeBattle(id, version);
    const isKnown = async (pseudonyme: string, character: Character, pokemonId: string) =>
      (await (await as(pseudonyme)).loadPokedex())[character.id]?.some((mark) => mark.pokemonId === pokemonId && mark.seen) === true;

    beforeAll(async () => {
      stage = await open();
      const master = await as(MASTER);
      table = await master.createTable((await master.currentUser())!.id, "Uneon");
      for (const player of [IRIS, NOE]) {
        const adapter = await as(player);
        await adapter.joinTable((await adapter.currentUser())!.id, table.inviteCode);
      }
      await as(OTHER);
      iris = await create(IRIS, "Iris", "U1");
      noe = await create(NOE, "Noé", "U7");
      guard = await create(MASTER, "Garde", "U4", true);
      await (await as(MASTER)).updateCharacter(table.id, noe.id, { expertise: "confirme" });
    });
    afterAll(() => stage.close());
    /** In R1, by day, nobody meeting anything and nothing left behind. */
    beforeEach(async () => {
      for (const one of await (await as(MASTER)).listBattles(table.id, {})) if (!one.ended) await over(one);
      for (const one of await going()) await act(one.id, "flee");
      await go("V1");
      await (await as(MASTER)).setTableClock(table.id, clockAt(1, 9));
      await go("R1");
    });

    it("gives each character an encounter of its own, and one to the whole table", async () => {
      const first = await search(iris, IRIS);
      const second = await search(noe, NOE, { x: 4, y: 4 });
      expect(await told()).toEqual([`Iris ${first.formId}`, `Noé ${second.formId}`]);
      // The others read them too, without what only a game master does.
      const [read] = await going(NOE);
      expect(read).toMatchObject({ id: first.id, metBy: iris.id, state: "active", fed: false, capstick: null, carries: null });
      for (const key of ["bonus", "hp", "maxHp"]) expect(read).not.toHaveProperty(key);
      await expect(listed(OTHER)).rejects.toThrow(STRANGER);
      // One at a time for each of them, who does not walk on meanwhile.
      await expect(search(iris, IRIS)).rejects.toThrow(BUSY);
      await expect(search(noe, MASTER)).rejects.toThrow(BUSY);
      await expect((await as(NOE)).moveOnMap(table.id, "R1", [{ characterId: noe.id, x: 1, y: 1 }])).rejects.toThrow(IN_ENCOUNTER);
      const whole = await (await as(MASTER)).startEncounter(table.id, "R1", "herbes");
      expect(whole).toMatchObject({ metBy: null, spot: null });
      expect((await going()).map((one) => one.id)).toEqual([first.id, second.id, whole.id]);
      expect((await (await as(NOE)).getTableEncounter(table.id))?.id).toBe(whole.id);
      // Another one for the whole table takes the place of this one only.
      const again = await (await as(MASTER)).startEncounter(table.id, "R1", "herbes");
      expect((await going()).map((one) => one.id)).toEqual([first.id, second.id, again.id]);
      // Each one ends on its own; the one just over is still told.
      await act(first.id, "flee");
      expect((await listed()).map((one) => [one.metByName, one.state])).toEqual([["Iris", "fled"], ["Noé", "active"], [null, "active"]]);
      expect(await search(iris, IRIS)).toMatchObject({ metBy: iris.id, state: "active" });
    });

    it("draws one again for its character only, where it was", async () => {
      const mine = await search(iris, IRIS);
      const his = await search(noe, NOE, { x: 4, y: 4 });
      await expect((await as(NOE)).encounterAction(his.id, "reroll")).rejects.toThrow("Seul un meneur de la table décide de la suite de la rencontre.");
      const other = await act(his.id, "reroll");
      expect(other).toMatchObject({ metBy: noe.id, spot: { x: 4, y: 4 }, state: "active" });
      expect((await going()).map((one) => one.id)).toEqual([mine.id, other.id]);
    });

    it("lets a game master say who meets a wild Pokémon, drawn or chosen, where this character stands", async () => {
      await put(noe, 12, 7);
      const drawn = await (await as(MASTER)).startEncounter(table.id, "R1", "herbes", null, noe.id);
      expect(drawn).toMatchObject({ metBy: noe.id, metByName: "Noé", spot: { x: 12, y: 7 }, mandatory: false });
      expect(await last()).toMatchObject({ action: "start", characterName: "Noé", formId: drawn.formId });
      // Chosen for someone whose place nobody knows; then for him again, instead of his.
      expect(await meet(iris)).toMatchObject({ metBy: iris.id, spot: null });
      const chosen = await meet(noe, { formId: "U16", types: ["Normal", "Vol"] });
      expect(chosen).toMatchObject({ metBy: noe.id, spot: { x: 12, y: 7 } });
      expect(await told()).toEqual(["Iris U19", "Noé U16"]);
      await expect((await as(MASTER)).startEncounter(table.id, "R1", "herbes", null, crypto.randomUUID())).rejects.toThrow(NOT_HERE);
      await expect((await as(IRIS)).startEncounter(table.id, "R1", "herbes", null, iris.id)).rejects.toThrow("Seul un meneur de la table lance une rencontre.");
      // In another zone: the table goes there, where nobody stands yet, and what it met here is over.
      expect(await (await as(MASTER)).startEncounter(table.id, "V2", "herbes", null, noe.id)).toMatchObject({ metBy: noe.id, spot: null });
      expect((await map()).zone).toBe("V2");
      expect((await going()).map((one) => [one.metByName, one.zone])).toEqual([["Noé", "V2"]]);
    });

    it("gives the form of the hour to every wild Pokémon met, and to those left on the map", async () => {
      // Goinfrex of the day, then of the night.
      await meet(iris, { formId: "U999", types: ["Spectre"] });
      await meet(noe, { formId: "U999", types: ["Spectre"] });
      const left = await leave(guard, { formId: "U999", types: ["Spectre"] });
      expect(left.formId).toBe("U999");
      await (await as(MASTER)).setTableClock(table.id, clockAt(1, 22));
      expect((await going()).map((one) => [one.formId, one.period])).toEqual([["U999N", "nuit"], ["U999N", "nuit"]]);
      expect((await map()).pokemon!.find((one) => one.id === left.id)?.formId).toBe("U999N");
    });

    it("leaves where it was the Pokémon a character ran away from, as hurt as it is, until the table goes", async () => {
      await put(iris, 6, 6);
      const met = await meet(iris);
      await update(met.id, { hp: 5, status: "Paralysie", bonus: 3 });
      await act(met.id, "escape");
      expect(await last()).toEqual({ action: "escape", formId: "U19", characterName: "Iris", back: false, stays: true });
      const left = {
        id: met.id, formId: "U19", level: 10, sex: "m", shiny: false, types: ["Normal"], place: "herbes", spot: { x: 6, y: 6 },
        left: true, fed: false, capstick: null, heldBy: null, triedBy: null,
      };
      expect(await others()).toEqual([left]);
      // Another player finds it as it is; meanwhile, nobody else may.
      const again = await approach(met.id, noe, NOE);
      expect(again).toMatchObject({ visibleId: met.id, place: "herbes", metBy: noe.id, spot: null, level: 10 });
      expect(await oneOf(again.id)).toMatchObject({ hp: 5, maxHp: met.maxHp, status: "Paralysie", bonus: 3 });
      await expect(approach(met.id, iris, IRIS)).rejects.toThrow(TAKEN);
      await expect(approach(met.id, null)).rejects.toThrow(TAKEN);
      expect(await others()).toEqual([left]);
      // What lasts a fight only does not stay.
      await update(again.id, { hp: 3, status: "Confusion" });
      await act(again.id, "end");
      expect(await last()).toEqual({ action: "end", formId: "U19", stays: true });
      const third = await approach(met.id, iris, IRIS);
      expect(await oneOf(third.id)).toMatchObject({ hp: 3, status: null });
      await expect(approach((await map()).pokemon![0].id, iris, IRIS)).rejects.toThrow(BUSY);
      // Beaten, it is gone.
      await update(third.id, { hp: 0 });
      await act(third.id, "end");
      expect(await last()).toEqual({ action: "end", formId: "U19" });
      expect(await others()).toEqual([]);
      await expect(approach(met.id, iris, IRIS)).rejects.toThrow(GONE);
      // One that flees leaves nothing behind.
      await act((await meet(iris)).id, "flee");
      expect(await last()).toEqual({ action: "flee", formId: "U19" });
      expect(await others()).toEqual([]);
    });

    it("leaves nothing behind when the table goes to another zone, and ends the encounters but those of a fight", async () => {
      // The next day, or told again that it is there, it stays.
      const left = await leave(iris);
      await go("R1");
      await (await as(MASTER)).setTableClock(table.id, clockAt(2, 9));
      expect(await others()).toEqual([left]);
      const mine = await meet(iris);
      await meet(noe);
      const battle = await fight([iris], [mine.id]);
      await go("V1");
      expect(await told()).toEqual(["Iris U19"]);
      expect(await others()).toEqual([]);
      // Over once the table is elsewhere: it does not come along.
      await over(battle);
      await act(mine.id, "end");
      expect(await last()).toEqual({ action: "end", formId: "U19" });
      await go("R1");
      expect(await others()).toEqual([]);
    });

    it("has a whole encounter begun by a game master only, one at a time", async () => {
      const [first, second] = (await map()).pokemon!;
      const whole = await approach(first.id, null);
      expect(whole).toMatchObject({ metBy: null, visibleId: first.id });
      await expect(approach(second.id, null)).rejects.toThrow(TABLE_BUSY);
      await expect(approach(second.id, null, IRIS)).rejects.toThrow(NOT_HERE);
      // The others go on with theirs.
      expect(await approach(second.id, iris, IRIS)).toMatchObject({ metBy: iris.id, visibleId: second.id });
      // Left, those of the day stay where the map shows them.
      for (const one of await going()) await act(one.id, "end");
      expect((await map()).pokemon!.map((one) => [one.id, one.left, one.spot])).toEqual([[first.id, false, null], [second.id, false, null]]);
    });

    it("brings several encounters together in a fight, each with its Balls", async () => {
      const mine = await meet(iris);
      const his = await meet(noe, { formId: "U16", types: ["Normal", "Vol"] });
      const wrong = [[mine.id, mine.id], [mine.id, crypto.randomUUID()]];
      await expect(fight([iris, noe], wrong[0])).rejects.toThrow("Combat illisible.");
      await expect(fight([iris, noe], wrong[1])).rejects.toThrow("Cette rencontre est terminée.");
      const battle = await fight([iris, noe], [mine.id, his.id]);
      const [found] = await (await as(MASTER)).listBattles(table.id, {});
      expect(found).toMatchObject({ id: battle.id, encounterId: mine.id, encounterIds: [mine.id, his.id], balls: [] });
      expect(await (await as(MASTER)).loadBattle(battle.id)).toMatchObject({ encounterId: mine.id, encounterIds: [mine.id, his.id] });
      expect(await last("battle")).toEqual({ action: "start", kind: "rencontre", opponent: "", names: ["Iris", "Noé"], formId: "U19", formIds: ["U19", "U16"] });
      expect((await (await as(MASTER)).listRestorePoints(table.id))[0]).toMatchObject({ reason: "battle", payload: { formId: "U19", formIds: ["U19", "U16"] } });
      expect(await map(IRIS)).toMatchObject({ fighting: expect.arrayContaining([iris.id, noe.id]), fights: [{ characters: [iris.id, noe.id], encounters: [mine.id, his.id] }] });
      for (const attempt of [() => meet(iris), async () => (await as(MASTER)).startEncounter(table.id, "R1", "herbes", null, noe.id)]) {
        await expect(attempt()).rejects.toThrow("Ce personnage est en combat : il fera une rencontre après.");
      }

      // A Ball each, at either of them: both are told, and each falls at what it was thrown at. One ready each: it stands for a turn.
      await give(iris, "Poké Ball");
      await give(noe, "Poké Ball");
      const ready = async (character: Character, target: Encounter) => (await as(character === iris ? IRIS : NOE)).throwBall(target.id, character.id, "Poké Ball", ["Charge"]);
      await ready(noe, mine);
      await ready(iris, mine);
      await ready(iris, his);
      expect((await going()).map((one) => one.throwRequests?.map(({ characterId }) => characterId))).toEqual([[noe.id], [iris.id]]);
      expect((await (await as(MASTER)).listBattles(table.id, {}))[0].balls.sort()).toEqual([iris.id, noe.id].sort());
      await update(his.id, { wantsToJoin: true });
      const thrown = await (await as(MASTER)).resolveThrows(his.id, [iris.id]);
      expect(thrown.encounter).toMatchObject({ id: his.id, state: "captured", capturedBy: iris.id, loot: null });
      expect(await oneOf(mine.id)).toMatchObject({ state: "active", throwRequests: [{ characterId: noe.id }] });
      await over(battle);
      expect((await map()).fights).toEqual([]);
      await act(mine.id, "flee");
      // As a page of before: with the first one alone.
      const alone = await meet(iris);
      const { encounterIds: _several, ...before } = draftOf([iris], [alone.id]);
      const [old] = await (await as(MASTER)).startBattles(table.id, [before]);
      expect(await (await as(MASTER)).loadBattle(old.id)).toMatchObject({ encounterId: alone.id, encounterIds: [alone.id] });
      await over(old);
    });

    it("does not let another encounter take the place of that of a fight", async () => {
      const begin = async (character: Character | null) => (await as(MASTER)).startEncounter(table.id, "R1", "herbes", null, character?.id ?? null);
      const whole = await begin(null);
      const hers = await meet(iris);
      // Noé fights both: nobody fights who met them.
      const battle = await fight([noe], [whole.id, hers.id]);
      const said = await events("encounter");
      for (const attempt of [() => begin(null), () => begin(iris), () => meet(iris), () => act(whole.id, "reroll"), () => act(hers.id, "reroll")]) {
        await expect(attempt()).rejects.toThrow(FOUGHT);
      }
      expect((await going()).map((one) => one.id)).toEqual([whole.id, hers.id]);
      expect(await events("encounter")).toEqual(said);
      // The fight is over: another one may come.
      await over(battle);
      const next = [await act(whole.id, "reroll"), await meet(iris)];
      expect((await going()).map((one) => one.id)).toEqual(next.map((one) => one.id));
      expect([whole.id, hers.id]).not.toContain(next[0].id);
    });

    it("has an object on the ground each day in a zone, for the first who takes it", async () => {
      await stage.ground(table.id, "Potion");
      const ground = (await map(NOE)).ground!;
      expect(ground).toEqual({ id: expect.any(String), item: "Potion" });
      await expect(take(noe, IRIS)).rejects.toThrow(NOT_YOURS);
      await expect(take(iris, OTHER)).rejects.toThrow(NOT_YOURS);
      await expect(take(iris, IRIS, { spot: { x: -1, y: 2 } })).rejects.toThrow(BAD_MOVE);
      await expect(take(iris, IRIS, { id: crypto.randomUUID() })).rejects.toThrow(NO_GROUND);
      await stage.seenAgo(MASTER, 61);
      await expect(take(iris, IRIS, ground)).rejects.toThrow(AWAY);
      await stage.seenAgo(MASTER, 1);
      await meet(iris);
      await expect(take(iris, IRIS)).rejects.toThrow(BUSY);
      const before = (await bag(noe)).Potion ?? 0;
      expect(await take(noe, NOE)).toEqual({ item: "Potion", encounter: null });
      expect((await bag(noe)).Potion).toBe(before + 1);
      expect(await last("item")).toMatchObject({ action: "ground", item: "Potion", quantity: 1, characterName: "Noé" });
      expect(await map()).toMatchObject({ ground: null, places: expect.arrayContaining([expect.objectContaining({ characterId: noe.id, x: 8, y: 2 })]) });
      await expect(take(noe, NOE, ground)).rejects.toThrow(NO_GROUND);
      // Elsewhere, another day: others.
      await (await as(MASTER)).setTableClock(table.id, clockAt(3, 9));
      await stage.ground(table.id, "Potion");
      const next = (await map()).ground!;
      expect(next.id).not.toBe(ground.id);
      await go("V1");
      await expect(take(noe, NOE, next)).rejects.toThrow(NO_GROUND);
    });

    it("finds, once in ten, the Pokémon that looks like the object, which it leaves once beaten", async () => {
      await (await as(MASTER)).setTableClock(table.id, clockAt(4, 9));
      await stage.ground(table.id, "Potion");
      const before = (await bag(noe)).Potion ?? 0;
      const { item, encounter } = await take(noe, NOE, { disguised: true });
      // Rémoraid, of the water of the Route.
      expect([item, encounter]).toEqual(["Potion", expect.objectContaining({ formId: "U223", carries: "Potion", metBy: noe.id, place: "visible", spot: { x: 8, y: 2 }, state: "active", visibleId: null })]);
      expect((await bag(noe)).Potion ?? 0).toBe(before);
      expect((await events("encounter")).slice(-2)).toEqual([
        expect.objectContaining({ action: "ground", item: "Potion", formId: "U223", characterName: "Noé" }), expect.objectContaining({ action: "start", formId: "U223", characterName: "Noé" }),
      ]);
      expect((await map()).ground).toBeNull();
      expect(await isKnown(NOE, noe, "U223")).toBe(true);
      // Left, then met again: still the object, and it leaves it to the one who beats it.
      await act(encounter!.id, "escape");
      expect(await others()).toMatchObject([{ id: encounter!.id, formId: "U223", place: "visible", spot: { x: 8, y: 2 }, left: true }]);
      const again = await approach(encounter!.id, iris, IRIS);
      expect(again.carries).toBe("Potion");
      await update(again.id, { hp: 0 });
      await act(again.id, "end");
      const has = (await bag(iris)).Potion ?? 0;
      expect((await (await as(MASTER)).giveDrop(again.id, iris.id)).loot).toEqual({ item: "Potion", characterId: iris.id, characterName: "Iris" });
      expect((await bag(iris)).Potion).toBe(has + 1);
      // No Pokémon of the zone looks like this one: an object like any other.
      await (await as(MASTER)).setTableClock(table.id, clockAt(5, 9));
      await stage.ground(table.id, "Rappel");
      expect(await take(noe, NOE, { disguised: true })).toEqual({ item: "Rappel", encounter: null });
    });

    it("makes one more come for a Miel, or for Doux Parfum, beside who uses it", async () => {
      await give(iris, HONEY, 2);
      const count = async () => (await bag(iris))[HONEY];
      const honey = await count();
      await put(iris, 7, 7);
      const met = await meet(iris);
      await expect(use(iris, HONEY, IRIS)).rejects.toThrow(BUSY);
      await act(met.id, "flee");
      const battle = await fight([iris], [], { kind: "dresseur", title: "Gamin" });
      await expect(use(iris, HONEY, IRIS)).rejects.toThrow(FIGHTING);
      await over(battle);
      expect(await count()).toBe(honey);
      await use(iris, HONEY, IRIS);
      expect(await count()).toBe(honey - 1);
      const [came] = await others();
      expect(came).toMatchObject({ place: "visible", spot: { x: 7, y: 7 }, left: false });
      expect(await last("item")).toMatchObject({ action: "use", item: HONEY, attracted: came.formId, characterName: "Iris" });
      // The only table of the character, when none is said.
      await use(iris, HONEY, IRIS, null);
      expect(await others()).toHaveLength(2);

      // Doux Parfum: again and again, by a Pokémon that stands and knows it.
      const [starter] = noe.pokemon;
      const scent = async (pseudonyme = NOE, pokemonId = starter.id, character = noe) => (await as(pseudonyme)).sweetScent(table.id, character.id, pokemonId, "Carapu (Carapuce)");
      await expect(scent()).rejects.toThrow("Ce Pokémon ne connaît pas Doux Parfum.");
      await (await as(MASTER)).updatePokemon(table.id, starter.id, { moves: ["Charge", "Doux Parfum"], hp: 0 });
      await expect(scent()).rejects.toThrow("Ce Pokémon est K.O. : il ne peut pas utiliser Doux Parfum.");
      await (await as(MASTER)).updatePokemon(table.id, starter.id, { hp: null });
      await expect(scent(IRIS)).rejects.toThrow(NOT_YOURS);
      await expect(scent(NOE, iris.pokemon[0].id)).rejects.toThrow("Ce Pokémon n'est pas dans l'équipe de ce personnage.");
      for (let more = 3; more <= 4; more += 1) expect((await scent()).pokemon).toHaveLength(2 + more);
      const second = (await others()).at(-1)!;
      expect(await last()).toEqual({ action: "scent", characterName: "Noé", pokemon: "Carapu (Carapuce)", formId: second.formId });
      // They stay the day, as the two others: gone the next one, there again the same one.
      await go("V1");
      await go("R1");
      expect(await others()).toHaveLength(4);
      await (await as(MASTER)).setTableClock(table.id, clockAt(2, 9));
      expect(await others()).toEqual([]);

      // Nothing lives in sight there: the honey stays in the bag.
      await give(iris, HONEY);
      await go("D1");
      await expect(use(iris, HONEY, IRIS)).rejects.toThrow(NOTHING_COMES);
      await expect(scent()).rejects.toThrow(NOTHING_COMES);
      expect(await count()).toBe(honey - 1);
    });

    it("spares its user alone the first encounter of a Route, for a Repousse, until the table goes", async () => {
      await give(iris, REPEL, 3);
      await give(noe, REPEL);
      const count = async () => (await bag(iris))[REPEL];
      const total = await count();
      await use(iris, REPEL, IRIS);
      expect(await count()).toBe(total - 1);
      expect(await last("item")).toMatchObject({ action: "use", item: REPEL, repels: true, characterName: "Iris" });
      expect(await map(NOE)).toMatchObject({ repelled: [iris.id], places: [] });
      await expect(use(iris, REPEL, IRIS)).rejects.toThrow(REPELLED);
      const edge = { x: 9, y: 9 };
      expect(await search(iris, IRIS, undefined, edge)).toMatchObject({ mandatory: false });
      expect(await search(noe, NOE, { x: 4, y: 4 }, edge)).toMatchObject({ mandatory: true });
      for (const one of await going()) await act(one.id, "flee");
      // Who already searched needs none; nor does anyone in a town.
      await expect(use(noe, REPEL, NOE)).rejects.toThrow(NOTHING_TO_REPEL);
      await go("V1");
      expect((await map()).repelled).toEqual([]);
      await expect(use(iris, REPEL, IRIS)).rejects.toThrow(NOTHING_TO_REPEL);
      await go("R1");
      expect(await search(iris, IRIS, undefined, edge)).toMatchObject({ mandatory: true });
      expect(await count()).toBe(total - 1);
    });

    it("makes a Pokémon easier to catch with a Baie Nanab, once, out of a fight", async () => {
      const feed = async (target: string, character = noe, pseudonyme = NOE) => (await as(pseudonyme)).feedPokemon(table.id, character.id, target);
      const left = await leave(iris, {}, { bonus: 3 });
      await expect(feed(left.id)).rejects.toThrow("Il n'y a pas de « Baie Nanab » dans le sac.");
      await give(noe, "Baie Nanab", 3);
      await expect(feed(left.id, noe, IRIS)).rejects.toThrow(NOT_YOURS);
      await expect(feed(crypto.randomUUID())).rejects.toThrow(GONE);
      expect((await feed(left.id)).pokemon!.find((one) => one.id === left.id)).toMatchObject({ fed: true });
      expect((await bag(noe))["Baie Nanab"]).toBe(2);
      expect(await last()).toEqual({ action: "nanab", characterName: "Noé", formId: "U19" });
      await expect(feed(left.id)).rejects.toThrow(FED);
      // The bonus follows it in its encounter, where a berry may be given too; left again, it has not forgotten.
      const met = await approach(left.id, iris, IRIS);
      expect(await oneOf(met.id)).toMatchObject({ bonus: 18, fed: true });
      for (const id of [met.id, left.id]) await expect(feed(id)).rejects.toThrow(FED);
      await act(met.id, "end");
      expect((await others()).find((one) => one.id === left.id)).toMatchObject({ fed: true });
      const other = await meet(iris);
      await feed(other.id, noe, MASTER);
      expect(await oneOf(other.id)).toMatchObject({ bonus: 15, fed: true });
      const third = await meet(iris);
      const battle = await fight([iris], [third.id]);
      await expect(feed(third.id)).rejects.toThrow(FEED_BEFORE);
      await over(battle);
      // Sapereau trades it for an object instead.
      await expect(feed((await meet(iris, { formId: "U659" })).id)).rejects.toThrow(FEED_TRADER);
      expect((await bag(noe))["Baie Nanab"]).toBe(1);
    });

    it("takes control of a Pokémon in sight with a Capstick, as a game master says", async () => {
      const stick = async (id: string, action: CapstickAction, character: Character | null = null, pseudonyme = MASTER) =>
        (await (await as(pseudonyme)).capstickPokemon(table.id, id, action, character?.id ?? null)).pokemon!.find((one) => one.id === id);
      const upgrade = async (capstickUpgrades: number) => (await as(MASTER)).updateCharacter(table.id, noe.id, { capstick: true, capstickUpgrades });
      const attempt = (id: string) => stick(id, "try", noe, NOE);
      const one = await leave(iris);
      await expect(attempt(one.id)).rejects.toThrow("Ce personnage n'a pas de Capstick.");
      await upgrade(0);
      await expect(attempt(one.id)).rejects.toThrow("après l'amélioration du Centre Ranger 2.");
      await upgrade(1);
      await expect(stick(one.id, "try", noe, IRIS)).rejects.toThrow(NOT_YOURS);
      await expect(stick(one.id, "caught")).rejects.toThrow("Personne n'essaie de capsticker ce Pokémon.");
      await expect(stick(one.id, "free")).rejects.toThrow("Aucun Capstick ne contrôle ce Pokémon.");
      expect(await attempt(one.id)).toMatchObject({ triedBy: noe.id, heldBy: null });
      expect(await last()).toEqual({ action: "capstick", outcome: "try", characterName: "Noé", formId: "U19" });
      // He gives up; only a game master says what it gives.
      expect(await stick(one.id, "stop", noe, NOE)).toMatchObject({ triedBy: null });
      await attempt(one.id);
      await expect(stick(one.id, "caught", null, NOE)).rejects.toThrow("Seul un meneur de la table dit ce que donne le Capstick.");
      expect(await stick(one.id, "caught")).toMatchObject({ triedBy: null, heldBy: noe.id, capstick: 1 });
      await expect(attempt(one.id)).rejects.toThrow("Un Capstick contrôle déjà ce Pokémon.");
      // Freed, or faced: no longer held, its bonus of capture stays.
      expect(await stick(one.id, "free")).toMatchObject({ heldBy: null, capstick: 1 });
      const met = await approach(one.id, noe, NOE);
      expect(met.capstick).toBe(1);
      await expect(attempt(one.id)).rejects.toThrow(BUSY);
      await act(met.id, "end");

      // What its upgrades do not allow yet.
      const two = await leave(iris, { formId: "U16", types: ["Normal", "Vol"] });
      await expect(attempt(two.id)).rejects.toThrow("Un Pokémon à deux types demande l'amélioration du Centre Ranger 5.");
      await upgrade(2);
      await expect(attempt(two.id)).rejects.toThrow("Un Pokémon volant demande le laser du Centre Ranger 6.");
      await upgrade(3);
      const legend = await leave(iris, { formId: "U150", types: ["Psy"], restricted: true });
      await expect(attempt(legend.id)).rejects.toThrow("Un Pokémon légendaire demande l'amélioration du Centre Ranger 8.");
      await upgrade(4);

      // Another attempt gives up the one before; it stays, it flees, or it attacks: the encounter of who tried.
      await attempt(legend.id);
      expect(await attempt(two.id)).toMatchObject({ triedBy: noe.id });
      expect((await others()).find(({ id }) => id === legend.id)).toMatchObject({ triedBy: null });
      expect(await stick(two.id, "stay")).toMatchObject({ triedBy: null, capstick: null });
      await attempt(two.id);
      expect(await stick(two.id, "flee")).toBeUndefined();
      expect(await last()).toEqual({ action: "capstick", outcome: "flee", characterName: "Noé", formId: "U16" });
      await attempt(legend.id);
      expect(await stick(legend.id, "attack")).toMatchObject({ triedBy: null });
      expect((await going()).find((item) => item.metBy === noe.id)).toMatchObject({ visibleId: legend.id, formId: "U150" });
      await expect(approach(legend.id, iris, IRIS)).rejects.toThrow(TAKEN);

      // Nobody holds anything any longer once the table goes.
      const held = (await map()).pokemon![0];
      for (const { id } of await going()) await act(id, "flee");
      await attempt(held.id);
      await stick(held.id, "caught");
      await go("V1");
      await go("R1");
      expect((await map()).pokemon![0]).toMatchObject({ id: held.id, heldBy: null, capstick: 4 });
      await upgrade(0);
    });

    it("gives the bonus of the Capstick to the Ball thrown at it", async () => {
      await (await as(MASTER)).updateCharacter(table.id, noe.id, { capstick: true, capstickUpgrades: 4 });
      const controlled = await leave(iris);
      const other = await leave(iris);
      await (await as(NOE)).capstickPokemon(table.id, controlled.id, "try", noe.id);
      await (await as(MASTER)).capstickPokemon(table.id, controlled.id, "caught");
      await give(noe, "Poké Ball", 2);
      // 50, and 30 for its level 10: 80 out of the 90 it takes, 95 with the Capstick of R8.
      const throwAt = async (id: string) => {
        const met = await approach(id, noe, NOE);
        await (await as(NOE)).throwBall(met.id, noe.id, "Poké Ball", ["Charge"]);
        const master = await as(MASTER);
        await stage.rolls(50);
        const { encounter } = await master.resolveThrows(met.id, [noe.id]);
        if (encounter.state === "active") await act(encounter.id, "flee");
        return encounter.state;
      };
      expect([await throwAt(other.id), await throwAt(controlled.id)]).toEqual(["active", "captured"]);
    });

    it("comes back with a restore point to what was in sight then", async () => {
      await (await as(MASTER)).updateCharacter(table.id, noe.id, { capstick: true, capstickUpgrades: 4 });
      await (await as(MASTER)).setTableClock(table.id, clockAt(6, 9));
      await stage.ground(table.id, "Rappel");
      const ground = (await map()).ground!;
      for (const item of [HONEY, REPEL, "Baie Nanab"]) await give(noe, item);
      const before = await leave(iris, {}, { hp: 5 });
      const fresh = await leave(iris, { formId: "U16", types: ["Normal", "Vol"] });
      await over(await fight([iris], [], { kind: "dresseur", title: "Gamin" }));
      const point = (await (await as(MASTER)).listRestorePoints(table.id)).find((one) => one.reason === "battle")!;
      const then = await map();

      // All that may be done since.
      await use(noe, REPEL, NOE);
      await use(noe, HONEY, NOE);
      await (await as(NOE)).feedPokemon(table.id, noe.id, fresh.id);
      await (await as(NOE)).capstickPokemon(table.id, fresh.id, "try", noe.id);
      await (await as(MASTER)).capstickPokemon(table.id, fresh.id, "caught");
      const met = await approach(before.id, iris, IRIS);
      await update(met.id, { hp: 0 });
      await act(met.id, "end");
      await leave(iris);
      await take(noe, NOE);
      expect(await map()).toMatchObject({ ground: null, repelled: [noe.id] });
      await go("V1");

      expect(await (await as(MASTER)).restoreTable(point.id)).toMatchObject({ zone: "R1" });
      expect((await map()).pokemon).toEqual(then.pokemon);
      expect(await map()).toMatchObject({ ground, repelled: [] });
      const again = await approach(before.id, iris, IRIS);
      expect(await oneOf(again.id)).toMatchObject({ hp: 5, bonus: 0, fed: false });
      await act(again.id, "flee");
      const other = await approach(fresh.id, iris, IRIS);
      expect(await oneOf(other.id)).toMatchObject({ bonus: 0, fed: false, capstick: null });
    });
  });
}
