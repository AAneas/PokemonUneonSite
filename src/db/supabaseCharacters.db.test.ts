import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isMissingFunction, RpcError } from "../data/rpc";
import { SupabaseAdapter, type TokenStorage } from "../data/supabaseAdapter";
import { emptySheet, withStarter } from "../domain/character";
import type { Character, Table } from "../types";
import { openTestDatabase, type TestDatabase } from "./testDatabase";

/**
 * The characters through the adapter of the site, on the functions of migration 0007 (kept in memory: see
 * testDatabase.ts): what the pages receive. The rights themselves are tried in characters.db.test.ts.
 */

class Browser implements TokenStorage {
  private readonly items = new Map<string, string>();
  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.items.set(key, value);
  }
  removeItem(key: string): void {
    this.items.delete(key);
  }
}

const MOVES = { 1: ["Charge"], 2: ["Charge", "Rugissement"], 5: ["Charge", "Rugissement", "Fouet Lianes"] };

describe("the characters through the adapter of the site", () => {
  let base: TestDatabase;
  let master: SupabaseAdapter;
  let player: SupabaseAdapter;
  let other: SupabaseAdapter;
  let table: Table;
  let iris: Character;

  beforeAll(async () => {
    base = await openTestDatabase();
    master = new SupabaseAdapter(base.rpc, { storage: new Browser() });
    player = new SupabaseAdapter(base.rpc, { storage: new Browser() });
    other = new SupabaseAdapter(base.rpc, { storage: new Browser() });
    const chen = await master.signUp("Chen", "");
    table = await master.createTable(chen.id, "Table de Chen");
    await player.joinTable((await player.signUp("Iris", "")).id, table.inviteCode);
    await other.joinTable((await other.signUp("Pierre", "")).id, table.inviteCode);
  });
  afterAll(async () => {
    await base.close();
  });

  it("reads the scenario of a table, which its game master chooses", async () => {
    expect((await master.listTables()).tables[0].scenario).toBe("campagne");
    await master.setTableScenario(table.id, "prologue1");
    await expect(player.setTableScenario(table.id, "campagne")).rejects.toThrow("Seul un meneur de la table peut choisir son scénario.");
    expect((await player.listTables()).tables[0].scenario).toBe("prologue1");
  });

  it("makes a character from a draft, with its first Pokémon at the level of the scenario", async () => {
    const draft = await player.createCharacter({ tableId: table.id });
    expect(draft).toMatchObject({ draft: true, npc: false, ownerName: "Iris", ptdr: 2000, expertise: "debutant", title: null, tableIds: [], activeIn: [], pokemon: [] });
    expect(draft.sheet.tableId).toBe(table.id);
    await expect(player.createCharacter({})).rejects.toThrow("Terminez d'abord le personnage en cours de création.");
    const saved = await player.saveCharacter(draft.id, withStarter({ ...emptySheet(table.id), name: " Iris ", story: "Partie de rien." }, { pokemonId: "U1", nickname: "Bubu", sex: "f" }));
    expect(saved.sheet).toMatchObject({ name: "Iris", story: "Partie de rien.", starter: { pokemonId: "U1", nickname: "Bubu", sex: "f", shiny: false } });
    expect(await player.listCharacters()).toEqual([expect.objectContaining({ id: draft.id, draft: true })]);

    iris = await player.completeCharacter(draft.id, MOVES);
    expect(iris).toMatchObject({ draft: false, tableIds: [table.id], activeIn: [table.id] });
    expect(iris.sheet).not.toHaveProperty("starter");
    expect(iris.pokemon).toEqual([{
      id: expect.any(String), formId: "U1", nickname: "Bubu", sex: "f", level: 2, hp: null, status: null, shiny: expect.any(Boolean),
      moves: ["Charge", "Rugissement"], heldItem: null, slot: 1, starter: true, region: "", formMoves: {}, sealed: false, vitamins: {}, mainType: null, createdAt: expect.any(String),
    }]);
    await player.refuseShiny(iris.pokemon[0].id);
    expect((await player.listCharacters())[0].pokemon[0].shiny).toBe(false);
  });

  it("shows the characters of a table whole to its game masters, by name to the other players", async () => {
    expect(await master.listTableCharacters(table.id)).toEqual([expect.objectContaining({ id: iris.id, full: true, active: true, ownerName: "Iris" })]);
    const seen = await other.listTableCharacters(table.id);
    expect(seen).toEqual([{
      id: iris.id, userId: iris.userId, ownerName: "Iris", npc: false, draft: false, title: null, name: "Iris", gender: "indetermine", illustration: "",
      // The bag and the Capstick, that the whole table sees (migration 0011, questionnaire 79).
      capstick: false, items: [], full: false, active: true, resting: false,
    }]);

    const changed = await master.updateCharacter(table.id, iris.id, { ptdr: 2500, expertise: "expert", title: "Gamine", nuzlocke: true, sheet: { ...iris.sheet, age: "12 ans" } });
    expect(changed).toMatchObject({ ptdr: 2500, expertise: "expert", title: "Gamine", nuzlocke: true, sheet: { age: "12 ans" } });
    expect(await master.updatePokemon(table.id, iris.pokemon[0].id, { level: 9, hp: 4, status: "Paralysie" })).toMatchObject({ level: 9, hp: 4, status: "Paralysie" });
    await expect(player.updatePokemon(null, iris.pokemon[0].id, { level: 50 })).rejects.toThrow("Seul un meneur de la table");
    expect(await player.updatePokemon(null, iris.pokemon[0].id, { nickname: "Bulbi", moves: ["Charge"] })).toMatchObject({ nickname: "Bulbi", moves: ["Charge"], level: 9 });
  });

  it("lets the player choose the tables and the active character, and delete a character", async () => {
    await player.setActiveCharacter(table.id, null);
    expect((await player.listCharacters())[0].activeIn).toEqual([]);
    await player.setActiveCharacter(table.id, iris.id);
    await player.setCharacterTable(iris.id, table.id, false);
    expect((await player.listCharacters())[0]).toMatchObject({ tableIds: [], activeIn: [] });
    expect(await master.listTableCharacters(table.id)).toEqual([]);
    await player.setCharacterTable(iris.id, table.id, true);
    expect((await player.listCharacters())[0]).toMatchObject({ tableIds: [table.id], activeIn: [table.id] });
    await player.deleteCharacter(iris.id);
    expect(await player.listCharacters()).toEqual([]);
  });

  it("recognises a function that the database does not have yet", async () => {
    const failure = await base.rpc("fonction_pas_encore_creee", { p_token: "x" }).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(RpcError);
    expect(isMissingFunction(failure)).toBe(true);
    expect(isMissingFunction(await player.completeCharacter("00000000-0000-0000-0000-000000000000", MOVES).catch((error: unknown) => error))).toBe(false);
  });
});
