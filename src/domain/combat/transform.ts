/**
 * What a trainer does in a fight besides the moves (DOCUMENT_CODAGE.md, slice 18, questionnaires 99, 131 and 145): the
 * Bracelet Téra (then Téra-Méga) that terastallizes or mega-evolves a Pokémon, and the objects of the bag.
 *
 * The bracelet must recharge: a single transformation in a fight, Téra or Méga; once the table entered the Monde
 * Distorsion, one of each kind (questionnaire 99). The types and statistics of before come back at the end of the
 * fight: nothing here outlives the state of the fight. A Méga-evolution changes the maximum HP too, and the HP with
 * them, in proportion (demand of 28/12/2026).
 */
import { createDice, type Dice } from "../dice";
import { withSpice } from "../rules/camping";
import { statsAtLevel, withGains, withVitamins, type StatName } from "../rules/stats";
import { ofName } from "../words";
import { copyOf, trainerKey, type BattleState, type Combatant, type TrainerKey } from "./state";
import { withdraw } from "./turn";

export type Transformation = "tera" | "mega";

export const TRANSFORMATION_LABELS: Record<Transformation, string> = { tera: "Téracristallisation", mega: "Méga-évolution" };

/** What keeps a trainer (its side, or one of those who share it) from this transformation now, or null: its bracelet already used, or the Pokémon already changed. */
export function transformRefusal(state: BattleState, trainer: TrainerKey, kind: Transformation, distortion: boolean): string | null {
  if (state.outcome) return "Ce combat est terminé.";
  const used = state.transforms?.[trainer] ?? [];
  if (used.includes(kind)) return `${TRANSFORMATION_LABELS[kind]} déjà utilisée dans ce combat : le bracelet doit se recharger.`;
  if (!distortion && used.length > 0) return "Une seule transformation par combat : le bracelet doit se recharger (une de chaque sorte après le Monde Distorsion).";
  return null;
}

function fighter(state: BattleState, id: string): Combatant {
  const combatant = state.combatants.find((one) => one.id === id);
  if (!combatant) throw new Error(`Pokémon inconnu dans ce combat : ${id}.`);
  if (combatant.hp <= 0 || combatant.fled || combatant.captured || combatant.waiting) throw new Error(`${combatant.name} n'est pas en combat.`);
  return combatant;
}

function noted(state: BattleState, trainer: TrainerKey, kind: Transformation): void {
  state.transforms = { ...state.transforms, [trainer]: [...(state.transforms?.[trainer] ?? []), kind] };
}

/**
 * The Pokémon takes the type of a badge for the rest of the fight: it defends with that type alone, and its moves of
 * that type get the STAB (×1,25, never added to the STAB of its own types, questionnaire 131).
 */
export function terastallize(previous: BattleState, id: string, type: string, distortion = false): BattleState {
  const state = copyOf(previous);
  const combatant = fighter(state, id);
  if (combatant.tera) throw new Error(`${combatant.name} est déjà téracristallisé.`);
  const refusal = transformRefusal(state, trainerKey(combatant), "tera", distortion);
  if (refusal) throw new Error(refusal);
  combatant.stabTypes = [...new Set([...(combatant.stabTypes ?? combatant.types), type])];
  combatant.types = [type];
  combatant.tera = type;
  noted(state, trainerKey(combatant), "tera");
  state.log.push({ turn: state.turn + 1, kind: "effect", text: `${combatant.name} se téracristallise : il devient de type ${type}.`, actor: combatant.id, rolls: [] });
  return state;
}

/** Its Méga form in the Pokédex, when it has one: its types, base statistics, talent, and the form of its illustration. */
export interface MegaForm {
  name: string;
  types: readonly string[];
  baseStats: readonly number[];
  /** The identifier of the form in the Pokédex, for its illustration. */
  id?: string;
  /** Its talent, when the Pokédex gives one: it replaces that of the Pokémon until the end of the fight. */
  talent?: string | null;
}

/**
 * The base statistics of a Pokémon that mega-evolves without a Méga form in the Pokédex (questionnaire 131): 100 points
 * more, shared by its six base statistics as they are, its HP among them (demand of 28/12/2026: the Méga-evolution
 * changes the maximum HP).
 */
export function megaBaseStats(baseStats: readonly number[]): number[] {
  const total = baseStats.reduce((sum, value) => sum + value, 0);
  if (total <= 0) return [...baseStats];
  const shares = baseStats.map((value) => (value / total) * 100);
  const whole = shares.map(Math.floor);
  // The points left by the rounding go to the largest remainders: always exactly 100 more.
  let left = 100 - whole.reduce((sum, value) => sum + value, 0);
  const order = shares.map((value, index) => ({ index, rest: value - Math.floor(value) })).sort((a, b) => b.rest - a.rest);
  for (const { index } of order) {
    if (left <= 0) break;
    whole[index] += 1;
    left -= 1;
  }
  return baseStats.map((value, index) => value + whole[index]);
}

