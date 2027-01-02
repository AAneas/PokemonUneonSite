import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocalAdapter, readLocalArtworkDirections, readLocalUserSettings, writeLocalUserSettings } from "./localAdapter";
import { RpcError, SESSION_REQUIRED, TEMPORARY_PASSWORD, UNREACHABLE, type Rpc } from "./rpc";
import { REFRESH_PERIOD, SESSION_TOKEN_KEY, SupabaseAdapter, TAB_TOKEN_KEY, type TabChannel, type TokenStorage } from "./supabaseAdapter";

// What the adapter does around the calls: the token, the end of a session, when to read again, the copies kept by
// the browser. What the functions of the database answer is checked on a real one by `npm run test:db`.

type Handler = (parameters: Record<string, unknown>) => unknown;

const account = (id = "u1", pseudonyme = "Sacha") =>
  ({ user: { id, pseudonyme, displayName: pseudonyme }, mustChangePassword: false, passwordResetRequestedAt: null });
const opened: Handler = () => ({ token: "token-1", ...account() });
const refuse = (code: string, message = "Refus.") => (): never => {
  throw new RpcError(message, code);
};
const noTables: Handler = () => ({ tables: [], memberships: [] });

/** A database that answers what the test tells it to, and keeps what it was asked. */
function database(handlers: Record<string, Handler>) {
  const calls: Array<{ name: string; parameters: Record<string, unknown> }> = [];
  const rpc: Rpc = async (name, parameters) => {
    calls.push({ name, parameters });
    const handler = handlers[name];
    if (!handler) throw new Error(`Unexpected call: ${name}`);
    return handler(parameters);
  };
  return { rpc, calls, handlers, names: () => calls.map((call) => call.name), last: () => calls[calls.length - 1] };
}

/** Everything that the browser keeps, as one text. */
function stored(): string {
  return Array.from({ length: localStorage.length }, (_, index) => {
    const key = localStorage.key(index) as string;
    return `${key}=${localStorage.getItem(key)}`;
  }).join("\n");
}

/** A storage of its own: that of a browser, or of one of its tabs. */
function memory(): TokenStorage {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
    removeItem: (key) => {
      values.delete(key);
    },
  };
}

/** The channel between the tabs of one browser: each message reaches every other tab. */
function tabs(): () => TabChannel {
  const all: Array<Array<(event: MessageEvent) => void>> = [];
  return () => {
    const listeners: Array<(event: MessageEvent) => void> = [];
    all.push(listeners);
    return {
      postMessage: (message) => {
        for (const others of all) {
          if (others !== listeners) queueMicrotask(() => others.forEach((listener) => listener({ data: message } as MessageEvent)));
        }
      },
      addEventListener: (_type, listener) => {
        listeners.push(listener);
      },
    };
  };
}

