import { useEffect, useState } from "react";
import type { GameAdapter } from "../data/gameAdapter";
import { restsAt } from "../domain/character";
import { repeat } from "../polling";
import type { Character } from "../types";

/** How often is read again whether a game master is connected. */
const WAIT_POLL_MS = 60_000;

/** What a character waits for. */
export interface TableWait {
  /** No game master of the table (of any of its tables, from its own sheet) is connected. */
  alone: boolean;
  fighting: boolean;
}

const NOTHING: TableWait = { alone: false, fighting: false };

/** Nothing awaited until it is known, nor while it is not `watched`: the base refuses anyway. */
export function useTableWait(adapter: GameAdapter, { id, tableIds }: Pick<Character, "id" | "tableIds">, tableId: string | null, watched: boolean): TableWait {
  const [wait, setWait] = useState(NOTHING);
  const tables = (tableId === null ? tableIds : [tableId]).join(" ");
  useEffect(() => {
    if (!watched) {
      setWait(NOTHING);
      return undefined;
    }
    let live = true;
    const reading = repeat(async () => {
      const found = await Promise.all(tables.split(" ").filter(Boolean).map((one) => adapter.tableShopping(one)));
      if (live) setWait({ alone: !found.some(({ masterOnline }) => masterOnline), fighting: found.some(({ fighting }) => fighting.includes(id)) });
    }, () => WAIT_POLL_MS);
    return () => {
      live = false;
      reading.stop();
    };
  }, [adapter, watched, id, tables]);
  return wait;
}

/** Why its player waits: no game master is connected (migration 0025), or it camps until one moves the clock (0026); "": it does not. */
export type Away = "" | "alone" | "camping";

/** Meanwhile its player changes nothing but the order, the nicknames and the texts (31/12/2026). */
export function useMasterAway(adapter: GameAdapter, character: Character, tableId: string | null, player: boolean): Away {
  const waits = player && !character.npc;
  const { alone } = useTableWait(adapter, character, tableId, waits);
  return !waits ? "" : alone ? "alone" : restsAt(character, tableId) ? "camping" : "";
}
