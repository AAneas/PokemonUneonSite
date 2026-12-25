import type { AppUser, Suggestion, SuggestionComment, SuggestionReaction, SuggestionStatus, Table, TableMembership, UserSettings } from "../types";
import { cleanAnswer, cleanComment, cleanSuggestion, cleanTableName, type GameAdapter } from "./gameAdapter";

const USERS_KEY = "capture-styler.users";
const TABLES_KEY = "capture-styler.tables";
const MEMBERSHIPS_KEY = "capture-styler.memberships";
const SESSION_KEY = "capture-styler.session";
/** The proposals of the "Boîte à propositions", without their authors. */
export const SUGGESTIONS_KEY = "capture-styler.suggestions";
const CHANNEL_NAME = "capture-styler";
/** Where this browser keeps the direction of the artworks that a game master turned round. */
export const ARTWORK_DIRECTIONS_KEY = "capture-styler.artwork-directions";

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

function normalize(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

async function digestPassword(password: string): Promise<string> {
  const bytes = new TextEncoder().encode(password);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

interface LocalUser extends AppUser {
  passwordHash: string;
}

export class LocalAdapter implements GameAdapter {
  async signIn(pseudonyme: string, password: string): Promise<AppUser> {
    const users = read<LocalUser[]>(USERS_KEY, []);
    const hash = await digestPassword(password);
    const user = users.find((item) => normalize(item.pseudonyme) === normalize(pseudonyme));
    if (!user || user.passwordHash !== hash) {
      throw new Error("Pseudonyme ou mot de passe incorrect.");
    }
    const publicUser: AppUser = {
      id: user.id,
      pseudonyme: user.pseudonyme,
      displayName: user.displayName,
    };
    write(SESSION_KEY, publicUser);
    return publicUser;
  }

  async signUp(pseudonyme: string, password: string): Promise<AppUser> {
    const users = read<LocalUser[]>(USERS_KEY, []);
    const existing = users.find((item) => normalize(item.pseudonyme) === normalize(pseudonyme));
    if (existing) throw new Error("Ce pseudonyme est déjà utilisé.");
    if (password.length < 8) throw new Error("Le mot de passe doit contenir au moins 8 caractères.");
    const id = crypto.randomUUID();
    const user: LocalUser = {
      id,
      pseudonyme,
      displayName: pseudonyme,
      passwordHash: await digestPassword(password),
    };
    users.push(user);
    write(USERS_KEY, users);
    const publicUser: AppUser = { id: user.id, pseudonyme: user.pseudonyme, displayName: user.displayName };
    write(SESSION_KEY, publicUser);
    return publicUser;
  }

  async signOut(): Promise<void> {
    localStorage.removeItem(SESSION_KEY);
  }

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    if (newPassword.length < 8) throw new Error("Le nouveau mot de passe doit contenir au moins 8 caractères.");
    const session = read<AppUser | null>(SESSION_KEY, null);
    if (!session) throw new Error("Vous devez être connecté.");
    const users = read<LocalUser[]>(USERS_KEY, []);
    const user = users.find((item) => item.id === session.id);
    if (!user) throw new Error("Utilisateur introuvable.");
    if (user.passwordHash !== await digestPassword(currentPassword)) {
      throw new Error("Mot de passe actuel incorrect.");
    }
    user.passwordHash = await digestPassword(newPassword);
    write(USERS_KEY, users);
  }

  async currentUser(): Promise<AppUser | null> {
    return read<AppUser | null>(SESSION_KEY, null);
  }

  async findPseudonymes(query: string): Promise<string[]> {
    const users = read<LocalUser[]>(USERS_KEY, []);
    const normalizedQuery = normalize(query);
    return users
      .map((item) => item.pseudonyme)
      .filter((name) => normalize(name).includes(normalizedQuery))
      .slice(0, 8);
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
    // Tables saved before the « 🌀 » box existed do not have it.
    const tables = allTables
      .filter((table) => tableIds.has(table.id))
      .map((table) => {
        const mastered = userMemberships.some((item) => item.tableId === table.id && item.role === "mj");
        return {
          ...table,
          capstickObtained: table.capstickObtained === true,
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
    if (!memberships.some((item) => item.tableId === table.id && item.userId === userId)) {
      memberships.push({ tableId: table.id, userId, role: "joueur" });
      write(MEMBERSHIPS_KEY, memberships);
    }
    return table;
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

  async leaveTable(tableId: string): Promise<void> {
    const session = read<AppUser | null>(SESSION_KEY, null);
    if (!session) throw new Error("Vous devez être connecté.");
    if (this.ownerOf(tableId) === session.id) throw new Error("Le créateur ne quitte pas sa table : il peut la supprimer.");
    this.dropMembership(tableId, session.id, "Vous n'êtes pas dans cette table.");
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

  private ownerOf(tableId: string): string | undefined {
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
    const listener = (event: StorageEvent) => callback();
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
