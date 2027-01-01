import { useState, type CSSProperties, type KeyboardEvent } from "react";
import type { GameAdapter } from "../data/gameAdapter";
import { barPlace, clockAt, clockDay, clockHour, clockLabel, DAWN, DAY_STARTS, durationLabel, DUSK, LAST_CLOCK, nextClock } from "../domain/rules/clock";
import { log } from "../logger";
import type { ClockOffer, Table } from "../types";
import "./clock.css";

/**
 * The bar of the hour of a table, over what is played at it (DOCUMENT_CODAGE.md, section 2; decisions of 31/12/2026): the day at the
 * left, from 6 h on, the night at the right, and a cursor at the hour it is. A game master sets it: a click on one of the 24 points, or
 * on the hour written under the bar; there, they also say when the game day changes: at midnight, or when the day breaks (decision of
 * 01/01/2027). After a fight or a rest at the camp, a small mark under the bar proposes the time to let go by; it may be refused, and
 * nothing waits for it.
 */

/** The 24 hours in the order of the bar: from 6 h to 5 h. */
const HOURS = Array.from({ length: 24 }, (_, index) => (DAWN + index) % 24);
const LAST_DAY = clockDay(LAST_CLOCK);
const isDay = (hour: number) => hour >= DAWN && hour < DUSK;
/** The hours the bar draws, and what happens then. */
const MARKS: Readonly<Partial<Record<number, { emoji: string; name: string }>>> = {
  6: { emoji: "🌅", name: "le jour se lève" }, 12: { emoji: "☀️", name: "midi" }, 18: { emoji: "🌇", name: "la nuit tombe" }, 0: { emoji: "🌙", name: "minuit" },
};
const AFTER: Readonly<Record<ClockOffer["reason"], string>> = { battle: "Après le combat", camp: "Après le repos au camp", zone: "Après le trajet" };

/** Where an hour is on the bar. */
const placed = (clock: number) => ({ "--at": barPlace(clock) }) as CSSProperties;

/** The arrows go from a point to the next: only one of the 24 is on the way of the Tab key. */
function walk(event: KeyboardEvent<HTMLElement>) {
  const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
  if (step === 0) return;
  event.preventDefault();
  const points = [...event.currentTarget.querySelectorAll("button")];
  points[(points.findIndex((point) => point === document.activeElement) + step + points.length) % points.length]?.focus();
}

