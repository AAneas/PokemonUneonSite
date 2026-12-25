import type {
  AppUser, MasterlessTable, PasswordResetRequest, PseudonymeLookup, Suggestion, SuggestionReaction, SuggestionStatus, Table, TableMembership,
  UserSettings,
} from "../types";
import { cleanAnswer, cleanComment, cleanSuggestion, cleanTableName, type GameAdapter } from "./gameAdapter";
import {
  localSettingsFor, readLocalArtworkDirections, readLocalUserSettings, removeLocalUserSettings, writeLocalArtworkDirections,
  writeLocalUserSettings,
} from "./localAdapter";
import { RpcError, SESSION_REQUIRED, TEMPORARY_PASSWORD, type Rpc } from "./rpc";

/**
 * Where this browser keeps the token of the session. With it the user stays signed in on this device until they
 * sign out: the database keeps the session a year, and each visit renews it (migration 0006).
 */
export const SESSION_TOKEN_KEY = "pokemon-uneon:session-token";
/**
 * How often the tables and the proposals are read again while the tab is shown: the database sends no news by
 * itself (DOCUMENT_CODAGE.md, annexe I.7). A fight or a game shared by several players will ask for 3 seconds.
 */
export const REFRESH_PERIOD = 10_000;

/** What the functions of the database return (supabase/migrations/0005 and 0006). */
type ProfileRow = { id: string; pseudonyme: string; displayName: string };
type AccountRow = { user: ProfileRow; mustChangePassword: boolean; passwordResetRequestedAt: string | null };
type TableRow = {
  id: string; name: string; inviteCode: string; ownerId: string | null; updatedAt: string; capstickObtained: boolean; phobias?: string[];
};
type SuggestionRow = Omit<Suggestion, "reactions"> & { up: number; down: number; mine: SuggestionReaction | null };

function toUser(row: AccountRow): AppUser {
  return {
    id: row.user.id,
    pseudonyme: row.user.pseudonyme,
    displayName: row.user.displayName,
    mustChangePassword: row.mustChangePassword === true,
    passwordResetRequestedAt: row.passwordResetRequestedAt ?? null,
  };
}

function toTable(row: TableRow): Table {
  return {
    id: row.id,
    name: row.name,
    inviteCode: row.inviteCode,
    ownerId: row.ownerId,
    updatedAt: row.updatedAt,
    capstickObtained: row.capstickObtained === true,
    // Only a game master of the table receives its phobias.
    ...(row.phobias ? { phobias: row.phobias } : {}),
  };
}

function toSuggestion({ up, down, mine, ...suggestion }: SuggestionRow): Suggestion {
  return { ...suggestion, comments: suggestion.comments ?? [], reactions: { up: Number(up), down: Number(down), mine: mine ?? null } };
}

/** Where the token is kept: the storage of the browser, or another one for the tests (one for each « browser »). */
export type TokenStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function browserStorage(): TokenStorage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    // Storage refused by the browser: the session lasts until the page is closed.
    return null;
  }
}

/** A hidden tab reads nothing: it reads again as soon as it is shown. */
function isShown(): boolean {
  return typeof document === "undefined" || document.visibilityState !== "hidden";
}

/**
 * The accounts, tables, settings and proposals kept in the database of Supabase. The site reads no table: it
 * calls functions that receive the token of the session and check what its account may do. Nothing here decides
 * who may do what; the checks made before a call only spare a request.
 */
export class SupabaseAdapter implements GameAdapter {
  private readonly period: number;
  private readonly storage: TokenStorage | null;
  private token: string | null;
  /** The account of the session, as last read. */
  private user: AppUser | null = null;
  private readonly sessionListeners = new Set<() => void>();
  private readonly changeListeners = new Set<() => void>();
  private timer: ReturnType<typeof setInterval> | undefined;
  private listening = false;
  /**
   * False when the settings of the account could not be read. They are then not written either: what this
   * browser kept may be older than what another device saved, and would replace it.
   */
  private settingsRead = true;

  constructor(private readonly rpc: Rpc, options: { period?: number; storage?: TokenStorage } = {}) {
    this.period = options.period ?? REFRESH_PERIOD;
    this.storage = options.storage ?? browserStorage();
    this.token = this.readToken();
  }

