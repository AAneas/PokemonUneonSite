import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useFloatingBelow } from "./floating";

/**
 * A field where a name is typed or picked in a list drawn by the site, under the field (above it when there is more room
 * there; never over it), that scrolls (decision of
 * 27/12/2026): the list of the browser (`<datalist>`) opened elsewhere on the screen in some browsers, without a
 * scroll bar, and could show no emoji at the left of a name.
 */

export interface ComboOption {
  /** What the field receives when it is picked. */
  value: string;
  /** What the list shows; the value when left out. */
  label?: string;
  /** At the left of the label. */
  emoji?: string;
  /** At the right of the label, quieter (« 20 PV », « Balls », the icon of a type). */
  hint?: ReactNode;
  /** Under the pointer (the effect of an object…). */
  title?: string;
}

/** Without case nor accents: « eau » finds « Pierre Eau » and « Éau ». */
export function folded(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/** The most options drawn at once: typing narrows them. */
const SHOWN = 300;
/** For so long after the list opens, a press on it picks nothing: it may have opened under the pointer. */
const SETTLE_MS = 300;

export function ComboBox({ value, onChange, onBlur, options, ariaLabel, placeholder, maxLength, className, id, required, after, stepper }: {
  value: string;
  onChange: (value: string) => void;
  /** The field loses the focus (what is typed may be put back to what it names). */
  onBlur?: () => void;
  options: readonly ComboOption[];
  ariaLabel?: string;
  placeholder?: string;
  maxLength?: number;
  className?: string;
  id?: string;
  required?: boolean;
  /** Beside the field, inside its frame (a button…). */
  after?: ReactNode;
  /**
   * Two triangles go to the option before or after the one in the field (demand of 27/12/2026); at its left, so that
   * they do not look like those of the number at its right (demand of 29/12/2026).
   */
  stepper?: boolean;
}) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  // The list narrows to what is typed only once something is typed since it opened: opened again, it shows everything.
  const [typed, setTyped] = useState(false);
  const [active, setActive] = useState(-1);
  const listRef = useRef<HTMLUListElement>(null);
  const fieldRef = useRef<HTMLInputElement>(null);
  const openedAt = useRef(0);
  const shown = useMemo(() => {
    const wanted = folded(value.trim());
    const found = typed && wanted ? options.filter((option) => folded(option.label ?? option.value).includes(wanted) || folded(option.value).includes(wanted)) : options;
    return found.slice(0, SHOWN);
  }, [options, value, typed]);

  const listed = open && shown.length > 0;
  useFloatingBelow(fieldRef, listRef, listed, true, false, true);
  useEffect(() => {
    if (listed) openedAt.current = Date.now();
  }, [listed]);
  useEffect(() => {
    if (!open || active < 0) return;
    listRef.current?.children[active]?.scrollIntoView?.({ block: "nearest" });
  }, [open, active]);

  /** The option before or after the one in the field; from the first, or the last, when the field names none. */
  function step(by: 1 | -1) {
    if (options.length === 0) return;
    const at = options.findIndex((option) => option.value === value);
    const next = at < 0 ? (by > 0 ? 0 : options.length - 1) : (at + by + options.length) % options.length;
    onChange(options[next].value);
    setOpen(false);
    setTyped(false);
    setActive(-1);
  }

  function pick(option: ComboOption) {
    onChange(option.value);
    setOpen(false);
    setTyped(false);
    setActive(-1);
  }

  function keyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) { setOpen(true); setActive(0); return; }
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((current) => (shown.length === 0 ? -1 : (current + step + shown.length) % shown.length));
    } else if (event.key === "Enter" && open && active >= 0 && shown[active]) {
      event.preventDefault();
      pick(shown[active]);
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      setOpen(false);
    }
  }

  return (
    <span className={`combo${className ? ` ${className}` : ""}`}>
      {stepper && (
        <span className="combo-stepper">
          <button type="button" aria-label="Proposition précédente" title="Proposition précédente" onMouseDown={(event) => event.preventDefault()} onClick={() => step(-1)}>▲</button>
          <button type="button" aria-label="Proposition suivante" title="Proposition suivante" onMouseDown={(event) => event.preventDefault()} onClick={() => step(1)}>▼</button>
        </span>
      )}
      <input
        ref={fieldRef}
        id={id}
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-autocomplete="list"
        aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        value={value}
        maxLength={maxLength}
        placeholder={placeholder}
        required={required}
        onChange={(event) => { onChange(event.target.value); setTyped(true); setOpen(true); setActive(-1); }}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onBlur={() => { setOpen(false); setTyped(false); setActive(-1); onBlur?.(); }}
        onKeyDown={keyDown}
      />
      {after}
      {listed && (
        <ul className="combo-list" id={listId} role="listbox" ref={listRef} aria-label={ariaLabel}>
          {shown.map((option, index) => (
            <li
              key={`${option.value}-${index}`}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === active}
              className={index === active ? "active" : undefined}
              title={option.title || undefined}
              // Picked before the field loses the focus, which would close the list first; not by the press that
              // opened the list, which may have opened under the pointer.
              onMouseDown={(event) => { event.preventDefault(); if (Date.now() - openedAt.current >= SETTLE_MS) pick(option); }}
              onMouseEnter={() => setActive(index)}
            >
              <span className="combo-emoji" aria-hidden="true">{option.emoji ?? ""}</span>
              <span className="combo-label">{option.label ?? option.value}</span>
              {option.hint ? <span className="combo-hint">{option.hint}</span> : null}
            </li>
          ))}
        </ul>
      )}
    </span>
  );
}
