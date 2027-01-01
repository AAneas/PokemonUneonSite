import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GameAdapter } from "../data/gameAdapter";
import { siteMap } from "../data/maps";
import type { SavedZoneMap, TableMap } from "../types";
import { useTableMap } from "./useTableMap";

// The map of the zone as the page of a table reads it: that of the site, or the one its game masters changed, with its own version.

const SIDE = 8;
const ground = (char: string) => ({ rows: Array.from({ length: SIDE }, () => char.repeat(SIDE)) });
const places: TableMap = { zone: "V1", visited: ["V1"], cameFrom: null, weather: null, masterOnline: true, mapVersion: 0, places: [], fighting: [] };

describe("the map of a zone, as the page of a table reads it", () => {
  afterEach(cleanup);

  /** A base whose last version of the map is `version`; each map asked waits for `answer`. */
  function base(version: number) {
    const now = { version };
    let answer: (saved: Omit<SavedZoneMap, "zone">) => void = () => undefined;
    const zoneMap = vi.fn((_table: string, zone: string) => new Promise<SavedZoneMap>((resolve) => { answer = (saved) => resolve({ zone, ...saved }); }));
    const adapter = { tableMap: async () => ({ ...places, mapVersion: now.version }), zoneMap } as unknown as GameAdapter;
    const { result } = renderHook(() => useTableMap(adapter, "table", ""));
    return { now, zoneMap, result, answer: (saved: Omit<SavedZoneMap, "zone">) => act(async () => { answer(saved); }) };
  }

  it("is that of the site while nobody changed it, and asks for no other", async () => {
    const { result, zoneMap } = base(0);
    await waitFor(() => expect(result.current.map).toBe(siteMap("V1")));
    expect(result.current.version).toBe(0);
    expect(zoneMap).not.toHaveBeenCalled();
  });

  it("keeps the version of the map it gives, while a newer one is on its way", async () => {
    const { now, result, answer } = base(1);
    await waitFor(() => expect(result.current.state?.mapVersion).toBe(1));
    expect(result.current.map).toBeNull();
    await answer({ version: 1, map: ground("~") });
    expect([result.current.version, result.current.map?.rows[0]]).toEqual([1, "~".repeat(SIDE)]);
    now.version = 2;
    act(() => result.current.again());
    await waitFor(() => expect(result.current.state?.mapVersion).toBe(2));
    // Who opens the editor now has the first one: saved, it would not write over the second one without saying so.
    expect([result.current.version, result.current.map?.rows[0]]).toEqual([1, "~".repeat(SIDE)]);
    await answer({ version: 2, map: ground("T") });
    expect([result.current.version, result.current.map?.rows[0]]).toEqual([2, "T".repeat(SIDE)]);
  });

  it("gives that of the site when the game masters came back to it, or when what the base keeps is no map", async () => {
    const back = base(3);
    await waitFor(() => expect(back.result.current.state?.mapVersion).toBe(3));
    await back.answer({ version: 3, map: null });
    expect([back.result.current.version, back.result.current.map, back.result.current.broken]).toEqual([3, siteMap("V1"), false]);
    const broken = base(4);
    await waitFor(() => expect(broken.result.current.state?.mapVersion).toBe(4));
    await broken.answer({ version: 4, map: { rows: 12 } });
    expect([broken.result.current.version, broken.result.current.map, broken.result.current.broken]).toEqual([4, siteMap("V1"), true]);
  });
});
