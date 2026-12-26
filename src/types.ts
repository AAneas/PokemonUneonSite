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
  /** Chosen by its game masters: it gives the starting level of the characters made for it. Absent before migration 0007. */
  scenario?: Scenario;
}

/** The scenario of a table: prologue 2 (starting level 1), prologue 1 (level 2) or the campaign (level 5). */
export type Scenario = "prologue2" | "prologue1" | "campagne";

export type CharacterGender = "fille" | "garcon" | "indetermine";
/** How much a trainer knows (DOCUMENT_CODAGE.md, S14): chosen by the game master. */
export type Expertise = "debutant" | "confirme" | "avance" | "expert";
export type PokemonSex = "m" | "f";

/** The first Pokémon chosen during the creation of a character. */
export interface StarterChoice {
  /** Its identifier in the Pokédex. */
  pokemonId: string;
  /** Empty: the name of the species, which follows the evolution. */
  nickname: string;
  sex: PokemonSex | null;
  /** Where it comes from (Uneon, Classique, Alola…): a mere origin, written on the sheet. */
  region: string;
}

/** What the player writes about their character (DOCUMENT_CODAGE.md, §14). */
export interface CharacterSheet {
  name: string;
  /** Free text: « environ 12 ans » is fine. */
  age: string;
  height: string;
  gender: CharacterGender;
  story: string;
  /** How they met their first Pokémon. */
  encounter: string;
  /** The zone of Uneon where that Pokémon lives (identifier of src/data/zones.json), "etrangere", or empty. */
  origin: string;
  /** Address of an artwork of the character; empty when there is none. */
  illustration: string;
  /** The look of their Smartphone (decision of 26/12/2026: chosen for each character). */
  shell: string;
  /** During the creation only: the first Pokémon, the table and the Nuzlocke mode chosen. */
  starter?: StarterChoice | null;
  tableId?: string | null;
  nuzlocke?: boolean;
}

/** A Pokémon of a character. */
export interface OwnedPokemon {
  id: string;
  /** Its form, by its identifier in the Pokédex. */
  formId: string;
  /** Empty: the name of the species. */
  nickname: string;
  sex: PokemonSex | null;
  level: number;
  /** Current HP; null: at their maximum. */
  hp: number | null;
  status: string | null;
  shiny: boolean;
  /** The moves it uses, four at most. */
  moves: string[];
  heldItem: string | null;
  /** Its place in the team, from 1 to 6; null: in the PC. */
  slot: number | null;
  /** The first Pokémon of its trainer. */
  starter: boolean;
  region: string;
  createdAt: string;
}

/** A character of an account, or an NPC of a game master (DOCUMENT_CODAGE.md, §14 and annexe J.2). */
export interface Character {
  id: string;
  /** Its player, or the game master who made the NPC. */
  userId: string;
  ownerName: string;
  npc: boolean;
  /** True until its creation is finished: the rest of the site waits until then. */
  draft: boolean;
  sheet: CharacterSheet;
  /** Points de réputation, which may be negative. */
  ptdr: number;
  expertise: Expertise;
  nuzlocke: boolean;
  /** Trainer class, given by the game master. */
  title: string | null;
  /** The tables it plays in, and those where it is the active character of its player. */
  tableIds: string[];
  activeIn: string[];
  /** The team in order, then the PC. */
  pokemon: OwnedPokemon[];
  createdAt: string;
  updatedAt: string;
}

/** What the other members of a table see of a character who plays in it. */
export interface CharacterSummary {
  id: string;
  userId: string;
  ownerName: string;
  npc: boolean;
  draft: boolean;
  title: string | null;
  name: string;
  gender: CharacterGender;
  illustration: string;
}

/** A character of a table: whole for its game masters and its player, the summary for the others. */
export type TableCharacter = (Character & { full: true; active: boolean }) | (CharacterSummary & { full: false; active: boolean });

/** A file sent as the illustration of a character (migration 0009); its data is missing when it is hidden. */
export interface IllustrationFile {
  /** The image in base64 (WebP or JPEG). */
  data: string | null;
  mine: boolean;
  /** In the list of the proposed illustrations, seen by everyone. */
  shared: boolean;
  /** Hidden by a game master. */
  hidden: boolean;
}

/** The proposed illustrations sent by players, the hidden ones, and for a game master the count of reports. */
export interface IllustrationList {
  shared: Array<{ ref: string; mine: boolean }>;
  hidden: string[];
  reports: Record<string, number>;
}

/** What a game master of a table may change in a character playing there; what is left out stays. */
export interface CharacterChanges {
  sheet?: CharacterSheet;
  ptdr?: number;
  expertise?: Expertise;
  nuzlocke?: boolean;
  title?: string | null;
}

/** What may change in a Pokémon: its player gives a nickname and moves; a game master of the table, the rest too. */
export interface PokemonChanges {
  nickname?: string;
  moves?: string[];
  level?: number;
  /** null: back to the maximum. */
  hp?: number | null;
  status?: string | null;
  sex?: PokemonSex | null;
  shiny?: boolean;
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
  /** True once the user answered the invitation to make a first character (or put it off). */
  characterIntroDone?: boolean;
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