describe("the adapter of the site for the database", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    // Each test brings its own tabs: those that other tests left must not answer.
    vi.stubGlobal("BroadcastChannel", undefined);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    Reflect.deleteProperty(document, "visibilityState");
  });

  it("keeps the token of the session in the browser, and sends it with every call", async () => {
    const base = database({ sign_in: opened, list_tables: noTables, current_account: () => account() });
    const site = new SupabaseAdapter(base.rpc);
    // Nobody is signed in: nothing to ask.
    expect(await site.currentUser()).toBeNull();
    expect(base.calls).toEqual([]);

    expect(await site.signIn("Sacha", "mon-secret")).toEqual({
      id: "u1", pseudonyme: "Sacha", displayName: "Sacha", mustChangePassword: false, passwordResetRequestedAt: null,
    });
    expect(base.calls).toEqual([{ name: "sign_in", parameters: { p_pseudonyme: "Sacha", p_password: "mon-secret" } }]);
    expect(localStorage.getItem(SESSION_TOKEN_KEY)).toBe("token-1");
    // The token is all that the browser keeps of it: never the password.
    expect(stored()).not.toContain("mon-secret");

    await site.listTables();
    expect(base.last()).toEqual({ name: "list_tables", parameters: { p_token: "token-1" } });
    // The page is loaded again: the token is enough to find the account.
    expect(await new SupabaseAdapter(base.rpc).currentUser()).toMatchObject({ id: "u1", pseudonyme: "Sacha" });
    expect(base.last()).toEqual({ name: "current_account", parameters: { p_token: "token-1" } });
  });

  it("forgets a session that the database no longer knows, and tells the page once", async () => {
    const base = database({ sign_in: opened, list_tables: refuse(SESSION_REQUIRED, "Connexion requise.") });
    const site = new SupabaseAdapter(base.rpc);
    const told = vi.fn();
    const stop = site.subscribeSession(told);
    await site.signIn("Sacha", "");
    expect(told).not.toHaveBeenCalled();

    await expect(site.listTables()).rejects.toMatchObject({ code: SESSION_REQUIRED });
    expect(localStorage.getItem(SESSION_TOKEN_KEY)).toBeNull();
    expect(told).toHaveBeenCalledTimes(1);
    // Signed out: what is asked next fails here, without a request, and the page is not told again.
    await expect(site.listTables()).rejects.toMatchObject({ code: SESSION_REQUIRED, message: "Connexion requise." });
    expect(await site.currentUser()).toBeNull();
    expect(base.names()).toEqual(["sign_in", "list_tables"]);
    expect(told).toHaveBeenCalledTimes(1);

    // Nobody listens any more.
    stop();
    await site.signIn("Sacha", "");
    await expect(site.listTables()).rejects.toMatchObject({ code: SESSION_REQUIRED });
    expect(told).toHaveBeenCalledTimes(1);
  });

  it("reads the encounters of a table, or its only one with the base of before, which is asked for the others a minute later", async () => {
    vi.useFakeTimers();
    const base = database({ sign_in: opened, list_encounters: () => [{ id: "e1" }, { id: "e2" }] });
    const site = new SupabaseAdapter(base.rpc);
    await site.signIn("Sacha", "");
    expect(await site.listEncounters("t1")).toEqual([{ id: "e1" }, { id: "e2" }]);
    expect(base.last()).toEqual({ name: "list_encounters", parameters: { p_token: "token-1", p_table: "t1" } });

    // Before the migration 0030: the last encounter of the table, whoever met it; none: an empty list.
    const before = database({ sign_in: opened, list_encounters: refuse("PGRST202", "Could not find the function"), get_table_encounter: () => ({ id: "e1" }) });
    const other = new SupabaseAdapter(before.rpc);
    await other.signIn("Sacha", "");
    expect(await other.listEncounters("t1")).toEqual([{ id: "e1" }]);
    before.handlers.get_table_encounter = () => null;
    expect(await other.listEncounters("t1")).toEqual([]);
    // The list is not asked for at each reading.
    expect(before.names()).toEqual(["sign_in", "list_encounters", "get_table_encounter", "get_table_encounter"]);
    vi.advanceTimersByTime(61_000);
    before.handlers.list_encounters = () => [{ id: "e2" }];
    expect(await other.listEncounters("t1")).toEqual([{ id: "e2" }]);
    // Anything else is told as it is.
    before.handlers.list_encounters = refuse("P0001", "Vous ne participez pas à cette table.");
    await expect(other.listEncounters("t1")).rejects.toThrow("Vous ne participez pas à cette table.");
  });

  it("keeps the session when a temporary password is to be changed first, and tells the page", async () => {
    const base = database({
      sign_in: opened,
      save_user_settings: refuse(TEMPORARY_PASSWORD, "Changez d'abord votre mot de passe temporaire."),
      list_tables: refuse("P0001", "Seul un meneur de la table peut la renommer."),
    });
    const site = new SupabaseAdapter(base.rpc);
    const told = vi.fn();
    site.subscribeSession(told);
    await site.signIn("Sacha", "");

    await expect(site.saveUserSettings("u1", {})).rejects.toMatchObject({ code: TEMPORARY_PASSWORD });
    expect(localStorage.getItem(SESSION_TOKEN_KEY)).toBe("token-1");
    expect(told).toHaveBeenCalledTimes(1);
    // An ordinary refusal says nothing about the session.
    await expect(site.listTables()).rejects.toThrow("Seul un meneur de la table peut la renommer.");
    expect(localStorage.getItem(SESSION_TOKEN_KEY)).toBe("token-1");
    expect(told).toHaveBeenCalledTimes(1);
  });

  it("does not let the late refusal of an older session close the one that followed it", async () => {
    let refuseLate: (error: Error) => void = () => undefined;
    let count = 0;
    const base = database({
      sign_in: () => ({ token: `token-${count += 1}`, ...account() }),
      sign_out: () => null,
      list_tables: () => new Promise((_resolve, reject) => { refuseLate = reject; }),
    });
    const site = new SupabaseAdapter(base.rpc);
    const told = vi.fn();
    const stop = site.subscribeSession(told);
    await site.signIn("Sacha", "");
    const late = site.listTables();
    await site.signOut();
    await site.signIn("Sacha", "");

    refuseLate(new RpcError("Connexion requise.", SESSION_REQUIRED));
    await expect(late).rejects.toMatchObject({ code: SESSION_REQUIRED });
    expect(localStorage.getItem(SESSION_TOKEN_KEY)).toBe("token-2");
    expect(told).not.toHaveBeenCalled();
    stop();
  });

  it("signs out of this browser even when the server cannot be reached", async () => {
    const base = database({ sign_in: opened, sign_out: refuse(UNREACHABLE) });
    const site = new SupabaseAdapter(base.rpc);
    const told = vi.fn();
    site.subscribeSession(told);
    await site.signIn("Sacha", "");

    await expect(site.signOut()).resolves.toBeUndefined();
    expect(localStorage.getItem(SESSION_TOKEN_KEY)).toBeNull();
    expect(base.last()).toEqual({ name: "sign_out", parameters: { p_token: "token-1" } });
    expect(await site.currentUser()).toBeNull();
    // The page asked for it: it knows already.
    expect(told).not.toHaveBeenCalled();
  });

  it("deletes the account with all that this browser kept of it; a refusal leaves everything as it was", async () => {
    const base = database({
      sign_in: opened, load_user_settings: () => ({ theme: "dark" }), delete_account: refuse("P0001", "Suppression impossible pour le moment."),
    });
    const site = new SupabaseAdapter(base.rpc);
    const told = vi.fn();
    site.subscribeSession(told);
    const user = await site.signIn("Sacha", "mon-secret");
    await site.loadUserSettings(user.id);
    expect(readLocalUserSettings("u1")).toEqual({ theme: "dark" });

    await expect(site.deleteAccount()).rejects.toThrow("Suppression impossible pour le moment.");
    expect(localStorage.getItem(SESSION_TOKEN_KEY)).toBe("token-1");
    expect(readLocalUserSettings("u1")).toEqual({ theme: "dark" });

    base.handlers.delete_account = () => null;
    await site.deleteAccount();
    // The page asked the user to confirm: the session is all that the database needs, not the password again.
    expect(base.last()).toEqual({ name: "delete_account", parameters: { p_token: "token-1" } });
    expect(localStorage.getItem(SESSION_TOKEN_KEY)).toBeNull();
    expect(readLocalUserSettings("u1")).toBeNull();
    expect(stored()).not.toContain("mon-secret");
    expect(await site.currentUser()).toBeNull();
    // The page asked for it: it knows already.
    expect(told).not.toHaveBeenCalled();
  });

  it("lists the tables left without a game master, and takes one over", async () => {
    const row = { id: "t1", name: "Orpheline", inviteCode: "ABCDEFGH", ownerId: "u1", updatedAt: "2026-12-25T10:00:00Z", capstickObtained: false };
    const base = database({
      sign_in: opened,
      list_masterless_tables: () => [{ id: "t1", name: "Orpheline", members: ["Ondine", "Pierre"] }, { id: "t2", name: "Vide", members: null }],
      take_over_table: () => row,
    });
    const site = new SupabaseAdapter(base.rpc);
    await site.signIn("Sacha", "");
    expect(await site.listMasterlessTables()).toEqual([
      { id: "t1", name: "Orpheline", members: ["Ondine", "Pierre"] }, { id: "t2", name: "Vide", members: [] },
    ]);
    expect(base.last()).toEqual({ name: "list_masterless_tables", parameters: { p_token: "token-1" } });
    base.handlers.list_masterless_tables = () => null;
    expect(await site.listMasterlessTables()).toEqual([]);

    expect(await site.takeOverTable("t1")).toEqual(row);
    expect(base.last()).toEqual({ name: "take_over_table", parameters: { p_token: "token-1", p_table: "t1" } });
  });

  it("stays signed in when the server cannot be reached, and answers that nobody is signed in once the session is over", async () => {
    const base = database({ sign_in: opened, current_account: refuse(UNREACHABLE, "Le serveur ne répond pas.") });
    const site = new SupabaseAdapter(base.rpc);
    const told = vi.fn();
    site.subscribeSession(told);
    await site.signIn("Sacha", "");

    // Nothing says that the session is over: the device keeps it.
    await expect(site.currentUser()).rejects.toMatchObject({ code: UNREACHABLE });
    expect(localStorage.getItem(SESSION_TOKEN_KEY)).toBe("token-1");
    base.handlers.current_account = () => null;
    expect(await site.currentUser()).toBeNull();
    expect(localStorage.getItem(SESSION_TOKEN_KEY)).toBeNull();
    // The page asked: the answer is enough.
    expect(told).not.toHaveBeenCalled();
  });

  it("keeps the session until the page is closed when the browser refuses to store anything", async () => {
    const refused = () => {
      throw new Error("refused");
    };
    const base = database({ sign_in: opened, list_tables: noTables });
    const site = new SupabaseAdapter(base.rpc, { storage: { getItem: refused, setItem: refused, removeItem: refused } });
    await site.signIn("Sacha", "");
    await site.listTables();
    expect(base.last().parameters).toEqual({ p_token: "token-1" });
  });

  it("tells the screens to read again every ten seconds while the tab is shown, and at once when it is shown again", async () => {
    vi.useFakeTimers();
    let visibility = "visible";
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibility });
    const show = (state: "visible" | "hidden") => {
      visibility = state;
      document.dispatchEvent(new Event("visibilitychange"));
    };
    const base = database({ sign_in: opened });
    const site = new SupabaseAdapter(base.rpc);
    await site.signIn("Sacha", "");
    const read = vi.fn();
    const stop = site.subscribe(read);

    expect(REFRESH_PERIOD).toBe(10_000);
    vi.advanceTimersByTime(9_999);
    expect(read).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(read).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(20_000);
    expect(read).toHaveBeenCalledTimes(3);

    // Hidden: nothing is read, however long it lasts.
    show("hidden");
    vi.advanceTimersByTime(600_000);
    expect(read).toHaveBeenCalledTimes(3);
    // Shown again: at once, then every ten seconds from then on.
    show("visible");
    expect(read).toHaveBeenCalledTimes(4);
    vi.advanceTimersByTime(9_999);
    expect(read).toHaveBeenCalledTimes(4);
    vi.advanceTimersByTime(1);
    expect(read).toHaveBeenCalledTimes(5);
    // The network is back: at once too.
    window.dispatchEvent(new Event("online"));
    expect(read).toHaveBeenCalledTimes(6);

    // Nobody listens any more: nothing is left running.
    stop();
    vi.advanceTimersByTime(600_000);
    show("hidden");
    show("visible");
    window.dispatchEvent(new Event("online"));
    expect(read).toHaveBeenCalledTimes(6);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("reads again at the pace it is given, the proposals as the tables, and nothing once signed out", async () => {
    vi.useFakeTimers();
    const base = database({ sign_in: opened, sign_out: () => null });
    // A fight or a game shared by several players will ask for three seconds.
    const site = new SupabaseAdapter(base.rpc, { period: 3_000 });
    await site.signIn("Sacha", "");
    const tables = vi.fn();
    const proposals = vi.fn();
    site.subscribe(tables);
    const stop = site.subscribeSuggestions(proposals);
    vi.advanceTimersByTime(6_000);
    expect(tables).toHaveBeenCalledTimes(2);
    expect(proposals).toHaveBeenCalledTimes(2);
    stop();
    vi.advanceTimersByTime(3_000);
    expect(tables).toHaveBeenCalledTimes(3);
    expect(proposals).toHaveBeenCalledTimes(2);

    await site.signOut();
    vi.advanceTimersByTime(60_000);
    window.dispatchEvent(new Event("online"));
    expect(tables).toHaveBeenCalledTimes(3);
  });

  it("keeps the account of each tab, whatever another tab of the browser does", async () => {
    const tokens = ["token-1", "token-2"];
    const base = database({ sign_in: () => ({ token: tokens.shift(), ...account() }), sign_out: () => null, list_tables: noTables });
    const browser = memory();
    const channel = tabs();
    const first = new SupabaseAdapter(base.rpc, { storage: browser, tabStorage: memory(), channel: channel() });
    const told = vi.fn();
    const stop = first.subscribeSession(told);
    await first.signIn("Sacha", "");

    // A new tab starts from the account of the tab used last.
    const secondTab = memory();
    const second = new SupabaseAdapter(base.rpc, { storage: browser, tabStorage: secondTab, channel: channel() });
    await second.listTables();
    expect(base.last()).toEqual({ name: "list_tables", parameters: { p_token: "token-1" } });

    // It signs out, then in with another account: the first tab keeps its own, and is told nothing. The session
    // stays open in the database, since the first tab still uses it.
    await second.signOut();
    expect(base.names()).not.toContain("sign_out");
    await second.signIn("Ondine", "");
    expect(browser.getItem(SESSION_TOKEN_KEY)).toBe("token-2");
    window.dispatchEvent(new StorageEvent("storage", { key: SESSION_TOKEN_KEY }));
    expect(told).not.toHaveBeenCalled();
    await first.listTables();
    expect(base.last()).toEqual({ name: "list_tables", parameters: { p_token: "token-1" } });

    // Back on the first tab: a link opened from it in a new tab gets its account.
    window.dispatchEvent(new Event("focus"));
    expect(browser.getItem(SESSION_TOKEN_KEY)).toBe("token-1");

    // Loaded again (or duplicated with its storage), a tab keeps its account.
    expect(secondTab.getItem(TAB_TOKEN_KEY)).toBe("token-2");
    await new SupabaseAdapter(base.rpc, { storage: browser, tabStorage: secondTab, channel: null }).listTables();
    expect(base.last()).toEqual({ name: "list_tables", parameters: { p_token: "token-2" } });

    // Signing out forgets the account a new tab starts from only when it is the one of this tab.
    browser.setItem(SESSION_TOKEN_KEY, "token-2");
    await first.signOut();
    expect(browser.getItem(SESSION_TOKEN_KEY)).toBe("token-2");
    await second.signOut();
    expect(browser.getItem(SESSION_TOKEN_KEY)).toBeNull();
    stop();
  });

  it("closes a session in the database only with the last tab of the browser that uses it", async () => {
    const base = database({ sign_in: opened, sign_out: () => null, list_tables: noTables });
    const browser = memory();
    const channel = tabs();
    const first = new SupabaseAdapter(base.rpc, { storage: browser, tabStorage: memory(), channel: channel() });
    await first.signIn("Sacha", "");
    // A tab opened from it, and a copy of that one (with the storage of its tab).
    const opened2 = memory();
    const second = new SupabaseAdapter(base.rpc, { storage: browser, tabStorage: opened2, channel: channel() });
    const copy = memory();
    copy.setItem(TAB_TOKEN_KEY, opened2.getItem(TAB_TOKEN_KEY) as string);
    const third = new SupabaseAdapter(base.rpc, { storage: browser, tabStorage: copy, channel: channel() });

    await first.signOut();
    await second.signOut();
    expect(base.names()).toEqual(["sign_in"]);
    await third.listTables();
    expect(base.last()).toEqual({ name: "list_tables", parameters: { p_token: "token-1" } });
    // The last one closes it.
    await third.signOut();
    expect(base.last()).toEqual({ name: "sign_out", parameters: { p_token: "token-1" } });
  });

  it("leaves a tab signed out when it is loaded again, even though another tab is signed in", async () => {
    const base = database({ sign_in: opened, sign_out: () => null, current_account: () => account() });
    const browser = memory();
    const tab = memory();
    const site = new SupabaseAdapter(base.rpc, { storage: browser, tabStorage: tab });
    await site.signIn("Sacha", "");
    await site.signOut();
    browser.setItem(SESSION_TOKEN_KEY, "token-9");
    expect(await new SupabaseAdapter(base.rpc, { storage: browser, tabStorage: tab }).currentUser()).toBeNull();
    // A new tab still starts from it.
    expect(await new SupabaseAdapter(base.rpc, { storage: browser, tabStorage: memory() }).currentUser())
      .toMatchObject({ pseudonyme: "Sacha" });
    expect(base.last()).toEqual({ name: "current_account", parameters: { p_token: "token-9" } });
  });

  it("takes the settings of the account, and keeps a copy for when the server cannot be reached", async () => {
    const saved: unknown[] = [];
    const base = database({
      sign_in: opened,
      load_user_settings: () => ({ theme: "dark", wanted: ["U1"] }),
      save_user_settings: (parameters) => {
        saved.push(parameters.p_data);
        return null;
      },
    });
    const site = new SupabaseAdapter(base.rpc);
    const user = await site.signIn("Sacha", "");
    expect(await site.loadUserSettings(user.id)).toEqual({ theme: "dark", wanted: ["U1"] });
    expect(readLocalUserSettings(user.id)).toEqual({ theme: "dark", wanted: ["U1"] });
    await site.saveUserSettings(user.id, { theme: "light", wanted: ["U1"] });
    expect(saved).toEqual([{ theme: "light", wanted: ["U1"] }]);

    // Unreachable: the copy is shown…
    base.handlers.load_user_settings = refuse(UNREACHABLE);
    expect(await site.loadUserSettings(user.id)).toEqual({ theme: "light", wanted: ["U1"] });
    // … but nothing is written into the account from it: it may be older than what another device saved.
    await expect(site.saveUserSettings(user.id, { theme: "dark" })).rejects.toThrow("n'ont pas pu être lus");
    expect(saved).toHaveLength(1);
    expect(readLocalUserSettings(user.id)).toEqual({ theme: "dark" });

    // Read again from the account: written again.
    base.handlers.load_user_settings = () => ({ theme: "light", wanted: ["U1"] });
    expect(await site.loadUserSettings(user.id)).toEqual({ theme: "light", wanted: ["U1"] });
    await site.saveUserSettings(user.id, { theme: "dark", wanted: ["U1"] });
    expect(saved).toEqual([{ theme: "light", wanted: ["U1"] }, { theme: "dark", wanted: ["U1"] }]);
  });

  it("fails when the settings can be read nowhere", async () => {
    const base = database({ sign_in: opened, load_user_settings: refuse(UNREACHABLE, "Le serveur ne répond pas.") });
    const site = new SupabaseAdapter(base.rpc);
    const user = await site.signIn("Sacha", "");
    await expect(site.loadUserSettings(user.id)).rejects.toMatchObject({ code: UNREACHABLE });
  });

  it("gives a new account the settings that this browser kept for the local account of the same pseudonym", async () => {
    const local = await new LocalAdapter().signUp("sacha", "");
    writeLocalUserSettings(local.id, { theme: "dark", wanted: ["U7"] });
    const saved: unknown[] = [];
    const base = database({
      sign_up: opened,
      load_user_settings: () => null,
      save_user_settings: (parameters) => {
        saved.push(parameters.p_data);
        return null;
      },
    });
    const site = new SupabaseAdapter(base.rpc);
    const user = await site.signUp("Sacha", "");
    expect(user.id).not.toBe(local.id);

    expect(await site.loadUserSettings(user.id)).toEqual({ theme: "dark", wanted: ["U7"] });
    expect(saved).toEqual([{ theme: "dark", wanted: ["U7"] }]);
    expect(readLocalUserSettings(user.id)).toEqual({ theme: "dark", wanted: ["U7"] });
  });

  it("gives the settings of the only local account once to an account of another pseudonym, never to an account that has settings", async () => {
    const local = await new LocalAdapter().signUp("Ancien", "");
    writeLocalUserSettings(local.id, { color: "#336699" });
    let kept: unknown = { theme: "light" };
    const base = database({
      sign_in: (parameters) => {
        const pseudonyme = String(parameters.p_pseudonyme);
        return { token: `token-${pseudonyme}`, ...account(`id-${pseudonyme}`, pseudonyme) };
      },
      sign_out: () => null,
      load_user_settings: () => kept,
      save_user_settings: (parameters) => {
        kept = parameters.p_data;
        return null;
      },
    });
    const site = new SupabaseAdapter(base.rpc);

    // The account already has settings: they are the ones.
    let user = await site.signIn("Sacha", "");
    expect(await site.loadUserSettings(user.id)).toEqual({ theme: "light" });
    expect(base.names()).not.toContain("save_user_settings");
    // An account without settings takes those of the browser…
    kept = null;
    expect(await site.loadUserSettings(user.id)).toEqual({ color: "#336699" });
    expect(kept).toEqual({ color: "#336699" });
    // … which are given once: the next new account starts without any.
    await site.signOut();
    kept = null;
    user = await site.signIn("Ondine", "");
    expect(await site.loadUserSettings(user.id)).toBeNull();
    expect(kept).toBeNull();
  });

  it("keeps a copy of the direction of the artworks for when the server cannot be reached", async () => {
    const base = database({ sign_in: opened, load_artwork_directions: () => ({ U1: true }), save_artwork_direction: () => null });
    const site = new SupabaseAdapter(base.rpc);
    await site.signIn("Sacha", "");
    expect(await site.loadArtworkDirections()).toEqual({ U1: true });
    base.handlers.load_artwork_directions = refuse(UNREACHABLE);
    expect(await site.loadArtworkDirections()).toEqual({ U1: true });

    await site.saveArtworkDirection("U2", false);
    expect(readLocalArtworkDirections()).toEqual({ U1: true, U2: false });
    expect(base.last()).toEqual({ name: "save_artwork_direction", parameters: { p_token: "token-1", p_pokemon: "U2", p_faces_right: false } });
    // The database has no direction yet: an empty list, not a failure.
    base.handlers.load_artwork_directions = () => null;
    expect(await site.loadArtworkDirections()).toEqual({});
  });

  it("acts for the account of the session, whatever identifier the page gives", async () => {
    const table = { id: "t1", name: "Nom", inviteCode: "ABCD1234", ownerId: "u1", updatedAt: "2026-12-25T10:00:00Z", capstickObtained: false };
    const base = database({ sign_in: opened, create_table: () => table, join_table: () => ({ ...table, phobias: ["araignees"] }) });
    const site = new SupabaseAdapter(base.rpc);
    await site.signIn("Sacha", "");

    expect(await site.createTable("someone-else", "  Nom ")).toEqual(table);
    expect(base.last()).toEqual({ name: "create_table", parameters: { p_token: "token-1", p_name: "Nom" } });
    expect(await site.joinTable("someone-else", "abcd1234")).toEqual({ ...table, phobias: ["araignees"] });
    expect(base.last()).toEqual({ name: "join_table", parameters: { p_token: "token-1", p_invite_code: "abcd1234" } });
    // What the site can refuse by itself is not sent.
    await expect(site.createTable("u1", "   ")).rejects.toThrow("Le nom de la table est requis.");
    expect(base.names()).toEqual(["sign_in", "create_table", "join_table"]);
  });

  it("looks a pseudonym up and signals a forgotten password without a session", async () => {
    const base = database({ find_pseudonymes: () => null, request_password_reset: () => null });
    const site = new SupabaseAdapter(base.rpc);
    expect(await site.findPseudonymes("sa")).toEqual({ exact: null, suggestions: [] });
    base.handlers.find_pseudonymes = () => ({ exact: "Sacha", suggestions: ["Sachiko"] });
    expect(await site.findPseudonymes("sacha")).toEqual({ exact: "Sacha", suggestions: ["Sachiko"] });
    await site.requestPasswordReset("Sacha");
    expect(base.calls).toEqual([
      { name: "find_pseudonymes", parameters: { p_query: "sa" } },
      { name: "find_pseudonymes", parameters: { p_query: "sacha" } },
      { name: "request_password_reset", parameters: { p_pseudonyme: "Sacha" } },
    ]);
  });

  it("reads the shops of a base still at the migration 0021 or 0022: nobody in a fight, no level, one value for what was made", async () => {
    const visit = { id: "v1", open: true, ptdr: 2000, masterOnline: true, bag: [], operations: [] };
    const base = database({
      sign_in: opened,
      enter_shop: () => ({ ...visit, goods: [{ item: "Motisma", price: null, pokemonId: "U479" }] }),
      read_shop: () => ({ ...visit, prices: {}, bag: [{ item: "Potion", quantity: 3, crafted: 2, unique: false, price: 200, bonus: false, craftedPrice: 100 }] }),
      table_shopping: () => ({ masterOnline: true, operations: [] }),
    });
    const site = new SupabaseAdapter(base.rpc);
    await site.signIn("Sacha", "");
    expect(await site.enterShop("t1", "c1", "V4", "Boutique")).toEqual({ ...visit, fighting: false, goods: [{ item: "Motisma", price: null, pokemonId: "U479", level: null, shiny: false }] });
    expect(await site.readShop("v1")).toEqual({
      ...visit, fighting: false, bag: [{ item: "Potion", quantity: 3, crafted: 2, craftedValues: { 100: 2 }, unique: false, price: 200, bonus: false }],
    });
    expect(await site.tableShopping("t1")).toEqual({ masterOnline: true, operations: [], fighting: [] });
  });

  it("gives the proposals as the screens read them", async () => {
    const row = { id: "s1", text: "Une idée", createdAt: "2026-12-25T10:00:00Z", status: "pending", answer: null, answeredAt: null };
    const base = database({
      sign_in: opened,
      list_suggestions: () => [{ ...row, comments: [{ id: "c1", text: "Oui", createdAt: "2026-12-25T11:00:00Z" }], up: 2, down: 1, mine: "up" }],
      add_suggestion: () => ({ ...row, comments: [], up: 0, down: 0, mine: null }),
    });
    const site = new SupabaseAdapter(base.rpc);
    await site.signIn("Sacha", "");
    expect(await site.listSuggestions()).toEqual([
      { ...row, comments: [{ id: "c1", text: "Oui", createdAt: "2026-12-25T11:00:00Z" }], reactions: { up: 2, down: 1, mine: "up" } },
    ]);
    expect(await site.addSuggestion("  Une idée ")).toEqual({ ...row, comments: [], reactions: { up: 0, down: 0, mine: null } });
    expect(base.last()).toEqual({ name: "add_suggestion", parameters: { p_token: "token-1", p_text: "Une idée" } });
    base.handlers.list_suggestions = () => null;
    expect(await site.listSuggestions()).toEqual([]);
  });
});
