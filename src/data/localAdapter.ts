import {
  cleanMoves, cleanSheet, cleanText, DEFAULT_SCENARIO, EXPERTISES, hpText, rollD1000, SCENARIOS, SHEET_LIMITS, SHINY_ROLL, startingLevel,
} from "../domain/character";
import { cleanSpeciesChanges } from "../speciesChanges";
import type {
  AppUser, BagItem, BallThrow, BattleDraft, BattleSave, CampMeal, CapstickAction, Character, CharacterChanges, CharacterSheet, CharacterSummary, ChosenEncounter, Encounter, EncounterAction, EncounterChanges, EncounterPlace, GroundItem, GroundTaken, IllustrationFile,
  IllustrationList, ItemChoice, LoadedBattle, MapMove, MapPokemon, MapSpot, MapWeather, MasterlessTable, OwnedPokemon, PasswordResetRequest, PokedexMark, PokemonChanges, PokemonSex, PseudonymeLookup, PtdrLine, PtdrReason, RestorePoint, RestorePointView, RestoreReason, SavedZoneMap, Scenario, SceneNote, SceneNoteDraft, SharedBattle,
  ShopGood, ShopOperation, ShopVisit, SpeciesChanges, TableShopping,
  Suggestion, SuggestionAttachment, SuggestionCategory, SuggestionComment, SuggestionExtras, SuggestionImage, SuggestionReaction, SuggestionStatus, Table,
  TableCharacter, TableEvent, TableExport, TableItem, TableMap, TableMembership, TableState, ThrowRequest, ThrowResult, ThrowsResolved, UserSettings,
} from "../types";
import { encountersOf, outOfReach, seenBattle, type PlayerChoice } from "../domain/combat/sharedBattle";
import {
  BAD_MOVE, BUSY, CROWDED, FED, FEED_BEFORE, FEED_TRADER, FIGHTING, FOUGHT, GONE, HONEY, IN_ENCOUNTER, isSpot, MAP_CHANGED, MAP_TOO_HEAVY, MAP_WEATHERS, MAP_WEIGHT_MAX, MOST_IN_SIGHT, MOVED_ZONE, NO_GROUND,
  NOT_YOUR_CHARACTER, NOT_YOURS, NOTHING_COMES, NOTHING_TO_REPEL, OUT_OF_SIGHT, REPEL, REPELLED, SCENT, TABLE_BUSY, TAKEN, WHICH_TABLE,
} from "../domain/map/mapRules";
import type { ZoneMap } from "../domain/map/zoneMap";
import { cleanAnswer, cleanComment, cleanSuggestion, cleanTableName, type GameAdapter } from "./gameAdapter";
import { BATTLE_MOVED_ON, BATTLE_OVER, NOTE_MOVED_ON, RpcError } from "./rpc";
import { attachmentsFor, cleanAttachments, cleanCategory } from "../suggestions/attachments";
import { cleanPseudonyme, pseudonymeKey } from "./pseudonyme";
import { baseHpOf, evolutionHourOf, evolvedForms, evolvesByItem, evolvesByLevel } from "./localRules";
import { badgeTypes, orderedBadges, BADGES } from "./badges";
import TITLE_FORMS_DATA from "./trainerTitleForms.json";
import TRAINER_TITLES from "./trainerTitles.json";
import { hpAtLevel, sameShare } from "../domain/rules/stats";
import { clockDay, DAY, DAY_STARTS, LAST_CLOCK, momentOf, OFFER_MINUTES, startClock, type Moment } from "../domain/rules/clock";
import { BARTER_PRICE, barterRefusal, TRADER_FORMS, traderOf, type Trader } from "../domain/rules/barter";
import { isUniqueItem, uniqueRefusal } from "../domain/rules/uniqueItems";
import {
  addMade, cheapestMade, craftedValue, LEAST_AFTER_PURCHASE, madeCount, MOST_IN_BASKET, MOST_POKEMON, MOST_PTDR, resaleIn, type MadeByValue, type TradeKind, type TradeLine,
} from "../domain/rules/shop";
import { BONUS_SPICE, CAMPER_TITLE, campHeal, chosenEffects, COOK_TITLE, effectsLabel, foodCures, foodHeal, isFood, spiceBonus, TENT } from "../domain/rules/camping";
import { capstickRefusal, captureScore, CAPTURE_THRESHOLD, NANAB_BONUS, TEAM_SIZE, type Ball } from "../domain/rules/capture";
import { pcAccess } from "../domain/rules/pc";
import {
  cleanSceneNote, cleanSceneNotes, NOTE_CHANGED, NOTE_GONE, NOTES_CHANGED, NOTES_FOR_MASTERS, NOTES_MAX, NOTHING_TO_TELL, notePlace, sortSceneNotes, TOO_MANY_NOTES,
} from "../domain/rules/sceneNotes";
import { MAJOR_STATUSES, VOLATILE_STATUSES, type StatusName } from "../domain/rules/status";
import { currentSeason, drawEncounterSlot, encounterBlock, FAN_TITLE, loadEncounters, rareForms, type EncounterData, type EncounterSlot } from "./encounterRules";
import { GROUND_CHANCE, loadGroundForms, looksLike } from "./groundItems";
import { hourBaseHp, hourForm, hourTypes, isDayNightForm } from "./dayForms";
import { evolutionHour } from "./evolution";
import { seasonalForm, seasonalTypes } from "./seasonForms";
import { loadResalePrices } from "./shopPrices";
import { drawDrop, FINDER_TITLE, loadDrops, loadShops, type DropTable } from "./zoneGoods";
import { CENTER_ZONES, isRoute, startZone, ZONES } from "./zoneNames";
import {
  FORM_ITEMS, ingredientInBag, otherForms, PORTABLE_ONLY, SCALPION_LINE, SILVALLY_ROBOT, SILVALLY_TYPES, WORKSHOP_ITEM, WORKSHOP_RECIPES, WORKSHOP_ZONE,
} from "./workshop";

const TITLE_FORMS = TITLE_FORMS_DATA as Array<{ name: string; disabled?: boolean; numeric?: { kind?: string; value?: unknown } }>;

const USERS_KEY = "capture-styler.users";
const TABLES_KEY = "capture-styler.tables";
const MEMBERSHIPS_KEY = "capture-styler.memberships";
const SESSION_KEY = "capture-styler.session";
/** The proposals of the "Boîte à propositions", without their authors. */
export const SUGGESTIONS_KEY = "capture-styler.suggestions";
const CHANNEL_NAME = "capture-styler";
/** Where this browser keeps the direction of the artworks that a game master turned round. */
export const ARTWORK_DIRECTIONS_KEY = "capture-styler.artwork-directions";
/** The local accounts whose settings were already copied into an account of the database that has another name. */
const GIVEN_SETTINGS_KEY = "capture-styler.settings-given";
/** A « Mot de passe oublié » is dropped after a week, as in the database. */
const RESET_VALIDITY = 7 * 24 * 60 * 60 * 1000;
/** The characters of every account of this browser, with their Pokémon and their tables. */
export const CHARACTERS_KEY = "capture-styler.characters";
/** "table:account" → the character the account plays in the table. */
const ACTIVE_CHARACTERS_KEY = "capture-styler.active-characters";
/** The titles added by game masters, after those of the rules (migration 0008). */
const TRAINER_TITLES_KEY = "capture-styler.trainer-titles";
/** The illustrations sent as files, their reports and those hidden (migration 0009). */
const ILLUSTRATION_FILES_KEY = "capture-styler.illustration-files";
/** The journal of the tables (migration 0010). */
const TABLE_EVENTS_KEY = "capture-styler.table-events";
const ILLUSTRATION_REPORTS_KEY = "capture-styler.illustration-reports";
const HIDDEN_ILLUSTRATIONS_KEY = "capture-styler.hidden-illustrations";
const ILLUSTRATION_KEYWORDS_KEY = "capture-styler.illustration-keywords";
/** The discoveries a game master of a table may tick (migration 0010). */
// « distorsion » (migration 0015): the Monde Distorsion reached, one transformation of each kind a fight.
const DISCOVERIES = ["sinnoh", "S704", "U328K", "apres-jeu", "distorsion"];
/** The changes of species applied to the whole site, by the identifier of the Pokémon (migration 0011). */
export const SPECIES_OVERRIDES_KEY = "capture-styler.species-overrides";
/**
 * The changes of species each game master made for the tables they lead (migration 0011, mode of edition of the
 * Pokédex): identifier of the account → identifier of the Pokémon → the fields changed, and when.
 */
const MASTER_SPECIES_KEY = "capture-styler.master-species-overrides";
type MasterSpeciesChanges = Record<string, Record<string, { changes: SpeciesChanges; updatedAt: string }>>;
/** The restore points of the tables (migration 0011): the last 50 of each. */
const RESTORE_POINTS_KEY = "capture-styler.restore-points";
const RESTORE_POINTS_KEPT = 50;
/** As `table_encounters` (0011): the encounters of the tables. */
const ENCOUNTERS_KEY = "capture-styler.encounters";
/** As `table_battles` and `battle_choices` (0018): the fights the players follow, and what they chose. */
const BATTLES_KEY = "capture-styler.battles";
interface StoredBattle extends Omit<BattleDraft, "save">, Omit<BattleSave, "used"> {
  id: string;
  tableId: string;
  version: number;
  /** The opponents already « vus ». */
  seen: string[];
  closed: boolean;
  createdAt: string;
  updatedAt: string;
  endedAt: string | null;
  /** The last choice of each character, and the number of the last one made. */
  choices: Array<{ character: string; rev: number; step: string; choice: PlayerChoice }>;
  lastRev: number;
}
/** As `shop_visits` and `shop_operations` (0021): the characters in a shop, what they bought and sold. */
const SHOP_VISITS_KEY = "capture-styler.shop-visits";
const SHOP_OPERATIONS_KEY = "capture-styler.shop-operations";
interface StoredVisit extends Pick<ShopVisit, "id" | "tableId" | "characterId" | "zone" | "shop"> {
  userId: string;
  closed: boolean;
}
type StoredOperation = Omit<ShopOperation, "characterName" | "cancellable"> & {
  visitId: string;
  /** As `bought` (0023): the Pokémon bought, and the forms the character never had, or never shiny. */
  bought?: { pokemon: string[]; owned: string[]; shiny: string[] };
};
/** As `ptdr_ledger` (0021): each change of the PtdR of a character, their sum being its balance. */
const PTDR_LEDGER_KEY = "capture-styler.ptdr-ledger";
type StoredPtdrLine = Omit<PtdrLine, "balance" | "tableName" | "authorName"> & { characterId: string; tableId: string | null; authorId: string | null };
/** As `sessions.seen_at` (0021): by account, when its page last read the journal of its tables, to the minute. */
const PRESENCE_KEY = "capture-styler.presence";
/** The scene notes of the tables (migration 0027), each with its table; in the order they came in. */
const SCENE_NOTES_KEY = "capture-styler.scene-notes";
type StoredSceneNote = SceneNote & { tableId: string };
/** As `map_places` and `zone_maps` (0028): who stands where on the map of a zone, and the maps the game masters changed. */
const MAP_PLACES_KEY = "capture-styler.map-places";
type StoredPlace = TableMap["places"][number] & { tableId: string };
const ZONE_MAPS_KEY = "capture-styler.zone-maps";
type StoredMap = SavedZoneMap & { tableId: string };
/**
 * As `map_pokemon` (0029, 0030): those in sight in a zone, two each game day, `n` being 1 or 2; those a character made come that day, and
 * those left behind until the table leaves the zone, without a number. `goneAt`: beaten, caught or fled since.
 */
const MAP_POKEMON_KEY = "capture-styler.map-pokemon";
interface StoredVisible extends Omit<MapPokemon, "left" | "fed"> {
  tableId: string;
  zone: string;
  day: number;
  n: number | null;
  types: string[];
  restricted: boolean;
  goneAt: string | null;
  leftBehind?: boolean;
  /** As it was when its character left it, since `hurtAt`. */
  hp?: number | null;
  status?: string | null;
  bonus?: number;
  hurtAt?: string | null;
  fedAt?: string | null;
  capstickAt?: string | null;
  carries?: string | null;
  bartered?: string[];
  createdAt?: string;
}
/** As `map_items` (0030): the object on the ground of a zone, each game day. */
const MAP_ITEMS_KEY = "capture-styler.map-items";
type StoredGround = GroundItem & { tableId: string; zone: string; day: number; takenAt: string | null; takenBy: string | null };
/** As `map_places.repelled_at` (0030): the characters whose Repousse acts in the zone of their table. */
const REPELLED_KEY = "capture-styler.repelled";
type StoredRepel = { tableId: string; characterId: string; zone: string; at: string };
/** The rank of a note that comes in or changes of zone, until they are numbered again: after all the others. */
const LAST_NOTE = 1_000_000;
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const since = (date: string | undefined) => (date ? Date.now() - Date.parse(date) : Infinity);
let lastStamp = 0;
/** The date of now, never twice the same: the dates tell what came after a restore point. */
function stamp(): string {
  lastStamp = Math.max(Date.now(), lastStamp + 1);
  return new Date(lastStamp).toISOString();
}
/** As `pokemon_id_ok` (0011): an identifier of a Pokémon of the site. */
const POKEMON_ID = /^[A-Za-z0-9+/&?-]{1,40}$/;
/** The Balls thrown at a wild Pokémon (0011); the Snatch Ball is for the Pokémon of a trainer. */
const WILD_BALLS = ["Poké Ball", "Super Ball", "Hyper Ball", "Master Ball", "Rapide Ball", "Filet Ball", "Faiblo Ball", "Chrono Ball", "Soin Ball", "Safari Ball"];
const MASKED_SPECIES_CHANGE = "Modification d'espèce proposée par un meneur (détail réservé aux meneurs).";

/**
 * As `table_snapshot`: what a return to a restore point puts back, the data of the table and each character playing
 * there as it is (its sheet, its PtdR, its Pokémon of the team and of the PC).
 */
interface TableSnapshot {
  scenario: Scenario;
  discoveries: string[];
  /** Absent from a point made before the migration 0021. */
  zone?: string;
  /** Absent from a point made before the migration 0026, as the day of the last meal of its characters. */
  clock?: number;
  dayStart?: number;
  characters: Array<{ id: string; addedAt: string; mealDay?: number; row?: Omit<StoredCharacter, "tables"> }>;
  members: Array<{ userId: string; activeCharacterId: string | null; teamLevelUp: boolean }>;
}

/** As `snapshot_json` (0019): a snapshot written as the site reads a table and its characters. */
function snapshotState(tableId: string, snapshot: TableSnapshot): TableState {
  const users = read<AppUser[]>(USERS_KEY, []);
  const members = Array.isArray(snapshot.members) ? snapshot.members : [];
  return {
    scenario: snapshot.scenario,
    zone: snapshot.zone ?? null,
    clock: snapshot.clock ?? null,
    dayStart: snapshot.dayStart ?? null,
    discoveries: Array.isArray(snapshot.discoveries) ? snapshot.discoveries : [],
    characters: (Array.isArray(snapshot.characters) ? snapshot.characters : []).flatMap(({ row }) => {
      if (!row) return [];
      const { titleBonuses: _bonuses, pokedexSeenReward: _seen, pokedexOwnedReward: _owned, campRequest: _camp, spice: _spice, ...character } = structuredClone(row);
      const member = members.find((item) => item.userId === row.userId);
      return [{
        ...character,
        draft: false,
        ownerName: users.find((user) => user.id === row.userId)?.displayName ?? "",
        tableIds: [tableId],
        activeIn: member?.activeCharacterId === row.id ? [tableId] : [],
        levelUpLockedIn: member?.teamLevelUp === false ? [tableId] : [],
        pokemon: (Array.isArray(character.pokemon) ? character.pokemon : []).sort((a, b) => (a.slot ?? Infinity) - (b.slot ?? Infinity) || 0)
          .map(({ pcMinutes: _time, ...pokemon }) => pokemon),
        items: character.items ?? null,
        pokedex: character.pokedex?.filter((mark) => mark.seen || mark.owned || mark.shiny)
          .map(({ pokemonId, seen, owned, shiny }) => ({ pokemonId, seen, owned, shiny })) ?? null,
      }];
    }),
  };
}

interface StoredRestorePoint extends RestorePoint {
  /** The mark of the journal: the last event of the table then. */
  eventId: number | null;
  snapshot: TableSnapshot;
}

function readSpeciesOverrides(): Record<string, SpeciesChanges> {
  const stored = read<unknown>(SPECIES_OVERRIDES_KEY, null);
  return stored && typeof stored === "object" && !Array.isArray(stored) ? stored as Record<string, SpeciesChanges> : {};
}

/** As hp_at_level: the same share of the most HP at the new level; unchanged without base HP. */
async function hpAfter(hp: number | null, formId: string, from: number, to: number): Promise<number | null> {
  // As the database (0011): the base HP of a species changed for the whole site come before those of the Pokédex.
  const base = readSpeciesOverrides()[formId]?.baseStats?.[0] ?? await baseHpOf(formId);
  if (hp === null || base === undefined || hpAtLevel(base, from) <= 0) return hp;
  return Math.min(hpAtLevel(base, to), Math.round((hp * hpAtLevel(base, to)) / hpAtLevel(base, from)));
}
const ILLUSTRATION_REF = /^(drive:[A-Za-z0-9_-]{10,80}|fichier:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

type StoredEvent = Omit<TableEvent, "authorName" | "id" | "tableId"> & { id: number; tableId: string };

/** As `battle_event` and `start_battles` (0030): the wild Pokémon of these encounters, for the journal; `formIds` when there are several. */
function metForms(ids: readonly string[]): { formId: string | null; formIds?: string[] } {
  const encounters = read<StoredEncounter[]>(ENCOUNTERS_KEY, []);
  const forms = ids.flatMap((id) => encounters.find((item) => item.id === id)?.formId ?? []);
  return { formId: forms[0] ?? null, ...(ids.length > 1 ? { formIds: forms } : {}) };
}

/** As event_label: a label of a Pokémon sent by the site, cleaned. */
function eventLabel(value: unknown): string {
  return typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 80) : "";
}

interface StoredIllustration { id: string; ownerId: string | null; data: string; shared: boolean; sharedAt: string | null }

/** Where the settings of one user are kept in this browser. */
export function userSettingsKey(userId: string): string {
  return `capture-styler.user-settings.${userId}`;
}

/**
 * The phobias of the members of a table, as the game masters see them: the categories and the "Autre : …" ones,
 * sorted, without who ticked them.
 */
function tablePhobias(userIds: string[]): string[] {
  const found = new Set<string>();
  for (const userId of userIds) {
    const settings = readLocalUserSettings(userId);
    settings?.phobias?.forEach((key) => found.add(key));
    settings?.customPhobias?.forEach((text) => found.add(`Autre : ${text}`));
  }
  return [...found].sort((a, b) => a.localeCompare(b, "fr"));
}

export function readLocalUserSettings(userId: string): UserSettings | null {
  return read<UserSettings | null>(userSettingsKey(userId), null);
}

export function writeLocalUserSettings(userId: string, settings: UserSettings): void {
  try {
    localStorage.setItem(userSettingsKey(userId), JSON.stringify(settings));
  } catch {
    // Storage full or refused: the settings still apply until the page is closed.
  }
}

/** Forgets what this browser kept of the settings of an account: the account was deleted. */
export function removeLocalUserSettings(userId: string): void {
  try {
    localStorage.removeItem(userSettingsKey(userId));
  } catch {
    // Storage refused: nothing was kept either.
  }
}

/** Identifier of a Pokémon → true when its artwork faces right. What has another form is left out. */
export function readLocalArtworkDirections(): Record<string, boolean> {
  const stored = read<unknown>(ARTWORK_DIRECTIONS_KEY, null);
  if (!stored || typeof stored !== "object") return {};
  return Object.fromEntries(Object.entries(stored).filter((entry): entry is [string, boolean] => typeof entry[1] === "boolean"));
}

export function writeLocalArtworkDirections(directions: Record<string, boolean>): void {
  try {
    localStorage.setItem(ARTWORK_DIRECTIONS_KEY, JSON.stringify(directions));
  } catch {
    // Storage full or refused: the directions still apply until the page is closed.
  }
}

/**
 * A proposal as this browser keeps it: the reaction of each account, so that each gives one at most. The list of
 * the site only tells how many there are of each, and the user's own.
 */
interface StoredSuggestion extends Omit<Suggestion, "comments" | "reactions"> {
  comments?: SuggestionComment[];
  votes?: Record<string, SuggestionReaction>;
  /** The print (SHA-256, hexadecimal) of the key of the author's browser, as the database keeps it (questionnaire 130). */
  authorKeyHash?: string;
}

/** The images sent with proposals, as the database keeps them: without owner, hidden or not, reported by whom. */
export const SUGGESTION_IMAGES_KEY = "pokemon-uneon:suggestion-images";
interface StoredSuggestionImage {
  data: string;
  hidden: boolean;
  reportedBy: string[];
}

async function keyPrint(key: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function read<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) as T : fallback;
  } catch {
    return fallback;
  }
}

function write<T>(key: string, value: T): void {
  localStorage.setItem(key, JSON.stringify(value));
  channel?.postMessage({ type: "changed", key });
}

/**
 * The session of this tab (demand of 27/12/2026): one connection per tab, kept by the browser while the tab stays
 * open, so that two tabs may be signed in with two accounts. Another tab is not told of it.
 */
function readSession<T>(): T | null {
  try {
    const value = sessionStorage.getItem(SESSION_KEY);
    return value ? JSON.parse(value) as T : null;
  } catch {
    return null;
  }
}

function writeSession<T>(value: T): void {
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(value));
  // The session once kept for the whole browser is given up.
  localStorage.removeItem(SESSION_KEY);
}

function clearSession(): void {
  sessionStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(SESSION_KEY);
}

const channel = typeof BroadcastChannel !== "undefined"
  ? new BroadcastChannel(CHANNEL_NAME)
  : null;

async function digestPassword(password: string): Promise<string> {
  const bytes = new TextEncoder().encode(password);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** A table as this browser keeps it: with the date its clock last moved (`clock_at`, 0026). */
interface StoredTable extends Table {
  clockAt?: string;
}

/** As `table_clock` (0026): the clock of a table, that of the start of its scenario until a game master moves it. */
const clockOf = (table: Table | undefined): number => table?.clock ?? startClock(table?.scenario);

/** As `table_day` (0026): its game day. */
const dayOf = (table: Table | undefined): number => clockDay(clockOf(table), table?.dayStart);

/** As `table_zone` (0028): where a table is. */
const zoneOf = (table: Table): string => table.zone ?? startZone(table.scenario);

/** As `visited_zones` (0028): where it already went, where it is included. */
const visitedBy = (table: Table): string[] => [...new Set([...(table.visited ?? []), zoneOf(table)])].sort();

/** The table as the site receives it: with the « 🌀 » box, the scenario, the zone and the clock, which tables saved before them lack. */
function toTable({ clockAt: _at, ...table }: StoredTable): Table {
  return {
    ...table, capstickObtained: table.capstickObtained === true, scenario: table.scenario ?? DEFAULT_SCENARIO, discoveries: table.discoveries ?? [],
    zone: zoneOf(table), clock: clockOf(table), dayStart: table.dayStart ?? 0, clockOffer: table.clockOffer ?? null,
    visited: visitedBy(table), cameFrom: table.cameFrom ?? null, weather: table.weather ?? null,
  };
}

/** A Pokémon as this browser keeps it: with the game time it spent in the PC with its status (`pc_minutes`, 0026). */
interface StoredPokemon extends OwnedPokemon {
  pcMinutes?: number;
}

/**
 * A character as this browser keeps it: its tables with the date it joined each; « resting »: it camps there until a game master moves the
 * clock; « mealDay »: the game day of the last meal that gave it HP back there (0026).
 */
interface StoredCharacter extends Omit<Character, "ownerName" | "tableIds" | "activeIn" | "moment" | "restingIn" | "mealIn" | "pokemon"> {
  pokemon: StoredPokemon[];
  tables: Array<{ tableId: string; addedAt: string; resting?: boolean; mealDay?: number }>;
  /** As `characters.title_bonuses` (0010): the titles whose one-time bonus the character already got (Richard). */
  titleBonuses?: string[];
  /** As `character_pokedex` (0011): its Pokédex, without « current », which its Pokémon tell. */
  pokedex?: StoredMark[];
  /** As `characters.pokedex_seen_reward` and `pokedex_owned_reward` (0011): the tiers of the Pokédex already rewarded. */
  pokedexSeenReward?: number;
  pokedexOwnedReward?: number;
  /** Why its PtdR just changed (`movePtdr`): `writeCharacters` puts it in the journal of the PtdR, not in the character. */
  ptdrChanges?: PtdrChange[];
}

type PtdrChange = Pick<StoredPtdrLine, "amount" | "reason" | "detail" | "tableId" | "authorId">;

/** As `explain_ptdr` (0021): changes a balance and says why. */
function movePtdr(character: StoredCharacter, amount: number, reason: PtdrReason, authorId: string, tableId: string | null, detail: Record<string, unknown> = {}): void {
  character.ptdr += amount;
  if (amount) character.ptdrChanges = [...(character.ptdrChanges ?? []), { amount, reason, detail, tableId, authorId }];
}

function addPtdrLine(ledger: StoredPtdrLine[], characterId: string, change: PtdrChange): void {
  ledger.push({ ...change, id: (ledger.at(-1)?.id ?? 0) + 1, characterId, createdAt: new Date().toISOString() });
}

/** The journal of the PtdR; as the migration 0021, that of a character kept before it opens on its balance. */
function readLedger(): StoredPtdrLine[] {
  const ledger = read<StoredPtdrLine[]>(PTDR_LEDGER_KEY, []);
  const known = new Set(ledger.map((line) => line.characterId));
  for (const { id, ptdr } of read<StoredCharacter[]>(CHARACTERS_KEY, [])) {
    if (ptdr && !known.has(id)) addPtdrLine(ledger, id, { amount: ptdr, reason: "opening", detail: {}, tableId: null, authorId: null });
  }
  return ledger;
}

/** As the trigger `characters_note_ptdr` (0021), before the characters are written; a deleted one takes its journal away. */
function notePtdr(characters: StoredCharacter[]): void {
  const before = new Map(read<StoredCharacter[]>(CHARACTERS_KEY, []).map((character) => [character.id, character.ptdr]));
  const ledger = readLedger();
  let changed = characters.length < before.size;
  for (const character of characters) {
    const told = character.ptdrChanges ?? [];
    delete character.ptdrChanges;
    const known = before.get(character.id);
    const amount = character.ptdr - (known ?? 0);
    if (!amount) continue;
    // A change nobody explained has its line too: their sum stays the balance.
    const lines: PtdrChange[] = told.reduce((sum, line) => sum + line.amount, 0) === amount ? told
      : [{ amount, reason: known === undefined ? "creation" : "other", detail: {}, tableId: null, authorId: known === undefined ? character.userId : null }];
    for (const line of lines) addPtdrLine(ledger, character.id, line);
    changed = true;
  }
  if (!changed) return;
  const kept = new Set(characters.map((character) => character.id));
  write(PTDR_LEDGER_KEY, ledger.filter((line) => kept.has(line.characterId)));
}

type StoredMark = Omit<PokedexMark, "current">;

/** The mark of a species in the Pokédex of a character, made if missing. */
function markOf(character: StoredCharacter, pokemonId: string): StoredMark {
  character.pokedex ??= [];
  let mark = character.pokedex.find((item) => item.pokemonId === pokemonId);
  if (!mark) {
    mark = { pokemonId, seen: false, owned: false, shiny: false, wanted: false };
    character.pokedex.push(mark);
  }
  return mark;
}

/** A Pokédex keeps no mark where nothing is marked. */
function tidyPokedex(character: StoredCharacter): void {
  character.pokedex = (character.pokedex ?? []).filter((mark) => mark.seen || mark.owned || mark.shiny || mark.wanted);
}

/** As the trigger `note_pokemon_in_pokedex` (0011): the species of each Pokémon of a character are owned, and shiny if it is. */
function notePokemonInPokedex(character: StoredCharacter): void {
  for (const pokemon of character.pokemon) {
    const mark = markOf(character, pokemon.formId);
    mark.owned = true;
    if (pokemon.shiny) mark.shiny = true;
  }
}

/** As `copy_account_wanted` (0011): the Pokémon the account marked as wanted without a character. */
function copyAccountWanted(character: StoredCharacter): void {
  for (const pokemonId of readLocalUserSettings(character.userId)?.wanted ?? []) {
    if (typeof pokemonId === "string" && POKEMON_ID.test(pokemonId)) markOf(character, pokemonId).wanted = true;
  }
}

/** As `table_custom_items` (0012): by table, the pockets its game masters chose for objects of no list. */
const TABLE_ITEMS_KEY = "capture-styler.tableItems";
function readTableItems(): Record<string, Record<string, string>> {
  try {
    const stored = JSON.parse(localStorage.getItem(TABLE_ITEMS_KEY) ?? "{}") as unknown;
    return stored && typeof stored === "object" ? stored as Record<string, Record<string, string>> : {};
  } catch {
    return {};
  }
}
/**
 * A bag as the base gives it (`character_items_json`, 0012): each line with the pocket of an object named by a game
 * master of one of the tables of the character (the first that named it).
 */
function withPockets(character: { items?: readonly BagItem[]; tables: ReadonlyArray<{ tableId: string }> }): BagItem[] {
  const byTable = readTableItems();
  return (character.items ?? []).map(({ item, quantity, crafted }) => {
    const category = character.tables.map((table) => byTable[table.tableId]?.[item]).find((found) => found !== undefined);
    return { item, quantity, ...(crafted ? { crafted } : {}), ...(category ? { category } : {}) };
  });
}

/** As the migration 0016: the « Baie Citrus » of a bag kept before 29/12/2026 is the « Baie Sitrus » of the list of objects. */
function renameSitrus(character: StoredCharacter): void {
  const old = character.items?.find((line) => line.item === "Baie Citrus");
  if (old) {
    const kept = (character.items ?? []).filter((line) => line !== old && line.item !== "Baie Sitrus");
    const more = character.items?.find((line) => line.item === "Baie Sitrus")?.quantity ?? 0;
    character.items = [...kept, { item: "Baie Sitrus", quantity: old.quantity + more }].sort((a, b) => a.item.localeCompare(b.item));
  }
  for (const pokemon of character.pokemon) if (pokemon.heldItem === "Baie Citrus") pokemon.heldItem = "Baie Sitrus";
}

function readCharacters(): StoredCharacter[] {
  const characters = read<StoredCharacter[]>(CHARACTERS_KEY, []);
  for (const character of characters) {
    renameSitrus(character);
    if (character.pokedexOwnedReward !== undefined) continue;
    // As the migration 0011, for a character kept before it: its species are owned, the wanted Pokémon of its account
    // join its Pokédex, and the tiers it already reached reward nothing afterwards.
    notePokemonInPokedex(character);
    if (!character.npc && !character.draft) copyAccountWanted(character);
    character.pokedexOwnedReward = Math.floor(new Set(character.pokemon.map((pokemon) => pokemon.formId)).size / 10);
    character.pokedexSeenReward = Math.floor((character.pokedex ?? []).filter((mark) => mark.seen || mark.owned).length / 10);
  }
  return characters;
}

/**
 * As `character_night` (0026): the clock a character lives by, that of its table whose clock moved last, or that it joined since; null:
 * it plays nowhere.
 */
function characterMoment(character: Pick<StoredCharacter, "userId" | "tables">): Moment | null {
  const members = read<TableMembership[]>(MEMBERSHIPS_KEY, []);
  const tables = read<StoredTable[]>(TABLES_KEY, []);
  let last: { at: string; id: string; clock: number } | null = null;
  for (const { tableId, addedAt } of character.tables) {
    const table = tables.find((one) => one.id === tableId);
    if (!table || !members.some((one) => one.tableId === tableId && one.userId === character.userId)) continue;
    const at = table.clockAt !== undefined && table.clockAt > addedAt ? table.clockAt : addedAt;
    if (last === null || at > last.at || (at === last.at && tableId < last.id)) last = { at, id: tableId, clock: clockOf(table) };
  }
  return last && momentOf(last.clock);
}

/** As `hp_in_form` (0026): the HP of a Pokémon that changes its form: the same share of the most it can have; at its best (null), it stays so. */
function hpInForm({ hp, level, vitamins, formId }: Pick<OwnedPokemon, "hp" | "level" | "vitamins" | "formId">, to: string): number | null {
  const [from, base] = [hourFormHp(formId), hourFormHp(to)];
  if (hp === null || from === undefined || base === undefined) return hp;
  const most = (one: number) => hpAtLevel(one, level) + 2 * (vitamins?.hp ?? 0);
  return sameShare(hp, most(from), most(base));
}

/** The base HP of a form of the hour; undefined: those of its other form. */
function hourFormHp(form: string): number | undefined {
  return readSpeciesOverrides()[form]?.baseStats?.[0] ?? hourBaseHp(form);
}

/** `keepPcTime`: the Pokémon of a restore point come back with the time they had spent in the PC. */
function writeCharacters(characters: StoredCharacter[], keepPcTime = false): void {
  const timed = !keepPcTime && characters.some((character) => character.pokemon.some((pokemon) => pokemon.pcMinutes));
  const before = new Map(timed ? read<StoredCharacter[]>(CHARACTERS_KEY, []).flatMap((character) => character.pokemon.map((pokemon) => [pokemon.id, pokemon] as const)) : []);
  for (const character of characters) {
    // As the trigger of the migration 0015 (demands of 28/12/2026): at 0 HP a Pokémon is K.O. and loses its status;
    // Larveyette, Couverdure and Manternel take the form of the season, those of day and night that of the hour (0026).
    for (const pokemon of character.pokemon) {
      if (pokemon.hp === 0 && pokemon.status) pokemon.status = null;
      pokemon.formId = seasonalForm(pokemon.formId);
      if (isDayNightForm(pokemon.formId)) {
        const form = hourForm(pokemon.formId, pokemon.sex, characterMoment(character));
        if (form !== pokemon.formId) Object.assign(pokemon, { hp: hpInForm(pokemon, form), formId: form });
      }
      // Its time in the PC starts again once it goes there, leaves it or changes its status.
      const old = before.get(pokemon.id);
      if (timed && (old?.slot !== pokemon.slot || old?.status !== pokemon.status)) delete pokemon.pcMinutes;
    }
    notePokemonInPokedex(character);
  }
  notePtdr(characters);
  write(CHARACTERS_KEY, characters);
}

/** As `item_name` (0011): the name of an object sent by the site, cleaned. */
/** The objects use_item knows (migration 0013): always used up. */
const LOCAL_USED_ITEMS: ReadonlySet<string> = new Set(["Potion", "Super Potion", "Lait Meumeu", "Hyper Potion", "Baie Oran", "Baie Sitrus",
  "Guérison", "Rappel", "Rappel Max", "Cendres Sacrées", "Baie Fraive", "Baie Ceriz", "Baie Prine", "Super Bonbon"]);
/** As use_item (0013): the rare objects, which stay in the bag, as the CT and the lures. */
const LOCAL_KEPT_ITEMS: ReadonlySet<string> = new Set(["Smartphone", "Capstick", "Bracelet Téra", "Bracelet Téra-Méga", "Tente",
  "Atelier Pokéball", "Canne à Pêche", "Nectar", "Cartouche de jeu vidéo", "Clé USB", "Vase Scellé", "Orbe Platiné", "Orbe Adamant",
  "Orbe Perlé", "Plaque Légende", "Gracidée", "Miroir Sacré", "Masques"]);
/** As use_item (0013): the statistic each vitamin raises, by 2, 10 times at most. */
const LOCAL_VITAMINS: Readonly<Record<string, keyof NonNullable<OwnedPokemon["vitamins"]>>> = {
  "pv plus": "hp", "protéine": "attack", "fer": "defense", "calcium": "specialAttack", "zinc": "specialDefense", "carbone": "speed",
};

function itemName(value: unknown): string {
  return (typeof value === "string" ? value : "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 60);
}

/** As `item_is_unique` (0015): a rare object or a lure, or an object of no list that a game master of a table of the character put in one of their pockets. */
function isUnique(character: StoredCharacter, item: string): boolean {
  const byTable = readTableItems();
  return isUniqueItem(item, character.tables.map((table) => byTable[table.tableId]?.[item]).find((found) => found !== undefined));
}

/** As `bag_add` (0015): a bag that has a unique object takes no other one. */
function refuseSecond(character: StoredCharacter, item: string, delta: number): void {
  if (delta <= 0 || (delta === 1 && !(character.items ?? []).some((line) => line.item === item))) return;
  if (isUnique(character, item)) throw new Error(uniqueRefusal(item));
}

/**
 * As `move_in_bag` (0023): objects added to a bag (`delta` > 0), `made` of them at the workshop, or taken out of it: never more than
 * it holds, and one only of a unique object. What leaves without saying which were made at the workshop takes these first, the
 * cheapest before. Gives which of them were.
 */
function bagMove(character: StoredCharacter, item: string, delta: number, made?: MadeByValue): MadeByValue {
  refuseSecond(character, item, delta);
  const line = (character.items ?? []).find((one) => one.item === item);
  const moved = made ?? (delta < 0 ? cheapestMade(line?.craftedValues, -delta) : {});
  const quantity = (line?.quantity ?? 0) + delta;
  const craftedValues = addMade(line?.craftedValues, moved, delta < 0 ? -1 : 1);
  const crafted = madeCount(craftedValues);
  if (quantity < crafted || Object.values(craftedValues).some((many) => many < 0)) throw new Error(`Il n'y a pas assez de « ${item} » dans le sac.`);
  if (quantity > 1_000_000_000) throw new Error("Un sac garde au plus un milliard d'exemplaires d'un objet.");
  const changed: BagItem = { item, quantity, ...(crafted > 0 ? { crafted, craftedValues } : {}) };
  character.items = [...(character.items ?? []).filter((one) => one !== line), ...(quantity > 0 ? [changed] : [])]
    .map(({ category: _pocket, ...one }) => one).sort((a, b) => a.item.localeCompare(b.item));
  return moved;
}

/** As `bag_add` (0022): given, found or used; those made at the workshop leave first. */
function bagAdd(character: StoredCharacter, item: string, delta: number): void {
  bagMove(character, item, delta);
}

/** The objects of a basket in the bag (`sign` 1), or out of it: those bought are never among those made at the workshop. */
function moveGoods(character: StoredCharacter, lines: StoredOperation["lines"], sign: 1 | -1): void {
  for (const { item, quantity, crafted, level, price } of lines) if (!level) bagMove(character, item, sign * quantity, crafted ? { [price]: quantity } : {});
}

/** A Pokémon of a shop, as it joins its buyer. */
type PokemonBought = Pick<OwnedPokemon, "formId" | "level" | "shiny" | "moves">;

/** What the journals keep of a basket. */
const withoutPrices = (lines: StoredOperation["lines"]) => lines.map(({ price: _price, ...line }) => line);

/** Where a Pokémon caught or bought goes: a place of the team if one is left, else the PC with the Capstick, else its closed Ball. */
function placeFor(character: StoredCharacter): { slot: number | null; destination: "team" | "pc" | "closed-ball" } {
  const slot = [1, 2, 3, 4, 5, 6].find((place) => !character.pokemon.some((pokemon) => pokemon.slot === place)) ?? null;
  return { slot, destination: slot !== null ? "team" : character.capstick ? "pc" : "closed-ball" };
}

/** The team of a character, the first first. */
function teamOf(character: StoredCharacter): OwnedPokemon[] {
  return character.pokemon.filter((pokemon) => pokemon.slot !== null).sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0));
}

