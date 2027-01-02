import type { FightOrders, PlayerChoice, SeenBattle, ShownBattle } from "./domain/combat/sharedBattle";
import type { Weather } from "./domain/rules/damage";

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
  /**
   * What the table discovered, ticked by its game masters (migration 0010): « sinnoh » (Sinnoh visited), « S704 »
   * (Mucuscule de Sinnoh) and « U328K » (Kraknoix de Kalos), their egg hatched or met. Absent before 0010.
   */
  discoveries?: string[];
  /**
   * The zone it is in (src/data/zones.json), where its shops open: the one its scenario begins in, then the one a game
   * master says or meets a wild Pokémon in. Absent before migration 0021.
   */
  zone?: string;
  /**
   * Its clock: the minutes since midnight of its first game day (src/domain/rules/clock.ts), which its game masters set.
   * Absent before migration 0026.
   */
  clock?: number;
  /** The hour its game day changes at, which they set too: 0, midnight, unless they said otherwise. Absent before migration 0026. */
  dayStart?: number;
  /** The time its game masters are asked to let go by, after a fight or a rest at the camp (migration 0026); null: none. */
  clockOffer?: ClockOffer | null;
  /**
   * The zones it went to, the one it is in included; the one it comes from; the weather there, set by its game masters, null: none.
   * Absent before migration 0028.
   */
  visited?: string[];
  cameFrom?: string | null;
  weather?: MapWeather | null;
}

/** The weather of a zone, as that of a fight; « Rien » there is null here. */
export type MapWeather = Exclude<Weather, "Rien">;

/** A spot on the map of a zone, in tiles from its top left corner. */
export interface MapSpot {
  x: number;
  y: number;
}

/**
 * The map of the zone a table is in, as its members see it (migration 0028): who was moved there. A character of a player without a
 * place stands where the table came in. « searched »: it already had the encounter of the tall grass that nobody escapes, since the
 * table is there. `places` also gives those of the NPCs in the other zones: every one for a game master, those of the zones
 * visited for a player.
 */
export interface TableMap {
  zone: string;
  visited: string[];
  cameFrom: string | null;
  weather: MapWeather | null;
  masterOnline: boolean;
  /** Of the map its game masters changed; 0: it is that of the site. */
  mapVersion: number;
  places: Array<MapSpot & { characterId: string; zone: string; searched: boolean }>;
  /** The characters in a fight of the table. */
  fighting: string[];
  /** Those in sight in the zone, this game day (migration 0029); absent before it. */
  pokemon?: MapPokemon[];
  /** The object on the ground of the zone, this game day; null: none, or taken. Absent before the migration 0030: one encounter at a time then. */
  ground?: GroundItem | null;
  /** The characters whose Repousse acts, until the table leaves the zone (0030). */
  repelled?: string[];
  /** The fights that go on: who fights, and the encounters each brings together (0030). */
  fights?: Array<{ characters: string[]; encounters: string[] }>;
}

/** An object on the ground of a zone (migration 0030): once in ten, the Pokémon that looks like it, which nobody is told. */
export interface GroundItem {
  id: string;
  item: string;
}

/** What a character found instead of the object: its encounter, or null: the object is in its bag. */
export interface GroundTaken {
  item: string;
  encounter: Encounter | null;
}

/** A wild Pokémon in sight on the map of a zone, in its form of the hour; the map chooses its place from its identifier. */
export interface MapPokemon {
  id: string;
  formId: string;
  level: number;
  sex: PokemonSex | null;
  shiny: boolean;
  /** null: the character of the reader never saw the species. */
  types: string[] | null;
  /** Where it was met, or who made it come stood (migration 0030); none: the map chooses a place. */
  place?: EncounterPlace;
  spot?: MapSpot | null;
  /** Its character ran away from it: it stays until the table leaves the zone, whatever the day. */
  left?: boolean;
  /** It ate a Baie Nanab: +15 to its capture. */
  fed?: boolean;
  /** The level of the Capstick that took control of it: its bonus of capture stays. */
  capstick?: number | null;
  /** The character whose Capstick controls it; the one who tries, before a game master says what it gives. */
  heldBy?: string | null;
  triedBy?: string | null;
}

/**
 * The Capstick on a Pokémon in sight (migration 0030). « try », « stop »: a character tries, or gives up. Then a game master says what it
 * gives: « caught »; or it failed, and the Pokémon attacks, flees or stays. « free »: a game master ends the control.
 */
export type CapstickAction = "try" | "stop" | "caught" | "attack" | "flee" | "stay" | "free";

/** A character moved on the map; an NPC without a spot leaves it. */
export interface MapMove extends Partial<MapSpot> {
  characterId: string;
}

