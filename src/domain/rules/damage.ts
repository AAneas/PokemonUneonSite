/**
 * Damage of one hit (workbook, 💥Combats, K2; DOCUMENT_CODAGE.md, « Slice verticale 2 » and annexe A.6):
 *
 *   damage = round(1,29 × ⌊(⌊⌊(level × 0,4 + 2) × attack × power / defense⌋ / 50⌋ + 2) × bonus × type 1 × type 2⌋ × weather)
 *   critical hit = round(damage × 1,5)
 */
import { typeMultiplierAgainst } from "../../data/typeEffectiveness";
import { floor, round } from "./rounding";

export const WEATHERS = ["Rien", "Zénith", "Pluie", "Grêle", "Tempête de sable"] as const;
export type Weather = typeof WEATHERS[number];

const WEATHER_BOOSTS: Record<Weather, { boosted?: string; weakened?: string }> = {
  Rien: {},
  Zénith: { boosted: "Feu", weakened: "Eau" },
  Pluie: { boosted: "Eau", weakened: "Feu" },
  Grêle: { boosted: "Glace", weakened: "Plante" },
  "Tempête de sable": { boosted: "Sol", weakened: "Vol" },
};

/** × 1,5 for the type the weather helps, × 0,5 for the one it hinders, 1 otherwise. */
export function weatherMultiplier(moveType: string, weather: Weather): number {
  const { boosted, weakened } = WEATHER_BOOSTS[weather];
  if (moveType === boosted) return 1.5;
  if (moveType === weakened) return 0.5;
  return 1;
}

export const STAB = 1.25;
export const CRITICAL = 1.5;
/** A burnt Pokémon attacks with three quarters of its Attack and Special Attack. */
export const BURN_ATTACK = 0.75;

/** × 1,25 for each type the move shares with the Pokémon that uses it. */
export function stabMultiplier(moveType: string, attackerTypes: readonly string[]): number {
  return new Set(attackerTypes).has(moveType) ? STAB : 1;
}

export interface DamageInput {
  level: number;
  /** Attack for a physical move, Special Attack for a special one. */
  attack: number;
  /** Power of the hit. Zero or less: the move deals no damage. */
  power: number;
  moveType: string;
  /** Defense for a physical move, Special Defense for a special one. */
  defense: number;
  defenderTypes: readonly string[];
  /** The multiplier typed in by the game master: held items, abilities, raised statistics… 1 when left out. */
  bonus?: number;
  /** The types of the Pokémon that attacks, for the STAB; left out: no STAB (as in the examples of the workbook). */
  attackerTypes?: readonly string[];
  weather?: Weather;
  /** The multiplier of the types when the fight knows better than the table (a Pokémon brought down to the ground…). */
  effectiveness?: number;
  /** What the weather does to this move when it is not what it does to its type (« Hydrovapeur » under Zénith). */
  weatherFactor?: number;
}

export interface DamageResult {
  damage: number;
  /** What a critical hit deals instead. */
  critical: number;
  /** The product of the type multipliers: 0, 0.25, 0.5, 1, 2 or 4. */
  effectiveness: number;
  stab: number;
  weather: number;
}

export function computeDamage(input: DamageInput): DamageResult {
  const effectiveness = input.effectiveness ?? typeMultiplierAgainst(input.moveType, input.defenderTypes);
  const stab = input.attackerTypes ? stabMultiplier(input.moveType, input.attackerTypes) : 1;
  const weather = input.weatherFactor ?? weatherMultiplier(input.moveType, input.weather ?? "Rien");
  // ASSUMPTION: a move without power deals no damage (the formula alone would give 3 with a power of 0).
  if (input.power <= 0) return { damage: 0, critical: 0, effectiveness, stab, weather };
  // A Defense of 0 cannot divide: a Pokémon always has at least 1.
  const defense = Math.max(1, input.defense);
  // (level × 0,4 + 2) is (2 × level + 10) / 5: whole numbers until the division, as on paper.
  const base = Math.floor(((2 * input.level + 10) * input.attack * input.power) / (5 * defense));
  const beforeWeather = floor((Math.floor(base / 50) + 2) * (input.bonus ?? 1) * stab * effectiveness);
  const damage = round(1.29 * beforeWeather * weather);
  return { damage, critical: round(damage * CRITICAL), effectiveness, stab, weather };
}

/** "C'est super efficace !" and the like, for the journal of a fight; nothing for a usual hit. */
export function effectivenessText(effectiveness: number): string {
  if (effectiveness === 0) return "Ça n'a aucun effet.";
  if (effectiveness > 1) return "C'est super efficace !";
  if (effectiveness < 1) return "Ce n'est pas très efficace…";
  return "";
}
