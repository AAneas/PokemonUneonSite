/**
 * What a player prepares on their own screen before they validate it (PlayerBattle.tsx), out of what they may choose
 * (`FightOrders`): the answer it makes, what is still to choose, and how effective the type of a move is. The engine of
 * the fights is not needed here: the page of a player loads nothing of it.
 */
import { DIVINE_TYPE, typeMultiplierAgainst } from "../data/typeEffectiveness";
import type { ActorOrders, ActorPick, FightOrders, MoveOrder, PlayerChoice, PokemonOrders, SeenBattle } from "../domain/combat/sharedBattle";
import { ofName } from "../domain/words";

/** What is chosen for the Pokémon that plays. */
export interface PokemonDraft {
  move?: number;
  targets?: string[];
  bet?: "pair" | "impair";
  /** The type it takes with the bracelet; the Méga form it takes (empty: without one of the Pokédex). */
  tera?: string;
  mega?: string;
}

export interface Draft {
  /** The Pokémon that enter; none chosen: the first of the team. */
  enter?: string[];
  /** The Pokémon of the reserve sent in the place of each one of the field. */
  swaps: Record<string, string>;
  /** What each Pokémon does, on the field or once it entered. */
  plays: Record<string, PokemonDraft>;
  item?: { item: string; on: string };
}

export const NO_DRAFT: Draft = { swaps: {}, plays: {} };

/** The Pokémon that plays: the one of the field, or the one that takes its place. */
export function playingOf(actor: ActorOrders, draft: Draft): PokemonOrders {
  return actor.reserve.find((one) => one.id === draft.swaps[actor.id]) ?? actor;
}

export const moveOf = (orders: PokemonOrders, index: number | undefined): MoveOrder | undefined => orders.moves.find((move) => move.index === index && !move.refusal);

/** The Pokémon a move is aimed at: those chosen among those it may be aimed at, the first of them when none is. */
export function targetsOf(move: MoveOrder | undefined, chosen: readonly string[] = []): string[] {
  const among = move?.among ?? [];
  const kept = chosen.filter((id) => among.includes(id)).slice(0, move?.upTo ?? 0);
  return kept.length > 0 ? kept : among.slice(0, 1);
}

/** The Pokémon that enter: those chosen, the first of the team when none is (« n° 1 sélectionné par défaut »). */
export function enteringOf({ enter }: FightOrders, draft: Draft): string[] {
  if (!enter) return [];
  return (draft.enter ?? enter.among.slice(0, enter.places)).filter((id) => enter.among.includes(id)).slice(0, enter.places);
}

/** The object chosen, when it still serves on that Pokémon. */
export function itemOf({ items }: FightOrders, draft: Draft): { item: string; on: string } | undefined {
  const { item } = draft;
  return item && items?.some((one) => one.item === item.item && one.on.includes(item.on)) ? item : undefined;
}

/** The answer a draft makes, and what is still to choose before it is one. */
export function composed(orders: FightOrders, draft: Draft): { choice: PlayerChoice; missing: string } {
  if (orders.asks === "entree") {
    const enter = enteringOf(orders, draft);
    const places = orders.enter?.places ?? 1;
    return { choice: { enter }, missing: enter.length < places ? `Choisissez ${places > 1 ? `${places} Pokémon` : "un Pokémon"}.` : "" };
  }
  const item = itemOf(orders, draft);
  if (orders.asks === "rien") return { choice: item ? { item } : {}, missing: item ? "" : "Choisissez un objet." };
  let missing = "";
  const actors = (orders.actors ?? []).map((actor): ActorPick => {
    const playing = playingOf(actor, draft);
    const pick: ActorPick = { id: actor.id, ...(playing.id !== actor.id ? { swap: playing.id } : {}) };
    if (playing.held) return pick;
    const play = draft.plays[playing.id] ?? {};
    const move = moveOf(playing, play.move);
    if (!move) {
      missing ||= `Choisissez la capacité ${ofName(playing.name)}.`;
      return pick;
    }
    const targets = targetsOf(move, play.targets);
    return {
      ...pick, ...(play.tera !== undefined && playing.tera && !playing.tera.refusal ? { tera: play.tera } : {}),
      ...(play.mega !== undefined && playing.mega && !playing.mega.refusal ? { mega: play.mega } : {}),
      move: move.index, ...(targets.length > 0 ? { targets } : {}), ...(playing.bets ? { bet: play.bet ?? "impair" } : {}),
    };
  });
  return { choice: { actors, ...(item ? { item } : {}) }, missing };
}

/** The draft a choice came from: to change it after the page was loaded again. */
export function draftOf(choice: PlayerChoice): Draft {
  const draft: Draft = { swaps: {}, plays: {}, ...(choice.enter ? { enter: choice.enter } : {}), ...(choice.item ? { item: choice.item } : {}) };
  for (const { id, swap, move, targets, bet, tera, mega } of choice.actors ?? []) {
    if (swap !== undefined) draft.swaps[id] = swap;
    draft.plays[swap ?? id] = { move, targets, bet, tera, mega };
  }
  return draft;
}

/** Whether a choice still answers what is asked: the game master may have changed the fight since. */
export function answers(orders: FightOrders, choice: PlayerChoice): boolean {
  if (choice.leave) return orders.leave !== undefined && !orders.refused;
  if (orders.asks === "entree") return enteringOf(orders, { ...NO_DRAFT, enter: choice.enter ?? [] }).length > 0;
  if (orders.asks === "rien") return itemOf(orders, { ...NO_DRAFT, item: choice.item }) !== undefined;
  return (orders.actors ?? []).every((actor) => {
    const pick = choice.actors?.find((one) => one.id === actor.id);
    if (!pick || (pick.swap !== undefined && !actor.reserve.some((one) => one.id === pick.swap))) return false;
    const playing = playingOf(actor, draftOf({ actors: [pick] }));
    return playing.held !== undefined || moveOf(playing, pick.move) !== undefined;
  });
}

const number = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });

/** « Super efficace (×2) », « Peu efficace (×0,5) », « Sans effet »; empty for a type that changes nothing. */
function effectWords(multiplier: number): string {
  if (multiplier === 0) return "sans effet";
  if (multiplier === 1) return "";
  return `${multiplier > 1 ? "super" : "peu"} efficace (×${number.format(multiplier)})`;
}

/**
 * How effective the type of a move is on the opponents it may reach (questionnaire 141): said for those whose types are
 * known, with their names when there are several. « Lutte » has no type that counts.
 */
export function effectText(move: MoveOrder, { fighters }: Pick<SeenBattle, "fighters">, master: boolean): string {
  if (!move.hurts || move.index < 0) return "";
  const foes = fighters.filter((one) => one.side === "adversaires" && one.place === "terrain" && (!move.among?.length || move.among.includes(one.id)));
  const known = foes.flatMap(({ name, types }) => {
    // The Divin type is « Inconnu » for the players.
    if (!types || (!master && types.includes(DIVINE_TYPE))) return [];
    const words = effectWords(typeMultiplierAgainst(move.type, types));
    return words ? [foes.length > 1 ? `${words} sur ${name}` : words] : [];
  });
  const text = known.join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
