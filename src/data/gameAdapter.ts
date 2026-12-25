import type { AppUser, Table, TableMembership, UserSettings } from "../types";

export interface GameAdapter {
  signIn(pseudonyme: string, password: string): Promise<AppUser>;
  signUp(pseudonyme: string, password: string): Promise<AppUser>;
  signOut(): Promise<void>;
  changePassword(currentPassword: string, newPassword: string): Promise<void>;
  currentUser(): Promise<AppUser | null>;
  findPseudonymes(query: string): Promise<string[]>;
  listTables(userId: string): Promise<{ tables: Table[]; memberships: TableMembership[] }>;
  createTable(ownerId: string, name: string): Promise<Table>;
  joinTable(userId: string, inviteCode: string): Promise<Table>;
  subscribe(callback: () => void): () => void;
  /** The settings and captured Pokémon of a user; null when nothing was saved yet. */
  loadUserSettings(userId: string): Promise<UserSettings | null>;
  saveUserSettings(userId: string, settings: UserSettings): Promise<void>;
  /**
   * The artworks that a game master turned round, for everyone: identifier of the Pokémon → true when its
   * main artwork faces right. The others are as src/data/directions.json says.
   */
  loadArtworkDirections(): Promise<Record<string, boolean>>;
  saveArtworkDirection(pokemonId: string, facesRight: boolean): Promise<void>;
}
