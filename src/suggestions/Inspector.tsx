import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { openSuggestions } from "../suggestionsDialog";
import { captureElement, INSPECTOR_ATTRIBUTE } from "./capture";
import { addDraftAttachment } from "./draft";

/*
 * The mode of inspection of the « Boîte à propositions » (questionnaire 130, 27/12/2026), as the inspector of a
 * browser: the box hides, the element under the pointer is covered by a transparent frame that makes it lighter in
 * the dark theme and darker in the light one. Holding the click (or the finger) half a second takes its HTML into the
 * proposal and opens the box again; a click does nothing at all on the page meanwhile. Escape gives up.
 */

/** How long the click is held to take an element, in milliseconds. */
export const HOLD_MS = 500;

let inspecting = false;
/** What the box says when it opens again: the element taken, or why it could not be. */
let notice: { text: string; error: boolean } | null = null;
const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach((listener) => listener());
}

/** Enters the mode: the box closes while it lasts (the proposal stays in the draft). */
export function startInspection(): void {
  inspecting = true;
  notify();
}

/** Leaves the mode and opens the box again. */
export function stopInspection(): void {
  inspecting = false;
  openSuggestions();
  notify();
}

/** The message left for the box, given once. */
export function takeInspectionNotice(): { text: string; error: boolean } | null {
  const found = notice;
  notice = null;
  return found;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useInspecting(): boolean {
  return useSyncExternalStore(subscribe, () => inspecting);
}

/** The events of the page that the mode stops, so that nothing reacts to a click. */
const BLOCKED = ["mousedown", "mouseup", "click", "dblclick", "auxclick", "contextmenu", "selectstart", "dragstart", "submit"] as const;

function ofInspector(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest(`[${INSPECTOR_ATTRIBUTE}]`));
}

/** The element of the page under a point, if it is not the mode itself. */
function elementAt(x: number, y: number): Element | null {
  const found = document.elementFromPoint(x, y);
  if (!found || ofInspector(found) || found === document.documentElement || found === document.body) return null;
  return found;
}

export function InspectorOverlay() {
  const active = useInspecting();
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [taken, setTaken] = useState(false);
  const target = useRef<Element | null>(null);

  useEffect(() => {
    if (!active) return undefined;
    let timer: number | undefined;
    let done = false;
    const root = document.documentElement;
    root.classList.add("inspecting");

    const show = (element: Element | null) => {
      target.current = element;
      setRect(element ? element.getBoundingClientRect() : null);
    };
    const block = (event: Event) => {
      if (ofInspector(event.target)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    const stopTimer = () => {
      if (timer !== undefined) window.clearTimeout(timer);
      timer = undefined;
    };
    const take = () => {
      timer = undefined;
      const element = target.current;
      if (!element || !element.isConnected) return;
      done = true;
      setTaken(true);
      try {
        const error = addDraftAttachment(captureElement(element));
        notice = error ? { text: error, error: true } : { text: "Élément ajouté à votre proposition.", error: false };
      } catch (caught) {
        notice = { text: caught instanceof Error ? caught.message : "Impossible de prendre cet élément.", error: true };
      }
    };
    const onMove = (event: PointerEvent) => {
      if (done || timer !== undefined) return;
      show(elementAt(event.clientX, event.clientY));
    };
    const onDown = (event: PointerEvent) => {
      if (ofInspector(event.target)) return;
      block(event);
      if (done || event.button > 0) return;
      // At the finger there is no hovering: the element is the one touched.
      show(elementAt(event.clientX, event.clientY));
      stopTimer();
      timer = window.setTimeout(take, HOLD_MS);
    };
    const onUp = (event: PointerEvent) => {
      if (ofInspector(event.target) && !done) return;
      block(event);
      stopTimer();
      // Back to the proposal once released; the click that follows is still stopped until then.
      if (done) window.setTimeout(stopInspection, 0);
    };
    const onCancel = () => { if (!done) stopTimer(); };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      stopInspection();
    };
    const follow = () => { if (target.current?.isConnected) setRect(target.current.getBoundingClientRect()); };

    const options = { capture: true, passive: false } as const;
    window.addEventListener("pointermove", onMove, options);
    window.addEventListener("pointerdown", onDown, options);
    window.addEventListener("pointerup", onUp, options);
    window.addEventListener("pointercancel", onCancel, options);
    window.addEventListener("keydown", onKey, options);
    window.addEventListener("scroll", follow, { capture: true, passive: true });
    window.addEventListener("resize", follow);
    BLOCKED.forEach((name) => window.addEventListener(name, block, options));
    return () => {
      stopTimer();
      root.classList.remove("inspecting");
      window.removeEventListener("pointermove", onMove, options);
      window.removeEventListener("pointerdown", onDown, options);
      window.removeEventListener("pointerup", onUp, options);
      window.removeEventListener("pointercancel", onCancel, options);
      window.removeEventListener("keydown", onKey, options);
      window.removeEventListener("scroll", follow, { capture: true });
      window.removeEventListener("resize", follow);
      BLOCKED.forEach((name) => window.removeEventListener(name, block, options));
      target.current = null;
      setRect(null);
      setTaken(false);
    };
  }, [active]);

  if (!active) return null;
  const attribute = { [INSPECTOR_ATTRIBUTE]: "" };
  return createPortal(
    <>
      <div {...attribute} className="inspector-banner" role="status">
        <span>Maintenez le clic sur un élément pour le joindre à votre proposition.</span>
        <button type="button" className="secondary" onClick={stopInspection}>Annuler (Échap)</button>
      </div>
      {rect && (
        <div
          {...attribute}
          className={`inspector-frame${taken ? " taken" : ""}`}
          aria-hidden="true"
          style={{ top: rect.top, left: rect.left, width: rect.width, height: rect.height }}
        />
      )}
    </>,
    document.body,
  );
}
