import { beforeEach, describe, expect, it, vi } from "vitest";
import { ARTWORK_DIRECTIONS_KEY, LocalAdapter, localSettingsFor, readLocalUserSettings, writeLocalUserSettings } from "./localAdapter";

/** The names of the tables that this browser keeps, whoever is signed in. */
function storedTables(): string[] {
  return (JSON.parse(localStorage.getItem("capture-styler.tables") ?? "[]") as Array<{ name: string }>).map((table) => table.name).sort();
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

describe("LocalAdapter", () => {
  it("keeps one connection per tab: the session lives in the tab, not in what the tabs share", async () => {
    const adapter = new LocalAdapter();
    // A session kept for the whole browser by an older version is given up at the next sign-in.
    localStorage.setItem("capture-styler.session", JSON.stringify({ id: "ancienne" }));
    const user = await adapter.signUp("Ludovic", "");
    expect(localStorage.getItem("capture-styler.session")).toBeNull();
    expect(JSON.parse(sessionStorage.getItem("capture-styler.session")!)).toMatchObject({ id: user.id });
    expect(await adapter.currentUser()).toMatchObject({ id: user.id });
    // Another tab starts without one: the accounts are shared, the session is not.
    sessionStorage.clear();
    expect(await adapter.currentUser()).toBeNull();
    await adapter.signIn("Ludovic", "");
    await adapter.signOut();
    expect(sessionStorage.getItem("capture-styler.session")).toBeNull();
  });

  it("creates a table and assigns the creator as MJ", async () => {
    const adapter = new LocalAdapter();
    const user = await adapter.signUp("Ludovic", "motdepasse");
    const table = await adapter.createTable(user.id, "Campagne Uneon");
    const result = await adapter.listTables(user.id);

    expect(result.tables).toHaveLength(1);
    expect(result.tables[0].name).toBe("Campagne Uneon");
    expect(result.memberships[0].role).toBe("mj");
    expect(table.inviteCode).toHaveLength(8);
  });

  it("allows a second user to join by invite code", async () => {
    const adapter = new LocalAdapter();
    const owner = await adapter.signUp("Owner", "motdepasse");
    await adapter.signOut();
    const table = await adapter.createTable(owner.id, "Table 2");
    await adapter.signOut();
    const player = await adapter.signUp("Player", "motdepasse");

    const joined = await adapter.joinTable(player.id, table.inviteCode);
    const result = await adapter.listTables(player.id);

    expect(joined.id).toBe(table.id);
    expect(result.tables[0].id).toBe(table.id);
    expect(result.memberships).toEqual(expect.arrayContaining([
      expect.objectContaining({ role: "mj", displayName: "Owner" }),
      expect.objectContaining({ role: "joueur", displayName: "Player" }),
    ]));
  });

  it("reuses pseudonymes without case or accent ambiguity", async () => {
    const adapter = new LocalAdapter();
    await adapter.signUp("Éléonore", "motdepasse");
    expect(await adapter.findPseudonymes("eleon")).toEqual({ exact: null, suggestions: ["Éléonore"] });
    // What is typed names the account whatever its capitals, accents and spaces: the page then offers to sign in.
    expect(await adapter.findPseudonymes("  ELEONORE ")).toEqual({ exact: "Éléonore", suggestions: [] });
    await expect(adapter.signUp("eleonore", "autre")).rejects.toThrow("Ce pseudonyme est déjà pris.");
    await adapter.signOut();
    await expect(adapter.signIn("ELEONORE", "motdepasse")).resolves.toMatchObject({ pseudonyme: "Éléonore" });
  });

  it("suggests five pseudonyms at most, from two characters on, those that start with the text first", async () => {
    const adapter = new LocalAdapter();
    for (const name of ["Anatole", "Natacha", "Nathan", "Nadia", "Nabil", "Naomi", "Nat"]) await adapter.signUp(name, "");
    expect(await adapter.findPseudonymes("n")).toEqual({ exact: null, suggestions: [] });
    expect((await adapter.findPseudonymes("na")).suggestions).toEqual(["Nabil", "Nadia", "Naomi", "Nat", "Natacha"]);
    expect(await adapter.findPseudonymes("nat")).toEqual({ exact: "Nat", suggestions: ["Natacha", "Nathan", "Anatole"] });
  });

  it("takes any password, even an empty one: the pseudonym is then enough to sign in", async () => {
    const adapter = new LocalAdapter();
    await adapter.signUp("Test", "x");
    await adapter.signOut();
    await expect(adapter.signIn("Test", "")).rejects.toThrow("Pseudonyme ou mot de passe incorrect.");
    await adapter.signUp("Sans", "");
    await adapter.signOut();
    await expect(adapter.signIn("sans", "")).resolves.toMatchObject({ pseudonyme: "Sans", mustChangePassword: false });
    await expect(adapter.signIn("Sans", "autre")).rejects.toThrow("Pseudonyme ou mot de passe incorrect.");
  });

  it("refuses a pseudonym that cannot be seen, or of less than 2 or more than 30 characters", async () => {
    const adapter = new LocalAdapter();
    await expect(adapter.signUp("A\u200Blice", "")).rejects.toThrow("caractère invisible");
    await expect(adapter.signUp(" x ", "")).rejects.toThrow("de 2 à 30 caractères");
    await expect(adapter.signUp("a".repeat(31), "")).rejects.toThrow("de 2 à 30 caractères");
    // Kept without the spaces around it nor doubled.
    await expect(adapter.signUp("  Jean \u00A0 Pierre ", "")).resolves.toMatchObject({ pseudonyme: "Jean Pierre" });
  });

  it("lets a user take another pseudonym when it is free, and frees the old one", async () => {
    const adapter = new LocalAdapter();
    await adapter.signUp("Pierre", "");
    await adapter.signUp("Ondine", "");
    await expect(adapter.changePseudonyme("pierre")).rejects.toThrow("Ce pseudonyme est déjà pris.");
    // Their own pseudonym written another way is theirs to take.
    await expect(adapter.changePseudonyme("ONDINE")).resolves.toMatchObject({ pseudonyme: "ONDINE" });
    await expect(adapter.changePseudonyme("Misty")).resolves.toMatchObject({ pseudonyme: "Misty", displayName: "Misty" });
    expect(await adapter.currentUser()).toMatchObject({ pseudonyme: "Misty" });
    await expect(adapter.signUp("Ondine", "")).resolves.toMatchObject({ pseudonyme: "Ondine" });
    await adapter.signOut();
    await expect(adapter.changePseudonyme("Personne")).rejects.toThrow("Vous devez être connecté.");
  });

  it("lets a game master rename a player of the table, never another game master", async () => {
    const adapter = new LocalAdapter();
    const chen = await adapter.signUp("Chen", "");
    const table = await adapter.createTable(chen.id, "Table de Chen");
    const ondine = await adapter.signUp("Ondine", "");
    await adapter.joinTable(ondine.id, table.inviteCode);
    const pierre = await adapter.signUp("Pierre", "");
    await adapter.joinTable(pierre.id, table.inviteCode);
    // Pierre is a player: he renames nobody.
    await expect(adapter.renameMember(table.id, ondine.id, "Autre")).rejects.toThrow("Seul un meneur de la table");
    await adapter.signIn("Chen", "");
    await adapter.promoteToMaster(table.id, ondine.id);
    await expect(adapter.renameMember(table.id, ondine.id, "Autre")).rejects.toThrow("pas les autres meneurs");
    await expect(adapter.renameMember(table.id, pierre.id, "ondine")).rejects.toThrow("Ce pseudonyme est déjà pris.");
    await adapter.renameMember(table.id, pierre.id, "Pierrot");
    expect((await adapter.listTables(chen.id)).memberships.map((member) => member.displayName).sort()).toEqual(["Chen", "Ondine", "Pierrot"]);
    // The player signs in with the new pseudonym, and may take another one.
    await expect(adapter.signIn("Pierrot", "")).resolves.toMatchObject({ id: pierre.id });
    await expect(adapter.changePseudonyme("Pierre")).resolves.toMatchObject({ pseudonyme: "Pierre" });
  });

  it("gives a forgotten password back: asked by the member, a temporary one written by a game master, then changed", async () => {
    const adapter = new LocalAdapter();
    const chen = await adapter.signUp("Chen", "secret-de-chen");
    const table = await adapter.createTable(chen.id, "Table de Chen");
    const ondine = await adapter.signUp("Ondine", "oublié");
    await adapter.joinTable(ondine.id, table.inviteCode);
    await adapter.signUp("Etranger", "");

    // Nobody asked: nothing to give back, and no way to force it.
    await adapter.signIn("Chen", "secret-de-chen");
    expect(await adapter.listPasswordResetRequests()).toEqual([]);
    await expect(adapter.setTemporaryPassword(ondine.id, "temporaire")).rejects.toThrow("n'a pas signalé de mot de passe oublié");

    // Asked without a session; an unknown pseudonym is not told apart.
    await adapter.signOut();
    await adapter.requestPasswordReset("ondine");
    await adapter.requestPasswordReset("Personne");
    await adapter.signIn("Etranger", "");
    expect(await adapter.listPasswordResetRequests()).toEqual([]);
    await expect(adapter.setTemporaryPassword(ondine.id, "temporaire")).rejects.toThrow("Seul un meneur d'une table de ce membre");

    await adapter.signIn("Chen", "secret-de-chen");
    expect(await adapter.listPasswordResetRequests()).toEqual([
      { userId: ondine.id, pseudonyme: "Ondine", displayName: "Ondine", requestedAt: expect.any(String), withoutMaster: false },
    ]);
    await expect(adapter.setTemporaryPassword(chen.id, "temporaire")).rejects.toThrow("Seul un meneur d'une table de ce membre");
    await adapter.setTemporaryPassword(ondine.id, "temporaire");
    expect(await adapter.listPasswordResetRequests()).toEqual([]);

    await expect(adapter.signIn("Ondine", "oublié")).rejects.toThrow("Pseudonyme ou mot de passe incorrect.");
    await expect(adapter.signIn("Ondine", "temporaire")).resolves.toMatchObject({ mustChangePassword: true });
    await adapter.changePassword("temporaire", "");
    expect(await adapter.currentUser()).toMatchObject({ mustChangePassword: false, passwordResetRequestedAt: null });
    await expect(adapter.signIn("Ondine", "")).resolves.toMatchObject({ mustChangePassword: false });
  });

  it("warns the user of a forgotten password asked for their account, who cancels it; it is dropped after a week", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-12-25T10:00:00Z"));
      const adapter = new LocalAdapter();
      const chen = await adapter.signUp("Chen", "");
      const table = await adapter.createTable(chen.id, "Table de Chen");
      const ondine = await adapter.signUp("Ondine", "secret");
      await adapter.joinTable(ondine.id, table.inviteCode);

      await adapter.requestPasswordReset("Ondine");
      expect(await adapter.currentUser()).toMatchObject({ passwordResetRequestedAt: "2026-12-25T10:00:00.000Z" });
      await adapter.cancelPasswordReset();
      expect(await adapter.currentUser()).toMatchObject({ passwordResetRequestedAt: null });

      // Who finds their password again no longer needs another one.
      await adapter.requestPasswordReset("Ondine");
      await adapter.signIn("Ondine", "secret");
      expect(await adapter.currentUser()).toMatchObject({ passwordResetRequestedAt: null });

      await adapter.requestPasswordReset("Ondine");
      await adapter.signIn("Chen", "");
      vi.setSystemTime(new Date("2026-12-31T09:59:00Z"));
      expect(await adapter.listPasswordResetRequests()).toHaveLength(1);
      vi.setSystemTime(new Date("2027-01-01T10:00:01Z"));
      expect(await adapter.listPasswordResetRequests()).toEqual([]);
      await expect(adapter.setTemporaryPassword(ondine.id, "temporaire")).rejects.toThrow("sa demande a plus d'une semaine");
    } finally {
      vi.useRealTimers();
    }
  });

  it("lets any game master of the site give a password back to an account that has no game master in its tables", async () => {
    const adapter = new LocalAdapter();
    // Irène has no table; Jules is the only game master of his, where Karim plays; Léa is a game master elsewhere.
    const irene = await adapter.signUp("Irène", "oublié-i");
    const jules = await adapter.signUp("Jules", "oublié-j");
    const own = await adapter.createTable(jules.id, "Table de Jules");
    const karim = await adapter.signUp("Karim", "");
    await adapter.joinTable(karim.id, own.inviteCode);
    await adapter.signUp("Chloé", "");
    const lea = await adapter.signUp("Léa", "");
    await adapter.createTable(lea.id, "Table de Léa");
    const asked = async () => (await adapter.listPasswordResetRequests()).map((request) => `${request.pseudonyme} ${request.withoutMaster}`).sort();
    const refused = "Seul un meneur d'une table de ce membre peut lui écrire un mot de passe temporaire (ou n'importe quel meneur, si ce membre n'a aucun meneur dans ses tables).";

    // Karim has a game master, Jules: he alone helps him. Nobody else masters a table of Irène: every game
    // master of the site sees her request, marked as such.
    await adapter.requestPasswordReset("Irène");
    await adapter.requestPasswordReset("Karim");
    await adapter.signIn("Jules", "oublié-j");
    expect(await asked()).toEqual(["Irène true", "Karim false"]);
    // Jules is the only game master of his table: he is helped as Irène is.
    await adapter.requestPasswordReset("Jules");
    await adapter.signIn("Léa", "");
    expect(await asked()).toEqual(["Irène true", "Jules true"]);
    await expect(adapter.setTemporaryPassword(karim.id, "x")).rejects.toThrow(refused);
    // Someone who is a game master of no table helps nobody.
    await adapter.signIn("Chloé", "");
    expect(await asked()).toEqual([]);
    await expect(adapter.setTemporaryPassword(irene.id, "x")).rejects.toThrow(refused);

    await adapter.signIn("Léa", "");
    await adapter.setTemporaryPassword(irene.id, "provisoire-i");
    await adapter.setTemporaryPassword(jules.id, "provisoire-j");
    expect(await asked()).toEqual([]);
    await expect(adapter.signIn("Irène", "oublié-i")).rejects.toThrow("Pseudonyme ou mot de passe incorrect.");
    await expect(adapter.signIn("Irène", "provisoire-i")).resolves.toMatchObject({ mustChangePassword: true });

    // With a second game master in his table, Jules is helped by him, and no longer by the others.
    await expect(adapter.signIn("Jules", "provisoire-j")).resolves.toMatchObject({ mustChangePassword: true });
    await adapter.changePassword("provisoire-j", "");
    await adapter.promoteToMaster(own.id, karim.id);
    await adapter.requestPasswordReset("Jules");
    await adapter.signIn("Léa", "");
    expect(await asked()).toEqual([]);
    await expect(adapter.setTemporaryPassword(jules.id, "x")).rejects.toThrow(refused);
    await adapter.signIn("Karim", "");
    expect(await asked()).toEqual(["Jules false"]);
  });

  it("gives the settings kept for a local account to the account of the same pseudonym, or once to another", async () => {
    const adapter = new LocalAdapter();
    const sacha = await adapter.signUp("Sacha", "");
    writeLocalUserSettings(sacha.id, { wanted: ["U1"] });
    await adapter.signOut();
    // The only local account of the browser: its settings go once to an account that has another name…
    const other = localSettingsFor("Régis");
    expect(other?.settings).toEqual({ wanted: ["U1"] });
    other?.mark();
    expect(localSettingsFor("Aurore")).toBeNull();
    // … and always to the account of the same pseudonym.
    expect(localSettingsFor("SACHA")?.settings).toEqual({ wanted: ["U1"] });

    const ondine = await adapter.signUp("Ondine", "");
    writeLocalUserSettings(ondine.id, { wanted: ["U2"] });
    // Two local accounts: the one signed in here is the one whose settings the browser shows.
    expect(localSettingsFor("Flora")?.settings).toEqual({ wanted: ["U2"] });
    await adapter.signOut();
    expect(localSettingsFor("Flora")).toBeNull();
  });

  it("changes a password after verifying the current password", async () => {
    const adapter = new LocalAdapter();
    await adapter.signUp("PasswordUser", "ancienmot");

    await adapter.changePassword("ancienmot", "nouveaumot");

    await expect(adapter.signIn("PasswordUser", "ancienmot")).rejects.toThrow("incorrect");
    await expect(adapter.signIn("PasswordUser", "nouveaumot")).resolves.toMatchObject({ pseudonyme: "PasswordUser" });
  });

  it("deletes an account without asking its password again: its tables go to another game master, stay without one, or go with it", async () => {
    const adapter = new LocalAdapter();
    const dora = await adapter.signUp("Dora", "secret-d");
    const shared = await adapter.createTable(dora.id, "Partagée");
    const orphan = await adapter.createTable(dora.id, "Orpheline");
    await adapter.createTable(dora.id, "Seule");
    writeLocalUserSettings(dora.id, { wanted: ["U1"] });
    const suggestion = await adapter.addSuggestion("Une idée de Dora");
    await adapter.reactToSuggestion(suggestion.id, "up");
    const eliott = await adapter.signUp("Eliott", "");
    await adapter.joinTable(eliott.id, shared.inviteCode);
    await adapter.joinTable(eliott.id, orphan.inviteCode);
    const fanny = await adapter.signUp("Fanny", "");
    await adapter.joinTable(fanny.id, shared.inviteCode);
    await adapter.signIn("Dora", "secret-d");
    await adapter.promoteToMaster(shared.id, fanny.id);
    await adapter.promoteToMaster(shared.id, eliott.id);

    // The page asks the user to confirm: the password is not asked again (decision of 25/12/2026).
    expect(await adapter.currentUser()).toMatchObject({ pseudonyme: "Dora" });
    await adapter.deleteAccount();

    // Nothing is left of the account: neither its session, nor its settings, nor its reaction. Its pseudonym is free.
    expect(await adapter.currentUser()).toBeNull();
    await expect(adapter.signIn("Dora", "secret-d")).rejects.toThrow("Pseudonyme ou mot de passe incorrect.");
    expect(readLocalUserSettings(dora.id)).toBeNull();
    expect(await adapter.findPseudonymes("Dora")).toEqual({ exact: null, suggestions: [] });
    await adapter.signIn("Eliott", "");
    // Its proposal stays: nothing says who wrote it.
    expect(await adapter.listSuggestions()).toEqual([expect.objectContaining({ text: "Une idée de Dora", reactions: { up: 0, down: 0, mine: null } })]);
    // The table with other game masters goes to the one who came first, whoever was made a game master first; the
    // one with a player only stays to him, without a game master; the one where she was alone is gone.
    const { tables, memberships } = await adapter.listTables(eliott.id);
    expect(tables.map((table) => `${table.name} : ${table.ownerId === eliott.id ? "Eliott" : table.ownerId}`).sort()).toEqual(["Orpheline : null", "Partagée : Eliott"]);
    expect(memberships.map((member) => `${member.displayName} ${member.role}`).sort()).toEqual(["Eliott joueur", "Eliott mj", "Fanny mj"]);
    expect(storedTables()).toEqual(["Orpheline", "Partagée"]);
    await expect(adapter.deleteAccount()).resolves.toBeUndefined();
    await expect(adapter.deleteAccount()).rejects.toThrow("Vous devez être connecté.");
  });

  it("refuses to delete an account until its temporary password has been changed", async () => {
    const adapter = new LocalAdapter();
    const chen = await adapter.signUp("Chen", "");
    const table = await adapter.createTable(chen.id, "Table de Chen");
    const ondine = await adapter.signUp("Ondine", "oublié");
    await adapter.joinTable(ondine.id, table.inviteCode);
    await adapter.requestPasswordReset("Ondine");
    await adapter.signIn("Chen", "");
    await adapter.setTemporaryPassword(ondine.id, "provisoire");
    await adapter.signIn("Ondine", "provisoire");
    // As the database: nothing else until the user has chosen their own password.
    await expect(adapter.deleteAccount()).rejects.toThrow("Changez d'abord votre mot de passe temporaire.");
    expect(await adapter.currentUser()).toMatchObject({ pseudonyme: "Ondine", mustChangePassword: true });
    expect(storedTables()).toEqual(["Table de Chen"]);
    await adapter.changePassword("provisoire", "");
    await expect(adapter.deleteAccount()).resolves.toBeUndefined();
    expect(await adapter.findPseudonymes("Ondine")).toEqual({ exact: null, suggestions: [] });
  });

  it("freezes a table left without a game master until a game master of the site takes it over, with the rights of any game master of the table", async () => {
    const adapter = new LocalAdapter();
    const dora = await adapter.signUp("Dora", "");
    const orphan = await adapter.createTable(dora.id, "Orpheline");
    const eliott = await adapter.signUp("Eliott", "");
    await adapter.joinTable(eliott.id, orphan.inviteCode);
    const hugo = await adapter.signUp("Hugo", "");
    await adapter.joinTable(hugo.id, orphan.inviteCode);
    const fanny = await adapter.signUp("Fanny", "");
    const own = await adapter.createTable(fanny.id, "Table de Fanny");
    const gaspard = await adapter.signUp("Gaspard", "");
    await adapter.signIn("Dora", "");
    await adapter.deleteAccount();

    // Frozen: nobody joins it nor changes it. Only a game master of the site sees the list, and takes one over.
    await adapter.signIn("Gaspard", "");
    await expect(adapter.joinTable(gaspard.id, orphan.inviteCode)).rejects.toThrow("Cette partie n'a plus de meneur");
    expect(await adapter.listMasterlessTables()).toEqual([]);
    await expect(adapter.takeOverTable(orphan.id)).rejects.toThrow("Seul un meneur (d'au moins une table) peut reprendre une partie sans meneur.");
    await adapter.signIn("Hugo", "");
    expect(await adapter.listMasterlessTables()).toEqual([]);
    await expect(adapter.renameTable(orphan.id, "À moi")).rejects.toThrow("Seul un meneur de la table");
    await expect(adapter.deleteTable(orphan.id)).rejects.toThrow("Seul le créateur de la table");
    expect((await adapter.listTables(hugo.id)).tables).toEqual([expect.objectContaining({ id: orphan.id, ownerId: null })]);

    await adapter.signIn("Fanny", "");
    expect(await adapter.listMasterlessTables()).toEqual([{ id: orphan.id, name: "Orpheline", members: ["Eliott", "Hugo"] }]);
    // Its players have no game master left: any game master of the site may give them a forgotten password back.
    const asked = async () => (await adapter.listPasswordResetRequests()).map((request) => `${request.pseudonyme} ${request.withoutMaster}`).sort();
    await adapter.requestPasswordReset("Hugo");
    expect(await asked()).toEqual(["Hugo true"]);
    await expect(adapter.takeOverTable(own.id)).rejects.toThrow("Cette partie n'est pas sans meneur.");
    // She was not in it: she is its creator and its game master now, and its players are still there.
    expect(await adapter.takeOverTable(orphan.id)).toMatchObject({ id: orphan.id, ownerId: fanny.id });
    await expect(adapter.takeOverTable(orphan.id)).rejects.toThrow("Cette partie n'est pas sans meneur.");
    expect(await adapter.listMasterlessTables()).toEqual([]);
    const listed = await adapter.listTables(fanny.id);
    // The site receives what a table is for it, and nothing of what this adapter keeps besides.
    expect(listed.tables.find((table) => table.id === orphan.id)).toEqual({
      id: orphan.id, name: "Orpheline", inviteCode: orphan.inviteCode, ownerId: fanny.id, updatedAt: expect.any(String), capstickObtained: false,
      phobias: [], scenario: "campagne", discoveries: [], zone: "V1", visited: ["V1"], cameFrom: null, weather: null, clock: 420, dayStart: 0, clockOffer: null,
    });
    expect(listed.memberships.filter((member) => member.tableId === orphan.id).map((member) => `${member.displayName} ${member.role}`).sort())
      .toEqual(["Eliott joueur", "Fanny mj", "Hugo joueur"]);
    await adapter.renameTable(orphan.id, "Reprise");
    await expect(adapter.leaveTable(orphan.id)).rejects.toThrow("Le créateur ne quitte pas sa table");

    // She has the rights of any game master of the table, also towards the players who were there before her
    // (decision of 25/12/2026): their pseudonym, and their password once they say that they forgot it.
    expect(await asked()).toEqual(["Hugo false"]);
    await adapter.renameMember(orphan.id, eliott.id, "Eliott II");
    expect(await adapter.findPseudonymes("Eliott")).toEqual({ exact: null, suggestions: ["Eliott II"] });
    await adapter.renameMember(orphan.id, eliott.id, "Eliott");
    await adapter.setTemporaryPassword(hugo.id, "provisoire");
    expect(await asked()).toEqual([]);
    // A player who comes afterwards is hers as well.
    await adapter.signIn("Gaspard", "");
    await adapter.joinTable(gaspard.id, orphan.inviteCode);
    await adapter.requestPasswordReset("Gaspard");
    await adapter.signIn("Fanny", "");
    expect(await asked()).toEqual(["Gaspard false"]);
    await adapter.renameMember(orphan.id, gaspard.id, "Gaspard II");

    // Without a game master again: her own table, where she was alone, goes with her; the last member of the
    // other one takes it away when leaving.
    await adapter.deleteAccount();
    expect(storedTables()).toEqual(["Reprise"]);
    await adapter.signIn("Eliott", "");
    await adapter.leaveTable(orphan.id);
    await adapter.signIn("Gaspard II", "");
    await adapter.leaveTable(orphan.id);
    expect(storedTables()).toEqual(["Reprise"]);
    await adapter.signIn("Hugo", "provisoire");
    await adapter.leaveTable(orphan.id);
    expect(storedTables()).toEqual([]);
  });

  it("lets a player of a table without a game master take it over, once a game master of another table", async () => {
    const adapter = new LocalAdapter();
    const dora = await adapter.signUp("Dora", "");
    const orphan = await adapter.createTable(dora.id, "Orpheline");
    const hugo = await adapter.signUp("Hugo", "");
    await adapter.joinTable(hugo.id, orphan.inviteCode);
    const eliott = await adapter.signUp("Eliott", "");
    await adapter.joinTable(eliott.id, orphan.inviteCode);
    await adapter.signIn("Dora", "");
    await adapter.deleteAccount();

    await adapter.signIn("Eliott", "");
    await expect(adapter.takeOverTable(orphan.id)).rejects.toThrow("Seul un meneur (d'au moins une table)");
    await adapter.createTable(eliott.id, "Autre table");
    expect(await adapter.listMasterlessTables()).toEqual([{ id: orphan.id, name: "Orpheline", members: ["Eliott", "Hugo"] }]);
    await adapter.takeOverTable(orphan.id);
    expect((await adapter.listTables(eliott.id)).memberships.filter((member) => member.tableId === orphan.id)
      .map((member) => `${member.displayName} ${member.role}`).sort()).toEqual(["Eliott mj", "Hugo joueur"]);
    // He was a player among the others: Hugo is now his to help, as for any game master of the table, and the
    // table his to delete, as for any creator.
    await adapter.requestPasswordReset("Hugo");
    expect((await adapter.listPasswordResetRequests()).map((request) => `${request.pseudonyme} ${request.withoutMaster}`)).toEqual(["Hugo false"]);
    await adapter.deleteTable(orphan.id);
    expect(storedTables()).toEqual(["Autre table"]);
  });

  it("keeps the artworks that game masters turned round, for every account of the browser", async () => {
    const adapter = new LocalAdapter();
    expect(await adapter.loadArtworkDirections()).toEqual({});

    await adapter.saveArtworkDirection("U725", true);
    await adapter.saveArtworkDirection("0002", false);
    // Turned back: the last word is kept, the other artworks stay as they were saved.
    await adapter.saveArtworkDirection("U725", false);
    expect(await adapter.loadArtworkDirections()).toEqual({ U725: false, "0002": false });

    // The direction of an artwork belongs to the Pokémon, not to an account: anyone signed in here reads it.
    await adapter.signUp("Meneuse", "motdepasse");
    expect(await new LocalAdapter().loadArtworkDirections()).toEqual({ U725: false, "0002": false });
  });

  it("only reads the directions it wrote, and keeps them when it saves another one", async () => {
    const adapter = new LocalAdapter();
    localStorage.setItem(ARTWORK_DIRECTIONS_KEY, "ceci n'est pas du JSON");
    expect(await adapter.loadArtworkDirections()).toEqual({});
    localStorage.setItem(ARTWORK_DIRECTIONS_KEY, JSON.stringify("droite"));
    expect(await adapter.loadArtworkDirections()).toEqual({});

    localStorage.setItem(ARTWORK_DIRECTIONS_KEY, JSON.stringify({ U1: true, U2: "droite", U3: 1, U4: null }));
    expect(await adapter.loadArtworkDirections()).toEqual({ U1: true });
    await adapter.saveArtworkDirection("U5", false);
    expect(JSON.parse(localStorage.getItem(ARTWORK_DIRECTIONS_KEY)!)).toEqual({ U1: true, U5: false });
  });
});
