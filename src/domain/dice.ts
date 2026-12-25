/**
 * The one place where the site rolls dice (DOCUMENT_CODAGE.md, « dice »): d20, d100, d1000, a die of any size and
 * ranges. Rolls come from a seed, so that the same seed gives the same rolls in the same order (a fight can be played
 * again, a player cannot roll again to get better), and every roll is kept for the game master to read.
 */

/** One roll of the journal: what was rolled, for what, and what came out. */
export interface DiceRoll {
  label: string;
  sides: number;
  value: number;
}

export interface Dice {
  /** What the rolls come from. */
  readonly seed: string;
  /** How many rolls were made with this seed, those made before these dice were created included. */
  readonly drawn: number;
  /** Every roll made with these dice, oldest first. */
  readonly rolls: readonly DiceRoll[];
  /** A whole number from 1 to `sides`. */
  roll(sides: number, label?: string): number;
  d20(label?: string): number;
  d100(label?: string): number;
  d1000(label?: string): number;
  /** A whole number from `min` to `max`, both included. */
  range(min: number, max: number, label?: string): number;
}

/** Four 32-bit numbers from a text (cyrb128): two close seeds give unrelated rolls. */
function hash(seed: string): [number, number, number, number] {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let index = 0; index < seed.length; index += 1) {
    const code = seed.charCodeAt(index);
    h1 = h2 ^ Math.imul(h1 ^ code, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ code, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ code, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ code, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 19), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  return [h1 >>> 0, (h2 ^ h1) >>> 0, (h3 ^ h1) >>> 0, (h4 ^ h1) >>> 0];
}

/** Numbers from 0 (included) to 1 (excluded) that follow from four 32-bit numbers (sfc32). */
function generator([a, b, c, d]: [number, number, number, number]): () => number {
  return () => {
    const sum = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + sum) | 0;
    return (sum >>> 0) / 4294967296;
  };
}

function checkSides(sides: number) {
  if (!Number.isInteger(sides) || sides < 1) throw new Error(`Dé à ${sides} faces : nombre de faces invalide.`);
}

function diceFrom(seed: string, drawnBefore: number, next: (sides: number) => number): Dice {
  const rolls: DiceRoll[] = [];
  const roll = (sides: number, label = `d${sides}`) => {
    checkSides(sides);
    const value = next(sides);
    rolls.push({ label, sides, value });
    return value;
  };
  return {
    seed,
    get drawn() { return drawnBefore + rolls.length; },
    rolls,
    roll,
    d20: (label) => roll(20, label ?? "d20"),
    d100: (label) => roll(100, label ?? "d100"),
    d1000: (label) => roll(1000, label ?? "d1000"),
    range(min, max, label) {
      if (!Number.isInteger(min) || !Number.isInteger(max) || max < min) throw new Error(`Plage de dé invalide : ${min} à ${max}.`);
      return min - 1 + roll(max - min + 1, label ?? `${min} à ${max}`);
    },
  };
}

/** A seed nobody can guess, for a new fight or a new encounter. */
export function randomSeed(): string {
  const values = new Uint32Array(2);
  globalThis.crypto.getRandomValues(values);
  return Array.from(values, (value) => value.toString(36)).join("-");
}

/**
 * Dice that follow from a seed. `drawn`: how many rolls were already made with this seed (a saved fight goes on
 * where it stopped).
 */
export function createDice(seed: string = randomSeed(), drawn = 0): Dice {
  const random = generator(hash(seed));
  for (let index = 0; index < drawn; index += 1) random();
  return diceFrom(seed, drawn, (sides) => Math.floor(random() * sides) + 1);
}

/**
 * Dice that give the listed results one after the other: the dice a game master rolled on the table, or those of a
 * test. A result that the die cannot give, or a roll after the last result, is an error.
 */
export function scriptedDice(values: readonly number[]): Dice {
  let index = 0;
  return diceFrom("résultats imposés", 0, (sides) => {
    if (index >= values.length) throw new Error("Plus de résultat de dé imposé.");
    const value = values[index];
    index += 1;
    if (!Number.isInteger(value) || value < 1 || value > sides) throw new Error(`Résultat ${value} impossible sur un dé à ${sides} faces.`);
    return value;
  });
}
