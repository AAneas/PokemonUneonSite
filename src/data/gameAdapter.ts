import type { AppUser, Suggestion, SuggestionReaction, SuggestionStatus, Table, TableMembership, UserSettings } from "../types";

/** The longest proposal, and the longest answer of a game master, in characters. */
export const SUGGESTION_MAX_LENGTH = 2000;
export const ANSWER_MAX_LENGTH = 1000;
/** The longest comment of a player on a proposal. */
export const COMMENT_MAX_LENGTH = 1000;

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
  /** For a game master of the table: ticks or clears « 🌀 Capstick obtenu ». */
  setCapstickObtained(tableId: string, obtained: boolean): Promise<void>;
  /** For a game master of the table: makes one of its players a game master too, who keeps all they had. */
  promoteToMaster(tableId: string, userId: string): Promise<void>;
  /** For a game master of the table: makes another game master a player again; never the creator of the table. */
  demoteToPlayer(tableId: string, userId: string): Promise<void>;
  /** For a game master of the table: removes a member from it; never the creator of the table. */
  removeMember(tableId: string, userId: string): Promise<void>;
  /** The user leaves the table; its creator cannot (they can delete it). */
  leaveTable(tableId: string): Promise<void>;
  /** For a game master of the table: gives it another name. */
  renameTable(tableId: string, name: string): Promise<void>;
  /** For the creator of the table only: deletes it, with its memberships. */
  deleteTable(tableId: string): Promise<void>;
  /** For a game master of the table: gives it a new invitation code, and returns it; the old one no longer works. */
  regenerateInviteCode(tableId: string): Promise<string>;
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
  /** The proposals of the "Boîte à propositions", the latest first. */
  listSuggestions(): Promise<Suggestion[]>;
  /** Saves a proposal, without its author. */
  addSuggestion(text: string): Promise<Suggestion>;
  /** For a game master: validates or refuses a proposal, with an answer that may be empty. */
  answerSuggestion(id: string, status: Exclude<SuggestionStatus, "pending">, answer: string): Promise<void>;
  /** Adds an anonymous comment to a proposal. */
  addSuggestionComment(id: string, text: string): Promise<void>;
  /** 👍 or 👎 from the user on a proposal, one at most: null takes theirs back. */
  reactToSuggestion(id: string, reaction: SuggestionReaction | null): Promise<void>;
  /** For a game master: deletes a proposal, with its comments and reactions. */
  deleteSuggestion(id: string): Promise<void>;
  /** Calls `callback` when a proposal is added or answered, here or elsewhere; gives what stops it. */
  subscribeSuggestions(callback: () => void): () => void;
}

/** The name of a table as saved: without the spaces around it, 60 characters at most. */
export function cleanTableName(name: string): string {
  const clean = name.trim();
  if (!clean) throw new Error("Le nom de la table est requis.");
  if (clean.length > 60) throw new Error("Le nom de la table dépasse 60 caractères.");
  return clean;
}

/** The text of a proposal as saved: without the spaces around it, and not longer than allowed. */
export function cleanSuggestion(text: string): string {
  const clean = text.trim();
  if (!clean) throw new Error("La proposition est vide.");
  if (clean.length > SUGGESTION_MAX_LENGTH) throw new Error(`La proposition dépasse ${SUGGESTION_MAX_LENGTH} caractères.`);
  return clean;
}

export function cleanComment(text: string): string {
  const clean = text.trim();
  if (!clean) throw new Error("Le commentaire est vide.");
  if (clean.length > COMMENT_MAX_LENGTH) throw new Error(`Le commentaire dépasse ${COMMENT_MAX_LENGTH} caractères.`);
  return clean;
}

export function cleanAnswer(answer: string): string | null {
  const clean = answer.trim();
  if (clean.length > ANSWER_MAX_LENGTH) throw new Error(`Le commentaire dépasse ${ANSWER_MAX_LENGTH} caractères.`);
  return clean || null;
}
