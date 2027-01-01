import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openTestDatabase, type TestDatabase } from "./testDatabase";

/**
 * The characters of migration 0007, tried as the site uses them: with the role of the public key only. The tests
 * follow one another on the same database, as a story: a game master and two players, a table, characters.
 */

type Opened = { token: string; user: { id: string; pseudonyme: string } };
type Pokemon = { id: string; formId: string; nickname: string; sex: string | null; level: number; hp: number | null; shiny: boolean; moves: string[]; slot: number | null; starter: boolean; region: string };
type Character = {
  id: string; userId: string; ownerName: string; npc: boolean; draft: boolean; sheet: Record<string, unknown>; ptdr: number;
  expertise: string; nuzlocke: boolean; title: string | null; tableIds: string[]; activeIn: string[]; pokemon: Pokemon[];
};
type Listed = (Character & { full: true; active: boolean }) | { id: string; name: string; gender: string; full: false; active: boolean; ownerName: string };

let base: TestDatabase;
const call = (name: string, ...values: unknown[]) => base.call(name, ...values);
const signUp = async (pseudonyme: string) => (await call("sign_up", pseudonyme, "")) as Opened;
const charactersOf = async (who: Opened) => (await call("list_characters", who.token)) as Character[];
const MOVES = { 1: ["Charge"], 2: ["Charge", "Rugissement"], 5: ["Charge", "Rugissement", "Fouet Lianes", "Vampigraine", "Charge"] };

