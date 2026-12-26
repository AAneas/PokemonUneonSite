import { useSyncExternalStore } from "react";
import { userSettingsKey } from "./data/localAdapter";
import { log, logError } from "./logger";
import { isSiteColor } from "./palette";
import { currentSiteColor, currentTheme, setSiteColor, setTheme, subscribeAppearance } from "./theme";
import type { SpoilerMode, StatsView, UserSettings } from "./types";

/**
 * Settings and captured Pokémon of the signed-in user: colour of the site, theme, spoiler mode, captures.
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
  captured: ReadonlySet<string>;
  /** Phobias ticked by the user. */
  phobias: ReadonlySet<string>;
  /** Pokémon whose blurred artwork the user cleared with a click. */
  revealed: ReadonlySet<string>;
  /** Other fears written down by the user, in the order they were added. */
  customPhobias: readonly string[];
  /** True once the user answered the invitation to make a first character, or put it off. */
  characterIntroDone: boolean;
}

/** Longest fear that the user may write down. */
export const CUSTOM_PHOBIA_MAX_LENGTH = 60;

const GUEST_KEY = "pokemon-uneon:guest-settings";
/** Set by `public/peche-minijeu.html` when the theme is changed there: that choice, the latest, goes to the account. */
const OUTSIDE_THEME_KEY = "pokemon-uneon:theme-changed";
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
    ...(Array.isArray(raw.captured) ? { captured: raw.captured.filter((id): id is string => typeof id === "string") } : {}),
    ...(Array.isArray(raw.phobias) ? { phobias: raw.phobias.filter((key): key is string => typeof key === "string") } : {}),
    ...(Array.isArray(raw.revealed) ? { revealed: raw.revealed.filter((id): id is string => typeof id === "string") } : {}),
    ...(Array.isArray(raw.customPhobias) ? { customPhobias: raw.customPhobias.filter((text): text is string => typeof text === "string") } : {}),
    ...(raw.characterIntroDone === true ? { characterIntroDone: true } : {}),
  };
}

function toData(value: UserSettings): UserData {
  return {
    spoilers: value.spoilers ?? null,
    statsView: value.statsView ?? "bars",
    captured: new Set(value.captured ?? []),
    phobias: new Set(value.phobias ?? []),
    revealed: new Set(value.revealed ?? []),
    customPhobias: value.customPhobias ?? [],
    characterIntroDone: value.characterIntroDone === true,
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

/** True when the theme was changed on the fishing page and no account has taken that choice yet. */
function takeOutsideThemeChange(): boolean {
  try {
    const changed = localStorage.getItem(OUTSIDE_THEME_KEY) !== null;
    if (changed) localStorage.removeItem(OUTSIDE_THEME_KEY);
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
  if (session) takeOutsideThemeChange();
});

/** The theme and colour saved for the user replace those in use; when none is saved, those in use are kept. */
function applyAppearance(saved: UserSettings): void {
  applying = true;
  try {
    if (saved.color && saved.color !== currentSiteColor()) setSiteColor(saved.color);
    if (saved.theme && saved.theme !== currentTheme()) setTheme(saved.theme);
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
  const themeChangedOutside = takeOutsideThemeChange();
  if (themeChangedOutside) saved = { ...saved, theme: currentTheme() };
  // A new account starts with the theme and colour in use on the sign-in page.
  replace({ theme: currentTheme(), color: currentSiteColor(), ...saved });
  applyAppearance(saved);
  if (themeChangedOutside) save();
  log("info", `Réglages chargés : ${data.captured.size} Pokémon capturé(s)`);
}

/** To call when the user signs out: the theme and colour in use stay, the captures are those of the browser again. */
export function endUserSession(): void {
  sessionRun += 1;
  session = null;
  replace({ ...readGuest(), theme: currentTheme(), color: currentSiteColor() });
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

export function setSpoilers(spoilers: SpoilerMode): void {
  update({ spoilers });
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

export function toggleCaptured(pokemonId: string): void {
  const captured = new Set(settings.captured ?? []);
  if (!captured.delete(pokemonId)) captured.add(pokemonId);
  update({ captured: [...captured] });
}
