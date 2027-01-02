import type {
  AppUser, BagItem, BattleDraft, BattleSave, CampMeal, CapstickAction, Character, CharacterChanges, CharacterSheet, ChosenEncounter, ClockOffer, Encounter, EncounterAction, EncounterChanges, EncounterPlace, GroundTaken, IllustrationFile, IllustrationList, ItemChoice,
  LoadedBattle, MapMove, MapSpot, MapWeather, MasterlessTable, OwnedPokemon, PasswordResetRequest, PokedexMark, PokemonChanges, PseudonymeLookup, PtdrLine, RestorePoint, RestorePointView, SavedZoneMap, Scenario, SceneNote, SceneNoteDraft, SharedBattle, ShopBagItem, ShopGood, ShopOperation, ShopVisit,
  SpeciesChanges, Suggestion, TableShopping,
  SuggestionCategory, SuggestionExtras, SuggestionImage, SuggestionReaction, SuggestionStatus, Table, TableCharacter, TableEvent, TableExport, TableItem, TableMap, TableMembership, ThrowResult, ThrowsResolved, UserSettings,
} from "../types";
import { cleanAnswer, cleanComment, cleanSuggestion, cleanTableName, type GameAdapter } from "./gameAdapter";
import {
  localSettingsFor, readLocalArtworkDirections, readLocalUserSettings, removeLocalUserSettings, writeLocalArtworkDirections,
  writeLocalUserSettings,
} from "./localAdapter";
import { isMissingFunction, RpcError, SESSION_REQUIRED, TEMPORARY_PASSWORD, type Rpc } from "./rpc";
import { cleanAttachments, cleanCategory } from "../suggestions/attachments";
import type { PlayerChoice } from "../domain/combat/sharedBattle";
import { MAP_MISSING, MENU_MISSING, VISIBLE_MISSING } from "../domain/map/mapRules";
import type { ZoneMap } from "../domain/map/zoneMap";
import type { Trader } from "../domain/rules/barter";
import type { TradeKind, TradeLine } from "../domain/rules/shop";
import { cleanSceneNote, cleanSceneNotes, NOTES_MISSING, sortSceneNotes, TELLING_MISSING } from "../domain/rules/sceneNotes";

const ONE_ENCOUNTER = "La base n'est pas encore à jour : une rencontre par personnage attend la migration 0030.";
/** A function the base did not have is asked for again after a while: its game master may have applied the migration since. */
const RETRY_MS = 60_000;

/**
 * Where this browser keeps the token of the session. With it the user stays signed in on this device until they
 * sign out: the database keeps the session a year, and each visit renews it (migration 0006).
 */
export const SESSION_TOKEN_KEY = "pokemon-uneon:session-token";
/**
 * Each tab keeps its own account (decision of the author, 26/12/2026): its token is kept in the storage of the tab,
 * which a duplicated tab copies. The one of the browser (SESSION_TOKEN_KEY) is only where a new tab starts from: the
 * account of the tab used last.
 */
export const TAB_TOKEN_KEY = "pokemon-uneon:tab-session-token";
/** Set in a tab whose user signed out: it stays signed out, even when loaded again, until they sign in. */
export const TAB_SIGNED_OUT_KEY = "pokemon-uneon:tab-signed-out";
/**
 * How often the tables and the proposals are read again while the tab is shown: the database sends no news by
 * itself (DOCUMENT_CODAGE.md, annexe I.7). A fight or a game shared by several players will ask for 3 seconds.
 */
export const REFRESH_PERIOD = 10_000;
/** The channel on which the tabs of the browser ask one another whether a session is still used. */
export const SESSION_CHANNEL = "pokemon-uneon:sessions";
/** How long a tab that signs out waits for another tab to say it still uses the session. */
export const SESSION_QUESTION_DELAY = 200;

/** What the functions of the database return (supabase/migrations/0005 and 0006). */
type ProfileRow = { id: string; pseudonyme: string; displayName: string };
type AccountRow = { user: ProfileRow; mustChangePassword: boolean; passwordResetRequestedAt: string | null };
type TableRow = {
  id: string; name: string; inviteCode: string; ownerId: string | null; updatedAt: string; capstickObtained: boolean; phobias?: string[];
  /** From migration 0007 on. */
  scenario?: Scenario;
  /** From migration 0010 on. */
  discoveries?: string[];
  /** From migration 0021 on. */
  zone?: string;
  /** From migration 0026 on. */
  clock?: number;
  dayStart?: number;
  clockOffer?: ClockOffer | null;
  /** From migration 0028 on. */
  visited?: string[];
  cameFrom?: string | null;
  weather?: MapWeather | null;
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
    ...(row.scenario ? { scenario: row.scenario } : {}),
    ...(row.discoveries ? { discoveries: row.discoveries } : {}),
    ...(row.zone ? { zone: row.zone } : {}),
    ...(typeof row.clock === "number" ? { clock: row.clock, dayStart: row.dayStart ?? 0, clockOffer: row.clockOffer ?? null } : {}),
    ...(row.visited ? { visited: row.visited, cameFrom: row.cameFrom ?? null, weather: row.weather ?? null } : {}),
  };
}

function toPokemon(row: OwnedPokemon): OwnedPokemon {
  return { ...row, nickname: row.nickname ?? "", moves: row.moves ?? [], region: row.region ?? "", sealed: row.sealed === true };
}

function toCharacter(row: Character): Character {
  return {
    ...row, capstick: row.capstick === true, levelUpLockedIn: row.levelUpLockedIn ?? [], tableIds: row.tableIds ?? [], activeIn: row.activeIn ?? [],
    pokemon: (row.pokemon ?? []).map(toPokemon), items: row.items ?? [],
  };
}

