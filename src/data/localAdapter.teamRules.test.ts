import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { emptySheet } from "../domain/character";
import type { Character, OwnedPokemon } from "../types";
import { encounterBlock, loadEncounters } from "./encounterRules";
import { CHARACTERS_KEY, LocalAdapter } from "./localAdapter";
import { seasonalForm, seasonalTypes, seasonLetter } from "./seasonForms";

// In the browser, as the migration 0015 (src/db/teamRules.db.test.ts tries it, with the same story): one Pokémon raised
// by one level by its player, no status at 0 HP, and Larveyette, Couverdure and Manternel in the form of the season
// (demands of 28/12/2026).

describe("the seasons of Larveyette, Couverdure and Manternel", () => {
  it("cuts the year in four seasons, inside the two halves the encounters follow", () => {
    const at = (month: number, day: number) => seasonLetter(new Date(2026, month - 1, day));
    expect([at(3, 19), at(3, 20), at(6, 20), at(6, 21), at(9, 21), at(9, 22), at(12, 20), at(12, 21), at(1, 15)])
      .toEqual(["H", "P", "P", "E", "E", "A", "A", "H", "H"]);
  });

  it("gives the three species the form and the types of the season, and leaves every other Pokémon alone", () => {
    const winter = new Date(2026, 11, 28);
    expect(seasonalForm("U542E", winter)).toBe("U542H");
    expect(seasonalForm("U540P", winter)).toBe("U540H");
    expect(seasonalForm("U541H", new Date(2026, 6, 14))).toBe("U541E");
    expect(seasonalTypes("U542E", ["Insecte", "Fée"], winter)).toEqual(["Insecte", "Glace"]);
    expect(seasonalTypes("U541A", ["Insecte", "Plante"], new Date(2026, 3, 2))).toEqual(["Plante", "Fée"]);
    for (const other of ["U1", "U543", "U542", "542E", "U5420E"]) {
      expect(seasonalForm(other, winter)).toBe(other);
      expect(seasonalTypes(other, ["Feu"], winter)).toEqual(["Feu"]);
    }
  });
});

