import { beforeAll, describe, expect, it } from "vitest";
import { emptySheet } from "../domain/character";
import type { Character, OwnedPokemon } from "../types";
import { CHARACTERS_KEY, LocalAdapter } from "./localAdapter";

// The meal of the camping in the browser, as propose_camp and answer_camp of the migration 0015 (src/db/camping.db.test.ts
// tries those, with the same story).

describe("the camping of the local adapter: proposed by the player, validated by a game master", () => {
  const adapter = new LocalAdapter();
  const as = async (pseudonyme: string) => { await adapter.signOut(); return adapter.signIn(pseudonyme, ""); };
  let tableId: string;
  let iris: Character;

  /** Changes the Pokémon of Iris by hand, as the tests of the database change a table. */
  const patchTeam = (change: Partial<OwnedPokemon>) => {
    const rows = JSON.parse(localStorage.getItem(CHARACTERS_KEY) ?? "[]") as Array<{ id: string; pokemon: OwnedPokemon[] }>;
    for (const pokemon of rows.find((row) => row.id === iris.id)!.pokemon) Object.assign(pokemon, change);
    localStorage.setItem(CHARACTERS_KEY, JSON.stringify(rows));
  };
  const seen = async () => (await adapter.listTableCharacters(tableId)).find((one) => one.id === iris.id) as Character;
  const bag = async () => Object.fromEntries(((await seen()).items ?? []).map((line) => [line.item, line.quantity]));
  const propose = (food: string, effects: string[], score: number) => adapter.proposeCamp(tableId, iris.id, { food, effects, score });
  const add = async (item: string, quantity: number) => { await as("Meneuse"); await adapter.addItem(tableId, iris.id, item, quantity); };

  beforeAll(async () => {
    localStorage.clear();
    const master = await adapter.signUp("Meneuse", "");
    const table = await adapter.createTable(master.id, "Uneon");
    tableId = table.id;
    for (const name of ["Joueur", "Autre"]) {
      await adapter.signOut();
      const user = await adapter.signUp(name, "");
      await adapter.joinTable(user.id, table.inviteCode);
    }
    await as("Joueur");
    const draft = await adapter.createCharacter({ npc: false, tableId });
    await adapter.saveCharacter(draft.id, { ...emptySheet(tableId), name: "Iris", starter: { pokemonId: "U1", nickname: "", sex: "f", shiny: false } });
    iris = await adapter.completeCharacter(draft.id, { 5: ["Charge"] });
    // Bulbizarre at level 50: 129 HP max (base 45); 10 left, poisoned.
    patchTeam({ level: 50, hp: 10, status: "Poison" });
  });

  it("asks for the Tente, a food of the bag, known effects with an Épice bonus each and a score from 0 to 100; its player or a game master", async () => {
    await as("Joueur");
    await expect(propose("Baie Oran", [], 80)).rejects.toThrow("Il faut une Tente dans le sac pour camper.");
    await add("Tente", 1);
    await as("Joueur");
    await expect(propose("Potion", [], 80)).rejects.toThrow("Le repas se fait d'une baie, d'un champignon, de miel ou de lait.");
    await expect(propose("Baie Oran", [], 80)).rejects.toThrow("Il n'y a pas de « Baie Oran » dans le sac.");
    await add("Baie Oran", 2);
    await as("Autre");
    await expect(propose("Baie Oran", [], 80)).rejects.toThrow("Seul son joueur, ou un meneur de la table, fait camper un personnage.");
    await as("Joueur");
    // An effect is one of the six boxes of the pot (« Tout » is none), once.
    await expect(propose("Baie Oran", ["Précision"], 80)).rejects.toThrow("Effet d'épice inconnu.");
    await expect(propose("Baie Oran", ["Tout"], 80)).rejects.toThrow("Effet d'épice inconnu.");
    await expect(propose("Baie Oran", ["Attaque", "Attaque"], 80)).rejects.toThrow("Effet d'épice inconnu.");
    await expect(propose("Baie Oran", [], 101)).rejects.toThrow("Le score du repas va de 0 à 100.");
    await expect(propose("Baie Oran", ["Attaque"], 80)).rejects.toThrow("Il faut une Épice bonus dans le sac pour chaque effet de l'épice.");
  });

  it("waits for a game master, who refuses or validates: the food leaves the bag, the team regains HP; without Épice bonus, no spice", async () => {
    await as("Joueur");
    expect((await propose("Baie Oran", [], 80)).campRequest).toMatchObject({ food: "Baie Oran", effects: [], score: 80 });
    expect(await bag()).toMatchObject({ "Baie Oran": 2, Tente: 1 });
    await expect(adapter.answerCamp(tableId, iris.id, true)).rejects.toThrow("Seul un meneur d'une table où joue le personnage valide son camping.");

    await as("Meneuse");
    const refused = await adapter.answerCamp(tableId, iris.id, false);
    expect(refused).toMatchObject({ campRequest: null, spice: null });
    await expect(adapter.answerCamp(tableId, iris.id, true)).rejects.toThrow("Aucun repas n'attend de réponse.");

    await as("Joueur");
    await propose("Baie Oran", [], 80);
    await as("Meneuse");
    const fed = await adapter.answerCamp(tableId, iris.id, true);
    expect(fed.campRequest).toBeNull();
    expect(fed.spice).toBeNull();
    expect(await bag()).toMatchObject({ "Baie Oran": 1, Tente: 1 });
    // 10 + ⌊129 × 80 / 200⌋ = 61, plus 11 to 15 for the Baie Oran; the poison stays.
    const starter = fed.pokemon.find((one) => one.slot !== null)!;
    expect(starter.hp).toBeGreaterThanOrEqual(72);
    expect(starter.hp).toBeLessThanOrEqual(76);
    expect(starter.status).toBe("Poison");
  });

  it("takes an Épice bonus of the bag for each effect of the spice, cures with the berries that cure, and never raises a Pokémon K.O.", async () => {
    await add("Épice bonus", 3);
    await add("Baie Prine", 1);
    // The effects are kept in the order of the boxes of the pot.
    expect((await propose("Baie Prine", ["Vitesse", "Attaque"], 30)).campRequest).toMatchObject({ food: "Baie Prine", effects: ["Attaque", "Vitesse"], score: 30 });
    // The spices left the bag in the meantime: nothing is validated, the meal still waits.
    await add("Épice bonus", -2);
    await expect(adapter.answerCamp(tableId, iris.id, true)).rejects.toThrow("Il n'y a plus assez d'Épices bonus dans le sac.");
    expect(await bag()).toMatchObject({ "Épice bonus": 1, "Baie Prine": 1 });
    await add("Épice bonus", 1);
    const fed = await adapter.answerCamp(tableId, iris.id, true);
    expect(fed.spice).toMatchObject({ effect: "Attaque, Vitesse", effects: ["Attaque", "Vitesse"], bonus: 10, food: "Baie Prine", score: 30 });
    expect((await bag())["Épice bonus"]).toBeUndefined();
    expect((await bag())["Baie Prine"]).toBeUndefined();
    expect(fed.pokemon.find((one) => one.slot !== null)!.status).toBeNull();

    // The six boxes: « Tout ».
    patchTeam({ hp: 0 });
    await add("Épice bonus", 6);
    await propose("Baie Oran", ["Vitesse", "Défense Spé.", "Attaque Spé.", "Défense", "Attaque", "XP"], 100);
    const knockedOut = await adapter.answerCamp(tableId, iris.id, true);
    expect(knockedOut.pokemon.find((one) => one.slot !== null)!.hp).toBe(0);
    expect(knockedOut.spice).toMatchObject({ effect: "Tout", effects: ["XP", "Attaque", "Défense", "Attaque Spé.", "Défense Spé.", "Vitesse"], bonus: 30 });
    expect((await bag())["Épice bonus"]).toBeUndefined();

    // A meal without Épice bonus: the spice of the camping before ends.
    await add("Baie Oran", 1);
    await propose("Baie Oran", [], 50);
    expect((await adapter.answerCamp(tableId, iris.id, true)).spice).toBeNull();

    const lines = (await adapter.listTableEvents(0, tableId)).filter((event) => event.type === "camp");
    expect(lines.map((event) => event.payload.action))
      .toEqual(["propose", "refuse", "propose", "accept", "propose", "accept", "propose", "accept", "propose", "accept"]);
    expect(lines[3].payload).toMatchObject({ characterName: "Iris", food: "Baie Oran", effects: [], effect: "", bonus: null, score: 80, healed: 1 });
    expect(lines[4].payload).toMatchObject({ food: "Baie Prine", effects: ["Attaque", "Vitesse"], effect: "Attaque, Vitesse", score: 30 });
    expect(lines[5].payload).toMatchObject({ effects: ["Attaque", "Vitesse"], effect: "Attaque, Vitesse", bonus: 10 });
    expect(lines[7].payload).toMatchObject({ effect: "Tout", bonus: 30, healed: 0 });
  });
});
