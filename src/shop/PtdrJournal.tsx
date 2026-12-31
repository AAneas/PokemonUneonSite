import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { characterName } from "../characters/CharacterPrompts";
import { Dialog } from "../components/Dialog";
import { Required } from "../components/Required";
import type { GameAdapter } from "../data/gameAdapter";
import { MOST_PTDR, ptdrText, signedPtdr } from "../domain/rules/shop";
import { log } from "../logger";
import type { Character, PtdrLine } from "../types";
import { ptdrReasonText } from "./ptdrText";
import "./shop.css";

/**
 * The journal of the PtdR of a character (S30, migration 0021), over its sheet: each gain and each loss, why, by whom, and the
 * balance it left. Its player reads it; a game master of its table gives PtdR here, or takes some, and says why.
 */

/** As many lines as the base gives at once. */
const PAGE = 50;
const MOST_NOTE = 80;

export default function PtdrJournal({ adapter, character, masterTable, onChanged, onClose }: {
  adapter: GameAdapter;
  character: Character;
  /** A table the user leads, where the character plays; null: they only read. */
  masterTable: string | null;
  onChanged: (character: Character) => void;
  onClose: () => void;
}) {
  const [lines, setLines] = useState<readonly PtdrLine[] | null>(null);
  /** Older lines are left. */
  const [more, setMore] = useState(false);
  const opened = useRef(false);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { id, ptdr } = character;

  const failed = useCallback((caught: unknown, fallback: string) => setError(caught instanceof Error ? caught.message : fallback), []);
  // Read again when the balance changes: the player buys, the fight ends.
  useEffect(() => {
    let current = true;
    adapter.listPtdr(id, null).then((latest) => {
      if (!current) return;
      const oldest = latest[latest.length - 1]?.id ?? 0;
      setLines((known) => [...latest, ...(known ?? []).filter((line) => line.id < oldest)]);
      if (!opened.current) setMore(latest.length === PAGE);
      opened.current = true;
    }, (caught: unknown) => { if (current) failed(caught, "Journal illisible."); });
    return () => { current = false; };
  }, [adapter, id, ptdr, failed]);

  async function act(action: () => Promise<void>, fallback: string) {
    setError("");
    setBusy(true);
    try {
      await action();
    } catch (caught) {
      failed(caught, fallback);
    } finally {
      setBusy(false);
    }
  }

  const readOlder = () => act(async () => {
    const older = await adapter.listPtdr(id, lines?.[lines.length - 1]?.id ?? null);
    setLines((known) => [...(known ?? []), ...older]);
    setMore(older.length === PAGE);
  }, "Journal illisible.");

  const value = Number(amount);
  const good = Number.isInteger(value) && value > 0 && value <= MOST_PTDR;
  const change = (sign: 1 | -1) => {
    if (!masterTable || !good || busy) return;
    void act(async () => {
      const changed = await adapter.changePtdr(masterTable, id, sign * value, "master", note.trim());
      log("action", `⭐ ${characterName(character)} : ${signedPtdr(sign * value)}${note.trim() ? ` (${note.trim()})` : ""}`);
      setAmount("");
      setNote("");
      onChanged(changed);
    }, "PtdR impossibles à changer.");
  };

  return (
    <Dialog
      className="ptdr-dialog" titleId="ptdr-title" title="🧾 Journal des PtdR" onClose={onClose}
      aside={<span className="shop-balance">{characterName(character)} · ⭐ <strong>{ptdrText(ptdr)}</strong></span>}
    >
      <section className="panel">
        {error && <p className="error" role="alert">{error}</p>}
        {masterTable && (
          <form className="ptdr-form" aria-label="Donner ou retirer des PtdR" onSubmit={(event: FormEvent) => { event.preventDefault(); change(1); }}>
            <label><span>Montant <Required /></span>
              <input type="number" min={1} max={MOST_PTDR} step={1} value={amount} aria-label="Montant" onChange={(event) => setAmount(event.target.value)} />
            </label>
            <label className="ptdr-note">Motif
              <input type="text" maxLength={MOST_NOTE} value={note} placeholder="Bonne action, vol, mission…" onChange={(event) => setNote(event.target.value)} />
            </label>
            <button type="submit" className="secondary" disabled={busy || !good}>➕ Donner</button>
            <button type="button" className="secondary" disabled={busy || !good} onClick={() => change(-1)}>➖ Retirer</button>
          </form>
        )}
        {lines === null ? !error && <p className="empty" role="status">Chargement…</p> : lines.length === 0 ? <p className="empty">Aucun PtdR gagné ni dépensé.</p> : (
          <ol className="ptdr-lines" aria-label="Du plus récent au plus ancien">
            {lines.map((line) => (
              <li key={line.id}>
                <span>{ptdrReasonText(line)}</span>
                <b data-loss={line.amount < 0 || undefined}>{signedPtdr(line.amount)}</b>
                <small>
                  <time dateTime={line.createdAt}>{new Date(line.createdAt).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}</time>
                  {[line.authorName, line.tableName].filter(Boolean).map((one) => ` · ${one}`).join("")}
                </small>
                <small>{ptdrText(line.balance)}</small>
              </li>
            ))}
          </ol>
        )}
        {more && <button type="button" className="secondary" disabled={busy} onClick={() => { void readOlder(); }}>Voir les plus anciennes</button>}
      </section>
    </Dialog>
  );
}
