import { useCallback, useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from "react";
import { reducedMotion } from "../components/reducedMotion";
import type { MapSpot } from "../types";

/** How far the mouse goes before it drags the ground instead of clicking on it, in pixels. */
const DRAG_FROM = 6;

/**
 * What shows of a map larger than its frame: by default it follows `spot`; scrolled by hand (the wheel, a finger, the mouse that drags
 * the ground), it stays there until `follow` (DOCUMENT_CODAGE.md, §10). `columns`: how many tiles wide the map is; `scene`: what makes
 * the view jump rather than slide, such as another zone.
 */
export function useMapScroll(view: RefObject<HTMLDivElement | null>, { spot, columns, scene }: { spot: MapSpot | null; columns: number; scene: string }) {
  const [following, setFollowing] = useState(true);
  const held = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  /** The mouse just dragged the ground: the click that ends it is not one. */
  const dragged = useRef(false);
  const seen = useRef("");

  /** The side of a tile on the page; 0 where nothing is laid out. */
  const tileSize = useCallback(() => (view.current?.querySelector(".terrain-ground")?.clientWidth ?? 0) / columns, [view, columns]);
  const x = spot?.x;
  const y = spot?.y;
  useLayoutEffect(() => {
    const element = view.current;
    const tile = tileSize();
    if (!element || !tile || !following || x === undefined || y === undefined) return;
    const jump = seen.current !== scene || reducedMotion();
    seen.current = scene;
    element.scrollTo?.({ left: (x + 0.5) * tile - element.clientWidth / 2, top: (y + 0.5) * tile - element.clientHeight / 2, behavior: jump ? "auto" : "smooth" });
  }, [view, tileSize, following, x, y, scene]);

  const look = useCallback(() => setFollowing(false), []);
  const release = () => { held.current = null; };
  return {
    following,
    follow: useCallback(() => setFollowing(true), []),
    /** True once after the ground was dragged: to leave its click aside. */
    wasDragged: () => {
      const was = dragged.current;
      dragged.current = false;
      return was;
    },
    handlers: {
      onWheel: look,
      onTouchMove: look,
      onPointerDown(event: PointerEvent<HTMLDivElement>) {
        dragged.current = false;
        // A finger scrolls by itself; the scroll bar, and the buttons of the map, are not the ground.
        if (event.pointerType === "touch" || event.button !== 0 || event.target === event.currentTarget || (event.target as Element).closest("button, .terrain-menu")) return;
        held.current = { x: event.clientX, y: event.clientY, left: event.currentTarget.scrollLeft, top: event.currentTarget.scrollTop };
      },
      onPointerMove(event: PointerEvent<HTMLDivElement>) {
        if (!held.current) return;
        const [dx, dy] = [event.clientX - held.current.x, event.clientY - held.current.y];
        if (!dragged.current && Math.hypot(dx, dy) < DRAG_FROM) return;
        if (!dragged.current) {
          dragged.current = true;
          event.currentTarget.setPointerCapture?.(event.pointerId);
          look();
        }
        event.currentTarget.scrollLeft = held.current.left - dx;
        event.currentTarget.scrollTop = held.current.top - dy;
      },
      onPointerUp: release,
      onPointerCancel: release,
      onLostPointerCapture: release,
    },
  };
}