describe("the characters (migration 0007)", () => {
  let master: Opened;
  let player: Opened;
  let other: Opened;
  let tableId: string;
  let hero: Character;

  beforeAll(async () => {
    base = await openTestDatabase();
    master = await signUp("Meneuse");
    player = await signUp("Joueur");
    other = await signUp("Autre");
    const table = (await call("create_table", master.token, "Uneon")) as { id: string; inviteCode: string; scenario: string };
    expect(table.scenario).toBe("campagne");
    tableId = table.id;
    await call("join_table", player.token, table.inviteCode);
  });
  afterAll(async () => {
    await base.close();
  });

  it("keeps the tables of characters closed to the public key", async () => {
    for (const name of ["characters", "character_pokemon", "table_characters"]) {
      await expect(base.query(`select * from public.${name}`)).rejects.toThrow("permission denied");
    }
    for (const internal of ["character_json(null)", "pokemon_json(null)", "character_summary_json(null)", "masters_character(null, null, null)",
      "add_character_to_table(null, null, null)", "clean_character_sheet('{}', true)", "character_text('\"x\"', 1)", "character_moves('[]', 4)"]) {
      await expect(base.query(`select public.${internal}`)).rejects.toThrow("permission denied");
    }
  });

  it("lets only a game master of the table choose its scenario", async () => {
    await expect(call("set_table_scenario", player.token, tableId, "prologue1")).rejects.toThrow("Seul un meneur de la table peut choisir son scénario.");
    await expect(call("set_table_scenario", master.token, tableId, "épilogue")).rejects.toThrow("Scénario inconnu.");
    await call("set_table_scenario", master.token, tableId, "prologue1");
    const listed = (await call("list_tables", player.token)) as { tables: Array<{ scenario: string }> };
    expect(listed.tables[0].scenario).toBe("prologue1");
  });

  it("starts a character as a draft, one at a time, saved field by field with what is known only", async () => {
    const draft = (await call("create_character", player.token, false, tableId)) as Character;
    expect(draft).toMatchObject({ draft: true, npc: false, ptdr: 2000, expertise: "debutant", pokemon: [], tableIds: [], ownerName: "Joueur" });
    expect(draft.sheet).toMatchObject({ tableId, name: "", gender: "indetermine", starter: null, nuzlocke: false });
    await expect(call("create_character", player.token, false, null)).rejects.toThrow("Terminez d'abord le personnage en cours de création.");
    // A player makes no NPC.
    await expect(call("create_character", other.token, true, null)).rejects.toThrow("Seul un meneur peut créer un PNJ.");

    const saved = (await call("save_character", player.token, draft.id, {
      name: "  Sacha  ", age: "environ 12 ans", gender: "garcon", story: "Né à Bourg Saint Fines-Herbes.", unknown: "gardé ?", heightCm: 141.6,
      starter: { pokemonId: "U1", nickname: "Bulbi", sex: "f", region: "Uneon", extra: 1 }, tableId, nuzlocke: true,
    })) as Character;
    expect(saved.sheet).toEqual({
      name: "Sacha", age: "environ 12 ans", gender: "garcon", story: "Né à Bourg Saint Fines-Herbes.",
      illustration: "", shell: "v1", nuzlocke: true, tableId, heightCm: 142,
      // Since 0010: no region of origin any more; a game master may mark the first Pokémon shiny.
      starter: { pokemonId: "U1", nickname: "Bulbi", sex: "f", shiny: false },
    });
    await expect(call("save_character", player.token, draft.id, { illustration: "javascript:alert(1)" }))
      .rejects.toThrow("L'illustration doit être une adresse web");
    // Nobody else writes in it.
    await expect(call("save_character", other.token, draft.id, { name: "Volé" })).rejects.toThrow("Personnage introuvable.");
    await expect(call("complete_character", other.token, draft.id, MOVES)).rejects.toThrow("Personnage introuvable.");
    hero = saved;
  });

  it("refuses to finish a character without a name or a first Pokémon", async () => {
    await call("save_character", player.token, hero.id, { ...hero.sheet, name: " " });
    await expect(call("complete_character", player.token, hero.id, MOVES)).rejects.toThrow("Le nom du dresseur est obligatoire.");
    await call("save_character", player.token, hero.id, { ...hero.sheet, starter: null });
    await expect(call("complete_character", player.token, hero.id, MOVES)).rejects.toThrow("Le premier Pokémon est obligatoire.");
    await call("save_character", player.token, hero.id, hero.sheet);
  });

  it("finishes a character: the level of the scenario of the table, the moves of that level, the d1000 of the database", async () => {
    hero = (await call("complete_character", player.token, hero.id, MOVES)) as Character;
    expect(hero).toMatchObject({ draft: false, nuzlocke: true, tableIds: [tableId], activeIn: [tableId] });
    // What only the creation needed is gone from the sheet.
    expect(Object.keys(hero.sheet).sort()).toEqual(["age", "gender", "heightCm", "illustration", "name", "shell", "story"]);
    expect(hero.pokemon).toHaveLength(1);
    expect(hero.pokemon[0]).toMatchObject({
      formId: "U1", nickname: "Bulbi", sex: "f", level: 2, hp: null, moves: ["Charge", "Rugissement"], slot: 1, starter: true, region: "",
    });
    await expect(call("complete_character", player.token, hero.id, MOVES)).rejects.toThrow("Ce personnage est déjà créé.");
    // After the creation, the player changes the texts, not what the creation decided.
    const changed = (await call("save_character", player.token, hero.id, { ...hero.sheet, story: "Parti à l'aventure.", tableId: null, nuzlocke: false })) as Character;
    expect(changed.sheet.story).toBe("Parti à l'aventure.");
    expect(changed).toMatchObject({ nuzlocke: true, tableIds: [tableId] });
    expect(changed.sheet).not.toHaveProperty("tableId");
  });

  it("draws one Pokémon in a thousand shiny, which the player may refuse", async () => {
    let shiny = 0;
    for (let index = 0; index < 60; index += 1) {
      const draft = (await call("create_character", other.token, false, null)) as Character;
      await call("save_character", other.token, draft.id, { name: `Essai ${index}`, starter: { pokemonId: "U4" } });
      const done = (await call("complete_character", other.token, draft.id, MOVES)) as Character;
      // Without a table: the level of the campaign; four moves at most, each once.
      expect(done.pokemon[0]).toMatchObject({ level: 5, moves: ["Charge", "Rugissement", "Fouet Lianes", "Vampigraine"] });
      if (done.pokemon[0].shiny) shiny += 1;
      await call("delete_character", other.token, done.id);
    }
    expect(shiny).toBeLessThan(5);
    await base.admin("update public.character_pokemon set shiny = true where id = $1", [hero.pokemon[0].id]);
    await expect(call("refuse_shiny", other.token, hero.pokemon[0].id)).rejects.toThrow("Pokémon introuvable.");
    await call("refuse_shiny", player.token, hero.pokemon[0].id);
    expect((await charactersOf(player))[0].pokemon[0].shiny).toBe(false);
  });

  it("shows a table its characters: whole to its game masters and to their player, the name to the others", async () => {
    await expect(call("list_table_characters", other.token, tableId)).rejects.toThrow("Vous n'êtes pas dans cette table.");
    const seenByMaster = (await call("list_table_characters", master.token, tableId)) as Listed[];
    expect(seenByMaster).toHaveLength(1);
    expect(seenByMaster[0]).toMatchObject({ full: true, active: true, id: hero.id, ownerName: "Joueur" });
    // A second player of the table sees the name, the gender and the artwork only.
    const table = (await call("list_tables", master.token)) as { tables: Array<{ inviteCode: string }> };
    await call("join_table", other.token, table.tables[0].inviteCode);
    const seenByOther = (await call("list_table_characters", other.token, tableId)) as Listed[];
    expect(seenByOther).toEqual([{
      id: hero.id, userId: player.user.id, ownerName: "Joueur", npc: false, draft: false, title: null, name: "Sacha", gender: "garcon",
      // The bag and the Capstick, that the whole table sees (migration 0011, questionnaire 79).
      illustration: "", capstick: false, items: [], full: false, active: true, resting: false,
    }]);
  });

  it("lets a game master of the table change everything, the player only the nickname and the moves", async () => {
    const pokemon = hero.pokemon[0].id;
    await expect(call("master_update_character", other.token, tableId, hero.id, { ptdr: 9999 }))
      .rejects.toThrow("Seul un meneur d'une table où joue ce personnage peut changer ses chiffres.");
    await expect(call("master_update_character", master.token, tableId, hero.id, { ptdr: 1.5 })).rejects.toThrow("Les PtdR doivent être un nombre entier.");
    await expect(call("master_update_character", master.token, tableId, hero.id, { expertise: null })).rejects.toThrow("Palier d'expertise inconnu.");
    const updated = (await call("master_update_character", master.token, tableId, hero.id, {
      ptdr: -150, expertise: "expert", nuzlocke: false, title: "Pêcheur", sheet: { ...hero.sheet, name: "Sacha le Grand" },
    })) as Character;
    expect(updated).toMatchObject({ ptdr: -150, expertise: "expert", nuzlocke: false, title: "Pêcheur" });
    expect(updated.sheet.name).toBe("Sacha le Grand");

    await expect(call("update_pokemon", player.token, null, pokemon, { level: 50 }))
      .rejects.toThrow("Seul un meneur de la table change le niveau");
    await expect(call("update_pokemon", other.token, null, pokemon, { nickname: "Volé" })).rejects.toThrow("Seul le dresseur de ce Pokémon");
    expect(await call("update_pokemon", player.token, null, pokemon, { nickname: " Bulbizarre ", moves: ["Charge", "Charge", "Croissance"] }))
      .toMatchObject({ nickname: "Bulbizarre", moves: ["Charge", "Croissance"] });
    await expect(call("update_pokemon", master.token, tableId, pokemon, { level: 0 })).rejects.toThrow("Le niveau doit être un nombre entier de 1 à 1000.");
    expect(await call("update_pokemon", master.token, tableId, pokemon, { level: 7, hp: 3, status: "Brûlure", sex: "m", shiny: true }))
      .toMatchObject({ level: 7, hp: 3, status: "Brûlure", sex: "m", shiny: true });
    // Healed: the HP back to their maximum.
    expect(await call("update_pokemon", master.token, tableId, pokemon, { hp: null, status: null })).toMatchObject({ hp: null, status: null });
  });

  it("lets the player choose the active character of a table, move characters between tables and delete them", async () => {
    const second = (await call("create_character", player.token, false, null)) as Character;
    await expect(call("set_character_table", player.token, second.id, tableId, true)).rejects.toThrow("Terminez d'abord la création de ce personnage.");
    await call("save_character", player.token, second.id, { name: "Ondine", starter: { pokemonId: "0007", region: "Classique" } });
    const done = (await call("complete_character", player.token, second.id, MOVES)) as Character;
    expect(done).toMatchObject({ tableIds: [], activeIn: [] });
    const outside = (await call("create_table", other.token, "Ailleurs")) as { id: string };
    await expect(call("set_character_table", player.token, done.id, outside.id, true)).rejects.toThrow("Vous n'êtes pas dans cette table.");
    await call("set_character_table", player.token, done.id, tableId, true);
    // The first character stays the active one, until the player chooses another.
    expect((await charactersOf(player)).map((character) => character.activeIn)).toEqual([[tableId], []]);
    await expect(call("set_active_character", other.token, tableId, done.id)).rejects.toThrow("Ce personnage ne joue pas dans cette table.");
    await call("set_active_character", player.token, tableId, done.id);
    expect((await charactersOf(player)).map((character) => character.activeIn)).toEqual([[], [tableId]]);
    // Out of the table: no longer the active one there.
    await call("set_character_table", player.token, done.id, tableId, false);
    expect((await charactersOf(player)).map((character) => character.activeIn)).toEqual([[], []]);
    await expect(call("delete_character", other.token, done.id)).rejects.toThrow("Personnage introuvable.");
    await call("delete_character", player.token, done.id);
    expect((await charactersOf(player)).map((character) => character.sheet.name)).toEqual(["Sacha le Grand"]);
  });

  it("lets a game master make NPCs, which play in the tables they lead only", async () => {
    const npc = (await call("create_character", master.token, true, tableId)) as Character;
    await call("save_character", master.token, npc.id, { name: "Professeur Cerise", starter: { pokemonId: "U25" }, tableId });
    const done = (await call("complete_character", master.token, npc.id, MOVES)) as Character;
    // An NPC is nobody's active character.
    expect(done).toMatchObject({ npc: true, tableIds: [tableId], activeIn: [], draft: false });
    const listed = (await call("list_table_characters", player.token, tableId)) as Listed[];
    expect(listed.map((character) => `${character.full ? "fiche" : "nom"} ${"name" in character ? character.name : character.sheet.name}`))
      .toEqual(["fiche Sacha le Grand", "nom Professeur Cerise"]);
  });

  it("forgets the characters of a player who leaves the table, and those of a deleted account", async () => {
    await call("leave_table", player.token, tableId);
    expect(((await call("list_table_characters", master.token, tableId)) as Listed[]).map((character) => character.id)).not.toContain(hero.id);
    await expect(call("master_update_character", master.token, tableId, hero.id, { ptdr: 1 }))
      .rejects.toThrow("Seul un meneur d'une table où joue ce personnage peut changer ses chiffres.");
    await call("delete_account", player.token);
    expect(await base.admin("select count(*)::int as n from public.characters where user_id = $1", [player.user.id])).toEqual([{ n: 0 }]);
    expect(await base.admin("select count(*)::int as n from public.character_pokemon where id = $1", [hero.pokemon[0].id])).toEqual([{ n: 0 }]);
  });
});