/** The map of a zone as a table keeps it: null when it is that of the site; `readZoneMap` (src/domain/map/zoneMap.ts) checks it. */
export interface SavedZoneMap {
  zone: string;
  version: number;
  map: unknown;
}

/** « ⏩ +1 h » after a fight or a change of zone, « +8 h » after a rest at the camp: the base proposes it, a game master decides. */
export interface ClockOffer {
  reason: "battle" | "camp" | "zone";
  minutes: number;
  at: string;
}

/** The scenario of a table: prologue 2 (starting level 1), prologue 1 (level 2) or the campaign (level 5). */
export type Scenario = "prologue2" | "prologue1" | "campagne";

/**
 * A scene note of a table (migration 0027; src/domain/rules/sceneNotes.ts): a text of the scenario that only its game masters
 * read, with a part to say to the players.
 */
export interface SceneNote {
  id: string;
  scenario: Scenario;
  /** The zone it is read in (src/data/zones.json); empty: a general note, of no zone. */
  zone: string;
  /** Its rank among the notes of its scenario and its zone, from 1. */
  position: number;
  title: string;
  /** What a game master says to the players; may be empty. */
  spoken: string;
  /** What only the game masters read; may be empty. */
  secret: string;
  /** Grows each time it is written: a game master does not overwrite what another one just wrote without knowing it. */
  version: number;
}

/** What a game master writes of a scene note. */
export type SceneNoteDraft = Pick<SceneNote, "scenario" | "zone" | "title" | "spoken" | "secret">;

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
  /** Made shiny by a game master who creates the character (migration 0010). */
  shiny?: boolean;
}

/** What the player writes about their character (DOCUMENT_CODAGE.md, §14). */
export interface CharacterSheet {
  name: string;
  /** Free text: « environ 12 ans » is fine. */
  age: string;
  gender: CharacterGender;
  /** « Histoire du dresseur, du Pokémon, et de leur rencontre » (decision of 26/12/2026: one text). */
  story: string;
  /** Address of an artwork of the character; empty when there is none. */
  illustration: string;
  /** The look of their Smartphone: « v1 » at first, changed from the menu of the Smartphone (decision of 26/12/2026). */
  shell: string;
  /** Height of the trainer in centimetres, chosen under their illustration (decision of 26/12/2026); null: not given. */
  heightCm?: number | null;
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
  /** The moves kept for each other form of a Pokémon that changes its form out of a fight (Motisma, migration 0010). */
  formMoves?: Record<string, string[]>;
  /**
   * Caught beyond six without the Capstick: it stays in its closed Ball, out of the team, until it is sent to the PC
   * (migration 0011).
   */
  sealed?: boolean;
  /** The vitamins it took, by statistic (« attack »: 2), each one raising it (migration 0013). */
  vitamins?: Partial<Record<"hp" | "attack" | "defense" | "specialAttack" | "specialDefense" | "speed", number>>;
  /** Its first type when it is not that of the Pokédex: Silvallié robot after a Clé USB (migration 0014); null: none. */
  mainType?: string | null;
  createdAt: string;
}

/**
 * What the player chose when using an object (migration 0013): the evolution a stone gives (`to`, and its name), the
 * move a CT makes the Pokémon forget beyond four, the type the Bracelet Téra takes.
 */
export interface ItemChoice {
  to?: string;
  toLabel?: string;
  forget?: string;
  type?: string;
  /**
   * The form the Cartouche or the Clé USB gives (migration 0013), and its name for the journal. On Silvallié robot, the
   * Clé USB gives instead a first type, in `type` (migration 0014).
   */
  form?: string;
  formLabel?: string;
}

/** An object of a bag and how many (migration 0011, questionnaire 79). */
export interface BagItem {
  item: string;
  quantity: number;
  /** How many of them were made at the workshop (migration 0022), when some were: used first, and sold back for less. */
  crafted?: number;
  /** These, by what one is worth: the price of what went into it (migration 0023). Told by the shops only. */
  craftedValues?: Record<string, number>;
  /** The pocket a game master chose for an object of no list (demand of 27/12/2026). */
  category?: string;
}

/**
 * A species in the Pokédex of a character (migration 0011, questionnaires 70 to 76): seen, owned some day (current:
 * still owned; else « owned before »), shiny (it had a shiny one), wanted.
 */