describe("one Pokémon raised, K.O. and the forms of the season of the local adapter", () => {
  const adapter = new LocalAdapter();
  const as = async (pseudonyme: string) => { await adapter.signOut(); return adapter.signIn(pseudonyme, ""); };
  let tableId: string;
  let playerId: string;
  let iris: Character;
  let starter: string;
  const read = async () => (await adapter.listCharacters()).find((one) => one.id === iris.id)!;
  const pokemonOf = async (id: string) => (await read()).pokemon.find((pokemon) => pokemon.id === id)!;
  /** Written by hand, as the tests of the database do: without the rules a write of the site applies. */
  const byHand = (change: (pokemon: OwnedPokemon[]) => void) => {
    const rows = JSON.parse(localStorage.getItem(CHARACTERS_KEY) ?? "[]") as Array<{ id: string; pokemon: OwnedPokemon[] }>;
    change(rows.find((one) => one.id === iris.id)!.pokemon);
    localStorage.setItem(CHARACTERS_KEY, JSON.stringify(rows));
  };

  beforeAll(async () => {
    localStorage.clear();
    const master = await adapter.signUp("Meneuse", "");
    const table = await adapter.createTable(master.id, "Uneon");
    tableId = table.id;
    for (const name of ["Joueur", "Autre"]) {
      await adapter.signOut();
      const user = await adapter.signUp(name, "");
      await adapter.joinTable(user.id, table.inviteCode);
      if (name === "Joueur") playerId = user.id;
    }
    await as("Joueur");
    const draft = await adapter.createCharacter({ npc: false, tableId });
    await adapter.saveCharacter(draft.id, { ...emptySheet(tableId), name: "Iris", starter: { pokemonId: "U1", nickname: "", sex: "f", shiny: false } });
    iris = await adapter.completeCharacter(draft.id, { 5: ["Charge"] });
    starter = iris.pokemon[0].id;
    byHand((pokemon) => { pokemon.push({ ...pokemon[0], id: "pc", formId: "U10", slot: null, starter: false }); });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("lets its player raise one Pokémon of the team by one level, noted as a rise a game master undoes", async () => {
    await as("Joueur");
    const before = await pokemonOf(starter);
    const raised = await adapter.levelUpPokemon(null, starter, "Bubu");
    expect(raised.level).toBe(before.level + 1);
    await as("Meneuse");
    const rise = (await adapter.listTableEvents(0, tableId)).filter((event) => event.type === "level_up").at(-1)!;
    expect(rise.payload).toMatchObject({ delta: 1, single: true, pokemon: [{ id: starter, label: "Bubu", level: before.level + 1 }] });
    await adapter.undoLevelUp(rise.id!);
    expect((await adapter.levelUpPokemon(tableId, starter, "Bubu")).level).toBe(before.level + 1);
  });

  it("refuses anyone else, a Pokémon out of the team, and its player once a game master turned the rise off", async () => {
    await as("Autre");
    await expect(adapter.levelUpPokemon(tableId, starter, "Bubu")).rejects.toThrow("Seul son joueur, ou un meneur d'une de ses tables, fait monter un Pokémon de niveau.");
    await as("Joueur");
    await expect(adapter.levelUpPokemon(null, "pc", "Chenipan")).rejects.toThrow("Seul un Pokémon de l'équipe monte de niveau.");
    await as("Meneuse");
    await adapter.setTeamLevelUp(tableId, playerId, false);
    await as("Joueur");
    await expect(adapter.levelUpPokemon(null, starter, "Bubu")).rejects.toThrow("Un meneur de votre table a désactivé la montée de niveau par le joueur.");
    await as("Meneuse");
    await adapter.setTeamLevelUp(tableId, playerId, true);
  });

  it("takes its status away from a Pokémon at 0 HP, and gives it none while it stays there", async () => {
    await as("Meneuse");
    await adapter.updatePokemon(tableId, starter, { status: "Poison" });
    expect((await adapter.setPokemonHp(tableId, starter, 0, "Bubu"))).toMatchObject({ hp: 0, status: null });
    await adapter.updatePokemon(tableId, starter, { status: "Brûlure" });
    await as("Joueur");
    expect((await pokemonOf(starter)).status).toBeNull();
    await as("Meneuse");
    await adapter.setPokemonHp(tableId, starter, 3, "Bubu");
    await adapter.updatePokemon(tableId, starter, { status: "Brûlure" });
    await as("Joueur");
    expect(await pokemonOf(starter)).toMatchObject({ hp: 3, status: "Brûlure" });
  });

  it("gives them the form of the season for every character when the site opens after the season changed", async () => {
    // A summer day: a Manternel of summer in the team, a Larveyette of summer in the PC.
    byHand((pokemon) => {
      pokemon.push({ ...pokemon[0], id: "manou", formId: "U542E", slot: 2, starter: false }, { ...pokemon[0], id: "larve", formId: "U540E", slot: null, starter: false });
    });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 6, 14));
    await as("Joueur");
    await adapter.applySeason();
    expect(((await read()).pokemon.filter((pokemon) => /^U54/.test(pokemon.formId)).map((pokemon) => pokemon.formId)).sort()).toEqual(["U540E", "U542E"]);
    // Winter came: every one of them changes, and the form of winter is owned in the Pokédex of their trainer.
    vi.setSystemTime(new Date(2026, 11, 28));
    await adapter.applySeason();
    const now = await read();
    expect(now.pokemon.filter((pokemon) => /^U54/.test(pokemon.formId)).map((pokemon) => pokemon.formId).sort()).toEqual(["U540H", "U542H"]);
    expect(now.pokemon.find((pokemon) => pokemon.id === starter)?.formId).toBe("U1");
    // The mark is kept with the character, as the trigger of the Pokédex writes it in the base.
    const kept = (JSON.parse(localStorage.getItem(CHARACTERS_KEY) ?? "[]") as Array<{ id: string; pokedex?: Array<{ pokemonId: string; owned: boolean }> }>)
      .find((one) => one.id === iris.id)!;
    expect(kept.pokedex?.find((mark) => mark.pokemonId === "U542H")).toMatchObject({ owned: true });
    expect((await adapter.loadPokedex())[iris.id].find((mark) => mark.pokemonId === "U540H")).toMatchObject({ owned: true, current: true });
  });

  it("meets them in the form of the season, with its types, whatever the block says", async () => {
    // In spring the block of spring and summer of the Plaine Conscience still lists a Manternel of summer.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 4, 2));
    const block = encounterBlock((await loadEncounters()).R1, "herbes", "jour", "printemps-ete")!;
    const slot = block.slots.find((one) => one.pokemonId === "U542E")!;
    const sides = Math.max(...block.slots.map((one) => one.max));
    vi.spyOn(Math, "random").mockReturnValue((slot.min - 0.5) / sides);
    await as("Meneuse");
    const met = await adapter.startEncounter(tableId, "R1", "herbes", "jour");
    expect(met.formId).toBe("U542P");
    expect(met.types).toEqual(["Plante", "Fée"]);
  });
});
