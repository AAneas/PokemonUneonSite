/**
 * The tables whose fight is on the screen now (migration 0018): the HP it already shows are not announced once more by the
 * journal of the table (tableEvents.tsx), which receives them after each turn.
 */
const shown = new Map<string, number>();

/** The fight of a table comes on the screen; gives what to call once it leaves it. */
export function showBattleOf(tableId: string): () => void {
  shown.set(tableId, (shown.get(tableId) ?? 0) + 1);
  return () => {
    const left = (shown.get(tableId) ?? 1) - 1;
    if (left > 0) shown.set(tableId, left);
    else shown.delete(tableId);
  };
}

export const isBattleShown = (tableId: string | null): boolean => tableId !== null && shown.has(tableId);
