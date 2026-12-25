import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { SESSION_REQUIRED, TEMPORARY_PASSWORD } from "../data/rpc";
import { SESSION_TOKEN_KEY, SupabaseAdapter, type TokenStorage } from "../data/supabaseAdapter";
import type { AppUser, Table } from "../types";
import { openTestDatabase, type TestDatabase } from "./testDatabase";

/**
 * The adapter of the site on the functions of the database (kept in memory: see testDatabase.ts), as the pages
 * use it: what a user of the site can do, and what they cannot. Each « browser » has its own storage, hence its
 * own session. The tests follow one another on the same database.
 */

/** The storage of one browser: the adapter only keeps the token of the session in it. */
class Browser implements TokenStorage {
  private readonly items = new Map<string, string>();
  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.items.set(key, value);
  }
  removeItem(key: string): void {
    this.items.delete(key);
  }
  get token(): string | null {
    return this.getItem(SESSION_TOKEN_KEY);
  }
}

let base: TestDatabase;

/** Someone who opens the site in a browser of their own; `told` is called when the session ends or is to be read again. */
function visit(browser = new Browser()) {
  const site = new SupabaseAdapter(base.rpc, { storage: browser });
  const told = vi.fn();
  site.subscribeSession(told);
  return { browser, site, told };
}
type Visitor = ReturnType<typeof visit>;

const names = async (visitor: Visitor) =>
  (await visitor.site.listTables()).memberships.map((member) => `${member.displayName} ${member.role}`).sort();

