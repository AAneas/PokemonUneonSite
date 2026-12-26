import {
  cleanMoves, cleanSheet, cleanText, DEFAULT_SCENARIO, EXPERTISES, rollD1000, SCENARIOS, SHEET_LIMITS, SHINY_ROLL, startingLevel,
} from "../domain/character";
import type {
  AppUser, Character, CharacterChanges, CharacterSheet, CharacterSummary, IllustrationFile, IllustrationList, MasterlessTable, OwnedPokemon, PasswordResetRequest, PokemonChanges,
  PseudonymeLookup, Scenario, Suggestion, SuggestionComment, SuggestionReaction, SuggestionStatus, Table, TableCharacter, TableMembership,
  UserSettings,
} from "../types";
import { cleanAnswer, cleanComment, cleanSuggestion, cleanTableName, type GameAdapter } from "./gameAdapter";
import { cleanPseudonyme, pseudonymeKey } from "./pseudonyme";
import TRAINER_TITLES from "./trainerTitles.json";

const USERS_KEY = "capture-styler.users";
const TABLES_KEY = "capture-styler.tables";
const MEMBERSHIPS_KEY = "capture-styler.memberships";
const SESSION_KEY = "capture-styler.session";
/** The proposals of the "Boîte à propositions", without their authors. */
export const SUGGESTIONS_KEY = "capture-styler.suggestions";
const CHANNEL_NAME = "capture-styler";
/** Where this browser keeps the direction of the artworks that a game master turned round. */
export const ARTWORK_DIRECTIONS_KEY = "capture-styler.artwork-directions";
/** The local accounts whose settings were already copied into an account of the database that has another name. */
const GIVEN_SETTINGS_KEY = "capture-styler.settings-given";
/** A « Mot de passe oublié » is dropped after a week, as in the database. */
const RESET_VALIDITY = 7 * 24 * 60 * 60 * 1000;
/** The characters of every account of this browser, with their Pokémon and their tables. */
export const CHARACTERS_KEY = "capture-styler.characters";
/** "table:account" → the character the account plays in the table. */
const ACTIVE_CHARACTERS_KEY = "capture-styler.active-characters";
/** The titles added by game masters, after those of the rules (migration 0008). */
const TRAINER_TITLES_KEY = "capture-styler.trainer-titles";
/** The illustrations sent as files, their reports and those hidden (migration 0009). */
const ILLUSTRATION_FILES_KEY = "capture-styler.illustration-files";
const ILLUSTRATION_REPORTS_KEY = "capture-styler.illustration-reports";
const HIDDEN_ILLUSTRATIONS_KEY = "capture-styler.hidden-illustrations";
const ILLUSTRATION_REF = /^(drive:[A-Za-z0-9_-]{10,80}|fichier:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

interface StoredIllustration { id: string; ownerId: string | null; data: string; shared: boolean; sharedAt: string | null }

/** Where the settings of one user are kept in this browser. */
export function userSettingsKey(userId: string): string {
  return `capture-styler.user-settings.${userId}`;
}

/**
 * The phobias of the members of a table, as the game masters see them: the categories and the "Autre : …" ones,
 * sorted, without who ticked them.
 */
function tablePhobias(userIds: string[]): string[] {
  const found = new Set<string>();
  for (const userId of userIds) {
    const settings = readLocalUserSettings(userId);
    settings?.phobias?.forEach((key) => found.add(key));
    settings?.customPhobias?.forEach((text) => found.add(`Autre : ${text}`));
  }
  return [...found].sort((a, b) => a.localeCompare(b, "fr"));
}

export function readLocalUserSettings(userId: string): UserSettings | null {
  return read<UserSettings | null>(userSettingsKey(userId), null);
}

export function writeLocalUserSettings(userId: string, settings: UserSettings): void {
  try {
    localStorage.setItem(userSettingsKey(userId), JSON.stringify(settings));
  } catch {
    // Storage full or refused: the settings still apply until the page is closed.
  }
}

/** Forgets what this browser kept of the settings of an account: the account was deleted. */
export function removeLocalUserSettings(userId: string): void {
  try {
    localStorage.removeItem(userSettingsKey(userId));
  } catch {
    // Storage refused: nothing was kept either.
  }
}

/** Identifier of a Pokémon → true when its artwork faces right. What has another form is left out. */
export function readLocalArtworkDirections(): Record<string, boolean> {
  const stored = read<unknown>(ARTWORK_DIRECTIONS_KEY, null);
  if (!stored || typeof stored !== "object") return {};
  return Object.fromEntries(Object.entries(stored).filter((entry): entry is [string, boolean] => typeof entry[1] === "boolean"));
}

export function writeLocalArtworkDirections(directions: Record<string, boolean>): void {
  try {
    localStorage.setItem(ARTWORK_DIRECTIONS_KEY, JSON.stringify(directions));
  } catch {
    // Storage full or refused: the directions still apply until the page is closed.
  }
}

/**
 * A proposal as this browser keeps it: the reaction of each account, so that each gives one at most. The list of
 * the site only tells how many there are of each, and the user's own.
 */
interface StoredSuggestion extends Omit<Suggestion, "comments" | "reactions"> {
  comments?: SuggestionComment[];
  votes?: Record<string, SuggestionReaction>;
}

function read<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) as T : fallback;
  } catch {
    return fallback;
  }
}

function write<T>(key: string, value: T): void {
  localStorage.setItem(key, JSON.stringify(value));
  channel?.postMessage({ type: "changed", key });
}

const channel = typeof BroadcastChannel !== "undefined"
  ? new BroadcastChannel(CHANNEL_NAME)
  : null;

async function digestPassword(password: string): Promise<string> {
  const bytes = new TextEncoder().encode(password);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** The table as the site receives it: with the « 🌀 » box and the scenario, which tables saved before them lack. */
function toTable(table: Table): Table {
  return { ...table, capstickObtained: table.capstickObtained === true, scenario: table.scenario ?? DEFAULT_SCENARIO };
}

/** A character as this browser keeps it: its tables with the date it joined each. */
interface StoredCharacter extends Omit<Character, "ownerName" | "tableIds" | "activeIn"> {
  tables: Array<{ tableId: string; addedAt: string }>;
}

function readCharacters(): StoredCharacter[] {
  return read<StoredCharacter[]>(CHARACTERS_KEY, []);
}

function writeCharacters(characters: StoredCharacter[]): void {
  write(CHARACTERS_KEY, characters);
}

function activeKey(tableId: string, userId: string): string {
  return `${tableId}:${userId}`;
}

function readActive(): Record<string, string> {
  return read<Record<string, string>>(ACTIVE_CHARACTERS_KEY, {});
}

function byCreation(a: { createdAt: string; id: string }, b: { createdAt: string; id: string }): number {
  return a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);
}

/** An account as this browser keeps it. */
interface LocalUser {
  id: string;
  pseudonyme: string;
  displayName: string;
  passwordHash: string;
  /** True once a game master wrote a temporary password, until the user changes it. */
  mustChangePassword?: boolean;
  /** Date (ISO) of the click on « Mot de passe oublié », if any. */
  resetRequestedAt?: string | null;
}

