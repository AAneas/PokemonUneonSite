import type {
  AppUser, BagItem, BattleDraft, BattleSave, CampMeal, CapstickAction, Character, CharacterChanges, CharacterSheet, ChosenEncounter, Encounter, EncounterAction, EncounterChanges, EncounterPlace, GroundTaken, IllustrationFile, IllustrationList, ItemChoice,
  LoadedBattle, MapMove, MapSpot, MapWeather, MasterlessTable, OwnedPokemon, PasswordResetRequest, PokedexMark, PokemonChanges, PseudonymeLookup, PtdrLine, RestorePoint, RestorePointView, SavedZoneMap, Scenario, SceneNote, SceneNoteDraft, SharedBattle, ShopGood, ShopOperation, ShopVisit,
  SpeciesChanges, Suggestion, TableShopping,
  SuggestionCategory, SuggestionExtras, SuggestionImage, SuggestionReaction, SuggestionStatus, Table, TableCharacter, TableEvent, TableExport, TableItem, TableMap, TableMembership, ThrowResult, ThrowsResolved, UserSettings,
} from "../types";
import type { PlayerChoice } from "../domain/combat/sharedBattle";
import type { ZoneMap } from "../domain/map/zoneMap";
import type { Trader } from "../domain/rules/barter";
import type { TradeKind, TradeLine } from "../domain/rules/shop";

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
  /** For a game master of the table: the zone it is in from now on (migration 0021); a restore point comes first. */
  setTableZone(tableId: string, zone: string): Promise<Table>;
  /**
   * For a game master of the table: its clock from now on (migration 0026; src/domain/rules/clock.ts). Null: the hour stays, and the time
   * proposed goes away. Either way, those who rested at the camp are done.
   */
  setTableClock(tableId: string, clock: number | null): Promise<Table>;
  /** For a game master of the table: the hour its game day changes at, 0 (midnight) or 6 (migration 0026). Its clock stays what it is. */
  setTableDayStart(tableId: string, hour: number): Promise<Table>;
  /**
   * For a game master of the table (migration 0011): the table and the characters playing in it, whole, for the export
   * to the spreadsheet. The button is hidden behind the Konami code; the refusal of anyone else is here.
   */
  exportTable(tableId: string): Promise<TableExport>;
  /**
   * For a game master of the table (migration 0011): its restore points, the latest first. The site makes them by
   * itself, before what changes the table (an evolution; a character coming, leaving or deleted; a return), and keeps
   * the last 50.
   */
  listRestorePoints(tableId: string): Promise<RestorePoint[]>;
  /** A game master of the table explores one of them (migration 0019): the table then and now. Nothing changes. */
  viewRestorePoint(pointId: number): Promise<RestorePointView>;
  /** A game master of the table deletes one of them, which the page confirms first (migration 0020). */
  deleteRestorePoint(pointId: number): Promise<void>;
  /**
   * A game master of the table goes back to one of its restore points, which the page confirms first: the table and
   * the characters playing there become those of the point (sheet, team and PC, PtdR, bag, Pokédex but its « voulu »);
   * the return is noted in its journal. Gives the table.
   */
  restoreTable(pointId: number): Promise<Table>;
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
  /**
   * Rolls a die from the sheet of a character (migration 0010): in front of `tableId`, a table where it plays; in
   * secret for a game master of that table only. Without a table, for a character who plays nowhere: noted nowhere.
   */
  rollDice(tableId: string | null, characterId: string, sides: number, label: string, secret: boolean): Promise<TableEvent>;
  /** The journal of the tables of the user (of one only with `tableId`) after the event `after`: the last 100 at most. */
  listTableEvents(after: number, tableId: string | null): Promise<TableEvent[]>;
  /**
   * The whole team rises by one level (`delta` 1: its player or a game master of one of its tables), or goes back
   * down by one (-1: a game master only). The HP keep their share of the most HP (questionnaire 68).
   */
  levelUpTeam(tableId: string | null, characterId: string, delta: 1 | -1, labels: Record<string, string>): Promise<Character>;
  /**
   * Its player, or a game master of the table where the character plays, changes the order of its team: `order` gives
   * every Pokémon of the team, the first first (migration 0015, demand of 28/12/2026). Not noted in the journal.
   */
  reorderTeam(tableId: string | null, characterId: string, order: readonly string[]): Promise<Character>;
  /** A game master of a table where the character plays gives a Pokémon a precise level, noted in the journal. */
  setPokemonLevel(tableId: string, pokemonId: string, level: number, label: string): Promise<OwnedPokemon>;
  /**
   * One Pokémon of the team rises by one level (migration 0015, demand of 28/12/2026): its player, unless a game master
   * turned the rise of their team off, or a game master of one of its tables. Noted as a rise, which a game master undoes.
   */
  levelUpPokemon(tableId: string | null, pokemonId: string, label: string): Promise<OwnedPokemon>;
  /**
   * Larveyette, Couverdure and Manternel take the form of the season, for every character (migration 0015, demand of
   * 28/12/2026): asked when the site opens; nothing is written when they already have it.
   */
  applySeason(): Promise<void>;
  /** A game master of the table undoes a rise of its journal: each Pokémon still at that level goes back down by one. */
  undoLevelUp(eventId: number): Promise<Character>;
  /** Its player: only within its line, once the level is reached; a game master of one of its tables: freely. */
  evolvePokemon(tableId: string | null, pokemonId: string, formId: string, from: string, to: string): Promise<OwnedPokemon>;
  /** A game master of the table heals the whole team of a character: HP at their most, no status. */
  healTeam(tableId: string, characterId: string): Promise<Character>;
  /** A game master heals the teams of every character of the table; gives their count. */
  healTable(tableId: string): Promise<number>;
  /** A game master of the table gives a Pokémon precise HP (null: at their most). */
  setPokemonHp(tableId: string, pokemonId: string, hp: number | null, label: string): Promise<OwnedPokemon>;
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
  /** A game master gives a proposed illustration its keywords (they replace the others); gives them as kept. */
  setIllustrationKeywords(ref: string, keywords: string[]): Promise<string[]>;
  /** A game master of the table lets one of its players raise their whole team, or not (questionnaire 80). */
  setTeamLevelUp(tableId: string, userId: string, allowed: boolean): Promise<void>;
  /** A game master of the table ticks or clears one of its discoveries: « sinnoh », « S704 » or « U328K ». */
  setTableDiscovery(tableId: string, key: string, on: boolean): Promise<Table>;
  /**
   * Motisma changes its form out of a fight (its player, or a game master of a table where it plays): the moves of
   * the form left are kept, and those kept for the new one come back; else `moves`.
   */
  changePokemonForm(tableId: string | null, pokemonId: string, formId: string, moves: string[]): Promise<OwnedPokemon>;
  // The Pokédex of each character and the bag (migration 0011, questionnaires 70 to 79).
  /** The Pokédex of each character of the account (not the NPCs): seen by its player only, not even a game master. */
  loadPokedex(): Promise<Record<string, PokedexMark[]>>;
  /** Marks a Pokémon as wanted, or no longer, for a character of the account; null: for all its characters. */
  setPokedexWanted(characterId: string | null, pokemonId: string, wanted: boolean): Promise<void>;
  /** A game master of a table where the character plays adds objects to its bag, or takes some out (`quantity` < 0). */
  addItem(tableId: string, characterId: string, item: string, quantity: number): Promise<BagItem[]>;
  /** A game master of the table puts an object of no list in a pocket of the bag, for this table (migration 0012). */
  setItemPocket(tableId: string, item: string, category: string): Promise<void>;
  /** The objects of no list the game masters of the table named, with their pockets (migration 0012). */
  listTableItems(tableId: string): Promise<TableItem[]>;
  /** The player gives objects of the bag to another character of the table, an NPC too; a restore point comes first. */
  giveItem(tableId: string, characterId: string, item: string, quantity: number, toCharacterId: string): Promise<BagItem[]>;
  /**
   * Its player, or a game master of a table where it plays, uses an object of the bag, on a Pokémon of the team or not
   * (migration 0013): the CT, the lures and the rare objects stay in the bag, the others leave it. Cares, Rappels,
   * berries of status and Super Bonbon do what they say; a stone makes the Pokémon evolve (`choice.to`), a CT teaches
   * its move (`choice.forget`: the move left beyond four), a vitamin raises a statistic, the Bracelet Téra takes the
   * type of a badge (`choice.type`). Gives the character.
   */
  applyItem(tableId: string | null, characterId: string, item: string, pokemonId: string | null, label: string, choice?: ItemChoice): Promise<Character>;
  /**
   * Its player, or a game master of a table where it plays, makes an object with the Atelier Pokéball of the bag
   * (migration 0013): the ingredients of the way chosen (`option`, from 1, src/data/workshop.ts) leave the bag, the
   * object enters it. Gives the character.
   */
  craftItem(tableId: string | null, characterId: string, result: string, option: number): Promise<Character>;
  /** Makes a Pokémon hold an object of the bag (the one it held goes back to the bag); null: takes it back. */
  holdItem(tableId: string | null, pokemonId: string, item: string | null, label: string): Promise<OwnedPokemon>;
  /** The player releases a Pokémon, after a restore point; what it held goes back to the bag. Gives the character. */
  releasePokemon(tableId: string | null, pokemonId: string, label: string): Promise<Character>;
  /**
   * At the Centre Pokémon of the zone of the table (migration 0024), the team of a character gets all its HP back and loses its
   * statuses, for its player or a game master of the table: free, out of any fight, while a game master is connected.
   */
  healAtCenter(tableId: string, characterId: string): Promise<Character>;
  /**
   * Sends a Pokémon to the PC, from the team or in its closed Ball (migration 0024): there too, or anywhere with the Capstick, a
   * game master connected all the same; for an NPC, anywhere. What it holds stays with it, or goes back to the bag (`toBag`). Gives
   * the character.
   */
  storePokemon(tableId: string | null, pokemonId: string, toBag: boolean): Promise<Character>;
  /**
   * Takes a Pokémon of the PC in the team: the last of it, or in the place of `insteadOf`, which goes to the PC (`toBag`: without
   * what it holds). Away from a Centre Pokémon, with the Capstick of the Centre Ranger 8 only.
   */
  takePokemon(tableId: string | null, pokemonId: string, insteadOf: string | null, toBag: boolean): Promise<Character>;
  /**
   * Puts the Pokémon of the PC in another order (migration 0024): `order` gives them all, but those in a closed Ball. Its player, or
   * a game master of the table where the character plays, anywhere, as the order of the team. Not noted in the journal.
   */
  orderPc(tableId: string | null, characterId: string, order: readonly string[]): Promise<Character>;
  // The simple capture (migration 0011, slice 1).
  /**
   * A game master of the table starts an encounter: a wild Pokémon drawn by the database for the place and the hour of the table
   * (migration 0026). With `type`, the Capstick makes the Pokémon of this type more likely (migration 0016): one of the types of the
   * badges of a character of the table who has the Capstick. `characterId`: who meets it (migration 0030), instead of the encounter it
   * still had; none: the whole table. Refused for a character who fights.
   */
  startEncounter(tableId: string, zone: string, place: EncounterPlace, type?: string | null, characterId?: string | null): Promise<Encounter>;
  /** A game master chooses the Pokémon met and the character who meets it (migration 0020): its encounter from then on. */
  startChosenEncounter(tableId: string, chosen: ChosenEncounter): Promise<Encounter>;
  /** The zones the table already met wild Pokémon in (migration 0017). */
  tableZones(tableId: string): Promise<string[]>;
  // The map of the zone of a table (migration 0028; src/domain/map/zoneMap.ts).
  /** Who stands where, for the members of the table. */
  tableMap(tableId: string): Promise<TableMap>;
  /**
   * Moves characters on the map of `zone`, refused once the table left it. A player: their own, while a game master is connected, out
   * of a fight, of their encounter (migration 0029) and of the camp. A game master: anyone, several at once; an NPC without a spot leaves the map.
   */
  moveOnMap(tableId: string, zone: string, moves: MapMove[]): Promise<TableMap>;
  /**
   * A character searches the tall grass where it stands: its encounter from then on. Its player, as they move it, or a game master; not
   * while it already has one (migration 0030; before it, one at a time for the whole table). `type`: sought with its Capstick, as
   * `startEncounter`. `from`: where it came from, and goes back to when it runs away (« escape ») from its first encounter, on a Route,
   * which a Repousse spares it.
   */
  searchGrass(tableId: string, characterId: string, zone: string, spot: MapSpot, type?: string | null, from?: MapSpot | null): Promise<Encounter>;
  /**
   * A character approaches a Pokémon in sight (`TableMap.pokemon`), and stands at `spot` from then on: its encounter (migration 0029).
   * The same people and the same moment as `searchGrass`, and only while nobody meets this Pokémon; without a character, a game master
   * starts it for the whole table. Beaten, caught or fled, the Pokémon is no longer there; otherwise it stays, as hurt as it is.
   */
  approachPokemon(tableId: string, pokemonId: string, characterId: string | null, spot: MapSpot | null): Promise<Encounter>;
  /**
   * A character takes the object on the ground (migration 0030), and stands at `spot` from then on: in its bag; or, once in ten, it is
   * the Pokémon that looks like it, and the encounter of the character: beaten or caught, it leaves the object.
   */
  takeGround(tableId: string, groundId: string, characterId: string, spot: MapSpot): Promise<GroundTaken>;
  /** A Baie Nanab of the bag of a character, out of a fight, to a Pokémon in sight or to that of an encounter: +15 to its capture, once (0030). */
  feedPokemon(tableId: string, characterId: string, targetId: string): Promise<TableMap>;
  /** The Capstick on a Pokémon in sight (0030); `characterId` for « try » and « stop » only. */
  capstickPokemon(tableId: string, pokemonId: string, action: CapstickAction, characterId?: string | null): Promise<TableMap>;
  /** A Pokémon of the team that knows Doux Parfum makes one more come in sight, out of a fight (0030); `label`: its name, for the journal. */
  sweetScent(tableId: string, characterId: string, pokemonId: string, label: string): Promise<TableMap>;
  /** A player scans a Pokémon on the field of a fight: « vu » for the character they play at the table. Gives its species. */
  scanFighter(battleId: string, fighterId: string): Promise<string>;
  /** As `scanFighter`, for a Pokémon in sight on the map (migration 0029). */
  scanPokemon(pokemonId: string): Promise<string>;
  /** For a game master of the table: the weather of the zone; null: none. */
  setTableWeather(tableId: string, weather: MapWeather | null): Promise<Table>;
  /** For a game master of the table: whether it already went to a zone. The one it is in stays visited. */
  setZoneVisited(tableId: string, zone: string, visited: boolean): Promise<Table>;
  /** The map its game masters keep for a zone; `map` null: that of the site. */
  zoneMap(tableId: string, zone: string): Promise<SavedZoneMap>;
  /**
   * A game master of the table keeps this map for the zone; null: back to that of the site. `version`: that of the map they opened,
   * 0 for that of the site; refused (NOTE_MOVED_ON) when another game master wrote it since.
   */
  saveZoneMap(tableId: string, zone: string, map: ZoneMap | null, version: number): Promise<SavedZoneMap>;
  /**
   * The encounters of the table, from the oldest to the newest: the last one of each character, and that of the whole table, going on or
   * ended a few minutes ago (migration 0030; before it, one at most).
   */
  listEncounters(tableId: string): Promise<Encounter[]>;
  /** The last of them, the current ones first; null: none. */
  getTableEncounter(tableId: string): Promise<Encounter | null>;
  /** A game master changes a current encounter of the table. */
  updateEncounter(encounterId: string, changes: EncounterChanges): Promise<Encounter>;
  /** What follows in the encounter (see `EncounterAction`); a new encounter for « reroll ». */
  encounterAction(encounterId: string, action: EncounterAction): Promise<Encounter>;
  /**
   * Trades a Baie Nanab of the bag of a character against an object Sapereau or Excavarenne offers (migration 0015,
   * slice 14): its player, or a game master of the table.
   */
  barter(encounterId: string, characterId: string, item: string): Promise<Encounter>;
  /**
   * The same trade without an encounter (migration 0015, demand of 28/12/2026): the Sapereau and Excavarenne of the
   * market belong to trainers, they are no wild Pokémon. A game master of a table where the character plays trades a
   * Baie Nanab of its bag against an object of the offer of the merchant. Gives the bag.
   */
  marketBarter(tableId: string, characterId: string, trader: Trader, item: string): Promise<BagItem[]>;
  /**
   * Proposes to a game master the meal cooked at the camping (migration 0015, slice 9): its player, or a game master of
   * the table. The bag needs the Tente, the food and one Épice bonus for each effect of the spice; nothing leaves it
   * before a game master validates. A new meal replaces the one waiting.
   */
  proposeCamp(tableId: string, characterId: string, meal: CampMeal): Promise<Character>;
  /**
   * A game master of a table where the character plays validates or refuses its meal: validated, the food and the
   * Épices bonus leave the bag, the Pokémon of the team regain HP and get the spice until the next camping.
   */
  answerCamp(tableId: string, characterId: string, accept: boolean): Promise<Character>;
  /**
   * Makes a Ball of the bag of a character ready for the wild Pokémon: its player, or a game master of the table. It
   * leaves the bag only when the game master throws it. `moves`: those of the Pokémon at its level, should it be caught.
   */
  throwBall(encounterId: string, characterId: string, ball: string, moves: string[]): Promise<ThrowResult>;
  /** Takes back a Ball made ready, before it is thrown: the player of the character, or a game master. */
  cancelThrow(encounterId: string, characterId: string): Promise<Encounter>;
  /**
   * A game master throws the Balls ready in the order of `order` (identifiers of characters): one after the other
   * until the Pokémon is caught. The database rolls each d100, which nobody sees.
   */
  resolveThrows(encounterId: string, order: string[]): Promise<ThrowsResolved>;
  /**
   * The object a wild Pokémon beaten or caught leaves (migration 0021): the base draws it, and puts it at once in the bag
   * of this character. A game master of the table; once for each encounter, a second call changes nothing. A Pokémon
   * caught out of a fight leaves it by itself.
   */
  giveDrop(encounterId: string, characterId: string): Promise<Encounter>;
  // The fights followed by the players on their own screen (migration 0018).
  /**
   * A game master of the table starts a fight, or several duels at once: a restore point is made first, and the fights
   * these characters still had are no longer shared. Gives the identifier and the version of each, in order.
   */
  startBattles(tableId: string, battles: BattleDraft[]): Promise<Array<{ id: string; version: number }>>;
  /**
   * Saves a fight as the screen of the game master just played it; gives its new version. Refused when another screen went
   * on with it since `version` (BATTLE_MOVED_ON), and once it is no longer shared (BATTLE_OVER).
   */
  saveBattle(battleId: string, version: number, save: BattleSave): Promise<number>;
  /** The game master no longer shares it. */
  closeBattle(battleId: string, version: number): Promise<void>;
  /**
   * The fights of the table going on, and those that ended a few minutes ago: what the reader may see of them. `known`:
   * the seal of those already read, by identifier; one that did not change comes without `shown` nor `orders`.
   */
  listBattles(tableId: string, known: Record<string, string>): Promise<SharedBattle[]>;
  /** A whole fight, for a game master of the table who goes on with it. */
  loadBattle(battleId: string): Promise<LoadedBattle>;
  /**
   * What the player of a character chose for the step of the fight; null: they take it back. A game master of the table
   * may choose for them. Gives the number of the choice.
   */
  chooseInBattle(battleId: string, characterId: string, step: string, choice: PlayerChoice | null): Promise<number | null>;
  /**
   * A character enters a shop of the zone of its table (migration 0021), for its player or a game master of the table: the
   * visit, and what the shop sells. The visit lasts while the window of the shop is open (0022); another one of the character
   * ends. Not in a fight.
   */
  enterShop(tableId: string, characterId: string, zone: string, shop: string): Promise<ShopVisit & { goods: ShopGood[] }>;
  /** The visit read again: what a game master changed since. */
  readShop(visitId: string): Promise<ShopVisit>;
  /** Out of the shop: only a game master cancels what was bought and sold there. */
  leaveShop(visitId: string): Promise<void>;
  /**
   * Buys or sells a basket, a restore point coming first; refused while no game master of the table is connected, in a fight, or
   * when a purchase would take the PtdR under −5 000. `total`: what the screen showed; the base counts again, and refuses
   * another total.
   */
  tradeInShop(visitId: string, kind: TradeKind, lines: TradeLine[], total: number): Promise<ShopVisit>;
  /** Undoes a purchase or a sale: the player while still in the shop, a game master of the table at any time. */
  cancelShopOperation(operationId: number): Promise<ShopOperation>;
  /** The last 100 purchases and sales of the table (all for a game master, else those of the characters of the account). */
  tableShopping(tableId: string): Promise<TableShopping>;
  /** The journal of the PtdR of a character, for its player or a game master: 50 lines, the latest first, before `before`. */
  listPtdr(characterId: string, before: number | null): Promise<PtdrLine[]>;
  /** A game master of the table gives PtdR, or takes some (`amount` < 0): by hand, or at the end of a fight. */
  changePtdr(tableId: string, characterId: string, amount: number, reason: "master" | "battle", note: string): Promise<Character>;
  // The scene notes of a table (migration 0027; src/domain/rules/sceneNotes.ts): for its game masters only, whatever is asked. Each
  // of these gives all the notes of the table, in the order of `sortSceneNotes`.
  listSceneNotes(tableId: string): Promise<SceneNote[]>;
  /**
   * Writes a note; `id` null: a new one, the last of its scenario and its zone, where a note that changes of them goes too.
   * `version`: that of the note as this screen read it; refused (NOTE_MOVED_ON) when another game master wrote it since. Null:
   * written whatever it became.
   */
  saveSceneNote(tableId: string, id: string | null, draft: SceneNoteDraft, version: number | null): Promise<SceneNote[]>;
  /** Which the page confirms first. A note already gone: nothing to do. */
  deleteSceneNote(tableId: string, id: string): Promise<SceneNote[]>;
  /** Puts the notes of a scenario and a zone in another order: `order` gives them all, the first first. */
  orderSceneNotes(tableId: string, order: readonly string[]): Promise<SceneNote[]>;
  /**
   * Adds the notes of a file after those of the table, in its order; `replace`: those of the same scenarios and zones go first.
   * All of them, or none: what is wrong in one names it (« Note 3 : … »).
   */
  importSceneNotes(tableId: string, drafts: readonly SceneNoteDraft[], replace: boolean): Promise<SceneNote[]>;
  /**
   * Writes what a note says to the players in the journal of the table, for all its members: never its title, nor the text of the
   * game master. `version`: that of the note on this screen, refused (NOTE_MOVED_ON) when it is no longer that one (migration 0028).
   */
  tellSceneNote(tableId: string, id: string, version: number): Promise<SceneNote[]>;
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
  /**
   * Saves a proposal, without its author. From the box (questionnaire 130), with a category, attachments and the key
   * of the author's browser, by which it edits or withdraws the proposal later.
   */
  addSuggestion(text: string, extras?: SuggestionExtras): Promise<Suggestion>;
  /** The author's browser, by its key: changes the text and the category of a proposal no game master answered. */
  editMySuggestion(id: string, authorKey: string, text: string, category: SuggestionCategory | null): Promise<void>;
  /** The author's browser, by its key: withdraws a proposal, with its comments, reactions and images. */
  withdrawMySuggestion(id: string, authorKey: string): Promise<void>;
  /** An image sent with a proposal; hidden, nothing but to the game masters. */
  loadSuggestionImage(id: string): Promise<SuggestionImage>;
  /** Reports an image sent with a proposal (once per account). */
  reportSuggestionImage(id: string): Promise<void>;
  /** For a game master: hides an image sent with a proposal, or shows it again (its reports are then forgotten). */
  hideSuggestionImage(id: string, hidden: boolean): Promise<void>;
  /**
   * For a game master: validates or refuses a proposal, with an answer that may be empty. A change of a species is
   * validated by `applySpeciesChange` only; refused once applied, it is taken out of the species again.
   */
  answerSuggestion(id: string, status: Exclude<SuggestionStatus, "pending">, answer: string): Promise<void>;
  /**
   * For a game master (migration 0011): proposes a change of a species for the whole site. It waits in the « Boîte à
   * propositions », with `text` (what changes, written by the site), until a game master applies it.
   */
  proposeSpeciesChange(pokemonId: string, changes: SpeciesChanges, text: string): Promise<Suggestion>;
  /**
   * « Appliquer », for a game master: the change of a species that a proposal carries now holds for the whole site,
   * and the proposal is validated. Gives the species as the user now sees them (`loadSpeciesOverrides`).
   */
  applySpeciesChange(id: string, answer: string): Promise<Record<string, SpeciesChanges>>;
  /**
   * The changes of species the user sees, by the identifier of the Pokémon: those applied to the whole site, then
   * those the game masters of their tables made for them (the most recent, from one game master to another).
   */
  loadSpeciesOverrides(): Promise<Record<string, SpeciesChanges>>;
  /**
   * The mode of edition of the Pokédex, for a game master (migration 0011): the changes of a species for the tables
   * they lead, which replace those they had made; null takes them back. Gives the species as the user now sees them.
   */
  setMasterSpeciesChange(pokemonId: string, changes: SpeciesChanges | null): Promise<Record<string, SpeciesChanges>>;
  /** The changes of species a game master made for the tables they lead, by the identifier of the Pokémon. */
  loadMySpeciesChanges(): Promise<Record<string, SpeciesChanges>>;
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
