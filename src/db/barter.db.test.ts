import { afterAll, beforeAll, describe, expect, it } from "vitest";
import itemsData from "../data/items.json";
import { clockAt } from "../domain/rules/clock";
import { RARE_ITEMS } from "../domain/rules/uniqueItems";
import { openTestDatabase, type TestDatabase } from "./testDatabase";

/**
 * Migration 0015, the demands of 28/12/2026: the flag « Monde Distorsion atteint » of a table, the trade of Sapereau and
 * Excavarenne (slice 14, questionnaire 148) in an encounter and at the market, the encounters of the Plaine Conscience
 * of after the end of the game (questionnaire 138), and the unique objects of a bag (the rare objects and the lures).
 * With the role of the public key only.
 */

type Opened = { token: string; user: { id: string } };
type Character = { id: string; items: Array<{ item: string; quantity: number }> };
type Table = { id: string; inviteCode: string; discoveries?: string[] };
type Encounter = { id: string; state: string; bartered?: string[]; formId?: string; level?: number; restricted?: boolean; season?: string };
type TableEvent = { type: string; payload: Record<string, unknown> };
type RestorePoint = { id: number; reason: string };

let base: TestDatabase;
const call = (name: string, ...values: unknown[]) => base.call(name, ...values);

describe("migration 0015: the Monde Distorsion, the trade of Sapereau and Excavarenne, the encounters of after the end of the game", () => {
  let master: Opened;
  let player: Opened;
  let other: Opened;
  let table: Table;
  let iris: Character;

  const bagOf = async (character: string) => {
    const characters = (await call("list_table_characters", master.token, table.id)) as Character[];
    return Object.fromEntries(characters.find((one) => one.id === character)!.items.map((line) => [line.item, line.quantity]));
  };
  const bag = () => bagOf(iris.id);
  const add = (item: string, quantity: number, character = iris.id) => call("add_item", master.token, table.id, character, item, quantity);
  /** An encounter of the table whose Pokémon is `formId`, as a game master would meet it. */
  const meet = async (formId: string): Promise<Encounter> => {
    const met = (await call("start_encounter", master.token, table.id, "V1", "herbes", "jour")) as Encounter;
    await base.admin("update public.table_encounters set form_id = $2 where id = $1", [met.id, formId]);
    return met;
  };
  const barter = (who: Opened, encounter: Encounter, item: string) => call("barter", who.token, encounter.id, iris.id, item) as Promise<Encounter>;

  beforeAll(async () => {
    base = await openTestDatabase();
    master = (await call("sign_up", "Meneuse", "")) as Opened;
    player = (await call("sign_up", "Joueur", "")) as Opened;
    other = (await call("sign_up", "Autre", "")) as Opened;
    table = (await call("create_table", master.token, "Uneon")) as Table;
    for (const who of [player, other]) await call("join_table", who.token, table.inviteCode);
    const draft = (await call("create_character", player.token, false, table.id)) as { id: string };
    await call("save_character", player.token, draft.id, { name: "Iris", tableId: table.id, starter: { pokemonId: "U1", sex: "f" } });
    iris = (await call("complete_character", player.token, draft.id, { 5: ["Charge"] })) as Character;
  });
  afterAll(async () => {
    await base.close();
  });

  it("lets a game master tick the Monde Distorsion of the table, and nobody else", async () => {
    await expect(call("set_table_discovery", player.token, table.id, "distorsion", true)).rejects.toThrow("Seul un meneur de la table coche ses découvertes.");
    const ticked = (await call("set_table_discovery", master.token, table.id, "distorsion", true)) as Table;
    expect(ticked.discoveries).toEqual(["distorsion"]);
    await expect(call("set_table_discovery", master.token, table.id, "monde", true)).rejects.toThrow("Découverte inconnue.");
    const unticked = (await call("set_table_discovery", master.token, table.id, "distorsion", false)) as Table;
    expect(unticked.discoveries).toEqual([]);
  });

  it("trades a Baie Nanab against an object of the offer, its unique objects once by the same Excavarenne", async () => {
    await call("add_item", master.token, table.id, iris.id, "Baie Nanab", 3);
    const wild = await meet("U1");
    await expect(barter(player, wild, "Baie Oran")).rejects.toThrow("Seuls Sapereau et Excavarenne proposent un troc.");

    const digger = await meet("U660");
    await expect(barter(other, digger, "Baie Oran")).rejects.toThrow("Seul son joueur, ou un meneur de la table, fait le troc d'un personnage.");
    await expect(barter(player, digger, "Pépite")).rejects.toThrow("Ce Pokémon ne propose pas « Pépite ».");
    let after = await barter(player, digger, "Baie Prine");
    expect(after.bartered).toEqual(["Baie Prine"]);
    expect(await bag()).toMatchObject({ "Baie Nanab": 2, "Baie Prine": 1 });
    await expect(barter(player, digger, "Baie Prine")).rejects.toThrow("Ce Pokémon a déjà donné son « Baie Prine ».");
    // As many Baies Oran as the bag has Baies Nanab; a game master trades for the character too.
    await barter(player, digger, "Baie Oran");
    after = await barter(master, digger, "Baie Oran");
    expect(after.bartered).toEqual(["Baie Prine", "Baie Oran", "Baie Oran"]);
    expect(await bag()).toMatchObject({ "Baie Oran": 2 });
    expect((await bag())["Baie Nanab"]).toBeUndefined();
    await expect(barter(player, digger, "Baie Oran")).rejects.toThrow("Il faut une Baie Nanab dans le sac pour ce troc.");
    const lines = ((await call("list_table_events", master.token, 0, table.id)) as TableEvent[])
      .filter((event) => event.type === "encounter" && event.payload.action === "barter");
    expect(lines.map((event) => [event.payload.characterName, event.payload.item])).toEqual([["Iris", "Baie Prine"], ["Iris", "Baie Oran"], ["Iris", "Baie Oran"]]);

    // Another Excavarenne has all its stock; Sapereau never offers its unique objects.
    await call("add_item", master.token, table.id, iris.id, "Baie Nanab", 2);
    const another = await meet("U660");
    expect((await barter(player, another, "Baie Prine")).bartered).toEqual(["Baie Prine"]);
    const rabbit = await meet("U659");
    await expect(barter(player, rabbit, "Épice bonus")).rejects.toThrow("Ce Pokémon ne propose pas « Épice bonus ».");
    expect((await barter(player, rabbit, "Petit Champignon")).bartered).toEqual(["Petit Champignon"]);
    // Once the encounter is over, no more trade.
    await call("encounter_action", master.token, rabbit.id, "flee");
    await expect(barter(player, rabbit, "Baie Oran")).rejects.toThrow("Cette rencontre est terminée.");
  });

  it("trades at the market without an encounter, by a game master of the table only, with the same offer", async () => {
    const market = (who: Opened, trader: string, item: string) => call("market_barter", who.token, table.id, iris.id, trader, item);
    const barters = async () => ((await call("list_table_events", master.token, 0, table.id)) as TableEvent[])
      .filter((event) => event.type === "encounter" && event.payload.action === "barter" && event.payload.market === true);
    const nanabs = (await bag())["Baie Nanab"] ?? 0;
    if (nanabs > 0) await add("Baie Nanab", -nanabs);
    // Neither its player nor anyone else: the button is for a game master, for now.
    await expect(market(player, "sapereau", "Baie Oran")).rejects.toThrow("Seul un meneur d'une table où joue ce personnage fait le troc du marché.");
    await expect(market(other, "sapereau", "Baie Oran")).rejects.toThrow("Seul un meneur d'une table où joue ce personnage fait le troc du marché.");
    await expect(market(master, "roucool", "Baie Oran")).rejects.toThrow("Seuls Sapereau et Excavarenne proposent un troc.");
    await expect(market(master, "sapereau", "Pépite")).rejects.toThrow("Ce Pokémon ne propose pas « Pépite ».");
    await expect(market(master, "sapereau", "Épice bonus")).rejects.toThrow("Ce Pokémon ne propose pas « Épice bonus ».");
    await expect(market(master, "sapereau", "Baie Oran")).rejects.toThrow("Il faut une Baie Nanab dans le sac pour ce troc.");
    await add("Baie Nanab", 3);
    const before = await bag();
    expect(await market(master, "sapereau", "Petit Champignon")).toContainEqual({ item: "Baie Nanab", quantity: 2 });
    // Nothing keeps what an Excavarenne of the market gave: the game master judges it.
    await market(master, "excavarenne", "Épice bonus");
    const after = (await market(master, "excavarenne", "Épice bonus")) as Array<{ item: string; quantity: number }>;
    expect(after.find((line) => line.item === "Baie Nanab")).toBeUndefined();
    expect(await bag()).toMatchObject({ "Petit Champignon": (before["Petit Champignon"] ?? 0) + 1, "Épice bonus": (before["Épice bonus"] ?? 0) + 2 });
    await expect(market(master, "excavarenne", "Baie Sitrus")).rejects.toThrow("Il faut une Baie Nanab dans le sac pour ce troc.");
    // In the journal as the trade of an encounter, with the species of the merchant.
    expect((await barters()).map((event) => [event.payload.characterName, event.payload.formId, event.payload.item])).toEqual([
      ["Iris", "U659", "Petit Champignon"], ["Iris", "U660", "Épice bonus"], ["Iris", "U660", "Épice bonus"],
    ]);
  });

  it("keeps one only of each rare object and of each lure in a bag, an object of no list put in their pockets too", async () => {
    const unique = async (item: string) => ((await base.admin("select public.item_is_unique($1, $2) as unique", [iris.id, item])) as Array<{ unique: boolean }>)[0].unique;
    // The same objects as the site: those of the pockets « Objets rares » and « Leurres » of the list, and no other.
    const listed = itemsData.items as Array<{ name: string; category: string }>;
    expect(listed.filter((item) => item.category === "Objets rares").map((item) => item.name)).toEqual([...RARE_ITEMS]);
    for (const item of listed) expect([item.name, await unique(item.name)]).toEqual([item.name, ["Objets rares", "Leurres"].includes(item.category)]);
    expect(await unique("CT Lance-Flammes")).toBe(false);
    expect(await unique("smartphone")).toBe(true);
    expect(await unique("Leurres en vrac")).toBe(false);
    // The function is not for the public key.
    await expect(base.query("select public.item_is_unique($1, $2)", [iris.id, "Smartphone"])).rejects.toThrow("permission denied");

    await expect(add("Smartphone", 2)).rejects.toThrow("« Smartphone » est unique : un sac n'en garde qu'un.");
    await add("Smartphone", 1);
    await expect(add("Smartphone", 1)).rejects.toThrow("« Smartphone » est unique : un sac n'en garde qu'un.");
    await add("Leurre Eau", 1);
    await expect(add("Leurre Eau", 1)).rejects.toThrow("« Leurre Eau » est unique : un sac n'en garde qu'un.");
    expect(await bag()).toMatchObject({ Smartphone: 1, "Leurre Eau": 1 });
    // Taken out, it comes back.
    await add("Leurre Eau", -1);
    await add("Leurre Eau", 1);
    // An object of no list: unique once a game master of the table put it in one of these pockets.
    await add("Clé du phare", 2);
    await add("Clé du phare", -2);
    await call("set_item_pocket", master.token, table.id, "Clé du phare", "Objets rares");
    await expect(add("Clé du phare", 2)).rejects.toThrow("« Clé du phare » est unique : un sac n'en garde qu'un.");
    await add("Clé du phare", 1);
    await expect(add("Clé du phare", 1)).rejects.toThrow("« Clé du phare » est unique : un sac n'en garde qu'un.");

    // Given to a character that has it already: refused, and nothing leaves the bag of the giver.
    const draft = (await call("create_character", other.token, false, table.id)) as { id: string };
    await call("save_character", other.token, draft.id, { name: "Zoé", tableId: table.id, starter: { pokemonId: "U4", sex: "m" } });
    const zoe = (await call("complete_character", other.token, draft.id, { 5: ["Charge"] })) as Character;
    await add("Leurre Eau", 1, zoe.id);
    const points = async () => ((await call("list_restore_points", master.token, table.id)) as RestorePoint[]).length;
    const before = await points();
    await expect(call("give_item", player.token, table.id, iris.id, "Leurre Eau", 1, zoe.id)).rejects.toThrow("« Leurre Eau » est unique : un sac n'en garde qu'un.");
    expect((await bag())["Leurre Eau"]).toBe(1);
    expect(await points()).toBe(before);
    await call("give_item", player.token, table.id, iris.id, "Smartphone", 1, zoe.id);
    expect((await bag()).Smartphone).toBeUndefined();
    expect(await bagOf(zoe.id)).toMatchObject({ Smartphone: 1, "Leurre Eau": 1 });

    // The bags of before the migration: applied again, it leaves one of each; a restore point of before gives one back.
    await base.admin("update public.character_items set quantity = 3 where character_id = $1 and item in ('Leurre Eau', 'Clé du phare')", [iris.id]);
    await add("Potion", 2);
    await call("give_item", player.token, table.id, iris.id, "Potion", 1, zoe.id);
    const point = ((await call("list_restore_points", master.token, table.id)) as RestorePoint[]).filter((one) => one.reason === "gift")[0];
    expect(await bag()).toMatchObject({ "Leurre Eau": 3, "Clé du phare": 3, Potion: 1 });
    // Its key of the encounters has no scenario (migration 0017): two blocks of the Cité Les Viseurs would share one.
    await base.admin("delete from public.encounter_slots");
    await base.reapply("0015_distorsion_et_troc.sql");
    // It wrote again the encounters and the kinds of events, which follow the hour of the table since.
    await base.reapply("0026_horloge.sql");
    expect(await bag()).toMatchObject({ "Leurre Eau": 1, "Clé du phare": 1, Potion: 1 });
    await call("restore_table", master.token, point.id);
    expect(await bag()).toMatchObject({ "Leurre Eau": 1, "Clé du phare": 1, Potion: 2 });
  });

  it("draws the visible Pokémon of the Plaine Conscience of after the end of the game once the table has the flag « Partie terminée »", async () => {
    const block = "zone = 'R1' and place = 'visible' and period = 'jour'";
    const blocks = (await base.admin(`select distinct phase, season from public.encounter_slots where ${block} order by 1, 2`)) as Array<{ phase: string; season: string }>;
    expect(blocks.map((one) => `${one.phase} ${one.season}`)).toEqual(["apres automne-hiver", "apres printemps-ete", "avant automne-hiver", "avant printemps-ete"]);
    expect(await base.admin(`select form_id from public.encounter_slots where ${block} and phase = 'apres' and restricted group by form_id order by 1`))
      .toEqual([{ form_id: "U250" }, { form_id: "U380" }, { form_id: "U381" }]);
    // Each Pokémon met has its base HP in the database (its HP when met).
    expect(await base.admin("select distinct form_id from public.encounter_slots where public.form_base_hp(form_id) is null")).toEqual([]);
    // In this test database only: Ho-Oh alone after the end of the game, Latias alone before, on every face of the die.
    for (const [phase, kept] of [["apres", "U250"], ["avant", "U380"]]) {
      await base.admin(`delete from public.encounter_slots where ${block} and phase = $1 and form_id <> $2`, [phase, kept]);
      await base.admin(`update public.encounter_slots set roll_min = 1 where ${block} and phase = $1`, [phase]);
    }
    const draw = () => call("start_encounter", master.token, table.id, "R1", "visible", "jour", null) as Promise<Encounter>;
    expect((await draw()).formId).toBe("U380");
    await call("set_table_discovery", master.token, table.id, "apres-jeu", true);
    expect(await draw()).toMatchObject({ formId: "U250", level: 80, restricted: true });
    // The night does not depend on it.
    await call("set_table_clock", master.token, table.id, clockAt(1, 22));
    expect((await draw()).formId).not.toBe("U250");
    await call("set_table_clock", master.token, table.id, clockAt(2, 8));
    await call("set_table_discovery", master.token, table.id, "apres-jeu", false);
    expect((await draw()).formId).toBe("U380");
    // A zone without encounters yet.
    await expect(call("start_encounter", master.token, table.id, "R4", "herbes", "jour")).rejects.toThrow("Aucun Pokémon ne se rencontre ici à ce moment.");
  });
});
