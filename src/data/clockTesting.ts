/**
 * The story of the clock of a table, of its day and its night (migration 0026), told once to both adapters: that of the browser
 * (localAdapter.clock.test.ts) and that of the base, on the migrations kept in memory (src/db/clock.db.test.ts). The same hours, the same
 * forms, the same messages.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { emptySheet } from "../domain/character";
import { trainerFight } from "../domain/combat/fightTesting";
import { clockAt, DAY, HOUR, LAST_CLOCK } from "../domain/rules/clock";
import { hpAtLevel, sameShare } from "../domain/rules/stats";
import type { Character, Encounter, EncounterPlace, OwnedPokemon, Scenario, Table } from "../types";
import { hourForm } from "./dayForms";
import { currentSeason, encounterBlock, type EncounterData } from "./encounterRules";
import encounters from "./encounters.json";
import type { GameAdapter } from "./gameAdapter";
import { seasonalForm } from "./seasonForms";

export interface ClockStage {
  /** The adapter of an account, created the first time it is called for, signed in. */
  as: (pseudonyme: string) => Promise<GameAdapter>;
  close: () => Promise<void>;
}

const DATA = encounters as unknown as EncounterData;
const WAIT = "Ce personnage campe : il agira quand le meneur aura avancé l'heure.";

