import type { AppUser, Table, TableMembership } from "../types";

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
}
