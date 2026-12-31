/**
 * The story of the shops and of the PtdR (migrations 0021 to 0023), told once to both adapters: that of the browser
 * (localAdapter.shop.test.ts) and that of the base, on the migrations kept in memory (src/db/shop.db.test.ts). The same
 * rights, the same prices, the same messages.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { emptySheet } from "../domain/character";
import { trainerFight } from "../domain/combat/fightTesting";
import type { TradeLine } from "../domain/rules/shop";
import type { Character, ShopGood, ShopVisit, Table } from "../types";
import type { GameAdapter } from "./gameAdapter";

export interface ShopStage {
  /** The adapter of an account, created the first time it is called for, signed in. */
  as: (pseudonyme: string) => Promise<GameAdapter>;
  /** Moves back in time the last sign of life of the page of an account. */
  seenAgo: (pseudonyme: string, minutes: number) => Promise<void>;
  close: () => Promise<void>;
}

export function tellShopStory(name: string, open: () => Promise<ShopStage>): void {
  describe(name, () => {
    let stage: ShopStage;
    let table: Table;
    let iris: Character;
    let noe: Character;
    let visit: ShopVisit & { goods?: readonly ShopGood[] };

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
    const read = async (character: Character) => {
      const found = (await (await as(MASTER)).listTableCharacters(table.id)).find((one) => one.id === character.id);
      if (!found?.full) throw new Error("Absent.");
      return found;
    };
    const bag = async (character: Character) => Object.fromEntries(((await read(character)).items ?? []).map((line) => [line.item, line.quantity]));
    /** The line of an object in the bag of a character, as their player reads it. */
    const lineOf = async (character: Character, item: string) => (await read(character)).items?.find((line) => line.item === item);
    const trade = async (kind: "purchase" | "sale", lines: TradeLine[], total: number, pseudonyme = IRIS) => (await as(pseudonyme)).tradeInShop(visit.id, kind, lines, total);
    const enter = async (zone: string, shop: string, pseudonyme = IRIS, character = iris) => (await as(pseudonyme)).enterShop(table.id, character.id, zone, shop);
    const cancel = async (operationId: number, pseudonyme = IRIS) => (await as(pseudonyme)).cancelShopOperation(operationId);
    /** By the game master's hand: what the bag gets or loses, and the balance. */
    const give = async (item: string, quantity: number) => (await as(MASTER)).addItem(table.id, iris.id, item, quantity);
    const setPtdr = async (ptdr: number) => (await as(MASTER)).updateCharacter(table.id, iris.id, { ptdr });
    const craft = async (item: string) => (await as(IRIS)).craftItem(table.id, iris.id, item, 1);
    /** A fight of the character, which goes on until what it gives is called. */
    const fight = async (character: Character) => {
      const [{ id, version }] = await (await as(MASTER)).startBattles(table.id, [trainerFight(character)]);
      return async () => (await as(MASTER)).closeBattle(id, version);
    };
    const buy = async (lines: Record<string, number>, total: number, pseudonyme = IRIS, id = visit.id) =>
      (await as(pseudonyme)).tradeInShop(id, "purchase", Object.entries(lines).map(([item, quantity]) => ({ item, quantity })), total);
    const sell = async (lines: Record<string, number>, total: number, pseudonyme = IRIS, id = visit.id) =>
      (await as(pseudonyme)).tradeInShop(id, "sale", Object.entries(lines).map(([item, quantity]) => ({ item, quantity })), total);
    const points = async () => (await as(MASTER)).listRestorePoints(table.id);
    const events = async (pseudonyme = NOE) => (await (await as(pseudonyme)).listTableEvents(0, table.id)).filter((event) => event.type === "shop" || event.type === "zone");
    const zone = async () => {
      const adapter = await as(NOE);
      return (await adapter.listTables((await adapter.currentUser())!.id)).tables[0]?.zone;
    };
    const ledger = async (character: Character, before: number | null = null) => (await as(MASTER)).listPtdr(character.id, before);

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

    it("opens the shops of the zone of the table, for the player of the character or a game master", async () => {
      expect(table.zone).toBe("V1");
      const entered = await (await as(IRIS)).enterShop(table.id, iris.id, "V1", "Marché");
      visit = entered;
      expect(entered).toMatchObject({
        id: expect.any(String), tableId: table.id, characterId: iris.id, characterName: "Iris", zone: "V1", shop: "Marché", open: true, fighting: false, ptdr: 2000,
        bag: [], operations: [],
      });
      expect(entered.goods).toHaveLength(89);
      expect(entered.goods[0]).toEqual({ item: "Poké Ball", price: 200, pokemonId: null, level: null, shiny: false });
      // The window opened again, on a page loaded again: another visit, the one before is over. A game master has their own.
      visit = await enter("V1", "Marché");
      expect(visit.id).not.toBe(entered.id);
      expect((await (await as(IRIS)).readShop(entered.id)).open).toBe(false);
      const led = await enter("V1", "Marché", MASTER);
      expect(led.id).not.toBe(visit.id);
      expect(led.masterOnline).toBe(true);
      expect((await (await as(IRIS)).readShop(visit.id)).open).toBe(true);
      await (await as(MASTER)).leaveShop(led.id);

      const refused = async (pseudonyme: string, character: string, where: string, shop: string, message: string) =>
        expect((await as(pseudonyme)).enterShop(table.id, character, where, shop)).rejects.toThrow(message);
      await refused("Inconnu", iris.id, "V1", "Marché", "Vous n'êtes pas dans cette table.");
      await refused(NOE, iris.id, "V1", "Marché", "Seul son joueur, ou un meneur de la table, achète et vend pour un personnage.");
      await refused(IRIS, "00000000-0000-4000-8000-000000000000", "V1", "Marché", "Ce personnage ne joue pas à cette table.");
      await refused(IRIS, iris.id, "V2", "Marché", "La table n'est plus dans cette zone.");
      await refused(IRIS, iris.id, "V1", "Musée", "Magasin inconnu.");
      await expect((await as(NOE)).readShop(visit.id)).rejects.toThrow("Visite introuvable.");
    });

    it("sells nothing while no game master of the table is connected: seen less than an hour ago", async () => {
      await stage.seenAgo(MASTER, 61);
      expect((await (await as(IRIS)).readShop(visit.id)).masterOnline).toBe(false);
      expect(await (await as(IRIS)).tableShopping(table.id)).toEqual({ masterOnline: false, operations: [], fighting: [] });
      await expect(buy({ "Poké Ball": 1 }, 200)).rejects.toThrow("Aucun meneur de la table n'est connecté : les achats et les ventes attendent son retour.");
      await stage.seenAgo(MASTER, 59);
      expect((await (await as(IRIS)).readShop(visit.id)).masterOnline).toBe(true);
      await stage.seenAgo(MASTER, 61);
      // Their page, which reads the journal of its tables every few seconds, tells it is there.
      await (await as(MASTER)).listTableEvents(0, null);
      expect((await (await as(IRIS)).tableShopping(table.id)).masterOnline).toBe(true);
    });

    it("buys a basket: the objects in the bag, the PtdR gone, a restore point before, a line in the journal", async () => {
      const after = await buy({ "Poké Ball": 5, "CT Charge": 1 }, 1800);
      expect(after).toMatchObject({
        id: visit.id, open: true, ptdr: 200,
        // A CT goes back at half its price.
        bag: [{ item: "CT Charge", quantity: 1, unique: false, price: 400, bonus: false }, { item: "Poké Ball", quantity: 5, unique: false, price: 200, bonus: false }],
        operations: [{ kind: "purchase", characterName: "Iris", zone: "V1", shop: "Marché", total: 1800, cancelledAt: null, cancelReason: null, cancellable: true,
          lines: [{ item: "Poké Ball", quantity: 5, price: 200 }, { item: "CT Charge", quantity: 1, price: 800 }] }],
      });
      expect(await read(iris)).toMatchObject({ ptdr: 200 });
      expect((await points())[0]).toMatchObject({ reason: "purchase", payload: { characterName: "Iris", zone: "V1", shop: "Marché", total: 1800, lines: [{ item: "Poké Ball", quantity: 5 }, { item: "CT Charge", quantity: 1 }] } });
      expect((await events()).map((event) => [event.characterId, event.payload])).toEqual([
        [iris.id, { action: "purchase", zone: "V1", shop: "Marché", total: 1800, characterName: "Iris", lines: [{ item: "Poké Ball", quantity: 5 }, { item: "CT Charge", quantity: 1 }] }],
      ]);
    });

    it("lets the balance go under 0", async () => {
      expect((await buy({ Potion: 2 }, 400)).ptdr).toBe(-200);
    });

    it("refuses what is not sold, a unique object twice, a wrong count and another total, and leaves nothing behind", async () => {
      expect((await buy({ "Leurre Feu": 1 }, 300)).ptdr).toBe(-500);
      const [before, kept] = [await read(iris), (await points()).length];
      await expect(buy({ "Hyper Ball": 1 }, 800)).rejects.toThrow("Ce magasin ne vend pas « Hyper Ball ».");
      await expect(buy({ "Leurre Feu": 1 }, 300)).rejects.toThrow("« Leurre Feu » est unique : un sac n'en garde qu'un.");
      await expect(buy({ Potion: 1, "Leurre Eau": 2 }, 800)).rejects.toThrow("« Leurre Eau » est unique : un sac n'en garde qu'un.");
      for (const quantity of [0, -1, 1.5, 1_000_001]) await expect(buy({ Potion: quantity }, 200)).rejects.toThrow("La quantité de « Potion » est un nombre entier de 1 à 1 000 000.");
      await expect(buy({ Potion: 1 }, 150)).rejects.toThrow("Les prix ont changé : rouvrez le magasin.");
      await expect(buy({}, 0)).rejects.toThrow("Un panier compte de 1 à 500 objets différents.");
      await expect(buy({ "CT Damoclès": 125_000 }, 1_000_000_000)).rejects.toThrow("Un achat ne fait pas descendre le solde sous −5 000 PtdR.");
      await expect((await as(IRIS)).tradeInShop(visit.id, "gift" as never, [{ item: "Potion", quantity: 1 }], 200)).rejects.toThrow("Panier illisible.");
      await expect(buy({ Potion: 1 }, 200, NOE)).rejects.toThrow("Le personnage n'est plus dans ce magasin.");
      expect(await read(iris)).toMatchObject({ ptdr: before.ptdr, items: before.items });
      expect(await points()).toHaveLength(kept);
    });

    it("buys back at the same price, but no unique object, nor what has no price, nor more than the bag holds", async () => {
      const master = await as(MASTER);
      await master.addItem(table.id, iris.id, "Tente", 1);
      await master.addItem(table.id, iris.id, "Caillou porte-bonheur", 1);
      await master.addItem(table.id, iris.id, "Pépite", 1);
      const offers = Object.fromEntries((await (await as(IRIS)).readShop(visit.id)).bag.map((line) => [line.item, [line.price, line.unique, line.bonus]]));
      expect(offers).toEqual({
        "CT Charge": [400, false, false], "Caillou porte-bonheur": [null, false, false], "Leurre Feu": [null, true, false], "Poké Ball": [200, false, false],
        Potion: [200, false, false], "Pépite": [5000, false, false], Tente: [null, true, false],
      });
      for (const item of ["Leurre Feu", "Tente", "Caillou porte-bonheur"]) await expect(sell({ [item]: 1 }, 300)).rejects.toThrow(`« ${item} » ne se revend pas.`);
      await expect(sell({ "Poké Ball": 6 }, 1200)).rejects.toThrow("Il n'y a pas assez de « Poké Ball » dans le sac.");
      const sold = await sell({ "Poké Ball": 2, Potion: 2 }, 800);
      expect(sold.ptdr).toBe(300);
      expect(sold.operations[0]).toMatchObject({ kind: "sale", total: 800, lines: [{ item: "Poké Ball", quantity: 2, price: 200 }, { item: "Potion", quantity: 2, price: 200 }] });
      expect(await bag(iris)).toEqual({ "CT Charge": 1, "Caillou porte-bonheur": 1, "Leurre Feu": 1, "Poké Ball": 3, "Pépite": 1, Tente: 1 });
      expect((await points())[0]).toMatchObject({ reason: "sale", payload: { characterName: "Iris", total: 800 } });
    });

    it("cancels a sale and a purchase, for the player as long as they are in the shop", async () => {
      const [sale, lure, , balls] = (await (await as(IRIS)).readShop(visit.id)).operations;
      expect(balls.total).toBe(1800);
      const [before, kept] = [(await read(iris)).ptdr, (await points()).length];
      expect(await (await as(IRIS)).cancelShopOperation(sale.id)).toMatchObject({ id: sale.id, cancelReason: "cancel", cancelledAt: expect.any(String), cancellable: false });
      expect((await read(iris)).ptdr).toBe(before - 800);
      await (await as(IRIS)).cancelShopOperation(lure.id);
      expect((await read(iris)).ptdr).toBe(before - 800 + 300);
      expect(await bag(iris)).toMatchObject({ "Poké Ball": 5, Potion: 2 });
      expect(await bag(iris)).not.toHaveProperty("Leurre Feu");
      // A cancellation is no restore point: it may be done again by hand.
      expect(await points()).toHaveLength(kept);
      expect((await events()).slice(-2).map((event) => [event.payload.action, event.payload.total])).toEqual([["sale_cancelled", 800], ["purchase_cancelled", 300]]);
      await expect((await as(IRIS)).cancelShopOperation(sale.id)).rejects.toThrow("C'est déjà annulé.");
      await expect((await as("Inconnu")).cancelShopOperation(balls.id)).rejects.toThrow("Achat ou vente introuvable.");
      await expect((await as(NOE)).cancelShopOperation(balls.id)).rejects.toThrow("Une fois sorti du magasin, seul un meneur de la table annule un achat ou une vente.");
    });

    it("lets only a game master cancel once the character is out, and only what the bag still holds", async () => {
      // The window of the shop closed: the character went out.
      await (await as(IRIS)).leaveShop(visit.id);
      expect(await (await as(IRIS)).readShop(visit.id)).toMatchObject({ open: false, operations: [{ cancellable: false }, { cancellable: false }, { cancellable: false }, { cancellable: false }] });
      await expect(buy({ Potion: 1 }, 200)).rejects.toThrow("Le personnage n'est plus dans ce magasin.");
      visit = await (await as(IRIS)).enterShop(table.id, iris.id, "V1", "Marché");
      expect(visit).toMatchObject({ open: true, operations: [] });
      const potions = (await buy({ Potion: 1 }, 200)).operations[0];
      await (await as(IRIS)).leaveShop(visit.id);
      expect((await (await as(IRIS)).readShop(visit.id)).open).toBe(false);
      await expect((await as(IRIS)).cancelShopOperation(potions.id)).rejects.toThrow("Une fois sorti du magasin, seul un meneur de la table annule un achat ou une vente.");
      const own = await (await as(IRIS)).tableShopping(table.id);
      expect(own.operations.map((one) => [one.total, one.cancellable, one.cancelReason])).toEqual([[200, false, null], [800, false, "cancel"], [300, false, "cancel"], [400, false, null], [1800, false, null]]);
      expect((await (await as(NOE)).tableShopping(table.id)).operations).toEqual([]);
      const all = (await (await as(MASTER)).tableShopping(table.id)).operations;
      expect(all.map((one) => one.cancellable)).toEqual([true, false, false, true, true]);
      expect((await (await as(MASTER)).cancelShopOperation(potions.id)).cancelReason).toBe("cancel");
      // Two Poké Balls given since: the purchase of five is no longer undone.
      await (await as(IRIS)).giveItem(table.id, iris.id, "Poké Ball", 2, noe.id);
      await expect((await as(MASTER)).cancelShopOperation(all[4].id)).rejects.toThrow("« Poké Ball » n'est plus dans le sac en nombre suffisant : cet achat ne s'annule plus.");
    });

    it("keeps the journal of the PtdR of each character, whose sum is the balance", async () => {
      const lines = await ledger(iris);
      expect(lines.map((line) => [line.reason, line.amount, line.balance])).toEqual([
        ["purchase_cancelled", 200, -200], ["purchase", -200, -400], ["purchase_cancelled", 300, -200], ["sale_cancelled", -800, -500], ["sale", 800, 300],
        ["purchase", -300, -500], ["purchase", -400, -200], ["purchase", -1800, 200], ["creation", 2000, 2000],
      ]);
      expect(lines[0].balance).toBe((await read(iris)).ptdr);
      expect(lines[7]).toMatchObject({ tableName: "Uneon", authorName: IRIS, detail: { zone: "V1", shop: "Marché", lines: [{ item: "Poké Ball", quantity: 5 }, { item: "CT Charge", quantity: 1 }] } });
      expect(lines[0].authorName).toBe(MASTER);
      // Those before a line, for the rest of a long journal.
      expect((await ledger(iris, lines[6].id)).map((line) => [line.reason, line.balance])).toEqual([["purchase", 200], ["creation", 2000]]);
      expect(await (await as(IRIS)).listPtdr(iris.id, null)).toEqual(lines);
      await expect((await as(NOE)).listPtdr(iris.id, null)).rejects.toThrow("Seul son joueur, ou un meneur d'une de ses tables, lit le journal des PtdR d'un personnage.");
    });

    it("notes there what a game master gives or takes, by hand, for a fight or with a title", async () => {
      const master = await as(MASTER);
      expect((await master.changePtdr(table.id, noe.id, 450, "battle", "Combat contre Marion")).ptdr).toBe(2450);
      await master.changePtdr(table.id, noe.id, -50, "master", " Taxi  ");
      await master.updateCharacter(table.id, noe.id, { ptdr: 1000 });
      expect((await master.updateCharacter(table.id, noe.id, { title: "Richard", ptdr: 1100 })).ptdr).toBe(3100);
      // Nothing changes: no line.
      await master.updateCharacter(table.id, noe.id, { ptdr: 3100 });
      expect((await ledger(noe)).map((line) => [line.reason, line.amount, line.detail])).toEqual([
        ["title", 2000, { title: "Richard" }], ["master", 100, {}], ["master", -1400, {}], ["master", -50, { note: "Taxi" }], ["battle", 450, { note: "Combat contre Marion" }],
        ["creation", 2000, {}],
      ]);
      await expect((await as(NOE)).changePtdr(table.id, noe.id, 100, "master", "")).rejects.toThrow("Seul un meneur d'une table où joue ce personnage change ses PtdR.");
      for (const amount of [0, 1.5]) await expect((await as(MASTER)).changePtdr(table.id, noe.id, amount, "master", "")).rejects.toThrow();
      await expect((await as(MASTER)).changePtdr(table.id, noe.id, 1_000_000_000, "master", "")).rejects.toThrow("Un solde reste entre -1 000 000 000 et 1 000 000 000 PtdR.");
    });

    it("goes to another zone when a game master says so: a restore point before, and everyone out of the shops", async () => {
      visit = await (await as(IRIS)).enterShop(table.id, iris.id, "V1", "Marché");
      await expect((await as(IRIS)).setTableZone(table.id, "V3")).rejects.toThrow("Seul un meneur de la table dit où elle se trouve.");
      for (const wrong of ["", "V99"]) await expect((await as(MASTER)).setTableZone(table.id, wrong)).rejects.toThrow("Zone inconnue.");
      expect((await (await as(MASTER)).setTableZone(table.id, "V3")).zone).toBe("V3");
      expect(await zone()).toBe("V3");
      expect((await points())[0]).toMatchObject({ reason: "zone", payload: { from: "V1", to: "V3" } });
      expect((await events()).at(-1)).toMatchObject({ type: "zone", characterId: null, payload: { zone: "V3" } });
      expect((await (await as(IRIS)).readShop(visit.id)).open).toBe(false);
      await expect(buy({ Potion: 1 }, 200)).rejects.toThrow("Le personnage n'est plus dans ce magasin.");
      // It is there already: nothing more.
      const kept = (await points()).length;
      await (await as(MASTER)).setTableZone(table.id, "V3");
      expect(await points()).toHaveLength(kept);
    });

    it("pays fossils and nuggets half as much again at the museum, and only there", async () => {
      const treasures = { Perle: 1000, "Os Rare": 2500, "Grande Perle": 4000, "Morceau d'Étoile": 4900, "Perle Triple": 15_000, "Morceau de Comète": 15_000 };
      for (const item of Object.keys(treasures)) await give(item, 1);
      await give("Nautile", 2);
      const shop = await (await as(IRIS)).enterShop(table.id, iris.id, "V3", "Boutique");
      expect(shop.bag.find((line) => line.item === "Nautile")).toMatchObject({ price: 7000, bonus: false });
      expect(Object.fromEntries(shop.bag.map((line) => [line.item, line.price]))).toMatchObject(treasures);
      visit = await (await as(IRIS)).enterShop(table.id, iris.id, "V3", "Musée");
      // One shop at a time.
      expect((await (await as(IRIS)).readShop(shop.id)).open).toBe(false);
      const offers = Object.fromEntries(visit.bag.map((line) => [line.item, [line.price, line.bonus]]));
      expect(offers).toMatchObject({ Nautile: [10_500, true], "Pépite": [7500, true], Potion: [200, false] });
      expect(offers).toMatchObject(Object.fromEntries(Object.entries(treasures).map(([item, price]) => [item, [price * 1.5, true]])));
      for (const item of Object.keys(treasures)) await give(item, -1);
      const before = (await read(iris)).ptdr;
      expect((await sell({ Nautile: 1, "Pépite": 1 }, 18_000)).ptdr).toBe(before + 18_000);
      await (await as(IRIS)).cancelShopOperation((await (await as(IRIS)).readShop(visit.id)).operations[0].id);
      expect((await read(iris)).ptdr).toBe(before);
      expect(await bag(iris)).toMatchObject({ Nautile: 2, "Pépite": 1 });
    });

    it("follows the wild Pokémon a game master meets elsewhere", async () => {
      await (await as(MASTER)).startEncounter(table.id, "V3", "herbes", "jour");
      const kept = (await points()).length;
      await (await as(MASTER)).startEncounter(table.id, "V4", "herbes", "jour");
      expect(await zone()).toBe("V4");
      expect((await points())[0]).toMatchObject({ reason: "zone", payload: { from: "V3", to: "V4" } });
      expect(await points()).toHaveLength(kept + 1);
    });

    it("does not let a purchase take the balance under −5 000 PtdR, whoever buys", async () => {
      visit = await enter("V4", "Boutique");
      await setPtdr(-4700);
      const refused = "Un achat ne fait pas descendre le solde sous −5 000 PtdR.";
      await expect(buy({ "Super Ball": 1 }, 600)).rejects.toThrow(refused);
      // At the floor, not under it: then nothing more, even for a game master.
      expect((await buy({ "Baie Sitrus": 1 }, 300)).ptdr).toBe(-5000);
      await expect(buy({ "Baie Oran": 1 }, 100)).rejects.toThrow(refused);
      const led = await enter("V4", "Boutique", MASTER);
      await expect(buy({ "Baie Oran": 1 }, 100, MASTER, led.id)).rejects.toThrow(refused);
      await (await as(MASTER)).leaveShop(led.id);
      // A sale undone may: it is no purchase.
      const { operations: [sale, purchase], ptdr } = await sell({ "Baie Sitrus": 1 }, 300);
      expect(ptdr).toBe(-4700);
      await setPtdr(-4900);
      await cancel(sale.id);
      expect((await read(iris)).ptdr).toBe(-5200);
      await cancel(purchase.id);
      expect((await read(iris)).ptdr).toBe(-4900);
      expect(await lineOf(iris, "Baie Sitrus")).toBeUndefined();
      await setPtdr(5000);
    });

    it("sells apart, at the price of their ingredients, the objects made at the workshop, which leave the bag first", async () => {
      const had = (await lineOf(iris, "Potion"))?.quantity ?? 0;
      if (had) await give("Potion", -had);
      await give("Potion", 2);
      await give("Atelier Pokéball", 1);
      await give("Baie Oran", 4);
      for (let made = 1; made <= 4; made += 1) await craft("Potion");
      expect(await lineOf(iris, "Potion")).toEqual({ item: "Potion", quantity: 6, crafted: 4 });
      expect((await (await as(IRIS)).readShop(visit.id)).bag.find((line) => line.item === "Potion")).toEqual({
        item: "Potion", quantity: 6, crafted: 4, unique: false, price: 200, craftedValues: { 100: 4 }, bonus: false,
      });

      // Two lines of a basket, each at its price: no more of either than the bag holds.
      const notEnough = "Il n'y a pas assez de « Potion » dans le sac.";
      await expect(trade("sale", [{ item: "Potion", quantity: 5, crafted: true, price: 100 }], 500)).rejects.toThrow(notEnough);
      await expect(trade("sale", [{ item: "Potion", quantity: 3 }], 600)).rejects.toThrow(notEnough);
      await expect(trade("sale", [{ item: "Potion", quantity: 1, crafted: true, price: 100 }], 200)).rejects.toThrow("Les prix ont changé : rouvrez le magasin.");
      await expect(trade("sale", [{ item: "CT Charge", quantity: 1, crafted: true, price: 400 }], 400)).rejects.toThrow("« CT Charge » ne se revend pas.");
      const before = (await read(iris)).ptdr;
      const lines = [{ item: "Potion", quantity: 1 }, { item: "Potion", quantity: 2, crafted: true }];
      const sold = await trade("sale", lines.map((line) => ({ ...line, ...(line.crafted && { price: 100 }) })), 400);
      expect(sold.ptdr).toBe(before + 400);
      expect(sold.operations[0]).toMatchObject({ total: 400, lines: [{ item: "Potion", quantity: 1, price: 200 }, { item: "Potion", quantity: 2, price: 100, crafted: true }] });
      expect((await events()).at(-1)?.payload.lines).toEqual(lines);
      expect((await ledger(iris))[0].detail.lines).toEqual(lines);
      expect((await points())[0].payload.lines).toEqual(lines);
      expect(await lineOf(iris, "Potion")).toEqual({ item: "Potion", quantity: 3, crafted: 2 });
      // Undone, each comes back as it was.
      await cancel(sold.operations[0].id);
      expect(await lineOf(iris, "Potion")).toEqual({ item: "Potion", quantity: 6, crafted: 4 });

      // Used: one made at the workshop first. Given: them too, and they stay so.
      const { pokemon: [first] } = await read(iris);
      await (await as(MASTER)).setPokemonHp(table.id, first.id, 1, "Bubu");
      await (await as(IRIS)).applyItem(table.id, iris.id, "Potion", first.id, "Bubu", {});
      expect(await lineOf(iris, "Potion")).toEqual({ item: "Potion", quantity: 5, crafted: 3 });
      await (await as(IRIS)).giveItem(table.id, iris.id, "Potion", 4, noe.id);
      expect([await lineOf(iris, "Potion"), await lineOf(noe, "Potion")]).toEqual([{ item: "Potion", quantity: 1 }, { item: "Potion", quantity: 4, crafted: 3 }]);

      // A purchase is undone with those bought, not with those made.
      visit = await enter("V4", "Boutique");
      const bought = (await buy({ Potion: 1 }, 200)).operations[0];
      await give("Baie Oran", 2);
      await craft("Potion");
      await trade("sale", [{ item: "Potion", quantity: 2 }], 400);
      expect(await lineOf(iris, "Potion")).toEqual({ item: "Potion", quantity: 1, crafted: 1 });
      await expect(cancel(bought.id)).rejects.toThrow("Sans compter ceux qui ont été fabriqués, « Potion » n'est plus dans le sac en nombre suffisant : cet achat ne s'annule plus.");
      await craft("Potion");

      // A restore point keeps them: that of the sale, before it.
      const [point] = await points();
      expect(point.reason).toBe("sale");
      await give("Potion", -2);
      expect(await lineOf(iris, "Potion")).toBeUndefined();
      await (await as(MASTER)).restoreTable(point.id);
      expect(await lineOf(iris, "Potion")).toEqual({ item: "Potion", quantity: 3, crafted: 1 });
      const view = await (await as(MASTER)).viewRestorePoint(point.id);
      expect(view.before.characters.find((one) => one.id === noe.id)?.items).toContainEqual({ item: "Potion", quantity: 4, crafted: 3, craftedValues: { 100: 3 } });
    });

    it("lets nobody shop during a fight", async () => {
      visit = await enter("V4", "Boutique");
      const close = await fight(iris);
      expect((await (await as(IRIS)).readShop(visit.id))).toMatchObject({ open: true, fighting: true });
      expect((await (await as(IRIS)).tableShopping(table.id)).fighting).toEqual([iris.id]);
      const refused = "Ce personnage est en combat : les achats et les ventes attendent la fin du combat.";
      await expect(buy({ Potion: 1 }, 200)).rejects.toThrow(refused);
      await expect(sell({ Potion: 1 }, 200)).rejects.toThrow(refused);
      for (const pseudonyme of [IRIS, MASTER]) await expect(enter("V4", "Boutique", pseudonyme)).rejects.toThrow("Ce personnage est en combat : il ira au magasin après.");
      // The other characters of the table may.
      expect((await enter("V4", "Boutique", NOE, noe)).fighting).toBe(false);
      await close();
      expect((await (await as(IRIS)).tableShopping(table.id)).fighting).toEqual([]);
      visit = await enter("V4", "Boutique");
      expect(visit.fighting).toBe(false);
      expect((await buy({ Potion: 1 }, 200)).operations).toHaveLength(1);
    });

    it("sells back an object made at the workshop for what went into it, never above its own price", async () => {
      visit = await enter("V4", "Boutique");
      const make = async (item: string, option: number) => (await as(IRIS)).craftItem(table.id, iris.id, item, option);
      const valuesOf = async (item: string) => (await (await as(IRIS)).readShop(visit.id)).bag.find((line) => line.item === item)?.craftedValues;
      const empty = async (item: string) => { const had = (await lineOf(iris, item))?.quantity ?? 0; if (had) await give(item, -had); };
      for (const item of ["Super Ball", "Potion", "Super Potion", "Filet Ball", "Baie Oran", "Baie Sitrus", "Leurre Eau"]) await empty(item);
      const kept = await read(iris);
      for (const [item, many] of [["Baie Sitrus", 3], ["Baie Oran", 1], ["Potion", 1], ["Épice bonus", 1], ["Leurre Eau", 1]] as const) await give(item, many);
      await make("Super Ball", 1);
      // 800 of spice: no more than a Super Ball.
      await make("Super Ball", 3);
      expect(await valuesOf("Super Ball")).toEqual({ 300: 1, 600: 1 });
      // A Potion bought, then one made, which counts for its berry.
      await make("Super Potion", 2);
      await make("Potion", 1);
      await make("Super Potion", 2);
      expect(await valuesOf("Super Potion")).toEqual({ 400: 1, 500: 1 });
      await make("Super Ball", 2);
      expect(await valuesOf("Super Ball")).toEqual({ 300: 1, 400: 1, 600: 1 });
      expect(await valuesOf("Super Potion")).toEqual({ 500: 1 });
      await make("Filet Ball", 2);
      expect(await valuesOf("Filet Ball")).toEqual({ 300: 1 });

      const line = (price: number, quantity = 1) => ({ item: "Super Ball", quantity, crafted: true, price });
      await expect(trade("sale", [line(600, 2)], 1200)).rejects.toThrow("Il n'y a pas assez de « Super Ball » dans le sac.");
      await expect(trade("sale", [line(5000)], 5000)).rejects.toThrow("Il n'y a pas assez de « Super Ball » dans le sac.");
      const sold = await trade("sale", [line(600), line(400)], 1000);
      expect(await valuesOf("Super Ball")).toEqual({ 300: 1 });
      await cancel(sold.operations[0].id);
      expect(await valuesOf("Super Ball")).toEqual({ 300: 1, 400: 1, 600: 1 });
      // Given, the cheapest first; a restore point keeps what each is worth.
      await (await as(IRIS)).giveItem(table.id, iris.id, "Super Ball", 2, noe.id);
      expect(await valuesOf("Super Ball")).toEqual({ 600: 1 });
      const [point] = await points();
      await (await as(MASTER)).restoreTable(point.id);
      visit = await enter("V4", "Boutique");
      expect(await valuesOf("Super Ball")).toEqual({ 300: 1, 400: 1, 600: 1 });
      for (const item of ["Super Ball", "Super Potion", "Filet Ball"]) await empty(item);
      for (const { item, quantity } of kept.items ?? []) { const now = (await lineOf(iris, item))?.quantity ?? 0; if (now !== quantity) await give(item, quantity - now); }
    });

    it("sells as many Motisma of Uneon as wanted, shiny ones for five times the price, and takes them back", async () => {
      visit = await enter("V4", "Boutique");
      const goods = (await enter("V4", "Boutique")).goods.filter((one) => one.pokemonId);
      expect(goods).toEqual([
        { item: "Motisma", price: 10_000, pokemonId: "U479", level: 25, shiny: false },
        { item: "Motisma chromatique", price: 50_000, pokemonId: "U479", level: 25, shiny: true },
      ]);
      visit = await enter("V4", "Boutique");
      const moves = ["Éclair", "Reflet"];
      const basket = (plain: number, shiny: number) => [{ item: "Motisma", quantity: plain, moves }, { item: "Motisma chromatique", quantity: shiny, moves }].filter((one) => one.quantity > 0);
      const buyThem = async (plain: number, shiny = 0) => trade("purchase", basket(plain, shiny), plain * 10_000 + shiny * 50_000);
      await setPtdr(75_000);
      await expect(buyThem(1001)).rejects.toThrow("Un achat compte au plus 1 000 fois le même Pokémon.");
      await expect(buyThem(4, 1)).rejects.toThrow("Un achat ne fait pas descendre le solde sous −5 000 PtdR.");
      const team = (await read(iris)).pokemon;
      const mark = async () => {
        const found = ((await (await as(IRIS)).loadPokedex())[iris.id] ?? []).find((one) => one.pokemonId === "U479");
        return [found?.owned ?? false, found?.shiny ?? false];
      };
      expect(await mark()).toEqual([false, false]);
      const { operations: [first], ptdr } = await buyThem(3, 1);
      expect(ptdr).toBe(-5000);
      const lines = [{ item: "Motisma", quantity: 3, level: 25 }, { item: "Motisma chromatique", quantity: 1, level: 25 }];
      expect(first).toMatchObject({ kind: "purchase", total: 80_000, lines });
      expect((await events()).at(-1)?.payload).toMatchObject({ action: "purchase", total: 80_000, lines });
      const joined = (await read(iris)).pokemon.filter((one) => !team.some((before) => before.id === one.id));
      expect(joined.map((one) => one.shiny).sort()).toEqual([false, false, false, true]);
      for (const one of joined) {
        expect(one).toMatchObject({ formId: "U479", level: 25, moves, nickname: "", hp: null, starter: false, sealed: false, heldItem: null });
        expect(["m", "f"]).toContain(one.sex);
      }
      expect(joined.map((one) => one.slot).sort()).toEqual([1, 2, 3, 4].map((place) => team.length + place));
      expect(await mark()).toEqual([true, true]);
      expect(await lineOf(iris, "Motisma")).toBeUndefined();

      // Taken back with what one held; the species was not known before.
      await give("Baie Oran", 1);
      const berries = (await lineOf(iris, "Baie Oran"))!.quantity;
      await (await as(IRIS)).holdItem(table.id, joined[0].id, "Baie Oran", "Motisma");
      await cancel(first.id);
      expect((await read(iris)).pokemon.map((one) => one.id)).toEqual(team.map((one) => one.id));
      expect((await lineOf(iris, "Baie Oran"))!.quantity).toBe(berries);
      expect((await read(iris)).ptdr).toBe(75_000);
      expect(await mark()).toEqual([false, false]);

      // A shiny one more than those had before: only the star goes. One released since: the purchase is no longer undone.
      const second = (await buyThem(2)).operations[0];
      const third = (await buyThem(0, 1)).operations[0];
      await cancel(third.id);
      expect(await mark()).toEqual([true, false]);
      const again = (await read(iris)).pokemon.filter((one) => one.formId === "U479");
      expect(again).toHaveLength(2);
      await (await as(IRIS)).releasePokemon(table.id, again[0].id, "Motisma");
      await expect(cancel(second.id)).rejects.toThrow("Un Pokémon acheté n'est plus avec ce personnage : cet achat ne s'annule plus.");
      await (await as(IRIS)).releasePokemon(table.id, again[1].id, "Motisma");
      await setPtdr(5000);
    });

    it("undoes with a restore point what was bought since, and gives it back with the point of the return", async () => {
      const start = await read(iris);
      await buy({ "Hyper Ball": 3 }, 2400);
      const bought = (await points())[0];
      await buy({ "Poké Ball": 1 }, 200);
      const last = (await points())[0];
      const [ball, hyper] = (await (await as(IRIS)).readShop(visit.id)).operations;
      await (await as(IRIS)).cancelShopOperation(ball.id);
      const reasons = async () => (await (await as(MASTER)).tableShopping(table.id)).operations.slice(0, 2).map((one) => [one.id, one.cancelReason]);
      expect(await reasons()).toEqual([[ball.id, "cancel"], [hyper.id, null]]);

      // Before the second purchase: the first one stays.
      await (await as(MASTER)).restoreTable(last.id);
      expect(await reasons()).toEqual([[ball.id, "cancel"], [hyper.id, null]]);
      expect((await (await as(IRIS)).readShop(visit.id)).open).toBe(false);
      await (await as(MASTER)).setTableZone(table.id, "V1");
      // Before both, where the table was.
      await (await as(MASTER)).restoreTable(bought.id);
      expect(await zone()).toBe("V4");
      expect(await reasons()).toEqual([[ball.id, "cancel"], [hyper.id, "restore"]]);
      expect(await read(iris)).toMatchObject({ ptdr: start.ptdr, items: start.items });
      expect((await ledger(iris))[0]).toMatchObject({ reason: "restore", amount: 2400, balance: start.ptdr, detail: { pointAt: bought.createdAt }, authorName: MASTER });
      await expect((await as(MASTER)).cancelShopOperation(hyper.id)).rejects.toThrow("C'est déjà annulé.");
      // The return is undone in its turn: the purchase holds again.
      await (await as(MASTER)).restoreTable((await points())[0].id);
      expect(await zone()).toBe("V1");
      expect(await reasons()).toEqual([[ball.id, "cancel"], [hyper.id, null]]);
      expect(await bag(iris)).toMatchObject({ "Hyper Ball": 3 });
      expect((await read(iris)).ptdr).toBe(start.ptdr - 2400);
      const view = await (await as(MASTER)).viewRestorePoint(bought.id);
      expect([view.before.zone, view.now.zone]).toEqual(["V4", "V1"]);
    });

    it("forgets the purchases and the journal of a character who is deleted", async () => {
      await (await as(IRIS)).deleteCharacter(iris.id);
      expect((await (await as(MASTER)).tableShopping(table.id)).operations).toEqual([]);
      await expect((await as(MASTER)).listPtdr(iris.id, null)).rejects.toThrow("Seul son joueur, ou un meneur d'une de ses tables, lit le journal des PtdR d'un personnage.");
      // Back with a restore point, its journal opens again on the balance it had then.
      const [point] = await points();
      expect(point.reason).toBe("character_deleted");
      await (await as(MASTER)).restoreTable(point.id);
      const lines = await ledger(iris);
      expect(lines).toHaveLength(1);
      expect(lines[0]).toMatchObject({ reason: "restore", balance: (await read(iris)).ptdr });
    });
  });
}
