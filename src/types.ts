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

/** What a user chose on the site, and the Pokémon marked as captured. Kept for each account. */
export interface UserSettings {
  theme?: "light" | "dark";
  /** Colour of the site: "#rrggbb" or "rainbow" (see src/palette.ts). */
  color?: string;
  /** Spoiler mode; without a choice it depends on the role (see PokedexScreen). */
  spoilers?: "hidden" | "shown";
  /** Identifiers of the captured Pokémon. */
  captured?: string[];
}

export interface SessionState {
  user: AppUser | null;
  tables: Table[];
  memberships: TableMembership[];
}
