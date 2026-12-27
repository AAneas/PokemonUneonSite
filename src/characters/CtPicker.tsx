import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { folded } from "../components/ComboBox";
import { useFloatingBelow } from "../components/floating";
import { TypeFilter } from "../components/TypeFilter";
import { TypeIcon } from "../components/TypeIcon";
import { ctName } from "../data/itemsData";
import type { MoveData } from "../domain/combat/moveData";
import { allMoveNames, moveData } from "./pokemonInfo";

/*
 * The choice of a CT for the bag (demand of 27/12/2026): « Toutes » then the letters of the alphabet filter by the
 * initial; nothing is listed before a letter is pressed or something typed; the list scrolls, without limit; filters
 * on the type, the power, the accuracy and the effect, sorts on the name (in order or reversed), the type, the power,
 * the accuracy and the effect, rising or falling. Changes of 27/12/2026: the letters are plain text, the types are
 * chosen by their logos (several at once, as in the Pokédex), a power or an accuracy typed as a filter becomes the
 * sort, and the window is much larger.
 */

const LETTERS = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
const CT_PREFIX = /^CT\s+/i;

type SortKey = "name" | "type" | "power" | "accuracy" | "effect";
const SORTS: ReadonlyArray<{ key: SortKey; label: string }> = [
  { key: "name", label: "Nom" },
  { key: "type", label: "Type" },
  { key: "power", label: "Puissance" },
  { key: "accuracy", label: "Précision" },
  { key: "effect", label: "Effet" },
];

/**
 * What is sorted on: a power written « — » (a status move) counts as 0, as in the filters (demand of 27/12/2026), one
 * given only as a note before; an accuracy written « — » because the move never misses, after every number.
 */
function sortValue(move: MoveData, key: SortKey): number | string {
  switch (key) {
    case "power": return move.category === "Statut" ? 0 : move.power ?? -1;
    case "accuracy": return move.alwaysHits ? 101 : move.accuracy ?? -1;
    case "type": return folded(move.type ?? "~");
    case "effect": return folded(move.effect ?? "~");
    default: return folded(move.name);
  }
}

function powerText(move: MoveData): string {
  if (move.category === "Statut") return "—";
  return move.power === null ? move.powerNote ?? "?" : String(move.power);
}

function accuracyText(move: MoveData): string {
  return move.alwaysHits ? "—" : move.accuracy !== null ? `${move.accuracy} %` : move.accuracyNote ?? "?";
}

/** Any dash typed as a power or an accuracy (« - », « — »…) asks for the moves written « — » there (27/12/2026). */
const DASHES = /^[-‐‑‒–—―−]+$/;

/** The power of a move as written in the list is « — »: a status move, or one of power 0. */
function powerIsDash(move: MoveData): boolean {
  return move.category === "Statut" || move.power === 0;
}

/** The initial of a name, its accent left out (« Écume » under E). */
function initialOf(name: string): string {
  return folded(name).charAt(0).toUpperCase();
}

