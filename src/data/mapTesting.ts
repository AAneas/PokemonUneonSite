/**
 * The story of the map of the zone of a table (migration 0028) and of the Pokémon in sight there (0029, 0030), told once to both adapters:
 * that of the browser (localAdapter.map.test.ts) and that of the base, on the migrations kept in memory (src/db/map.db.test.ts). The
 * same rights, the same places, the same messages.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { emptySheet } from "../domain/character";
import { createBattle, sendIn } from "../domain/combat/battle";
import { mon, plain } from "../domain/combat/fightTesting";
import { shownOf, stepOf } from "../domain/combat/shownBattle";
import { BAD_MOVE, BUSY, GONE, IN_ENCOUNTER, MAP_CHANGED, MAP_TOO_HEAVY, MAP_WEIGHT_MAX, MOVED_ZONE, NOT_YOUR_CHARACTER, OUT_OF_SIGHT, TAKEN } from "../domain/map/mapRules";
import type { ZoneMap } from "../domain/map/zoneMap";
import { clockAt } from "../domain/rules/clock";
import type { BattleDraft, Character, MapMove, MapPokemon, MapSpot, MapWeather, Table, TableMap } from "../types";
import type { GameAdapter } from "./gameAdapter";
import { BATTLE_OVER, NOTE_MOVED_ON } from "./rpc";

export interface MapStage {
  /** The adapter of an account, created the first time it is called for, signed in. */
  as: (pseudonyme: string) => Promise<GameAdapter>;
  /** As if an account had not called the base for that many minutes. */
  seenAgo: (pseudonyme: string, minutes: number) => Promise<void>;
  /** How many places, maps, Pokémon in sight and objects on the ground of a table are still kept. */
  kept: (tableId: string) => Promise<{ places: number; maps: number; pokemon: number; items: number }>;
  close: () => Promise<void>;
}

const AWAY = "Aucun meneur n'est connecté : il faut attendre son retour.";
const NOT_HERE = "Ce personnage ne joue pas à cette table.";
const STRANGER = "Vous n'êtes pas dans cette table.";

