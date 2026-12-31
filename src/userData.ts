import { useSyncExternalStore } from "react";
import { userSettingsKey } from "./data/localAdapter";
import { log, logError } from "./logger";
import { isSiteColor } from "./palette";
import { currentFontSize, currentVolume, isFontSize, isVolume, setFontSize, setVolume, subscribePreferences } from "./preferences";
import { currentSiteColor, currentTheme, setSiteColor, setTheme, subscribeAppearance } from "./theme";
import type { ButtonLabels, CookingArrows, CookingLetters, PcHeldItem, PcView, PokedexColumns, SpoilerMode, StatsView, TeamCardLayout, TeamStatsView, TeamStrip, UserSettings } from "./types";

/**
 * Settings and wanted Pokémon of the signed-in user: colour of the site, theme, size of the texts, volume of the
 * sounds, spoiler mode, the Pokémon they want (blue Poké Ball of the Pokédex).
 * They are saved for each account. Without an account (sign-in page), they are kept for this browser.
 */

/** What saves the settings of an account: the adapter of the site. */
export interface UserSettingsStore {
  loadUserSettings(userId: string): Promise<UserSettings | null>;
  saveUserSettings(userId: string, settings: UserSettings): Promise<void>;
}

export interface UserData {
  spoilers: SpoilerMode | null;
  statsView: StatsView;
  /** The Pokémon the user wants: their Poké Ball is blue. */
  wanted: ReadonlySet<string>;
  /** Phobias ticked by the user. */
  phobias: ReadonlySet<string>;
  /** Pokémon whose blurred artwork the user cleared with a click. */
  revealed: ReadonlySet<string>;
  /** Other fears written down by the user, in the order they were added. */
  customPhobias: readonly string[];
  /** True once the user answered the invitation to make a first character, or put it off. */
  characterIntroDone: boolean;
  /** The buttons that are only an emoji: shown so, or written with their name. */
  buttonLabels: ButtonLabels;
  /** How the Pokémon of a sheet are shown, the strip that goes from one to another, and their statistics. */
  teamCard: TeamCardLayout;
  teamStrip: TeamStrip;
  teamStats: TeamStatsView;
  cookingLetters: CookingLetters;
  cookingArrows: CookingArrows;
  /** The widths of the columns of the Pokédex set by hand, as a ratio; null: those of the site. */
  pokedexColumns: PokedexColumns | null;
  /** The PC of a character: a list, or its Pokémon walking about, as illustrations or emojis. */
  pcView: PcView;
  pcPictures: boolean;
  /** What becomes of the object of a Pokémon sent to the PC; null: the site asks each time. */
  pcHeldItem: PcHeldItem | null;
  /** How the Pokémon chosen in the window of the PC show, and their statistics. */
  pcCard: TeamCardLayout;
  pcStats: TeamStatsView;
}

/** Three widths in proportion, each a number above 0 and not too far from the others. */
export function isPokedexColumns(value: unknown): value is PokedexColumns {
  return Array.isArray(value) && value.length === 3 && value.every((width) => typeof width === "number" && Number.isFinite(width) && width > 0 && width <= 100);
}

/** Longest fear that the user may write down. */
export const CUSTOM_PHOBIA_MAX_LENGTH = 60;

const TEAM_CARDS: readonly TeamCardLayout[] = ["B", "C", "D", "jeu", "tableau", "fiches"];
const TEAM_STRIPS: readonly TeamStrip[] = ["aucun", "ligne", "colonne", "pastilles", "jeu"];
const TEAM_STATS: readonly TeamStatsView[] = ["tableau", "barres", "radar"];

const GUEST_KEY = "pokemon-uneon:guest-settings";
/** Set by `public/peche-minijeu.html` when the theme is changed there: that choice, the latest, goes to the account. */
const OUTSIDE_THEME_KEY = "pokemon-uneon:theme-changed";
/**
 * Set by the pages of the mini-games (`public/`) when the volume is changed there: it is the volume of the whole site
 * (questionnaire of 27/12/2026), and that choice, the latest, goes to the account.
 */
const OUTSIDE_VOLUME_KEY = "pokemon-uneon:volume-changed";
const listeners = new Set<() => void>();
let session: { userId: string; store: UserSettingsStore } | null = null;
/** Counts the sign-ins and sign-outs: settings that finish loading after a later one are dropped. */
let sessionRun = 0;
let settings: UserSettings = readGuest();
let data = toData(settings);
let saveFailed = false;
/** True while saved settings are being applied: the theme and colour then come from the settings, not the reverse. */
let applying = false;