export function ClockBar({ adapter, table, master, onChanged }: {
  adapter: GameAdapter;
  table: Table;
  master: boolean;
  /** The tables are to be read again, with what follows the hour. */
  onChanged: () => Promise<void> | void;
}) {
  const { clock, dayStart = 0 } = table;
  /** The hour a game master is choosing; null: none. */
  const [chosen, setChosen] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (clock === undefined) {
    return master ? <section className="panel clock-bar" aria-label="Heure de la table"><p className="hint">🕒 L'heure de la table attend la mise à jour de la base (migration 0026).</p></section> : null;
  }

  const change = async (action: () => Promise<Table>, done: string) => {
    setError("");
    setBusy(true);
    try {
      await action();
      log("action", `🕒 « ${table.name} » : ${done}`);
      await onChanged();
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Changement d'heure impossible.");
      return false;
    } finally {
      setBusy(false);
    }
  };
  /** The hour from now on; null: it stays, and the time proposed goes away. */
  const set = async (next: number | null) => {
    if (await change(() => adapter.setTableClock(table.id, next), next === null ? "l'heure ne change pas" : clockLabel(next, dayStart))) setChosen(null);
  };

  /** The 24 hours in the order of a game day, for the choice of one: from the hour it changes at. */
  const dayHours = Array.from({ length: 24 }, (_, index) => (dayStart + index) % 24);
  const offer = master ? table.clockOffer ?? null : null;
  const offered = offer && Math.min(LAST_CLOCK, clock + offer.minutes);
  const gap = chosen === null ? 0 : chosen - clock;
  return (
    <section className="panel clock-bar" aria-label="Heure de la table">
      <div className="clock-track">
        <div className="clock-hours" role={master ? "group" : undefined} aria-label={master ? "Choisir l'heure" : undefined} aria-hidden={!master || undefined} onKeyDown={master ? walk : undefined}>
          {HOURS.map((hour) => {
            const mark = MARKS[hour];
            const title = mark ? `${hour} h : ${mark.name}` : `${hour} h`;
            return master ? (
              <button
                key={hour} type="button" className="clock-point" style={placed(clockAt(1, hour))} title={title} aria-label={title} tabIndex={hour === clockHour(clock) ? 0 : -1}
                onClick={() => setChosen(nextClock(clock, hour))}
              >{mark?.emoji}</button>
            ) : <span key={hour} className="clock-point" style={placed(clockAt(1, hour))} title={title}>{mark?.emoji}</span>;
          })}
          {chosen !== null && <i className="clock-cursor is-chosen" style={placed(chosen)} aria-hidden="true" />}
          <i className="clock-cursor" style={placed(clock)} aria-hidden="true" />
        </div>
      </div>
      <div className="clock-line">
        {master ? (
          <button type="button" className="link-button clock-now" title="Choisir une autre heure" aria-expanded={chosen !== null} onClick={() => setChosen((open) => (open === null ? clock : null))}>🕒 {clockLabel(clock, dayStart)}</button>
        ) : <strong className="clock-now">🕒 {clockLabel(clock, dayStart)}</strong>}
        {offer && offered !== null && (
          <span className="clock-offer" role="group" aria-label={`${AFTER[offer.reason]} : avancer l'heure ?`}>
            <button type="button" className="secondary" disabled={busy} title={`${AFTER[offer.reason]} : ${clockLabel(offered, dayStart)}`} onClick={() => void set(offered)}>⏩ +{durationLabel(offer.minutes)}</button>
            <button
              type="button" className="link-button clock-offer-no" disabled={busy} aria-label="Ne pas avancer l'heure"
              title={`Ne pas avancer l'heure${offer.reason === "camp" ? " : les personnages au camp jouent de nouveau" : ""}`} onClick={() => void set(null)}
            >✕</button>
          </span>
        )}
      </div>
      {chosen !== null && (
        <form
          className="clock-choice" aria-label="Changer l'heure" onKeyDown={(event) => { if (event.key === "Escape") setChosen(null); }}
          onSubmit={(event) => { event.preventDefault(); if (gap !== 0) void set(chosen); }}
        >
          <label>Jour{" "}
            <input
              type="number" min={1} max={LAST_DAY} value={clockDay(chosen, dayStart)}
              onChange={(event) => setChosen(clockAt(Math.max(1, Math.min(LAST_DAY, Math.floor(Number(event.target.value) || 1))), clockHour(chosen), dayStart))}
            />
          </label>
          <label>Heure{" "}
            <select value={clockHour(chosen)} onChange={(event) => setChosen(clockAt(clockDay(chosen, dayStart), Number(event.target.value), dayStart))}>
              {dayHours.map((hour) => <option key={hour} value={hour}>{isDay(hour) ? "☀️" : "🌙"} {hour} h</option>)}
            </select>
          </label>
          <span className="hint">{gap === 0 ? "l'heure actuelle" : gap > 0 ? `dans ${durationLabel(gap)}` : `${durationLabel(gap)} plus tôt`}</span>
          <button type="submit" className="primary" disabled={busy || gap === 0}>Mettre à cette heure</button>
          <button type="button" className="secondary" onClick={() => setChosen(null)}>Annuler</button>
        </form>
      )}
      {chosen !== null && (
        <label className="clock-day-start" title="Le numéro du jour augmente à cette heure, et le repas de camping du jour rend de nouveau des PV">Changement du jour de jeu{" "}
          <select disabled={busy} value={dayStart} onChange={(event) => { const hour = Number(event.target.value); void change(() => adapter.setTableDayStart(table.id, hour), `changement du jour de jeu : ${DAY_STARTS[hour]}`); }}>
            {Object.entries(DAY_STARTS).map(([hour, label]) => <option key={hour} value={hour}>{label}</option>)}
          </select>
        </label>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}