/** What the session keeps of an account: its identifier is what counts, the names are read again from the account. */
type LocalSession = Pick<LocalUser, "id" | "pseudonyme" | "displayName">;

function toSession(user: LocalUser): LocalSession {
  return { id: user.id, pseudonyme: user.pseudonyme, displayName: user.displayName };
}

/** The date of a « Mot de passe oublié » that still counts: asked less than a week ago. */
function resetRequestOf(user: LocalUser): string | null {
  const asked = user.resetRequestedAt;
  return asked && Date.now() - Date.parse(asked) < RESET_VALIDITY ? asked : null;
}

function toAccount(user: LocalUser): AppUser {
  return {
    ...toSession(user),
    mustChangePassword: user.mustChangePassword === true,
    passwordResetRequestedAt: resetRequestOf(user),
  };
}

function findUser(users: LocalUser[], pseudonyme: string): LocalUser | undefined {
  const key = pseudonymeKey(pseudonyme);
  return key ? users.find((item) => pseudonymeKey(item.pseudonyme) === key) : undefined;
}

/**
 * As the database does (`has_master`): whether someone else is a game master of a table of the account, who is
 * then the one to help it. Not so for the only game master of its tables, for a player of a table left without
 * a game master, nor for an account without a table.
 */
function hasMaster(userId: string, memberships: TableMembership[]): boolean {
  const own = new Set(memberships.filter((item) => item.userId === userId).map((item) => item.tableId));
  return memberships.some((item) => item.userId !== userId && item.role === "mj" && own.has(item.tableId));
}

/**
 * As the database does (`masters_account_of`): whether a game master may act on an account, that is write it a
 * temporary password (decisions of 25/12/2026). They master a table of the account, whether they created the
 * table or took it over while it had no game master; or the account has no game master in its tables, and any
 * game master of the site (of one table at least) may help it.
 */
function mastersAccountOf(masterId: string, memberId: string, memberships: TableMembership[]): boolean {
  if (masterId === memberId) return false;
  const mastered = new Set(memberships.filter((item) => item.userId === masterId && item.role === "mj").map((item) => item.tableId));
  if (memberships.some((item) => item.userId === memberId && mastered.has(item.tableId))) return true;
  return mastered.size > 0 && !hasMaster(memberId, memberships);
}

/**
 * The settings that this browser kept for a local account, for an account of the database that has none yet (its
 * first sign-in): those of the local account of the same pseudonym; otherwise those of the local account that was
 * signed in here, or of the only one, given once. Null when there is nothing to copy.
 */
export function localSettingsFor(pseudonyme: string): { settings: UserSettings; mark: () => void } | null {
  const users = read<LocalUser[]>(USERS_KEY, []);
  const same = findUser(users, pseudonyme);
  if (same) {
    const settings = readLocalUserSettings(same.id);
    return settings ? { settings, mark: () => undefined } : null;
  }
  const session = read<LocalSession | null>(SESSION_KEY, null);
  const other = users.find((item) => item.id === session?.id) ?? (users.length === 1 ? users[0] : undefined);
  const stored = read<unknown>(GIVEN_SETTINGS_KEY, []);
  const given = Array.isArray(stored) ? stored.filter((id): id is string => typeof id === "string") : [];
  if (!other || given.includes(other.id)) return null;
  const settings = readLocalUserSettings(other.id);
  if (!settings) return null;
  return {
    settings,
    mark: () => {
      try {
        localStorage.setItem(GIVEN_SETTINGS_KEY, JSON.stringify([...given, other.id]));
      } catch {
        // Storage full or refused: the settings may be copied once more, into another new account.
      }
    },
  };
}

export class LocalAdapter implements GameAdapter {
  // The rules are those of the functions of the database (supabase/migrations/0005 and 0006), with their messages.
  // A password is hashed before the accounts are read: nothing is awaited between reading them and writing them.

  async signIn(pseudonyme: string, password: string): Promise<AppUser> {
    const hash = await digestPassword(password);
    const users = read<LocalUser[]>(USERS_KEY, []);
    const user = findUser(users, pseudonyme);
    if (!user || user.passwordHash !== hash) {
      throw new Error("Pseudonyme ou mot de passe incorrect.");
    }
    // Who finds their password again no longer needs another one.
    if (user.resetRequestedAt && !user.mustChangePassword) {
      user.resetRequestedAt = null;
      write(USERS_KEY, users);
    }
    write(SESSION_KEY, toSession(user));
    return toAccount(user);
  }

  /** The password may be empty: the pseudonym is then enough to sign in. */
  async signUp(pseudonyme: string, password: string): Promise<AppUser> {
    const clean = cleanPseudonyme(pseudonyme);
    const passwordHash = await digestPassword(password);
    const users = read<LocalUser[]>(USERS_KEY, []);
    if (findUser(users, clean)) throw new Error("Ce pseudonyme est déjà pris.");
    const user: LocalUser = { id: crypto.randomUUID(), pseudonyme: clean, displayName: clean, passwordHash };
    users.push(user);
    write(USERS_KEY, users);
    write(SESSION_KEY, toSession(user));
    return toAccount(user);
  }