function readGuest(): UserSettings {
  try {
    return clean(JSON.parse(localStorage.getItem(GUEST_KEY) ?? "null"));
  } catch {
    return {};
  }
}

/** Keeps what has the expected form: saved settings may come from an older version of the site, or be damaged. */
function clean(value: unknown): UserSettings {
  if (!value || typeof value !== "object") return {};
  const raw = value as Record<string, unknown>;
  return {
    ...(raw.theme === "light" || raw.theme === "dark" ? { theme: raw.theme } : {}),
    ...(isSiteColor(raw.color) ? { color: raw.color } : {}),
    ...(raw.spoilers === "hidden" || raw.spoilers === "thumbnails" || raw.spoilers === "shown" ? { spoilers: raw.spoilers } : {}),
    ...(raw.statsView === "bars" || raw.statsView === "radar" ? { statsView: raw.statsView } : {}),
    // The former marks « capturé » (raw.captured) are given up: the Pokédex starts afresh (questionnaire 71).
    ...(Array.isArray(raw.wanted) ? { wanted: raw.wanted.filter((id): id is string => typeof id === "string") } : {}),
    ...(Array.isArray(raw.phobias) ? { phobias: raw.phobias.filter((key): key is string => typeof key === "string") } : {}),
    ...(Array.isArray(raw.revealed) ? { revealed: raw.revealed.filter((id): id is string => typeof id === "string") } : {}),
    ...(Array.isArray(raw.customPhobias) ? { customPhobias: raw.customPhobias.filter((text): text is string => typeof text === "string") } : {}),
    ...(raw.characterIntroDone === true ? { characterIntroDone: true } : {}),
    ...(raw.buttonLabels === "emoji" || raw.buttonLabels === "label" ? { buttonLabels: raw.buttonLabels } : {}),
    ...(isFontSize(raw.fontSize) ? { fontSize: raw.fontSize } : {}),
    ...(isVolume(raw.volume) ? { volume: raw.volume } : {}),
    ...(TEAM_CARDS.includes(raw.teamCard as TeamCardLayout) ? { teamCard: raw.teamCard as TeamCardLayout } : {}),
    ...(TEAM_STRIPS.includes(raw.teamStrip as TeamStrip) ? { teamStrip: raw.teamStrip as TeamStrip } : {}),
    ...(TEAM_STATS.includes(raw.teamStats as TeamStatsView) ? { teamStats: raw.teamStats as TeamStatsView } : {}),
    ...(raw.cookingLetters === "ED" || raw.cookingLetters === "QD" ? { cookingLetters: raw.cookingLetters } : {}),
    ...(raw.cookingArrows === "vertical" || raw.cookingArrows === "horizontal" ? { cookingArrows: raw.cookingArrows } : {}),
    ...(isPokedexColumns(raw.pokedexColumns) ? { pokedexColumns: raw.pokedexColumns } : {}),
    ...(raw.pcView === "list" || raw.pcView === "walk" ? { pcView: raw.pcView } : {}),
    ...(typeof raw.pcPictures === "boolean" ? { pcPictures: raw.pcPictures } : {}),
    ...(raw.pcHeldItem === "keep" || raw.pcHeldItem === "bag" ? { pcHeldItem: raw.pcHeldItem } : {}),
    ...(TEAM_CARDS.includes(raw.pcCard as TeamCardLayout) ? { pcCard: raw.pcCard as TeamCardLayout } : {}),
    ...(TEAM_STATS.includes(raw.pcStats as TeamStatsView) ? { pcStats: raw.pcStats as TeamStatsView } : {}),
  };
}

function toData(value: UserSettings): UserData {
  return {
    spoilers: value.spoilers ?? null,
    statsView: value.statsView ?? "bars",
    wanted: new Set(value.wanted ?? []),
    phobias: new Set(value.phobias ?? []),
    revealed: new Set(value.revealed ?? []),
    customPhobias: value.customPhobias ?? [],
    characterIntroDone: value.characterIntroDone === true,
    buttonLabels: value.buttonLabels ?? "emoji",
    teamCard: value.teamCard ?? "B",
    teamStrip: value.teamStrip ?? "aucun",
    teamStats: value.teamStats ?? "tableau",
    cookingLetters: value.cookingLetters ?? "ED",
    cookingArrows: value.cookingArrows ?? "vertical",
    pokedexColumns: value.pokedexColumns ?? null,
    pcView: value.pcView ?? "list",
    pcPictures: value.pcPictures ?? true,
    pcHeldItem: value.pcHeldItem ?? null,
    pcCard: value.pcCard ?? "jeu",
    pcStats: value.pcStats ?? "tableau",
  };
}