export function tellMapStory(name: string, open: () => Promise<MapStage>): void {
  describe(name, () => {
    let stage: MapStage;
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
    const move = async (moves: MapMove[], pseudonyme = MASTER, zone = "V1") => (await as(pseudonyme)).moveOnMap(table.id, zone, moves);
    const names = () => new Map([[iris.id, "Iris"], [noe.id, "Noé"], [guard.id, "Garde"]]);
    /** « Iris V1 3,4 » for each place, in the order of the names. */
    const told = (found: TableMap) => found.places.map((place) => `${names().get(place.characterId)} ${place.zone} ${place.x},${place.y}${place.searched ? " (a fouillé)" : ""}`).sort();
    const go = async (zone: string) => (await as(MASTER)).setTableZone(table.id, zone);
    const search = async (character: Character, pseudonyme: string, zone = "R1", spot = { x: 9, y: 8 }, type: string | null = null, from: MapSpot | null = null) =>
      (await as(pseudonyme)).searchGrass(table.id, character.id, zone, spot, type, from);
    const end = async () => {
      for (const one of await (await as(MASTER)).listEncounters(table.id)) if (one.state === "active") await (await as(MASTER)).encounterAction(one.id, "end");
    };
    const events = async (type: "zone" | "encounter") => (await (await as(NOE)).listTableEvents(0, table.id)).filter((event) => event.type === type).map((event) => event.payload);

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
    });
    afterAll(() => stage.close());

    it("is empty at first, for the members of the table only", async () => {
      expect(table).toMatchObject({ zone: "V1", visited: ["V1"], cameFrom: null, weather: null });
      for (const reader of [MASTER, IRIS]) {
        const { pokemon, ground, ...empty } = await map(reader);
        expect(empty).toEqual({
          zone: "V1", visited: ["V1"], cameFrom: null, weather: null, masterOnline: true, mapVersion: 0, places: [], fighting: [], fights: [], repelled: [],
        });
        expect(pokemon).toHaveLength(2);
        expect(ground).toEqual({ id: expect.any(String), item: expect.any(String) });
      }
      await expect(map(OTHER)).rejects.toThrow(STRANGER);
      await expect(move([{ characterId: iris.id, x: 1, y: 1 }], OTHER)).rejects.toThrow(STRANGER);
      await expect((await as(OTHER)).zoneMap(table.id, "V1")).rejects.toThrow(STRANGER);
    });

    it("lets a player move their character, and a game master anyone, several at once", async () => {
      expect(told(await move([{ characterId: iris.id, x: 3, y: 4 }], IRIS))).toEqual(["Iris V1 3,4"]);
      expect(told(await map(NOE))).toEqual(["Iris V1 3,4"]);
      await expect(move([{ characterId: noe.id, x: 3, y: 4 }], IRIS)).rejects.toThrow(NOT_YOUR_CHARACTER);
      await expect(move([{ characterId: guard.id, x: 3, y: 4 }], IRIS)).rejects.toThrow(NOT_YOUR_CHARACTER);
      // All of them, or none.
      await expect(move([{ characterId: iris.id, x: 9, y: 9 }, { characterId: noe.id, x: 3, y: 4 }], IRIS)).rejects.toThrow(NOT_YOUR_CHARACTER);
      expect(told(await move([{ characterId: iris.id, x: 5, y: 5 }, { characterId: noe.id, x: 0, y: 199 }, { characterId: guard.id, x: 6, y: 5 }])))
        .toEqual(["Garde V1 6,5", "Iris V1 5,5", "Noé V1 0,199"]);
    });

    it("refuses a place that is none, a character of elsewhere, and a zone the table left", async () => {
      for (const wrong of [{}, { x: 1 }, { y: 1 }, { x: -1, y: 1 }, { x: 1, y: 200 }, { x: 1.5, y: 1 }, { x: "1a" as unknown as number, y: 1 }]) {
        await expect(move([{ characterId: iris.id, ...wrong }]), JSON.stringify(wrong)).rejects.toThrow(BAD_MOVE);
      }
      for (const wrong of [{ x: 1 }, { x: 1, y: 1000 }]) await expect(move([{ characterId: guard.id, ...wrong }])).rejects.toThrow(BAD_MOVE);
      await expect(move([])).rejects.toThrow(BAD_MOVE);
      await expect(move(Array.from({ length: 101 }, () => ({ characterId: iris.id, x: 1, y: 1 })))).rejects.toThrow(BAD_MOVE);
      await expect(move([{ characterId: crypto.randomUUID(), x: 1, y: 1 }])).rejects.toThrow(NOT_HERE);
      await expect(move([{ characterId: iris.id, x: 1, y: 1 }], IRIS, "R1")).rejects.toThrow(MOVED_ZONE);
      expect(told(await map())).toEqual(["Garde V1 6,5", "Iris V1 5,5", "Noé V1 0,199"]);
    });

    it("takes the characters of the players along with the table, and leaves an NPC where it is", async () => {
      expect(await go("R1")).toMatchObject({ zone: "R1", visited: ["R1", "V1"], cameFrom: "V1" });
      expect(told(await map())).toEqual(["Garde V1 6,5"]);
      await move([{ characterId: iris.id, x: 7, y: 7 }], IRIS, "R1");
      expect(await map(NOE)).toMatchObject({ zone: "R1", cameFrom: "V1", visited: ["R1", "V1"] });
      // Again in the first zone: they come in, the NPC did not move.
      await go("V1");
      expect(told(await map())).toEqual(["Garde V1 6,5"]);
      // An NPC leaves the map; a character of a player does not.
      expect(told(await move([{ characterId: guard.id }]))).toEqual([]);
      await expect(move([{ characterId: iris.id }])).rejects.toThrow(BAD_MOVE);
    });

    it("tells a player where an NPC is in the zones they know only", async () => {
      await go("V2");
      await move([{ characterId: guard.id, x: 2, y: 2 }], MASTER, "V2");
      await go("R1");
      expect(told(await map(IRIS))).toEqual(["Garde V2 2,2"]);
      // The game master takes back what was ticked: a player no longer knows, a game master always does.
      expect(await (await as(MASTER)).setZoneVisited(table.id, "V2", false)).toMatchObject({ visited: ["R1", "V1"] });
      expect(told(await map(IRIS))).toEqual([]);
      expect(told(await map())).toEqual(["Garde V2 2,2"]);
      expect((await map(IRIS)).visited).toEqual(["R1", "V1"]);
      // The zone it is in stays visited.
      expect(await (await as(MASTER)).setZoneVisited(table.id, "R1", false)).toMatchObject({ visited: ["R1", "V1"] });
      expect(await (await as(MASTER)).setZoneVisited(table.id, "D3", true)).toMatchObject({ visited: ["D3", "R1", "V1"] });
      await expect((await as(MASTER)).setZoneVisited(table.id, "X9", true)).rejects.toThrow("Zone inconnue.");
      await expect((await as(IRIS)).setZoneVisited(table.id, "V4", true)).rejects.toThrow("Seul un meneur de la table dit où elle est allée.");
    });

    it("has the weather a game master sets, told once in the journal", async () => {
      const set = async (weather: MapWeather | null, pseudonyme = MASTER) => (await as(pseudonyme)).setTableWeather(table.id, weather);
      const before = (await events("zone")).length;
      expect(await set("Pluie")).toMatchObject({ weather: "Pluie" });
      expect((await map(IRIS)).weather).toBe("Pluie");
      await set("Pluie");
      expect(await set(null)).toMatchObject({ weather: null });
      expect((await events("zone")).slice(before)).toEqual([{ weather: "Pluie" }, { weather: "" }]);
      await expect(set("Brouillard" as MapWeather)).rejects.toThrow("Météo inconnue.");
      await expect(set("Zénith", IRIS)).rejects.toThrow("Seul un meneur de la table change la météo.");
    });

    it("gives a character who searches the tall grass its own encounter, where it stands", async () => {
      await expect(search(iris, NOE)).rejects.toThrow("Seul son joueur, ou un meneur de la table, fait fouiller un personnage.");
      await expect(search(iris, IRIS, "V1")).rejects.toThrow(MOVED_ZONE);
      await expect(search(iris, IRIS, "R1", { x: 9, y: 200 })).rejects.toThrow(BAD_MOVE);
      const met = await search(iris, IRIS);
      expect(met).toMatchObject({ zone: "R1", place: "herbes", state: "active", metBy: iris.id, metByName: "Iris", spot: { x: 9, y: 8 } });
      // As any player, they do not read the bonus of the capture.
      expect(met).not.toHaveProperty("bonus");
      expect(told(await map())).toEqual(["Garde V2 2,2", "Iris R1 9,8 (a fouillé)"]);
      expect((await events("encounter")).at(-1)).toMatchObject({ action: "start", place: "herbes", characterName: "Iris", formId: met.formId });
      // One at a time (the others have theirs: encounterTesting.ts).
      await expect(search(iris, IRIS)).rejects.toThrow(BUSY);
      // Her player does not take her out of it; a game master may, and the others go on.
      await expect(move([{ characterId: iris.id, x: 9, y: 9 }], IRIS, "R1")).rejects.toThrow(IN_ENCOUNTER);
      expect(told(await move([{ characterId: noe.id, x: 2, y: 9 }], NOE, "R1"))).toEqual(["Iris R1 9,8 (a fouillé)", "Noé R1 2,9"]);
      expect(told(await move([{ characterId: iris.id, x: 9, y: 8 }], MASTER, "R1"))).toContain("Iris R1 9,8 (a fouillé)");
      // Another one instead: still for Iris, still there.
      const again = await (await as(MASTER)).encounterAction(met.id, "reroll");
      expect(again).toMatchObject({ metBy: iris.id, spot: { x: 9, y: 8 }, place: "herbes" });
      expect(again.id).not.toBe(met.id);
      await end();
      // She walks on: what she searched is remembered, until the table leaves the zone.
      expect(told(await move([{ characterId: iris.id, x: 10, y: 8 }], IRIS, "R1"))).toEqual(["Iris R1 10,8 (a fouillé)", "Noé R1 2,9"]);
      // A game master searches for anyone.
      expect(await search(noe, MASTER, "R1", { x: 1, y: 1 })).toMatchObject({ metBy: noe.id, bonus: 0 });
      await end();
      await go("V1");
      await go("R1");
      expect(told(await map())).toEqual(["Garde V2 2,2"]);
      // The encounter a game master draws for the table is met by nobody, nowhere in particular.
      expect(await (await as(MASTER)).startEncounter(table.id, "R1", "herbes")).toMatchObject({ metBy: null, spot: null, mandatory: false });
      await end();
    });

    it("sends back where they came from who runs away from the first encounter of the zone, which still waits for them", async () => {
      const escape = async (id: string, pseudonyme = MASTER) => (await as(pseudonyme)).encounterAction(id, "escape");
      const [grass, edge] = [{ x: 9, y: 8 }, { x: 9, y: 9 }];
      for (const wrong of [{ x: -1, y: 9 }, { x: 9, y: 200 }]) await expect(search(iris, IRIS, "R1", grass, null, wrong)).rejects.toThrow(BAD_MOVE);
      const first = await search(iris, IRIS, "R1", grass, null, edge);
      expect(first).toMatchObject({ mandatory: true, spot: grass });
      expect(first).not.toHaveProperty("from");
      // Another one instead is to be faced as well.
      const again = await (await as(MASTER)).encounterAction(first.id, "reroll");
      expect(again.mandatory).toBe(true);
      await expect(escape(again.id, IRIS)).rejects.toThrow("Seul un meneur de la table décide de la suite de la rencontre.");
      expect(await escape(again.id)).toMatchObject({ state: "ended", mandatory: true });
      expect(told(await map())).toEqual(["Garde V2 2,2", "Iris R1 9,9"]);
      expect((await events("encounter")).at(-1)).toEqual({ action: "escape", formId: again.formId, characterName: "Iris", back: true, stays: true });
      // Put in the tall grass, she searches it where she stands: there she stays, and the first encounter still waits for her.
      await escape((await search(iris, IRIS, "R1", { x: 4, y: 4 })).id);
      expect(told(await map())).toEqual(["Garde V2 2,2", "Iris R1 4,4"]);
      // Faced once, whatever its end, she may leave the next ones and go on.
      await search(iris, IRIS, "R1", grass, null, edge);
      await end();
      const next = await search(iris, IRIS, "R1", { x: 6, y: 6 }, null, edge);
      expect(next.mandatory).toBe(false);
      await escape(next.id);
      expect(told(await map())).toEqual(["Garde V2 2,2", "Iris R1 6,6 (a fouillé)"]);
      expect((await events("encounter")).at(-1)).toMatchObject({ action: "escape", back: false });
      await go("V1");
      await go("R1");
    });

    it("lets a character seek a type with its own Capstick only", async () => {
      const refusal = "Le Capstick n'attire que les types des badges d'un personnage de la table qui l'a.";
      await expect(search(iris, IRIS, "R1", { x: 9, y: 8 }, "Plante")).rejects.toThrow(refusal);
      await (await as(MASTER)).updateCharacter(table.id, noe.id, { capstick: true, badges: ["Fossile"] });
      await expect(search(iris, IRIS, "R1", { x: 9, y: 8 }, "Roche")).rejects.toThrow(refusal);
      expect(await search(noe, NOE, "R1", { x: 9, y: 8 }, "Roche")).toMatchObject({ metBy: noe.id });
      await end();
    });

    it("holds who camps, who fights, and everyone while no game master is there", async () => {
      for (const item of ["Tente", "Baie Oran"]) await (await as(MASTER)).addItem(table.id, iris.id, item, 1);
      await (await as(IRIS)).proposeCamp(table.id, iris.id, { food: "Baie Oran", effects: [], score: 50 });
      await (await as(MASTER)).answerCamp(table.id, iris.id, true);
      const camps = "Ce personnage campe : il agira quand le meneur aura avancé l'heure.";
      await expect(move([{ characterId: iris.id, x: 1, y: 1 }], IRIS, "R1")).rejects.toThrow(camps);
      await expect(search(iris, IRIS)).rejects.toThrow(camps);
      await move([{ characterId: iris.id, x: 2, y: 2 }], MASTER, "R1");
      await (await as(MASTER)).setTableClock(table.id, null);

      await stage.seenAgo(MASTER, 61);
      expect((await map(IRIS)).masterOnline).toBe(false);
      await expect(move([{ characterId: iris.id, x: 1, y: 1 }], IRIS, "R1")).rejects.toThrow(AWAY);
      await expect(search(iris, IRIS)).rejects.toThrow(AWAY);
      await stage.seenAgo(MASTER, 1);
      expect(told(await move([{ characterId: iris.id, x: 1, y: 1 }], IRIS, "R1"))).toEqual(["Iris R1 1,1", "Noé R1 9,8 (a fouillé)"]);
    });

    it("lets a player scan what stands on the field of a fight, not what is out of reach", async () => {
      const tackle = plain("Charge", { power: 40 });
      const state = sendIn(createBattle({
        combatants: [
          { ...mon("i1", [tackle], { side: "joueurs", owner: iris.id, waiting: true }), name: "Bulbi" },
          { ...mon("w1", [tackle], { side: "adversaires", types: ["Vol"] }), name: "Roucool" },
          { ...mon("w2", [tackle], { side: "adversaires", waiting: true }), name: "Cachottier" },
        ],
        seed: "essai", rosters: { joueurs: { field: 1, chooses: true }, adversaires: { field: 1 } },
      }), "i1");
      const shown = shownOf(state, { characterOf: (one) => one.owner, speciesOf: (one) => ({ i1: "U1", w1: "0016", w2: "0019" })[one.id]!, trainers: { [iris.id]: "Iris" } });
      const draft: BattleDraft = { kind: "dresseur", title: "Gamin", encounterId: null, characters: [iris.id], save: { step: stepOf(state), state, shown, orders: {}, writer: "écran" } };
      const [{ id, version }] = await (await as(MASTER)).startBattles(table.id, [draft]);
      expect((await map(NOE)).fighting).toEqual([iris.id]);
      await expect(move([{ characterId: iris.id, x: 4, y: 4 }], IRIS, "R1")).rejects.toThrow("Ce personnage est en combat : il bougera après.");
      await expect(search(iris, IRIS)).rejects.toThrow("Ce personnage est en combat : il fouillera après.");
      const marks = async () => (await (await as(NOE)).loadPokedex())[noe.id]?.filter((mark) => mark.seen).map((mark) => mark.pokemonId) ?? [];
      expect(await marks()).not.toContain("0016");
      // A beginner too: this is what the scanner is for.
      expect(await (await as(NOE)).scanFighter(id, "w1")).toBe("0016");
      expect(await marks()).toContain("0016");
      expect((await events("encounter")).at(-1)).toEqual({ action: "scan", characterName: "Noé", formId: "0016" });
      const scans = (await events("encounter")).length;
      await (await as(NOE)).scanFighter(id, "w1");
      expect((await events("encounter")).length).toBe(scans);
      for (const unseen of ["w2", "personne"]) await expect((await as(NOE)).scanFighter(id, unseen)).rejects.toThrow(OUT_OF_SIGHT);
      await expect((await as(MASTER)).scanFighter(id, "w1")).rejects.toThrow("Seul un joueur qui a un personnage à la table scanne le Pokémon.");
      await expect((await as(OTHER)).scanFighter(id, "w1")).rejects.toThrow("Combat introuvable.");
      // In the air.
      const flying = { ...shown, fighters: shown.fighters.map((one) => (one.id === "w1" ? { ...one, tags: ["Prépare Vol (hors d'atteinte)"] } : one)) };
      const next = await (await as(MASTER)).saveBattle(id, version, { ...draft.save, shown: flying });
      await expect((await as(NOE)).scanFighter(id, "w1")).rejects.toThrow(OUT_OF_SIGHT);
      await (await as(MASTER)).closeBattle(id, next);
      await expect((await as(NOE)).scanFighter(id, "w1")).rejects.toMatchObject({ message: "Ce combat est terminé.", code: BATTLE_OVER });
      expect((await map()).fighting).toEqual([]);
    });

    it("keeps the map a game master changed, and refuses to write over that of another", async () => {
      const own: ZoneMap = { width: 8, height: 8, rows: Array.from({ length: 8 }, () => "........"), places: [], arrivals: { "": { x: 1, y: 1 } } };
      const save = async (what: ZoneMap | null, version: number, pseudonyme = MASTER, zone = "R1") => (await as(pseudonyme)).saveZoneMap(table.id, zone, what, version);
      expect(await (await as(IRIS)).zoneMap(table.id, "R1")).toEqual({ zone: "R1", version: 0, map: null });
      expect(await save(own, 0)).toEqual({ zone: "R1", version: 1, map: own });
      expect((await map(IRIS)).mapVersion).toBe(1);
      expect(await (await as(IRIS)).zoneMap(table.id, "R1")).toEqual({ zone: "R1", version: 1, map: own });
      for (const late of [0, 2]) await expect(save(own, late)).rejects.toMatchObject({ message: MAP_CHANGED, code: NOTE_MOVED_ON });
      // Back to that of the site: the version goes on, so that a screen which had the other one reads it again.
      expect(await save(null, 1)).toEqual({ zone: "R1", version: 2, map: null });
      expect(await save(own, 2)).toMatchObject({ version: 3 });
      await expect(save(own, 3, IRIS)).rejects.toThrow("Seul un meneur de la table modifie sa carte.");
      await expect(save(own, 0, MASTER, "X9")).rejects.toThrow("Zone inconnue.");
      await expect(save({ ...own, rows: ["é".repeat(MAP_WEIGHT_MAX / 2)] }, 3)).rejects.toThrow(MAP_TOO_HEAVY);
      // The map of another zone is its own.
      await go("V1");
      expect((await map()).mapVersion).toBe(0);
      await go("R1");
      expect((await map()).mapVersion).toBe(3);
    });

    it("comes back with a restore point where the table was, without moving anyone when it is the same zone", async () => {
      await move([{ characterId: iris.id, x: 5, y: 6 }], IRIS, "R1");
      const points = await (await as(MASTER)).listRestorePoints(table.id);
      // The last point of this zone: made before the fight, in R1.
      const here = points.find((point) => point.reason === "battle")!;
      expect(await (await as(MASTER)).restoreTable(here.id)).toMatchObject({ zone: "R1" });
      expect(told(await map())).toContain("Iris R1 5,6");
      // One made before the table left V1 for R1 takes it back there: the players come in from R1.
      const there = (await (await as(MASTER)).listRestorePoints(table.id)).find((point) => point.reason === "zone" && point.payload.from === "V1")!;
      expect(await (await as(MASTER)).restoreTable(there.id)).toMatchObject({ zone: "V1", cameFrom: "R1" });
      expect(told(await map())).toEqual(["Garde V2 2,2"]);
    });

    it("makes nobody face the first encounter of a town, nor an NPC that of a Route", async () => {
      const [grass, edge] = [{ x: 9, y: 8 }, { x: 9, y: 9 }];
      expect((await search(iris, IRIS, "V1", grass, null, edge)).mandatory).toBe(false);
      await end();
      await go("R1");
      expect((await search(guard, MASTER, "R1", grass, null, edge)).mandatory).toBe(false);
      await end();
      // The one of a player has it, whoever moves it.
      expect((await search(iris, MASTER, "R1", grass, null, edge)).mandatory).toBe(true);
      await end();
      await go("V2");
      await move([{ characterId: guard.id, x: 2, y: 2 }], MASTER, "V2");
      await go("V1");
      expect(told(await map())).toEqual(["Garde V2 2,2"]);
    });

    const inSight = async (pseudonyme = MASTER): Promise<MapPokemon[]> => (await map(pseudonyme)).pokemon!;
    const at = async (day: number, hour: number) => (await as(MASTER)).setTableClock(table.id, clockAt(day, hour));

    it("has two Pokémon in sight by zone and by game day, the same for everyone", async () => {
      await at(1, 9);
      const first = await inSight();
      expect(first).toHaveLength(2);
      for (const one of first) expect(one).toMatchObject({ level: expect.any(Number), shiny: expect.any(Boolean), types: expect.arrayContaining([expect.any(String)]) });
      // A player knows the types of what their character already saw.
      const marks = (await (await as(NOE)).loadPokedex())[noe.id].filter((mark) => mark.seen || mark.owned).map((mark) => mark.pokemonId);
      expect(await inSight(NOE)).toEqual(first.map((one) => ({ ...one, types: marks.includes(one.formId) ? one.types : null })));
      // Elsewhere, others; back the same day, the same ones.
      await go("V2");
      const there = (await inSight()).map(({ id }) => id);
      expect(there).toHaveLength(2);
      expect(first.some(({ id }) => there.includes(id))).toBe(false);
      await go("V1");
      expect(await inSight()).toEqual(first);
      // The next day, two others; an hour set by mistake then put right changes nothing.
      await at(2, 9);
      const next = await inSight();
      expect(next).toHaveLength(2);
      expect(next.some(({ id }) => first.some((one) => one.id === id))).toBe(false);
      await at(1, 9);
      expect(await inSight()).toEqual(first);
      // The workbook has none there yet.
      await go("D1");
      expect(await inSight()).toEqual([]);
      await go("V1");
    });

    it("lets a character approach one of them, which stays when they leave, and goes once it flees, is beaten or is caught", async () => {
      const spot = { x: 3, y: 3 };
      const approach = async (id: string, character: Character | null, pseudonyme: string, where: MapSpot | null = spot) =>
        (await as(pseudonyme)).approachPokemon(table.id, id, character?.id ?? null, where);
      const act = async (id: string, action: "end" | "flee" | "reroll") => (await as(MASTER)).encounterAction(id, action);
      const ids = async () => (await inSight()).map(({ id }) => id);
      const [one, other] = await inSight();

      await expect(approach(one.id, noe, IRIS)).rejects.toThrow(NOT_YOUR_CHARACTER);
      await expect(approach(one.id, null, IRIS)).rejects.toThrow(NOT_HERE);
      await expect(approach(one.id, null, OTHER)).rejects.toThrow(NOT_HERE);
      for (const wrong of [null, { x: -1, y: 3 }, { x: 3, y: 200 }]) await expect(approach(one.id, iris, IRIS, wrong)).rejects.toThrow(BAD_MOVE);
      await expect(approach(crypto.randomUUID(), iris, IRIS)).rejects.toThrow(GONE);
      await stage.seenAgo(MASTER, 61);
      await expect(approach(one.id, iris, IRIS)).rejects.toThrow(AWAY);
      await stage.seenAgo(MASTER, 1);

      const met = await approach(one.id, iris, IRIS);
      expect(met).toMatchObject({
        visibleId: one.id, zone: "V1", place: "visible", formId: one.formId, level: one.level, sex: one.sex, shiny: one.shiny, metBy: iris.id, metByName: "Iris",
        spot: null, mandatory: false, state: "active",
      });
      expect(told(await map())).toEqual(["Garde V2 2,2", "Iris V1 3,3"]);
      expect((await events("encounter")).at(-1)).toMatchObject({ action: "start", place: "visible", characterName: "Iris", formId: one.formId });
      await expect(approach(other.id, iris, IRIS)).rejects.toThrow(BUSY);
      await expect(approach(one.id, noe, NOE)).rejects.toThrow(TAKEN);
      await act(met.id, "end");
      expect(await ids()).toEqual([one.id, other.id]);

      // For the whole table: by a game master, without moving anyone.
      const again = await approach(one.id, null, MASTER, null);
      expect(again).toMatchObject({ visibleId: one.id, metBy: null });
      await act(again.id, "flee");
      expect(await ids()).toEqual([other.id]);
      await expect(approach(one.id, iris, IRIS)).rejects.toThrow(GONE);
      await expect((await as(NOE)).scanPokemon(one.id)).rejects.toThrow(OUT_OF_SIGHT);

      // Another one instead comes at the same place, on the map too; beaten, the one before does not take it away.
      const beaten = await approach(other.id, noe, MASTER);
      await (await as(MASTER)).updateEncounter(beaten.id, { hp: 0 });
      const instead = await act(beaten.id, "reroll");
      expect(instead).toMatchObject({ visibleId: other.id, metBy: noe.id, place: "visible", hp: null });
      await act(instead.id, "end");
      expect(await inSight()).toMatchObject([{ id: other.id, formId: instead.formId, level: instead.level, sex: instead.sex, shiny: instead.shiny, types: instead.types, place: "visible", left: false }]);

      await (await as(MASTER)).addItem(table.id, iris.id, "Master Ball", 1);
      const last = await approach(other.id, iris, IRIS);
      const ball = async () => (await as(IRIS)).throwBall(last.id, iris.id, "Master Ball", []);
      // A legendary Pokémon is not caught yet: beaten, then.
      if (last.restricted) {
        await expect(ball()).rejects.toThrow("Ce Pokémon ne peut pas être capturé avant l'amélioration finale du Capstick.");
        await (await as(MASTER)).updateEncounter(last.id, { hp: 0 });
        await act(last.id, "end");
      } else {
        await ball();
        expect((await (await as(MASTER)).resolveThrows(last.id, [iris.id])).encounter.state).toBe("captured");
      }
      expect(await ids()).toEqual([]);

      // Back to the throw: it is caught all the same. Back to before all this: both are there again.
      const points = async () => (await as(MASTER)).listRestorePoints(table.id);
      const thrown = (await points()).find((point) => point.reason === "capture" && point.payload.outcome === "captured");
      expect(thrown === undefined).toBe(last.restricted);
      if (thrown) {
        await (await as(MASTER)).restoreTable(thrown.id);
        expect(await ids()).toEqual([]);
      }
      const arrived = (await points()).find((point) => point.reason === "zone" && point.payload.from === "D1")!;
      await (await as(MASTER)).restoreTable(arrived.id);
      await go("V1");
      expect(await ids()).toEqual([one.id, other.id]);
    });

    it("lets a player scan one of them", async () => {
      const [{ id, formId }] = await inSight();
      const before = (await events("encounter")).filter((event) => event.action === "scan").length;
      const known = (await inSight(NOE))[0].types !== null;
      expect(await (await as(NOE)).scanPokemon(id)).toBe(formId);
      expect((await inSight(NOE))[0].types).toEqual((await inSight())[0].types);
      expect((await events("encounter")).filter((event) => event.action === "scan")).toHaveLength(before + (known ? 0 : 1));
      await expect((await as(MASTER)).scanPokemon(id)).rejects.toThrow("Seul un joueur qui a un personnage à la table scanne le Pokémon.");
      await expect((await as(OTHER)).scanPokemon(id)).rejects.toThrow(OUT_OF_SIGHT);
      await go("V2");
      await expect((await as(NOE)).scanPokemon(id)).rejects.toThrow(OUT_OF_SIGHT);
      await go("V1");
    });

    it("forgets a character that goes, and everything with the table", async () => {
      await move([{ characterId: iris.id, x: 1, y: 1 }, { characterId: noe.id, x: 2, y: 1 }]);
      // Out of the table: not shown, still there if it comes back.
      await (await as(NOE)).setCharacterTable(noe.id, table.id, false);
      expect(told(await map())).toEqual(["Garde V2 2,2", "Iris V1 1,1"]);
      await expect(move([{ characterId: noe.id, x: 3, y: 1 }])).rejects.toThrow(NOT_HERE);
      await expect(search(noe, NOE, "V1")).rejects.toThrow(NOT_HERE);
      await (await as(NOE)).setCharacterTable(noe.id, table.id, true);
      expect(told(await map())).toEqual(["Garde V2 2,2", "Iris V1 1,1", "Noé V1 2,1"]);
      await (await as(NOE)).deleteCharacter(noe.id);
      const kept = await stage.kept(table.id);
      expect(kept).toMatchObject({ places: 2, maps: 1 });
      expect(kept.pokemon).toBeGreaterThanOrEqual(6);
      expect(kept.items).toBeGreaterThanOrEqual(4);
      await (await as(MASTER)).deleteTable(table.id);
      expect(await stage.kept(table.id)).toEqual({ places: 0, maps: 0, pokemon: 0, items: 0 });
    });
  });
}
