import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hpAtLevel } from "../domain/rules/stats";
import { pointChanges } from "../restorePoint/changes";
import type { RestorePointView } from "../types";
import { openTestDatabase, type TestDatabase } from "./testDatabase";

/**
 * Migration 0011, with the role of the public key only, as a story: a game master, two players of the table and a
 * stranger to it. The sex of the first Pokémon, the export of a table to the spreadsheet, the changes of species
 * accepted by « Appliquer » (and refused afterwards), those of a game master for their tables, and the restore points.
 */

type Opened = { token: string; user: { id: string } };
type Pokemon = { id: string; formId: string; nickname: string; sex: string | null; level: number; hp: number | null };
type Character = { id: string; sheet: { name: string }; tableIds: string[]; activeIn: string[]; pokemon: Pokemon[] };
type Table = { id: string; inviteCode: string; scenario: string; discoveries: string[] };
type Suggestion = { id: string; text: string; status: string; answer: string | null; speciesChange: { pokemonId: string; changes: Record<string, unknown> } | null; appliedAt: string | null };
type RestorePoint = { id: number; tableId: string; reason: string; payload: Record<string, unknown>; createdAt: string };
type TableEvent = { id: number; type: string; authorId: string; payload: Record<string, unknown> };

let base: TestDatabase;
const call = (name: string, ...values: unknown[]) => base.call(name, ...values);
const MOVES = { 1: ["Charge"], 2: ["Charge"], 5: ["Charge"] };