function replace(next: UserSettings): void {
  settings = next;
  data = toData(next);
  listeners.forEach((listener) => listener());
}

function save(): void {
  if (!session) {
    try {
      localStorage.setItem(GUEST_KEY, JSON.stringify(settings));
    } catch {
      // Private browsing: the settings still apply, until the page is closed.
    }
    return;
  }
  session.store.saveUserSettings(session.userId, settings).then(
    () => { saveFailed = false; },
    (error: unknown) => {
      // One entry is enough: every later change would fail the same way.
      if (!saveFailed) logError("Enregistrement des réglages impossible", error);
      saveFailed = true;
    },
  );
}

/** True when the theme (or the volume) was changed on the page of a mini-game and no account has taken that choice yet. */
function takeOutsideChange(key = OUTSIDE_THEME_KEY): boolean {
  try {
    const changed = localStorage.getItem(key) !== null;
    if (changed) localStorage.removeItem(key);
    return changed;
  } catch {
    return false;
  }
}

function update(patch: UserSettings): void {
  replace({ ...settings, ...patch });
  save();
}

// The theme and colour chosen with the buttons of the site belong to the settings of the user.
subscribeAppearance(() => {
  if (applying) return;
  const theme = currentTheme();
  const color = currentSiteColor();
  if (settings.theme !== theme || settings.color !== color) update({ theme, color });
  // The change is saved for the account: nothing is left to take over at the next sign-in.
  if (session) takeOutsideChange(OUTSIDE_THEME_KEY);
});

// So do the size of the texts and the volume of the sounds (src/preferences.ts).
subscribePreferences(() => {
  if (applying) return;
  const fontSize = currentFontSize();
  const volume = currentVolume();
  if (settings.fontSize !== fontSize || settings.volume !== volume) update({ fontSize, volume });
  // A volume changed on the page of a mini-game, in another tab, is saved for the account now.
  if (session) takeOutsideChange(OUTSIDE_VOLUME_KEY);
});

/** The theme, colour, size of the texts and volume in use: what an account without its own starts with. */
function inUse(): UserSettings {
  return { theme: currentTheme(), color: currentSiteColor(), fontSize: currentFontSize(), volume: currentVolume() };
}

/**
 * The theme, colour, size of the texts and volume saved for the user replace those in use; when none is saved, those
 * in use are kept.
 */
function applyAppearance(saved: UserSettings): void {
  applying = true;
  try {
    if (saved.color && saved.color !== currentSiteColor()) setSiteColor(saved.color);
    if (saved.theme && saved.theme !== currentTheme()) setTheme(saved.theme);
    if (saved.fontSize !== undefined && saved.fontSize !== currentFontSize()) setFontSize(saved.fontSize);
    if (saved.volume !== undefined && saved.volume !== currentVolume()) setVolume(saved.volume);
  } finally {
    applying = false;
  }
}

/** To call once a user is signed in: loads their settings and applies their theme and colour. */
export async function startUserSession(store: UserSettingsStore, userId: string): Promise<void> {
  const run = ++sessionRun;
  session = { userId, store };
  saveFailed = false;
  let saved: UserSettings = {};
  try {
    saved = clean(await store.loadUserSettings(userId));
  } catch (error) {
    logError("Lecture des réglages impossible", error);
  }
  // Called again meanwhile (another user, a sign-out, or twice in a row): the latest call does the work.
  if (run !== sessionRun) return;
  const themeChangedOutside = takeOutsideChange(OUTSIDE_THEME_KEY);
  if (themeChangedOutside) saved = { ...saved, theme: currentTheme() };
  // So does the volume chosen on the page of a mini-game: it is the one of the whole site.
  const volumeChangedOutside = takeOutsideChange(OUTSIDE_VOLUME_KEY);
  if (volumeChangedOutside) saved = { ...saved, volume: currentVolume() };
  // A new account starts with the theme, colour, size of the texts and volume in use on the sign-in page.
  replace({ ...inUse(), ...saved });
  applyAppearance(saved);
  if (themeChangedOutside || volumeChangedOutside) save();
  log("info", `Réglages chargés : ${data.wanted.size} Pokémon voulu(s)`);
}

/**
 * To call when the user signs out: the theme, colour, size of the texts and volume in use stay, the Pokémon wanted are
 * those of the browser again.
 */
export function endUserSession(): void {
  sessionRun += 1;
  session = null;
  replace({ ...readGuest(), ...inUse() });
}

