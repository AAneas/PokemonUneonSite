import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SupabaseAdapter, type TokenStorage } from "../data/supabaseAdapter";
import { emptySheet, withStarter } from "../domain/character";
import type { Character, Table } from "../types";
import { openTestDatabase, type TestDatabase } from "./testDatabase";

/**
 * Migration 0011 through the adapter of the site (the database is kept in memory: see testDatabase.ts): what the
 * pages receive of the export of a table, of the changes of species (for the whole site, or for the tables of a game
 * master) and of the restore points. The rights themselves are tried in migration0011.db.test.ts.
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

const MOVES = { 1: ["Charge"], 2: ["Charge"], 5: ["Charge", "Rugissement"] };

describe("migration 0011 through the adapter of the site", () => {
  let base: TestDatabase;
  let master: SupabaseAdapter;
  let player: SupabaseAdapter;
  let table: Table;
  let iris: Character;

  beforeAll(async () => {
    base = await openTestDatabase();
    master = new SupabaseAdapter(base.rpc, { storage: new Browser() });
    player = new SupabaseAdapter(base.rpc, { storage: new Browser() });
    const chen = await master.signUp("Chen", "");
    table = await master.createTable(chen.id, "Table de Chen");
    await player.joinTable((await player.signUp("Iris", "")).id, table.inviteCode);
  });
  afterAll(async () => {
    await base.close();
  });

  it("gives a sex to a first Pokémon sent without one, and exports the table for its game master only", async () => {
    const draft = await player.createCharacter({ tableId: table.id });
    await player.saveCharacter(draft.id, withStarter({ ...emptySheet(table.id), name: "Iris" }, { pokemonId: "U1", nickname: "Bubu", sex: null }));
    iris = await player.completeCharacter(draft.id, MOVES);
    expect(["m", "f"]).toContain(iris.pokemon[0].sex);

    await expect(player.exportTable(table.id)).rejects.toThrow("Seul un meneur de la table peut l'exporter vers le tableur.");
    const exported = await master.exportTable(table.id);
    expect(exported.table).toMatchObject({ id: table.id, name: "Table de Chen", capstickObtained: false, scenario: "campagne", discoveries: [] });
    expect(exported.characters).toEqual([expect.objectContaining({
      id: iris.id, capstick: false, tableIds: [table.id],
      pokemon: [expect.objectContaining({ formId: "U1", nickname: "Bubu", level: 5, moves: ["Charge", "Rugissement"] })],
    })]);
  });

  it("proposes a change of a species, which « Appliquer » applies to the whole site", async () => {
    await expect(player.proposeSpeciesChange("U1", { types: ["Plante"] }, "Bulbizarre")).rejects.toThrow("Seul un meneur propose une modification d'espèce.");
    const proposed = await master.proposeSpeciesChange("U1", { types: ["Plante", "Fée"], baseStats: [50, 49, 49, 65, 65, 45] }, "  Bulbizarre : Plante, Fée ");
    expect(proposed).toMatchObject({
      text: "Bulbizarre : Plante, Fée", status: "pending", appliedAt: null, comments: [], reactions: { up: 0, down: 0, mine: null },
      speciesChange: { pokemonId: "U1", changes: { types: ["Plante", "Fée"], baseStats: [50, 49, 49, 65, 65, 45] } },
    });
    // A player reads that a change is proposed, not what it changes.
    expect(await player.listSuggestions()).toEqual([expect.objectContaining({ id: proposed.id, speciesChange: null, text: expect.stringContaining("détail réservé aux meneurs") })]);
    expect(await player.loadSpeciesOverrides()).toEqual({});
    await expect(master.answerSuggestion(proposed.id, "accepted", "")).rejects.toThrow("Une modification d'espèce se valide par le bouton « Appliquer ».");
    await expect(player.applySpeciesChange(proposed.id, "")).rejects.toThrow("Seul un meneur applique une modification d'espèce.");

    const applied = await master.applySpeciesChange(proposed.id, "D'accord");
    expect(applied).toEqual({ U1: { types: ["Plante", "Fée"], baseStats: [50, 49, 49, 65, 65, 45] } });
    expect(await player.loadSpeciesOverrides()).toEqual(applied);
    expect((await master.listSuggestions())[0]).toMatchObject({ status: "accepted", answer: "D'accord", appliedAt: expect.any(String) });

    // Refused afterwards: taken away from the species, for everyone.
    await master.answerSuggestion(proposed.id, "refused", "Finalement non");
    expect(await player.loadSpeciesOverrides()).toEqual({});
    expect((await master.listSuggestions())[0]).toMatchObject({ status: "refused", appliedAt: null });
  });

  it("changes a species for the tables of a game master, which their accounts see, and takes it back", async () => {
    await expect(player.setMasterSpeciesChange("U4", { ability: "Brasier" })).rejects.toThrow("Seul un meneur modifie une espèce pour ses tables.");
    const changes = { ability: "Brasier", evolutions: [{ to: "U6", level: 30, condition: null }] };
    expect(await master.setMasterSpeciesChange("U4", changes)).toEqual({ U4: changes });
    expect(await master.loadMySpeciesChanges()).toEqual({ U4: changes });
    expect(await player.loadMySpeciesChanges()).toEqual({});
    expect(await player.loadSpeciesOverrides()).toEqual({ U4: changes });
    // Back to the version of the site.
    expect(await master.setMasterSpeciesChange("U4", null)).toEqual({});
    expect(await master.loadMySpeciesChanges()).toEqual({});
    expect(await player.loadSpeciesOverrides()).toEqual({});
  });

  it("lists the restore points of a table to its game master, who goes back to one", async () => {
    await expect(player.listRestorePoints(table.id)).rejects.toThrow("Seul un meneur de la table voit ses points de restauration.");
    await master.setTableDiscovery(table.id, "sinnoh", true);
    await player.setCharacterTable(iris.id, table.id, false);
    const points = await master.listRestorePoints(table.id);
    expect(points.map((point) => point.reason)).toEqual(["character_removed", "character_added"]);
    expect(points[0]).toEqual({ id: expect.any(Number), tableId: table.id, reason: "character_removed", payload: { characterName: "Iris" }, createdAt: expect.any(String) });

    await expect(player.restoreTable(points[0].id)).rejects.toThrow("Seul un meneur de la table peut revenir à un point de restauration.");
    // Before Iris left: she plays there again, and the discovery ticked before her leaving stays.
    expect(await master.restoreTable(points[0].id)).toMatchObject({ id: table.id, discoveries: ["sinnoh"] });
    expect((await player.listCharacters())[0]).toMatchObject({ tableIds: [table.id], activeIn: [table.id] });
    // Before she came: nobody plays there, and nothing was discovered yet.
    expect(await master.restoreTable(points[1].id)).toMatchObject({ discoveries: [] });
    expect(await master.listTableCharacters(table.id)).toEqual([]);
    const events = await master.listTableEvents(0, table.id);
    expect(events.filter((event) => event.type === "restore")).toHaveLength(2);
    expect((await master.listRestorePoints(table.id)).map((point) => point.reason)).toEqual(["restore", "restore", "character_removed", "character_added"]);
  });

  it("brings back a deleted character, with its Pokémon, by a return to the point made before its deletion", async () => {
    await player.setCharacterTable(iris.id, table.id, true);
    await player.deleteCharacter(iris.id);
    expect(await player.listCharacters()).toEqual([]);
    const [deleted] = await master.listRestorePoints(table.id);
    expect(deleted).toMatchObject({ reason: "character_deleted", payload: { characterName: "Iris" } });
    await master.restoreTable(deleted.id);
    const [back] = await player.listCharacters();
    expect(back).toMatchObject({ id: iris.id, tableIds: [table.id], activeIn: [table.id] });
    expect(back.pokemon).toEqual([expect.objectContaining({ id: iris.pokemon[0].id, formId: "U1", nickname: "Bubu" })]);
  });
});