export interface PokedexMark {
  pokemonId: string;
  seen: boolean;
  owned: boolean;
  current: boolean;
  shiny: boolean;
  wanted: boolean;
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
  /** The Capstick, a rare object of the character, ticked by a game master (questionnaire 68, migration 0010). */
  capstick?: boolean;
  /**
   * The upgrades of its Capstick, one by Centre Ranger (questionnaire 138, migration 0013): 0 none, 1 R2, 2 R5, 3 R6,
   * 4 R8 (the last one).
   */
  capstickUpgrades?: number;
  /** The badges of the arenas it won, ticked by a game master (demand of 27/12/2026, migration 0013). */
  badges?: string[];
  /** The type its Bracelet Téra gives, among those of its badges (migration 0013); null: none chosen. */
  teraType?: string | null;
  /** The meal its player cooked at the camping, waiting for a game master (migration 0015); null: none. */
  campRequest?: CampRequest | null;
  /** The spice of its Pokémon until the next camping (migration 0015); null: none. */
  spice?: Spice | null;
  /** The tables where a game master turned off the rise of the whole team for its player (questionnaire 80). */
  levelUpLockedIn?: string[];
  /** The tables it plays in, and those where it is the active character of its player. */
  tableIds: string[];
  activeIn: string[];
  /** Day or night for it (migration 0026): at its table whose clock moved last; null: it plays at none. Absent on an older base. */
  moment?: "jour" | "nuit" | null;
  /** The tables where it camps until a game master moves the clock, and those where a meal already gave it HP back this game day (0026). */
  restingIn?: string[];
  mealIn?: string[];
  /** The team in order, then the PC. */
  pokemon: OwnedPokemon[];
  /** The order of the PC (migration 0024), by the ids of its Pokémon: those not in it come first; ids gone from the PC may stay. */
  pcOrder?: string[];
  /** Its bag, by name (migration 0011); the Capstick is not in it, but in `capstick`. */
  items?: BagItem[];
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
  /** The bag and the Capstick, which the whole table sees (migration 0011). */
  capstick?: boolean;
  items?: BagItem[];
}

/**
 * A character of a table: whole for its game masters and its player, the summary for the others. « resting » (migration 0026): it
 * camps at this table, until a game master moves the clock.
 */
export type TableCharacter = ((Character & { full: true }) | (CharacterSummary & { full: false })) & { active: boolean; resting?: boolean };

/**
 * What the journal of a table notes (migration 0010); « restore »: a return to a restore point; « item »: an object
 * added to a bag, given or held; « release »: a Pokémon released; « pokedex »: a tier of the Pokédex rewarded;
 * « encounter » and « capture »: the simple capture (migration 0011); « camp »: a meal of the camping proposed,
 * validated or refused (migration 0015); « battle »: a fight that starts or ends (migration 0018); « pc »: a Pokémon sent to the
 * PC, or taken from it (migration 0024); « clock »: a game master moved the clock (migration 0026).
 */
export type TableEventType = "dice" | "level_up" | "level" | "evolution" | "heal" | "heal_table" | "hp" | "restore"
  | "item" | "release" | "pokedex" | "encounter" | "capture" | "camp" | "battle" | "shop" | "zone" | "pc" | "clock" | "scene";

/**
 * An event of the journal of a table: a die of a sheet, a rise of level, an evolution, a heal, HP given by a game
 * master. A die rolled for a character who plays nowhere has neither id nor table: it is noted nowhere.
 */
export interface TableEvent {
  id: number | null;
  tableId: string | null;
  type: TableEventType;
  /** Seen by the game masters of the table only (a die rolled in secret). */
  secret: boolean;
  authorId: string | null;
  authorName?: string;
  characterId: string | null;
  /**
   * dice: sides, value, label; level_up: pokemon [{ label, level }]; evolution: from, to; hp: label, and for game
   * masters from, to; heal_table: count; restore: pointAt, reason, point (what made the point); item: action (add,
   * remove, give, hold, take), item, quantity, toName, pokemon; release: pokemon; pokedex: kind (seen, owned), count,
   * ptdr; encounter: action (start, flee, end, reroll, reroll_request, reroll_refused, conflict), formId, level, shiny,
   * place; capture: ball, outcome, shakes, destination, formId, level, shiny; battle: action (start, end), kind, names
   * (the characters who fight), opponent (the trainer faced), formId (the wild Pokémon), outcome; shop: action (purchase,
   * sale, purchase_cancelled, sale_cancelled), zone, shop, lines [{ item, quantity }], total; zone: zone; heal: place (center,
   * at the Centre Pokémon); pc: action (store, take, swap), formId and nickname, outFormId and outNickname (the one a swap sends to
   * the PC), item (what the one sent there gave back to the bag); scene: spoken (what a note says to
   * the players, sent by a game master). All but heal_table, restore, battle, zone, scene and most of encounter: characterName, and fromTable when it comes from another table of the character.
   */
  payload: Record<string, unknown>;
  createdAt: string;
}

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
  /** The keywords of the proposed illustrations, given by the game masters (migration 0010). */
  keywords?: Record<string, string[]>;
}

