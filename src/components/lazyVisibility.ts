/** An element counts as "nearby" up to this distance above or below the visible part of its scroll area. */
const NEARBY_MARGIN = "400px 0px";
/** How long an element must stay nearby: rows that only fly past during a fast scroll are skipped. */
const SETTLE_DELAY_MS = 150;

type Waiting = { callback: () => void; timer?: ReturnType<typeof setTimeout> };

const waiting = new WeakMap<Element, Waiting>();
// One observer per scroll area, shared by every element waiting inside it.
const observers = new WeakMap<Element | Document, IntersectionObserver>();

function onVisibilityChange(entries: IntersectionObserverEntry[], observer: IntersectionObserver): void {
  for (const { target, isIntersecting } of entries) {
    const state = waiting.get(target);
    if (!state) continue;
    if (!isIntersecting) {
      clearTimeout(state.timer);
      state.timer = undefined;
    } else if (state.timer === undefined) {
      state.timer = setTimeout(() => {
        waiting.delete(target);
        observer.unobserve(target);
        state.callback();
      }, SETTLE_DELAY_MS);
    }
  }
}

function observerFor(scrollArea: Element | null, document: Document): IntersectionObserver {
  const key = scrollArea ?? document;
  let observer = observers.get(key);
  if (!observer) {
    observer = new IntersectionObserver(onVisibilityChange, { root: scrollArea, rootMargin: NEARBY_MARGIN });
    observers.set(key, observer);
  }
  return observer;
}

/** False where the browser cannot report visibility (old browsers, jsdom): nothing can be deferred there. */
export function canWatchVisibility(): boolean {
  return typeof IntersectionObserver !== "undefined";
}

/**
 * Calls `callback` once, when `element` has stayed visible in its scroll area, or close to it, for a moment.
 * The scroll area is the closest ancestor marked `data-lazy-scroll`, or the window when there is none.
 * Returns a function that stops waiting.
 */
export function whenNearby(element: Element, callback: () => void): () => void {
  if (!canWatchVisibility()) {
    callback();
    return () => {};
  }
  const observer = observerFor(element.closest("[data-lazy-scroll]"), element.ownerDocument);
  const state: Waiting = { callback };
  waiting.set(element, state);
  observer.observe(element);
  return () => {
    clearTimeout(state.timer);
    waiting.delete(element);
    observer.unobserve(element);
  };
}
