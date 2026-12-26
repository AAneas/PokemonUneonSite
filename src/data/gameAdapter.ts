import type {
  AppUser, Character, CharacterChanges, CharacterSheet, IllustrationFile, IllustrationList, MasterlessTable, OwnedPokemon, PasswordResetRequest, PokemonChanges, PseudonymeLookup,
  Scenario, Suggestion, SuggestionReaction, SuggestionStatus, Table, TableCharacter, TableMembership, UserSettings,
} from "../types";

/** The longest proposal, and the longest answer of a game master, in characters. */
export const SUGGESTION_MAX_LENGTH = 2000;
export const ANSWER_MAX_LENGTH = 1000;
/** The longest comment of a player on a proposal. */
export const COMMENT_MAX_LENGTH = 1000;

export interface GameAdapter {
  /** A password may be empty: the pseudonym is then enough to sign in. */
  signIn(pseudonyme: string, password: string): Promise<AppUser>;
  signUp(pseudonyme: string, password: string): Promise<AppUser>;
  signOut(): Promise<void>;
  changePassword(currentPassword: string, newPassword: string): Promise<void>;
  /** Gives the user another pseudonym, if it is free; the old one is free again. Gives the account as it is then. */
  changePseudonyme(pseudonyme: string): Promise<AppUser>;
  /**
   * Deletes the account of the session, which the page confirms first (the password is not asked again): its
   * settings and its place in the tables go with it. Refused until a temporary password has been changed. A
   * table it created goes to another of its game masters; without one it stays to its players, without a game
   * master (`ownerId` is then null) and frozen until a game master of the site takes it over; without anyone
   * else it is deleted.
   */
  deleteAccount(): Promise<void>;
  /** The account of the session, as it is now; null when there is none, or no longer. */
  currentUser(): Promise<AppUser | null>;
  /** For the sign-in page, so without a session: whether what is typed names an account, and close pseudonyms. */
  findPseudonymes(query: string): Promise<PseudonymeLookup>;
  /** « Mot de passe oublié », without a session: notes the request. Never says whether the pseudonym exists. */
  requestPasswordReset(pseudonyme: string): Promise<void>;
  /** The user cancels a « Mot de passe oublié » asked for their account. */
  cancelPasswordReset(): Promise<void>;
  /**
   * For a game master: who asked « Mot de passe oublié » less than a week ago among the accounts they may help,
   * that is the members of their tables, and the accounts that have no game master in their tables.
   */
  listPasswordResetRequests(): Promise<PasswordResetRequest[]>;
  /**
   * For a game master: writes a temporary password, which may be empty, to an account that asked for it: a
   * member of one of their tables (also of one they took over while it had no game master), or an account that
   * has no game master in its tables, which any game master of the site may help. The account is signed out
   * everywhere, and has to change the password at the next sign-in.
   */
  setTemporaryPassword(userId: string, password: string): Promise<void>;
  /** Calls `callback` when the session ends or changes without this page asking; gives what stops it. */
  subscribeSession(callback: () => void): () => void;
  listTables(userId: string): Promise<{ tables: Table[]; memberships: TableMembership[] }>;
  createTable(ownerId: string, name: string): Promise<Table>;
  /** Nobody joins a table left without a game master. */
  joinTable(userId: string, inviteCode: string): Promise<Table>;
  /** For a game master of the table: ticks or clears « 🌀 Capstick obtenu ». */
  setCapstickObtained(tableId: string, obtained: boolean): Promise<void>;
  /** For a game master of the table: makes one of its players a game master too, who keeps all they had. */
  promoteToMaster(tableId: string, userId: string): Promise<void>;
  /** For a game master of the table: makes another game master a player again; never the creator of the table. */
  demoteToPlayer(tableId: string, userId: string): Promise<void>;
  /** For a game master of the table: removes a member from it; never the creator of the table. */
  removeMember(tableId: string, userId: string): Promise<void>;
  /**
   * For a game master of the table, whether they created it or took it over: gives another pseudonym to one of
   * its players, never to a game master.
   */
  renameMember(tableId: string, userId: string, pseudonyme: string): Promise<void>;
  /** The user leaves the table; its creator cannot (they can delete it). The last member of a table without a game master takes it away. */
  leaveTable(tableId: string): Promise<void>;
  /**
   * For a game master of the site (of one table at least): the tables left without a game master, with the names
   * of their players, the latest changed first. Nothing for anyone else.
   */
  listMasterlessTables(): Promise<MasterlessTable[]>;
  /**
   * For a game master of the site: takes over a table left without a game master, and becomes its creator and
   * its game master, whether they were one of its players or not. Its players stay.
   */
  takeOverTable(tableId: string): Promise<Table>;
  /** For a game master of the table: gives it another name. */
  renameTable(tableId: string, name: string): Promise<void>;
  /** For the creator of the table only: deletes it, with its memberships. */
  deleteTable(tableId: string): Promise<void>;
  /** For a game master of the table: gives it a new invitation code, and returns it; the old one no longer works. */
  regenerateInviteCode(tableId: string): Promise<string>;
  /** For a game master of the table: its scenario, which gives the starting level of the characters made for it. */
  setTableScenario(tableId: string, scenario: Scenario): Promise<void>;
  /** Calls `callback` when the tables may have changed elsewhere; gives what stops it. */
  subscribe(callback: () => void): () => void;
  // Characters (DOCUMENT_CODAGE.md, §14; migration 0007). Before that migration, each of these fails with the
  // message of a database that is not up to date (see `isMissingFunction`).
  /** The characters of the account, NPCs included, the oldest first. */
  listCharacters(): Promise<Character[]>;
  /** Starts a character, as a draft: one at a time. An NPC is for a game master. */
  createCharacter(options: { npc?: boolean; tableId?: string | null }): Promise<Character>;
  /** Saves the sheet of one's character: everything during the creation, then its texts and its look. */
  saveCharacter(id: string, sheet: CharacterSheet): Promise<Character>;
  /**
   * Ends the creation: the name and the first Pokémon are required. The database draws the d1000 of the Pokémon
   * (777: shiny) and gives it the level of the scenario of the table chosen; `movesByLevel` gives its moves for each
   * possible level (src/domain/character.ts, `movesByLevel`).
   */
  completeCharacter(id: string, movesByLevel: Record<number, string[]>): Promise<Character>;
  /** The player gives up the shiny colours of one of their Pokémon. */
  refuseShiny(pokemonId: string): Promise<void>;
  /** Deletes one's character everywhere, with its Pokémon; or gives up a draft. */
  deleteCharacter(id: string): Promise<void>;
  /** Puts one's character in one of one's tables (one led by the user, for an NPC), or takes it out of it. */
  setCharacterTable(characterId: string, tableId: string, inTable: boolean): Promise<void>;
  /** The character the user plays in a table, among theirs that play there; null: none. */
  setActiveCharacter(tableId: string, characterId: string | null): Promise<void>;
  /** The characters playing in a table: whole for its game masters and for their player, a summary for the others. */
  listTableCharacters(tableId: string): Promise<TableCharacter[]>;
  /** For a game master of a table where the character plays: changes it, numbers included. */
  updateCharacter(tableId: string, id: string, changes: CharacterChanges): Promise<Character>;
  /**
   * Changes a Pokémon of a character: its player, the nickname and the moves; a game master of a table where the
   * character plays (`tableId`), the rest too.
   */
  updatePokemon(tableId: string | null, pokemonId: string, changes: PokemonChanges): Promise<OwnedPokemon>;
  /** The titles a game master gives a trainer (migration 0008): those of the rules, then those added. */
  listTrainerTitles(): Promise<string[]>;
  /** A game master adds a title missing from the list; a title already there (case aside) is not doubled. */
  addTrainerTitle(name: string): Promise<string>;
  /** The illustrations (migration 0009): the proposed ones sent by players, those hidden, the reports. */
  listIllustrations(): Promise<IllustrationList>;
  /** Keeps a file (WebP or JPEG in base64, 300 KB at most); gives its reference, « fichier:<id> ». */
  uploadIllustration(data: string): Promise<string>;
  /** A file sent, for its author and the tables of their characters that wear it, or for everyone once shared. */
  loadIllustration(id: string): Promise<IllustrationFile>;
  /** Its author puts a file in the list of the proposed illustrations, for good. */
  shareIllustration(id: string): Promise<void>;
  reportIllustration(ref: string): Promise<void>;
  /** A game master hides an illustration, or shows it again. */
  hideIllustration(ref: string, hidden: boolean): Promise<void>;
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
