import { useEffect } from "react";

/** How many windows are over the page, and what it was before the first one: the last to close gives it back. */
let open = 0;
let before = { overflow: "", paddingRight: "" };

/**
 * The page does not scroll under what is over it (demand of 31/12/2026); the room its scroll bar took stays empty, so that nothing
 * moves.
 */
export function useStillPage(): void {
  useEffect(() => {
    const { documentElement: page, body } = document;
    if (open === 0) {
      before = { overflow: page.style.overflow, paddingRight: body.style.paddingRight };
      const bar = page.clientWidth > 0 ? window.innerWidth - page.clientWidth : 0;
      page.style.overflow = "hidden";
      if (bar > 0) body.style.paddingRight = `${bar}px`;
    }
    open += 1;
    return () => {
      open -= 1;
      if (open > 0) return;
      page.style.overflow = before.overflow;
      body.style.paddingRight = before.paddingRight;
    };
  }, []);
}
