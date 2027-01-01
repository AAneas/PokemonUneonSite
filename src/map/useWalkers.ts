import { useCallback, useEffect, useRef, useState } from "react";
import { reducedMotion } from "../components/reducedMotion";
import { pathTo, sameSpot, type ZoneMap } from "../domain/map/zoneMap";
import type { MapSpot } from "../types";

/** How long a step lasts, in milliseconds: also in map.css, where a character slides from a tile to the next. */
export const STEP_MS = 150;
/** Farther than that, in steps, nobody is seen walking: they are there at once. */
const FAR = 40;

interface Walk {
  /** The tiles still to come; none: it slides onto the last one, then the walk is over. */
  path: MapSpot[];
  /** The user makes this one walk: what the base says of it waits until it stops. */
  own?: boolean;
  /** Called on each tile; true: it stops there. */
  onStep?: (spot: MapSpot) => boolean;
  /** Where it stopped. */
  onEnd?: (spot: MapSpot) => void;
}

/**
 * The characters that walk on the map, a tile at a time. `placed` says where each one is, by what the base knows: when it changes they
 * walk there, or are there at once when it is far, when no way leads there, or when the user asks for less motion. `walk` makes one of
 * them walk at once, before the base knows it.
 */
export function useWalkers(map: ZoneMap | null, placed: ReadonlyMap<string, MapSpot>) {
  /** Where they are seen, and on which map: on another one, they are where they are placed at once. */
  const [seen, setSeen] = useState<{ map: ZoneMap | null; spots: ReadonlyMap<string, MapSpot> }>({ map, spots: placed });
  const [walking, setWalking] = useState<ReadonlySet<string>>(new Set());
  const at = useRef(new Map(placed));
  const walks = useRef(new Map<string, Walk>());
  const timer = useRef<number | undefined>(undefined);
  const ground = useRef(map);

  const publish = useCallback(() => {
    setSeen({ map: ground.current, spots: new Map(at.current) });
    setWalking((before) => {
      const now = [...walks.current.keys()];
      return before.size === now.length && now.every((id) => before.has(id)) ? before : new Set(now);
    });
  }, []);
  const rest = () => {
    window.clearInterval(timer.current);
    timer.current = undefined;
  };
  const step = useCallback(() => {
    const ended: Array<() => void> = [];
    for (const [id, walk] of [...walks.current]) {
      const next = walk.path.shift();
      if (next) {
        at.current.set(id, next);
        if (walk.onStep?.(next) === true) walk.path = [];
        continue;
      }
      walks.current.delete(id);
      const here = at.current.get(id);
      if (here && walk.onEnd) ended.push(() => walk.onEnd!(here));
    }
    if (walks.current.size === 0) rest();
    publish();
    ended.forEach((end) => end());
  }, [publish]);
  const go = useCallback(() => {
    if (walks.current.size === 0 || timer.current !== undefined) return;
    timer.current = window.setInterval(step, STEP_MS);
    step();
  }, [step]);

  useEffect(() => rest, []);
  useEffect(() => {
    // Another map: nobody walks from one to the other.
    const moved = ground.current !== map;
    ground.current = map;
    if (moved) {
      walks.current.clear();
      at.current.clear();
    }
    for (const id of [...at.current.keys()]) {
      if (placed.has(id)) continue;
      at.current.delete(id);
      walks.current.delete(id);
    }
    for (const [id, spot] of placed) {
      const here = at.current.get(id);
      const walk = walks.current.get(id);
      if (walk?.own) continue;
      const bound = walk?.path.at(-1) ?? here;
      if (bound && sameSpot(bound, spot)) continue;
      const path = here && map && !reducedMotion() ? pathTo(map, here, spot) : [];
      if (path.length > 0 && path.length <= FAR && sameSpot(path[path.length - 1], spot)) walks.current.set(id, { path });
      else {
        walks.current.delete(id);
        at.current.set(id, spot);
      }
    }
    publish();
    go();
  }, [map, placed, publish, go]);

  const walk = useCallback((id: string, path: readonly MapSpot[], { onStep, onEnd }: Pick<Walk, "onStep" | "onEnd"> = {}) => {
    if (path.length === 0) return;
    const one: Walk = { path: [...path], own: true, onStep, onEnd };
    if (!reducedMotion()) {
      walks.current.set(id, one);
      go();
      publish();
      return;
    }
    // Every tile counts, seen or not.
    let here = path[0];
    for (const spot of path) {
      here = spot;
      if (onStep?.(spot) === true) break;
    }
    walks.current.delete(id);
    at.current.set(id, here);
    publish();
    onEnd?.(here);
  }, [go, publish]);

  return { shown: seen.map === map ? seen.spots : placed, walking, walk };
}