/**
 * What a game master exports of one of their tables to the spreadsheet (migration 0011): the table, and the characters
 * playing in it, whole, in the order of the list of the table.
 */
export interface TableExport {
  table: Table;
  characters: Character[];
}

/**
 * What made a restore point (migration 0011): before an evolution, a character coming, leaving or deleted, a return,
 * a Pokémon released or sent to the PC, an object given, a fight (migration 0018); after a Ball thrown.
 */
export type RestoreReason = "evolution" | "character_added" | "character_removed" | "character_deleted" | "restore"
  | "capture" | "release" | "gift" | "deposit" | "battle" | "purchase" | "sale" | "zone";

/**
 * A restore point of a table, made by the site itself around what changes it (DOCUMENT_CODAGE.md, questionnaire
 * complet): a game master of the table may go back to it. The table and the characters playing there go back: sheet,
 * team and PC, PtdR, bag, Pokédex (its « voulu » aside).
 */
export interface RestorePoint {
  id: number;
  tableId: string;
  reason: RestoreReason;
  /**
   * What tells it apart: characterName; from and to for an evolution; pointAt for a return; pokemon for a release;
   * toName, item and quantity for a gift; formId and outcome for a Ball thrown; kind, opponent and formId for a fight;
   * characterName, zone, shop, lines and total for a purchase or a sale; from and to for a change of zone.
   */
  payload: Record<string, unknown>;
  createdAt: string;
}

/**
 * A character as a restore point keeps it (migration 0019). What the point is too old to know (the badges, the
 * upgrades of the Capstick, the Téra type) is absent; the bag and the Pokédex, null.
 */
export interface PointCharacter extends Omit<Character, "items"> {
  items: BagItem[] | null;
  pokedex: Array<Pick<PokedexMark, "pokemonId" | "seen" | "owned" | "shiny">> | null;
}

/** A table and the characters playing there, at some moment. */
export interface TableState {
  scenario: Scenario;
  discoveries: string[];
  /** Null: the point is older than the migration 0021, which gives a table its zone. */
  zone?: string | null;
  /** Null: the point is older than the migration 0026, which gives a table its clock. */
  clock?: number | null;
  dayStart?: number | null;
  characters: PointCharacter[];
}

/** What a game master explores of a restore point: the table then, and now, read at the same moment. */
export interface RestorePointView {
  before: TableState;
  now: TableState;
}

/** An object a shop sells (migration 0021); null price: none yet, it is not sold. */
export interface ShopGood {
  item: string;
  price: number | null;
  /** A Pokémon sold, not an object: « Motisma », at the Métropole Igone. */
  pokemonId: string | null;
  /** Its level (migration 0022). */
  level: number | null;
  /** Its shiny version (migration 0023). */
  shiny: boolean;
}

/** An object of the bag, as a shop buys it back. */
export interface ShopBagItem extends BagItem {
  /** Never sold back. */
  unique: boolean;
  /** What this shop gives for one; null: nothing. */
  price: number | null;
  /** This shop gives more than its price for it (S29). */
  bonus: boolean;
}

/** A basket bought or sold (migration 0021). */
export interface ShopOperation {
  id: number;
  tableId: string;
  characterId: string;
  characterName: string;
  zone: string;
  shop: string;
  kind: "purchase" | "sale";
  /** `price`: that of one; `crafted`: made at the workshop; `level`: a Pokémon. */
  lines: Array<{ item: string; quantity: number; price: number; crafted?: boolean; level?: number }>;
  total: number;
  createdAt: string;
  cancelledAt: string | null;
  /** « restore »: the table went back to a restore point made before it. */
  cancelReason: "cancel" | "restore" | null;
  /** The reader may cancel it: a game master of the table, or the player as long as the character is in the shop. */
  cancellable: boolean;
}

/** A character in a shop, as the one who plays or leads it reads it (migration 0021). */
export interface ShopVisit {
  id: string;
  tableId: string;
  characterId: string;
  characterName: string;
  zone: string;
  shop: string;
  /** Still in the shop: its window not closed, nor the table gone to another zone. */
  open: boolean;
  /** In a fight of the table: nothing is bought nor sold until its end (migration 0022). */
  fighting: boolean;
  ptdr: number;
  /** Nobody buys nor sells while no game master of the table is connected: seen on the site less than an hour ago. */
  masterOnline: boolean;
  bag: ShopBagItem[];
  /** What was bought and sold since the character came in, the latest first. */
  operations: ShopOperation[];
}

