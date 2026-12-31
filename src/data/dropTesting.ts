/**
 * The story of what the wild Pokémon leave and of the workshop of the Regroupement Chantier (migration 0021), told once to
 * both adapters: that of the browser (localAdapter.drops.test.ts) and that of the base, on the migrations kept in memory
 * (src/db/drops.db.test.ts). The same rights, the same objects, the same messages.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { emptySheet } from "../domain/character";
import { createBattle, type BattleState } from "../domain/combat/battle";
import { mon, plain } from "../domain/combat/fightTesting";
import { shownOf, stepOf } from "../domain/combat/shownBattle";
import type { Character, ChosenEncounter, Encounter, Table } from "../types";
import type { GameAdapter } from "./gameAdapter";
import { ANY_CT } from "./zoneGoods";

export interface DropStage {
  /** The adapter of an account, created the first time it is called for, signed in. */
  as: (pseudonyme: string) => Promise<GameAdapter>;
  /** What the wild Pokémon of a zone leave from now on: each object, and its share of the faces of the die. */
  dropsOf: (zone: string, entries: ReadonlyArray<readonly [item: string, faces: number]>) => Promise<void>;
  close: () => Promise<void>;
}

const tackle = plain("Charge", { power: 40 });

export function tellDropStory(name: string, open: () => Promise<DropStage>): void {
  describe(name, () => {
    let stage: DropStage;
    let table: Table;
    let iris: Character;
    let noe: Character;

    const as = (pseudonyme: string) => stage.as(pseudonyme);
    const IRIS = "Joueur d'Iris";
    const NOE = "Joueur de Noé";
    const MASTER = "Meneuse";
    const create = async (pseudonyme: string, character: string, pokemonId: string): Promise<Character> => {
      const adapter = await as(pseudonyme);
      const draft = await adapter.createCharacter({ npc: false, tableId: table.id });
      await adapter.saveCharacter(draft.id, { ...emptySheet(table.id), name: character, starter: { pokemonId, nickname: "", sex: "f", shiny: false } });
      return adapter.completeCharacter(draft.id, { 5: ["Charge"] });
    };
    const bag = async (character: Character): Promise<Record<string, number>> => {
      const found = (await (await as(MASTER)).listTableCharacters(table.id)).find((one) => one.id === character.id);
      if (!found?.full) throw new Error("Absent.");
      return Object.fromEntries((found.items ?? []).map((line) => [line.item, line.quantity]));
    };
    const drops = async () => (await (await as(NOE)).listTableEvents(0, table.id)).filter((event) => event.type === "item" && event.payload.action === "drop");
    /** A wild Pokémon of the zone, met by a character the game master chose, or drawn for the whole table. */
    const meet = async (metBy: Character | null, zone = "V1"): Promise<Encounter> => {
      const master = await as(MASTER);
      if (!metBy) return master.startEncounter(table.id, zone, "herbes", "jour");
      const chosen: ChosenEncounter = { characterId: metBy.id, zone, place: "herbes", period: "jour", formId: "U19", level: 4, sex: "m", shiny: false, types: ["Normal"], restricted: false };
      return master.startChosenEncounter(table.id, chosen);
    };
    /** Caught at once: it wants to join them. */
    const capture = async (encounter: Encounter, pseudonyme: string, character: Character): Promise<Encounter> => {
      await (await as(MASTER)).updateEncounter(encounter.id, { wantsToJoin: true });
      await (await as(MASTER)).addItem(table.id, character.id, "Poké Ball", 1);
      await (await as(pseudonyme)).throwBall(encounter.id, character.id, "Poké Ball", ["Charge"]);
      const { encounter: after } = await (await as(MASTER)).resolveThrows(encounter.id, [character.id]);
      expect(after.state).toBe("captured");
      return after;
    };
    const give = async (encounter: Encounter, character: Character, pseudonyme = MASTER) => (await as(pseudonyme)).giveDrop(encounter.id, character.id);
    /** K.O. in a fight, or away: the encounter is over. */
    const beat = async (encounter: Encounter): Promise<Encounter> => {
      await (await as(MASTER)).updateEncounter(encounter.id, { hp: 0 });
      return (await as(MASTER)).encounterAction(encounter.id, "end");
    };

    beforeAll(async () => {
      stage = await open();
      const master = await as(MASTER);
      table = await master.createTable((await master.currentUser())!.id, "Uneon");
      for (const player of [IRIS, NOE]) {
        const adapter = await as(player);
        await adapter.joinTable((await adapter.currentUser())!.id, table.inviteCode);
      }
      await as("Inconnu");
      iris = await create(IRIS, "Iris", "U1");
      noe = await create(NOE, "Noé", "U7");
    });
    afterAll(() => stage.close());

    it("gives at once the object of a Pokémon caught out of a fight, to the character who met it", async () => {
      await stage.dropsOf("V1", [["Baie Oran", 1]]);
      const met = await meet(noe);
      expect(met.loot).toBeNull();
      const caught = await capture(met, IRIS, iris);
      expect(caught.loot).toEqual({ item: "Baie Oran", characterId: noe.id, characterName: "Noé" });
      expect(await bag(noe)).toEqual({ "Baie Oran": 1 });
      expect(await bag(iris)).toEqual({});
      expect((await drops()).map((event) => [event.characterId, event.secret, event.payload])).toEqual([
        [noe.id, false, { action: "drop", item: "Baie Oran", quantity: 1, formId: "U19", characterName: "Noé" }],
      ]);
      // Everyone at the table reads who has it; nobody sees the die.
      expect((await (await as(IRIS)).getTableEncounter(table.id))?.loot).toEqual(caught.loot);
      // The restore point of the capture holds it already.
      const [point] = await (await as(MASTER)).listRestorePoints(table.id);
      expect(point.reason).toBe("capture");
      const view = await (await as(MASTER)).viewRestorePoint(point.id);
      expect(view.before.characters.find((one) => one.id === noe.id)?.items).toEqual([{ item: "Baie Oran", quantity: 1 }]);
    });

    it("gives it to the one who caught it when nobody met it, and only once", async () => {
      const caught = await capture(await meet(null), IRIS, iris);
      expect(caught.loot).toEqual({ item: "Baie Oran", characterId: iris.id, characterName: "Iris" });
      expect((await give(caught, noe)).loot).toEqual(caught.loot);
      expect([await bag(iris), await bag(noe)]).toEqual([{ "Baie Oran": 1 }, { "Baie Oran": 1 }]);
      expect(await drops()).toHaveLength(2);
    });

    it("waits for a game master when it was beaten, and leaves nothing when it fled", async () => {
      const active = await meet(null);
      await expect(give(active, iris)).rejects.toThrow("Un Pokémon laisse un objet une fois battu ou capturé.");
      const beaten = await beat(active);
      expect(beaten).toMatchObject({ state: "ended", hp: 0, loot: null });
      for (const other of [IRIS, "Inconnu"]) await expect(give(beaten, iris, other)).rejects.toThrow("Seul un meneur de la table donne l'objet que laisse un Pokémon.");
      await expect((await as(MASTER)).giveDrop("00000000-0000-4000-8000-000000000000", iris.id)).rejects.toThrow("Seul un meneur de la table donne l'objet que laisse un Pokémon.");
      await expect((await as(MASTER)).giveDrop(beaten.id, "00000000-0000-4000-8000-000000000000")).rejects.toThrow("Ce personnage ne joue pas à cette table.");
      expect((await give(beaten, iris)).loot).toEqual({ item: "Baie Oran", characterId: iris.id, characterName: "Iris" });
      expect(await bag(iris)).toEqual({ "Baie Oran": 2 });

      const fled = await (await as(MASTER)).encounterAction((await meet(null)).id, "flee");
      expect(fled.state).toBe("fled");
      await expect(give(fled, iris)).rejects.toThrow("Un Pokémon laisse un objet une fois battu ou capturé.");
    });

    it("lets the end of a fight say who gets the object of a Pokémon caught in it", async () => {
      const met = await meet(null);
      const fight: BattleState = createBattle({
        seed: "essai", rosters: { joueurs: { field: 1 }, adversaires: { field: 1 } },
        combatants: [{ ...mon("i1", [tackle], { side: "joueurs", owner: iris.id }), name: "Bulbi" }, { ...mon("w1", [tackle], { side: "adversaires" }), name: "Sauvage" }],
      });
      const save = {
        step: stepOf(fight), state: fight, writer: "écran 1", orders: {},
        shown: shownOf(fight, { characterOf: (one) => one.owner, speciesOf: (one) => (one.id === "i1" ? "U1" : met.formId), trainers: { [iris.id]: "Iris" } }),
      };
      const [{ id, version }] = await (await as(MASTER)).startBattles(table.id, [{ kind: "rencontre", title: "", encounterId: met.id, characters: [iris.id], save }]);
      const caught = await capture(met, IRIS, iris);
      expect(caught.loot).toBeNull();
      expect((await give(caught, noe)).loot).toEqual({ item: "Baie Oran", characterId: noe.id, characterName: "Noé" });
      expect(await bag(noe)).toEqual({ "Baie Oran": 2 });
      await (await as(MASTER)).closeBattle(id, version);
    });

    it("draws again rather than give twice a unique object, and gives none when the zone has none", async () => {
      await (await as(MASTER)).addItem(table.id, iris.id, "Leurre Feu", 1);
      await stage.dropsOf("V1", [["Leurre Feu", 99], ["Miel", 1]]);
      for (let turn = 1; turn <= 5; turn += 1) expect((await give(await beat(await meet(iris)), iris)).loot?.item).toBe("Miel");
      expect(await bag(iris)).toMatchObject({ "Leurre Feu": 1, Miel: 5 });
      await stage.dropsOf("V1", [["Leurre Feu", 1]]);
      expect((await give(await beat(await meet(iris)), iris)).loot).toEqual({ item: null, characterId: iris.id, characterName: "Iris" });
      // For someone who has none, it is on the die.
      expect((await give(await beat(await meet(noe)), noe)).loot?.item).toBe("Leurre Feu");
      const told = (await drops()).length;
      await stage.dropsOf("V1", []);
      const nothing = await capture(await meet(iris), IRIS, iris);
      expect(nothing.loot).toEqual({ item: null, characterId: iris.id, characterName: "Iris" });
      expect(await drops()).toHaveLength(told);
    });

    it("gives one of the CT the zone sells in place of « CT (diverses) »", async () => {
      await stage.dropsOf("V1", [[ANY_CT, 1]]);
      const sold = (await (await as(MASTER)).enterShop(table.id, iris.id, "V1", "Marché")).goods.map((one) => one.item).filter((item) => item.startsWith("CT "));
      expect(sold.length).toBeGreaterThan(1);
      const got = new Set<string>();
      for (let turn = 1; turn <= 6; turn += 1) got.add((await give(await beat(await meet(iris)), iris)).loot!.item!);
      expect([...got].every((item) => sold.includes(item)), [...got].join(", ")).toBe(true);
      expect(await bag(iris)).not.toHaveProperty(ANY_CT);
    });

    it("keeps the rarest of the two draws of a Dénicheur", async () => {
      // 1 face in 2: a Dénicheur misses the rarest once in 4, the others once in 2.
      await stage.dropsOf("V1", [["Baie Ceriz", 50], ["Baie Oran", 49]]);
      await (await as(MASTER)).updateCharacter(table.id, iris.id, { title: "Dénicheur" });
      const seen = { "Baie Ceriz": 0, "Baie Oran": 0 };
      for (let turn = 1; turn <= 40; turn += 1) seen[(await give(await beat(await meet(iris)), iris)).loot!.item as keyof typeof seen] += 1;
      // 30 awaited out of 40; under 19, once in 100 000 at most.
      expect(seen["Baie Oran"]).toBeGreaterThan(18);
    });

    it("makes objects at the workshop of the Regroupement Chantier, without one in the bag, but no honey", async () => {
      const refused = "Il faut l'Atelier Pokéball dans le sac, ou être au Regroupement Chantier, pour fabriquer des objets.";
      await expect((await as(IRIS)).craftItem(table.id, iris.id, "Potion", 1)).rejects.toThrow(refused);
      await (await as(MASTER)).setTableZone(table.id, "V3");
      const before = await bag(iris);
      const made = await (await as(IRIS)).craftItem(table.id, iris.id, "Potion", 1);
      expect(made.items?.find((line) => line.item === "Potion")?.quantity).toBe((before.Potion ?? 0) + 1);
      // From the sheet, without saying which table: one of those of the character is there.
      await (await as(IRIS)).craftItem(null, iris.id, "Potion", 1);
      await (await as(MASTER)).addItem(table.id, iris.id, "Baie Nanab", 1);
      await expect((await as(IRIS)).craftItem(table.id, iris.id, "Miel", 1))
        .rejects.toThrow("Le Miel ne se fait qu'avec l'Atelier Pokéball, pas à l'atelier du Regroupement Chantier.");
      // The portable one makes it, there as anywhere.
      await (await as(MASTER)).addItem(table.id, iris.id, "Atelier Pokéball", 1);
      const honey = (await bag(iris)).Miel ?? 0;
      await (await as(IRIS)).craftItem(table.id, iris.id, "Miel", 1);
      expect((await bag(iris)).Miel).toBe(honey + 1);
      await (await as(MASTER)).setTableZone(table.id, "V4");
      await (await as(MASTER)).addItem(table.id, iris.id, "Baie Oran", 1);
      await (await as(IRIS)).craftItem(table.id, iris.id, "Potion", 1);
      await (await as(MASTER)).addItem(table.id, iris.id, "Atelier Pokéball", -1);
      await expect((await as(IRIS)).craftItem(table.id, iris.id, "Potion", 1)).rejects.toThrow(refused);
    });
  });
}