/**
 * The Pokémon mega-evolves until the end of the fight, in reserve and after a K.O. too (decision of 01/01/2027): the statistics of its Méga form, or 100 points more
 * shared by its own (questionnaire 131), still raised by the vitamins it took. Its maximum HP become those of the
 * Méga form, and its HP follow in proportion, as at a rise of level (demand of 28/12/2026): half its HP stay half.
 * Its stages stay, and what a move made its statistics win or lose; its types take the place of the old ones, even
 * changed by a move (answer of 01/01/2027).
 */
export function megaEvolve(
  previous: BattleState, id: string, baseStats: readonly number[], form: MegaForm | null, distortion = false,
  vitamins?: Partial<Record<StatName, number>>, spice?: { effect: string; bonus: number } | null,
): BattleState {
  const state = copyOf(previous);
  const combatant = fighter(state, id);
  if (combatant.mega) throw new Error(`${combatant.name} a déjà méga-évolué.`);
  const refusal = transformRefusal(state, trainerKey(combatant), "mega", distortion);
  if (refusal) throw new Error(refusal);
  // The vitamins and the spice of the camping stay (ASSUMPTION).
  const { lasting } = combatant.conditions;
  const stats = withGains(withSpice(withVitamins(statsAtLevel(form?.baseStats ?? megaBaseStats(baseStats), combatant.level), vitamins), spice), lasting?.stats);
  const most = combatant.stats.hp;
  combatant.plainHp ??= most;
  if (most > 0 && stats.hp !== most) combatant.hp = Math.max(1, Math.min(stats.hp, Math.round((combatant.hp * stats.hp) / most)));
  combatant.stats = { ...stats };
  // It becomes its Méga form (demand of 28/12/2026): its types, its talent, its illustration. Without one, its own types
  // come back when a move had changed them; terastallized, it keeps the type of the badge.
  if (combatant.tera) {
    if (form) combatant.stabTypes = [...new Set([...form.types, combatant.tera])];
  } else {
    combatant.types = [...(form?.types ?? lasting?.types ?? combatant.types)];
    delete lasting?.types;
  }
  if (form?.talent) combatant.talent = form.talent;
  if (form?.id) combatant.form = form.id;
  combatant.mega = true;
  noted(state, trainerKey(combatant), "mega");
  state.log.push({ turn: state.turn + 1, kind: "effect", text: form ? `${combatant.name} méga-évolue en ${form.name}.` : `${combatant.name} méga-évolue.`, actor: combatant.id, rolls: [] });
  return state;
}

/**
 * The HP of a Pokémon as its sheet keeps them, out of the fight, and their maximum there: those of a Pokémon that
 * mega-evolved are brought back to its own maximum, in proportion (its Méga-evolution ends with the fight).
 */
export function hpOutOfFight(combatant: Combatant): { hp: number; most: number } {
  const most = combatant.plainHp ?? combatant.stats.hp;
  if (most === combatant.stats.hp || combatant.stats.hp <= 0) return { hp: Math.max(0, Math.min(most, combatant.hp)), most };
  const hp = combatant.hp <= 0 ? 0 : Math.max(1, Math.min(most, Math.round((combatant.hp * most) / combatant.stats.hp)));
  return { hp, most };
}

/** What an object of the bag does in a fight (as `use_item`, migration 0013); the others serve out of a fight only. */
interface BattleItem {
  /** HP given back: a number, a range rolled, or all of them. */
  heal?: number | readonly [number, number] | "max";
  /** The statuses it cures: those named, or any. */
  cure?: readonly string[] | "all";
  /** A Pokémon K.O. comes back: with half its HP, all of them, or every Pokémon K.O. of its trainer. */
  revive?: "half" | "max" | "side";
}

const BATTLE_ITEMS: Readonly<Record<string, BattleItem>> = {
  Potion: { heal: 20 },
  "Super Potion": { heal: 50 },
  "Lait Meumeu": { heal: 100 },
  "Hyper Potion": { heal: 200 },
  "Baie Oran": { heal: [11, 15] },
  "Baie Sitrus": { heal: [26, 35] },
  Guérison: { heal: "max", cure: "all" },
  Rappel: { revive: "half" },
  "Rappel Max": { revive: "max" },
  "Cendres Sacrées": { revive: "side" },
  "Baie Fraive": { cure: ["Poison", "Poison grave", "Brûlure"] },
  "Baie Ceriz": { cure: ["Sommeil", "Gel", "Paralysie"] },
  "Baie Prine": { cure: "all" },
};

const CURED: Readonly<Record<string, string>> = {
  Brûlure: "n'est plus brûlé", Gel: "n'est plus gelé", Paralysie: "n'est plus paralysé", Poison: "n'est plus empoisonné",
  "Poison grave": "n'est plus empoisonné", Sommeil: "se réveille",
};

