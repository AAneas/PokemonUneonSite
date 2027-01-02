import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hpAtLevel } from "../domain/rules/stats";
import { openTestDatabase, type TestDatabase } from "./testDatabase";

/**
 * Migration 0013: an object of the bag used with a click (demand of 27/12/2026), the badges, the Bracelet Téra, the
 * upgrades of the Capstick and the end of the game, with the role of the public key only. A game master, a player of
 * the table and another player.
 */

type Opened = { token: string; user: { id: string } };
type Pokemon = { id: string; formId: string; level: number; hp: number | null; status: string | null; moves: string[]; vitamins: Record<string, number> };
type Character = {
  id: string; pokemon: Pokemon[]; items: Array<{ item: string; quantity: number }>;
  badges: string[]; teraType: string | null; capstickUpgrades: number;
};
type Table = { id: string; inviteCode: string; discoveries: string[] };
type TableEvent = { type: string; payload: Record<string, unknown> };

let base: TestDatabase;
const call = (name: string, ...values: unknown[]) => base.call(name, ...values);
/** Bulbizarre (U1): 45 base HP. */
const BASE_HP = 45;

describe("migration 0013: the objects used from the bag", () => {
  let master: Opened;
  let player: Opened;
  let other: Opened;
  let table: Table;
  let iris: Character;
  let first: Pokemon;

  const use = (who: Opened, item: string, pokemon: string | null, choice: Record<string, string> = {}) =>
    call("use_item", who.token, table.id, iris.id, item, pokemon, "Bubu (Bulbizarre)", choice) as Promise<Character>;
  const bagOf = async () => ((await call("list_characters", player.token)) as Character[]).find((one) => one.id === iris.id)!.items;
  const pokemonOf = (character: Character) => character.pokemon.find((one) => one.id === first.id)!;
  const lastUse = async () => ((await call("list_table_events", master.token, 0, table.id)) as TableEvent[])
    .filter((event) => event.type === "item" && event.payload.action === "use").at(-1)?.payload;
  const setHp = (hp: number | null) => call("set_pokemon_hp", master.token, table.id, first.id, hp, "Bubu");
  const setStatus = (status: string | null) => base.admin("update public.character_pokemon set status = $1 where id = $2", [status, first.id]);
  const update = (who: Opened, changes: Record<string, unknown>) => call("master_update_character", who.token, table.id, iris.id, changes) as Promise<Character>;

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
    first = iris.pokemon[0];
    for (const [item, quantity] of [["Potion", 3], ["Rappel", 1], ["Baie Ceriz", 1], ["Super Bonbon", 1], ["Smartphone", 1], ["Repousse", 1],
      ["Cendres Sacrées", 1], ["CT Lance-Soleil", 1], ["Leurre Eau", 1], ["Nectar", 1], ["Protéine", 1], ["PV Plus", 1], ["Pierre Lune", 1],
      ["Bracelet Téra", 1]] as const) {
      await call("add_item", master.token, table.id, iris.id, item, quantity);
    }
  });
  afterAll(async () => {
    await base.close();
  });

  it("is for its player or a game master of the table, with an object of the bag", async () => {
    await expect(use(other, "Potion", first.id)).rejects.toThrow("Seul son joueur, ou un meneur d'une table où il joue, utilise les objets d'un personnage.");
    await expect(use(player, "Hyper Potion", first.id)).rejects.toThrow("Il n'y a pas de « Hyper Potion » dans le sac.");
    await expect(use(player, "Potion", null)).rejects.toThrow("Choisissez le Pokémon sur qui utiliser « Potion ».");
    await expect(use(player, "CT Lance-Soleil", null)).rejects.toThrow("Choisissez le Pokémon sur qui utiliser « CT Lance-Soleil ».");
    await expect(use(player, "Potion", first.id)).rejects.toThrow("Ce Pokémon a déjà tous ses PV.");
  });

  it("keeps its inner functions closed to the public key", async () => {
    for (const inner of ["tera_badges()", "badge_types('{}')"]) {
      await expect(base.query(`select public.${inner}`)).rejects.toThrow("permission denied");
    }
  });

  it("gives back the HP of a care, never above the most, and revives with a Rappel", async () => {
    const max = hpAtLevel(BASE_HP, first.level);
    await setHp(2);
    expect(pokemonOf(await use(player, "Potion", first.id)).hp).toBe(22);
    expect(await lastUse()).toMatchObject({ item: "Potion", pokemon: "Bubu (Bulbizarre)", healed: 20, characterName: "Iris" });
    // The rest up to the most: the HP are full again (null).
    const healed = await use(master, "Potion", first.id);
    expect(pokemonOf(healed).hp).toBeNull();
    expect(await lastUse()).toMatchObject({ healed: max - 22 });
    expect(healed.items).toContainEqual({ item: "Potion", quantity: 1 });

    await setHp(0);
    await expect(use(player, "Potion", first.id)).rejects.toThrow("Ce Pokémon est K.O. : il lui faut un Rappel.");
    expect(pokemonOf(await use(player, "Rappel", first.id)).hp).toBe(Math.floor(max / 2));
    await expect(use(player, "Rappel", first.id)).rejects.toThrow("Il n'y a pas de « Rappel » dans le sac.");
    await expect(use(player, "Cendres Sacrées", null)).rejects.toThrow("Aucun Pokémon de l'équipe n'est K.O.");
    await setHp(0);
    expect(pokemonOf(await use(player, "Cendres Sacrées", null)).hp).toBeNull();
    expect(await lastUse()).toMatchObject({ item: "Cendres Sacrées", revived: 1 });
  });

  it("cures the statuses its berry cures, and a Super Bonbon raises the level", async () => {
    await setStatus("Poison");
    await expect(use(player, "Baie Ceriz", first.id)).rejects.toThrow("« Baie Ceriz » ne soigne pas l'état de ce Pokémon.");
    await setStatus("Sommeil");
    expect(pokemonOf(await use(player, "Baie Ceriz", first.id)).status).toBeNull();
    expect(await lastUse()).toMatchObject({ cured: "Sommeil" });

    const level = first.level;
    expect(pokemonOf(await use(player, "Super Bonbon", first.id)).level).toBe(level + 1);
    expect(await lastUse()).toMatchObject({ item: "Super Bonbon", level: level + 1 });
  });

  it("keeps the CT, the lures and the rare objects (the Nectar too), and uses up the others", async () => {
    expect((await use(player, "Smartphone", null)).items).toContainEqual({ item: "Smartphone", quantity: 1 });
    expect(await lastUse()).toMatchObject({ item: "Smartphone", kept: true });
    expect(await lastUse()).not.toHaveProperty("pokemon");
    expect((await use(player, "Leurre Eau", null)).items).toContainEqual({ item: "Leurre Eau", quantity: 1 });
    expect((await use(player, "Nectar", first.id)).items).toContainEqual({ item: "Nectar", quantity: 1 });
    await setHp(2);
    expect((await use(player, "Potion", first.id)).items).not.toContainEqual(expect.objectContaining({ item: "Potion" }));
    // One that would do nothing there stays in the bag (0030): no first encounter waits for anyone in a town.
    await expect(use(player, "Repousse", null)).rejects.toThrow("Une Repousse ne servirait à rien");
    await call("set_table_zone", master.token, table.id, "R1");
    await use(player, "Repousse", null);
    expect((await bagOf()).map((line) => line.item)).not.toContain("Repousse");
    await call("set_table_zone", master.token, table.id, "V1");
  });

  it("teaches the move of a CT, the player choosing the one forgotten beyond four", async () => {
    const taught = await use(player, "CT Lance-Soleil", first.id);
    expect(pokemonOf(taught).moves).toContain("Lance-Soleil");
    expect(taught.items).toContainEqual({ item: "CT Lance-Soleil", quantity: 1 });
    expect(await lastUse()).toMatchObject({ item: "CT Lance-Soleil", learned: "Lance-Soleil", kept: true });
    await expect(use(player, "CT Lance-Soleil", first.id)).rejects.toThrow("Ce Pokémon connaît déjà « Lance-Soleil ».");

    await base.admin("update public.character_pokemon set moves = array['Charge', 'Rugissement', 'Fouet Lianes', 'Vampigraine'] where id = $1", [first.id]);
    await expect(use(player, "CT Lance-Soleil", first.id)).rejects.toThrow("Choisissez la capacité que ce Pokémon oublie pour apprendre « Lance-Soleil ».");
    await expect(use(player, "CT Lance-Soleil", first.id, { forget: "Lance-Flammes" })).rejects.toThrow("Choisissez la capacité");
    expect(pokemonOf(await use(player, "CT Lance-Soleil", first.id, { forget: "Rugissement" })).moves)
      .toEqual(["Charge", "Lance-Soleil", "Fouet Lianes", "Vampigraine"]);
    expect(await lastUse()).toMatchObject({ learned: "Lance-Soleil", forgot: "Rugissement" });
  });

  it("raises a statistic with a vitamin, 10 at most, and the PV Plus gives 2 HP more", async () => {
    expect(pokemonOf(await use(player, "Protéine", first.id)).vitamins).toEqual({ attack: 1 });
    expect(await lastUse()).toMatchObject({ item: "Protéine", raised: "attack" });
    expect((await bagOf()).map((line) => line.item)).not.toContain("Protéine");
    await setHp(10);
    expect(pokemonOf(await use(player, "PV Plus", first.id))).toMatchObject({ hp: 12, vitamins: { attack: 1, hp: 1 } });
    await base.admin("update public.character_pokemon set vitamins = '{\"attack\": 10}' where id = $1", [first.id]);
    await call("add_item", master.token, table.id, iris.id, "Protéine", 1);
    await expect(use(player, "Protéine", first.id)).rejects.toThrow("Ce Pokémon a déjà pris 10 « Protéine ».");
  });

  it("gives the Bracelet Téra the type of a badge, once a game master ticked the badges", async () => {
    await expect(use(player, "Bracelet Téra", null, { type: "Feu" })).rejects.toThrow("Ce type ne vient d'aucun badge de ce personnage.");
    await expect(update(player, { badges: ["Piment"] })).rejects.toThrow("Seul un meneur");
    await expect(update(master, { badges: ["Inconnu"] })).rejects.toThrow("Badge inconnu.");
    // In the order of the arenas, whatever the order ticked.
    expect((await update(master, { badges: ["Fossile", "Piment"] })).badges).toEqual(["Piment", "Fossile"]);
    const chosen = await use(player, "Bracelet Téra", null, { type: "Feu" });
    expect(chosen).toMatchObject({ teraType: "Feu" });
    expect(chosen.items).toContainEqual({ item: "Bracelet Téra", quantity: 1 });
    expect(await lastUse()).toMatchObject({ item: "Bracelet Téra", teraType: "Feu", kept: true });
    await expect(use(player, "Bracelet Téra", null, { type: "Psy" })).rejects.toThrow("Ce type ne vient d'aucun badge de ce personnage.");
    // A type that no badge gives any longer goes.
    expect(await update(master, { badges: ["Fossile"] })).toMatchObject({ badges: ["Fossile"], teraType: null });
  });

  it("notes the upgrades of the Capstick, from 0 to 4, for a game master", async () => {
    expect((await update(master, { capstickUpgrades: 2 })).capstickUpgrades).toBe(2);
    await expect(update(master, { capstickUpgrades: 5 })).rejects.toThrow("Amélioration du Capstick inconnue.");
  });

  it("lets a game master end the game of the table", async () => {
    await expect(call("set_table_discovery", player.token, table.id, "apres-jeu", true)).rejects.toThrow("Seul un meneur");
    expect(((await call("set_table_discovery", master.token, table.id, "apres-jeu", true)) as Table).discoveries).toContain("apres-jeu");
  });

  it("makes a Pokémon evolve with a stone as the Pokédex says, and the restore point before keeps the rest", async () => {
    // Nidorina (0030) evolves into Nidoqueen (0031) with a Pierre Lune.
    await base.admin("update public.character_pokemon set form_id = '0030', level = 30 where id = $1", [first.id]);
    await expect(use(player, "Pierre Lune", first.id, { to: "0034", toLabel: "Nidoking" })).rejects.toThrow("Ce Pokémon n'évolue pas ainsi avec « Pierre Lune ».");
    const evolved = await use(player, "Pierre Lune", first.id, { to: "0031", toLabel: "Nidoqueen" });
    expect(pokemonOf(evolved).formId).toBe("0031");
    expect((await bagOf()).map((line) => line.item)).not.toContain("Pierre Lune");
    expect(await lastUse()).toMatchObject({ item: "Pierre Lune", evolved: "Nidoqueen" });
    const [point] = (await call("list_restore_points", master.token, table.id)) as Array<{ id: number; reason: string }>;
    expect(point.reason).toBe("evolution");
    const restored = await call("restore_table", master.token, point.id) as Table;
    expect(restored.discoveries).toContain("apres-jeu");
    const back = ((await call("list_characters", player.token)) as Character[]).find((one) => one.id === iris.id)!;
    expect(back).toMatchObject({ badges: ["Fossile"], capstickUpgrades: 2 });
    expect(pokemonOf(back)).toMatchObject({ formId: "0030", vitamins: { attack: 10 } });
  });
});