  private readToken(): string | null {
    try {
      return this.storage?.getItem(SESSION_TOKEN_KEY) ?? null;
    } catch {
      return null;
    }
  }

  private writeToken(token: string | null): void {
    try {
      if (token) this.storage?.setItem(SESSION_TOKEN_KEY, token);
      else this.storage?.removeItem(SESSION_TOKEN_KEY);
    } catch {
      // Private browsing: the session lasts until the page is closed.
    }
  }

  // ---------------------------------------------------------------------------------------------------------
  // Session

  /** Calls a function that needs the session, and learns from its refusal that the session is over. */
  private async call(name: string, parameters: Record<string, unknown> = {}): Promise<unknown> {
    const token = this.token;
    if (!token) throw new RpcError("Connexion requise.", SESSION_REQUIRED);
    try {
      return await this.rpc(name, { p_token: token, ...parameters });
    } catch (error) {
      if (error instanceof RpcError && this.token === token) {
        // Expired, closed from another device, or closed by a temporary password: back to the sign-in page.
        if (error.code === SESSION_REQUIRED) this.forget(true);
        // A temporary password is to be changed first: the page reads the account again and asks for it.
        if (error.code === TEMPORARY_PASSWORD) this.tellSession();
      }
      throw error;
    }
  }

  private open(result: AccountRow & { token: string }): AppUser {
    this.token = result.token;
    this.user = toUser(result);
    this.settingsRead = true;
    this.writeToken(result.token);
    return this.user;
  }

  /** Forgets the session in this browser; `tell` when the page did not ask for it. */
  private forget(tell: boolean): void {
    this.token = null;
    this.user = null;
    this.settingsRead = true;
    this.writeToken(null);
    if (tell) this.tellSession();
  }

  private tellSession(): void {
    this.sessionListeners.forEach((listener) => listener());
  }

  async signIn(pseudonyme: string, password: string): Promise<AppUser> {
    return this.open((await this.rpc("sign_in", { p_pseudonyme: pseudonyme, p_password: password })) as AccountRow & { token: string });
  }

  async signUp(pseudonyme: string, password: string): Promise<AppUser> {
    return this.open((await this.rpc("sign_up", { p_pseudonyme: pseudonyme, p_password: password })) as AccountRow & { token: string });
  }

  async signOut(): Promise<void> {
    const token = this.token;
    this.forget(false);
    // Without a network the session stays open in the database, but this browser no longer has its token.
    if (token) await this.rpc("sign_out", { p_token: token }).catch(() => undefined);
  }

