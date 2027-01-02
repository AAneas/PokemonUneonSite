/**
 * A fight followed by the players of its table, who choose what their Pokémon do on their own screen (order of the V0,
 * step 2; migration 0018). The browser of the game master alone plays the fight (battle.ts) and holds all of it; the base
 * keeps for the others what shownBattle.ts makes of it. Here is what the screen of a player needs, without the fight itself:
 *
 *   - what is shown (`ShownBattle`): the Pokémon that were seen, the labels, the last turns of the journal, without the dice
 *     of the rules, nor what a Pokémon of the other side knows or holds, nor the Pokémon it still hides;
 *   - what each reader sees of it (`seenBattle`): the HP by the expertise of their character (S14), in words, as a bar, then
 *     as numbers; the types of an opponent once it is in their Pokédex. The base hides the same things the same way when it
 *     answers (`battle_shown`, 0018), so that nothing more reaches a browser: a test keeps both alike;
 *   - what the player of a character may choose (`FightOrders`, made by src/combat/battleOrders.ts) and what they answer
 *     (`PlayerChoice`), for one step of the fight (`stepOf`).
 */
import type { Expertise, SharedBattle } from "../../types";
import { ofName } from "../words";
import type { BattleEventKind, BattleOutcome, CombatantSex, Side } from "./state";

/** The encounters a fight brings together (migration 0030); the only one of a fight of before. */
export const encountersOf = ({ encounterId, encounterIds }: Pick<SharedBattle, "encounterId" | "encounterIds">): string[] =>
  encounterIds?.length ? encounterIds : encounterId ? [encounterId] : [];

/** Where a Pokémon is: on the field, in reserve, K.O., gone, caught. */
export type Place = "terrain" | "réserve" | "ko" | "parti" | "capturé";

/** A Pokémon as the base keeps it: its HP in every way they may be told; the reader gets one of them. */
export interface ShownFighter {
  id: string;
  name: string;
  side: Side;
  /** The character who plays it. */
  owner?: string;
  level: number;
  sex?: CombatantSex;
  /** The Pokémon it is in the Pokédex, and the form whose illustration it shows, mega-evolved. */
  species: string;
  art?: string;
  types: string[];
  tera?: string;
  mega?: true;
  place: Place;
  /** It entered the fight once: everybody saw it, even back in reserve. */
  entered?: true;
  hp: number;
  maxHp: number;
  percent: number;
  word: string;
  statuses: string[];
  stages: string[];
  tags: string[];
}

/** What follows the move prepared by a Pokémon nobody reaches meanwhile, among its tags: « Prépare Vol (hors d'atteinte) ». */
export const HIDDEN_TAG = "(hors d'atteinte)";
/** In the air, under the ground or under the water: the scanner does not see it (DOCUMENT_CODAGE.md, §9). As `scan_fighter` (0028). */
export const outOfReach = ({ tags }: Pick<ShownFighter, "tags">) => tags.some((tag) => tag.endsWith(HIDDEN_TAG));

/** A line of the journal; `plain` where it tells HP in numbers: what those who may not read them read instead. */
export interface ShownLine {
  turn: number;
  kind: BattleEventKind;
  text: string;
  plain?: string;
  /** The Pokémon whose HP it tells. */
  of?: string[];
}

export interface ShownBattle {
  /** Turns played. */
  turn: number;
  outcome: BattleOutcome | null;
  weather: string;
  night: boolean;
  field: string[];
  /** What was laid or holds on each side. */
  laid: Record<Side, string[]>;
  /** The names of the characters who fight. */
  trainers: Record<string, string>;
  /** Those whose player has something to choose at this step, on their own screen. */
  waits: string[];
  fighters: ShownFighter[];
  log: ShownLine[];
}

/** A Pokémon as a reader sees it: its HP in one way only; its types when they know them. */
export interface SeenFighter extends Omit<ShownFighter, "types" | "hp" | "maxHp" | "percent" | "word"> {
  types?: string[];
  hp?: number;
  maxHp?: number;
  percent?: number;
  word?: string;
}

export interface SeenBattle extends Omit<ShownBattle, "fighters" | "log"> {
  fighters: SeenFighter[];
  log: Array<Pick<ShownLine, "turn" | "kind" | "text">>;
}

/** Who reads a fight. */
export interface BattleReader {
  /** A game master of the table sees all that is shown. */
  master: boolean;
  /** Their characters who fight. */
  mine: readonly string[];
  /** Of their character in the fight, else of the one they play at the table. */
  expertise: Expertise;
  /** Whether this character has the Pokémon in its Pokédex, seen or owned. */
  knows: (species: string) => boolean;
}

