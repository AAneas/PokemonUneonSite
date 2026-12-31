import { useEffect, useRef, type ReactNode } from "react";

/**
 * The page does not scroll under what is over it (demand of 31/12/2026); the room its scroll bar took stays empty, so that nothing
 * moves.
 */
function useStillPage(): void {
  useEffect(() => {
    const { documentElement: page, body } = document;
    const { overflow } = page.style;
    const { paddingRight } = body.style;
    const bar = page.clientWidth > 0 ? window.innerWidth - page.clientWidth : 0;
    page.style.overflow = "hidden";
    if (bar > 0) body.style.paddingRight = `${bar}px`;
    return () => {
      page.style.overflow = overflow;
      body.style.paddingRight = paddingRight;
    };
  }, []);
}

/**
 * A window over the page, dressed as « Mon compte »: it takes the focus, and gives it back to the button that opened it;
 * Escape and a click outside close it, as its cross. The page under it stays still.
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
  useStillPage();
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const opener = document.activeElement;
    // A window taller than the screen opens at its top, its margin included.
    box.current?.focus({ preventScroll: true });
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

/** A question over a window (its `over`): it takes the focus; a click outside it goes back to the window. */
export function Question({ id, title, text, busy = false, onBack, children }: {
  id: string;
  title: ReactNode;
  text: ReactNode;
  busy?: boolean;
  onBack: () => void;
  /** Under the text: its buttons. */
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.focus(); }, []);
  return (
    <div className="dialog-question-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onBack(); }}>
      <div ref={box} className="panel dialog-question" role="alertdialog" aria-modal="true" aria-labelledby={`${id}-title`} aria-describedby={`${id}-text`} tabIndex={-1}>
        <h3 id={`${id}-title`}>{title}</h3>
        <div id={`${id}-text`}>{text}</div>
        {children}
      </div>
    </div>
  );
}
