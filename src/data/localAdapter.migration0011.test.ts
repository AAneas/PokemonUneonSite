import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptySheet } from "../domain/character";
import { hpAtLevel } from "../domain/rules/stats";
import { pointChanges } from "../restorePoint/changes";
import type { Character, StarterChoice } from "../types";
import { LocalAdapter, SPECIES_OVERRIDES_KEY } from "./localAdapter";
import { baseHpOf } from "./localRules";

// The export of a table, the changes of species and the restore points in the browser: the same rules and messages
// as supabase/migrations/0011_export_propositions_restauration.sql (src/db/migration0011.db.test.ts tries those).

const MOVES = { 1: ["Charge"], 2: ["Charge"], 5: ["Charge"] };

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

/** A game master, two players of the table, and a game master of another table. */
async function setUp() {
  const adapter = new LocalAdapter();
  const as = async (pseudonyme: string) => { await adapter.signOut(); return adapter.signIn(pseudonyme, ""); };
  const master = await adapter.signUp("Meneuse", "");
  const table = await adapter.createTable(master.id, "Uneon");
  await adapter.signOut();
  const stranger = await adapter.signUp("Inconnu", "");
  await adapter.createTable(stranger.id, "Ailleurs");
  await adapter.signOut();
  const other = await adapter.signUp("Autre", "");
  await adapter.joinTable(other.id, table.inviteCode);
  await adapter.signOut();
  const player = await adapter.signUp("Joueur", "");
  await adapter.joinTable(player.id, table.inviteCode);
  /** A character of the account signed in, made for the table, with a first Pokémon. */
  const create = async (name: string, starter: Partial<StarterChoice> & { pokemonId: string }, tableId: string | null = table.id): Promise<Character> => {
    const draft = await adapter.createCharacter({ tableId });
    await adapter.saveCharacter(draft.id, { ...emptySheet(tableId), name, starter: { nickname: "", sex: null, shiny: false, ...starter } });
    return adapter.completeCharacter(draft.id, MOVES);
  };
  const hero = await create("Iris", { pokemonId: "U1", sex: "f" });
  return { adapter, as, create, table, hero, master, player, other };
}

describe("the first Pokémon and the export of a table of the local adapter", () => {
  it("always gives the first Pokémon a sex: the one sent, or one drawn", async () => {
    const { create, hero } = await setUp();
    expect(hero.pokemon[0].sex).toBe("f");
    vi.spyOn(Math, "random").mockReturnValue(0.2);
    expect((await create("Mâle", { pokemonId: "U4" }, null)).pokemon[0].sex).toBe("m");
    vi.spyOn(Math, "random").mockReturnValue(0.8);
    expect((await create("Femelle", { pokemonId: "U4" }, null)).pokemon[0].sex).toBe("f");
  });

  it("exports a table for its game masters only: the table, and its characters whole", async () => {
    const { adapter, as, create, table, hero } = await setUp();
    const refusal = "Seul un meneur de la table peut l'exporter vers le tableur.";
    await expect(adapter.exportTable(table.id)).rejects.toThrow(refusal);
    // A game master of another table is not one of this table.
    await as("Inconnu");
    await expect(adapter.exportTable(table.id)).rejects.toThrow(refusal);
    await adapter.signOut();
    await expect(adapter.exportTable(table.id)).rejects.toThrow();

    await as("Autre");
    const second = await create("Zoé", { pokemonId: "U7", sex: "m" });
    await as("Meneuse");
    const exported = await adapter.exportTable(table.id);
    expect(exported.table).toMatchObject({ id: table.id, name: "Uneon", scenario: "campagne" });
    // In the order of the list of the table: by the pseudonym of the player (Autre, then Joueur).
    expect(exported.characters.map((character) => character.sheet.name)).toEqual(["Zoé", "Iris"]);
    expect(exported.characters[0].id).toBe(second.id);
    expect(exported.characters[1]).toMatchObject({ id: hero.id, tableIds: [table.id], activeIn: [table.id] });
    expect(exported.characters[1].pokemon[0]).toMatchObject({ formId: "U1", sex: "f", level: 5, moves: ["Charge"] });
  });
});

