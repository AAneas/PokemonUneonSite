import { useLayoutEffect, type RefObject } from "react";

/** The space kept between a box that floats and the edges of the window, in pixels. */
const MARGIN = 4;
/** The least height of a box made shorter to stay under its anchor (the window of the CT, much larger since 27/12/2026). */
const FIT_LEAST = 420;

/**
 * Places `floating` under `anchor`, fixed to the window (decision of 27/12/2026): opening it never makes the page
 * longer; when it would go past the bottom of the window, its bottom sticks to the bottom of the window. It follows the
 * anchor when the page scrolls or the window changes size. `matchWidth`: at least as wide as the anchor. `fitBelow`: a
 * tall box (the window of the CT) is made shorter to stay under its anchor, so that it never hides the field typed in,
 * down to FIT_LEAST pixels; below that, it sticks to the bottom of the window as the others. `beside`: a list never
 * covers its field (demand of 29/12/2026): too tall for the room under it, it goes above when there is more room there,
 * and it is made shorter than the room it has.
 */
export function useFloatingBelow(anchor: RefObject<HTMLElement | null>, floating: RefObject<HTMLElement | null>, open: boolean, matchWidth = true, fitBelow = false, beside = false): void {
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const from = anchor.current;
      const box = floating.current;
      if (!from || !box) return;
      const rect = from.getBoundingClientRect();
      box.style.position = "fixed";
      if (matchWidth) box.style.minWidth = `${rect.width}px`;
      // The space under the anchor, for the max-height of its CSS (« min(34rem, var(--space-below)) »).
      if (fitBelow) box.style.setProperty("--space-below", `${Math.min(window.innerHeight - 2 * MARGIN, Math.max(FIT_LEAST, window.innerHeight - rect.bottom - 2 - MARGIN))}px`);
      if (beside) box.style.maxHeight = "";
      const width = box.offsetWidth;
      const height = box.offsetHeight;
      box.style.left = `${Math.max(MARGIN, Math.min(rect.left, window.innerWidth - width - MARGIN))}px`;
      if (beside) {
        const below = window.innerHeight - rect.bottom - 2 - MARGIN;
        const above = rect.top - 2 - MARGIN;
        const over = height > below && above > below;
        const room = Math.max(0, over ? above : below);
        if (height > room) box.style.maxHeight = `${room}px`;
        box.style.top = `${over ? rect.top - 2 - Math.min(height, room) : rect.bottom + 2}px`;
        return;
      }
      box.style.top = `${Math.max(MARGIN, Math.min(rect.bottom + 2, window.innerHeight - height - MARGIN))}px`;
    };
    // The box scrolled itself: it does not move, and measuring it again would lose its scroll.
    const scrolled = (event: Event) => { if (!(event.target instanceof Node && floating.current?.contains(event.target))) place(); };
    place();
    window.addEventListener("scroll", scrolled, true);
    window.addEventListener("resize", place);
    // What it shows changes its height (a search narrows a list).
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(place) : null;
    if (floating.current) observer?.observe(floating.current);
    return () => {
      window.removeEventListener("scroll", scrolled, true);
      window.removeEventListener("resize", place);
      observer?.disconnect();
    };
  }, [anchor, floating, open, matchWidth, fitBelow, beside]);
}