// Settings saved from another tab of the same account apply here too.
window.addEventListener("storage", (event) => {
  if (!session || event.key !== userSettingsKey(session.userId) || !event.newValue) return;
  try {
    const saved = clean(JSON.parse(event.newValue));
    replace(saved);
    applyAppearance(saved);
  } catch {
    // Damaged value: the settings in use stay.
  }
});

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useUserData(): UserData {
  return useSyncExternalStore(subscribe, () => data);
}

/** The settings in use, as they are saved for the account: what the export of its data takes. */
export function currentUserSettings(): UserSettings {
  return settings;
}

/** The invitation to make a first character is answered: it is no longer shown to this account. */
export function setCharacterIntroDone(): void {
  if (!settings.characterIntroDone) update({ characterIntroDone: true });
}

export function setButtonLabels(buttonLabels: ButtonLabels): void {
  update({ buttonLabels });
}

export function setSpoilers(spoilers: SpoilerMode): void {
  update({ spoilers });
}

/** How the Pokémon of a sheet are shown, for the user. */
export function setTeamCard(teamCard: TeamCardLayout): void {
  update({ teamCard });
}

/** The strip that goes from a Pokémon of the team to another. */
export function setTeamStrip(teamStrip: TeamStrip): void {
  update({ teamStrip });
}

/** How the statistics show on the sheets of the team. */
export function setTeamStats(teamStats: TeamStatsView): void {
  update({ teamStats });
}

/** The keys that heat and cool the pot of the camping, chosen by the user (demand of 29/12/2026). */
export function setCookingKeys(keys: { cookingLetters?: CookingLetters; cookingArrows?: CookingArrows }): void {
  update(keys);
}

/** How the PC of a character shows. */
export function setPcDisplay(display: { pcView?: PcView; pcPictures?: boolean }): void {
  update(display);
}

/** How the Pokémon chosen in the window of the PC show, apart from the sheets of the characters (demand of 01/01/2027). */
export function setPcSheets(look: { pcCard?: TeamCardLayout; pcStats?: TeamStatsView }): void {
  update(look);
}

/** « Toujours effectuer ce choix » on the object of a Pokémon sent to the PC; null: the site asks again. */
export function setPcHeldItem(choice: PcHeldItem | null): void {
  update({ pcHeldItem: choice ?? undefined });
}

/** The widths of the columns of the Pokédex, set by hand; null gives back those of the site. */
export function setPokedexColumns(columns: PokedexColumns | null): void {
  if (columns === null) {
    const { pokedexColumns: _dropped, ...rest } = settings;
    replace(rest);
    save();
    return;
  }
  update({ pokedexColumns: columns });
}

/** Ticks or clears a phobia: the artworks of the Pokémon it applies to are blurred, or no longer. */
export function setStatsView(statsView: StatsView): void {
  update({ statsView });
}

export function togglePhobia(key: string): void {
  const phobias = new Set(settings.phobias ?? []);
  if (!phobias.delete(key)) phobias.add(key);
  update({ phobias: [...phobias] });
}

/** Writes down another fear, once: listed as "Autre : …". Gives what was added, or null when nothing was new. */
export function addCustomPhobia(text: string): string | null {
  const cleaned = text.replace(/\s+/g, " ").trim().slice(0, CUSTOM_PHOBIA_MAX_LENGTH);
  const current = settings.customPhobias ?? [];
  if (!cleaned || current.some((item) => item.toLocaleLowerCase("fr") === cleaned.toLocaleLowerCase("fr"))) return null;
  update({ customPhobias: [...current, cleaned] });
  return cleaned;
}

export function removeCustomPhobia(text: string): void {
  update({ customPhobias: (settings.customPhobias ?? []).filter((item) => item !== text) });
}

/** Clears the blurred artwork of a Pokémon, or blurs it again: the choice is kept for the account. */
export function toggleRevealed(pokemonId: string): void {
  const revealed = new Set(settings.revealed ?? []);
  if (!revealed.delete(pokemonId)) revealed.add(pokemonId);
  update({ revealed: [...revealed] });
}

/** True when the artwork of this Pokémon is to be blurred for the user, as long as they have not cleared it. */
export function isPhobic(pokemon: { phobias?: string[] }, phobias: ReadonlySet<string>): boolean {
  return Boolean(pokemon.phobias?.some((key) => phobias.has(key)));
}

/** Marks a Pokémon as wanted (its Poké Ball turns blue), or no longer: grey → blue → grey (questionnaire 70). */
export function toggleWanted(pokemonId: string): void {
  const wanted = new Set(settings.wanted ?? []);
  if (!wanted.delete(pokemonId)) wanted.add(pokemonId);
  update({ wanted: [...wanted] });
}
