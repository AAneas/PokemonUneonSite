import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ZoneMap } from "../domain/map/zoneMap";
import type { MapSpot } from "../types";
import { STEP_MS, useWalkers } from "./useWalkers";

const field: ZoneMap = { width: 60, height: 8, rows: Array.from({ length: 8 }, () => ".".repeat(60)), places: [], arrivals: {} };
const walled: ZoneMap = { ...field, rows: field.rows.map((row) => `${row.slice(0, 10)}~${row.slice(11)}`) };
const spots = (x: number, y = 1) => new Map([["iris", { x, y }]]);

describe("the characters that walk on the map", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  const open = (placed: ReadonlyMap<string, MapSpot>, map: ZoneMap = field) => renderHook((props: { map: ZoneMap | null; placed: ReadonlyMap<string, MapSpot> }) => useWalkers(props.map, props.placed), { initialProps: { map, placed } });
  const later = (steps: number) => act(() => { vi.advanceTimersByTime(steps * STEP_MS); });
  const where = ({ result }: ReturnType<typeof open>) => result.current.shown.get("iris");

  it("go a tile at a time to where the base says they are", () => {
    const page = open(spots(1));
    expect(where(page)).toEqual({ x: 1, y: 1 });
    page.rerender({ map: field, placed: spots(4) });
    expect(where(page)).toEqual({ x: 2, y: 1 });
    expect(page.result.current.walking.has("iris")).toBe(true);
    later(1);
    expect(where(page)).toEqual({ x: 3, y: 1 });
    later(1);
    expect(where(page)).toEqual({ x: 4, y: 1 });
    // It still slides onto the last one.
    expect(page.result.current.walking.has("iris")).toBe(true);
    later(1);
    expect(page.result.current.walking.has("iris")).toBe(false);
    later(5);
    expect(where(page)).toEqual({ x: 4, y: 1 });
  });

  it("are there at once when it is far, when no way leads there, and on another map", () => {
    const page = open(spots(1));
    page.rerender({ map: field, placed: spots(55) });
    expect(where(page)).toEqual({ x: 55, y: 1 });
    page.rerender({ map: walled, placed: spots(2) });
    expect(where(page)).toEqual({ x: 2, y: 1 });
    page.rerender({ map: walled, placed: spots(12) });
    expect(where(page)).toEqual({ x: 12, y: 1 });
    page.rerender({ map: field, placed: spots(14) });
    expect(where(page)).toEqual({ x: 14, y: 1 });
    page.rerender({ map: field, placed: new Map() });
    expect(where(page)).toBeUndefined();
  });

  it("walk for the user before the base knows it, and are not called back meanwhile", () => {
    const page = open(spots(1));
    const [onStep, onEnd] = [vi.fn(() => false), vi.fn()];
    act(() => page.result.current.walk("iris", [{ x: 1, y: 2 }, { x: 1, y: 3 }], { onStep, onEnd }));
    expect(where(page)).toEqual({ x: 1, y: 2 });
    // The base, read meanwhile, still says where it was.
    page.rerender({ map: field, placed: new Map(spots(1)) });
    expect(where(page)).toEqual({ x: 1, y: 2 });
    later(1);
    expect(onEnd).not.toHaveBeenCalled();
    later(1);
    expect(onStep.mock.calls).toEqual([[{ x: 1, y: 2 }], [{ x: 1, y: 3 }]]);
    expect(onEnd).toHaveBeenCalledExactlyOnceWith({ x: 1, y: 3 });
  });

  it("stop where a step says so, and go on at once with the next walk", () => {
    const page = open(spots(1));
    const ends: MapSpot[] = [];
    act(() => page.result.current.walk("iris", [{ x: 2, y: 1 }, { x: 3, y: 1 }, { x: 4, y: 1 }], {
      onStep: (spot) => spot.x === 3,
      onEnd: (spot) => { ends.push(spot); page.result.current.walk("iris", [{ x: 3, y: 2 }], { onEnd: (next) => ends.push(next) }); },
    }));
    later(1);
    expect(where(page)).toEqual({ x: 3, y: 1 });
    later(1);
    expect(where(page)).toEqual({ x: 3, y: 2 });
    later(1);
    expect(ends).toEqual([{ x: 3, y: 1 }, { x: 3, y: 2 }]);
  });

  it("are there at once for who wants less motion, each tile counting all the same", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const page = open(spots(1));
    page.rerender({ map: field, placed: spots(6) });
    expect(where(page)).toEqual({ x: 6, y: 1 });
    const [onStep, onEnd] = [vi.fn((spot: MapSpot) => spot.x === 8), vi.fn()];
    act(() => page.result.current.walk("iris", [{ x: 7, y: 1 }, { x: 8, y: 1 }, { x: 9, y: 1 }], { onStep, onEnd }));
    expect(onStep).toHaveBeenCalledTimes(2);
    expect(onEnd).toHaveBeenCalledExactlyOnceWith({ x: 8, y: 1 });
    expect(where(page)).toEqual({ x: 8, y: 1 });
  });
});