/** What was bought and sold at a table, as the reader may know it: all of it for a game master, their own for a player. */
export interface TableShopping {
  masterOnline: boolean;
  operations: ShopOperation[];
  /** The characters in a fight of the table, who enter no shop (migration 0022). */
  fighting: string[];
}

/** Why the PtdR of a character changed. */
export type PtdrReason = "creation" | "opening" | "master" | "battle" | "title" | "pokedex" | "purchase" | "sale" | "purchase_cancelled"
  | "sale_cancelled" | "restore" | "other";

/** A line of the journal of the PtdR of a character (S30, migration 0021): their sum is its balance. */
export interface PtdrLine {
  id: number;
  amount: number;
  /** The balance after it. */
  balance: number;
  reason: PtdrReason;
  /**
   * note for master and battle; title for title; kind (seen, owned) and count for pokedex; zone, shop and lines for what
   * was bought or sold; pointAt for restore.
   */
  detail: Record<string, unknown>;
  tableName: string | null;
  authorName: string | null;
  createdAt: string;
}

/** Where a wild Pokémon is met in a zone: tall grass, visible, in the water (migration 0011). */
export type EncounterPlace = "herbes" | "visible" | "eau";

/** A Ball thrown, as the whole table sees it: never the roll (migration 0011, slice 1). */
export interface BallThrow {
  /** Its number in the encounter. */
  n: number;
  ball: string;
  outcome: "captured" | "failed";
  /** How many times the Ball shakes, 1 to 3, before it closes or opens. */
  shakes: number;
  characterId: string;
  characterName: string;
  /** Where the Pokémon caught went: the team, the PC, or a closed Ball. */
  destination: "team" | "pc" | "closed-ball" | null;
  at: string;
}

/** The object a wild Pokémon left, in the bag of a character (migration 0021); null: its zone has none. */
export interface Loot {
  item: string | null;
  characterId?: string;
  characterName?: string;
}

/**
 * The encounter of a table (migration 0011, slice 1): the wild Pokémon a game master drew. The players see its HP as
 * a share; the game masters in numbers too, with the bonus of capture and « wants to join the team ».
 */
export interface Encounter {
  id: string;
  tableId: string;
  zone: string;
  place: EncounterPlace;
  /** « jour », « nuit », or empty: day and night alike. */
  period: string;
  /** « printemps-ete », « automne-hiver », or empty: every season alike. */
  season: string;
  formId: string;
  level: number;
  sex: PokemonSex | null;
  shiny: boolean;
  types: string[];
  /** Legendary, Mythical or Paradox: impossible to catch before the last upgrade of the Capstick. */
  restricted: boolean;
  status: string | null;
  /** Turns elapsed, for the Chrono Ball. */
  turns: number;
  /** It was attacked: the Rapide Ball lost its bonus. */
  attacked: boolean;
  /** After a failed Ball: the game master says what the Pokémon does before the Balls ready are thrown. */
  awaiting: boolean;
  /** The character whose player asked for another encounter. */
  rerollRequest: string | null;
  throws: number;
  lastThrow: BallThrow | null;
  /** The Balls made ready in this turn, still in the bags: the game master chooses the order they are thrown in. */
  throwRequests?: ThrowRequest[];
  /** The Balls thrown in the last turn the game master threw, in order (the last one is `lastThrow`). */
  turnThrows?: BallThrow[];
  /** What Sapereau or Excavarenne already gave in trade, in order (migration 0015). */
  bartered?: string[];
  /** Caught: the Pokémon that joined its trainer (its player may give it a nickname). */
  capturedPokemonId?: string | null;
  /**
   * The reader sees the types: a game master; a player whose active character at the table saw (or scanned) or owns
   * the species. Otherwise `types` is empty.
   */
  typesKnown?: boolean;
  state: "active" | "captured" | "fled" | "ended";
  capturedBy: string | null;
  capturedByName: string | null;
  /** The character the game master made meet it (migration 0020); none: drawn for the whole table. */
  metBy?: string | null;
  metByName?: string | null;
  /** Where on the map who searched the tall grass stood (migration 0028); null: the map chooses a place. */
  spot?: MapSpot | null;
  /** The first one in the tall grass of a Route: running away from it takes who met it back where they came from (0028). */
  mandatory?: boolean;
  /** The one in sight on the map that was approached (migration 0029). */
  visibleId?: string | null;
  /** It ate a Baie Nanab, which its bonus counts; the level of the Capstick that took control of it (migration 0030). */
  fed?: boolean;
  capstick?: number | null;
  /** The object on the ground that it was: what it leaves once beaten or caught (0030). */
  carries?: string | null;
  /** What it left once beaten or caught; null: nobody has it yet. */
  loot?: Loot | null;
  /** Its HP as the reader may know them (S14, migration 0019): a share, or a word for a beginner. */
  hpPercent?: number;
  hpWord?: string;
  createdAt: string;
  endedAt: string | null;
  /** For a game master and an expert. */
  hp?: number | null;
  maxHp?: number | null;
  bonus?: number;
  wantsToJoin?: boolean;
}