/** How the HP of a Pokémon are told: 0, in words; 1, as a bar; 2, as numbers. */
type HpView = 0 | 1 | 2;

/**
 * The HP by expertise (S14): a « Débutant » reads words; a « Confirmé », the numbers of their own Pokémon; an « Avancé »,
 * those of the allies too; an « Expert », those of the opponents too. Where the numbers are not for them, a bar from
 * « Confirmé » on (ASSUMPTION of 29/12/2026: « d'abord des mots, puis une barre, puis les nombres »).
 */
export function hpViewOf(one: Pick<ShownFighter, "side" | "owner">, reader: Pick<BattleReader, "master" | "mine" | "expertise">): HpView {
  if (reader.master) return 2;
  if (reader.expertise === "debutant") return 0;
  if (one.side === "adversaires") return reader.expertise === "expert" ? 2 : 1;
  if (one.owner !== undefined && reader.mine.includes(one.owner)) return 2;
  return reader.expertise === "confirme" ? 1 : 2;
}

/** What a reader sees of a fight; the base answers the same (`battle_shown`, 0018). */
export function seenBattle(shown: ShownBattle, reader: BattleReader): SeenBattle {
  const exact = new Set<string>();
  const fighters = shown.fighters.flatMap((one): SeenFighter[] => {
    const own = one.owner !== undefined && reader.mine.includes(one.owner);
    if (!reader.master && one.place === "réserve" && !one.entered && !own) return [];
    const { types, hp, maxHp, percent, word, ...rest } = one;
    const view = hpViewOf(one, reader);
    if (view === 2) exact.add(one.id);
    const known = reader.master || one.side === "joueurs" || one.tera !== undefined || reader.knows(one.species);
    return [{ ...rest, ...(known ? { types } : {}), ...(view === 2 ? { hp, maxHp } : view === 1 ? { percent } : { word }) }];
  });
  return {
    ...shown, fighters,
    log: shown.log.map(({ turn, kind, text, plain, of }) => ({ turn, kind, text: plain === undefined || of?.every((id) => exact.has(id)) ? text : plain })),
  };
}

// ——— What a player may choose, and what they answer ———————————————————————————————————————————————————————————————————

/** A move a player may choose. */
export interface MoveOrder {
  /** Its place among the moves of the Pokémon; −1 for « Lutte ». */
  index: number;
  name: string;
  type: string;
  /** « Feu · 90 · Spéciale · 100 % ». */
  line: string;
  /** What it does, in words. */
  text?: string;
  /** It deals damage: how effective its type is counts. */
  hurts?: true;
  /** The move that forbids it this turn. */
  refusal?: string;
  /** The Pokémon it may be aimed at, the opponents first, and how many of them; none when nobody is to be chosen. */
  among?: string[];
  upTo?: number;
  /** Its power is shared by those aimed at. */
  split?: true;
}

/** What a Pokémon may do this turn, on the field or once it took the place of the one that is. */
export interface PokemonOrders {
  id: string;
  name: string;
  /** Nothing to choose: it rests, or goes on with the move it cannot stop. */
  held?: string;
  /** What to know before choosing: « Encore », « Lutte ». */
  note?: string;
  moves: MoveOrder[];
  /** Confused: its player bets on an odd or an even roll. */
  bets?: true;
  /** What the bracelet of its trainer allows it, and what keeps it from it now. */
  tera?: { types: string[]; refusal?: string };
  mega?: { forms: Array<{ id: string; name: string }>; refusal?: string };
}

/** A Pokémon of the field: it plays, or gives its place to one of the reserve of its trainer, which then plays. */
export interface ActorOrders extends PokemonOrders {
  /** What keeps it on the field. */
  stays?: string;
  reserve: PokemonOrders[];
}

/** What the player of a character may choose at this step. */
export interface FightOrders {
  /** « entree »: which Pokémon enters; « action »: what those on the field do; « rien »: they wait. */
  asks: "entree" | "action" | "rien";
  /** Why they wait. */
  why?: string;
  enter?: { among: string[]; places: number };
  actors?: ActorOrders[];
  /** The objects of the bag that would do something now, and on whom. */
  items?: Array<{ item: string; quantity: number; on: string[] }>;
  /** An object was used this turn: one a turn. */
  itemUsed?: true;
  /** What leaving is: to flee a wild Pokémon, or to give up against a trainer. */
  leave?: "fuir" | "abandonner";
  /** The game master refused it for this step. */
  refused?: true;
}

