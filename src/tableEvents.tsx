import { useEffect, useRef, useState } from "react";
import { CloseIcon } from "./components/Icons";
import type { GameAdapter } from "./data/gameAdapter";
import { isMissingFunction } from "./data/rpc";
import { diceOutcome } from "./domain/character";
import { log } from "./logger";
import type { Table, TableEvent } from "./types";

/**
 * The journal of the tables, live (questionnaires 63 and 67, migration 0010): the site reads it again every few
 * seconds, announces to the user what the others did at their tables (the dice of the sheets, the rises of level,
 * the evolutions, the heals) and notes it in the journal of the site. The base has no live channel the site could
 * use with its own sessions: reading again is the simplest safe way.
 */

/** How often the journal is read again, in milliseconds. */
export const JOURNAL_POLL_MS = 4000;
/** How long an announcement stays, in milliseconds. */
export const TOAST_MS = 8000;

const text = (value: unknown) => (typeof value === "string" ? value : "");
/** The HP before or after a change: none stored means the Pokémon was, or is, at its full HP. */
const hpValue = (value: unknown) => (typeof value === "number" ? String(value) : "pleins");

/** The moment of a restore point, as the lists show it: « 26/12/2026 à 14:03 ». */
export function restorePointDate(value: unknown): string {
  const date = typeof value === "string" ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return "?";
  return `${date.toLocaleDateString("fr-FR")} à ${date.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;
}

/** What made a restore point, in a few words: « avant l'évolution de Salamèche (Sacha) ». */
export function restoreReasonText(reason: unknown, payload: unknown): string {
  const details = (payload && typeof payload === "object" ? payload : {}) as Record<string, unknown>;
  const who = text(details.characterName) || "un personnage";
  switch (reason) {
    case "evolution":
      return `avant l'évolution de ${text(details.from) || "un Pokémon"} en ${text(details.to) || "?"} (${who})`;
    case "character_added":
      return `avant l'arrivée de ${who} dans la table`;
    case "character_removed":
      return `avant le retrait de ${who} de la table`;
    case "character_deleted":
      return `avant la suppression de ${who}`;
    case "restore":
      return `avant le retour au point du ${restorePointDate(details.pointAt)}`;
    default:
      return "";
  }
}

const restoreReason = (reason: unknown, payload: unknown) => {
  const words = restoreReasonText(reason, payload);
  return words ? ` (${words})` : "";
};

/** What an event says, in a sentence; `master`: the reader leads its table (the HP in numbers are theirs only). */
export function eventText(event: TableEvent, master: boolean): string {
  const payload = event.payload;
  const who = text(payload.characterName) || "Un personnage";
  const from = text(payload.fromTable) ? ` (depuis « ${text(payload.fromTable)} »)` : "";
  switch (event.type) {
    case "dice": {
      const label = text(payload.label) ? ` (${text(payload.label)})` : "";
      return `🎲 ${who} : d${String(payload.sides)}${label} → ${String(payload.value)}${event.secret ? " — en secret" : ""}`;
    }
    case "level_up": {
      const pokemon = Array.isArray(payload.pokemon) ? payload.pokemon as Array<{ label?: unknown; level?: unknown }> : [];
      const levels = pokemon.map((item) => `${text(item.label)} niv. ${String(item.level)}`).join(", ");
      // A game master brings it down by one, or takes back a rise (migration 0010).
      if (payload.delta === -1) {
        return `⬇️ L'équipe de ${who} redescend d'un niveau${payload.undoes ? " (montée annulée)" : ""} : ${levels}${from}`;
      }
      return `⬆️ L'équipe de ${who} monte d'un niveau : ${levels}${from}${payload.undone ? " — annulée" : ""}`;
    }
    case "level":
      return `📏 ${text(payload.label) || "Un Pokémon"} (${who}) passe du niveau ${String(payload.from)} au niveau ${String(payload.to)}${from}`;
    case "evolution":
      return `✨ ${text(payload.from) || "Un Pokémon"} (${who}) évolue en ${text(payload.to) || "?"}${from}`;
    case "heal":
      return `💖 L'équipe de ${who} est soignée${from}`;
    case "heal_table": {
      const count = typeof payload.count === "number" ? payload.count : 0;
      return `💖 Toute la table est soignée (${count} personnage${count > 1 ? "s" : ""})`;
    }
    case "restore":
      return `⏪ La table revient à son point de restauration du ${restorePointDate(payload.pointAt)}${restoreReason(payload.reason, payload.point)}`;
    case "hp":
      return master && ("from" in payload || "to" in payload)
        ? `❤️ ${text(payload.label)} (${who}) : PV ${hpValue(payload.from)} → ${hpValue(payload.to)}${from}`
        : `❤️ Le meneur a changé les PV de ${text(payload.label)} (${who})${from}`;
    default:
      return "Événement inconnu";
  }
}