describe("the changes of species of the local adapter", () => {
  it("lets only a game master propose a change of a species, and cleans it", async () => {
    const { adapter, as } = await setUp();
    await expect(adapter.proposeSpeciesChange("U1", { types: ["Plante", "Fée"] }, "Bulbizarre : Plante, Fée"))
      .rejects.toThrow("Seul un meneur propose une modification d'espèce.");
    await as("Meneuse");
    const propose = (changes: unknown, id = "U1") => adapter.proposeSpeciesChange(id, changes as never, "Modification");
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
    await expect(adapter.proposeSpeciesChange("U1", { types: ["Plante"] }, "  ")).rejects.toThrow("La proposition est vide.");
    expect(await adapter.listSuggestions()).toEqual([]);

    // The longest identifier of the Pokédex, with its signs.
    const proposed = await adapter.proposeSpeciesChange("UM936/937-megacarmadura",
      { types: [" Plante ", "Fée"], ability: "  Chlorophylle ", baseStats: [60, 49, 49, 65, 65, 45], unknown: true } as never, " Modification ");
    expect(proposed).toMatchObject({
      text: "Modification", status: "pending", appliedAt: null, comments: [], reactions: { up: 0, down: 0, mine: null },
      speciesChange: { pokemonId: "UM936/937-megacarmadura", changes: { types: ["Plante", "Fée"], ability: "Chlorophylle", baseStats: [60, 49, 49, 65, 65, 45] } },
    });
    expect(proposed.speciesChange?.changes).not.toHaveProperty("unknown");
    // Anonymous, as every proposal: nothing kept says who wrote it.
    expect(localStorage.getItem("capture-styler.suggestions")).not.toContain("Meneuse");
  });

  it("shows what a change of a species says to game masters only", async () => {
    const { adapter, as } = await setUp();
    await as("Meneuse");
    const proposed = await adapter.proposeSpeciesChange("U1", { types: ["Plante", "Fée"] }, "Modification d'espèce — Bulbizarre (U1)\nTypes : Plante, Poison → Plante, Fée");
    expect((await adapter.listSuggestions())[0]).toMatchObject({ id: proposed.id, text: expect.stringContaining("Plante, Poison → Plante, Fée"), speciesChange: { pokemonId: "U1" } });
    // A game master of any table reads it: they may apply it.
    await as("Inconnu");
    expect((await adapter.listSuggestions())[0].speciesChange?.pokemonId).toBe("U1");
    await as("Joueur");
    expect(await adapter.listSuggestions()).toEqual([expect.objectContaining({
      id: proposed.id, speciesChange: null, text: "Modification d'espèce proposée par un meneur (détail réservé aux meneurs).",
    })]);
  });

  it("accepts a change of a species by « Appliquer » only, for the whole site, once", async () => {
    const { adapter, as, table, hero } = await setUp();
    const plain = await adapter.addSuggestion("Ajouter les baies");
    await as("Meneuse");
    const proposal = await adapter.proposeSpeciesChange("U1", { types: ["Plante", "Fée"], ability: "Chlorophylle", baseStats: [60, 49, 49, 65, 65, 45] }, "Modification");
    await expect(adapter.answerSuggestion(proposal.id, "accepted", "")).rejects.toThrow("Une modification d'espèce se valide par le bouton « Appliquer ».");
    await expect(adapter.applySpeciesChange("inconnue", "")).rejects.toThrow("Proposition introuvable.");
    await expect(adapter.applySpeciesChange(plain.id, "")).rejects.toThrow("Cette proposition n'est pas une modification d'espèce.");
    // The HP of Bulbizarre before: 10 out of those its base HP give at its level.
    await adapter.setPokemonHp(table.id, hero.pokemon[0].id, 10, "Bulbizarre");
    await as("Joueur");
    await expect(adapter.applySpeciesChange(proposal.id, "")).rejects.toThrow("Seul un meneur applique une modification d'espèce.");
    expect(await adapter.loadSpeciesOverrides()).toEqual({});

    await as("Meneuse");
    const expected = { U1: { types: ["Plante", "Fée"], ability: "Chlorophylle", baseStats: [60, 49, 49, 65, 65, 45] } };
    expect(await adapter.applySpeciesChange(proposal.id, "  Bonne idée ")).toEqual(expected);
    expect(JSON.parse(localStorage.getItem(SPECIES_OVERRIDES_KEY) ?? "null")).toEqual(expected);
    expect((await adapter.listSuggestions()).find((item) => item.id === proposal.id)).toMatchObject({ status: "accepted", answer: "Bonne idée", appliedAt: expect.any(String) });
    await expect(adapter.applySpeciesChange(proposal.id, "")).rejects.toThrow("Cette modification est déjà appliquée.");
    // Its comment may still change.
    await adapter.answerSuggestion(proposal.id, "accepted", "Appliquée");
    expect((await adapter.listSuggestions()).find((item) => item.id === proposal.id)).toMatchObject({ status: "accepted", answer: "Appliquée" });

    // Everyone signed in reads the changes applied, and that the proposal is; nobody without a session.
    await as("Joueur");
    expect(await adapter.loadSpeciesOverrides()).toEqual(expected);
    expect((await adapter.listSuggestions()).find((item) => item.id === proposal.id)).toMatchObject({ speciesChange: null, appliedAt: expect.any(String) });
    // The base HP of the species changed come before those of the Pokédex when the team rises.
    expect(await baseHpOf("U1")).not.toBe(60);
    const level = hero.pokemon[0].level;
    const raised = await adapter.levelUpTeam(table.id, hero.id, 1, {});
    expect(raised.pokemon[0].hp).toBe(Math.min(hpAtLevel(60, level + 1), Math.round((10 * hpAtLevel(60, level + 1)) / hpAtLevel(60, level))));
    await adapter.signOut();
    await expect(adapter.loadSpeciesOverrides()).rejects.toThrow();
  });

  it("keeps the other fields of a species when a later change is applied, and still refuses and answers the plain proposals", async () => {
    const { adapter, as } = await setUp();
    const plain = await adapter.addSuggestion("Ajouter les baies");
    await as("Meneuse");
    const first = await adapter.proposeSpeciesChange("U1", { types: ["Plante", "Fée"], ability: "Chlorophylle" }, "Types");
    await adapter.applySpeciesChange(first.id, "");
    const later = await adapter.proposeSpeciesChange("U1", { description: " Une graine sur le dos. ", ability: null }, "Description");
    await adapter.answerSuggestion(later.id, "refused", "Pas maintenant");
    // Refused, then applied after all, by a game master of another table.
    await as("Inconnu");
    expect(await adapter.applySpeciesChange(later.id, "")).toEqual({ U1: { types: ["Plante", "Fée"], ability: null, description: "Une graine sur le dos." } });
    await adapter.answerSuggestion(plain.id, "accepted", "");
    await adapter.answerSuggestion(plain.id, "refused", "");
    await as("Joueur");
    expect((await adapter.listSuggestions()).find((item) => item.id === plain.id)).toMatchObject({ status: "refused", speciesChange: null, appliedAt: null, text: "Ajouter les baies" });
  });

  it("takes a change already applied away from the species when it is refused, the changes still applied staying", async () => {
    const { adapter, as } = await setUp();
    await as("Meneuse");
    const first = await adapter.proposeSpeciesChange("U1", { types: ["Plante", "Fée"], ability: "Chlorophylle" }, "Types");
    await adapter.applySpeciesChange(first.id, "");
    const later = await adapter.proposeSpeciesChange("U1", { description: "Une graine sur le dos.", ability: null }, "Description");
    await adapter.applySpeciesChange(later.id, "");
    await adapter.answerSuggestion(first.id, "refused", "Finalement non");
    // What the later one says stays: the description, and no talent.
    expect(await adapter.loadSpeciesOverrides()).toEqual({ U1: { ability: null, description: "Une graine sur le dos." } });
    expect((await adapter.listSuggestions()).find((item) => item.id === first.id)).toMatchObject({ status: "refused", appliedAt: null, answer: "Finalement non" });
    // Both refused: the species is the one of the Pokédex again.
    await adapter.answerSuggestion(later.id, "refused", "");
    expect(await adapter.loadSpeciesOverrides()).toEqual({});
    expect(JSON.parse(localStorage.getItem(SPECIES_OVERRIDES_KEY) ?? "null")).toEqual({});
  });

  it("lets a game master change a species for the tables they master: their accounts see it, and its evolutions hold there", async () => {
    const { adapter, as, table, hero } = await setUp();
    await expect(adapter.setMasterSpeciesChange("U1", { ability: "Engrais" })).rejects.toThrow("Seul un meneur modifie une espèce pour ses tables.");
    await as("Meneuse");
    await expect(adapter.setMasterSpeciesChange("U1'; x", { ability: "Engrais" })).rejects.toThrow("Pokémon inconnu.");
    // Bulbizarre, brought to level 20: Herbizarre from level 16 in the Pokédex.
    const bulbizarre = hero.pokemon[0].id;
    await adapter.setPokemonLevel(table.id, bulbizarre, 20, "Bulbizarre");
    const changed = { ability: "Engrais", evolutions: [{ to: "U3", level: 30, condition: null }] };
    expect(await adapter.setMasterSpeciesChange("U1", changed)).toEqual({ U1: changed });
    expect(await adapter.loadMySpeciesChanges()).toEqual({ U1: changed });
    const lineage = "Ce Pokémon ne peut pas évoluer ainsi : seulement dans sa lignée, une fois le niveau atteint.";

    // The accounts of its tables see the species so, and evolve by it: no Herbizarre, Florizarre at level 30.
    await as("Joueur");
    expect(await adapter.loadSpeciesOverrides()).toEqual({ U1: changed });
    expect(await adapter.loadMySpeciesChanges()).toEqual({});
    await expect(adapter.evolvePokemon(table.id, bulbizarre, "U2", "Bulbizarre", "Herbizarre")).rejects.toThrow(lineage);
    await expect(adapter.evolvePokemon(table.id, bulbizarre, "U3", "Bulbizarre", "Florizarre")).rejects.toThrow(lineage);
    // A stranger to its tables does not see it, nor does what they change hold here.
    await as("Inconnu");
    expect(await adapter.loadSpeciesOverrides()).toEqual({});
    await adapter.setMasterSpeciesChange("U1", { evolutions: [{ to: "U3", level: 1, condition: null }] });
    await as("Joueur");
    await expect(adapter.evolvePokemon(table.id, bulbizarre, "U3", "Bulbizarre", "Florizarre")).rejects.toThrow(lineage);

    // Back to the version of the site: Herbizarre at level 16 again.
    await as("Meneuse");
    expect(await adapter.setMasterSpeciesChange("U1", null)).toEqual({});
    await as("Joueur");
    expect(await adapter.evolvePokemon(table.id, bulbizarre, "U2", "Bulbizarre", "Herbizarre")).toMatchObject({ id: bulbizarre, formId: "U2" });
  });
});

