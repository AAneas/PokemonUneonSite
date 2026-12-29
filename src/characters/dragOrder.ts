import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";

/**
 * Drags the Pokémon of a team to put them in another order (demand of 28/12/2026): with the mouse, once the pointer has
 * moved a few pixels; with a finger, after a long press (a quick swipe still scrolls the page), or at once from a grip
 * (`data-drag-grip`). What is dragged takes the place of the one under the pointer while it moves; the new order is given
 * when it is dropped. A drag never starts from a field, a list or a button inside (unless the element itself is a button).
 */

/** How far the mouse moves before a drag starts, in pixels. */
const MOUSE_START = 6;
/** How long a finger presses before a drag starts, in milliseconds; how far it may move meanwhile. */
const TOUCH_PRESS = 380;
const TOUCH_SLACK = 10;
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
}

export interface DragBinding {
  ref: (node: HTMLElement | null) => void;
  onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onClickCapture: (event: MouseEvent<HTMLElement>) => void;
  "data-dragging"?: true;
  "data-draggable"?: true;
}

export function useDragOrder(ids: readonly string[], enabled: boolean, onDrop: (order: string[]) => void | Promise<void>) {
  const [live, setLive] = useState<string[] | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const nodes = useRef(new Map<string, HTMLElement>());
  const drag = useRef<Drag | null>(null);
  const swallowClick = useRef(false);
  const key = ids.join("|");
  // A new order from the page (the one dropped, saved): the live one goes.
  useEffect(() => { setLive(null); }, [key]);
  useEffect(() => () => stop(), []); // eslint-disable-line react-hooks/exhaustive-deps

  const order = live && live.length === ids.length && live.every((id) => ids.includes(id)) ? live : [...ids];

  function under(x: number, y: number): string | null {
    for (const [id, node] of nodes.current) {
      const box = node.getBoundingClientRect();
      if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) return id;
    }
    return null;
  }

  function activate(current: Drag) {
    current.active = true;
    setDragging(current.id);
    document.body.classList.add("dragging-order");
    window.getSelection()?.removeAllRanges();
  }

  function move(event: globalThis.PointerEvent) {
    const current = drag.current;
    if (!current || event.pointerId !== current.pointerId) return;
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
    const target = under(event.clientX, event.clientY);
    if (!target || target === current.id) return;
    const next = current.order.filter((id) => id !== current.id);
    next.splice(current.order.indexOf(target), 0, current.id);
    current.order = next;
    setLive(next);
  }

  function touchMove(event: TouchEvent) {
    // While a finger drags, the page does not scroll.
    if (drag.current?.active) event.preventDefault();
  }

  function up(event: globalThis.PointerEvent) {
    const current = drag.current;
    if (!current || event.pointerId !== current.pointerId) return;
    const dropped = current.active && current.order.join("|") !== key ? current.order : null;
    if (current.active) swallowClick.current = true;
    stop();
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
    drag.current = null;
    setDragging(null);
    document.body.classList.remove("dragging-order");
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", up);
    window.removeEventListener("touchmove", touchMove);
  }

  function start(event: PointerEvent<HTMLElement>, id: string) {
    if (!enabled || event.button !== 0 || drag.current) return;
    const target = event.target as HTMLElement;
    const grip = target.closest("[data-drag-grip]") !== null;
    const inside = target.closest(INSIDE);
    if (!grip && inside && inside !== event.currentTarget) return;
    const touch = event.pointerType === "touch";
    const current: Drag = { id, pointerId: event.pointerId, x: event.clientX, y: event.clientY, touch: touch && !grip, active: false, timer: null, order: [...order] };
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

  return { order, dragging, bind };
}
