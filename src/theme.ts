import { useSyncExternalStore } from "react";
import { buildPalette, DEFAULT_SITE_COLOR, isSiteColor, type Theme } from "./palette";

export type { Theme } from "./palette";

/** Also read by `index.html` and `public/peche-minijeu.html`, which are not part of the React application. */
const THEME_KEY = "pokemon-uneon:theme";
const COLOR_KEY = "pokemon-uneon:color";
/** The colours in use, ready for `index.html` to set before the first paint. */
const PALETTE_KEY = "pokemon-uneon:palette";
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

function storedTheme(): Theme {
  return stored(THEME_KEY) === "dark" ? "dark" : "light";
}

function storedColor(): string {
  const color = stored(COLOR_KEY);
  return isSiteColor(color) ? color : DEFAULT_SITE_COLOR;
}

let theme = storedTheme();
let color = storedColor();

/** Classes and colours sit on the root element, so that every page of the site follows them. */
function apply(nextTheme: Theme, nextColor: string): void {
  theme = nextTheme;
  color = nextColor;
  const root = document.documentElement;
  const palette = buildPalette(color, theme);
  root.classList.toggle("theme-dark", theme === "dark");
  root.classList.toggle("surfaces-dark", palette.dark);
  for (const [name, value] of Object.entries(palette.variables)) root.style.setProperty(name, value);
  store(PALETTE_KEY, JSON.stringify(palette));
  listeners.forEach((listener) => listener());
}

apply(theme, color);
// The theme or colour chosen in another tab, or on the fishing page, applies here too.
window.addEventListener("storage", (event) => {
  if (event.key === THEME_KEY || event.key === COLOR_KEY || event.key === null) apply(storedTheme(), storedColor());
});

export function setTheme(next: Theme): void {
  store(THEME_KEY, next);
  apply(next, color);
}

/** `next` is a "#rrggbb" colour or RAINBOW (see src/palette.ts); anything else gives the default colour. */
export function setSiteColor(next: string): void {
  const valid = isSiteColor(next) ? next.toLowerCase() : DEFAULT_SITE_COLOR;
  store(COLOR_KEY, valid);
  apply(theme, valid);
}

export function currentTheme(): Theme {
  return theme;
}

export function currentSiteColor(): string {
  return color;
}

/** Calls `listener` each time the theme or the colour of the site changes. */
export function subscribeAppearance(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The theme of the whole site, kept from one visit to the next. */
export function useTheme(): Theme {
  return useSyncExternalStore(subscribeAppearance, currentTheme);
}

/** The colour of the whole site, kept from one visit to the next. */
export function useSiteColor(): string {
  return useSyncExternalStore(subscribeAppearance, currentSiteColor);
}
