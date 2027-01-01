import type { Scenario } from "../../types";

/**
 * The clock of a table (V0, step 5): the minutes since midnight of its first game day. It is day from 6 h to 18 h, night the rest
 * (decision of 31/12/2026). The game day changes at midnight, or at 6 h if its game masters say so (`dayStart`; decision of
 * 01/01/2027). The migration 0026 does the same in the database (`start_clock`, `clock_night`, `clock_day`).
 */
export const HOUR = 60;
export const DAY = 24 * HOUR;
/** The hour the day breaks at, where the bar of the hour starts, and the one the night falls at. */
export const DAWN = 6;
export const DUSK = 18;
/** The hours the game day may change at, and their names. */
export const DAY_STARTS: Readonly<Record<number, string>> = { 0: "Minuit", [DAWN]: "Début de la journée (6 h)" };
/** The last minute of the day 1000. */
export const LAST_CLOCK = 1000 * DAY - 1;

/** The half of the day, as the encounters and the evolutions name it. */
export type Moment = "jour" | "nuit";

/**
 * What made the site propose more time (`Table.clockOffer`), and how much: an hour after a fight or a change of zone, eight after a rest
 * at the camp. They do not add up: the longest wins.
 */
export const OFFER_MINUTES = { battle: HOUR, zone: HOUR, camp: 8 * HOUR } as const;

/** The hour a table starts at, the day 1, until a game master changes it: 14 h for the first prologue, 7 h for the others (01/01/2027). */
export function startClock(scenario?: Scenario): number {
  return (scenario === "prologue1" ? 14 : 7) * HOUR;
}

export function isNight(clock: number): boolean {
  return clock % DAY < DAWN * HOUR || clock % DAY >= DUSK * HOUR;
}

export function momentOf(clock: number): Moment {
  return isNight(clock) ? "nuit" : "jour";
}

/** The game day, from 1; before it first changes, it is the day 1 already. */
export function clockDay(clock: number, dayStart = 0): number {
  return Math.floor(Math.max(0, clock - dayStart * HOUR) / DAY) + 1;
}

/** The hour on a dial, from 0 to 23. */
export function clockHour(clock: number): number {
  return Math.floor((clock % DAY) / HOUR);
}

/** The clock at this hour of this game day: when it changes at 6 h, 2 h of the day 3 comes after 23 h of the same day. */
export function clockAt(day: number, hour: number, dayStart = 0): number {
  return (hour < dayStart ? day : day - 1) * DAY + hour * HOUR;
}

/** The next time it is this hour. */
export function nextClock(clock: number, hour: number): number {
  const today = Math.floor(clock / DAY) * DAY + hour * HOUR;
  return today > clock ? today : today + DAY;
}

/** Where an hour is on the bar, which starts when the day breaks: from 0 to 1. */
export function barPlace(clock: number): number {
  return ((clock + DAY - DAWN * HOUR) % DAY) / DAY;
}

/** « 14 h », « 14 h 30 ». */
export function hourLabel(clock: number): string {
  const minutes = clock % HOUR;
  return `${clockHour(clock)} h${minutes ? ` ${String(minutes).padStart(2, "0")}` : ""}`;
}

/** « Jour 3, 14 h ». */
export function clockLabel(clock: number, dayStart = 0): string {
  return `Jour ${clockDay(clock, dayStart)}, ${hourLabel(clock)}`;
}

/** How long the clock goes on, or back: « 8 h », « 1 jour et 2 h ». */
export function durationLabel(minutes: number): string {
  const days = Math.floor(Math.abs(minutes) / DAY);
  const rest = Math.abs(minutes) % DAY;
  const hours = `${Math.floor(rest / HOUR)} h${rest % HOUR ? ` ${String(rest % HOUR).padStart(2, "0")}` : ""}`;
  const day = `${days} jour${days > 1 ? "s" : ""}`;
  return days === 0 ? hours : rest === 0 ? day : `${day} et ${hours}`;
}
