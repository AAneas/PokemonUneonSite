/**
 * The story of the Centre Pokémon and of the PC (migration 0024), told once to both adapters: that of the browser
 * (localAdapter.center.test.ts) and that of the base, on the migrations kept in memory (src/db/center.db.test.ts). The same
 * rights, the same places, the same messages.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { emptySheet } from "../domain/character";
import { trainerFight } from "../domain/combat/fightTesting";
import type { Character, OwnedPokemon, Table } from "../types";
import type { GameAdapter } from "./gameAdapter";

export interface CenterStage {
  /** The adapter of an account, created the first time it is called for, signed in. */
  as: (pseudonyme: string) => Promise<GameAdapter>;
  /** Moves back in time the last sign of life of the page of an account. */
  seenAgo: (pseudonyme: string, minutes: number) => Promise<void>;
  /** Moves back in time the restore points already made. */
  pointsAgo: (minutes: number) => Promise<void>;
  close: () => Promise<void>;
}

export function tellCenterStory(name: string, open: () => Promise<CenterStage>): void {
  describe(name, () => {
    let stage: CenterStage;
    let table: Table;
    let iris: Character;
    let guard: Character;

    const as = (pseudonyme: string) => stage.as(pseudonyme);
    const IRIS = "Joueur d'Iris";
    const NOE = "Joueur de Noé";
    const MASTER = "Meneuse";
    const UNKNOWN = "00000000-0000-4000-8000-000000000000";
    const create = async (pseudonyme: string, character: string, pokemonId: string, nickname: string, npc = false): Promise<Character> => {
      const adapter = await as(pseudonyme);
      const draft = await adapter.createCharacter({ npc, tableId: table.id });
      await adapter.saveCharacter(draft.id, { ...emptySheet(table.id), name: character, starter: { pokemonId, nickname, sex: "f", shiny: false } });
      return adapter.completeCharacter(draft.id, { 5: ["Charge"] });
    };
    const read = async (character: Character) => {
      const found = (await (await as(MASTER)).listTableCharacters(table.id)).find((one) => one.id === character.id);
      if (!found?.full) throw new Error("Absent.");
      return found;
    };
    const goTo = async (zone: string) => (await as(MASTER)).setTableZone(table.id, zone);
    const give = async (item: string) => (await as(MASTER)).addItem(table.id, iris.id, item, 1);
    const bag = async () => Object.fromEntries(((await read(iris)).items ?? []).map((line) => [line.item, line.quantity]));
    /** « Motisma » of the Boutique of the Métropole Igone, each with its nickname: in the team while it has room. */
    const buy = async (character: Character, pseudonyme: string, names: string[]) => {
      await (await as(MASTER)).updateCharacter(table.id, character.id, { ptdr: 10_000 * names.length });
      const before = new Set((await read(character)).pokemon.map((one) => one.id));
      const visit = await (await as(pseudonyme)).enterShop(table.id, character.id, "V4", "Boutique");
      await (await as(pseudonyme)).tradeInShop(visit.id, "purchase", [{ item: "Motisma", quantity: names.length, moves: ["Charge"] }], 10_000 * names.length);
      await (await as(pseudonyme)).leaveShop(visit.id);
      const bought = (await read(character)).pokemon.filter((one) => !before.has(one.id));
      for (const [index, one] of bought.entries()) await (await as(pseudonyme)).updatePokemon(null, one.id, { nickname: names[index] });
    };
    const named = async (nickname: string, character = iris): Promise<OwnedPokemon> => {
      const found = (await read(character)).pokemon.find((one) => one.nickname === nickname);
      if (!found) throw new Error(`Pokémon inconnu : ${nickname}.`);
      return found;
    };
    /** The team in its order with each place, the PC, and the closed Balls. */
    const places = (character: Character) => ({
      team: character.pokemon.filter((one) => one.slot !== null).map((one) => `${one.slot} ${one.nickname}`),
      pc: character.pokemon.filter((one) => one.slot === null && !one.sealed).map((one) => one.nickname).sort(),
      balls: character.pokemon.filter((one) => one.sealed).map((one) => one.nickname).sort(),
    });
    const heal = async (pseudonyme = IRIS, characterId = iris.id) => (await as(pseudonyme)).healAtCenter(table.id, characterId);
    const store = async (nickname: string, toBag = false, pseudonyme = IRIS) => {
      const { id } = await named(nickname);
      return (await as(pseudonyme)).storePokemon(table.id, id, toBag);
    };
    const take = async (nickname: string, insteadOf: string | null = null, toBag = false, pseudonyme = IRIS) => {
      const [{ id }, out] = [await named(nickname), insteadOf === null ? null : (await named(insteadOf)).id];
      return (await as(pseudonyme)).takePokemon(table.id, id, out, toBag);
    };
    const points = async () => (await (await as(MASTER)).listRestorePoints(table.id)).filter((point) => point.reason === "deposit");
    const events = async (type: "heal" | "pc") => (await (await as(NOE)).listTableEvents(0, table.id)).filter((event) => event.type === type);
    /** A fight of the character, which goes on until what it gives is called. */
    const fight = async (character: Character) => {
      const [{ id, version }] = await (await as(MASTER)).startBattles(table.id, [trainerFight(character)]);
      return async () => (await as(MASTER)).closeBattle(id, version);
    };
    const capstick = async (upgrades: number | null) =>
      (await as(MASTER)).updateCharacter(table.id, iris.id, { capstick: upgrades !== null, capstickUpgrades: upgrades ?? 0 });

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
      await create(NOE, "Noé", "U7", "Cara");
      guard = await create(MASTER, "Garde", "U4", "Sala", true);
      // The page of the game master is open.
      await stage.seenAgo(MASTER, 1);
      await goTo("V4");
      await buy(iris, IRIS, ["Un", "Deux", "Trois", "Quatre", "Cinq", "Six", "Sept"]);
    });
    afterAll(() => stage.close());

    it("starts with a whole team, and two closed Balls without the Capstick", async () => {
      expect(places(await read(iris))).toEqual({
        team: ["1 Bulbi", "2 Un", "3 Deux", "4 Trois", "5 Quatre", "6 Cinq"], pc: [], balls: ["Sept", "Six"],
      });
    });

    it("heals the whole team for nothing, K.O. and statuses too, for its player or a game master", async () => {
      const master = await as(MASTER);
      await master.setPokemonHp(table.id, (await named("Bulbi")).id, 0, "Bulbi");
      await (await as(MASTER)).updatePokemon(table.id, (await named("Un")).id, { hp: 3, status: "Poison" });
      const { ptdr } = await read(iris);
      const healed = await heal();
      expect(healed.pokemon.map((one) => [one.hp, one.status])).toEqual(healed.pokemon.map(() => [null, null]));
      expect(healed.ptdr).toBe(ptdr);
      expect(await events("heal")).toMatchObject([{ characterId: iris.id, payload: { characterName: "Iris", place: "center" } }]);
      // Nothing left to heal: nothing to note.
      expect(await heal(MASTER)).toMatchObject({ id: iris.id });
      expect(await events("heal")).toHaveLength(1);
      await (await as(MASTER)).setPokemonHp(table.id, (await named("Bulbi")).id, 1, "Bulbi");
      await heal(MASTER);
      expect((await named("Bulbi")).hp).toBeNull();
      expect(await events("heal")).toHaveLength(2);
    });

    it("heals for nobody else, nor away from a Centre Pokémon, nor without a game master, nor in a fight", async () => {
      for (const other of [NOE, "Inconnu"]) await expect(heal(other)).rejects.toThrow("Seul son joueur, ou un meneur de la table, soigne une équipe au Centre Pokémon.");
      await expect(heal(IRIS, UNKNOWN)).rejects.toThrow("Ce personnage ne joue pas à cette table.");
      await goTo("V2");
      for (const one of [IRIS, MASTER]) await expect(heal(one)).rejects.toThrow("La zone de la table n'a pas de Centre Pokémon.");
      await goTo("V3");
      await stage.seenAgo(MASTER, 61);
      await expect(heal()).rejects.toThrow("Aucun meneur de la table n'est connecté : le Centre Pokémon attend son retour.");
      await stage.seenAgo(MASTER, 59);
      expect(await heal()).toMatchObject({ id: iris.id });
      const end = await fight(iris);
      for (const one of [IRIS, MASTER]) await expect(heal(one)).rejects.toThrow("Ce personnage est en combat : il ira au Centre Pokémon après.");
      await end();
      expect(await heal()).toMatchObject({ id: iris.id });
    });

    it("sends to the PC a closed Ball without the Capstick, at a Centre Pokémon only", async () => {
      await goTo("R1");
      await expect(store("Six")).rejects.toThrow("On n'intervertit l'équipe et le PC que dans un Centre Pokémon ; ailleurs, il faut le Capstick.");
      await goTo("V1");
      // It does not open there: it goes to the PC first.
      await expect(take("Six")).rejects.toThrow("Cette Ball est fermée : il faut d'abord l'envoyer au PC.");
      expect(places(await store("Six"))).toEqual({ team: ["1 Bulbi", "2 Un", "3 Deux", "4 Trois", "5 Quatre", "6 Cinq"], pc: ["Six"], balls: ["Sept"] });
      expect((await events("pc")).map((event) => event.payload)).toEqual([{ action: "store", formId: "U479", nickname: "Six", characterName: "Iris" }]);
    });

    it("takes a Pokémon of the PC in the place of another one, which goes there", async () => {
      await expect(take("Six")).rejects.toThrow("L'équipe est complète : choisissez le Pokémon qui part au PC.");
      await expect(take("Six", "Sept")).rejects.toThrow("Ce Pokémon n'est pas dans l'équipe de ce personnage.");
      const { ptdr } = await read(iris);
      const swapped = await take("Six", "Deux");
      expect(places(swapped)).toEqual({ team: ["1 Bulbi", "2 Un", "3 Six", "4 Trois", "5 Quatre", "6 Cinq"], pc: ["Deux"], balls: ["Sept"] });
      // Its trainer and what it is stay the same, and it costs nothing.
      expect(swapped).toMatchObject({ id: iris.id, ptdr });
      expect(swapped.pokemon).toHaveLength(8);
      expect((await events("pc")).at(-1)?.payload).toEqual({ action: "swap", formId: "U479", nickname: "Six", outFormId: "U479", outNickname: "Deux", characterName: "Iris" });
      // Asked twice (a double click): once is enough.
      expect(places(await take("Six", "Un"))).toEqual(places(swapped));
      expect(await events("pc")).toHaveLength(2);
    });

    it("sends a Pokémon of the team to the PC and closes up the others, but never the last one, unless a game master does it", async () => {
      expect(places(await store("Un"))).toEqual({ team: ["1 Bulbi", "2 Six", "3 Trois", "4 Quatre", "5 Cinq"], pc: ["Deux", "Un"], balls: ["Sept"] });
      expect(places(await store("Un"))).toMatchObject({ pc: ["Deux", "Un"] });
      for (const one of ["Six", "Trois", "Quatre", "Cinq"]) await store(one);
      await expect(store("Bulbi")).rejects.toThrow("Il faut garder au moins un Pokémon dans l'équipe.");
      // A game master may empty the team; a player then takes one back.
      expect(places(await store("Bulbi", false, MASTER)).team).toEqual([]);
      await heal();
      expect(places(await take("Bulbi")).team).toEqual(["1 Bulbi"]);
      // It comes last in the team.
      await take("Deux");
      expect(places(await take("Un"))).toEqual({ team: ["1 Bulbi", "2 Deux", "3 Un"], pc: ["Cinq", "Quatre", "Six", "Trois"], balls: ["Sept"] });
      expect((await events("pc")).at(-1)?.payload).toEqual({ action: "take", formId: "U479", nickname: "Un", characterName: "Iris" });
      // Those of the PC are not healed with the team.
      await (await as(MASTER)).setPokemonHp(table.id, (await named("Six")).id, 2, "Six");
      await heal();
      expect((await named("Six")).hp).toBe(2);
    });

    it("leaves to a Pokémon what it holds, or puts it back in the bag", async () => {
      for (const [nickname, item] of [["Un", "Baie Oran"], ["Deux", "Restes"]]) {
        await give(item);
        await (await as(IRIS)).holdItem(table.id, (await named(nickname)).id, item, nickname);
      }
      expect(await bag()).toEqual({});
      await store("Un", false);
      expect((await named("Un")).heldItem).toBe("Baie Oran");
      await take("Six", "Deux", true);
      expect((await named("Deux")).heldItem).toBeNull();
      expect(await bag()).toEqual({ Restes: 1 });
      expect((await events("pc")).at(-1)?.payload).toMatchObject({ action: "swap", nickname: "Six", outNickname: "Deux", item: "Restes" });
      // It held nothing: nothing comes back.
      await store("Six", true);
      expect((await events("pc")).at(-1)?.payload).not.toHaveProperty("item");
      expect(await bag()).toEqual({ Restes: 1 });
      await take("Un");
    });

    it("keeps one restore point for a series of exchanges, made before the first one", async () => {
      const before = await points();
      expect(before).toHaveLength(1);
      expect(before[0].payload).toMatchObject({ characterId: iris.id, characterName: "Iris", formId: "U479", nickname: "Six" });
      await stage.pointsAgo(11);
      await store("Un");
      await take("Trois", "Bulbi");
      const [last, ...others] = await points();
      expect(others).toHaveLength(1);
      expect(last.payload).toMatchObject({ nickname: "Un" });
      expect(places(await read(iris))).toEqual({ team: ["1 Trois"], pc: ["Bulbi", "Cinq", "Deux", "Quatre", "Six", "Un"], balls: ["Sept"] });
      // Back to it: the team of before the series.
      await (await as(MASTER)).restoreTable(last.id);
      expect(places(await read(iris))).toEqual({ team: ["1 Bulbi", "2 Un"], pc: ["Cinq", "Deux", "Quatre", "Six", "Trois"], balls: ["Sept"] });
      // Something else happened since: the next series has its own.
      await store("Un");
      expect(await points()).toHaveLength(3);
      await take("Un");
    });

    it("waits for a game master at the Centre Pokémon, and for the end of a fight everywhere", async () => {
      const un = await named("Un");
      await stage.seenAgo(MASTER, 61);
      await expect((async () => (await as(IRIS)).storePokemon(table.id, un.id, false))()).rejects.toThrow("Aucun meneur de la table n'est connecté : le Centre Pokémon attend son retour.");
      await stage.seenAgo(MASTER, 1);
      await capstick(4);
      const end = await fight(iris);
      for (const one of [IRIS, MASTER]) {
        await expect(store("Un", false, one)).rejects.toThrow("Ce personnage est en combat : le PC attend la fin du combat.");
        await expect(take("Six", null, false, one)).rejects.toThrow("Ce personnage est en combat : le PC attend la fin du combat.");
      }
      await end();
      await capstick(null);
    });

    it("sends to the PC anywhere with the Capstick, and brings back from it once upgraded at the Centre Ranger 8", async () => {
      const back = "On n'intervertit l'équipe et le PC que dans un Centre Pokémon ; ailleurs, il faut le Capstick amélioré au Centre Ranger 8.";
      await goTo("R2");
      for (const one of [IRIS, MASTER]) {
        await expect(store("Un", false, one)).rejects.toThrow("On n'intervertit l'équipe et le PC que dans un Centre Pokémon ; ailleurs, il faut le Capstick.");
        await expect(take("Six", null, false, one)).rejects.toThrow(back);
      }
      await capstick(3);
      const un = await named("Un");
      const six = await named("Six");
      // Nothing without a game master (31/12/2026), from the table or from the sheet.
      const alone = "Aucun meneur n'est connecté : le PC attend son retour.";
      await stage.seenAgo(MASTER, 61);
      for (const from of [table.id, null]) await expect((async () => (await as(IRIS)).storePokemon(from, un.id, false))()).rejects.toThrow(alone);
      await stage.seenAgo(MASTER, 1);
      expect(places(await (await as(IRIS)).storePokemon(null, un.id, false))).toEqual({ team: ["1 Bulbi"], pc: ["Cinq", "Deux", "Quatre", "Six", "Trois", "Un"], balls: ["Sept"] });
      await expect((async () => (await as(IRIS)).takePokemon(null, six.id, null, false))()).rejects.toThrow(back);
      await capstick(4);
      await stage.seenAgo(MASTER, 61);
      await expect((async () => (await as(IRIS)).takePokemon(null, six.id, null, false))()).rejects.toThrow(alone);
      // They are there themselves when they do it.
      expect(places(await take("Six", null, false, MASTER))).toMatchObject({ team: ["1 Bulbi", "2 Six"] });
      await store("Six", false, MASTER);
      await stage.seenAgo(MASTER, 1);
      expect(places(await (await as(IRIS)).takePokemon(null, six.id, null, false))).toMatchObject({ team: ["1 Bulbi", "2 Six"] });
      expect(places(await store("Sept"))).toMatchObject({ balls: [], pc: ["Cinq", "Deux", "Quatre", "Sept", "Trois", "Un"] });
      expect(places(await take("Sept", "Bulbi"))).toMatchObject({ team: ["1 Sept", "2 Six"] });
    });

    it("lets a game master exchange the Pokémon of their NPC anywhere, and shows its PC to no player", async () => {
      await goTo("V4");
      await buy(guard, MASTER, ["Rouge", "Vert"]);
      await goTo("R3");
      const rouge = (await named("Rouge", guard)).id;
      expect(places(await (await as(MASTER)).storePokemon(null, rouge, false))).toEqual({ team: ["1 Sala", "2 Vert"], pc: ["Rouge"], balls: [] });
      const sala = (await named("Sala", guard)).id;
      expect(places(await (await as(MASTER)).takePokemon(table.id, rouge, sala, false))).toEqual({ team: ["1 Rouge", "2 Vert"], pc: ["Sala"], balls: [] });
      for (const other of [IRIS, NOE]) {
        const seen = (await (await as(other)).listTableCharacters(table.id)).find((one) => one.id === guard.id);
        expect(seen).toMatchObject({ full: false, npc: true });
        expect(seen).not.toHaveProperty("pokemon");
      }
    });

    it("leaves to a player without a game master the order, the nicknames and the texts, nothing else (0025)", async () => {
      await goTo("V4");
      await capstick(null);
      await (await as(MASTER)).updateCharacter(table.id, iris.id, { sheet: { ...(await read(iris)).sheet } });
      for (const item of ["Baie Oran", "Potion"]) await give(item);
      const noe = (await (await as(NOE)).listTableCharacters(table.id)).find((one) => one.full && one.sheet.name === "Noé")!;
      const own = await read(iris);
      const [first] = own.pokemon.filter((one) => one.slot === 1);
      const inPc = own.pokemon.find((one) => one.slot === null && !one.sealed)!;
      const bulbi = await named("Bulbi");
      const gestures = (player: GameAdapter, from: string | null): Array<[string, () => Promise<unknown>]> => [
        ["hold", () => player.holdItem(from, first.id, "Baie Oran", "Un")],
        ["use", () => player.applyItem(from, iris.id, "Potion", first.id, "Un")],
        ["give", () => player.giveItem(table.id, iris.id, "Potion", 1, noe.id)],
        ["craft", () => player.craftItem(from, iris.id, "Poké Ball", 0)],
        ["release", () => player.releasePokemon(from, inPc.id, "Six")],
        ["level", () => player.levelUpPokemon(from, first.id, "Un")],
        ["team level", () => player.levelUpTeam(from, iris.id, 1, {})],
        ["evolve", () => player.evolvePokemon(from, bulbi.id, "U2", "Bulbi", "Herbizarre")],
        ["form", () => player.changePokemonForm(from, first.id, "U479A", [])],
        ["moves", () => player.updatePokemon(null, first.id, { nickname: "Autre", moves: [] })],
      ];
      await stage.seenAgo(MASTER, 61);
      for (const from of [table.id, null]) {
        for (const [gesture, act] of gestures(await as(IRIS), from)) {
          await expect(act(), gesture).rejects.toThrow("Aucun meneur n'est connecté : il faut attendre son retour.");
        }
      }
      expect(await read(iris)).toEqual(own);
      // Its order, its nicknames and its texts stay its player's.
      const player = await as(IRIS);
      await stage.seenAgo(MASTER, 61);
      const team = own.pokemon.filter((one) => one.slot !== null).map((one) => one.id);
      expect((await player.reorderTeam(null, iris.id, [...team].reverse())).pokemon.find((one) => one.slot === 1)!.id).toBe(team.at(-1));
      await player.reorderTeam(null, iris.id, team);
      expect(await player.updatePokemon(null, first.id, { nickname: "Renommé", moves: first.moves })).toMatchObject({ nickname: "Renommé" });
      await player.updatePokemon(null, first.id, { nickname: first.nickname });
      expect((await player.saveCharacter(iris.id, { ...own.sheet, story: "Seule un moment." })).sheet.story).toBe("Seule un moment.");
      // A game master does what they want, for themselves as for their NPC; and a player again once one is back.
      const sala = (await named("Sala", guard)).id;
      await (await as(MASTER)).setPokemonLevel(table.id, sala, 7, "Sala");
      await stage.seenAgo(MASTER, 1);
      const { level } = first;
      expect(await (await as(IRIS)).levelUpPokemon(null, first.id, "Un")).toMatchObject({ level: level + 1 });
    });

    it("puts the PC in the order asked; a swap keeps the place, what comes without one shows first", async () => {
      const own = await read(iris);
      const here = own.pokemon.filter((one) => one.slot === null && !one.sealed);
      expect(here.length).toBeGreaterThan(1);
      const order = here.map((one) => one.id).reverse();
      // Anywhere, without a game master, as the order of the team.
      await stage.seenAgo(MASTER, 61);
      expect((await (await as(IRIS)).orderPc(null, iris.id, order)).pcOrder).toEqual(order);
      await stage.seenAgo(MASTER, 1);
      expect((await (await as(MASTER)).orderPc(table.id, iris.id, [...order].reverse())).pcOrder).toEqual([...order].reverse());
      const refused = "Cet ordre ne reprend pas exactement les Pokémon du PC.";
      for (const wrong of [order.slice(1), [...order, order[0]], [...order.slice(1), UNKNOWN], [...order.slice(1), own.pokemon.find((one) => one.slot === 1)!.id]]) {
        await expect((async () => (await as(IRIS)).orderPc(table.id, iris.id, wrong))()).rejects.toThrow(refused);
      }
      for (const other of [NOE, "Inconnu"]) {
        await expect((async () => (await as(other)).orderPc(table.id, iris.id, order))()).rejects.toThrow("Seul son joueur, ou un meneur d'une table où il joue, range les Pokémon de son PC.");
      }
      await goTo("V4");
      const first = own.pokemon.find((one) => one.slot === 1)!.id;
      const swapped = await (await as(IRIS)).takePokemon(table.id, order[0], first, false);
      expect(swapped.pcOrder).toEqual([...order].reverse().map((id) => (id === order[0] ? first : id)));
      const undone = await (await as(IRIS)).takePokemon(table.id, first, order[0], false);
      expect(undone.pcOrder).toEqual([...order].reverse());
      expect(undone.pokemon.find((one) => one.slot === 1)!.id).toBe(first);
    });

    it("exchanges for nobody else", async () => {
      await goTo("V4");
      const refusal = "Seul son dresseur, ou un meneur d'une table où il joue, déplace un Pokémon entre l'équipe et le PC.";
      for (const other of [NOE, "Inconnu"]) {
        await expect(store("Six", false, other)).rejects.toThrow(refusal);
        await expect(take("Un", null, false, other)).rejects.toThrow(refusal);
      }
      await expect((async () => (await as(IRIS)).storePokemon(table.id, UNKNOWN, false))()).rejects.toThrow("Pokémon introuvable.");
      await expect((async () => (await as(IRIS)).takePokemon(table.id, UNKNOWN, null, false))()).rejects.toThrow("Pokémon introuvable.");
    });
  });
}