  async signOut(): Promise<void> {
    localStorage.removeItem(SESSION_KEY);
  }

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    const [currentHash, newHash] = await Promise.all([digestPassword(currentPassword), digestPassword(newPassword)]);
    const users = read<LocalUser[]>(USERS_KEY, []);
    const user = this.sessionUser(users);
    if (!user) throw new Error("Vous devez être connecté.");
    if (user.passwordHash !== currentHash) throw new Error("Mot de passe actuel incorrect.");
    user.passwordHash = newHash;
    user.mustChangePassword = false;
    user.resetRequestedAt = null;
    write(USERS_KEY, users);
  }

  async changePseudonyme(pseudonyme: string): Promise<AppUser> {
    const users = read<LocalUser[]>(USERS_KEY, []);
    const user = this.sessionUser(users);
    if (!user) throw new Error("Vous devez être connecté.");
    this.setPseudonyme(users, user, pseudonyme);
    write(SESSION_KEY, toSession(user));
    return toAccount(user);
  }

  /**
   * As the database does (supabase/migrations/0006, `delete_account`): the account goes with its settings, its
   * reactions and its place in the tables. The proposals and comments stay: nothing says who wrote them.
   */
  async deleteAccount(): Promise<void> {
    const users = read<LocalUser[]>(USERS_KEY, []);
    const user = this.sessionUser(users);
    if (!user) throw new Error("Vous devez être connecté.");
    // As the database: nothing else is allowed until a temporary password has been changed.
    if (user.mustChangePassword) throw new Error("Changez d'abord votre mot de passe temporaire.");
    // Kept in the order of arrival: the first game master found has been in the table the longest.
    const memberships = read<TableMembership[]>(MEMBERSHIPS_KEY, []).filter((item) => item.userId !== user.id);
    const updatedAt = new Date().toISOString();
    const tables = read<Table[]>(TABLES_KEY, [])
      // A table of the account goes to another of its game masters; without one, it has no game master.
      .map((table) => table.ownerId !== user.id ? table : {
        ...table,
        ownerId: memberships.find((item) => item.tableId === table.id && item.role === "mj")?.userId ?? null,
        updatedAt,
      })
      // A table without a creator nor a member is of no use to anyone.
      .filter((table) => table.ownerId !== null || memberships.some((item) => item.tableId === table.id));
    const suggestions = read<StoredSuggestion[]>(SUGGESTIONS_KEY, []).map((suggestion) => {
      if (!suggestion.votes || !(user.id in suggestion.votes)) return suggestion;
      const { [user.id]: _own, ...votes } = suggestion.votes;
      return { ...suggestion, votes };
    });
    write(USERS_KEY, users.filter((item) => item.id !== user.id));
    write(MEMBERSHIPS_KEY, memberships);
    write(TABLES_KEY, tables);
    write(SUGGESTIONS_KEY, suggestions);
    // Its characters and their Pokémon go with it.
    writeCharacters(readCharacters().filter((character) => character.userId !== user.id));
    removeLocalUserSettings(user.id);
    localStorage.removeItem(SESSION_KEY);
  }

  /** Gives its pseudonym to an account, if no other account has it. */
  private setPseudonyme(users: LocalUser[], user: LocalUser, pseudonyme: string): void {
    const clean = cleanPseudonyme(pseudonyme);
    const taken = findUser(users, clean);
    if (taken && taken.id !== user.id) throw new Error("Ce pseudonyme est déjà pris.");
    user.pseudonyme = clean;
    user.displayName = clean;
    write(USERS_KEY, users);
  }

  /** The account of the session, read again: it may have been renamed, or asked for a password, elsewhere. */
  private sessionUser(users: LocalUser[] = read<LocalUser[]>(USERS_KEY, [])): LocalUser | null {
    const session = read<LocalSession | null>(SESSION_KEY, null);
    return (session && users.find((item) => item.id === session.id)) || null;
  }

  async currentUser(): Promise<AppUser | null> {
    const user = this.sessionUser();
    return user ? toAccount(user) : null;
  }

  async findPseudonymes(query: string): Promise<PseudonymeLookup> {
    const key = pseudonymeKey(query);
    const names = read<LocalUser[]>(USERS_KEY, []).map((item) => ({ name: item.pseudonyme, key: pseudonymeKey(item.pseudonyme) }));
    // Suggestions come from two characters on, five at most, those that start with the text first (S22).
    const suggestions = [...key].length < 2 ? [] : names
      .filter((item) => item.key !== key && item.key.includes(key))
      .sort((a, b) => Number(b.key.startsWith(key)) - Number(a.key.startsWith(key)) || a.name.localeCompare(b.name, "fr"))
      .slice(0, 5)
      .map((item) => item.name);
    return { exact: (key && names.find((item) => item.key === key)?.name) || null, suggestions };
  }

  async requestPasswordReset(pseudonyme: string): Promise<void> {
    const users = read<LocalUser[]>(USERS_KEY, []);
    const user = findUser(users, pseudonyme);
    // An unknown pseudonym is not told apart from a known one.
    if (!user) return;
    user.resetRequestedAt = new Date().toISOString();
    write(USERS_KEY, users);
  }

  async cancelPasswordReset(): Promise<void> {
    const users = read<LocalUser[]>(USERS_KEY, []);
    const user = this.sessionUser(users);
    if (!user) throw new Error("Vous devez être connecté.");
    user.resetRequestedAt = null;
    write(USERS_KEY, users);
  }

  async listPasswordResetRequests(): Promise<PasswordResetRequest[]> {
    const users = read<LocalUser[]>(USERS_KEY, []);
    const master = this.sessionUser(users);
    if (!master) throw new Error("Vous devez être connecté.");
    const memberships = read<TableMembership[]>(MEMBERSHIPS_KEY, []);
    return users
      .filter((user) => mastersAccountOf(master.id, user.id, memberships))
      .flatMap((user) => {
        const requestedAt = resetRequestOf(user);
        return requestedAt ? [{
          userId: user.id, pseudonyme: user.pseudonyme, displayName: user.displayName, requestedAt,
          withoutMaster: !hasMaster(user.id, memberships),
        }] : [];
      })
      .sort((a, b) => a.requestedAt.localeCompare(b.requestedAt));
  }

  /** The password may be empty. In this browser there is one session at most: nobody else to sign out. */
  async setTemporaryPassword(userId: string, password: string): Promise<void> {
    const passwordHash = await digestPassword(password);
    const users = read<LocalUser[]>(USERS_KEY, []);
    const master = this.sessionUser(users);
    const user = users.find((item) => item.id === userId);
    if (!master || !user || !mastersAccountOf(master.id, user.id, read<TableMembership[]>(MEMBERSHIPS_KEY, []))) {
      throw new Error("Seul un meneur d'une table de ce membre peut lui écrire un mot de passe temporaire (ou n'importe quel meneur, si ce membre n'a aucun meneur dans ses tables).");
    }
    if (!resetRequestOf(user)) {
      throw new Error("Ce membre n'a pas signalé de mot de passe oublié (ou sa demande a plus d'une semaine).");
    }
    user.passwordHash = passwordHash;
    user.mustChangePassword = true;
    user.resetRequestedAt = null;
    write(USERS_KEY, users);
  }

  subscribeSession(callback: () => void): () => void {
    // Another tab of this browser signed out, or changed the account: the same news as for the tables.
    return this.subscribe(callback);
  }

  async listTables(userId: string): Promise<{ tables: Table[]; memberships: TableMembership[] }> {
    const allTables = read<Table[]>(TABLES_KEY, []);
    const userMemberships = read<TableMembership[]>(MEMBERSHIPS_KEY, []).filter((item) => item.userId === userId);
    const tableIds = new Set(userMemberships.map((item) => item.tableId));
    const allMemberships = read<TableMembership[]>(MEMBERSHIPS_KEY, []);
    const users = read<LocalUser[]>(USERS_KEY, []);
    const memberships = allMemberships
      .filter((item) => tableIds.has(item.tableId))
      .map((item) => ({
        ...item,
        displayName: users.find((user) => user.id === item.userId)?.displayName ?? "Joueur inconnu",
      }));
    const tables = allTables
      .filter((table) => tableIds.has(table.id))
      .map((table) => {
        const mastered = userMemberships.some((item) => item.tableId === table.id && item.role === "mj");
        return {
          ...toTable(table),
          ...(mastered ? { phobias: tablePhobias(allMemberships.filter((item) => item.tableId === table.id).map((item) => item.userId)) } : {}),
        };
      });
    return { tables, memberships };
  }

  async createTable(ownerId: string, name: string): Promise<Table> {
    const cleanName = name.trim();
    if (!cleanName) throw new Error("Le nom de la table est requis.");
    const tables = read<Table[]>(TABLES_KEY, []);
    const memberships = read<TableMembership[]>(MEMBERSHIPS_KEY, []);
    const inviteCode = crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
    const table: Table = {
      id: crypto.randomUUID(),
      name: cleanName,
      inviteCode,
      ownerId,
      updatedAt: new Date().toISOString(),
      capstickObtained: false,
      scenario: DEFAULT_SCENARIO,
    };
    tables.push(table);
    memberships.push({ tableId: table.id, userId: ownerId, role: "mj" });
    write(TABLES_KEY, tables);
    write(MEMBERSHIPS_KEY, memberships);
    return table;
  }

  async joinTable(userId: string, inviteCode: string): Promise<Table> {
    const tables = read<Table[]>(TABLES_KEY, []);
    const memberships = read<TableMembership[]>(MEMBERSHIPS_KEY, []);
    const table = tables.find((item) => item.inviteCode === inviteCode.trim().toUpperCase());
    if (!table) throw new Error("Code d'invitation introuvable.");
    // A table without a game master is frozen.
    if (table.ownerId === null) {
      throw new Error("Cette partie n'a plus de meneur : personne ne peut la rejoindre avant qu'un meneur la reprenne.");
    }
    if (!memberships.some((item) => item.tableId === table.id && item.userId === userId)) {
      memberships.push({ tableId: table.id, userId, role: "joueur" });
      write(MEMBERSHIPS_KEY, memberships);
    }
    return toTable(table);
  }

  async setCapstickObtained(tableId: string, obtained: boolean): Promise<void> {
    this.requireMaster(tableId, "Seul un meneur de la table peut cocher « Capstick obtenu ».");
    const tables = read<Table[]>(TABLES_KEY, []);
    const table = tables.find((item) => item.id === tableId);
    if (!table) throw new Error("Table introuvable.");
    table.capstickObtained = obtained;
    table.updatedAt = new Date().toISOString();
    write(TABLES_KEY, tables);
  }

  async promoteToMaster(tableId: string, userId: string): Promise<void> {
    this.requireMaster(tableId, "Seul un meneur de la table peut faire passer un joueur meneur.");
    const memberships = read<TableMembership[]>(MEMBERSHIPS_KEY, []);
    const membership = memberships.find((item) => item.tableId === tableId && item.userId === userId);
    if (!membership) throw new Error("Ce joueur n'est pas dans la table.");
    membership.role = "mj";
    write(MEMBERSHIPS_KEY, memberships);
  }

  async demoteToPlayer(tableId: string, userId: string): Promise<void> {
    this.requireMaster(tableId, "Seul un meneur de la table peut faire repasser un meneur joueur.");
    if (this.ownerOf(tableId) === userId) throw new Error("Le créateur de la table reste meneur.");
    const memberships = read<TableMembership[]>(MEMBERSHIPS_KEY, []);
    const membership = memberships.find((item) => item.tableId === tableId && item.userId === userId);
    if (!membership) throw new Error("Ce membre n'est pas dans la table.");
    membership.role = "joueur";
    write(MEMBERSHIPS_KEY, memberships);
  }

  async removeMember(tableId: string, userId: string): Promise<void> {
    this.requireMaster(tableId, "Seul un meneur de la table peut en retirer un membre.");
    if (this.ownerOf(tableId) === userId) throw new Error("Le créateur de la table ne peut pas en être retiré.");
    this.dropMembership(tableId, userId, "Ce membre n'est pas dans la table.");
  }

  async renameMember(tableId: string, userId: string, pseudonyme: string): Promise<void> {
    this.requireMaster(tableId, "Seul un meneur de la table peut renommer un de ses joueurs.");
    const membership = read<TableMembership[]>(MEMBERSHIPS_KEY, []).find((item) => item.tableId === tableId && item.userId === userId);
    const users = read<LocalUser[]>(USERS_KEY, []);
    const user = users.find((item) => item.id === userId);
    if (!membership || !user) throw new Error("Ce joueur n'est pas dans la table.");
    if (membership.role !== "joueur") throw new Error("Un meneur ne renomme que les joueurs de sa table, pas les autres meneurs.");
    this.setPseudonyme(users, user, pseudonyme);
  }

  async leaveTable(tableId: string): Promise<void> {
    const session = read<AppUser | null>(SESSION_KEY, null);
    if (!session) throw new Error("Vous devez être connecté.");
    if (this.ownerOf(tableId) === session.id) throw new Error("Le créateur ne quitte pas sa table : il peut la supprimer.");
    this.dropMembership(tableId, session.id, "Vous n'êtes pas dans cette table.");
    // The last member of a table without a game master takes it away.
    const empty = !read<TableMembership[]>(MEMBERSHIPS_KEY, []).some((item) => item.tableId === tableId);
    if (empty && this.ownerOf(tableId) === null) {
      write(TABLES_KEY, read<Table[]>(TABLES_KEY, []).filter((item) => item.id !== tableId));
    }
  }

  /** As the database does (`list_masterless_tables`): for a game master of the site, of one table at least. */
  async listMasterlessTables(): Promise<MasterlessTable[]> {
    const session = read<AppUser | null>(SESSION_KEY, null);
    if (!session) throw new Error("Vous devez être connecté.");
    const memberships = read<TableMembership[]>(MEMBERSHIPS_KEY, []);
    if (!memberships.some((item) => item.userId === session.id && item.role === "mj")) return [];
    const users = read<LocalUser[]>(USERS_KEY, []);
    return read<Table[]>(TABLES_KEY, [])
      .filter((table) => table.ownerId === null)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.name.localeCompare(b.name, "fr") || a.id.localeCompare(b.id))
      .map((table) => ({
        id: table.id,
        name: table.name,
        members: memberships
          .filter((item) => item.tableId === table.id)
          .flatMap((item) => users.find((user) => user.id === item.userId) ?? [])
          .sort((a, b) => a.pseudonyme.localeCompare(b.pseudonyme, "fr"))
          .map((user) => user.displayName),
      }));
  }

  /**
   * As the database does (`take_over_table`): a game master of the site becomes the creator and the game master
   * of a table left without one, whether they were one of its players or not.
   */
  async takeOverTable(tableId: string): Promise<Table> {
    const session = read<AppUser | null>(SESSION_KEY, null);
    if (!session) throw new Error("Vous devez être connecté.");
    const memberships = read<TableMembership[]>(MEMBERSHIPS_KEY, []);
    if (!memberships.some((item) => item.userId === session.id && item.role === "mj")) {
      throw new Error("Seul un meneur (d'au moins une table) peut reprendre une partie sans meneur.");
    }
    const tables = read<Table[]>(TABLES_KEY, []);
    const table = tables.find((item) => item.id === tableId);
    if (!table || table.ownerId !== null) throw new Error("Cette partie n'est pas sans meneur.");
    table.ownerId = session.id;
    table.updatedAt = new Date().toISOString();
    const membership = memberships.find((item) => item.tableId === tableId && item.userId === session.id);
    if (membership) membership.role = "mj";
    else memberships.push({ tableId, userId: session.id, role: "mj" });
    write(TABLES_KEY, tables);
    write(MEMBERSHIPS_KEY, memberships);
    return toTable(table);
  }

  async renameTable(tableId: string, name: string): Promise<void> {
    this.requireMaster(tableId, "Seul un meneur de la table peut la renommer.");
    const cleanName = cleanTableName(name);
    this.updateTable(tableId, (table) => { table.name = cleanName; });
  }

  async deleteTable(tableId: string): Promise<void> {
    const session = read<AppUser | null>(SESSION_KEY, null);
    if (!session || this.ownerOf(tableId) !== session.id) throw new Error("Seul le créateur de la table peut la supprimer.");
    write(TABLES_KEY, read<Table[]>(TABLES_KEY, []).filter((item) => item.id !== tableId));
    write(MEMBERSHIPS_KEY, read<TableMembership[]>(MEMBERSHIPS_KEY, []).filter((item) => item.tableId !== tableId));
  }

  async regenerateInviteCode(tableId: string): Promise<string> {
    this.requireMaster(tableId, "Seul un meneur de la table peut changer son code d'invitation.");
    const inviteCode = crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
    this.updateTable(tableId, (table) => { table.inviteCode = inviteCode; });
    return inviteCode;
  }

  private ownerOf(tableId: string): string | null | undefined {
    return read<Table[]>(TABLES_KEY, []).find((item) => item.id === tableId)?.ownerId;
  }

  private updateTable(tableId: string, change: (table: Table) => void): void {
    const tables = read<Table[]>(TABLES_KEY, []);
    const table = tables.find((item) => item.id === tableId);
    if (!table) throw new Error("Table introuvable.");
    change(table);
    table.updatedAt = new Date().toISOString();
    write(TABLES_KEY, tables);
  }

  private dropMembership(tableId: string, userId: string, missing: string): void {
    const memberships = read<TableMembership[]>(MEMBERSHIPS_KEY, []);
    const kept = memberships.filter((item) => !(item.tableId === tableId && item.userId === userId));
    if (kept.length === memberships.length) throw new Error(missing);
    write(MEMBERSHIPS_KEY, kept);
  }

  /** As the functions of the database do: only a game master of the table goes further. */
  private requireMaster(tableId: string, message: string): void {
    const session = read<AppUser | null>(SESSION_KEY, null);
    const isMaster = Boolean(session) && read<TableMembership[]>(MEMBERSHIPS_KEY, [])
      .some((item) => item.tableId === tableId && item.userId === session?.id && item.role === "mj");
    if (!isMaster) throw new Error(message);
  }

  async setTableScenario(tableId: string, scenario: Scenario): Promise<void> {
    this.requireMaster(tableId, "Seul un meneur de la table peut choisir son scénario.");
    if (!SCENARIOS.some((item) => item.value === scenario)) throw new Error("Scénario inconnu.");
    this.updateTable(tableId, (table) => { table.scenario = scenario; });
  }

  // ---------------------------------------------------------------------------------------------------------
  // Characters: as the functions of supabase/migrations/0007_personnages.sql do, with their messages.

  /** The account of the session, which may act: nothing is allowed until a temporary password has been changed. */
  private actingUser(): LocalUser {
    const user = this.sessionUser();
    if (!user) throw new Error("Vous devez être connecté.");
    if (user.mustChangePassword) throw new Error("Changez d'abord votre mot de passe temporaire.");
    return user;
  }

  /**
   * The character an account plays in a table: the one it chose, if it still plays there and the account is still
   * a member of the table; otherwise none.
   */
  private activeCharacterOf(tableId: string, userId: string, characters = readCharacters()): string | null {
    const id = readActive()[activeKey(tableId, userId)];
    const member = read<TableMembership[]>(MEMBERSHIPS_KEY, []).some((item) => item.tableId === tableId && item.userId === userId);
    const playing = characters.some((character) => character.id === id && character.userId === userId && !character.npc
      && character.tables.some((item) => item.tableId === tableId));
    return member && playing ? id : null;
  }

  private setActive(tableId: string, userId: string, characterId: string | null): void {
    const active = readActive();
    if (characterId) active[activeKey(tableId, userId)] = characterId;
    else delete active[activeKey(tableId, userId)];
    write(ACTIVE_CHARACTERS_KEY, active);
  }

  private toCharacter(stored: StoredCharacter, characters = readCharacters()): Character {
    const { tables, ...character } = stored;
    const owner = read<LocalUser[]>(USERS_KEY, []).find((user) => user.id === stored.userId);
    const tableIds = [...tables].sort((a, b) => a.addedAt.localeCompare(b.addedAt) || a.tableId.localeCompare(b.tableId)).map((item) => item.tableId);
    return {
      ...character,
      ownerName: owner?.displayName ?? "Joueur inconnu",
      tableIds,
      activeIn: tableIds.filter((tableId) => this.activeCharacterOf(tableId, stored.userId, characters) === stored.id).sort(),
      pokemon: [...stored.pokemon].sort((a, b) => (a.slot ?? 7) - (b.slot ?? 7) || byCreation(a, b)),
    };
  }

  private toSummary(stored: StoredCharacter): CharacterSummary {
    const owner = read<LocalUser[]>(USERS_KEY, []).find((user) => user.id === stored.userId);
    return {
      id: stored.id, userId: stored.userId, ownerName: owner?.displayName ?? "Joueur inconnu", npc: stored.npc, draft: stored.draft,
      title: stored.title, name: stored.sheet.name, gender: stored.sheet.gender, illustration: stored.sheet.illustration,
    };
  }

  /** As `masters_character`: a game master of the table, where the character plays and its player is still a member. */
  private mastersCharacter(userId: string, tableId: string, characterId: string, characters = readCharacters()): boolean {
    const memberships = read<TableMembership[]>(MEMBERSHIPS_KEY, []);
    const character = characters.find((item) => item.id === characterId);
    return Boolean(character)
      && memberships.some((item) => item.tableId === tableId && item.userId === userId && item.role === "mj")
      && memberships.some((item) => item.tableId === tableId && item.userId === character?.userId)
      && Boolean(character?.tables.some((item) => item.tableId === tableId));
  }

  /**
   * As `add_character_to_table`: the player must be a member of the table (a game master, for an NPC), and the table
   * have a game master. The character becomes the active one of its player there if they have none yet.
   */
  private joinCharacter(userId: string, character: StoredCharacter, tableId: string, characters: StoredCharacter[]): void {
    const role = read<TableMembership[]>(MEMBERSHIPS_KEY, []).find((item) => item.tableId === tableId && item.userId === userId)?.role;
    if (!role) throw new Error("Vous n'êtes pas dans cette table.");
    if (character.npc && role !== "mj") throw new Error("Un PNJ ne joue que dans les tables que vous menez.");
    if (this.ownerOf(tableId) === null) {
      throw new Error("Cette partie n'a plus de meneur : elle est figée jusqu'à ce qu'un meneur la reprenne.");
    }
    if (!character.tables.some((item) => item.tableId === tableId)) character.tables.push({ tableId, addedAt: new Date().toISOString() });
    if (!character.npc && !this.activeCharacterOf(tableId, userId, characters)) this.setActive(tableId, userId, character.id);
  }

  /** Changes a character of the account, and saves it. */
  private changeOwn(id: string, change: (character: StoredCharacter, characters: StoredCharacter[]) => void): Character {
    const user = this.actingUser();
    const characters = readCharacters();
    const character = characters.find((item) => item.id === id && item.userId === user.id);
    if (!character) throw new Error("Personnage introuvable.");
    change(character, characters);
    character.updatedAt = new Date().toISOString();
    writeCharacters(characters);
    return this.toCharacter(character, characters);
  }

  async listCharacters(): Promise<Character[]> {
    const user = this.actingUser();
    const characters = readCharacters();
    return characters.filter((character) => character.userId === user.id).sort(byCreation).map((character) => this.toCharacter(character, characters));
  }

  async createCharacter({ npc = false, tableId = null }: { npc?: boolean; tableId?: string | null }): Promise<Character> {
    const user = this.actingUser();
    if (npc && !read<TableMembership[]>(MEMBERSHIPS_KEY, []).some((item) => item.userId === user.id && item.role === "mj")) {
      throw new Error("Seul un meneur peut créer un PNJ.");
    }
    const characters = readCharacters();
    if (characters.some((character) => character.userId === user.id && character.draft)) {
      throw new Error("Terminez d'abord le personnage en cours de création.");
    }
    const now = new Date().toISOString();
    const character: StoredCharacter = {
      id: crypto.randomUUID(), userId: user.id, npc, draft: true, sheet: cleanSheet({ tableId }, true), ptdr: 2000, expertise: "debutant",
      nuzlocke: false, title: null, createdAt: now, updatedAt: now, pokemon: [], tables: [],
    };
    writeCharacters([...characters, character]);
    return this.toCharacter(character);
  }

  async saveCharacter(id: string, sheet: CharacterSheet): Promise<Character> {
    return this.changeOwn(id, (character) => { character.sheet = cleanSheet(sheet, character.draft); });
  }

  async completeCharacter(id: string, movesByLevel: Record<number, string[]>): Promise<Character> {
    return this.changeOwn(id, (character, characters) => {
      if (!character.draft) throw new Error("Ce personnage est déjà créé.");
      if (!character.sheet.name) throw new Error("Le nom du dresseur est obligatoire.");
      const starter = character.sheet.starter;
      if (!starter) throw new Error("Le premier Pokémon est obligatoire.");
      const tableId = character.sheet.tableId ?? null;
      const level = startingLevel(read<Table[]>(TABLES_KEY, []).find((table) => table.id === tableId)?.scenario);
      if (tableId) this.joinCharacter(character.userId, character, tableId, characters);
      character.pokemon = [{
        id: crypto.randomUUID(), formId: starter.pokemonId, nickname: starter.nickname, sex: starter.sex, level, hp: null, status: null,
        // The d1000 of the creation (decision of 25/12/2026): 777 makes the Pokémon shiny.
        shiny: rollD1000() === SHINY_ROLL, moves: cleanMoves(movesByLevel[level]), heldItem: null, slot: 1, starter: true,
        region: starter.region, createdAt: new Date().toISOString(),
      }];
      character.nuzlocke = character.sheet.nuzlocke === true;
      character.sheet = cleanSheet(character.sheet, false);
      character.draft = false;
    });
  }

  async refuseShiny(pokemonId: string): Promise<void> {
    const user = this.actingUser();
    const characters = readCharacters();
    const pokemon = characters.filter((character) => character.userId === user.id).flatMap((character) => character.pokemon)
      .find((item) => item.id === pokemonId);
    if (!pokemon) throw new Error("Pokémon introuvable.");
    pokemon.shiny = false;
    writeCharacters(characters);
  }

  async deleteCharacter(id: string): Promise<void> {
    const user = this.actingUser();
    const characters = readCharacters();
    if (!characters.some((character) => character.id === id && character.userId === user.id)) throw new Error("Personnage introuvable.");
    writeCharacters(characters.filter((character) => character.id !== id));
  }

  async setCharacterTable(characterId: string, tableId: string, inTable: boolean): Promise<void> {
    this.changeOwn(characterId, (character, characters) => {
      if (character.draft) throw new Error("Terminez d'abord la création de ce personnage.");
      if (inTable) {
        this.joinCharacter(character.userId, character, tableId, characters);
        return;
      }
      character.tables = character.tables.filter((item) => item.tableId !== tableId);
    });
  }

  async setActiveCharacter(tableId: string, characterId: string | null): Promise<void> {
    const user = this.actingUser();
    if (characterId !== null && !readCharacters().some((character) => character.id === characterId && character.userId === user.id
      && !character.npc && character.tables.some((item) => item.tableId === tableId))) {
      throw new Error("Ce personnage ne joue pas dans cette table.");
    }
    if (!read<TableMembership[]>(MEMBERSHIPS_KEY, []).some((item) => item.tableId === tableId && item.userId === user.id)) {
      throw new Error("Vous n'êtes pas dans cette table.");
    }
    this.setActive(tableId, user.id, characterId);
  }

  async listTableCharacters(tableId: string): Promise<TableCharacter[]> {
    const user = this.actingUser();
    const memberships = read<TableMembership[]>(MEMBERSHIPS_KEY, []);
    if (!memberships.some((item) => item.tableId === tableId && item.userId === user.id)) throw new Error("Vous n'êtes pas dans cette table.");
    const master = memberships.some((item) => item.tableId === tableId && item.userId === user.id && item.role === "mj");
    const users = read<LocalUser[]>(USERS_KEY, []);
    const ownerKey = (character: StoredCharacter) => pseudonymeKey(users.find((item) => item.id === character.userId)?.pseudonyme ?? "");
    const characters = readCharacters();
    return characters
      .filter((character) => character.tables.some((item) => item.tableId === tableId)
        && memberships.some((item) => item.tableId === tableId && item.userId === character.userId))
      .sort((a, b) => Number(a.npc) - Number(b.npc) || ownerKey(a).localeCompare(ownerKey(b)) || byCreation(a, b))
      .map((character): TableCharacter => {
        const active = this.activeCharacterOf(tableId, character.userId, characters) === character.id;
        return master || character.userId === user.id
          ? { ...this.toCharacter(character, characters), full: true, active }
          : { ...this.toSummary(character), full: false, active };
      });
  }

  async updateCharacter(tableId: string, id: string, changes: CharacterChanges): Promise<Character> {
    const user = this.actingUser();
    const characters = readCharacters();
    const character = characters.find((item) => item.id === id);
    if (!character || !this.mastersCharacter(user.id, tableId, id, characters)) {
      throw new Error("Seul un meneur d'une table où joue ce personnage peut changer ses chiffres.");
    }
    if (changes.ptdr !== undefined && (!Number.isInteger(changes.ptdr) || Math.abs(changes.ptdr) > 1_000_000_000)) {
      throw new Error("Les PtdR doivent être un nombre entier.");
    }
    if (changes.expertise !== undefined && !EXPERTISES.some((item) => item.value === changes.expertise)) throw new Error("Palier d'expertise inconnu.");
    if (changes.sheet) character.sheet = cleanSheet(changes.sheet, false);
    if (changes.ptdr !== undefined) character.ptdr = changes.ptdr;
    if (changes.expertise !== undefined) character.expertise = changes.expertise;
    if (changes.nuzlocke !== undefined) character.nuzlocke = changes.nuzlocke === true;
    if (changes.title !== undefined) character.title = cleanText(changes.title, SHEET_LIMITS.title) || null;
    character.updatedAt = new Date().toISOString();
    writeCharacters(characters);
    return this.toCharacter(character, characters);
  }

  async listTrainerTitles(): Promise<string[]> {
    this.actingUser();
    return [...TRAINER_TITLES, ...read<string[]>(TRAINER_TITLES_KEY, [])];
  }

  /** As can_see_illustration_file: its author, everyone once shared, else the tables of a character of its author wearing it. */
  private seesIllustration(userId: string, file: StoredIllustration): boolean {
    if (file.ownerId === userId || file.shared) return true;
    const memberOf = new Set(read<TableMembership[]>(MEMBERSHIPS_KEY, []).filter((item) => item.userId === userId).map((item) => item.tableId));
    return readCharacters().some((character) => character.userId === file.ownerId && character.sheet.illustration === `fichier:${file.id}`
      && character.tables.some((table) => memberOf.has(table.tableId)));
  }

  private mastersAny(userId: string): boolean {
    return read<TableMembership[]>(MEMBERSHIPS_KEY, []).some((item) => item.userId === userId && item.role === "mj");
  }

  async listIllustrations(): Promise<IllustrationList> {
    const user = this.actingUser();
    const hidden = read<string[]>(HIDDEN_ILLUSTRATIONS_KEY, []);
    const reports: Record<string, number> = {};
    if (this.mastersAny(user.id)) {
      read<Array<{ ref: string; userId: string }>>(ILLUSTRATION_REPORTS_KEY, []).forEach(({ ref }) => { reports[ref] = (reports[ref] ?? 0) + 1; });
    }
    return {
      shared: read<StoredIllustration[]>(ILLUSTRATION_FILES_KEY, [])
        .filter((file) => file.shared && !hidden.includes(`fichier:${file.id}`))
        .sort((a, b) => (a.sharedAt ?? "").localeCompare(b.sharedAt ?? ""))
        .map((file) => ({ ref: `fichier:${file.id}`, mine: file.ownerId === user.id })),
      hidden: [...hidden].sort(),
      reports,
    };
  }

  async uploadIllustration(data: string): Promise<string> {
    const user = this.actingUser();
    let bytes: string;
    try {
      bytes = atob(data);
    } catch {
      throw new Error("Image illisible.");
    }
    if (bytes.length > 307_200) throw new Error("Image trop lourde (300 Ko au plus).");
    const webp = bytes.length >= 12 && bytes.startsWith("RIFF") && bytes.slice(8, 12) === "WEBP";
    const jpeg = bytes.length >= 12 && bytes.startsWith("\xff\xd8\xff");
    if (!webp && !jpeg) throw new Error("L'image doit être au format WebP ou JPEG.");
    const files = read<StoredIllustration[]>(ILLUSTRATION_FILES_KEY, []);
    if (files.filter((file) => file.ownerId === user.id).length >= 100) throw new Error("Vous avez déjà envoyé 100 images.");
    const id = crypto.randomUUID();
    write(ILLUSTRATION_FILES_KEY, [...files, { id, ownerId: user.id, data, shared: false, sharedAt: null }]);
    return `fichier:${id}`;
  }

  async loadIllustration(id: string): Promise<IllustrationFile> {
    const user = this.actingUser();
    const file = read<StoredIllustration[]>(ILLUSTRATION_FILES_KEY, []).find((item) => item.id === id);
    if (!file || !this.seesIllustration(user.id, file)) throw new Error("Image introuvable.");
    const hidden = read<string[]>(HIDDEN_ILLUSTRATIONS_KEY, []).includes(`fichier:${id}`);
    return {
      data: !hidden || file.ownerId === user.id || this.mastersAny(user.id) ? file.data : null,
      mine: file.ownerId === user.id,
      shared: file.shared,
      hidden,
    };
  }

  async shareIllustration(id: string): Promise<void> {
    const user = this.actingUser();
    const files = read<StoredIllustration[]>(ILLUSTRATION_FILES_KEY, []);
    const file = files.find((item) => item.id === id && item.ownerId === user.id);
    if (!file) throw new Error("Seul l'auteur d'une image la propose à tous.");
    file.shared = true;
    file.sharedAt ??= new Date().toISOString();
    write(ILLUSTRATION_FILES_KEY, files);
  }

  async reportIllustration(ref: string): Promise<void> {
    const user = this.actingUser();
    if (!ILLUSTRATION_REF.test(ref)) throw new Error("Illustration inconnue.");
    if (ref.startsWith("fichier:")) {
      const file = read<StoredIllustration[]>(ILLUSTRATION_FILES_KEY, []).find((item) => `fichier:${item.id}` === ref);
      if (!file || !this.seesIllustration(user.id, file)) throw new Error("Image introuvable.");
    }
    const reports = read<Array<{ ref: string; userId: string }>>(ILLUSTRATION_REPORTS_KEY, []);
    if (!reports.some((item) => item.ref === ref && item.userId === user.id)) write(ILLUSTRATION_REPORTS_KEY, [...reports, { ref, userId: user.id }]);
  }

  async hideIllustration(ref: string, hidden: boolean): Promise<void> {
    const user = this.actingUser();
    if (!this.mastersAny(user.id)) throw new Error("Seul un meneur masque une illustration.");
    if (!ILLUSTRATION_REF.test(ref)) throw new Error("Illustration inconnue.");
    const all = read<string[]>(HIDDEN_ILLUSTRATIONS_KEY, []).filter((item) => item !== ref);
    write(HIDDEN_ILLUSTRATIONS_KEY, hidden ? [...all, ref] : all);
    if (!hidden) write(ILLUSTRATION_REPORTS_KEY, read<Array<{ ref: string }>>(ILLUSTRATION_REPORTS_KEY, []).filter((item) => item.ref !== ref));
  }

  async addTrainerTitle(name: string): Promise<string> {
    const user = this.actingUser();
    if (!read<TableMembership[]>(MEMBERSHIPS_KEY, []).some((item) => item.userId === user.id && item.role === "mj")) {
      throw new Error("Seul un meneur ajoute un titre.");
    }
    const clean = name.replace(/\s+/g, " ").trim();
    if (clean.length < 1 || clean.length > 60) throw new Error("Un titre fait de 1 à 60 caractères.");
    const all = await this.listTrainerTitles();
    const found = all.find((title) => title.toLowerCase() === clean.toLowerCase());
    if (found) return found;
    write(TRAINER_TITLES_KEY, [...read<string[]>(TRAINER_TITLES_KEY, []), clean]);
    return clean;
  }

  async updatePokemon(tableId: string | null, pokemonId: string, changes: PokemonChanges): Promise<OwnedPokemon> {
    const user = this.actingUser();
    const characters = readCharacters();
    const character = characters.find((item) => item.pokemon.some((pokemon) => pokemon.id === pokemonId));
    const pokemon = character?.pokemon.find((item) => item.id === pokemonId);
    if (!character || !pokemon) throw new Error("Pokémon introuvable.");
    const master = tableId !== null && this.mastersCharacter(user.id, tableId, character.id, characters);
    if (!master && character.userId !== user.id) throw new Error("Seul le dresseur de ce Pokémon, ou un meneur d'une table où il joue, peut le changer.");
    const changed = (Object.keys(changes) as Array<keyof PokemonChanges>).filter((key) => changes[key] !== undefined);
    if (!master && changed.some((key) => key !== "nickname" && key !== "moves")) {
      throw new Error("Seul un meneur de la table change le niveau, les PV, le statut, le sexe ou la chromaticité d'un Pokémon.");
    }
    if (changes.level !== undefined && (!Number.isInteger(changes.level) || changes.level < 1 || changes.level > 1000)) {
      throw new Error("Le niveau doit être un nombre entier de 1 à 1000.");
    }
    if (changes.hp !== undefined && changes.hp !== null && (!Number.isInteger(changes.hp) || changes.hp < 0 || changes.hp > 100_000)) {
      throw new Error("Les PV doivent être un nombre entier positif.");
    }
    if (changes.nickname !== undefined) pokemon.nickname = cleanText(changes.nickname, SHEET_LIMITS.nickname);
    if (changes.moves !== undefined) pokemon.moves = cleanMoves(changes.moves);
    if (changes.level !== undefined) pokemon.level = changes.level;
    if (changes.hp !== undefined) pokemon.hp = changes.hp;
    if (changes.status !== undefined) pokemon.status = cleanText(changes.status, 30) || null;
    if (changes.sex !== undefined) pokemon.sex = changes.sex === "m" || changes.sex === "f" ? changes.sex : null;
    if (changes.shiny !== undefined) pokemon.shiny = changes.shiny === true;
    character.updatedAt = new Date().toISOString();
    writeCharacters(characters);
    return { ...pokemon };
  }

  async loadUserSettings(userId: string): Promise<UserSettings | null> {
    return readLocalUserSettings(userId);
  }

  async saveUserSettings(userId: string, settings: UserSettings): Promise<void> {
    writeLocalUserSettings(userId, settings);
  }

  async loadArtworkDirections(): Promise<Record<string, boolean>> {
    return readLocalArtworkDirections();
  }

  async saveArtworkDirection(pokemonId: string, facesRight: boolean): Promise<void> {
    // Read again before writing: another tab may have turned other artworks meanwhile.
    write(ARTWORK_DIRECTIONS_KEY, { ...readLocalArtworkDirections(), [pokemonId]: facesRight });
  }

  async listSuggestions(): Promise<Suggestion[]> {
    const userId = read<AppUser | null>(SESSION_KEY, null)?.id;
    return read<StoredSuggestion[]>(SUGGESTIONS_KEY, []).map(({ votes = {}, comments = [], ...suggestion }) => {
      const reactions = Object.values(votes);
      return {
        ...suggestion,
        comments,
        reactions: {
          up: reactions.filter((reaction) => reaction === "up").length,
          down: reactions.filter((reaction) => reaction === "down").length,
          mine: (userId && votes[userId]) || null,
        },
      };
    }).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async addSuggestion(text: string): Promise<Suggestion> {
    if (!read<AppUser | null>(SESSION_KEY, null)) throw new Error("Vous devez être connecté.");
    // Neither the account nor anything about it: the proposal is anonymous.
    const stored: StoredSuggestion = {
      id: crypto.randomUUID(),
      text: cleanSuggestion(text),
      createdAt: new Date().toISOString(),
      status: "pending",
      answer: null,
      answeredAt: null,
    };
    write(SUGGESTIONS_KEY, [...read<StoredSuggestion[]>(SUGGESTIONS_KEY, []), stored]);
    return { ...stored, comments: [], reactions: { up: 0, down: 0, mine: null } };
  }

  async answerSuggestion(id: string, status: Exclude<SuggestionStatus, "pending">, answer: string): Promise<void> {
    const session = read<AppUser | null>(SESSION_KEY, null);
    const isMaster = Boolean(session) && read<TableMembership[]>(MEMBERSHIPS_KEY, [])
      .some((item) => item.userId === session?.id && item.role === "mj");
    if (!isMaster) throw new Error("Seul un meneur peut valider ou refuser une proposition.");
    const suggestions = read<StoredSuggestion[]>(SUGGESTIONS_KEY, []);
    const suggestion = suggestions.find((item) => item.id === id);
    if (!suggestion) throw new Error("Proposition introuvable.");
    Object.assign(suggestion, { status, answer: cleanAnswer(answer), answeredAt: new Date().toISOString() });
    write(SUGGESTIONS_KEY, suggestions);
  }

  async addSuggestionComment(id: string, text: string): Promise<void> {
    if (!read<AppUser | null>(SESSION_KEY, null)) throw new Error("Vous devez être connecté.");
    const comment: SuggestionComment = { id: crypto.randomUUID(), text: cleanComment(text), createdAt: new Date().toISOString() };
    this.changeSuggestion(id, (suggestion) => { suggestion.comments = [...(suggestion.comments ?? []), comment]; });
  }

  async reactToSuggestion(id: string, reaction: SuggestionReaction | null): Promise<void> {
    const session = read<AppUser | null>(SESSION_KEY, null);
    if (!session) throw new Error("Vous devez être connecté.");
    this.changeSuggestion(id, (suggestion) => {
      const votes = { ...suggestion.votes };
      if (reaction) votes[session.id] = reaction;
      else delete votes[session.id];
      suggestion.votes = votes;
    });
  }

  async deleteSuggestion(id: string): Promise<void> {
    const session = read<AppUser | null>(SESSION_KEY, null);
    const isMaster = Boolean(session) && read<TableMembership[]>(MEMBERSHIPS_KEY, [])
      .some((item) => item.userId === session?.id && item.role === "mj");
    if (!isMaster) throw new Error("Seul un meneur peut supprimer une proposition.");
    const suggestions = read<StoredSuggestion[]>(SUGGESTIONS_KEY, []);
    if (!suggestions.some((item) => item.id === id)) throw new Error("Proposition introuvable.");
    write(SUGGESTIONS_KEY, suggestions.filter((item) => item.id !== id));
  }

  private changeSuggestion(id: string, change: (suggestion: StoredSuggestion) => void): void {
    const suggestions = read<StoredSuggestion[]>(SUGGESTIONS_KEY, []);
    const suggestion = suggestions.find((item) => item.id === id);
    if (!suggestion) throw new Error("Proposition introuvable.");
    change(suggestion);
    write(SUGGESTIONS_KEY, suggestions);
  }

  subscribeSuggestions(callback: () => void): () => void {
    return this.subscribe(callback);
  }

  subscribe(callback: () => void): () => void {
    const listener = () => callback();
    window.addEventListener("storage", listener);
    if (!channel) return () => window.removeEventListener("storage", listener);
    const channelListener = () => callback();
    channel.addEventListener("message", channelListener);
    return () => {
      window.removeEventListener("storage", listener);
      channel.removeEventListener("message", channelListener);
    };
  }
}