/** The objects that serve in a fight, in the order of the list above. */
export const BATTLE_ITEM_NAMES: readonly string[] = Object.keys(BATTLE_ITEMS);

/**
 * Whether an object of the bag serves in a fight. The Tente, the Atelier and the other objects of out of a fight never
 * do (DOCUMENT_CODAGE.md, annex: « Tente : hors combat », « Atelier (bricolage), hors combat »).
 */
export function isBattleItem(item: string): boolean {
  return Object.hasOwn(BATTLE_ITEMS, item);
}

/** What keeps this object from being used on this Pokémon now, or null. */
export function battleItemRefusal(state: BattleState, item: string, targetId: string): string | null {
  const effect = BATTLE_ITEMS[item];
  if (!effect) return `« ${item} » ne sert pas en combat.`;
  if (state.outcome) return "Ce combat est terminé.";
  const target = state.combatants.find((one) => one.id === targetId);
  if (!target) return `Pokémon inconnu dans ce combat : ${targetId}.`;
  if (target.fled || target.captured) return `${target.name} a quitté le combat.`;
  // One object a turn for each trainer (V1, demand of 28/12/2026).
  if (state.itemTurns?.[trainerKey(target)] === state.turn) return "Un seul objet par tour : il faut attendre le tour suivant.";
  if (effect.revive === "side") {
    return state.combatants.some((one) => trainerKey(one) === trainerKey(target) && one.hp <= 0 && !one.fled && !one.captured) ? null : "Aucun Pokémon de ce camp n'est K.O.";
  }
  if (effect.revive) return target.hp > 0 ? `${target.name} n'est pas K.O.` : null;
  if (target.hp <= 0) return `${target.name} est K.O. : il lui faut un Rappel.`;
  const cures = target.status && (effect.cure === "all" || effect.cure?.includes(target.status.name));
  if (effect.heal !== undefined && target.hp < target.stats.hp) return null;
  if (cures) return null;
  if (effect.heal !== undefined && !effect.cure) return `${target.name} a déjà tous ses PV.`;
  if (effect.heal !== undefined) return `${target.name} a déjà tous ses PV, sans altération d'état.`;
  return `« ${item} » ne soigne pas l'état ${ofName(target.name)}.`;
}

/**
 * Uses an object of the bag on a Pokémon of the fight. In V1 it does not take the turn of the one who uses it, but each
 * trainer uses one object a turn at most (demand of 28/12/2026): the Pokémon still plays its move this turn.
 */
export function applyBattleItem(previous: BattleState, item: string, targetId: string, dice?: Dice): BattleState {
  const refusal = battleItemRefusal(previous, item, targetId);
  if (refusal) throw new Error(refusal);
  const effect = BATTLE_ITEMS[item];
  const state = copyOf(previous);
  const target = state.combatants.find((one) => one.id === targetId)!;
  const rolled = dice ?? createDice(state.seed, state.drawn);
  const turn = state.turn + 1;
  const parts: string[] = [];
  // Where a side sends its Pokémon as the fight goes (a roster), the one an object brings back waits in reserve for its
  // trainer to send it again: another may have taken its place on the field. Else it is back in the fight at once.
  const revive = (one: Combatant, hp: number) => {
    one.hp = hp;
    if (state.rosters?.[one.side]) withdraw(state, one);
  };
  if (effect.revive === "side") {
    const fainted = state.combatants.filter((one) => trainerKey(one) === trainerKey(target) && one.hp <= 0 && !one.fled && !one.captured);
    for (const one of fainted) revive(one, one.stats.hp);
    parts.push(`${fainted.map((one) => one.name).join(", ")} ${fainted.length > 1 ? "reviennent" : "revient"} avec tous leurs PV`);
  } else if (effect.revive) {
    revive(target, effect.revive === "max" ? target.stats.hp : Math.max(1, Math.floor(target.stats.hp / 2)));
    parts.push(`${target.name} revient avec ${target.hp} PV`);
  }
  if (effect.heal !== undefined && target.hp > 0 && !effect.revive) {
    const amount = effect.heal === "max" ? target.stats.hp : typeof effect.heal === "number" ? effect.heal : rolled.range(effect.heal[0], effect.heal[1], item);
    const healed = Math.min(amount, target.stats.hp - target.hp);
    target.hp += healed;
    if (healed > 0) parts.push(`${target.name} récupère ${healed} PV`);
  }
  if (target.status && (effect.cure === "all" || effect.cure?.includes(target.status.name))) {
    parts.push(`${target.name} ${CURED[target.status.name]}`);
    target.status = null;
  }
  state.log.push({ turn, kind: "heal", text: `${item} : ${parts.join(" ; ")}.`, target: target.id, rolls: [...rolled.rolls] });
  state.itemTurns = { ...state.itemTurns, [trainerKey(target)]: state.turn };
  if (!dice) state.drawn = rolled.drawn;
  return state;
}

