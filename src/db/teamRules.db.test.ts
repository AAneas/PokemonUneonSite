import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openTestDatabase, type TestDatabase } from "./testDatabase";

/**
 * Migration 0015, demands of 28/12/2026 on the Pokémon of a character: one Pokémon raised by one level by its player,
 * no status at 0 HP (K.O.), and Larveyette, Couverdure and Manternel always in the form of the season. With the role
 * of the public key only.
 */

type Opened = { token: string; user: { id: string } };
type Pokemon = { id: string; formId: string; level: number; hp: number | null; status: string | null; slot: number | null };
type Character = { id: string; pokemon: Pokemon[] };
type Table = { id: string; inviteCode: string };
type TableEvent = { id: number; type: string; payload: Record<string, unknown> };

let base: TestDatabase;
const call = (name: string, ...values: unknown[]) => base.call(name, ...values);

describe("migration 0015: one Pokémon raised, K.O. and the forms of the season", () => {
  let master: Opened;
  let player: Opened;
  let other: Opened;
  let table: Table;
  let iris: Character;
  let starter: string;
  let stored: string;
  /** The letter of the season of the database, and one of another season. */
  let letter: string;
  let off: string;
  const read = async () => ((await call("list_characters", player.token)) as Character[]).find((one) => one.id === iris.id)!;
  const pokemonOf = async (id: string) => (await read()).pokemon.find((pokemon) => pokemon.id === id)!;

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
    starter = iris.pokemon[0].id;
    await base.admin(`insert into public.character_pokemon (character_id, form_id, nickname, sex, level, shiny, moves, slot, starter, region)
      values ($1, 'U10', '', 'm', 5, false, '{}', null, false, '')`, [iris.id]);
    stored = (await read()).pokemon.find((pokemon) => pokemon.slot === null)!.id;
    letter = String((await base.admin("select public.season_letter() as letter"))[0].letter);
    off = letter === "E" ? "H" : "E";
  });
  afterAll(async () => {
    await base.close();
  });

  it("lets its player raise one Pokémon of the team by one level, noted as a rise a game master undoes", async () => {
    const before = await pokemonOf(starter);
    const raised = (await call("level_up_pokemon", player.token, null, starter, "Bubu")) as Pokemon;
    expect(raised.level).toBe(before.level + 1);
    const rise = ((await call("list_table_events", master.token, 0, table.id)) as TableEvent[]).filter((event) => event.type === "level_up").at(-1)!;
    expect(rise.payload).toMatchObject({ delta: 1, single: true, pokemon: [{ id: starter, label: "Bubu", level: before.level + 1 }] });
    // A game master of the table takes it back from the journal, as a rise of the whole team.
    await call("undo_level_up", master.token, rise.id);
    expect((await pokemonOf(starter)).level).toBe(before.level);
    // A game master raises one too.
    expect(((await call("level_up_pokemon", master.token, table.id, starter, "Bubu")) as Pokemon).level).toBe(before.level + 1);
  });

  it("refuses anyone else, a Pokémon out of the team, and its player once a game master turned the rise off", async () => {
    await expect(call("level_up_pokemon", other.token, table.id, starter, "Bubu")).rejects.toThrow("Seul son joueur, ou un meneur d'une de ses tables, fait monter un Pokémon de niveau.");
    await expect(call("level_up_pokemon", player.token, null, stored, "Chenipan")).rejects.toThrow("Seul un Pokémon de l'équipe monte de niveau.");
    await call("set_team_level_up", master.token, table.id, player.user.id, false);
    await expect(call("level_up_pokemon", player.token, null, starter, "Bubu")).rejects.toThrow("Un meneur de votre table a désactivé la montée de niveau par le joueur.");
    await call("set_team_level_up", master.token, table.id, player.user.id, true);
  });

  it("takes its status away from a Pokémon at 0 HP, and gives it none while it stays there", async () => {
    await call("update_pokemon", master.token, table.id, starter, { status: "Poison" });
    expect((await pokemonOf(starter)).status).toBe("Poison");
    const down = (await call("set_pokemon_hp", master.token, table.id, starter, 0, "Bubu")) as Pokemon;
    expect(down).toMatchObject({ hp: 0, status: null });
    await call("update_pokemon", master.token, table.id, starter, { status: "Brûlure" });
    expect((await pokemonOf(starter)).status).toBeNull();
    // Back on its feet, it may get one again.
    await call("set_pokemon_hp", master.token, table.id, starter, 3, "Bubu");
    await call("update_pokemon", master.token, table.id, starter, { status: "Brûlure" });
    expect(await pokemonOf(starter)).toMatchObject({ hp: 3, status: "Brûlure" });
  });

  it("gives Larveyette, Couverdure and Manternel the form of the season when one is added", async () => {
    await base.admin(`insert into public.character_pokemon (character_id, form_id, nickname, sex, level, shiny, moves, slot, starter, region)
      values ($1, $2, 'Manou', 'f', 20, false, '{}', 2, false, ''), ($1, 'U4', '', 'm', 5, false, '{}', 3, false, '')`, [iris.id, `U542${off}`]);
    const team = (await read()).pokemon;
    expect(team.find((pokemon) => pokemon.slot === 2)?.formId).toBe(`U542${letter}`);
    // Every other Pokémon keeps its form.
    expect(team.find((pokemon) => pokemon.slot === 3)?.formId).toBe("U4");
  });

  it("gives them the form of the season for every character when the site opens after the season changed", async () => {
    // As after a change of season: Pokémon still in the form of another one (written without the trigger).
    await base.admin("alter table public.character_pokemon disable trigger character_pokemon_rules");
    await base.admin("update public.character_pokemon set form_id = $1 where form_id = $2", [`U542${off}`, `U542${letter}`]);
    await base.admin(`insert into public.character_pokemon (character_id, form_id, nickname, sex, level, shiny, moves, slot, starter, region)
      values ($1, $2, '', 'm', 8, false, '{}', null, false, '')`, [iris.id, `U540${off}`]);
    await base.admin("alter table public.character_pokemon enable trigger character_pokemon_rules");
    await base.admin("delete from public.character_pokedex where character_id = $1 and pokemon_id = $2", [iris.id, `U540${letter}`]);
    expect((await read()).pokemon.filter((pokemon) => /^U54/.test(pokemon.formId)).map((pokemon) => pokemon.formId).sort()).toEqual([`U540${off}`, `U542${off}`]);

    expect(await call("apply_season", other.token)).toBe(letter);
    expect((await read()).pokemon.filter((pokemon) => /^U54/.test(pokemon.formId)).map((pokemon) => pokemon.formId).sort()).toEqual([`U540${letter}`, `U542${letter}`]);
    // The form of the season is owned in the Pokédex of their trainer.
    const owned = await base.admin("select owned from public.character_pokedex where character_id = $1 and pokemon_id = $2", [iris.id, `U540${letter}`]);
    expect(owned).toEqual([{ owned: true }]);
    // Asked again, nothing changes; without a session, nothing is done.
    expect(await call("apply_season", player.token)).toBe(letter);
    await expect(call("apply_season", "jeton-inconnu")).rejects.toThrow();
  });

  it("meets them in the form of the season, with its types, whatever the block says", async () => {
    await base.admin(`insert into public.encounter_slots (zone, place, period, phase, season, sides, roll_min, roll_max, form_id, level, types, restricted, female_ratio)
      values ('ZSAISON', 'herbes', '', '', '', 10, 1, 10, $1, 12, array['Normal'], false, 0.5)`, [`U541${off}`]);
    const met = (await call("start_encounter", master.token, table.id, "ZSAISON", "herbes", null)) as { formId: string; types: string[] };
    expect(met.formId).toBe(`U541${letter}`);
    expect(met.types).toEqual({ P: ["Plante", "Fée"], E: ["Insecte", "Fée"], A: ["Insecte", "Plante"], H: ["Insecte", "Glace"] }[letter]);
  });
});
