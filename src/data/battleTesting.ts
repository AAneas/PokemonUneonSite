/**
 * The story of the fights followed by the players (migration 0018), told once to both adapters: that of the browser
 * (localAdapter.battles.test.ts) and that of the base, on the migrations kept in memory (src/db/battles.db.test.ts). The
 * same rights, the same messages, the same things hidden from each reader.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ordersOf } from "../combat/battleOrders";
import { emptySheet } from "../domain/character";
import { createBattle, playTurn, sendIn, withCombatant, type BattleState } from "../domain/combat/battle";
import { act, mon, plain } from "../domain/combat/fightTesting";
import { shownOf, stepOf } from "../domain/combat/shownBattle";
import type { BattleDraft, BattleSave, Character, Encounter, SharedBattle } from "../types";
import type { GameAdapter } from "./gameAdapter";
import { BATTLE_MOVED_ON, BATTLE_OVER } from "./rpc";

export interface Stage {
  /** The adapter of an account, created the first time it is called for, signed in. */
  as: (pseudonyme: string) => Promise<GameAdapter>;
  /** Moves the end of a fight back in time. */
  endedAgo: (battleId: string, minutes: number) => Promise<void>;
  close: () => Promise<void>;
}

const tackle = plain("Charge", { power: 40 });

export function tellBattleStory(name: string, open: () => Promise<Stage>): void {
  describe(name, () => {
    let stage: Stage;
    let tableId: string;
    let iris: Character;
    let noe: Character;
    let zoe: Character;
    let encounter: Encounter;
    let battleId: string;
    /** The fight as the browser of the game master holds it, and its version in the base. */
    let state: BattleState;
    let version: number;

    const as = (pseudonyme: string) => stage.as(pseudonyme);
    const create = async (pseudonyme: string, character: string, pokemonId: string): Promise<Character> => {
      const adapter = await as(pseudonyme);
      const draft = await adapter.createCharacter({ npc: false, tableId });
      await adapter.saveCharacter(draft.id, { ...emptySheet(tableId), name: character, starter: { pokemonId, nickname: "", sex: "f", shiny: false } });
      return adapter.completeCharacter(draft.id, { 5: ["Charge"] });
    };
    const species: Record<string, string> = { i1: "U1", i2: "U4", n1: "U7", w2: "U19" };
    const fighters = () => [
      { ...mon("i1", [tackle], { side: "joueurs", owner: iris.id, waiting: true }), name: "Bulbi" },
      { ...mon("i2", [tackle], { side: "joueurs", owner: iris.id, waiting: true }), name: "Salam" },
      { ...mon("n1", [tackle], { side: "joueurs", owner: noe.id, waiting: true }), name: "Carapu" },
      { ...mon("w1", [tackle], { side: "adversaires", types: ["Vol"] }), name: "Sauvage" },
      { ...mon("w2", [tackle], { side: "adversaires", waiting: true, types: ["Roche"] }), name: "Cachottier" },
    ];
    const saveOf = (of: BattleState, writer = "écran 1", used?: Record<string, number>): BattleSave => ({
      step: stepOf(of), state: of, writer, ...(used ? { used } : {}),
      shown: shownOf(of, { characterOf: (one) => one.owner, speciesOf: (one) => species[one.id] ?? encounter.formId, trainers: { [iris.id]: "Iris", [noe.id]: "Noé" } }),
      orders: Object.fromEntries([iris, noe].map((character) => [character.id, ordersOf(of, {
        belongs: (one) => one.owner === character.id, entries: {}, lookup: () => undefined, distortion: false, duel: false, bag: [{ item: "Potion", quantity: 1 }],
      })])),
    });
    const draftOf = (of: BattleState, characters = [iris.id, noe.id], changes: Partial<BattleDraft> = {}): BattleDraft => ({
      kind: "rencontre", title: "", encounterId: encounter.id, characters, save: saveOf(of), ...changes,
    });
    const read = async (pseudonyme: string, known: Record<string, string> = {}): Promise<SharedBattle> => {
      const found = await (await as(pseudonyme)).listBattles(tableId, known);
      expect(found.length).toBeGreaterThan(0);
      return found[found.length - 1];
    };
    const save = async (next: BattleState, writer?: string, used?: Record<string, number>) => {
      version = await (await as("Meneuse")).saveBattle(battleId, version, saveOf(next, writer, used));
      state = next;
    };
    const fighter = (battle: SharedBattle, id: string) => battle.shown?.fighters.find((one) => one.id === id);
    const isSeen = async (pseudonyme: string, character: Character, pokemonId: string) =>
      (await (await as(pseudonyme)).loadPokedex())[character.id]?.find((mark) => mark.pokemonId === pokemonId)?.seen === true;

    beforeAll(async () => {
      stage = await open();
      const master = await as("Meneuse");
      const { id } = (await master.currentUser())!;
      const table = await master.createTable(id, "Uneon");
      tableId = table.id;
      for (const player of ["Joueur d'Iris", "Joueur de Noé", "Joueur de Zoé"]) {
        const adapter = await as(player);
        await adapter.joinTable((await adapter.currentUser())!.id, table.inviteCode);
      }
      await as("Inconnu");
      iris = await create("Joueur d'Iris", "Iris", "U1");
      noe = await create("Joueur de Noé", "Noé", "U7");
      zoe = await create("Joueur de Zoé", "Zoé", "U4");
      const again = await as("Meneuse");
      await again.updateCharacter(tableId, iris.id, { expertise: "confirme" });
      await again.updateCharacter(tableId, zoe.id, { expertise: "avance" });
      encounter = await again.startEncounter(tableId, "V1", "herbes");
      state = createBattle({ combatants: fighters(), seed: "essai", rosters: { joueurs: { field: 2, chooses: true }, adversaires: { field: 1 } } });
    });
    afterAll(() => stage.close());

    it("refuses what cannot be a fight of the table", async () => {
      await expect((await as("Joueur d'Iris")).startBattles(tableId, [draftOf(state)])).rejects.toThrow("Seul un meneur de la table peut lancer un combat.");
      const master = await as("Meneuse");
      const start = (...drafts: BattleDraft[]) => master.startBattles(tableId, drafts);
      await expect(start()).rejects.toThrow("De 1 à 12 combats se lancent à la fois.");
      await expect(start(draftOf(state, []))).rejects.toThrow("De 1 à 12 personnages mènent un combat.");
      await expect(start(draftOf(state, ["00000000-0000-4000-8000-000000000000"]))).rejects.toThrow("Ce personnage ne joue pas à cette table.");
      await expect(start(draftOf(state, [iris.id]), draftOf(state, [noe.id, iris.id]))).rejects.toThrow("Un personnage ne mène qu'un combat à la fois.");
      await expect(start(draftOf(state, undefined, { encounterId: "00000000-0000-4000-8000-000000000000" }))).rejects.toThrow("Cette rencontre est terminée.");
      for (const wrong of [{ step: "1:autre" }, { step: "" }, { state: null }, { shown: {} }, { orders: [] }, { writer: "é".repeat(81) }]) {
        await expect(start(draftOf(state, undefined, { save: { ...saveOf(state), ...wrong } as BattleSave }))).rejects.toThrow("Combat illisible.");
      }
      await expect(start(draftOf(state, undefined, { save: { ...saveOf(state), state: { long: "x".repeat(2_000_001) } } }))).rejects.toThrow("Ce combat est trop long pour être enregistré.");
      expect(await master.listBattles(tableId, {})).toEqual([]);
      expect((await master.listRestorePoints(tableId)).filter((point) => point.reason === "battle")).toEqual([]);
    });

    it("starts a fight: a restore point before it, a line in the journal", async () => {
      const master = await as("Meneuse");
      const started = await master.startBattles(tableId, [draftOf(state)]);
      expect(started).toEqual([{ id: expect.any(String), version: 1 }]);
      battleId = started[0].id;
      version = 1;
      expect((await master.listRestorePoints(tableId))[0]).toMatchObject({ reason: "battle", payload: { kind: "rencontre", opponent: null, formId: encounter.formId } });
      const events = await (await as("Joueur de Zoé")).listTableEvents(0, tableId);
      expect(events.filter((event) => event.type === "battle").map((event) => event.payload)).toEqual([
        { action: "start", kind: "rencontre", opponent: "", names: ["Iris", "Noé"], formId: encounter.formId },
      ]);
      expect(await read("Meneuse")).toMatchObject({
        id: battleId, tableId, kind: "rencontre", title: "", encounterId: encounter.id, characters: [iris.id, noe.id], mine: [], step: "1:entree", version: 1,
        ended: false, chosen: [], balls: [], choices: [], writer: "écran 1", closed: false, orders: {},
      });
    });

    it("shows each reader what they may see, and nothing more", async () => {
      await save(sendIn(sendIn(state, "i1"), "n1"));
      await save(playTurn(state, [act("i1", "w1"), act("n1", "w1"), act("w1", "i1")]));
      const own = await read("Joueur d'Iris");
      expect(own).toMatchObject({ mine: [iris.id], step: "2:action" });
      expect(own).not.toHaveProperty("writer");
      expect(Object.keys(own.orders!)).toEqual([iris.id]);
      expect(own.orders![iris.id]).toMatchObject({ asks: "action", actors: [{ id: "i1", reserve: [{ id: "i2" }] }] });
      // « Confirmé »: the numbers of their own, a bar for the others; the wild Pokémon was seen when it was met.
      expect(fighter(own, "i1")).toMatchObject({ owner: iris.id, hp: state.combatants[0].hp, maxHp: 400, types: ["Neutre"] });
      expect(fighter(own, "i2")).toMatchObject({ place: "réserve", hp: 400 });
      expect(fighter(own, "n1")).toMatchObject({ percent: 100 });
      expect(fighter(own, "n1")).not.toHaveProperty("hp");
      expect(fighter(own, "w1")).toMatchObject({ types: ["Vol"], percent: expect.any(Number) });
      for (const key of ["hp", "maxHp", "word", "owner"]) expect(fighter(own, "w1")).not.toHaveProperty(key);
      expect(own.shown!.log.some((line) => /Bulbi.*\d+ PV/.test(line.text))).toBe(true);
      expect(own.shown!.log.some((line) => /Sauvage.*\d+ PV/.test(line.text))).toBe(false);

      // « Débutant »: words, no type of an opponent.
      const beginner = await read("Joueur de Noé");
      expect(beginner.shown!.fighters.map((one) => [one.id, one.word])).toEqual([["i1", "En pleine forme"], ["n1", "En pleine forme"], ["w1", "En pleine forme"]]);
      for (const one of beginner.shown!.fighters) for (const key of ["hp", "maxHp", "percent"]) expect(one).not.toHaveProperty(key);
      expect(fighter(beginner, "w1")).not.toHaveProperty("types");
      expect(beginner.shown!.log.some((line) => /\d+ PV/.test(line.text))).toBe(false);

      // A player of the table who does not fight watches: « Avancé », the numbers of the allies.
      const watcher = await read("Joueur de Zoé");
      expect(watcher).toMatchObject({ mine: [], orders: {} });
      expect(fighter(watcher, "n1")).toMatchObject({ hp: 400, maxHp: 400 });
      expect(fighter(watcher, "w1")).toMatchObject({ percent: expect.any(Number) });
      expect(fighter(watcher, "i2")).toBeUndefined();

      // What the other side still hides reaches nobody; the whole fight and its dice, no player.
      for (const player of ["Joueur d'Iris", "Joueur de Noé", "Joueur de Zoé", "Meneuse"]) {
        const sent = JSON.stringify(await read(player));
        expect(sent).not.toContain("Cachottier");
        expect(sent).not.toContain("\"seed\"");
        expect(sent).not.toContain("résultat");
      }
      expect(fighter(await read("Meneuse"), "w1")).toMatchObject({ hp: state.combatants[3].hp, maxHp: 400, types: ["Vol"] });
      await expect((await as("Inconnu")).listBattles(tableId, {})).rejects.toThrow("Vous n'êtes pas dans cette table.");
    });

    it("sends the fight again only once it changed, for the reader too", async () => {
      const { seal } = await read("Joueur de Noé");
      const same = await read("Joueur de Noé", { [battleId]: seal });
      expect(same).toMatchObject({ id: battleId, seal, step: "2:action" });
      expect(same).not.toHaveProperty("shown");
      expect(same).not.toHaveProperty("orders");
      await (await as("Meneuse")).updateCharacter(tableId, noe.id, { expertise: "expert" });
      expect(fighter(await read("Joueur de Noé", { [battleId]: seal }), "w1")).toMatchObject({ hp: state.combatants[3].hp });
      await (await as("Meneuse")).updateCharacter(tableId, noe.id, { expertise: "debutant" });
    });

    it("lets the player of a character choose for the step, change it and take it back", async () => {
      const choice = { actors: [{ id: "i1", move: 0, targets: ["w1"] }] };
      const player = await as("Joueur d'Iris");
      const first = (await player.chooseInBattle(battleId, iris.id, "2:action", choice))!;
      const second = (await player.chooseInBattle(battleId, iris.id, "2:action", { ...choice, item: { item: "Potion", on: "i1" } }))!;
      expect(second).toBeGreaterThan(first);
      expect(await read("Joueur d'Iris")).toMatchObject({ chosen: [iris.id], choices: [{ character: iris.id, rev: second, choice: { ...choice, item: { item: "Potion", on: "i1" } } }] });
      // The others know that they chose, not what.
      expect(await read("Joueur de Noé")).toMatchObject({ chosen: [iris.id], choices: [] });
      expect(await read("Meneuse")).toMatchObject({ chosen: [iris.id], choices: [{ character: iris.id, rev: second }] });
      expect(await (await as("Joueur d'Iris")).chooseInBattle(battleId, iris.id, "2:action", null)).toBeNull();
      expect(await read("Joueur de Noé")).toMatchObject({ chosen: [] });

      const refused = async (pseudonyme: string, character: string, step: string, sent: unknown, message: string) =>
        expect((await as(pseudonyme)).chooseInBattle(battleId, character, step, sent as never)).rejects.toThrow(message);
      await refused("Joueur d'Iris", noe.id, "2:action", choice, "Seul son joueur, ou un meneur de la table, choisit pour un personnage.");
      await refused("Inconnu", iris.id, "2:action", choice, "Seul son joueur, ou un meneur de la table, choisit pour un personnage.");
      await refused("Joueur de Zoé", zoe.id, "2:action", choice, "Ce personnage ne participe pas à ce combat.");
      await refused("Joueur d'Iris", iris.id, "2:action", ["i1"], "Choix illisible.");
      await refused("Joueur d'Iris", iris.id, "2:action", { long: "é".repeat(1000) }, "Choix illisible.");
      await expect((await as("Joueur d'Iris")).chooseInBattle(battleId, iris.id, "1:action", choice)).rejects.toMatchObject({ code: BATTLE_MOVED_ON, message: "Le combat a continué : choisissez à nouveau." });
      // The game master may choose for them.
      expect(await (await as("Meneuse")).chooseInBattle(battleId, noe.id, "2:action", choice)).toEqual(expect.any(Number));
      expect(await read("Joueur de Noé")).toMatchObject({ chosen: [noe.id], choices: [{ character: noe.id }] });
    });

    it("keeps what was chosen since the fight was saved, and forgets what was played", async () => {
      const played = (await read("Meneuse")).choices[0].rev;
      const kept = (await (await as("Joueur d'Iris")).chooseInBattle(battleId, iris.id, "2:action", { leave: true }))!;
      await save(state, undefined, { [noe.id]: played, [iris.id]: kept - 1 });
      expect(await read("Meneuse")).toMatchObject({ step: "2:action", chosen: [iris.id], choices: [{ character: iris.id, rev: kept, choice: { leave: true } }] });
      // A choice made after another was played always counts as a newer one.
      await save(state, undefined, { [iris.id]: kept });
      expect((await read("Meneuse")).chosen).toEqual([]);
      const later = (await (await as("Joueur d'Iris")).chooseInBattle(battleId, iris.id, "2:action", { leave: true }))!;
      expect(later).toBeGreaterThan(kept);
      await save(playTurn(state, [act("i1", "w1"), act("n1", "w1"), act("w1", "i1")]));
      expect(await read("Meneuse")).toMatchObject({ step: "3:action", chosen: [] });
    });

    it("refuses a screen that is late, and gives the whole fight to the one that goes on with it", async () => {
      const master = await as("Meneuse");
      await expect(master.saveBattle(battleId, version - 1, saveOf(state))).rejects.toMatchObject({ code: BATTLE_MOVED_ON, message: "Ce combat a continué sur un autre écran." });
      await expect((await as("Joueur d'Iris")).saveBattle(battleId, version, saveOf(state))).rejects.toThrow("Seul un meneur de la table peut mener ce combat.");
      await expect((await as("Joueur d'Iris")).loadBattle(battleId)).rejects.toThrow("Seul un meneur de la table peut mener ce combat.");
      const whole = await (await as("Meneuse")).loadBattle(battleId);
      expect(whole).toEqual({
        id: battleId, tableId, kind: "rencontre", title: "", encounterId: encounter.id, encounterIds: [encounter.id], characters: [iris.id, noe.id], step: "3:action", version, writer: "écran 1",
        closed: false, ended: false, state: JSON.parse(JSON.stringify(state)),
      });
      await save(state, "écran 2");
      expect((await read("Meneuse")).writer).toBe("écran 2");
    });

    it("notes an opponent as « vu » once it enters, from the expertise Confirmé", async () => {
      expect(await isSeen("Joueur d'Iris", iris, "U19")).toBe(false);
      await save(playTurn(withCombatant(state, "w1", (one) => { one.hp = 1; }), [act("i1", "w1"), act("n1", "w1"), act("w1", "i1")]));
      expect(fighter(await read("Joueur d'Iris"), "w2")).toMatchObject({ name: "Cachottier", place: "terrain", types: ["Roche"] });
      expect(fighter(await read("Joueur d'Iris"), "w1")).toMatchObject({ place: "ko" });
      expect(fighter(await read("Joueur de Noé"), "w2")).not.toHaveProperty("types");
      expect(await isSeen("Joueur d'Iris", iris, "U19")).toBe(true);
      expect(await isSeen("Joueur de Zoé", zoe, "U19")).toBe(true);
      expect(await isSeen("Joueur de Noé", noe, "U19")).toBe(false);
    });

    it("tells who has a Ball ready: it stands for their turn", async () => {
      await (await as("Meneuse")).addItem(tableId, noe.id, "Poké Ball", 1);
      await (await as("Joueur de Noé")).throwBall(encounter.id, noe.id, "Poké Ball", ["Charge"]);
      expect(await read("Joueur d'Iris")).toMatchObject({ balls: [noe.id] });
      await (await as("Joueur de Noé")).cancelThrow(encounter.id, noe.id);
      expect(await read("Joueur d'Iris")).toMatchObject({ balls: [] });
    });

    it("shows how it ended for a few minutes, then no longer; the game master still finds it", async () => {
      await save(playTurn(withCombatant(state, "w2", (one) => { one.hp = 1; }), [act("i1", "w2"), act("n1", "w2"), act("w2", "i1")]));
      expect(state.outcome).toBe("victoire");
      expect(await read("Joueur de Zoé")).toMatchObject({ step: "fin", ended: true, shown: { outcome: "victoire" } });
      await save(state);
      const events = (await (await as("Joueur de Zoé")).listTableEvents(0, tableId)).filter((event) => event.type === "battle");
      expect(events.map((event) => [event.payload.action, event.payload.outcome])).toEqual([["start", undefined], ["end", "victoire"]]);
      await expect((await as("Joueur d'Iris")).chooseInBattle(battleId, iris.id, "fin", { leave: true })).rejects.toMatchObject({ code: BATTLE_OVER, message: "Ce combat est terminé." });
      await stage.endedAgo(battleId, 6);
      expect(await (await as("Joueur de Zoé")).listBattles(tableId, {})).toEqual([]);
      expect(await read("Meneuse")).toMatchObject({ id: battleId, ended: true, closed: false });
      await (await as("Meneuse")).closeBattle(battleId, version);
      expect(await (await as("Meneuse")).listBattles(tableId, {})).toEqual([]);
      await expect((await as("Meneuse")).saveBattle(battleId, version + 1, saveOf(state))).rejects.toMatchObject({ code: BATTLE_OVER });
    });

    it("stops the fight these characters still had when another starts, or when the table goes back to a restore point", async () => {
      const master = await as("Meneuse");
      const fresh = createBattle({ combatants: fighters(), seed: "essai", rosters: { joueurs: { field: 2, chooses: true }, adversaires: { field: 1 } } });
      const duel = (character: Character) => draftOf(fresh, [character.id], { kind: "duel", title: "Marion", encounterId: null });
      const [first] = await master.startBattles(tableId, [duel(iris)]);
      const [second, third] = await master.startBattles(tableId, [duel(iris), { ...duel(noe), title: "Tanguy" }]);
      expect((await master.listRestorePoints(tableId))[0]).toMatchObject({ reason: "battle", payload: { kind: "duel", opponent: "Marion, Tanguy", formId: null } });
      expect((await master.listBattles(tableId, {})).map((battle) => battle.id).sort()).toEqual([second.id, third.id].sort());
      await expect(master.saveBattle(first.id, first.version, saveOf(fresh))).rejects.toMatchObject({ code: BATTLE_OVER });
      // The game master stops one of them: the other goes on.
      await master.closeBattle(second.id, second.version);
      expect((await master.listBattles(tableId, {})).map((battle) => battle.id)).toEqual([third.id]);
      await master.restoreTable((await master.listRestorePoints(tableId))[0].id);
      expect(await master.listBattles(tableId, {})).toEqual([]);
      await expect(master.saveBattle(third.id, third.version, saveOf(fresh))).rejects.toMatchObject({ code: BATTLE_OVER });
      expect(await master.loadBattle(third.id)).toMatchObject({ closed: true });
    });

    it("shows nothing more of the fights these characters ended once another starts", async () => {
      const master = await as("Meneuse");
      const fresh = createBattle({ combatants: fighters(), seed: "essai", rosters: { joueurs: { field: 2, chooses: true }, adversaires: { field: 1 } } });
      const [first] = await master.startBattles(tableId, [draftOf(fresh, [iris.id], { kind: "duel", title: "Marion", encounterId: null })]);
      const over = playTurn(withCombatant(withCombatant(sendIn(sendIn(fresh, "i1"), "n1"), "w1", (one) => { one.hp = 1; }), "w2", (one) => { one.hp = 0; }), [act("i1", "w1")]);
      expect(over.outcome).toBe("victoire");
      await master.closeBattle(first.id, await master.saveBattle(first.id, first.version, saveOf(over)));
      // Its end stays in sight, though the game master left it.
      expect(await (await as("Joueur de Zoé")).listBattles(tableId, {})).toMatchObject([{ id: first.id, ended: true }]);
      const [second] = await (await as("Meneuse")).startBattles(tableId, [draftOf(fresh, [iris.id], { kind: "duel", title: "Tanguy", encounterId: null })]);
      await (await as("Meneuse")).closeBattle(second.id, second.version);
      expect(await (await as("Joueur de Zoé")).listBattles(tableId, {})).toEqual([]);
    });

    it("forgets a fight with a character who is deleted", async () => {
      const fresh = createBattle({ combatants: fighters(), seed: "essai", rosters: { joueurs: { field: 2, chooses: true }, adversaires: { field: 1 } } });
      const [started] = await (await as("Meneuse")).startBattles(tableId, [draftOf(fresh, undefined, { kind: "dresseur", title: "Pêcheur", encounterId: null })]);
      await (await as("Joueur de Noé")).deleteCharacter(noe.id);
      expect(await (await as("Meneuse")).listBattles(tableId, {})).toEqual([]);
      await expect((await as("Meneuse")).loadBattle(started.id)).rejects.toMatchObject({ code: BATTLE_OVER, message: "Ce combat n'existe plus." });
      await expect((await as("Joueur d'Iris")).chooseInBattle(started.id, iris.id, "1:entree", { enter: ["i1"] })).rejects.toMatchObject({ code: BATTLE_OVER });
    });
  });
}