/** As an element of the column throw_requests (0012): with the moves the site sent. */
type StoredThrowRequest = ThrowRequest & { moves: string[] };

/** As `table_encounters` (0011, 0012): an encounter, with what only the game masters see. */
interface StoredEncounter extends Omit<Encounter, "capturedByName" | "hpPercent" | "hp" | "maxHp" | "bonus" | "wantsToJoin" | "throwRequests" | "capturedPokemonId" | "typesKnown" | "metByName" | "mandatory" | "fed"> {
  throwRequests?: StoredThrowRequest[];
  /** As `from_x` and `from_y` (0028): where who met it came from, when it is the first one of the zone. */
  from?: MapSpot | null;
  /** As `fed_at` (0030). */
  fedAt?: string | null;
  hp: number | null;
  maxHp: number | null;
  bonus: number;
  wantsToJoin: boolean;
  startedBy: string | null;
  pokemonId: string | null;
}

/**
 * As `encounter_block` (0030), the block of a place of a zone: the scenario, the hour of the table (0026), the phase of the game (the flag
 * « Partie terminée », 0015) and the season count only when it depends on them.
 */
function blockAt(data: EncounterData, table: Table | undefined, zone: string, place: EncounterPlace) {
  return Object.hasOwn(data, zone)
    ? encounterBlock(data[zone], place, momentOf(clockOf(table)), currentSeason(), (table?.discoveries ?? []).includes("apres-jeu"), table?.scenario ?? DEFAULT_SCENARIO) : null;
}

/**
 * The wild Pokémon of a slot, at the hour of the table. Larveyette, Couverdure and Manternel are met in the form of the season, with its
 * types, whatever the block says; those of day and night, in that of the hour.
 */
function metFrom(table: Table | undefined, season: string | null, slot: EncounterSlot, shiny = rollD1000() === SHINY_ROLL, male = false) {
  const moment = momentOf(clockOf(table));
  const sex: PokemonSex | null = slot.femaleRatio === null ? null : !male && Math.random() < slot.femaleRatio ? "f" : "m";
  const formId = hourForm(seasonalForm(slot.pokemonId), sex, moment);
  return {
    period: moment, season: season ?? "", formId, level: slot.level, sex, shiny,
    types: hourTypes(formId, seasonalTypes(slot.pokemonId, slot.types)), restricted: slot.restricted,
  };
}

/**
 * As `draw_pokemon` (0030): the wild Pokémon that the die of a place of a zone gives, at the hour and the season of a table; null: none is
 * met there at this moment. `capstick`: the level of the one that seeks the type; `evolved`: the evolved Pokémon, when who meets it has the
 * title Pokéfan (`evolvedFor`).
 */
function drawPokemon(data: EncounterData, table: Table | undefined, zone: string, place: EncounterPlace, type: string | null = null, capstick = 0, evolved: ReadonlySet<string> | null = null) {
  const block = blockAt(data, table, zone, place);
  const slot = block && drawEncounterSlot(block, type, capstick, Math.random, evolved ? rareForms(data, zone, block, evolved) : undefined)?.slot;
  return block && slot ? metFrom(table, block.season, slot) : null;
}

/** What tells the rare Pokémon to who has the title Pokéfan; null for every other. */
async function evolvedFor(characterId: string | null | undefined): Promise<ReadonlySet<string> | null> {
  return readCharacters().some((character) => character.id === characterId && character.title === FAN_TITLE) ? evolvedForms() : null;
}

/** As `draw_ground` (0030): the Pokémon an object on the ground may be, among those met in the zone at this moment; null: none. */
async function drawGround(data: EncounterData, table: Table, zone: string, item: string) {
  const forms = (await loadGroundForms()).filter((one) => one.item === item);
  const shiny = rollD1000() === SHINY_ROLL;
  const moment = momentOf(clockOf(table));
  const found = (["herbes", "visible", "eau"] as const).flatMap((place) => {
    const block = blockAt(data, table, zone, place);
    return (block?.slots ?? []).flatMap((slot) => {
      const like = forms.find((one) => one.formId === slot.pokemonId || one.formId === hourForm(seasonalForm(slot.pokemonId), null, moment));
      if (!like || !looksLike(like.condition, shiny, slot.femaleRatio, table.weather ?? null)) return [];
      return [{ slot, season: block!.season, male: like.condition === "mâle", share: (slot.max - slot.min + 1) / block!.sides }];
    });
  });
  let left = Math.random() * found.reduce((sum, one) => sum + one.share, 0);
  const one = found.find((candidate) => (left -= candidate.share) < 0) ?? found.at(-1);
  return one ? metFrom(table, one.season, one.slot, shiny, one.male) : null;
}

/** As `draw_visible` (0029): one in sight in a zone. */
function drawVisible(data: EncounterData, table: Table | undefined, zone: string, place: EncounterPlace = "visible", evolved: ReadonlySet<string> | null = null) {
  const { period: _period, season: _season, ...pokemon } = drawPokemon(data, table, zone, place, null, 0, evolved) ?? { formId: null };
  return pokemon.formId === null ? null : pokemon;
}

/** As `form_base_hp` (0011): the base HP of a species changed for the whole site, else those of the Pokédex. */
async function formBaseHp(formId: string): Promise<number | undefined> {
  return readSpeciesOverrides()[formId]?.baseStats?.[0] ?? await baseHpOf(formId);
}

function activeKey(tableId: string, userId: string): string {
  return `${tableId}:${userId}`;
}

function readActive(): Record<string, string> {
  return read<Record<string, string>>(ACTIVE_CHARACTERS_KEY, {});
}

function byCreation(a: { createdAt: string; id: string }, b: { createdAt: string; id: string }): number {
  return a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);
}

/** An account as this browser keeps it. */
interface LocalUser {
  id: string;
  pseudonyme: string;
  displayName: string;
  passwordHash: string;
  /** True once a game master wrote a temporary password, until the user changes it. */
  mustChangePassword?: boolean;
  /** Date (ISO) of the click on « Mot de passe oublié », if any. */
  resetRequestedAt?: string | null;
}

/** What the session keeps of an account: its identifier is what counts, the names are read again from the account. */
type LocalSession = Pick<LocalUser, "id" | "pseudonyme" | "displayName">;

function toSession(user: LocalUser): LocalSession {
  return { id: user.id, pseudonyme: user.pseudonyme, displayName: user.displayName };
}

/** The date of a « Mot de passe oublié » that still counts: asked less than a week ago. */
function resetRequestOf(user: LocalUser): string | null {
  const asked = user.resetRequestedAt;
  return asked && Date.now() - Date.parse(asked) < RESET_VALIDITY ? asked : null;
}

function toAccount(user: LocalUser): AppUser {
  return {
    ...toSession(user),
    mustChangePassword: user.mustChangePassword === true,
    passwordResetRequestedAt: resetRequestOf(user),
  };
}

function findUser(users: LocalUser[], pseudonyme: string): LocalUser | undefined {
  const key = pseudonymeKey(pseudonyme);
  return key ? users.find((item) => pseudonymeKey(item.pseudonyme) === key) : undefined;
}

/**
 * As the database does (`has_master`): whether someone else is a game master of a table of the account, who is
 * then the one to help it. Not so for the only game master of its tables, for a player of a table left without
 * a game master, nor for an account without a table.
 */
function hasMaster(userId: string, memberships: TableMembership[]): boolean {
  const own = new Set(memberships.filter((item) => item.userId === userId).map((item) => item.tableId));
  return memberships.some((item) => item.userId !== userId && item.role === "mj" && own.has(item.tableId));
}

/**
 * As the database does (`masters_account_of`): whether a game master may act on an account, that is write it a
 * temporary password (decisions of 25/12/2026). They master a table of the account, whether they created the
 * table or took it over while it had no game master; or the account has no game master in its tables, and any
 * game master of the site (of one table at least) may help it.
 */
function mastersAccountOf(masterId: string, memberId: string, memberships: TableMembership[]): boolean {
  if (masterId === memberId) return false;
  const mastered = new Set(memberships.filter((item) => item.userId === masterId && item.role === "mj").map((item) => item.tableId));
  if (memberships.some((item) => item.userId === memberId && mastered.has(item.tableId))) return true;
  return mastered.size > 0 && !hasMaster(memberId, memberships);
}

/**
 * The settings that this browser kept for a local account, for an account of the database that has none yet (its
 * first sign-in): those of the local account of the same pseudonym; otherwise those of the local account that was
 * signed in here, or of the only one, given once. Null when there is nothing to copy.
 */
export function localSettingsFor(pseudonyme: string): { settings: UserSettings; mark: () => void } | null {
  const users = read<LocalUser[]>(USERS_KEY, []);
  const same = findUser(users, pseudonyme);
  if (same) {
    const settings = readLocalUserSettings(same.id);
    return settings ? { settings, mark: () => undefined } : null;
  }
  const session = readSession<LocalSession | null>();
  const other = users.find((item) => item.id === session?.id) ?? (users.length === 1 ? users[0] : undefined);
  const stored = read<unknown>(GIVEN_SETTINGS_KEY, []);
  const given = Array.isArray(stored) ? stored.filter((id): id is string => typeof id === "string") : [];
  if (!other || given.includes(other.id)) return null;
  const settings = readLocalUserSettings(other.id);
  if (!settings) return null;
  return {
    settings,
    mark: () => {
      try {
        localStorage.setItem(GIVEN_SETTINGS_KEY, JSON.stringify([...given, other.id]));
      } catch {
        // Storage full or refused: the settings may be copied once more, into another new account.
      }
    },
  };
}

/** As `check_battle_save` (0018): what the screen of the game master saves of a fight. */
function checkBattleSave(save: BattleSave): void {
  const object = (value: unknown) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
  if (!object(save) || !/^(fin|[0-9]{1,4}:(entree|action))$/.test(save.step ?? "") || !object(save.state) || !object(save.shown)
    || !Array.isArray(save.shown.fighters) || !Array.isArray(save.shown.log) || !object(save.orders) || (save.writer ?? "").length > 80) {
    throw new Error("Combat illisible.");
  }
  const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;
  if (bytes(save.state) > 2_000_000 || bytes(save.shown) > 300_000 || bytes(save.orders) > 600_000) {
    throw new Error("Ce combat est trop long pour être enregistré.");
  }
}

/** A fight is no longer shared: a screen that still held it is told so. */
function closeBattle(battle: StoredBattle): void {
  if (battle.closed) return;
  battle.closed = true;
  battle.version += 1;
  battle.updatedAt = new Date().toISOString();
}

export class LocalAdapter implements GameAdapter {
  // The rules are those of the functions of the database (supabase/migrations/0005 and 0006), with their messages.
  // A password is hashed before the accounts are read: nothing is awaited between reading them and writing them.

  async signIn(pseudonyme: string, password: string): Promise<AppUser> {
    const hash = await digestPassword(password);
    const users = read<LocalUser[]>(USERS_KEY, []);
    const user = findUser(users, pseudonyme);
    if (!user || user.passwordHash !== hash) {
      throw new Error("Pseudonyme ou mot de passe incorrect.");
    }
    // Who finds their password again no longer needs another one.
    if (user.resetRequestedAt && !user.mustChangePassword) {
      user.resetRequestedAt = null;
      write(USERS_KEY, users);
    }
    writeSession(toSession(user));
    this.seen(user.id);
    return toAccount(user);
  }

  /** As the base (0021), which knows from it who is connected. */
  private seen(userId: string): void {
    localStorage.setItem(PRESENCE_KEY, JSON.stringify({ ...read<Record<string, string>>(PRESENCE_KEY, {}), [userId]: new Date().toISOString() }));
  }

  /** The password may be empty: the pseudonym is then enough to sign in. */
  async signUp(pseudonyme: string, password: string): Promise<AppUser> {
    const clean = cleanPseudonyme(pseudonyme);
    const passwordHash = await digestPassword(password);
    const users = read<LocalUser[]>(USERS_KEY, []);
    if (findUser(users, clean)) throw new Error("Ce pseudonyme est déjà pris.");
    const user: LocalUser = { id: crypto.randomUUID(), pseudonyme: clean, displayName: clean, passwordHash };
    users.push(user);
    write(USERS_KEY, users);
    writeSession(toSession(user));
    this.seen(user.id);
    return toAccount(user);
  }

