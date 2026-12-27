import { useEffect, useRef, useState, type ReactNode } from "react";
import { useFloatingBelow } from "./floating";

/**
 * Choices to show, several at once, as the filter of the types (demand of 27/12/2026): each one is ticked or unticked
 * with a click, `excluded` holds the unticked ones; the first button ticks them all, or unticks them all when they all
 * are. The menu keeps the look of the filter of the types, its choices in one column, each with its `icon` at the left
 * of its name; it floats over the page, which it never makes wider: at the right edge of the window, it sticks to it.
 */
export function ChoiceFilter<T extends string>({ label, choices, excluded, onChange }: {
  label: string;
  choices: ReadonlyArray<{ value: T; label: string; icon?: ReactNode }>;
  excluded: ReadonlySet<T>;
  onChange: (excluded: Set<T>) => void;
}) {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  useFloatingBelow(trigger, menu, open);
  const selected = choices.filter((choice) => !excluded.has(choice.value));
  const allSelected = selected.length === choices.length;

  // The menu stays open while choices are ticked: a click elsewhere, or the Escape key, closes it.
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !container.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  function toggle(value: T) {
    const next = new Set(excluded);
    if (!next.delete(value)) next.add(value);
    onChange(next);
  }

  const shown = allSelected ? "Tous" : selected.length === 0 ? "Aucun" : selected.map((choice) => choice.label).join(", ");
  return (
    <div className="type-filter choice-filter" ref={container}>
      <span className="filter-label">{label}</span>
      <button
        ref={trigger}
        className="type-filter-trigger"
        type="button"
        aria-label={`Filtrer : ${label}${allSelected ? "" : ` : ${shown.toLowerCase()}`}`}
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((current) => !current)}
      >
        <span aria-hidden="true">{shown}</span>
        <span aria-hidden="true">⌄</span>
      </button>
      {open && (
        <div ref={menu} className="type-filter-menu choice-filter-menu" role="group" aria-label={`Filtrer : ${label}`}>
          <button type="button" className="type-filter-all" onClick={() => onChange(new Set(allSelected ? choices.map((choice) => choice.value) : []))}>
            {allSelected ? "Aucun" : "Tous"}
          </button>
          {choices.map((choice) => (
            <button key={choice.value} type="button" aria-pressed={!excluded.has(choice.value)} onClick={() => toggle(choice.value)}>
              {choice.icon}
              <span className="choice-filter-text">{choice.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
