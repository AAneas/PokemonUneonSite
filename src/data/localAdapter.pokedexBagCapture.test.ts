import { beforeAll, describe, expect, it, vi } from "vitest";
import { emptySheet } from "../domain/character";
import { hpAtLevel } from "../domain/rules/stats";
import type { BallThrow, Character, Encounter, OwnedPokemon, StarterChoice, UserSettings } from "../types";
import { currentSeason, encounterBlock, type EncounterData } from "./encounterRules";
import encounters from "./encounters.json";
import { CHARACTERS_KEY, LocalAdapter } from "./localAdapter";
import { withoutDrops } from "./localTesting";
import { baseHpOf } from "./localRules";

// The Pokédex of each character, the bag and the simple capture in the browser: the same rules and messages as the
// sections 8 to 10 of supabase/migrations/0011_export_propositions_restauration.sql (src/db/pokedexBagCapture.db.test.ts
// tries those, with the same story).

const MOVES = { 5: ["Charge"] };
const DATA = encounters as unknown as EncounterData;
const ENCOUNTERS_KEY = "capture-styler.encounters";

type Row = Record<string, unknown> & { id: string };

/** Changes what the browser keeps, as the tests of the database change a table by hand. */
function patch(key: string, id: string, change: (row: Row & { pokemon: OwnedPokemon[] }) => void): void {
  const rows = JSON.parse(localStorage.getItem(key) ?? "[]") as Array<Row & { pokemon: OwnedPokemon[] }>;
  change(rows.find((row) => row.id === id)!);
  localStorage.setItem(key, JSON.stringify(rows));
}

/** A Pokémon put by hand with a character: in the team at `slot`, or at the PC. */
function extra(formId: string, slot: number | null): OwnedPokemon {
  return {
    id: crypto.randomUUID(), formId, nickname: "", sex: null, level: 5, hp: null, status: null, shiny: false, moves: [], heldItem: null,
    slot, starter: false, region: "", createdAt: new Date().toISOString(),
  };
}

/** A Ball thrown, with the Pokémon it caught and the encounter after it. */
type Thrown = BallThrow & { pokemon: OwnedPokemon | null; encounter: Encounter };

/** The Pokémon caught by a throw. */
function caughtBy(result: Thrown): OwnedPokemon {
  if (result.outcome !== "captured" || !result.pokemon) throw new Error("Rien n'a été capturé.");
  return result.pokemon;
}

