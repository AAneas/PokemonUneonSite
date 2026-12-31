import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { encounterBlock, type EncounterData, type EncounterSeason } from "../data/encounterRules";
import encounters from "../data/encounters.json";
import workbook from "../data/pokedex.json";
import { hpAtLevel } from "../domain/rules/stats";
import { openTestDatabase, type TestDatabase } from "./testDatabase";

/**
 * Migration 0011, the two slices that follow the sheet (with the role of the public key only, as a story): the Pokédex
 * of each character (questionnaires 70 to 76), the bag (questionnaire 79) and the simple capture (slice 1). A game
 * master, three players of the table and a stranger to it.
 */

type Opened = { token: string; user: { id: string } };
type Pokemon = { id: string; formId: string; nickname: string; sex: string | null; level: number; hp: number | null; status: string | null;
  shiny: boolean; moves: string[]; heldItem: string | null; slot: number | null; sealed: boolean };
type Item = { item: string; quantity: number };
type Character = { id: string; sheet: { name: string }; ptdr: number; pokemon: Pokemon[]; items: Item[] };
type Table = { id: string; inviteCode: string };
type Mark = { pokemonId: string; seen: boolean; owned: boolean; current: boolean; shiny: boolean; wanted: boolean };
type RestorePoint = { id: number; reason: string; payload: Record<string, unknown> };
type TableEvent = { id: number; type: string; characterId: string | null; payload: Record<string, unknown> };
type Encounter = { id: string; zone: string; place: string; period: string; season: EncounterSeason; formId: string; level: number;
  sex: string | null; shiny: boolean; types: string[]; typesKnown?: boolean; status: string | null; turns: number; attacked: boolean; awaiting: boolean; rerollRequest: string | null;
  throws: number; lastThrow: Record<string, unknown> | null; state: string; capturedBy: string | null; capturedByName: string | null;
  throwRequests?: Array<Record<string, unknown>>; turnThrows?: Ball[]; capturedPokemonId?: string | null;
  hpPercent?: number; hpWord?: string; hp?: number | null; maxHp?: number | null; bonus?: number; wantsToJoin?: boolean };
type Ball = { n: number; ball: string; outcome: string; shakes: number; characterName: string; destination: string | null };
type Thrown = Ball & { pokemon: Pokemon | null; encounter: Encounter };
type Resolved = { throws: Ball[]; pokemon: Pokemon | null; encounter: Encounter };

let base: TestDatabase;
const call = (name: string, ...values: unknown[]) => base.call(name, ...values);
const MOVES = { 5: ["Charge"] };
const DATA = encounters as unknown as EncounterData;
const BASE_HP = new Map((workbook as unknown as Array<{ id: string; baseStats?: number[] | null }>).map((pokemon) => [pokemon.id, pokemon.baseStats?.[0]]));