export function tellClockStory(name: string, open: () => Promise<ClockStage>): void {
  describe(name, () => {
    let stage: ClockStage;
    let table: Table;
    let iris: Character;
    let noe: Character;
    let guard: Character;

    const as = (pseudonyme: string) => stage.as(pseudonyme);
    const IRIS = "Joueur d'Iris";
    const NOE = "Joueur de Noé";
    const MASTER = "Meneuse";
    const create = async (pseudonyme: string, character: string, pokemonId: string, nickname: string, npc = false): Promise<Character> => {
      const adapter = await as(pseudonyme);
      const draft = await adapter.createCharacter({ npc, tableId: table.id });
      await adapter.saveCharacter(draft.id, { ...emptySheet(table.id), name: character, starter: { pokemonId, nickname, sex: "f", shiny: false } });
      return adapter.completeCharacter(draft.id, { 5: ["Charge"] });
    };
    /** The table as a member of it receives it. */
    const seen = async (pseudonyme = MASTER, id = table.id): Promise<Table> => {
      const adapter = await as(pseudonyme);
      return (await adapter.listTables((await adapter.currentUser())!.id)).tables.find((one) => one.id === id)!;
    };
    const set = async (clock: number | null, pseudonyme = MASTER, id = table.id) => (await as(pseudonyme)).setTableClock(id, clock);
    const later = async (hours: number) => set((await seen()).clock! + hours * HOUR);
    const read = async (character: Character) => {
      const found = (await (await as(MASTER)).listTableCharacters(table.id)).find((one) => one.id === character.id);
      if (!found?.full) throw new Error("Absent.");
      return found;
    };
    const named = async (nickname: string, character = iris): Promise<OwnedPokemon> => {
      const found = (await read(character)).pokemon.find((one) => one.nickname === nickname);
      if (!found) throw new Error(`Pokémon inconnu : ${nickname}.`);
      return found;
    };
    const events = async (type: "clock" | "camp" | "heal") => (await (await as(NOE)).listTableEvents(0, table.id)).filter((event) => event.type === type);
    /** A Pokémon a game master chose, met by Iris. */
    const meet = async (formId: string, level: number, sex: "m" | "f", types: string[] = ["Normal"]): Promise<Encounter> =>
      (await as(MASTER)).startChosenEncounter(table.id, { characterId: iris.id, zone: "V1", place: "herbes", formId, level, sex, shiny: false, types, restricted: false });
    /** The same, caught at once. */
    const catchOne = async (formId: string, level: number, sex: "m" | "f", nickname: string): Promise<void> => {
      await (await as(MASTER)).addItem(table.id, iris.id, "Master Ball", 1);
      const { id } = await meet(formId, level, sex);
      await (await as(IRIS)).throwBall(id, iris.id, "Master Ball", []);
      const { pokemon } = await (await as(MASTER)).resolveThrows(id, [iris.id]);
      await (await as(IRIS)).updatePokemon(null, pokemon!.id, { nickname });
    };
    const evolve = async (nickname: string, to: string, pseudonyme = IRIS) => {
      const { id } = await named(nickname);
      return (await as(pseudonyme)).evolvePokemon(table.id, id, to, nickname, to);
    };
    /** A fight of Iris, played to its end or closed before. */
    const fight = async (ends: boolean) => {
      const draft = trainerFight(iris);
      const [{ id, version }] = await (await as(MASTER)).startBattles(table.id, [draft]);
      if (ends) await (await as(MASTER)).saveBattle(id, version, { ...draft.save, step: "fin" });
      else await (await as(MASTER)).closeBattle(id, version);
    };
    const offer = async () => {
      const { clockOffer } = await seen();
      return clockOffer && { reason: clockOffer.reason, minutes: clockOffer.minutes };
    };
    /** A meal of Iris, accepted. */
    const camp = async (food = "Baie Oran", character = iris, pseudonyme = IRIS) => {
      await (await as(MASTER)).addItem(table.id, character.id, food, 1);
      await (await as(pseudonyme)).proposeCamp(table.id, character.id, { food, effects: [], score: 50 });
      return (await as(MASTER)).answerCamp(table.id, character.id, true);
    };
    const hurt = async (nickname: string, hp: number | null) => (await as(MASTER)).setPokemonHp(table.id, (await named(nickname)).id, hp, nickname);

    beforeAll(async () => {
      stage = await open();
      const master = await as(MASTER);
      table = await master.createTable((await master.currentUser())!.id, "Uneon");
      for (const player of [IRIS, NOE]) {
        const adapter = await as(player);
        await adapter.joinTable((await adapter.currentUser())!.id, table.inviteCode);
      }
      await as("Inconnu");
      iris = await create(IRIS, "Iris", "U1", "Bulbi");
      noe = await create(NOE, "Noé", "U7", "Cara");
      guard = await create(MASTER, "Garde", "U4", "Sala", true);
      await (await as(MASTER)).setTableZone(table.id, "V1");
    });
    afterAll(() => stage.close());

    it("starts in the morning of the day 1, or in the afternoon for the first prologue", async () => {
      expect(table).toMatchObject({ clock: clockAt(1, 7), dayStart: 0, clockOffer: null });
      for (const [scenario, hour] of [["prologue1", 14], ["prologue2", 7], ["campagne", 7]] as Array<[Scenario, number]>) {
        await (await as(MASTER)).setTableScenario(table.id, scenario);
        expect((await seen(NOE)).clock, scenario).toBe(clockAt(1, hour));
      }
      await (await as(MASTER)).setTableZone(table.id, "V1");
      expect((await read(iris)).moment).toBe("jour");
    });

    it("is set by a game master only, on to any hour or back, and tells it in the journal", async () => {
      for (const other of [IRIS, "Inconnu"]) await expect(set(clockAt(1, 17), other)).rejects.toThrow("Seul un meneur de la table change l'heure.");
      for (const wrong of [-1, LAST_CLOCK + 1]) await expect(set(wrong)).rejects.toThrow("L'heure va du jour 1 à 0 h au jour 1000.");
      expect(await seen()).toMatchObject({ clock: clockAt(1, 7) });
      const points = (await (await as(MASTER)).listRestorePoints(table.id)).length;
      expect(await set(LAST_CLOCK)).toMatchObject({ id: table.id, clock: LAST_CLOCK, clockOffer: null });
      expect(await set(clockAt(1, 17))).toMatchObject({ clock: clockAt(1, 17) });
      // The same hour again: nothing to tell.
      await set(clockAt(1, 17));
      expect(await seen(IRIS)).toMatchObject({ clock: clockAt(1, 17) });
      expect((await events("clock")).map((event) => event.payload)).toEqual([
        { from: clockAt(1, 7), to: LAST_CLOCK, dayStart: 0 }, { from: LAST_CLOCK, to: clockAt(1, 17), dayStart: 0 },
      ]);
      // The hour of a scenario only counts until a game master changed it.
      await (await as(MASTER)).setTableScenario(table.id, "prologue1");
      expect((await seen()).clock).toBe(clockAt(1, 17));
      await (await as(MASTER)).setTableScenario(table.id, "campagne");
      await (await as(MASTER)).setTableZone(table.id, "V1");
      expect(await (await as(MASTER)).listRestorePoints(table.id)).toHaveLength(points);
    });

    it("changes its game day at midnight, or at 6 h when a game master says so", async () => {
      const start = async (hour: number, pseudonyme = MASTER) => (await as(pseudonyme)).setTableDayStart(table.id, hour);
      for (const other of [IRIS, "Inconnu"]) await expect(start(3, other)).rejects.toThrow("Seul un meneur de la table change l'heure.");
      for (const wrong of [-1, 3, 7]) await expect(start(wrong)).rejects.toThrow("Le jour de jeu change à minuit ou à 6 h.");
      const before = (await events("clock")).length;
      const { clock } = await seen();
      expect(await start(6)).toMatchObject({ id: table.id, clock, dayStart: 6 });
      await start(6);
      expect(await seen(IRIS)).toMatchObject({ clock, dayStart: 6 });
      await set(clockAt(1, 18));
      await start(0);
      await set(clockAt(1, 17));
      expect((await events("clock")).slice(before).map((event) => event.payload)).toEqual([
        { dayStart: 6 }, { from: clock, to: clockAt(1, 18), dayStart: 6 }, { dayStart: 0 }, { from: clockAt(1, 18), to: clockAt(1, 17), dayStart: 0 },
      ]);
    });

    it("gives the Pokémon their form of the hour, and leaves them their share of HP and all the rest", async () => {
      await catchOne("U133J", 20, "f", "Évo");
      // Met by day, whatever the letter it is asked with.
      await catchOne("U200Nf", 20, "f", "Feu");
      await (await as(MASTER)).evolvePokemon(table.id, (await named("Sala", guard)).id, "U877N", "Sala", "Morpeko");
      const forms = async () => [(await named("Évo")).formId, (await named("Feu")).formId, (await named("Sala", guard)).formId, (await named("Bulbi")).formId];
      expect(await forms()).toEqual(["U133J", "U200J", "U877J", "U1"]);
      const [byDay, byNight] = [hpAtLevel(70, 20), hpAtLevel(60, 20)];
      expect(byNight).toBeLessThan(byDay);
      await hurt("Feu", 10);
      await hurt("Évo", 7);
      await (await as(MASTER)).updatePokemon(table.id, (await named("Évo")).id, { status: "Poison" });
      const { formId: _form, ...same } = await named("Évo");
      await set(clockAt(1, 18));
      expect(await named("Évo")).toEqual({ ...same, formId: "U133N" });
      await (await as(MASTER)).updatePokemon(table.id, (await named("Évo")).id, { status: null });
      expect(await forms()).toEqual(["U133N", "U200Nf", "U877N", "U1"]);
      expect((await read(iris)).moment).toBe("nuit");
      expect([(await named("Feu")).hp, (await named("Évo")).hp]).toEqual([sameShare(10, byDay, byNight), 7]);
      // K.O. it stays K.O., and at its best it stays at its best.
      await hurt("Feu", 0);
      await hurt("Évo", null);
      await set(clockAt(2, 6));
      expect(await forms()).toEqual(["U133J", "U200J", "U877J", "U1"]);
      expect([(await named("Feu")).hp, (await named("Évo")).hp]).toEqual([0, null]);
      // The same share each time, and never K.O. because of the hour.
      await hurt("Feu", 30);
      await set(clockAt(2, 20));
      const less = sameShare(30, byDay, byNight);
      expect(less).toBeLessThan(30);
      expect((await named("Feu")).hp).toBe(less);
      await set(clockAt(3, 12));
      expect((await named("Feu")).hp).toBe(sameShare(less, byNight, byDay));
      await hurt("Feu", 1);
      await set(clockAt(2, 20));
      expect((await named("Feu")).hp).toBe(1);
      await hurt("Feu", null);
      // Its two forms are in the Pokédex of its trainer.
      const marks = (await (await as(IRIS)).loadPokedex())[iris.id];
      expect(marks.filter((mark) => /^U133/.test(mark.pokemonId)).map(({ pokemonId, owned, current }) => [pokemonId, owned, current]).sort()).toEqual([["U133J", true, false], ["U133N", true, true]]);
      await set(clockAt(2, 12));
    });

    it("meets the wild Pokémon of the hour", async () => {
      const among = (place: EncounterPlace, moment: "jour" | "nuit") =>
        encounterBlock(DATA.V1, place, moment, currentSeason(), false, "campagne")!.slots.flatMap(({ pokemonId }) => (["m", "f"] as const).map((sex) => hourForm(seasonalForm(pokemonId), sex, moment)));
      const draw = async (place: EncounterPlace) => (await as(MASTER)).startEncounter(table.id, "V1", place);
      let met = await draw("visible");
      expect(met.period).toBe("jour");
      expect(among("visible", "jour")).toContain(met.formId);
      const chosen = await meet("U877+1N", 12, "f");
      expect(chosen).toMatchObject({ formId: "U877+1J", types: ["Normal", "Ténèbres"], period: "jour" });
      // Even while it fights, it changes with the hour, and keeps its HP.
      await (await as(MASTER)).updateEncounter(chosen.id, { hp: 5, status: "Poison" });
      const draft = { ...trainerFight(iris), kind: "rencontre" as const, title: "", encounterId: chosen.id };
      const [{ id, version }] = await (await as(MASTER)).startBattles(table.id, [draft]);
      const underWay = async () => (await as(MASTER)).getTableEncounter(table.id);
      // Her trainer card notes the form of the night as seen (not for a beginner).
      await (await as(MASTER)).updateCharacter(table.id, iris.id, { expertise: "confirme" });
      await set(clockAt(2, 23));
      expect(await underWay()).toMatchObject({ id: chosen.id, formId: "U877+1N", types: ["Combat", "Ténèbres"], period: "nuit", hp: 5, status: "Poison", level: 12, maxHp: chosen.maxHp });
      expect((await (await as(IRIS)).loadPokedex())[iris.id].map((mark) => mark.pokemonId)).toContain("U877+1N");
      await (await as(MASTER)).updateCharacter(table.id, iris.id, { expertise: "debutant" });
      await (await as(MASTER)).closeBattle(id, version);
      // Another one asked for is drawn at the hour it is.
      met = await (await as(MASTER)).encounterAction(chosen.id, "reroll");
      expect(met.period).toBe("nuit");
      expect(among("herbes", "nuit")).toContain(met.formId);
      for (let index = 0; index < 5; index += 1) expect(among("visible", "nuit")).toContain((await draw("visible")).formId);
      // A place alike by day and by night is met at an hour too.
      expect(await draw("eau")).toMatchObject({ place: "eau", period: "nuit" });
      expect(await meet("U877+1J", 12, "f")).toMatchObject({ formId: "U877+1N", types: ["Combat", "Ténèbres"], period: "nuit" });
      expect(await meet("U4", 12, "f", ["Feu"])).toMatchObject({ formId: "U4", types: ["Feu"] });
      await (await as(MASTER)).encounterAction((await (await as(MASTER)).getTableEncounter(table.id))!.id, "end");
      await set(clockAt(3, 12));
    });

    it("lets a player evolve a Pokémon at the right hour only, and a game master at any", async () => {
      await catchOne("U203", 40, "f", "Gira");
      await catchOne("U971J", 40, "m", "Tombe");
      await catchOne("U688J", 40, "f", "Oper");
      await expect(evolve("Oper", "U689N")).rejects.toThrow("Ce Pokémon ne peut pas évoluer ainsi");
      await expect(evolve("Gira", "U981T")).rejects.toThrow("Cette évolution attend la nuit.");
      // « Nv36, Pierre Nuit »: that is an object, and its level is enough by day.
      expect(await evolve("Tombe", "U972J")).toMatchObject({ formId: "U972J" });
      await set(clockAt(3, 21));
      // That of the night evolves as that of the day does.
      await expect(evolve("Oper", "U689J")).rejects.toThrow("Ce Pokémon ne peut pas évoluer ainsi");
      expect(await evolve("Oper", "U689N")).toMatchObject({ formId: "U689N" });
      await expect(evolve("Gira", "U981F")).rejects.toThrow("Cette évolution attend le jour.");
      // Too soon whatever the hour: that is what is said.
      await expect(evolve("Évo", "U134")).rejects.toThrow("Ce Pokémon ne peut pas évoluer ainsi : seulement dans sa lignée, une fois le niveau atteint.");
      expect(await evolve("Gira", "U981F", MASTER)).toMatchObject({ formId: "U981F" });
      await (await as(MASTER)).evolvePokemon(table.id, (await named("Gira")).id, "U203", "Gira", "Girafarig");
      expect(await evolve("Gira", "U981T")).toMatchObject({ formId: "U981T" });
      // What a game master wrote only follows its text.
      await (await as(MASTER)).setMasterSpeciesChange("U1", { evolutions: [{ to: "U2", level: 5, condition: "De jour" }, { to: "U981T", level: 5, condition: null }] });
      await expect(evolve("Bulbi", "U2")).rejects.toThrow("Cette évolution attend le jour.");
      await set(clockAt(4, 9));
      await expect(evolve("Bulbi", "U3")).rejects.toThrow("Ce Pokémon ne peut pas évoluer ainsi : seulement dans sa lignée, une fois le niveau atteint.");
      expect(await evolve("Bulbi", "U981T")).toMatchObject({ formId: "U981T" });
      await (await as(MASTER)).setMasterSpeciesChange("U1", null);
      await (await as(MASTER)).evolvePokemon(table.id, (await named("Bulbi")).id, "U1", "Bulbi", "Bulbizarre");
    });

    it("proposes an hour after a fight and eight after a rest at the camp, until a game master chose", async () => {
      expect(await offer()).toBeNull();
      await fight(false);
      expect(await offer()).toBeNull();
      await fight(true);
      expect(await offer()).toEqual({ reason: "battle", minutes: 60 });
      // Two fights are not two hours.
      await fight(true);
      expect(await offer()).toEqual({ reason: "battle", minutes: 60 });
      const { clock } = await seen();
      expect(await set(null)).toMatchObject({ clock, clockOffer: null });
      await fight(true);
      await (await as(MASTER)).addItem(table.id, guard.id, "Tente", 1);
      await camp("Miel", guard, MASTER);
      await fight(true);
      await (await as(MASTER)).setTableZone(table.id, "R1");
      expect(await offer()).toEqual({ reason: "camp", minutes: 480 });
      const before = (await events("clock")).length;
      await later(8);
      expect(await offer()).toBeNull();
      expect((await events("clock")).slice(before).map((event) => event.payload)).toEqual([{ from: clock, to: clock! + 480, dayStart: 0 }]);
      // An NPC does not wait for the hour.
      expect((await read(guard)).resting).toBe(false);
      expect((await events("camp")).map((event) => event.payload.action)).toEqual(["propose", "accept"]);
      // The way to another zone takes an hour as well (migration 0029); for as long, the last reason is told.
      await fight(true);
      await (await as(MASTER)).setTableZone(table.id, "V1");
      expect(await offer()).toEqual({ reason: "zone", minutes: 60 });
      await fight(true);
      expect(await offer()).toEqual({ reason: "battle", minutes: 60 });
      await set(null);
    });

    it("gives HP back by one meal a game day, and makes its player wait for the hour", async () => {
      await set(clockAt(5, 12));
      for (const item of ["Tente", "Baie Ceriz", "Potion"]) await (await as(MASTER)).addItem(table.id, iris.id, item, 1);
      await (await as(NOE)).rollDice(table.id, noe.id, 20, "d20", false);
      await hurt("Évo", 1);
      const first = await camp("Miel");
      expect(first).toMatchObject({ restingIn: [table.id], mealIn: [table.id] });
      const fed = (await named("Évo")).hp!;
      expect(fed).toBeGreaterThan(1);
      expect((await events("camp")).at(-1)?.payload).toMatchObject({ action: "accept", healed: 1, again: false });
      // Everyone of the table sees who is at the camp.
      expect((await (await as(NOE)).listTableCharacters(table.id)).filter((one) => one.resting).map((one) => one.id)).toEqual([iris.id]);

      const own = await read(iris);
      const [evo, feu] = [await named("Évo"), await named("Feu")];
      const encounter = await meet("U659", 12, "f", ["Sol"]);
      const player = await as(IRIS);
      const gestures = (from: string | null): Array<[string, () => Promise<unknown>]> => [
        ["hold", () => player.holdItem(from, evo.id, "Baie Ceriz", "Évo")],
        ["use", () => player.applyItem(from, iris.id, "Potion", evo.id, "Évo")],
        ["give", () => player.giveItem(table.id, iris.id, "Potion", 1, noe.id)],
        ["craft", () => player.craftItem(from, iris.id, "Poké Ball", 0)],
        ["release", () => player.releasePokemon(from, feu.id, "Feu")],
        ["level", () => player.levelUpPokemon(from, evo.id, "Évo")],
        ["team level", () => player.levelUpTeam(from, iris.id, 1, {})],
        ["evolve", () => player.evolvePokemon(from, own.pokemon[0].id, "U2", "Bulbi", "Herbizarre")],
        ["form", () => player.changePokemonForm(from, evo.id, "U133", [])],
        ["moves", () => player.updatePokemon(null, evo.id, { nickname: "Évo", moves: ["Charge"] })],
        ["store", () => player.storePokemon(from, feu.id, false)],
        ["take", () => player.takePokemon(from, feu.id, null, false)],
        ["Centre", () => player.healAtCenter(table.id, iris.id)],
        ["shop", () => player.enterShop(table.id, iris.id, "V1", "Boutique")],
        ["Ball", () => player.throwBall(encounter.id, iris.id, "Poké Ball", [])],
        ["barter", () => player.barter(encounter.id, iris.id, "Baie Oran")],
      ];
      for (const from of [table.id, null]) for (const [gesture, act] of gestures(from)) await expect(act(), gesture).rejects.toThrow(WAIT);
      expect(await read(iris)).toEqual(own);
      // Its order, its nicknames and its texts stay its player's; and a game master does what they want.
      const team = own.pokemon.filter((one) => one.slot !== null).map((one) => one.id);
      await (await as(IRIS)).reorderTeam(table.id, iris.id, team);
      await (await as(IRIS)).updatePokemon(null, evo.id, { nickname: "Évo" });
      await (await as(IRIS)).saveCharacter(iris.id, { ...own.sheet, story: "Au coin du feu." });
      await (await as(MASTER)).holdItem(table.id, evo.id, "Baie Ceriz", "Évo");
      await (await as(MASTER)).holdItem(table.id, evo.id, null, "Évo");

      // A second meal the same day: no HP, and the day stays that of the first one.
      await hurt("Évo", 1);
      await camp("Miel");
      expect((await named("Évo")).hp).toBe(1);
      expect((await events("camp")).at(-1)?.payload).toMatchObject({ action: "accept", healed: 0, again: true });
      // Refused or left aside, the time proposed ends the camp all the same.
      await set(null);
      expect(await read(iris)).toMatchObject({ resting: false, restingIn: [], mealIn: [table.id], moment: "jour" });
      expect((await events("camp")).at(-1)).toMatchObject({ characterId: iris.id, payload: { action: "end", characterName: "Iris" } });
      await (await as(IRIS)).holdItem(table.id, evo.id, "Baie Ceriz", "Évo");
      await (await as(IRIS)).holdItem(table.id, evo.id, null, "Évo");
      // At midnight it is another game day, unless it changes when the day breaks.
      await set(clockAt(5, 23));
      expect((await read(iris)).mealIn).toEqual([table.id]);
      await set(clockAt(6, 2));
      expect((await read(iris)).mealIn).toEqual([]);
      await (await as(MASTER)).setTableDayStart(table.id, 6);
      expect((await read(iris)).mealIn).toEqual([table.id]);
      await set(clockAt(6, 6));
      expect((await read(iris)).mealIn).toEqual([]);
      await (await as(MASTER)).setTableDayStart(table.id, 0);
      await set(clockAt(6, 6));
      expect((await read(iris)).mealIn).toEqual([]);
      await camp("Miel");
      expect((await named("Évo")).hp).toBe(fed);
      const ends = (await events("camp")).filter((event) => event.payload.action === "end").length;
      expect(await later(8)).toMatchObject({ clock: clockAt(6, 14), clockOffer: null });
      expect((await read(iris)).restingIn).toEqual([]);
      // The hour tells it on its own.
      expect((await events("camp")).filter((event) => event.payload.action === "end")).toHaveLength(ends);
      // Nobody was hurt: the meal of the day is still to come.
      await hurt("Évo", null);
      await set(clockAt(7, 9));
      expect(await camp("Miel")).toMatchObject({ restingIn: [table.id], mealIn: [] });
      await set(clockAt(7, 12));
    });

    it("takes its status away from a Pokémon left in the PC for a whole game day", async () => {
      const store = async (nickname: string) => (await as(IRIS)).storePokemon(table.id, (await named(nickname)).id, false);
      const ill = async (nickname: string, status: string | null = "Poison") => (await as(MASTER)).updatePokemon(table.id, (await named(nickname)).id, { status });
      const statuses = async () => [(await named("Feu")).status, (await named("Tombe")).status, (await named("Évo")).status];
      await ill("Feu");
      await ill("Tombe");
      await ill("Évo", "Brûlure");
      await hurt("Feu", 5);
      await store("Feu");
      await later(12);
      await store("Tombe");
      await later(11);
      expect(await statuses()).toEqual(["Poison", "Poison", "Brûlure"]);
      // An hour set by mistake, then put right, is no time in the PC.
      await later(-5);
      await later(5);
      expect(await statuses()).toEqual(["Poison", "Poison", "Brûlure"]);
      const before = (await events("heal")).length;
      await later(1);
      expect(await statuses()).toEqual([null, "Poison", "Brûlure"]);
      expect((await events("heal")).slice(before)).toMatchObject([{ characterId: iris.id, payload: { characterName: "Iris", place: "pc", count: 1 } }]);
      // It only lost its status.
      expect((await named("Feu")).hp).toBeLessThan(hpAtLevel(60, 20));
      // Taken back for a moment, its day starts again.
      await (await as(IRIS)).takePokemon(table.id, (await named("Tombe")).id, null, false);
      await store("Tombe");
      await later(20);
      expect(await statuses()).toEqual([null, "Poison", "Brûlure"]);
      await later(24);
      expect(await statuses()).toEqual([null, null, "Brûlure"]);
      await ill("Évo", null);
      await (await as(MASTER)).setPokemonHp(table.id, (await named("Feu")).id, null, "Feu");
    });

    it("comes back with a restore point, and the forms, the meal and the time in the PC with it", async () => {
      await set(clockAt(20, 15));
      await hurt("Évo", 1);
      await camp("Miel");
      await (await as(MASTER)).updatePokemon(table.id, (await named("Tombe")).id, { status: "Gel" });
      await set(clockAt(20, 18));
      await (await as(MASTER)).setTableDayStart(table.id, 6);
      await evolve("Gira", "U203", MASTER);
      const [point] = await (await as(MASTER)).listRestorePoints(table.id);
      expect(point.reason).toBe("evolution");
      await set(clockAt(21, 12));
      await (await as(MASTER)).setTableDayStart(table.id, 0);
      await fight(true);
      expect([(await named("Évo")).formId, (await read(iris)).mealIn]).toEqual(["U133J", []]);
      const view = await (await as(MASTER)).viewRestorePoint(point.id);
      expect([view.before.clock, view.now.clock]).toEqual([clockAt(20, 18), clockAt(21, 12)]);
      expect([view.before.dayStart, view.now.dayStart]).toEqual([6, 0]);
      expect(await (await as(MASTER)).restoreTable(point.id)).toMatchObject({ clock: clockAt(20, 18), dayStart: 6, clockOffer: null });
      expect([(await named("Évo")).formId, (await named("Gira")).formId]).toEqual(["U133N", "U981T"]);
      expect(await read(iris)).toMatchObject({ moment: "nuit", mealIn: [table.id] });
      // Three hours with its status before the point, and twenty-one more.
      await later(20);
      expect((await named("Tombe")).status).toBe("Gel");
      await later(1);
      expect((await named("Tombe")).status).toBeNull();
    });

    it("follows the table whose clock moved last, or that was joined since", async () => {
      const OTHER = "Autre meneuse";
      const other = await as(OTHER);
      const second = await other.createTable((await other.currentUser())!.id, "Ailleurs");
      const player = await as(IRIS);
      await player.joinTable((await player.currentUser())!.id, second.inviteCode);
      await set(clockAt(25, 22));
      const own = async () => (await (await as(IRIS)).listCharacters()).find((one) => one.id === iris.id)!;
      const evo = async () => [(await own()).moment, (await own()).pokemon.find((one) => one.nickname === "Évo")!.formId];
      expect(await evo()).toEqual(["nuit", "U133N"]);
      // It comes to a table where it is day.
      await (await as(IRIS)).setCharacterTable(iris.id, second.id, true);
      expect(await evo()).toEqual(["jour", "U133J"]);
      await set(clockAt(25, 23));
      expect(await evo()).toEqual(["nuit", "U133N"]);
      await set(clockAt(2, 9), OTHER, second.id);
      expect(await evo()).toEqual(["jour", "U133J"]);
      // At the camp of a table, it still plays at the other.
      await camp("Miel");
      const { id } = await named("Évo");
      await (await as(IRIS)).holdItem(second.id, id, "Baie Ceriz", "Évo");
      for (const from of [table.id, null]) await expect((async () => (await as(IRIS)).holdItem(from, id, null, "Évo"))()).rejects.toThrow(WAIT);
      expect((await own()).restingIn).toEqual([table.id]);
      // It goes away from it, then its player does: the hour is that of the table that stays.
      await (await as(IRIS)).setCharacterTable(iris.id, second.id, false);
      expect(await evo()).toEqual(["nuit", "U133N"]);
      await (await as(IRIS)).setCharacterTable(iris.id, second.id, true);
      expect(await evo()).toEqual(["jour", "U133J"]);
      await (await as(IRIS)).leaveTable(second.id);
      expect(await evo()).toEqual(["nuit", "U133N"]);
      await (await as(IRIS)).joinTable((await (await as(IRIS)).currentUser())!.id, second.inviteCode);
      expect((await own()).moment).toBe("jour");
      await (await as(OTHER)).deleteTable(second.id);
      expect(await evo()).toEqual(["nuit", "U133N"]);
      // Nowhere any more: its Pokémon keep the form they have.
      await (await as(IRIS)).setCharacterTable(iris.id, table.id, false);
      expect(await own()).toMatchObject({ moment: null, restingIn: [], mealIn: [] });
      await set(clockAt(26, 10));
      expect(await evo()).toEqual([null, "U133N"]);
      await (await as(IRIS)).setCharacterTable(iris.id, table.id, true);
      expect(await evo()).toEqual(["jour", "U133J"]);
    });

    it("goes on from a day to the next for weeks", async () => {
      await set(clockAt(1, 0));
      expect(await set(DAY * 30)).toMatchObject({ clock: clockAt(31, 0) });
    });
  });
}
