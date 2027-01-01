import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";

/**
 * The sheet of the Pokémon of the team and that of the PC, side by side, with a bar between them that the user drags to choose the
 * width of each (demand of 01/01/2027). A double click puts it right in the middle. The choice is kept in the
 * browser. On a phone they come one under the other, without the bar.
 */

const KEY = "uneon.pc.partage";
/** The part of the sheet of the team, until the user chooses: that of its list, above. */
const SHARE = 0.4;
const MIDDLE = 0.5;
/** Neither gets narrower than this, in pixels (`.pc-chosen`). */
const LEAST = 260;
/** What an arrow key moves the bar by. */
const STEP = 0.02;

/** The part of the sheet of the team, each keeping its least width in so many pixels. */
export function fittedShare(share: number, width: number): number {
  const least = width > 0 ? Math.min(0.5, LEAST / width) : 0.2;
  return Math.min(1 - least, Math.max(least, share));
}

function read(): number {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    return typeof saved === "number" && saved > 0 && saved < 1 ? saved : SHARE;
  } catch {
    return SHARE;
  }
}

function keep(share: number): void {
  try {
    localStorage.setItem(KEY, String(share));
  } catch {
    // The widths simply last while the window is open.
  }
}

export function SheetPair({ team, stored }: { team: ReactNode; stored: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [share, setShare] = useState(read);
  const latest = useRef(share);
  /** How far from the middle of the bar the pointer took it. */
  const held = useRef<number | null>(null);

  function change(next: number) {
    latest.current = next;
    setShare(next);
  }
  function down(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const bar = event.currentTarget.getBoundingClientRect();
    held.current = event.clientX - (bar.left + bar.width / 2);
    document.body.classList.add("resizing-frames");
  }
  function moved(event: PointerEvent<HTMLDivElement>) {
    const { left = 0, width = 0 } = box.current?.getBoundingClientRect() ?? {};
    if (held.current === null || width === 0) return;
    change(fittedShare((event.clientX - held.current - left) / width, width));
  }
  function up() {
    if (held.current === null) return;
    held.current = null;
    document.body.classList.remove("resizing-frames");
    keep(latest.current);
  }
  function put(next: number) {
    change(next);
    keep(next);
  }
  function keys(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.key === "ArrowLeft" ? -STEP : event.key === "ArrowRight" ? STEP : 0;
    if (step === 0 && event.key !== "Home") return;
    event.preventDefault();
    const width = box.current?.getBoundingClientRect().width ?? 0;
    put(step === 0 ? MIDDLE : fittedShare(fittedShare(share, width) + step, width));
  }

  const percent = Math.round(share * 100);
  return (
    <div ref={box} className="pc-chosen" style={{ "--pc-team": `${(share * 100).toFixed(2)}fr`, "--pc-stored": `${(100 - share * 100).toFixed(2)}fr` } as CSSProperties}>
      {team && <div className="pc-chosen-team">{team}</div>}
      {team && stored && (
        <div
          className="pc-split" role="separator" tabIndex={0} aria-orientation="vertical" aria-label="Largeur des deux fiches"
          aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-valuetext={`Équipe ${percent} %, PC ${100 - percent} %`}
          title="Glisser pour choisir la largeur de chaque fiche ; double-clic : au milieu"
          onPointerDown={down} onPointerMove={moved} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up}
          onDoubleClick={() => put(MIDDLE)} onKeyDown={keys}
        />
      )}
      {stored && <div className="pc-chosen-stored">{stored}</div>}
    </div>
  );
}
