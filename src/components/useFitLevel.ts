import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";

/**
 * How short a text must be written to hold in its element: 0 at length, then each level shorter, up to `last`
 * (demands of 27/12/2026: the bag of a character, the talent of a card, the heads of its statistics). The element
 * keeps on one line and hides what goes beyond it (its own CSS): each level is tried, before the page is painted,
 * until it no longer overflows; a change of its width starts again at length, at once, before the page is painted
 * (demand of 27/12/2026: no ellipsis seen before the shorter text). Not laid out (a test, a hidden page): 0.
 */
export function useFitLevel(ref: RefObject<HTMLElement | null>, last: number, content: unknown): number {
  const [level, setLevel] = useState(0);
  // Measured again even when it is already at length (a narrower width at level 0).
  const [, setWidthChanges] = useState(0);
  const width = useRef(-1);

  // Back to length when what it writes changes.
  useLayoutEffect(() => { setLevel(0); }, [content]);

  // Shorter while it overflows.
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || element.clientWidth === 0) return;
    if (level < last && element.scrollWidth > element.clientWidth + 1) setLevel(level + 1);
  });

  // Wider or narrower: tried again from its length.
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const now = Math.round(element.clientWidth);
      if (now === width.current) return;
      width.current = now;
      // Rendered at once, the shorter levels tried by the effect above in the same go.
      flushSync(() => {
        setLevel(0);
        setWidthChanges((count) => count + 1);
      });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);

  return level;
}