describe("the restore points of the local adapter", () => {
  it("makes a restore point before a character comes, leaves, evolves or is deleted, for the game masters of the table only", async () => {
    const { adapter, as, create, table, hero } = await setUp();
    const refusal = "Seul un meneur de la table voit ses points de restauration.";
    await expect(adapter.listRestorePoints(table.id)).rejects.toThrow(refusal);
    await as("Inconnu");
    await expect(adapter.listRestorePoints(table.id)).rejects.toThrow(refusal);
    await as("Autre");
    const zoe = await create("Zoé", { pokemonId: "U7", sex: "m" });
    await as("Meneuse");
    // The two characters made for the table so far, the latest first.
    expect((await adapter.listRestorePoints(table.id)).map((point) => [point.reason, point.payload.characterName])).toEqual([["character_added", "Zoé"], ["character_added", "Iris"]]);

    await adapter.evolvePokemon(table.id, hero.pokemon[0].id, "U2", "Bulbizarre", "Herbizarre");
    await as("Joueur");
    await adapter.setCharacterTable(hero.id, table.id, false);
    // Leaving a table it does not play in makes no point; coming back does.
    await adapter.setCharacterTable(hero.id, table.id, false);
    await adapter.setCharacterTable(hero.id, table.id, true);
    await adapter.setCharacterTable(hero.id, table.id, true);
    await as("Autre");
    await adapter.deleteCharacter(zoe.id);
    await expect(adapter.deleteCharacter(zoe.id)).rejects.toThrow("Personnage introuvable.");
    await as("Meneuse");
    const listed = await adapter.listRestorePoints(table.id);
    expect(listed.map((point) => point.reason)).toEqual(["character_deleted", "character_added", "character_removed", "evolution", "character_added", "character_added"]);
    expect(listed[3]).toEqual({ id: expect.any(Number), tableId: table.id, reason: "evolution", payload: { characterName: "Iris", from: "Bulbizarre", to: "Herbizarre" }, createdAt: expect.any(String) });
    expect(listed[0].payload).toEqual({ characterName: "Zoé" });
    expect(listed.every((point) => point.tableId === table.id)).toBe(true);
  });

  it("goes back to a restore point: the table, its characters as they were then, a deleted one too, noted in its journal", async () => {
    const { adapter, as, create, table, hero, master, player } = await setUp();
    await as("Autre");
    const zoe = await create("Zoé", { pokemonId: "U7", sex: "m" });
    await as("Meneuse");
    await adapter.evolvePokemon(table.id, hero.pokemon[0].id, "U2", "Bulbizarre", "Herbizarre");
    await as("Joueur");
    await adapter.setCharacterTable(hero.id, table.id, false);
    await adapter.setCharacterTable(hero.id, table.id, true);
    await as("Autre");
    await adapter.deleteCharacter(zoe.id);
    await as("Meneuse");
    // The point before Iris left: she played there, and was the active character of her player; Zoé played there too.
    const point = (await adapter.listRestorePoints(table.id)).find((item) => item.reason === "character_removed");
    if (!point) throw new Error("Point introuvable.");
    // Since then: Iris came back and Zoé was deleted; the table changes its scenario, a discovery, the rise of level
    // of a player; a new character.
    await adapter.setTableScenario(table.id, "prologue1");
    await adapter.setTableDiscovery(table.id, "sinnoh", true);
    await adapter.setTeamLevelUp(table.id, player.id, false);
    // And Iris: her PtdR and her team.
    const herbizarre = hero.pokemon[0].id;
    await adapter.updateCharacter(table.id, hero.id, { ptdr: 1234 });
    await adapter.setPokemonLevel(table.id, herbizarre, 30, "Herbizarre");
    await as("Autre");
    const late = await create("Tardif", { pokemonId: "U4", sex: "m" });
    expect(late.tableIds).toEqual([table.id]);
    await as("Joueur");
    const before = (await adapter.listCharacters())[0];
    await adapter.saveCharacter(hero.id, { ...before.sheet, name: "Iris la Grande" });
    await adapter.updatePokemon(table.id, herbizarre, { nickname: "Bulbi" });
    await adapter.setActiveCharacter(table.id, null);

    await expect(adapter.restoreTable(point.id)).rejects.toThrow("Seul un meneur de la table peut revenir à un point de restauration.");
    await as("Inconnu");
    await expect(adapter.restoreTable(point.id)).rejects.toThrow("Seul un meneur de la table peut revenir à un point de restauration.");
    await as("Meneuse");
    await expect(adapter.restoreTable(999999)).rejects.toThrow("Point de restauration introuvable.");
    // Explored first: the table then, and now; nothing changes.
    await expect(adapter.viewRestorePoint(999999)).rejects.toThrow("Point de restauration introuvable.");
    const saved = JSON.stringify(localStorage);
    const view = await adapter.viewRestorePoint(point.id);
    expect(JSON.stringify(localStorage)).toBe(saved);
    expect(view.before).toMatchObject({ scenario: "campagne", discoveries: [] });
    const shown = view.now.characters.find((character) => character.id === hero.id)!;
    const exportedNow = (await adapter.exportTable(table.id)).characters.find((character) => character.id === hero.id)!;
    expect(shown).toMatchObject({ sheet: exportedNow.sheet, tableIds: [table.id], activeIn: exportedNow.activeIn, items: exportedNow.items ?? [] });
    expect(shown.pokemon.map(({ id, nickname, level, slot }) => ({ id, nickname, level, slot }))).toEqual([{ id: herbizarre, nickname: "Bulbi", level: 30, slot: 1 }]);
    const changes = pointChanges(view, (formId) => formId).map((change) => change.text);
    expect(changes).toContain("Scénario : Campagne (niveau 5) → Prologue 1 (niveau 2)");
    expect(changes).toContain("Zoé : ne joue plus à la table");

    expect(await adapter.restoreTable(point.id)).toMatchObject({ id: table.id, scenario: "campagne", discoveries: [] });
    const exported = await adapter.exportTable(table.id);
    // Iris plays there as she did then; Zoé, deleted since, comes back; the character that came since is out.
    expect(exported.characters.map((character) => character.sheet.name)).toEqual(["Zoé", "Iris"]);
    expect(exported.characters[1].activeIn).toEqual([table.id]);
    const { memberships } = await adapter.listTables(master.id);
    expect(memberships.find((member) => member.userId === player.id && member.tableId === table.id)?.teamLevelUp).not.toBe(false);
    // Noted in the journal, which keeps its other lines; the state before the return is a point too.
    const events = await adapter.listTableEvents(0, table.id);
    expect(events.at(-1)).toMatchObject({ type: "restore", authorId: master.id, secret: false, payload: { reason: "character_removed", pointAt: point.createdAt, point: { characterName: "Iris" } } });
    expect(events.some((event) => event.type === "evolution")).toBe(true);
    const [latest] = await adapter.listRestorePoints(table.id);
    expect(latest).toMatchObject({ reason: "restore", payload: { pointAt: point.createdAt } });

    await as("Autre");
    const others = await adapter.listCharacters();
    expect(others.find((character) => character.id === late.id)?.tableIds).toEqual([]);
    // Zoé is her player's again, with her Pokémon.
    expect(others.find((character) => character.id === zoe.id)).toMatchObject({ tableIds: [table.id], pokemon: [expect.objectContaining({ formId: "U7", sex: "m" })] });
    // Iris as she was: her sheet, her PtdR, her team (Herbizarre, evolved before the point, at its level of then and
    // without its nickname).
    await as("Joueur");
    const after = (await adapter.listCharacters())[0];
    expect(after.sheet.name).toBe("Iris");
    expect(after.ptdr).toBe(hero.ptdr);
    expect(after.pokemon[0]).toMatchObject({ id: herbizarre, formId: "U2", nickname: "", level: hero.pokemon[0].level });

    // Going back to that point undoes the return: the table and Iris as they were just before it.
    await as("Meneuse");
    expect(await adapter.restoreTable(latest.id)).toMatchObject({ scenario: "prologue1", discoveries: ["sinnoh"] });
    const again = await adapter.exportTable(table.id);
    expect(again.characters.map((character) => character.sheet.name).sort()).toEqual(["Iris la Grande", "Tardif"]);
    const grown = again.characters.find((character) => character.sheet.name === "Iris la Grande");
    // Her player had chosen to play no character there, and could not raise their whole team.
    expect(grown?.activeIn).toEqual([]);
    expect(grown?.ptdr).toBe(1234);
    expect(grown?.pokemon[0]).toMatchObject({ nickname: "Bulbi", level: 30 });
    expect((await adapter.listTables(master.id)).memberships.find((member) => member.userId === player.id && member.tableId === table.id)?.teamLevelUp).toBe(false);
    // A return never deletes a character: Zoé, who did not exist then, stays her player's, out of the table.
    await as("Autre");
    expect((await adapter.listCharacters()).find((character) => character.id === zoe.id)?.tableIds).toEqual([]);
  });

  it("keeps the last 50 restore points of a table, and those of the other tables", async () => {
    const { adapter, as, table, hero, master } = await setUp();
    await as("Meneuse");
    const second = await adapter.createTable(master.id, "Seconde");
    const draft = await adapter.createCharacter({ npc: true, tableId: second.id });
    await adapter.saveCharacter(draft.id, { ...emptySheet(second.id), name: "Garde", starter: { pokemonId: "U4", nickname: "", sex: "m", shiny: false } });
    await adapter.completeCharacter(draft.id, MOVES);
    expect((await adapter.listRestorePoints(second.id)).map((point) => point.reason)).toEqual(["character_added"]);
    await as("Joueur");
    // Iris leaves the table and comes back, again and again: a point each time.
    for (let index = 0; index < 60; index += 1) await adapter.setCharacterTable(hero.id, table.id, index % 2 === 1);
    await as("Meneuse");
    const listed = await adapter.listRestorePoints(table.id);
    expect(listed).toHaveLength(50);
    expect(listed[0].reason).toBe("character_added");
    expect(listed[0].id).toBeGreaterThan(listed[49].id);
    expect(new Set(listed.map((point) => point.id)).size).toBe(50);
    expect(await adapter.listRestorePoints(second.id)).toHaveLength(1);
  });

  it("forgets the characters of a deleted account in the restore points, and keeps a character deleted alone", async () => {
    const { adapter, as, create, table } = await setUp();
    await adapter.signOut();
    const leaving = await adapter.signUp("Partante", "");
    await adapter.joinTable(leaving.id, table.inviteCode);
    await create("Lou", { pokemonId: "U1", sex: "f" });
    // Mia, deleted alone by her player: the point made before it keeps her, and Lou.
    await as("Autre");
    const mia = await create("Mia", { pokemonId: "U4", sex: "f" });
    await adapter.deleteCharacter(mia.id);
    const stored = () => JSON.parse(localStorage.getItem("capture-styler.restore-points") ?? "[]") as Array<{
      reason: string; snapshot: { characters: Array<{ row?: { userId: string; sheet: { name: string } } }>; members: Array<{ userId: string }> };
    }>;
    const copies = () => stored().flatMap((point) => [
      ...point.snapshot.characters.filter((item) => item.row?.userId === leaving.id),
      ...point.snapshot.members.filter((member) => member.userId === leaving.id),
    ]).length;
    expect(copies()).toBeGreaterThan(0);

    await as("Partante");
    await adapter.deleteAccount();
    // Her character, its sheet and its Pokémon leave every copy, and she the members they keep.
    expect(copies()).toBe(0);
    // Mia stays in the point made before her deletion: a return brings her back.
    const deleted = stored().find((point) => point.reason === "character_deleted");
    const names = deleted?.snapshot.characters.map((item) => item.row?.sheet.name);
    expect(names).toContain("Mia");
    expect(names).not.toContain("Lou");
  });
});
