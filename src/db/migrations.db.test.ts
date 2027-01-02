import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cleanPseudonyme, pseudonymeKey } from "../data/pseudonyme";
import { OLD_ACCOUNT, openTestDatabase, type TestDatabase } from "./testDatabase";

/**
 * The migrations of supabase/migrations, applied in order to a database that starts as a project of Supabase
 * does, then tried as the site uses them: with the role of the public key only. The tests follow one another on
 * the same database, as a story: accounts, tables, pseudonyms, forgotten password, sessions, proposals.
 */

type Opened = {
  token: string;
  user: { id: string; pseudonyme: string; displayName: string };
  mustChangePassword: boolean;
  passwordResetRequestedAt: string | null;
};
type TableRow = { id: string; name: string; inviteCode: string; ownerId: string | null; capstickObtained: boolean; phobias?: string[] };
type Listed = { tables: TableRow[]; memberships: Array<{ tableId: string; userId: string; role: string; displayName: string }> };

/** Every function that the site calls: the only ones that the public key may run. */
const SITE_FUNCTIONS = [
  "add_item", "add_suggestion", "add_suggestion_comment", "add_trainer_title", "answer_camp", "answer_suggestion", "apply_season", "apply_species_change", "approach_pokemon", "barter",
  "cancel_password_reset", "cancel_shop_operation", "cancel_throw", "capstick_pokemon", "change_password", "change_pokemon_form", "change_pseudonyme", "change_ptdr", "choose_in_battle", "complete_character", "craft_item",
  "create_character", "create_table", "current_account", "delete_account", "delete_character", "delete_restore_point", "delete_scene_note", "delete_suggestion", "delete_table",
  "demote_to_player", "digitize_pokemon", "edit_my_suggestion", "encounter_action", "enter_shop", "evolve_pokemon", "export_table", "feed_pokemon", "find_pseudonymes", "get_table_encounter", "give_drop",
  "give_item", "heal_at_center", "heal_table", "heal_team", "hide_illustration", "hide_suggestion_image", "hold_item", "import_scene_notes", "join_table", "leave_shop", "leave_table",
  "level_up_pokemon", "level_up_team", "list_battles", "list_characters", "list_encounters", "list_illustrations", "list_masterless_tables", "list_password_reset_requests", "list_ptdr", "list_restore_points",
  "list_scene_notes", "list_suggestions", "list_table_characters", "list_table_events", "list_table_items", "list_tables", "list_trainer_titles", "load_artwork_directions", "load_battle",
  "load_illustration", "load_my_species_changes", "load_pokedex", "load_species_overrides", "load_suggestion_image", "load_user_settings", "market_barter", "master_update_character",
  "move_on_map", "order_pc", "order_scene_notes", "promote_to_master", "propose_camp", "propose_species_change", "react_to_suggestion", "read_shop", "refuse_shiny",
  "regenerate_invite_code", "release_pokemon", "remove_member", "rename_member", "rename_table", "reorder_team", "report_illustration", "report_suggestion_image", "request_password_reset",
  "resolve_throws", "restore_table", "roll_dice", "save_artwork_direction", "save_battle", "save_character", "save_scene_note", "save_user_settings", "save_zone_map", "scan_fighter",
  "scan_pokemon", "search_grass", "send_suggestion", "set_active_character", "set_capstick_obtained", "set_character_table", "set_illustration_keywords", "set_item_pocket", "set_master_species_change",
  "set_pokedex_wanted", "set_pokemon_hp", "set_pokemon_level", "set_table_clock", "set_table_day_start", "set_table_discovery", "set_table_scenario", "set_table_weather", "set_table_zone",
  "set_team_level_up", "set_temporary_password", "set_zone_visited", "share_illustration", "sign_in", "sign_out", "sign_up", "start_battles", "start_chosen_encounter", "start_encounter", "start_encounter",
  "start_encounter", "store_pokemon", "sweet_scent", "table_map", "table_shopping", "table_zones", "take_ground", "take_over_table", "take_pokemon", "tell_scene_note", "throw_ball", "trade_in_shop", "undo_level_up",
  "update_encounter", "update_pokemon", "upload_illustration", "use_item", "view_restore_point", "withdraw_my_suggestion", "zone_map",
];
const TABLES = [
  "profiles", "tables", "table_memberships", "user_settings", "pokemon_artwork_directions", "suggestions",
  "suggestion_comments", "suggestion_reactions", "account_secrets", "sessions", "characters", "character_pokemon", "table_characters",
  "trainer_titles", "illustration_files", "illustration_reports", "hidden_illustrations", "table_events",
  "illustration_keywords", "pokemon_forms", "allowed_evolutions", "species_overrides", "restore_points", "master_species_overrides",
  "character_pokedex", "character_items", "encounter_slots", "table_encounters", "table_custom_items",
  "table_battles", "battle_choices", "ptdr_ledger", "zone_drops", "shop_items", "resale_prices", "shop_visits", "shop_operations", "scene_notes", "map_places", "zone_maps",
  "map_pokemon", "map_items", "ground_forms",
];
const DAY = 24 * 60 * 60 * 1000;

let base: TestDatabase;
const call = (name: string, ...values: unknown[]) => base.call(name, ...values);
const signUp = async (pseudonyme: string, password: string) => (await call("sign_up", pseudonyme, password)) as Opened;
const signIn = async (pseudonyme: string, password: string) => (await call("sign_in", pseudonyme, password)) as Opened;
const account = async (token: string) => (await call("current_account", token)) as Omit<Opened, "token"> | null;
const tablesOf = async (token: string) => (await call("list_tables", token)) as Listed;
const requestsOf = async (token: string) =>
  (await call("list_password_reset_requests", token)) as Array<{ userId: string; pseudonyme: string; withoutMaster: boolean }>;
/** The forgotten passwords that a game master may give back: the pseudonym, then whether the account has no game master in its tables. */
const askedOf = async (token: string) => (await requestsOf(token)).map((request) => `${request.pseudonyme} ${request.withoutMaster}`).sort();

