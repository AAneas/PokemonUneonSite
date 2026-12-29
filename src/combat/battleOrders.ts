/**
 * What the player of a character may choose at this step of a fight (`FightOrders`, sharedBattle.ts), made by the browser
 * of the game master with the fight itself: the moves with what forbids them and whom they may be aimed at, the Pokémon of
 * the reserve and the moves each would have once in, the bracelet, the objects of the bag. The screen of the player shows
 * it as it is, without playing anything: it holds nothing of the other side that they may not see.
 */
import {
  STRUGGLE, STRUGGLE_MOVE, battleItemRefusal, entryChoices, isActive, isBattleItem, isDamaging, refusalOf, remains, replacementsOf, rosterOf, SIDES,
  swapIn, swapRefusal, targetChoices, trainerKey, transformRefusal,
  type BattleState, type Combatant, type Move,
} from "../domain/combat/battle";
import type { ActorOrders, FightOrders, MoveOrder, PokemonOrders } from "../domain/combat/sharedBattle";
import type { BagItem } from "../types";
import { NO_CHOICE, megaChoicesOf, planOf, type MegaTools, type SideTransforms } from "./battlePlan";
import { moveLine } from "./combatData";

/** What a character brings to the fight besides its Pokémon. */
export interface TrainerTools extends MegaTools {
  /** Whether a Pokémon of the players is one of its own. */
  belongs: (combatant: Combatant) => boolean;
  /** What its bracelet allows; none when left out. */
  rights?: SideTransforms;
  bag: readonly BagItem[];
  /** Against a trainer or a champion: it gives up the fight, it does not flee. */
  duel: boolean;
}

function moveOrder(state: BattleState, combatant: Combatant, move: Move, index: number): MoveOrder {
  const refusal = refusalOf(state, combatant, index);
  const { among, upTo } = refusal ? { among: [], upTo: 0 } : targetChoices(state, combatant.id, index);
  return {
    index, name: move.name, type: move.type, line: moveLine(move), ...(move.description ? { text: move.description } : {}),
    ...(isDamaging(move) ? { hurts: true as const } : {}), ...(refusal ? { refusal } : {}),
    ...(among.length > 0 ? { among: among.map((one) => one.id), upTo } : {}), ...(move.split ? { split: true as const } : {}),
  };
}

/** What a Pokémon of the field may do this turn. */
function pokemonOrders(state: BattleState, combatant: Combatant, tools: TrainerTools): PokemonOrders {
  const { id, name } = combatant;
  const plan = planOf(state, combatant, NO_CHOICE);
  const aimed = plan.held ? state.combatants.find((one) => one.id === plan.targets[0]) : undefined;
  const { rights } = tools;
  const key = trainerKey(combatant);
  const teraRefusal = combatant.tera ? `${name} est déjà téracristallisé.` : transformRefusal(state, key, "tera", tools.distortion);
  const megaRefusal = combatant.mega ? `${name} a déjà méga-évolué.` : transformRefusal(state, key, "mega", tools.distortion);
  return {
    id, name,
    ...(plan.rests ? { held: `${name} doit se reposer ce tour.` }
      : plan.held ? { held: `Capacité imposée ce tour : ${plan.used?.name ?? "?"}${aimed && aimed.id !== id ? ` sur ${aimed.name}` : ""}.` }
        : plan.again ? { note: `Encore : ${name} doit réutiliser ${plan.used?.name ?? "la même capacité"}.` }
          : plan.move === STRUGGLE ? { note: `${name} ne peut utiliser aucune de ses capacités : il utilise Lutte.` } : {}),
    moves: plan.held ? [] : plan.move === STRUGGLE ? [moveOrder(state, combatant, STRUGGLE_MOVE, STRUGGLE)]
      : combatant.moves.map((move, index) => moveOrder(state, combatant, move, index)),
    ...(combatant.volatile.Confusion !== undefined ? { bets: true as const } : {}),
    ...(rights && rights.teraTypes.length > 0 ? { tera: { types: [...rights.teraTypes], ...(teraRefusal ? { refusal: teraRefusal } : {}) } } : {}),
    ...(rights?.mega(combatant)
      ? { mega: { forms: megaChoicesOf(combatant, tools).map((one) => ({ id: one.id, name: one.form.name })), ...(megaRefusal ? { refusal: megaRefusal } : {}) } } : {}),
  };
}

