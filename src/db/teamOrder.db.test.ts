import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openTestDatabase, type TestDatabase } from "./testDatabase";

/**
 * Migration 0015: the order of the team. Its player, or a game master of a table where the character plays, drags the
 * cards of its Pokémon (demand of 28/12/2026). With the role of the public key only.
 */

type Opened = { token: string; user: { id: string } };
type Character = { id: string; pokemon: Array<{ id: string; slot: number | null }> };
type Table = { id: string; inviteCode: string };

let base: TestDatabase;
const call = (name: string, ...values: unknown[]) => base.call(name, ...values);
const teamOf = (character: Character) => character.pokemon.filter((pokemon) => pokemon.slot !== null).map((pokemon) => pokemon.id);

describe("migration 0015: the order of the team", () => {
  let master: Opened;
  let player: Opened;
  let other: Opened;
  let table: Table;
  let iris: Character;
  let ids: string[];
  let stored: string;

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
    // Two more Pokémon in the team, and one in the PC.
    await base.admin(`insert into public.character_pokemon (character_id, form_id, nickname, sex, level, shiny, moves, slot, starter, region)
      values ($1, 'U4', '', 'm', 5, false, '{}', 2, false, ''), ($1, 'U7', '', 'm', 5, false, '{}', 3, false, ''),
             ($1, 'U10', '', 'm', 5, false, '{}', null, false, '')`, [iris.id]);
    const all = ((await call("list_characters", player.token)) as Character[]).find((one) => one.id === iris.id)!;
    ids = teamOf(all);
    stored = all.pokemon.find((pokemon) => pokemon.slot === null)!.id;
  });
  afterAll(async () => {
    await base.close();
  });

  it("puts the team in the order given, by its player or a game master of the table; the PC stays apart", async () => {
    expect(ids).toHaveLength(3);
    const changed = (await call("reorder_team", player.token, null, iris.id, [ids[2], ids[0], ids[1]])) as Character;
    expect(teamOf(changed)).toEqual([ids[2], ids[0], ids[1]]);
    expect(changed.pokemon.find((pokemon) => pokemon.id === stored)?.slot).toBeNull();
    expect(teamOf((await call("reorder_team", master.token, table.id, iris.id, ids)) as Character)).toEqual(ids);
  });

  it("refuses anyone else, and an order that is not exactly the team", async () => {
    await expect(call("reorder_team", other.token, table.id, iris.id, ids)).rejects.toThrow("Seul son joueur, ou un meneur d'une table où il joue, change l'ordre de son équipe.");
    for (const order of [ids.slice(1), [...ids, stored], [ids[0], ids[0], ids[1]], [ids[0], ids[1], stored]]) {
      await expect(call("reorder_team", player.token, null, iris.id, order)).rejects.toThrow("Cet ordre ne reprend pas exactement les Pokémon de l'équipe.");
    }
    expect(teamOf(((await call("list_characters", player.token)) as Character[]).find((one) => one.id === iris.id)!)).toEqual(ids);
  });
});