describe("the Pokédex of each character, the bag and the simple capture of the local adapter", () => {
  const adapter = new LocalAdapter();
  const as = async (pseudonyme: string) => { await adapter.signOut(); return adapter.signIn(pseudonyme, ""); };
  let tableId: string;
  let iris: Character;
  let zoe: Character;
  let leo: Character;

  /** A character of the account signed in, with a first Pokémon; at the table, unless said otherwise. */
  const create = async (name: string, starter: Partial<StarterChoice> & { pokemonId: string }, table: string | null = tableId, npc = false) => {
    const draft = await adapter.createCharacter({ npc, tableId: table });
    await adapter.saveCharacter(draft.id, { ...emptySheet(table), name, starter: { nickname: "", sex: null, shiny: false, ...starter } });
    return adapter.completeCharacter(draft.id, MOVES);
  };
  const pokedex = () => adapter.loadPokedex();
  const markOf = async (character: string, pokemonId: string) => (await pokedex())[character]?.find((mark) => mark.pokemonId === pokemonId);
  const characterOf = async (id: string) => (await adapter.listCharacters()).find((character) => character.id === id)!;
  /** The bag of a character as a member of the table sees it. */
  const bagSeen = async (id: string) => (await adapter.listTableCharacters(tableId)).find((one) => one.id === id)!.items;
  const events = () => adapter.listTableEvents(0, tableId);
  const points = () => adapter.listRestorePoints(tableId);
  const start = (place = "herbes", period: "jour" | "nuit" | null = "jour") => adapter.startEncounter(tableId, "V1", place as never, period);
  /** A Ball made ready by `player`, thrown at once by the game master; `player` signed in again after (unless `stay`). */
  const throwNow = async (player: string, encounterId: string, characterId: string, ball: string, moves: string[] = [], stay = false): Promise<Thrown> => {
    await as(player);
    await adapter.throwBall(encounterId, characterId, ball, moves);
    await as("Meneuse");
    const result = await adapter.resolveThrows(encounterId, [characterId]);
    if (!stay) await as(player);
    return { ...result.throws[0], pokemon: result.pokemon, encounter: result.encounter };
  };

  beforeAll(async () => {
    localStorage.clear();
    // What a Pokémon leaves is told in localAdapter.drops.test.ts.
    await withoutDrops();
    const master = await adapter.signUp("Meneuse", "");
    const table = await adapter.createTable(master.id, "Uneon");
    tableId = table.id;
    for (const name of ["Autre", "Quatrième", "Joueur"]) {
      await adapter.signOut();
      const user = await adapter.signUp(name, "");
      await adapter.joinTable(user.id, table.inviteCode);
    }
    await adapter.signOut();
    await adapter.signUp("Inconnu", "");
    const player = await as("Joueur");
    // Before having a character, the player marked two Pokémon as wanted for the account (one identifier is not one).
    await adapter.saveUserSettings(player.id, { wanted: ["U7", "pas un Pokémon !"] } as UserSettings);
    iris = await create("Iris", { pokemonId: "U1", sex: "f" });
    await as("Autre");
    zoe = await create("Zoé", { pokemonId: "U4", sex: "m" });
  });

  it("gives each character a Pokédex of its own: owned as soon as a Pokémon comes, wanted from the account, read by its player only", async () => {
    await as("Joueur");
    const mine = await pokedex();
    expect(Object.keys(mine)).toEqual([iris.id]);
    expect(mine[iris.id]).toEqual([
      { pokemonId: "U1", seen: false, owned: true, current: true, shiny: false, wanted: false },
      { pokemonId: "U7", seen: false, owned: false, current: false, shiny: false, wanted: true },
    ]);
    // Never in what the site gets of the character.
    for (const hidden of ["pokedex", "pokedexSeenReward", "pokedexOwnedReward"]) expect(await characterOf(iris.id)).not.toHaveProperty(hidden);
    await as("Meneuse");
    expect(await pokedex()).toEqual({});

    // A character made later gets the wanted Pokémon of the account too.
    await as("Joueur");
    leo = await create("Léo", { pokemonId: "U4", sex: "m" }, null);
    expect(await markOf(leo.id, "U7")).toMatchObject({ wanted: true });
    await adapter.setPokedexWanted(iris.id, "U10", true);
    await adapter.setPokedexWanted(null, "U13", true);
    let marks = await pokedex();
    expect(marks[iris.id].filter((mark) => mark.wanted).map((mark) => mark.pokemonId)).toEqual(["U10", "U13", "U7"]);
    expect(marks[leo.id].filter((mark) => mark.wanted).map((mark) => mark.pokemonId)).toEqual(["U13", "U7"]);
    await adapter.setPokedexWanted(null, "U13", false);
    marks = await pokedex();
    expect(marks[iris.id].map((mark) => mark.pokemonId)).toEqual(["U1", "U10", "U7"]);
    await expect(adapter.setPokedexWanted(zoe.id, "U10", true)).rejects.toThrow("Personnage introuvable.");
    await expect(adapter.setPokedexWanted(iris.id, "U1'; --", true)).rejects.toThrow("Pokémon inconnu.");

    // An evolution: the species before stays owned, previously (no longer current).
    const first = iris.pokemon[0];
    await as("Meneuse");
    await adapter.evolvePokemon(tableId, first.id, "U2", "Bulbizarre", "Herbizarre");
    await adapter.updatePokemon(tableId, first.id, { shiny: true });
    await as("Joueur");
    expect(await markOf(iris.id, "U1")).toMatchObject({ owned: true, current: false, shiny: false });
    expect(await markOf(iris.id, "U2")).toMatchObject({ owned: true, current: true, shiny: true });
    // A game master who takes the shininess back takes the stars back too.
    await as("Meneuse");
    await adapter.updatePokemon(tableId, first.id, { shiny: false });
    await as("Joueur");
    expect(await markOf(iris.id, "U2")).toMatchObject({ shiny: false });
  });

  it("fills the bag by a game master of the table, seen by the whole table", async () => {
    const refusal = "Seul un meneur d'une table où joue ce personnage remplit son sac.";
    await as("Joueur");
    await expect(adapter.addItem(tableId, iris.id, "Poké Ball", 5)).rejects.toThrow(refusal);
    await as("Meneuse");
    await expect(adapter.addItem(tableId, leo.id, "Poké Ball", 5)).rejects.toThrow(refusal);
    await expect(adapter.addItem(tableId, iris.id, "Capstick", 1)).rejects.toThrow("Le Capstick se donne par la case de la fiche du personnage.");
    for (const quantity of [0, 1.5, 1_000_000_001]) {
      await expect(adapter.addItem(tableId, iris.id, "Potion", quantity)).rejects.toThrow("La quantité est un nombre entier différent de 0.");
    }
    await expect(adapter.addItem(tableId, iris.id, "  ", 1)).rejects.toThrow("Objet inconnu.");
    expect(await adapter.addItem(tableId, iris.id, " Poké Ball ", 5)).toEqual([{ item: "Poké Ball", quantity: 5 }]);
    await adapter.addItem(tableId, iris.id, "Potion", 2);
    await adapter.addItem(tableId, iris.id, "Poké Ball", 3);
    await expect(adapter.addItem(tableId, iris.id, "Potion", -3)).rejects.toThrow("Il n'y a pas assez de « Potion » dans le sac.");
    await expect(adapter.addItem(tableId, iris.id, "Potion", 1_000_000_000)).rejects.toThrow("Un sac garde au plus un milliard d'exemplaires d'un objet.");
    // The whole table sees it: the player, and another player of the table.
    await as("Joueur");
    expect((await characterOf(iris.id)).items).toEqual([{ item: "Poké Ball", quantity: 8 }, { item: "Potion", quantity: 2 }]);
    await as("Autre");
    expect(await bagSeen(iris.id)).toEqual([{ item: "Poké Ball", quantity: 8 }, { item: "Potion", quantity: 2 }]);
    expect((await events()).filter((event) => event.type === "item").map((event) => event.payload)).toEqual([
      expect.objectContaining({ action: "add", item: "Poké Ball", quantity: 5, characterName: "Iris" }),
      expect.objectContaining({ action: "add", item: "Potion", quantity: 2 }),
      expect.objectContaining({ action: "add", item: "Poké Ball", quantity: 3 }),
    ]);

    // An object of no list goes in the pocket a game master chose (or created), for this table (migration 0012).
    await expect(adapter.setItemPocket(tableId, "Carte au trésor", "Cartes")).rejects.toThrow("Seul un meneur de la table range un objet dans une poche.");
    await as("Meneuse");
    await expect(adapter.setItemPocket(tableId, "Carte au trésor", "  ")).rejects.toThrow("Il faut un objet et une poche.");
    await adapter.setItemPocket(tableId, " Carte au trésor ", " Cartes ");
    await adapter.addItem(tableId, iris.id, "Carte au trésor", 1);
    await as("Autre");
    expect(await bagSeen(iris.id)).toContainEqual({ item: "Carte au trésor", quantity: 1, category: "Cartes" });
    expect(await adapter.listTableItems(tableId)).toEqual([{ item: "Carte au trésor", category: "Cartes" }]);
    const stranger = await as("Inconnu");
    await expect(adapter.listTableItems(tableId)).rejects.toThrow("Vous n'êtes pas dans cette table.");
    // Another table knows nothing of it.
    const elsewhere = await adapter.createTable(stranger.id, "Ailleurs");
    expect(await adapter.listTableItems(elsewhere.id)).toEqual([]);
    await adapter.deleteTable(elsewhere.id);
    // Taken out again: the bag of the next tests is the one above.
    await as("Meneuse");
    await adapter.addItem(tableId, iris.id, "Carte au trésor", -1);
  });

  it("lets the player give an object to another character of the table, a non-player one too, with a restore point before", async () => {
    const elsewhere = "Un objet se donne à un autre personnage de la table.";
    await as("Autre");
    await expect(adapter.giveItem(tableId, iris.id, "Potion", 1, zoe.id)).rejects.toThrow("Seul son joueur donne les objets d'un personnage.");
    await as("Joueur");
    await expect(adapter.giveItem(tableId, iris.id, "Potion", 1, iris.id)).rejects.toThrow(elsewhere);
    await expect(adapter.giveItem(tableId, iris.id, "Potion", 1, leo.id)).rejects.toThrow(elsewhere);
    await expect(adapter.giveItem(tableId, iris.id, "Potion", 0, zoe.id)).rejects.toThrow("La quantité est un nombre entier positif.");
    await expect(adapter.giveItem(tableId, iris.id, "Potion", 3, zoe.id)).rejects.toThrow("Il n'y a pas assez de « Potion » dans le sac.");
    expect(await adapter.giveItem(tableId, iris.id, "Potion", 1, zoe.id)).toEqual([{ item: "Poké Ball", quantity: 8 }, { item: "Potion", quantity: 1 }]);
    expect(await bagSeen(zoe.id)).toEqual([{ item: "Potion", quantity: 1 }]);
    expect((await events()).at(-1)).toMatchObject({ type: "item", payload: { action: "give", item: "Potion", quantity: 1, toName: "Zoé", characterName: "Iris" } });
    await as("Meneuse");
    expect((await points())[0]).toMatchObject({ reason: "gift", payload: { characterName: "Iris", toName: "Zoé", item: "Potion", quantity: 1 } });

    // A non-player character of the table: its game master sees its bag and can use it.
    const guard = await create("Garde", { pokemonId: "U16", sex: "m" }, tableId, true);
    await as("Joueur");
    await adapter.giveItem(tableId, iris.id, "Poké Ball", 1, guard.id);
    await as("Meneuse");
    expect((await characterOf(guard.id)).items).toEqual([{ item: "Poké Ball", quantity: 1 }]);
    await adapter.giveItem(tableId, guard.id, "Poké Ball", 1, iris.id);
    await as("Joueur");
    expect((await characterOf(iris.id)).items).toEqual([{ item: "Poké Ball", quantity: 8 }, { item: "Potion", quantity: 1 }]);
  });

  it("makes a Pokémon hold an object of the bag, the one it held going back to the bag", async () => {
    await as("Joueur");
    const first = (await characterOf(iris.id)).pokemon[0];
    await as("Autre");
    await expect(adapter.holdItem(tableId, first.id, "Potion", "Herbizarre"))
      .rejects.toThrow("Seul son dresseur, ou un meneur d'une table où il joue, fait tenir un objet à un Pokémon.");
    await as("Joueur");
    await expect(adapter.holdItem(tableId, first.id, "Super Ball", "Herbizarre")).rejects.toThrow("Il n'y a pas assez de « Super Ball » dans le sac.");
    expect(await adapter.holdItem(tableId, first.id, "Potion", "Herbizarre")).toMatchObject({ heldItem: "Potion" });
    expect((await characterOf(iris.id)).items).toEqual([{ item: "Poké Ball", quantity: 8 }]);
    expect(await adapter.holdItem(tableId, first.id, "Poké Ball", "Herbizarre")).toMatchObject({ heldItem: "Poké Ball" });
    expect((await characterOf(iris.id)).items).toEqual([{ item: "Poké Ball", quantity: 7 }, { item: "Potion", quantity: 1 }]);
    expect(await adapter.holdItem(tableId, first.id, null, "Herbizarre")).toMatchObject({ heldItem: null });
    expect((await characterOf(iris.id)).items).toEqual([{ item: "Poké Ball", quantity: 8 }, { item: "Potion", quantity: 1 }]);
    // A game master of the table may too, for corrections.
    await as("Meneuse");
    expect(await adapter.holdItem(tableId, first.id, "Potion", "Herbizarre")).toMatchObject({ heldItem: "Potion" });
    expect((await events()).filter((event) => event.type === "item").slice(-2).map((event) => event.payload)).toEqual([
      expect.objectContaining({ action: "take", item: "Poké Ball", pokemon: "Herbizarre" }),
      expect.objectContaining({ action: "hold", item: "Potion", pokemon: "Herbizarre" }),
    ]);
  });

  it("starts an encounter by a game master: a wild Pokémon drawn in the zone, seen from the level Confirmé on", async () => {
    await as("Joueur");
    await expect(start()).rejects.toThrow("Seul un meneur de la table lance une rencontre.");
    expect(await adapter.getTableEncounter(tableId)).toBeNull();
    await as("Meneuse");
    await expect(start("lave")).rejects.toThrow("Lieu de rencontre inconnu.");
    await expect(adapter.startEncounter(tableId, "R4", "herbes", "jour")).rejects.toThrow("Aucun Pokémon ne se rencontre ici à ce moment.");
    // Zoé reached the level Confirmé: what she meets becomes « seen ». Iris is a beginner: nothing does.
    await adapter.updateCharacter(tableId, zoe.id, { expertise: "confirme" });

    const met = await start();
    const block = encounterBlock(DATA.V1, "herbes", "jour", currentSeason())!;
    const slot = block.slots.find((one) => one.pokemonId === met.formId)!;
    expect(slot).toBeDefined();
    expect(met).toMatchObject({ zone: "V1", place: "herbes", period: block.period ?? "", season: block.season ?? "", level: slot.level, state: "active",
      hp: null, turns: 0, bonus: 0, wantsToJoin: false, awaiting: false, throws: 0, hpPercent: 100, lastThrow: null });
    expect(met.maxHp).toBe(hpAtLevel((await baseHpOf(met.formId))!, slot.level));
    expect(slot.femaleRatio === null ? met.sex === null : ["m", "f"].includes(met.sex ?? "")).toBe(true);
    expect((await events()).at(-1)).toMatchObject({ type: "encounter", payload: { action: "start", formId: met.formId, level: met.level, place: "herbes" } });

    // The players receive its HP as the expertise of their character allows: a word for a beginner.
    await as("Joueur");
    const seen = await adapter.getTableEncounter(tableId);
    expect(seen).toMatchObject({ id: met.id, formId: met.formId, hpWord: "En pleine forme" });
    for (const hidden of ["hpPercent", "hp", "maxHp", "bonus", "wantsToJoin", "startedBy", "pokemonId"]) expect(seen).not.toHaveProperty(hidden);
    expect((await markOf(iris.id, met.formId))?.seen ?? false).toBe(false);
    await as("Autre");
    expect(await markOf(zoe.id, met.formId)).toMatchObject({ seen: true });
    // The types: for the game master, and from the level Confirmé on; Iris, a beginner, scans the Pokémon to see them.
    expect(met.types.length).toBeGreaterThan(0);
    expect(met).toMatchObject({ typesKnown: true });
    expect(await adapter.getTableEncounter(tableId)).toMatchObject({ typesKnown: true, types: met.types });
    await as("Joueur");
    expect(await adapter.getTableEncounter(tableId)).toMatchObject({ typesKnown: false, types: [] });
    expect(await adapter.encounterAction(met.id, "scan")).toMatchObject({ typesKnown: true, types: met.types });
    expect(await markOf(iris.id, met.formId)).toMatchObject({ seen: true });
    // A second scan tells nothing new to the table.
    await adapter.encounterAction(met.id, "scan");
    await as("Meneuse");
    expect((await events()).filter((event) => event.payload.action === "scan")).toEqual([
      expect.objectContaining({ type: "encounter", characterId: iris.id, payload: { action: "scan", characterName: "Iris", formId: met.formId } }),
    ]);
    await as("Inconnu");
    await expect(adapter.getTableEncounter(tableId)).rejects.toThrow("Vous n'êtes pas dans cette table.");

    // A game master sets its HP, status, turns and bonus; the players cannot.
    await as("Joueur");
    await expect(adapter.updateEncounter(met.id, { hp: 1 })).rejects.toThrow("Seul un meneur de la table change la rencontre.");
    await as("Meneuse");
    for (const bad of [{ hp: -1 }, { hp: 1.5 }, { level: 0 }, { turns: 1001 }, { bonus: 101 }, { status: "Fatigue" }]) {
      await expect(adapter.updateEncounter(met.id, bad)).rejects.toThrow();
    }
    const changed = await adapter.updateEncounter(met.id, { hp: 5, status: "Sommeil", bonus: 10, turns: 2 });
    expect(changed).toMatchObject({ hp: 5, status: "Sommeil", bonus: 10, turns: 2, hpPercent: Math.round(500 / met.maxHp!) });
    // What is left undefined stays.
    expect(await adapter.updateEncounter(met.id, { hp: undefined, level: undefined })).toMatchObject({ hp: 5, level: met.level });
  });

  it("makes a Ball of the bag ready: impossible on a fainted or legendary Pokémon; thrown by the game master, lost when it fails", async () => {
    await as("Meneuse");
    const met = (await adapter.getTableEncounter(tableId))!;
    await as("Autre");
    await expect(adapter.throwBall(met.id, iris.id, "Poké Ball", [])).rejects.toThrow("Seul son joueur, ou un meneur de la table, lance les Balls d'un personnage.");
    await expect(adapter.throwBall(met.id, zoe.id, "Poké Ball", [])).rejects.toThrow("Il n'y a plus de « Poké Ball » dans le sac.");
    await as("Joueur");
    await expect(adapter.throwBall(met.id, leo.id, "Poké Ball", [])).rejects.toThrow("Ce personnage ne joue pas à cette table.");
    await expect(adapter.throwBall(met.id, iris.id, "Snatch Ball", [])).rejects.toThrow("Cette Ball ne sert pas contre un Pokémon sauvage.");
    // A fainted Pokémon, a legendary one (even with a Master Ball): the Ball stays in the bag.
    await as("Meneuse");
    await adapter.updateEncounter(met.id, { hp: 0 });
    await as("Joueur");
    await expect(adapter.throwBall(met.id, iris.id, "Poké Ball", [])).rejects.toThrow("Un Pokémon K.O. ne peut pas être capturé.");
    await as("Meneuse");
    await adapter.updateEncounter(met.id, { hp: null });
    patch(ENCOUNTERS_KEY, met.id, (row) => { row.restricted = true; });
    await adapter.addItem(tableId, iris.id, "Master Ball", 1);
    await as("Joueur");
    await expect(adapter.throwBall(met.id, iris.id, "Master Ball", [])).rejects.toThrow("Ce Pokémon ne peut pas être capturé avant l'amélioration finale du Capstick.");
    patch(ENCOUNTERS_KEY, met.id, (row) => { row.restricted = false; });
    // The Potion is held by Herbizarre since the game master gave it.
    expect((await characterOf(iris.id)).items).toEqual([{ item: "Master Ball", quantity: 1 }, { item: "Poké Ball", quantity: 8 }]);

    // Level 100 and a bonus of -100: it cannot be caught. The Ball made ready stays in the bag until it is thrown.
    await as("Meneuse");
    await expect(adapter.resolveThrows(met.id, [])).rejects.toThrow("Aucune Ball n'est prête.");
    const pointsBefore = (await points()).length;
    await adapter.updateEncounter(met.id, { level: 100, bonus: -100, status: null });
    await as("Joueur");
    const ready = await adapter.throwBall(met.id, iris.id, "Poké Ball", ["Charge"]);
    expect(ready).toMatchObject({ outcome: "requested", message: "Votre Ball est prête : le meneur choisit l'ordre des lancers. Elle ne quitte le sac que si elle est lancée." });
    expect(ready.encounter.throwRequests).toEqual([{ characterId: iris.id, characterName: "Iris", ball: "Poké Ball", at: expect.any(String) }]);
    expect((await characterOf(iris.id)).items).toContainEqual({ item: "Poké Ball", quantity: 8 });
    await expect(adapter.resolveThrows(met.id, [iris.id])).rejects.toThrow("Seul un meneur de la table lance les Balls prêtes.");
    const failed = await throwNow("Joueur", met.id, iris.id, "Poké Ball", ["Charge"], true);
    expect(failed).toMatchObject({ n: 1, ball: "Poké Ball", outcome: "failed", shakes: 1, characterName: "Iris", destination: null, pokemon: null });
    for (const hidden of ["score", "roll"]) expect(failed).not.toHaveProperty(hidden);
    expect(failed.encounter).toMatchObject({ awaiting: true, throws: 1, state: "active", throwRequests: [], lastThrow: { outcome: "failed", shakes: 1 } });
    await as("Joueur");
    expect(await adapter.getTableEncounter(tableId)).not.toHaveProperty("hp");
    expect((await characterOf(iris.id)).items).toContainEqual({ item: "Poké Ball", quantity: 7 });
    // Noted in the journal without the roll, and followed by a restore point.
    const noted = (await events()).at(-1)!;
    expect(noted).toMatchObject({ type: "capture", characterId: iris.id, payload: { ball: "Poké Ball", outcome: "failed", shakes: 1, formId: met.formId, characterName: "Iris" } });
    expect(Object.keys(noted.payload).sort()).toEqual(["ball", "characterName", "destination", "formId", "level", "outcome", "shakes", "shiny"]);
    await as("Meneuse");
    expect(await points()).toHaveLength(pointsBefore + 1);
    expect((await points())[0]).toMatchObject({ reason: "capture", payload: { characterName: "Iris", formId: met.formId, outcome: "failed" } });

    // Any number of Balls may be made ready meanwhile, one per character: the last one chosen, at the end of the line.
    await adapter.addItem(tableId, zoe.id, "Poké Ball", 2);
    await as("Joueur");
    await adapter.throwBall(met.id, iris.id, "Master Ball", []);
    await as("Autre");
    await adapter.throwBall(met.id, zoe.id, "Poké Ball", []);
    await as("Joueur");
    await adapter.throwBall(met.id, iris.id, "Poké Ball", []);
    await as("Autre");
    expect((await adapter.getTableEncounter(tableId))!.throwRequests).toEqual([
      { characterId: zoe.id, characterName: "Zoé", ball: "Poké Ball", at: expect.any(String) },
      { characterId: iris.id, characterName: "Iris", ball: "Poké Ball", at: expect.any(String) },
    ]);
    await expect(adapter.cancelThrow(met.id, iris.id)).rejects.toThrow("Seul son joueur, ou un meneur de la table, retire la Ball d'un personnage.");
    expect((await characterOf(zoe.id)).items).toContainEqual({ item: "Poké Ball", quantity: 2 });
    await as("Meneuse");
    expect((await events()).at(-1)).toMatchObject({ type: "encounter", characterId: iris.id, payload: { action: "throw_request", characterName: "Iris", ball: "Poké Ball" } });
    // What the Pokémon does after the Ball that failed comes first.
    await expect(adapter.resolveThrows(met.id, [iris.id, zoe.id])).rejects.toThrow("Dites d'abord ce que fait le Pokémon après la Ball ratée.");
    expect(await adapter.encounterAction(met.id, "stay")).toMatchObject({ turns: 3, awaiting: false });
    // In the order of the game master: Iris, then Zoé; both fail.
    const both = await adapter.resolveThrows(met.id, [iris.id, zoe.id]);
    expect(both.throws.map((thrown) => [thrown.n, thrown.characterName, thrown.outcome])).toEqual([[2, "Iris", "failed"], [3, "Zoé", "failed"]]);
    expect(both).toMatchObject({ pokemon: null, encounter: { awaiting: true, throws: 3, throwRequests: [], lastThrow: { n: 3, characterName: "Zoé" } } });
    expect(both.encounter.turnThrows?.map((thrown) => thrown.n)).toEqual([2, 3]);
    expect((await events()).at(-1)).toMatchObject({ type: "capture", payload: { characterName: "Zoé" } });
    await as("Joueur");
    expect((await characterOf(iris.id)).items).toContainEqual({ item: "Poké Ball", quantity: 6 });
    // A Ball taken back by its player stays in the bag.
    await adapter.throwBall(met.id, iris.id, "Poké Ball", []);
    expect((await adapter.cancelThrow(met.id, iris.id)).throwRequests).toEqual([]);
    await as("Autre");
    expect((await characterOf(zoe.id)).items).toContainEqual({ item: "Poké Ball", quantity: 1 });

    // The game master says what the wild Pokémon does: it attacks (next turn; the Rapide Ball loses its bonus).
    await as("Joueur");
    await expect(adapter.encounterAction(met.id, "stay")).rejects.toThrow("Seul un meneur de la table décide de la suite de la rencontre.");
    await as("Meneuse");
    expect(await adapter.encounterAction(met.id, "attack")).toMatchObject({ turns: 4, attacked: true, awaiting: false });
    await expect(adapter.encounterAction(met.id, "danse" as never)).rejects.toThrow("Action inconnue.");
  });

  it("catches the Pokémon: it keeps its HP and status, joins the team, once only, and is owned; the Balls left stay in the bags", async () => {
    await as("Meneuse");
    const met = (await adapter.getTableEncounter(tableId))!;
    await adapter.updateEncounter(met.id, { level: 5, bonus: 100, hp: 3, status: "Paralysie" });
    await as("Autre");
    await adapter.throwBall(met.id, zoe.id, "Poké Ball", []);
    await as("Joueur");
    await adapter.throwBall(met.id, iris.id, "Poké Ball", ["Charge", "Rugissement", "Charge"]);
    await as("Meneuse");
    const result = await adapter.resolveThrows(met.id, [iris.id, zoe.id]);
    expect(result.throws).toEqual([expect.objectContaining({ outcome: "captured", shakes: 3, destination: "team", characterName: "Iris" })]);
    expect(result.pokemon).toMatchObject({ formId: met.formId, level: 5, hp: 3, status: "Paralysie", slot: 2, nickname: "", sex: met.sex, shiny: met.shiny,
      moves: ["Charge", "Rugissement"], sealed: false, heldItem: null });
    expect(result.encounter).toMatchObject({ state: "captured", capturedBy: iris.id, capturedByName: "Iris", awaiting: false, capturedPokemonId: result.pokemon!.id });
    // Zoé's Ball did not leave: she chooses again what to do.
    expect((await events()).at(-1)).toMatchObject({ type: "encounter", payload: { action: "throws_left", names: ["Zoé"], captured: true, formId: met.formId } });
    await as("Autre");
    expect((await characterOf(zoe.id)).items).toContainEqual({ item: "Poké Ball", quantity: 1 });
    await expect(adapter.throwBall(met.id, zoe.id, "Poké Ball", [])).rejects.toThrow("Ce Pokémon a déjà été capturé.");
    // Everyone still sees how it ended, for a few minutes.
    expect(await adapter.getTableEncounter(tableId)).toMatchObject({ id: met.id, state: "captured", capturedByName: "Iris",
      lastThrow: { n: 4, outcome: "captured", shakes: 3, characterName: "Iris", destination: "team" } });
    await as("Joueur");
    expect(await markOf(iris.id, met.formId)).toMatchObject({ owned: true, current: true });
    expect((await characterOf(iris.id)).pokemon.map((pokemon) => pokemon.slot)).toEqual([1, 2]);
  });

  it("heals with the Soin Ball, catches anyway a Pokémon that wants to join or with a Master Ball, then keeps the Ball closed beyond six", async () => {
    // In the water, day and night alike.
    await as("Meneuse");
    const water = await start("eau", null);
    expect(water).toMatchObject({ place: "eau", period: "" });
    await adapter.addItem(tableId, iris.id, "Soin Ball", 1);
    await adapter.updateEncounter(water.id, { hp: 1, status: "Brûlure", level: 100, bonus: -100, wantsToJoin: true });
    expect(await throwNow("Joueur", water.id, iris.id, "Soin Ball")).toMatchObject({ outcome: "captured", destination: "team", pokemon: { hp: null, status: null, slot: 3 } });

    await as("Meneuse");
    const third = await start("visible", "nuit");
    // Latias, Latios or Chongjian may come: not this time.
    patch(ENCOUNTERS_KEY, third.id, (row) => { row.restricted = false; });
    await adapter.updateEncounter(third.id, { level: 100, bonus: -100 });
    expect(await throwNow("Joueur", third.id, iris.id, "Master Ball")).toMatchObject({ outcome: "captured", pokemon: { slot: 4 } });

    // Six in the team: without the Capstick, the Ball stays closed; with it, the Pokémon can go to the PC.
    patch(CHARACTERS_KEY, iris.id, (row) => { row.pokemon.push(extra("U16", 5), extra("U19", 6)); });
    await as("Meneuse");
    const fourthOne = await start();
    await adapter.updateEncounter(fourthOne.id, { bonus: 100 });
    const closed = await throwNow("Joueur", fourthOne.id, iris.id, "Poké Ball");
    expect(closed).toMatchObject({ outcome: "captured", destination: "closed-ball", pokemon: { slot: null, sealed: true } });
    const sealed = caughtBy(closed);
    await expect(adapter.holdItem(tableId, sealed.id, "Potion", "")).rejects.toThrow("Ce Pokémon est dans une Ball fermée.");
    await as("Meneuse");
    await adapter.updateCharacter(tableId, iris.id, { capstick: true });
    await as("Joueur");
    const stored = (character: Character) => character.pokemon.find((one) => one.id === sealed.id);
    // Not while no game master is connected.
    await expect(adapter.storePokemon(tableId, sealed.id, false)).rejects.toThrow("Aucun meneur n'est connecté");
    await as("Meneuse");
    await adapter.listTableEvents(0, null);
    const seen = localStorage.getItem("capture-styler.presence")!;
    await as("Joueur");
    // Signing out took them away: here they are still on the site, in another browser.
    localStorage.setItem("capture-styler.presence", seen);
    expect(stored(await adapter.storePokemon(tableId, sealed.id, false))).toMatchObject({ slot: null, sealed: false });
    await as("Meneuse");
    // As every deposit in the PC: a restore point before; already in the PC, nothing more.
    const deposit = (await points())[0];
    expect(deposit).toMatchObject({ reason: "deposit", payload: { characterName: "Iris", formId: sealed.formId, nickname: "" } });
    expect(stored(await adapter.storePokemon(tableId, sealed.id, false))).toMatchObject({ sealed: false });
    expect((await points())[0].id).toBe(deposit.id);
    const fifth = await start();
    await adapter.updateEncounter(fifth.id, { bonus: 100 });
    expect(await throwNow("Joueur", fifth.id, iris.id, "Poké Ball")).toMatchObject({ outcome: "captured", destination: "pc", pokemon: { slot: null, sealed: false } });
  });

  it("lets a player ask for another encounter, which the game master gives or refuses; the wild Pokémon may flee", async () => {
    await as("Meneuse");
    const met = await start();
    await expect(adapter.encounterAction(met.id, "request_reroll")).rejects.toThrow("Seul un joueur qui a un personnage à la table demande une relance.");
    await as("Joueur");
    expect(await adapter.encounterAction(met.id, "request_reroll")).toMatchObject({ rerollRequest: "Iris" });
    await as("Meneuse");
    expect((await events()).at(-1)).toMatchObject({ type: "encounter", payload: { action: "reroll_request", characterName: "Iris" } });
    expect(await adapter.encounterAction(met.id, "refuse_reroll")).toMatchObject({ rerollRequest: null });
    expect((await events()).at(-1)).toMatchObject({ type: "encounter", payload: { action: "reroll_refused", characterName: "Iris" } });
    await as("Joueur");
    await adapter.encounterAction(met.id, "request_reroll");
    await as("Meneuse");
    const again = await adapter.encounterAction(met.id, "reroll");
    expect(again.id).not.toBe(met.id);
    expect(again).toMatchObject({ state: "active", place: "herbes", rerollRequest: null });
    // The reroll is noted just before the new encounter.
    expect((await events()).filter((event) => event.type === "encounter").map((event) => event.payload.action).slice(-2)).toEqual(["reroll", "start"]);
    // One encounter at a time: the one before has ended.
    expect((JSON.parse(localStorage.getItem(ENCOUNTERS_KEY)!) as Row[]).find((row) => row.id === met.id)).toMatchObject({ state: "ended" });
    expect(await adapter.encounterAction(again.id, "flee")).toMatchObject({ state: "fled" });
    await expect(adapter.encounterAction(again.id, "stay")).rejects.toThrow("Cette rencontre est terminée.");
    await expect(adapter.updateEncounter(again.id, { hp: 1 })).rejects.toThrow("Cette rencontre est terminée.");
    await as("Joueur");
    expect(await adapter.getTableEncounter(tableId)).toMatchObject({ id: again.id, state: "fled" });
    expect((await events()).at(-1)).toMatchObject({ type: "encounter", payload: { action: "flee" } });
    // Five minutes later, it no longer shows.
    const later = Date.now() + 5 * 60 * 1000 + 1000;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(later);
    try {
      expect(await adapter.getTableEncounter(tableId)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("rewards each ten Pokémon seen and owned once, even lost and owned again", async () => {
    await as("Quatrième");
    const noe = await create("Noé", { pokemonId: "U1", sex: "m" });
    // Eight more species, at the PC: nine owned, nine seen (an owned species counts as seen).
    patch(CHARACTERS_KEY, noe.id, (row) => { for (let n = 40; n <= 47; n += 1) row.pokemon.push(extra(`U${n}`, null)); });
    await as("Meneuse");
    await adapter.addItem(tableId, noe.id, "Poké Ball", 3);
    await as("Quatrième");
    const ptdr = (await characterOf(noe.id)).ptdr;
    const catchOne = async () => {
      await as("Meneuse");
      const met = await start();
      patch(ENCOUNTERS_KEY, met.id, (row) => { row.formId = "U19"; row.restricted = false; });
      await adapter.updateEncounter(met.id, { bonus: 100 });
      return throwNow("Quatrième", met.id, noe.id, "Poké Ball");
    };
    const caught = caughtBy(await catchOne());
    expect((await characterOf(noe.id)).ptdr).toBe(ptdr + 50 + 100);
    const rewards = async () => (await events()).filter((event) => event.type === "pokedex" && event.characterId === noe.id);
    expect((await rewards()).map((event) => event.payload)).toEqual([
      expect.objectContaining({ kind: "seen", count: 10, ptdr: 50, characterName: "Noé" }),
      expect.objectContaining({ kind: "owned", count: 10, ptdr: 100 }),
    ]);
    // Released and caught again: the tier was rewarded already.
    await as("Meneuse");
    await expect(adapter.releasePokemon(tableId, caught.id, "Roucool")).rejects.toThrow("Seul son dresseur relâche un Pokémon.");
    await as("Quatrième");
    await adapter.releasePokemon(tableId, caught.id, "Roucool");
    expect(await markOf(noe.id, "U19")).toMatchObject({ owned: true, current: false });
    caughtBy(await catchOne());
    expect((await characterOf(noe.id)).ptdr).toBe(ptdr + 150);
    expect(await rewards()).toHaveLength(2);
  });

  it("releases a Pokémon after a restore point; what it held goes back to the bag", async () => {
    await as("Joueur");
    const first = (await characterOf(iris.id)).pokemon.find((pokemon) => pokemon.heldItem === "Potion")!;
    const after = await adapter.releasePokemon(tableId, first.id, "Herbizarre");
    expect(after.pokemon.find((pokemon) => pokemon.id === first.id)).toBeUndefined();
    expect(after.items).toContainEqual({ item: "Potion", quantity: 1 });
    expect((await events()).at(-1)).toMatchObject({ type: "release", payload: { pokemon: "Herbizarre", characterName: "Iris" } });
    expect(await markOf(iris.id, "U2")).toMatchObject({ owned: true, current: false });
    await as("Meneuse");
    expect((await points())[0]).toMatchObject({ reason: "release", payload: { characterName: "Iris", pokemon: "Herbizarre" } });
  });

  it("goes back to a restore point with the bags, the Pokédex (its « voulu » staying) and the Pokémon of then", async () => {
    // The first gift (Iris to Zoé): the point was made just before.
    await as("Meneuse");
    const gift = (await points()).filter((point) => point.reason === "gift").at(-1)!;
    await as("Joueur");
    await adapter.setPokedexWanted(iris.id, "U25", true);
    await as("Meneuse");
    await adapter.restoreTable(gift.id);
    await as("Joueur");
    const back = await characterOf(iris.id);
    expect(back.items).toEqual([{ item: "Poké Ball", quantity: 8 }, { item: "Potion", quantity: 2 }]);
    expect(back.pokemon.map((pokemon) => [pokemon.formId, pokemon.slot, pokemon.sealed])).toEqual([["U2", 1, false]]);
    expect(await bagSeen(zoe.id)).toEqual([]);
    const marks = (await pokedex())[iris.id];
    expect(marks.filter((mark) => mark.owned).map((mark) => mark.pokemonId)).toEqual(["U1", "U2"]);
    expect(marks.filter((mark) => mark.wanted).map((mark) => mark.pokemonId)).toEqual(["U10", "U25", "U7"]);
  });

  it("forgets the encounters of a table deleted", async () => {
    await as("Meneuse");
    await start();
    await adapter.deleteTable(tableId);
    expect(JSON.parse(localStorage.getItem(ENCOUNTERS_KEY) ?? "[]")).toEqual([]);
  });
});

describe("the characters the browser kept before the Pokédex", () => {
  it("gives them a Pokédex of their Pokémon and of the wanted ones of their account, without paying the tiers already reached", async () => {
    localStorage.clear();
    const adapter = new LocalAdapter();
    const user = await adapter.signUp("Ancienne", "");
    const draft = await adapter.createCharacter({});
    await adapter.saveCharacter(draft.id, { ...emptySheet(null), name: "Ancienne", starter: { pokemonId: "U1", nickname: "", sex: "f", shiny: false } });
    const done = await adapter.completeCharacter(draft.id, MOVES);
    await adapter.saveUserSettings(user.id, { wanted: ["U7"] } as UserSettings);
    // As kept before the migration 0011: without a Pokédex, with ten species.
    patch(CHARACTERS_KEY, done.id, (row) => {
      delete row.pokedex;
      delete row.pokedexSeenReward;
      delete row.pokedexOwnedReward;
      for (let n = 40; n <= 48; n += 1) row.pokemon.push(extra(`U${n}`, null));
    });
    const marks = (await adapter.loadPokedex())[done.id];
    expect(marks.filter((mark) => mark.owned && mark.current)).toHaveLength(10);
    expect(marks.filter((mark) => mark.wanted).map((mark) => mark.pokemonId)).toEqual(["U7"]);
    // Saved, the tiers it reached before count as rewarded: they pay nothing afterwards.
    await adapter.setPokedexWanted(done.id, "U10", true);
    const kept = (JSON.parse(localStorage.getItem(CHARACTERS_KEY)!) as Row[]).find((row) => row.id === done.id)!;
    expect(kept).toMatchObject({ pokedexOwnedReward: 1, pokedexSeenReward: 1, ptdr: done.ptdr });
  });
});
