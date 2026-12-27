import { useSyncExternalStore } from "react";
import { buildPalette, DEFAULT_SITE_COLOR, isSiteColor, type Palette, type Theme } from "./palette";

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
/** The colour shown while the pointer is over one of the menu 🎨: neither kept nor saved for the account. */
let preview: string | null = null;
/** The colour and theme on the page now, so that a preview of the same thing does not fade for nothing. */
let painted = "";

/** Classes and colours sit on the root element, so that every page of the site follows them. */
function paint(palette: Palette, shown: string): void {
  painted = `${theme}|${shown}`;
  const root = document.documentElement;
  root.classList.toggle("theme-dark", theme === "dark");
  root.classList.toggle("surfaces-dark", palette.dark);
  for (const [name, value] of Object.entries(palette.variables)) root.style.setProperty(name, value);
}

/** How long the page takes to fade from one colour to another (the same in src/styles.css, `.colour-fading`). */
export const FADE_MS = 350;
let fadesRunning = 0;

/**
 * Changes the page in a fade from the old colours to the new ones, unless the user asks for less motion. The colours
 * of the elements follow by a short CSS transition (`.colour-fading` on the root); the background of the page, which
 * may be a gradient and cannot be transitioned, is kept a moment on a veil behind everything, which fades out.
 * Nothing of this catches the pointer: the colour hovered stays hovered. (The View Transitions of the browser did,
 * and the preview flashed back.)
 */
function fade(change: () => void): void {
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
    change();
    return;
  }
  const root = document.documentElement;
  const veil = document.createElement("div");
  veil.className = "colour-veil";
  veil.setAttribute("aria-hidden", "true");
  veil.style.background = root.style.getPropertyValue("--page-bg");
  document.body.append(veil);
  root.classList.add("colour-fading");
  fadesRunning += 1;
  // The old colours are read with the transition in place, so that the new ones start from them.
  void getComputedStyle(root).color;
  change();
  void veil.getBoundingClientRect();
  veil.style.opacity = "0";
  window.setTimeout(() => {
    veil.remove();
    fadesRunning -= 1;
    if (fadesRunning === 0) root.classList.remove("colour-fading");
  }, FADE_MS + 50);
}

function apply(nextTheme: Theme, nextColor: string): void {
  theme = nextTheme;
  color = nextColor;
  const palette = buildPalette(color, theme);
  paint(preview === null ? palette : buildPalette(preview, theme), preview ?? color);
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

/** `next` is a "#rrggbb" colour, RAINBOW or a gradient (see src/palette.ts); anything else gives the default colour. */
export function setSiteColor(next: string): void {
  const valid = isSiteColor(next) ? next.toLowerCase() : DEFAULT_SITE_COLOR;
  store(COLOR_KEY, valid);
  apply(theme, valid);
}

/**
 * Shows the site in `next` without choosing it, as long as the pointer stays over it in the menu 🎨; null shows the
 * colour chosen again. Nothing is kept, nor saved for the account. `smooth`: the page fades to it (the pointer over a
 * colour), rather than at once (a round dragged on the square of shades, which follows the pointer).
 */
export function previewSiteColor(next: string | null, smooth = false): void {
  const shown = next !== null && isSiteColor(next) ? next.toLowerCase() : null;
  if (shown === preview) return;
  preview = shown;
  const target = preview ?? color;
  if (`${theme}|${target}` === painted) return;
  const change = () => paint(buildPalette(target, theme), target);
  if (smooth) fade(change);
  else change();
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
