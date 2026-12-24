import { useSyncExternalStore } from "react";

export type Theme = "light" | "dark";

/** Also read by `index.html` and `public/peche-minijeu.html`, which are not part of the React application. */
const STORAGE_KEY = "pokemon-uneon:theme";
const listeners = new Set<() => void>();

function storedTheme(): Theme {
  try {
    return localStorage.getItem(STORAGE_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

let theme = storedTheme();

/** The class sits on the root element, so that every page of the site follows the theme. */
function apply(next: Theme): void {
  theme = next;
  document.documentElement.classList.toggle("theme-dark", next === "dark");
  listeners.forEach((listener) => listener());
}

apply(theme);
// The theme chosen in another tab, or on the fishing page, applies here too.
window.addEventListener("storage", (event) => {
  if (event.key === STORAGE_KEY || event.key === null) apply(storedTheme());
});

export function setTheme(next: Theme): void {
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Private browsing: the theme still applies, until the page is closed.
  }
  apply(next);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The theme of the whole site, kept from one visit to the next. */
export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, () => theme);
}