/** An encounter chosen by a game master instead of the dice (migration 0020): who meets which Pokémon, and where. */
export interface ChosenEncounter {
  characterId: string;
  zone: string;
  place: EncounterPlace;
  formId: string;
  level: number;
  sex: PokemonSex;
  shiny: boolean;
  types: string[];
  restricted: boolean;
}

/** The fight a game master starts from the encounters of a table: the characters who take part, and the wild Pokémon they face. */
export interface FightLaunch {
  tableId: string;
  /** None: the fight that goes on against these encounters, to lead it. */
  characters: string[];
  encounters: string[];
}

/** A Ball made ready by a character in this turn: it leaves the bag only when the game master throws it. */
export interface ThrowRequest {
  characterId: string;
  characterName: string;
  ball: string;
  at: string;
}

/** A Ball made ready: what the player is told, and the encounter. */
export interface ThrowResult {
  outcome: "requested";
  message: string;
  encounter: Encounter;
}

/** The Balls ready, thrown by the game master in their order: the throws, the Pokémon caught if one was. */
export interface ThrowsResolved {
  throws: BallThrow[];
  pokemon: OwnedPokemon | null;
  encounter: Encounter;
}

/** An object named by a game master of a table out of the list of the site, with its pocket (migration 0012). */
export interface TableItem {
  item: string;
  category: string;
}

/** What a game master changes in the encounter of the table; what is left out stays. hp null: at their most. */
export interface EncounterChanges {
  level?: number;
  hp?: number | null;
  status?: string | null;
  turns?: number;
  attacked?: boolean;
  bonus?: number;
  wantsToJoin?: boolean;
}

/**
 * What follows in an encounter: a player asks for another one; a game master gives it or refuses it, or says what the
 * wild Pokémon does after a failed Ball (stays, attacks, flees), or ends the encounter.
 */
export type EncounterAction = "stay" | "attack" | "flee" | "end" | "escape" | "reroll" | "refuse_reroll" | "request_reroll" | "scan";

/** A fight of a table: against a wild Pokémon, against a trainer, or a duel with a champion of the arena. */
export type BattleKind = "rencontre" | "dresseur" | "duel";

/**
 * What the browser of the game master saves of a fight each time it changes (migration 0018): the base plays nothing of
 * it, it keeps the fight and shows each member of the table what they may see (domain/combat/sharedBattle.ts).
 */
export interface BattleSave {
  /** The step that the players choose for (`stepOf`). */
  step: string;
  /** The whole fight, which only a game master reads again. */
  state: unknown;
  shown: ShownBattle;
  /** What each character may choose, by its identifier. */
  orders: Record<string, FightOrders>;
  /** The screen that plays it. */
  writer: string;
  /** The last choice of each character already played: what was chosen since stays. */
  used?: Record<string, number>;
}

/** A fight a game master starts. */
export interface BattleDraft {
  kind: BattleKind;
  /** The trainer or the champion faced; empty against a wild Pokémon. */
  title: string;
  /** The encounters it brings together (migration 0030), and the first of them, which a base of before only knows. */
  encounterId: string | null;
  encounterIds?: string[];
  characters: string[];
  save: BattleSave;
}

/** A fight of the table as one of its members follows it. */
export interface SharedBattle {
  id: string;
  tableId: string;
  kind: BattleKind;
  title: string;
  /** As in `BattleDraft`; see `encountersOf`. */
  encounterId: string | null;
  encounterIds?: string[];
  /** Every character who fights, then those of the reader. */
  characters: string[];
  mine: string[];
  step: string;
  version: number;
  /** What changes with the fight or with the reader: sent back to receive `shown` and `orders` only when they changed. */
  seal: string;
  ended: boolean;
  createdAt: string;
  /** Who chose for this step, and who has a Ball ready for the wild Pokémon, which stands for their turn. */
  chosen: string[];
  balls: string[];
  /** Their own choices; every one for a game master. `rev` changes with each choice. */
  choices: Array<{ character: string; rev: number; choice: PlayerChoice }>;
  shown?: SeenBattle;
  /** What their characters may choose. */
  orders?: Record<string, FightOrders>;
  /** For a game master: the screen that plays it; whether it is no longer shared. */
  writer?: string;
  closed?: boolean;
}

/** A whole fight, for the game master who goes on with it. */
export type LoadedBattle = Pick<SharedBattle, "id" | "tableId" | "kind" | "title" | "encounterId" | "encounterIds" | "characters" | "step" | "version" | "ended">
  & { writer: string; closed: boolean; state: unknown };

