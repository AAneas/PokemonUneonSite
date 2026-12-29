/**
 * What the players chose on their own screen (`PlayerChoice`, sharedBattle.ts), in the browser of the game master, who
 * plays the fight: whether a choice still stands, the Pokémon they send in, then what they do before their moves when the
 * turn is played (the changes of Pokémon, the objects of the bag, the bracelet). The fight itself says no to what its
 * rules forbid: a choice only asks.
 */
import {
  applyBattleItem, battleItemRefusal, entryChoices, isActive, remains, replacementsOf, sendIn, swapIn, swapRefusal, terastallize, SIDES,
  type BattleState, type Combatant,
} from "../domain/combat/battle";
import type { PlayerChoice } from "../domain/combat/sharedBattle";
import type { TrainerTools } from "./battleOrders";
import { megaEvolved, type ActorChoice } from "./battlePlan";

/** A character whose player chose. */
export interface Chosen {
  character: string;
  /** Its name. */
  name: string;
  choice: PlayerChoice;
  tools: TrainerTools;
}

const find = (state: BattleState, id: string): Combatant | undefined => state.combatants.find((one) => one.id === id);
/** A Pokémon of either side must enter before anything else. */
const awaitsEntry = (state: BattleState) => SIDES.some((side) => entryChoices(state, side).length > 0);

/** Whether a choice can still be played as it is: the fight changed since (the game master called the Pokémon back…). */
export function choiceStands(state: BattleState, { choice, tools }: Pick<Chosen, "choice" | "tools">): boolean {
  const own = (one: Combatant | undefined): one is Combatant => one !== undefined && one.side === "joueurs" && tools.belongs(one);
  const mine = state.combatants.filter(own);
  if (state.outcome || !mine.some((one) => remains(one) || one.hp <= 0)) return false;
  if (choice.leave) return mine.some(remains);
  const entering = entryChoices(state, "joueurs").filter(tools.belongs);
  if (entering.length > 0) return choice.enter?.some((id) => entering.some((one) => one.id === id)) === true;
  const on = mine.filter(isActive);
  // Nobody on the field nor to send: an object of the bag may bring one back.
  if (on.length === 0) return choice.item !== undefined && !battleItemRefusal(state, choice.item.item, choice.item.on);
  return on.every((one) => {
    const pick = choice.actors?.find((actor) => actor.id === one.id);
    if (!pick) return false;
    return pick.swap === undefined || (!swapRefusal(state, one.id) && replacementsOf(state, one).some((other) => other.id === pick.swap));
  });
}

/** The Pokémon the players send in, once they are to choose them: each one that may enter does. `sent`: those who sent one. */
export function enterChosen(state: BattleState, chosen: readonly Chosen[]): { state: BattleState; sent: string[] } {
  let next = state;
  const sent: string[] = [];
  for (const { character, choice, tools } of chosen) {
    for (const id of choice.enter ?? []) {
      if (!entryChoices(next, "joueurs").some((one) => one.id === id && tools.belongs(one))) continue;
      next = sendIn(next, id);
      sent.push(character);
    }
  }
  return { state: next, sent: [...new Set(sent)] };
}

export interface PreparedTurn {
  state: BattleState;
  /** The move of each Pokémon of the players who chose, by its identifier: that of the one that enters, after a change. */
  moves: Record<string, ActorChoice>;
  /** The objects used: they leave the bags before the turn counts. */
  spent: Array<{ character: string; item: string }>;
  /** What could not be done as it was chosen, for the game master. */
  notes: string[];
  /** Somebody must send a Pokémon first (one fainted as it entered, a Rappel brought one back): the turn waits. */
  stopped: boolean;
}

/**
 * What the players do before the moves of the turn: they change Pokémon, then use the objects of their bag, then their
 * bracelet. `without`: the characters whose object could not leave the bag.
 */
export function prepareTurn(previous: BattleState, chosen: readonly Chosen[], without: ReadonlySet<string> = new Set()): PreparedTurn {
  const turn: PreparedTurn = { state: previous, moves: {}, spent: [], notes: [], stopped: false };
  const attempt = (name: string, what: string, change: (state: BattleState) => BattleState): boolean => {
    try {
      turn.state = change(turn.state);
      return true;
    } catch (caught) {
      turn.notes.push(`${name} — ${what} : ${caught instanceof Error ? caught.message : "impossible."}`);
      return false;
    }
  };
  const halted = () => {
    turn.stopped = turn.state.outcome !== null || awaitsEntry(turn.state);
    return turn.stopped;
  };
  const playing: Array<{ name: string; id: string; tera?: string; mega?: string; tools: TrainerTools }> = [];
  for (const { name, choice, tools } of chosen) {
    for (const pick of choice.actors ?? []) {
      const { swap } = pick;
      const own = [pick.id, ...(swap === undefined ? [] : [swap])].every((id) => { const one = find(turn.state, id); return one !== undefined && tools.belongs(one); });
      if (!own) continue;
      const changed = swap !== undefined && attempt(name, "changement de Pokémon", (state) => swapIn(state, pick.id, swap));
      // The change could not be made: what was chosen was for the other one.
      if (swap !== undefined && !changed) continue;
      const id = swap ?? pick.id;
      turn.moves[id] = { move: pick.move ?? null, targets: pick.targets ?? [], hits: "", bet: pick.bet ?? "impair" };
      playing.push({ name, id, tera: pick.tera, mega: pick.mega, tools });
    }
  }
  if (halted()) return turn;
  for (const { character, name, choice, tools } of chosen) {
    const { item } = choice;
    const target = item && find(turn.state, item.on);
    if (!item || without.has(character) || !target || !tools.belongs(target)) continue;
    if (!tools.bag.some((line) => line.item === item.item && line.quantity > 0)) {
      turn.notes.push(`${name} — ${item.item} : il n'y en a plus dans le sac.`);
    } else if (attempt(name, item.item, (state) => applyBattleItem(state, item.item, item.on))) {
      turn.spent.push({ character, item: item.item });
    }
  }
  if (halted()) return turn;
  for (const { name, id, tera, mega, tools } of playing) {
    if (tera !== undefined) {
      attempt(name, "Téracristallisation", (state) => {
        if (!tools.rights?.teraTypes.includes(tera)) throw new Error(`le bracelet ne permet pas le type ${tera}.`);
        return terastallize(state, id, tera, tools.distortion);
      });
    }
    if (mega !== undefined) {
      attempt(name, "Méga-évolution", (state) => {
        const one = find(state, id)!;
        if (!tools.rights?.mega(one)) throw new Error("le bracelet ne la permet pas.");
        return megaEvolved(state, one, mega || undefined, tools);
      });
    }
  }
  return turn;
}
