import { beforeAll, describe, expect, it } from "vitest";
import { emptySheet } from "../domain/character";
import type { Character, OwnedPokemon } from "../types";
import { CHARACTERS_KEY, LocalAdapter } from "./localAdapter";

// The demands of 27/12/2026 in the evening, in the browser: the same rules and messages as the migration 0013
// (src/db/workshop.db.test.ts tries those): the Atelier Pokéball, the Cartouche, the Scalpion.

/** A Pokémon put by hand in the team of a character, at `slot`, or at the PC. */
function put(characterId: string, formId: string, level: number, slot: number | null): string {
  const id = crypto.randomUUID();
  const rows = JSON.parse(localStorage.getItem(CHARACTERS_KEY) ?? "[]") as Array<{ id: string; pokemon: OwnedPokemon[] }>;
  rows.find((row) => row.id === characterId)!.pokemon.push({
    id, formId, nickname: "", sex: "m", level, hp: null, status: null, shiny: false, moves: ["Charge"], heldItem: null,
    slot, starter: false, region: "", createdAt: new Date().toISOString(),
  });
  localStorage.setItem(CHARACTERS_KEY, JSON.stringify(rows));
  return id;
}

describe("the workshop, the objects of the forms and the Scalpion of the local adapter", () => {
  const adapter = new LocalAdapter();
  let tableId: string;
  let iris: Character;
  const bag = (character: Character) => Object.fromEntries((character.items ?? []).map((line) => [line.item, line.quantity]));
  const add = async (item: string, quantity: number) => {
    await adapter.signOut();
    await adapter.signIn("Meneuse", "");
    await adapter.addItem(tableId, iris.id, item, quantity);
    await adapter.signOut();
    await adapter.signIn("Joueur", "");
  };

  beforeAll(async () => {
    localStorage.clear();
    const master = await adapter.signUp("Meneuse", "");
    const table = await adapter.createTable(master.id, "Uneon");
    tableId = table.id;
    await adapter.signOut();
    const player = await adapter.signUp("Joueur", "");
    await adapter.joinTable(player.id, table.inviteCode);
    const draft = await adapter.createCharacter({ npc: false, tableId });
    await adapter.saveCharacter(draft.id, { ...emptySheet(tableId), name: "Iris", starter: { pokemonId: "U1", sex: "f", nickname: "", shiny: false } });
    iris = await adapter.completeCharacter(draft.id, { 5: ["Charge"] });
  });

  it("makes an object of its ingredients, with the Atelier Pokéball of the bag", async () => {
    await add("Baie Oran", 2);
    await add("Leurre Eau", 1);
    await expect(adapter.craftItem(tableId, iris.id, "Potion", 1)).rejects.toThrow("Il faut l'Atelier Pokéball dans le sac, ou être au Regroupement Chantier, pour fabriquer des objets.");
    await add("Atelier Pokéball", 1);
    await expect(adapter.craftItem(tableId, iris.id, "Potion", 4)).rejects.toThrow("Recette inconnue.");
    await expect(adapter.craftItem(tableId, iris.id, "Guérison", 1)).rejects.toThrow("Il manque « Hyper Potion » dans le sac.");
    expect(bag(await adapter.craftItem(tableId, iris.id, "Potion", 1))).toMatchObject({ Potion: 1, "Baie Oran": 1 });
    const made = await adapter.craftItem(tableId, iris.id, "Filet Ball", 2);
    expect(bag(made)).toMatchObject({ "Filet Ball": 1 });
    expect(bag(made)["Leurre Eau"]).toBeUndefined();
    const [last] = (await adapter.listTableEvents(0, tableId)).filter((event) => event.payload.action === "craft").slice(-1);
    expect(last.payload).toMatchObject({ item: "Filet Ball", ingredients: [{ item: "Leurre Eau", quantity: 1 }] });
  });

  it("changes the form of Motisma with the Cartouche", async () => {
    const motisma = put(iris.id, "U479", 20, 2);
    await add("Cartouche de jeu vidéo", 1);
    await expect(adapter.applyItem(tableId, iris.id, "Cartouche de jeu vidéo", iris.pokemon[0].id, "Bubu", { form: "U479F" }))
      .rejects.toThrow("« Cartouche de jeu vidéo » ne sert pas à ce Pokémon.");
    const changed = await adapter.applyItem(tableId, iris.id, "Cartouche de jeu vidéo", motisma, "Moto", { form: "U479F", formLabel: "Motisma Course" });
    expect(changed.pokemon.find((one) => one.id === motisma)?.formId).toBe("U479F");
    expect(bag(changed)["Cartouche de jeu vidéo"]).toBe(1);
  });

  it("changes the first type of Silvallié robot with the Clé USB, any type but Acier", async () => {
    const robot = put(iris.id, "U773R", 50, 3);
    await add("Clé USB", 1);
    await expect(adapter.applyItem(tableId, iris.id, "Clé USB", robot, "Robo", {})).rejects.toThrow("Choisissez le type principal");
    await expect(adapter.applyItem(tableId, iris.id, "Clé USB", robot, "Robo", { type: "Acier" })).rejects.toThrow("Choisissez le type principal");
    let changed = await adapter.applyItem(tableId, iris.id, "Clé USB", robot, "Robo", { type: "Eau" });
    expect(changed.pokemon.find((one) => one.id === robot)).toMatchObject({ formId: "U773R", mainType: "Eau" });
    changed = await adapter.applyItem(tableId, iris.id, "Clé USB", robot, "Robo", { type: "Psy" });
    expect(changed.pokemon.find((one) => one.id === robot)?.mainType).toBeNull();
  });

  it("makes a Scalpion that evolves by its level brave or coward, one chance in two", async () => {
    const reached = new Set<string>();
    for (let index = 0; index < 24; index += 1) {
      const scalpion = put(iris.id, "U624B", 30, null);
      reached.add((await adapter.evolvePokemon(tableId, scalpion, "U625B", "Scalpion", "Scalproie brave")).formId);
    }
    expect([...reached].sort()).toEqual(["U625B", "U625L"]);
  });
});
