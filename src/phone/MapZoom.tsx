import { useEffect, useLayoutEffect, useRef, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from "react";

/** How many times larger than whole a map goes. */
const LARGEST = 6;
/** What a press on « + » or « - » does. */
const STEP = 1.3;
/** How far a pointer goes before it moves the map instead of clicking on it, in pixels. */
const DRAG_FROM = 6;
/** What a wheel turns by, in pixels, whatever the unit it tells. */
const WHEEL_UNITS = [1, 16, 100];

interface Point { x: number; y: number }
const middleOf = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const apart = (a: Point, b: Point) => Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));

/**
 * The frame of a map of the Smartphone, which starts whole: the wheel, two fingers or the keys « + », « - » and « 0 » bring it nearer or
 * farther, a finger or the mouse moves it, and a double click shows it whole again (demands of 01/01/2027). Its only child is the map, whose stylesheet multiplies its width by
 * `--zoom`; what lies on it keeps its size. `opening`: the width it has at least when it opens; `focus`: what it is then centred on, from 0 to 1.
 */
export function MapZoom({ className, label, opening = 0, focus, onClick, children }: {
  className: string;
  label: string;
  opening?: number;
  focus?: Point;
  onClick?: (event: MouseEvent<HTMLDivElement>) => void;
  children: ReactNode;
}) {
  const node = useRef<HTMLDivElement>(null);
  const zoom = useRef(1);
  const pointers = useRef(new Map<number, Point>());
  const drag = useRef<Point & { left: number; top: number }>({ x: 0, y: 0, left: 0, top: 0 });
  const pinch = useRef<{ distance: number; zoom: number; on: Point } | null>(null);
  /** The map was just moved: the click that ends it is not one. */
  const moved = useRef(false);

  /** What is under a point of the page, from 0 to 1 on the map. */
  function under(at: Point): Point {
    const box = node.current!.firstElementChild!.getBoundingClientRect();
    return { x: (at.x - box.left) / (box.width || 1), y: (at.y - box.top) / (box.height || 1) };
  }
  /** Shows the map `next` times as large as whole, with `on` under the point `at` of the page. */
  function show(next: number, at: Point, on = under(at)) {
    const frame = node.current!;
    zoom.current = Math.min(LARGEST, Math.max(1, next));
    frame.style.setProperty("--zoom", String(zoom.current));
    const box = frame.firstElementChild!.getBoundingClientRect();
    frame.scrollLeft += box.left + on.x * box.width - at.x;
    frame.scrollTop += box.top + on.y * box.height - at.y;
  }
  function center(): Point {
    const box = node.current!.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  }

  useLayoutEffect(() => {
    const whole = node.current!.firstElementChild!.clientWidth;
    if (whole && opening > whole) show(opening / whole, center());
    // Only when it opens: then its size is the reader's.
  }, []);
  const { x, y } = focus ?? {};
  useLayoutEffect(() => {
    if (x !== undefined && y !== undefined) show(zoom.current, center(), { x, y });
  }, [x, y]);

  // React listens to the wheel without being able to hold the page back.
  useEffect(() => {
    const frame = node.current!;
    const turn = (event: WheelEvent) => {
      if (!event.deltaY) return;
      event.preventDefault();
      // Two fingers on a touchpad come as small turns with Ctrl.
      const by = event.deltaY * WHEEL_UNITS[event.deltaMode] * (event.ctrlKey && Math.abs(event.deltaY) < 50 ? 0.01 : 0.002);
      show(zoom.current * Math.exp(-Math.min(0.5, Math.max(-0.5, by))), { x: event.clientX, y: event.clientY });
    };
    frame.addEventListener("wheel", turn, { passive: false });
    return () => frame.removeEventListener("wheel", turn);
  }, []);

  /** What the pointers held do from here: one moves the map, two bring it nearer or farther. */
  function hold() {
    const frame = node.current!;
    const [one, two] = [...pointers.current.values()];
    pinch.current = two ? { distance: apart(one, two), zoom: zoom.current, on: under(middleOf(one, two)) } : null;
    if (one) drag.current = { ...one, left: frame.scrollLeft, top: frame.scrollTop };
  }
  /** From now on the map follows the pointers, even out of its frame. */
  function grab() {
    moved.current = true;
    for (const id of pointers.current.keys()) node.current!.setPointerCapture?.(id);
  }
  function release(event: PointerEvent) {
    if (pointers.current.delete(event.pointerId)) hold();
  }
  return (
    <div
      ref={node} className={`map-zoom ${className}`} style={{ "--zoom": 1 } as CSSProperties} tabIndex={0} role="group" aria-label={label}
      onPointerDown={(event) => {
        if (event.isPrimary) {
          pointers.current.clear();
          moved.current = false;
        }
        if (event.button !== 0 || (event.target as Element).closest(".phone-menu")) return;
        pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        hold();
        if (pinch.current) grab();
      }}
      onPointerMove={(event) => {
        if (!pointers.current.has(event.pointerId)) return;
        // The button was let go out of the frame.
        if (!event.buttons) return release(event);
        const at = { x: event.clientX, y: event.clientY };
        pointers.current.set(event.pointerId, at);
        if (pinch.current) {
          const [one, two] = [...pointers.current.values()];
          return show((pinch.current.zoom * apart(one, two)) / pinch.current.distance, middleOf(one, two), pinch.current.on);
        }
        const from = drag.current;
        if (!moved.current && Math.hypot(at.x - from.x, at.y - from.y) < DRAG_FROM) return;
        if (!moved.current) grab();
        event.currentTarget.scrollLeft = from.left - (at.x - from.x);
        event.currentTarget.scrollTop = from.top - (at.y - from.y);
      }}
      onPointerUp={release} onPointerCancel={release}
      onDragStart={(event) => event.preventDefault()}
      onClickCapture={(event) => {
        // A click of the keyboard (`detail` 0) never ends a move.
        if (moved.current && event.detail > 0) event.stopPropagation();
        moved.current = false;
      }}
      onClick={onClick}
      onDoubleClick={(event) => { if (!(event.target as Element).closest(".phone-menu :is(button, label)")) show(1, center()); }}
      onKeyDown={(event: KeyboardEvent) => {
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        const next = { "+": zoom.current * STEP, "=": zoom.current * STEP, "-": zoom.current / STEP, "0": 1 }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        show(next, center());
      }}
    >
      {children}
    </div>
  );
}
