/**
 * What a Pokémon is about to do in a fight: what was chosen for it (by the game master, or by its player on their own
 * screen), once the fight had its say; and its Méga-evolution with what the Pokédex and its sheet say. Shared by the page
 * of the fight (BattleView), by what the players may choose (battleOrders.ts) and by what they chose (playerChoices.ts).
 */
import {
  STRUGGLE, forcedAction, isActive, megaEvolve, moveAt, refusalOf, suggestAction, targetChoices,
  type BattleAction, type BattleState, type Combatant, type Move,
} from "../domain/combat/battle";
import type { Parity } from "../domain/rules/status";
import type { StatName } from "../domain/rules/stats";
import type { PokemonEntry } from "../types/pokemon";
import { gigamaxOf, megaFormsOf, type EntryLookup, type MegaChoice } from "./combatData";

export type Vitamins = Partial<Record<StatName, number>>;

/** What a trainer may do with its bracelet (questionnaires 99 and 131): none of it when it is left out. */
export interface SideTransforms {
  /** The types it may terastallize a Pokémon into, the one it would choose first; none: no Téracristallisation. */
  teraTypes: readonly string[];
  /** Whether it may mega-evolve this Pokémon. */
  mega: (combatant: Combatant) => boolean;
}

/**
 * What one Pokémon of the fight does this turn: the move (null: the proposal of the site, for one of the other side), at
 * whom; the type it would terastallize into and the Méga form it would take.
 */
export interface ActorChoice {
  move: number | null;
  /** The Pokémon aimed at, the first one first; none: the first one the move may be aimed at. */
  targets: string[];
  hits: string;
  bet: Parity;
  tera?: string;
  mega?: string;
  /** The Pokémon of its reserve its trainer would send in its place. */
  swap?: string;
}
export const NO_CHOICE: ActorChoice = { move: null, targets: [], hits: "", bet: "impair" };

/** What a Pokémon is about to do, once the fight had its say: the move, at whom, and what is left to choose. */
export interface Plan {
  /** Its place among the moves of the Pokémon; STRUGGLE for « Lutte ». */
  move: number;
  used: Move | undefined;
  /** It loses this turn to rest. */
  rests: boolean;
  /** It goes on with a move it prepared or cannot stop: nothing is chosen. */
  held: boolean;
  /** « Encore » holds it to this move; it still chooses at whom. */
  again: boolean;
  /** Whom the move may be aimed at, and how many of them. */
  among: Combatant[];
  upTo: number;
  targets: string[];
}

/**
 * What a Pokémon plays: what the fight holds it to first (a rest, a move it prepares or cannot stop, « Encore »), then the
 * move chosen if it may use it, or the proposal of the site for one of the other side (the first move it may use for the
 * others, « Lutte » when it may use none); aimed at those chosen among the Pokémon the move may be aimed at.
 */
export function planOf(state: BattleState, combatant: Combatant, chosen: ActorChoice): Plan {
  const forced = forcedAction(state, combatant.id);
  if (forced?.kind === "rest") return { move: STRUGGLE, used: undefined, rests: true, held: true, again: false, among: [], upTo: 0, targets: [] };
  if (forced?.kind === "move" && forced.target !== undefined) {
    return { move: forced.move, used: moveAt(combatant, forced.move), rests: false, held: true, again: false, among: [], upTo: 0, targets: [forced.target] };
  }
  const allowed = combatant.moves.map((_, index) => index).filter((index) => !refusalOf(state, combatant, index));
  const proposed = combatant.side === "adversaires" ? suggestAction(state, combatant.id) : null;
  const wanted = chosen.move !== null && allowed.includes(chosen.move) ? chosen.move : null;
  const move = forced?.kind === "move" ? forced.move : wanted ?? (proposed?.kind === "move" ? proposed.move : allowed[0] ?? STRUGGLE);
  const { among, upTo } = targetChoices(state, combatant.id, move);
  const picked = chosen.targets.filter((id) => among.some((other) => other.id === id)).slice(0, upTo);
  const suggested = proposed?.kind === "move" && wanted === null ? among.find((other) => other.id === proposed.target)?.id : undefined;
  const targets = picked.length > 0 ? picked : among.length > 0 ? [suggested ?? among[0].id] : [];
  return { move, used: moveAt(combatant, move), rests: false, held: false, again: forced?.kind === "move", among, upTo, targets };
}

/** What it does, for `playTurn`; null: the Pokémon rests, the fight plays it by itself. */
export function actionOf(state: BattleState, combatant: Combatant, chosen: ActorChoice): BattleAction | null {
  const plan = planOf(state, combatant, chosen);
  if (plan.rests) return null;
  const asked = Math.floor(Number(chosen.hits));
  const asksHits = Boolean(plan.used?.hits && typeof plan.used.hits !== "number");
  // A move aimed at nobody still names a Pokémon of the fight: the fight does not read it.
  const [target = state.combatants.find((other) => isActive(other) && other.side !== combatant.side)?.id ?? combatant.id, ...others] = plan.targets;
  return {
    kind: "move", actor: combatant.id, move: plan.move, target, ...(others.length > 0 ? { targets: others } : {}),
    bet: chosen.bet, ...(asksHits && asked > 0 ? { hits: asked } : {}),
  };
}

/** What a Méga-evolution needs besides the fight. */
export interface MegaTools {
  /** The Pokémon of the Pokédex of each fighter, by its identifier in the fight. */
  entries: Readonly<Record<string, PokemonEntry>>;
  lookup: EntryLookup;
  /** What the sheet of its trainer adds to its statistics: a Méga-evolution keeps it. */
  vitamins?: Readonly<Record<string, Vitamins | undefined>>;
  spices?: Readonly<Record<string, { effect: string; bonus: number } | null | undefined>>;
  /** The table entered the Monde Distorsion: the bracelet allows one transformation of each kind a fight. */
  distortion: boolean;
}

/** The Méga forms of the Pokédex a Pokémon of the fight may take. */
export function megaChoicesOf(combatant: Combatant, { entries, lookup }: Pick<MegaTools, "entries" | "lookup">): MegaChoice[] {
  return megaFormsOf(entries[combatant.id]?.id ?? "", combatant.sex, lookup);
}

/**
 * It becomes its Méga form, the one chosen when it has several (X, Y, Z): statistics (its maximum HP too, its HP following
 * in proportion), types, talent, illustration. Without a Méga form but with a Gigamax one, it takes the illustration of
 * the Gigamax (demand of 28/12/2026).
 */
export function megaEvolved(state: BattleState, combatant: Combatant, formId: string | undefined, tools: MegaTools): BattleState {
  const entry = tools.entries[combatant.id];
  const baseStats = entry?.baseStats;
  if (!baseStats || baseStats.length !== 6) throw new Error(`${combatant.name} n'a pas de statistiques de base : il ne peut pas méga-évoluer.`);
  const forms = megaChoicesOf(combatant, tools);
  const choice = forms.find((one) => one.id === formId) ?? forms[0];
  const next = megaEvolve(state, combatant.id, baseStats, choice?.form ?? null, tools.distortion, tools.vitamins?.[combatant.id], tools.spices?.[combatant.id]);
  const gigamax = choice ? null : gigamaxOf(entry.id, tools.lookup);
  const changed = next.combatants.find((one) => one.id === combatant.id);
  if (gigamax && changed) changed.form = gigamax;
  return next;
}