describe("the database, from migration 0001 to the latest", () => {
  let alice: Opened;
  let bob: Opened;
  let chloe: Opened;
  let table: TableRow;

  beforeAll(async () => {
    base = await openTestDatabase();
  });
  afterAll(async () => {
    await base.close();
  });

  it("applies the files in order, without a gap, those from 0005 on twice", () => {
    const numbers = base.migrations.map((name) => name.slice(0, 4));
    expect(numbers.length).toBeGreaterThanOrEqual(6);
    expect(numbers).toEqual(numbers.map((_, index) => String(index + 1).padStart(4, "0")));
  });

  it("gives the public key the functions of the site, and nothing else", async () => {
    for (const name of TABLES) {
      await expect(base.query(`select * from public.${name}`)).rejects.toThrow("permission denied");
      await expect(base.query(`delete from public.${name}`)).rejects.toThrow("permission denied");
    }
    const functions = await base.admin(`
      select p.proname as name, has_function_privilege('anon', p.oid, 'execute') as anon,
        has_function_privilege('authenticated', p.oid, 'execute') as authenticated,
        p.prosecdef and not coalesce(array_to_string(p.proconfig, ',') like '%search_path=%', false) as loose
      from pg_proc p where p.pronamespace = 'public'::regnamespace`);
    const allowed = (role: "anon" | "authenticated") => functions.filter((row) => row[role]).map((row) => row.name as string).sort();
    expect(allowed("anon")).toEqual(SITE_FUNCTIONS);
    expect(allowed("authenticated")).toEqual(SITE_FUNCTIONS);
    // A function that runs with the rights of its owner always fixes where it looks for tables and functions.
    expect(functions.filter((row) => row.loose).map((row) => row.name)).toEqual([]);
    for (const internal of [
      "session_owner('x')", "session_user_id('x')", `open_session('${OLD_ACCOUNT.id}')`, "account_json(null)", "profile_json(null)",
      "check_password('x')", "clean_pseudonyme('xx')", "pseudonyme_key('xx')", `set_pseudonyme('${OLD_ACCOUNT.id}', 'Voleur')`,
      "is_master_of(null, null)", "is_any_master(null)", "table_json(null)", "new_invite_code()", "clean_table_name('x')",
      "reset_request_valid(now())", "masters_account_of(null, null)", "has_master(null)",
    ]) {
      await expect(base.query(`select public.${internal}`)).rejects.toThrow("permission denied");
    }
    // The search without a session of 0005 is gone: only the one of the sign-in page is left.
    await expect(base.query("select public.find_pseudonymes('x', 'al')")).rejects.toThrow("does not exist");
  });

  it("creates accounts, whose pseudonym is unique whatever its capitals, accents and spaces", async () => {
    alice = await signUp("Alice", "motdepasse1");
    expect(alice.token).toHaveLength(64);
    expect(alice).toMatchObject({ user: { pseudonyme: "Alice", displayName: "Alice" }, mustChangePassword: false, passwordResetRequestedAt: null });
    // The last one holds the invisible joiner of emoji: allowed in a pseudonym, but it does not make another one.
    for (const taken of ["alice", " ALICE ", "Alicé", "A\u200Dlice"]) {
      await expect(signUp(taken, "x")).rejects.toThrow("Ce pseudonyme est déjà pris.");
    }
    await expect(signUp("A\u200Blice", "x")).rejects.toThrow("Le pseudonyme contient un caractère invisible.");
    await expect(signUp("Bo\nb", "x")).rejects.toThrow("Le pseudonyme contient un caractère invisible.");
    await expect(signUp("\u3164\u3164\u3164", "x")).rejects.toThrow("Le pseudonyme contient un caractère invisible.");
    await expect(signUp(" B ", "x")).rejects.toThrow("Le pseudonyme doit contenir de 2 à 30 caractères.");
    await expect(signUp("\u200D\u200D\u200D", "x")).rejects.toThrow("Le pseudonyme doit contenir de 2 à 30 caractères.");
    await expect(signUp("a".repeat(31), "x")).rejects.toThrow("Le pseudonyme doit contenir de 2 à 30 caractères.");
    // The account of before 0005 keeps its pseudonym.
    await expect(signUp(OLD_ACCOUNT.pseudonyme, "x")).rejects.toThrow("Ce pseudonyme est déjà pris.");
    bob = await signUp("Bob", "motdepasse2");
    chloe = await signUp("  Chloé \u00A0 Dupont ", "motdepasse3");
    expect(chloe.user.pseudonyme).toBe("Chloé Dupont");
    // Two spaces around what cannot be seen are one space.
    await expect(signUp("chloe \u200D dupont", "x")).rejects.toThrow("Ce pseudonyme est déjà pris.");
    await expect(signUp("\u200D Chloé\u3000Dupont \uFE0F", "x")).rejects.toThrow("Ce pseudonyme est déjà pris.");
    expect((await signUp("⚔️Sacha", "")).user.pseudonyme).toBe("⚔️Sacha");
    // From 2 to 30 characters, whatever they are: an emoji is one.
    for (const name of ["Zo", "🙂🙃", "é".repeat(30)]) expect((await signUp(name, "")).user.pseudonyme).toBe(name);
    // Two accounts of the same key cannot exist, even written straight into the table: the index of 0006 refuses
    // them (the constraint of 0001, of nearly the same name, only compares the exact text).
    await expect(base.admin("insert into public.profiles (pseudonyme, display_name) values ('ALICÉ', 'ALICÉ')")).rejects.toThrow('"profiles_pseudonyme_key_idx"');
    const indexes = await base.admin("select indexname from pg_indexes where schemaname = 'public' and tablename = 'profiles' order by indexname");
    expect(indexes.map((row) => row.indexname)).toEqual(["profiles_pkey", "profiles_pseudonyme_key", "profiles_pseudonyme_key_idx"]);
  });

  it("applies to a pseudonym the very rules that the site applies in the browser (src/data/pseudonyme.ts)", async () => {
    const samples = [
      "Alice", "  ÉLODIE \u00A0 Dupont  ", "⚔️Sacha", "A\u{E0041}lice", "Œuf", "Ǆ", "İstanbul", "ΣΑΣ", "Дмитрий", "ÑANDÚ", "ẞ", "ﬁn",
      "Ａｌｉｃｅ", "a \u200D b", "\u200D Chloé\u3000Dupont \uFE0F", "Zo", "x", "", "   ", "\u200D\u200D\u200D", "👨‍👩‍👧‍👦", "🙂",
      "a".repeat(30), "a".repeat(31), "é".repeat(30), "e\u0301".repeat(16), "🙂".repeat(30), "🙂".repeat(31),
      "A\u200Blice", "Bo\nb", "tab\tici", "\u3164\u3164\u3164", "cé\u00ADsure", "braille\u2800", "sens\u202Einverse", "fin\uFEFF", "A\u2003\u2003B",
    ];
    const outcome = async (run: () => Promise<string> | string) => {
      try {
        return { value: await run() };
      } catch (error) {
        return { refused: (error as Error).message };
      }
    };
    for (const sample of samples) {
      const [{ key }] = await base.admin("select public.pseudonyme_key($1) as key", [sample]);
      expect(key, `key of ${JSON.stringify(sample)}`).toBe(pseudonymeKey(sample));
      const kept = await outcome(async () => (await base.admin("select public.clean_pseudonyme($1) as kept", [sample]))[0].kept as string);
      expect(kept, `pseudonym kept for ${JSON.stringify(sample)}`).toEqual(await outcome(() => cleanPseudonyme(sample)));
    }
    // What the rules give, written once here: the same on both sides, as checked above.
    expect(pseudonymeKey("  ÉLODIE \u00A0 Dupont  ")).toBe("elodie dupont");
    expect(pseudonymeKey("ΣΑΣ")).toBe("σασ");
    expect(pseudonymeKey("\u200D Chloé\u3000Dupont \uFE0F")).toBe("chloe dupont");
  });

  it("signs in however the pseudonym is typed, and answers the same for an unknown pseudonym and a wrong password", async () => {
    await expect(signIn("Alice", "faux")).rejects.toThrow("Pseudonyme ou mot de passe incorrect.");
    await expect(signIn("Personne", "motdepasse1")).rejects.toThrow("Pseudonyme ou mot de passe incorrect.");
    await expect(signIn(OLD_ACCOUNT.pseudonyme, "")).rejects.toThrow("Pseudonyme ou mot de passe incorrect.");
    const again = await signIn("  aLiCe ", "motdepasse1");
    expect(again.user.id).toBe(alice.user.id);
    expect(again.token).not.toBe(alice.token);
    expect((await signIn("chloe dupont", "motdepasse3")).user.id).toBe(chloe.user.id);
    expect(await account(alice.token)).toMatchObject({ user: { id: alice.user.id }, mustChangePassword: false, passwordResetRequestedAt: null });
    expect(await account("nope")).toBeNull();
    // The site knows this refusal by its code, not by its text.
    await expect(base.rpc("list_tables", { p_token: "" })).rejects.toMatchObject({ code: "UN001", message: "Connexion requise." });
    await expect(base.rpc("list_tables", { p_token: null })).rejects.toMatchObject({ code: "UN001" });
    await expect(base.rpc("save_user_settings", { p_token: "nope", p_data: {} })).rejects.toMatchObject({ code: "UN001" });
  });

  it("has no rule for a password: even empty, the pseudonym then being enough; only its length is bounded", async () => {
    const empty = await signUp("Vide", "");
    expect((await signIn("vide", "")).user.id).toBe(empty.user.id);
    // No password at all is an empty one.
    expect(((await call("sign_in", "Vide", null)) as Opened).user.id).toBe(empty.user.id);
    await expect(signIn("Vide", "x")).rejects.toThrow("Pseudonyme ou mot de passe incorrect.");
    await expect(signIn("Alice", "")).rejects.toThrow("Pseudonyme ou mot de passe incorrect.");
    await signUp("Court", "a");
    await signUp("Long", "x".repeat(72));
    // bcrypt reads 72 bytes: more would be ignored without a word.
    await expect(signUp("Trop", "x".repeat(73))).rejects.toThrow("Le mot de passe est trop long");
    await expect(signUp("Trop", "é".repeat(37))).rejects.toThrow("Le mot de passe est trop long");
    const [{ password_hash: hash }] = await base.admin("select password_hash from public.account_secrets where user_id = $1", [empty.user.id]);
    expect(hash).toMatch(/^\$2a\$10\$/);
  });

  it("tells the sign-in page whether a pseudonym has an account, and suggests five others at most from two characters on", async () => {
    for (const name of ["Anatole", "Natacha", "Nathan", "Nadia", "Nabil", "Naomi", "Nat"]) await signUp(name, "");
    expect(await call("find_pseudonymes", "n")).toEqual({ exact: null, suggestions: [] });
    expect(await call("find_pseudonymes", "na")).toEqual({ exact: null, suggestions: ["Nabil", "Nadia", "Naomi", "Nat", "Natacha"] });
    // Those that start with the text come first.
    expect(await call("find_pseudonymes", " NÀT ")).toEqual({ exact: "Nat", suggestions: ["Natacha", "Nathan", "Anatole"] });
    expect(await call("find_pseudonymes", "chloé  dupont")).toEqual({ exact: "Chloé Dupont", suggestions: [] });
    // In alphabetical order, whatever the capitals and the accents.
    for (const name of ["ELFE", "élan", "Elbe"]) await signUp(name, "");
    expect(await call("find_pseudonymes", "el")).toEqual({ exact: null, suggestions: ["élan", "Elbe", "ELFE"] });
    expect(await call("find_pseudonymes", "")).toEqual({ exact: null, suggestions: [] });
    expect(await call("find_pseudonymes", null)).toEqual({ exact: null, suggestions: [] });
    // An account of before 0005 cannot sign in: it is neither named nor suggested.
    expect(await call("find_pseudonymes", "ancien")).toEqual({ exact: null, suggestions: [] });
    expect(await call("find_pseudonymes", "ancie")).toEqual({ exact: null, suggestions: [] });
  });

  it("keeps what a game master does to the game masters of the table, and the table to its members", async () => {
    table = (await call("create_table", alice.token, "  Table A ")) as TableRow;
    expect(table).toMatchObject({ name: "Table A", ownerId: alice.user.id, capstickObtained: false });
    expect(table.inviteCode).toHaveLength(8);
    await expect(call("create_table", alice.token, "   ")).rejects.toThrow("Le nom de la table est requis.");
    await expect(call("join_table", bob.token, "ZZZZ")).rejects.toThrow("Code d'invitation introuvable.");
    // Two users join the same table (the creator, and a player by its code, however it is typed).
    expect(await call("join_table", bob.token, ` ${table.inviteCode.toLowerCase()} `)).toMatchObject({ id: table.id });
    await call("save_user_settings", bob.token, { phobias: ["Araignées"], customPhobias: ["Clowns"] });
    expect(await call("load_user_settings", bob.token)).toEqual({ phobias: ["Araignées"], customPhobias: ["Clowns"] });
    expect(await call("load_user_settings", chloe.token)).toBeNull();
    await expect(call("save_user_settings", bob.token, [])).rejects.toThrow("Réglages illisibles.");

    const forAlice = await tablesOf(alice.token);
    expect(forAlice.tables).toHaveLength(1);
    // The phobias of the members, without who ticked them, for a game master only.
    expect(forAlice.tables[0].phobias).toEqual(["Araignées", "Autre : Clowns"]);
    expect(forAlice.memberships.map((member) => `${member.displayName} ${member.role}`).sort()).toEqual(["Alice mj", "Bob joueur"]);
    const forBob = await tablesOf(bob.token);
    expect(forBob.tables).toHaveLength(1);
    expect(forBob.tables[0]).not.toHaveProperty("phobias");
    expect(forBob.memberships).toHaveLength(2);
    // Someone who is not in the table sees nothing of it.
    expect(await tablesOf(chloe.token)).toEqual({ tables: [], memberships: [] });

    // A player cannot change what belongs to the game masters.
    await expect(call("rename_table", bob.token, table.id, "X")).rejects.toThrow("Seul un meneur de la table");
    await expect(call("set_capstick_obtained", bob.token, table.id, true)).rejects.toThrow("Seul un meneur de la table");
    await expect(call("regenerate_invite_code", bob.token, table.id)).rejects.toThrow("Seul un meneur de la table");
    await expect(call("promote_to_master", bob.token, table.id, bob.user.id)).rejects.toThrow("Seul un meneur de la table");
    await expect(call("remove_member", bob.token, table.id, alice.user.id)).rejects.toThrow("Seul un meneur de la table");
    await expect(call("delete_table", bob.token, table.id)).rejects.toThrow("Seul le créateur de la table");
    await expect(call("promote_to_master", chloe.token, table.id, bob.user.id)).rejects.toThrow("Seul un meneur de la table");

    // A game master reads and changes it.
    await call("rename_table", alice.token, table.id, "Nouvelle");
    await call("set_capstick_obtained", alice.token, table.id, true);
    const code = await call("regenerate_invite_code", alice.token, table.id);
    expect(code).not.toBe(table.inviteCode);
    expect((await tablesOf(alice.token)).tables[0]).toMatchObject({ name: "Nouvelle", capstickObtained: true, inviteCode: code });
    await expect(call("join_table", chloe.token, table.inviteCode)).rejects.toThrow("Code d'invitation introuvable.");

    await call("promote_to_master", alice.token, table.id, bob.user.id);
    await expect(call("demote_to_player", bob.token, table.id, alice.user.id)).rejects.toThrow("Le créateur de la table reste meneur.");
    await expect(call("remove_member", bob.token, table.id, alice.user.id)).rejects.toThrow("Le créateur de la table ne peut pas en être retiré.");
    await expect(call("leave_table", alice.token, table.id)).rejects.toThrow("Le créateur ne quitte pas sa table");
    await call("demote_to_player", alice.token, table.id, bob.user.id);
  });

  it("lets a user take another pseudonym when it is free, and frees the old one", async () => {
    await expect(call("change_pseudonyme", bob.token, "ALICE")).rejects.toThrow("Ce pseudonyme est déjà pris.");
    await expect(call("change_pseudonyme", bob.token, "x")).rejects.toThrow("Le pseudonyme doit contenir de 2 à 30 caractères.");
    await expect(call("change_pseudonyme", "nope", "Voleur")).rejects.toThrow("Connexion requise.");
    // Their own pseudonym written another way is theirs to take.
    expect(await call("change_pseudonyme", bob.token, "BOB")).toEqual({ id: bob.user.id, pseudonyme: "BOB", displayName: "BOB" });
    expect(await call("change_pseudonyme", bob.token, " Robert ")).toMatchObject({ pseudonyme: "Robert" });
    expect((await account(bob.token))?.user.pseudonyme).toBe("Robert");
    expect((await tablesOf(alice.token)).memberships.map((member) => member.displayName).sort()).toEqual(["Alice", "Robert"]);
    await expect(signIn("Bob", "motdepasse2")).rejects.toThrow("Pseudonyme ou mot de passe incorrect.");
    expect((await signIn("robert", "motdepasse2")).user.id).toBe(bob.user.id);
    // « Bob » is free again: someone else takes it, and the first one cannot take it back.
    const other = await signUp("Bob", "");
    expect(other.user.id).not.toBe(bob.user.id);
    await expect(call("change_pseudonyme", bob.token, "bob")).rejects.toThrow("Ce pseudonyme est déjà pris.");
  });

  it("lets a game master rename a player of the table, never another game master", async () => {
    await expect(call("rename_member", bob.token, table.id, alice.user.id, "Autre")).rejects.toThrow("Seul un meneur de la table peut renommer un de ses joueurs.");
    await expect(call("rename_member", chloe.token, table.id, bob.user.id, "Autre")).rejects.toThrow("Seul un meneur de la table");
    await expect(call("rename_member", alice.token, table.id, chloe.user.id, "Autre")).rejects.toThrow("Ce joueur n'est pas dans la table.");
    await expect(call("rename_member", alice.token, table.id, alice.user.id, "Autre")).rejects.toThrow("pas les autres meneurs");
    await expect(call("rename_member", alice.token, table.id, bob.user.id, "alice")).rejects.toThrow("Ce pseudonyme est déjà pris.");
    await expect(call("rename_member", alice.token, table.id, bob.user.id, "x")).rejects.toThrow("de 2 à 30 caractères");
    await call("rename_member", alice.token, table.id, bob.user.id, "Bobby");
    // The player stays signed in, sees the new pseudonym, signs in with it, and may take another one.
    expect((await account(bob.token))?.user).toMatchObject({ pseudonyme: "Bobby", displayName: "Bobby" });
    expect((await signIn("bobby", "motdepasse2")).user.id).toBe(bob.user.id);
    await call("promote_to_master", alice.token, table.id, bob.user.id);
    await expect(call("rename_member", alice.token, table.id, bob.user.id, "Autre")).rejects.toThrow("pas les autres meneurs");
    await call("demote_to_player", alice.token, table.id, bob.user.id);
    expect(await call("change_pseudonyme", bob.token, "Robert")).toMatchObject({ pseudonyme: "Robert" });
  });

  it("gives a forgotten password back: asked by the member, a temporary one written by a game master, then changed", async () => {
    await expect(call("set_temporary_password", alice.token, bob.user.id, "temporaire1")).rejects.toThrow("n'a pas signalé de mot de passe oublié");
    // Asked without a session, however the pseudonym is typed; an unknown one is not told apart.
    await call("request_password_reset", " ROBERT ");
    await call("request_password_reset", "inconnu");
    expect(await requestsOf(alice.token)).toEqual([
      { userId: bob.user.id, pseudonyme: "Robert", displayName: "Robert", requestedAt: expect.any(String), withoutMaster: false },
    ]);
    expect(await requestsOf(chloe.token)).toEqual([]);
    expect(await requestsOf(bob.token)).toEqual([]);

    // The user who is signed in is told, and cancels what they did not ask.
    expect(typeof (await account(bob.token))?.passwordResetRequestedAt).toBe("string");
    expect((await account(alice.token))?.passwordResetRequestedAt).toBeNull();
    await call("cancel_password_reset", bob.token);
    expect((await account(bob.token))?.passwordResetRequestedAt).toBeNull();
    await expect(call("set_temporary_password", alice.token, bob.user.id, "temporaire1")).rejects.toThrow("n'a pas signalé de mot de passe oublié");

    // A request counts a week.
    await call("request_password_reset", "Robert");
    const age = (days: number) => base.admin(
      "update public.account_secrets set reset_requested_at = now() - make_interval(days => $2) where user_id = $1", [bob.user.id, days]);
    await age(8);
    expect(await requestsOf(alice.token)).toEqual([]);
    expect((await account(bob.token))?.passwordResetRequestedAt).toBeNull();
    await expect(call("set_temporary_password", alice.token, bob.user.id, "temporaire1")).rejects.toThrow("sa demande a plus d'une semaine");
    await age(6);
    expect(await requestsOf(alice.token)).toHaveLength(1);

    // Only a game master of a table of the member, and never for themselves.
    await expect(call("set_temporary_password", chloe.token, bob.user.id, "temporaire1")).rejects.toThrow("Seul un meneur d'une table de ce membre");
    await expect(call("set_temporary_password", bob.token, bob.user.id, "temporaire1")).rejects.toThrow("Seul un meneur d'une table de ce membre");
    await call("set_temporary_password", alice.token, bob.user.id, "temporaire1");
    // The member is signed out everywhere, and the old password is gone.
    expect(await account(bob.token)).toBeNull();
    await expect(signIn("Robert", "motdepasse2")).rejects.toThrow("Pseudonyme ou mot de passe incorrect.");
    const temporary = await signIn("Robert", "temporaire1");
    expect(temporary.mustChangePassword).toBe(true);

    // Until it is changed, the database refuses everything else, under a code that the site knows.
    await expect(base.rpc("list_tables", { p_token: temporary.token })).rejects.toMatchObject({ code: "UN002", message: "Changez d'abord votre mot de passe temporaire." });
    await expect(base.rpc("save_user_settings", { p_token: temporary.token, p_data: {} })).rejects.toMatchObject({ code: "UN002" });
    await expect(base.rpc("change_pseudonyme", { p_token: temporary.token, p_pseudonyme: "Autre" })).rejects.toMatchObject({ code: "UN002" });
    await expect(base.rpc("delete_account", { p_token: temporary.token })).rejects.toMatchObject({ code: "UN002" });
    await expect(base.rpc("list_password_reset_requests", { p_token: temporary.token })).rejects.toMatchObject({ code: "UN002" });
    expect(await account(temporary.token)).toMatchObject({ mustChangePassword: true });
    await expect(call("change_password", temporary.token, "faux", "nouveaumdp1")).rejects.toThrow("Mot de passe actuel incorrect.");
    await call("change_password", temporary.token, "temporaire1", "nouveaumdp1");
    expect(await account(temporary.token)).toMatchObject({ mustChangePassword: false, passwordResetRequestedAt: null });
    expect((await tablesOf(temporary.token)).tables).toHaveLength(1);
    bob = { ...bob, token: temporary.token };
    await expect(call("set_temporary_password", alice.token, bob.user.id, "temporaire2")).rejects.toThrow("n'a pas signalé de mot de passe oublié");

    // Who finds their password again no longer needs another one.
    await call("request_password_reset", "Robert");
    await signIn("Robert", "nouveaumdp1");
    expect(await requestsOf(alice.token)).toEqual([]);

    // A temporary password may be empty, as any password; changing a password closes the other sessions.
    await call("request_password_reset", "Robert");
    await call("set_temporary_password", alice.token, bob.user.id, "");
    const empty = await signIn("Robert", "");
    expect(empty.mustChangePassword).toBe(true);
    const second = await signIn("Robert", "");
    await call("change_password", empty.token, "", "");
    expect(await account(empty.token)).toMatchObject({ mustChangePassword: false });
    expect(await account(second.token)).toBeNull();
    bob = { ...bob, token: empty.token };

    // A game master is helped by another game master of the table.
    await call("promote_to_master", alice.token, table.id, bob.user.id);
    await call("request_password_reset", "Alice");
    await call("set_temporary_password", bob.token, alice.user.id, "temporaire3");
    const master = await signIn("Alice", "temporaire3");
    expect(master.mustChangePassword).toBe(true);
    await expect(base.rpc("rename_table", { p_token: master.token, p_table: table.id, p_name: "Y" })).rejects.toMatchObject({ code: "UN002" });
    await call("change_password", master.token, "temporaire3", "nouveaumdp3");
    alice = { ...alice, token: master.token };
    await call("demote_to_player", alice.token, table.id, bob.user.id);
  });

  it("lets any game master of the site give a password back to an account that has no game master in its tables", async () => {
    // Irène has no table; Jules is the only game master of his, where Karim plays; Léa is a game master elsewhere.
    const irene = await signUp("Irène", "oublié-i");
    const jules = await signUp("Jules", "oublié-j");
    const karim = await signUp("Karim", "");
    const lea = await signUp("Léa", "");
    const own = (await call("create_table", jules.token, "Table de Jules")) as TableRow;
    await call("join_table", karim.token, own.inviteCode);
    const other = (await call("create_table", lea.token, "Table de Léa")) as TableRow;
    for (const name of ["Irène", "Jules", "Karim"]) await call("request_password_reset", name);

    // Karim has a game master, Jules: he alone helps him. Nobody but themselves masters a table of Irène or of
    // Jules: every game master of the site sees their request, marked as such, and no one else does.
    expect(await askedOf(lea.token)).toEqual(["Irène true", "Jules true"]);
    expect(await askedOf(alice.token)).toEqual(["Irène true", "Jules true"]);
    expect(await askedOf(jules.token)).toEqual(["Irène true", "Karim false"]);
    for (const member of [chloe, karim, irene]) expect(await requestsOf(member.token)).toEqual([]);
    const refused = "Seul un meneur d'une table de ce membre peut lui écrire un mot de passe temporaire (ou n'importe quel meneur, si ce membre n'a aucun meneur dans ses tables).";
    await expect(call("set_temporary_password", chloe.token, irene.user.id, "x")).rejects.toThrow(refused);
    await expect(call("set_temporary_password", karim.token, jules.user.id, "x")).rejects.toThrow(refused);
    await expect(call("set_temporary_password", lea.token, karim.user.id, "x")).rejects.toThrow(refused);
    await expect(call("set_temporary_password", jules.token, jules.user.id, "x")).rejects.toThrow(refused);
    // Still only once the account said that it forgot its password.
    await expect(call("set_temporary_password", lea.token, chloe.user.id, "x")).rejects.toThrow("n'a pas signalé de mot de passe oublié");
    // The user who is signed in is told, as anyone, and could cancel what they did not ask.
    expect(typeof (await account(irene.token))?.passwordResetRequestedAt).toBe("string");

    await call("set_temporary_password", lea.token, irene.user.id, "provisoire-i");
    await call("set_temporary_password", alice.token, jules.user.id, "provisoire-j");
    expect(await account(irene.token)).toBeNull();
    await expect(signIn("Irène", "oublié-i")).rejects.toThrow("Pseudonyme ou mot de passe incorrect.");
    expect((await signIn("Irène", "provisoire-i")).mustChangePassword).toBe(true);
    const master = await signIn("Jules", "provisoire-j");
    expect(master.mustChangePassword).toBe(true);
    await call("change_password", master.token, "provisoire-j", "");
    expect(await askedOf(lea.token)).toEqual([]);
    expect(await askedOf(master.token)).toEqual(["Karim false"]);

    // With a second game master in his table, Jules is helped by him, and no longer by the others.
    await call("cancel_password_reset", karim.token);
    await call("promote_to_master", master.token, own.id, karim.user.id);
    await call("request_password_reset", "Jules");
    expect(await askedOf(karim.token)).toEqual(["Jules false"]);
    expect(await askedOf(lea.token)).toEqual([]);
    await expect(call("set_temporary_password", lea.token, jules.user.id, "x")).rejects.toThrow(refused);
    await call("cancel_password_reset", master.token);

    // Nothing of it is left for what follows.
    await call("delete_table", master.token, own.id);
    await call("delete_table", lea.token, other.id);
    expect(await askedOf(alice.token)).toEqual([]);
  });

  it("keeps a session a year, renews it at each visit, and forgets it once expired", async () => {
    const session = await signIn("Vide", "");
    const where = "where token_hash = extensions.digest($1::text, 'sha256')";
    const left = async () => {
      const [{ expires_at: expiry }] = await base.admin(`select expires_at from public.sessions ${where}`, [session.token]);
      return new Date(expiry as string | Date).getTime() - Date.now();
    };
    expect(await left()).toBeGreaterThan(364 * DAY);
    expect(await left()).toBeLessThan(366 * DAY);
    // Ten days are left: a visit gives a year again.
    await base.admin(`update public.sessions set expires_at = now() + interval '10 days' ${where}`, [session.token]);
    expect(await account(session.token)).toMatchObject({ user: { pseudonyme: "Vide" } });
    expect(await left()).toBeGreaterThan(364 * DAY);
    await base.admin(`update public.sessions set expires_at = now() - interval '1 second' ${where}`, [session.token]);
    expect(await account(session.token)).toBeNull();
    await expect(base.rpc("list_tables", { p_token: session.token })).rejects.toMatchObject({ code: "UN001" });
    // The token itself is not kept: only its fingerprint.
    const [{ kept }] = await base.admin("select count(*)::int as kept from public.sessions where encode(token_hash, 'hex') = $1", [session.token]);
    expect(kept).toBe(0);
  });

  it("keeps the direction of the artworks for game masters to change, and the proposals without their authors", async () => {
    await expect(call("save_artwork_direction", chloe.token, "U1", true)).rejects.toThrow("Seul un meneur peut retourner une illustration.");
    await call("save_artwork_direction", alice.token, "U1", true);
    expect(await call("load_artwork_directions", chloe.token)).toEqual({ U1: true });

    const suggestion = (await call("add_suggestion", chloe.token, " Une idée ")) as { id: string; text: string; status: string };
    expect(suggestion).toMatchObject({ text: "Une idée", status: "pending" });
    await expect(call("add_suggestion", chloe.token, "  ")).rejects.toThrow("La proposition est vide.");
    await expect(call("answer_suggestion", chloe.token, suggestion.id, "accepted", "")).rejects.toThrow("Seul un meneur répond à une proposition.");
    await call("add_suggestion_comment", chloe.token, suggestion.id, "Bien");
    await call("react_to_suggestion", chloe.token, suggestion.id, "up");
    await call("react_to_suggestion", alice.token, suggestion.id, "down");
    await call("react_to_suggestion", chloe.token, suggestion.id, "down");
    await call("react_to_suggestion", alice.token, suggestion.id, null);
    await call("answer_suggestion", alice.token, suggestion.id, "refused", " Non ");
    const listed = (await call("list_suggestions", chloe.token)) as Array<Record<string, unknown>>;
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ up: 0, down: 1, mine: "down", answer: "Non", status: "refused", comments: [expect.objectContaining({ text: "Bien" })] });
    expect(((await call("list_suggestions", alice.token)) as Array<Record<string, unknown>>)[0].mine).toBeNull();
    // No column says who wrote, commented or answered.
    const columns = await base.admin(`select table_name, column_name from information_schema.columns
      where table_schema = 'public' and table_name in ('suggestions', 'suggestion_comments') and data_type = 'uuid'`);
    expect(columns.map((row) => `${row.table_name}.${row.column_name}`).sort()).toEqual(["suggestion_comments.id", "suggestion_comments.suggestion_id", "suggestions.id"]);
    await expect(call("delete_suggestion", chloe.token, suggestion.id)).rejects.toThrow("Seul un meneur supprime une proposition.");
    await call("delete_suggestion", alice.token, suggestion.id);
    expect(await call("list_suggestions", chloe.token)).toEqual([]);
  });

  it("deletes an account at its user's request, and leaves its tables to another game master, or frozen until a game master of the site takes them over", async () => {
    const dora = await signUp("Dora", "secret-d");
    const eliott = await signUp("Eliott", "");
    const fanny = await signUp("Fanny", "");
    const hugo = await signUp("Hugo", "");
    const gaspard = await signUp("Gaspard", "");
    const masterless = async (token: string) => (await call("list_masterless_tables", token)) as Array<{ id: string; name: string; members: string[] }>;
    const members = async (token: string, tableId: string) => (await tablesOf(token)).memberships
      .filter((member) => member.tableId === tableId).map((member) => `${member.displayName} ${member.role}`).sort();
    const count = async (from: string, value: string) =>
      (await base.admin(`select count(*)::int as count from public.${from} = $1`, [value]))[0].count;

    // Three tables of Dora: one with two other game masters, one with players only, one with nobody else.
    const shared = (await call("create_table", dora.token, "Partagée")) as TableRow;
    const orphan = (await call("create_table", dora.token, "Orpheline")) as TableRow;
    const alone = (await call("create_table", dora.token, "Seule")) as TableRow;
    for (const member of [fanny, eliott]) {
      await call("join_table", member.token, shared.inviteCode);
      await call("promote_to_master", dora.token, shared.id, member.user.id);
    }
    // Eliott has been in the table longer than Fanny.
    await base.admin("update public.table_memberships set created_at = now() - interval '2 days' where table_id = $1 and user_id = $2", [shared.id, eliott.user.id]);
    await base.admin("update public.table_memberships set created_at = now() - interval '1 day' where table_id = $1 and user_id = $2", [shared.id, fanny.user.id]);
    await call("join_table", eliott.token, orphan.inviteCode);
    await call("join_table", hugo.token, orphan.inviteCode);
    expect(await masterless(fanny.token)).toEqual([]);
    await call("save_user_settings", dora.token, { theme: "dark" });
    const suggestion = (await call("add_suggestion", dora.token, "Une idée de Dora")) as { id: string };
    await call("add_suggestion_comment", dora.token, suggestion.id, "Et son commentaire");
    await call("react_to_suggestion", dora.token, suggestion.id, "up");
    await call("save_artwork_direction", dora.token, "U77", true);

    // The page asks the user to confirm, and the session is all that the database needs: the password is not
    // asked again (decision of 25/12/2026). The function that took it, in the first draft of 0006, does not exist.
    await expect(base.rpc("delete_account", { p_token: "nope" })).rejects.toMatchObject({ code: "UN001" });
    await expect(base.rpc("delete_account", { p_token: null })).rejects.toMatchObject({ code: "UN001" });
    await expect(base.rpc("delete_account", { p_token: dora.token, p_password: "secret-d" })).rejects.toMatchObject({ code: "42883" });
    expect(await account(dora.token)).toMatchObject({ user: { pseudonyme: "Dora" } });
    await call("delete_account", dora.token);

    // Nothing is left of the account, and its pseudonym is free again…
    expect(await account(dora.token)).toBeNull();
    await expect(signIn("Dora", "secret-d")).rejects.toThrow("Pseudonyme ou mot de passe incorrect.");
    expect(await call("find_pseudonymes", "dora")).toEqual({ exact: null, suggestions: [] });
    for (const from of ["profiles where id", "account_secrets where user_id", "sessions where user_id", "user_settings where user_id",
      "table_memberships where user_id", "suggestion_reactions where user_id", "tables where owner_id"]) {
      expect(await count(from, dora.user.id), from).toBe(0);
    }
    expect((await signUp("dora", "")).user.id).not.toBe(dora.user.id);
    // … but what it wrote in the « Boîte à propositions », which never said who wrote it, and what it did as a game master.
    const proposals = (await call("list_suggestions", eliott.token)) as Array<{ id: string }>;
    expect(proposals.find((item) => item.id === suggestion.id)).toMatchObject({
      text: "Une idée de Dora", up: 0, comments: [expect.objectContaining({ text: "Et son commentaire" })],
    });
    expect(await call("load_artwork_directions", eliott.token)).toMatchObject({ U77: true });

    // The table that had other game masters goes to the one who has been in it the longest.
    expect((await tablesOf(fanny.token)).tables).toEqual([expect.objectContaining({ id: shared.id, ownerId: eliott.user.id })]);
    expect(await members(fanny.token, shared.id)).toEqual(["Eliott mj", "Fanny mj"]);
    // The one with players only stays to them, without a game master; the one where she was alone is gone.
    expect((await tablesOf(hugo.token)).tables).toEqual([expect.objectContaining({ id: orphan.id, name: "Orpheline", ownerId: null })]);
    expect(await members(hugo.token, orphan.id)).toEqual(["Eliott joueur", "Hugo joueur"]);
    expect(await count("tables where id", alone.id)).toBe(0);

    // A table without a game master is frozen: nobody changes it, nobody joins it; its players stay, or leave.
    await expect(call("rename_table", eliott.token, orphan.id, "À moi")).rejects.toThrow("Seul un meneur de la table");
    await expect(call("delete_table", eliott.token, orphan.id)).rejects.toThrow("Seul le créateur de la table");
    await expect(call("join_table", gaspard.token, orphan.inviteCode)).rejects.toThrow("Cette partie n'a plus de meneur");
    // Hugo has no game master left: until the table is taken over, any game master of the site gives him a
    // forgotten password back. Eliott has one in his other table, Fanny: she alone helps him.
    for (const name of ["Hugo", "Eliott"]) await call("request_password_reset", name);
    expect(await askedOf(alice.token)).toEqual(["Hugo true"]);
    expect(await askedOf(eliott.token)).toEqual(["Hugo true"]);
    expect(await askedOf(fanny.token)).toEqual(["Eliott false", "Hugo true"]);
    for (const member of [hugo, eliott]) await call("cancel_password_reset", member.token);

    // Every game master of the site (of one table at least) sees it in a list, with its players, and takes it over.
    expect(await masterless(gaspard.token)).toEqual([]);
    expect(await masterless(hugo.token)).toEqual([]);
    await expect(call("take_over_table", gaspard.token, orphan.id)).rejects.toThrow("Seul un meneur (d'au moins une table) peut reprendre");
    expect(await masterless(fanny.token)).toEqual([{ id: orphan.id, name: "Orpheline", members: ["Eliott", "Hugo"] }]);
    await expect(call("take_over_table", fanny.token, shared.id)).rejects.toThrow("Cette partie n'est pas sans meneur.");
    // She was not in it: she is its creator and its game master now, and its players are still there.
    expect(await call("take_over_table", fanny.token, orphan.id)).toMatchObject({ id: orphan.id, ownerId: fanny.user.id });
    await expect(call("take_over_table", eliott.token, orphan.id)).rejects.toThrow("Cette partie n'est pas sans meneur.");
    expect(await masterless(fanny.token)).toEqual([]);
    expect(await members(hugo.token, orphan.id)).toEqual(["Eliott joueur", "Fanny mj", "Hugo joueur"]);
    await call("rename_table", fanny.token, orphan.id, "Reprise");
    await expect(call("leave_table", fanny.token, orphan.id)).rejects.toThrow("Le créateur ne quitte pas sa table");

    // Whoever takes a table over has the rights of any game master of the table, also towards the players who
    // were there before (decision of 25/12/2026): their pseudonym, and their password once they forgot it. The
    // date of the take-over is kept, and nothing depends on it.
    expect(await count("tables where taken_over_at is not null and id", orphan.id)).toBe(1);
    expect(await count("tables where taken_over_at is not null and id", shared.id)).toBe(0);
    await call("request_password_reset", "Hugo");
    expect(await askedOf(fanny.token)).toEqual(["Hugo false"]);
    // Hugo has a game master again: the other game masters of the site no longer see his request.
    expect(await askedOf(alice.token)).toEqual([]);
    await expect(call("set_temporary_password", alice.token, hugo.user.id, "x")).rejects.toThrow("Seul un meneur d'une table de ce membre");
    await call("rename_member", fanny.token, orphan.id, hugo.user.id, "Hugo II");
    expect((await account(hugo.token))?.user.pseudonyme).toBe("Hugo II");
    await call("rename_member", fanny.token, orphan.id, hugo.user.id, "Hugo");
    await call("set_temporary_password", fanny.token, hugo.user.id, "provisoire");
    expect(await account(hugo.token)).toBeNull();
    expect((await signIn("Hugo", "provisoire")).mustChangePassword).toBe(true);
    // A player who comes afterwards is hers as well.
    await call("join_table", gaspard.token, orphan.inviteCode);
    await call("request_password_reset", "Gaspard");
    expect(await askedOf(fanny.token)).toEqual(["Gaspard false"]);
    await call("cancel_password_reset", gaspard.token);
    await call("rename_member", fanny.token, orphan.id, gaspard.user.id, "Gaspard II");
    // Two game masters of the same table help each other.
    await call("request_password_reset", "Eliott");
    expect(await askedOf(fanny.token)).toEqual(["Eliott false"]);
    await call("cancel_password_reset", eliott.token);

    // Without a game master again. One of its players, game master of another table, takes it over as well.
    await call("delete_account", fanny.token);
    expect((await tablesOf(eliott.token)).tables.map((item) => `${item.name} ${item.ownerId === eliott.user.id}`).sort()).toEqual(["Partagée true", "Reprise false"]);
    expect(await masterless(eliott.token)).toEqual([{ id: orphan.id, name: "Reprise", members: ["Eliott", "Gaspard II", "Hugo"] }]);
    expect(await call("take_over_table", eliott.token, orphan.id)).toMatchObject({ id: orphan.id, ownerId: eliott.user.id });
    expect(await members(gaspard.token, orphan.id)).toEqual(["Eliott mj", "Gaspard II joueur", "Hugo joueur"]);
    // He was a player among the others: he now renames and helps them, as any game master of the table.
    await call("rename_member", eliott.token, orphan.id, gaspard.user.id, "Gaspard III");
    await call("request_password_reset", "Gaspard III");
    expect(await askedOf(eliott.token)).toEqual(["Gaspard III false"]);
    await call("cancel_password_reset", gaspard.token);

    // A table goes with its creator when nobody else is in it; the other one is without a game master once more.
    await call("delete_account", eliott.token);
    expect(await count("tables where id", shared.id)).toBe(0);
    expect((await tablesOf(gaspard.token)).tables).toEqual([expect.objectContaining({ id: orphan.id, ownerId: null })]);
    // Its last member takes it away when leaving, or when deleting their account.
    await call("leave_table", gaspard.token, orphan.id);
    expect(await count("tables where id", orphan.id)).toBe(1);
    // (Hugo still has a temporary password to change: the database lets him do nothing else, deleting his account included.)
    await expect(base.rpc("delete_account", { p_token: (await signIn("Hugo", "provisoire")).token })).rejects.toMatchObject({ code: "UN002" });
    const hugoAgain = await signIn("Hugo", "provisoire");
    await call("change_password", hugoAgain.token, "provisoire", "");
    await call("delete_account", hugoAgain.token);
    expect(await count("tables where id", orphan.id)).toBe(0);
    expect(await masterless(alice.token)).toEqual([]);
  });

  it("ends a membership, a table and a session, and leaves a function added later closed until it is opened", async () => {
    await call("remove_member", alice.token, table.id, bob.user.id);
    expect((await tablesOf(bob.token)).tables).toEqual([]);
    await expect(call("delete_table", bob.token, table.id)).rejects.toThrow("Seul le créateur de la table peut la supprimer.");
    await call("delete_table", alice.token, table.id);
    expect((await tablesOf(alice.token)).tables).toEqual([]);
    await call("sign_out", alice.token);
    expect(await account(alice.token)).toBeNull();
    // The rule of supabase/migrations/README.md: a new function ends with its own « revoke ».
    await base.admin("create function public.later() returns int language sql as 'select 1'");
    await base.admin("revoke all on function public.later() from public, anon, authenticated");
    await expect(base.query("select public.later()")).rejects.toThrow("permission denied");
  });
});
