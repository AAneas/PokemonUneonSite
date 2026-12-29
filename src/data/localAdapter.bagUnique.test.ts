import { beforeAll, describe, expect, it } from "vitest";
import { emptySheet } from "../domain/character";
import type { Trader } from "../domain/rules/barter";
import type { Character } from "../types";
import { LocalAdapter } from "./localAdapter";

// The unique objects of a bag and the trade of the market in the browser, as bag_add and market_barter of the
// migration 0015 (src/db/barter.db.test.ts tries those, with the same story).

describe("the local adapter: the unique objects of a bag, the trade of the market", () => {
  const adapter = new LocalAdapter();
  const as = async (pseudonyme: string) => { await adapter.signOut(); return adapter.signIn(pseudonyme, ""); };
  const unique = (item: string) => `« ${item} » est unique : un sac n'en garde qu'un.`;
  let tableId: string;
  let iris: Character;
  let zoe: Character;

  /** The bag of a character, as a game master of the table sees it. */
  const bagOf = async (id: string) => {
    await as("Meneuse");
    const seen = (await adapter.listTableCharacters(tableId)).find((one) => one.id === id) as Character;
    return Object.fromEntries((seen.items ?? []).map((line) => [line.item, line.quantity]));
  };
  const add = async (item: string, quantity: number, character = iris.id) => { await as("Meneuse"); return adapter.addItem(tableId, character, item, quantity); };

  beforeAll(async () => {
    localStorage.clear();
    const master = await adapter.signUp("Meneuse", "");
    const table = await adapter.createTable(master.id, "Uneon");
    tableId = table.id;
    const create = async (pseudonyme: string, name: string, pokemonId: string) => {
      await adapter.signOut();
      const user = await adapter.signUp(pseudonyme, "");
      await adapter.joinTable(user.id, table.inviteCode);
      const draft = await adapter.createCharacter({ npc: false, tableId });
      await adapter.saveCharacter(draft.id, { ...emptySheet(tableId), name, starter: { pokemonId, nickname: "", sex: "f", shiny: false } });
      return adapter.completeCharacter(draft.id, { 5: ["Charge"] });
    };
    iris = await create("Joueur", "Iris", "U1");
    zoe = await create("Autre", "Zoé", "U4");
  });

  it("keeps one only of each rare object and of each lure in a bag, an object of no list put in their pockets too", async () => {
    await expect(add("Smartphone", 2)).rejects.toThrow(unique("Smartphone"));
    await add("Smartphone", 1);
    await expect(add("Smartphone", 1)).rejects.toThrow(unique("Smartphone"));
    await add("Leurre Eau", 1);
    await expect(add("Leurre Eau", 1)).rejects.toThrow(unique("Leurre Eau"));
    expect(await bagOf(iris.id)).toMatchObject({ Smartphone: 1, "Leurre Eau": 1 });
    // The other objects are counted as before; a unique one taken out comes back.
    await add("Potion", 2);
    expect(await add("Potion", 3)).toContainEqual({ item: "Potion", quantity: 5 });
    await add("Leurre Eau", -1);
    await add("Leurre Eau", 1);
    // An object of no list: unique once a game master of the table put it in one of these pockets.
    await add("Clé du phare", 2);
    await add("Clé du phare", -2);
    await adapter.setItemPocket(tableId, "Clé du phare", "Objets rares");
    await expect(add("Clé du phare", 2)).rejects.toThrow(unique("Clé du phare"));
    expect(await add("Clé du phare", 1)).toContainEqual({ item: "Clé du phare", quantity: 1, category: "Objets rares" });
    await expect(add("Clé du phare", 1)).rejects.toThrow(unique("Clé du phare"));

    // Given to a character that has it already: refused; nothing leaves the bag of the giver, no restore point is made.
    await add("Leurre Eau", 1, zoe.id);
    const points = (await adapter.listRestorePoints(tableId)).length;
    await as("Joueur");
    await expect(adapter.giveItem(tableId, iris.id, "Leurre Eau", 1, zoe.id)).rejects.toThrow(unique("Leurre Eau"));
    expect((await bagOf(iris.id))["Leurre Eau"]).toBe(1);
    expect(await adapter.listRestorePoints(tableId)).toHaveLength(points);
    await as("Joueur");
    await adapter.giveItem(tableId, iris.id, "Smartphone", 1, zoe.id);
    expect((await bagOf(iris.id)).Smartphone).toBeUndefined();
    expect(await bagOf(zoe.id)).toMatchObject({ Smartphone: 1, "Leurre Eau": 1 });
  });

  it("trades at the market without an encounter, by a game master of the table only, with the same offer", async () => {
    const market = (trader: string, item: string) => adapter.marketBarter(tableId, iris.id, trader as Trader, item);
    // Neither its player nor anyone else: the button is for a game master, for now.
    for (const who of ["Joueur", "Autre"]) {
      await as(who);
      await expect(market("sapereau", "Baie Oran")).rejects.toThrow("Seul un meneur d'une table où joue ce personnage fait le troc du marché.");
    }
    await as("Meneuse");
    await expect(market("roucool", "Baie Oran")).rejects.toThrow("Seuls Sapereau et Excavarenne proposent un troc.");
    await expect(market("sapereau", "Pépite")).rejects.toThrow("Ce Pokémon ne propose pas « Pépite ».");
    await expect(market("sapereau", "Épice bonus")).rejects.toThrow("Ce Pokémon ne propose pas « Épice bonus ».");
    await expect(market("sapereau", "Baie Oran")).rejects.toThrow("Il faut une Baie Nanab dans le sac pour ce troc.");
    await adapter.addItem(tableId, iris.id, "Baie Nanab", 3);
    expect(await market("sapereau", "Petit Champignon")).toContainEqual({ item: "Baie Nanab", quantity: 2 });
    // Nothing keeps what an Excavarenne of the market gave: the game master judges it.
    await market("excavarenne", "Épice bonus");
    const after = await market("excavarenne", "Épice bonus");
    expect(after.find((line) => line.item === "Baie Nanab")).toBeUndefined();
    expect(after).toEqual(expect.arrayContaining([{ item: "Petit Champignon", quantity: 1 }, { item: "Épice bonus", quantity: 2 }]));
    await expect(market("excavarenne", "Baie Sitrus")).rejects.toThrow("Il faut une Baie Nanab dans le sac pour ce troc.");
    // In the journal as the trade of an encounter, with the species of the merchant.
    const barters = (await adapter.listTableEvents(0, tableId)).filter((event) => event.type === "encounter" && event.payload.action === "barter");
    expect(barters.map((event) => [event.payload.characterName, event.payload.formId, event.payload.item, event.payload.market])).toEqual([
      ["Iris", "U659", "Petit Champignon", true], ["Iris", "U660", "Épice bonus", true], ["Iris", "U660", "Épice bonus", true],
    ]);
  });
});
