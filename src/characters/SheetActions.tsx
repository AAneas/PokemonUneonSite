import { useEffect, useRef, useState, type FormEvent } from "react";
import { CloseIcon } from "../components/Icons";
import captureIcon from "../assets/capture.png";
import type { GameAdapter } from "../data/gameAdapter";
import { isMissingFunction } from "../data/rpc";
import { DICE_LABELS, diceOutcome, rollD1000 } from "../domain/character";
import { ofName } from "../domain/words";
import { log } from "../logger";
import type { Character, Table } from "../types";

/*
 * The second part of the sheet (questionnaires 63 and 67, migration 0010): the dice rolled in front of the table,
 * the precise HP a game master gives, and the short notices of the sheet.
 */

const reason = (caught: unknown, fallback: string) => (caught instanceof Error ? caught.message : fallback);

/** How long a notice of the sheet stays, in milliseconds. */
export const NOTICE_MS = 10000;
/** How long a button of the dice keeps the colour of a notable roll, in milliseconds. */
export const DICE_FLASH_MS = 2500;

export interface SheetNotice {
  key: number;
  text: string;
  action?: { label: string; run: () => void };
}

/** Short notices that go after a few seconds (a move to learn, an evolution within reach). */
export function useSheetNotices() {
  const [notices, setNotices] = useState<SheetNotice[]>([]);
  useEffect(() => {
    if (!notices.length) return;
    const timer = window.setTimeout(() => setNotices((current) => current.slice(1)), NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [notices]);
  return {
    notices,
    add: (added: Array<Omit<SheetNotice, "key">>) => setNotices((current) => [
      ...current, ...added.map((notice, index) => ({ ...notice, key: Date.now() + index + Math.random() })),
    ]),
    dismiss: (key: number) => setNotices((current) => current.filter((notice) => notice.key !== key)),
  };
}

export function SheetNotices({ notices, onDismiss }: { notices: SheetNotice[]; onDismiss: (key: number) => void }) {
  if (!notices.length) return null;
  return (
    <div className="sheet-notices" role="status" aria-live="polite">
      {notices.map((notice) => (
        <p key={notice.key} className="sheet-notice">
          <span>{notice.text}</span>
          {notice.action && (
            <button type="button" className="link-button" onClick={() => { onDismiss(notice.key); notice.action?.run(); }}>{notice.action.label}</button>
          )}
          <button type="button" className="event-toast-close" aria-label="Fermer" onClick={() => onDismiss(notice.key)}><CloseIcon /></button>
        </p>
      ))}
    </div>
  );
}

/**
 * The dice of the sheet (decisions of 25 and 26/12/2026): their results are shown, unlike those the rules draw. The
 * base rolls them, in front of a table of the character, and the journal of that table notes them; only a game
 * master of the table may roll in secret. A character who plays nowhere rolls for its player alone.
 */
export function DiceBox({ adapter, character, tables, contextTable, masteredTables }: {
  adapter: GameAdapter;
  character: Character;
  /** The tables of the viewer. */
  tables: Table[];
  /** The table the sheet was opened from, if any. */
  contextTable: string | null;
  masteredTables: string[];
}) {
  const choices = character.tableIds.filter((id) => tables.some((table) => table.id === id));
  const first = (contextTable && choices.includes(contextTable) ? contextTable : null)
    ?? character.activeIn.find((id) => choices.includes(id)) ?? choices[0] ?? null;
  const [tableId, setTableId] = useState<string | null>(first);
  const [faces, setFaces] = useState("6");
  const [secret, setSecret] = useState(false);
  // The last roll: its number is all that shows; what was rolled and who saw it are told under the pointer.
  const [result, setResult] = useState<{ value: number; detail: string } | null>(null);
  // A shiny on the 🌟, a high roll of the Poké Ball: the button takes a colour for a moment.
  const [flash, setFlash] = useState<"shiny" | "capture" | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => setTableId(first), [first]);
  useEffect(() => {
    if (!flash) return;
    const timer = window.setTimeout(() => setFlash(null), DICE_FLASH_MS);
    return () => window.clearTimeout(timer);
  }, [flash, result]);
  const leads = tableId !== null && masteredTables.includes(tableId);
  const tableName = (id: string) => tables.find((table) => table.id === id)?.name ?? "la table";
  const name = character.sheet.name || "ce personnage";

  async function roll(sides: number, label: string) {
    setError("");
    setBusy(true);
    const labelText = label ? ` (${label})` : "";
    try {
      let value: number;
      let where: string;
      try {
        const event = await adapter.rollDice(tableId, character.id, sides, label, leads && secret);
        value = Number(event.payload.value);
        where = tableId === null ? "personne d'autre ne le voit (aucune table)"
          : leads && secret ? `en secret, pour les meneurs de « ${tableName(tableId)} »` : `annoncé à « ${tableName(tableId)} »`;
      } catch (caught) {
        // Without the migration 0010, the die is rolled here, as before, and announced to nobody.
        if (!isMissingFunction(caught)) throw caught;
        value = sides === 1000 ? rollD1000() : Math.floor(Math.random() * sides) + 1;
        where = "non annoncé (la base n'est pas encore à jour)";
      }
      const text = `d${sides}${labelText} : ${value}`;
      setResult({ value, detail: `${text} — ${where}` });
      setFlash(diceOutcome(sides, value, label));
      log("action", `Dé de la fiche ${ofName(name)} — ${text}, ${where}`);
    } catch (caught) {
      setError(reason(caught, "Lancer impossible."));
    } finally {
      setBusy(false);
    }
  }

  const sides = Math.trunc(Number(faces));
  const valid = Number.isFinite(sides) && sides >= 2 && sides <= 100000;
  return (
    // In the header of the sheet, left of the printer: the die, its faces, then the capture and the shininess.
    <section className="dice-box" aria-label="Dés">
      <div className="dice-actions">
        {choices.length > 1 && (
          <select aria-label="Lancer devant" title="Table devant laquelle les dés sont lancés" value={tableId ?? ""} onChange={(event) => setTableId(event.target.value || null)}>
            {choices.map((id) => <option key={id} value={id}>{tableName(id)}</option>)}
          </select>
        )}
        {leads && (
          <label className="checkbox dice-secret"><input type="checkbox" checked={secret} onChange={(event) => setSecret(event.target.checked)} /> En secret (meneurs seulement)</label>
        )}
        {/* The number alone, left of the die, in the font of the text (decision of 26/12/2026). */}
        <span className="dice-result" role="status" aria-label="Résultat du dé" title={result?.detail}>{result ? result.value : ""}</span>
        <button type="button" className="secondary dice-button" aria-label="Lancer le dé" title="Lancer le dé" disabled={!valid || busy} onClick={() => { void roll(sides, ""); }}>🎲</button>
        <input className="dice-faces" type="number" aria-label="Faces" title="Nombre de faces du dé" min={2} max={100000} value={faces} onChange={(event) => setFaces(event.target.value)} />
        <button type="button" className={`secondary dice-button${flash === "capture" ? " dice-flash-capture" : ""}`} aria-label="d100 (capture)" title="Capture (d100)" disabled={busy} onClick={() => { void roll(100, DICE_LABELS.capture); }}>
          <img src={captureIcon} alt="" className="dice-pokeball" />
        </button>
        <button type="button" className={`secondary dice-button${flash === "shiny" ? " dice-flash-shiny" : ""}`} aria-label="d1000 (chromaticité)" title="Chromaticité (d1000)" disabled={busy} onClick={() => { void roll(1000, DICE_LABELS.shiny); }}>🌟</button>
      </div>
      {choices.length === 1 && tableId && <p className="dice-hint">Les jets sont annoncés à « {tableName(tableId)} ».</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}

/**
 * Precise HP for a game master (questionnaire 67): type a number, then set the HP to it, add it or take it away.
 * The HP stay between 0 and their most; at their most, they are kept as such.
 */
export function HpControl({ hp, max, label, onSet }: { hp: number | null; max: number | null; label: string; onSet: (hp: number | null) => Promise<void> }) {
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const current = hp ?? max;
  // The arrows of an empty field start from the HP it shows as a hint: the current ones (pointer on the arrows, or keys).
  const onArrows = useRef({ at: 0, step: 0 });
  const stepFromCurrent = (step: number) => { if (current !== null) setAmount(String(Math.max(0, current + step))); };
  const value = Math.trunc(Number(amount));
  const valid = amount.trim() !== "" && Number.isFinite(value) && value >= 0;

  async function apply(next: number) {
    setError("");
    setBusy(true);
    const bounded = Math.max(0, max === null ? next : Math.min(max, next));
    try {
      await onSet(max !== null && bounded >= max ? null : bounded);
      setAmount("");
    } catch (caught) {
      setError(reason(caught, "Changement des PV impossible."));
    } finally {
      setBusy(false);
    }
  }

  const submit = (event: FormEvent) => { event.preventDefault(); if (valid) void apply(value); };
  return (
    <form className="hp-control" onSubmit={submit} aria-label={`PV ${ofName(label)}`}>
      <label>
        PV
        <input
          type="number"
          min={0}
          value={amount}
          placeholder={current === null ? "" : String(current)}
          onKeyDown={(event) => {
            if (amount !== "" || current === null || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
            event.preventDefault();
            stepFromCurrent(event.key === "ArrowUp" ? 1 : -1);
          }}
          onPointerDown={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            // The arrows are at the right of the field: the upper one adds, the lower one takes away.
            onArrows.current = event.clientX > box.right - 24
              ? { at: Date.now(), step: event.clientY < box.top + box.height / 2 ? 1 : -1 }
              : { at: 0, step: 0 };
          }}
          onChange={(event) => {
            // The browser steps an empty field from 0: from the current HP instead.
            if (amount === "" && current !== null && Date.now() - onArrows.current.at < 1000 && event.target.value !== "") {
              stepFromCurrent(onArrows.current.step);
              return;
            }
            setAmount(event.target.value);
          }}
        />
      </label>
      {/* As high as the field; signs while the buttons are emojis, their names when they are written in full (the page
          writes them from their aria-label), « Ajouter » and « Retirer » never apart (demand of 27/12/2026). */}
      <button type="submit" className="secondary" aria-label="Fixer" title="Fixer les PV à ce nombre" disabled={!valid || busy}>=</button>
      <span className="hp-steps">
        <button type="button" className="secondary" aria-label="Ajouter" title="Ajouter ce nombre de PV" disabled={!valid || busy || current === null} onClick={() => { void apply((current ?? 0) + value); }}>+</button>
        <button type="button" className="secondary" aria-label="Retirer" title="Retirer ce nombre de PV" disabled={!valid || busy || current === null} onClick={() => { void apply((current ?? 0) - value); }}>-</button>
      </span>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}