/** A roll of the 🌟 of a sheet that came out shiny (777): it is announced on a rainbow (decision of 26/12/2026). */
export function isShinyRoll(event: TableEvent): boolean {
  return event.type === "dice" && diceOutcome(event.payload.sides, event.payload.value, event.payload.label) === "shiny";
}

export interface EventToast {
  key: number;
  tableName: string;
  text: string;
  /** A shiny rolled on a sheet: on a rainbow. */
  rainbow?: boolean;
}

/**
 * Reads the journal of the tables of the user again and again while the page is shown. The first reading only notes
 * where the journal is; what comes after from others is announced and noted in the journal of the site. `version`
 * grows with each new event, for the pages that show what changed. Stops quietly when the base has no journal yet.
 */
export function useTableEvents(adapter: GameAdapter, userId: string, tables: Table[], masterOf: (tableId: string) => boolean, enabled: boolean) {
  const [toasts, setToasts] = useState<EventToast[]>([]);
  const [version, setVersion] = useState(0);
  const [missing, setMissing] = useState(false);
  const context = useRef({ tables, masterOf });
  context.current = { tables, masterOf };

  useEffect(() => {
    if (!enabled) return;
    let after: number | null = null;
    let stopped = false;
    let timer: number | undefined;
    const schedule = () => { if (!stopped) timer = window.setTimeout(() => { void tick(); }, JOURNAL_POLL_MS); };
    async function tick() {
      if (document.visibilityState === "hidden" && after !== null) { schedule(); return; }
      try {
        const events = await adapter.listTableEvents(after ?? 0, null);
        if (stopped) return;
        const last = events.reduce((most, event) => Math.max(most, event.id ?? 0), after ?? 0);
        if (after !== null && events.length > 0) {
          const { tables: known, masterOf: leads } = context.current;
          const fromOthers = events.filter((event) => event.authorId !== userId && event.id !== null);
          const shown = fromOthers.map((event) => ({
            key: event.id as number,
            tableName: known.find((table) => table.id === event.tableId)?.name ?? "Table",
            text: eventText(event, event.tableId !== null && leads(event.tableId)),
            rainbow: isShinyRoll(event),
          }));
          shown.forEach((toast) => log("info", `${toast.tableName} — ${toast.text}`));
          if (shown.length) setToasts((current) => [...current, ...shown].slice(-5));
          setVersion((count) => count + 1);
        }
        after = last;
      } catch (caught) {
        if (isMissingFunction(caught)) { setMissing(true); return; }
      }
      schedule();
    }
    void tick();
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [adapter, userId, enabled]);

  // Each announcement goes after a few seconds.
  useEffect(() => {
    if (!toasts.length) return;
    const timer = window.setTimeout(() => setToasts((current) => current.slice(1)), TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [toasts]);

  return { toasts, version, missing, dismiss: (key: number) => setToasts((current) => current.filter((toast) => toast.key !== key)) };
}

/** The announcements, in a corner, read out by screen readers without taking the focus. */
export function TableEventToasts({ toasts, onDismiss }: { toasts: EventToast[]; onDismiss: (key: number) => void }) {
  return (
    <div className="event-toasts" role="status" aria-live="polite" aria-label="Annonces des tables">
      {toasts.map((toast) => (
        <div key={toast.key} className={`event-toast${toast.rainbow ? " rainbow" : ""}`}>
          <span className="event-toast-table">{toast.tableName}</span>
          <span>{toast.text}</span>
          <button type="button" className="event-toast-close" aria-label="Fermer l'annonce" onClick={() => onDismiss(toast.key)}><CloseIcon /></button>
        </div>
      ))}
    </div>
  );
}
