import { useSyncExternalStore } from "react";

/**
 * The size of the texts and the volume of the sounds of the site (DOCUMENT_CODAGE.md, §10, §13 and §19). As the
 * theme and the colour (src/theme.ts), they are kept for this browser, so that they apply before anyone signs in,
 * and saved with the settings of the account (src/userData.ts).
 */

/** Also read by `index.html`, before the first paint, and by `public/peche-minijeu.html` for its own sounds. */
const FONT_SIZE_KEY = "pokemon-uneon:font-size";
const VOLUME_KEY = "pokemon-uneon:volume";

/** The sizes of the texts, in percent of the one the site was drawn with: a slider, by steps of 5. */
export const MIN_FONT_SIZE = 80;
export const MAX_FONT_SIZE = 150;
export const FONT_SIZE_STEP = 5;
export const DEFAULT_FONT_SIZE = 100;
/** The volume of the sounds, in percent: 0 plays none. */
export const DEFAULT_VOLUME = 100;

const listeners = new Set<() => void>();

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function store(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private browsing: the choice still applies, until the page is closed.
  }
}

/** True for one of the sizes the slider gives (the former sizes 85, 115 and 130 % among them). */
export function isFontSize(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= MIN_FONT_SIZE && value <= MAX_FONT_SIZE && value % FONT_SIZE_STEP === 0;
}

/** True for a volume the site accepts: a whole number of percent. */
export function isVolume(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 100;
}

function storedFontSize(): number {
  const value = Number(stored(FONT_SIZE_KEY));
  return isFontSize(value) ? value : DEFAULT_FONT_SIZE;
}

function storedVolume(): number {
  const text = stored(VOLUME_KEY);
  // An empty text is not a volume of 0.
  const value = text === null || text.trim() === "" ? NaN : Number(text);
  return isVolume(value) ? value : DEFAULT_VOLUME;
}

let fontSize = storedFontSize();
let volume = storedVolume();

/** The size sits on the root element: every size of the stylesheet is multiplied by it (--font-scale). */
function apply(nextFontSize: number, nextVolume: number): void {
  fontSize = nextFontSize;
  volume = nextVolume;
  const root = document.documentElement;
  if (fontSize === DEFAULT_FONT_SIZE) root.style.removeProperty("--font-scale");
  else root.style.setProperty("--font-scale", String(fontSize / 100));
  listeners.forEach((listener) => listener());
}

apply(fontSize, volume);
// The size or the volume chosen in another tab applies here too.
window.addEventListener("storage", (event) => {
  if (event.key === FONT_SIZE_KEY || event.key === VOLUME_KEY || event.key === null) apply(storedFontSize(), storedVolume());
});

/** Anything else than a size of the list gives the size of the site. */
export function setFontSize(next: number): void {
  const valid = isFontSize(next) ? next : DEFAULT_FONT_SIZE;
  store(FONT_SIZE_KEY, String(valid));
  apply(valid, volume);
}

/** Anything else than a volume from 0 to 100 gives the volume of the site. */
export function setVolume(next: number): void {
  const valid = isVolume(next) ? next : DEFAULT_VOLUME;
  store(VOLUME_KEY, String(valid));
  apply(fontSize, valid);
}

export function currentFontSize(): number {
  return fontSize;
}

export function currentVolume(): number {
  return volume;
}

/** Calls `listener` each time the size of the texts or the volume changes. */
export function subscribePreferences(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The size of the texts of the whole site, in percent. */
export function useFontSize(): number {
  return useSyncExternalStore(subscribePreferences, currentFontSize);
}

/** The volume of the sounds of the whole site, in percent. */
export function useVolume(): number {
  return useSyncExternalStore(subscribePreferences, currentVolume);
}
