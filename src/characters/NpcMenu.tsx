import { useRef, useState } from "react";
import type { GameAdapter } from "../data/gameAdapter";
import { log } from "../logger";
import type { Character, Table } from "../types";
import { characterName, type CharacterView } from "./CharacterPrompts";

/**
 * A game master brings an NPC to a table from its page (question of 01/01/2027): a new one, or one of theirs that does not play there yet.
 * Then « Déplacer », under the map, puts it where they click.
 */
export function NpcMenu({ adapter, table, characters, onView, onChanged }: {
  adapter: GameAdapter;
  table: Table;
  /** Those of the account. */
  characters: readonly Character[];
  onView: (view: CharacterView) => void;
  /** The characters of the account and of the table are to be read again. */
  onChanged: () => Promise<void> | void;
}) {
  const menu = useRef<HTMLDetailsElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const begun = characters.some((one) => one.draft);
  const others = characters.filter((one) => one.npc && !one.draft && !one.tableIds.includes(table.id));

  async function act(action: () => Promise<unknown>, fallback: string) {
    setError("");
    setBusy(true);
    try {
      await action();
      await onChanged();
      if (menu.current) menu.current.open = false;
    } catch (caught) {
      setError(caught instanceof Error && caught.message ? caught.message : fallback);
    } finally {
      setBusy(false);
    }
  }
  const create = () => act(async () => {
    // One creation at a time: a creation begun is taken up again.
    if (!begun) await adapter.createCharacter({ npc: true, tableId: table.id });
    onView({ kind: "wizard", tableId: table.id });
  }, "Création impossible.");
  const add = (npc: Character) => act(async () => {
    await adapter.setCharacterTable(npc.id, table.id, true);
    log("action", `🎭 ${characterName(npc)} (PNJ) vient à « ${table.name} »`);
  }, "Ajout impossible.");

  return (
    <details ref={menu} className="npc-menu">
      <summary title="Ajouter un PNJ à cette table">🎭 Ajouter un PNJ</summary>
      <div>
        <button type="button" className="primary" disabled={busy} onClick={() => { void create(); }}>{begun ? "Reprendre la création en cours" : "➕ Nouveau PNJ"}</button>
        {others.map((one) => <button key={one.id} type="button" className="secondary" disabled={busy} onClick={() => { void add(one); }}>{characterName(one)}</button>)}
        <p className="hint">Ensuite, sous la carte, choisissez-le dans « Déplacer », puis cliquez là où il se tient.</p>
        {error && <p className="error" role="alert">{error}</p>}
      </div>
    </details>
  );
}
