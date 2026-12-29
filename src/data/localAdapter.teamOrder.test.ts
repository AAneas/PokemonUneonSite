import { beforeAll, describe, expect, it } from "vitest";
import { emptySheet } from "../domain/character";
import type { Character, OwnedPokemon } from "../types";
import { CHARACTERS_KEY, LocalAdapter } from "./localAdapter";

// The order of the team in the browser, as reorder_team of the migration 0015 (src/db/teamOrder.db.test.ts tries it, with
// the same story): its player, or a game master of the table, drags the cards of its Pokémon (demand of 28/12/2026).

describe("the order of the team of the local adapter", () => {
  const adapter = new LocalAdapter();
  const as = async (pseudonyme: string) => { await adapter.signOut(); return adapter.signIn(pseudonyme, ""); };
  let tableId: string;
  let iris: Character;
  let ids: string[];
  const teamOf = (character: Character) => character.pokemon.filter((pokemon) => pokemon.slot !== null).map((pokemon) => pokemon.id);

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
    // Two more Pokémon in the team, and one in the PC, written by hand as the tests of the database do.
    const rows = JSON.parse(localStorage.getItem(CHARACTERS_KEY) ?? "[]") as Array<{ id: string; pokemon: OwnedPokemon[] }>;
    const row = rows.find((one) => one.id === iris.id)!;
    const first = row.pokemon[0];
    row.pokemon.push({ ...first, id: "deux", formId: "U4", slot: 2, starter: false }, { ...first, id: "trois", formId: "U7", slot: 3, starter: false },
      { ...first, id: "pc", formId: "U10", slot: null, starter: false });
    localStorage.setItem(CHARACTERS_KEY, JSON.stringify(rows));
    ids = [first.id, "deux", "trois"];
  });

  it("puts the team in the order given, by its player or a game master of the table", async () => {
    await as("Joueur");
    const changed = await adapter.reorderTeam(null, iris.id, ["trois", ids[0], "deux"]);
    expect(teamOf(changed)).toEqual(["trois", ids[0], "deux"]);
    expect(changed.pokemon.find((pokemon) => pokemon.id === "pc")?.slot).toBeNull();
    await as("Meneuse");
    expect(teamOf(await adapter.reorderTeam(tableId, iris.id, ids))).toEqual(ids);
  });

  it("refuses anyone else, and an order that is not exactly the team", async () => {
    await as("Autre");
    await expect(adapter.reorderTeam(tableId, iris.id, ids)).rejects.toThrow("Seul son joueur, ou un meneur d'une table où il joue, change l'ordre de son équipe.");
    await as("Joueur");
    for (const order of [ids.slice(1), [...ids, "pc"], [ids[0], ids[0], "deux"], [ids[0], "deux", "pc"]]) {
      await expect(adapter.reorderTeam(null, iris.id, order)).rejects.toThrow("Cet ordre ne reprend pas exactement les Pokémon de l'équipe.");
    }
  });
});
