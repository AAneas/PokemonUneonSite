import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { WORKSHOP_RECIPES } from "../data/workshop";
import { openTestDatabase, type TestDatabase } from "./testDatabase";

/**
 * Migration 0013, the demands of 27/12/2026 in the evening: the Atelier Pokéball makes objects of their ingredients,
 * the Cartouche changes the form of Motisma and the Clé USB that of Genesect, a Scalpion that evolves by its level
 * becomes brave or coward at random, the badge Draconique gives the type Dragon. With the role of the public key only.
 */

type Opened = { token: string; user: { id: string } };
type Pokemon = { id: string; formId: string; moves: string[]; mainType?: string | null };
type Character = { id: string; pokemon: Pokemon[]; items: Array<{ item: string; quantity: number }> };
type Table = { id: string; inviteCode: string };
type TableEvent = { type: string; payload: Record<string, unknown> };

let base: TestDatabase;
const call = (name: string, ...values: unknown[]) => base.call(name, ...values);

describe("migration 0013: the workshop, the objects of the forms, the Scalpion", () => {
  let master: Opened;
  let player: Opened;
  let other: Opened;
  let table: Table;
  let iris: Character;

  const add = (item: string, quantity: number) => call("add_item", master.token, table.id, iris.id, item, quantity);
  const craft = (who: Opened, result: string, option: number) => call("craft_item", who.token, table.id, iris.id, result, option) as Promise<Character>;
  const bag = (character: Character) => Object.fromEntries(character.items.map((line) => [line.item, line.quantity]));
  const events = async (action: string) => ((await call("list_table_events", master.token, 0, table.id)) as TableEvent[])
    .filter((event) => event.type === "item" && event.payload.action === action);
  /** A Pokémon put straight in the PC of Iris (slot null), or in its team. */
  const give = async (formId: string, level: number, slot: number | null = null): Promise<string> => {
    const [row] = await base.admin(
      "insert into public.character_pokemon (character_id, form_id, sex, level, moves, slot) values ($1, $2, 'm', $3, array['Charge'], $4) returning id",
      [iris.id, formId, level, slot]);
    return row.id as string;
  };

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

  it("knows the recipes of src/data/recipes.json, and keeps them closed to the public key", async () => {
    const rows = await base.admin("select result, option, item, quantity from public.workshop_recipes() order by result, option, item");
    const expected = WORKSHOP_RECIPES.flatMap((recipe) => recipe.options.flatMap((option, index) =>
      option.map((ingredient) => ({ result: recipe.result, option: index + 1, item: ingredient.item, quantity: ingredient.quantity }))));
    const key = (row: Record<string, unknown>) => `${String(row.result)}|${String(row.option)}|${String(row.item)}`;
    expect(rows.map(key).sort()).toEqual(expected.map(key).sort());
    await expect(base.query("select * from public.workshop_recipes()")).rejects.toThrow("permission denied");
  });

  it("makes an object of its ingredients, with the Atelier Pokéball of the bag, for its player or a game master", async () => {
    await add("Baie Oran", 3);
    // A lure is unique (migration 0015): a bag has one of each at most.
    await add("Leurre Eau", 1);
    await expect(craft(player, "Potion", 1)).rejects.toThrow("Il faut l'Atelier Pokéball dans le sac, ou être au Regroupement Chantier, pour fabriquer des objets.");
    await add("Atelier Pokéball", 1);
    await expect(craft(other, "Potion", 1)).rejects.toThrow("Seul son joueur, ou un meneur d'une table où il joue, fabrique des objets pour un personnage.");
    await expect(craft(player, "Potion", 9)).rejects.toThrow("Recette inconnue.");
    await expect(craft(player, "Pépite", 1)).rejects.toThrow("Recette inconnue.");
    await expect(craft(player, "Hyper Potion", 1)).rejects.toThrow("Il manque « Super Potion » dans le sac.");

    let made = await craft(player, "Potion", 1);
    expect(bag(made)).toMatchObject({ Potion: 1, "Baie Oran": 2, "Atelier Pokéball": 1 });
    // « Leurre »: any lure of the bag.
    made = await craft(master, "Filet Ball", 2);
    expect(bag(made)).toMatchObject({ "Filet Ball": 1 });
    expect(bag(made)["Leurre Eau"]).toBeUndefined();
    // Several ingredients at once.
    await add("Baie Sitrus", 1);
    made = await craft(player, "Super Potion", 2);
    expect(bag(made)).toMatchObject({ "Super Potion": 1, "Baie Oran": 2 });
    expect(bag(made).Potion).toBeUndefined();
    const [last] = (await events("craft")).slice(-1);
    expect(last.payload).toMatchObject({ item: "Super Potion", quantity: 1, characterName: "Iris",
      ingredients: [{ item: "Potion", quantity: 1 }, { item: "Baie Sitrus", quantity: 1 }] });
  });

  it("changes the form of Motisma with the Cartouche, of Genesect with the Clé USB, each form keeping its moves", async () => {
    const motisma = await give("U479", 20, 2);
    const genesect = await give("U649", 50, 3);
    const robot = await give("U773R", 50, 4);
    await add("Cartouche de jeu vidéo", 1);
    await add("Clé USB", 1);
    const use = (item: string, pokemon: string | null, choice: Record<string, string> = {}) =>
      call("use_item", player.token, table.id, iris.id, item, pokemon, "Moto", choice) as Promise<Character>;
    await expect(use("Cartouche de jeu vidéo", null)).rejects.toThrow("Choisissez le Pokémon sur qui utiliser « Cartouche de jeu vidéo ».");
    await expect(use("Cartouche de jeu vidéo", genesect, { form: "U479F" })).rejects.toThrow("« Cartouche de jeu vidéo » ne sert pas à ce Pokémon.");
    await expect(use("Cartouche de jeu vidéo", motisma, { form: "U649E" })).rejects.toThrow("Ce Pokémon ne prend pas cette forme.");

    let changed = await use("Cartouche de jeu vidéo", motisma, { form: "U479F", formLabel: "Motisma Course" });
    expect(changed.pokemon.find((one) => one.id === motisma)?.formId).toBe("U479F");
    expect(bag(changed)["Cartouche de jeu vidéo"]).toBe(1);
    const [last] = (await events("use")).slice(-1);
    expect(last.payload).toMatchObject({ item: "Cartouche de jeu vidéo", form: "Motisma Course", kept: true });

    changed = await use("Clé USB", genesect, { form: "U649E", formLabel: "Genesect module Eau" });
    expect(changed.pokemon.find((one) => one.id === genesect)?.formId).toBe("U649E");
    await expect(use("Clé USB", genesect, { form: "U479" })).rejects.toThrow("Ce Pokémon ne prend pas cette forme.");
    // Silvallié robot has no other form: its first type changes instead (migration 0014), any but Acier, Divin and
    // Téracristal; back to Psy, that of the Pokédex, nothing is kept.
    await expect(use("Clé USB", robot)).rejects.toThrow("Choisissez le type principal que prend Silvallié robot");
    for (const type of ["Acier", "Divin", "Téracristal", "Inconnu"]) await expect(use("Clé USB", robot, { type })).rejects.toThrow("Choisissez le type principal");
    changed = await use("Clé USB", robot, { type: "Feu" });
    expect(changed.pokemon.find((one) => one.id === robot)).toMatchObject({ formId: "U773R", mainType: "Feu" });
    expect((await events("use")).slice(-1)[0].payload).toMatchObject({ item: "Clé USB", mainType: "Feu", kept: true });
    changed = await use("Clé USB", robot, { type: "Psy" });
    expect(changed.pokemon.find((one) => one.id === robot)?.mainType).toBeNull();
    await expect(base.admin("update public.character_pokemon set main_type = 'Acier' where id = $1", [robot])).rejects.toThrow();
  });

  it("makes a Scalpion or a Scalproie that evolves by its level brave or coward, one chance in two", async () => {
    const formOf = async (id: string) => (await base.admin("select form_id from public.character_pokemon where id = $1", [id]))[0].form_id;
    const reached = new Set<string>();
    for (let index = 0; index < 24; index += 1) {
      const scalpion = await give(index % 2 ? "U624B" : "U624L", 30);
      // The site asks for the evolution of its own line; the base draws.
      const evolved = (await call("evolve_pokemon", player.token, table.id, scalpion, index % 2 ? "U625B" : "U625L", "Scalpion",
        index % 2 ? "Scalproie brave" : "Scalproie lâche")) as Pokemon;
      expect(evolved.formId).toMatch(/^U625[BL]$/);
      expect(await formOf(scalpion)).toBe(evolved.formId);
      reached.add(evolved.formId);
    }
    expect([...reached].sort()).toEqual(["U625B", "U625L"]);
    // The journal names the form drawn.
    const said = ((await call("list_table_events", master.token, 0, table.id)) as TableEvent[])
      .filter((event) => event.type === "evolution").map((event) => event.payload.to);
    expect(new Set(said)).toEqual(new Set(["Scalproie brave", "Scalproie lâche"]));
    // Before its level, still not.
    const young = await give("U624B", 12);
    await expect(call("evolve_pokemon", player.token, table.id, young, "U625B", "Scalpion", "Scalproie brave"))
      .rejects.toThrow("Ce Pokémon ne peut pas évoluer ainsi : seulement dans sa lignée, une fois le niveau atteint.");
  });

  it("gives the type Dragon with the badge Draconique", async () => {
    const [row] = await base.admin("select public.badge_types(array['Draconique']) as types");
    expect(row.types).toEqual(["Dragon"]);
  });
});
