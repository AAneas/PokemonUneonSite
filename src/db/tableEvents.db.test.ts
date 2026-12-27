import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hpAtLevel } from "../domain/rules/stats";
import { openTestDatabase, type TestDatabase } from "./testDatabase";

/**
 * The journal of the tables and the second part of the sheet (migration 0010), with the role of the public key only,
 * as a story: a game master, a player and another player of the table, a stranger to it.
 */

type Opened = { token: string; user: { id: string } };
type Pokemon = { id: string; formId: string; level: number; hp: number | null; status: string | null; slot: number | null };
type Character = { id: string; capstick?: boolean; levelUpLockedIn?: string[]; pokemon: Pokemon[] };
type TableEvent = {
  id: number; tableId: string; type: string; secret: boolean; authorId: string; authorName: string; characterId: string | null;
  payload: Record<string, unknown>;
};

let base: TestDatabase;
const call = (name: string, ...values: unknown[]) => base.call(name, ...values);
const MOVES = { 1: ["Charge"], 2: ["Charge"], 5: ["Charge"] };

describe("the journal of the tables (migration 0010)", () => {
  let master: Opened;
  let player: Opened;
  let other: Opened;
  let stranger: Opened;
  let tableId: string;
  let secondTable: string;
  let hero: Character;
  let bulbi: Pokemon;
  let motisma: Pokemon;
  let hpNow: number | null = null;
  const base_hp = async (form: string) => Number((await base.admin("select base_hp from public.pokemon_forms where form_id = $1", [form]))[0].base_hp);
  const events = async (who: Opened, after = 0, table: string | null = null) => (await call("list_table_events", who.token, after, table)) as TableEvent[];

  beforeAll(async () => {
    base = await openTestDatabase();
    master = (await call("sign_up", "Meneuse", "")) as Opened;
    player = (await call("sign_up", "Joueur", "")) as Opened;
    other = (await call("sign_up", "Autre", "")) as Opened;
    stranger = (await call("sign_up", "Inconnu", "")) as Opened;
    const table = (await call("create_table", master.token, "Uneon")) as { id: string; inviteCode: string };
    tableId = table.id;
    await call("join_table", player.token, table.inviteCode);
    await call("join_table", other.token, table.inviteCode);
    const second = (await call("create_table", stranger.token, "Ailleurs")) as { id: string; inviteCode: string };
    secondTable = second.id;
    await call("join_table", player.token, second.inviteCode);
    const draft = (await call("create_character", player.token, false, tableId)) as { id: string };
    await call("save_character", player.token, draft.id, { name: "Iris", tableId, starter: { pokemonId: "U1", region: "Uneon", sex: "f" } });
    hero = (await call("complete_character", player.token, draft.id, MOVES)) as Character;
    bulbi = hero.pokemon[0];
    await call("set_character_table", player.token, hero.id, secondTable, true);
  });
  afterAll(async () => {
    await base.close();
  });

  it("keeps its table and inner functions closed to the public key", async () => {
    await expect(base.query("select * from public.table_events")).rejects.toThrow("permission denied");
    for (const table of ["illustration_keywords", "pokemon_forms", "allowed_evolutions"]) {
      await expect(base.query(`select * from public.${table}`)).rejects.toThrow("permission denied");
    }
    for (const inner of ["character_tables(null)", "masters_any_table_of(null, null)", "event_label('\"x\"')",
      "log_character_event(null, null, null, 'heal', '{}')", "max_hp(45, 5)", "hp_at_level(1, 'U1', 1, 2)"]) {
      await expect(base.query(`select public.${inner}`)).rejects.toThrow("permission denied");
    }
  });

  it("rolls the dice of the sheet in front of the table, and in secret for a game master only", async () => {
    const rolled = (await call("roll_dice", player.token, tableId, hero.id, 20, "", false)) as TableEvent;
    expect(rolled).toMatchObject({ tableId, type: "dice", secret: false, payload: { sides: 20, characterName: "Iris" } });
    expect(rolled.payload.value).toBeGreaterThanOrEqual(1);
    expect(rolled.payload.value).toBeLessThanOrEqual(20);
    await expect(call("roll_dice", player.token, tableId, hero.id, 20, "", true)).rejects.toThrow("Seul un meneur lance les dés en secret.");
    await expect(call("roll_dice", player.token, null, hero.id, 20, "", false)).rejects.toThrow("Ce personnage joue à une table : ses dés y sont lancés.");
    await expect(call("roll_dice", player.token, tableId, hero.id, 1, "", false)).rejects.toThrow("Un dé a de 2 à 100 000 faces.");
    await expect(call("roll_dice", other.token, tableId, hero.id, 6, "", false)).rejects.toThrow("Seul son joueur, ou un meneur de la table, lance les dés d'un personnage.");
    await expect(call("roll_dice", stranger.token, tableId, hero.id, 6, "", false)).rejects.toThrow("Vous n'êtes pas membre de cette table.");
    const secret = (await call("roll_dice", master.token, tableId, hero.id, 1000, "chromaticité", true)) as TableEvent;
    expect(secret).toMatchObject({ secret: true, payload: { sides: 1000, label: "chromaticité" } });

    // The other player sees the roll of the player, not the secret one; the game master sees both.
    expect((await events(other)).map((event) => [event.type, event.secret, event.authorName])).toEqual([["dice", false, "Joueur"]]);
    expect((await events(master)).map((event) => event.secret)).toEqual([false, true]);
    expect(await events(master, secret.id)).toEqual([]);
    expect(await events(stranger, 0, tableId)).toEqual([]);
  });

  it("rolls the dice of a character who plays nowhere for its player alone, noted nowhere", async () => {
    const draft = (await call("create_character", other.token, false, null)) as { id: string };
    await call("save_character", other.token, draft.id, { name: "Seul", starter: { pokemonId: "U4", region: "Uneon" } });
    await call("complete_character", other.token, draft.id, MOVES);
    const rolled = (await call("roll_dice", other.token, null, draft.id, 100, "capture", false)) as TableEvent;
    expect(rolled).toMatchObject({ id: null, tableId: null, payload: { sides: 100, label: "capture" } });
    await expect(call("roll_dice", master.token, null, draft.id, 100, "", false)).rejects.toThrow("Seul son joueur lance les dés d'un personnage sans table.");
  });

  it("lets the player and the game masters raise the whole team by one level, the HP kept in share, noted in every table", async () => {
    await expect(call("level_up_team", other.token, tableId, hero.id, 1, {})).rejects.toThrow("Seul son joueur, ou un meneur d'une de ses tables");
    await expect(call("level_up_team", player.token, null, hero.id, 2, {})).rejects.toThrow("Le niveau change d'un seul cran à la fois.");
    const base = (await base_hp("U1"));
    await call("set_pokemon_hp", master.token, tableId, bulbi.id, 10, "Bulbizarre");
    const raised = (await call("level_up_team", player.token, null, hero.id, 1, { [bulbi.id]: "Bulbizarre" })) as Character;
    const share = (hp: number, from: number, to: number) => Math.min(hpAtLevel(base, to), Math.round((hp * hpAtLevel(base, to)) / hpAtLevel(base, from)));
    const first = share(10, bulbi.level, bulbi.level + 1);
    expect(raised.pokemon[0]).toMatchObject({ level: bulbi.level + 1, hp: first });
    // Only a game master takes the team back down.
    await expect(call("level_up_team", player.token, null, hero.id, -1, {})).rejects.toThrow("Seul un meneur d'une de ses tables fait redescendre une équipe de niveau.");
    const down = (await call("level_up_team", master.token, tableId, hero.id, -1, {})) as Character;
    expect(down.pokemon[0]).toMatchObject({ level: bulbi.level, hp: share(first, bulbi.level + 1, bulbi.level) });
    const again = (await call("level_up_team", master.token, tableId, hero.id, 1, {})) as Character;
    expect(again.pokemon[0].level).toBe(bulbi.level + 1);
    hpNow = again.pokemon[0].hp;

    const inSecond = (await events(stranger, 0, secondTable)).filter((event) => event.type === "level_up");
    expect(inSecond.map((event) => event.payload)).toEqual([
      { characterName: "Iris", delta: 1, pokemon: [{ id: bulbi.id, label: "Bulbizarre", level: bulbi.level + 1 }] },
      { characterName: "Iris", delta: -1, fromTable: "Uneon", pokemon: [{ id: bulbi.id, label: "U1", level: bulbi.level }] },
      { characterName: "Iris", delta: 1, fromTable: "Uneon", pokemon: [{ id: bulbi.id, label: "U1", level: bulbi.level + 1 }] },
    ]);
  });

  it("lets a game master undo a rise from the journal, or give a precise level, noted in it", async () => {
    const rise = (await events(master, 0, tableId)).filter((event) => event.type === "level_up").at(-1)!;
    await expect(call("undo_level_up", player.token, rise.id)).rejects.toThrow("Seul un meneur de la table annule une montée de niveau.");
    const undone = (await call("undo_level_up", master.token, rise.id)) as Character;
    expect(undone.pokemon[0].level).toBe(bulbi.level);
    await expect(call("undo_level_up", master.token, rise.id)).rejects.toThrow("Cette montée de niveau est déjà annulée.");
    const after = (await events(stranger, 0, secondTable)).filter((event) => event.type === "level_up");
    expect(after.at(-2)!.payload).toMatchObject({ undone: true });
    expect(after.at(-1)!.payload).toMatchObject({ delta: -1, undoes: expect.any(Number), pokemon: [{ level: bulbi.level }] });

    await expect(call("set_pokemon_level", player.token, tableId, bulbi.id, 9, "")).rejects.toThrow("Seul un meneur d'une table où joue le personnage corrige le niveau");
    await expect(call("set_pokemon_level", master.token, tableId, bulbi.id, 0, "")).rejects.toThrow("Le niveau doit être un nombre entier de 1 à 1000.");
    expect(await call("set_pokemon_level", master.token, tableId, bulbi.id, bulbi.level + 1, "Bulbi")).toMatchObject({ level: bulbi.level + 1 });
    expect((await events(other, 0, tableId)).at(-1)).toMatchObject({ type: "level", payload: { label: "Bulbi", from: bulbi.level, to: bulbi.level + 1 } });
    hpNow = ((await call("list_characters", player.token)) as Character[])[0].pokemon[0].hp;
  });

  it("shows the HP in numbers to game masters only, and lets them heal a team or the whole table", async () => {
    await expect(call("set_pokemon_hp", player.token, tableId, bulbi.id, 99, "")).rejects.toThrow("Seul un meneur d'une table où joue le personnage change les PV de ses Pokémon.");
    await call("set_pokemon_hp", master.token, tableId, bulbi.id, 4, "Bulbi");
    const hpOf = (list: TableEvent[]) => list.filter((event) => event.type === "hp").at(-1)?.payload;
    expect(hpOf(await events(master, 0, tableId))).toEqual({ characterName: "Iris", label: "Bulbi", from: hpNow, to: 4 });
    expect(hpOf(await events(other, 0, tableId))).toEqual({ characterName: "Iris", label: "Bulbi" });

    await base.call("update_pokemon", master.token, tableId, bulbi.id, { status: "Brûlure" });
    await expect(call("heal_team", player.token, tableId, hero.id)).rejects.toThrow("Seul un meneur d'une table où joue le personnage soigne son équipe.");
    const healed = (await call("heal_team", master.token, tableId, hero.id)) as Character;
    expect(healed.pokemon[0]).toMatchObject({ hp: null, status: null });

    await call("set_pokemon_hp", master.token, tableId, bulbi.id, 2, "");
    await expect(call("heal_table", player.token, tableId)).rejects.toThrow("Seul un meneur de la table la soigne.");
    expect(await call("heal_table", master.token, tableId)).toBe(1);
    const [character] = (await call("list_characters", player.token)) as Character[];
    expect(character.pokemon[0].hp).toBeNull();
    expect((await events(other, 0, tableId)).at(-1)).toMatchObject({ type: "heal_table", payload: { count: 1 } });
  });

  it("lets the player make a Pokémon evolve within its line once the level is reached, a game master freely", async () => {
    await expect(call("evolve_pokemon", other.token, tableId, bulbi.id, "U2", "Bulbizarre", "Herbizarre")).rejects.toThrow("Seul son dresseur");
    await expect(call("evolve_pokemon", player.token, null, bulbi.id, "../x", "", "")).rejects.toThrow("Forme inconnue.");
    // Bulbizarre evolves at level 16: not before, and only into Herbizarre.
    const notYet = "Ce Pokémon ne peut pas évoluer ainsi : seulement dans sa lignée, une fois le niveau atteint.";
    await expect(call("evolve_pokemon", player.token, null, bulbi.id, "U2", "Bulbizarre", "Herbizarre")).rejects.toThrow(notYet);
    await call("update_pokemon", master.token, tableId, bulbi.id, { level: 16 });
    await expect(call("evolve_pokemon", player.token, null, bulbi.id, "U5", "Bulbizarre", "Reptincel")).rejects.toThrow(notYet);
    expect(await call("evolve_pokemon", player.token, null, bulbi.id, "U2", "Bulbizarre", "Herbizarre")).toMatchObject({ formId: "U2" });
    expect((await events(other, 0, tableId)).at(-1)).toMatchObject({
      type: "evolution", authorName: "Joueur", characterId: hero.id, payload: { characterName: "Iris", from: "Bulbizarre", to: "Herbizarre" },
    });
    // A game master is free: back to Bulbizarre.
    expect(await call("evolve_pokemon", master.token, tableId, bulbi.id, "U1", "Herbizarre", "Bulbizarre")).toMatchObject({ formId: "U1" });
  });

  it("keeps the discoveries of a table, ticked by its game masters", async () => {
    await expect(call("set_table_discovery", player.token, tableId, "sinnoh", true)).rejects.toThrow("Seul un meneur de la table coche ses découvertes.");
    await expect(call("set_table_discovery", master.token, tableId, "kanto", true)).rejects.toThrow("Découverte inconnue.");
    await call("set_table_discovery", master.token, tableId, "sinnoh", true);
    await call("set_table_discovery", master.token, tableId, "sinnoh", true);
    expect(await call("set_table_discovery", master.token, tableId, "U328K", true)).toMatchObject({ discoveries: ["U328K", "sinnoh"] });
    expect(await call("set_table_discovery", master.token, tableId, "sinnoh", false)).toMatchObject({ discoveries: ["U328K"] });
  });

  it("lets a game master turn off the rise of the whole team, player by player (questionnaire 80)", async () => {
    await expect(call("set_team_level_up", player.token, tableId, player.user.id, false)).rejects.toThrow("Seul un meneur de la table");
    await call("set_team_level_up", master.token, tableId, player.user.id, false);
    expect(await call("list_characters", player.token)).toEqual(expect.arrayContaining([expect.objectContaining({ id: hero.id, levelUpLockedIn: [tableId] })]));
    await expect(call("level_up_team", player.token, null, hero.id, 1, {})).rejects.toThrow("Un meneur de votre table a désactivé la montée de niveau de toute l'équipe.");
    // The game master still raises it.
    await call("level_up_team", master.token, tableId, hero.id, 1, {});
    await call("level_up_team", master.token, tableId, hero.id, -1, {});
    await call("set_team_level_up", master.token, tableId, player.user.id, true);
    expect(((await call("list_characters", player.token)) as Character[]).find((item) => item.id === hero.id)?.levelUpLockedIn).toEqual([]);
  });

  it("gives the Capstick to a character, ticked by a game master of one of its tables", async () => {
    expect(hero).toMatchObject({ capstick: false });
    await expect(call("master_update_character", player.token, tableId, hero.id, { capstick: true })).rejects.toThrow("Seul un meneur");
    expect(await call("master_update_character", master.token, tableId, hero.id, { capstick: true })).toMatchObject({ capstick: true });
  });

  it("gives the forms of each title, and a title « ??? » no more, but leaves it to a character who already holds it", async () => {
    expect(await base.admin("select feminine, inclusive, disabled from public.trainer_titles where name = 'Éleveur'"))
      .toEqual([{ feminine: "Éleveuse", inclusive: "Éleveur·se", disabled: false }]);
    expect(await base.admin("select count(*)::integer as n from public.trainer_titles where feminine is null")).toEqual([{ n: 0 }]);
    // The five of the workbook of the protagonists (questionnaire 90), Richard with its effect in numbers.
    expect(await base.admin("select name, feminine, numeric_effect from public.trainer_titles where name in ('Richard', 'Maître Pokémon') order by name"))
      .toEqual([
        { name: "Maître Pokémon", feminine: "Maîtresse Pokémon", numeric_effect: null },
        { name: "Richard", feminine: "Richarde", numeric_effect: { kind: "ptdr_bonus_once", value: 2000 } },
      ]);
    for (const title of ["Partenaire", "artiste"]) {
      await expect(call("master_update_character", master.token, tableId, hero.id, { title })).rejects.toThrow("Ce titre n'est pas encore disponible.");
    }
    // Given before the 0010: saving the sheet again keeps it.
    await base.admin("update public.characters set title = 'Partenaire' where id = $1", [hero.id]);
    expect(await call("master_update_character", master.token, tableId, hero.id, { title: "Partenaire", ptdr: 2100 }))
      .toMatchObject({ title: "Partenaire", ptdr: 2100 });
    expect(await call("master_update_character", master.token, tableId, hero.id, { title: "Combattant" })).toMatchObject({ title: "Combattant" });
    await expect(call("master_update_character", master.token, tableId, hero.id, { title: "Partenaire" })).rejects.toThrow("Ce titre n'est pas encore disponible.");
  });

  it("gives the 2 000 PtdR of the title Richard when a game master gives it, once per character (questionnaire 93)", async () => {
    type Numbers = { ptdr: number; title: string | null };
    const before = ((await call("master_update_character", master.token, tableId, hero.id, { title: null, ptdr: 2000 })) as Numbers).ptdr;
    expect(before).toBe(2000);
    // Given with the other numbers of the sheet, as the site sends them: the bonus comes on top.
    expect(await call("master_update_character", master.token, tableId, hero.id, { title: "Richard", ptdr: 2000 })).toMatchObject({ title: "Richard", ptdr: 4000 });
    // Saving the sheet again, the title kept, gives nothing more; nor taking it away and giving it again.
    expect(await call("master_update_character", master.token, tableId, hero.id, { title: "Richard", ptdr: 4000 })).toMatchObject({ ptdr: 4000 });
    await call("master_update_character", master.token, tableId, hero.id, { title: "Combattant" });
    expect(await call("master_update_character", master.token, tableId, hero.id, { title: "richard" })).toMatchObject({ ptdr: 4000 });
    expect(await base.admin("select title_bonuses from public.characters where id = $1", [hero.id])).toEqual([{ title_bonuses: ["Richard"] }]);
    await call("master_update_character", master.token, tableId, hero.id, { title: null, ptdr: 2000 });
  });

  it("turns the height written in words of the old sheets into centimetres, when it reads so", async () => {
    const migration = readFileSync(fileURLToPath(new URL("../../supabase/migrations/0010_journal_des_tables.sql", import.meta.url)), "utf8");
    const rewrite = migration.match(/^update public\.characters set sheet = public\.clean_character_sheet\([\s\S]*?;$/m)?.[0];
    expect(rewrite).toBeDefined();
    const written: Record<string, number | null> = {
      "160": 160, "175 cm": 175, "1m60": 160, "1 m 72": 172, "1,6 m": 160, "1.85": 185, "2 m": 200, "1m": 100,
      "grand": null, "12": null, "3m10": null, "": null,
    };
    const ids: Record<string, string> = {};
    for (const height of Object.keys(written)) {
      const [row] = await base.admin("insert into public.characters (user_id, draft, sheet) values ($1, false, $2) returning id",
        [player.user.id, { name: "Ancien", height, encounter: "Un jour", story: "Avant" }]);
      ids[height] = String(row.id);
    }
    await base.admin(rewrite!);
    for (const [height, cm] of Object.entries(written)) {
      const [row] = await base.admin("select sheet from public.characters where id = $1", [ids[height]]);
      const sheet = row.sheet as Record<string, unknown>;
      expect([height, sheet.heightCm]).toEqual([height, cm]);
      expect(sheet).not.toHaveProperty("height");
      expect(sheet.story).toBe("Avant\n\nUn jour");
    }
  });

  it("keeps the sheet without the removed fields, and lets a game master force the 777 of their first Pokémon, then refuse the shiny", async () => {
    const draft = (await call("create_character", master.token, true, tableId)) as { id: string };
    const saved = (await call("save_character", master.token, draft.id, {
      name: "Pnj", height: "1,40 m", encounter: "Un jour", origin: "etrangere", story: "Il était une fois",
      tableId, starter: { pokemonId: "U479", region: "Uneon", shiny: true },
    })) as { sheet: Record<string, unknown> };
    expect(Object.keys(saved.sheet).sort()).toEqual(["age", "gender", "heightCm", "illustration", "name", "nuzlocke", "shell", "starter", "story", "tableId"]);
    // The height: a whole number of centimetres from 50 to 250 (the old text is gone).
    expect(saved.sheet.heightCm).toBeNull();
    expect(saved.sheet).toMatchObject({ shell: "v1", starter: { pokemonId: "U479", shiny: true } });
    const done = (await call("complete_character", master.token, draft.id, { 1: ["Charge"], 2: ["Charge"], 5: ["Frotte-Frimousse", "Charge"] })) as Character;
    expect(done.pokemon[0]).toMatchObject({ formId: "U479", shiny: true });
    // Forced like a 777 at the d1000 (Q78): refused like any other.
    await call("refuse_shiny", master.token, done.pokemon[0].id);
    motisma = done.pokemon[0];
    // Made shiny again from the sheet, by a game master of one of its tables.
    expect(await call("update_pokemon", master.token, tableId, motisma.id, { shiny: true })).toMatchObject({ shiny: true });
  });

  it("lets Motisma change its form out of a fight, its moves kept for each form", async () => {
    await expect(call("change_pokemon_form", player.token, null, motisma.id, "U479F", [])).rejects.toThrow("Seul le dresseur de ce Pokémon");
    await expect(call("change_pokemon_form", master.token, null, bulbi.id, "U479F", [])).rejects.toThrow("Seul le dresseur de ce Pokémon");
    await expect(call("change_pokemon_form", master.token, null, motisma.id, "U4", [])).rejects.toThrow("Ce Pokémon ne change pas de forme ainsi.");
    const course = (await call("change_pokemon_form", master.token, null, motisma.id, "U479F", ["Danse Flammes", "Charge"])) as Pokemon & { moves: string[] };
    expect(course).toMatchObject({ formId: "U479F", moves: ["Danse Flammes", "Charge"] });
    const back = (await call("change_pokemon_form", master.token, null, motisma.id, "U479", ["Charge"])) as Pokemon & { moves: string[] };
    expect(back.moves).toEqual(["Frotte-Frimousse", "Charge"]);
    const again = (await call("change_pokemon_form", master.token, null, motisma.id, "U479F", [])) as Pokemon & { moves: string[] };
    expect(again.moves).toEqual(["Danse Flammes", "Charge"]);
  });

  it("lets the game masters give keywords to the proposed illustrations", async () => {
    const ref = "drive:1LYoICWsIbZUGAk6dLdM9x1cdOYjVE051";
    await expect(call("set_illustration_keywords", player.token, ref, ["duo"])).rejects.toThrow("Seul un meneur donne des mots-clés aux illustrations.");
    await expect(call("set_illustration_keywords", master.token, "https://x", ["duo"])).rejects.toThrow("Illustration inconnue.");
    await expect(call("set_illustration_keywords", master.token, ref, ["x".repeat(31)])).rejects.toThrow("Un mot-clé a 30 caractères au plus.");
    expect(await call("set_illustration_keywords", master.token, ref, [" Duo ", "plage", "duo", ""])).toEqual(["duo", "plage"]);
    expect(await call("list_illustrations", player.token)).toMatchObject({ keywords: { [ref]: ["duo", "plage"] } });
  });
});