/**
 * A meal cooked at the camping (slice 9): one food of the bag, the effects of the spice (one Épice bonus of the bag for
 * each, demand of 28/12/2026; none: the meal gives back HP only), the score of the game.
 */
export interface CampMeal {
  food: string;
  effects: string[];
  score: number;
}

/** A meal proposed to a game master, since `at`. */
export interface CampRequest extends CampMeal {
  at: string;
}

/**
 * The spice of the Pokémon of a character until its next camping: +`bonus` % on each of its `effects`. `effect` tells
 * them in one text (« Attaque, Vitesse »; « Tout » for the six): all a spice of before the boxes of the pot holds.
 */
export interface Spice {
  effect: string;
  effects?: string[];
  bonus: number;
  food: string;
  score: number;
  at: string;
}

/** What a game master of a table may change in a character playing there; what is left out stays. */
export interface CharacterChanges {
  sheet?: CharacterSheet;
  ptdr?: number;
  expertise?: Expertise;
  nuzlocke?: boolean;
  title?: string | null;
  capstick?: boolean;
  capstickUpgrades?: number;
  badges?: string[];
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
  /** False when a game master of the table turned off the rise of the whole team for this player (questionnaire 80). */
  teamLevelUp?: boolean;
}

/** A table left without a game master, as the game masters of the site see it in the list of those to take over. */
export interface MasterlessTable {
  id: string;
  name: string;
  /** The names of its players. */
  members: string[];
}

/** How the base statistics are drawn in a sheet. */
export type StatsView = "bars" | "radar";

/** What a user chose on the site, and the Pokémon they want. Kept for each account. */
export interface UserSettings {
  theme?: "light" | "dark";
  /** Colour of the site: "#rrggbb" or "rainbow" (see src/palette.ts). */
  color?: string;
  /** Spoiler mode; without a choice it depends on the role (see PokedexScreen). */
  spoilers?: SpoilerMode;
  /** How the base statistics are drawn in a sheet: bars (default) or a radar. */
  statsView?: StatsView;
  /**
   * Identifiers of the Pokémon the user wants: their Poké Ball is blue in the Pokédex. Those of their characters are
   * « possédés » (red); the former marks « capturé » of the site are given up (questionnaire 71).
   */
  wanted?: string[];
  /** Keys of the phobias the user ticked (src/data/phobias.ts): the artworks of those Pokémon are blurred. */
  phobias?: string[];
  /** Identifiers of the Pokémon whose blurred artwork the user cleared with a click. */
  revealed?: string[];
  /** Other fears the user wrote down themselves, listed as "Autre : …" with the phobias. */
  customPhobias?: string[];
  /** True once the user answered the invitation to make a first character (or put it off). */
  characterIntroDone?: boolean;
  /** The buttons that are only an emoji: shown so (default), or written with their name (questionnaire 69). */
  buttonLabels?: ButtonLabels;
  /** The size of the texts, in percent: one of those of src/preferences.ts (100 by default). */
  fontSize?: number;
  /** The volume of the sounds, from 0 (none) to 100 (default). */
  volume?: number;
  /** How the Pokémon of a sheet are shown, for this user (demands of 27 and 29/12/2026): B by default. */
  teamCard?: TeamCardLayout;
  /** The strip that goes from a Pokémon of the team to another (demand of 29/12/2026): none by default. */
  teamStrip?: TeamStrip;
  /** How the statistics show on the sheets of the team: the table by default. */
  teamStats?: TeamStatsView;
  /**
   * The widths of the three columns of the Pokédex (habitats, list, sheet), as a ratio, set by hand by this user
   * (demand of 27/12/2026); the site's own when none.
   */
  pokedexColumns?: PokedexColumns;
  /** The letters that heat and cool the pot of the camping (demand of 29/12/2026): E and D by default, or Q and D. */
  cookingLetters?: CookingLetters;
  /** The arrows that heat and cool the pot: ↑ and ↓ by default, or ← and →. */
  cookingArrows?: CookingArrows;
  /** How the PC of a character shows (questionnaire 120): a list by default, or its Pokémon walking about. */
  pcView?: PcView;
  /** Those that walk about: their illustrations by default, or their emojis. */
  pcPictures?: boolean;
  /** « Toujours effectuer ce choix » (31/12/2026): what a Pokémon sent to the PC holds stays with it, or goes back to the bag; asked when none. */
  pcHeldItem?: PcHeldItem;
  /** How the Pokémon chosen in the window of the PC are shown, whatever the sheets of the characters do (01/01/2027): « Façon jeu » by default. */
  pcCard?: TeamCardLayout;
  pcStats?: TeamStatsView;
}