describe("the adapter of the site, on the database", () => {
  let alice: Visitor;
  let bob: Visitor;
  let chloe: Visitor;
  let aliceUser: AppUser;
  let bobUser: AppUser;
  let chloeUser: AppUser;
  let table: Table;

  beforeAll(async () => {
    base = await openTestDatabase();
    alice = visit();
    bob = visit();
    chloe = visit();
  });
  afterAll(async () => {
    await base.close();
  });

  it("keeps the user signed in on a device until they sign out there", async () => {
    aliceUser = await alice.site.signUp("  Alice ", "secret-a");
    expect(aliceUser).toEqual({ id: expect.any(String), pseudonyme: "Alice", displayName: "Alice", mustChangePassword: false, passwordResetRequestedAt: null });
    expect(alice.browser.token).toHaveLength(64);
    // The page is loaded again: the token kept by the browser is enough.
    expect(await visit(alice.browser).site.currentUser()).toEqual(aliceUser);

    // Without a session nothing is asked of the database, and nothing is told: the page is the sign-in one already.
    const stranger = visit();
    expect(await stranger.site.currentUser()).toBeNull();
    await expect(stranger.site.listTables()).rejects.toMatchObject({ code: SESSION_REQUIRED, message: "Connexion requise." });
    await expect(stranger.site.signIn("Alice", "faux")).rejects.toThrow("Pseudonyme ou mot de passe incorrect.");
    await expect(stranger.site.signUp("alice", "")).rejects.toThrow("Ce pseudonyme est déjà pris.");
    expect(stranger.browser.token).toBeNull();
    expect(stranger.told).not.toHaveBeenCalled();

    // A second device has a session of its own; signing out there leaves the first one signed in.
    const phone = visit();
    expect((await phone.site.signIn("alice", "secret-a")).id).toBe(aliceUser.id);
    const token = phone.browser.token;
    expect(token).not.toBe(alice.browser.token);
    await phone.site.signOut();
    expect(phone.browser.token).toBeNull();
    expect(await phone.site.currentUser()).toBeNull();
    expect(phone.told).not.toHaveBeenCalled();
    // The session is closed in the database too: its token no longer opens anything.
    const thief = new Browser();
    thief.setItem(SESSION_TOKEN_KEY, token as string);
    expect(await visit(thief).site.currentUser()).toBeNull();
    expect(thief.token).toBeNull();
    expect(await alice.site.currentUser()).toEqual(aliceUser);
  });

  it("lets two users join the same table, which nobody else sees", async () => {
    bobUser = await bob.site.signUp("Bob", "secret-b");
    chloeUser = await chloe.site.signUp("Chloé", "");
    table = await alice.site.createTable(aliceUser.id, "  La Table ");
    expect(table).toMatchObject({ name: "La Table", ownerId: aliceUser.id, capstickObtained: false });
    expect((await bob.site.joinTable(bobUser.id, ` ${table.inviteCode.toLowerCase()} `)).id).toBe(table.id);
    await expect(chloe.site.joinTable(chloeUser.id, "AAAA")).rejects.toThrow("Code d'invitation introuvable.");

    for (const member of [alice, bob]) {
      expect((await member.site.listTables()).tables.map((item) => item.id)).toEqual([table.id]);
      expect(await names(member)).toEqual(["Alice mj", "Bob joueur"]);
    }
    expect(await chloe.site.listTables()).toEqual({ tables: [], memberships: [] });

    // The account is the one of the session: giving the identifier of someone else changes nothing.
    const own = await chloe.site.createTable(aliceUser.id, "Autre");
    expect(own.ownerId).toBe(chloeUser.id);
    expect((await alice.site.listTables()).tables).toHaveLength(1);
    await chloe.site.deleteTable(own.id);
  });

  it("refuses to a player what belongs to the game masters of the table", async () => {
    await bob.site.saveUserSettings(bobUser.id, { theme: "dark", phobias: ["Araignées"], customPhobias: ["Clowns"] });
    const before = await alice.site.listTables();

    const refused = "Seul un meneur de la table";
    await expect(bob.site.renameTable(table.id, "À moi")).rejects.toThrow(refused);
    await expect(bob.site.setCapstickObtained(table.id, true)).rejects.toThrow(refused);
    await expect(bob.site.regenerateInviteCode(table.id)).rejects.toThrow(refused);
    await expect(bob.site.promoteToMaster(table.id, bobUser.id)).rejects.toThrow(refused);
    await expect(bob.site.demoteToPlayer(table.id, aliceUser.id)).rejects.toThrow(refused);
    await expect(bob.site.removeMember(table.id, aliceUser.id)).rejects.toThrow(refused);
    await expect(bob.site.renameMember(table.id, aliceUser.id, "Autre")).rejects.toThrow(refused);
    await expect(bob.site.deleteTable(table.id)).rejects.toThrow("Seul le créateur de la table peut la supprimer.");
    await expect(bob.site.saveArtworkDirection("U1", true)).rejects.toThrow("Seul un meneur peut retourner une illustration.");
    expect(await bob.site.listPasswordResetRequests()).toEqual([]);
    // Someone who is not in the table can do no more.
    await expect(chloe.site.renameTable(table.id, "À moi")).rejects.toThrow(refused);
    await expect(chloe.site.promoteToMaster(table.id, chloeUser.id)).rejects.toThrow(refused);
    await expect(chloe.site.removeMember(table.id, bobUser.id)).rejects.toThrow(refused);

    // Nothing changed, and a refusal is not the end of a session.
    expect(await alice.site.listTables()).toEqual(before);
    expect((await bob.site.listTables()).tables[0]).not.toHaveProperty("phobias");
    expect(bob.told).not.toHaveBeenCalled();
    expect(chloe.told).not.toHaveBeenCalled();
    expect(bob.browser.token).toHaveLength(64);
  });

  it("lets a game master read and change the table, and the players read the changes", async () => {
    // The phobias of the members, without who ticked them.
    expect((await alice.site.listTables()).tables[0].phobias).toEqual(["Araignées", "Autre : Clowns"]);
    await alice.site.renameTable(table.id, "  Renommée ");
    await alice.site.setCapstickObtained(table.id, true);
    const code = await alice.site.regenerateInviteCode(table.id);
    expect(code).not.toBe(table.inviteCode);
    expect((await bob.site.listTables()).tables[0]).toMatchObject({ id: table.id, name: "Renommée", capstickObtained: true, inviteCode: code });
    await expect(chloe.site.joinTable(chloeUser.id, table.inviteCode)).rejects.toThrow("Code d'invitation introuvable.");

    // A player made game master may do the same, until they are a player again.
    await alice.site.promoteToMaster(table.id, bobUser.id);
    expect(await names(alice)).toEqual(["Alice mj", "Bob mj"]);
    await bob.site.renameTable(table.id, "La Table");
    expect((await bob.site.listTables()).tables[0].phobias).toEqual(["Araignées", "Autre : Clowns"]);
    await expect(bob.site.demoteToPlayer(table.id, aliceUser.id)).rejects.toThrow("Le créateur de la table reste meneur.");
    await alice.site.demoteToPlayer(table.id, bobUser.id);
    await expect(bob.site.renameTable(table.id, "Encore")).rejects.toThrow("Seul un meneur de la table");
    expect((await alice.site.listTables()).tables[0].name).toBe("La Table");

    // A member comes and goes.
    await chloe.site.joinTable(chloeUser.id, code);
    expect(await names(bob)).toEqual(["Alice mj", "Bob joueur", "Chloé joueur"]);
    await chloe.site.leaveTable(table.id);
    await chloe.site.joinTable(chloeUser.id, code);
    await alice.site.removeMember(table.id, chloeUser.id);
    expect(await names(bob)).toEqual(["Alice mj", "Bob joueur"]);
    expect(await chloe.site.listTables()).toEqual({ tables: [], memberships: [] });
  });

  it("follows a pseudonym changed by its user or by a game master of their table", async () => {
    expect(await bob.site.changePseudonyme("  Robert ")).toMatchObject({ id: bobUser.id, pseudonyme: "Robert", displayName: "Robert", mustChangePassword: false });
    expect(await names(alice)).toEqual(["Alice mj", "Robert joueur"]);
    await expect(bob.site.changePseudonyme("ALICE")).rejects.toThrow("Ce pseudonyme est déjà pris.");
    await expect(bob.site.changePseudonyme("R")).rejects.toThrow("Le pseudonyme doit contenir de 2 à 30 caractères.");

    await alice.site.renameMember(table.id, bobUser.id, "Bobby");
    // The player stays signed in, and reads their new pseudonym at the next reading of the account.
    expect(await bob.site.currentUser()).toMatchObject({ id: bobUser.id, pseudonyme: "Bobby", displayName: "Bobby" });
    await expect(alice.site.renameMember(table.id, bobUser.id, "chloe")).rejects.toThrow("Ce pseudonyme est déjà pris.");
    await expect(alice.site.renameMember(table.id, aliceUser.id, "Reine")).rejects.toThrow("pas les autres meneurs");
    await expect(alice.site.renameMember(table.id, chloeUser.id, "Autre")).rejects.toThrow("Ce joueur n'est pas dans la table.");

    // The sign-in page, before any session: whether the pseudonym has an account, and others that look like it.
    const stranger = visit();
    expect(await stranger.site.findPseudonymes("bob")).toEqual({ exact: null, suggestions: ["Bobby"] });
    expect(await stranger.site.findPseudonymes(" BOBBY ")).toEqual({ exact: "Bobby", suggestions: [] });
    expect(await stranger.site.findPseudonymes("robert")).toEqual({ exact: null, suggestions: [] });
    expect((await stranger.site.signIn("bobby", "secret-b")).id).toBe(bobUser.id);
    await stranger.site.signOut();
  });

  it("gives a forgotten password back: asked on the sign-in page, a temporary one written by a game master, then changed", async () => {
    const stranger = visit();
    await stranger.site.requestPasswordReset(" bobby ");
    // Nothing tells an unknown pseudonym apart.
    await stranger.site.requestPasswordReset("personne");
    expect(await alice.site.listPasswordResetRequests()).toEqual([
      { userId: bobUser.id, pseudonyme: "Bobby", displayName: "Bobby", requestedAt: expect.any(String), withoutMaster: false },
    ]);
    expect(await chloe.site.listPasswordResetRequests()).toEqual([]);

    // The user who is still signed in is told, and cancels what they did not ask.
    expect((await bob.site.currentUser())?.passwordResetRequestedAt).toEqual(expect.any(String));
    await bob.site.cancelPasswordReset();
    expect((await bob.site.currentUser())?.passwordResetRequestedAt).toBeNull();
    expect(await alice.site.listPasswordResetRequests()).toEqual([]);
    await expect(alice.site.setTemporaryPassword(bobUser.id, "provisoire")).rejects.toThrow("n'a pas signalé de mot de passe oublié");

    await stranger.site.requestPasswordReset("Bobby");
    await expect(chloe.site.setTemporaryPassword(bobUser.id, "provisoire")).rejects.toThrow("Seul un meneur d'une table de ce membre");
    await alice.site.setTemporaryPassword(bobUser.id, "provisoire");
    expect(await alice.site.listPasswordResetRequests()).toEqual([]);

    // The browser where the member was signed in learns it at its next request, and goes back to the sign-in page.
    await expect(bob.site.listTables()).rejects.toMatchObject({ code: SESSION_REQUIRED });
    expect(bob.browser.token).toBeNull();
    expect(bob.told).toHaveBeenCalledTimes(1);
    expect(await bob.site.currentUser()).toBeNull();
    await expect(bob.site.signIn("Bobby", "secret-b")).rejects.toThrow("Pseudonyme ou mot de passe incorrect.");

    // With the temporary password the member only gets to change it.
    expect(await bob.site.signIn("Bobby", "provisoire")).toMatchObject({ id: bobUser.id, mustChangePassword: true });
    await expect(bob.site.listTables()).rejects.toMatchObject({ code: TEMPORARY_PASSWORD, message: "Changez d'abord votre mot de passe temporaire." });
    await expect(bob.site.saveUserSettings(bobUser.id, { theme: "light" })).rejects.toMatchObject({ code: TEMPORARY_PASSWORD });
    // The page is told to read the account again, and the session stays.
    expect(bob.told).toHaveBeenCalledTimes(3);
    expect(bob.browser.token).toHaveLength(64);
    expect(await bob.site.currentUser()).toMatchObject({ mustChangePassword: true });
    await expect(bob.site.changePassword("faux", "nouveau")).rejects.toThrow("Mot de passe actuel incorrect.");
    // No rule for the new one: it may even be empty.
    await bob.site.changePassword("provisoire", "");
    expect(await bob.site.currentUser()).toMatchObject({ id: bobUser.id, mustChangePassword: false, passwordResetRequestedAt: null });
    expect((await bob.site.listTables()).tables).toHaveLength(1);
    expect(await bob.site.loadUserSettings(bobUser.id)).toEqual({ theme: "dark", phobias: ["Araignées"], customPhobias: ["Clowns"] });
    expect((await visit().site.signIn("bobby", "")).id).toBe(bobUser.id);
  });

  it("sends the user back to the sign-in page when the session is over", async () => {
    const expire = (userId: string) => base.admin("update public.sessions set expires_at = now() - interval '1 second' where user_id = $1", [userId]);

    // Expired: the next request is refused, and the page is told.
    await expire(chloeUser.id);
    await expect(chloe.site.listTables()).rejects.toMatchObject({ code: SESSION_REQUIRED });
    expect(chloe.browser.token).toBeNull();
    expect(chloe.told).toHaveBeenCalledTimes(1);
    // Asked by the page itself (when it loads), the same end is only an answer: nobody is signed in.
    await chloe.site.signIn("Chloé", "");
    await expire(chloeUser.id);
    expect(await chloe.site.currentUser()).toBeNull();
    expect(chloe.browser.token).toBeNull();
    expect(chloe.told).toHaveBeenCalledTimes(1);

    // A password changed on one device closes the sessions of the others.
    const phone = visit();
    await phone.site.signIn("Alice", "secret-a");
    await alice.site.changePassword("secret-a", "secret-a2");
    expect(await alice.site.currentUser()).toMatchObject({ id: aliceUser.id });
    await expect(phone.site.listSuggestions()).rejects.toMatchObject({ code: SESSION_REQUIRED });
    expect(phone.told).toHaveBeenCalledTimes(1);
    expect(phone.browser.token).toBeNull();
    // What the page asks while it is signed out fails without another call to the database.
    await expect(phone.site.listTables()).rejects.toMatchObject({ code: SESSION_REQUIRED });
    expect(phone.told).toHaveBeenCalledTimes(1);
  });

  it("keeps the settings with the account, and the direction of the artworks and the proposals for everyone", async () => {
    await chloe.site.signIn("Chloé", "");
    // An account without settings, in a browser that kept none: nothing to load.
    expect(await chloe.site.loadUserSettings(chloeUser.id)).toBeNull();
    await chloe.site.saveUserSettings(chloeUser.id, { theme: "light", captured: ["U1", "U2"] });
    // The same account on another device finds them.
    const tablet = visit();
    await tablet.site.signIn("chloe", "");
    expect(await tablet.site.loadUserSettings(chloeUser.id)).toEqual({ theme: "light", captured: ["U1", "U2"] });

    await alice.site.saveArtworkDirection("U12", true);
    await alice.site.saveArtworkDirection("U13", false);
    expect(await chloe.site.loadArtworkDirections()).toEqual({ U12: true, U13: false });

    const suggestion = await chloe.site.addSuggestion("  Une idée ");
    expect(suggestion).toMatchObject({ text: "Une idée", status: "pending", answer: null, comments: [], reactions: { up: 0, down: 0, mine: null } });
    await bob.site.addSuggestionComment(suggestion.id, " Bonne idée ");
    await bob.site.reactToSuggestion(suggestion.id, "up");
    await chloe.site.reactToSuggestion(suggestion.id, "up");
    await chloe.site.reactToSuggestion(suggestion.id, "down");
    await expect(bob.site.answerSuggestion(suggestion.id, "accepted", "")).rejects.toThrow("Seul un meneur répond à une proposition.");
    await alice.site.answerSuggestion(suggestion.id, "accepted", " Oui ");
    const [forBob] = await bob.site.listSuggestions();
    expect(forBob).toMatchObject({
      id: suggestion.id, status: "accepted", answer: "Oui", reactions: { up: 1, down: 1, mine: "up" },
      comments: [expect.objectContaining({ text: "Bonne idée" })],
    });
    expect((await alice.site.listSuggestions())[0].reactions).toEqual({ up: 1, down: 1, mine: null });
    await bob.site.reactToSuggestion(suggestion.id, null);
    expect((await chloe.site.listSuggestions())[0].reactions).toEqual({ up: 0, down: 1, mine: "down" });
    await expect(chloe.site.deleteSuggestion(suggestion.id)).rejects.toThrow("Seul un meneur supprime une proposition.");
    await alice.site.deleteSuggestion(suggestion.id);
    expect(await bob.site.listSuggestions()).toEqual([]);
  });

  it("deletes an account at its user's request, and lets a game master of the site take over the table it leaves without one", async () => {
    const count = async (from: string, values: unknown[] = []) =>
      (await base.admin(`select count(*)::int as count from public.${from}`, values))[0].count;
    // Chloé becomes a game master of the site by creating a table. Nothing to take over yet.
    const own = await chloe.site.createTable(chloeUser.id, "Table de Chloé");
    expect(await chloe.site.listMasterlessTables()).toEqual([]);
    const tablet = visit();
    await tablet.site.signIn("chloe", "");

    // Alice is the only game master of her table: should she forget her password, any game master of the site
    // may give it back to her, and she is told of the request as anyone.
    const forgotten = (user: AppUser, withoutMaster: boolean) =>
      ({ userId: user.id, pseudonyme: user.pseudonyme, displayName: user.displayName, requestedAt: expect.any(String), withoutMaster });
    await visit().site.requestPasswordReset("Alice");
    expect(await chloe.site.listPasswordResetRequests()).toEqual([forgotten(aliceUser, true)]);
    expect(await bob.site.listPasswordResetRequests()).toEqual([]);
    expect((await alice.site.currentUser())?.passwordResetRequestedAt).toEqual(expect.any(String));
    await alice.site.cancelPasswordReset();
    expect(await chloe.site.listPasswordResetRequests()).toEqual([]);
    await expect(chloe.site.setTemporaryPassword(aliceUser.id, "x")).rejects.toThrow("n'a pas signalé de mot de passe oublié");
    const toldAlice = alice.told.mock.calls.length;

    // The page asked her to confirm: the password is not asked again.
    await alice.site.deleteAccount();
    expect(alice.browser.token).toBeNull();
    expect(await alice.site.currentUser()).toBeNull();
    // The page asked for it: it is not told that the session ended.
    expect(alice.told).toHaveBeenCalledTimes(toldAlice);
    await expect(visit().site.signIn("Alice", "secret-a2")).rejects.toThrow("Pseudonyme ou mot de passe incorrect.");
    expect(await visit().site.findPseudonymes("Alice")).toEqual({ exact: null, suggestions: [] });
    expect(await count("profiles where id = $1", [aliceUser.id])).toBe(0);

    // Her table stays to its player, without a game master: frozen, and nobody joins it.
    const [orphan] = (await bob.site.listTables()).tables;
    expect(orphan).toMatchObject({ id: table.id, name: "La Table", ownerId: null });
    expect(await names(bob)).toEqual(["Bobby joueur"]);
    await expect(chloe.site.joinTable(chloeUser.id, orphan.inviteCode)).rejects.toThrow("Cette partie n'a plus de meneur");
    // A player sees no list and takes nothing over; a game master of the site does both.
    expect(await bob.site.listMasterlessTables()).toEqual([]);
    await expect(bob.site.takeOverTable(table.id)).rejects.toThrow("Seul un meneur (d'au moins une table) peut reprendre une partie sans meneur.");
    expect(await chloe.site.listMasterlessTables()).toEqual([{ id: table.id, name: "La Table", members: ["Bobby"] }]);
    // Its player has no game master left: any game master of the site may give him a forgotten password back.
    const bobby = { ...bobUser, pseudonyme: "Bobby", displayName: "Bobby" };
    await visit().site.requestPasswordReset("Bobby");
    expect(await chloe.site.listPasswordResetRequests()).toEqual([forgotten(bobby, true)]);
    await bob.site.cancelPasswordReset();
    await expect(chloe.site.takeOverTable(own.id)).rejects.toThrow("Cette partie n'est pas sans meneur.");
    expect(await chloe.site.takeOverTable(table.id)).toMatchObject({ id: table.id, name: "La Table", ownerId: chloeUser.id });
    expect(await chloe.site.listMasterlessTables()).toEqual([]);
    expect(await names(bob)).toEqual(["Bobby joueur", "Chloé mj"]);

    // She has the rights of any game master of the table, also towards the player who was there before her: his
    // pseudonym, and his password once he says that he forgot it.
    await expect(chloe.site.setTemporaryPassword(bobUser.id, "x")).rejects.toThrow("n'a pas signalé de mot de passe oublié");
    await visit().site.requestPasswordReset("Bobby");
    expect(await chloe.site.listPasswordResetRequests()).toEqual([forgotten(bobby, false)]);
    await chloe.site.renameMember(table.id, bobUser.id, "Bob");
    expect(await bob.site.currentUser()).toMatchObject({ id: bobUser.id, pseudonyme: "Bob" });
    await chloe.site.setTemporaryPassword(bobUser.id, "provisoire");
    expect(await chloe.site.listPasswordResetRequests()).toEqual([]);
    await expect(bob.site.listTables()).rejects.toMatchObject({ code: SESSION_REQUIRED });
    expect(await bob.site.signIn("bob", "provisoire")).toMatchObject({ id: bobUser.id, mustChangePassword: true });
    // Until he has changed it, he cannot delete his account either.
    await expect(bob.site.deleteAccount()).rejects.toMatchObject({ code: TEMPORARY_PASSWORD });
    await bob.site.changePassword("provisoire", "");
    expect(await names(bob)).toEqual(["Bob joueur", "Chloé mj"]);

    // The settings go with the account, and its other devices are signed out. The table where she was alone goes
    // too; the other one is without a game master again, until its last member leaves it.
    expect(await count("user_settings where user_id = $1", [chloeUser.id])).toBe(1);
    await chloe.site.deleteAccount();
    expect(await count("user_settings where user_id = $1", [chloeUser.id])).toBe(0);
    await expect(tablet.site.listTables()).rejects.toMatchObject({ code: SESSION_REQUIRED });
    expect(tablet.told).toHaveBeenCalledTimes(1);
    expect(await count("tables")).toBe(1);
    expect((await bob.site.listTables()).tables).toEqual([expect.objectContaining({ id: table.id, ownerId: null })]);
    await bob.site.leaveTable(table.id);
    expect(await count("tables")).toBe(0);
    expect(await bob.site.listTables()).toEqual({ tables: [], memberships: [] });
  });
});
