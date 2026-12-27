import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emptySheet, withStarter } from "../domain/character";
import { CHARACTERS_KEY, LocalAdapter } from "./localAdapter";

// The characters in the browser: the same rules and messages as supabase/migrations/0007_personnages.sql
// (src/db/characters.db.test.ts tries those).

const MOVES = { 1: ["Charge"], 2: ["Charge", "Rugissement"], 5: ["Charge", "Rugissement", "Fouet Lianes"] };

async function setUp() {
  const adapter = new LocalAdapter();
  const master = await adapter.signUp("Meneuse", "");
  const table = await adapter.createTable(master.id, "La Table");
  await adapter.signOut();
  const player = await adapter.signUp("Joueur", "");
  await adapter.joinTable(player.id, table.inviteCode);
  await adapter.signOut();
  const other = await adapter.signUp("Autre", "");
  await adapter.joinTable(other.id, table.inviteCode);
  await adapter.signOut();
  const as = async (pseudonyme: string) => {
    await adapter.signOut();
    return adapter.signIn(pseudonyme, "");
  };
  return { adapter, master, player, other, table, as };
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the characters of the local adapter", () => {
  it("makes a character in one draft, and gives its first Pokémon the level of the scenario of the table", async () => {
    const { adapter, table, as } = await setUp();
    await as("Meneuse");
    await expect(adapter.setTableScenario(table.id, "inconnu" as never)).rejects.toThrow("Scénario inconnu.");
    await adapter.setTableScenario(table.id, "prologue1");
    await as("Joueur");
    await expect(adapter.setTableScenario(table.id, "campagne")).rejects.toThrow("Seul un meneur de la table peut choisir son scénario.");
    expect((await adapter.listTables((await adapter.currentUser())!.id)).tables[0].scenario).toBe("prologue1");

    const draft = await adapter.createCharacter({ tableId: table.id });
    expect(draft).toMatchObject({ draft: true, npc: false, ptdr: 2000, expertise: "debutant", sheet: { tableId: table.id }, pokemon: [] });
    await expect(adapter.createCharacter({})).rejects.toThrow("Terminez d'abord le personnage en cours de création.");
    await expect(adapter.createCharacter({ npc: true })).rejects.toThrow("Seul un meneur peut créer un PNJ.");

    // Missing fields: the name, then the first Pokémon.
    await expect(adapter.completeCharacter(draft.id, MOVES)).rejects.toThrow("Le nom du dresseur est obligatoire.");
    await adapter.saveCharacter(draft.id, { ...emptySheet(table.id), name: "  Iris  " });
    await expect(adapter.completeCharacter(draft.id, MOVES)).rejects.toThrow("Le premier Pokémon est obligatoire.");
    await expect(adapter.saveCharacter(draft.id, { ...emptySheet(table.id), illustration: "ftp://exemple.org" })).rejects.toThrow("adresse web");
    const saved = await adapter.saveCharacter(draft.id, withStarter({ ...emptySheet(table.id), name: "Iris", nuzlocke: true }, { pokemonId: "0001", nickname: "Bubu", sex: "f" }));
    expect(saved.sheet).toMatchObject({ name: "Iris", nuzlocke: true, starter: { pokemonId: "0001", nickname: "Bubu", sex: "f", shiny: false } });

    // 777 at the d1000.
    vi.spyOn(Math, "random").mockReturnValue(0.7765);
    const done = await adapter.completeCharacter(draft.id, MOVES);
    expect(done).toMatchObject({ draft: false, nuzlocke: true, tableIds: [table.id], activeIn: [table.id] });
    expect(done.sheet).not.toHaveProperty("starter");
    expect(done.pokemon).toEqual([expect.objectContaining({
      formId: "0001", nickname: "Bubu", sex: "f", level: 2, hp: null, shiny: true, moves: ["Charge", "Rugissement"], slot: 1, starter: true, region: "",
    })]);
    await expect(adapter.completeCharacter(draft.id, MOVES)).rejects.toThrow("Ce personnage est déjà créé.");
    await adapter.refuseShiny(done.pokemon[0].id);
    expect((await adapter.listCharacters())[0].pokemon[0].shiny).toBe(false);

    // Without a table: the campaign, level 5; and a d1000 that is not 777.
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const second = await adapter.createCharacter({});
    await adapter.saveCharacter(second.id, withStarter({ ...emptySheet(), name: "Ondine" }, { pokemonId: "0007" }));
    expect((await adapter.completeCharacter(second.id, MOVES)).pokemon[0]).toMatchObject({ level: 5, shiny: false, moves: MOVES[5] });
    expect((await adapter.listCharacters()).map((character) => character.sheet.name)).toEqual(["Iris", "Ondine"]);
  });

  it("shows a character whole to its player and to the game masters of its tables, its name only to the others", async () => {
    const { adapter, table, as } = await setUp();
    await as("Joueur");
    const draft = await adapter.createCharacter({ tableId: table.id });
    await adapter.saveCharacter(draft.id, withStarter({ ...emptySheet(table.id), name: "Iris", story: "Secrète" }, { pokemonId: "0001" }));
    const iris = await adapter.completeCharacter(draft.id, MOVES);

    await as("Autre");
    const seen = await adapter.listTableCharacters(table.id);
    expect(seen).toEqual([expect.objectContaining({ id: iris.id, full: false, active: true, name: "Iris", ownerName: "Joueur" })]);
    expect(JSON.stringify(seen)).not.toContain("Secrète");
    await expect(adapter.updateCharacter(table.id, iris.id, { ptdr: 10 })).rejects.toThrow("Seul un meneur d'une table où joue ce personnage peut changer ses chiffres.");
    await expect(adapter.updatePokemon(table.id, iris.pokemon[0].id, { nickname: "Vol" })).rejects.toThrow("Seul le dresseur de ce Pokémon");

    await as("Meneuse");
    expect(await adapter.listTableCharacters(table.id)).toEqual([expect.objectContaining({ id: iris.id, full: true, sheet: expect.objectContaining({ story: "Secrète" }) })]);
    const changed = await adapter.updateCharacter(table.id, iris.id, { ptdr: -150, expertise: "expert", title: "  Gamine  ", nuzlocke: true });
    expect(changed).toMatchObject({ ptdr: -150, expertise: "expert", title: "Gamine", nuzlocke: true });
    await expect(adapter.updateCharacter(table.id, iris.id, { ptdr: 1.5 })).rejects.toThrow("Les PtdR doivent être un nombre entier.");
    // A title « ??? » is not given yet; one the character already holds stays when the sheet is saved again.
    await expect(adapter.updateCharacter(table.id, iris.id, { title: "partenaire", ptdr: 5 })).rejects.toThrow("Ce titre n'est pas encore disponible.");
    expect((await adapter.updateCharacter(table.id, iris.id, {})).ptdr).toBe(-150);
    const stored = JSON.parse(localStorage.getItem(CHARACTERS_KEY) ?? "[]") as Array<{ id: string; title: string | null }>;
    localStorage.setItem(CHARACTERS_KEY, JSON.stringify(stored.map((item) => item.id === iris.id ? { ...item, title: "Partenaire" } : item)));
    expect(await adapter.updateCharacter(table.id, iris.id, { title: "Partenaire", ptdr: -100 })).toMatchObject({ title: "Partenaire", ptdr: -100 });
    expect(await adapter.updateCharacter(table.id, iris.id, { title: "Gamine" })).toMatchObject({ title: "Gamine" });
    // As the database: Richard gives 2 000 PtdR when given, once per character.
    expect(await adapter.updateCharacter(table.id, iris.id, { title: "Richard", ptdr: -100 })).toMatchObject({ title: "Richard", ptdr: 1900 });
    expect(await adapter.updateCharacter(table.id, iris.id, { title: "Richard", ptdr: 1900 })).toMatchObject({ ptdr: 1900 });
    await adapter.updateCharacter(table.id, iris.id, { title: "Gamine" });
    expect(await adapter.updateCharacter(table.id, iris.id, { title: "richard" })).toMatchObject({ ptdr: 1900 });
    await adapter.updateCharacter(table.id, iris.id, { title: "Gamine", ptdr: -100 });
    await expect(adapter.updatePokemon(table.id, iris.pokemon[0].id, { level: 0 })).rejects.toThrow("Le niveau doit être un nombre entier de 1 à 1000.");
    expect(await adapter.updatePokemon(table.id, iris.pokemon[0].id, { level: 12, hp: 3, status: "Paralysie", shiny: true }))
      .toMatchObject({ level: 12, hp: 3, status: "Paralysie", shiny: true });

    // Its player changes the nickname and the moves, not the numbers.
    await as("Joueur");
    await expect(adapter.updatePokemon(null, iris.pokemon[0].id, { level: 50 })).rejects.toThrow("Seul un meneur de la table change le niveau");
    expect(await adapter.updatePokemon(null, iris.pokemon[0].id, { nickname: " Bubu ", moves: ["Charge", "Charge", "Croissance"] }))
      .toMatchObject({ nickname: "Bubu", moves: ["Charge", "Croissance"], level: 12 });
    expect((await adapter.saveCharacter(iris.id, { ...iris.sheet, story: "Publique" })).sheet.story).toBe("Publique");
  });

  it("lets a player choose the tables of their characters and the active one of each table", async () => {
    const { adapter, table, as } = await setUp();
    await as("Joueur");
    const make = async (name: string) => {
      const draft = await adapter.createCharacter({});
      await adapter.saveCharacter(draft.id, withStarter({ ...emptySheet(), name }, { pokemonId: "0001" }));
      return adapter.completeCharacter(draft.id, MOVES);
    };
    const iris = await make("Iris");
    // Made in the same millisecond, the two would come in the order of their random ids.
    await new Promise((resolve) => setTimeout(resolve, 5));
    const ondine = await make("Ondine");
    await adapter.setCharacterTable(iris.id, table.id, true);
    await adapter.setCharacterTable(ondine.id, table.id, true);
    // The first one to join is the active one.
    expect((await adapter.listCharacters()).map((character) => [character.sheet.name, character.activeIn])).toEqual([["Iris", [table.id]], ["Ondine", []]]);
    await adapter.setActiveCharacter(table.id, ondine.id);
    expect((await adapter.listCharacters()).map((character) => character.activeIn)).toEqual([[], [table.id]]);
    await adapter.setCharacterTable(ondine.id, table.id, false);
    expect((await adapter.listCharacters()).map((character) => [character.tableIds, character.activeIn])).toEqual([[[table.id], []], [[], []]]);
    await expect(adapter.setActiveCharacter(table.id, ondine.id)).rejects.toThrow("Ce personnage ne joue pas dans cette table.");

    // A table the player is not in.
    await as("Meneuse");
    const elsewhere = await adapter.createTable((await adapter.currentUser())!.id, "Ailleurs");
    await as("Joueur");
    await expect(adapter.setCharacterTable(iris.id, elsewhere.id, true)).rejects.toThrow("Vous n'êtes pas dans cette table.");

    // Leaving the table: its characters are no longer listed there.
    await adapter.leaveTable(table.id);
    await as("Meneuse");
    expect(await adapter.listTableCharacters(table.id)).toEqual([]);
  });

  it("lets a game master make NPCs for the tables they lead, and forgets the characters of a deleted account", async () => {
    const { adapter, table, as } = await setUp();
    await as("Meneuse");
    const draft = await adapter.createCharacter({ npc: true, tableId: table.id });
    await adapter.saveCharacter(draft.id, withStarter({ ...emptySheet(table.id), name: "Professeur" }, { pokemonId: "0004" }));
    const npc = await adapter.completeCharacter(draft.id, MOVES);
    // An NPC is never the active character of anyone.
    expect(npc).toMatchObject({ npc: true, tableIds: [table.id], activeIn: [] });
    await expect(adapter.setActiveCharacter(table.id, npc.id)).rejects.toThrow("Ce personnage ne joue pas dans cette table.");

    await as("Joueur");
    expect(await adapter.listTableCharacters(table.id)).toEqual([expect.objectContaining({ id: npc.id, npc: true, full: false })]);
    const own = await adapter.createCharacter({ tableId: table.id });
    await adapter.deleteAccount();
    await as("Meneuse");
    expect(JSON.parse(localStorage.getItem("capture-styler.characters") ?? "[]").map((character: { id: string }) => character.id)).toEqual([npc.id]);
    await expect(adapter.deleteCharacter(own.id)).rejects.toThrow("Personnage introuvable.");
    await adapter.deleteCharacter(npc.id);
    expect(await adapter.listCharacters()).toEqual([]);
  });
});

describe("the titles of trainers of the local adapter", () => {
  it("lists those of the rules, and lets a game master only add a missing one", async () => {
    const adapter = new LocalAdapter();
    const master = await adapter.signUp("Meneuse", "");
    const table = await adapter.createTable(master.id, "Uneon");
    expect((await adapter.listTrainerTitles())[0]).toBe("Combattant");
    expect(await adapter.addTrainerTitle(" Gamine  des bois ")).toBe("Gamine des bois");
    expect(await adapter.addTrainerTitle("combattant")).toBe("Combattant");
    await adapter.signOut();
    const player = await adapter.signUp("Joueur", "");
    await adapter.joinTable(player.id, table.inviteCode);
    await expect(adapter.addTrainerTitle("Autre")).rejects.toThrow("Seul un meneur ajoute un titre.");
    expect((await adapter.listTrainerTitles()).at(-1)).toBe("Gamine des bois");
  });
});