/** What a player chose for a Pokémon of the field. */
export interface ActorPick {
  /** The Pokémon of the field. */
  id: string;
  /** The Pokémon of the reserve sent in its place: what follows is then for it. */
  swap?: string;
  /** The type it takes with the bracelet; the Méga form it takes (« »: without one of the Pokédex). */
  tera?: string;
  mega?: string;
  /** None when it is held to what it does. */
  move?: number;
  targets?: string[];
  bet?: "pair" | "impair";
}

/** What a player chose for their character. */
export interface PlayerChoice {
  /** The Pokémon that enter. */
  enter?: string[];
  /** They ask to flee, or to give up: the game master accepts or refuses. */
  leave?: true;
  item?: { item: string; on: string };
  actors?: ActorPick[];
}

/** The longest answer of a player, once written in JSON (bytes): the base refuses more. */
export const CHOICE_MAX_LENGTH = 2000;

const asText = (value: unknown, most = 80): string | undefined => (typeof value === "string" && value.length <= most ? value : undefined);
const asTexts = (value: unknown, most: number): string[] => (Array.isArray(value) ? value.flatMap((one) => asText(one) ?? []).slice(0, most) : []);

/** A choice as the browser of another sent it: only what a choice is made of, whatever was sent. */
export function cleanChoice(value: unknown): PlayerChoice {
  const sent = (value && typeof value === "object" && !Array.isArray(value) ? value : {}) as Record<string, unknown>;
  const enter = asTexts(sent.enter, 2);
  const item = (sent.item && typeof sent.item === "object" ? sent.item : {}) as Record<string, unknown>;
  const actors = (Array.isArray(sent.actors) ? sent.actors : []).slice(0, 2).flatMap((one): ActorPick[] => {
    const pick = (one && typeof one === "object" ? one : {}) as Record<string, unknown>;
    const id = asText(pick.id);
    if (!id) return [];
    const targets = asTexts(pick.targets, 12);
    const swap = asText(pick.swap);
    const tera = asText(pick.tera);
    const mega = asText(pick.mega);
    return [{
      id, ...(swap ? { swap } : {}), ...(tera ? { tera } : {}), ...(mega !== undefined ? { mega } : {}),
      ...(typeof pick.move === "number" && Number.isInteger(pick.move) ? { move: pick.move } : {}),
      ...(targets.length > 0 ? { targets } : {}), ...(pick.bet === "pair" || pick.bet === "impair" ? { bet: pick.bet } : {}),
    }];
  });
  const name = asText(item.item);
  const on = asText(item.on);
  return {
    ...(enter.length > 0 ? { enter } : {}), ...(sent.leave === true ? { leave: true as const } : {}),
    ...(name && on ? { item: { item: name, on } } : {}), ...(actors.length > 0 ? { actors } : {}),
  };
}

/** A choice in words, for the player who made it and for the game master. */
export function choiceText(choice: PlayerChoice, { nameOf, moveOf, leave = "fuir" }: {
  nameOf: (id: string) => string;
  /** The name of a move of a Pokémon, by its place. */
  moveOf: (id: string, index: number) => string | undefined;
  leave?: "fuir" | "abandonner";
}): string {
  const list = (ids: readonly string[]) => {
    const names = ids.map(nameOf);
    return names.length > 1 ? `${names.slice(0, -1).join(", ")} et ${names.at(-1)}` : names[0] ?? "";
  };
  if (choice.leave) return leave === "fuir" ? "🏳️ demande à fuir" : "🏳️ demande à abandonner";
  const parts: string[] = [];
  if (choice.enter?.length) parts.push(`➡️ ${list(choice.enter)} ${choice.enter.length > 1 ? "entrent" : "entre"} en combat`);
  for (const pick of choice.actors ?? []) {
    const id = pick.swap ?? pick.id;
    const several = (choice.actors?.length ?? 0) > 1;
    if (pick.swap !== undefined) parts.push(`🔄 ${nameOf(pick.swap)} à la place ${ofName(nameOf(pick.id))}`);
    if (pick.tera !== undefined) parts.push(`💎 Téra ${pick.tera}`);
    if (pick.mega !== undefined) parts.push("🧬 Méga-évolution");
    if (pick.move !== undefined) {
      const aimed = pick.targets?.length ? ` sur ${list(pick.targets)}` : "";
      parts.push(`${several ? `${nameOf(id)} : ` : ""}${moveOf(id, pick.move) ?? "une capacité"}${aimed}${pick.bet ? ` (pari ${pick.bet})` : ""}`);
    } else if (pick.swap === undefined) {
      parts.push(`${several ? `${nameOf(id)} : ` : ""}continue sa capacité`);
    }
  }
  if (choice.item) parts.push(`🎒 ${choice.item.item} sur ${nameOf(choice.item.on)}`);
  return parts.join(" · ");
}
