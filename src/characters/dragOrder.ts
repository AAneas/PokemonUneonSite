import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";

/**
 * Drags the Pokémon of a team to put them in another order (demand of 28/12/2026): with the mouse, once the pointer has
 * moved a few pixels; with a finger, after a long press (a quick swipe still scrolls the page), or at once from a grip
 * (`data-drag-grip`). What is dragged takes the place of the one under the pointer while it moves; the new order is given
 * when it is dropped. A drag never starts from a field, a list or a button inside (unless the element itself is a button).
 * What scrolls under the pointer follows near its edges. It may also be dropped out of its list (`away`: the team and the PC,
 * demand of 01/01/2027).
 */

/** How far the mouse moves before a drag starts, in pixels. */
const MOUSE_START = 6;
/** How long a finger presses before a drag starts, in milliseconds; how far it may move meanwhile. */
const TOUCH_PRESS = 380;
const TOUCH_SLACK = 10;
/** How near its top or its bottom a list scrolls while something is dragged, in pixels; how far each time, and how often (ms). */
const EDGE = 36;
const EDGE_STEP = 10;
const EDGE_EVERY = 20;
const INSIDE = "input, select, textarea, a, [contenteditable], button, [role='button'], [role='slider'], label";

interface Drag {
  id: string;
  pointerId: number;
  x: number;
  y: number;
  touch: boolean;
  active: boolean;
  timer: number | null;
  order: string[];
  /** Over where it may be dropped out of its list. */
  out: boolean;
  /** Where the pointer is, and what scrolls the lists meanwhile. */
  at: { x: number; y: number };
  scroller: number | null;
}

/** Where a Pokémon may be dropped out of its own list. */
export interface DragAway {
  /** The pointer moved with it: true when it is over that place. */
  move: (id: string, x: number, y: number) => boolean;
  /** Dropped there. */
  drop: (id: string, x: number, y: number) => void;
  /** No longer dragged, wherever it was dropped. */
  end: () => void;
}

/** This point is over the element. */
export function isOver(node: Element | null, x: number, y: number): boolean {
  if (!node) return false;
  const box = node.getBoundingClientRect();
  return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
}

/** This order, with `id` just before `before`, or last. */
export function placedBefore(order: readonly string[], id: string, before: string | null): string[] {
  const next = order.filter((one) => one !== id);
  const at = before === null ? -1 : next.indexOf(before);
  next.splice(at < 0 ? next.length : at, 0, id);
  return next;
}

export interface DragBinding {
  ref: (node: HTMLElement | null) => void;
  onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onClickCapture: (event: MouseEvent<HTMLElement>) => void;
  "data-dragging"?: true;
  "data-draggable"?: true;
}

/** Scrolls what lies under the pointer when it is near its top or its bottom; true when something moved. */
function scrollEdges(x: number, y: number): boolean {
  let node = document.elementFromPoint?.(x, y) ?? null;
  for (; node; node = node.parentElement) {
    if (node.scrollHeight <= node.clientHeight || !/auto|scroll/.test(getComputedStyle(node).overflowY)) continue;
    const { top, bottom } = node.getBoundingClientRect();
    const before = node.scrollTop;
    if (y < top + EDGE) node.scrollTop -= EDGE_STEP;
    else if (y > bottom - EDGE) node.scrollTop += EDGE_STEP;
    if (node.scrollTop !== before) return true;
  }
  return false;
}

const noNativeDrag = (event: Event) => event.preventDefault();

