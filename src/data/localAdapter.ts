import type { AppUser, Table, TableMembership, UserSettings } from "../types";
import type { GameAdapter } from "./gameAdapter";

const USERS_KEY = "capture-styler.users";
const TABLES_KEY = "capture-styler.tables";
const MEMBERSHIPS_KEY = "capture-styler.memberships";
const SESSION_KEY = "capture-styler.session";
const CHANNEL_NAME = "capture-styler";
/** Where this browser keeps the direction of the artworks that a game master turned round. */
export const ARTWORK_DIRECTIONS_KEY = "capture-styler.artwork-directions";

/** Where the settings of one user are kept in this browser. */
export function userSettingsKey(userId: string): string {
  return `capture-styler.user-settings.${userId}`;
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
    const tables = allTables.filter((table) => tableIds.has(table.id));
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
