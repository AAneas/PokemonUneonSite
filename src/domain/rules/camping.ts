import type { Stats, StatName } from "./stats";

/**
 * Camping and cooking (slice 9, S36, questionnaire 123): with the Tente, out of a fight, a player cooks a meal of one
 * food of the bag (a berry, a mushroom, honey, milk) in a game where the pot must stay in the green zone of heat while it
 * is stirred regularly. The score (0 to 100) gives back HP to the Pokémon of the team (up to half their HP max, ×1,5 with
 * the title Campeur). Each Épice bonus of the bag put in the pot gives one effect of spice to all of them (demand of
 * 28/12/2026: six boxes on the pot, one spice a box); the score sets their strength (+10, +20 or +30 %), until the next
 * camping. The player proposes the meal, a game master validates it (migration 0015).
 *
 * At the pot (demands of 28/12/2026): one Pokémon heats (a move Feu, Vol or Électrique), one cools (Eau or Glace), the
 * highest level of the team by default; its level brings the heat a little closer to the middle of the green zone.
 * Without a Pokémon that heats, the player fans the fire (« Attiser », weaker); without one that cools, the fire dies
 * down by itself only.
 *
 * ASSUMPTIONS (to be confirmed): the thresholds of the strength (40 and 70), the effects offered, the share of the score
 * between the heat and the stirring, the food that adds its own effect (berries ×1,5 with the title Cuisinier), the HP
 * given back at each camping validated (no clock of the game yet to count the days), a meal without Épice bonus that
 * gives back HP only, the part of the level in the help of a Pokémon (up to 40 % of the way to the middle), a spoon
 * regular from a quarter of a turn a second (two presses of « Remuer »).
 */

export const TENT = "Tente";
export const BONUS_SPICE = "Épice bonus";
export const CAMPER_TITLE = "Campeur";
export const COOK_TITLE = "Cuisinier";

/** What a meal is made of: berries, mushrooms, honey, milk. */
export function isFood(item: string): boolean {
  return /^Baie /.test(item) || /Champignon/.test(item) || item === "Miel" || item === "Lait Meumeu";
}

/** The effects of the spice, one box of the pot each: an Épice bonus of the bag put in a box gives its effect. */
export const SPICE_EFFECTS = ["XP", "Attaque", "Défense", "Attaque Spé.", "Défense Spé.", "Vitesse"] as const;
export type SpiceEffect = (typeof SPICE_EFFECTS)[number];
/** The six effects at once, as the base keeps them in one text. */
export const ALL_EFFECTS = "Tout";

export function isSpiceEffect(effect: string): effect is SpiceEffect {
  return (SPICE_EFFECTS as readonly string[]).includes(effect);
}

/** The effects chosen, in the order of the boxes; null when one is unknown or chosen twice. */
export function chosenEffects(effects: unknown): SpiceEffect[] | null {
  if (!Array.isArray(effects)) return null;
  if (effects.some((one) => typeof one !== "string" || !isSpiceEffect(one)) || new Set(effects).size !== effects.length) return null;
  return SPICE_EFFECTS.filter((one) => effects.includes(one));
}

/** The effects as the base keeps them in one text: « Attaque, Vitesse »; « Tout » for the six. */
export function effectsLabel(effects: readonly string[]): string {
  return SPICE_EFFECTS.every((one) => effects.includes(one)) ? ALL_EFFECTS : effects.join(", ");
}

/** What a spice, or a meal, holds of effects. */
type Spiced = { effect?: string | null; effects?: readonly string[] | null };

/** The effects of a spice: its list, or what its text tells (a spice of before the boxes: one effect, or « Tout »). */
export function spiceEffects(spice: Spiced | null | undefined): string[] {
  if (!spice) return [];
  if (Array.isArray(spice.effects)) return [...spice.effects];
  if (!spice.effect) return [];
  return spice.effect === ALL_EFFECTS ? [...SPICE_EFFECTS] : spice.effect.split(", ");
}

/** The effects in a sentence: « Attaque », « Attaque et Vitesse », « XP, Attaque et Vitesse »; « tout » for the six. */
export function effectsText(effects: readonly string[]): string {
  if (SPICE_EFFECTS.every((one) => effects.includes(one))) return "tout";
  if (effects.length <= 1) return effects[0] ?? "";
  return `${effects.slice(0, -1).join(", ")} et ${effects[effects.length - 1]}`;
}

/** The strength of the spice: +10 % below 40, +20 % below 70, +30 % from 70 on. */
export function spiceBonus(score: number): 10 | 20 | 30 {
  return score >= 70 ? 30 : score >= 40 ? 20 : 10;
}

const SPICED_STATS: Readonly<Record<string, StatName>> = {
  Attaque: "attack",
  Défense: "defense",
  "Attaque Spé.": "specialAttack",
  "Défense Spé.": "specialDefense",
  Vitesse: "speed",
};