function toTableCharacter(row: TableCharacter): TableCharacter {
  return row.full
    ? { ...toCharacter(row), full: true, active: row.active === true }
    : { ...row, capstick: row.capstick === true, items: row.items ?? [], active: row.active === true };
}

/** What a base still at the migration 0021 or 0022 does not say, or says otherwise: one price for all that was made of an object. */
function toVisit({ prices: _prices, ...row }: ShopVisit & { prices?: unknown }): ShopVisit {
  return {
    ...row, fighting: row.fighting === true,
    bag: (row.bag as Array<ShopBagItem & { craftedPrice?: number | null }>).map(({ craftedPrice, ...line }) => (
      line.crafted && !line.craftedValues && craftedPrice ? { ...line, craftedValues: { [craftedPrice]: line.crafted } } : line)),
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

function tabStorageOfBrowser(): TokenStorage | null {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    return null;
  }
}

/** A storage that lasts as long as the page: the one of a tab, for a test that brings its own « browser ». */
function memoryStorage(): TokenStorage {
  const values = new Map<string, string>();
  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => { values.set(key, value); }, removeItem: (key) => { values.delete(key); } };
}

/** The messages between the tabs of one browser: `BroadcastChannel`, or another one for the tests. */
export type TabChannel = {
  postMessage(message: unknown): void;
  addEventListener(type: "message", listener: (event: MessageEvent) => void): void;
};

type SessionMessage = { kind: "who-uses"; token: string; question: string } | { kind: "in-use"; question: string };

