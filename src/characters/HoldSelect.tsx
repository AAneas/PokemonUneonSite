import { itemLabel, type ItemsData } from "../data/itemsData";

/** The value of « — » (nothing): the object held goes back to the bag. */
const NOTHING = "\u0000rien";

/**
 * The list of the objects of the bag a Pokémon may hold (questionnaire 79): a small button 🎀 while the buttons are
 * emojis (demands of 27 and 28/12/2026). Its first line is « — » (nothing), which gives the object held back to the bag,
 * in place of a button « Reprendre » (demands of 28/12/2026: « Rien », then « — »).
 */
export function HoldSelect({ label, held, holdable, items, emoji, onHold }: {
  /** Who holds it, for the screen readers. */
  label: string;
  held: string | null;
  holdable: ReadonlyArray<{ item: string; quantity: number }>;
  items: ItemsData | null;
  /** The buttons are emojis: only 🎀 shows. */
  emoji: boolean;
  onHold: (item: string | null) => void;
}) {
  return (
    <select
      className={`hold-select${emoji ? " hold-select-emoji" : ""}`}
      aria-label={`Faire tenir un objet à ${label}`}
      title={held ? "Faire tenir autre chose, ou rien" : "Faire tenir un objet"}
      value=""
      onChange={(event) => {
        const value = event.target.value;
        if (value === NOTHING) onHold(null);
        else if (value) onHold(value);
      }}
    >
      {/* What the closed list shows, not among its lines. */}
      <option value="" hidden>{emoji ? "🎀" : held ? "Faire tenir autre chose…" : "Faire tenir…"}</option>
      <option value={NOTHING} disabled={!held} title="Ne rien tenir : l'objet tenu retourne dans le sac">—</option>
      {holdable.map((line) => <option key={line.item} value={line.item}>{`${itemLabel(items, line.item)} (×${line.quantity})`}</option>)}
    </select>
  );
}
