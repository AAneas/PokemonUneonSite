import { useCallback, useEffect, useRef, useState } from "react";
import type { GameAdapter } from "../data/gameAdapter";
import { siteMap } from "../data/maps";
import { isMissingFunction } from "../data/rpc";
import { readZoneMap, type ZoneMap } from "../domain/map/zoneMap";
import { logError } from "../logger";
import { FIGHT_POLL_MS, repeat, type Repeated } from "../polling";
import type { TableMap } from "../types";

/** The places are read again twice less often when nothing changed for a minute. */
const CALM_MS = 60_000;

/**
 * The map of the zone a table is in, read again and again: who is where, the weather, the zones visited, and the map itself, that of
 * the site or the one its game masters changed. `wanted`: when it changes, it is read again at once.
 */
export function useTableMap(adapter: GameAdapter, tableId: string, wanted: string) {
  const [state, setState] = useState<TableMap | null>(null);
  /** The base does not know the maps yet (migration 0028). */
  const [missing, setMissing] = useState(false);
  /** The map of the table, when it is not that of the site; `broken`: what the base keeps of it is not a map. */
  const [own, setOwn] = useState<{ zone: string; version: number; map: ZoneMap; broken?: boolean } | null>(null);
  const reader = useRef<Repeated | null>(null);
  /** Counts the changes sent, at their start and at their end: what was read meanwhile may be older. */
  const writes = useRef(0);
  const changed = useRef(0);
  const text = useRef("");

  const receive = useCallback((found: TableMap) => {
    const now = JSON.stringify(found);
    if (now === text.current) return;
    text.current = now;
    changed.current = Date.now();
    setState(found);
  }, []);
  useEffect(() => {
    if (missing) return undefined;
    let current = true;
    const repeated = repeat(async () => {
      const before = writes.current;
      try {
        const found = await adapter.tableMap(tableId);
        if (current && writes.current === before) receive(found);
      } catch (caught) {
        if (current && isMissingFunction(caught)) setMissing(true);
      }
    }, () => (Date.now() - changed.current < CALM_MS ? FIGHT_POLL_MS : 2 * FIGHT_POLL_MS));
    reader.current = repeated;
    return () => { current = false; repeated.stop(); };
  }, [adapter, tableId, missing, receive]);
  const again = useCallback(() => reader.current?.again(), []);
  const asked = useRef(wanted);
  useEffect(() => {
    if (asked.current === wanted) return;
    asked.current = wanted;
    again();
  }, [wanted, again]);

  const zone = state?.zone ?? null;
  const mapVersion = state?.mapVersion ?? 0;
  const kept = own?.zone === zone ? own : null;
  const known = useRef(own);
  known.current = own;
  useEffect(() => {
    if (zone === null || mapVersion === 0 || (known.current?.zone === zone && known.current.version === mapVersion)) return undefined;
    let current = true;
    adapter.zoneMap(tableId, zone).then((saved) => {
      if (current) setOwn({ zone, version: saved.version, map: saved.map === null ? siteMap(zone) : readZoneMap(saved.map) });
    }).catch((caught: unknown) => {
      logError("Carte de zone illisible", caught);
      if (current) setOwn({ zone, version: mapVersion, map: siteMap(zone), broken: true });
    });
    return () => { current = false; };
  }, [adapter, tableId, zone, mapVersion]);

  return {
    state,
    missing,
    map: zone === null ? null : mapVersion === 0 ? siteMap(zone) : kept?.map ?? null,
    /** That of `map`: a newer one may still be on its way. */
    version: mapVersion === 0 ? 0 : kept?.version ?? 0,
    broken: kept?.broken === true,
    /** Reads the places again at once. */
    again,
    receive,
    /** A game master just saved this map. */
    keepMap: useCallback((saved: { zone: string; version: number; map: ZoneMap }) => setOwn(saved), []),
    /** Sends a change: what the base said before it does not come back over it. */
    writing: useCallback(async <T,>(action: () => Promise<T>): Promise<T> => {
      writes.current += 1;
      try {
        return await action();
      } finally {
        writes.current += 1;
      }
    }, []),
  };
}