/** What a Pokémon of the reserve may do this turn once it took the place of `out`: the fight is asked, nothing changes. */
function reserveOrders(state: BattleState, out: Combatant, one: Combatant, tools: TrainerTools): PokemonOrders {
  const faints = { id: one.id, name: one.name, held: `${one.name} serait K.O. en entrant.`, moves: [] };
  try {
    const next = swapIn(state, out.id, one.id);
    const entered = next.combatants.find((other) => other.id === one.id)!;
    return isActive(entered) && !next.outcome ? pokemonOrders(next, entered, tools) : faints;
  } catch {
    return faints;
  }
}

/**
 * What the player of a character may choose now. `refused`: the game master refused its flight for this step; `threw`: its
 * Ball left in this turn, and failed.
 */
export function ordersOf(state: BattleState, tools: TrainerTools, { refused = false, threw = false }: { refused?: boolean; threw?: boolean } = {}): FightOrders {
  if (state.outcome) return { asks: "rien" };
  const mine = state.combatants.filter((one) => one.side === "joueurs" && tools.belongs(one));
  const on = mine.filter(isActive);
  const leaving = { leave: tools.duel ? "abandonner" as const : "fuir" as const, ...(refused ? { refused: true as const } : {}) };
  const among = entryChoices(state, "joueurs").filter(tools.belongs);
  if (among.length > 0) {
    // Where several share the side, each has one Pokémon on the field; alone, a trainer fills it (two in a duo).
    const places = among[0].owner ? 1 : Math.max(1, (rosterOf(state, "joueurs").field ?? 1) - on.length);
    return { asks: "entree", enter: { among: among.map((one) => one.id), places: Math.min(places, among.length) }, ...leaving };
  }
  // The objects of the bag wait until everybody is on the field: they do not take the turn, one a turn.
  const items = tools.bag.filter((line) => line.quantity > 0 && isBattleItem(line.item)).flatMap(({ item, quantity }) => {
    const targets = mine.filter((one) => !battleItemRefusal(state, item, one.id));
    return targets.length > 0 ? [{ item, quantity, on: targets.map((one) => one.id) }] : [];
  });
  const objects = {
    ...(items.length > 0 ? { items } : {}),
    ...(mine.some((one) => state.itemTurns?.[trainerKey(one)] === state.turn) ? { itemUsed: true as const } : {}),
  };
  if (on.length === 0) {
    const why = mine.some(remains) ? "Aucun de vos Pokémon ne peut entrer en combat maintenant."
      : mine.some((one) => one.fled) ? "Vos Pokémon ont quitté le combat." : "Vous n'avez plus de Pokémon en état de combattre.";
    return { asks: "rien", why, ...objects };
  }
  if (SIDES.some((side) => entryChoices(state, side).length > 0)) return { asks: "rien", why: "Un autre Pokémon doit d'abord entrer en combat." };
  if (threw) return { asks: "rien", why: "Votre Ball est partie : votre tour est joué." };
  return {
    asks: "action",
    actors: on.map((one): ActorOrders => {
      const stays = swapRefusal(state, one.id);
      const reserve = stays ? [] : replacementsOf(state, one).map((other) => reserveOrders(state, one, other, tools));
      return { ...pokemonOrders(state, one, tools), ...(stays && replacementsOf(state, one).length > 0 ? { stays } : {}), reserve };
    }),
    ...leaving, ...objects,
  };
}