function browserChannel(): TabChannel | null {
  try {
    if (typeof BroadcastChannel === "undefined") return null;
    const channel = new BroadcastChannel(SESSION_CHANNEL);
    // Outside a browser (the tests), the channel must not keep the process running.
    (channel as unknown as { unref?: () => void }).unref?.();
    return channel;
  } catch {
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
  private readonly tabStorage: TokenStorage | null;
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
  private readonly channel: TabChannel | null;
  /** The questions this tab asked the others, and what to do when one of them answers. */
  private readonly questions = new Map<string, () => void>();

  constructor(
    private readonly rpc: Rpc,
    options: { period?: number; storage?: TokenStorage; tabStorage?: TokenStorage; channel?: TabChannel | null } = {},
  ) {
    this.period = options.period ?? REFRESH_PERIOD;
    this.channel = options.channel !== undefined ? options.channel : options.storage ? null : browserChannel();
    this.channel?.addEventListener("message", this.onMessage);
    this.storage = options.storage ?? browserStorage();
    this.tabStorage = options.tabStorage ?? (options.storage ? memoryStorage() : tabStorageOfBrowser());
    // The account of this tab; for a new tab, the one of the tab used last, unless this tab was signed out.
    this.token = this.read(this.tabStorage, TAB_TOKEN_KEY)
      ?? (this.read(this.tabStorage, TAB_SIGNED_OUT_KEY) ? null : this.read(this.storage, SESSION_TOKEN_KEY));
    if (this.token) this.write(this.tabStorage, TAB_TOKEN_KEY, this.token);
  }

  private read(storage: TokenStorage | null, key: string): string | null {
    try {
      return storage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  }

  private write(storage: TokenStorage | null, key: string, value: string | null): void {
    try {
      if (value) storage?.setItem(key, value);
      else storage?.removeItem(key);
    } catch {
      // Private browsing: the session lasts until the page is closed.
    }
  }

  /** Keeps the token for this tab and, as the one a new tab starts from, for the browser. */
  private writeToken(token: string | null, signedOut = false): void {
    const shared = this.read(this.storage, SESSION_TOKEN_KEY);
    if (token) {
      this.write(this.tabStorage, TAB_TOKEN_KEY, token);
      this.write(this.tabStorage, TAB_SIGNED_OUT_KEY, null);
      this.write(this.storage, SESSION_TOKEN_KEY, token);
      return;
    }
    const own = this.read(this.tabStorage, TAB_TOKEN_KEY);
    this.write(this.tabStorage, TAB_TOKEN_KEY, null);
    if (signedOut) this.write(this.tabStorage, TAB_SIGNED_OUT_KEY, "1");
    // A new tab does not start from a session that is over; that of another tab stays.
    if (shared && shared === own) this.write(this.storage, SESSION_TOKEN_KEY, null);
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

  /** Forgets the session in this tab; `tell` when the page did not ask for it; `signedOut` when the user did. */
  private forget(tell: boolean, signedOut = false): void {
    this.token = null;
    this.user = null;
    this.settingsRead = true;
    this.writeToken(null, signedOut);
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
    this.forget(false, true);
    // A tab opened from this one, or a copy of it, keeps the session: it is closed with the last tab that uses it.
    if (!token || (await this.usedElsewhere(token))) return;
    // Without a network the session stays open in the database, but this browser no longer has its token.
    await this.rpc("sign_out", { p_token: token }).catch(() => undefined);
  }

  /** Asks the other tabs of the browser whether one of them still uses the session. */
  private usedElsewhere(token: string): Promise<boolean> {
    const channel = this.channel;
    if (!channel) return Promise.resolve(false);
    const question = `${Date.now()}-${Math.random()}`;
    return new Promise((resolve) => {
      const end = (used: boolean) => {
        if (!this.questions.delete(question)) return;
        clearTimeout(timer);
        resolve(used);
      };
      const timer = setTimeout(() => end(false), SESSION_QUESTION_DELAY);
      this.questions.set(question, () => end(true));
      try {
        channel.postMessage({ kind: "who-uses", token, question } satisfies SessionMessage);
      } catch {
        end(false);
      }
    });
  }

  private readonly onMessage = (event: MessageEvent): void => {
    const message = event.data as SessionMessage | null;
    if (message?.kind === "who-uses" && message.token === this.token) {
      this.channel?.postMessage({ kind: "in-use", question: message.question } satisfies SessionMessage);
    }
    if (message?.kind === "in-use") this.questions.get(message.question)?.();
  };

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

  async setTableScenario(tableId: string, scenario: Scenario): Promise<void> {
    await this.call("set_table_scenario", { p_table: tableId, p_scenario: scenario });
  }

  async setTableZone(tableId: string, zone: string): Promise<Table> {
    return toTable((await this.callShop("set_table_zone", { p_table: tableId, p_zone: zone })) as TableRow);
  }

  async setTableClock(tableId: string, clock: number | null): Promise<Table> {
    return this.callClock("set_table_clock", { p_table: tableId, p_clock: clock });
  }

  async setTableDayStart(tableId: string, hour: number): Promise<Table> {
    return this.callClock("set_table_day_start", { p_table: tableId, p_hour: hour });
  }

  private async callClock(name: string, params: Record<string, unknown>): Promise<Table> {
    try {
      return toTable((await this.call(name, params)) as TableRow);
    } catch (caught) {
      if (isMissingFunction(caught)) throw new Error("La base n'est pas encore à jour : l'heure de la table attend la migration 0026.");
      throw caught;
    }
  }

  // ---------------------------------------------------------------------------------------------------------
  // Characters (migration 0007)

  async listCharacters(): Promise<Character[]> {
    return (((await this.call("list_characters")) as Character[] | null) ?? []).map(toCharacter);
  }

  async createCharacter({ npc = false, tableId = null }: { npc?: boolean; tableId?: string | null }): Promise<Character> {
    return toCharacter((await this.call("create_character", { p_npc: npc, p_table: tableId })) as Character);
  }

  async saveCharacter(id: string, sheet: CharacterSheet): Promise<Character> {
    return toCharacter((await this.call("save_character", { p_id: id, p_sheet: sheet })) as Character);
  }

  async completeCharacter(id: string, movesByLevel: Record<number, string[]>): Promise<Character> {
    return toCharacter((await this.call("complete_character", { p_id: id, p_moves: movesByLevel })) as Character);
  }

  async refuseShiny(pokemonId: string): Promise<void> {
    await this.call("refuse_shiny", { p_pokemon: pokemonId });
  }

  async deleteCharacter(id: string): Promise<void> {
    await this.call("delete_character", { p_id: id });
  }

  async setCharacterTable(characterId: string, tableId: string, inTable: boolean): Promise<void> {
    await this.call("set_character_table", { p_character: characterId, p_table: tableId, p_in: inTable });
  }

  async setActiveCharacter(tableId: string, characterId: string | null): Promise<void> {
    await this.call("set_active_character", { p_table: tableId, p_character: characterId });
  }

  async listTableCharacters(tableId: string): Promise<TableCharacter[]> {
    return (((await this.call("list_table_characters", { p_table: tableId })) as TableCharacter[] | null) ?? []).map(toTableCharacter);
  }

  async exportTable(tableId: string): Promise<TableExport> {
    const exported = (await this.call("export_table", { p_table: tableId })) as { table: TableRow; characters: Character[] | null };
    return { table: toTable(exported.table), characters: (exported.characters ?? []).map(toCharacter) };
  }

  async listRestorePoints(tableId: string): Promise<RestorePoint[]> {
    return ((await this.call("list_restore_points", { p_table: tableId })) as RestorePoint[] | null) ?? [];
  }

  async viewRestorePoint(pointId: number): Promise<RestorePointView> {
    return (await this.call("view_restore_point", { p_point: pointId })) as RestorePointView;
  }

  async deleteRestorePoint(pointId: number): Promise<void> {
    await this.call("delete_restore_point", { p_point: pointId });
  }

  async restoreTable(pointId: number): Promise<Table> {
    return toTable((await this.call("restore_table", { p_point: pointId })) as TableRow);
  }

  async updateCharacter(tableId: string, id: string, changes: CharacterChanges): Promise<Character> {
    return toCharacter((await this.call("master_update_character", { p_table: tableId, p_id: id, p_changes: changes })) as Character);
  }

  async updatePokemon(tableId: string | null, pokemonId: string, changes: PokemonChanges): Promise<OwnedPokemon> {
    return toPokemon((await this.call("update_pokemon", { p_table: tableId, p_pokemon: pokemonId, p_changes: changes })) as OwnedPokemon);
  }

  async listTrainerTitles(): Promise<string[]> {
    return (await this.call("list_trainer_titles", {})) as string[];
  }

  async addTrainerTitle(name: string): Promise<string> {
    return (await this.call("add_trainer_title", { p_name: name })) as string;
  }

  async rollDice(tableId: string | null, characterId: string, sides: number, label: string, secret: boolean): Promise<TableEvent> {
    return (await this.call("roll_dice", { p_table: tableId, p_character: characterId, p_sides: sides, p_label: label, p_secret: secret })) as TableEvent;
  }

  async listTableEvents(after: number, tableId: string | null): Promise<TableEvent[]> {
    return ((await this.call("list_table_events", { p_after: after, p_table: tableId })) as TableEvent[] | null) ?? [];
  }

  async levelUpTeam(tableId: string | null, characterId: string, delta: 1 | -1, labels: Record<string, string>): Promise<Character> {
    return toCharacter((await this.call("level_up_team", { p_table: tableId, p_character: characterId, p_delta: delta, p_labels: labels })) as Character);
  }

  async reorderTeam(tableId: string | null, characterId: string, order: readonly string[]): Promise<Character> {
    try {
      return toCharacter((await this.call("reorder_team", { p_table: tableId, p_character: characterId, p_order: order })) as Character);
    } catch (caught) {
      if (isMissingFunction(caught)) throw new Error("La base n'est pas encore à jour (migration 0015) : l'ordre de l'équipe l'attend.");
      throw caught;
    }
  }

  async setPokemonLevel(tableId: string, pokemonId: string, level: number, label: string): Promise<OwnedPokemon> {
    return toPokemon((await this.call("set_pokemon_level", { p_table: tableId, p_pokemon: pokemonId, p_level: level, p_label: label })) as OwnedPokemon);
  }

  async levelUpPokemon(tableId: string | null, pokemonId: string, label: string): Promise<OwnedPokemon> {
    try {
      return toPokemon((await this.call("level_up_pokemon", { p_table: tableId, p_pokemon: pokemonId, p_label: label })) as OwnedPokemon);
    } catch (caught) {
      if (isMissingFunction(caught)) throw new Error("La base n'est pas encore à jour (migration 0015) : la montée d'un seul Pokémon par son joueur l'attend.");
      throw caught;
    }
  }

  async applySeason(): Promise<void> {
    try {
      await this.call("apply_season", {});
    } catch (caught) {
      // Before the migration 0015 the forms simply stay as they are.
      if (!isMissingFunction(caught)) throw caught;
    }
  }

  async undoLevelUp(eventId: number): Promise<Character> {
    return toCharacter((await this.call("undo_level_up", { p_event: eventId })) as Character);
  }

  async evolvePokemon(tableId: string | null, pokemonId: string, formId: string, from: string, to: string): Promise<OwnedPokemon> {
    return toPokemon((await this.call("evolve_pokemon", { p_table: tableId, p_pokemon: pokemonId, p_form_id: formId, p_from: from, p_to: to })) as OwnedPokemon);
  }

  async healTeam(tableId: string, characterId: string): Promise<Character> {
    return toCharacter((await this.call("heal_team", { p_table: tableId, p_character: characterId })) as Character);
  }

  async healTable(tableId: string): Promise<number> {
    return (await this.call("heal_table", { p_table: tableId })) as number;
  }

  async setPokemonHp(tableId: string, pokemonId: string, hp: number | null, label: string): Promise<OwnedPokemon> {
    return toPokemon((await this.call("set_pokemon_hp", { p_table: tableId, p_pokemon: pokemonId, p_hp: hp, p_label: label })) as OwnedPokemon);
  }

  async listIllustrations(): Promise<IllustrationList> {
    return (await this.call("list_illustrations", {})) as IllustrationList;
  }

  async uploadIllustration(data: string): Promise<string> {
    return (await this.call("upload_illustration", { p_data: data })) as string;
  }

  async loadIllustration(id: string): Promise<IllustrationFile> {
    return (await this.call("load_illustration", { p_id: id })) as IllustrationFile;
  }

  async shareIllustration(id: string): Promise<void> {
    await this.call("share_illustration", { p_id: id });
  }

  async reportIllustration(ref: string): Promise<void> {
    await this.call("report_illustration", { p_ref: ref });
  }

  async hideIllustration(ref: string, hidden: boolean): Promise<void> {
    await this.call("hide_illustration", { p_ref: ref, p_hidden: hidden });
  }

  async setIllustrationKeywords(ref: string, keywords: string[]): Promise<string[]> {
    return ((await this.call("set_illustration_keywords", { p_ref: ref, p_keywords: keywords })) as string[] | null) ?? [];
  }

  async setTeamLevelUp(tableId: string, userId: string, allowed: boolean): Promise<void> {
    await this.call("set_team_level_up", { p_table: tableId, p_user: userId, p_allowed: allowed });
  }

  async setTableDiscovery(tableId: string, key: string, on: boolean): Promise<Table> {
    return toTable((await this.call("set_table_discovery", { p_table: tableId, p_key: key, p_on: on })) as TableRow);
  }

  async changePokemonForm(tableId: string | null, pokemonId: string, formId: string, moves: string[]): Promise<OwnedPokemon> {
    return toPokemon((await this.call("change_pokemon_form", { p_table: tableId, p_pokemon: pokemonId, p_form_id: formId, p_moves: moves })) as OwnedPokemon);
  }

  // ---------------------------------------------------------------------------------------------------------
  // The Pokédex of each character, the bag and the simple capture (migration 0011)

  async loadPokedex(): Promise<Record<string, PokedexMark[]>> {
    return ((await this.call("load_pokedex")) as Record<string, PokedexMark[]> | null) ?? {};
  }

  async setPokedexWanted(characterId: string | null, pokemonId: string, wanted: boolean): Promise<void> {
    await this.call("set_pokedex_wanted", { p_character: characterId, p_pokemon: pokemonId, p_wanted: wanted });
  }

  async addItem(tableId: string, characterId: string, item: string, quantity: number): Promise<BagItem[]> {
    return ((await this.call("add_item", { p_table: tableId, p_character: characterId, p_item: item, p_quantity: quantity })) as BagItem[] | null) ?? [];
  }

  async setItemPocket(tableId: string, item: string, category: string): Promise<void> {
    await this.call("set_item_pocket", { p_table: tableId, p_item: item, p_category: category });
  }

  async listTableItems(tableId: string): Promise<TableItem[]> {
    return ((await this.call("list_table_items", { p_table: tableId })) as TableItem[] | null) ?? [];
  }

  async giveItem(tableId: string, characterId: string, item: string, quantity: number, toCharacterId: string): Promise<BagItem[]> {
    return ((await this.call("give_item", {
      p_table: tableId, p_character: characterId, p_item: item, p_quantity: quantity, p_to: toCharacterId,
    })) as BagItem[] | null) ?? [];
  }

  async applyItem(tableId: string | null, characterId: string, item: string, pokemonId: string | null, label: string, choice: ItemChoice = {}): Promise<Character> {
    return toCharacter((await this.call("use_item", {
      p_table: tableId, p_character: characterId, p_item: item, p_pokemon: pokemonId, p_label: label, p_choice: choice,
    })) as Character);
  }

  async craftItem(tableId: string | null, characterId: string, result: string, option: number): Promise<Character> {
    return toCharacter((await this.call("craft_item", {
      p_table: tableId, p_character: characterId, p_result: result, p_option: option,
    })) as Character);
  }

  async holdItem(tableId: string | null, pokemonId: string, item: string | null, label: string): Promise<OwnedPokemon> {
    return toPokemon((await this.call("hold_item", { p_table: tableId, p_pokemon: pokemonId, p_item: item, p_label: label })) as OwnedPokemon);
  }

  async releasePokemon(tableId: string | null, pokemonId: string, label: string): Promise<Character> {
    return toCharacter((await this.call("release_pokemon", { p_table: tableId, p_pokemon: pokemonId, p_label: label })) as Character);
  }

  /** The Centre Pokémon and the PC (migration 0024): each gives the character. */
  private async callCenter(name: string, parameters: Record<string, unknown>): Promise<Character> {
    try {
      return toCharacter((await this.call(name, parameters)) as Character);
    } catch (caught) {
      if (isMissingFunction(caught)) throw new Error("La base n'est pas encore à jour : le Centre Pokémon et le PC attendent la migration 0024.");
      throw caught;
    }
  }

  async healAtCenter(tableId: string, characterId: string): Promise<Character> {
    return this.callCenter("heal_at_center", { p_table: tableId, p_character: characterId });
  }

  async storePokemon(tableId: string | null, pokemonId: string, toBag: boolean): Promise<Character> {
    return this.callCenter("store_pokemon", { p_table: tableId, p_pokemon: pokemonId, p_to_bag: toBag });
  }

  async takePokemon(tableId: string | null, pokemonId: string, insteadOf: string | null, toBag: boolean): Promise<Character> {
    return this.callCenter("take_pokemon", { p_table: tableId, p_pokemon: pokemonId, p_instead: insteadOf, p_to_bag: toBag });
  }

  async orderPc(tableId: string | null, characterId: string, order: readonly string[]): Promise<Character> {
    return this.callCenter("order_pc", { p_table: tableId, p_character: characterId, p_order: order });
  }

  async startEncounter(tableId: string, zone: string, place: EncounterPlace, type: string | null = null, characterId: string | null = null): Promise<Encounter> {
    // The base follows the clock of the table, whatever the period; one before the migration 0026 has no clock: it is day there.
    const asked = { p_table: tableId, p_zone: zone, p_place: place, p_period: "jour" };
    if (characterId) return this.callMap("start_encounter", { ...asked, p_type: type, p_character: characterId }, ONE_ENCOUNTER);
    try {
      // The type sought with the Capstick only when there is one: a base before the migration 0016 does not know it.
      return (await this.call("start_encounter", { ...asked, ...(type ? { p_type: type } : {}) })) as Encounter;
    } catch (caught) {
      if (type && isMissingFunction(caught)) throw new Error("La base n'est pas encore à jour (migration 0016) : la recherche d'un type au Capstick l'attend.");
      throw caught;
    }
  }

  async startChosenEncounter(tableId: string, { characterId, zone, place, ...pokemon }: ChosenEncounter): Promise<Encounter> {
    try {
      return (await this.call("start_chosen_encounter", {
        p_table: tableId, p_character: characterId, p_zone: zone, p_place: place, p_period: "jour", p_pokemon: pokemon,
      })) as Encounter;
    } catch (caught) {
      if (isMissingFunction(caught)) throw new Error("La base n'est pas encore à jour : choisir le Pokémon rencontré attend la migration 0020.");
      throw caught;
    }
  }

  async tableZones(tableId: string): Promise<string[]> {
    return ((await this.call("table_zones", { p_table: tableId })) as string[] | null) ?? [];
  }

  // ---------------------------------------------------------------------------------------------------------
  // The map of the zone of a table (migration 0028)

  private async callMap<Answer>(name: string, parameters: Record<string, unknown>, missing = MAP_MISSING): Promise<Answer> {
    try {
      return (await this.call(name, parameters)) as Answer;
    } catch (caught) {
      if (isMissingFunction(caught)) throw new RpcError(missing, (caught as RpcError).code);
      throw caught;
    }
  }

  async tableMap(tableId: string): Promise<TableMap> {
    return this.callMap("table_map", { p_table: tableId });
  }

  async moveOnMap(tableId: string, zone: string, moves: MapMove[]): Promise<TableMap> {
    return this.callMap("move_on_map", { p_table: tableId, p_zone: zone, p_moves: moves });
  }

  async searchGrass(tableId: string, characterId: string, zone: string, { x, y }: MapSpot, type: string | null = null, from: MapSpot | null = null): Promise<Encounter> {
    return this.callMap("search_grass", {
      p_table: tableId, p_character: characterId, p_zone: zone, p_x: x, p_y: y, p_type: type, p_from_x: from?.x ?? null, p_from_y: from?.y ?? null,
    });
  }

  async approachPokemon(tableId: string, pokemonId: string, characterId: string | null, spot: MapSpot | null): Promise<Encounter> {
    return this.callMap("approach_pokemon", {
      p_table: tableId, p_pokemon: pokemonId, p_character: characterId, p_x: spot?.x ?? null, p_y: spot?.y ?? null,
    }, VISIBLE_MISSING);
  }

  async takeGround(tableId: string, groundId: string, characterId: string, { x, y }: MapSpot): Promise<GroundTaken> {
    return this.callMap("take_ground", { p_table: tableId, p_ground: groundId, p_character: characterId, p_x: x, p_y: y }, MENU_MISSING);
  }

  async feedPokemon(tableId: string, characterId: string, targetId: string): Promise<TableMap> {
    return this.callMap("feed_pokemon", { p_table: tableId, p_character: characterId, p_target: targetId }, MENU_MISSING);
  }

  async capstickPokemon(tableId: string, pokemonId: string, action: CapstickAction, characterId: string | null = null): Promise<TableMap> {
    return this.callMap("capstick_pokemon", { p_table: tableId, p_character: characterId, p_pokemon: pokemonId, p_action: action }, MENU_MISSING);
  }

  async sweetScent(tableId: string, characterId: string, pokemonId: string, label: string): Promise<TableMap> {
    return this.callMap("sweet_scent", { p_table: tableId, p_character: characterId, p_pokemon: pokemonId, p_label: label }, MENU_MISSING);
  }

  async scanFighter(battleId: string, fighterId: string): Promise<string> {
    return (await this.callMap<{ species: string }>("scan_fighter", { p_battle: battleId, p_fighter: fighterId })).species;
  }

  async scanPokemon(pokemonId: string): Promise<string> {
    return (await this.callMap<{ species: string }>("scan_pokemon", { p_pokemon: pokemonId }, VISIBLE_MISSING)).species;
  }

  async setTableWeather(tableId: string, weather: MapWeather | null): Promise<Table> {
    return toTable(await this.callMap<TableRow>("set_table_weather", { p_table: tableId, p_weather: weather }));
  }

  async setZoneVisited(tableId: string, zone: string, visited: boolean): Promise<Table> {
    return toTable(await this.callMap<TableRow>("set_zone_visited", { p_table: tableId, p_zone: zone, p_visited: visited }));
  }

  async zoneMap(tableId: string, zone: string): Promise<SavedZoneMap> {
    return this.callMap("zone_map", { p_table: tableId, p_zone: zone });
  }

  async saveZoneMap(tableId: string, zone: string, map: ZoneMap | null, version: number): Promise<SavedZoneMap> {
    return this.callMap("save_zone_map", { p_table: tableId, p_zone: zone, p_map: map, p_version: version });
  }

  /** When the base last said that it does not know the encounters by character (before the migration 0030). */
  private oneEncounterAt = -Infinity;

  async listEncounters(tableId: string): Promise<Encounter[]> {
    if (Date.now() - this.oneEncounterAt > RETRY_MS) {
      try {
        return ((await this.call("list_encounters", { p_table: tableId })) as Encounter[] | null) ?? [];
      } catch (caught) {
        if (!isMissingFunction(caught)) throw caught;
        this.oneEncounterAt = Date.now();
      }
    }
    const only = await this.getTableEncounter(tableId);
    return only ? [only] : [];
  }

  async getTableEncounter(tableId: string): Promise<Encounter | null> {
    return ((await this.call("get_table_encounter", { p_table: tableId })) as Encounter | null) ?? null;
  }

  async updateEncounter(encounterId: string, changes: EncounterChanges): Promise<Encounter> {
    return (await this.call("update_encounter", { p_encounter: encounterId, p_changes: changes })) as Encounter;
  }

  async encounterAction(encounterId: string, action: EncounterAction): Promise<Encounter> {
    return (await this.call("encounter_action", { p_encounter: encounterId, p_action: action })) as Encounter;
  }

  async barter(encounterId: string, characterId: string, item: string): Promise<Encounter> {
    try {
      return (await this.call("barter", { p_encounter: encounterId, p_character: characterId, p_item: item })) as Encounter;
    } catch (caught) {
      if (isMissingFunction(caught)) throw new Error("La base n'est pas encore à jour (migration 0015) : le troc l'attend.");
      throw caught;
    }
  }

  async marketBarter(tableId: string, characterId: string, trader: Trader, item: string): Promise<BagItem[]> {
    return ((await this.call("market_barter", { p_table: tableId, p_character: characterId, p_trader: trader, p_item: item })) as BagItem[] | null) ?? [];
  }

  async proposeCamp(tableId: string, characterId: string, meal: CampMeal): Promise<Character> {
    try {
      return toCharacter((await this.call("propose_camp", {
        p_table: tableId, p_character: characterId, p_food: meal.food, p_effects: meal.effects, p_score: meal.score,
      })) as Character);
    } catch (caught) {
      if (isMissingFunction(caught)) throw new Error("La base n'est pas encore à jour (migration 0015) : le camping l'attend.");
      throw caught;
    }
  }

  async answerCamp(tableId: string, characterId: string, accept: boolean): Promise<Character> {
    try {
      return toCharacter((await this.call("answer_camp", { p_table: tableId, p_character: characterId, p_accept: accept })) as Character);
    } catch (caught) {
      if (isMissingFunction(caught)) throw new Error("La base n'est pas encore à jour (migration 0015) : le camping l'attend.");
      throw caught;
    }
  }

  async throwBall(encounterId: string, characterId: string, ball: string, moves: string[]): Promise<ThrowResult> {
    return (await this.call("throw_ball", { p_encounter: encounterId, p_character: characterId, p_ball: ball, p_moves: moves })) as ThrowResult;
  }

  async cancelThrow(encounterId: string, characterId: string): Promise<Encounter> {
    return (await this.call("cancel_throw", { p_encounter: encounterId, p_character: characterId })) as Encounter;
  }

  async resolveThrows(encounterId: string, order: string[]): Promise<ThrowsResolved> {
    const result = (await this.call("resolve_throws", { p_encounter: encounterId, p_order: order })) as ThrowsResolved;
    return { ...result, throws: result.throws ?? [], pokemon: result.pokemon ? toPokemon(result.pokemon) : null };
  }

  async giveDrop(encounterId: string, characterId: string): Promise<Encounter> {
    try {
      return (await this.call("give_drop", { p_encounter: encounterId, p_character: characterId })) as Encounter;
    } catch (caught) {
      if (isMissingFunction(caught)) throw new Error("La base n'est pas encore à jour : l'objet laissé attend la migration 0021.");
      throw caught;
    }
  }

  async startBattles(tableId: string, battles: BattleDraft[]): Promise<Array<{ id: string; version: number }>> {
    return (await this.call("start_battles", { p_table: tableId, p_battles: battles })) as Array<{ id: string; version: number }>;
  }

  async saveBattle(battleId: string, version: number, save: BattleSave): Promise<number> {
    return (await this.call("save_battle", { p_battle: battleId, p_version: version, p_save: save })) as number;
  }

  async closeBattle(battleId: string, version: number): Promise<void> {
    await this.call("save_battle", { p_battle: battleId, p_version: version, p_save: { closed: true } });
  }

  async listBattles(tableId: string, known: Record<string, string>): Promise<SharedBattle[]> {
    return ((await this.call("list_battles", { p_table: tableId, p_known: known })) as SharedBattle[] | null) ?? [];
  }

  async loadBattle(battleId: string): Promise<LoadedBattle> {
    return (await this.call("load_battle", { p_battle: battleId })) as LoadedBattle;
  }

  async chooseInBattle(battleId: string, characterId: string, step: string, choice: PlayerChoice | null): Promise<number | null> {
    return ((await this.call("choose_in_battle", { p_battle: battleId, p_character: characterId, p_step: step, p_choice: choice })) as number | null) ?? null;
  }

  // ---------------------------------------------------------------------------------------------------------
  // The shops and the PtdR (migration 0021)

  private async callShop(name: string, parameters: Record<string, unknown>): Promise<unknown> {
    try {
      return await this.call(name, parameters);
    } catch (caught) {
      if (isMissingFunction(caught)) throw new Error(`La base n'est pas encore à jour : la boutique et le journal des PtdR attendent la migration 0021.`);
      throw caught;
    }
  }

  async enterShop(tableId: string, characterId: string, zone: string, shop: string): Promise<ShopVisit & { goods: ShopGood[] }> {
    const { goods, ...visit } = (await this.callShop("enter_shop", { p_table: tableId, p_character: characterId, p_zone: zone, p_shop: shop })) as ShopVisit & { goods: ShopGood[] };
    return { ...toVisit(visit), goods: goods.map((good) => ({ ...good, level: good.level ?? null, shiny: good.shiny === true })) };
  }

  async readShop(visitId: string): Promise<ShopVisit> {
    return toVisit((await this.callShop("read_shop", { p_visit: visitId })) as ShopVisit);
  }

  async leaveShop(visitId: string): Promise<void> {
    await this.callShop("leave_shop", { p_visit: visitId });
  }

  async tradeInShop(visitId: string, kind: TradeKind, lines: TradeLine[], total: number): Promise<ShopVisit> {
    return toVisit((await this.callShop("trade_in_shop", { p_visit: visitId, p_kind: kind, p_lines: lines, p_total: total })) as ShopVisit);
  }

  async cancelShopOperation(operationId: number): Promise<ShopOperation> {
    return (await this.callShop("cancel_shop_operation", { p_operation: operationId })) as ShopOperation;
  }

  async tableShopping(tableId: string): Promise<TableShopping> {
    const found = (await this.callShop("table_shopping", { p_table: tableId })) as TableShopping;
    return { ...found, fighting: found.fighting ?? [] };
  }

  async listPtdr(characterId: string, before: number | null): Promise<PtdrLine[]> {
    return ((await this.callShop("list_ptdr", { p_character: characterId, p_before: before })) as PtdrLine[] | null) ?? [];
  }

  async changePtdr(tableId: string, characterId: string, amount: number, reason: "master" | "battle", note: string): Promise<Character> {
    try {
      return toCharacter((await this.call("change_ptdr", {
        p_table: tableId, p_character: characterId, p_amount: amount, p_reason: reason, p_note: note,
      })) as Character);
    } catch (caught) {
      if (!isMissingFunction(caught)) throw caught;
      // Before the migration 0021: the balance read, then written.
      const character = (await this.listTableCharacters(tableId)).find((one) => one.id === characterId);
      if (!character?.full) throw new Error("Ce personnage ne joue pas à cette table.");
      return this.updateCharacter(tableId, characterId, { ptdr: character.ptdr + amount });
    }
  }

  // ---------------------------------------------------------------------------------------------------------
  // The scene notes of a table (migration 0027)

  /** What is written is cleaned here first: the base refuses half a pair of UTF-16, which a keyboard may leave in a text. */
  private async callNotes(name: string, parameters: Record<string, unknown>, missing = NOTES_MISSING): Promise<SceneNote[]> {
    try {
      return sortSceneNotes(((await this.call(name, parameters)) as SceneNote[] | null) ?? []);
    } catch (caught) {
      if (isMissingFunction(caught)) throw new Error(missing);
      throw caught;
    }
  }

  async listSceneNotes(tableId: string): Promise<SceneNote[]> {
    return this.callNotes("list_scene_notes", { p_table: tableId });
  }

  async saveSceneNote(tableId: string, id: string | null, draft: SceneNoteDraft, version: number | null): Promise<SceneNote[]> {
    return this.callNotes("save_scene_note", { p_table: tableId, p_id: id, p_note: cleanSceneNote(draft), p_version: version });
  }

  async deleteSceneNote(tableId: string, id: string): Promise<SceneNote[]> {
    return this.callNotes("delete_scene_note", { p_table: tableId, p_id: id });
  }

  async orderSceneNotes(tableId: string, order: readonly string[]): Promise<SceneNote[]> {
    return this.callNotes("order_scene_notes", { p_table: tableId, p_ids: order });
  }

  async importSceneNotes(tableId: string, drafts: readonly SceneNoteDraft[], replace: boolean): Promise<SceneNote[]> {
    return this.callNotes("import_scene_notes", { p_table: tableId, p_notes: cleanSceneNotes(drafts), p_replace: replace });
  }

  async tellSceneNote(tableId: string, id: string, version: number): Promise<SceneNote[]> {
    return this.callNotes("tell_scene_note", { p_table: tableId, p_id: id, p_version: version }, TELLING_MISSING);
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

  async addSuggestion(text: string, extras?: SuggestionExtras): Promise<Suggestion> {
    if (!extras) return toSuggestion((await this.call("add_suggestion", { p_text: cleanSuggestion(text) })) as SuggestionRow);
    try {
      return toSuggestion((await this.call("send_suggestion", {
        p_text: cleanSuggestion(text), p_category: cleanCategory(extras.category), p_attachments: cleanAttachments(extras.attachments),
        p_author_key: extras.authorKey,
      })) as SuggestionRow);
    } catch (caught) {
      // Before the migration 0011: a proposal without anything else goes as before.
      if (!isMissingFunction(caught)) throw caught;
      if (extras.attachments.length || extras.category) throw new Error("La base n'est pas encore à jour (migration 0011) : envoyez la proposition sans pièce jointe ni catégorie.");
      return toSuggestion((await this.call("add_suggestion", { p_text: cleanSuggestion(text) })) as SuggestionRow);
    }
  }

  async editMySuggestion(id: string, authorKey: string, text: string, category: SuggestionCategory | null): Promise<void> {
    await this.call("edit_my_suggestion", { p_id: id, p_author_key: authorKey, p_text: cleanSuggestion(text), p_category: cleanCategory(category) });
  }

  async withdrawMySuggestion(id: string, authorKey: string): Promise<void> {
    await this.call("withdraw_my_suggestion", { p_id: id, p_author_key: authorKey });
  }

  async loadSuggestionImage(id: string): Promise<SuggestionImage> {
    const image = (await this.call("load_suggestion_image", { p_id: id })) as SuggestionImage;
    return { data: image.data ?? null, hidden: Boolean(image.hidden), reports: Number(image.reports ?? 0) };
  }

  async reportSuggestionImage(id: string): Promise<void> {
    await this.call("report_suggestion_image", { p_id: id });
  }

  async hideSuggestionImage(id: string, hidden: boolean): Promise<void> {
    await this.call("hide_suggestion_image", { p_id: id, p_hidden: hidden });
  }

  async answerSuggestion(id: string, status: Exclude<SuggestionStatus, "pending">, answer: string): Promise<void> {
    await this.call("answer_suggestion", { p_id: id, p_status: status, p_answer: cleanAnswer(answer) });
  }

  async proposeSpeciesChange(pokemonId: string, changes: SpeciesChanges, text: string): Promise<Suggestion> {
    return toSuggestion((await this.call("propose_species_change", { p_pokemon: pokemonId, p_changes: changes, p_text: cleanSuggestion(text) })) as SuggestionRow);
  }

  async applySpeciesChange(id: string, answer: string): Promise<Record<string, SpeciesChanges>> {
    return ((await this.call("apply_species_change", { p_id: id, p_answer: cleanAnswer(answer) })) as Record<string, SpeciesChanges> | null) ?? {};
  }

  async loadSpeciesOverrides(): Promise<Record<string, SpeciesChanges>> {
    return ((await this.call("load_species_overrides")) as Record<string, SpeciesChanges> | null) ?? {};
  }

  async setMasterSpeciesChange(pokemonId: string, changes: SpeciesChanges | null): Promise<Record<string, SpeciesChanges>> {
    return ((await this.call("set_master_species_change", { p_pokemon: pokemonId, p_changes: changes })) as Record<string, SpeciesChanges> | null) ?? {};
  }

  async loadMySpeciesChanges(): Promise<Record<string, SpeciesChanges>> {
    return ((await this.call("load_my_species_changes")) as Record<string, SpeciesChanges> | null) ?? {};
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
    this.onFocus();
    this.schedule();
    this.readAgain();
  };

  /**
   * The tab used last is the one a new tab starts from: a link opened in a new tab gets the account of this one.
   * Another tab that signs in or out changes nothing here: each tab keeps its own account.
   */
  private readonly onFocus = (): void => {
    if (this.token && isShown()) this.write(this.storage, SESSION_TOKEN_KEY, this.token);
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
      window[change]("focus", this.onFocus);
      window[change]("online", this.readAgain);
      document[change]("visibilitychange", this.onVisibility);
    }
    this.schedule();
  }
}
