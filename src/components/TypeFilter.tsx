import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { getTypeLabel, TypeIcon } from "./TypeIcon";

/** The space kept between the menu and the edge of the window. */
const EDGE = 8;

/**
 * Types to show, several at once: each one is ticked or unticked with a click. `excluded` holds the unticked ones.
 * The first button ticks them all, or unticks them all when they all are.
 */
export function TypeFilter({
  types,
  excluded,
  isMaster,
  onChange,
}: {
  types: string[];
  excluded: ReadonlySet<string>;
  isMaster: boolean;
  onChange: (excluded: Set<string>) => void;
}) {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const selected = types.filter((type) => !excluded.has(type));
  const allSelected = selected.length === types.length;

  // A menu that would go past the right of the window moves left until its right side meets it (decision of
  // 26/12/2026): it never widens the page.
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const element = menu.current;
      if (!element) return;
      element.style.left = "0px";
      const box = element.getBoundingClientRect();
      const right = document.documentElement.clientWidth - EDGE;
      if (box.right > right) element.style.left = `${Math.max(right - box.right, EDGE - box.left)}px`;
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [open]);

  // The menu stays open while types are ticked: a click elsewhere, or the Escape key, closes it.
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent) {
        if (event.key !== "Escape") return;
        // The window under the menu does not hear it.
        event.stopPropagation();
      } else if (container.current?.contains(event.target as Node)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  function toggle(type: string) {
    const next = new Set(excluded);
    if (!next.delete(type)) next.add(type);
    onChange(next);
  }

  const summary = allSelected ? "" : ` : ${selected.length ? selected.map((type) => getTypeLabel(type, isMaster)).join(", ") : "aucun"}`;
  return (
    <div className="type-filter" ref={container}>
      <span className="filter-label">Type</span>
      <button
        className="type-filter-trigger"
        type="button"
        aria-label={`Filtrer par type${summary}`}
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((current) => !current)}
      >
        {selected.length === 1 && !allSelected
          ? <TypeIcon type={selected[0]} isMaster={isMaster} />
          : <span aria-hidden="true">{allSelected ? "Tous" : selected.length ? `${selected.length} types` : "Aucun"}</span>}
        <span aria-hidden="true">⌄</span>
      </button>
      {open && (
        <div className="type-filter-menu" ref={menu} role="group" aria-label="Filtrer par type">
          <button
            type="button"
            className="type-filter-all"
            aria-label={allSelected ? "Aucun type" : "Tous les types"}
            onClick={() => onChange(new Set(allSelected ? types : []))}
          >
            {allSelected ? "Aucun" : "Tous"}
          </button>
          {types.map((type) => (
            <button
              key={type}
              type="button"
              aria-label={getTypeLabel(type, isMaster)}
              aria-pressed={!excluded.has(type)}
              onClick={() => toggle(type)}
            >
              <TypeIcon type={type} isMaster={isMaster} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
