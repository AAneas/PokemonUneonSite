import { useEffect, useRef, type ReactNode } from "react";

/**
 * A window over the page, dressed as « Mon compte »: it takes the focus, and gives it back to the button that opened it;
 * Escape and a click outside close it, as its cross.
 */
export function Dialog({ className, titleId, title, aside, closeLabel = "Fermer", busy = false, onClose, over, children }: {
  className: string;
  titleId: string;
  title: ReactNode;
  /** Between the title and the cross. */
  aside?: ReactNode;
  closeLabel?: string;
  busy?: boolean;
  onClose: () => void;
  /** What shows over the window: a question, a picture. */
  over?: ReactNode;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const opener = document.activeElement;
    box.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") close.current(); };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);
  return (
    <div className="account-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div ref={box} className={`account-dialog ${className}`} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <header className="account-dialog-header">
          <h2 id={titleId}>{title}</h2>
          {aside}
          <button type="button" className="secondary" disabled={busy} aria-label={closeLabel} title={closeLabel} onClick={onClose}>✕</button>
        </header>
        {children}
      </div>
      {over}
    </div>
  );
}
