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
  /** Who was signed in: their pseudonym at the time, or nothing before the sign-in. */
  user?: string;
  /** Their account, when it is known: the journal then shows the pseudonym they have now (see `logUserName`). */
  userId?: string;
}

/** Also written by `public/peche-minijeu.html`, which is not part of the React application. */
const STORAGE_KEY = "pokemon-uneon:logs";
/** The pseudonym of the user signed in, read by `public/peche-minijeu.html` too. */
const USER_KEY = "pokemon-uneon:log-user";
/** Their account, read by `public/peche-minijeu.html` too. */
const USER_ID_KEY = "pokemon-uneon:log-user-id";
/** The latest pseudonym this browser saw for each account: identifier → pseudonym. */
const USER_NAMES_KEY = "pokemon-uneon:log-user-names";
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
let logUser = readStored(USER_KEY);
let logUserId = readStored(USER_ID_KEY);
let userNames = loadUserNames();

function readStored(key: string): string | undefined {
  try {
    return localStorage.getItem(key) ?? undefined;
  } catch {
    return undefined;
  }
}

function loadUserNames(): Record<string, string> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(USER_NAMES_KEY) ?? "{}");
    if (!value || typeof value !== "object") return {};
    return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
  } catch {
    return {};
  }
}

/**
 * Who the next entries are written for: the pseudonym of the user who signs in, with their account once it is
 * known, or null once they sign out.
 */
export function setLogUser(name: string | null, id?: string): void {
  logUser = name ?? undefined;
  logUserId = name ? id : undefined;
  const renamed = Boolean(name && id && userNames[id] !== name);
  if (name && id && renamed) userNames = { ...userNames, [id]: name };
  try {
    if (name) localStorage.setItem(USER_KEY, name);
    else localStorage.removeItem(USER_KEY);
    if (logUserId) localStorage.setItem(USER_ID_KEY, logUserId);
    else localStorage.removeItem(USER_ID_KEY);
    if (renamed) localStorage.setItem(USER_NAMES_KEY, JSON.stringify(userNames));
  } catch {
    // Private browsing: the entries of this page still say who.
  }
  if (renamed) {
    // The entries already shown take the new pseudonym.
    entries = [...entries];
    notify();
  }
}

/**
 * Who an entry is about, under the pseudonym they have now: an account that changes its pseudonym is renamed
 * in everything it already did (decision of 25/12/2026). Without a known account, the pseudonym of the time.
 */
export function logUserName(entry: LogEntry): string | undefined {
  return (entry.userId && userNames[entry.userId]) || entry.user;
}

/** What the journal writes instead of the pseudonym of an account that was deleted. */
export const DELETED_ACCOUNT = "Compte supprimé";

/**
 * The account was deleted: what it did stays in the journal, signed « Compte supprimé » instead of its pseudonym
 * (decision of 25/12/2026). `name` is the pseudonym it had: the entries of its sign-in bear it without the account.
 */
export function forgetLogUser(id: string, name: string): void {
  userNames = { ...userNames, [id]: DELETED_ACCOUNT };
  entries = entries.map((entry) =>
    entry.userId === id || (!entry.userId && entry.user === name) ? { ...entry, user: DELETED_ACCOUNT } : entry);
  if (logUserId === id) logUser = DELETED_ACCOUNT;
  try {
    localStorage.setItem(USER_NAMES_KEY, JSON.stringify(userNames));
    if (logUserId === id) localStorage.setItem(USER_KEY, DELETED_ACCOUNT);
  } catch {
    // Private browsing: the entries of this page are signed again all the same.
  }
  if (saveTimer !== undefined) window.clearTimeout(saveTimer);
  save();
  notify();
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
    ...(logUser && logUserId ? { userId: logUserId } : {}),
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
    `${entry.time}  [${entry.kind}]  ${logUserName(entry) ?? "(non connecté)"}  ${entry.message}${entry.details ? `\n    ${entry.details.replace(/\n/g, "\n    ")}` : ""}`,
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
    // A password never goes into the journal: neither the fields of that type, nor a field marked `data-secret`
    // (the temporary password that a game master writes in clear, to read it out to a player).
    const secret = (field instanceof HTMLInputElement && field.type === "password") || field.dataset.secret !== undefined;
    const value = secret ? "•••" : field.value.slice(0, 80);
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
    if (event.key !== STORAGE_KEY && event.key !== USER_NAMES_KEY && event.key !== null) return;
    entries = load();
    userNames = loadUserNames();
    notify();
  });
  window.addEventListener("pagehide", () => { if (saveTimer !== undefined) { window.clearTimeout(saveTimer); save(); } });
}

/**
 * A copy of `target` that records each call given in `labels`, and every call that fails. A call without a label
 * is a reading, often repeated (every few seconds, or at each key pressed): while it keeps failing the same way,
 * one entry is enough.
 */
export function withLogging<T extends object>(target: T, labels: Partial<Record<keyof T, string>>): T {
  const lastFailure = new Map<string, string>();
  return new Proxy(target, {
    get(object, property, receiver) {
      const value: unknown = Reflect.get(object, property, receiver);
      if (typeof value !== "function") return value;
      const name = String(property);
      const label = labels[property as keyof T];
      return (...parameters: unknown[]) => {
        const report = (error: unknown) => {
          if (label) return logError(label, error);
          const { message } = describe(error);
          if (lastFailure.get(name) === message) return;
          lastFailure.set(name, message);
          logError(`Échec de « ${name} »`, error);
        };
        try {
          const result: unknown = (value as (...values: unknown[]) => unknown).apply(object, parameters);
          if (result instanceof Promise) {
            return result.then(
              (resolved: unknown) => {
                lastFailure.delete(name);
                if (label) log("info", `${label} : réussi`);
                return resolved;
              },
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