/** The statistics with the spice of the character (the HP never change; the XP is not counted by the site yet). */
export function withSpice(stats: Stats, spice: (Spiced & { bonus: number }) | null | undefined): Stats {
  const names = new Set(spiceEffects(spice).map((effect) => SPICED_STATS[effect]).filter((name): name is StatName => name !== undefined));
  if (!spice || names.size === 0) return stats;
  const spiced = { ...stats };
  for (const name of names) spiced[name] = Math.floor((spiced[name] * (100 + spice.bonus)) / 100);
  return spiced;
}

/** The text of a spice: « Attaque +20 % », « Attaque et Vitesse +20 % », « tout +30 % ». */
export function spiceText(spice: Spiced & { bonus: number }): string {
  return `${effectsText(spiceEffects(spice))} +${spice.bonus} %`;
}

const clampScore = (score: number) => Math.max(0, Math.min(100, Math.round(score)));

/** The HP the score gives back to a Pokémon: up to half its HP max, ×1,5 with the title Campeur. */
export function campHeal(maxHp: number, score: number, camper: boolean): number {
  return Math.floor((maxHp * clampScore(score) * (camper ? 3 : 2)) / 400);
}

/** The share of its HP max the score gives back to each Pokémon, in hundredths, as `campHeal`. */
export function campHealShare(score: number, camper: boolean): number {
  return Math.floor((clampScore(score) * (camper ? 3 : 2)) / 4);
}

/** The HP a food adds (its own effect), as a range: the Baie Oran 10 + 1d5, the Baie Sitrus 25 + 1d10, the milk 100. */
export const FOOD_HEALS: Readonly<Record<string, readonly [number, number]>> = {
  "Baie Oran": [11, 15],
  "Baie Sitrus": [26, 35],
  "Lait Meumeu": [100, 100],
};

/** The HP a food adds for a draw from 0 to 1; berries ×1,5 with the title Cuisinier. */
export function foodHeal(food: string, draw: number, cook: boolean): number {
  const range = FOOD_HEALS[food];
  if (!range) return 0;
  const heal = range[0] + Math.min(range[1] - range[0], Math.floor(draw * (range[1] - range[0] + 1)));
  return cook && /^Baie /.test(food) ? Math.floor((heal * 3) / 2) : heal;
}

/** The HP a food adds, as the result of the meal tells them: « 11 à 15 », « 100 »; berries ×1,5 with the title Cuisinier. */
export function foodHealText(food: string, cook: boolean): string | null {
  const range = FOOD_HEALS[food];
  if (!range) return null;
  const [least, most] = [foodHeal(food, 0, cook), foodHeal(food, 0.999999, cook)];
  return least === most ? String(least) : `${least} à ${most}`;
}

/** The statuses a food cures, as the berries do (Baie Prine: all). */
const FOOD_CURES: Readonly<Record<string, readonly string[]>> = {
  "Baie Fraive": ["Poison", "Poison grave", "Brûlure"],
  "Baie Ceriz": ["Sommeil", "Gel", "Paralysie"],
};

export function foodCures(food: string, status: string | null): boolean {
  if (!status) return false;
  if (food === "Baie Prine") return true;
  return FOOD_CURES[food]?.includes(status) ?? false;
}

/** What a food cures, as the result of the meal tells it; null: nothing. */
export function foodCureText(food: string): string | null {
  if (food === "Baie Prine") return "soigne toutes les altérations d'état";
  if (food === "Baie Fraive") return "soigne le poison et la brûlure";
  if (food === "Baie Ceriz") return "soigne le sommeil, le gel et la paralysie";
  return null;
}

// The Pokémon at the pot (questionnaire 123, demands of 28/12/2026): one heats, one cools.

export type PotSide = "heat" | "cool";
/** The types of the moves that heat the pot (the fire, the wind that fans it, the electricity) and of those that cool it. */
export const HEAT_TYPES: readonly string[] = ["Feu", "Vol", "Électrique"];
export const COOL_TYPES: readonly string[] = ["Eau", "Glace"];
/** Without a Pokémon that heats, the player fans the fire: as a move Vol does. */
export const FAN_TYPE = "Vol";

/** The type of the move a Pokémon helps with on that side of the pot: the first of the list it knows a move of; null: none. */
export function helpingType(moveTypes: Iterable<string>, side: PotSide): string | null {
  const types = new Set(moveTypes);
  return (side === "heat" ? HEAT_TYPES : COOL_TYPES).find((type) => types.has(type)) ?? null;
}

export interface PotHelper {
  id: string;
  level: number;
  /** The type of the move it helps with: what its help looks like. */
  type: string;
}

/**
 * The Pokémon that may help on that side of the pot, the highest level first: the first one helps unless the player
 * picks the next. `draw` gives each a number that settles the ties (at random by default).
 */
export function potHelpers(
  pokemon: ReadonlyArray<{ id: string; level: number; moveTypes: Iterable<string> }>, side: PotSide, draw: (id: string) => number = () => Math.random(),
): PotHelper[] {
  return pokemon
    .map((one) => ({ id: one.id, level: one.level, type: helpingType(one.moveTypes, side), tie: draw(one.id) }))
    .filter((one): one is PotHelper & { tie: number } => one.type !== null)
    .sort((a, b) => b.level - a.level || a.tie - b.tie)
    .map(({ id, level, type }) => ({ id, level, type }));
}