/** `fixed`: the order of the list does not change, it is only dragged away. */
export function useDragOrder(ids: readonly string[], enabled: boolean, onDrop: (order: string[]) => void | Promise<void>, { fixed = false, away }: { fixed?: boolean; away?: DragAway } = {}) {
  const [live, setLive] = useState<string[] | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const nodes = useRef(new Map<string, HTMLElement>());
  const drag = useRef<Drag | null>(null);
  const swallowClick = useRef(false);
  const awayNow = useRef(away);
  awayNow.current = away;
  const key = ids.join("|");
  // A new order from the page (the one dropped, saved): the live one goes.
  useEffect(() => { setLive(null); }, [key]);
  useEffect(() => () => stop(), []); // eslint-disable-line react-hooks/exhaustive-deps

  const order = live && live.length === ids.length && live.every((id) => ids.includes(id)) ? live : [...ids];

  /** The one at this point: not one a list that scrolls (`data-drag-clip`) hides there. */
  function under(x: number, y: number): string | null {
    for (const [id, node] of nodes.current) {
      const clip = node.closest("[data-drag-clip]");
      if (isOver(node, x, y) && (!clip || isOver(clip, x, y))) return id;
    }
    return null;
  }

  function activate(current: Drag) {
    current.active = true;
    setDragging(current.id);
    document.body.classList.add("dragging-order");
    window.getSelection()?.removeAllRanges();
    current.scroller = window.setInterval(() => { if (scrollEdges(current.at.x, current.at.y)) follow(current); }, EDGE_EVERY);
  }

  /** What is dragged takes its place under the pointer, in its list or away. */
  function follow(current: Drag) {
    const { x, y } = current.at;
    current.out = awayNow.current?.move(current.id, x, y) ?? false;
    if (current.out) {
      if (current.order.join("|") !== key) {
        current.order = [...ids];
        setLive(null);
      }
      return;
    }
    if (fixed) return;
    const target = under(x, y);
    if (!target || target === current.id) return;
    const next = current.order.filter((id) => id !== current.id);
    next.splice(current.order.indexOf(target), 0, current.id);
    current.order = next;
    setLive(next);
  }

  function move(event: globalThis.PointerEvent) {
    const current = drag.current;
    if (!current || event.pointerId !== current.pointerId) return;
    current.at = { x: event.clientX, y: event.clientY };
    const distance = Math.hypot(event.clientX - current.x, event.clientY - current.y);
    if (!current.active) {
      if (current.touch) {
        // A finger that moves before the long press scrolls the page: no drag.
        if (distance > TOUCH_SLACK) stop();
        return;
      }
      if (distance < MOUSE_START) return;
      activate(current);
    }
    event.preventDefault();
    follow(current);
  }

  function touchMove(event: TouchEvent) {
    // While a finger drags, the page does not scroll.
    if (drag.current?.active) event.preventDefault();
  }

  function up(event: globalThis.PointerEvent) {
    const current = drag.current;
    if (!current || event.pointerId !== current.pointerId) return;
    const dropped = current.active && current.order.join("|") !== key ? current.order : null;
    if (current.active) {
      swallowClick.current = true;
      // Released elsewhere, no click comes: the next one is a real one.
      window.setTimeout(() => { swallowClick.current = false; }, 50);
    }
    stop();
    if (current.active && current.out) {
      setLive(null);
      if (event.type !== "pointercancel") awayNow.current?.drop(current.id, event.clientX, event.clientY);
      return;
    }
    if (!dropped) {
      setLive(null);
      return;
    }
    // Shown at once; back to the order before if it cannot be saved.
    const saved = onDrop(dropped);
    if (saved instanceof Promise) saved.catch(() => setLive(null));
  }

  function stop() {
    const current = drag.current;
    if (current?.timer) window.clearTimeout(current.timer);
    if (current?.scroller) window.clearInterval(current.scroller);
    drag.current = null;
    if (current?.active) awayNow.current?.end();
    setDragging(null);
    document.body.classList.remove("dragging-order");
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", up);
    window.removeEventListener("touchmove", touchMove);
    window.removeEventListener("dragstart", noNativeDrag);
  }

  function start(event: PointerEvent<HTMLElement>, id: string) {
    if (!enabled || event.button !== 0 || drag.current) return;
    const target = event.target as HTMLElement;
    const grip = target.closest("[data-drag-grip]") !== null;
    const inside = target.closest(INSIDE);
    if (!grip && inside && inside !== event.currentTarget) return;
    const touch = event.pointerType === "touch";
    const current: Drag = { id, pointerId: event.pointerId, x: event.clientX, y: event.clientY, touch: touch && !grip, active: false, timer: null, order: [...order], out: false, at: { x: event.clientX, y: event.clientY }, scroller: null };
    drag.current = current;
    if (grip) {
      event.preventDefault();
      activate(current);
    } else if (touch) {
      current.timer = window.setTimeout(() => { if (drag.current === current) activate(current); }, TOUCH_PRESS);
    }
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    window.addEventListener("touchmove", touchMove, { passive: false });
    window.addEventListener("dragstart", noNativeDrag);
  }

  /** What an element of the list takes: its node, the start of a drag, the click it swallows after one. */
  function bind(id: string): DragBinding {
    return {
      ref: (node) => { if (node) nodes.current.set(id, node); else nodes.current.delete(id); },
      onPointerDown: (event) => start(event, id),
      onClickCapture: (event) => {
        if (!swallowClick.current) return;
        swallowClick.current = false;
        event.preventDefault();
        event.stopPropagation();
      },
      ...(dragging === id ? { "data-dragging": true as const } : {}),
      ...(enabled ? { "data-draggable": true as const } : {}),
    };
  }

  return { order, dragging, bind, at: under };
}
