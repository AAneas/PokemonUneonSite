import { useLayoutEffect, useState, type RefObject } from "react";

/**
 * The width of an element in whole pixels, followed while it changes (demands of 28/12/2026: what a sheet of a Pokémon
 * shows depends on its own width, wherever it is put). Measured before the page is painted; 0 while it is not laid out
 * (a test, a hidden page): the callers then show what a wide element shows.
 */
export function useWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => setWidth(Math.round(element.getBoundingClientRect().width));
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}