export function CtPicker({ value, onChange, autoFocus = false }: { value: string; onChange: (value: string) => void; autoFocus?: boolean }) {
  // Opened at once when « CT » was typed in the field of the objects (demand of 27/12/2026).
  const [open, setOpen] = useState(autoFocus);
  // null: no letter pressed; "": « Toutes ».
  const [letter, setLetter] = useState<string | null>(null);
  const [excludedTypes, setExcludedTypes] = useState<ReadonlySet<string>>(new Set());
  const [minPower, setMinPower] = useState("");
  const [minAccuracy, setMinAccuracy] = useState("");
  const [effect, setEffect] = useState("");
  const [sort, setSort] = useState<SortKey>("name");
  const [falling, setFalling] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useFloatingBelow(container, panel, open, false, true);
  // Its height, once its top edge was dragged (demand of 27/12/2026); null: as its CSS has it.
  const [height, setHeight] = useState<number | null>(null);

  /** Dragging the top edge: up makes the window taller, down shorter. */
  function startResize(event: ReactPointerEvent<HTMLDivElement>) {
    const box = panel.current;
    if (!box) return;
    event.preventDefault();
    const startY = event.clientY;
    const startHeight = box.getBoundingClientRect().height;
    const move = (moved: PointerEvent) => {
      setHeight(Math.round(Math.max(160, Math.min(window.innerHeight - 8, startHeight + startY - moved.clientY))));
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
  }

  const moves = useMemo(() => allMoveNames().flatMap((name) => { const move = moveData(name); return move ? [move] : []; }), []);
  const types = useMemo(() => [...new Set(moves.flatMap((move) => (move.type ? [move.type] : [])))].sort((a, b) => a.localeCompare(b, "fr")), [moves]);
  const typed = folded(value.replace(CT_PREFIX, "").trim());
  // Any filter or sort shows the list, not only a letter (demand of 27/12/2026).
  const shown = letter !== null || typed !== "" || excludedTypes.size > 0 || minPower !== "" || minAccuracy !== ""
    || effect.trim() !== "" || sort !== "name" || falling;
  const listed = useMemo(() => {
    if (!shown) return [];
    const power = Number(minPower);
    const accuracy = Number(minAccuracy);
    const powerDash = DASHES.test(minPower.trim());
    const accuracyDash = DASHES.test(minAccuracy.trim());
    const wanted = folded(effect.trim());
    const found = moves.filter((move) => (letter ? initialOf(move.name) === letter : true)
      && (!typed || folded(move.name).includes(typed))
      // A move of a type that varies stays while every type is ticked.
      && (excludedTypes.size === 0 || (move.type !== null && !excludedTypes.has(move.type)))
      // A status move has no power, whatever the workbook writes (Danse Buisson: 100). A power or an accuracy written
      // « — » counts as 0: a minimum of 0 keeps them, the status moves too (demand of 27/12/2026). A move that never
      // misses (its accuracy written « — » too) passes any minimum.
      && (!minPower || (powerDash ? powerIsDash(move) : (move.category === "Statut" ? 0 : move.power ?? 0) >= power))
      && (!minAccuracy || (accuracyDash ? move.alwaysHits : move.alwaysHits || (move.accuracy ?? 0) >= accuracy))
      && (!wanted || folded(move.effect ?? "").includes(wanted)));
    const sign = falling ? -1 : 1;
    return found.sort((a, b) => {
      const left = sortValue(a, sort);
      const right = sortValue(b, sort);
      const order = typeof left === "number" && typeof right === "number" ? left - right : String(left).localeCompare(String(right), "fr");
      return sign * order || a.name.localeCompare(b.name, "fr");
    });
  }, [shown, moves, letter, typed, excludedTypes, minPower, minAccuracy, effect, sort, falling]);

  /** A power or an accuracy typed as a filter becomes the sort (demand of 27/12/2026); « Trier par » can change it again. */
  function changeMinimum(key: "power" | "accuracy", typedValue: string) {
    (key === "power" ? setMinPower : setMinAccuracy)(typedValue);
    if (typedValue !== "") setSort(key);
  }

  // A click out of the field and of the window, or Escape, closes it.
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !container.current?.contains(event.target as Node) && !panel.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  return (
    <div className="ct-picker" ref={container}>
      <input
        type="text"
        aria-label="Objet"
        placeholder="CT de quelle capacité ?"
        maxLength={60}
        value={value}
        aria-expanded={open}
        autoFocus={autoFocus}
        onFocus={() => setOpen(true)}
        onChange={(event) => { onChange(event.target.value); setOpen(true); }}
      />
      {open && (
        <div ref={panel} className="ct-picker-panel" role="dialog" aria-label="Choisir une CT"
          style={height === null ? undefined : { height, maxHeight: "calc(100vh - 8px)" }}>
          <div className="ct-resize" role="separator" aria-orientation="horizontal" aria-label="Hauteur de la fenêtre" title="Glisser pour changer la hauteur" onPointerDown={startResize} />
          <div className="ct-letters" role="group" aria-label="Initiale">
            <button type="button" aria-pressed={letter === ""} onClick={() => setLetter("")}>Toutes</button>
            {LETTERS.map((one) => <button key={one} type="button" aria-pressed={letter === one} onClick={() => setLetter(one)}>{one}</button>)}
          </div>
          <div className="ct-filters">
            <TypeFilter types={types} excluded={excludedTypes} isMaster={false} onChange={setExcludedTypes} />
            <label>Puissance min.
              <input type="text" inputMode="numeric" maxLength={4} value={minPower} onChange={(event) => changeMinimum("power", event.target.value)} />
            </label>
            <label>Précision min.
              <input type="text" inputMode="numeric" maxLength={4} value={minAccuracy} onChange={(event) => changeMinimum("accuracy", event.target.value)} />
            </label>
            <label>Effet
              <input type="search" placeholder="brûler, vitesse…" value={effect} onChange={(event) => setEffect(event.target.value)} />
            </label>
            <label>Trier par
              <select value={sort} onChange={(event) => setSort(event.target.value as SortKey)}>
                {SORTS.map((one) => <option key={one.key} value={one.key}>{one.label}</option>)}
              </select>
            </label>
            <button
              type="button"
              className="secondary"
              aria-label={falling ? "Ordre décroissant" : "Ordre croissant"}
              title={falling ? "Décroissant (cliquer pour croissant)" : "Croissant (cliquer pour décroissant)"}
              onClick={() => setFalling((current) => !current)}
            >
              {falling ? "↓" : "↑"}
            </button>
          </div>
          {!shown
            ? <p className="hint">Choisissez une initiale, « Toutes », un filtre, ou tapez le nom de la capacité.</p>
            : listed.length === 0
              ? <p className="hint">Aucune capacité ne correspond.</p>
              : (
                <ul className="ct-list" role="listbox" aria-label={`CT (${listed.length})`}>
                  {listed.map((move) => (
                    <li key={move.name} role="option" aria-selected={value === ctName(move.name)} title={move.effect || undefined} onClick={() => { onChange(ctName(move.name)); setOpen(false); }}>
                      <strong>{move.name}</strong>
                      {move.type ? <TypeIcon type={move.type} /> : <span className="hint">type variable</span>}
                      <span>{powerText(move)}</span>
                      <span>{accuracyText(move)}</span>
                      <span className="ct-effect">{move.effect ?? ""}</span>
                    </li>
                  ))}
                </ul>
              )}
        </div>
      )}
    </div>
  );
}