describe("migration 0011: the Pokédex of each character, the bag and the simple capture", () => {
  let master: Opened;
  let player: Opened;
  let other: Opened;
  let fourth: Opened;
  let stranger: Opened;
  let table: Table;
  let iris: Character;
  let zoe: Character;
  let leo: Character;

  const pokedex = async (who: Opened) => (await call("load_pokedex", who.token)) as Record<string, Mark[]>;
  const markOf = async (who: Opened, character: string, pokemonId: string) => (await pokedex(who))[character]?.find((mark) => mark.pokemonId === pokemonId);
  const charactersOf = async (who: Opened) => (await call("list_characters", who.token)) as Character[];
  const characterOf = async (who: Opened, id: string) => (await charactersOf(who)).find((character) => character.id === id)!;
  const points = async () => (await call("list_restore_points", master.token, table.id)) as RestorePoint[];
  const events = async (who: Opened) => (await call("list_table_events", who.token, 0, table.id)) as TableEvent[];
  /** The bag of a character as another player of the table sees it. */
  const bagSeenBy = async (who: Opened, character: string) =>
    ((await call("list_table_characters", who.token, table.id)) as Array<{ id: string; items: Item[] }>).find((one) => one.id === character)!.items;
  const encounterOf = async (who: Opened) => (await call("get_table_encounter", who.token, table.id)) as Encounter | null;
  const start = async (place = "herbes", period: string | null = "jour") => (await call("start_encounter", master.token, table.id, "V1", place, period)) as Encounter;
  const change = async (encounter: Encounter, changes: Record<string, unknown>) => (await call("update_encounter", master.token, encounter.id, changes)) as Encounter;
  /** A Ball of the bag made ready (migration 0012): it leaves the bag only when the game master throws it. */
  const ready = async (who: Opened, encounter: Encounter, character: Character, ball: string, moves: unknown = []) =>
    (await call("throw_ball", who.token, encounter.id, character.id, ball, moves)) as { outcome: string; message: string; encounter: Encounter };
  const resolve = async (who: Opened, encounter: Encounter, order: string[]) =>
    (await call("resolve_throws", who.token, encounter.id, order)) as Resolved;
  /** A Ball made ready, thrown at once by the game master. */
  const throwBall = async (who: Opened, encounter: Encounter, character: Character, ball: string, moves: unknown = []): Promise<Thrown> => {
    await ready(who, encounter, character, ball, moves);
    const result = await resolve(master, encounter, [character.id]);
    return { ...result.throws[0], pokemon: result.pokemon, encounter: result.encounter };
  };
  /** A character of `who`, with a first Pokémon; at the table, unless said otherwise. */
  async function create(who: Opened, name: string, starter: Record<string, unknown>, tableId: string | null = table.id, npc = false) {
    const draft = (await call("create_character", who.token, npc, tableId)) as { id: string };
    await call("save_character", who.token, draft.id, { name, tableId, starter });
    return (await call("complete_character", who.token, draft.id, MOVES)) as Character;
  }

  beforeAll(async () => {
    base = await openTestDatabase();
    // What a Pokémon leaves is told in drops.db.test.ts.
    await base.admin("delete from public.zone_drops");
    master = (await call("sign_up", "Meneuse", "")) as Opened;
    player = (await call("sign_up", "Joueur", "")) as Opened;
    other = (await call("sign_up", "Autre", "")) as Opened;
    fourth = (await call("sign_up", "Quatrième", "")) as Opened;
    stranger = (await call("sign_up", "Inconnu", "")) as Opened;
    table = (await call("create_table", master.token, "Uneon")) as Table;
    for (const who of [player, other, fourth]) await call("join_table", who.token, table.inviteCode);
    // Before having a character, the player marked two Pokémon as wanted for the account (one identifier is not one).
    await call("save_user_settings", player.token, { wanted: ["U7", "pas un Pokémon !"] });
    iris = await create(player, "Iris", { pokemonId: "U1", sex: "f" });
    zoe = await create(other, "Zoé", { pokemonId: "U4", sex: "m" });
  });
  afterAll(async () => {
    await base.close();
  });

  it("keeps its tables and inner functions closed to the public key", async () => {
    for (const name of ["character_pokedex", "character_items", "encounter_slots", "table_encounters"]) {
      await expect(base.query(`select * from public.${name}`)).rejects.toThrow("permission denied");
    }
    for (const inner of ["pokedex_rewards(null, null, null)", "mark_pokedex_seen(null, null, 'U1')", "copy_account_wanted(null, null)",
      "bag_add(null, 'Potion', 1)", "character_items_json(null)", "item_name('Potion')", "pokemon_id_ok('U1')", "form_base_hp('U1')",
      "current_season()", "ball_bonus('Super Ball', 1, '{}', false, 0)", "status_capture_bonus('Gel')", "encounter_json(null, null)",
      "capture_score(51, 'Poké Ball', 10, 10, 10, null, 0, 0, '{}', false, 0)"]) {
      await expect(base.query(`select public.${inner}`)).rejects.toThrow("permission denied");
    }
  });

  it("gives each character a Pokédex of its own: owned as soon as a Pokémon comes, wanted from the account, read by its player only", async () => {
    const mine = await pokedex(player);
    expect(Object.keys(mine)).toEqual([iris.id]);
    expect(mine[iris.id]).toEqual([
      { pokemonId: "U1", seen: false, owned: true, current: true, shiny: false, wanted: false },
      { pokemonId: "U7", seen: false, owned: false, current: false, shiny: false, wanted: true },
    ]);
    // Not even a game master of the table reads it.
    expect(await pokedex(master)).toEqual({});

    // A character made later gets the wanted Pokémon of the account too.
    leo = await create(player, "Léo", { pokemonId: "U4", sex: "m" }, null);
    expect(await markOf(player, leo.id, "U7")).toMatchObject({ wanted: true });
    await call("set_pokedex_wanted", player.token, iris.id, "U10", true);
    await call("set_pokedex_wanted", player.token, null, "U13", true);
    let marks = await pokedex(player);
    expect(marks[iris.id].filter((mark) => mark.wanted).map((mark) => mark.pokemonId)).toEqual(["U10", "U13", "U7"]);
    expect(marks[leo.id].filter((mark) => mark.wanted).map((mark) => mark.pokemonId)).toEqual(["U13", "U7"]);
    await call("set_pokedex_wanted", player.token, null, "U13", false);
    marks = await pokedex(player);
    expect(marks[iris.id].map((mark) => mark.pokemonId)).toEqual(["U1", "U10", "U7"]);
    await expect(call("set_pokedex_wanted", player.token, zoe.id, "U10", true)).rejects.toThrow("Personnage introuvable.");
    await expect(call("set_pokedex_wanted", player.token, iris.id, "U1'; --", true)).rejects.toThrow("Pokémon inconnu.");

    // An evolution: the species before stays owned, previously (no longer current).
    const first = iris.pokemon[0];
    await call("evolve_pokemon", master.token, table.id, first.id, "U2", "Bulbizarre", "Herbizarre");
    await call("update_pokemon", master.token, table.id, first.id, { shiny: true });
    expect(await markOf(player, iris.id, "U1")).toMatchObject({ owned: true, current: false, shiny: false });
    expect(await markOf(player, iris.id, "U2")).toMatchObject({ owned: true, current: true, shiny: true });
    // A game master who takes the shininess back takes the stars back too.
    await call("update_pokemon", master.token, table.id, first.id, { shiny: false });
    expect(await markOf(player, iris.id, "U2")).toMatchObject({ shiny: false });
  });

  it("fills the bag by a game master of the table, seen by the whole table", async () => {
    const refusal = "Seul un meneur d'une table où joue ce personnage remplit son sac.";
    await expect(call("add_item", player.token, table.id, iris.id, "Poké Ball", 5)).rejects.toThrow(refusal);
    await expect(call("add_item", master.token, table.id, leo.id, "Poké Ball", 5)).rejects.toThrow(refusal);
    await expect(call("add_item", master.token, table.id, iris.id, "Capstick", 1)).rejects.toThrow("Le Capstick se donne par la case de la fiche du personnage.");
    await expect(call("add_item", master.token, table.id, iris.id, "Potion", 0)).rejects.toThrow("La quantité est un nombre entier différent de 0.");
    await expect(call("add_item", master.token, table.id, iris.id, "  ", 1)).rejects.toThrow("Objet inconnu.");
    expect(await call("add_item", master.token, table.id, iris.id, " Poké Ball ", 5)).toEqual([{ item: "Poké Ball", quantity: 5 }]);
    await call("add_item", master.token, table.id, iris.id, "Potion", 2);
    await call("add_item", master.token, table.id, iris.id, "Poké Ball", 3);
    await expect(call("add_item", master.token, table.id, iris.id, "Potion", -3)).rejects.toThrow("Il n'y a pas assez de « Potion » dans le sac.");
    // The whole table sees it: the player, and another player of the table.
    expect((await characterOf(player, iris.id)).items).toEqual([{ item: "Poké Ball", quantity: 8 }, { item: "Potion", quantity: 2 }]);
    expect(await bagSeenBy(other, iris.id)).toEqual([{ item: "Poké Ball", quantity: 8 }, { item: "Potion", quantity: 2 }]);
    expect((await events(other)).filter((event) => event.type === "item").map((event) => event.payload)).toEqual([
      expect.objectContaining({ action: "add", item: "Poké Ball", quantity: 5, characterName: "Iris" }),
      expect.objectContaining({ action: "add", item: "Potion", quantity: 2 }),
      expect.objectContaining({ action: "add", item: "Poké Ball", quantity: 3 }),
    ]);

    // An object of no list goes in the pocket a game master chose (or created), for this table (migration 0012).
    await expect(call("set_item_pocket", player.token, table.id, "Carte au trésor", "Cartes")).rejects.toThrow("Seul un meneur de la table range un objet dans une poche.");
    await expect(call("set_item_pocket", master.token, table.id, "Carte au trésor", "  ")).rejects.toThrow("Il faut un objet et une poche.");
    await call("set_item_pocket", master.token, table.id, " Carte au trésor ", " Cartes ");
    await call("add_item", master.token, table.id, iris.id, "Carte au trésor", 1);
    expect(await bagSeenBy(other, iris.id)).toContainEqual({ item: "Carte au trésor", quantity: 1, category: "Cartes" });
    expect(await call("list_table_items", other.token, table.id)).toEqual([{ item: "Carte au trésor", category: "Cartes" }]);
    await expect(call("list_table_items", stranger.token, table.id)).rejects.toThrow("Vous n'êtes pas dans cette table.");
    // Another table knows nothing of it.
    const elsewhere = (await call("create_table", stranger.token, "Ailleurs")) as Table;
    expect(await call("list_table_items", stranger.token, elsewhere.id)).toEqual([]);
    await call("delete_table", stranger.token, elsewhere.id);
    // The pockets of the whole site of the migration 0011 go to each table where a character has the object.
    await base.admin("create table public.custom_items (item text primary key, category text not null, created_at timestamptz not null default now())");
    await base.admin("insert into public.custom_items (item, category) values ('Plume dorée', 'Trésors'), ('Personne ne l''a', 'Rien')");
    await call("add_item", master.token, table.id, iris.id, "Plume dorée", 1);
    await base.reapply(base.migrations.find((file) => file.startsWith("0012_"))!);
    // It wrote again functions that these ones changed since: the HP a player receives, who met the Pokémon, what it leaves.
    for (const later of ["0019_", "0020_", "0021_"]) await base.reapply(base.migrations.find((file) => file.startsWith(later))!);
    await base.admin("delete from public.zone_drops");
    expect(await call("list_table_items", other.token, table.id)).toEqual([
      { item: "Carte au trésor", category: "Cartes" }, { item: "Plume dorée", category: "Trésors" },
    ]);
    expect(await base.admin("select to_regclass('public.custom_items') as found")).toEqual([{ found: null }]);
    await call("add_item", master.token, table.id, iris.id, "Plume dorée", -1);
    // Taken out again: the bag of the next tests is the one above.
    await call("add_item", master.token, table.id, iris.id, "Carte au trésor", -1);
  });

  it("lets the player give an object to another character of the table, a non-player one too, with a restore point before", async () => {
    const elsewhere = "Un objet se donne à un autre personnage de la table.";
    await expect(call("give_item", other.token, table.id, iris.id, "Potion", 1, zoe.id)).rejects.toThrow("Seul son joueur donne les objets d'un personnage.");
    await expect(call("give_item", player.token, table.id, iris.id, "Potion", 1, iris.id)).rejects.toThrow(elsewhere);
    await expect(call("give_item", player.token, table.id, iris.id, "Potion", 1, leo.id)).rejects.toThrow(elsewhere);
    await expect(call("give_item", player.token, table.id, iris.id, "Potion", 3, zoe.id)).rejects.toThrow("Il n'y a pas assez de « Potion » dans le sac.");
    expect(await call("give_item", player.token, table.id, iris.id, "Potion", 1, zoe.id)).toEqual([{ item: "Poké Ball", quantity: 8 }, { item: "Potion", quantity: 1 }]);
    expect(await bagSeenBy(player, zoe.id)).toEqual([{ item: "Potion", quantity: 1 }]);
    expect((await points())[0]).toMatchObject({ reason: "gift", payload: { characterName: "Iris", toName: "Zoé", item: "Potion", quantity: 1 } });
    expect((await events(player)).at(-1)).toMatchObject({ type: "item", payload: { action: "give", item: "Potion", quantity: 1, toName: "Zoé", characterName: "Iris" } });

    // A non-player character of the table: its game master sees its bag and can use it.
    const guard = await create(master, "Garde", { pokemonId: "U16", sex: "m" }, table.id, true);
    await call("give_item", player.token, table.id, iris.id, "Poké Ball", 1, guard.id);
    expect((await characterOf(master, guard.id)).items).toEqual([{ item: "Poké Ball", quantity: 1 }]);
    await call("give_item", master.token, table.id, guard.id, "Poké Ball", 1, iris.id);
    expect((await characterOf(player, iris.id)).items).toEqual([{ item: "Poké Ball", quantity: 8 }, { item: "Potion", quantity: 1 }]);
  });

  it("makes a Pokémon hold an object of the bag, the one it held going back to the bag", async () => {
    const first = (await characterOf(player, iris.id)).pokemon[0];
    await expect(call("hold_item", other.token, table.id, first.id, "Potion", "Herbizarre"))
      .rejects.toThrow("Seul son dresseur, ou un meneur d'une table où il joue, fait tenir un objet à un Pokémon.");
    await expect(call("hold_item", player.token, table.id, first.id, "Super Ball", "Herbizarre")).rejects.toThrow("Il n'y a pas assez de « Super Ball » dans le sac.");
    expect(await call("hold_item", player.token, table.id, first.id, "Potion", "Herbizarre")).toMatchObject({ heldItem: "Potion" });
    expect((await characterOf(player, iris.id)).items).toEqual([{ item: "Poké Ball", quantity: 8 }]);
    expect(await call("hold_item", player.token, table.id, first.id, "Poké Ball", "Herbizarre")).toMatchObject({ heldItem: "Poké Ball" });
    expect((await characterOf(player, iris.id)).items).toEqual([{ item: "Poké Ball", quantity: 7 }, { item: "Potion", quantity: 1 }]);
    expect(await call("hold_item", player.token, table.id, first.id, null, "Herbizarre")).toMatchObject({ heldItem: null });
    expect((await characterOf(player, iris.id)).items).toEqual([{ item: "Poké Ball", quantity: 8 }, { item: "Potion", quantity: 1 }]);
    // A game master of the table may too, for corrections.
    expect(await call("hold_item", master.token, table.id, first.id, "Potion", "Herbizarre")).toMatchObject({ heldItem: "Potion" });
    expect((await events(player)).filter((event) => event.type === "item").slice(-2).map((event) => event.payload)).toEqual([
      expect.objectContaining({ action: "take", item: "Poké Ball", pokemon: "Herbizarre" }),
      expect.objectContaining({ action: "hold", item: "Potion", pokemon: "Herbizarre" }),
    ]);
  });

  it("computes the capture as the workbook does (annexe A.6, HP lost as in the migration 0013), and the bonus of each Ball", async () => {
    const score = async (roll: number, ball: string, hp: number, maxHp: number, level: number, status: string | null, bonus = 0,
      types: string[] = [], attacked = false, turns = 0) => (await base.admin(
      "select public.capture_score($1, $2, $3, $4, $5, $6, 0, $7, $8, $9, $10) as score",
      [roll, ball, hp, maxHp, level, status, bonus, types, attacked, turns]))[0].score as number;
    // The examples of the tab 💥Combats, with a d100 of 51, the HP lost counting 40 × HP lost / max HP (0013).
    expect(await score(51, "Poké Ball", 5, 35, 10, null, 10)).toBe(125);
    expect(await score(51, "Poké Ball", 7, 51, 18, null)).toBe(113);
    expect(await score(51, "Poké Ball", 100, 100, 15, null, 18)).toBe(97);
    expect(await score(51, "Poké Ball", 2, 61, 15, null)).toBe(118);
    expect(await score(51, "Poké Ball", 19, 38, 8, "Paralysie")).toBe(111);
    expect(await score(51, "Poké Ball", 1, 18, 3, null)).toBe(121);
    expect(await score(51, "Poké Ball", 8, 44, 14, "Brûlure", 9)).toBe(126);
    // At 100 %, 50 % and 0 % of its HP.
    expect(await Promise.all([100, 50, 0].map((hp) => score(51, "Poké Ball", hp, 100, 10, null)))).toEqual([81, 101, 121]);
    // The best status only, the level, the bonus, the Balls.
    expect(await score(51, "Poké Ball", 10, 10, 10, "Sommeil")).toBe(96);
    expect(await score(51, "Super Ball", 10, 10, 10, null)).toBe(91);
    expect(await score(51, "Hyper Ball", 10, 10, 40, null)).toBe(91);
    expect(await Promise.all([5, 10, 20, 21].map((level) => score(0, "Faiblo Ball", 10, 10, level, null)
      .then(async (value) => value - await score(0, "Poké Ball", 10, 10, level, null))))).toEqual([30, 20, 10, 0]);
    expect(await score(0, "Rapide Ball", 10, 10, 100, null, 0, [], false)).toBe(25);
    expect(await score(0, "Rapide Ball", 10, 10, 100, null, 0, [], true)).toBe(0);
    expect(await score(0, "Filet Ball", 10, 10, 100, null, 0, ["Plante", "Eau"])).toBe(25);
    expect(await score(0, "Filet Ball", 10, 10, 100, null, 0, ["Plante", "Feu"])).toBe(0);
    expect(await score(0, "Chrono Ball", 10, 10, 100, null, 0, [], false, 3)).toBe(15);
    expect(await score(0, "Chrono Ball", 10, 10, 100, null, 0, [], false, 10)).toBe(30);
    expect(await score(0, "Master Ball", 10, 10, 100, null)).toBe(100);
  });

  it("starts an encounter by a game master: a wild Pokémon drawn by the database, seen from the level Confirmé on", async () => {
    await expect(call("start_encounter", player.token, table.id, "V1", "herbes", "jour")).rejects.toThrow("Seul un meneur de la table lance une rencontre.");
    await expect(call("start_encounter", master.token, table.id, "V1", "lave", "jour")).rejects.toThrow("Lieu de rencontre inconnu.");
    await expect(call("start_encounter", master.token, table.id, "R4", "herbes", "jour")).rejects.toThrow("Aucun Pokémon ne se rencontre ici à ce moment.");
    expect(await encounterOf(player)).toBeNull();
    // Zoé reached the level Confirmé: what she meets becomes « seen ». Iris is a beginner: nothing does.
    await call("master_update_character", master.token, table.id, zoe.id, { expertise: "confirme" });

    const met = await start();
    const block = encounterBlock(DATA.V1, "herbes", "jour", met.season)!;
    const slot = block.slots.find((one) => one.pokemonId === met.formId)!;
    expect(slot).toBeDefined();
    expect(met).toMatchObject({ zone: "V1", place: "herbes", period: "jour", level: slot.level, state: "active", hp: null, turns: 0,
      bonus: 0, wantsToJoin: false, awaiting: false, throws: 0, hpPercent: 100, lastThrow: null });
    expect(met.maxHp).toBe(hpAtLevel(BASE_HP.get(met.formId)!, slot.level));
    expect(slot.femaleRatio === null ? met.sex === null : ["m", "f"].includes(met.sex ?? "")).toBe(true);

    // The players receive its HP as the expertise of their character allows (migration 0019): a word for a beginner,
    // the share from « Confirmé » on, the numbers too for an expert.
    const seen = await encounterOf(player);
    expect(seen).toMatchObject({ id: met.id, formId: met.formId, hpWord: "En pleine forme" });
    for (const hidden of ["hpPercent", "hp", "maxHp", "bonus", "wantsToJoin"]) expect(seen).not.toHaveProperty(hidden);
    const hurt = async (share: number) => {
      await base.admin("update public.table_encounters set hp = $2, max_hp = 100 where id = $1", [met.id, share]);
      return (await encounterOf(player))?.hpWord;
    };
    expect([await hurt(51), await hurt(50), await hurt(21), await hurt(20), await hurt(0)])
      .toEqual(["En pleine forme", "Fatigué", "Fatigué", "À bout de forces", "K.O."]);
    await base.admin("update public.table_encounters set hp = 40 where id = $1", [met.id]);
    for (const [expertise, told] of [["confirme", { hpPercent: 40 }], ["avance", { hpPercent: 40 }], ["expert", { hpPercent: 40, hp: 40, maxHp: 100 }]] as const) {
      await base.admin("update public.characters set expertise = $2 where id = $1", [iris.id, expertise]);
      const { hpPercent, hpWord, hp, maxHp } = (await encounterOf(player))!;
      expect(JSON.parse(JSON.stringify({ hpPercent, hpWord, hp, maxHp }))).toEqual(told);
    }
    await base.admin("update public.characters set expertise = 'debutant' where id = $1", [iris.id]);
    await base.admin("update public.table_encounters set hp = null, max_hp = $2 where id = $1", [met.id, met.maxHp]);
    await expect(call("get_table_encounter", stranger.token, table.id)).rejects.toThrow("Vous n'êtes pas dans cette table.");
    expect(await markOf(other, zoe.id, met.formId)).toMatchObject({ seen: true });
    expect((await markOf(player, iris.id, met.formId))?.seen ?? false).toBe(false);
    expect((await events(player)).at(-1)).toMatchObject({ type: "encounter", payload: { action: "start", formId: met.formId, level: met.level, place: "herbes" } });
    // The types: for the game master, and from the level Confirmé on; Iris, a beginner, scans the Pokémon to see them.
    expect(met.types.length).toBeGreaterThan(0);
    expect(met).toMatchObject({ typesKnown: true });
    expect(await encounterOf(other)).toMatchObject({ typesKnown: true, types: met.types });
    expect(seen).toMatchObject({ typesKnown: false, types: [] });
    await expect(call("encounter_action", stranger.token, met.id, "scan")).rejects.toThrow("Rencontre introuvable.");
    expect(await call("encounter_action", player.token, met.id, "scan")).toMatchObject({ typesKnown: true, types: met.types });
    expect(await markOf(player, iris.id, met.formId)).toMatchObject({ seen: true });
    // A second scan tells nothing new to the table.
    await call("encounter_action", player.token, met.id, "scan");
    expect((await events(player)).filter((event) => event.payload.action === "scan")).toEqual([
      expect.objectContaining({ type: "encounter", characterId: iris.id, payload: { action: "scan", characterName: "Iris", formId: met.formId } }),
    ]);
    // The game master has no character to scan with.
    await expect(call("encounter_action", master.token, met.id, "scan")).rejects.toThrow();

    // A game master sets its HP, status, turns and bonus; the players cannot.
    await expect(call("update_encounter", player.token, met.id, { hp: 1 })).rejects.toThrow("Seul un meneur de la table change la rencontre.");
    for (const bad of [{ hp: -1 }, { hp: 1.5 }, { level: 0 }, { turns: 1001 }, { bonus: 101 }, { status: "Fatigue" }]) {
      await expect(change(met, bad)).rejects.toThrow();
    }
    const changed = await change(met, { hp: 5, status: "Sommeil", bonus: 10, turns: 2 });
    expect(changed).toMatchObject({ hp: 5, status: "Sommeil", bonus: 10, turns: 2, hpPercent: Math.round((500 / met.maxHp!)) });
  });

  it("makes a Ball of the bag ready: impossible on a fainted or legendary Pokémon; thrown by the game master, lost when it fails", async () => {
    const met = (await encounterOf(master))!;
    await expect(ready(other, met, iris, "Poké Ball")).rejects.toThrow("Seul son joueur, ou un meneur de la table, lance les Balls d'un personnage.");
    await expect(ready(player, met, leo, "Poké Ball")).rejects.toThrow("Ce personnage ne joue pas à cette table.");
    await expect(ready(other, met, zoe, "Poké Ball")).rejects.toThrow("Il n'y a plus de « Poké Ball » dans le sac.");
    await expect(ready(player, met, iris, "Snatch Ball")).rejects.toThrow("Cette Ball ne sert pas contre un Pokémon sauvage.");
    // A fainted Pokémon, a legendary one (even with a Master Ball): the Ball stays in the bag.
    await change(met, { hp: 0 });
    await expect(ready(player, met, iris, "Poké Ball")).rejects.toThrow("Un Pokémon K.O. ne peut pas être capturé.");
    await change(met, { hp: null });
    await base.admin("update public.table_encounters set restricted = true where id = $1", [met.id]);
    await call("add_item", master.token, table.id, iris.id, "Master Ball", 1);
    await expect(ready(player, met, iris, "Master Ball")).rejects.toThrow("Ce Pokémon ne peut pas être capturé avant l'amélioration finale du Capstick.");
    await base.admin("update public.table_encounters set restricted = false where id = $1", [met.id]);
    // The Potion is held by Herbizarre since the game master gave it.
    expect((await characterOf(player, iris.id)).items).toEqual([{ item: "Master Ball", quantity: 1 }, { item: "Poké Ball", quantity: 8 }]);

    // Level 100 and a bonus of -100: it cannot be caught. The Ball made ready stays in the bag until it is thrown.
    await expect(resolve(master, met, [])).rejects.toThrow("Aucune Ball n'est prête.");
    const pointsBefore = (await points()).length;
    await change(met, { level: 100, bonus: -100, status: null });
    const requested = await ready(player, met, iris, "Poké Ball", ["Charge"]);
    expect(requested).toMatchObject({ outcome: "requested", message: "Votre Ball est prête : le meneur choisit l'ordre des lancers. Elle ne quitte le sac que si elle est lancée." });
    expect(requested.encounter.throwRequests).toEqual([{ characterId: iris.id, characterName: "Iris", ball: "Poké Ball", at: expect.any(String) }]);
    expect((await characterOf(player, iris.id)).items).toContainEqual({ item: "Poké Ball", quantity: 8 });
    await expect(resolve(player, met, [iris.id])).rejects.toThrow("Seul un meneur de la table lance les Balls prêtes.");
    const thrown = await resolve(master, met, [iris.id]);
    const failed = thrown.throws[0];
    expect(thrown.throws).toHaveLength(1);
    expect(thrown.pokemon).toBeNull();
    expect(failed).toMatchObject({ n: 1, ball: "Poké Ball", outcome: "failed", shakes: 1, characterName: "Iris", destination: null });
    for (const hidden of ["score", "roll", "pokemonId"]) expect(failed).not.toHaveProperty(hidden);
    expect(thrown.encounter).toMatchObject({ awaiting: true, throws: 1, state: "active", throwRequests: [], lastThrow: { outcome: "failed", shakes: 1 } });
    expect((await characterOf(player, iris.id)).items).toContainEqual({ item: "Poké Ball", quantity: 7 });
    // Noted in the journal without the roll, and followed by a restore point.
    const noted = (await events(other)).at(-1)!;
    expect(noted).toMatchObject({ type: "capture", characterId: iris.id, payload: { ball: "Poké Ball", outcome: "failed", shakes: 1, formId: met.formId, characterName: "Iris" } });
    expect(Object.keys(noted.payload).sort()).toEqual(["ball", "characterName", "destination", "formId", "level", "outcome", "shakes", "shiny"]);
    expect(await points()).toHaveLength(pointsBefore + 1);
    expect((await points())[0]).toMatchObject({ reason: "capture", payload: { characterName: "Iris", formId: met.formId, outcome: "failed" } });

    // Any number of Balls may be made ready meanwhile, one per character: the last one chosen, at the end of the line.
    await call("add_item", master.token, table.id, zoe.id, "Poké Ball", 2);
    await ready(player, met, iris, "Master Ball");
    await ready(other, met, zoe, "Poké Ball");
    await ready(player, met, iris, "Poké Ball");
    expect((await encounterOf(other))!.throwRequests).toEqual([
      { characterId: zoe.id, characterName: "Zoé", ball: "Poké Ball", at: expect.any(String) },
      { characterId: iris.id, characterName: "Iris", ball: "Poké Ball", at: expect.any(String) },
    ]);
    await expect(call("cancel_throw", other.token, met.id, iris.id)).rejects.toThrow("Seul son joueur, ou un meneur de la table, retire la Ball d'un personnage.");
    await expect(call("cancel_throw", stranger.token, met.id, iris.id)).rejects.toThrow("Rencontre introuvable.");
    expect((await characterOf(other, zoe.id)).items).toContainEqual({ item: "Poké Ball", quantity: 2 });
    expect((await events(master)).at(-1)).toMatchObject({ type: "encounter", characterId: iris.id, payload: { action: "throw_request", characterName: "Iris", ball: "Poké Ball" } });
    // What the Pokémon does after the Ball that failed comes first.
    await expect(resolve(master, met, [iris.id, zoe.id])).rejects.toThrow("Dites d'abord ce que fait le Pokémon après la Ball ratée.");
    expect(await call("encounter_action", master.token, met.id, "stay")).toMatchObject({ turns: 3, awaiting: false });
    // In the order of the game master: Iris, then Zoé; both fail.
    const both = await resolve(master, met, [iris.id, zoe.id]);
    expect(both.throws.map((one) => [one.n, one.characterName, one.outcome])).toEqual([[2, "Iris", "failed"], [3, "Zoé", "failed"]]);
    expect(both).toMatchObject({ pokemon: null, encounter: { awaiting: true, throws: 3, throwRequests: [], lastThrow: { n: 3, characterName: "Zoé" } } });
    expect(both.encounter.turnThrows?.map((one) => one.n)).toEqual([2, 3]);
    expect((await events(master)).at(-1)).toMatchObject({ type: "capture", payload: { characterName: "Zoé" } });
    expect((await characterOf(player, iris.id)).items).toContainEqual({ item: "Poké Ball", quantity: 6 });
    // A Ball taken back by its player stays in the bag.
    await ready(player, met, iris, "Poké Ball");
    expect(((await call("cancel_throw", player.token, met.id, iris.id)) as Encounter).throwRequests).toEqual([]);
    expect((await characterOf(other, zoe.id)).items).toContainEqual({ item: "Poké Ball", quantity: 1 });

    // The game master says what the wild Pokémon does: it attacks (next turn; the Rapide Ball loses its bonus).
    await expect(call("encounter_action", player.token, met.id, "stay")).rejects.toThrow("Seul un meneur de la table décide de la suite de la rencontre.");
    expect(await call("encounter_action", master.token, met.id, "attack")).toMatchObject({ turns: 4, attacked: true, awaiting: false });
    await expect(call("encounter_action", master.token, met.id, "danse")).rejects.toThrow("Action inconnue.");
  });

  it("catches the Pokémon: it keeps its HP and status, joins the team, once only, and is owned; the Balls left stay in the bags", async () => {
    const met = (await encounterOf(master))!;
    await change(met, { level: 5, bonus: 100, hp: 3, status: "Paralysie" });
    await ready(other, met, zoe, "Poké Ball");
    await ready(player, met, iris, "Poké Ball", ["Charge", "Rugissement", "Charge"]);
    const result = await resolve(master, met, [iris.id, zoe.id]);
    expect(result.throws).toEqual([expect.objectContaining({ outcome: "captured", shakes: 3, destination: "team", characterName: "Iris" })]);
    expect(result.pokemon).toMatchObject({ formId: met.formId, level: 5, hp: 3, status: "Paralysie", slot: 2, nickname: "", sex: met.sex, shiny: met.shiny,
      moves: ["Charge", "Rugissement"], sealed: false, heldItem: null });
    expect(result.encounter).toMatchObject({ state: "captured", capturedBy: iris.id, capturedByName: "Iris", awaiting: false, capturedPokemonId: result.pokemon!.id });
    // Zoé's Ball did not leave: she chooses again what to do.
    expect((await events(other)).at(-1)).toMatchObject({ type: "encounter", payload: { action: "throws_left", names: ["Zoé"], captured: true, formId: met.formId } });
    expect((await characterOf(other, zoe.id)).items).toContainEqual({ item: "Poké Ball", quantity: 1 });
    await expect(ready(other, met, zoe, "Poké Ball")).rejects.toThrow("Ce Pokémon a déjà été capturé.");
    expect(await markOf(player, iris.id, met.formId)).toMatchObject({ owned: true, current: true });
    // Everyone still sees how it ended, for a few minutes.
    expect(await encounterOf(other)).toMatchObject({ id: met.id, state: "captured", capturedByName: "Iris", capturedPokemonId: result.pokemon!.id,
      lastThrow: { n: 4, outcome: "captured", shakes: 3, characterName: "Iris", destination: "team" } });
    expect((await characterOf(player, iris.id)).pokemon.map((pokemon) => pokemon.slot)).toEqual([1, 2]);
  });

  it("heals with the Soin Ball, catches anyway a Pokémon that wants to join or with a Master Ball, then keeps the Ball closed beyond six", async () => {
    // In the water, day and night alike.
    const water = await start("eau", null);
    expect(water).toMatchObject({ place: "eau", period: "" });
    await call("add_item", master.token, table.id, iris.id, "Soin Ball", 1);
    await change(water, { hp: 1, status: "Brûlure", level: 100, bonus: -100, wantsToJoin: true });
    const healed = await throwBall(player, water, iris, "Soin Ball");
    expect(healed).toMatchObject({ outcome: "captured", destination: "team", pokemon: { hp: null, status: null, slot: 3 } });

    const third = await start("visible", "nuit");
    // Latias, Latios or Chongjian may come: not this time.
    await base.admin("update public.table_encounters set restricted = false where id = $1", [third.id]);
    await change(third, { level: 100, bonus: -100 });
    expect(await throwBall(player, third, iris, "Master Ball")).toMatchObject({ outcome: "captured", pokemon: { slot: 4 } });

    // Six in the team: without the Capstick, the Ball stays closed; with it, the Pokémon can go to the PC.
    await base.admin("insert into public.character_pokemon (character_id, form_id, level, slot) values ($1, 'U16', 5, 5), ($1, 'U19', 5, 6)", [iris.id]);
    const fourthOne = await start();
    await change(fourthOne, { bonus: 100 });
    const closed = await throwBall(player, fourthOne, iris, "Poké Ball");
    expect(closed).toMatchObject({ outcome: "captured", destination: "closed-ball", pokemon: { slot: null, sealed: true } });
    await expect(call("hold_item", player.token, table.id, closed.pokemon!.id, "Potion", "")).rejects.toThrow("Ce Pokémon est dans une Ball fermée.");
    await expect(call("digitize_pokemon", player.token, table.id, closed.pokemon!.id)).rejects.toThrow("Il faut le Capstick pour numériser un Pokémon vers le PC.");
    await call("master_update_character", master.token, table.id, iris.id, { capstick: true });
    expect(await call("digitize_pokemon", player.token, table.id, closed.pokemon!.id)).toMatchObject({ slot: null, sealed: false });
    // As every deposit in the PC: a restore point before; already in the PC, nothing more.
    const deposit = (await points())[0];
    expect(deposit).toMatchObject({ reason: "deposit", payload: { characterName: "Iris", formId: closed.pokemon!.formId, nickname: "" } });
    expect(await call("digitize_pokemon", player.token, table.id, closed.pokemon!.id)).toMatchObject({ sealed: false });
    expect((await points())[0].id).toBe(deposit.id);
    const fifth = await start();
    await change(fifth, { bonus: 100 });
    expect(await throwBall(player, fifth, iris, "Poké Ball")).toMatchObject({ outcome: "captured", destination: "pc", pokemon: { slot: null, sealed: false } });
  });

  it("lets a player ask for another encounter, which the game master gives or refuses; the wild Pokémon may flee", async () => {
    const met = await start();
    await expect(call("encounter_action", master.token, met.id, "request_reroll")).rejects.toThrow("Seul un joueur qui a un personnage à la table demande une relance.");
    expect(await call("encounter_action", player.token, met.id, "request_reroll")).toMatchObject({ rerollRequest: "Iris" });
    expect((await events(master)).at(-1)).toMatchObject({ type: "encounter", payload: { action: "reroll_request", characterName: "Iris" } });
    expect(await call("encounter_action", master.token, met.id, "refuse_reroll")).toMatchObject({ rerollRequest: null });
    await call("encounter_action", player.token, met.id, "request_reroll");
    const again = (await call("encounter_action", master.token, met.id, "reroll")) as Encounter;
    expect(again.id).not.toBe(met.id);
    expect(again).toMatchObject({ state: "active", place: "herbes", period: "jour", rerollRequest: null });
    // One encounter at a time: the one before has ended.
    expect(await base.admin("select state from public.table_encounters where id = $1", [met.id])).toEqual([{ state: "ended" }]);
    expect(await call("encounter_action", master.token, again.id, "flee")).toMatchObject({ state: "fled" });
    await expect(call("encounter_action", master.token, again.id, "stay")).rejects.toThrow("Cette rencontre est terminée.");
    await expect(change(again, { hp: 1 })).rejects.toThrow("Cette rencontre est terminée.");
    expect(await encounterOf(player)).toMatchObject({ id: again.id, state: "fled" });
    expect((await events(player)).at(-1)).toMatchObject({ type: "encounter", payload: { action: "flee" } });
  });

  it("rewards each ten Pokémon seen and owned once, even lost and owned again", async () => {
    const noe = await create(fourth, "Noé", { pokemonId: "U1", sex: "m" });
    // Eight more species, at the PC: nine owned, nine seen (an owned species counts as seen).
    await base.admin(`insert into public.character_pokemon (character_id, form_id, level)
      select $1, 'U' || n, 5 from generate_series(40, 47) n`, [noe.id]);
    await call("add_item", master.token, table.id, noe.id, "Poké Ball", 3);
    const ptdr = (await characterOf(fourth, noe.id)).ptdr;
    const catchOne = async () => {
      const met = await start();
      await base.admin("update public.table_encounters set form_id = 'U19' where id = $1", [met.id]);
      await change(met, { bonus: 100 });
      return throwBall(fourth, met, noe, "Poké Ball");
    };
    const caught = await catchOne();
    expect(caught.outcome).toBe("captured");
    expect((await characterOf(fourth, noe.id)).ptdr).toBe(ptdr + 50 + 100);
    const rewards = async () => (await events(fourth)).filter((event) => event.type === "pokedex" && event.characterId === noe.id);
    expect((await rewards()).map((event) => event.payload)).toEqual([
      expect.objectContaining({ kind: "seen", count: 10, ptdr: 50, characterName: "Noé" }),
      expect.objectContaining({ kind: "owned", count: 10, ptdr: 100 }),
    ]);
    // Released and caught again: the tier was rewarded already.
    await expect(call("release_pokemon", master.token, table.id, caught.pokemon!.id, "Roucool")).rejects.toThrow("Seul son dresseur relâche un Pokémon.");
    await call("release_pokemon", fourth.token, table.id, caught.pokemon!.id, "Roucool");
    expect(await markOf(fourth, noe.id, "U19")).toMatchObject({ owned: true, current: false });
    await catchOne();
    expect((await characterOf(fourth, noe.id)).ptdr).toBe(ptdr + 150);
    expect(await rewards()).toHaveLength(2);
  });

  it("releases a Pokémon after a restore point; what it held goes back to the bag", async () => {
    const first = (await characterOf(player, iris.id)).pokemon.find((pokemon) => pokemon.heldItem === "Potion")!;
    await call("release_pokemon", player.token, table.id, first.id, "Herbizarre");
    const after = await characterOf(player, iris.id);
    expect(after.pokemon.find((pokemon) => pokemon.id === first.id)).toBeUndefined();
    expect(after.items).toContainEqual({ item: "Potion", quantity: 1 });
    expect((await points())[0]).toMatchObject({ reason: "release", payload: { characterName: "Iris", pokemon: "Herbizarre" } });
    expect((await events(player)).at(-1)).toMatchObject({ type: "release", payload: { pokemon: "Herbizarre", characterName: "Iris" } });
    expect(await markOf(player, iris.id, "U2")).toMatchObject({ owned: true, current: false });
  });

  it("goes back to a restore point with the bags, the Pokédex (its « voulu » staying) and the Pokémon of then", async () => {
    // The first gift (Iris to Zoé): the point was made just before.
    const gift = (await points()).filter((point) => point.reason === "gift").at(-1)!;
    await call("set_pokedex_wanted", player.token, iris.id, "U25", true);
    await call("restore_table", master.token, gift.id);
    const back = await characterOf(player, iris.id);
    expect(back.items).toEqual([{ item: "Poké Ball", quantity: 8 }, { item: "Potion", quantity: 2 }]);
    expect(back.pokemon.map((pokemon) => [pokemon.formId, pokemon.slot, pokemon.sealed])).toEqual([["U2", 1, false]]);
    expect(await bagSeenBy(player, zoe.id)).toEqual([]);
    const marks = (await pokedex(player))[iris.id];
    expect(marks.filter((mark) => mark.owned).map((mark) => mark.pokemonId)).toEqual(["U1", "U2"]);
    expect(marks.filter((mark) => mark.wanted).map((mark) => mark.pokemonId)).toEqual(["U10", "U25", "U7"]);
  });

  it("starts the encounter a game master chose: who meets which Pokémon (migration 0020)", async () => {
    const start = (token: string, character: string, pokemon: object, zone = "V1") => call("start_chosen_encounter", token, table.id, character, zone, "herbes", "nuit", pokemon);
    const pokemon = { formId: "U1", level: 12, sex: "f", shiny: true, types: ["Plante"], restricted: false };
    await expect(start(player.token, iris.id, pokemon)).rejects.toThrow("Seul un meneur de la table lance une rencontre.");
    await expect(start(master.token, leo.id, pokemon)).rejects.toThrow("Ce personnage ne joue pas à cette table.");
    await expect(start(master.token, iris.id, pokemon, "Z9")).rejects.toThrow("Zone inconnue.");
    await expect(start(master.token, iris.id, { ...pokemon, level: 101 })).rejects.toThrow("Le niveau doit être un nombre entier de 1 à 100.");
    await expect(start(master.token, iris.id, { ...pokemon, sex: null })).rejects.toThrow("Pokémon illisible.");
    await expect(start(master.token, iris.id, { ...pokemon, types: [] })).rejects.toThrow("Pokémon illisible.");
    const met = (await start(master.token, iris.id, pokemon)) as Encounter;
    expect(met).toMatchObject({ formId: "U1", level: 12, sex: "f", shiny: true, types: ["Plante"], period: "nuit", state: "active", metBy: iris.id, metByName: "Iris" });
    expect(met.maxHp).toBeGreaterThan(0);
    expect(await encounterOf(player)).toMatchObject({ id: met.id, metByName: "Iris" });
    expect((await events(player)).filter((event) => event.type === "encounter").at(-1)).toMatchObject({ payload: { action: "start", formId: "U1", characterName: "Iris" } });
    // Drawn again: a random one, for the whole table.
    expect(await call("encounter_action", master.token, met.id, "reroll")).toMatchObject({ state: "active", metBy: null });
  });
});