export type PcView = "list" | "walk";
export type PcHeldItem = "keep" | "bag";

export type CookingLetters = "ED" | "QD";
export type CookingArrows = "vertical" | "horizontal";

/** Three widths in proportion, each above 0. */
export type PokedexColumns = [number, number, number];

/**
 * B: compact cards; C: a card to collect; D: a list, a line for each Pokémon; then as the summary of the games, as a
 * table that compares the team, and as dense sheets.
 */
export type TeamCardLayout = "B" | "C" | "D" | "jeu" | "tableau" | "fiches";
/** The strip over (or beside) the sheet of the Pokémon chosen in it; none: every sheet follows the other. */
export type TeamStrip = "aucun" | "ligne" | "colonne" | "pastilles" | "jeu";
export type TeamStatsView = "tableau" | "barres" | "radar";

export type ButtonLabels = "emoji" | "label";

/**
 * What the Pokédex keeps back: "hidden" leaves out the artworks of the lists, the Mega and Gigantamax forms and the
 * tab of Sinnoh; "thumbnails" does the same but shows the artworks of the lists; "shown" keeps nothing back.
 */
export type SpoilerMode = "hidden" | "thumbnails" | "shown";

/**
 * What a change of a species gives it, for the whole site once a game master applied it (migration 0011): what is left
 * out stays as the Pokédex says. `baseStats`: HP, Attack, Defense, Special Attack, Special Defense, Speed.
 */
/** What a species evolves into, as game masters changed it: the Pokémon, the level (null: not by a level) and how. */
export interface SpeciesEvolution {
  to: string;
  level: number | null;
  condition: string | null;
}

export interface SpeciesChanges {
  types?: string[];
  /** null: no talent. */
  ability?: string | null;
  description?: string | null;
  baseStats?: number[];
  /** What it evolves into, instead of what the Pokédex says (migration 0011); empty: it does not evolve. */
  evolutions?: SpeciesEvolution[];
}

/** A change of a species carried by a proposal: the identifier of the Pokémon in the Pokédex, and what changes. */
export interface SpeciesChange {
  pokemonId: string;
  changes: SpeciesChanges;
}

/** Where a proposal stands: waiting for a game master, validated, done (S24) or refused by one. */
export type SuggestionStatus = "pending" | "accepted" | "done" | "refused";

/** The optional category of a proposal (§13, questionnaire 130). */
export type SuggestionCategory = "bug" | "site" | "regle" | "pokedex" | "autre";

/** Where the page was when a block of HTML was taken: what the game masters read to find it again. */
export interface CaptureContext {
  theme?: string;
  color?: string;
  window?: string;
  language?: string;
  version?: string;
  /** The classes and the style of the root element at that moment (theme, palette), for the preview. */
  rootClass?: string;
  rootStyle?: string;
}

/** An entry of the journal joined to a proposal: what the user did, without who they are. */
export interface JournalExtractEntry {
  time?: string;
  kind: "action" | "erreur" | "info";
  message: string;
  details?: string;
}

/**
 * What a proposal carries (questionnaire 130): an image by its address, an image sent as a file (`file`: its
 * identifier once saved; `data`: its WebP or JPEG in base64 before), a block of HTML taken in the mode of inspection,
 * or an extract of the journal. The players read only the images.
 */
export type SuggestionAttachment =
  | { kind: "image"; url: string }
  | { kind: "image"; file: string; hidden?: boolean; reports?: number }
  | { kind: "image"; data: string }
  | { kind: "html"; html: string; page?: string; address?: string; context?: CaptureContext; capturedAt?: string }
  | { kind: "journal"; entries: JournalExtractEntry[] };

/** An image sent with a proposal, as the base gives it: nothing but to the game masters once hidden. */
export interface SuggestionImage {
  data: string | null;
  hidden: boolean;
  reports: number;
}

/** What the box sends besides the text: the category, the attachments and the key of the author's browser. */
export interface SuggestionExtras {
  category: SuggestionCategory | null;
  attachments: SuggestionAttachment[];
  authorKey: string | null;
}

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
  /** For a game master only: the change of a species it carries, accepted by « Appliquer » (migration 0011). */
  speciesChange?: SpeciesChange | null;
  /** When a game master applied its change of a species to the whole site; null: not applied. */
  appliedAt?: string | null;
  category?: SuggestionCategory | null;
  /** When its author (their browser, by its key) last changed it; null: never. */
  editedAt?: string | null;
  /** Its attachments: the images for everyone, the blocks of HTML and the extracts of the journal for game masters. */
  attachments?: SuggestionAttachment[];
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
