import type { KeyboardEvent, PointerEvent } from "react";

/** How far an arrow key moves the line, in pixels. */
const KEY_STEP = 24;

/**
 * The line between two columns that the user drags to change their widths (demand of 27/12/2026): `onMove` receives
 * how far the pointer went since it was pressed, `onEnd` comes when it is let go. The arrow keys move it too, by
 * steps; a double click gives back the widths of the site.
 */
export function ColumnSplitter({ label, onStart, onMove, onEnd, onReset }: {
  label: string;
  onStart: () => void;
  onMove: (dx: number) => void;
  onEnd: () => void;
  onReset: () => void;
}) {
  function press(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    const start = event.clientX;
    const line = event.currentTarget;
    line.setPointerCapture?.(event.pointerId);
    onStart();
    const move = (moved: globalThis.PointerEvent) => onMove(moved.clientX - start);
    const end = () => {
      line.removeEventListener("pointermove", move);
      line.removeEventListener("pointerup", end);
      line.removeEventListener("pointercancel", end);
      onEnd();
    };
    line.addEventListener("pointermove", move);
    line.addEventListener("pointerup", end);
    line.addEventListener("pointercancel", end);
  }

  function key(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    onStart();
    onMove(event.key === "ArrowLeft" ? -KEY_STEP : KEY_STEP);
    onEnd();
  }

  return (
    <div
      className="column-splitter"
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      title={`${label} : glisser pour changer les largeurs, double-clic pour revenir à celles du site`}
      tabIndex={0}
      onPointerDown={press}
      onKeyDown={key}
      onDoubleClick={onReset}
    />
  );
}
