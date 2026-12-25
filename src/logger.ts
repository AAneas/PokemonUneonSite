import { useSyncExternalStore } from "react";

/**
 * Journal of the site: what the user did and what went wrong, to find what leads to a bug.
 * It stays in the browser (nothing is sent anywhere) and is shown by the "Journal" screen.
 */

export type LogKind = "action" | "erreur" | "info";

export interface LogEntry {
  /** ISO date. */
  time: string;
  kind: LogKind;
  message: string;
  details?: string;
  /** Who was signed in: their pseudonym, or nothing before the sign-in. */
  user?: string;
}

/** Also written by `public/peche-minijeu.html`, which is not part of the React application. */
const STORAGE_KEY = "pokemon-uneon:logs";
/** The pseudonym of the user signed in, read by `public/peche-minijeu.html` too. */
const USER_KEY = "pokemon-uneon:log-user";
const MAX_ENTRIES = 500;
const MAX_TEXT = 600;
const listeners = new Set<() => void>();

function load(): LogEntry[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(value) ? (value as LogEntry[]).filter((entry) => entry && typeof entry.message === "string") : [];
  } catch {
    return [];
  }
}

let entries = load();
let logsOpen = false;
let logUser = readLogUser();

function readLogUser(): string | undefined {
  try {
    return localStorage.getItem(USER_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

/** Who the next entries are written for: the pseudonym of the user who signs in, or null once they sign out. */
export function setLogUser(name: string | null): void {
  logUser = name ?? undefined;
  try {
    if (name) localStorage.setItem(USER_KEY, name);
    else localStorage.removeItem(USER_KEY);
  } catch {
    // Private browsing: the entries of this page still say who.
  }
}
let saveTimer: number | undefined;

function notify(): void {
  listeners.forEach((listener) => listener());
}

function save(): void {
  saveTimer = undefined;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Storage full or refused: the journal still works until the page is closed.
  }
}

function shorten(text: string): string {
  return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text;
}

export function log(kind: LogKind, message: string, details?: string): void {
  entries = [...entries, {
    time: new Date().toISOString(), kind, message: shorten(message),
    ...(details ? { details: shorten(details) } : {}),
    ...(logUser ? { user: logUser } : {}),
  }]
    .slice(-MAX_ENTRIES);
  // Several entries often come together: written once, shortly after.
  if (saveTimer === undefined) saveTimer = window.setTimeout(save, 250);
  notify();
}

function describe(error: unknown): { message: string; details?: string } {
  if (error instanceof Error) return { message: `${error.name} : ${error.message}`, details: error.stack };
  if (error && typeof error === "object" && "message" in error) return { message: String((error as { message: unknown }).message) };
  return { message: String(error) };
}

export function logError(context: string, error: unknown, extra?: string): void {
  const { message, details } = describe(error);
  log("erreur", `${context} — ${message}`, [extra, details].filter(Boolean).join("\n") || undefined);
}

export function clearLogs(): void {
  entries = [];
  save();
  notify();
}

export function getLogs(): LogEntry[] {
  return entries;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useLogs(): LogEntry[] {
  return useSyncExternalStore(subscribe, getLogs);
}

/** The journal as text, to copy into a message or save as a file. */
export function formatLogs(list: LogEntry[]): string {
  const header = [
    "Journal du site Pokémon Uneon",
    `Exporté le ${new Date().toLocaleString("fr-FR")}`,
    `Adresse : ${location.href}`,
    `Navigateur : ${navigator.userAgent}`,
    `Fenêtre : ${window.innerWidth} × ${window.innerHeight}`,
    "",
  ];
  return [...header, ...list.map((entry) =>
    `${entry.time}  [${entry.kind}]  ${entry.user ?? "(non connecté)"}  ${entry.message}${entry.details ? `\n    ${entry.details.replace(/\n/g, "\n    ")}` : ""}`,
  )].join("\n");
}

export function openLogs(): void {
  logsOpen = true;
  notify();
}

export function closeLogs(): void {
  logsOpen = false;
  notify();
}

export function useLogsOpen(): boolean {
  return useSyncExternalStore(subscribe, () => logsOpen);
}

/** The text of the label of a field, without the text of the field itself: a list holds all its choices. */
function labelText(field: Element): string {
  const label = (field as HTMLInputElement).labels?.[0];
  if (!label) return "";
  return [...label.childNodes].filter((node) => !node.contains(field)).map((node) => node.textContent ?? "").join(" ");
}

function labelOf(element: Element): string {
  const text = element.getAttribute("aria-label")
    || labelText(element)
    || (element.textContent ?? "")
    || element.getAttribute("title")
    || element.getAttribute("placeholder")
    || element.id
    || element.tagName.toLowerCase();
  return text.replace(/\s+/g, " ").trim().slice(0, 80);
}

let installed = false;

/** Records every click, every changed field and every error of the page. Called once, when the site starts. */
export function installGlobalLogging(): void {
  if (installed) return;
  installed = true;
  log("info", `Ouverture du site (${location.pathname})`);

  document.addEventListener("click", (event) => {
    const target = event.target instanceof Element
      ? event.target.closest("button, a, summary, [role='button'], input[type='checkbox'], input[type='radio']")
      : null;
    if (!target) return;
    // What the click changes: a pressed button, a switch (the theme) or a menu that opens.
    const state = target.getAttribute("aria-pressed") ?? target.getAttribute("aria-checked") ?? target.getAttribute("aria-expanded");
    log("action", `Clic : « ${labelOf(target)} »${state === null ? "" : ` (était ${state === "true" ? "activé" : "désactivé"})`}`);
  }, true);

  document.addEventListener("change", (event) => {
    const field = event.target;
    if (!(field instanceof HTMLInputElement || field instanceof HTMLSelectElement || field instanceof HTMLTextAreaElement)) return;
    if (field instanceof HTMLInputElement && (field.type === "checkbox" || field.type === "radio")) return;
    // A password never goes into the journal.
    const value = field instanceof HTMLInputElement && field.type === "password" ? "•••" : field.value.slice(0, 80);
    log("action", `Saisie : « ${labelOf(field)} » = « ${value} »`);
  }, true);

  window.addEventListener("error", (event) => {
    // Images and scripts that fail to load also end up here, without a message: they have their own handling.
    if (!(event instanceof ErrorEvent) || !event.message) return;
    logError("Erreur", event.error ?? event.message, event.filename ? `${event.filename}:${event.lineno}:${event.colno}` : undefined);
  });
  window.addEventListener("unhandledrejection", (event) => logError("Promesse rejetée", event.reason));

  const consoleError = console.error.bind(console);
  console.error = (...values: unknown[]) => {
    consoleError(...values);
    log("erreur", `Console : ${values.map((value) => value instanceof Error ? `${value.name} : ${value.message}` : String(value)).join(" ")}`);
  };

  // What the fishing page or another tab wrote joins the journal shown here.
  window.addEventListener("storage", (event) => {
    if (event.key !== STORAGE_KEY && event.key !== null) return;
    entries = load();
    notify();
  });
  window.addEventListener("pagehide", () => { if (saveTimer !== undefined) { window.clearTimeout(saveTimer); save(); } });
}

/** A copy of `target` that records each call given in `labels`, and every call that fails. */
export function withLogging<T extends object>(target: T, labels: Partial<Record<keyof T, string>>): T {
  return new Proxy(target, {
    get(object, property, receiver) {
      const value: unknown = Reflect.get(object, property, receiver);
      if (typeof value !== "function") return value;
      const name = String(property);
      const label = labels[property as keyof T];
      return (...parameters: unknown[]) => {
        const report = (error: unknown) => logError(label ?? `Échec de « ${name} »`, error);
        try {
          const result: unknown = (value as (...values: unknown[]) => unknown).apply(object, parameters);
          if (result instanceof Promise) {
            return result.then(
              (resolved: unknown) => { if (label) log("info", `${label} : réussi`); return resolved; },
              (error: unknown) => { report(error); throw error; },
            );
          }
          return result;
        } catch (error) {
          report(error);
          throw error;
        }
      };
    },
  });
}
