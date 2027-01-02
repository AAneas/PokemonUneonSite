import { useEffect, useRef, useState, type ReactNode } from "react";

/** How long a press lasts before it counts as held. */
export const HOLD_DELAY = 600;

/**
 * A button with two actions (demand of 27/12/2026): a click does `onClick`, a press held for `HOLD_DELAY` ms does
 * `onHold` (the click that ends it then does nothing). The keyboard clicks only.
 */
export function HoldButton({ className = "secondary", title, disabled, onClick, onHold, children }: {
  className?: string;
  title?: string;
  disabled?: boolean;
  onClick: () => void;
  onHold: () => void;
  children: ReactNode;
}) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const held = useRef(false);
  const [holding, setHolding] = useState(false);
  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setHolding(false);
  };
  useEffect(() => stop, []);
  return (
    <button
      type="button"
      className={`${className} hold-button${holding ? " holding" : ""}`}
      title={title}
      disabled={disabled}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        held.current = false;
        setHolding(true);
        timer.current = setTimeout(() => {
          held.current = true;
          stop();
          onHold();
        }, HOLD_DELAY);
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(event) => event.preventDefault()}
      onClick={() => {
        if (held.current) {
          held.current = false;
          return;
        }
        onClick();
      }}
    >
      {children}
    </button>
  );
}