// The game of the pot (S36): the heat, from 0 to 100, must stay in the green zone; the spoon must turn regularly.

export const COOKING_SECONDS = 30;
export const GREEN_ZONE: readonly [number, number] = [45, 70];
export const GREEN_CENTRE = (GREEN_ZONE[0] + GREEN_ZONE[1]) / 2;
/** Turns of the spoon by second that count as regular: from two presses of « Remuer » a second on. */
export const STIR_RANGE: readonly [number, number] = [0.25, 1.5];
/** A press of « Remuer » (the button, the space bar): an eighth of a turn (demand of 28/12/2026). */
export const STIR_TURN = 1 / 8;
/** The fire dies down by itself, in degrees by second. */
export const COOLING = 3;

export type PotAction = "attiser" | "chauffer" | "refroidir";
/** What each action does to the heat: the fan of the player (no Pokémon that heats), the Pokémon that heats, the one that cools. */
export const POT_ACTIONS: Readonly<Record<PotAction, number>> = { attiser: 8, chauffer: 16, refroidir: -16 };
/** The most a Pokémon (level 100) brings its help back towards the middle of the green zone: 40 % of the way left. */
export const MOST_AIM = 0.4;

/** The part of the way to the middle of the green zone a Pokémon of that level makes up for. */
export function potAim(level: number): number {
  return (MOST_AIM * Math.max(0, Math.min(100, level))) / 100;
}

export interface Cooking {
  elapsed: number;
  heat: number;
  /** Turns of the spoon by second, over the last second. */
  stirring: number;
  /** Seconds spent in the green zone, and stirring regularly. */
  inZone: number;
  regular: number;
}

const clampHeat = (heat: number) => Math.max(0, Math.min(100, heat));

export function startCooking(): Cooking {
  return { elapsed: 0, heat: 35, stirring: 0, inZone: 0, regular: 0 };
}

export function cookingDone(cooking: Cooking): boolean {
  return cooking.elapsed >= COOKING_SECONDS;
}

export function inGreenZone(heat: number): boolean {
  return heat >= GREEN_ZONE[0] && heat <= GREEN_ZONE[1];
}

export function regularStirring(stirring: number): boolean {
  return stirring >= STIR_RANGE[0] && stirring <= STIR_RANGE[1];
}

/**
 * An action at the pot. A Pokémon that helps towards the middle of the green zone lands a little closer to it, the more
 * so the higher its `level` (the fan of the player has none).
 */
export function potAct(cooking: Cooking, action: PotAction, level = 0): Cooking {
  if (cookingDone(cooking)) return cooking;
  const change = POT_ACTIONS[action];
  const raw = cooking.heat + change;
  const towards = action !== "attiser" && (GREEN_CENTRE - cooking.heat) * change > 0;
  const heat = towards ? raw + (GREEN_CENTRE - raw) * potAim(level) : raw;
  return { ...cooking, heat: clampHeat(Math.round(heat * 10) / 10) };
}

/**
 * `seconds` pass: the fire dies down, a gust of wind or a flare now and then (about one every 7 seconds); `stirring`
 * is the speed of the spoon over the last second.
 */
export function cookingStep(cooking: Cooking, seconds: number, stirring: number, random: () => number = Math.random): Cooking {
  if (cookingDone(cooking)) return cooking;
  const step = Math.max(0, Math.min(seconds, COOKING_SECONDS - cooking.elapsed));
  const surprise = random() < step * 0.15 ? (random() < 0.5 ? -12 : 12) : 0;
  const heat = clampHeat(cooking.heat - COOLING * step + surprise);
  return {
    elapsed: cooking.elapsed + step,
    heat,
    stirring,
    inZone: cooking.inZone + (inGreenZone(heat) ? step : 0),
    regular: cooking.regular + (regularStirring(stirring) ? step : 0),
  };
}

/** The score of the meal: half for the time in the green zone, half for the time stirring regularly. */
export function cookingScore(cooking: Cooking): number {
  return clampScore((100 * (cooking.inZone + cooking.regular)) / (2 * COOKING_SECONDS));
}

/** The part of a turn of the spoon between two points around the centre of the pot (−0,5 to 0,5). */
export function turnBetween(centre: { x: number; y: number }, from: { x: number; y: number }, to: { x: number; y: number }): number {
  let angle = Math.atan2(to.y - centre.y, to.x - centre.x) - Math.atan2(from.y - centre.y, from.x - centre.x);
  while (angle > Math.PI) angle -= 2 * Math.PI;
  while (angle <= -Math.PI) angle += 2 * Math.PI;
  return angle / (2 * Math.PI);
}

/** The speed of the spoon: the turns of the last second, whatever their way. */
export function stirringSpeed(turns: ReadonlyArray<{ at: number; turn: number }>, now: number): number {
  return turns.filter((one) => one.at > now - 1000 && one.at <= now).reduce((sum, one) => sum + Math.abs(one.turn), 0);
}
