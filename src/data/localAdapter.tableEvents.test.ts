import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptySheet } from "../domain/character";
import { LocalAdapter } from "./localAdapter";

// The journal of the tables in the browser: the same rules and messages as supabase/migrations/0010_journal_des_tables.sql
// (src/db/tableEvents.db.test.ts tries those).

const MOVES = { 1: ["Charge"], 2: ["Charge"], 5: ["Charge"] };

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

async function setUp() {
  const adapter = new LocalAdapter();
  const as = async (pseudonyme: string) => { await adapter.signOut(); return adapter.signIn(pseudonyme, ""); };
  const master = await adapter.signUp("Meneuse", "");
  const table = await adapter.createTable(master.id, "Uneon");
  await adapter.signOut();
  const other = await adapter.signUp("Autre", "");
  await adapter.joinTable(other.id, table.inviteCode);
  await adapter.signOut();
  const player = await adapter.signUp("Joueur", "");
  await adapter.joinTable(player.id, table.inviteCode);
  const draft = await adapter.createCharacter({ tableId: table.id });
  await adapter.saveCharacter(draft.id, { ...emptySheet(table.id), name: "Iris", starter: { pokemonId: "U1", nickname: "", sex: "f", shiny: false } });
  const hero = await adapter.completeCharacter(draft.id, MOVES);
  return { adapter, as, table, hero, bulbi: hero.pokemon[0] };
}

describe("the journal of the tables of the local adapter", () => {
  it("rolls in front of the table, in secret for a game master only, and shows each event to whom it may", async () => {
    const { adapter, as, table, hero } = await setUp();
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    expect(await adapter.rollDice(table.id, hero.id, 20, "", false)).toMatchObject({ id: 1, type: "dice", payload: { sides: 20, value: 11, characterName: "Iris" } });
    await expect(adapter.rollDice(table.id, hero.id, 20, "", true)).rejects.toThrow("Seul un meneur lance les dés en secret.");
    await expect(adapter.rollDice(null, hero.id, 20, "", false)).rejects.toThrow("Ce personnage joue à une table : ses dés y sont lancés.");
    await as("Autre");
    await expect(adapter.rollDice(table.id, hero.id, 6, "", false)).rejects.toThrow("Seul son joueur, ou un meneur de la table, lance les dés d'un personnage.");
    await as("Meneuse");
    await adapter.rollDice(table.id, hero.id, 1000, "chromaticité", true);
    expect((await adapter.listTableEvents(0, null)).map((event) => [event.id, event.secret])).toEqual([[1, false], [2, true]]);
    await as("Autre");
    expect((await adapter.listTableEvents(0, table.id)).map((event) => [event.id, event.authorName])).toEqual([[1, "Joueur"]]);
    expect(await adapter.listTableEvents(1, null)).toEqual([]);
  });

  it("raises the team, keeps the HP from going down, heals, gives HP in numbers to game masters only, and evolves", async () => {
    const { adapter, as, table, hero, bulbi } = await setUp();
    await as("Meneuse");
    await adapter.setPokemonHp(table.id, bulbi.id, 10, "Bulbizarre");
    await as("Joueur");
    const raised = await adapter.levelUpTeam(null, hero.id, 1, { [bulbi.id]: "Bulbizarre" });
    expect(raised.pokemon[0]).toMatchObject({ level: bulbi.level + 1, hp: 11 });
    await expect(adapter.setPokemonHp(table.id, bulbi.id, 3, "")).rejects.toThrow("Seul un meneur d'une table où joue le personnage change les PV de ses Pokémon.");
    await expect(adapter.healTeam(table.id, hero.id)).rejects.toThrow("Seul un meneur d'une table où joue le personnage soigne son équipe.");
    // Its player only within its line, once the level is reached; a game master at any time.
    await expect(adapter.evolvePokemon(null, bulbi.id, "U2", "Bulbizarre", "Herbizarre")).rejects.toThrow("Ce Pokémon ne peut pas évoluer ainsi");
    await as("Meneuse");
    expect(await adapter.evolvePokemon(table.id, bulbi.id, "U2", "Bulbizarre", "Herbizarre")).toMatchObject({ formId: "U2" });

    await as("Autre");
    const seen = await adapter.listTableEvents(0, table.id);
    expect(seen.map((event) => event.type)).toEqual(["hp", "level_up", "evolution"]);
    expect(seen[0].payload).toEqual({ label: "Bulbizarre", characterName: "Iris" });
    await expect(adapter.levelUpTeam(table.id, hero.id, 1, {})).rejects.toThrow("Seul son joueur, ou un meneur d'une de ses tables");

    await as("Meneuse");
    expect((await adapter.listTableEvents(0, table.id))[0].payload).toMatchObject({ from: null, to: 10 });
    expect((await adapter.healTeam(table.id, hero.id)).pokemon[0]).toMatchObject({ hp: null, status: null });
    await adapter.setPokemonHp(table.id, bulbi.id, 2, "");
    expect(await adapter.healTable(table.id)).toBe(1);
    expect((await adapter.listTableEvents(0, table.id)).at(-1)).toMatchObject({ type: "heal_table", payload: { count: 1 } });
  });
});