  async currentUser(): Promise<AppUser | null> {
    const token = this.token;
    if (!token) return null;
    const account = (await this.rpc("current_account", { p_token: token })) as AccountRow | null;
    if (!account) {
      // The session is over: whoever asked receives null, and decides what to show.
      if (this.token === token) this.forget(false);
      return null;
    }
    if (this.token === token) this.user = toUser(account);
    return toUser(account);
  }

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    await this.call("change_password", { p_current: currentPassword, p_new: newPassword });
    if (this.user) this.user = { ...this.user, mustChangePassword: false, passwordResetRequestedAt: null };
  }

  async changePseudonyme(pseudonyme: string): Promise<AppUser> {
    const profile = (await this.call("change_pseudonyme", { p_pseudonyme: pseudonyme })) as ProfileRow;
    this.user = { ...this.user, id: profile.id, pseudonyme: profile.pseudonyme, displayName: profile.displayName };
    return this.user;
  }

  async deleteAccount(): Promise<void> {
    const userId = this.user?.id;
    await this.call("delete_account");
    // Nothing of the account is left in the database: nothing in this browser either.
    if (userId) removeLocalUserSettings(userId);
    this.forget(false);
  }

  async findPseudonymes(query: string): Promise<PseudonymeLookup> {
    const found = (await this.rpc("find_pseudonymes", { p_query: query })) as Partial<PseudonymeLookup> | null;
    return { exact: found?.exact ?? null, suggestions: found?.suggestions ?? [] };
  }

  async requestPasswordReset(pseudonyme: string): Promise<void> {
    await this.rpc("request_password_reset", { p_pseudonyme: pseudonyme });
  }

  async cancelPasswordReset(): Promise<void> {
    await this.call("cancel_password_reset");
    if (this.user) this.user = { ...this.user, passwordResetRequestedAt: null };
  }

  async listPasswordResetRequests(): Promise<PasswordResetRequest[]> {
    return ((await this.call("list_password_reset_requests")) as PasswordResetRequest[] | null) ?? [];
  }

  async setTemporaryPassword(userId: string, password: string): Promise<void> {
    await this.call("set_temporary_password", { p_user: userId, p_password: password });
  }

  subscribeSession(callback: () => void): () => void {
    this.sessionListeners.add(callback);
    this.listen();
    return () => {
      this.sessionListeners.delete(callback);
      this.listen();
    };
  }

  // ---------------------------------------------------------------------------------------------------------
  // Tables

  async listTables(): Promise<{ tables: Table[]; memberships: TableMembership[] }> {
    const result = (await this.call("list_tables")) as { tables: TableRow[]; memberships: TableMembership[] };
    return {
      tables: result.tables.map(toTable),
      memberships: result.memberships.map(({ tableId, userId, role, displayName }) => ({ tableId, userId, role, displayName })),
    };
  }

  // The account is the one of the session: the identifier given by the page is not sent.
  async createTable(_ownerId: string, name: string): Promise<Table> {
    return toTable((await this.call("create_table", { p_name: cleanTableName(name) })) as TableRow);
  }

  async joinTable(_userId: string, inviteCode: string): Promise<Table> {
    return toTable((await this.call("join_table", { p_invite_code: inviteCode })) as TableRow);
  }

  async setCapstickObtained(tableId: string, obtained: boolean): Promise<void> {
    await this.call("set_capstick_obtained", { p_table: tableId, p_obtained: obtained });
  }

  async promoteToMaster(tableId: string, userId: string): Promise<void> {
    await this.call("promote_to_master", { p_table: tableId, p_user: userId });
  }

  async demoteToPlayer(tableId: string, userId: string): Promise<void> {
    await this.call("demote_to_player", { p_table: tableId, p_user: userId });
  }

  async removeMember(tableId: string, userId: string): Promise<void> {
    await this.call("remove_member", { p_table: tableId, p_user: userId });
  }

  async renameMember(tableId: string, userId: string, pseudonyme: string): Promise<void> {
    await this.call("rename_member", { p_table: tableId, p_user: userId, p_pseudonyme: pseudonyme });
  }

  async leaveTable(tableId: string): Promise<void> {
    await this.call("leave_table", { p_table: tableId });
  }

  async listMasterlessTables(): Promise<MasterlessTable[]> {
    const rows = ((await this.call("list_masterless_tables")) as MasterlessTable[] | null) ?? [];
    return rows.map(({ id, name, members }) => ({ id, name, members: members ?? [] }));
  }

  async takeOverTable(tableId: string): Promise<Table> {
    return toTable((await this.call("take_over_table", { p_table: tableId })) as TableRow);
  }

  async renameTable(tableId: string, name: string): Promise<void> {
    await this.call("rename_table", { p_table: tableId, p_name: cleanTableName(name) });
  }

  async deleteTable(tableId: string): Promise<void> {
    await this.call("delete_table", { p_table: tableId });
  }

  async regenerateInviteCode(tableId: string): Promise<string> {
    return (await this.call("regenerate_invite_code", { p_table: tableId })) as string;
  }

  // ---------------------------------------------------------------------------------------------------------
  // Settings and direction of the artworks

  /**
   * The settings follow the account. This browser keeps a copy, shown when the database cannot be reached. An
   * account that has none yet (its first sign-in) takes those that this browser kept while the site saved in the
   * browser only (decision of 25/12/2026).
   */
  async loadUserSettings(userId: string): Promise<UserSettings | null> {
    let saved: UserSettings | null;
    try {
      saved = (await this.call("load_user_settings")) as UserSettings | null;
    } catch (error) {
      this.settingsRead = false;
      const kept = readLocalUserSettings(userId);
      if (kept) return kept;
      throw error;
    }
    this.settingsRead = true;
    if (saved) {
      writeLocalUserSettings(userId, saved);
      return saved;
    }
    const local = this.user ? localSettingsFor(this.user.pseudonyme) : null;
    if (!local) return null;
    await this.call("save_user_settings", { p_data: local.settings });
    local.mark();
    writeLocalUserSettings(userId, local.settings);
    return local.settings;
  }

  async saveUserSettings(userId: string, settings: UserSettings): Promise<void> {
    writeLocalUserSettings(userId, settings);
    if (!this.settingsRead) {
      throw new Error("Les réglages du compte n'ont pas pu être lus : ils ne seront enregistrés qu'après un nouveau chargement de la page.");
    }
    await this.call("save_user_settings", { p_data: settings });
  }

  /** The direction of the artworks is the same for everyone. This browser keeps a copy, used when the database cannot be reached. */
  async loadArtworkDirections(): Promise<Record<string, boolean>> {
    try {
      const directions = ((await this.call("load_artwork_directions")) as Record<string, boolean> | null) ?? {};
      writeLocalArtworkDirections(directions);
      return directions;
    } catch {
      return readLocalArtworkDirections();
    }
  }

  async saveArtworkDirection(pokemonId: string, facesRight: boolean): Promise<void> {
    writeLocalArtworkDirections({ ...readLocalArtworkDirections(), [pokemonId]: facesRight });
    await this.call("save_artwork_direction", { p_pokemon: pokemonId, p_faces_right: facesRight });
  }

  // ---------------------------------------------------------------------------------------------------------
  // « Boîte à propositions » (anonymous: the database keeps neither who writes nor who answers)

  async listSuggestions(): Promise<Suggestion[]> {
    return (((await this.call("list_suggestions")) as SuggestionRow[] | null) ?? []).map(toSuggestion);
  }

  async addSuggestion(text: string): Promise<Suggestion> {
    return toSuggestion((await this.call("add_suggestion", { p_text: cleanSuggestion(text) })) as SuggestionRow);
  }

  async answerSuggestion(id: string, status: Exclude<SuggestionStatus, "pending">, answer: string): Promise<void> {
    await this.call("answer_suggestion", { p_id: id, p_status: status, p_answer: cleanAnswer(answer) });
  }

  async addSuggestionComment(id: string, text: string): Promise<void> {
    await this.call("add_suggestion_comment", { p_id: id, p_text: cleanComment(text) });
  }

  async reactToSuggestion(id: string, reaction: SuggestionReaction | null): Promise<void> {
    await this.call("react_to_suggestion", { p_id: id, p_reaction: reaction });
  }

  async deleteSuggestion(id: string): Promise<void> {
    await this.call("delete_suggestion", { p_id: id });
  }

  // ---------------------------------------------------------------------------------------------------------
  // Reading again: every ten seconds while the tab is shown, never while it is hidden, and at once when it is
  // shown again or the network comes back. After its own action, each screen reads again by itself.

  subscribe(callback: () => void): () => void {
    this.changeListeners.add(callback);
    this.listen();
    return () => {
      this.changeListeners.delete(callback);
      this.listen();
    };
  }

  subscribeSuggestions(callback: () => void): () => void {
    return this.subscribe(callback);
  }

  private readonly readAgain = (): void => {
    if (this.token && isShown()) this.changeListeners.forEach((listener) => listener());
  };

  private readonly onVisibility = (): void => {
    this.schedule();
    this.readAgain();
  };

  /** Another tab of this browser signed in or out: this one follows, as they share the token. */
  private readonly onStorage = (event: StorageEvent): void => {
    if (event.key !== SESSION_TOKEN_KEY && event.key !== null) return;
    const token = this.readToken();
    if (token === this.token) return;
    this.token = token;
    this.user = null;
    this.settingsRead = true;
    this.tellSession();
  };

  private schedule(): void {
    const wanted = this.changeListeners.size > 0 && isShown();
    if (wanted && this.timer === undefined) this.timer = setInterval(this.readAgain, this.period);
    if (!wanted && this.timer !== undefined) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  /** Listens to the page only while someone listens to the adapter. */
  private listen(): void {
    const wanted = this.changeListeners.size + this.sessionListeners.size > 0;
    if (typeof window !== "undefined" && wanted !== this.listening) {
      this.listening = wanted;
      const change = wanted ? "addEventListener" : "removeEventListener";
      window[change]("storage", this.onStorage as EventListener);
      window[change]("online", this.readAgain);
      document[change]("visibilitychange", this.onVisibility);
    }
    this.schedule();
  }
}
