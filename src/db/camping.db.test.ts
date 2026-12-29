import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openTestDatabase, type TestDatabase } from "./testDatabase";

/**
 * Migration 0015: camping and cooking (slice 9, questionnaire 123). The player proposes the meal cooked with the Tente,
 * a game master validates or refuses it. With the role of the public key only.
 */

type Opened = { token: string; user: { id: string } };
type Pokemon = { id: string; hp: number | null; status: string | null; slot: number | null };
type Character = {
  id: string; items: Array<{ item: string; quantity: number }>; pokemon: Pokemon[];
  campRequest: Record<string, unknown> | null; spice: Record<string, unknown> | null;
};
type Table = { id: string; inviteCode: string };
type TableEvent = { type: string; payload: Record<string, unknown> };

let base: TestDatabase;
const call = (name: string, ...values: unknown[]) => base.call(name, ...values);

describe("migration 0015: the meal of the camping, proposed by the player and validated by a game master", () => {
  let master: Opened;
  let player: Opened;
  let other: Opened;
  let table: Table;
  let iris: Character;

  const seen = async () => ((await call("list_table_characters", master.token, table.id)) as Character[]).find((one) => one.id === iris.id)!;
  const bag = async () => Object.fromEntries((await seen()).items.map((line) => [line.item, line.quantity]));
  const propose = (who: Opened, food: string, effects: string[], score: number) =>
    call("propose_camp", who.token, table.id, iris.id, food, effects, score) as Promise<Character>;
  const answer = (who: Opened, accept: boolean) => call("answer_camp", who.token, table.id, iris.id, accept) as Promise<Character>;
  const add = (item: string, quantity: number) => call("add_item", master.token, table.id, iris.id, item, quantity);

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
    // Bulbizarre at level 50: 129 HP max (base 45); 10 left, poisoned.
    await base.admin("update public.character_pokemon set level = 50, hp = 10, status = 'Poison' where character_id = $1", [iris.id]);
  });
  afterAll(async () => {
    await base.close();
  });

  it("asks for the Tente, a food of the bag, known effects with an Épice bonus each and a score from 0 to 100; its player or a game master", async () => {
    await expect(propose(player, "Baie Oran", [], 80)).rejects.toThrow("Il faut une Tente dans le sac pour camper.");
    await add("Tente", 1);
    await expect(propose(player, "Potion", [], 80)).rejects.toThrow("Le repas se fait d'une baie, d'un champignon, de miel ou de lait.");
    await expect(propose(player, "Baie Oran", [], 80)).rejects.toThrow("Il n'y a pas de « Baie Oran » dans le sac.");
    await add("Baie Oran", 2);
    await expect(propose(other, "Baie Oran", [], 80)).rejects.toThrow("Seul son joueur, ou un meneur de la table, fait camper un personnage.");
    // An effect is one of the six boxes of the pot (« Tout » is none), once.
    await expect(propose(player, "Baie Oran", ["Précision"], 80)).rejects.toThrow("Effet d'épice inconnu.");
    await expect(propose(player, "Baie Oran", ["Tout"], 80)).rejects.toThrow("Effet d'épice inconnu.");
    await expect(propose(player, "Baie Oran", ["Attaque", "Attaque"], 80)).rejects.toThrow("Effet d'épice inconnu.");
    await expect(propose(player, "Baie Oran", [], 101)).rejects.toThrow("Le score du repas va de 0 à 100.");
    await expect(propose(player, "Baie Oran", ["Attaque"], 80)).rejects.toThrow("Il faut une Épice bonus dans le sac pour chaque effet de l'épice.");
  });

  it("waits for a game master, who refuses or validates: the food leaves the bag, the team regains HP; without Épice bonus, no spice", async () => {
    const proposed = await propose(player, "Baie Oran", [], 80);
    expect(proposed.campRequest).toMatchObject({ food: "Baie Oran", effects: [], score: 80 });
    expect(await bag()).toMatchObject({ "Baie Oran": 2, Tente: 1 });
    await expect(answer(player, true)).rejects.toThrow("Seul un meneur d'une table où joue le personnage valide son camping.");

    const refused = await answer(master, false);
    expect(refused.campRequest).toBeNull();
    expect(refused.spice).toBeNull();
    await expect(answer(master, true)).rejects.toThrow("Aucun repas n'attend de réponse.");

    await propose(player, "Baie Oran", [], 80);
    const fed = await answer(master, true);
    expect(fed.campRequest).toBeNull();
    expect(fed.spice).toBeNull();
    expect(await bag()).toMatchObject({ "Baie Oran": 1, Tente: 1 });
    // 10 + ⌊129 × 80 / 200⌋ = 61, plus 11 to 15 for the Baie Oran; the poison stays (the Baie Oran does not cure it).
    const starter = fed.pokemon.find((one) => one.slot !== null)!;
    expect(starter.hp).toBeGreaterThanOrEqual(72);
    expect(starter.hp).toBeLessThanOrEqual(76);
    expect(starter.status).toBe("Poison");
  });

  it("takes an Épice bonus of the bag for each effect of the spice, cures with the berries that cure, and never raises a Pokémon K.O.", async () => {
    await add("Épice bonus", 3);
    await add("Baie Prine", 1);
    // The effects are kept in the order of the boxes of the pot.
    const proposed = await propose(master, "Baie Prine", ["Vitesse", "Attaque"], 30);
    expect(proposed.campRequest).toMatchObject({ food: "Baie Prine", effects: ["Attaque", "Vitesse"], score: 30 });
    // The spices left the bag in the meantime: nothing is validated, the meal still waits.
    await add("Épice bonus", -2);
    await expect(answer(master, true)).rejects.toThrow("Il n'y a plus assez d'Épices bonus dans le sac.");
    expect(await bag()).toMatchObject({ "Épice bonus": 1, "Baie Prine": 1 });
    await add("Épice bonus", 1);
    const fed = await answer(master, true);
    expect(fed.spice).toMatchObject({ effect: "Attaque, Vitesse", effects: ["Attaque", "Vitesse"], bonus: 10, food: "Baie Prine", score: 30 });
    expect((await bag())["Épice bonus"]).toBeUndefined();
    expect((await bag())["Baie Prine"]).toBeUndefined();
    const starter = fed.pokemon.find((one) => one.slot !== null)!;
    expect(starter.status).toBeNull();

    // The six boxes: « Tout ».
    await base.admin("update public.character_pokemon set hp = 0 where character_id = $1", [iris.id]);
    await add("Épice bonus", 6);
    await propose(player, "Baie Oran", ["Vitesse", "Défense Spé.", "Attaque Spé.", "Défense", "Attaque", "XP"], 100);
    const knockedOut = await answer(master, true);
    expect(knockedOut.pokemon.find((one) => one.slot !== null)!.hp).toBe(0);
    expect(knockedOut.spice).toMatchObject({ effect: "Tout", effects: ["XP", "Attaque", "Défense", "Attaque Spé.", "Défense Spé.", "Vitesse"], bonus: 30 });
    expect((await bag())["Épice bonus"]).toBeUndefined();

    // A meal without Épice bonus: the spice of the camping before ends.
    await add("Baie Oran", 1);
    await propose(player, "Baie Oran", [], 50);
    expect((await answer(master, true)).spice).toBeNull();

    const lines = ((await call("list_table_events", master.token, 0, table.id)) as TableEvent[]).filter((event) => event.type === "camp");
    expect(lines.map((event) => event.payload.action))
      .toEqual(["propose", "refuse", "propose", "accept", "propose", "accept", "propose", "accept", "propose", "accept"]);
    expect(lines[3].payload).toMatchObject({ characterName: "Iris", food: "Baie Oran", effects: [], effect: "", bonus: null, score: 80, healed: 1 });
    expect(lines[4].payload).toMatchObject({ food: "Baie Prine", effects: ["Attaque", "Vitesse"], effect: "Attaque, Vitesse", score: 30 });
    expect(lines[5].payload).toMatchObject({ effects: ["Attaque", "Vitesse"], effect: "Attaque, Vitesse", bonus: 10 });
    expect(lines[7].payload).toMatchObject({ effect: "Tout", bonus: 30, healed: 0 });
  });
});
