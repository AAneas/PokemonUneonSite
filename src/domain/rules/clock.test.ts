import { describe, expect, it } from "vitest";
import {
  barPlace, clockAt, clockDay, clockHour, clockLabel, DAY, durationLabel, HOUR, hourLabel, isNight, LAST_CLOCK, momentOf, nextClock, startClock,
} from "./clock";

describe("The clock of a table", () => {
  it("starts in the morning of the day 1, at 14 h for the first prologue", () => {
    expect(clockLabel(startClock("campagne"))).toBe("Jour 1, 7 h");
    expect(clockLabel(startClock("prologue1"))).toBe("Jour 1, 14 h");
    expect(clockLabel(startClock("prologue2"))).toBe("Jour 1, 7 h");
    expect(clockLabel(startClock())).toBe("Jour 1, 7 h");
  });

  it("has its day from 6 h to 18 h, and its night until 6 h", () => {
    const nights = Array.from({ length: 24 }, (_, hour) => hour).filter((hour) => isNight(clockAt(1, hour)));
    expect(nights).toEqual([0, 1, 2, 3, 4, 5, 18, 19, 20, 21, 22, 23]);
    expect([momentOf(clockAt(2, 17)), momentOf(clockAt(2, 18))]).toEqual(["jour", "nuit"]);
    expect([isNight(6 * HOUR - 1), isNight(6 * HOUR), isNight(18 * HOUR - 1), isNight(18 * HOUR)]).toEqual([true, false, false, true]);
  });

  it("changes its game day at midnight, or when the day breaks", () => {
    expect(clockAt(1, 0)).toBe(0);
    expect(clockLabel(clockAt(1, 23) + HOUR)).toBe("Jour 2, 0 h");
    expect(clockLabel(clockAt(1, 23) + HOUR, 6)).toBe("Jour 1, 0 h");
    expect(clockLabel(clockAt(2, 2), 6)).toBe("Jour 1, 2 h");
    expect(clockLabel(clockAt(2, 6), 6)).toBe("Jour 2, 6 h");
    // Before it first changes, it is the day 1 already.
    expect(clockLabel(clockAt(1, 2), 6)).toBe("Jour 1, 2 h");
    for (const dayStart of [0, 6]) for (let hour = 0; hour < 24; hour += 1) {
      expect([clockDay(clockAt(5, hour, dayStart), dayStart), clockHour(clockAt(5, hour, dayStart))]).toEqual([5, hour]);
    }
    expect(clockDay(DAY - 1)).toBe(1);
    expect(clockDay(DAY)).toBe(2);
    expect([clockDay(LAST_CLOCK), clockHour(LAST_CLOCK)]).toEqual([1000, 23]);
  });

  it("places the hours on the bar from 6 h on", () => {
    expect([6, 18, 0, 5].map((hour) => barPlace(clockAt(2, hour)) * 24)).toEqual([0, 12, 18, 23]);
  });

  it("finds the next time it is an hour", () => {
    expect(nextClock(clockAt(3, 14), 20)).toBe(clockAt(3, 20));
    expect(nextClock(clockAt(3, 14), 2)).toBe(clockAt(4, 2));
    expect(nextClock(clockAt(3, 14), 9)).toBe(clockAt(4, 9));
    expect(nextClock(clockAt(3, 14), 14)).toBe(clockAt(4, 14));
  });

  it("writes an hour and a duration", () => {
    expect(hourLabel(clockAt(1, 9) + 5)).toBe("9 h 05");
    expect(durationLabel(8 * HOUR)).toBe("8 h");
    expect(durationLabel(DAY)).toBe("1 jour");
    expect(durationLabel(2 * DAY + 90)).toBe("2 jours et 1 h 30");
    expect(durationLabel(-3 * HOUR)).toBe("3 h");
  });
});
