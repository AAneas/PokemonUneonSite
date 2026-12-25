export type Role = "mj" | "joueur";

export interface AppUser {
  id: string;
  pseudonyme: string;
  displayName: string;
  /** True once a game master wrote a temporary password for this account: it is to be changed before anything else. */
  mustChangePassword?: boolean;
  /**
   * Date (ISO) of a « Mot de passe oublié » asked for this account less than a week ago, if any. Anyone may ask
   * it for any pseudonym: the signed-in user is told, and may cancel it.
   */
  passwordResetRequestedAt?: string | null;
}

/** What the sign-in page learns about what is typed as a pseudonym. */
export interface PseudonymeLookup {
  /** The pseudonym of the account that the text names, whatever its capitals and accents; null when there is none. */
  exact: string | null;
  /** Five other pseudonyms at most that hold the text, from two characters on (DOCUMENT_CODAGE.md, S22). */
  suggestions: string[];
}

/**
 * An account that clicked « Mot de passe oublié », as a game master who may write it a temporary password sees
 * it: a member of one of their tables, or an account that has no game master in its tables.
 */
export interface PasswordResetRequest {
  userId: string;
  pseudonyme: string;
  displayName: string;
  /** ISO date; the request is dropped after a week. */
  requestedAt: string;
  /**
   * True when no one else is a game master of a table of the account (it is their only game master, it plays in
   * a table left without one, or it has no table): any game master of the site may then help it (decision of
   * 25/12/2026), who may not know whose account it is.
   */
  withoutMaster: boolean;
}

export interface Table {
  id: string;
  name: string;
  inviteCode: string;
  /**
   * Its creator. Null once the creator deleted their account and the table had no other game master: it is then
   * a table without a game master, frozen until a game master of the site takes it over.
   */
  ownerId: string | null;
  updatedAt: string;
  /** « 🌀 Capstick obtenu », ticked by a game master: the players of the table then see the « Capstick » button. */
  capstickObtained: boolean;
  /**
   * For a game master of the table only: the phobias its members ticked, and their "Autre : …" ones, without
   * who ticked them (DOCUMENT_CODAGE.md, §13). Absent for a player.
   */
  phobias?: string[];
}

export interface TableMembership {
  tableId: string;
  userId: string;
  role: Role;
  displayName?: string;
}

/** A table left without a game master, as the game masters of the site see it in the list of those to take over. */
export interface MasterlessTable {
  id: string;
  name: string;
  /** The names of its players. */
  members: string[];
}

/** What a user chose on the site, and the Pokémon marked as captured. Kept for each account. */
export type StatsView = "bars" | "radar";

export interface UserSettings {
  theme?: "light" | "dark";
  /** Colour of the site: "#rrggbb" or "rainbow" (see src/palette.ts). */
  color?: string;
  /** Spoiler mode; without a choice it depends on the role (see PokedexScreen). */
  spoilers?: SpoilerMode;
  /** How the base statistics are drawn in a sheet: bars (default) or a radar. */
  statsView?: StatsView;
  /** Identifiers of the captured Pokémon. */
  captured?: string[];
  /** Keys of the phobias the user ticked (src/data/phobias.ts): the artworks of those Pokémon are blurred. */
  phobias?: string[];
  /** Identifiers of the Pokémon whose blurred artwork the user cleared with a click. */
  revealed?: string[];
  /** Other fears the user wrote down themselves, listed as "Autre : …" with the phobias. */
  customPhobias?: string[];
}

/**
 * What the Pokédex keeps back: "hidden" leaves out the artworks of the lists, the Mega and Gigantamax forms and the
 * tab of Sinnoh; "thumbnails" does the same but shows the artworks of the lists; "shown" keeps nothing back.
 */
export type SpoilerMode = "hidden" | "thumbnails" | "shown";

/** Where a proposal stands: waiting for a game master, validated or refused by one. */
export type SuggestionStatus = "pending" | "accepted" | "refused";

/**
 * A proposal of the "Boîte à propositions". It is anonymous: it keeps neither who wrote it nor who answered it
 * (DOCUMENT_CODAGE.md, §13 and S24), only what was written and the answer, read by everyone.
 */
export interface Suggestion {
  id: string;
  text: string;
  createdAt: string;
  status: SuggestionStatus;
  /** What the game master wrote when validating or refusing it; may be empty. */
  answer: string | null;
  answeredAt: string | null;
  /** What the players wrote about it, the oldest first: anonymous too. */
  comments: SuggestionComment[];
  /** How many liked it (👍) or not (👎), and what the user chose, if anything. */
  reactions: { up: number; down: number; mine: SuggestionReaction | null };
}

export interface SuggestionComment {
  id: string;
  text: string;
  createdAt: string;
}

export type SuggestionReaction = "up" | "down";

export interface SessionState {
  user: AppUser | null;
  tables: Table[];
  memberships: TableMembership[];
}
