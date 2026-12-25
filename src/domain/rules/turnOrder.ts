/**
 * Who plays first in a turn: the highest priority, then the highest Speed; the server draws between equals
 * (DOCUMENT_CODAGE.md, annexe I.7, « Combat : ordre de jeu »).
 */
import type { Dice } from "../dice";

export interface Ordered {
  priority: number;
  speed: number;
}

export function turnOrder<T extends Ordered>(entries: readonly T[], dice: Dice): T[] {
  const sorted = [...entries].sort((a, b) => b.priority - a.priority || b.speed - a.speed);
  const result: T[] = [];
  for (let start = 0; start < sorted.length;) {
    let end = start + 1;
    while (end < sorted.length && sorted[end].priority === sorted[start].priority && sorted[end].speed === sorted[start].speed) end += 1;
    // Equals are drawn one after the other: each draw picks the next one among those that are left.
    const group = sorted.slice(start, end);
    while (group.length > 1) result.push(...group.splice(dice.roll(group.length, "Égalité de Vitesse") - 1, 1));
    result.push(group[0]);
    start = end;
  }
  return result;
}
