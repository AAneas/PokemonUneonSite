/**
 * What the base keeps of a fight for those who follow it (sharedBattle.ts), made by the browser of the game master each
 * time the fight changes: the step the players choose for, and what is shown of the fight, before each reader gets their
 * part of it.
 */
import { hpText } from "../character";
import type { Place, ShownBattle, ShownFighter, ShownLine } from "./sharedBattle";
import { SIDES, entryChoices, isActive, statusesOf, type BattleEvent, type BattleState, type Combatant } from "./state";
import { conditionLabels, fieldLabels, sideLabels, stageLabels, weatherLabel } from "./summary";

/** How many of the last turns of the journal the players read again. */
export const SHOWN_TURNS = 6;

/** A step of the fight, which a choice is made for: the turn to come, and whether a Pokémon must enter first. */
export function stepOf(state: BattleState): string {
  if (state.outcome) return "fin";
  return `${state.turn + 1}:${SIDES.some((side) => entryChoices(state, side).length > 0) ? "entree" : "action"}`;
}

/** The dice of the rules are never told to the players: « raté (résultat 45, il faut 90) » → « raté ». */
const withoutDice = (text: string) => text.replace(/ \(résultat [^)]*\)/g, "");

/** The same line without a number of HP: « Magicarpe perd 12 PV. » → « Magicarpe perd des PV. » */
export function withoutHp(text: string): string {
  return text
    .replace(/crée un clone de \d+ PV(?: contre \d+ PV)?/g, "crée un clone")
    .replace(/revient avec \d+ PV/g, "revient")
    .replace(/ s'équilibrent \(\d+ et \d+\)/g, " s'équilibrent")
    .replace(/ \(\d+ PV\)/g, "")
    .replace(/\b\d+ PV\b/g, "des PV");
}

function shownLine(event: BattleEvent): ShownLine {
  const { turn, kind } = event;
  const text = withoutDice(event.text);
  const plain = withoutHp(text);
  if (plain === text) return { turn, kind, text };
  // Whose HP the line tells: those of its target, else of the one who acts (a confused Pokémon hurts itself); of both
  // when theirs are evened, or when one makes a clone of itself.
  const of = [...new Set([
    ...(event.target !== undefined ? [event.target] : []),
    ...(event.actor !== undefined && (event.target === undefined || / s'équilibrent \(|crée un clone/.test(text)) ? [event.actor] : []),
  ])];
  // Nobody to tell them of: they are told to nobody.
  return of.length > 0 ? { turn, kind, text, plain, of } : { turn, kind, text: plain };
}

const placeOf = (one: Combatant): Place => (one.captured ? "capturé" : one.fled ? "parti" : one.hp <= 0 ? "ko" : one.waiting ? "réserve" : "terrain");

/** Never seen by anybody but its trainer: it waits, or left without having entered. */
const neverEntered = (one: Combatant) => Boolean(one.waiting) && !one.entered;

/**
 * What the base keeps of a fight for those who follow it. `characterOf`: the character behind a Pokémon of the players
 * (its `owner`, or the challenger of a duel); `speciesOf`: what each Pokémon is in the Pokédex; `waits`: the characters
 * whose player has something to choose now.
 */
export function shownOf(state: BattleState, { characterOf, speciesOf, trainers, waits = [] }: {
  characterOf: (one: Combatant) => string | undefined;
  speciesOf: (one: Combatant) => string;
  trainers: Readonly<Record<string, string>>;
  waits?: readonly string[];
}): ShownBattle {
  // The Pokémon the other side still hides are not even counted; those of a player go to their player only.
  const fighters = state.combatants.filter((one) => !neverEntered(one) || (one.side === "joueurs" && !one.fled)).map((one): ShownFighter => {
    const owner = one.side === "joueurs" ? characterOf(one) : undefined;
    const maxHp = one.stats.hp;
    const on = isActive(one);
    return {
      id: one.id, name: one.name, side: one.side, ...(owner !== undefined ? { owner } : {}), level: one.level, ...(one.sex ? { sex: one.sex } : {}),
      species: speciesOf(one), ...(one.mega && one.form ? { art: one.form } : {}), types: [...one.types],
      ...(one.tera ? { tera: one.tera } : {}), ...(one.mega ? { mega: true as const } : {}),
      place: placeOf(one), ...(neverEntered(one) ? {} : { entered: true as const }),
      hp: one.hp, maxHp, percent: one.hp <= 0 ? 0 : Math.max(1, Math.round((100 * one.hp) / maxHp)), word: hpText(one.hp, maxHp, "debutant", false),
      statuses: statusesOf(one),
      stages: on ? stageLabels(one) : [],
      // What it holds is for its trainer to say; the HP of a clone are HP too.
      tags: on ? conditionLabels(state, one).filter((label) => !label.startsWith("Objet : ")).map(withoutHp) : [],
    };
  });
  const first = state.turn + 1 - SHOWN_TURNS;
  return {
    turn: state.turn, outcome: state.outcome, weather: weatherLabel(state), night: state.night === true, field: fieldLabels(state),
    laid: {
      joueurs: sideLabels(state, "joueurs").map((label) => label.replace(/\(\d+ PV à/, "(à")),
      adversaires: sideLabels(state, "adversaires").map((label) => label.replace(/\(\d+ PV à/, "(à")),
    },
    trainers: { ...trainers }, waits: [...waits], fighters,
    log: state.log.filter((event) => event.turn > first).map(shownLine),
  };
}
