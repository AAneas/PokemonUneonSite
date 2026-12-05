export type Role = "mj" | "joueur";

export interface AppUser {
  id: string;
  pseudonyme: string;
  displayName: string;
}

export interface Table {
  id: string;
  name: string;
  inviteCode: string;
  ownerId: string;
  updatedAt: string;
}

export interface TableMembership {
  tableId: string;
  userId: string;
  role: Role;
  displayName?: string;
}

export interface SessionState {
  user: AppUser | null;
  tables: Table[];
  memberships: TableMembership[];
}