describe("migration 0011", () => {
  let master: Opened;
  let player: Opened;
  let other: Opened;
  let stranger: Opened;
  let table: Table;
  let hero: Character;

  const suggestions = async (who: Opened) => (await call("list_suggestions", who.token)) as Suggestion[];
  const points = async () => (await call("list_restore_points", master.token, table.id)) as RestorePoint[];
  const charactersOf = async (who: Opened) => (await call("list_characters", who.token)) as Character[];
  /** A character of `who` made for the table, with a first Pokémon. */
  async function create(who: Opened, name: string, starter: Record<string, unknown>, tableId: string | null = table.id) {
    const draft = (await call("create_character", who.token, false, tableId)) as { id: string };
    await call("save_character", who.token, draft.id, { name, tableId, starter });
    return (await call("complete_character", who.token, draft.id, MOVES)) as Character;
  }

  beforeAll(async () => {
    base = await openTestDatabase();
    master = (await call("sign_up", "Meneuse", "")) as Opened;
    player = (await call("sign_up", "Joueur", "")) as Opened;
    other = (await call("sign_up", "Autre", "")) as Opened;
    stranger = (await call("sign_up", "Inconnu", "")) as Opened;
    table = (await call("create_table", master.token, "Uneon")) as Table;
    await call("join_table", player.token, table.inviteCode);
    await call("join_table", other.token, table.inviteCode);
    // Someone else masters a table too: a game master of the site, a stranger to this table.
    await call("create_table", stranger.token, "Ailleurs");
  });
  afterAll(async () => {
    await base.close();
  });

  it("keeps its tables and inner functions closed to the public key", async () => {
    for (const name of ["species_overrides", "restore_points"]) {
      await expect(base.query(`select * from public.${name}`)).rejects.toThrow("permission denied");
    }
    for (const inner of ["clean_species_changes('{}')", "species_overrides_json()", "table_snapshot(null)", "add_restore_point(null, 'restore', '{}')",
      "add_character_to_table(null, null, null)", "hp_at_level(1, 'U1', 1, 2)"]) {
      await expect(base.query(`select public.${inner}`)).rejects.toThrow("permission denied");
    }
  });

  it("always gives the first Pokémon a sex: the one sent, or one drawn by the database", async () => {
    hero = await create(player, "Iris", { pokemonId: "U1", sex: "f" });
    expect(hero.pokemon[0].sex).toBe("f");
    const drawn = new Set<string | null>();
    for (let index = 0; index < 12; index += 1) {
      const made = await create(other, `Essai ${index}`, { pokemonId: "U4" }, null);
      drawn.add(made.pokemon[0].sex);
    }
    // Never without a sex; twelve draws all alike would be one chance in two thousand.
    expect([...drawn].sort()).toEqual(["f", "m"]);
  });

  it("exports a table for its game masters only: the table, and its characters whole", async () => {
    const refusal = "Seul un meneur de la table peut l'exporter vers le tableur.";
    await expect(call("export_table", player.token, table.id)).rejects.toThrow(refusal);
    // A game master of another table is not one of this table.
    await expect(call("export_table", stranger.token, table.id)).rejects.toThrow(refusal);
    await expect(call("export_table", "jeton-inconnu", table.id)).rejects.toThrow();

    const second = await create(other, "Zoé", { pokemonId: "U7", sex: "m" });
    const exported = (await call("export_table", master.token, table.id)) as { table: Table; characters: Character[] };
    expect(exported.table).toMatchObject({ id: table.id, scenario: "campagne" });
    // In the order of the list of the table: by the pseudonym of the player (Autre, then Joueur).
    expect(exported.characters.map((character) => character.sheet.name)).toEqual(["Zoé", "Iris"]);
    expect(exported.characters[1].pokemon[0]).toMatchObject({ formId: "U1", sex: "f", level: 5 });
    expect(exported.characters[0].id).toBe(second.id);
  });

  it("lets only a game master propose a change of a species, and cleans it", async () => {
    await expect(call("propose_species_change", player.token, "U1", { types: ["Plante", "Fée"] }, "Bulbizarre : Plante, Fée"))
      .rejects.toThrow("Seul un meneur propose une modification d'espèce.");
    const propose = (changes: unknown, id = "U1") => call("propose_species_change", master.token, id, changes, "Modification");
    await expect(propose({ types: ["Plante", "Fée"] }, "U1'; drop table x")).rejects.toThrow("Pokémon inconnu.");
    await expect(propose({})).rejects.toThrow("La modification d'espèce est vide.");
    await expect(propose({ nameFr: "Autre" })).rejects.toThrow("La modification d'espèce est vide.");
    await expect(propose({ types: [] })).rejects.toThrow("Une espèce a un ou deux types.");
    await expect(propose({ types: ["Plante", "Fée", "Eau"] })).rejects.toThrow("Une espèce a un ou deux types.");
    await expect(propose({ types: ["Plante", 3] })).rejects.toThrow("Une espèce a un ou deux types.");
    await expect(propose({ types: ["Plante", " Plante "] })).rejects.toThrow("Les deux types d'une espèce sont différents.");
    await expect(propose({ ability: "x".repeat(201) })).rejects.toThrow("Le talent a 200 caractères au plus.");
    await expect(propose({ description: "x".repeat(2001) })).rejects.toThrow("La description a 2 000 caractères au plus.");
    for (const stats of [[45, 49, 49, 65, 65], [45, 49, 49, 65, 65, "45"], [45, 49, 49, 65, 65, 0], [45, 49, 49, 65, 65, 1000], [45.5, 49, 49, 65, 65, 45]]) {
      await expect(propose({ baseStats: stats })).rejects.toThrow("Les statistiques de base sont six nombres entiers de 1 à 999.");
    }
    await expect(call("propose_species_change", master.token, "U1", { types: ["Plante"] }, "  ")).rejects.toThrow("La proposition est vide.");

    const proposed = (await call("propose_species_change", master.token, "U1",
      { types: [" Plante ", "Fée"], ability: "  Chlorophylle ", baseStats: [60, 49, 49, 65, 65, 45], unknown: true },
      "Modification d'espèce — Bulbizarre (U1)\nTypes : Plante, Poison → Plante, Fée")) as Suggestion;
    expect(proposed).toMatchObject({
      status: "pending", appliedAt: null,
      speciesChange: { pokemonId: "U1", changes: { types: ["Plante", "Fée"], ability: "Chlorophylle", baseStats: [60, 49, 49, 65, 65, 45] } },
    });
    // Anonymous, as every proposal: no column keeps who wrote it (author_key_hash is the print of a key that only the
    // author's browser knows, questionnaire 130).
    const columns = await base.admin("select column_name from information_schema.columns where table_schema = 'public' and table_name = 'suggestions'");
    expect(columns.map((column) => column.column_name).sort()).toEqual(["answer", "answered_at", "applied_at", "attachments", "author_key_hash",
      "category", "created_at", "edited_at", "id", "species_change", "status", "text"]);
  });

  it("shows what a change of a species says to game masters only", async () => {
    const [forMaster] = await suggestions(master);
    expect(forMaster.text).toContain("Types : Plante, Poison → Plante, Fée");
    expect(forMaster.speciesChange?.pokemonId).toBe("U1");
    // A game master of any table reads it: they may apply it.
    expect((await suggestions(stranger))[0].speciesChange?.pokemonId).toBe("U1");
    const [forPlayer] = await suggestions(player);
    expect(forPlayer).toMatchObject({ id: forMaster.id, speciesChange: null, text: "Modification d'espèce proposée par un meneur (détail réservé aux meneurs)." });
  });

  it("accepts a change of a species by « Appliquer » only, for the whole site, once", async () => {
    const [proposal] = await suggestions(master);
    await expect(call("answer_suggestion", master.token, proposal.id, "accepted", ""))
      .rejects.toThrow("Une modification d'espèce se valide par le bouton « Appliquer ».");
    await expect(call("apply_species_change", player.token, proposal.id, "")).rejects.toThrow("Seul un meneur applique une modification d'espèce.");
    await expect(call("apply_species_change", master.token, "00000000-0000-0000-0000-000000000000", "")).rejects.toThrow("Proposition introuvable.");
    const plain = (await call("add_suggestion", player.token, "Ajouter les baies")) as Suggestion;
    await expect(call("apply_species_change", master.token, plain.id, "")).rejects.toThrow("Cette proposition n'est pas une modification d'espèce.");
    expect(await call("load_species_overrides", player.token)).toEqual({});

    // The HP of Bulbizarre before: 10 out of those its base HP give at its level.
    const before = Number((await base.admin("select base_hp from public.pokemon_forms where form_id = 'U1'"))[0].base_hp);
    await call("set_pokemon_hp", master.token, table.id, hero.pokemon[0].id, 10, "Bulbizarre");

    const applied = await call("apply_species_change", master.token, proposal.id, "  Bonne idée ");
    const expected = { U1: { types: ["Plante", "Fée"], ability: "Chlorophylle", baseStats: [60, 49, 49, 65, 65, 45] } };
    expect(applied).toEqual(expected);
    // Everyone signed in reads the changes applied; nobody without a session.
    expect(await call("load_species_overrides", player.token)).toEqual(expected);
    await expect(call("load_species_overrides", "jeton-inconnu")).rejects.toThrow();
    const done = (await suggestions(master)).find((item) => item.id === proposal.id);
    expect(done).toMatchObject({ status: "accepted", answer: "Bonne idée" });
    expect(done?.appliedAt).not.toBeNull();
    expect((await suggestions(player)).find((item) => item.id === proposal.id)?.appliedAt).not.toBeNull();

    await expect(call("apply_species_change", master.token, proposal.id, "")).rejects.toThrow("Cette modification est déjà appliquée.");
    // Its comment may still change.
    await call("answer_suggestion", master.token, proposal.id, "accepted", "Appliquée");
    expect((await suggestions(master)).find((item) => item.id === proposal.id)).toMatchObject({ status: "accepted", answer: "Appliquée" });

    // The base HP of the species changed come before those of the Pokédex when the team rises.
    expect(before).not.toBe(60);
    const level = hero.pokemon[0].level;
    const raised = (await call("level_up_team", player.token, table.id, hero.id, 1, {})) as Character;
    expect(raised.pokemon[0].hp).toBe(Math.min(hpAtLevel(60, level + 1), Math.round((10 * hpAtLevel(60, level + 1)) / hpAtLevel(60, level))));
    // The Pokédex of the database itself is left as it was written.
    expect(Number((await base.admin("select base_hp from public.pokemon_forms where form_id = 'U1'"))[0].base_hp)).toBe(before);
  });

  it("keeps the other fields of a species when a later change is applied, and still refuses and answers the plain proposals", async () => {
    const later = (await call("propose_species_change", master.token, "U1", { description: " Une graine sur le dos. ", ability: null }, "Description")) as Suggestion;
    await call("answer_suggestion", master.token, later.id, "refused", "Pas maintenant");
    // Refused, then applied after all.
    expect(await call("apply_species_change", stranger.token, later.id, "")).toEqual({
      U1: { types: ["Plante", "Fée"], ability: null, baseStats: [60, 49, 49, 65, 65, 45], description: "Une graine sur le dos." },
    });
    const plain = (await suggestions(master)).find((item) => item.text === "Ajouter les baies") as Suggestion;
    await call("answer_suggestion", master.token, plain.id, "accepted", "");
    await call("answer_suggestion", master.token, plain.id, "refused", "");
    expect((await suggestions(player)).find((item) => item.id === plain.id)).toMatchObject({ status: "refused", speciesChange: null, appliedAt: null });
  });

  it("takes a change already applied away from the species when it is refused, the changes still applied staying", async () => {
    const listed = await suggestions(master);
    const first = listed.find((item) => item.text.startsWith("Modification d'espèce — Bulbizarre")) as Suggestion;
    const later = listed.find((item) => item.text === "Description") as Suggestion;
    await expect(call("answer_suggestion", player.token, first.id, "refused", "")).rejects.toThrow("Seul un meneur répond à une proposition.");
    await call("answer_suggestion", master.token, first.id, "refused", "Finalement non");
    // What the later one says stays: the description, and no talent.
    expect(await call("load_species_overrides", player.token)).toEqual({ U1: { ability: null, description: "Une graine sur le dos." } });
    expect((await suggestions(master)).find((item) => item.id === first.id)).toMatchObject({ status: "refused", appliedAt: null, answer: "Finalement non" });
    // Applied again, it comes after the other one, in the order in which they were applied.
    await call("apply_species_change", master.token, first.id, "");
    expect(await call("load_species_overrides", player.token)).toEqual({
      U1: { types: ["Plante", "Fée"], ability: "Chlorophylle", baseStats: [60, 49, 49, 65, 65, 45], description: "Une graine sur le dos." },
    });
    // Both refused: the species is the one of the Pokédex again.
    await call("answer_suggestion", master.token, first.id, "refused", "");
    await call("answer_suggestion", stranger.token, later.id, "refused", "");
    expect(await call("load_species_overrides", player.token)).toEqual({});
    expect(await base.admin("select * from public.species_overrides")).toEqual([]);
  });

  it("makes a restore point before a character comes, leaves, evolves or is deleted, for the game masters of the table only", async () => {
    await expect(call("list_restore_points", player.token, table.id)).rejects.toThrow("Seul un meneur de la table voit ses points de restauration.");
    await expect(call("list_restore_points", stranger.token, table.id)).rejects.toThrow("Seul un meneur de la table voit ses points de restauration.");
    // The two characters made for the table so far, the latest first.
    expect((await points()).map((point) => [point.reason, point.payload.characterName])).toEqual([["character_added", "Zoé"], ["character_added", "Iris"]]);

    await call("evolve_pokemon", master.token, table.id, hero.pokemon[0].id, "U2", "Bulbizarre", "Herbizarre");
    await call("set_character_table", player.token, hero.id, table.id, false);
    // Leaving a table it does not play in makes no point; coming back does.
    await call("set_character_table", player.token, hero.id, table.id, false);
    await call("set_character_table", player.token, hero.id, table.id, true);
    await call("set_character_table", player.token, hero.id, table.id, true);
    const zoe = (await charactersOf(other)).find((character) => character.sheet.name === "Zoé") as Character;
    await call("delete_character", other.token, zoe.id);
    await expect(call("delete_character", other.token, zoe.id)).rejects.toThrow("Personnage introuvable.");
    const listed = await points();
    expect(listed.map((point) => point.reason)).toEqual(["character_deleted", "character_added", "character_removed", "evolution", "character_added", "character_added"]);
    expect(listed[3].payload).toEqual({ characterName: "Iris", from: "Bulbizarre", to: "Herbizarre" });
    expect(listed[0].payload).toEqual({ characterName: "Zoé" });
    expect(listed.every((point) => point.tableId === table.id)).toBe(true);
  });

  it("goes back to a restore point: the table, its characters as they were then, a deleted one too, noted in its journal", async () => {
    // The point before Iris left: she played there, and was the active character of her player; Zoé played there too.
    const point = (await points()).find((item) => item.reason === "character_removed") as RestorePoint;
    // Since then: Iris came back and Zoé was deleted; the table changes its scenario, a discovery, the rise of level of
    // a player; a new character.
    await call("set_table_scenario", master.token, table.id, "prologue1");
    await call("set_table_discovery", master.token, table.id, "sinnoh", true);
    await call("set_team_level_up", master.token, table.id, player.user.id, false);
    const late = await create(other, "Tardif", { pokemonId: "U4", sex: "m" });
    expect(late.tableIds).toEqual([table.id]);
    // And Iris: her sheet, her PtdR, her team.
    const then = (await base.admin("select ptdr, sheet from public.characters where id = $1", [hero.id]))[0];
    const herbizarre = hero.pokemon[0].id;
    await call("save_character", player.token, hero.id, { ...(then.sheet as object), name: "Iris la Grande" });
    await call("master_update_character", master.token, table.id, hero.id, { ptdr: 1234 });
    await call("update_pokemon", player.token, table.id, herbizarre, { nickname: "Bulbi" });
    await call("set_pokemon_level", master.token, table.id, herbizarre, 30, "Herbizarre");
    await call("set_active_character", player.token, table.id, null);

    // Explored first (migration 0019), by a game master of the table only: the table then, and now; nothing changes.
    const refusal = "Seul un meneur de la table peut explorer un point de restauration.";
    await expect(call("view_restore_point", player.token, point.id)).rejects.toThrow(refusal);
    await expect(call("view_restore_point", stranger.token, point.id)).rejects.toThrow(refusal);
    await expect(call("view_restore_point", master.token, 999999)).rejects.toThrow("Point de restauration introuvable.");
    // Deleting one (migration 0020): by a game master of the table too, and it alone goes.
    const refused = "Seul un meneur de la table peut supprimer un point de restauration.";
    await expect(call("delete_restore_point", player.token, point.id)).rejects.toThrow(refused);
    await expect(call("delete_restore_point", stranger.token, point.id)).rejects.toThrow(refused);
    await expect(call("delete_restore_point", master.token, 999999)).rejects.toThrow("Point de restauration introuvable.");
    const all = await points();
    const gone = all.find((one) => one.id !== point.id)!;
    await call("delete_restore_point", master.token, gone.id);
    expect((await points()).map((one) => one.id)).toEqual(all.filter((one) => one.id !== gone.id).map((one) => one.id));
    const saved = JSON.stringify(await points());
    const view = (await call("view_restore_point", master.token, point.id)) as RestorePointView;
    expect(JSON.stringify(await points())).toBe(saved);
    expect(view.before).toMatchObject({ scenario: "campagne", discoveries: [] });
    expect(view.now).toMatchObject({ scenario: "prologue1", discoveries: ["sinnoh"] });
    // A character as the site reads one everywhere else, with its bag and its Pokédex.
    const irisNow = view.now.characters.find((character) => character.id === hero.id)!;
    const { campRequest: _camp, spice: _spice, pcOrder: _pcOrder, updatedAt: _updated, moment: _moment, restingIn: _resting, mealIn: _meal, ...read } = (await charactersOf(player))[0] as unknown as Record<string, unknown>;
    expect(irisNow).toMatchObject(read);
    expect(irisNow.pokedex).toContainEqual({ pokemonId: "U2", seen: false, owned: true, shiny: false });
    expect(pointChanges(view, (formId) => formId).map((change) => change.text)).toEqual([
      "Scénario : Campagne (niveau 5) → Prologue 1 (niveau 2)",
      // The table never moved: it is where its scenario begins (migration 0021).
      "Zone : 🌿 Bourg Saint Fines-Herbes → 🌃 Cité Les Viseurs",
      // Nor did its clock: it is the hour its scenario begins at (migration 0026).
      "Heure : Jour 1, 7 h → Jour 1, 14 h",
      "La table est allée à Sinnoh (formes de Sinnoh) : coché",
      "Zoé : ne joue plus à la table",
      "Tardif : joue à la table depuis",
      "Nom : Iris → Iris la Grande",
      "Points de réputation : 2\u202f000 → 1\u202f234",
      "Personnage actif de son joueur : oui → non",
      "Montée de l'équipe permise au joueur : oui → non",
      "U2 : surnom — → Bulbi",
      `U2 : niveau ${hero.pokemon[0].level + 1} → 30`,
      expect.stringMatching(/^U2 : PV \d+ → \d+$/),
    ]);

    await expect(call("restore_table", player.token, point.id)).rejects.toThrow("Seul un meneur de la table peut revenir à un point de restauration.");
    await expect(call("restore_table", stranger.token, point.id)).rejects.toThrow("Seul un meneur de la table peut revenir à un point de restauration.");
    await expect(call("restore_table", master.token, 999999)).rejects.toThrow("Point de restauration introuvable.");

    const restored = (await call("restore_table", master.token, point.id)) as Table;
    expect(restored).toMatchObject({ id: table.id, scenario: "campagne", discoveries: [] });
    const exported = (await call("export_table", master.token, table.id)) as { characters: Character[] };
    // Iris plays there as she did then; Zoé, deleted since, comes back; the character that came since is out.
    expect(exported.characters.map((character) => character.sheet.name)).toEqual(["Zoé", "Iris"]);
    expect(exported.characters[1].activeIn).toEqual([table.id]);
    expect((await charactersOf(other)).find((character) => character.id === late.id)?.tableIds).toEqual([]);
    const { memberships } = (await call("list_tables", master.token)) as { memberships: Array<{ userId: string; teamLevelUp?: boolean }> };
    expect(memberships.find((member) => member.userId === player.user.id)?.teamLevelUp).not.toBe(false);
    // Iris as she was: her sheet, her PtdR, her team (Herbizarre, evolved before the point, at its level of then and
    // without its nickname).
    expect((await base.admin("select ptdr, sheet from public.characters where id = $1", [hero.id]))[0]).toEqual(then);
    expect((await charactersOf(player))[0].pokemon[0]).toMatchObject({ id: herbizarre, formId: "U2", nickname: "", level: hero.pokemon[0].level + 1 });
    // Zoé is her player's again, with her Pokémon.
    const zoe = (await charactersOf(other)).find((character) => character.sheet.name === "Zoé") as Character;
    expect(zoe).toMatchObject({ tableIds: [table.id] });
    expect(zoe.pokemon).toHaveLength(1);
    expect(zoe.pokemon[0]).toMatchObject({ formId: "U7", sex: "m", level: 5 });

    // Noted in the journal, which keeps its other lines; the state before the return is a point too.
    const events = (await call("list_table_events", master.token, 0, table.id)) as TableEvent[];
    expect(events.at(-1)).toMatchObject({ type: "restore", authorId: master.user.id, payload: { reason: "character_removed", pointAt: point.createdAt, point: { characterName: "Iris" } } });
    expect(events.some((event) => event.type === "evolution")).toBe(true);
    const [latest] = await points();
    expect(latest).toMatchObject({ reason: "restore", payload: { pointAt: point.createdAt } });

    // Going back to that point undoes the return: the table and Iris as they were just before it.
    const undone = (await call("restore_table", master.token, latest.id)) as Table;
    expect(undone).toMatchObject({ scenario: "prologue1", discoveries: ["sinnoh"] });
    const again = (await call("export_table", master.token, table.id)) as { characters: Character[] };
    expect(again.characters.map((character) => character.sheet.name).sort()).toEqual(["Iris la Grande", "Tardif"]);
    const grown = again.characters.find((character) => character.sheet.name === "Iris la Grande") as Character;
    // Her player had chosen to play no character there.
    expect(grown.activeIn).toEqual([]);
    expect(grown.pokemon[0]).toMatchObject({ id: herbizarre, nickname: "Bulbi", level: 30 });
    expect((await base.admin("select ptdr from public.characters where id = $1", [hero.id]))[0].ptdr).toBe(1234);
    // A return never deletes a character: Zoé, who did not exist then, stays her player's, out of the table.
    expect((await charactersOf(other)).find((character) => character.id === zoe.id)?.tableIds).toEqual([]);
  });

  it("keeps the last 50 restore points of a table", async () => {
    const before = (await points()).length;
    expect(before).toBeLessThan(50);
    // Iris leaves the table and comes back, again and again: a point each time.
    for (let index = 0; index < 60; index += 1) {
      await call("set_character_table", player.token, hero.id, table.id, index % 2 === 1);
    }
    const listed = await points();
    expect(listed).toHaveLength(50);
    expect(listed[0].reason).toBe("character_added");
    expect(listed[0].id).toBeGreaterThan(listed[49].id);
    const total = Number((await base.admin("select count(*) as count from public.restore_points where table_id = $1", [table.id]))[0].count);
    expect(total).toBe(50);
  });

  it("lets a game master change a species for the tables they master: their accounts see it, and its evolutions hold there", async () => {
    await expect(call("set_master_species_change", player.token, "U2", { ability: "Engrais" })).rejects.toThrow("Seul un meneur modifie une espèce pour ses tables.");
    await expect(call("set_master_species_change", master.token, "U2'; drop table x", { ability: "Engrais" })).rejects.toThrow("Pokémon inconnu.");
    const refusal = "Une évolution mène à un Pokémon, à un niveau de 1 à 1000 ou sans niveau, avec une condition de 200 caractères au plus ; dix au plus.";
    for (const evolutions of [
      "U3", [{ to: "U3", level: 0 }], [{ to: "U3", level: 2.5 }], [{ to: "U3", level: "5" }], [{ to: "U3'; x", level: 5 }], [{ level: 5 }],
      [{ to: "U3", level: 5, condition: "x".repeat(201) }], Array.from({ length: 11 }, () => ({ to: "U3", level: 5 })),
    ]) {
      await expect(call("set_master_species_change", master.token, "U2", { evolutions })).rejects.toThrow(refusal);
    }

    // Herbizarre, brought to level 35: Florizarre from level 32 in the Pokédex.
    const herbizarre = hero.pokemon[0].id;
    await call("set_pokemon_level", master.token, table.id, herbizarre, 35, "Herbizarre");
    const evolve = (to: string) => call("evolve_pokemon", player.token, table.id, herbizarre, to, "Herbizarre", to);
    const lineage = "Ce Pokémon ne peut pas évoluer ainsi : seulement dans sa lignée, une fois le niveau atteint.";

    const changed = { ability: "Engrais", evolutions: [{ to: "U6", level: 40, condition: "Pierre Feu" }, { to: "U9", level: null, condition: null }] };
    expect(await call("set_master_species_change", master.token, "U2",
      { ability: " Engrais ", evolutions: [{ to: "U6", level: 40, condition: " Pierre Feu " }, { to: "U9" }] })).toEqual({ U2: changed });
    expect(await call("load_my_species_changes", master.token)).toEqual({ U2: changed });
    expect(await call("load_my_species_changes", player.token)).toEqual({});
    // The accounts of its tables see the species so; a stranger to them does not.
    expect(await call("load_species_overrides", player.token)).toEqual({ U2: changed });
    expect(await call("load_species_overrides", stranger.token)).toEqual({});
    // Its evolutions take the place of those of the Pokédex at its tables: no Florizarre; Dracaufeu at level 40 only;
    // Tortank by no level, so never by its player.
    for (const to of ["U3", "U6", "U9"]) await expect(evolve(to)).rejects.toThrow(lineage);

    // What a game master of another table changes does not hold here.
    await call("set_master_species_change", stranger.token, "U2", { evolutions: [{ to: "U3", level: 1 }] });
    await expect(evolve("U3")).rejects.toThrow(lineage);
    expect(await call("load_species_overrides", player.token)).toEqual({ U2: changed });
    // Nor what the whole site changes, while a game master of the table changed it for their tables.
    const proposal = (await call("propose_species_change", master.token, "U2", { evolutions: [{ to: "U3", level: 33 }] }, "Florizarre au niveau 33")) as Suggestion;
    await call("apply_species_change", master.token, proposal.id, "");
    await expect(evolve("U3")).rejects.toThrow(lineage);

    // Back to the version of the site: that of the whole site holds, Florizarre at level 33.
    expect(await call("set_master_species_change", master.token, "U2", null)).toEqual({ U2: { evolutions: [{ to: "U3", level: 33, condition: null }] } });
    expect(await call("load_my_species_changes", master.token)).toEqual({});
    expect(await evolve("U3")).toMatchObject({ id: herbizarre, formId: "U3" });
  });

  it("forgets the characters of a deleted account in the restore points, keeps a character deleted alone, and their names in the journal", async () => {
    const leaving = (await call("sign_up", "Partante", "")) as Opened;
    await call("join_table", leaving.token, table.inviteCode);
    const lou = await create(leaving, "Lou", { pokemonId: "U1", sex: "f" });
    const rolled = (await call("roll_dice", leaving.token, table.id, lou.id, 20, "Discrétion", false)) as { id?: number } | null;
    expect(rolled).toBeTruthy();
    // Mia, deleted alone by her player: the point made before it keeps her, and Lou.
    const mia = await create(other, "Mia", { pokemonId: "U4", sex: "f" });
    await call("delete_character", other.token, mia.id);
    const copies = async (sql: string) => Number((await base.admin(sql, [leaving.user.id]))[0].count);
    const ofCharacters = "select count(*) as count from public.restore_points r, jsonb_array_elements(r.snapshot -> 'characters') c where c -> 'row' ->> 'user_id' = $1";
    const ofMembers = "select count(*) as count from public.restore_points r, jsonb_array_elements(r.snapshot -> 'members') m where m ->> 'userId' = $1";
    expect(await copies(ofCharacters)).toBeGreaterThan(0);
    expect(await copies(ofMembers)).toBeGreaterThan(0);

    await call("delete_account", leaving.token);
    // Her character, its sheet and its Pokémon leave every copy, and she the members they keep.
    expect(await copies(ofCharacters)).toBe(0);
    expect(await copies(ofMembers)).toBe(0);
    // Mia stays in the point made before her deletion: a return brings her back.
    const [deleted] = (await points()).filter((point) => point.reason === "character_deleted");
    expect(deleted.payload).toEqual({ characterName: "Mia" });
    const kept = (await base.admin("select snapshot from public.restore_points where id = $1", [deleted.id]))[0].snapshot as { characters: Array<{ row: { sheet: { name: string } } }> };
    expect(kept.characters.map((item) => item.row.sheet.name)).toContain("Mia");
    expect(kept.characters.map((item) => item.row.sheet.name)).not.toContain("Lou");
    // The journal keeps what Lou did, with her name; the account is « Compte supprimé ».
    const journal = (await call("list_table_events", master.token, 0, table.id)) as TableEvent[];
    const louRoll = journal.filter((event) => event.type === "dice" && event.payload.characterName === "Lou");
    expect(louRoll).toHaveLength(1);
    expect(louRoll[0]).toMatchObject({ authorId: null, authorName: "Compte supprimé", characterId: null, payload: { characterName: "Lou", label: "Discrétion" } });
  });
});