  async signOut(): Promise<void> {
    // As the base, where `seen_at` goes with the session: a game master who signs out is no longer connected.
    const { [readSession<LocalSession | null>()?.id ?? ""]: _gone, ...presence } = read<Record<string, string>>(PRESENCE_KEY, {});
    write(PRESENCE_KEY, presence);
    clearSession();
  }

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    const [currentHash, newHash] = await Promise.all([digestPassword(currentPassword), digestPassword(newPassword)]);
    const users = read<LocalUser[]>(USERS_KEY, []);
    const user = this.sessionUser(users);
    if (!user) throw new Error("Vous devez être connecté.");
    if (user.passwordHash !== currentHash) throw new Error("Mot de passe actuel incorrect.");
    user.passwordHash = newHash;
    user.mustChangePassword = false;
    user.resetRequestedAt = null;
    write(USERS_KEY, users);
  }

  async changePseudonyme(pseudonyme: string): Promise<AppUser> {
    const users = read<LocalUser[]>(USERS_KEY, []);
    const user = this.sessionUser(users);
    if (!user) throw new Error("Vous devez être connecté.");
    this.setPseudonyme(users, user, pseudonyme);
    writeSession(toSession(user));
    return toAccount(user);
  }

  /**
   * As the database does (supabase/migrations/0006, `delete_account`): the account goes with its settings, its
   * reactions and its place in the tables. The proposals and comments stay: nothing says who wrote them.
   */
  async deleteAccount(): Promise<void> {
    const users = read<LocalUser[]>(USERS_KEY, []);
    const user = this.sessionUser(users);
    if (!user) throw new Error("Vous devez être connecté.");
    // As the database: nothing else is allowed until a temporary password has been changed.
    if (user.mustChangePassword) throw new Error("Changez d'abord votre mot de passe temporaire.");
    // Kept in the order of arrival: the first game master found has been in the table the longest.
    const memberships = read<TableMembership[]>(MEMBERSHIPS_KEY, []).filter((item) => item.userId !== user.id);
    const updatedAt = new Date().toISOString();
    const tables = read<Table[]>(TABLES_KEY, [])
      // A table of the account goes to another of its game masters; without one, it has no game master.
      .map((table) => table.ownerId !== user.id ? table : {
        ...table,
        ownerId: memberships.find((item) => item.tableId === table.id && item.role === "mj")?.userId ?? null,
        updatedAt,
      })
      // A table without a creator nor a member is of no use to anyone.
      .filter((table) => table.ownerId !== null || memberships.some((item) => item.tableId === table.id));
    const suggestions = read<StoredSuggestion[]>(SUGGESTIONS_KEY, []).map((suggestion) => {
      if (!suggestion.votes || !(user.id in suggestion.votes)) return suggestion;
      const { [user.id]: _own, ...votes } = suggestion.votes;
      return { ...suggestion, votes };
    });
    write(USERS_KEY, users.filter((item) => item.id !== user.id));
    write(MEMBERSHIPS_KEY, memberships);
    write(TABLES_KEY, tables);
    write(SUGGESTIONS_KEY, suggestions);
    this.forgetLostNotes();
    this.forgetLostMaps();
    // Its characters and their Pokémon go with it, and the fights of these.
    const gone = readCharacters().filter((character) => character.userId === user.id).map((character) => character.id);
    writeCharacters(readCharacters().filter((character) => character.userId !== user.id));
    this.keepBattles((battle) => tables.some((table) => table.id === battle.tableId) && !battle.characters.some((id) => gone.includes(id)));
    this.keepShopping((one) => tables.some((table) => table.id === one.tableId) && !gone.includes(one.characterId));
    this.keepPlaces((place) => !gone.includes(place.characterId));
    // As `forget_profile_in_restore_points` (0011, right to erasure): they leave the copies of the restore points too,
    // and the account the members those copies keep. The points of a table deleted with it go with it.
    write(RESTORE_POINTS_KEY, read<StoredRestorePoint[]>(RESTORE_POINTS_KEY, [])
      .filter((point) => tables.some((table) => table.id === point.tableId))
      .map((point) => ({
        ...point,
        snapshot: {
          ...point.snapshot,
          characters: (Array.isArray(point.snapshot.characters) ? point.snapshot.characters : []).filter((saved) => saved.row?.userId !== user.id),
          members: (Array.isArray(point.snapshot.members) ? point.snapshot.members : []).filter((member) => member.userId !== user.id),
        },
      })));
    removeLocalUserSettings(user.id);
    clearSession();
  }

  /** Gives its pseudonym to an account, if no other account has it. */
  private setPseudonyme(users: LocalUser[], user: LocalUser, pseudonyme: string): void {
    const clean = cleanPseudonyme(pseudonyme);
    const taken = findUser(users, clean);
    if (taken && taken.id !== user.id) throw new Error("Ce pseudonyme est déjà pris.");
    user.pseudonyme = clean;
    user.displayName = clean;
    write(USERS_KEY, users);
  }

  /** The account of the session, read again: it may have been renamed, or asked for a password, elsewhere. */
  private sessionUser(users: LocalUser[] = read<LocalUser[]>(USERS_KEY, [])): LocalUser | null {
    const session = readSession<LocalSession | null>();
    return (session && users.find((item) => item.id === session.id)) || null;
  }

  async currentUser(): Promise<AppUser | null> {
    const user = this.sessionUser();
    return user ? toAccount(user) : null;
  }

  async findPseudonymes(query: string): Promise<PseudonymeLookup> {
    const key = pseudonymeKey(query);
    const names = read<LocalUser[]>(USERS_KEY, []).map((item) => ({ name: item.pseudonyme, key: pseudonymeKey(item.pseudonyme) }));
    // Suggestions come from two characters on, five at most, those that start with the text first (S22).
    const suggestions = [...key].length < 2 ? [] : names
      .filter((item) => item.key !== key && item.key.includes(key))
      .sort((a, b) => Number(b.key.startsWith(key)) - Number(a.key.startsWith(key)) || a.name.localeCompare(b.name, "fr"))
      .slice(0, 5)
      .map((item) => item.name);
    return { exact: (key && names.find((item) => item.key === key)?.name) || null, suggestions };
  }

  async requestPasswordReset(pseudonyme: string): Promise<void> {
    const users = read<LocalUser[]>(USERS_KEY, []);
    const user = findUser(users, pseudonyme);
    // An unknown pseudonym is not told apart from a known one.
    if (!user) return;
    user.resetRequestedAt = new Date().toISOString();
    write(USERS_KEY, users);
  }

  async cancelPasswordReset(): Promise<void> {
    const users = read<LocalUser[]>(USERS_KEY, []);
    const user = this.sessionUser(users);
    if (!user) throw new Error("Vous devez être connecté.");
    user.resetRequestedAt = null;
    write(USERS_KEY, users);
  }

  async listPasswordResetRequests(): Promise<PasswordResetRequest[]> {
    const users = read<LocalUser[]>(USERS_KEY, []);
    const master = this.sessionUser(users);
    if (!master) throw new Error("Vous devez être connecté.");
    const memberships = read<TableMembership[]>(MEMBERSHIPS_KEY, []);
    return users
      .filter((user) => mastersAccountOf(master.id, user.id, memberships))
      .flatMap((user) => {
        const requestedAt = resetRequestOf(user);
        return requestedAt ? [{
          userId: user.id, pseudonyme: user.pseudonyme, displayName: user.displayName, requestedAt,
          withoutMaster: !hasMaster(user.id, memberships),
        }] : [];
      })
      .sort((a, b) => a.requestedAt.localeCompare(b.requestedAt));
  }

  /** The password may be empty. In this browser there is one session at most: nobody else to sign out. */
  async setTemporaryPassword(userId: string, password: string): Promise<void> {
    const passwordHash = await digestPassword(password);
    const users = read<LocalUser[]>(USERS_KEY, []);
    const master = this.sessionUser(users);
    const user = users.find((item) => item.id === userId);
    if (!master || !user || !mastersAccountOf(master.id, user.id, read<TableMembership[]>(MEMBERSHIPS_KEY, []))) {
      throw new Error("Seul un meneur d'une table de ce membre peut lui écrire un mot de passe temporaire (ou n'importe quel meneur, si ce membre n'a aucun meneur dans ses tables).");
    }
    if (!resetRequestOf(user)) {
      throw new Error("Ce membre n'a pas signalé de mot de passe oublié (ou sa demande a plus d'une semaine).");
    }
    user.passwordHash = passwordHash;
    user.mustChangePassword = true;
    user.resetRequestedAt = null;
    write(USERS_KEY, users);
  }

  subscribeSession(callback: () => void): () => void {
    // Another tab of this browser signed out, or changed the account: the same news as for the tables.
    return this.subscribe(callback);
  }

  async listTables(userId: string): Promise<{ tables: Table[]; memberships: TableMembership[] }> {
    const allTables = read<Table[]>(TABLES_KEY, []);
    const userMemberships = read<TableMembership[]>(MEMBERSHIPS_KEY, []).filter((item) => item.userId === userId);
    const tableIds = new Set(userMemberships.map((item) => item.tableId));
    const allMemberships = read<TableMembership[]>(MEMBERSHIPS_KEY, []);
    const users = read<LocalUser[]>(USERS_KEY, []);
    const memberships = allMemberships
      .filter((item) => tableIds.has(item.tableId))
      .map((item) => ({
        ...item,
        displayName: users.find((user) => user.id === item.userId)?.displayName ?? "Joueur inconnu",
      }));
    const tables = allTables
      .filter((table) => tableIds.has(table.id))
      .map((table) => {
        const mastered = userMemberships.some((item) => item.tableId === table.id && item.role === "mj");
        return {
          ...toTable(table),
          ...(mastered ? { phobias: tablePhobias(allMemberships.filter((item) => item.tableId === table.id).map((item) => item.userId)) } : {}),
        };
      });
    return { tables, memberships };
  }

  async createTable(ownerId: string, name: string): Promise<Table> {
    const cleanName = name.trim();
    if (!cleanName) throw new Error("Le nom de la table est requis.");
    const tables = read<Table[]>(TABLES_KEY, []);
    const memberships = read<TableMembership[]>(MEMBERSHIPS_KEY, []);
    const inviteCode = crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
    const table: Table = {
      id: crypto.randomUUID(),
      name: cleanName,
      inviteCode,
      ownerId,
      updatedAt: new Date().toISOString(),
      capstickObtained: false,
      scenario: DEFAULT_SCENARIO,
      discoveries: [],
    };
    tables.push(table);
    memberships.push({ tableId: table.id, userId: ownerId, role: "mj" });
    write(TABLES_KEY, tables);
    write(MEMBERSHIPS_KEY, memberships);
    return toTable(table);
  }

  async joinTable(userId: string, inviteCode: string): Promise<Table> {
    const tables = read<Table[]>(TABLES_KEY, []);
    const memberships = read<TableMembership[]>(MEMBERSHIPS_KEY, []);
    const table = tables.find((item) => item.inviteCode === inviteCode.trim().toUpperCase());
    if (!table) throw new Error("Code d'invitation introuvable.");
    // A table without a game master is frozen.
    if (table.ownerId === null) {
      throw new Error("Cette partie n'a plus de meneur : personne ne peut la rejoindre avant qu'un meneur la reprenne.");
    }
    if (!memberships.some((item) => item.tableId === table.id && item.userId === userId)) {
      memberships.push({ tableId: table.id, userId, role: "joueur" });
      write(MEMBERSHIPS_KEY, memberships);
    }
    return toTable(table);
  }

  async setCapstickObtained(tableId: string, obtained: boolean): Promise<void> {
    this.requireMaster(tableId, "Seul un meneur de la table peut cocher « Capstick obtenu ».");
    const tables = read<Table[]>(TABLES_KEY, []);
    const table = tables.find((item) => item.id === tableId);
    if (!table) throw new Error("Table introuvable.");
    table.capstickObtained = obtained;
    table.updatedAt = new Date().toISOString();
    write(TABLES_KEY, tables);
  }

  async promoteToMaster(tableId: string, userId: string): Promise<void> {
    this.requireMaster(tableId, "Seul un meneur de la table peut faire passer un joueur meneur.");
    const memberships = read<TableMembership[]>(MEMBERSHIPS_KEY, []);
    const membership = memberships.find((item) => item.tableId === tableId && item.userId === userId);
    if (!membership) throw new Error("Ce joueur n'est pas dans la table.");
    membership.role = "mj";
    write(MEMBERSHIPS_KEY, memberships);
  }

  async demoteToPlayer(tableId: string, userId: string): Promise<void> {
    this.requireMaster(tableId, "Seul un meneur de la table peut faire repasser un meneur joueur.");
    if (this.ownerOf(tableId) === userId) throw new Error("Le créateur de la table reste meneur.");
    const memberships = read<TableMembership[]>(MEMBERSHIPS_KEY, []);
    const membership = memberships.find((item) => item.tableId === tableId && item.userId === userId);
    if (!membership) throw new Error("Ce membre n'est pas dans la table.");
    membership.role = "joueur";
    write(MEMBERSHIPS_KEY, memberships);
  }

  async removeMember(tableId: string, userId: string): Promise<void> {
    this.requireMaster(tableId, "Seul un meneur de la table peut en retirer un membre.");
    if (this.ownerOf(tableId) === userId) throw new Error("Le créateur de la table ne peut pas en être retiré.");
    this.dropMembership(tableId, userId, "Ce membre n'est pas dans la table.");
  }

  async renameMember(tableId: string, userId: string, pseudonyme: string): Promise<void> {
    this.requireMaster(tableId, "Seul un meneur de la table peut renommer un de ses joueurs.");
    const membership = read<TableMembership[]>(MEMBERSHIPS_KEY, []).find((item) => item.tableId === tableId && item.userId === userId);
    const users = read<LocalUser[]>(USERS_KEY, []);
    const user = users.find((item) => item.id === userId);
    if (!membership || !user) throw new Error("Ce joueur n'est pas dans la table.");
    if (membership.role !== "joueur") throw new Error("Un meneur ne renomme que les joueurs de sa table, pas les autres meneurs.");
    this.setPseudonyme(users, user, pseudonyme);
  }

  async leaveTable(tableId: string): Promise<void> {
    const session = readSession<AppUser | null>();
    if (!session) throw new Error("Vous devez être connecté.");
    if (this.ownerOf(tableId) === session.id) throw new Error("Le créateur ne quitte pas sa table : il peut la supprimer.");
    this.dropMembership(tableId, session.id, "Vous n'êtes pas dans cette table.");
    // The last member of a table without a game master takes it away.
    const empty = !read<TableMembership[]>(MEMBERSHIPS_KEY, []).some((item) => item.tableId === tableId);
    if (empty && this.ownerOf(tableId) === null) {
      write(TABLES_KEY, read<Table[]>(TABLES_KEY, []).filter((item) => item.id !== tableId));
      this.forgetLostNotes();
      this.forgetLostMaps();
    }
  }

  /** As the database does (`list_masterless_tables`): for a game master of the site, of one table at least. */
  async listMasterlessTables(): Promise<MasterlessTable[]> {
    const session = readSession<AppUser | null>();
    if (!session) throw new Error("Vous devez être connecté.");
    const memberships = read<TableMembership[]>(MEMBERSHIPS_KEY, []);
    if (!memberships.some((item) => item.userId === session.id && item.role === "mj")) return [];
    const users = read<LocalUser[]>(USERS_KEY, []);
    return read<Table[]>(TABLES_KEY, [])
      .filter((table) => table.ownerId === null)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.name.localeCompare(b.name, "fr") || a.id.localeCompare(b.id))
      .map((table) => ({
        id: table.id,
        name: table.name,
        members: memberships
          .filter((item) => item.tableId === table.id)
          .flatMap((item) => users.find((user) => user.id === item.userId) ?? [])
          .sort((a, b) => a.pseudonyme.localeCompare(b.pseudonyme, "fr"))
          .map((user) => user.displayName),
      }));
  }

  /**
   * As the database does (`take_over_table`): a game master of the site becomes the creator and the game master
   * of a table left without one, whether they were one of its players or not.
   */
  async takeOverTable(tableId: string): Promise<Table> {
    const session = readSession<AppUser | null>();
    if (!session) throw new Error("Vous devez être connecté.");
    const memberships = read<TableMembership[]>(MEMBERSHIPS_KEY, []);
    if (!memberships.some((item) => item.userId === session.id && item.role === "mj")) {
      throw new Error("Seul un meneur (d'au moins une table) peut reprendre une partie sans meneur.");
    }
    const tables = read<Table[]>(TABLES_KEY, []);
    const table = tables.find((item) => item.id === tableId);
    if (!table || table.ownerId !== null) throw new Error("Cette partie n'est pas sans meneur.");
    table.ownerId = session.id;
    table.updatedAt = new Date().toISOString();
    const membership = memberships.find((item) => item.tableId === tableId && item.userId === session.id);
    if (membership) membership.role = "mj";
    else memberships.push({ tableId, userId: session.id, role: "mj" });
    write(TABLES_KEY, tables);
    write(MEMBERSHIPS_KEY, memberships);
    return toTable(table);
  }

  async renameTable(tableId: string, name: string): Promise<void> {
    this.requireMaster(tableId, "Seul un meneur de la table peut la renommer.");
    const cleanName = cleanTableName(name);
    this.updateTable(tableId, (table) => { table.name = cleanName; });
  }

  async deleteTable(tableId: string): Promise<void> {
    const session = readSession<AppUser | null>();
    if (!session || this.ownerOf(tableId) !== session.id) throw new Error("Seul le créateur de la table peut la supprimer.");
    write(TABLES_KEY, read<Table[]>(TABLES_KEY, []).filter((item) => item.id !== tableId));
    write(MEMBERSHIPS_KEY, read<TableMembership[]>(MEMBERSHIPS_KEY, []).filter((item) => item.tableId !== tableId));
    write(ENCOUNTERS_KEY, read<StoredEncounter[]>(ENCOUNTERS_KEY, []).filter((item) => item.tableId !== tableId));
    this.keepBattles((battle) => battle.tableId !== tableId);
    this.keepShopping((one) => one.tableId !== tableId);
    this.forgetLostNotes();
    this.forgetLostMaps();
    this.followHours();
  }

  async regenerateInviteCode(tableId: string): Promise<string> {
    this.requireMaster(tableId, "Seul un meneur de la table peut changer son code d'invitation.");
    const inviteCode = crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
    this.updateTable(tableId, (table) => { table.inviteCode = inviteCode; });
    return inviteCode;
  }

  private ownerOf(tableId: string): string | null | undefined {
    return read<Table[]>(TABLES_KEY, []).find((item) => item.id === tableId)?.ownerId;
  }

  private updateTable(tableId: string, change: (table: Table) => void): void {
    const tables = read<Table[]>(TABLES_KEY, []);
    const table = tables.find((item) => item.id === tableId);
    if (!table) throw new Error("Table introuvable.");
    change(table);
    table.updatedAt = new Date().toISOString();
    write(TABLES_KEY, tables);
  }

  private dropMembership(tableId: string, userId: string, missing: string): void {
    const memberships = read<TableMembership[]>(MEMBERSHIPS_KEY, []);
    const kept = memberships.filter((item) => !(item.tableId === tableId && item.userId === userId));
    if (kept.length === memberships.length) throw new Error(missing);
    write(MEMBERSHIPS_KEY, kept);
    this.followHours();
  }

  /** As `follow_table_hour` (0026): the characters who no longer play at a table live by the hour of their others. */
  private followHours(): void {
    writeCharacters(readCharacters());
  }

  /** As the functions of the database do: only a game master of the table goes further. */
  private requireMaster(tableId: string, message: string): void {
    const session = readSession<AppUser | null>();
    const isMaster = Boolean(session) && read<TableMembership[]>(MEMBERSHIPS_KEY, [])
      .some((item) => item.tableId === tableId && item.userId === session?.id && item.role === "mj");
    if (!isMaster) throw new Error(message);
  }

  async setTableScenario(tableId: string, scenario: Scenario): Promise<void> {
    this.requireMaster(tableId, "Seul un meneur de la table peut choisir son scénario.");
    if (!SCENARIOS.some((item) => item.value === scenario)) throw new Error("Scénario inconnu.");
    this.updateTable(tableId, (table) => { table.scenario = scenario; });
  }

  async setTableZone(tableId: string, zone: string): Promise<Table> {
    this.requireMaster(tableId, "Seul un meneur de la table dit où elle se trouve.");
    if (!ZONES.some((one) => one.id === zone)) throw new Error("Zone inconnue.");
    if (this.moveTable(tableId, zone)) {
      this.addEvents([{ tableId, authorId: this.actingUser().id, characterId: null, type: "zone", secret: false, payload: { zone } }]);
    }
    return toTable(read<Table[]>(TABLES_KEY, []).find((table) => table.id === tableId)!);
  }

  /** As `set_table_clock` (0026). */
  async setTableClock(tableId: string, clock: number | null): Promise<Table> {
    const user = this.actingUser();
    this.requireMaster(tableId, "Seul un meneur de la table change l'heure.");
    if (clock !== null && !(Number.isInteger(clock) && clock >= 0 && clock <= LAST_CLOCK)) throw new Error("L'heure va du jour 1 à 0 h au jour 1000.");
    const before = read<Table[]>(TABLES_KEY, []).find((table) => table.id === tableId);
    const from = clockOf(before);
    const characters = readCharacters();
    // Whatever the hour, those who rested at the camp are done.
    const rested = characters.filter((character) => character.tables.some((one) => one.tableId === tableId && one.resting)).sort(byCreation);
    for (const character of rested) for (const one of character.tables) if (one.tableId === tableId) delete one.resting;
    if (clock === null || clock === from) {
      this.updateTable(tableId, (table) => { delete table.clockOffer; });
      writeCharacters(characters);
      this.addEvents(rested.map((character) => ({
        tableId, authorId: user.id, characterId: character.id, type: "camp", secret: false, payload: { action: "end", characterName: character.sheet.name ?? "" },
      })));
      return toTable(read<Table[]>(TABLES_KEY, []).find((table) => table.id === tableId)!);
    }
    this.updateTable(tableId, (table) => {
      Object.assign(table, { clock, clockAt: new Date().toISOString() });
      delete table.clockOffer;
    });
    this.addEvents([{ tableId, authorId: user.id, characterId: null, type: "clock", secret: false, payload: { from, to: clock, dayStart: before?.dayStart ?? 0 } }]);
    // A Pokémon left in the PC for a whole game day has no status any more. An hour set by mistake, then put right, is no time there.
    for (const character of this.charactersOfTable(tableId, characters)) {
      let healed = 0;
      for (const pokemon of character.pokemon) {
        if (pokemon.slot !== null || pokemon.sealed || pokemon.status === null) continue;
        pokemon.pcMinutes = Math.max(0, Math.min(DAY, (pokemon.pcMinutes ?? 0) + clock - from));
        if (pokemon.pcMinutes < DAY) continue;
        pokemon.status = null;
        healed += 1;
      }
      if (healed === 0) continue;
      character.updatedAt = new Date().toISOString();
      this.logCharacterEvent(user.id, character, tableId, "heal", { place: "pc", count: healed });
    }
    this.hourToEncounter(user.id, tableId, characters);
    writeCharacters(characters);
    return toTable(read<Table[]>(TABLES_KEY, []).find((table) => table.id === tableId)!);
  }

  /** As `set_table_day_start` (0026). */
  async setTableDayStart(tableId: string, hour: number): Promise<Table> {
    this.requireMaster(tableId, "Seul un meneur de la table change l'heure.");
    if (!Object.hasOwn(DAY_STARTS, hour)) throw new Error("Le jour de jeu change à minuit ou à 6 h.");
    const table = () => toTable(read<Table[]>(TABLES_KEY, []).find((one) => one.id === tableId)!);
    if (table().dayStart !== hour) {
      this.updateTable(tableId, (one) => { one.dayStart = hour; });
      this.addEvents([{ tableId, authorId: this.actingUser().id, characterId: null, type: "clock", secret: false, payload: { dayStart: hour } }]);
    }
    return table();
  }

  /** As `apply_hour_to_encounter` (0026, 0030): the wild Pokémon met change their form with the hour too. */
  private hourToEncounter(userId: string, tableId: string, characters: StoredCharacter[]): void {
    const encounters = read<StoredEncounter[]>(ENCOUNTERS_KEY, []);
    const moment = momentOf(clockOf(read<Table[]>(TABLES_KEY, []).find((one) => one.id === tableId)));
    const met = encounters.filter((one) => one.tableId === tableId && one.state === "active");
    for (const encounter of met) {
      const form = hourForm(encounter.formId, encounter.sex, moment);
      encounter.period = moment;
      if (form === encounter.formId) continue;
      const base = hourFormHp(form);
      Object.assign(encounter, {
        formId: form, types: hourTypes(form, encounter.types), hp: hpInForm(encounter, form),
        maxHp: base === undefined ? encounter.maxHp : Math.max(1, hpAtLevel(base, encounter.level)),
      });
      this.markPokedexSeen(userId, tableId, form, characters);
    }
    if (met.length > 0) write(ENCOUNTERS_KEY, encounters);
  }

  /** As `offer_clock` (0029): several fights only propose an hour; a rest at the camp comes before them. For as long, the last reason is told. */
  private offerClock(tableId: string, reason: keyof typeof OFFER_MINUTES): void {
    const tables = read<Table[]>(TABLES_KEY, []);
    const table = tables.find((one) => one.id === tableId);
    if (!table || (table.clockOffer?.minutes ?? 0) > OFFER_MINUTES[reason]) return;
    table.clockOffer = { reason, minutes: OFFER_MINUTES[reason], at: new Date().toISOString() };
    write(TABLES_KEY, tables);
  }

  /** As `move_table` (0029): a restore point before, everyone goes out of their shop, an hour is proposed; false: the table was there already. */
  private moveTable(tableId: string, zone: string): boolean {
    const table = read<Table[]>(TABLES_KEY, []).find((item) => item.id === tableId);
    const from = table && toTable(table).zone;
    if (!from || from === zone) return false;
    this.addRestorePoint(tableId, "zone", { from, to: zone });
    this.updateTable(tableId, (one) => this.arriveIn(one, zone));
    this.closeShops(tableId);
    this.offerClock(tableId, "zone");
    return true;
  }

  /** As the trigger `tables_note_zone` (0028): the zone is visited, and the characters of the players come in there. The caller saves the table. */
  private arriveIn(table: Table, zone: string): void {
    const from = zoneOf(table);
    if (from !== zone) {
      Object.assign(table, { cameFrom: from, visited: [...new Set([...visitedBy(table), zone])].sort() });
      const npcs = new Set(readCharacters().filter((character) => character.npc).map((character) => character.id));
      this.keepPlaces((place) => place.tableId !== table.id || npcs.has(place.characterId));
      this.leaveZone(table.id, zone);
    }
    table.zone = zone;
  }

  /**
   * As `follow_table_day` (0030), when a table leaves a zone for another: the encounters it had there end, but those of a fight that goes on;
   * the Pokémon left behind go; neither a Capstick nor a Repousse holds any longer.
   */
  private leaveZone(tableId: string, zone: string): void {
    const fought = this.foughtAt(tableId);
    const encounters = read<StoredEncounter[]>(ENCOUNTERS_KEY, []);
    const over = encounters.filter((one) => one.tableId === tableId && one.state === "active" && one.zone !== zone && !fought.includes(one.id));
    for (const one of over) {
      Object.assign(one, { state: "ended", endedAt: new Date().toISOString(), awaiting: false, throwRequests: [] });
      this.noteVisibleGone(one);
    }
    if (over.length > 0) write(ENCOUNTERS_KEY, encounters);
    this.changeVisible((one) => one.tableId === tableId, (one) => {
      const gone = one.leftBehind === true && one.goneAt === null && one.zone !== zone;
      return { ...one, heldBy: null, triedBy: null, ...(gone ? { goneAt: stamp() } : {}) };
    });
    write(REPELLED_KEY, read<StoredRepel[]>(REPELLED_KEY, []).filter((one) => one.tableId !== tableId));
  }

  /**
   * As the trigger `table_events_bring_visible_back` (0029, 0030), after a return to a restore point: what was in sight and went since is there
   * again, as it was then; those that came since go; neither an attempt with the Capstick nor a Repousse of after the point holds.
   */
  private undoOnMap(tableId: string, at: string): void {
    const after = (date: string | null | undefined) => date != null && date > at;
    write(MAP_POKEMON_KEY, read<StoredVisible[]>(MAP_POKEMON_KEY, []).filter((one) => one.tableId !== tableId || one.n !== null || !after(one.createdAt)).map((one) => {
      if (one.tableId !== tableId) return one;
      const back = { ...one, triedBy: null, ...(after(one.goneAt) ? { goneAt: null } : {}) };
      if (after(one.hurtAt)) Object.assign(back, { hp: null, status: null, hurtAt: null, bartered: [], bonus: one.fedAt ? NANAB_BONUS : 0 });
      if (after(one.fedAt)) Object.assign(back, { fedAt: null, bonus: Math.max(0, (back.bonus ?? 0) - NANAB_BONUS) });
      if (after(one.capstickAt)) Object.assign(back, { capstick: null, capstickAt: null, heldBy: null });
      return back;
    }));
    write(MAP_ITEMS_KEY, read<StoredGround[]>(MAP_ITEMS_KEY, []).map((one) => (one.tableId === tableId && after(one.takenAt) ? { ...one, takenAt: null, takenBy: null } : one)));
    write(REPELLED_KEY, read<StoredRepel[]>(REPELLED_KEY, []).filter((one) => one.tableId !== tableId || !after(one.at)));
  }

  private changeVisible(which: (one: StoredVisible) => boolean, change: (one: StoredVisible) => StoredVisible): void {
    const known = read<StoredVisible[]>(MAP_POKEMON_KEY, []);
    if (known.some(which)) write(MAP_POKEMON_KEY, known.map((one) => (which(one) ? change(one) : one)));
  }

  private keepPlaces(kept: (place: StoredPlace) => boolean): void {
    const places = read<StoredPlace[]>(MAP_PLACES_KEY, []);
    if (!places.every(kept)) write(MAP_PLACES_KEY, places.filter(kept));
  }

  /** As `on delete cascade`: the places, the maps and the Pokémon in sight of a table go with it. */
  private forgetLostMaps(): void {
    const tables = new Set(read<Table[]>(TABLES_KEY, []).map((table) => table.id));
    for (const key of [MAP_PLACES_KEY, ZONE_MAPS_KEY, MAP_POKEMON_KEY, MAP_ITEMS_KEY, REPELLED_KEY]) {
      const kept = read<Array<{ tableId: string }>>(key, []);
      if (kept.some((one) => !tables.has(one.tableId))) write(key, kept.filter((one) => tables.has(one.tableId)));
    }
  }

  // ---------------------------------------------------------------------------------------------------------
  // The map of the zone of a table: as the functions of the migrations 0028_carte_de_zone.sql, 0029_pokemon_visibles.sql and
  // 0030_rencontres_par_personnage.sql do.

  /** The table of a member of it. */
  private memberTable(userId: string, tableId: string): Table {
    const table = read<Table[]>(TABLES_KEY, []).find((one) => one.id === tableId);
    if (!table || this.roleIn(userId, tableId) === null) throw new Error("Vous n'êtes pas dans cette table.");
    return table;
  }

  private fightsAt(tableId: string, characterId: string): boolean {
    return this.fightersOf(tableId).includes(characterId);
  }

  /** As `in_sight`: this Pokémon is in sight at the table now, one of the day or one left behind. */
  private isInSight(table: Table, one: StoredVisible): boolean {
    return one.tableId === table.id && one.zone === zoneOf(table) && one.goneAt === null && (one.leftBehind === true || one.day === dayOf(table));
  }

  /** Those of a table, as the map shows them: the two of the day first, then as they came. */
  private sightsOf(table: Table): StoredVisible[] {
    return read<StoredVisible[]>(MAP_POKEMON_KEY, []).filter((one) => this.isInSight(table, one))
      .sort((a, b) => (a.n ?? 3) - (b.n ?? 3) || (a.createdAt ?? "").localeCompare(b.createdAt ?? "") || a.id.localeCompare(b.id));
  }

  /**
   * As `fill_map`: the two Pokémon in sight of the zone of a table, and its object on the ground, drawn the first time it is there in the game
   * day; none in a zone without any.
   */
  private async fillMap(tableId: string): Promise<void> {
    const [data, drops] = await Promise.all([loadEncounters(), loadDrops()]);
    const table = read<Table[]>(TABLES_KEY, []).find((one) => one.id === tableId);
    if (!table) return;
    const here = { tableId, zone: zoneOf(table), day: dayOf(table) };
    const isHere = (one: { tableId: string; zone: string; day: number }) => one.tableId === tableId && one.zone === here.zone && one.day === here.day;
    const known = read<StoredVisible[]>(MAP_POKEMON_KEY, []);
    const drawn = [1, 2].filter((n) => !known.some((one) => isHere(one) && one.n === n))
      .flatMap((n): StoredVisible[] => {
        const pokemon = drawVisible(data, table, here.zone);
        return pokemon ? [{ id: crypto.randomUUID(), ...here, n, ...pokemon, goneAt: null }] : [];
      });
    if (drawn.length > 0) write(MAP_POKEMON_KEY, [...known, ...drawn]);
    const grounds = read<StoredGround[]>(MAP_ITEMS_KEY, []);
    const item = grounds.some(isHere) ? null : drawDrop(drops[here.zone], { finder: false, refused: () => false });
    if (item !== null) write(MAP_ITEMS_KEY, [...grounds, { id: crypto.randomUUID(), ...here, item, takenAt: null, takenBy: null }]);
  }

  /** As the trigger `table_encounters_visible_gone`: beaten, caught or fled, one that was in sight is no longer there. */
  private noteVisibleGone({ visibleId, state, hp }: StoredEncounter): void {
    if (!visibleId || (state === "ended" && hp !== 0)) return;
    const goneAt = stamp();
    this.changeVisible((one) => one.id === visibleId, (one) => ({ ...one, goneAt }));
  }

  /** As `stay_on_map`: a Pokémon that its character leaves stays in sight as it is, when it still stands. Says whether it does. */
  private stayOnMap(encounter: StoredEncounter): boolean {
    const { id, tableId, zone, place, spot, formId, level, sex, shiny, types, restricted, hp, bonus, visibleId, carries, createdAt } = encounter;
    if (hp === 0) return false;
    const state = {
      formId, level, hp, bonus, status: (MAJOR_STATUSES as readonly string[]).includes(encounter.status ?? "") ? encounter.status : null,
      hurtAt: stamp(), fedAt: encounter.fedAt ?? null, bartered: [...(encounter.bartered ?? [])],
    };
    const known = read<StoredVisible[]>(MAP_POKEMON_KEY, []);
    if (visibleId) {
      const there = known.some((one) => one.id === visibleId && one.goneAt === null);
      if (there) write(MAP_POKEMON_KEY, known.map((one) => (one.id === visibleId ? { ...one, ...state } : one)));
      return there;
    }
    const table = read<Table[]>(TABLES_KEY, []).find((one) => one.id === tableId)!;
    if (zone !== zoneOf(table)) return false;
    write(MAP_POKEMON_KEY, [...known, {
      id, tableId, zone, day: dayOf(table), n: null, leftBehind: true, place, spot: spot ?? null, sex, shiny, types: [...types], restricted, goneAt: null,
      carries: carries ?? null, createdAt, ...state,
    }]);
    return true;
  }

  /** As `meet_visible`: the encounter of one in sight, as it is, by a character or by the whole table. `beforeWrite`: as `drawEncounter`. */
  private async meetVisible(user: { id: string }, { id, tableId, zone, level, sex, shiny, restricted, ...one }: StoredVisible, metBy: string | null, beforeWrite: () => void): Promise<Encounter> {
    const moment = momentOf(clockOf(read<Table[]>(TABLES_KEY, []).find((table) => table.id === tableId)));
    const formId = hourForm(one.formId, sex, moment);
    const base = await formBaseHp(formId);
    this.checkReplaced(tableId, metBy);
    beforeWrite();
    return this.beginEncounter(user, {
      tableId, zone, place: one.place ?? "visible", period: moment, season: currentSeason(), formId, level, sex, shiny, types: hourTypes(formId, one.types), restricted,
      metBy, spot: null, from: null, visibleId: id, capstick: one.capstick ?? null, carries: one.carries ?? null,
    }, base, readCharacters().find((character) => character.id === metBy)?.sheet.name ?? (metBy ? "" : undefined), {
      hp: one.hp == null ? null : hpInForm({ formId: one.formId, hp: one.hp, level }, formId), status: one.status ?? null, bonus: one.bonus ?? 0,
      fedAt: one.fedAt ?? null, bartered: [...(one.bartered ?? [])],
    });
  }

  /** As `knows_species`: the character the user plays at the table saw or owns the species. */
  private knowsSpecies(tableId: string, species: string, characters: StoredCharacter[]): boolean {
    const viewer = this.sessionUser();
    const activeId = viewer ? this.activeCharacterOf(tableId, viewer.id, characters) : null;
    const mark = characters.find((one) => one.id === activeId)?.pokedex?.find((one) => one.pokemonId === species);
    return mark?.seen === true || mark?.owned === true;
  }

  async tableMap(tableId: string): Promise<TableMap> {
    const user = this.actingUser();
    this.memberTable(user.id, tableId);
    await this.fillMap(tableId);
    const table = this.memberTable(user.id, tableId);
    const master = this.roleIn(user.id, tableId) === "mj";
    const zone = zoneOf(table);
    const visited = visitedBy(table);
    const characters = new Map(readCharacters().map((character) => [character.id, character]));
    const seen = ({ characterId, zone: where }: StoredPlace) => {
      const character = characters.get(characterId);
      if (!character || !this.tablesOf(character).includes(tableId)) return false;
      return character.npc ? master || visited.includes(where) : where === zone;
    };
    return {
      zone, visited, cameFrom: table.cameFrom ?? null, weather: table.weather ?? null, masterOnline: this.masterOnline(tableId, user.id),
      mapVersion: read<StoredMap[]>(ZONE_MAPS_KEY, []).find((one) => one.tableId === tableId && one.zone === zone)?.version ?? 0,
      places: read<StoredPlace[]>(MAP_PLACES_KEY, []).filter((place) => place.tableId === tableId && seen(place))
        .sort((a, b) => (a.characterId < b.characterId ? -1 : 1)).map(({ tableId: _table, ...place }) => place),
      repelled: read<StoredRepel[]>(REPELLED_KEY, []).filter((one) => one.tableId === tableId && one.zone === zone).map((one) => one.characterId).sort(),
      fighting: this.fightersOf(tableId),
      fights: this.goingOn(tableId).map((battle) => ({ characters: [...battle.characters], encounters: encountersOf(battle) })),
      ground: read<StoredGround[]>(MAP_ITEMS_KEY, []).filter((one) => one.tableId === tableId && one.zone === zone && one.day === dayOf(table) && one.takenAt === null)
        .map(({ id, item }) => ({ id, item }))[0] ?? null,
      pokemon: this.sightsOf(table).map(({ id, level, sex, shiny, ...one }) => {
        const formId = hourForm(one.formId, sex, momentOf(clockOf(table)));
        return {
          id, formId, level, sex, shiny, types: master || this.knowsSpecies(tableId, formId, [...characters.values()]) ? hourTypes(formId, one.types) : null,
          place: one.place ?? "visible", spot: one.spot ?? null, left: one.leftBehind === true, fed: Boolean(one.fedAt), capstick: one.capstick ?? null,
          heldBy: one.heldBy ?? null, triedBy: one.triedBy ?? null,
        };
      }),
    };
  }

  async moveOnMap(tableId: string, zone: string, moves: MapMove[]): Promise<TableMap> {
    const user = this.actingUser();
    const table = this.memberTable(user.id, tableId);
    const master = this.roleIn(user.id, tableId) === "mj";
    if (!Array.isArray(moves) || moves.length < 1 || moves.length > 100) throw new Error(BAD_MOVE);
    if (zone !== zoneOf(table)) throw new Error(MOVED_ZONE);
    const characters = readCharacters();
    let places = read<StoredPlace[]>(MAP_PLACES_KEY, []);
    for (const { characterId, x, y } of moves) {
      const character = characters.find((one) => one.id === characterId && !one.draft && this.tablesOf(one).includes(tableId));
      if (!character) throw new Error("Ce personnage ne joue pas à cette table.");
      if (!master) {
        if (character.npc || character.userId !== user.id) throw new Error(NOT_YOUR_CHARACTER);
        this.checkPresence(user, tableId, character);
        if (this.fightsAt(tableId, character.id)) throw new Error("Ce personnage est en combat : il bougera après.");
        if (this.meets(tableId, character.id)) throw new Error(IN_ENCOUNTER);
      }
      const before = places.find((place) => place.tableId === tableId && place.characterId === characterId);
      places = places.filter((place) => place !== before);
      if (character.npc && x === undefined && y === undefined) continue;
      if (!isSpot({ x, y })) throw new Error(BAD_MOVE);
      places.push({ tableId, characterId, zone, x: x!, y: y!, searched: before?.zone === zone && before.searched });
    }
    write(MAP_PLACES_KEY, places);
    return this.tableMap(tableId);
  }

  async searchGrass(tableId: string, characterId: string, zone: string, spot: MapSpot, type: string | null = null, from: MapSpot | null = null): Promise<Encounter> {
    const user = this.actingUser();
    const character = readCharacters().find((one) => one.id === characterId && !one.draft && this.tablesOf(one).includes(tableId));
    if (!character) throw new Error("Ce personnage ne joue pas à cette table.");
    if (character.userId !== user.id && this.roleIn(user.id, tableId) !== "mj") throw new Error("Seul son joueur, ou un meneur de la table, fait fouiller un personnage.");
    this.checkPresence(user, tableId, character);
    if (!isSpot(spot) || (from && !isSpot(from))) throw new Error(BAD_MOVE);
    const check = () => {
      if (zone !== zoneOf(read<Table[]>(TABLES_KEY, []).find((table) => table.id === tableId)!)) throw new Error(MOVED_ZONE);
      if (this.fightsAt(tableId, characterId)) throw new Error("Ce personnage est en combat : il fouillera après.");
      if (this.meets(tableId, characterId)) throw new Error(BUSY);
    };
    check();
    // Again once the data of the zones are read: another tab may have started one meanwhile.
    const before = this.placeOf(tableId, characterId);
    const repelled = read<StoredRepel[]>(REPELLED_KEY, []).some((one) => one.tableId === tableId && one.characterId === characterId && one.zone === zone);
    const first = isRoute(zone) && !character.npc && !repelled && (before?.zone !== zone || !before.searched);
    const { x, y } = from ?? spot;
    const encounter = await this.drawEncounter(user, { tableId, zone, place: "herbes", metBy: characterId, spot: { x: spot.x, y: spot.y }, from: first ? { x, y } : null }, type || null, check);
    this.stand({ tableId, characterId, zone, x: spot.x, y: spot.y, searched: true });
    return encounter;
  }

  /** A character stands there from then on. */
  private stand(place: StoredPlace): void {
    const others = read<StoredPlace[]>(MAP_PLACES_KEY, []).filter((one) => !(one.tableId === place.tableId && one.characterId === place.characterId));
    write(MAP_PLACES_KEY, [...others, place]);
  }

  private placeOf(tableId: string, characterId: string): StoredPlace | undefined {
    return read<StoredPlace[]>(MAP_PLACES_KEY, []).find((place) => place.tableId === tableId && place.characterId === characterId);
  }

  /** As `meets`: this character has an encounter that goes on; null: that of the whole table. */
  private meets(tableId: string, characterId: string | null): boolean {
    return read<StoredEncounter[]>(ENCOUNTERS_KEY, []).some((item) => item.tableId === tableId && item.state === "active" && (item.metBy ?? null) === characterId);
  }

  /** As `begin_encounter`: another one takes the place of that of this character (null: of the whole table), unless a fight goes on against it. */
  private checkReplaced(tableId: string, characterId: string | null): void {
    const fought = this.foughtAt(tableId);
    if (read<StoredEncounter[]>(ENCOUNTERS_KEY, []).some((one) => one.state === "active" && (one.metBy ?? null) === characterId && fought.includes(one.id))) throw new Error(FOUGHT);
  }

  /** As `check_idle`: neither in a fight, nor in an encounter. */
  private checkIdle(tableId: string, characterId: string): void {
    if (this.fightsAt(tableId, characterId)) throw new Error(FIGHTING);
    if (this.meets(tableId, characterId)) throw new Error(BUSY);
  }

  /** As `check_actor`: the character, for its player or a game master of the table, while one is connected, and not asleep at the camp. */
  private actorOf(user: LocalUser, tableId: string, characterId: string | null, characters: StoredCharacter[]): StoredCharacter {
    const character = characters.find((one) => one.id === characterId && !one.draft && this.tablesOf(one).includes(tableId));
    if (!character) throw new Error("Ce personnage ne joue pas à cette table.");
    if (character.userId !== user.id && this.roleIn(user.id, tableId) !== "mj") throw new Error(NOT_YOURS);
    this.checkPresence(user, tableId, character);
    return character;
  }

  /** What the journal of the table says a character did there. */
  private noteDeed(authorId: string, tableId: string, character: StoredCharacter, payload: Record<string, unknown>): void {
    this.addEvents([{ tableId, authorId, characterId: character.id, type: "encounter", secret: false, payload: { ...payload, characterName: character.sheet.name ?? "" } }]);
  }

  /** As `attract_pokemon`: one more in sight, beside this character, for the day. Gives its form. */
  private attract(data: EncounterData, tableId: string, characterId: string): string {
    const table = read<Table[]>(TABLES_KEY, []).find((one) => one.id === tableId)!;
    const drawn = drawVisible(data, table, zoneOf(table));
    if (!drawn) throw new Error(NOTHING_COMES);
    if (this.sightsOf(table).length >= MOST_IN_SIGHT) throw new Error(CROWDED);
    const place = this.placeOf(tableId, characterId);
    const spot = place?.zone === zoneOf(table) ? { x: place.x, y: place.y } : null;
    write(MAP_POKEMON_KEY, [...read<StoredVisible[]>(MAP_POKEMON_KEY, []), {
      id: crypto.randomUUID(), tableId, zone: zoneOf(table), day: dayOf(table), n: null, ...drawn, spot, goneAt: null, createdAt: stamp(),
    }]);
    return drawn.formId;
  }

  /** As `repel_pokemon`: no first encounter for this character until the table leaves the zone; refused where it would do nothing. */
  private repel(tableId: string, character: StoredCharacter): void {
    const zone = zoneOf(read<Table[]>(TABLES_KEY, []).find((one) => one.id === tableId)!);
    const repelled = read<StoredRepel[]>(REPELLED_KEY, []);
    if (repelled.some((one) => one.tableId === tableId && one.characterId === character.id && one.zone === zone)) throw new Error(REPELLED);
    const place = this.placeOf(tableId, character.id);
    if (!isRoute(zone) || character.npc || (place?.zone === zone && place.searched)) throw new Error(NOTHING_TO_REPEL);
    write(REPELLED_KEY, [...repelled, { tableId, characterId: character.id, zone, at: stamp() }]);
  }

  async sweetScent(tableId: string, characterId: string, pokemonId: string, label: string): Promise<TableMap> {
    const data = await loadEncounters();
    const user = this.actingUser();
    const character = this.actorOf(user, tableId, characterId, readCharacters());
    this.checkIdle(tableId, characterId);
    const one = character.pokemon.find((pokemon) => pokemon.id === pokemonId && pokemon.slot !== null && !pokemon.sealed);
    if (!one) throw new Error("Ce Pokémon n'est pas dans l'équipe de ce personnage.");
    if (!one.moves.includes(SCENT)) throw new Error(`Ce Pokémon ne connaît pas ${SCENT}.`);
    if (one.hp === 0) throw new Error(`Ce Pokémon est K.O. : il ne peut pas utiliser ${SCENT}.`);
    this.noteDeed(user.id, tableId, character, { action: "scent", pokemon: eventLabel(label), formId: this.attract(data, tableId, characterId) });
    return this.tableMap(tableId);
  }

  async takeGround(tableId: string, groundId: string, characterId: string, spot: MapSpot): Promise<GroundTaken> {
    const data = await loadEncounters();
    const user = this.actingUser();
    const characters = readCharacters();
    const character = this.actorOf(user, tableId, characterId, characters);
    if (!isSpot(spot)) throw new Error(BAD_MOVE);
    const table = read<Table[]>(TABLES_KEY, []).find((one) => one.id === tableId)!;
    const zone = zoneOf(table);
    const find = () => {
      this.checkIdle(tableId, characterId);
      const ground = read<StoredGround[]>(MAP_ITEMS_KEY, [])
        .find((one) => one.id === groundId && one.tableId === tableId && one.zone === zone && one.day === dayOf(table) && one.takenAt === null);
      if (!ground) throw new Error(NO_GROUND);
      return ground;
    };
    const { item } = find();
    const drawn = Math.random() < GROUND_CHANCE ? await drawGround(data, table, zone, item) : null;
    const base = drawn ? await formBaseHp(drawn.formId) : undefined;
    find();
    if (!drawn) bagAdd(character, item, 1);
    write(MAP_ITEMS_KEY, read<StoredGround[]>(MAP_ITEMS_KEY, []).map((one) => (one.id === groundId ? { ...one, takenAt: stamp(), takenBy: characterId } : one)));
    const before = this.placeOf(tableId, characterId);
    this.stand({ tableId, characterId, zone, x: spot.x, y: spot.y, searched: before?.zone === zone && before.searched });
    if (!drawn) {
      character.updatedAt = new Date().toISOString();
      writeCharacters(characters);
      this.logCharacterEvent(user.id, character, tableId, "item", { action: "ground", item, quantity: 1 });
      return { item, encounter: null };
    }
    this.noteDeed(user.id, tableId, character, { action: "ground", item, formId: drawn.formId });
    const encounter = this.beginEncounter(user, {
      tableId, zone, place: "visible", ...drawn, metBy: characterId, spot: { x: spot.x, y: spot.y }, from: null, visibleId: null, carries: item,
    }, base, character.sheet.name ?? "");
    return { item, encounter };
  }

  async feedPokemon(tableId: string, characterId: string, targetId: string): Promise<TableMap> {
    const user = this.actingUser();
    const characters = readCharacters();
    const character = this.actorOf(user, tableId, characterId, characters);
    const table = read<Table[]>(TABLES_KEY, []).find((one) => one.id === tableId)!;
    const encounters = read<StoredEncounter[]>(ENCOUNTERS_KEY, []);
    const met = encounters.find((one) => one.tableId === tableId && one.state === "active" && (one.id === targetId || one.visibleId === targetId));
    const seen = met ? undefined : this.sightsOf(table).find((one) => one.id === targetId);
    const formId = met?.formId ?? (seen && hourForm(seen.formId, seen.sex, momentOf(clockOf(table))));
    if (formId === undefined) throw new Error(GONE);
    if (this.fightsAt(tableId, characterId) || (met && this.foughtAt(tableId).includes(met.id))) throw new Error(FEED_BEFORE);
    if (traderOf(formId)) throw new Error(FEED_TRADER);
    if ((met ?? seen)?.fedAt) throw new Error(FED);
    if (((character.items ?? []).find((line) => line.item === BARTER_PRICE)?.quantity ?? 0) < 1) throw new Error(`Il n'y a pas de « ${BARTER_PRICE} » dans le sac.`);
    bagAdd(character, BARTER_PRICE, -1);
    character.updatedAt = new Date().toISOString();
    writeCharacters(characters);
    const fed = { fedAt: stamp(), bonus: Math.min(100, ((met ?? seen)?.bonus ?? 0) + NANAB_BONUS) };
    if (met) {
      Object.assign(met, fed);
      write(ENCOUNTERS_KEY, encounters);
    } else this.changeVisible((one) => one.id === targetId, (one) => ({ ...one, ...fed }));
    this.noteDeed(user.id, tableId, character, { action: "nanab", formId });
    return this.tableMap(tableId);
  }

  async capstickPokemon(tableId: string, pokemonId: string, action: CapstickAction, characterId: string | null = null): Promise<TableMap> {
    const user = this.actingUser();
    const characters = readCharacters();
    if (!["try", "stop", "caught", "attack", "flee", "stay", "free"].includes(action)) throw new Error("Action inconnue.");
    const actor = action === "try" || action === "stop" ? this.actorOf(user, tableId, characterId, characters) : null;
    if (!actor) this.requireMaster(tableId, "Seul un meneur de la table dit ce que donne le Capstick.");
    const table = read<Table[]>(TABLES_KEY, []).find((one) => one.id === tableId)!;
    const one = this.sightsOf(table).find((item) => item.id === pokemonId);
    if (!one) throw new Error(GONE);
    const formId = hourForm(one.formId, one.sex, momentOf(clockOf(table)));
    const here = (item: StoredVisible) => item.id === pokemonId;
    let who = actor;
    if (actor && action === "try") {
      this.checkIdle(tableId, actor.id);
      if (read<StoredEncounter[]>(ENCOUNTERS_KEY, []).some((item) => item.tableId === tableId && item.state === "active" && item.visibleId === pokemonId)) {
        throw new Error("Ce Pokémon est déjà en pleine rencontre.");
      }
      const refusal = !actor.capstick ? "Ce personnage n'a pas de Capstick." : one.heldBy ? "Un Capstick contrôle déjà ce Pokémon."
        : one.triedBy && one.triedBy !== actor.id ? "Un autre personnage essaie déjà de le capsticker."
          : capstickRefusal(actor.capstickUpgrades ?? 0, { types: hourTypes(formId, one.types), water: one.place === "eau", restricted: one.restricted });
      if (refusal) throw new Error(refusal);
      this.changeVisible((item) => item.tableId === tableId && item.triedBy === actor.id, (item) => ({ ...item, triedBy: null }));
      this.changeVisible(here, (item) => ({ ...item, triedBy: actor.id }));
    } else if (action === "free") {
      if (!one.heldBy) throw new Error("Aucun Capstick ne contrôle ce Pokémon.");
      who = characters.find((item) => item.id === one.heldBy) ?? null;
      this.changeVisible(here, (item) => ({ ...item, heldBy: null }));
    } else {
      if (!one.triedBy || (action === "stop" && one.triedBy !== actor?.id)) throw new Error("Personne n'essaie de capsticker ce Pokémon.");
      who = characters.find((item) => item.id === one.triedBy) ?? null;
      if (action === "attack") this.checkIdle(tableId, one.triedBy);
      this.changeVisible(here, (item) => ({
        ...item, triedBy: null, ...(action === "flee" ? { goneAt: stamp() } : {}),
        ...(action === "caught" ? { heldBy: one.triedBy, capstick: who?.capstickUpgrades ?? 0, capstickAt: stamp() } : {}),
      }));
    }
    if (who) this.noteDeed(user.id, tableId, who, { action: "capstick", outcome: action, formId });
    if (action === "attack" && who) await this.meetVisible(user, { ...one, triedBy: null }, who.id, () => undefined);
    return this.tableMap(tableId);
  }

  async approachPokemon(tableId: string, pokemonId: string, characterId: string | null, spot: MapSpot | null): Promise<Encounter> {
    const user = this.actingUser();
    const master = this.roleIn(user.id, tableId) === "mj";
    const character = readCharacters().find((one) => one.id === characterId && !one.draft && this.tablesOf(one).includes(tableId));
    if (!character && (characterId !== null || !master)) throw new Error("Ce personnage ne joue pas à cette table.");
    if (character) {
      if (character.userId !== user.id && !master) throw new Error(NOT_YOUR_CHARACTER);
      this.checkPresence(user, tableId, character);
      if (!spot || !isSpot(spot)) throw new Error(BAD_MOVE);
    }
    const find = () => {
      const table = read<Table[]>(TABLES_KEY, []).find((one) => one.id === tableId)!;
      const found = read<StoredVisible[]>(MAP_POKEMON_KEY, []).find((one) => one.id === pokemonId && this.isInSight(table, one));
      if (!found) throw new Error(GONE);
      if (character && this.fightsAt(tableId, character.id)) throw new Error("Ce personnage est en combat : il bougera après.");
      if (this.meets(tableId, character?.id ?? null)) throw new Error(character ? BUSY : TABLE_BUSY);
      if (read<StoredEncounter[]>(ENCOUNTERS_KEY, []).some((item) => item.tableId === tableId && item.state === "active" && item.visibleId === pokemonId)) throw new Error(TAKEN);
      return found;
    };
    const one = find();
    const encounter = await this.meetVisible(user, one, character?.id ?? null, find);
    if (character && spot) {
      const before = this.placeOf(tableId, character.id);
      this.stand({ tableId, characterId: character.id, zone: one.zone, x: spot.x, y: spot.y, searched: before?.zone === one.zone && before.searched });
    }
    return encounter;
  }

  async scanPokemon(pokemonId: string): Promise<string> {
    const user = this.actingUser();
    const one = read<StoredVisible[]>(MAP_POKEMON_KEY, []).find((item) => item.id === pokemonId);
    const table = one && read<Table[]>(TABLES_KEY, []).find((item) => item.id === one.tableId);
    if (!one || !table || this.roleIn(user.id, table.id) === null || !this.isInSight(table, one)) throw new Error(OUT_OF_SIGHT);
    const species = hourForm(one.formId, one.sex, momentOf(clockOf(table)));
    this.scanSpecies(user.id, table.id, species, readCharacters());
    return species;
  }

  async scanFighter(battleId: string, fighterId: string): Promise<string> {
    const user = this.actingUser();
    const battle = read<StoredBattle[]>(BATTLES_KEY, []).find((item) => item.id === battleId);
    if (!battle || this.roleIn(user.id, battle.tableId) === null) throw new Error("Combat introuvable.");
    if (battle.closed || battle.endedAt !== null) throw new RpcError("Ce combat est terminé.", BATTLE_OVER);
    const one = battle.shown.fighters.find((fighter) => fighter.id === fighterId);
    if (!one || one.place !== "terrain" || !POKEMON_ID.test(one.species) || outOfReach(one)) throw new Error(OUT_OF_SIGHT);
    const characters = readCharacters();
    this.scanSpecies(user.id, battle.tableId, one.species, characters);
    return one.species;
  }

  /** As `scan_species`: « vu » for the character this account plays at the table, even a beginner; saves the characters. */
  private scanSpecies(userId: string, tableId: string, species: string, characters: StoredCharacter[]): void {
    const scanner = characters.find((item) => item.id === this.activeCharacterOf(tableId, userId, characters));
    if (!scanner || scanner.draft) throw new Error("Seul un joueur qui a un personnage à la table scanne le Pokémon.");
    const mark = markOf(scanner, species);
    if (!mark.seen) {
      this.addEvents([{
        tableId, authorId: userId, characterId: scanner.id, type: "encounter", secret: false,
        payload: { action: "scan", characterName: scanner.sheet.name ?? "", formId: species },
      }]);
    }
    mark.seen = true;
    this.pokedexRewards(userId, scanner, tableId);
    writeCharacters(characters);
  }

  async setTableWeather(tableId: string, weather: MapWeather | null): Promise<Table> {
    this.requireMaster(tableId, "Seul un meneur de la table change la météo.");
    const wanted = weather || null;
    if (wanted !== null && !MAP_WEATHERS.includes(wanted)) throw new Error("Météo inconnue.");
    const table = () => toTable(read<Table[]>(TABLES_KEY, []).find((one) => one.id === tableId)!);
    if (table().weather !== wanted) {
      this.updateTable(tableId, (one) => { one.weather = wanted; });
      this.addEvents([{ tableId, authorId: this.actingUser().id, characterId: null, type: "zone", secret: false, payload: { weather: wanted ?? "" } }]);
    }
    return table();
  }

  async setZoneVisited(tableId: string, zone: string, visited: boolean): Promise<Table> {
    this.requireMaster(tableId, "Seul un meneur de la table dit où elle est allée.");
    if (!ZONES.some((one) => one.id === zone)) throw new Error("Zone inconnue.");
    this.updateTable(tableId, (one) => {
      const others = (one.visited ?? []).filter((id) => id !== zone);
      one.visited = visited ? [...others, zone].sort() : others;
    });
    return toTable(read<Table[]>(TABLES_KEY, []).find((one) => one.id === tableId)!);
  }

  async zoneMap(tableId: string, zone: string): Promise<SavedZoneMap> {
    this.memberTable(this.actingUser().id, tableId);
    const saved = read<StoredMap[]>(ZONE_MAPS_KEY, []).find((one) => one.tableId === tableId && one.zone === zone);
    return saved ? { zone, version: saved.version, map: saved.map } : { zone, version: 0, map: null };
  }

  async saveZoneMap(tableId: string, zone: string, map: ZoneMap | null, version: number): Promise<SavedZoneMap> {
    this.actingUser();
    this.requireMaster(tableId, "Seul un meneur de la table modifie sa carte.");
    if (!ZONES.some((one) => one.id === zone)) throw new Error("Zone inconnue.");
    if (map !== null && (typeof map !== "object" || Array.isArray(map))) throw new Error("Carte illisible.");
    if (new TextEncoder().encode(JSON.stringify(map)).length > MAP_WEIGHT_MAX) throw new Error(MAP_TOO_HEAVY);
    const maps = read<StoredMap[]>(ZONE_MAPS_KEY, []);
    const current = maps.find((one) => one.tableId === tableId && one.zone === zone);
    if ((current?.version ?? 0) !== version) throw new RpcError(MAP_CHANGED, NOTE_MOVED_ON);
    write(ZONE_MAPS_KEY, [...maps.filter((one) => one !== current), { tableId, zone, version: version + 1, map }]);
    return this.zoneMap(tableId, zone);
  }

  // ---------------------------------------------------------------------------------------------------------
  // Characters: as the functions of supabase/migrations/0007_personnages.sql do, with their messages.

  /** The account of the session, which may act: nothing is allowed until a temporary password has been changed. */
  private actingUser(): LocalUser {
    const user = this.sessionUser();
    if (!user) throw new Error("Vous devez être connecté.");
    if (user.mustChangePassword) throw new Error("Changez d'abord votre mot de passe temporaire.");
    return user;
  }

  /**
   * The character an account plays in a table: the one it chose, if it still plays there and the account is still
   * a member of the table; otherwise none.
   */
  private activeCharacterOf(tableId: string, userId: string, characters = readCharacters()): string | null {
    const id = readActive()[activeKey(tableId, userId)];
    const member = read<TableMembership[]>(MEMBERSHIPS_KEY, []).some((item) => item.tableId === tableId && item.userId === userId);
    const playing = characters.some((character) => character.id === id && character.userId === userId && !character.npc
      && character.tables.some((item) => item.tableId === tableId));
    return member && playing ? id : null;
  }

  private setActive(tableId: string, userId: string, characterId: string | null): void {
    const active = readActive();
    if (characterId) active[activeKey(tableId, userId)] = characterId;
    else delete active[activeKey(tableId, userId)];
    write(ACTIVE_CHARACTERS_KEY, active);
  }

  private toCharacter(stored: StoredCharacter, characters = readCharacters()): Character {
    // As character_json: never the Pokédex, which only its player reads (load_pokedex).
    const { tables, pokedex: _pokedex, pokedexSeenReward: _seen, pokedexOwnedReward: _owned, ...character } = stored;
    const owner = read<LocalUser[]>(USERS_KEY, []).find((user) => user.id === stored.userId);
    const tableIds = [...tables].sort((a, b) => a.addedAt.localeCompare(b.addedAt) || a.tableId.localeCompare(b.tableId)).map((item) => item.tableId);
    const all = read<Table[]>(TABLES_KEY, []);
    return {
      ...character,
      capstick: character.capstick === true,
      capstickUpgrades: character.capstickUpgrades ?? 0,
      badges: orderedBadges(character.badges),
      teraType: character.teraType ?? null,
      campRequest: character.campRequest ?? null,
      spice: character.spice ?? null,
      pcOrder: character.pcOrder ?? [],
      levelUpLockedIn: this.levelUpLockedIn(stored),
      ownerName: owner?.displayName ?? "Joueur inconnu",
      tableIds,
      activeIn: tableIds.filter((tableId) => this.activeCharacterOf(tableId, stored.userId, characters) === stored.id).sort(),
      moment: characterMoment(stored),
      restingIn: tables.filter((one) => one.resting).map((one) => one.tableId).sort(),
      mealIn: tables.filter((one) => one.mealDay !== undefined && one.mealDay === dayOf(all.find((table) => table.id === one.tableId))).map((one) => one.tableId).sort(),
      pokemon: [...stored.pokemon].sort((a, b) => (a.slot ?? 7) - (b.slot ?? 7) || byCreation(a, b))
        .map(({ pcMinutes: _time, ...pokemon }) => ({ ...pokemon, sealed: pokemon.sealed === true, vitamins: pokemon.vitamins ?? {} })),
      items: withPockets(stored),
    };
  }

  /** As `character_json` (0010): the tables of the character where its player may no longer raise the whole team. */
  private levelUpLockedIn(stored: StoredCharacter): string[] {
    const memberships = read<TableMembership[]>(MEMBERSHIPS_KEY, []);
    return stored.tables.map((item) => item.tableId)
      .filter((tableId) => memberships.some((item) => item.tableId === tableId && item.userId === stored.userId && item.teamLevelUp === false))
      .sort();
  }

  private toSummary(stored: StoredCharacter): CharacterSummary {
    const owner = read<LocalUser[]>(USERS_KEY, []).find((user) => user.id === stored.userId);
    return {
      id: stored.id, userId: stored.userId, ownerName: owner?.displayName ?? "Joueur inconnu", npc: stored.npc, draft: stored.draft,
      title: stored.title, name: stored.sheet.name, gender: stored.sheet.gender, illustration: stored.sheet.illustration,
      // As character_summary_json (0011): the whole table sees the bag and the Capstick.
      capstick: stored.capstick === true, items: withPockets(stored),
    };
  }

  /** As `masters_character`: a game master of the table, where the character plays and its player is still a member. */
  private mastersCharacter(userId: string, tableId: string, characterId: string, characters = readCharacters()): boolean {
    const memberships = read<TableMembership[]>(MEMBERSHIPS_KEY, []);
    const character = characters.find((item) => item.id === characterId);
    return Boolean(character)
      && memberships.some((item) => item.tableId === tableId && item.userId === userId && item.role === "mj")
      && memberships.some((item) => item.tableId === tableId && item.userId === character?.userId)
      && Boolean(character?.tables.some((item) => item.tableId === tableId));
  }

  /**
   * As `add_character_to_table`: the player must be a member of the table (a game master, for an NPC), and the table
   * have a game master. The character becomes the active one of its player there if they have none yet.
   */
  private joinCharacter(userId: string, character: StoredCharacter, tableId: string, characters: StoredCharacter[]): void {
    const role = read<TableMembership[]>(MEMBERSHIPS_KEY, []).find((item) => item.tableId === tableId && item.userId === userId)?.role;
    if (!role) throw new Error("Vous n'êtes pas dans cette table.");
    if (character.npc && role !== "mj") throw new Error("Un PNJ ne joue que dans les tables que vous menez.");
    if (this.ownerOf(tableId) === null) {
      throw new Error("Cette partie n'a plus de meneur : elle est figée jusqu'à ce qu'un meneur la reprenne.");
    }
    if (!character.tables.some((item) => item.tableId === tableId)) {
      this.addRestorePoint(tableId, "character_added", { characterName: character.sheet.name }, characters);
      character.tables.push({ tableId, addedAt: new Date().toISOString() });
    }
    if (!character.npc && !this.activeCharacterOf(tableId, userId, characters)) this.setActive(tableId, userId, character.id);
  }

  /** Changes a character of the account, and saves it. */
  private changeOwn(id: string, change: (character: StoredCharacter, characters: StoredCharacter[]) => void): Character {
    const user = this.actingUser();
    const characters = readCharacters();
    const character = characters.find((item) => item.id === id && item.userId === user.id);
    if (!character) throw new Error("Personnage introuvable.");
    change(character, characters);
    character.updatedAt = new Date().toISOString();
    writeCharacters(characters);
    return this.toCharacter(character, characters);
  }

  async listCharacters(): Promise<Character[]> {
    const user = this.actingUser();
    const characters = readCharacters();
    return characters.filter((character) => character.userId === user.id).sort(byCreation).map((character) => this.toCharacter(character, characters));
  }

  async createCharacter({ npc = false, tableId = null }: { npc?: boolean; tableId?: string | null }): Promise<Character> {
    const user = this.actingUser();
    if (npc && !read<TableMembership[]>(MEMBERSHIPS_KEY, []).some((item) => item.userId === user.id && item.role === "mj")) {
      throw new Error("Seul un meneur peut créer un PNJ.");
    }
    const characters = readCharacters();
    if (characters.some((character) => character.userId === user.id && character.draft)) {
      throw new Error("Terminez d'abord le personnage en cours de création.");
    }
    const now = new Date().toISOString();
    const character: StoredCharacter = {
      id: crypto.randomUUID(), userId: user.id, npc, draft: true, sheet: cleanSheet({ tableId }, true), ptdr: 2000, expertise: "debutant",
      nuzlocke: false, title: null, createdAt: now, updatedAt: now, pokemon: [], tables: [], pokedexSeenReward: 0, pokedexOwnedReward: 0,
    };
    writeCharacters([...characters, character]);
    return this.toCharacter(character);
  }

  async saveCharacter(id: string, sheet: CharacterSheet): Promise<Character> {
    return this.changeOwn(id, (character) => { character.sheet = cleanSheet(sheet, character.draft); });
  }

  async completeCharacter(id: string, movesByLevel: Record<number, string[]>): Promise<Character> {
    return this.changeOwn(id, (character, characters) => {
      if (!character.draft) throw new Error("Ce personnage est déjà créé.");
      if (!character.sheet.name) throw new Error("Le nom du dresseur est obligatoire.");
      const starter = character.sheet.starter;
      if (!starter) throw new Error("Le premier Pokémon est obligatoire.");
      const tableId = character.sheet.tableId ?? null;
      const level = startingLevel(read<Table[]>(TABLES_KEY, []).find((table) => table.id === tableId)?.scenario);
      if (tableId) this.joinCharacter(character.userId, character, tableId, characters);
      character.pokemon = [{
        // As the database (0011): a first Pokémon sent without a sex gets one, one chance in two.
        id: crypto.randomUUID(), formId: starter.pokemonId, nickname: starter.nickname, sex: starter.sex ?? (Math.random() < 0.5 ? "m" : "f"),
        level, hp: null, status: null,
        // The d1000 of the creation (decision of 25/12/2026): 777 makes the Pokémon shiny; a game master making their own
        // character may force the 777 (0010, Q78), and refuse it like any other.
        shiny: (starter.shiny === true && this.mastersAny(character.userId)) || rollD1000() === SHINY_ROLL,
        moves: cleanMoves(movesByLevel[level]), heldItem: null, slot: 1, starter: true, region: "", createdAt: new Date().toISOString(),
      }];
      character.nuzlocke = character.sheet.nuzlocke === true;
      character.sheet = cleanSheet(character.sheet, false);
      character.draft = false;
      // As the database (0011): the wanted Pokémon of the account join the Pokédex of the new character.
      if (!character.npc) copyAccountWanted(character);
    });
  }

  async refuseShiny(pokemonId: string): Promise<void> {
    const user = this.actingUser();
    const characters = readCharacters();
    const pokemon = characters.filter((character) => character.userId === user.id).flatMap((character) => character.pokemon)
      .find((item) => item.id === pokemonId);
    if (!pokemon) throw new Error("Pokémon introuvable.");
    pokemon.shiny = false;
    writeCharacters(characters);
  }

  async deleteCharacter(id: string): Promise<void> {
    const user = this.actingUser();
    const characters = readCharacters();
    const character = characters.find((item) => item.id === id && item.userId === user.id);
    if (!character) throw new Error("Personnage introuvable.");
    for (const tableId of this.tablesOf(character)) this.addRestorePoint(tableId, "character_deleted", { characterName: character.sheet.name }, characters);
    writeCharacters(characters.filter((item) => item.id !== id));
    // As the trigger `characters_forget_battles` (0018).
    this.keepBattles((battle) => !battle.characters.includes(id));
    this.keepShopping((one) => one.characterId !== id);
    this.keepPlaces((place) => place.characterId !== id);
  }

  async setCharacterTable(characterId: string, tableId: string, inTable: boolean): Promise<void> {
    this.changeOwn(characterId, (character, characters) => {
      if (character.draft) throw new Error("Terminez d'abord la création de ce personnage.");
      if (inTable) {
        this.joinCharacter(character.userId, character, tableId, characters);
        return;
      }
      if (character.tables.some((item) => item.tableId === tableId)) {
        this.addRestorePoint(tableId, "character_removed", { characterName: character.sheet.name }, characters);
      }
      character.tables = character.tables.filter((item) => item.tableId !== tableId);
    });
  }

  async setActiveCharacter(tableId: string, characterId: string | null): Promise<void> {
    const user = this.actingUser();
    if (characterId !== null && !readCharacters().some((character) => character.id === characterId && character.userId === user.id
      && !character.npc && character.tables.some((item) => item.tableId === tableId))) {
      throw new Error("Ce personnage ne joue pas dans cette table.");
    }
    if (!read<TableMembership[]>(MEMBERSHIPS_KEY, []).some((item) => item.tableId === tableId && item.userId === user.id)) {
      throw new Error("Vous n'êtes pas dans cette table.");
    }
    this.setActive(tableId, user.id, characterId);
  }

  async listTableCharacters(tableId: string): Promise<TableCharacter[]> {
    const user = this.actingUser();
    const memberships = read<TableMembership[]>(MEMBERSHIPS_KEY, []);
    if (!memberships.some((item) => item.tableId === tableId && item.userId === user.id)) throw new Error("Vous n'êtes pas dans cette table.");
    const master = memberships.some((item) => item.tableId === tableId && item.userId === user.id && item.role === "mj");
    const characters = readCharacters();
    return this.charactersOfTable(tableId, characters)
      .map((character): TableCharacter => {
        const active = this.activeCharacterOf(tableId, character.userId, characters) === character.id;
        const resting = character.tables.some((one) => one.tableId === tableId && one.resting === true);
        return master || character.userId === user.id
          ? { ...this.toCharacter(character, characters), full: true, active, resting }
          : { ...this.toSummary(character), full: false, active, resting };
      });
  }

  /** The characters playing in a table whose player is still a member of it, as the list of the table orders them. */
  private charactersOfTable(tableId: string, characters: StoredCharacter[]): StoredCharacter[] {
    const memberships = read<TableMembership[]>(MEMBERSHIPS_KEY, []);
    const users = read<LocalUser[]>(USERS_KEY, []);
    const ownerKey = (character: StoredCharacter) => pseudonymeKey(users.find((item) => item.id === character.userId)?.pseudonyme ?? "");
    return characters
      .filter((character) => character.tables.some((item) => item.tableId === tableId)
        && memberships.some((item) => item.tableId === tableId && item.userId === character.userId))
      .sort((a, b) => Number(a.npc) - Number(b.npc) || ownerKey(a).localeCompare(ownerKey(b)) || byCreation(a, b));
  }

  /** As `export_table` (0011): for a game master of the table only. */
  async exportTable(tableId: string): Promise<TableExport> {
    this.actingUser();
    this.requireMaster(tableId, "Seul un meneur de la table peut l'exporter vers le tableur.");
    const table = read<Table[]>(TABLES_KEY, []).find((item) => item.id === tableId);
    if (!table) throw new Error("Table introuvable.");
    const characters = readCharacters();
    return { table: toTable(table), characters: this.charactersOfTable(tableId, characters).map((character) => this.toCharacter(character, characters)) };
  }

  async updateCharacter(tableId: string, id: string, changes: CharacterChanges): Promise<Character> {
    const user = this.actingUser();
    const characters = readCharacters();
    const character = characters.find((item) => item.id === id);
    if (!character || !this.mastersCharacter(user.id, tableId, id, characters)) {
      throw new Error("Seul un meneur d'une table où joue ce personnage peut changer ses chiffres.");
    }
    if (changes.ptdr !== undefined && (!Number.isInteger(changes.ptdr) || Math.abs(changes.ptdr) > 1_000_000_000)) {
      throw new Error("Les PtdR doivent être un nombre entier.");
    }
    if (changes.expertise !== undefined && !EXPERTISES.some((item) => item.value === changes.expertise)) throw new Error("Palier d'expertise inconnu.");
    // As the database (0013): the badges of the arenas, the upgrades of the Capstick from 0 to 4.
    if (changes.badges !== undefined && (!Array.isArray(changes.badges) || changes.badges.some((badge) => !BADGES.some((one) => one.badge === badge)))) {
      throw new Error("Badge inconnu.");
    }
    if (changes.capstickUpgrades !== undefined && ![0, 1, 2, 3, 4].includes(changes.capstickUpgrades)) throw new Error("Amélioration du Capstick inconnue.");
    const title = changes.title === undefined ? undefined : cleanText(changes.title, SHEET_LIMITS.title);
    // As the database (0010): a title « ??? » is not given yet; one the character already holds stays.
    if (title && title !== character.title
        && TITLE_FORMS.some((form) => form.disabled && form.name.toLowerCase() === title.toLowerCase())) {
      throw new Error("Ce titre n'est pas encore disponible.");
    }
    // As the database (0010): a title with a one-time bonus (Richard: +2 000 PtdR, questionnaire 93) gives it when a
    // game master gives the title, once per character, even after it was taken away and given again.
    const bonus = title && title.toLowerCase() !== (character.title ?? "").toLowerCase()
      ? TITLE_FORMS.find((form) => form.numeric?.kind === "ptdr_bonus_once" && form.name.toLowerCase() === title.toLowerCase()
        && !(character.titleBonuses ?? []).includes(form.name))
      : undefined;
    if (changes.sheet) character.sheet = cleanSheet(changes.sheet, false);
    if (changes.ptdr !== undefined) movePtdr(character, changes.ptdr - character.ptdr, "master", user.id, tableId);
    if (bonus) {
      movePtdr(character, Number(bonus.numeric?.value ?? 0), "title", user.id, tableId, { title: bonus.name });
      character.titleBonuses = [...(character.titleBonuses ?? []), bonus.name];
    }
    if (changes.expertise !== undefined) character.expertise = changes.expertise;
    if (changes.nuzlocke !== undefined) character.nuzlocke = changes.nuzlocke === true;
    if (title !== undefined) character.title = title || null;
    if (changes.capstick !== undefined) character.capstick = changes.capstick === true;
    if (changes.capstickUpgrades !== undefined) character.capstickUpgrades = changes.capstickUpgrades;
    if (changes.badges !== undefined) {
      character.badges = orderedBadges(changes.badges);
      // A type that no badge gives any longer goes.
      if (character.teraType && !badgeTypes(character.badges).includes(character.teraType)) character.teraType = null;
    }
    character.updatedAt = new Date().toISOString();
    writeCharacters(characters);
    return this.toCharacter(character, characters);
  }

  async listTrainerTitles(): Promise<string[]> {
    this.actingUser();
    return [...TRAINER_TITLES, ...read<string[]>(TRAINER_TITLES_KEY, [])];
  }

  // ---------------------------------------------------------------------------------------------------------
  // Journal of the tables, dice, levels, evolutions and heals: as supabase/migrations/0010_journal_des_tables.sql.

  private roleIn(userId: string, tableId: string): TableMembership["role"] | null {
    return read<TableMembership[]>(MEMBERSHIPS_KEY, []).find((item) => item.tableId === tableId && item.userId === userId)?.role ?? null;
  }

  /** As character_tables: the tables where it plays and where its player still is. */
  private tablesOf(character: StoredCharacter): string[] {
    return character.tables.map((item) => item.tableId).filter((tableId) => this.roleIn(character.userId, tableId) !== null);
  }

  private mastersAnyTableOf(userId: string, character: StoredCharacter): boolean {
    return this.tablesOf(character).some((tableId) => this.roleIn(userId, tableId) === "mj");
  }

  private addEvents(events: Array<Omit<StoredEvent, "id" | "createdAt">>): StoredEvent[] {
    const stored = read<StoredEvent[]>(TABLE_EVENTS_KEY, []);
    let last = stored.reduce((most, event) => Math.max(most, event.id), 0);
    const added = events.map((event) => ({ ...event, id: (last += 1), createdAt: new Date().toISOString() }));
    write(TABLE_EVENTS_KEY, [...stored, ...added]);
    return added;
  }

  /** As log_character_event: in the journal of each table of the character, with the table it comes from. */
  private logCharacterEvent(authorId: string, character: StoredCharacter, from: string | null, type: TableEvent["type"], payload: Record<string, unknown>): void {
    const tables = read<Table[]>(TABLES_KEY, []);
    this.addEvents(this.tablesOf(character).map((tableId) => ({
      tableId, authorId, characterId: character.id, type, secret: false,
      payload: {
        ...payload,
        characterName: character.sheet.name,
        ...(from !== null && from !== tableId ? { fromTable: tables.find((table) => table.id === from)?.name ?? null } : {}),
      },
    })));
  }

  private findCharacter(characterId: string, characters: StoredCharacter[]): StoredCharacter {
    const character = characters.find((item) => item.id === characterId && !item.draft);
    if (!character) throw new Error("Personnage introuvable.");
    return character;
  }

  async rollDice(tableId: string | null, characterId: string, sides: number, label: string, secret: boolean): Promise<TableEvent> {
    const user = this.actingUser();
    if (!Number.isInteger(sides) || sides < 2 || sides > 100_000) throw new Error("Un dé a de 2 à 100 000 faces.");
    const character = this.findCharacter(characterId, readCharacters());
    if (tableId === null) {
      if (character.userId !== user.id) throw new Error("Seul son joueur lance les dés d'un personnage sans table.");
      if (this.tablesOf(character).length > 0) throw new Error("Ce personnage joue à une table : ses dés y sont lancés.");
    } else {
      const role = this.roleIn(user.id, tableId);
      if (role === null) throw new Error("Vous n'êtes pas membre de cette table.");
      if (!this.tablesOf(character).includes(tableId)) throw new Error("Ce personnage ne joue pas à cette table.");
      if (character.userId !== user.id && role !== "mj") throw new Error("Seul son joueur, ou un meneur de la table, lance les dés d'un personnage.");
      if (secret && role !== "mj") throw new Error("Seul un meneur lance les dés en secret.");
    }
    const payload = { sides, value: Math.floor(Math.random() * sides) + 1, label: label.trim().slice(0, 30), characterName: character.sheet.name };
    if (tableId === null) {
      return { id: null, tableId: null, type: "dice", secret: false, authorId: user.id, characterId, payload, createdAt: new Date().toISOString() };
    }
    const [added] = this.addEvents([{ tableId, authorId: user.id, characterId, type: "dice", secret, payload }]);
    return added;
  }

  async listTableEvents(after: number, tableId: string | null): Promise<TableEvent[]> {
    const user = this.actingUser();
    if (since(read<Record<string, string>>(PRESENCE_KEY, {})[user.id]) >= MINUTE) this.seen(user.id);
    const users = read<LocalUser[]>(USERS_KEY, []);
    return read<StoredEvent[]>(TABLE_EVENTS_KEY, [])
      .filter((event) => event.id > after && (tableId === null || event.tableId === tableId))
      .flatMap((event) => {
        const role = this.roleIn(user.id, event.tableId);
        if (role === null || (event.secret && role !== "mj")) return [];
        const { from: _from, to: _to, ...hidden } = event.payload;
        return [{
          ...event,
          authorName: users.find((item) => item.id === event.authorId)?.displayName ?? "Compte supprimé",
          payload: event.type === "hp" && role !== "mj" ? hidden : event.payload,
        }];
      })
      .slice(-100);
  }

  async levelUpTeam(tableId: string | null, characterId: string, delta: 1 | -1, labels: Record<string, string>): Promise<Character> {
    const user = this.actingUser();
    if (delta !== 1 && delta !== -1) throw new Error("Le niveau change d'un seul cran à la fois.");
    const characters = readCharacters();
    const character = this.findCharacter(characterId, characters);
    const master = this.mastersAnyTableOf(user.id, character);
    if (character.userId !== user.id && !master) {
      throw new Error("Seul son joueur, ou un meneur d'une de ses tables, fait monter son équipe de niveau.");
    }
    this.checkPresence(user, tableId, character);
    if (delta === -1 && !master) throw new Error("Seul un meneur d'une de ses tables fait redescendre une équipe de niveau.");
    if (!master && this.levelUpLockedIn(character).length > 0) {
      throw new Error("Un meneur de votre table a désactivé la montée de niveau de toute l'équipe.");
    }
    const team = character.pokemon.filter((pokemon) => pokemon.slot !== null && pokemon.level + delta >= 1 && pokemon.level + delta <= 1000)
      .sort((a, b) => (a.slot ?? 7) - (b.slot ?? 7));
    if (team.length === 0) throw new Error("Aucun Pokémon de l'équipe ne peut changer de niveau.");
    const done = [];
    for (const pokemon of team) {
      pokemon.hp = await hpAfter(pokemon.hp, pokemon.formId, pokemon.level, pokemon.level + delta);
      pokemon.level += delta;
      done.push({ id: pokemon.id, label: eventLabel(labels[pokemon.id]) || pokemon.nickname || pokemon.formId, level: pokemon.level });
    }
    character.updatedAt = new Date().toISOString();
    writeCharacters(characters);
    this.logCharacterEvent(user.id, character, tableId, "level_up", { pokemon: done, delta });
    return this.toCharacter(character, characters);
  }

  async reorderTeam(tableId: string | null, characterId: string, order: readonly string[]): Promise<Character> {
    const user = this.actingUser();
    const characters = readCharacters();
    const character = this.findCharacter(characterId, characters);
    if (character.userId !== user.id && !(tableId !== null && this.mastersCharacter(user.id, tableId, character.id, characters))) {
      throw new Error("Seul son joueur, ou un meneur d'une table où il joue, change l'ordre de son équipe.");
    }
    const team = character.pokemon.filter((pokemon) => pokemon.slot !== null);
    const same = order.length === team.length && new Set(order).size === order.length && team.every((pokemon) => order.includes(pokemon.id));
    if (!same) throw new Error("Cet ordre ne reprend pas exactement les Pokémon de l'équipe.");
    for (const pokemon of team) pokemon.slot = order.indexOf(pokemon.id) + 1;
    character.updatedAt = new Date().toISOString();
    writeCharacters(characters);
    return this.toCharacter(character, characters);
  }

  async setPokemonLevel(tableId: string, pokemonId: string, level: number, label: string): Promise<OwnedPokemon> {
    const user = this.actingUser();
    const characters = readCharacters();
    const character = characters.find((item) => item.pokemon.some((pokemon) => pokemon.id === pokemonId));
    const pokemon = character?.pokemon.find((item) => item.id === pokemonId);
    if (!character || !pokemon) throw new Error("Pokémon introuvable.");
    if (!this.mastersCharacter(user.id, tableId, character.id, characters)) {
      throw new Error("Seul un meneur d'une table où joue le personnage corrige le niveau de ses Pokémon.");
    }
    if (!Number.isInteger(level) || level < 1 || level > 1000) throw new Error("Le niveau doit être un nombre entier de 1 à 1000.");
    if (level === pokemon.level) return pokemon;
    const before = pokemon.level;
    pokemon.hp = await hpAfter(pokemon.hp, pokemon.formId, before, level);
    pokemon.level = level;
    character.updatedAt = new Date().toISOString();
    writeCharacters(characters);
    this.logCharacterEvent(user.id, character, tableId, "level", { label: eventLabel(label) || pokemon.nickname || pokemon.formId, from: before, to: level });
    return pokemon;
  }

  /** As apply_season (0015): written again only when a Pokémon of the three species has not the form of the season. */
  async applySeason(): Promise<void> {
    this.actingUser();
    const characters = readCharacters();
    if (characters.some((character) => character.pokemon.some((pokemon) => seasonalForm(pokemon.formId) !== pokemon.formId))) writeCharacters(characters);
  }

  /** As level_up_pokemon (0015): one Pokémon of the team, by one level, with the rights of the rise of the whole team. */
  async levelUpPokemon(tableId: string | null, pokemonId: string, label: string): Promise<OwnedPokemon> {
    const user = this.actingUser();
    const characters = readCharacters();
    const character = characters.find((item) => !item.draft && item.pokemon.some((pokemon) => pokemon.id === pokemonId));
    const pokemon = character?.pokemon.find((item) => item.id === pokemonId);
    if (!character || !pokemon) throw new Error("Pokémon introuvable.");
    const master = this.mastersAnyTableOf(user.id, character);
    if (character.userId !== user.id && !master) {
      throw new Error("Seul son joueur, ou un meneur d'une de ses tables, fait monter un Pokémon de niveau.");
    }
    this.checkPresence(user, tableId, character);
    if (!master && this.levelUpLockedIn(character).length > 0) {
      throw new Error("Un meneur de votre table a désactivé la montée de niveau par le joueur.");
    }
    if (pokemon.slot === null) throw new Error("Seul un Pokémon de l'équipe monte de niveau.");
    if (pokemon.level >= 1000) throw new Error("Ce Pokémon est déjà au niveau 1000.");
    pokemon.hp = await hpAfter(pokemon.hp, pokemon.formId, pokemon.level, pokemon.level + 1);
    pokemon.level += 1;
    character.updatedAt = new Date().toISOString();
    writeCharacters(characters);
    this.logCharacterEvent(user.id, character, tableId, "level_up", {
      pokemon: [{ id: pokemon.id, label: eventLabel(label) || pokemon.nickname || pokemon.formId, level: pokemon.level }], delta: 1, single: true,
    });
    return { ...pokemon };
  }

  async undoLevelUp(eventId: number): Promise<Character> {
    const user = this.actingUser();
    const events = read<StoredEvent[]>(TABLE_EVENTS_KEY, []);
    const event = events.find((item) => item.id === eventId);
    if (!event || event.type !== "level_up" || (event.payload.delta ?? 1) !== 1) throw new Error("Montée de niveau introuvable.");
    if (this.roleIn(user.id, event.tableId) !== "mj") throw new Error("Seul un meneur de la table annule une montée de niveau.");
    if (event.payload.undone) throw new Error("Cette montée de niveau est déjà annulée.");
    const characters = readCharacters();
    const character = this.findCharacter(event.characterId ?? "", characters);
    const done = [];
    for (const item of (event.payload.pokemon as Array<{ id?: string; label: string; level: number }> | undefined) ?? []) {
      const pokemon = character.pokemon.find((owned) => owned.id === item.id && owned.level === item.level && owned.level > 1);
      if (!pokemon) continue;
      pokemon.hp = await hpAfter(pokemon.hp, pokemon.formId, pokemon.level, pokemon.level - 1);
      pokemon.level -= 1;
      done.push({ id: pokemon.id, label: item.label, level: pokemon.level });
    }
    // The same rise, noted in every table of the character at the same moment.
    events.filter((item) => item.type === "level_up" && item.characterId === event.characterId && item.createdAt === event.createdAt)
      .forEach((item) => { item.payload = { ...item.payload, undone: true }; });
    write(TABLE_EVENTS_KEY, events);
    if (done.length) {
      character.updatedAt = new Date().toISOString();
      writeCharacters(characters);
      this.logCharacterEvent(user.id, character, event.tableId, "level_up", { pokemon: done, delta: -1, undoes: event.id });
    }
    return this.toCharacter(character, characters);
  }

  async evolvePokemon(tableId: string | null, pokemonId: string, formId: string, from: string, to: string): Promise<OwnedPokemon> {
    const user = this.actingUser();
    const characters = readCharacters();
    const character = characters.find((item) => !item.draft && item.pokemon.some((pokemon) => pokemon.id === pokemonId));
    const pokemon = character?.pokemon.find((item) => item.id === pokemonId);
    if (!character || !pokemon) throw new Error("Pokémon introuvable.");
    const master = this.mastersAnyTableOf(user.id, character);
    if (character.userId !== user.id && !master) {
      throw new Error("Seul son dresseur, ou un meneur d'une de ses tables, fait évoluer un Pokémon.");
    }
    this.checkPresence(user, tableId, character);
    if (!/^[A-Za-z0-9+-]{1,20}$/.test(formId)) throw new Error("Forme inconnue.");
    // Its line: that of the Pokédex, or that of the species changed for the whole site or by a game master of the table.
    const changed = this.speciesChangesFor(character, tableId, pokemon.formId).evolutions;
    if (!master && !(changed
      ? changed.some((evolution) => evolution.to === formId && evolution.level !== null && evolution.level <= pokemon.level)
      : await evolvesByLevel(pokemon.formId, formId, pokemon.level))) {
      throw new Error("Ce Pokémon ne peut pas évoluer ainsi : seulement dans sa lignée, une fois le niveau atteint.");
    }
    // « Nv30, Nuit »: it waits for the right hour (0026). What a game master wrote only follows its text.
    const hour = master ? null : changed ? evolutionHour("", changed.find((evolution) => evolution.to === formId)?.condition ?? null) : await evolutionHourOf(pokemon.formId, formId);
    if (hour !== null && characterMoment(character) !== hour) throw new Error(`Cette évolution attend ${hour === "nuit" ? "la nuit" : "le jour"}.`);
    // A Scalpion or a Scalproie: brave or coward, one chance in two, as evolve_pokemon (0013).
    if (SCALPION_LINE.test(pokemon.formId) && /^U(625|983)[BL]$/.test(formId)) {
      const brave = Math.random() < 0.5;
      formId = formId.slice(0, -1) + (brave ? "B" : "L");
      to = to.replace(/brave|lâche/, brave ? "brave" : "lâche");
    }
    for (const playedAt of this.tablesOf(character)) {
      this.addRestorePoint(playedAt, "evolution", { characterName: character.sheet.name, from: eventLabel(from), to: eventLabel(to) }, characters);
    }
    pokemon.formId = formId;
    character.updatedAt = new Date().toISOString();
    writeCharacters(characters);
    this.logCharacterEvent(user.id, character, tableId, "evolution", { from: eventLabel(from), to: eventLabel(to) });
    return pokemon;
  }

  async changePokemonForm(tableId: string | null, pokemonId: string, formId: string, moves: string[]): Promise<OwnedPokemon> {
    const user = this.actingUser();
    const characters = readCharacters();
    const character = characters.find((item) => item.pokemon.some((pokemon) => pokemon.id === pokemonId));
    const pokemon = character?.pokemon.find((item) => item.id === pokemonId);
    if (!character || !pokemon) throw new Error("Pokémon introuvable.");
    if (character.userId !== user.id && !(tableId !== null && this.mastersCharacter(user.id, tableId, character.id, characters))) {
      throw new Error("Seul le dresseur de ce Pokémon, ou un meneur d'une table où il joue, change sa forme.");
    }
    this.checkPresence(user, tableId, character);
    const motisma = /^U479[A-Z]?$/;
    if (!motisma.test(pokemon.formId) || !motisma.test(formId)) throw new Error("Ce Pokémon ne change pas de forme ainsi.");
    const kept = { ...(pokemon.formMoves ?? {}), [pokemon.formId]: pokemon.moves };
    pokemon.moves = cleanMoves(kept[formId] ?? moves);
    pokemon.formMoves = kept;
    pokemon.formId = formId;
    character.updatedAt = new Date().toISOString();
    writeCharacters(characters);
    return pokemon;
  }

  // ---------------------------------------------------------------------------------------------------------
  // The Pokédex of each character, its bag, the encounters and the simple capture: as the sections 8 to 10 of
  // supabase/migrations/0011_export_propositions_restauration.sql, with their messages.

  /**
   * As `pokedex_rewards`: 50 PtdR every 10 species seen (owned counts as seen), 100 every 10 species owned now; a tier
   * already rewarded never pays again. Not for an NPC. The caller saves the characters.
   */
  private pokedexRewards(authorId: string, character: StoredCharacter, from: string | null): void {
    if (character.npc || character.draft) return;
    notePokemonInPokedex(character);
    const tiers = [
      { kind: "seen", reached: Math.floor((character.pokedex ?? []).filter((mark) => mark.seen || mark.owned).length / 10), ptdr: 50, key: "pokedexSeenReward" },
      { kind: "owned", reached: Math.floor(new Set(character.pokemon.map((pokemon) => pokemon.formId)).size / 10), ptdr: 100, key: "pokedexOwnedReward" },
    ] as const;
    for (const tier of tiers) {
      const before = character[tier.key] ?? 0;
      if (tier.reached <= before) continue;
      movePtdr(character, tier.ptdr * (tier.reached - before), "pokedex", authorId, from, { kind: tier.kind, count: tier.reached * 10 });
      character[tier.key] = tier.reached;
      character.updatedAt = new Date().toISOString();
      this.logCharacterEvent(authorId, character, from, "pokedex", { kind: tier.kind, count: tier.reached * 10, ptdr: tier.ptdr * (tier.reached - before) });
    }
  }

  /**
   * As `mark_pokedex_seen`: a wild Pokémon is seen by the active character of each member of the table, from the tier
   * Confirmé; the tiers reached pay their PtdR. The caller saves the characters.
   */
  private markPokedexSeen(authorId: string, tableId: string, pokemonId: string, characters: StoredCharacter[]): void {
    const active = read<TableMembership[]>(MEMBERSHIPS_KEY, []).filter((item) => item.tableId === tableId)
      .map((member) => this.activeCharacterOf(tableId, member.userId, characters))
      .filter((id): id is string => id !== null)
      .sort();
    for (const id of active) {
      const character = characters.find((item) => item.id === id);
      if (!character || character.npc || character.draft || character.expertise === "debutant") continue;
      markOf(character, pokemonId).seen = true;
      this.pokedexRewards(authorId, character, tableId);
    }
  }

  async loadPokedex(): Promise<Record<string, PokedexMark[]>> {
    const user = this.actingUser();
    const result: Record<string, PokedexMark[]> = {};
    for (const character of readCharacters()) {
      if (character.userId !== user.id || character.npc || character.draft) continue;
      notePokemonInPokedex(character);
      const current = new Set(character.pokemon.map((pokemon) => pokemon.formId));
      result[character.id] = (character.pokedex ?? [])
        .filter((mark) => mark.seen || mark.owned || mark.shiny || mark.wanted)
        .map((mark) => ({ pokemonId: mark.pokemonId, seen: mark.seen, owned: mark.owned, current: current.has(mark.pokemonId), shiny: mark.shiny, wanted: mark.wanted }))
        .sort((a, b) => (a.pokemonId < b.pokemonId ? -1 : a.pokemonId > b.pokemonId ? 1 : 0));
    }
    return result;
  }

  async setPokedexWanted(characterId: string | null, pokemonId: string, wanted: boolean): Promise<void> {
    const user = this.actingUser();
    if (typeof pokemonId !== "string" || !POKEMON_ID.test(pokemonId)) throw new Error("Pokémon inconnu.");
    const characters = readCharacters();
    const mine = characters.filter((item) => item.userId === user.id && !item.npc && !item.draft);
    if (characterId !== null && !mine.some((item) => item.id === characterId)) throw new Error("Personnage introuvable.");
    for (const character of mine) {
      if (characterId !== null && character.id !== characterId) continue;
      if (wanted) markOf(character, pokemonId).wanted = true;
      else {
        const mark = character.pokedex?.find((item) => item.pokemonId === pokemonId);
        if (mark) mark.wanted = false;
        tidyPokedex(character);
      }
    }
    writeCharacters(characters);
  }

  async addItem(tableId: string, characterId: string, item: string, quantity: number): Promise<BagItem[]> {
    const user = this.actingUser();
    const characters = readCharacters();
    if (!this.mastersCharacter(user.id, tableId, characterId, characters)) throw new Error("Seul un meneur d'une table où joue ce personnage remplit son sac.");
    const name = itemName(item);
    if (!name) throw new Error("Objet inconnu.");
    if (name.toLowerCase() === "capstick") throw new Error("Le Capstick se donne par la case de la fiche du personnage.");
    if (!Number.isInteger(quantity) || quantity === 0 || Math.abs(quantity) > 1_000_000_000) throw new Error("La quantité est un nombre entier différent de 0.");
    const character = characters.find((one) => one.id === characterId) as StoredCharacter;
    bagAdd(character, name, quantity);
    character.updatedAt = new Date().toISOString();
    writeCharacters(characters);
    this.logCharacterEvent(user.id, character, tableId, "item", { action: quantity > 0 ? "add" : "remove", item: name, quantity: Math.abs(quantity) });
    return withPockets(character);
  }

  async setItemPocket(tableId: string, item: string, category: string): Promise<void> {
    const user = this.actingUser();
    if (!read<TableMembership[]>(MEMBERSHIPS_KEY, []).some((line) => line.userId === user.id && line.tableId === tableId && line.role === "mj")) {
      throw new Error("Seul un meneur de la table range un objet dans une poche.");
    }
    const name = itemName(item);
    const pocket = category.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 40);
    if (!name || !pocket) throw new Error("Il faut un objet et une poche.");
    const byTable = readTableItems();
    localStorage.setItem(TABLE_ITEMS_KEY, JSON.stringify({ ...byTable, [tableId]: { ...byTable[tableId], [name]: pocket } }));
  }

  async listTableItems(tableId: string): Promise<TableItem[]> {
    const user = this.actingUser();
    if (this.roleIn(user.id, tableId) === null) throw new Error("Vous n'êtes pas dans cette table.");
    return Object.entries(readTableItems()[tableId] ?? {})
      .map(([item, category]) => ({ item, category }))
      .sort((a, b) => a.category.localeCompare(b.category) || a.item.localeCompare(b.item));
  }

  async giveItem(tableId: string, characterId: string, item: string, quantity: number, toCharacterId: string): Promise<BagItem[]> {
    const user = this.actingUser();
    const characters = readCharacters();
    const name = itemName(item);
    const character = characters.find((one) => one.id === characterId && one.userId === user.id && !one.draft);
    if (!character) throw new Error("Seul son joueur donne les objets d'un personnage.");
    this.checkPresence(user, tableId, character);
    if (!this.tablesOf(character).includes(tableId)) throw new Error("Ce personnage ne joue pas à cette table.");
    const to = characters.find((one) => one.id === toCharacterId);
    if (!to || to.id === character.id || !this.tablesOf(to).includes(tableId)) throw new Error("Un objet se donne à un autre personnage de la table.");
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 1_000_000_000) throw new Error("La quantité est un nombre entier positif.");
    if (((character.items ?? []).find((line) => line.item === name)?.quantity ?? 0) < quantity) throw new Error(`Il n'y a pas assez de « ${name} » dans le sac.`);
    // As the base, where a refused gift leaves no restore point: a unique object that the other has already.
    refuseSecond(to, name, quantity);
    // An exchange between players: a restore point before it.
    this.addRestorePoint(tableId, "gift", { characterName: character.sheet.name, toName: to.sheet.name, item: name, quantity }, characters);
    // Those made at the workshop go first, and stay so for the other one.
    bagMove(to, name, quantity, bagMove(character, name, -quantity));
    const now = new Date().toISOString();
    character.updatedAt = now;
    to.updatedAt = now;
    writeCharacters(characters);
    this.logCharacterEvent(user.id, character, tableId, "item", { action: "give", item: name, quantity, toName: to.sheet.name });
    return withPockets(character);
  }

  /** The character of a Pokémon and the Pokémon, for its trainer or a game master of a table where it plays. */
  private pokemonFor(user: LocalUser, tableId: string | null, pokemonId: string, refusal: string, characters: StoredCharacter[]) {
    const character = characters.find((one) => !one.draft && one.pokemon.some((pokemon) => pokemon.id === pokemonId));
    const pokemon = character?.pokemon.find((one) => one.id === pokemonId);
    if (!character || !pokemon) throw new Error("Pokémon introuvable.");
    if (character.userId !== user.id && !(tableId !== null && this.mastersCharacter(user.id, tableId, character.id, characters))) throw new Error(refusal);
    return { character, pokemon };
  }

  /** As use_item (migration 0013). */
  async applyItem(tableId: string | null, characterId: string, item: string, pokemonId: string | null, label: string, choice: ItemChoice = {}): Promise<Character> {
    const user = this.actingUser();
    const characters = readCharacters();
    const character = characters.find((one) => one.id === characterId && !one.draft);
    if (!character) throw new Error("Personnage introuvable.");
    const master = tableId !== null && this.mastersCharacter(user.id, tableId, character.id, characters);
    if (character.userId !== user.id && !master) {
      throw new Error("Seul son joueur, ou un meneur d'une table où il joue, utilise les objets d'un personnage.");
    }
    this.checkPresence(user, tableId, character);
    const name = itemName(item);
    if (((character.items ?? []).find((line) => line.item === name)?.quantity ?? 0) < 1) throw new Error(`Il n'y a pas de « ${name} » dans le sac.`);
    const known = LOCAL_USED_ITEMS.has(name);
    const ct = /^CT\s/.test(name);
    const stat = LOCAL_VITAMINS[name.toLowerCase()];
    const kept = ct || /^Leurre\s/i.test(name) || LOCAL_KEPT_ITEMS.has(name);
    const payload: Record<string, unknown> = { action: "use", item: name };
    let where = tableId;
    let pokemon: StoredCharacter["pokemon"][number] | undefined;
    if (pokemonId !== null) {
      pokemon = character.pokemon.find((one) => one.id === pokemonId && one.slot !== null && !one.sealed);
      if (!pokemon) throw new Error("Ce Pokémon n'est pas dans l'équipe de ce personnage.");
      payload.pokemon = eventLabel(label);
    } else if ((known && name !== "Cendres Sacrées") || ct || stat !== undefined || choice.to !== undefined || FORM_ITEMS[name]) {
      throw new Error(`Choisissez le Pokémon sur qui utiliser « ${name} ».`);
    }
    const heal = ({ Potion: 20, "Super Potion": 50, "Lait Meumeu": 100, "Hyper Potion": 200 } as Record<string, number>)[name]
      ?? (name === "Baie Oran" ? 11 + Math.floor(Math.random() * 5) : name === "Baie Sitrus" ? 26 + Math.floor(Math.random() * 10) : undefined);
    const maxOf = async (one: { formId: string; level: number; vitamins?: OwnedPokemon["vitamins"] }) => {
      const base = readSpeciesOverrides()[one.formId]?.baseStats?.[0] ?? await baseHpOf(one.formId);
      return base === undefined ? null : hpAtLevel(base, one.level) + 2 * (one.vitamins?.hp ?? 0);
    };
    if (pokemon && heal !== undefined) {
      if (pokemon.hp === 0) throw new Error("Ce Pokémon est K.O. : il lui faut un Rappel.");
      if (pokemon.hp === null) throw new Error("Ce Pokémon a déjà tous ses PV.");
      const max = await maxOf(pokemon);
      if (max === null) throw new Error("Les PV max de ce Pokémon ne sont pas connus : un meneur les règle.");
      payload.healed = Math.min(heal, max - pokemon.hp);
      pokemon.hp = pokemon.hp + heal >= max ? null : pokemon.hp + heal;
    } else if (pokemon && name === "Guérison") {
      if (pokemon.hp === 0) throw new Error("Ce Pokémon est K.O. : il lui faut un Rappel.");
      if (pokemon.hp === null && pokemon.status === null) throw new Error("Ce Pokémon a déjà tous ses PV, sans altération d'état.");
      const max = await maxOf(pokemon);
      if (pokemon.hp !== null && max !== null) payload.healed = max - pokemon.hp;
      if (pokemon.status !== null) payload.cured = pokemon.status;
      pokemon.hp = null;
      pokemon.status = null;
    } else if (pokemon && (name === "Rappel" || name === "Rappel Max")) {
      if (pokemon.hp !== 0) throw new Error("Ce Pokémon n'est pas K.O.");
      const max = name === "Rappel" ? await maxOf(pokemon) : null;
      if (name === "Rappel" && max === null) throw new Error("Les PV max de ce Pokémon ne sont pas connus : un meneur les règle.");
      pokemon.hp = max === null ? null : Math.max(1, Math.floor(max / 2));
      payload.revived = 1;
    } else if (name === "Cendres Sacrées") {
      const fainted = character.pokemon.filter((one) => one.slot !== null && one.hp === 0);
      if (fainted.length === 0) throw new Error("Aucun Pokémon de l'équipe n'est K.O.");
      for (const one of fainted) one.hp = null;
      payload.revived = fainted.length;
    } else if (pokemon && (name === "Baie Fraive" || name === "Baie Ceriz" || name === "Baie Prine")) {
      const status = pokemon.status;
      if (status === null || (name === "Baie Fraive" && !["Poison", "Poison grave", "Brûlure"].includes(status))
        || (name === "Baie Ceriz" && !["Sommeil", "Gel", "Paralysie"].includes(status))) {
        throw new Error(`« ${name} » ne soigne pas l'état de ce Pokémon.`);
      }
      pokemon.status = null;
      payload.cured = status;
    } else if (pokemon && name === "Super Bonbon") {
      if (pokemon.level >= 1000) throw new Error("Ce Pokémon est au niveau le plus haut.");
      pokemon.hp = await hpAfter(pokemon.hp, pokemon.formId, pokemon.level, pokemon.level + 1);
      pokemon.level += 1;
      payload.level = pokemon.level;
    } else if (pokemon && ct) {
      const move = name.slice(3).trim();
      if (pokemon.moves.includes(move)) throw new Error(`Ce Pokémon connaît déjà « ${move} ».`);
      if (pokemon.moves.length >= 4) {
        if (!choice.forget || !pokemon.moves.includes(choice.forget)) throw new Error(`Choisissez la capacité que ce Pokémon oublie pour apprendre « ${move} ».`);
        pokemon.moves = pokemon.moves.map((one) => (one === choice.forget ? move : one));
        payload.forgot = eventLabel(choice.forget);
      } else {
        pokemon.moves = [...pokemon.moves, move];
      }
      payload.learned = eventLabel(move);
    } else if (pokemon && stat !== undefined) {
      const taken = pokemon.vitamins?.[stat] ?? 0;
      if (taken >= 10) throw new Error(`Ce Pokémon a déjà pris 10 « ${name} ».`);
      pokemon.vitamins = { ...pokemon.vitamins, [stat]: taken + 1 };
      if (stat === "hp" && pokemon.hp !== null && pokemon.hp > 0) pokemon.hp += 2;
      payload.raised = stat;
    } else if (pokemon && choice.to !== undefined) {
      const to = choice.to;
      if (!/^[A-Za-z0-9+-]{1,20}$/.test(to)) throw new Error("Forme inconnue.");
      const changed = this.speciesChangesFor(character, tableId, pokemon.formId).evolutions;
      const level = pokemon.level;
      if (!master && !(changed
        ? changed.some((evolution) => evolution.to === to && (evolution.condition ?? "").toLowerCase().includes(name.toLowerCase())
          && (evolution.level === null || evolution.level <= level))
        : await evolvesByItem(pokemon.formId, to, name, level))) {
        throw new Error(`Ce Pokémon n'évolue pas ainsi avec « ${name} ».`);
      }
      const toLabel = eventLabel(choice.toLabel ?? to);
      for (const playedAt of this.tablesOf(character)) {
        this.addRestorePoint(playedAt, "evolution", { characterName: character.sheet.name, from: eventLabel(label), to: toLabel }, characters);
      }
      pokemon.formId = to;
      payload.evolved = toLabel;
    } else if (pokemon && name === "Clé USB" && pokemon.formId === SILVALLY_ROBOT) {
      // As the database (0014): on Silvallié robot, the Clé USB changes its first type, Psy in the Pokédex.
      if (choice.type === undefined || !SILVALLY_TYPES.includes(choice.type)) {
        throw new Error("Choisissez le type principal que prend Silvallié robot (tout type sauf Acier, Divin et Téracristal).");
      }
      pokemon.mainType = choice.type === "Psy" ? null : choice.type;
      payload.mainType = choice.type;
    } else if (pokemon && FORM_ITEMS[name]) {
      // The Cartouche: Motisma; the Clé USB: Genesect.
      if (!FORM_ITEMS[name].test(pokemon.formId)) throw new Error(`« ${name} » ne sert pas à ce Pokémon.`);
      const form = choice.form;
      if (form !== undefined) {
        if (!otherForms(pokemon.formId, [form]).includes(form)) throw new Error("Ce Pokémon ne prend pas cette forme.");
        const kept = { ...(pokemon.formMoves ?? {}), [pokemon.formId]: pokemon.moves };
        pokemon.moves = kept[form] ? cleanMoves(kept[form]) : pokemon.moves;
        pokemon.formMoves = kept;
        pokemon.formId = form;
        payload.form = eventLabel(choice.formLabel ?? form);
      }
    } else if ((name === "Bracelet Téra" || name === "Bracelet Téra-Méga") && choice.type !== undefined) {
      if (!badgeTypes(character.badges).includes(choice.type)) throw new Error("Ce type ne vient d'aucun badge de ce personnage.");
      character.teraType = choice.type;
      payload.teraType = choice.type;
    } else if (name === HONEY || name === REPEL) {
      // They act on the map of the zone: neither in a fight, nor in an encounter, and only where they are of some use (0030).
      const data = await loadEncounters();
      where = this.tableOfUse(tableId, character);
      this.checkIdle(where, character.id);
      if (name === HONEY) payload.attracted = this.attract(data, where, character.id);
      else {
        this.repel(where, character);
        payload.repels = true;
      }
    }
    if (kept) payload.kept = true;
    else bagAdd(character, name, -1);
    character.updatedAt = new Date().toISOString();
    writeCharacters(characters);
    this.logCharacterEvent(user.id, character, where, "item", payload);
    return this.toCharacter(character, characters);
  }

  /** As `table_of_use` (0030): the table on whose map an object of the bag acts, the one that is open, else the only one it plays at. */
  private tableOfUse(tableId: string | null, character: StoredCharacter): string {
    const tables = this.tablesOf(character);
    if (tableId !== null && tables.includes(tableId)) return tableId;
    if (tables.length !== 1) throw new Error(WHICH_TABLE);
    return tables[0];
  }

  async craftItem(tableId: string | null, characterId: string, result: string, option: number): Promise<Character> {
    const user = this.actingUser();
    const [resale, shops] = await Promise.all([loadResalePrices(), loadShops()]);
    // As `item_price` (0023).
    const priceOf = (item: string) => resale.get(item.toLowerCase())?.price
      ?? Object.values(shops).flatMap((zone) => zone.shops).flatMap((shop) => shop.entries).find((one) => one.item === item)?.price ?? null;
    let cost: number | null = 0;
    const characters = readCharacters();
    const character = characters.find((one) => one.id === characterId && !one.draft);
    if (!character) throw new Error("Personnage introuvable.");
    if (character.userId !== user.id && !(tableId !== null && this.mastersCharacter(user.id, tableId, character.id, characters))) {
      throw new Error("Seul son joueur, ou un meneur d'une table où il joue, fabrique des objets pour un personnage.");
    }
    this.checkPresence(user, tableId, character);
    if (((character.items ?? []).find((line) => line.item === WORKSHOP_ITEM)?.quantity ?? 0) < 1) {
      const zones = read<Table[]>(TABLES_KEY, []).filter((table) => this.tablesOf(character).includes(table.id) && (tableId === null || table.id === tableId))
        .map((table) => table.zone ?? startZone(table.scenario));
      if (!zones.includes(WORKSHOP_ZONE)) throw new Error("Il faut l'Atelier Pokéball dans le sac, ou être au Regroupement Chantier, pour fabriquer des objets.");
      if (PORTABLE_ONLY.includes(itemName(result))) throw new Error("Le Miel ne se fait qu'avec l'Atelier Pokéball, pas à l'atelier du Regroupement Chantier.");
    }
    const recipe = WORKSHOP_RECIPES.find((one) => one.result === itemName(result))?.options[option - 1];
    if (!recipe) throw new Error("Recette inconnue.");
    const ingredients: Array<{ item: string; quantity: number }> = [];
    for (const ingredient of recipe) {
      const used = ingredientInBag(character.items ?? [], ingredient);
      if (used === null) throw new Error(ingredient.item === "Leurre" ? "Il manque un leurre dans le sac." : `Il manque « ${ingredient.item} » dans le sac.`);
      const made = bagMove(character, used, -ingredient.quantity);
      const bought = ingredient.quantity - madeCount(made);
      const price = bought > 0 ? priceOf(used) : 0;
      cost = cost === null || price === null ? null : cost + bought * price + Object.entries(made).reduce((sum, [value, many]) => sum + Number(value) * many, 0);
      ingredients.push({ item: used, quantity: ingredient.quantity });
    }
    bagMove(character, itemName(result), 1, { [craftedValue(cost, priceOf(itemName(result)))]: 1 });
    character.updatedAt = new Date().toISOString();
    writeCharacters(characters);
    this.logCharacterEvent(user.id, character, tableId, "item", { action: "craft", item: itemName(result), quantity: 1, ingredients });
    return this.toCharacter(character, characters);
  }

  async holdItem(tableId: string | null, pokemonId: string, item: string | null, label: string): Promise<OwnedPokemon> {
    const user = this.actingUser();
    const characters = readCharacters();
    const { character, pokemon } = this.pokemonFor(user, tableId, pokemonId,
      "Seul son dresseur, ou un meneur d'une table où il joue, fait tenir un objet à un Pokémon.", characters);
    this.checkPresence(user, tableId, character);
    if (pokemon.sealed) throw new Error("Ce Pokémon est dans une Ball fermée.");
    const name = itemName(item) || null;
    const held = itemName(pokemon.heldItem) || null;
    if (name === null && held === null) return { ...pokemon, sealed: false };
    // The object held before goes back to the bag.
    if (name !== null) bagAdd(character, name, -1);
    if (held !== null) bagAdd(character, held, 1);
    pokemon.heldItem = name;
    character.updatedAt = new Date().toISOString();
    writeCharacters(characters);
    this.logCharacterEvent(user.id, character, tableId, "item", { action: name === null ? "take" : "hold", item: name ?? held, pokemon: eventLabel(label) });
    return { ...pokemon, sealed: false };
  }

  async releasePokemon(tableId: string | null, pokemonId: string, label: string): Promise<Character> {
    const user = this.actingUser();
    const characters = readCharacters();
    const character = characters.find((one) => one.userId === user.id && !one.draft && one.pokemon.some((pokemon) => pokemon.id === pokemonId));
    const pokemon = character?.pokemon.find((one) => one.id === pokemonId);
    if (!character || !pokemon) throw new Error("Seul son dresseur relâche un Pokémon.");
    this.checkPresence(user, tableId, character);
    const name = eventLabel(label);
    for (const playedAt of this.tablesOf(character)) {
      this.addRestorePoint(playedAt, "release", { characterName: character.sheet.name, pokemon: name }, characters);
    }
    const held = itemName(pokemon.heldItem) || null;
    if (held !== null) bagAdd(character, held, 1);
    // Its species stays « owned before » in the Pokédex.
    character.pokemon = character.pokemon.filter((one) => one.id !== pokemonId);
    character.updatedAt = new Date().toISOString();
    writeCharacters(characters);
    this.logCharacterEvent(user.id, character, tableId, "release", { pokemon: name });
    return this.toCharacter(character, characters);
  }

  // ---------------------------------------------------------------------------------------------------------
  // The Centre Pokémon and the PC: as supabase/migrations/0024_centre_pokemon_et_pc.sql, with its messages.

  /** As `at_center`: the table is in a zone that has a Centre Pokémon. */
  private atCenter(tableId: string): boolean {
    const table = read<Table[]>(TABLES_KEY, []).find((one) => one.id === tableId);
    return table !== undefined && CENTER_ZONES.includes(toTable(table).zone ?? "");
  }

  /** As `fights_anywhere`: in a fight that goes on, at any of its tables. */
  private fightsAnywhere(characterId: string): boolean {
    return read<StoredBattle[]>(BATTLES_KEY, []).some((battle) => !battle.closed && battle.endedAt === null && battle.characters.includes(characterId));
  }

  /** As `check_center`. */
  private checkCenter(userId: string, tableId: string): void {
    if (!this.atCenter(tableId)) throw new Error("La zone de la table n'a pas de Centre Pokémon.");
    if (!this.masterOnline(tableId, userId)) throw new Error("Aucun meneur de la table n'est connecté : le Centre Pokémon attend son retour.");
  }

  async healAtCenter(tableId: string, characterId: string): Promise<Character> {
    const user = this.actingUser();
    const characters = readCharacters();
    const character = characters.find((one) => one.id === characterId && !one.draft && this.tablesOf(one).includes(tableId));
    if (!character) throw new Error("Ce personnage ne joue pas à cette table.");
    if (character.userId !== user.id && this.roleIn(user.id, tableId) !== "mj") throw new Error("Seul son joueur, ou un meneur de la table, soigne une équipe au Centre Pokémon.");
    this.checkCenter(user.id, tableId);
    this.checkRest(user.id, tableId, character);
    if (this.fightsAnywhere(character.id)) throw new Error("Ce personnage est en combat : il ira au Centre Pokémon après.");
    const hurt = character.pokemon.filter((pokemon) => pokemon.slot !== null && (pokemon.hp !== null || pokemon.status !== null));
    if (hurt.length > 0) {
      for (const pokemon of hurt) Object.assign(pokemon, { hp: null, status: null });
      character.updatedAt = new Date().toISOString();
      writeCharacters(characters);
      this.logCharacterEvent(user.id, character, tableId, "heal", { place: "center" });
    }
    return this.toCharacter(character, characters);
  }

  /** As `check_rest` (0026): the player of a character who camps waits for a game master to move the clock. */
  private checkRest(userId: string, tableId: string | null, character: StoredCharacter): void {
    const here = tableId !== null && this.tablesOf(character).includes(tableId) ? character.tables.filter((one) => one.tableId === tableId) : character.tables;
    if (!here.some((one) => one.resting) || character.npc || this.mastersAnyTableOf(userId, character)) return;
    throw new Error("Ce personnage campe : il agira quand le meneur aura avancé l'heure.");
  }

  /** As `check_presence` (0026). */
  private checkPresence(user: LocalUser, tableId: string | null, character: StoredCharacter): void {
    this.checkMaster(user, tableId, character);
    this.checkRest(user.id, tableId, character);
  }

  /** As `check_master` (0026): a player changes nothing while no game master is connected. */
  private checkMaster(user: LocalUser, tableId: string | null, character: StoredCharacter): void {
    if (character.npc || character.draft || this.mastersAnyTableOf(user.id, character)) return;
    const tables = this.tablesOf(character);
    const here = tableId !== null && tables.includes(tableId) ? [tableId] : tables;
    if (!here.some((one) => this.masterOnline(one, user.id))) throw new Error("Aucun meneur n'est connecté : il faut attendre son retour.");
  }

  /** As `check_pc`: the character of a Pokémon, when it may go to the PC or come back from it; `back`: a Pokémon comes back from it. */
  private pcOf(user: LocalUser, tableId: string | null, pokemonId: string, back: boolean, characters: StoredCharacter[]) {
    const found = this.pokemonFor(user, tableId, pokemonId, "Seul son dresseur, ou un meneur d'une table où il joue, déplace un Pokémon entre l'équipe et le PC.", characters);
    const { character } = found;
    if (this.fightsAnywhere(character.id)) throw new Error("Ce personnage est en combat : le PC attend la fin du combat.");
    if (character.npc) return found;
    this.checkRest(user.id, tableId, character);
    const { store, take } = pcAccess(character);
    if (back ? take : store) {
      // A game master of the table it is done from; of any of its own, from its sheet.
      const tables = this.tablesOf(character).filter((one) => tableId === null || one === tableId);
      if (!tables.some((one) => this.masterOnline(one, user.id))) throw new Error("Aucun meneur n'est connecté : le PC attend son retour.");
      return found;
    }
    if (tableId === null || !this.tablesOf(character).includes(tableId) || !this.atCenter(tableId)) {
      throw new Error(`On n'intervertit l'équipe et le PC que dans un Centre Pokémon ; ailleurs, il faut le Capstick${back ? " amélioré au Centre Ranger 8" : ""}.`);
    }
    this.checkCenter(user.id, tableId);
    return found;
  }

  /** As `deposit_point`: a restore point before a Pokémon goes to the PC, one for a series of them. */
  private addDepositPoint(character: StoredCharacter, pokemon: OwnedPokemon, characters: StoredCharacter[]): void {
    for (const playedAt of this.tablesOf(character)) {
      const last = read<StoredRestorePoint[]>(RESTORE_POINTS_KEY, []).filter((point) => point.tableId === playedAt).at(-1);
      if (last?.reason === "deposit" && last.payload.characterId === character.id && since(last.createdAt) < 10 * MINUTE) continue;
      this.addRestorePoint(playedAt, "deposit", { characterId: character.id, characterName: character.sheet.name, formId: pokemon.formId, nickname: pokemon.nickname }, characters);
    }
  }

  /** As `held_to_bag`: the object it held, or null. */
  private heldToBag(character: StoredCharacter, pokemon: OwnedPokemon): string | null {
    const held = itemName(pokemon.heldItem) || null;
    if (held !== null) bagAdd(character, held, 1);
    pokemon.heldItem = null;
    return held;
  }

  /** As `set_team`, then the line of the journal. */
  private saveTeam(user: LocalUser, tableId: string | null, character: StoredCharacter, team: OwnedPokemon[], payload: Record<string, unknown>, characters: StoredCharacter[]): Character {
    for (const pokemon of character.pokemon) pokemon.slot = team.includes(pokemon) ? team.indexOf(pokemon) + 1 : null;
    character.updatedAt = new Date().toISOString();
    writeCharacters(characters);
    this.logCharacterEvent(user.id, character, tableId, "pc", Object.fromEntries(Object.entries(payload).filter(([, value]) => value !== null)));
    return this.toCharacter(character, characters);
  }

  async storePokemon(tableId: string | null, pokemonId: string, toBag: boolean): Promise<Character> {
    const user = this.actingUser();
    const characters = readCharacters();
    const { character, pokemon } = this.pcOf(user, tableId, pokemonId, false, characters);
    // There already: a double click, or another tab.
    if (pokemon.slot === null && !pokemon.sealed) return this.toCharacter(character, characters);
    const team = teamOf(character).filter((one) => one !== pokemon);
    if (pokemon.slot !== null && team.length === 0 && !this.mastersAnyTableOf(user.id, character)) throw new Error("Il faut garder au moins un Pokémon dans l'équipe.");
    this.addDepositPoint(character, pokemon, characters);
    const item = toBag ? this.heldToBag(character, pokemon) : null;
    pokemon.sealed = false;
    return this.saveTeam(user, tableId, character, team, { action: "store", formId: pokemon.formId, nickname: pokemon.nickname, item }, characters);
  }

  async takePokemon(tableId: string | null, pokemonId: string, insteadOf: string | null, toBag: boolean): Promise<Character> {
    const user = this.actingUser();
    const characters = readCharacters();
    const { character, pokemon } = this.pcOf(user, tableId, pokemonId, true, characters);
    if (pokemon.sealed) throw new Error("Cette Ball est fermée : il faut d'abord l'envoyer au PC.");
    // There already: a double click, or another tab.
    if (pokemon.slot !== null) return this.toCharacter(character, characters);
    const team = teamOf(character);
    const taken = { formId: pokemon.formId, nickname: pokemon.nickname };
    if (insteadOf === null) {
      if (team.length >= TEAM_SIZE) throw new Error("L'équipe est complète : choisissez le Pokémon qui part au PC.");
      return this.saveTeam(user, tableId, character, [...team, pokemon], { action: "take", ...taken }, characters);
    }
    const out = team.find((one) => one.id === insteadOf);
    if (!out) throw new Error("Ce Pokémon n'est pas dans l'équipe de ce personnage.");
    this.addDepositPoint(character, out, characters);
    const item = toBag ? this.heldToBag(character, out) : null;
    // The one that leaves takes the place of the other in the PC too.
    character.pcOrder = (character.pcOrder ?? []).filter((id) => id !== out.id).map((id) => (id === pokemon.id ? out.id : id));
    return this.saveTeam(user, tableId, character, team.map((one) => (one === out ? pokemon : one)),
      { action: "swap", ...taken, outFormId: out.formId, outNickname: out.nickname, item }, characters);
  }

  async orderPc(tableId: string | null, characterId: string, order: readonly string[]): Promise<Character> {
    const user = this.actingUser();
    const characters = readCharacters();
    const character = this.findCharacter(characterId, characters);
    if (character.userId !== user.id && !(tableId !== null && this.mastersCharacter(user.id, tableId, character.id, characters))) {
      throw new Error("Seul son joueur, ou un meneur d'une table où il joue, range les Pokémon de son PC.");
    }
    const stored = character.pokemon.filter((pokemon) => pokemon.slot === null && !pokemon.sealed);
    const same = order.length === stored.length && new Set(order).size === order.length && stored.every((pokemon) => order.includes(pokemon.id));
    if (!same) throw new Error("Cet ordre ne reprend pas exactement les Pokémon du PC.");
    character.pcOrder = [...order];
    character.updatedAt = new Date().toISOString();
    writeCharacters(characters);
    return this.toCharacter(character, characters);
  }

  /**
   * As `encounter_json` (0019): the HP as the expertise of the active character allows, a word for a beginner, then the
   * share, then the numbers too for an expert; all, with the bonus and « wants to join », for game masters. The types for game masters, else for a player whose active character saw or owns the species.
   */
  private encounterJson(encounter: StoredEncounter, master: boolean, characters = readCharacters()): Encounter {
    const { hp, maxHp, bonus, wantsToJoin, startedBy: _startedBy, pokemonId, throwRequests = [], turnThrows = [], from, fedAt, ...seen } = encounter;
    const viewer = this.sessionUser();
    const activeId = viewer ? this.activeCharacterOf(encounter.tableId, viewer.id, characters) : null;
    const expertise = characters.find((item) => item.id === activeId)?.expertise ?? "debutant";
    const current = maxHp === null ? null : Math.min(hp ?? maxHp, maxHp);
    const typesKnown = master || this.knowsSpecies(encounter.tableId, encounter.formId, characters);
    return {
      ...seen,
      types: typesKnown ? [...seen.types] : [],
      typesKnown,
      throwRequests: throwRequests.map(({ moves: _moves, ...request }) => ({ ...request })),
      turnThrows: turnThrows.map((thrown) => ({ ...thrown })),
      capturedPokemonId: encounter.state === "captured" ? pokemonId : null,
      bartered: [...(encounter.bartered ?? [])],
      loot: encounter.loot ?? null,
      lastThrow: seen.lastThrow ? { ...seen.lastThrow } : null,
      capturedByName: characters.find((character) => character.id === encounter.capturedBy)?.sheet.name ?? null,
      metBy: encounter.metBy ?? null,
      metByName: characters.find((character) => character.id === encounter.metBy)?.sheet.name ?? null,
      spot: encounter.spot ?? null,
      mandatory: Boolean(from),
      visibleId: encounter.visibleId ?? null,
      fed: Boolean(fedAt),
      capstick: encounter.capstick ?? null,
      carries: encounter.carries ?? null,
      ...(master || expertise !== "debutant"
        ? { hpPercent: maxHp === null || current === null ? 100 : Math.round((100 * current) / maxHp) }
        : { hpWord: hpText(current ?? 1, maxHp ?? 1, "debutant", false) }),
      ...(master || expertise === "expert" ? { hp, maxHp } : {}),
      ...(master ? { bonus, wantsToJoin } : {}),
    };
  }

  async startEncounter(tableId: string, zone: string, place: EncounterPlace, type: string | null = null, characterId: string | null = null): Promise<Encounter> {
    const user = this.actingUser();
    if (this.roleIn(user.id, tableId) !== "mj") throw new Error("Seul un meneur de la table lance une rencontre.");
    if (characterId !== null && !readCharacters().some((one) => one.id === characterId && !one.draft && this.tablesOf(one).includes(tableId))) throw new Error("Ce personnage ne joue pas à cette table.");
    if (characterId !== null && this.fightsAt(tableId, characterId)) throw new Error("Ce personnage est en combat : il fera une rencontre après.");
    return this.drawEncounter(user, { tableId, zone, place, metBy: characterId, spot: this.spotOf(tableId, characterId, zone), from: null }, type);
  }

  /** Where a character stands on the map of a zone, when it was moved there. */
  private spotOf(tableId: string, characterId: string | null, zone: string): MapSpot | null {
    const place = characterId === null ? undefined : this.placeOf(tableId, characterId);
    return place?.zone === zone ? { x: place.x, y: place.y } : null;
  }

  /** As `draw_encounter` (0028): `beforeWrite` runs once everything was checked, before anything is saved. */
  private async drawEncounter(user: LocalUser, { tableId, zone, place, metBy, spot, from, carries }: Pick<StoredEncounter, "tableId" | "zone" | "place" | "metBy" | "spot" | "from" | "carries">, type: string | null = null, beforeWrite: () => void = () => undefined): Promise<Encounter> {
    if (!["herbes", "visible", "eau"].includes(place)) throw new Error("Lieu de rencontre inconnu.");
    // The type sought with the Capstick: one of the badges of who meets it, or of a character of the table, who has it (migration 0016).
    // The most upgraded of their Capsticks counts (migration 0017).
    const seekers = type === null ? [] : readCharacters().filter((character) => character.capstick && !character.draft && (!metBy || character.id === metBy)
      && character.tables.some((item) => item.tableId === tableId) && badgeTypes(character.badges).includes(type));
    if (type !== null && seekers.length === 0) {
      throw new Error("Le Capstick n'attire que les types des badges d'un personnage de la table qui l'a.");
    }
    const data = await loadEncounters();
    const table = read<Table[]>(TABLES_KEY, []).find((item) => item.id === tableId);
    const drawn = drawPokemon(data, table, zone, place, type, Math.max(0, ...seekers.map((character) => character.capstickUpgrades ?? 0)), await evolvedFor(metBy));
    if (!drawn) throw new Error("Aucun Pokémon ne se rencontre ici à ce moment.");
    const base = await formBaseHp(drawn.formId);
    this.checkReplaced(tableId, metBy ?? null);
    beforeWrite();
    return this.beginEncounter(user, { tableId, zone, place, ...drawn, metBy, spot, from, visibleId: null, carries: carries ?? null }, base,
      readCharacters().find((one) => one.id === metBy)?.sheet.name ?? (metBy ? "" : undefined));
  }

  /** As `start_chosen_encounter` (0020): the Pokémon and the character who meets it, as the game master chose them. */
  async startChosenEncounter(tableId: string, chosen: ChosenEncounter): Promise<Encounter> {
    const user = this.actingUser();
    if (this.roleIn(user.id, tableId) !== "mj") throw new Error("Seul un meneur de la table lance une rencontre.");
    if (!["herbes", "visible", "eau"].includes(chosen.place)) throw new Error("Lieu de rencontre inconnu.");
    if (!Object.hasOwn(await loadEncounters(), chosen.zone)) throw new Error("Zone inconnue.");
    const character = readCharacters().find((one) => one.id === chosen.characterId && !one.draft && one.tables.some((item) => item.tableId === tableId));
    if (!character) throw new Error("Ce personnage ne joue pas à cette table.");
    if (!/^[A-Za-z0-9+-]{1,20}$/.test(chosen.formId) || !["m", "f"].includes(chosen.sex) || chosen.types.length < 1 || chosen.types.length > 2) throw new Error("Pokémon illisible.");
    if (!Number.isInteger(chosen.level) || chosen.level < 1 || chosen.level > 100) throw new Error("Le niveau doit être un nombre entier de 1 à 100.");
    if (this.fightsAt(tableId, character.id)) throw new Error("Ce personnage est en combat : il fera une rencontre après.");
    this.checkReplaced(tableId, character.id);
    const moment = momentOf(clockOf(read<Table[]>(TABLES_KEY, []).find((one) => one.id === tableId)));
    const formId = hourForm(seasonalForm(chosen.formId), chosen.sex, moment);
    return this.beginEncounter(user, {
      tableId, zone: chosen.zone, place: chosen.place, period: moment, season: currentSeason(), formId, level: chosen.level, sex: chosen.sex,
      shiny: chosen.shiny, types: hourTypes(formId, seasonalTypes(chosen.formId, chosen.types)), restricted: chosen.restricted, metBy: character.id, spot: this.spotOf(tableId, character.id, chosen.zone), from: null, visibleId: null,
    }, await formBaseHp(formId), character.sheet.name ?? "");
  }

  /**
   * The encounter of this character (or of the whole table) from now on, instead of the one it still had; `characterName`: who meets it.
   * `state`: that of one in sight, which was hurt, fed or traded with before.
   */
  private beginEncounter(user: { id: string }, met: Pick<StoredEncounter, "tableId" | "zone" | "place" | "period" | "season" | "formId" | "level" | "sex" | "shiny" | "types" | "restricted" | "metBy" | "spot" | "from" | "visibleId" | "capstick" | "carries">,
    base: number | undefined, characterName?: string, state: Partial<Pick<StoredEncounter, "hp" | "status" | "bonus" | "fedAt" | "bartered">> = {}): Encounter {
    const { tableId } = met;
    const now = stamp();
    const encounters = read<StoredEncounter[]>(ENCOUNTERS_KEY, []);
    for (const item of encounters) {
      if (item.tableId !== tableId || item.state !== "active" || (item.metBy ?? null) !== (met.metBy ?? null)) continue;
      Object.assign(item, { state: "ended", endedAt: now });
      // Drawn again once beaten, one in sight left its place to another, which is there.
      if (item.visibleId !== met.visibleId) this.noteVisibleGone(item);
    }
    this.changeVisible((one) => one.id === met.visibleId, (one) => ({ ...one, goneAt: null, heldBy: null, triedBy: null }));
    this.changeVisible((one) => one.tableId === tableId && Boolean(met.metBy) && one.triedBy === met.metBy, (one) => ({ ...one, triedBy: null }));
    const maxHp = base !== undefined ? Math.max(1, hpAtLevel(base, met.level)) : null;
    const { hp = null, ...kept } = state;
    const encounter: StoredEncounter = {
      id: crypto.randomUUID(), ...met,
      maxHp, hp: hp !== null && maxHp !== null && hp < maxHp ? hp : null, status: null,
      turns: 0, attacked: false, bonus: 0, wantsToJoin: false, awaiting: false, rerollRequest: null, throws: 0, lastThrow: null,
      throwRequests: [], turnThrows: [], state: "active", startedBy: user.id, capturedBy: null, pokemonId: null, createdAt: now, endedAt: null, ...kept,
    };
    // The browser keeps the last 20 encounters of each table, and those that go on.
    const ofTable = encounters.filter((item) => item.tableId === tableId);
    write(ENCOUNTERS_KEY, [
      ...encounters.filter((item) => item.tableId !== tableId), ...ofTable.filter((item, index) => item.state === "active" || index >= ofTable.length - 19), encounter,
    ]);
    // As the trigger `table_encounters_move_table` (0021): a wild Pokémon is met where the table is.
    this.moveTable(tableId, encounter.zone);
    this.addEvents([{
      tableId, authorId: user.id, characterId: null, type: "encounter", secret: false,
      payload: { action: "start", formId: encounter.formId, level: encounter.level, shiny: encounter.shiny, place: encounter.place, ...(characterName === undefined ? {} : { characterName }) },
    }]);
    const characters = readCharacters();
    this.markPokedexSeen(user.id, tableId, encounter.formId, characters);
    writeCharacters(characters);
    return this.encounterJson(encounter, this.roleIn(user.id, tableId) === "mj", characters);
  }

  async tableZones(tableId: string): Promise<string[]> {
    if (this.roleIn(this.actingUser().id, tableId) === null) throw new Error("Vous n'êtes pas dans cette table.");
    return [...new Set(read<StoredEncounter[]>(ENCOUNTERS_KEY, []).filter((item) => item.tableId === tableId).map((item) => item.zone))];
  }

  async listEncounters(tableId: string): Promise<Encounter[]> {
    const role = this.roleIn(this.actingUser().id, tableId);
    if (role === null) throw new Error("Vous n'êtes pas dans cette table.");
    const since = Date.now() - 5 * 60 * 1000;
    const last = new Map<string | null, StoredEncounter>();
    for (const one of read<StoredEncounter[]>(ENCOUNTERS_KEY, []).sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
      if (one.tableId !== tableId || (one.state !== "active" && !(one.endedAt !== null && Date.parse(one.endedAt) > since))) continue;
      const who = one.metBy ?? null;
      if (one.state === "active" || last.get(who)?.state !== "active") last.set(who, one);
    }
    return [...last.values()].sort(byCreation).map((one) => this.encounterJson(one, role === "mj"));
  }

  async getTableEncounter(tableId: string): Promise<Encounter | null> {
    const user = this.actingUser();
    const role = this.roleIn(user.id, tableId);
    if (role === null) throw new Error("Vous n'êtes pas dans cette table.");
    // The encounter going on, else the last one that ended less than 5 minutes ago: everyone sees how it ended.
    const since = Date.now() - 5 * 60 * 1000;
    const found = read<StoredEncounter[]>(ENCOUNTERS_KEY, [])
      .filter((item) => item.tableId === tableId && (item.state === "active" || (item.endedAt !== null && Date.parse(item.endedAt) > since)))
      .sort((a, b) => Number(b.state === "active") - Number(a.state === "active") || b.createdAt.localeCompare(a.createdAt))[0];
    return found ? this.encounterJson(found, role === "mj") : null;
  }

  async updateEncounter(encounterId: string, changes: EncounterChanges): Promise<Encounter> {
    const user = this.actingUser();
    const encounters = read<StoredEncounter[]>(ENCOUNTERS_KEY, []);
    const encounter = encounters.find((item) => item.id === encounterId);
    if (!encounter || this.roleIn(user.id, encounter.tableId) !== "mj") throw new Error("Seul un meneur de la table change la rencontre.");
    if (encounter.state !== "active") throw new Error("Cette rencontre est terminée.");
    const sent = (changes && typeof changes === "object" ? changes : {}) as Record<string, unknown>;
    // As the database, which reads what the site sends: a field left undefined is not sent.
    const has = (key: keyof EncounterChanges) => Object.prototype.hasOwnProperty.call(sent, key) && sent[key] !== undefined;
    const whole = (value: unknown, min: number, max: number) => typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
    if (has("level") && !whole(sent.level, 1, 1000)) throw new Error("Le niveau doit être un nombre entier de 1 à 1000.");
    if (has("hp") && sent.hp !== null && !whole(sent.hp, 0, 100_000)) throw new Error("Les PV doivent être un nombre entier positif.");
    if (has("turns") && !whole(sent.turns, 0, 1000)) throw new Error("Les tours écoulés sont un nombre entier de 0 à 1000.");
    if (has("bonus") && !whole(sent.bonus, -100, 100)) throw new Error("Le bonus de capture est un nombre entier de -100 à 100.");
    let status = encounter.status;
    if (has("status")) {
      status = cleanText(typeof sent.status === "string" ? sent.status : "", 30) || null;
      if (status !== null && ![...MAJOR_STATUSES, ...VOLATILE_STATUSES].includes(status as StatusName)) throw new Error("Statut inconnu.");
    }
    const level = has("level") ? sent.level as number : encounter.level;
    const base = await formBaseHp(encounter.formId);
    // The most HP follow the level; the HP stay within them.
    const maxHp = base !== undefined ? Math.max(1, hpAtLevel(base, level)) : encounter.maxHp;
    let hp = encounter.hp;
    if (has("hp")) hp = sent.hp === null ? null : maxHp === null ? sent.hp as number : Math.min(sent.hp as number, maxHp);
    else if (hp !== null && maxHp !== null) hp = Math.min(hp, maxHp);
    Object.assign(encounter, {
      level, maxHp, hp, status,
      turns: has("turns") ? sent.turns as number : encounter.turns,
      attacked: has("attacked") ? sent.attacked === true : encounter.attacked,
      bonus: has("bonus") ? sent.bonus as number : encounter.bonus,
      wantsToJoin: has("wantsToJoin") ? sent.wantsToJoin === true : encounter.wantsToJoin,
    });
    write(ENCOUNTERS_KEY, encounters);
    return this.encounterJson(encounter, true);
  }

  async encounterAction(encounterId: string, action: EncounterAction): Promise<Encounter> {
    const user = this.actingUser();
    const encounters = read<StoredEncounter[]>(ENCOUNTERS_KEY, []);
    const encounter = encounters.find((item) => item.id === encounterId);
    if (!encounter || this.roleIn(user.id, encounter.tableId) === null) throw new Error("Rencontre introuvable.");
    if (encounter.state !== "active") throw new Error("Cette rencontre est terminée.");
    const master = this.roleIn(user.id, encounter.tableId) === "mj";
    const characters = readCharacters();
    const note = (payload: Record<string, unknown>) => this.addEvents([{ tableId: encounter.tableId, authorId: user.id, characterId: null, type: "encounter", secret: false, payload }]);
    if (action === "scan") {
      // A player scans the wild Pokémon; then they see its types.
      this.scanSpecies(user.id, encounter.tableId, encounter.formId, characters);
      return this.encounterJson(encounter, master, characters);
    }
    if (action === "request_reroll") {
      const activeId = this.activeCharacterOf(encounter.tableId, user.id, characters);
      const name = characters.find((item) => item.id === activeId)?.sheet.name;
      if (activeId === null || name === undefined) throw new Error("Seul un joueur qui a un personnage à la table demande une relance.");
      encounter.rerollRequest = name;
      write(ENCOUNTERS_KEY, encounters);
      note({ action: "reroll_request", characterName: name, formId: encounter.formId });
      return this.encounterJson(encounter, master, characters);
    }
    if (!master) throw new Error("Seul un meneur de la table décide de la suite de la rencontre.");
    switch (action) {
      case "stay":
      case "attack":
        // The next turn; attacked, the Rapide Ball loses its bonus.
        encounter.turns = Math.min(encounter.turns + 1, 1000);
        encounter.attacked = encounter.attacked || action === "attack";
        encounter.awaiting = false;
        break;
      case "flee":
      case "end":
      case "escape":
        // The Balls ready stay in the bags.
        Object.assign(encounter, { state: action === "flee" ? "fled" : "ended", endedAt: new Date().toISOString(), awaiting: false, throwRequests: [] });
        this.noteVisibleGone(encounter);
        if (action === "escape" && encounter.from) this.goBack(encounter, encounter.from);
        note({
          action, formId: encounter.formId, ...(action !== "flee" && this.stayOnMap(encounter) ? { stays: true } : {}),
          ...(action === "escape" ? { back: Boolean(encounter.from), characterName: characters.find((one) => one.id === encounter.metBy)?.sheet.name ?? "" } : {}),
        });
        break;
      case "refuse_reroll":
        note({ action: "reroll_refused", characterName: encounter.rerollRequest ?? "", formId: encounter.formId });
        encounter.rerollRequest = null;
        break;
      case "reroll": {
        const noted = () => { note({ action: "reroll", formId: encounter.formId }); };
        const seen = read<StoredVisible[]>(MAP_POKEMON_KEY, []).find((one) => one.id === encounter.visibleId);
        // Another encounter at the same place, for the same character; the object on the ground it was stays with it.
        if (!seen) return this.drawEncounter(user, encounter, null, noted);
        // Instead of one in sight, another one comes there, on the map too, unhurt.
        const data = await loadEncounters();
        const evolved = await evolvedFor(encounter.metBy);
        const other: StoredVisible = {
          ...seen, ...drawVisible(data, read<Table[]>(TABLES_KEY, []).find((one) => one.id === encounter.tableId), seen.zone, seen.place, evolved),
          hp: null, status: null, bonus: 0, hurtAt: null, fedAt: null, capstick: null, capstickAt: null, heldBy: null, triedBy: null, bartered: [],
        };
        return this.meetVisible(user, other, encounter.metBy ?? null, () => {
          noted();
          write(MAP_POKEMON_KEY, read<StoredVisible[]>(MAP_POKEMON_KEY, []).map((one) => (one.id === other.id ? other : one)));
        });
      }
      default:
        throw new Error("Action inconnue.");
    }
    write(ENCOUNTERS_KEY, encounters);
    return this.encounterJson(encounter, true, characters);
  }

  /** Away from the first encounter of a zone: who met it is back where it came from, and has it again at its next step in the tall grass. */
  private goBack({ tableId, metBy, zone }: StoredEncounter, { x, y }: MapSpot): void {
    write(MAP_PLACES_KEY, read<StoredPlace[]>(MAP_PLACES_KEY, [])
      .map((place) => (place.tableId === tableId && place.characterId === metBy && place.zone === zone ? { ...place, x, y, searched: false } : place)));
  }

  /** As `market_barter` (0015): the trade without an encounter, by a game master of a table where the character plays. */
  async marketBarter(tableId: string, characterId: string, trader: Trader, item: string): Promise<BagItem[]> {
    const user = this.actingUser();
    const characters = readCharacters();
    if (!this.mastersCharacter(user.id, tableId, characterId, characters)) throw new Error("Seul un meneur d'une table où joue ce personnage fait le troc du marché.");
    const character = characters.find((one) => one.id === characterId && !one.draft);
    if (!character) throw new Error("Personnage introuvable.");
    const formId = Object.hasOwn(TRADER_FORMS, trader) ? TRADER_FORMS[trader] : null;
    if (!formId) throw new Error("Seuls Sapereau et Excavarenne proposent un troc.");
    // Out of an encounter nothing keeps what an Excavarenne already gave: the game master judges it.
    const nanabs = character.items?.find((line) => line.item === BARTER_PRICE)?.quantity ?? 0;
    const refusal = barterRefusal(formId, [], item, nanabs);
    if (refusal) throw new Error(refusal);
    bagAdd(character, BARTER_PRICE, -1);
    bagAdd(character, item, 1);
    character.updatedAt = new Date().toISOString();
    writeCharacters(characters);
    this.addEvents([{
      tableId, authorId: user.id, characterId: character.id, type: "encounter", secret: false,
      payload: { action: "barter", characterName: character.sheet.name ?? "", formId, item, market: true },
    }]);
    return withPockets(character);
  }

  /** As `throw_ball` (0012): a Ball of the bag made ready; it leaves the bag only when the game master throws it. */
  async barter(encounterId: string, characterId: string, item: string): Promise<Encounter> {
    const user = this.actingUser();
    const encounters = read<StoredEncounter[]>(ENCOUNTERS_KEY, []);
    const encounter = encounters.find((one) => one.id === encounterId);
    if (!encounter || this.roleIn(user.id, encounter.tableId) === null) throw new Error("Rencontre introuvable.");
    if (encounter.state !== "active") throw new Error("Cette rencontre est terminée.");
    if (!traderOf(encounter.formId)) throw new Error("Seuls Sapereau et Excavarenne proposent un troc.");
    const characters = readCharacters();
    const character = characters.find((one) => one.id === characterId && !one.draft);
    if (!character || !this.tablesOf(character).includes(encounter.tableId)) throw new Error("Ce personnage ne joue pas à cette table.");
    const master = this.roleIn(user.id, encounter.tableId) === "mj";
    if (character.userId !== user.id && !master) throw new Error("Seul son joueur, ou un meneur de la table, fait le troc d'un personnage.");
    this.checkPresence(user, encounter.tableId, character);
    const bartered = encounter.bartered ?? [];
    const nanabs = character.items?.find((line) => line.item === BARTER_PRICE)?.quantity ?? 0;
    const refusal = barterRefusal(encounter.formId, bartered, item, nanabs);
    if (refusal) throw new Error(refusal);
    bagAdd(character, BARTER_PRICE, -1);
    bagAdd(character, item, 1);
    character.updatedAt = new Date().toISOString();
    writeCharacters(characters);
    encounter.bartered = [...bartered, item];
    write(ENCOUNTERS_KEY, encounters);
    this.addEvents([{
      tableId: encounter.tableId, authorId: user.id, characterId: character.id, type: "encounter", secret: false,
      payload: { action: "barter", characterName: character.sheet.name ?? "", formId: encounter.formId, item },
    }]);
    return this.encounterJson(encounter, master, characters);
  }

  async proposeCamp(tableId: string, characterId: string, meal: CampMeal): Promise<Character> {
    const user = this.actingUser();
    const characters = readCharacters();
    const character = characters.find((one) => one.id === characterId && !one.draft);
    if (!character || !this.tablesOf(character).includes(tableId)) throw new Error("Ce personnage ne joue pas à cette table.");
    if (character.userId !== user.id && this.roleIn(user.id, tableId) !== "mj") throw new Error("Seul son joueur, ou un meneur de la table, fait camper un personnage.");
    this.checkMaster(user, tableId, character);
    const has = (item: string, quantity = 1) => (character.items ?? []).some((line) => line.item === item && line.quantity >= quantity);
    if (!has(TENT)) throw new Error("Il faut une Tente dans le sac pour camper.");
    const food = typeof meal?.food === "string" ? meal.food : "";
    if (!isFood(food)) throw new Error("Le repas se fait d'une baie, d'un champignon, de miel ou de lait.");
    if (!has(food)) throw new Error(`Il n'y a pas de « ${food} » dans le sac.`);
    // One Épice bonus of the bag for each effect of the spice (demand of 28/12/2026); none: the meal gives back HP only.
    const effects = chosenEffects(meal?.effects ?? []);
    if (!effects) throw new Error("Effet d'épice inconnu.");
    if (effects.length > 0 && !has(BONUS_SPICE, effects.length)) throw new Error("Il faut une Épice bonus dans le sac pour chaque effet de l'épice.");
    if (!Number.isInteger(meal.score) || meal.score < 0 || meal.score > 100) throw new Error("Le score du repas va de 0 à 100.");
    const now = new Date().toISOString();
    character.campRequest = { food, effects, score: meal.score, at: now };
    character.updatedAt = now;
    writeCharacters(characters);
    this.addEvents([{
      tableId, authorId: user.id, characterId: character.id, type: "camp", secret: false,
      payload: { action: "propose", characterName: character.sheet.name ?? "", food, effects, effect: effectsLabel(effects), score: meal.score },
    }]);
    return this.toCharacter(character, characters);
  }

  async answerCamp(tableId: string, characterId: string, accept: boolean): Promise<Character> {
    const user = this.actingUser();
    const characters = readCharacters();
    if (!this.mastersCharacter(user.id, tableId, characterId, characters)) throw new Error("Seul un meneur d'une table où joue le personnage valide son camping.");
    const character = this.findCharacter(characterId, characters);
    const request = character.campRequest;
    if (!request) throw new Error("Aucun repas n'attend de réponse.");
    const name = character.sheet.name ?? "";
    const now = new Date().toISOString();
    if (!accept) {
      character.campRequest = null;
      character.updatedAt = now;
      writeCharacters(characters);
      this.addEvents([{ tableId, authorId: user.id, characterId, type: "camp", secret: false, payload: { action: "refuse", characterName: name, food: request.food } }]);
      return this.toCharacter(character, characters);
    }
    const has = (item: string, quantity = 1) => (character.items ?? []).some((line) => line.item === item && line.quantity >= quantity);
    if (!has(request.food)) throw new Error(`Il n'y a plus de « ${request.food} » dans le sac.`);
    const effects = chosenEffects(request.effects ?? []) ?? [];
    if (effects.length > 0 && !has(BONUS_SPICE, effects.length)) throw new Error("Il n'y a plus assez d'Épices bonus dans le sac.");
    const score = Math.max(0, Math.min(100, Math.round(request.score)));
    // As answer_camp: the HP max from the base HP and the level, plus 2 by PV Plus.
    const team = character.pokemon.filter((pokemon) => pokemon.slot !== null && !pokemon.sealed && pokemon.hp !== 0);
    const maxima = await Promise.all(team.map(async (pokemon) => {
      const base = readSpeciesOverrides()[pokemon.formId]?.baseStats?.[0] ?? await baseHpOf(pokemon.formId);
      return base === undefined ? null : hpAtLevel(base, pokemon.level) + 2 * (pokemon.vitamins?.hp ?? 0);
    }));
    // The HP come back once a game day only; the spice and the statuses, at each meal (0026).
    const here = character.tables.find((one) => one.tableId === tableId);
    const day = dayOf(read<Table[]>(TABLES_KEY, []).find((one) => one.id === tableId));
    const again = here?.mealDay === day;
    bagAdd(character, request.food, -1);
    if (effects.length > 0) bagAdd(character, BONUS_SPICE, -effects.length);
    let healed = 0;
    team.forEach((pokemon, index) => {
      const max = maxima[index];
      const heal = max === null || again ? 0 : campHeal(max, score, character.title === CAMPER_TITLE) + foodHeal(request.food, Math.random(), character.title === COOK_TITLE);
      if (pokemon.hp !== null && max !== null) {
        if (heal > 0) healed += 1;
        pokemon.hp = pokemon.hp + heal >= max ? null : pokemon.hp + heal;
      }
      if (foodCures(request.food, pokemon.status)) pokemon.status = null;
    });
    // Without an Épice bonus in the pot, no spice: the one of the camping before ends.
    const bonus = effects.length > 0 ? spiceBonus(score) : null;
    character.campRequest = null;
    character.spice = bonus === null ? null : { effect: effectsLabel(effects), effects, bonus, food: request.food, score, at: now };
    character.updatedAt = now;
    // Its player waits for a game master to move the clock: eight hours are proposed.
    if (here && !character.npc) here.resting = true;
    if (here && healed > 0) here.mealDay = day;
    writeCharacters(characters);
    this.offerClock(tableId, "camp");
    this.addEvents([{
      tableId, authorId: user.id, characterId, type: "camp", secret: false,
      payload: { action: "accept", characterName: name, food: request.food, effects, effect: effectsLabel(effects), bonus, score, healed, again },
    }]);
    return this.toCharacter(character, characters);
  }

  /** As `throw_ball` (0030). */
  async throwBall(encounterId: string, characterId: string, ball: string, moves: string[]): Promise<ThrowResult> {
    const user = this.actingUser();
    const encounters = read<StoredEncounter[]>(ENCOUNTERS_KEY, []);
    const encounter = encounters.find((item) => item.id === encounterId);
    if (!encounter) throw new Error("Rencontre introuvable.");
    const characters = readCharacters();
    const character = characters.find((item) => item.id === characterId && !item.draft);
    if (!character || !this.tablesOf(character).includes(encounter.tableId)) throw new Error("Ce personnage ne joue pas à cette table.");
    const master = this.roleIn(user.id, encounter.tableId) === "mj";
    if (character.userId !== user.id && !master) throw new Error("Seul son joueur, ou un meneur de la table, lance les Balls d'un personnage.");
    this.checkRest(user.id, encounter.tableId, character);
    if (encounter.state === "captured") throw new Error("Ce Pokémon a déjà été capturé.");
    if (encounter.state !== "active") throw new Error("Cette rencontre est terminée.");
    const name = character.sheet.name ?? "";
    const ballName = itemName(ball);
    if (!WILD_BALLS.includes(ballName)) throw new Error("Cette Ball ne sert pas contre un Pokémon sauvage.");
    if ((encounter.hp ?? 1) <= 0) throw new Error("Un Pokémon K.O. ne peut pas être capturé.");
    if (encounter.restricted) throw new Error("Ce Pokémon ne peut pas être capturé avant l'amélioration finale du Capstick.");
    if (!(character.items ?? []).some((line) => line.item === ballName)) throw new Error(`Il n'y a plus de « ${ballName} » dans le sac.`);
    // One Ball per character: the last one chosen, at the end of the line.
    encounter.throwRequests = [
      ...(encounter.throwRequests ?? []).filter((request) => request.characterId !== character.id),
      { characterId: character.id, characterName: name, ball: ballName, moves: cleanMoves(moves, 4), at: new Date().toISOString() },
    ];
    // It stands for a turn: the one made ready against another Pokémon of the table goes back to the bag.
    for (const other of encounters) {
      if (other.tableId !== encounter.tableId || other.state !== "active" || other.id === encounter.id) continue;
      other.throwRequests = (other.throwRequests ?? []).filter((request) => request.characterId !== character.id);
    }
    write(ENCOUNTERS_KEY, encounters);
    this.addEvents([{
      tableId: encounter.tableId, authorId: user.id, characterId: character.id, type: "encounter", secret: false,
      payload: { action: "throw_request", characterName: name, ball: ballName, formId: encounter.formId },
    }]);
    return {
      outcome: "requested",
      message: "Votre Ball est prête : le meneur choisit l'ordre des lancers. Elle ne quitte le sac que si elle est lancée.",
      encounter: this.encounterJson(encounter, master, characters),
    };
  }

  /** As `cancel_throw` (0012). */
  async cancelThrow(encounterId: string, characterId: string): Promise<Encounter> {
    const user = this.actingUser();
    const encounters = read<StoredEncounter[]>(ENCOUNTERS_KEY, []);
    const encounter = encounters.find((item) => item.id === encounterId);
    if (!encounter || this.roleIn(user.id, encounter.tableId) === null) throw new Error("Rencontre introuvable.");
    const master = this.roleIn(user.id, encounter.tableId) === "mj";
    const characters = readCharacters();
    if (!master && !characters.some((item) => item.id === characterId && item.userId === user.id)) {
      throw new Error("Seul son joueur, ou un meneur de la table, retire la Ball d'un personnage.");
    }
    encounter.throwRequests = (encounter.throwRequests ?? []).filter((request) => request.characterId !== characterId);
    write(ENCOUNTERS_KEY, encounters);
    return this.encounterJson(encounter, master, characters);
  }

  /** As `give_drop` (0021). */
  async giveDrop(encounterId: string, characterId: string): Promise<Encounter> {
    const drops = await loadDrops();
    const user = this.actingUser();
    const encounters = read<StoredEncounter[]>(ENCOUNTERS_KEY, []);
    const encounter = encounters.find((item) => item.id === encounterId);
    if (!encounter || this.roleIn(user.id, encounter.tableId) !== "mj") throw new Error("Seul un meneur de la table donne l'objet que laisse un Pokémon.");
    if (encounter.state !== "captured" && encounter.state !== "ended") throw new Error("Un Pokémon laisse un objet une fois battu ou capturé.");
    const characters = readCharacters();
    const character = characters.find((one) => one.id === characterId && !one.draft);
    if (!character || !this.tablesOf(character).includes(encounter.tableId)) throw new Error("Ce personnage ne joue pas à cette table.");
    this.leaveDrop(user.id, encounter, character, drops);
    write(ENCOUNTERS_KEY, encounters);
    writeCharacters(characters);
    return this.encounterJson(encounter, true, characters);
  }

  /** As `leave_drop`: an encounter gives one object, once, at once in the bag. The caller saves both. */
  private leaveDrop(userId: string, encounter: StoredEncounter, character: StoredCharacter, drops: Record<string, DropTable>): void {
    if (encounter.loot) return;
    const refused = (one: string) => isUnique(character, one) && (character.items ?? []).some((line) => line.item === one);
    // One that was an object on the ground leaves it (0030), but a unique one the character has already.
    const item = encounter.carries && !refused(encounter.carries) ? encounter.carries
      : drawDrop(drops[encounter.zone], { finder: character.title === FINDER_TITLE, refused });
    if (item !== null) {
      bagAdd(character, item, 1);
      character.updatedAt = new Date().toISOString();
      this.logCharacterEvent(userId, character, encounter.tableId, "item", { action: "drop", item, quantity: 1, formId: encounter.formId });
    }
    encounter.loot = { item, characterId: character.id, characterName: character.sheet.name ?? "" };
  }

  /** As `resolve_throws` (0012): the Balls ready, thrown in the order the game master chose, until the Pokémon is caught. */
  async resolveThrows(encounterId: string, order: string[]): Promise<ThrowsResolved> {
    const drops = await loadDrops();
    const user = this.actingUser();
    const encounters = read<StoredEncounter[]>(ENCOUNTERS_KEY, []);
    const encounter = encounters.find((item) => item.id === encounterId);
    if (!encounter || this.roleIn(user.id, encounter.tableId) === null) throw new Error("Rencontre introuvable.");
    if (this.roleIn(user.id, encounter.tableId) !== "mj") throw new Error("Seul un meneur de la table lance les Balls prêtes.");
    if (encounter.state !== "active") throw new Error("Cette rencontre est terminée.");
    if (encounter.awaiting) throw new Error("Dites d'abord ce que fait le Pokémon après la Ball ratée.");
    const requests = encounter.throwRequests ?? [];
    if (requests.length === 0) throw new Error("Aucune Ball n'est prête.");
    const wanted = Array.isArray(order) ? order : [];
    const rank = (id: string, at: number) => (wanted.includes(id) ? wanted.indexOf(id) : 1000 + at);
    const ordered = requests.map((request, at) => ({ request, at })).sort((a, b) => rank(a.request.characterId, a.at) - rank(b.request.characterId, b.at));
    const characters = readCharacters();
    const done: BallThrow[] = [];
    const left: string[] = [];
    let caught: OwnedPokemon | null = null;
    for (const { request } of ordered) {
      if (caught) {
        left.push(request.characterName);
        continue;
      }
      const thrown = this.throwOneBall(user.id, encounter, characters, request, drops);
      if (!thrown) {
        left.push(request.characterName);
        continue;
      }
      done.push(thrown.ball);
      caught = thrown.pokemon;
    }
    encounter.throwRequests = [];
    encounter.turnThrows = done;
    write(ENCOUNTERS_KEY, encounters);
    writeCharacters(characters);
    if (left.length > 0) {
      this.addEvents([{
        tableId: encounter.tableId, authorId: user.id, characterId: null, type: "encounter", secret: false,
        payload: { action: "throws_left", names: left, captured: caught !== null, formId: encounter.formId },
      }]);
    }
    return { throws: done, pokemon: caught ? { ...caught } : null, encounter: this.encounterJson(encounter, true, characters) };
  }

  // ---------------------------------------------------------------------------------------------------------
  // The fights followed by the players: as supabase/migrations/0018_combats_sur_chaque_ecran.sql, with its messages.

  private keepBattles(kept: (battle: StoredBattle) => boolean): void {
    const battles = read<StoredBattle[]>(BATTLES_KEY, []);
    if (!battles.every(kept)) write(BATTLES_KEY, battles.filter(kept));
  }

  /** As `note_battle_foes`: the opponents that entered since are « vus ». The caller saves the characters. */
  private noteBattleFoes(authorId: string, battle: StoredBattle, characters: StoredCharacter[]): void {
    const entered = battle.shown.fighters.filter((one) => one.side === "adversaires" && one.entered).map((one) => one.species);
    for (const species of [...new Set(entered)].sort()) {
      if (!POKEMON_ID.test(species) || battle.seen.includes(species)) continue;
      this.markPokedexSeen(authorId, battle.tableId, species, characters);
      battle.seen.push(species);
    }
  }

  /** As `battle_event`: what the journal of the table says of a fight. */
  private noteBattle(authorId: string, battle: StoredBattle, action: "start" | "end", characters: StoredCharacter[]): void {
    this.addEvents([{
      tableId: battle.tableId, authorId, characterId: null, type: "battle", secret: false,
      payload: {
        action, kind: battle.kind, opponent: battle.title,
        names: battle.characters.flatMap((id) => characters.find((character) => character.id === id)?.sheet.name ?? []),
        ...metForms(encountersOf(battle)),
        ...(action === "end" ? { outcome: battle.shown.outcome } : {}),
      },
    }]);
  }

  async startBattles(tableId: string, battles: BattleDraft[]): Promise<Array<{ id: string; version: number }>> {
    const user = this.actingUser();
    if (this.roleIn(user.id, tableId) !== "mj") throw new Error("Seul un meneur de la table peut lancer un combat.");
    if (battles.length < 1 || battles.length > 12) throw new Error("De 1 à 12 combats se lancent à la fois.");
    const characters = readCharacters();
    const encounters = read<StoredEncounter[]>(ENCOUNTERS_KEY, []);
    const fighting: string[] = [];
    const met: string[] = [];
    for (const battle of battles) {
      checkBattleSave(battle.save);
      if (!["rencontre", "dresseur", "duel"].includes(battle.kind) || battle.title.length > 80) throw new Error("Combat illisible.");
      if (battle.characters.length < 1 || battle.characters.length > 12) throw new Error("De 1 à 12 personnages mènent un combat.");
      if (!battle.characters.every((id) => characters.some((character) => character.id === id && this.tablesOf(character).includes(tableId)))) {
        throw new Error("Ce personnage ne joue pas à cette table.");
      }
      if (battle.characters.some((id) => fighting.includes(id))) throw new Error("Un personnage ne mène qu'un combat à la fois.");
      fighting.push(...battle.characters);
      const faced = encountersOf(battle);
      if (faced.length > 12 || new Set(faced).size < faced.length || faced.some((id) => met.includes(id))) throw new Error("Combat illisible.");
      if (!faced.every((id) => encounters.some((item) => item.id === id && item.tableId === tableId && item.state === "active"))) throw new Error("Cette rencontre est terminée.");
      met.push(...faced);
    }
    this.addRestorePoint(tableId, "battle", {
      kind: battles[0].kind,
      opponent: [...new Set(battles.map((battle) => battle.title).filter(Boolean))].sort().join(", ").slice(0, 200) || null,
      ...metForms(met),
    }, characters);
    // Those these characters still had are over; those they ended, and one over for a day, are forgotten.
    const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
    const before = read<StoredBattle[]>(BATTLES_KEY, []);
    for (const battle of before) {
      if (battle.tableId === tableId && (battle.characters.some((id) => fighting.includes(id)) || encountersOf(battle).some((id) => met.includes(id)))) closeBattle(battle);
    }
    const now = new Date().toISOString();
    const started = battles.map(({ save: { used: _used, ...save }, ...battle }): StoredBattle => ({
      ...battle, ...save, encounterId: encountersOf(battle)[0] ?? null, encounterIds: encountersOf(battle), id: crypto.randomUUID(), tableId, version: 1, seen: [], closed: false,
      createdAt: now, updatedAt: now, endedAt: save.step === "fin" ? now : null, choices: [], lastRev: 0,
    }));
    for (const battle of started) {
      this.noteBattle(user.id, battle, "start", characters);
      this.noteBattleFoes(user.id, battle, characters);
    }
    writeCharacters(characters);
    write(BATTLES_KEY, [
      ...before.filter((battle) => battle.tableId !== tableId || !((battle.endedAt !== null && battle.characters.some((id) => fighting.includes(id)))
        || ((battle.closed || battle.endedAt !== null) && Date.parse(battle.updatedAt) < dayAgo))),
      ...started,
    ]);
    if (started.some((battle) => battle.endedAt !== null)) this.offerClock(tableId, "battle");
    return started.map(({ id, version }) => ({ id, version }));
  }

  /** A fight that a game master of its table still shares, at the version this screen knows. */
  private heldBattle(battles: StoredBattle[], battleId: string, version: number): StoredBattle {
    const user = this.actingUser();
    const battle = battles.find((item) => item.id === battleId);
    if (!battle) throw new RpcError("Ce combat n'existe plus.", BATTLE_OVER);
    if (this.roleIn(user.id, battle.tableId) !== "mj") throw new Error("Seul un meneur de la table peut mener ce combat.");
    if (battle.closed) throw new RpcError("Ce combat est terminé.", BATTLE_OVER);
    if (battle.version !== version) throw new RpcError("Ce combat a continué sur un autre écran.", BATTLE_MOVED_ON);
    return battle;
  }

  async saveBattle(battleId: string, version: number, save: BattleSave): Promise<number> {
    const battles = read<StoredBattle[]>(BATTLES_KEY, []);
    const battle = this.heldBattle(battles, battleId, version);
    const { id: userId } = this.actingUser();
    checkBattleSave(save);
    const { used = {}, ...changed } = save;
    const now = new Date().toISOString();
    const ends = save.step === "fin" && battle.endedAt === null;
    Object.assign(battle, {
      ...changed, version: version + 1, updatedAt: now, endedAt: save.step === "fin" ? battle.endedAt ?? now : null,
      // What was chosen for another step, or is already played, goes; what was chosen since stays.
      choices: battle.choices.filter((one) => one.step === save.step && !(one.rev <= (used[one.character] ?? -1))),
    });
    const characters = readCharacters();
    this.noteBattleFoes(userId, battle, characters);
    writeCharacters(characters);
    if (ends) this.noteBattle(userId, battle, "end", characters);
    write(BATTLES_KEY, battles);
    if (ends) this.offerClock(battle.tableId, "battle");
    return battle.version;
  }

  async closeBattle(battleId: string, version: number): Promise<void> {
    const battles = read<StoredBattle[]>(BATTLES_KEY, []);
    const battle = this.heldBattle(battles, battleId, version);
    closeBattle(battle);
    battle.choices = [];
    write(BATTLES_KEY, battles);
  }

  async loadBattle(battleId: string): Promise<LoadedBattle> {
    const user = this.actingUser();
    const battle = read<StoredBattle[]>(BATTLES_KEY, []).find((item) => item.id === battleId);
    if (!battle) throw new RpcError("Ce combat n'existe plus.", BATTLE_OVER);
    if (this.roleIn(user.id, battle.tableId) !== "mj") throw new Error("Seul un meneur de la table peut mener ce combat.");
    const { id, tableId, kind, title, encounterId, characters, step, version, writer, closed, endedAt, state } = battle;
    return { id, tableId, kind, title, encounterId, encounterIds: encountersOf(battle), characters, step, version, writer, closed, ended: endedAt !== null, state };
  }

  async listBattles(tableId: string, known: Record<string, string>): Promise<SharedBattle[]> {
    const user = this.actingUser();
    const role = this.roleIn(user.id, tableId);
    if (role === null) throw new Error("Vous n'êtes pas dans cette table.");
    const master = role === "mj";
    const characters = readCharacters();
    const encounters = read<StoredEncounter[]>(ENCOUNTERS_KEY, []);
    const since = Date.now() - 5 * 60 * 1000;
    return read<StoredBattle[]>(BATTLES_KEY, [])
      .filter((battle) => battle.tableId === tableId
        && ((!battle.closed && (master || battle.endedAt === null)) || (battle.endedAt !== null && Date.parse(battle.endedAt) > since)))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((battle): SharedBattle => {
        // Their characters who fight; else, the one they play at the table watches.
        const mine = battle.characters.filter((id) => characters.some((character) => character.id === id && character.userId === user.id));
        const reader = characters.find((character) => character.id === (mine[0] ?? this.activeCharacterOf(tableId, user.id, characters)));
        const expertise = reader?.expertise ?? "debutant";
        const seal = `${battle.version}.${master ? "mj" : expertise}`;
        const chosen = battle.choices.filter((one) => one.step === battle.step).sort((a, b) => a.rev - b.rev);
        const knows = (species: string) => reader?.pokedex?.some((mark) => mark.pokemonId === species && (mark.seen || mark.owned)) === true;
        return {
          id: battle.id, tableId, kind: battle.kind, title: battle.title, encounterId: battle.encounterId, encounterIds: encountersOf(battle), characters: battle.characters, mine,
          step: battle.step, version: battle.version, seal, ended: battle.endedAt !== null, createdAt: battle.createdAt,
          chosen: chosen.map((one) => one.character),
          balls: encounters.filter((item) => item.state === "active" && encountersOf(battle).includes(item.id)).flatMap((item) => (item.throwRequests ?? []).map((request) => request.characterId)),
          choices: chosen.filter((one) => master || mine.includes(one.character)).map(({ character, rev, choice }) => ({ character, rev, choice })),
          ...(master ? { writer: battle.writer, closed: battle.closed } : {}),
          ...(known[battle.id] === seal ? {} : {
            shown: seenBattle(battle.shown, { master, mine, expertise, knows }),
            orders: Object.fromEntries(mine.flatMap((id) => (battle.orders[id] ? [[id, battle.orders[id]]] : []))),
          }),
        };
      });
  }

  async chooseInBattle(battleId: string, characterId: string, step: string, choice: PlayerChoice | null): Promise<number | null> {
    const user = this.actingUser();
    const battles = read<StoredBattle[]>(BATTLES_KEY, []);
    const battle = battles.find((item) => item.id === battleId);
    if (!battle) throw new RpcError("Ce combat n'existe plus.", BATTLE_OVER);
    const own = readCharacters().some((character) => character.id === characterId && character.userId === user.id && this.tablesOf(character).includes(battle.tableId));
    if (!own && this.roleIn(user.id, battle.tableId) !== "mj") throw new Error("Seul son joueur, ou un meneur de la table, choisit pour un personnage.");
    if (!battle.characters.includes(characterId)) throw new Error("Ce personnage ne participe pas à ce combat.");
    if (battle.closed || battle.endedAt !== null) throw new RpcError("Ce combat est terminé.", BATTLE_OVER);
    if (battle.step !== step) throw new RpcError("Le combat a continué : choisissez à nouveau.", BATTLE_MOVED_ON);
    battle.choices = battle.choices.filter((one) => one.character !== characterId);
    if (choice === null) {
      write(BATTLES_KEY, battles);
      return null;
    }
    if (typeof choice !== "object" || Array.isArray(choice) || new TextEncoder().encode(JSON.stringify(choice)).length > 2000) throw new Error("Choix illisible.");
    battle.lastRev += 1;
    battle.choices.push({ character: characterId, rev: battle.lastRev, step, choice });
    write(BATTLES_KEY, battles);
    return battle.lastRev;
  }

  /** As `throw_one_ball` (0012, 0021): one Ball thrown; null when it cannot be (no Ball left, character gone…). */
  private throwOneBall(userId: string, encounter: StoredEncounter, characters: StoredCharacter[], request: StoredThrowRequest,
    drops: Record<string, DropTable>): { ball: BallThrow; pokemon: OwnedPokemon | null } | null {
    const character = characters.find((item) => item.id === request.characterId && !item.draft);
    const ballName = request.ball;
    if (!character || encounter.state !== "active" || (encounter.hp ?? 1) <= 0 || encounter.restricted
      || !this.tablesOf(character).includes(encounter.tableId) || !(character.items ?? []).some((line) => line.item === ballName)) {
      return null;
    }
    const name = character.sheet.name ?? "";
    // The Ball leaves the bag, even if it fails.
    bagAdd(character, ballName, -1);
    const maxHp = encounter.maxHp ?? 0;
    const score = captureScore({
      roll: Math.min(100, Math.floor(Math.random() * 100) + 1), ball: ballName as Ball, hp: Math.min(encounter.hp ?? maxHp, maxHp), maxHp,
      level: encounter.level, statuses: encounter.status ? [encounter.status as StatusName] : [], capstickLevel: encounter.capstick ?? 0, bonus: encounter.bonus,
      types: encounter.types, attacked: encounter.attacked, turns: encounter.turns,
    });
    const captured = encounter.wantsToJoin || ballName === "Master Ball" || score >= CAPTURE_THRESHOLD;
    const shakes = captured || score >= 80 ? 3 : score >= 65 ? 2 : 1;
    const at = new Date().toISOString();
    let destination: BallThrow["destination"] = null;
    let caught: OwnedPokemon | null = null;
    if (captured) {
      const place = placeFor(character);
      const { slot } = place;
      destination = place.destination;
      caught = {
        id: crypto.randomUUID(), formId: encounter.formId, nickname: "", sex: encounter.sex, level: encounter.level,
        // It keeps its HP and its lasting status; the Soin Ball heals it.
        hp: ballName === "Soin Ball" || encounter.hp === null || (encounter.maxHp !== null && encounter.hp >= encounter.maxHp) ? null : encounter.hp,
        status: ballName !== "Soin Ball" && (MAJOR_STATUSES as readonly string[]).includes(encounter.status ?? "") ? encounter.status : null,
        shiny: encounter.shiny, moves: cleanMoves(request.moves, 4), heldItem: null, slot, starter: false, region: "",
        sealed: destination === "closed-ball", createdAt: at,
      };
      character.pokemon.push(caught);
    }
    const thrown: BallThrow = {
      n: encounter.throws + 1, ball: ballName, outcome: captured ? "captured" : "failed", shakes,
      characterId: character.id, characterName: name, destination, at,
    };
    Object.assign(encounter, {
      throws: encounter.throws + 1, lastThrow: thrown, awaiting: !captured, rerollRequest: null,
      ...(caught ? { state: "captured", capturedBy: character.id, pokemonId: caught.id, endedAt: at } : {}),
    });
    character.updatedAt = at;
    this.logCharacterEvent(userId, character, encounter.tableId, "capture", {
      ball: ballName, outcome: thrown.outcome, shakes, destination, formId: encounter.formId, level: encounter.level, shiny: encounter.shiny,
    });
    if (captured) {
      // Before the restore point of this throw: a return to it does not bring the Pokémon back.
      this.noteVisibleGone(encounter);
      this.pokedexRewards(userId, character, encounter.tableId);
      // Out of a fight, its object goes at once to the character who met it, else to the one who caught it; in a fight, the end of
      // this fight tells who gets it (giveDrop).
      if (!this.foughtAt(encounter.tableId).includes(encounter.id)) {
        const meeter = characters.find((one) => one.id === encounter.metBy && !one.draft && this.tablesOf(one).includes(encounter.tableId));
        this.leaveDrop(userId, encounter, meeter ?? character, drops);
      }
    }
    // A restore point follows each throw.
    this.addRestorePoint(encounter.tableId, "capture", { characterName: name, formId: encounter.formId, outcome: thrown.outcome }, characters);
    return { ball: thrown, pokemon: caught };
  }

  // ---------------------------------------------------------------------------------------------------------
  // The shops and the PtdR: as supabase/migrations/0021_boutique.sql and 0022_magasin_et_objets_fabriques.sql, with their messages.

  /** As `master_online`: the game master who acts, or one whose page read the journal of the tables less than an hour ago. */
  private masterOnline(tableId: string, userId: string): boolean {
    const presence = read<Record<string, string>>(PRESENCE_KEY, {});
    return read<TableMembership[]>(MEMBERSHIPS_KEY, [])
      .some((item) => item.tableId === tableId && item.role === "mj" && (item.userId === userId || since(presence[item.userId]) < HOUR));
  }

  /** What leaves the browser with a table or a character. */
  private keepShopping(kept: (one: { tableId: string; characterId: string }) => boolean): void {
    write(SHOP_VISITS_KEY, read<StoredVisit[]>(SHOP_VISITS_KEY, []).filter(kept));
    write(SHOP_OPERATIONS_KEY, read<StoredOperation[]>(SHOP_OPERATIONS_KEY, []).filter(kept));
  }

  private closeShops(tableId: string): void {
    write(SHOP_VISITS_KEY, read<StoredVisit[]>(SHOP_VISITS_KEY, []).map((visit) => (visit.tableId === tableId ? { ...visit, closed: true } : visit)));
  }

  /** As `in_shop`: the window of the shop is still open. */
  private inShop(visit: StoredVisit | undefined, userId: string): boolean {
    return visit?.userId === userId && !visit.closed;
  }

  private goingOn(tableId: string): StoredBattle[] {
    return read<StoredBattle[]>(BATTLES_KEY, []).filter((battle) => battle.tableId === tableId && !battle.closed && battle.endedAt === null);
  }

  /** As `in_fight`: the characters in a fight of the table that goes on; then the encounters these fights bring together. */
  private fightersOf(tableId: string): string[] {
    return [...new Set(this.goingOn(tableId).flatMap((battle) => battle.characters))];
  }

  private foughtAt(tableId: string): string[] {
    return this.goingOn(tableId).flatMap(encountersOf);
  }

  /** As `check_shopper`: the character, for its player or a game master of the table. */
  private shopperOf(userId: string, tableId: string, characterId: string, characters: StoredCharacter[]): StoredCharacter {
    const role = this.roleIn(userId, tableId);
    if (role === null) throw new Error("Vous n'êtes pas dans cette table.");
    const character = characters.find((one) => one.id === characterId && !one.draft && this.tablesOf(one).includes(tableId));
    if (!character) throw new Error("Ce personnage ne joue pas à cette table.");
    if (role !== "mj" && character.userId !== userId) throw new Error("Seul son joueur, ou un meneur de la table, achète et vend pour un personnage.");
    this.checkRest(userId, tableId, character);
    return character;
  }

  /** As `shop_operation_json`. */
  private toOperation({ visitId, bought: _bought, ...operation }: StoredOperation, userId: string, characters: StoredCharacter[]): ShopOperation {
    const visit = read<StoredVisit[]>(SHOP_VISITS_KEY, []).find((one) => one.id === visitId);
    return {
      ...operation,
      characterName: characters.find((one) => one.id === operation.characterId)?.sheet.name ?? "",
      cancellable: operation.cancelledAt === null
        && (this.mastersCharacter(userId, operation.tableId, operation.characterId, characters) || this.inShop(visit, userId)),
    };
  }

  /** As `shop_visit_json`. */
  private async toVisit(visit: StoredVisit, userId: string): Promise<ShopVisit> {
    const prices = await loadResalePrices();
    const characters = readCharacters();
    const character = characters.find((one) => one.id === visit.characterId);
    if (!character) throw new Error("Visite introuvable.");
    const { id, tableId, characterId, zone, shop } = visit;
    return {
      id, tableId, characterId, characterName: character.sheet.name, zone, shop, open: this.inShop(visit, userId), ptdr: character.ptdr,
      fighting: this.fightersOf(tableId).includes(characterId), masterOnline: this.masterOnline(tableId, userId),
      bag: withPockets(character).map((line) => {
        const resale = prices.get(line.item.toLowerCase());
        const unique = isUnique(character, line.item);
        return {
          ...line, unique, price: unique || !resale ? null : resaleIn(shop, resale), bonus: resale?.bonusAt === shop,
          ...(line.crafted ? { craftedValues: (character.items ?? []).find((one) => one.item === line.item)?.craftedValues } : {}),
        };
      }),
      operations: read<StoredOperation[]>(SHOP_OPERATIONS_KEY, []).filter((one) => one.visitId === id).reverse().map((one) => this.toOperation(one, userId, characters)),
    };
  }

  async enterShop(tableId: string, characterId: string, zone: string, shop: string): Promise<ShopVisit & { goods: ShopGood[] }> {
    const user = this.actingUser();
    const goods = (await loadShops())[zone]?.shops.find((one) => one.name === shop)?.entries;
    this.shopperOf(user.id, tableId, characterId, readCharacters());
    const table = read<Table[]>(TABLES_KEY, []).find((one) => one.id === tableId);
    if (!table || toTable(table).zone !== zone) throw new Error("La table n'est plus dans cette zone.");
    if (!goods) throw new Error("Magasin inconnu.");
    if (this.fightersOf(tableId).includes(characterId)) throw new Error("Ce personnage est en combat : il ira au magasin après.");
    // The visit begins as the window opens: the one before, whose page went without closing it, is over.
    const visits = read<StoredVisit[]>(SHOP_VISITS_KEY, [])
      .map((one) => (one.characterId === characterId && one.userId === user.id ? { ...one, closed: true } : one));
    const visit: StoredVisit = { id: crypto.randomUUID(), tableId, characterId, userId: user.id, zone, shop, closed: false };
    // The browser keeps the last 50.
    write(SHOP_VISITS_KEY, [...visits, visit].slice(-50));
    return {
      ...await this.toVisit(visit, user.id),
      goods: goods.map(({ item, price, pokemonId, level, shiny }) => ({ item, price, pokemonId: pokemonId ?? null, level: level ?? null, shiny: shiny === true })),
    };
  }

  async readShop(visitId: string): Promise<ShopVisit> {
    const user = this.actingUser();
    const visit = read<StoredVisit[]>(SHOP_VISITS_KEY, []).find((one) => one.id === visitId && one.userId === user.id);
    if (!visit) throw new Error("Visite introuvable.");
    return this.toVisit(visit, user.id);
  }

  async leaveShop(visitId: string): Promise<void> {
    const user = this.actingUser();
    write(SHOP_VISITS_KEY, read<StoredVisit[]>(SHOP_VISITS_KEY, [])
      .map((visit) => (visit.id === visitId && visit.userId === user.id ? { ...visit, closed: true } : visit)));
  }

  async tradeInShop(visitId: string, kind: TradeKind, lines: TradeLine[], total: number): Promise<ShopVisit> {
    const user = this.actingUser();
    const [shops, prices] = await Promise.all([loadShops(), loadResalePrices()]);
    const visit = read<StoredVisit[]>(SHOP_VISITS_KEY, []).find((one) => one.id === visitId);
    if (!visit || !this.inShop(visit, user.id)) throw new Error("Le personnage n'est plus dans ce magasin.");
    const { tableId, zone, shop } = visit;
    const characters = readCharacters();
    const character = this.shopperOf(user.id, tableId, visit.characterId, characters);
    if (this.fightersOf(tableId).includes(character.id)) throw new Error("Ce personnage est en combat : les achats et les ventes attendent la fin du combat.");
    if (!this.masterOnline(tableId, user.id)) throw new Error("Aucun meneur de la table n'est connecté : les achats et les ventes attendent son retour.");
    if (!["purchase", "sale"].includes(kind) || !Array.isArray(lines)) throw new Error("Panier illisible.");
    if (lines.length < 1 || lines.length > 500) throw new Error("Un panier compte de 1 à 500 objets différents.");
    const goods = shops[zone]?.shops.find((one) => one.name === shop)?.entries ?? [];
    const pokemon: PokemonBought[] = [];
    const counted = lines.map((line): StoredOperation["lines"][number] => {
      const item = itemName(line.item);
      const { quantity } = line;
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > MOST_IN_BASKET) throw new Error(`La quantité de « ${item} » est un nombre entier de 1 à 1 000 000.`);
      if (kind === "purchase") {
        const good = goods.find((one) => one.item === item);
        if (!good) throw new Error(`Ce magasin ne vend pas « ${item} ».`);
        const { price, pokemonId: formId, level = 1, shiny = false } = good;
        if (price === null) throw new Error(`« ${item} » n'a pas de prix : il ne s'achète pas encore.`);
        if (!formId) return { item, quantity, price };
        if (quantity > MOST_POKEMON) throw new Error("Un achat compte au plus 1 000 fois le même Pokémon.");
        const moves = cleanMoves(line.moves ?? [], 4);
        for (let one = 0; one < quantity; one += 1) pokemon.push({ formId, level, shiny, moves });
        return { item, quantity, price, level };
      }
      const resale = prices.get(item.toLowerCase());
      const crafted = line.crafted === true;
      const price = !resale || isUnique(character, item) ? null : crafted ? resale.craftedPrice && (line.price ?? null) : resaleIn(shop, resale);
      if (price === null) throw new Error(`« ${item} » ne se revend pas.`);
      return { item, quantity, price, ...(crafted ? { crafted } : {}) };
    });
    if (counted.reduce((sum, line) => sum + line.price * line.quantity, 0) !== total) throw new Error("Les prix ont changé : rouvrez le magasin.");
    if (kind === "purchase" && character.ptdr - total < LEAST_AFTER_PURCHASE) throw new Error("Un achat ne fait pas descendre le solde sous −5 000 PtdR.");
    // As the base, where a refused basket leaves nothing behind it: tried first on a copy.
    const after = structuredClone(character);
    moveGoods(after, counted, kind === "purchase" ? 1 : -1);
    const bought = pokemon.length > 0 ? this.givePokemon(after, pokemon) : undefined;
    const operation: StoredOperation = {
      id: read<StoredOperation[]>(SHOP_OPERATIONS_KEY, []).reduce((most, one) => Math.max(most, one.id), 0) + 1,
      tableId, characterId: character.id, visitId, zone, shop, kind, lines: counted, total, createdAt: "", cancelledAt: null, cancelReason: null, ...(bought && { bought }),
    };
    this.noteTrade(user.id, after, operation, kind);
    this.addRestorePoint(tableId, kind, { characterName: character.sheet.name, zone, shop, lines: withoutPrices(counted), total }, characters);
    operation.createdAt = stamp();
    const operations = [...read<StoredOperation[]>(SHOP_OPERATIONS_KEY, []), operation];
    // The browser keeps the last 100 of each table.
    const ofTable = operations.filter((one) => one.tableId === tableId).slice(-100);
    write(SHOP_OPERATIONS_KEY, operations.filter((one) => one.tableId !== tableId || ofTable.includes(one)));
    const saved = characters.map((one) => (one === character ? after : one));
    writeCharacters(saved);
    this.logTrade(user.id, after, operation, kind);
    if (bought) {
      this.pokedexRewards(user.id, after, tableId);
      writeCharacters(saved);
    }
    return this.toVisit(visit, user.id);
  }

  /** As `give_pokemon` (0023), for each: its sex drawn, the moves the site says; what the operation keeps to be cancelled. */
  private givePokemon(character: StoredCharacter, pokemon: readonly PokemonBought[]): NonNullable<StoredOperation["bought"]> {
    const marked = (formId: string, mark: "owned" | "shiny") => (character.pokedex ?? []).some((one) => one.pokemonId === formId && one[mark]);
    const forms = (list: readonly PokemonBought[]) => [...new Set(list.map((one) => one.formId))];
    const owned = forms(pokemon).filter((formId) => !marked(formId, "owned"));
    const shiny = forms(pokemon.filter((one) => one.shiny)).filter((formId) => !marked(formId, "shiny"));
    const ids = pokemon.map((one) => {
      const { slot, destination } = placeFor(character);
      const id = crypto.randomUUID();
      character.pokemon.push({
        id, ...one, nickname: "", sex: Math.random() < 0.5 ? "m" : "f", hp: null, status: null, heldItem: null, slot, starter: false,
        region: "", sealed: destination === "closed-ball", createdAt: new Date().toISOString(),
      });
      return id;
    });
    return { pokemon: ids, owned, shiny };
  }

  /** As `note_trade`: the PtdR a purchase, a sale or its cancellation changes. The caller saves the character. */
  private noteTrade(userId: string, character: StoredCharacter, { zone, shop, lines, total, tableId }: StoredOperation, reason: PtdrReason): void {
    const amount = reason === "sale" || reason === "purchase_cancelled" ? total : -total;
    if (Math.abs(character.ptdr + amount) > MOST_PTDR) throw new Error("Un solde reste entre -1 000 000 000 et 1 000 000 000 PtdR.");
    movePtdr(character, amount, reason, userId, tableId, { zone, shop, lines: withoutPrices(lines) });
    character.updatedAt = new Date().toISOString();
  }

  private logTrade(userId: string, character: StoredCharacter, { zone, shop, lines, total, tableId }: StoredOperation, action: PtdrReason): void {
    this.logCharacterEvent(userId, character, tableId, "shop", { action, zone, shop, lines: withoutPrices(lines), total });
  }

  async cancelShopOperation(operationId: number): Promise<ShopOperation> {
    const user = this.actingUser();
    const operations = read<StoredOperation[]>(SHOP_OPERATIONS_KEY, []);
    const operation = operations.find((one) => one.id === operationId && this.roleIn(user.id, one.tableId) !== null);
    if (!operation) throw new Error("Achat ou vente introuvable.");
    if (operation.cancelledAt !== null) throw new Error("C'est déjà annulé.");
    const characters = readCharacters();
    const character = characters.find((one) => one.id === operation.characterId);
    if (!character || !this.toOperation(operation, user.id, characters).cancellable) {
      throw new Error("Une fois sorti du magasin, seul un meneur de la table annule un achat ou une vente.");
    }
    if (operation.kind === "purchase") {
      // Those made at the workshop are not the ones bought.
      const held = (item: string) => character.items?.find((line) => line.item === item);
      const missing = operation.lines.find(({ item, quantity, level }) => !level && (held(item)?.quantity ?? 0) - (held(item)?.crafted ?? 0) < quantity)?.item;
      if (missing !== undefined && held(missing)?.crafted) {
        throw new Error(`Sans compter ceux qui ont été fabriqués, « ${missing} » n'est plus dans le sac en nombre suffisant : cet achat ne s'annule plus.`);
      }
      if (missing !== undefined) throw new Error(`« ${missing} » n'est plus dans le sac en nombre suffisant : cet achat ne s'annule plus.`);
    }
    if (operation.bought) {
      const { bought } = operation;
      const pokemon = character.pokemon.filter((one) => bought.pokemon.includes(one.id));
      if (pokemon.length < bought.pokemon.length) throw new Error("Un Pokémon acheté n'est plus avec ce personnage : cet achat ne s'annule plus.");
      if (this.fightersOf(operation.tableId).includes(character.id)) throw new Error("Ce personnage est en combat : l'achat de ce Pokémon s'annule après.");
      for (const { heldItem } of pokemon) if (itemName(heldItem)) bagAdd(character, itemName(heldItem), 1);
      character.pokemon = character.pokemon.filter((one) => !pokemon.includes(one));
      for (const mark of character.pokedex ?? []) {
        const left = character.pokemon.filter((one) => one.formId === mark.pokemonId);
        if (bought.owned.includes(mark.pokemonId) && left.length === 0) mark.owned = false;
        if (bought.shiny.includes(mark.pokemonId) && !left.some((one) => one.shiny)) mark.shiny = false;
      }
      tidyPokedex(character);
    }
    moveGoods(character, operation.lines, operation.kind === "purchase" ? -1 : 1);
    const reason = `${operation.kind}_cancelled` as const;
    this.noteTrade(user.id, character, operation, reason);
    Object.assign(operation, { cancelledAt: stamp(), cancelReason: "cancel" });
    write(SHOP_OPERATIONS_KEY, operations);
    writeCharacters(characters);
    this.logTrade(user.id, character, operation, reason);
    return this.toOperation(operation, user.id, characters);
  }

  async tableShopping(tableId: string): Promise<TableShopping> {
    const user = this.actingUser();
    const role = this.roleIn(user.id, tableId);
    if (role === null) throw new Error("Vous n'êtes pas dans cette table.");
    const characters = readCharacters();
    return {
      masterOnline: this.masterOnline(tableId, user.id),
      operations: read<StoredOperation[]>(SHOP_OPERATIONS_KEY, [])
        .filter((one) => one.tableId === tableId && (role === "mj" || characters.some((character) => character.id === one.characterId && character.userId === user.id)))
        .slice(-100).reverse().map((one) => this.toOperation(one, user.id, characters)),
      fighting: this.fightersOf(tableId),
    };
  }

  async listPtdr(characterId: string, before: number | null): Promise<PtdrLine[]> {
    const user = this.actingUser();
    const character = readCharacters().find((one) => one.id === characterId);
    if (!character || (character.userId !== user.id && !this.mastersAnyTableOf(user.id, character))) {
      throw new Error("Seul son joueur, ou un meneur d'une de ses tables, lit le journal des PtdR d'un personnage.");
    }
    const tables = read<Table[]>(TABLES_KEY, []);
    const users = read<LocalUser[]>(USERS_KEY, []);
    let balance = 0;
    return readLedger().filter((line) => line.characterId === characterId)
      .map(({ characterId: _character, tableId, authorId, ...line }) => ({
        ...line, balance: (balance += line.amount),
        tableName: tables.find((table) => table.id === tableId)?.name ?? null, authorName: users.find((one) => one.id === authorId)?.displayName ?? null,
      }))
      .filter((line) => before === null || line.id < before).slice(-50).reverse();
  }

  async changePtdr(tableId: string, characterId: string, amount: number, reason: "master" | "battle", note: string): Promise<Character> {
    const user = this.actingUser();
    const characters = readCharacters();
    if (!this.mastersCharacter(user.id, tableId, characterId, characters)) throw new Error("Seul un meneur d'une table où joue ce personnage change ses PtdR.");
    if (!Number.isInteger(amount) || amount === 0) throw new Error("Le montant est un nombre entier différent de 0.");
    const character = characters.find((one) => one.id === characterId) as StoredCharacter;
    if (Math.abs(character.ptdr + amount) > MOST_PTDR) throw new Error("Un solde reste entre -1 000 000 000 et 1 000 000 000 PtdR.");
    const text = note.trim().slice(0, 80);
    movePtdr(character, amount, reason, user.id, tableId, text ? { note: text } : {});
    character.updatedAt = new Date().toISOString();
    writeCharacters(characters);
    return this.toCharacter(character, characters);
  }

  // ---------------------------------------------------------------------------------------------------------
  // The scene notes of a table: as supabase/migrations/0027_notes_de_scene.sql, with its messages.

  /** As `scene_notes_master`: a game master of the table, and nobody else. */
  private notesMaster(tableId: string): void {
    this.actingUser();
    this.requireMaster(tableId, NOTES_FOR_MASTERS);
  }

  /** As `scene_notes_json`. */
  private notesOf(tableId: string, notes = read<StoredSceneNote[]>(SCENE_NOTES_KEY, [])): SceneNote[] {
    return sortSceneNotes(notes.filter((note) => note.tableId === tableId).map(({ tableId: _table, ...note }) => note));
  }

  /** As `number_scene_notes`: the ranks of each scenario and each zone follow one another from 1. Writes the notes, and gives those of the table. */
  private writeNotes(tableId: string, notes: StoredSceneNote[]): SceneNote[] {
    const ranks = new Map<string, number>();
    // They are kept in the order they came in, which a sort leaves to those of the same rank.
    for (const note of notes.filter((one) => one.tableId === tableId).sort((a, b) => a.position - b.position)) {
      const rank = (ranks.get(notePlace(note)) ?? 0) + 1;
      ranks.set(notePlace(note), rank);
      note.position = rank;
    }
    write(SCENE_NOTES_KEY, notes);
    return this.notesOf(tableId, notes);
  }

  /** As `on delete cascade`: the notes of a table go with it. */
  private forgetLostNotes(): void {
    const tables = new Set(read<Table[]>(TABLES_KEY, []).map((table) => table.id));
    const notes = read<StoredSceneNote[]>(SCENE_NOTES_KEY, []);
    if (notes.some((note) => !tables.has(note.tableId))) write(SCENE_NOTES_KEY, notes.filter((note) => tables.has(note.tableId)));
  }

  async listSceneNotes(tableId: string): Promise<SceneNote[]> {
    this.notesMaster(tableId);
    return this.notesOf(tableId);
  }

  async saveSceneNote(tableId: string, id: string | null, draft: SceneNoteDraft, version: number | null): Promise<SceneNote[]> {
    this.notesMaster(tableId);
    const clean = cleanSceneNote(draft);
    const notes = read<StoredSceneNote[]>(SCENE_NOTES_KEY, []);
    if (id === null) {
      if (notes.filter((note) => note.tableId === tableId).length >= NOTES_MAX) throw new Error(TOO_MANY_NOTES);
      notes.push({ id: crypto.randomUUID(), tableId, ...clean, position: LAST_NOTE, version: 1 });
      return this.writeNotes(tableId, notes);
    }
    const note = notes.find((one) => one.id === id && one.tableId === tableId);
    if (!note) throw new Error(NOTE_GONE);
    if (version !== null && note.version !== version) throw new RpcError(NOTE_CHANGED, NOTE_MOVED_ON);
    const here = note.scenario === clean.scenario && note.zone === clean.zone;
    // Nothing is written when nothing changes.
    if (here && note.title === clean.title && note.spoken === clean.spoken && note.secret === clean.secret) return this.notesOf(tableId, notes);
    Object.assign(note, clean, { version: note.version + 1, position: here ? note.position : LAST_NOTE });
    return this.writeNotes(tableId, notes);
  }

  async tellSceneNote(tableId: string, id: string, version: number): Promise<SceneNote[]> {
    this.notesMaster(tableId);
    const note = this.notesOf(tableId).find((one) => one.id === id);
    if (!note) throw new Error(NOTE_GONE);
    if (note.version !== version) throw new RpcError(NOTE_CHANGED, NOTE_MOVED_ON);
    if (!note.spoken) throw new Error(NOTHING_TO_TELL);
    this.addEvents([{ tableId, authorId: this.actingUser().id, characterId: null, type: "scene", secret: false, payload: { spoken: note.spoken } }]);
    return this.notesOf(tableId);
  }

  async deleteSceneNote(tableId: string, id: string): Promise<SceneNote[]> {
    this.notesMaster(tableId);
    return this.writeNotes(tableId, read<StoredSceneNote[]>(SCENE_NOTES_KEY, []).filter((note) => !(note.id === id && note.tableId === tableId)));
  }

  async orderSceneNotes(tableId: string, order: readonly string[]): Promise<SceneNote[]> {
    this.notesMaster(tableId);
    const notes = read<StoredSceneNote[]>(SCENE_NOTES_KEY, []);
    const first = notes.find((note) => note.id === order[0] && note.tableId === tableId);
    const there = first ? notes.filter((note) => note.tableId === tableId && notePlace(note) === notePlace(first)) : [];
    if (!first || there.length !== order.length || new Set(order).size !== order.length || !there.every((note) => order.includes(note.id))) {
      throw new Error(NOTES_CHANGED);
    }
    for (const note of there) note.position = order.indexOf(note.id) + 1;
    return this.writeNotes(tableId, notes);
  }

  async importSceneNotes(tableId: string, drafts: readonly SceneNoteDraft[], replace: boolean): Promise<SceneNote[]> {
    this.notesMaster(tableId);
    const clean = cleanSceneNotes(drafts);
    const places = new Set(clean.map(notePlace));
    const notes = read<StoredSceneNote[]>(SCENE_NOTES_KEY, []).filter((note) => !(replace && note.tableId === tableId && places.has(notePlace(note))));
    if (notes.filter((note) => note.tableId === tableId).length + clean.length > NOTES_MAX) throw new Error(TOO_MANY_NOTES);
    clean.forEach((note, index) => notes.push({ id: crypto.randomUUID(), tableId, ...note, position: LAST_NOTE + index + 1, version: 1 }));
    return this.writeNotes(tableId, notes);
  }

  async setTeamLevelUp(tableId: string, userId: string, allowed: boolean): Promise<void> {
    this.requireMaster(tableId, "Seul un meneur de la table permet ou non la montée de niveau de toute l'équipe.");
    const memberships = read<TableMembership[]>(MEMBERSHIPS_KEY, []);
    const membership = memberships.find((item) => item.tableId === tableId && item.userId === userId);
    if (!membership) throw new Error("Ce joueur n'est pas membre de la table.");
    if (allowed) delete membership.teamLevelUp;
    else membership.teamLevelUp = false;
    write(MEMBERSHIPS_KEY, memberships);
  }

  async setTableDiscovery(tableId: string, key: string, on: boolean): Promise<Table> {
    this.requireMaster(tableId, "Seul un meneur de la table coche ses découvertes.");
    if (!DISCOVERIES.includes(key)) throw new Error("Découverte inconnue.");
    const tables = read<Table[]>(TABLES_KEY, []);
    const table = tables.find((item) => item.id === tableId);
    if (!table) throw new Error("Table introuvable.");
    const others = (table.discoveries ?? []).filter((item) => item !== key);
    table.discoveries = (on ? [...others, key] : others).sort();
    table.updatedAt = new Date().toISOString();
    write(TABLES_KEY, tables);
    return toTable(table);
  }

  async setIllustrationKeywords(ref: string, keywords: string[]): Promise<string[]> {
    const user = this.actingUser();
    if (!this.mastersAny(user.id)) throw new Error("Seul un meneur donne des mots-clés aux illustrations.");
    if (!/^drive:[A-Za-z0-9_-]{10,80}$/.test(ref) && !/^fichier:[0-9a-f-]{36}$/i.test(ref)) throw new Error("Illustration inconnue.");
    const words = [...new Set(keywords.map((word) => word.replace(/[\u0000-\u001f]/g, " ").trim().toLocaleLowerCase("fr")).filter(Boolean))].sort();
    if (words.some((word) => word.length > 30)) throw new Error("Un mot-clé a 30 caractères au plus.");
    if (words.length > 20) throw new Error("Une illustration a 20 mots-clés au plus.");
    const all = read<Record<string, string[]>>(ILLUSTRATION_KEYWORDS_KEY, {});
    if (words.length) all[ref] = words;
    else delete all[ref];
    write(ILLUSTRATION_KEYWORDS_KEY, all);
    return words;
  }

  async healTeam(tableId: string, characterId: string): Promise<Character> {
    const user = this.actingUser();
    const characters = readCharacters();
    if (!this.mastersCharacter(user.id, tableId, characterId, characters)) throw new Error("Seul un meneur d'une table où joue le personnage soigne son équipe.");
    const character = this.findCharacter(characterId, characters);
    character.pokemon.filter((pokemon) => pokemon.slot !== null).forEach((pokemon) => { pokemon.hp = null; pokemon.status = null; });
    character.updatedAt = new Date().toISOString();
    writeCharacters(characters);
    this.logCharacterEvent(user.id, character, tableId, "heal", {});
    return this.toCharacter(character, characters);
  }

  async healTable(tableId: string): Promise<number> {
    const user = this.actingUser();
    if (this.roleIn(user.id, tableId) !== "mj") throw new Error("Seul un meneur de la table la soigne.");
    const characters = readCharacters();
    const healed = characters.filter((character) => !character.draft && this.tablesOf(character).includes(tableId));
    for (const character of healed) {
      character.pokemon.filter((pokemon) => pokemon.slot !== null).forEach((pokemon) => { pokemon.hp = null; pokemon.status = null; });
      character.updatedAt = new Date().toISOString();
    }
    writeCharacters(characters);
    this.addEvents([{ tableId, authorId: user.id, characterId: null, type: "heal_table", secret: false, payload: { count: healed.length } }]);
    return healed.length;
  }

  async setPokemonHp(tableId: string, pokemonId: string, hp: number | null, label: string): Promise<OwnedPokemon> {
    const user = this.actingUser();
    const characters = readCharacters();
    const character = characters.find((item) => item.pokemon.some((pokemon) => pokemon.id === pokemonId));
    const pokemon = character?.pokemon.find((item) => item.id === pokemonId);
    if (!character || !pokemon) throw new Error("Pokémon introuvable.");
    if (!this.mastersCharacter(user.id, tableId, character.id, characters)) {
      throw new Error("Seul un meneur d'une table où joue le personnage change les PV de ses Pokémon.");
    }
    if (hp !== null && (!Number.isInteger(hp) || hp < 0 || hp > 100_000)) throw new Error("Les PV doivent être un nombre entier positif.");
    const before = pokemon.hp;
    pokemon.hp = hp;
    character.updatedAt = new Date().toISOString();
    writeCharacters(characters);
    this.logCharacterEvent(user.id, character, tableId, "hp", { label: eventLabel(label) || pokemon.nickname || pokemon.formId, from: before, to: hp });
    return pokemon;
  }

  /** As can_see_illustration_file: its author, everyone once shared, else the tables of a character of its author wearing it. */
  private seesIllustration(userId: string, file: StoredIllustration): boolean {
    if (file.ownerId === userId || file.shared) return true;
    const memberOf = new Set(read<TableMembership[]>(MEMBERSHIPS_KEY, []).filter((item) => item.userId === userId).map((item) => item.tableId));
    return readCharacters().some((character) => character.userId === file.ownerId && character.sheet.illustration === `fichier:${file.id}`
      && character.tables.some((table) => memberOf.has(table.tableId)));
  }

  private mastersAny(userId: string): boolean {
    return read<TableMembership[]>(MEMBERSHIPS_KEY, []).some((item) => item.userId === userId && item.role === "mj");
  }

  async listIllustrations(): Promise<IllustrationList> {
    const user = this.actingUser();
    const hidden = read<string[]>(HIDDEN_ILLUSTRATIONS_KEY, []);
    const reports: Record<string, number> = {};
    if (this.mastersAny(user.id)) {
      read<Array<{ ref: string; userId: string }>>(ILLUSTRATION_REPORTS_KEY, []).forEach(({ ref }) => { reports[ref] = (reports[ref] ?? 0) + 1; });
    }
    return {
      shared: read<StoredIllustration[]>(ILLUSTRATION_FILES_KEY, [])
        .filter((file) => file.shared && !hidden.includes(`fichier:${file.id}`))
        .sort((a, b) => (a.sharedAt ?? "").localeCompare(b.sharedAt ?? ""))
        .map((file) => ({ ref: `fichier:${file.id}`, mine: file.ownerId === user.id })),
      hidden: [...hidden].sort(),
      reports,
      keywords: read<Record<string, string[]>>(ILLUSTRATION_KEYWORDS_KEY, {}),
    };
  }

  async uploadIllustration(data: string): Promise<string> {
    const user = this.actingUser();
    let bytes: string;
    try {
      bytes = atob(data);
    } catch {
      throw new Error("Image illisible.");
    }
    if (bytes.length > 307_200) throw new Error("Image trop lourde (300 Ko au plus).");
    const webp = bytes.length >= 12 && bytes.startsWith("RIFF") && bytes.slice(8, 12) === "WEBP";
    const jpeg = bytes.length >= 12 && bytes.startsWith("\xff\xd8\xff");
    if (!webp && !jpeg) throw new Error("L'image doit être au format WebP ou JPEG.");
    const files = read<StoredIllustration[]>(ILLUSTRATION_FILES_KEY, []);
    if (files.filter((file) => file.ownerId === user.id).length >= 100) throw new Error("Vous avez déjà envoyé 100 images.");
    const id = crypto.randomUUID();
    write(ILLUSTRATION_FILES_KEY, [...files, { id, ownerId: user.id, data, shared: false, sharedAt: null }]);
    return `fichier:${id}`;
  }

  async loadIllustration(id: string): Promise<IllustrationFile> {
    const user = this.actingUser();
    const file = read<StoredIllustration[]>(ILLUSTRATION_FILES_KEY, []).find((item) => item.id === id);
    if (!file || !this.seesIllustration(user.id, file)) throw new Error("Image introuvable.");
    const hidden = read<string[]>(HIDDEN_ILLUSTRATIONS_KEY, []).includes(`fichier:${id}`);
    return {
      data: !hidden || file.ownerId === user.id || this.mastersAny(user.id) ? file.data : null,
      mine: file.ownerId === user.id,
      shared: file.shared,
      hidden,
    };
  }

  async shareIllustration(id: string): Promise<void> {
    const user = this.actingUser();
    const files = read<StoredIllustration[]>(ILLUSTRATION_FILES_KEY, []);
    const file = files.find((item) => item.id === id && item.ownerId === user.id);
    if (!file) throw new Error("Seul l'auteur d'une image la propose à tous.");
    file.shared = true;
    file.sharedAt ??= new Date().toISOString();
    write(ILLUSTRATION_FILES_KEY, files);
  }

  async reportIllustration(ref: string): Promise<void> {
    const user = this.actingUser();
    if (!ILLUSTRATION_REF.test(ref)) throw new Error("Illustration inconnue.");
    if (ref.startsWith("fichier:")) {
      const file = read<StoredIllustration[]>(ILLUSTRATION_FILES_KEY, []).find((item) => `fichier:${item.id}` === ref);
      if (!file || !this.seesIllustration(user.id, file)) throw new Error("Image introuvable.");
    }
    const reports = read<Array<{ ref: string; userId: string }>>(ILLUSTRATION_REPORTS_KEY, []);
    if (!reports.some((item) => item.ref === ref && item.userId === user.id)) write(ILLUSTRATION_REPORTS_KEY, [...reports, { ref, userId: user.id }]);
  }

  async hideIllustration(ref: string, hidden: boolean): Promise<void> {
    const user = this.actingUser();
    if (!this.mastersAny(user.id)) throw new Error("Seul un meneur masque une illustration.");
    if (!ILLUSTRATION_REF.test(ref)) throw new Error("Illustration inconnue.");
    const all = read<string[]>(HIDDEN_ILLUSTRATIONS_KEY, []).filter((item) => item !== ref);
    write(HIDDEN_ILLUSTRATIONS_KEY, hidden ? [...all, ref] : all);
    if (!hidden) write(ILLUSTRATION_REPORTS_KEY, read<Array<{ ref: string }>>(ILLUSTRATION_REPORTS_KEY, []).filter((item) => item.ref !== ref));
  }

  async addTrainerTitle(name: string): Promise<string> {
    const user = this.actingUser();
    if (!read<TableMembership[]>(MEMBERSHIPS_KEY, []).some((item) => item.userId === user.id && item.role === "mj")) {
      throw new Error("Seul un meneur ajoute un titre.");
    }
    const clean = name.replace(/\s+/g, " ").trim();
    if (clean.length < 1 || clean.length > 60) throw new Error("Un titre fait de 1 à 60 caractères.");
    const all = await this.listTrainerTitles();
    const found = all.find((title) => title.toLowerCase() === clean.toLowerCase());
    if (found) return found;
    write(TRAINER_TITLES_KEY, [...read<string[]>(TRAINER_TITLES_KEY, []), clean]);
    return clean;
  }

  async updatePokemon(tableId: string | null, pokemonId: string, changes: PokemonChanges): Promise<OwnedPokemon> {
    const user = this.actingUser();
    const characters = readCharacters();
    const character = characters.find((item) => item.pokemon.some((pokemon) => pokemon.id === pokemonId));
    const pokemon = character?.pokemon.find((item) => item.id === pokemonId);
    if (!character || !pokemon) throw new Error("Pokémon introuvable.");
    const master = tableId !== null && this.mastersCharacter(user.id, tableId, character.id, characters);
    if (!master && character.userId !== user.id) throw new Error("Seul le dresseur de ce Pokémon, ou un meneur d'une table où il joue, peut le changer.");
    if (changes.moves !== undefined && cleanMoves(changes.moves).join("|") !== pokemon.moves.join("|")) this.checkPresence(user, tableId, character);
    const changed = (Object.keys(changes) as Array<keyof PokemonChanges>).filter((key) => changes[key] !== undefined);
    if (!master && changed.some((key) => key !== "nickname" && key !== "moves")) {
      throw new Error("Seul un meneur de la table change le niveau, les PV, le statut, le sexe ou la chromaticité d'un Pokémon.");
    }
    if (changes.level !== undefined && (!Number.isInteger(changes.level) || changes.level < 1 || changes.level > 1000)) {
      throw new Error("Le niveau doit être un nombre entier de 1 à 1000.");
    }
    if (changes.hp !== undefined && changes.hp !== null && (!Number.isInteger(changes.hp) || changes.hp < 0 || changes.hp > 100_000)) {
      throw new Error("Les PV doivent être un nombre entier positif.");
    }
    if (changes.nickname !== undefined) pokemon.nickname = cleanText(changes.nickname, SHEET_LIMITS.nickname);
    if (changes.moves !== undefined) pokemon.moves = cleanMoves(changes.moves);
    if (changes.level !== undefined) pokemon.level = changes.level;
    if (changes.hp !== undefined) pokemon.hp = changes.hp;
    if (changes.status !== undefined) pokemon.status = cleanText(changes.status, 30) || null;
    if (changes.sex !== undefined) pokemon.sex = changes.sex === "m" || changes.sex === "f" ? changes.sex : null;
    if (changes.shiny !== undefined) {
      const was = pokemon.shiny;
      pokemon.shiny = changes.shiny === true;
      // As note_pokemon_in_pokedex (0011): the stars stay only if another Pokémon of the species is shiny.
      if (was && !pokemon.shiny) markOf(character, pokemon.formId).shiny = character.pokemon.some((item) => item.formId === pokemon.formId && item.shiny);
    }
    character.updatedAt = new Date().toISOString();
    writeCharacters(characters);
    return { ...pokemon };
  }

  async loadUserSettings(userId: string): Promise<UserSettings | null> {
    return readLocalUserSettings(userId);
  }

  async saveUserSettings(userId: string, settings: UserSettings): Promise<void> {
    writeLocalUserSettings(userId, settings);
  }

  async loadArtworkDirections(): Promise<Record<string, boolean>> {
    return readLocalArtworkDirections();
  }

  async saveArtworkDirection(pokemonId: string, facesRight: boolean): Promise<void> {
    // Read again before writing: another tab may have turned other artworks meanwhile.
    write(ARTWORK_DIRECTIONS_KEY, { ...readLocalArtworkDirections(), [pokemonId]: facesRight });
  }

  async listSuggestions(): Promise<Suggestion[]> {
    const userId = readSession<AppUser | null>()?.id;
    // As the database (0011): only game masters read what a change of a species says.
    const master = Boolean(userId) && this.mastersAny(userId as string);
    const images = read<Record<string, StoredSuggestionImage>>(SUGGESTION_IMAGES_KEY, {});
    return read<StoredSuggestion[]>(SUGGESTIONS_KEY, []).map(({ votes = {}, comments = [], authorKeyHash: _key, ...suggestion }) => {
      const reactions = Object.values(votes);
      return {
        ...suggestion,
        text: suggestion.speciesChange && !master ? MASKED_SPECIES_CHANGE : suggestion.text,
        speciesChange: master ? suggestion.speciesChange ?? null : null,
        appliedAt: suggestion.appliedAt ?? null,
        category: suggestion.category ?? null,
        editedAt: suggestion.editedAt ?? null,
        // As the database (0011, section 11): the images only for the players; whether a file is hidden, and for a
        // game master how many reported it.
        attachments: attachmentsFor(suggestion.attachments, master).map((item) => {
          if (!("file" in item)) return item;
          const image = images[item.file];
          return master ? { ...item, hidden: image?.hidden ?? true, reports: image?.reportedBy.length ?? 0 } : { ...item, hidden: image?.hidden ?? true };
        }),
        comments,
        reactions: {
          up: reactions.filter((reaction) => reaction === "up").length,
          down: reactions.filter((reaction) => reaction === "down").length,
          mine: (userId && votes[userId]) || null,
        },
      };
    }).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async addSuggestion(text: string, extras?: SuggestionExtras): Promise<Suggestion> {
    const session = readSession<AppUser | null>();
    if (!session) throw new Error("Vous devez être connecté.");
    const clean = cleanSuggestion(text);
    const category = cleanCategory(extras?.category);
    const attachments = cleanAttachments(extras?.attachments ?? []);
    if (extras?.authorKey != null && (extras.authorKey.length < 20 || extras.authorKey.length > 200)) throw new Error("Clé de proposition invalide.");
    // Neither the account nor anything about it: the proposal is anonymous. The images sent are kept apart, without owner.
    const images = read<Record<string, StoredSuggestionImage>>(SUGGESTION_IMAGES_KEY, {});
    const kept = attachments.map((item): SuggestionAttachment => {
      if (!("data" in item)) return item;
      const id = crypto.randomUUID();
      images[id] = { data: item.data, hidden: false, reportedBy: [] };
      return { kind: "image", file: id };
    });
    const stored: StoredSuggestion = {
      id: crypto.randomUUID(),
      text: clean,
      createdAt: new Date().toISOString(),
      status: "pending",
      answer: null,
      answeredAt: null,
      ...(extras ? { category, attachments: kept, editedAt: null } : {}),
      ...(extras?.authorKey ? { authorKeyHash: await keyPrint(extras.authorKey) } : {}),
    };
    if (kept.some((item) => "file" in item)) write(SUGGESTION_IMAGES_KEY, images);
    write(SUGGESTIONS_KEY, [...read<StoredSuggestion[]>(SUGGESTIONS_KEY, []), stored]);
    const { authorKeyHash: _key, ...shown } = stored;
    const master = this.mastersAny(session.id);
    return {
      ...shown, category: shown.category ?? null, editedAt: null,
      attachments: attachmentsFor(kept, master).map((item) => ("file" in item ? { ...item, hidden: false, ...(master ? { reports: 0 } : {}) } : item)),
      comments: [], reactions: { up: 0, down: 0, mine: null },
    };
  }

  /** The proposal a key of a browser wrote, as `suggestion_of_key`; an error otherwise. */
  private async suggestionOfKey(suggestions: StoredSuggestion[], id: string, authorKey: string): Promise<StoredSuggestion> {
    const print = await keyPrint(authorKey ?? "");
    const suggestion = suggestions.find((item) => item.id === id && item.authorKeyHash && item.authorKeyHash === print);
    if (!suggestion) throw new Error("Proposition introuvable.");
    return suggestion;
  }

  async editMySuggestion(id: string, authorKey: string, text: string, category: SuggestionCategory | null): Promise<void> {
    if (!readSession<AppUser | null>()) throw new Error("Vous devez être connecté.");
    const suggestions = read<StoredSuggestion[]>(SUGGESTIONS_KEY, []);
    const suggestion = await this.suggestionOfKey(suggestions, id, authorKey);
    if (suggestion.status !== "pending") throw new Error("Un meneur a déjà répondu à cette proposition : elle ne se modifie plus.");
    Object.assign(suggestion, { text: cleanSuggestion(text), category: cleanCategory(category), editedAt: new Date().toISOString() });
    write(SUGGESTIONS_KEY, suggestions);
  }

  async withdrawMySuggestion(id: string, authorKey: string): Promise<void> {
    if (!readSession<AppUser | null>()) throw new Error("Vous devez être connecté.");
    const suggestions = read<StoredSuggestion[]>(SUGGESTIONS_KEY, []);
    const suggestion = await this.suggestionOfKey(suggestions, id, authorKey);
    this.forgetSuggestionImages(suggestion);
    write(SUGGESTIONS_KEY, suggestions.filter((item) => item.id !== id));
  }

  /** The images sent with a proposal go with it. */
  private forgetSuggestionImages(suggestion: StoredSuggestion): void {
    const files = (suggestion.attachments ?? []).flatMap((item) => ("file" in item ? [item.file] : []));
    if (!files.length) return;
    const images = read<Record<string, StoredSuggestionImage>>(SUGGESTION_IMAGES_KEY, {});
    files.forEach((file) => { delete images[file]; });
    write(SUGGESTION_IMAGES_KEY, images);
  }

  async loadSuggestionImage(id: string): Promise<SuggestionImage> {
    const session = readSession<AppUser | null>();
    if (!session) throw new Error("Vous devez être connecté.");
    const image = read<Record<string, StoredSuggestionImage>>(SUGGESTION_IMAGES_KEY, {})[id];
    if (!image) throw new Error("Image introuvable.");
    const master = this.mastersAny(session.id);
    return { data: !image.hidden || master ? image.data : null, hidden: image.hidden, reports: master ? image.reportedBy.length : 0 };
  }

  async reportSuggestionImage(id: string): Promise<void> {
    const session = readSession<AppUser | null>();
    if (!session) throw new Error("Vous devez être connecté.");
    const images = read<Record<string, StoredSuggestionImage>>(SUGGESTION_IMAGES_KEY, {});
    const image = images[id];
    if (!image) throw new Error("Image introuvable.");
    if (!image.reportedBy.includes(session.id)) image.reportedBy.push(session.id);
    write(SUGGESTION_IMAGES_KEY, images);
  }

  async hideSuggestionImage(id: string, hidden: boolean): Promise<void> {
    const session = readSession<AppUser | null>();
    if (!session || !this.mastersAny(session.id)) throw new Error("Seul un meneur masque une image.");
    const images = read<Record<string, StoredSuggestionImage>>(SUGGESTION_IMAGES_KEY, {});
    const image = images[id];
    if (!image) throw new Error("Image introuvable.");
    image.hidden = hidden;
    if (!hidden) image.reportedBy = [];
    write(SUGGESTION_IMAGES_KEY, images);
  }

  async answerSuggestion(id: string, status: Exclude<SuggestionStatus, "pending">, answer: string): Promise<void> {
    const session = readSession<AppUser | null>();
    const isMaster = Boolean(session) && read<TableMembership[]>(MEMBERSHIPS_KEY, [])
      .some((item) => item.userId === session?.id && item.role === "mj");
    if (!isMaster) throw new Error("Seul un meneur peut valider ou refuser une proposition.");
    const suggestions = read<StoredSuggestion[]>(SUGGESTIONS_KEY, []);
    const suggestion = suggestions.find((item) => item.id === id);
    if (!suggestion) throw new Error("Proposition introuvable.");
    // As the database (0011): never « Faite » either.
    if (suggestion.speciesChange && (status === "done" || (status === "accepted" && !suggestion.appliedAt))) {
      throw new Error("Une modification d'espèce se valide par le bouton « Appliquer ».");
    }
    // Refused once applied, it is taken out of the species: the others still applied make it again.
    if (suggestion.speciesChange && status === "refused" && suggestion.appliedAt) {
      Object.assign(suggestion, { status, answer: cleanAnswer(answer), answeredAt: new Date().toISOString(), appliedAt: null });
      write(SUGGESTIONS_KEY, suggestions);
      this.recomputeSpeciesOverride(suggestion.speciesChange.pokemonId, suggestions);
      return;
    }
    Object.assign(suggestion, { status, answer: cleanAnswer(answer), answeredAt: new Date().toISOString() });
    write(SUGGESTIONS_KEY, suggestions);
  }

  /** As `recompute_species_override`: the changes of a species for the whole site, after the proposals still applied. */
  private recomputeSpeciesOverride(pokemonId: string, suggestions: StoredSuggestion[]): void {
    const changes = suggestions
      .filter((item) => item.speciesChange?.pokemonId === pokemonId && item.appliedAt && item.status === "accepted")
      .sort((a, b) => (a.appliedAt ?? "").localeCompare(b.appliedAt ?? "") || a.createdAt.localeCompare(b.createdAt))
      .reduce<SpeciesChanges>((all, item) => ({ ...all, ...cleanSpeciesChanges(item.speciesChange!.changes) }), {});
    const overrides = readSpeciesOverrides();
    if (Object.keys(changes).length) overrides[pokemonId] = changes;
    else delete overrides[pokemonId];
    write(SPECIES_OVERRIDES_KEY, overrides);
  }

  /**
   * As `effective_species_overrides`: the changes of species applied to the whole site, then those of the game masters
   * of the tables of the user (the user too, as a game master; the most recent, from one game master to another).
   */
  private effectiveSpeciesOverrides(userId: string): Record<string, SpeciesChanges> {
    const memberships = read<TableMembership[]>(MEMBERSHIPS_KEY, []);
    const tables = new Set(memberships.filter((item) => item.userId === userId).map((item) => item.tableId));
    const masters = new Set(memberships.filter((item) => tables.has(item.tableId) && item.role === "mj").map((item) => item.userId));
    const byMasters = new Map<string, { changes: SpeciesChanges; updatedAt: string }>();
    for (const [masterId, changed] of Object.entries(read<MasterSpeciesChanges>(MASTER_SPECIES_KEY, {}))) {
      if (!masters.has(masterId)) continue;
      for (const [pokemonId, change] of Object.entries(changed)) {
        const known = byMasters.get(pokemonId);
        if (!known || change.updatedAt > known.updatedAt) byMasters.set(pokemonId, change);
      }
    }
    const result: Record<string, SpeciesChanges> = { ...readSpeciesOverrides() };
    for (const [pokemonId, change] of byMasters) result[pokemonId] = { ...result[pokemonId], ...change.changes };
    return result;
  }

  /**
   * As `species_changes_for`: the changed fields of a species where a character plays: those of the whole site, then
   * those of the game masters of the table (of all its tables, without one; the most recent, from one to another).
   */
  private speciesChangesFor(character: StoredCharacter, tableId: string | null, pokemonId: string): SpeciesChanges {
    const tables = new Set(tableId !== null ? [tableId] : this.tablesOf(character));
    const masters = new Set(read<TableMembership[]>(MEMBERSHIPS_KEY, []).filter((item) => tables.has(item.tableId) && item.role === "mj").map((item) => item.userId));
    let latest: { changes: SpeciesChanges; updatedAt: string } | null = null;
    for (const [masterId, changed] of Object.entries(read<MasterSpeciesChanges>(MASTER_SPECIES_KEY, {}))) {
      const change = changed[pokemonId];
      if (masters.has(masterId) && change && (!latest || change.updatedAt > latest.updatedAt)) latest = change;
    }
    return { ...readSpeciesOverrides()[pokemonId], ...latest?.changes };
  }

  // ---------------------------------------------------------------------------------------------------------
  // Changes of species and restore points: as supabase/migrations/0011_export_propositions_restauration.sql.

  async proposeSpeciesChange(pokemonId: string, changes: SpeciesChanges, text: string): Promise<Suggestion> {
    const user = this.actingUser();
    if (!this.mastersAny(user.id)) throw new Error("Seul un meneur propose une modification d'espèce.");
    if (!/^[A-Za-z0-9+/&?-]{1,40}$/.test(pokemonId)) throw new Error("Pokémon inconnu.");
    const stored: StoredSuggestion = {
      id: crypto.randomUUID(),
      speciesChange: { pokemonId, changes: cleanSpeciesChanges(changes) },
      text: cleanSuggestion(text),
      createdAt: new Date().toISOString(),
      status: "pending",
      answer: null,
      answeredAt: null,
      appliedAt: null,
    };
    write(SUGGESTIONS_KEY, [...read<StoredSuggestion[]>(SUGGESTIONS_KEY, []), stored]);
    return { ...stored, comments: [], reactions: { up: 0, down: 0, mine: null } };
  }

  async applySpeciesChange(id: string, answer: string): Promise<Record<string, SpeciesChanges>> {
    const user = this.actingUser();
    if (!this.mastersAny(user.id)) throw new Error("Seul un meneur applique une modification d'espèce.");
    const comment = cleanAnswer(answer);
    const suggestions = read<StoredSuggestion[]>(SUGGESTIONS_KEY, []);
    const suggestion = suggestions.find((item) => item.id === id);
    if (!suggestion) throw new Error("Proposition introuvable.");
    if (!suggestion.speciesChange) throw new Error("Cette proposition n'est pas une modification d'espèce.");
    if (suggestion.appliedAt) throw new Error("Cette modification est déjà appliquée.");
    const { pokemonId, changes } = suggestion.speciesChange;
    const overrides = readSpeciesOverrides();
    // What was already changed in this species stays, unless this change gives it again.
    const applied = { ...overrides, [pokemonId]: { ...overrides[pokemonId], ...cleanSpeciesChanges(changes) } };
    const now = new Date().toISOString();
    Object.assign(suggestion, { status: "accepted", answer: comment, answeredAt: now, appliedAt: now });
    write(SPECIES_OVERRIDES_KEY, applied);
    write(SUGGESTIONS_KEY, suggestions);
    return this.effectiveSpeciesOverrides(user.id);
  }

  async loadSpeciesOverrides(): Promise<Record<string, SpeciesChanges>> {
    return this.effectiveSpeciesOverrides(this.actingUser().id);
  }

  async setMasterSpeciesChange(pokemonId: string, changes: SpeciesChanges | null): Promise<Record<string, SpeciesChanges>> {
    const user = this.actingUser();
    if (!this.mastersAny(user.id)) throw new Error("Seul un meneur modifie une espèce pour ses tables.");
    if (!/^[A-Za-z0-9+/&?-]{1,40}$/.test(pokemonId)) throw new Error("Pokémon inconnu.");
    const all = read<MasterSpeciesChanges>(MASTER_SPECIES_KEY, {});
    const mine = { ...all[user.id] };
    if (!changes || !Object.keys(changes).length) delete mine[pokemonId];
    else mine[pokemonId] = { changes: cleanSpeciesChanges(changes), updatedAt: new Date().toISOString() };
    write(MASTER_SPECIES_KEY, { ...all, [user.id]: mine });
    return this.effectiveSpeciesOverrides(user.id);
  }

  async loadMySpeciesChanges(): Promise<Record<string, SpeciesChanges>> {
    const user = this.actingUser();
    return Object.fromEntries(Object.entries(read<MasterSpeciesChanges>(MASTER_SPECIES_KEY, {})[user.id] ?? {})
      .map(([pokemonId, change]) => [pokemonId, change.changes]));
  }

  /** As `table_snapshot`: the data of the table, as `characters` (maybe not saved yet) and the browser hold them. */
  private tableSnapshot(table: Table, characters: StoredCharacter[]): TableSnapshot {
    return {
      scenario: table.scenario ?? DEFAULT_SCENARIO,
      discoveries: [...(table.discoveries ?? [])],
      zone: toTable(table).zone,
      clock: clockOf(table),
      dayStart: table.dayStart ?? 0,
      characters: characters
        .flatMap((character) => character.tables.filter((item) => item.tableId === table.id).map((item) => {
          const { tables: _tables, ptdrChanges: _changes, ...row } = structuredClone(character);
          // As the database (0011): the bag and the Pokédex always, even empty; a point made before has neither, and a
          // return to it leaves them as they are.
          return { id: character.id, addedAt: item.addedAt, ...(item.mealDay === undefined ? {} : { mealDay: item.mealDay }), row: { ...row, items: row.items ?? [], pokedex: row.pokedex ?? [] } };
        }))
        .sort((a, b) => a.addedAt.localeCompare(b.addedAt) || a.id.localeCompare(b.id)),
      members: read<TableMembership[]>(MEMBERSHIPS_KEY, []).filter((item) => item.tableId === table.id)
        .map((item) => ({ userId: item.userId, activeCharacterId: this.activeCharacterOf(table.id, item.userId, characters), teamLevelUp: item.teamLevelUp !== false }))
        .sort((a, b) => a.userId.localeCompare(b.userId)),
    };
  }

  /** As `add_restore_point`: a point of the table before what is about to change it; the last 50 are kept. */
  private addRestorePoint(tableId: string, reason: RestoreReason, payload: Record<string, unknown>, characters = readCharacters()): void {
    const table = read<Table[]>(TABLES_KEY, []).find((item) => item.id === tableId);
    if (!table) return;
    const points = read<StoredRestorePoint[]>(RESTORE_POINTS_KEY, []);
    const events = read<StoredEvent[]>(TABLE_EVENTS_KEY, []).filter((event) => event.tableId === tableId);
    const point: StoredRestorePoint = {
      id: points.reduce((most, item) => Math.max(most, item.id), 0) + 1,
      tableId, reason, payload,
      eventId: events.length ? Math.max(...events.map((event) => event.id)) : null,
      snapshot: this.tableSnapshot(table, characters),
      createdAt: stamp(),
    };
    const ofTable = [...points.filter((item) => item.tableId === tableId), point].slice(-RESTORE_POINTS_KEPT);
    write(RESTORE_POINTS_KEY, [...points.filter((item) => item.tableId !== tableId), ...ofTable]);
  }

  async listRestorePoints(tableId: string): Promise<RestorePoint[]> {
    this.actingUser();
    this.requireMaster(tableId, "Seul un meneur de la table voit ses points de restauration.");
    return read<StoredRestorePoint[]>(RESTORE_POINTS_KEY, []).filter((point) => point.tableId === tableId)
      .sort((a, b) => b.id - a.id)
      .map(({ id, reason, payload, createdAt }) => ({ id, tableId, reason, payload, createdAt }));
  }

  async viewRestorePoint(pointId: number): Promise<RestorePointView> {
    this.actingUser();
    const point = read<StoredRestorePoint[]>(RESTORE_POINTS_KEY, []).find((item) => item.id === pointId);
    if (!point) throw new Error("Point de restauration introuvable.");
    this.requireMaster(point.tableId, "Seul un meneur de la table peut explorer un point de restauration.");
    const table = read<Table[]>(TABLES_KEY, []).find((item) => item.id === point.tableId);
    if (!table) throw new Error("Table introuvable.");
    return { before: snapshotState(point.tableId, point.snapshot), now: snapshotState(point.tableId, this.tableSnapshot(table, readCharacters())) };
  }

  async deleteRestorePoint(pointId: number): Promise<void> {
    this.actingUser();
    const points = read<StoredRestorePoint[]>(RESTORE_POINTS_KEY, []);
    const point = points.find((item) => item.id === pointId);
    if (!point) throw new Error("Point de restauration introuvable.");
    this.requireMaster(point.tableId, "Seul un meneur de la table peut supprimer un point de restauration.");
    write(RESTORE_POINTS_KEY, points.filter((item) => item.id !== pointId));
  }

  async restoreTable(pointId: number): Promise<Table> {
    const user = this.actingUser();
    const point = read<StoredRestorePoint[]>(RESTORE_POINTS_KEY, []).find((item) => item.id === pointId);
    if (!point) throw new Error("Point de restauration introuvable.");
    const tableId = point.tableId;
    this.requireMaster(tableId, "Seul un meneur de la table peut revenir à un point de restauration.");
    const characters = readCharacters();
    // The state before the return becomes a point too: the return may be undone.
    this.addRestorePoint(tableId, "restore", { pointAt: point.createdAt }, characters);

    const { snapshot } = point;
    const tables = read<StoredTable[]>(TABLES_KEY, []);
    const table = tables.find((item) => item.id === tableId);
    if (!table) throw new Error("Table introuvable.");
    const roleAt = (userId: string) => read<TableMembership[]>(MEMBERSHIPS_KEY, []).find((item) => item.tableId === tableId && item.userId === userId)?.role ?? null;
    const operations = read<StoredOperation[]>(SHOP_OPERATIONS_KEY, []);
    // The characters of the point, their sheet and their Pokémon, if they are still (or again) those of a member of the
    // table (a game master, for an NPC); one deleted since comes back.
    for (const saved of Array.isArray(snapshot.characters) ? snapshot.characters : []) {
      const row = saved.row;
      if (!row || typeof row !== "object") continue;
      const role = roleAt(row.userId);
      if (role === null || (row.npc && role !== "mj")) continue;
      const current = characters.find((character) => character.id === row.id);
      if (current && (current.userId !== row.userId || current.draft)) continue;
      const restored = structuredClone(row);
      // A Pokémon that went since to another character stays there.
      restored.pokemon = (Array.isArray(restored.pokemon) ? restored.pokemon : [])
        .filter((pokemon) => !characters.some((other) => other.id !== row.id && other.pokemon.some((item) => item.id === pokemon.id)));
      // As the database (0011): the Pokédex of the point, but its « voulu » as they are now.
      if (Array.isArray(restored.pokedex)) {
        const wanted = new Set((current?.pokedex ?? []).filter((mark) => mark.wanted).map((mark) => mark.pokemonId));
        restored.pokedex = restored.pokedex.map((mark) => ({ ...mark, wanted: wanted.has(mark.pokemonId) }));
        for (const pokemonId of wanted) {
          if (!restored.pokedex.some((mark) => mark.pokemonId === pokemonId)) restored.pokedex.push({ pokemonId, seen: false, owned: false, shiny: false, wanted: true });
        }
        tidyPokedex(restored as StoredCharacter);
      }
      const back: StoredCharacter = current ? Object.assign(current, restored, { ptdr: current.ptdr, tables: current.tables, updatedAt: new Date().toISOString() })
        : { ...restored, ptdr: 0, draft: false, tables: [] };
      movePtdr(back, row.ptdr - back.ptdr, "restore", user.id, tableId, { pointAt: point.createdAt });
      if (!current) characters.push(back);
      // As the base (0021): what it bought or sold since the point is undone with the rest; what was cancelled since holds again.
      for (const operation of operations.filter((one) => one.characterId === row.id)) {
        if (operation.createdAt >= point.createdAt) {
          if (operation.cancelledAt === null) Object.assign(operation, { cancelledAt: stamp(), cancelReason: "restore" });
        } else if (operation.cancelledAt !== null && operation.cancelledAt >= point.createdAt) Object.assign(operation, { cancelledAt: null, cancelReason: null });
      }
    }
    write(SHOP_OPERATIONS_KEY, operations);
    this.closeShops(tableId);
    if (snapshot.zone !== undefined) this.arriveIn(table, snapshot.zone);
    this.undoOnMap(tableId, point.createdAt);
    if (snapshot.clock !== undefined) table.clock = snapshot.clock;
    if (snapshot.dayStart !== undefined) table.dayStart = snapshot.dayStart;
    table.clockAt = new Date().toISOString();
    delete table.clockOffer;
    if (SCENARIOS.some((item) => item.value === snapshot.scenario)) table.scenario = snapshot.scenario;
    table.discoveries = (Array.isArray(snapshot.discoveries) ? snapshot.discoveries : []).filter((key) => DISCOVERIES.includes(key)).sort();
    table.updatedAt = new Date().toISOString();
    write(TABLES_KEY, tables);

    // The characters playing there: those of the point, if they still exist and their player is still a member (a
    // game master, for an NPC). Those of a player who left stay as they are: they no longer show.
    const memberships = read<TableMembership[]>(MEMBERSHIPS_KEY, []);
    const roleOf = (userId: string) => memberships.find((item) => item.tableId === tableId && item.userId === userId)?.role ?? null;
    const then = new Map((Array.isArray(snapshot.characters) ? snapshot.characters : []).map(({ id, addedAt, mealDay }) => [id, { addedAt, ...(mealDay === undefined ? {} : { mealDay }) }]));
    for (const character of characters) {
      const role = roleOf(character.userId);
      if (role === null) continue;
      character.tables = character.tables.filter((item) => item.tableId !== tableId);
      const played = then.get(character.id);
      if (played !== undefined && !character.draft && (!character.npc || role === "mj")) character.tables.push({ tableId, ...played });
    }
    this.hourToEncounter(user.id, tableId, characters);
    writeCharacters(characters, true);

    // Each member finds again the character they played then, and whether they may raise their whole team; a member
    // who came since has no active character (theirs did not play at the table yet).
    const members = new Map((Array.isArray(snapshot.members) ? snapshot.members : []).map((item) => [item.userId, item]));
    const active = readActive();
    for (const membership of memberships.filter((item) => item.tableId === tableId)) {
      const member = members.get(membership.userId);
      if (member) {
        if (member.teamLevelUp) delete membership.teamLevelUp;
        else membership.teamLevelUp = false;
      }
      const played = characters.find((character) => character.id === member?.activeCharacterId && character.userId === membership.userId
        && !character.npc && character.tables.some((item) => item.tableId === tableId));
      if (played) active[activeKey(tableId, membership.userId)] = played.id;
      else delete active[activeKey(tableId, membership.userId)];
    }
    write(MEMBERSHIPS_KEY, memberships);
    write(ACTIVE_CHARACTERS_KEY, active);

    this.addEvents([{
      tableId, authorId: user.id, characterId: null, type: "restore", secret: false,
      payload: { pointAt: point.createdAt, reason: point.reason, point: point.payload },
    }]);
    // As the trigger `table_events_close_battles` (0018).
    const battles = read<StoredBattle[]>(BATTLES_KEY, []);
    for (const battle of battles) if (battle.tableId === tableId) closeBattle(battle);
    write(BATTLES_KEY, battles);
    return toTable(table);
  }

  async addSuggestionComment(id: string, text: string): Promise<void> {
    if (!readSession<AppUser | null>()) throw new Error("Vous devez être connecté.");
    const comment: SuggestionComment = { id: crypto.randomUUID(), text: cleanComment(text), createdAt: new Date().toISOString() };
    this.changeSuggestion(id, (suggestion) => { suggestion.comments = [...(suggestion.comments ?? []), comment]; });
  }

  async reactToSuggestion(id: string, reaction: SuggestionReaction | null): Promise<void> {
    const session = readSession<AppUser | null>();
    if (!session) throw new Error("Vous devez être connecté.");
    this.changeSuggestion(id, (suggestion) => {
      const votes = { ...suggestion.votes };
      if (reaction) votes[session.id] = reaction;
      else delete votes[session.id];
      suggestion.votes = votes;
    });
  }

  async deleteSuggestion(id: string): Promise<void> {
    const session = readSession<AppUser | null>();
    const isMaster = Boolean(session) && read<TableMembership[]>(MEMBERSHIPS_KEY, [])
      .some((item) => item.userId === session?.id && item.role === "mj");
    if (!isMaster) throw new Error("Seul un meneur peut supprimer une proposition.");
    const suggestions = read<StoredSuggestion[]>(SUGGESTIONS_KEY, []);
    const suggestion = suggestions.find((item) => item.id === id);
    if (!suggestion) throw new Error("Proposition introuvable.");
    this.forgetSuggestionImages(suggestion);
    write(SUGGESTIONS_KEY, suggestions.filter((item) => item.id !== id));
  }

  private changeSuggestion(id: string, change: (suggestion: StoredSuggestion) => void): void {
    const suggestions = read<StoredSuggestion[]>(SUGGESTIONS_KEY, []);
    const suggestion = suggestions.find((item) => item.id === id);
    if (!suggestion) throw new Error("Proposition introuvable.");
    change(suggestion);
    write(SUGGESTIONS_KEY, suggestions);
  }

  subscribeSuggestions(callback: () => void): () => void {
    return this.subscribe(callback);
  }

  subscribe(callback: () => void): () => void {
    const listener = () => callback();
    window.addEventListener("storage", listener);
    if (!channel) return () => window.removeEventListener("storage", listener);
    const channelListener = () => callback();
    channel.addEventListener("message", channelListener);
    return () => {
      window.removeEventListener("storage", listener);
      channel.removeEventListener("message", channelListener);
    };
  }
}
