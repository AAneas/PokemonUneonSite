// The workbook rounds decimal numbers; binary fractions do not hold them exactly (1.15 × 20 is 22.999…).
// A tiny margin keeps a result that is a whole number on paper from falling to the number below.
const MARGIN = 1e-9;

/** FLOOR of the workbook. */
export function floor(value: number): number {
  return Math.floor(value + MARGIN);
}

/** ROUND of the workbook: a half goes away from zero. */
export function round(value: number): number {
  return value < 0 ? -Math.floor(-value + 0.5 + MARGIN) : Math.floor(value + 0.5 + MARGIN);
}
