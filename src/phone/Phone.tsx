import { Suspense, useEffect, useRef, useState } from "react";
import { useStillPage } from "../components/useStillPage";
import { SEASON_NAMES, seasonLetter } from "../data/seasonForms";
import { clockLabel, isNight } from "../domain/rules/clock";
import type { Table } from "../types";
import { givenTo, PHONE_APPS, type PhoneApp, type PhoneAppId, type PhoneServices } from "./apps";
import "./phone.css";

/**
 * The Smartphone of a character (V0, step 7; DOCUMENT_CODAGE.md, §9 and sketch D of §10): over the page, at its right, opened by its
 * button alone; its cross, Échap and a click beside it close it, and the page under it stays still. Its two looks, the scan window and
 * its place on the page are for the V1.
 */
export default function Phone({ title, table, services, first = null, onClose }: {
  /** « Smartphone d'Iris ». */
  title: string;
  table: Table;
  services: PhoneServices;
  /** The app it opens on; null: its first page. */
  first?: PhoneAppId | null;
  onClose: () => void;
}) {
  useStillPage();
  const [at, setAt] = useState(first);
  const app = PHONE_APPS.find((one) => one.id === at && one.screen);
  const Screen = app?.screen;
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const opener = document.activeElement;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") close.current(); };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  // The button just pressed went away with its page.
  useEffect(() => { box.current?.focus({ preventScroll: true }); }, [at]);

  const open = (one: PhoneApp) => { if (one.screen) setAt(one.id); else one.open?.(givenTo(one, services)); };
  const { clock, dayStart = 0 } = table;
  return (
    <div className="phone-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div ref={box} className="phone" role="dialog" aria-modal="true" aria-label={app ? `${title} : ${app.name}` : title} tabIndex={-1} data-wide={app?.wide}>
        <header className="phone-status">
          <span className="phone-clock">{clock == null ? "" : `${isNight(clock) ? "🌙" : "☀️"} ${clockLabel(clock, dayStart)} · `}{SEASON_NAMES[seasonLetter()]}</span>
          <button type="button" aria-label="Fermer le Smartphone" title="Fermer le Smartphone" onClick={onClose}>✕</button>
        </header>
        <div className="phone-screen">
          {app && Screen ? (
            <>
              <h2 className="phone-title">{app.icon} {app.name}</h2>
              <Suspense fallback={<p className="empty" role="status">Ouverture…</p>}><Screen {...givenTo(app, services)} /></Suspense>
            </>
          ) : (
            <>
              <h2 className="phone-title">{title}</h2>
              <ul className="phone-apps">
                {PHONE_APPS.map((one) => (
                  <li key={one.id}><button type="button" className="phone-app" onClick={() => open(one)}><span className="phone-icon" aria-hidden="true">{one.icon}</span>{one.name}</button></li>
                ))}
              </ul>
            </>
          )}
        </div>
        <footer className="phone-foot">
          <button type="button" aria-label="Accueil du Smartphone" title="Accueil du Smartphone" disabled={!app} onClick={() => setAt(null)}><i aria-hidden="true" /></button>
        </footer>
      </div>
    </div>
  );
}
