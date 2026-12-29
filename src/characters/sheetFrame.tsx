import { useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode, type RefObject } from "react";

/**
 * The width of the frames of a character sheet (demand of 28/12/2026): no longer capped, the user drags their left or
 * right side to change the width of all of them together; with Maj or Ctrl held, the other side moves as much, the
 * other way. A double click on a side comes back to the width the site gives. The choice is kept in the browser.
 */

/** The margins, in pixels, between the frames and each side of the page. */
export interface FrameInsets {
  left: number;
  right: number;
}

/** The frames never get narrower than this. */
export const FRAME_MIN = 320;
const KEY = "uneon.fiche.marges";
/** What an arrow key moves a side by. */
const KEY_STEP = 16;

/**
 * The margins after one side moved by `delta` pixels to the right, in a page with `room` pixels between its own sides.
 * `both`: the other side moves as much, the other way. A margin never goes under 0, the frames never under FRAME_MIN.
 */
export function movedInsets(start: FrameInsets, side: "left" | "right", delta: number, both: boolean, room: number): FrameInsets {
  // How much narrower the frames may still get, and how much wider this move makes them on the side dragged.
  const slack = Math.max(0, room - FRAME_MIN - start.left - start.right);
  const wider = side === "right" ? delta : -delta;
  if (both) {
    const moved = Math.max(-slack / 2, wider);
    return { left: Math.max(0, Math.round(start.left - moved)), right: Math.max(0, Math.round(start.right - moved)) };
  }
  const moved = Math.max(-slack, wider);
  return side === "right"
    ? { left: start.left, right: Math.max(0, Math.round(start.right - moved)) }
    : { left: Math.max(0, Math.round(start.left - moved)), right: start.right };
}

/** The margins kept, made to hold in a page that got narrower since: the frames keep FRAME_MIN when they can. */
export function fittedInsets(insets: FrameInsets, room: number): FrameInsets {
  if (room <= 0) return insets;
  const most = Math.max(0, room - FRAME_MIN);
  const sum = insets.left + insets.right;
  if (sum <= most) return insets;
  const share = sum > 0 ? most / sum : 0;
  return { left: Math.floor(insets.left * share), right: Math.floor(insets.right * share) };
}

function read(): FrameInsets | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<FrameInsets> | null;
    const valid = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;
    return saved && valid(saved.left) && valid(saved.right) ? { left: saved.left, right: saved.right } : null;
  } catch {
    return null;
  }
}

function keep(insets: FrameInsets | null): void {
  try {
    if (insets) localStorage.setItem(KEY, JSON.stringify(insets));
    else localStorage.removeItem(KEY);
  } catch {
    // The width simply lasts while the page is open.
  }
}

/** The pixels between the sides of the page: its width without its own padding. */
function roomOf(page: HTMLElement): number {
  const style = getComputedStyle(page);
  return Math.max(0, page.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0));
}

const HELP = "Glisser pour changer la largeur des cadres (Maj ou Ctrl : des deux côtés à la fois) ; double-clic : largeur d'origine";

export function useSheetFrame(): { ref: RefObject<HTMLDivElement | null>; sized: boolean; style: CSSProperties | undefined; handles: ReactNode } {
  const ref = useRef<HTMLDivElement>(null);
  const [insets, setInsets] = useState<FrameInsets | null>(read);
  const [room, setRoom] = useState(0);
  const latest = useRef(insets);
  const drag = useRef<{ side: "left" | "right"; x: number; start: FrameInsets; room: number } | null>(null);

  // The room between the sides of the page, followed while the window changes.
  useLayoutEffect(() => {
    const page = ref.current?.parentElement;
    if (!page) return;
    const measure = () => setRoom(roomOf(page));
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(page);
    return () => observer.disconnect();
  }, []);

  const shown = insets ? fittedInsets(insets, room) : null;

  function change(next: FrameInsets | null) {
    latest.current = next;
    setInsets(next);
  }

  /** The margins as the page lays them now: those chosen, or those of the width the site gives. */
  function current(): { insets: FrameInsets; room: number } {
    const element = ref.current;
    const page = element?.parentElement;
    if (!element || !page) return { insets: shown ?? { left: 0, right: 0 }, room };
    const now = roomOf(page);
    if (shown) return { insets: shown, room: now };
    const box = element.getBoundingClientRect();
    const outer = page.getBoundingClientRect();
    const style = getComputedStyle(page);
    return {
      insets: {
        left: Math.max(0, Math.round(box.left - outer.left - (parseFloat(style.paddingLeft) || 0))),
        right: Math.max(0, Math.round(outer.right - (parseFloat(style.paddingRight) || 0) - box.right)),
      },
      room: now,
    };
  }

  function down(event: PointerEvent<HTMLDivElement>, side: "left" | "right") {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const now = current();
    drag.current = { side, x: event.clientX, start: now.insets, room: now.room };
    document.body.classList.add("resizing-frames");
  }

  function moved(event: PointerEvent<HTMLDivElement>) {
    const now = drag.current;
    if (!now) return;
    change(movedInsets(now.start, now.side, event.clientX - now.x, event.shiftKey || event.ctrlKey || event.metaKey, now.room));
  }

  function up() {
    if (!drag.current) return;
    drag.current = null;
    document.body.classList.remove("resizing-frames");
    keep(latest.current);
  }

  function reset() {
    change(null);
    keep(null);
  }

  function keys(event: KeyboardEvent<HTMLDivElement>, side: "left" | "right") {
    if (event.key === "Home" || event.key === "Escape") {
      event.preventDefault();
      reset();
      return;
    }
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const now = current();
    const next = movedInsets(now.insets, side, event.key === "ArrowRight" ? KEY_STEP : -KEY_STEP, event.shiftKey || event.ctrlKey || event.metaKey, now.room);
    change(next);
    keep(next);
  }

  const handle = (side: "left" | "right") => (
    <div
      className={`sheet-edge sheet-edge-${side}`}
      role="separator"
      aria-orientation="vertical"
      aria-label={side === "left" ? "Bord gauche des cadres de la fiche" : "Bord droit des cadres de la fiche"}
      title={HELP}
      tabIndex={0}
      onPointerDown={(event) => down(event, side)}
      onPointerMove={moved}
      onPointerUp={up}
      onPointerCancel={up}
      onDoubleClick={reset}
      onKeyDown={(event) => keys(event, side)}
    />
  );

  return {
    ref,
    sized: shown !== null,
    style: shown ? { maxWidth: "none", marginLeft: shown.left, marginRight: shown.right } : undefined,
    handles: <>{handle("left")}{handle("right")}</>,
  };
}
