/**
 * A fight played on the page (DOCUMENT_CODAGE.md, « Slice verticale 2 — Combat minimal »): the Pokémon of both sides,
 * what each one does this turn, the Ball, the objects of the bag and the bracelet, and the journal of the fight. The
 * fight to try the rules, the fights of a table and the duels of the arenas all play their fights with it.
 *
 * Where the players choose on their own screen (`players`, migration 0018), it shows what each one chose, sends in the
 * Pokémon they send, and plays the turn with their choices; the game master may still play in the place of any of them:
 * what they touch here counts, and not what the player chose.
 */
import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { FacingArtwork } from "../components/FacingArtwork";
import { HoldButton } from "../components/HoldButton";
import { getTypeColor, TypeIcon } from "../components/TypeIcon";
import {
  HELD_ITEMS, SIDES, STAGE_NAMES, abandon, STRUGGLE, STRUGGLE_MOVE, applyBattleItem, battleItemRefusal, conditionLabels, enteredCount, entryChoices, fieldLabels,
  isActive, isBenched, mayEnter, playTurn, refusalOf, replacementsOf, rosterOf, sendIn, sideLabels, stageLabels, statusesOf,
  swapIn, swapRefusal, terastallize, throwBall, transformRefusal, weatherLabel, withCombatant, trainerKey,
  type BattleAction, type BattleState, type Combatant, type CombatantSex, type HeldItem, type Side, type Stages, type TrainerKey,
} from "../domain/combat/battle";
import { choiceText, type ActorPick, type PlayerChoice } from "../domain/combat/sharedBattle";
import { stepOf } from "../domain/combat/shownBattle";
import { BALLS, CAPSTICK_BONUSES, CAPSTICK_CENTERS, capstickRefusal, type Ball } from "../domain/rules/capture";
import { MAJOR_STATUSES, VOLATILE_STATUSES, type MajorStatus, type Parity } from "../domain/rules/status";
import { clampStage } from "../domain/rules/stats";
import { listed, ofName, ofNames } from "../domain/words";
import { log } from "../logger";
import type { PokemonEntry, SpeciesData } from "../types/pokemon";
import { NO_CHOICE, actionOf, megaChoicesOf, megaEvolved, planOf, type ActorChoice, type SideTransforms, type Vitamins } from "./battlePlan";
import { SEX_LABELS, SEX_SIGNS, moveLine, seasonLabel, tipOf, workbookEntry, type EntryLookup, type MegaChoice } from "./combatData";
import { choiceStands, enterChosen, prepareTurn, type Chosen } from "./playerChoices";
import { PlayerSeats, type BattlePlayers, type PlayerSeat, type SeatLine } from "./PlayerSeats";
import "./combat.css";

/** An object the players may use in the fight; `quantity` null: as many as wanted (the fight to try the rules). */
export interface BattleItemStock {
  item: string;
  quantity: number | null;
  /** The trainer whose bag it is in, where several share the side of the players: for its own Pokémon only. */
  owner?: string;
}

/** A way to send a Pokémon of the reserve into the fight, from its card. */
interface CardSend {
  key: string;
  label: string;
  /** What the button does, in full: whom it sends, in whose place. */
  name: string;
  title: string;
  run: () => void;
}

function FighterCard({ battle, combatant, pokemon, trainer, onChange, sends = [] }: {
  battle: BattleState;
  combatant: Combatant;
  pokemon: PokemonEntry;
  /** The name of its trainer, where several share a side. */
  trainer?: string;
  onChange: (change: (combatant: Combatant) => void) => void;
  /** How its trainer may send it into the fight now; with one way only, a click in its frame does it. */
  sends?: readonly CardSend[];
}) {
  const statuses = statusesOf(combatant);
  // Its side sent its number of Pokémon: it may no longer enter this fight (demand of 28/12/2026).
  const benched = isBenched(battle, combatant);
  const state = combatant.captured ? "Capturé" : combatant.fled ? "A quitté le combat" : combatant.hp <= 0 ? "K.O."
    : benched ? "Ne peut plus entrer (nombre de Pokémon atteint)" : combatant.waiting ? "En réserve" : statuses.join(", ");
  // What holds only in the fight: nothing of it is shown for a Pokémon that is out of it.
  const stages = isActive(combatant) ? stageLabels(combatant) : [];
  const conditions = isActive(combatant) ? conditionLabels(battle, combatant) : [];
  // What the bracelet made of it, until the end of the fight (questionnaire 131).
  const changed = [combatant.tera ? `💎 Téra ${combatant.tera}` : "", combatant.mega ? "🧬 Méga" : ""].filter(Boolean);
  // A click in its frame sends it in (demand of 28/12/2026), but on what answers a click by itself: its settings, a button.
  const only = sends.length === 1 ? sends[0] : undefined;
  const sendByFrame = only ? (event: MouseEvent<HTMLElement>) => {
    if (!(event.target as HTMLElement).closest("button, details, input, select, label, a")) only.run();
  } : undefined;
  return (
    <article className={`panel combat-fighter ${isActive(combatant) ? "" : "is-out"}${sends.length > 0 ? " is-choice" : ""}`} aria-label={combatant.name} onClick={sendByFrame}>
      {/* Terastallized: a see-through crystal of the colour of its new type behind it (demand of 28/12/2026). */}
      <div className={`combat-art-wrap${combatant.tera ? " is-tera" : ""}`} style={combatant.tera ? { "--tera-color": getTypeColor(combatant.tera) } as CSSProperties : undefined}>
        {combatant.tera && <span className="combat-tera-crystal" aria-hidden="true" />}
        <FacingArtwork pokemon={pokemon} side={combatant.side} className="combat-art" size={128} />
      </div>
      <h2>
        {combatant.name}{" "}
        <small>
          Nv {combatant.level}
          {combatant.sex && <> <span role="img" aria-label={SEX_LABELS[combatant.sex]} title={SEX_LABELS[combatant.sex]}>{SEX_SIGNS[combatant.sex]}</span></>}
        </small>
      </h2>
      {trainer && <p className="combat-trainer">{trainer}</p>}
      <p className="combat-types">{combatant.types.map((type) => <TypeIcon key={type} type={type} isMaster />)}</p>
      {combatant.talent && <p className="combat-talent">Talent : <strong>{combatant.talent}</strong></p>}
      <progress className="combat-hp" max={combatant.stats.hp} value={combatant.hp} aria-label={`PV ${ofName(combatant.name)}`} />
      <p className="combat-hp-text">PV {combatant.hp} / {combatant.stats.hp}{state && <> · <strong>{state}</strong></>}</p>
      {sends.length > 0 && (
        <div className="combat-send">
          {sends.map((send) => (
            <button key={send.key} type="button" className="secondary" aria-label={send.name} title={send.title} onClick={send.run}>{send.label}</button>
          ))}
        </div>
      )}
      {changed.length + stages.length + conditions.length > 0 && (
        <ul className="combat-tags" aria-label={`État ${ofName(combatant.name)}`}>
          {changed.map((label) => <li key={label} className="combat-tag is-changed">{label}</li>)}
          {stages.map((label) => <li key={label} className={`combat-tag ${label.includes("+") ? "is-up" : "is-down"}`}>{label}</li>)}
          {conditions.map((label) => <li key={label} className="combat-tag">{label}</li>)}
        </ul>
      )}
      <details className="combat-adjust">
        <summary>Réglages du meneur</summary>
        <label>PV
          <input type="number" min={0} max={combatant.stats.hp} value={combatant.hp} onChange={(event) => onChange((target) => { target.hp = Number(event.target.value) || 0; })} />
        </label>
        <label>Statut
          <select
            value={combatant.status?.name ?? ""}
            onChange={(event) => onChange((target) => {
              const name = event.target.value as MajorStatus | "";
              target.status = name ? { name, turns: name === "Sommeil" ? 2 : 0 } : null;
            })}
          >
            <option value="">Aucun</option>
            {MAJOR_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
          </select>
        </label>
        {VOLATILE_STATUSES.map((status) => (
          <label className="combat-check" key={status}>
            <input
              type="checkbox"
              checked={combatant.volatile[status] !== undefined}
              onChange={(event) => onChange((target) => {
                if (event.target.checked) target.volatile[status] = 0;
                else delete target.volatile[status];
              })}
            />
            {status}
          </label>
        ))}
        <label title="Multiplicateur des dégâts : objet tenu, talent, Épice bonus…">Bonus (×)
          <input type="number" min={0} step={0.05} value={combatant.bonus} onChange={(event) => onChange((target) => { target.bonus = Math.max(0, Number(event.target.value) || 0); })} />
        </label>
        <div className="combat-adjust-stages" role="group" aria-label={`Crans ${ofName(combatant.name)}`}>
          {(Object.keys(STAGE_NAMES) as Array<keyof Stages>).map((name) => (
            <label key={name}>{STAGE_NAMES[name]}
              <input
                type="number" min={-6} max={6} step={1} value={combatant.stages[name]}
                onChange={(event) => onChange((target) => { target.stages[name] = clampStage(Number(event.target.value) || 0); })}
              />
            </label>
          ))}
        </div>
        <label title="Loupe et Griffe Rasoir sont jouées par le site ; « Autre objet » compte pour les capacités qui volent, échangent ou retirent un objet.">Objet tenu
          <select value={combatant.item ?? ""} onChange={(event) => onChange((target) => { target.item = (event.target.value as HeldItem) || null; })}>
            <option value="">Aucun</option>
            {HELD_ITEMS.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
        <label>Sexe
          <select
            value={combatant.sex ?? ""}
            onChange={(event) => onChange((target) => {
              if (event.target.value) target.sex = event.target.value as CombatantSex;
              else delete target.sex;
            })}
          >
            <option value="">Inconnu</option>
            {(["m", "f"] as const).map((sex) => <option key={sex} value={sex}>{SEX_LABELS[sex]}</option>)}
          </select>
        </label>
        <label title="Pour Balayage, Nœud Herbe, Tacle Lourd et Tacle Feu ; vide : masse inconnue.">Masse (kg)
          <input
            type="number" min={0} step={0.1} value={combatant.massKg ?? ""} placeholder="Inconnue"
            onChange={(event) => onChange((target) => {
              const mass = Number(event.target.value);
              if (mass > 0) target.massKg = mass;
              else delete target.massKg;
            })}
          />
        </label>
      </details>
    </article>
  );
}

/** A wild Pokémon of an encounter of the table, which the players may throw Balls at. */
export interface BallTarget {
  /** Its identifier in the fight. */
  id: string;
  /** The characters who made a Ball ready for it, in order. */
  ready: readonly string[];
  /** A Ball failed before the page was loaded again: what it does is still to say. */
  awaiting?: boolean;
}

/** What a wild Pokémon does in this turn, once the game master said it. */
type WildAction = "attack" | "flee";

/** What is said of the wild Pokémon for one step of the fight: those that came out of a Ball, and what each one does. */
interface WildTurn {
  step: string;
  out: readonly string[];
  said: Readonly<Record<string, WildAction>>;
}
const QUIET_TURN: WildTurn = { step: "", out: [], said: {} };

export interface BattleViewProps {
  battle: BattleState;
  onChange: (battle: BattleState) => void;
  /** The Pokémon of the Pokédex of each fighter, by its identifier in the fight. */
  entries: Readonly<Record<string, PokemonEntry>>;
  /** What the official games tell of each species (whether it is legendary, for the Ball). */
  speciesById: ReadonlyMap<string, SpeciesData | undefined>;
  /** The vitamins the Pokémon of a character took: a Méga-evolution keeps them. */
  vitamins?: Readonly<Record<string, Vitamins | undefined>>;
  /** The spice of the camping of the character behind each fighter: a Méga-evolution keeps it too. */
  spices?: Readonly<Record<string, { effect: string; bonus: number } | null | undefined>>;
  /** A duel of an arena: no Ball, the other side never flees, and the challenger gives up instead of fleeing. */
  duel?: boolean;
  /** The other side is a trainer of that name, not a champion: no Ball and no flight either. */
  opponent?: string;
  /** The names of the trainers who share a side, by the `owner` of their Pokémon. */
  trainers?: Readonly<Record<string, string>>;
  /**
   * The Balls of the encounters of the table, thrown from the bags of the characters in place of those of the bench: the
   * wild Pokémon they are for, and what throws those ready for one (it gives back whether it is caught).
   */
  balls?: {
    on: readonly BallTarget[];
    /** Who threw a Ball in this turn (the `owner` of their Pokémon), caught or not: it stands for their turn. */
    threw: readonly string[];
    onThrow: (id: string) => Promise<"captured" | "failed" | null>;
    /** What the game master said a wild Pokémon does after a failed Ball. */
    onAfter: (id: string, action: WildAction) => void;
  };
  /** What the bracelet of each side allows (of each trainer, where several share a side); a side left out has none. */
  transforms?: Partial<Record<TrainerKey, SideTransforms>>;
  /** The table entered the Monde Distorsion: the bracelet allows one transformation of each kind a fight. */
  distortion?: boolean;
  /** The objects of the bag the players may use, and what using one does besides the fight (spending it). */
  items?: { stock: readonly BattleItemStock[]; onUse?: (item: string, owner?: string) => Promise<void> };
  /** The site plays the other side by itself (questionnaire 145): unticked, the game master plays it again this turn. */
  auto?: { on: boolean; onChange: (on: boolean) => void };
  /** The Pokédex, official Pokémon included once loaded: their Méga and Gigamax forms. The workbook when left out. */
  lookup?: EntryLookup;
  /** Shown under the last line of the fight, once it is over: what its end gave. */
  reward?: ReactNode;
  /**
   * The sides whose Pokémon stay out of sight until they enter the fight (an official fight, demand of 28/12/2026):
   * only those that entered are shown; the others are proposed when their trainer changes Pokémon.
   */
  secret?: readonly Side[];
  /** The characters whose players choose on their own screen, and what they chose. */
  players?: BattlePlayers;
}

const without = <T,>(record: Readonly<Record<string, T>>, key: string): Record<string, T> => Object.fromEntries(Object.entries(record).filter(([one]) => one !== key));

export function BattleView({ battle: current, onChange, entries, speciesById, vitamins, spices, duel: championDuel = false, opponent, trainers, balls, transforms, distortion = false, items, auto, reward, secret, players, lookup = workbookEntry }: BattleViewProps) {
  /** Against a champion or another trainer: no Ball, nobody of the other side flees. */
  const duel = championDuel || opponent !== undefined;
  const [choices, setChoices] = useState<Record<string, ActorChoice>>({});
  const [ball, setBall] = useState<Ball>("Poké Ball");
  const [ballTarget, setBallTarget] = useState<string | null>(null);
  const [captureBonus, setCaptureBonus] = useState("");
  const [capstickLevel, setCapstickLevel] = useState(0);
  // After a Ball that failed, the game master says whether the Pokémon flees or attacks before anything else. Several may
  // have come out of one in the same turn, each of its own encounter: one answer after the other, then the turn.
  const [wildTurn, setWildTurn] = useState(QUIET_TURN);
  const [itemName, setItemName] = useState("");
  const [itemTarget, setItemTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // What of the choices of the players could not be played as it was.
  const [notes, setNotes] = useState<readonly string[]>([]);
  // The characters the game master plays in the place of their players, and those whose flight they accepted; each with
  // the step of the fight it is for.
  const [taken, setTaken] = useState<Record<string, string>>({});
  const [leaving, setLeaving] = useState<Record<string, string>>({});
  const latest = useRef(current);
  latest.current = current;

  const active = current.combatants.filter(isActive);
  const autoOn = auto?.on === true;
  /** Played by the site: the game master chooses nothing for it. */
  const bySite = (combatant: Combatant) => autoOn && combatant.side === "adversaires";

  // ——— The players who choose on their own screen (migration 0018) ———

  const step = stepOf(current);
  const { out: cameOut, said } = wildTurn.step === step ? wildTurn : QUIET_TURN;
  const noteWild = (change: (turn: WildTurn) => Partial<WildTurn>) => setWildTurn((last) => {
    const turn = last.step === step ? last : { ...QUIET_TURN, step };
    return { ...turn, ...change(turn) };
  });
  const seats = current.outcome ? [] : players?.seats ?? [];
  const seatOf = (combatant: Combatant) => (combatant.side === "joueurs" ? seats.find((seat) => seat.tools.belongs(combatant)) : undefined);
  /** The game master plays in the place of its player this turn: what the player chose waits aside. */
  const takenOver = (seat: PlayerSeat) => taken[seat.character] === step;
  const leaves = (seat: PlayerSeat) => leaving[seat.character] === step;
  const stands = (seat: PlayerSeat): seat is PlayerSeat & { choice: PlayerChoice } => seat.choice !== undefined && choiceStands(current, { choice: seat.choice, tools: seat.tools });
  /** A Ball ready stands for a turn, not for the choice of the Pokémon that enters. */
  const holdsBall = (seat: PlayerSeat) => Boolean(seat.ball) && !step.endsWith(":entree") && !takenOver(seat) && !leaves(seat);
  /** What its player chose is what it does this turn. */
  const followed = (seat: PlayerSeat | undefined): seat is PlayerSeat & { choice: PlayerChoice } => seat !== undefined
    && !takenOver(seat) && !leaves(seat) && !holdsBall(seat) && !seat.choice?.leave && stands(seat);
  const chosenOf = ({ character, name, choice, tools }: PlayerSeat & { choice: PlayerChoice }): Chosen => ({ character, name, choice, tools });
  const pickOf = (combatant: Combatant): ActorPick | undefined => {
    const seat = seatOf(combatant);
    return followed(seat) ? seat.choice.actors?.find((pick) => pick.id === combatant.id) : undefined;
  };
  const choiceOfActor = (combatant: Combatant): ActorChoice => {
    const pick = pickOf(combatant);
    if (!pick) return choices[combatant.id] ?? NO_CHOICE;
    return { ...NO_CHOICE, move: pick.move ?? null, targets: pick.targets ?? [], bet: pick.bet ?? NO_CHOICE.bet };
  };
  const setChoice = (combatant: Combatant, change: Partial<ActorChoice>) => {
    const before = choiceOfActor(combatant);
    setChoices((all) => ({ ...all, [combatant.id]: { ...before, ...change } }));
    // What the game master touches counts: from now on they play this character for this turn.
    const seat = seatOf(combatant);
    if (seat) setTaken((all) => ({ ...all, [seat.character]: step }));
  };
  const textOf = (choice: PlayerChoice) => {
    const find = (id: string) => current.combatants.find((one) => one.id === id);
    return choiceText(choice, {
      nameOf: (id) => find(id)?.name ?? "?", moveOf: (id, index) => (index === STRUGGLE ? STRUGGLE_MOVE.name : find(id)?.moves[index]?.name),
      leave: duel ? "abandonner" : "fuir",
    });
  };
  const planFor = (combatant: Combatant) => planOf(current, combatant, bySite(combatant) ? NO_CHOICE : choiceOfActor(combatant));

  /**
   * With « Auto », the site also sends the Pokémon the other side has to choose: the first of its reserve, as long as a
   * place is free on its field.
   */
  function withAutoEntries(state: BattleState, on = autoOn): BattleState {
    let next = state;
    for (let sent = 0; on && sent < 12; sent += 1) {
      const [first] = entryChoices(next, "adversaires");
      if (!first) break;
      next = sendIn(next, first.id);
    }
    return next;
  }

  /** Runs a change of the fight; what the rules refuse is shown instead of breaking the page. */
  function attempt(change: (state: BattleState) => BattleState): boolean {
    setError("");
    setNotes([]);
    try {
      const next = withAutoEntries(change(current));
      onChange(next);
      if (next.outcome && !current.outcome) log("info", `Combat terminé : ${next.outcome}`);
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Action impossible.");
      return false;
    }
  }

  const opponents = active.filter((combatant) => combatant.side === "adversaires");
  const field = fieldLabels(current);
  const anyLaid = sideLabels(current, "joueurs").length + sideLabels(current, "adversaires").length > 0;
  const aimedBall = opponents.find((combatant) => combatant.id === ballTarget) ?? opponents[0];
  /** The wild Pokémon that came out of a Ball in this turn, and the first of them the game master said nothing of yet. */
  const out = opponents.filter((combatant) => cameOut.includes(combatant.id) || balls?.on.some((one) => one.id === combatant.id && one.awaiting));
  const waiting = out.find((combatant) => !said[combatant.id]);
  const otherPlayer = opponent ?? (duel ? "le champion" : "les Pokémon adverses");

  const turns: Array<{ turn: number; events: BattleState["log"] }> = [];
  for (const event of current.log) {
    if (turns.at(-1)?.turn !== event.turn) turns.push({ turn: event.turn, events: [] });
    turns.at(-1)!.events.push(event);
  }

  /**
   * Plays the turn: what the players chose on their own screen first (they change Pokémon, use an object, then their
   * bracelet), then the moves, theirs and those the game master chose for the others; a wild Pokémon said to flee leaves
   * first. The turn is tried before anything leaves a bag. Nothing is played yet when a Pokémon has to be sent in first.
   */
  async function play(actions: WildTurn["said"] = said) {
    // A Ball is the turn of who threw it: their Pokémon does nothing else.
    const acts = (combatant: Combatant) => !threw(combatant) && !throws(combatant);
    setError("");
    setNotes([]);
    // Those whose turn is a Ball do nothing else; one with nobody on the field may still use an object (a Rappel).
    const chosen = seats.filter(followed).filter((seat) => {
      const on = fielded.filter(seat.tools.belongs);
      return on.length === 0 || on.some(acts);
    }).map(chosenOf);
    const tried = (kept: ReadonlySet<string>) => {
      const ready = prepareTurn(current, chosen, kept);
      if (ready.stopped) return { ...ready, next: ready.state };
      const played = ready.state.combatants.filter((one) => isActive(one) && acts(one)).flatMap((one): BattleAction[] => {
        const seat = seatOf(one);
        if (seat && leaves(seat)) return [{ kind: "flee", actor: one.id, whole: true }];
        if (one.side === "adversaires" && actions[one.id] === "flee") return [{ kind: "flee", actor: one.id }];
        return [actionOf(ready.state, one, bySite(one) ? NO_CHOICE : ready.moves[one.id] ?? choices[one.id] ?? NO_CHOICE)].flatMap((action) => action ?? []);
      });
      return { ...ready, next: playTurn(ready.state, played) };
    };
    try {
      let turn = tried(new Set());
      const kept = new Set<string>();
      const lost: string[] = [];
      if (turn.spent.length > 0 && items?.onUse) {
        setBusy(true);
        for (const { character, item } of turn.spent) {
          try {
            await items.onUse(item, character);
          } catch (caught) {
            kept.add(character);
            lost.push(`${seats.find((seat) => seat.character === character)?.name} — ${item} : ${caught instanceof Error ? caught.message : "objet impossible à utiliser."}`);
          }
        }
        if (kept.size > 0) turn = tried(kept);
        // Caught meanwhile, from the page of the table: the fight is over.
        if (latest.current.outcome) return;
      }
      if (!turn.stopped) settle(actions);
      onChange(withAutoEntries(turn.next));
      players?.onTaken(seats.map((seat) => seat.character));
      setNotes([...lost, ...turn.notes]);
      setChoices((all) => Object.fromEntries(Object.entries(all).map(([id, choice]) => [id, { ...choice, hits: "" }])));
      if (turn.next.outcome) log("info", `Combat terminé : ${turn.next.outcome}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Action impossible.");
    } finally {
      setBusy(false);
    }
  }

  /** A Ball ready, or thrown in this turn, stands for the turn of its trainer. */
  const throws = (combatant: Combatant) => {
    const seat = seatOf(combatant);
    return seat !== undefined && holdsBall(seat);
  };
  const threw = (combatant: Combatant) => combatant.side === "joueurs"
    && (balls ? combatant.owner !== undefined && balls.threw.includes(combatant.owner) : out.length > 0);
  /** The Balls of this turn are behind: the encounters hear what their Pokémon did. */
  const settle = (actions: WildTurn["said"]) => {
    for (const wild of out) balls?.onAfter(wild.id, actions[wild.id] ?? "attack");
    setWildTurn(QUIET_TURN);
  };

  /** What the game master says of a wild Pokémon that came out of a Ball; the turn is played once all of them are told. */
  function tell(wild: Combatant, action: WildAction, whole = false) {
    const actions = whole ? Object.fromEntries(opponents.map((one) => [one.id, "flee" as const])) : { ...said, [wild.id]: action };
    if (out.some((one) => !actions[one.id])) noteWild(() => ({ said: actions }));
    else if (opponents.some((one) => actions[one.id] !== "flee")) void play(actions);
    // Nobody of the other side fights on: no turn is played.
    else if (attempt((state) => playTurn(state, opponents.map((one) => ({ kind: "flee", actor: one.id, ...(whole ? { whole } : {}) }))))) settle(actions);
  }

  // The Pokémon the players send in on their own screen enter by themselves.
  useEffect(() => {
    const entering = busy ? [] : seats.filter((seat) => seat.choice?.enter !== undefined && followed(seat)) as Array<PlayerSeat & { choice: PlayerChoice }>;
    if (entering.length === 0) return;
    const { state, sent } = enterChosen(current, entering.map(chosenOf));
    if (sent.length === 0) return;
    onChange(withAutoEntries(state));
    players?.onTaken(sent);
  });

  function throwAt(target: Combatant) {
    setError("");
    try {
      const { state, result } = throwBall(current, target.id, {
        ball,
        bonus: Number(captureBonus) || 0,
        capstickLevel,
        trainerCapstickLevel: capstickLevel,
        restricted: speciesById.get(entries[target.id]?.id ?? "")?.legendary ?? false,
      });
      onChange(state);
      // The turn of the trainer who threw holds only the Ball: the game master then says what the wild Pokémon does.
      if (result.outcome === "failed") noteWild((turn) => ({ out: [...turn.out, target.id] }));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Action impossible.");
    }
  }

  /** The Balls ready for a wild Pokémon of the table: caught, it leaves the fight; failed, the game master says what it does. */
  async function throwReady(target: Combatant) {
    if (!balls) return;
    setError("");
    setBusy(true);
    try {
      if (await balls.onThrow(target.id) === "failed") noteWild((turn) => ({ out: [...turn.out, target.id] }));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Lancer impossible.");
    } finally {
      setBusy(false);
    }
  }

  // The objects of the bag: those left, on a Pokémon of the players that is still in the fight or K.O.
  const usable = items?.stock.filter((one) => one.quantity === null || one.quantity > 0) ?? [];
  const stockKey = (one: BattleItemStock) => `${one.owner ?? ""}|${one.item}`;
  const chosenStock = usable.find((one) => stockKey(one) === itemName) ?? usable[0];
  const chosenItem = chosenStock?.item ?? "";
  // The object of a bag serves the Pokémon of its trainer.
  const allies = current.combatants.filter((combatant) => combatant.side === "joueurs" && !combatant.fled && !combatant.captured
    && (chosenStock?.owner === undefined || combatant.owner === chosenStock.owner));
  const itemOn = allies.find((combatant) => combatant.id === itemTarget) ?? allies.find(isActive) ?? allies[0];
  const itemRefusal = chosenItem && itemOn ? battleItemRefusal(current, chosenItem, itemOn.id) : null;

  /** An object of the bag: it does not take the turn of the trainer (V1), one a turn (demand of 28/12/2026). */
  async function useItem() {
    if (!chosenItem || !itemOn) return;
    setError("");
    let next: BattleState;
    try {
      next = applyBattleItem(current, chosenItem, itemOn.id);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Objet impossible à utiliser.");
      return;
    }
    setBusy(true);
    try {
      // Spent from the bag first: the fight changes only once the bag did.
      await (chosenStock?.owner === undefined ? items?.onUse?.(chosenItem) : items?.onUse?.(chosenItem, chosenStock.owner));
      onChange(next);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Objet impossible à utiliser.");
    } finally {
      setBusy(false);
    }
  }

  const megaOf = (combatant: Combatant, choice: MegaChoice | undefined) => attempt(
    (state) => megaEvolved(state, combatant, choice?.id, { entries, lookup, vitamins, spices, distortion }),
  );

  /** The bracelet of its side: Téracristallisation in one of the types it allows, Méga-evolution. */
  function transformRow(combatant: Combatant) {
    const trainer = trainerKey(combatant);
    const rights = transforms?.[trainer];
    if (!rights) return null;
    const chosen = choices[combatant.id] ?? NO_CHOICE;
    const teraTypes = rights.teraTypes;
    const mayMega = rights.mega(combatant);
    if (teraTypes.length === 0 && !mayMega) return null;
    const teraType = chosen.tera && teraTypes.includes(chosen.tera) ? chosen.tera : teraTypes[0];
    const teraRefusal = combatant.tera ? `${combatant.name} est déjà téracristallisé.` : transformRefusal(current, trainer, "tera", distortion);
    const forms = mayMega ? megaChoicesOf(combatant, { entries, lookup }) : [];
    const form = forms.find((one) => one.id === chosen.mega) ?? forms[0];
    const megaRefusal = combatant.mega ? `${combatant.name} a déjà méga-évolué.` : transformRefusal(current, trainer, "mega", distortion);
    // The bracelet must recharge: said once under the buttons, a pointer shows nothing on a phone.
    const recharge = [teraTypes.length > 0 ? teraRefusal : null, mayMega ? megaRefusal : null].filter((refusal): refusal is string => Boolean(refusal) && /recharger/.test(refusal ?? ""));
    return (
      <div className="combat-transform" role="group" aria-label={`Bracelet ${ofName(combatant.name)}`}>
        {teraTypes.length > 0 && (
          <span className="combat-transform-part">
            {teraTypes.length > 1 && !combatant.tera && (
              <select aria-label={`Type Téra ${ofName(combatant.name)}`} value={teraType} disabled={Boolean(teraRefusal)} onChange={(event) => setChoice(combatant, { tera: event.target.value })}>
                {teraTypes.map((type) => <option key={type} value={type}>{type}</option>)}
              </select>
            )}
            <button
              type="button" className="secondary" disabled={Boolean(teraRefusal)}
              title={teraRefusal ?? `${combatant.name} prend le type ${teraType} jusqu'à la fin du combat : ses capacités de ce type gagnent le STAB.`}
              onClick={() => attempt((state) => terastallize(state, combatant.id, teraType, distortion))}
            >
              💎 Téracristalliser{teraTypes.length === 1 ? ` (${teraType})` : ""}
            </button>
          </span>
        )}
        {mayMega && (
          <span className="combat-transform-part">
            {forms.length > 1 && !combatant.mega && (
              <select aria-label={`Forme Méga ${ofName(combatant.name)}`} value={form?.id} disabled={Boolean(megaRefusal)} onChange={(event) => setChoice(combatant, { mega: event.target.value })}>
                {forms.map((one) => <option key={one.id} value={one.id}>{one.form.name}</option>)}
              </select>
            )}
            <button
              type="button" className="secondary" disabled={Boolean(megaRefusal)}
              title={megaRefusal ?? (form
                ? `${combatant.name} devient ${form.form.name} jusqu'à la fin du combat : ses PV max deviennent ceux de cette forme, ses PV suivent en proportion.`
                : `${combatant.name} gagne 100 points de statistiques de base, répartis comme les siennes (PV compris : ses PV suivent en proportion), jusqu'à la fin du combat`)}
              onClick={() => megaOf(combatant, form)}
            >
              🧬 Méga-évoluer{forms.length === 1 ? ` (${form?.form.name})` : ""}
            </button>
          </span>
        )}
        {recharge.length > 0 && <small className="combat-note">{recharge[0]}</small>}
      </div>
    );
  }

  /**
   * Its trainer calls it back for a Pokémon of its reserve while the turn is prepared (questionnaire 91, demand of
   * 28/12/2026): without the cost of a turn, K.O. or not. The reserve is proposed here, even kept out of sight.
   */
  function swapRow(combatant: Combatant) {
    const reserve = replacementsOf(current, combatant);
    if (reserve.length === 0) return null;
    const refusal = swapRefusal(current, combatant.id);
    const next = reserve.find((one) => one.id === choices[combatant.id]?.swap) ?? reserve[0];
    return (
      <div className="combat-swap" role="group" aria-label={`Changer ${combatant.name}`}>
        <label>Changer de Pokémon
          <select aria-label={`Remplaçant ${ofName(combatant.name)}`} value={next.id} disabled={Boolean(refusal)} onChange={(event) => setChoice(combatant, { swap: event.target.value })}>
            {reserve.map((one) => (
              <option key={one.id} value={one.id}>{one.name} · Nv {one.level} · PV {one.hp} / {one.stats.hp}{one.status ? ` · ${one.status.name}` : ""}</option>
            ))}
          </select>
        </label>
        <button
          type="button" className="secondary" disabled={Boolean(refusal)}
          title={refusal ?? `Sans coût de tour : ${combatant.name} revient en réserve, ${next.name} entre et joue ce tour.`}
          onClick={() => attempt((state) => swapIn(state, combatant.id, next.id))}
        >
          🔄 Changer
        </button>
        {refusal && <small className="combat-note">{refusal}</small>}
      </div>
    );
  }

  /** Why nothing is to choose here for a Pokémon of a player: it leaves, a Ball is its turn, or another one takes its place. */
  function setAside(combatant: Combatant): string | null {
    const seat = seatOf(combatant);
    if (!seat) return null;
    if (leaves(seat)) return "🏳️ Quitte le combat quand le tour se joue.";
    if (threw(combatant)) return "🎯 Une Ball a été lancée : elle tient lieu de tour.";
    if (throws(combatant)) return "🎯 Une Ball est prête : elle tient lieu de tour.";
    const pick = pickOf(combatant);
    return pick?.swap === undefined ? null : `📱 ${textOf({ actors: [pick] })}`;
  }

  /** One wild Pokémon among several leaves the fight with the turn, the others go on; what came out of a Ball is asked apart. */
  function fleeRow(combatant: Combatant) {
    if (duel || opponents.length < 2 || combatant.side !== "adversaires" || out.includes(combatant)) return null;
    return (
      <button
        type="button" className="secondary combat-flee" aria-label={`${combatant.name} s'enfuit ce tour`} title="Il quitte le combat au début du tour ; les autres continuent"
        onClick={() => noteWild(({ said: now }) => ({ said: { ...now, [combatant.id]: "flee" } }))}
      >
        💨 Il s'enfuit
      </button>
    );
  }

  function actorPanel(combatant: Combatant) {
    const chosen = choiceOfActor(combatant);
    const plan = planFor(combatant);
    const { move, used, among, targets } = plan;
    const other = combatant.side === "adversaires";
    if (said[combatant.id] === "flee") {
      return (
        <fieldset key={combatant.id} className="combat-by-site">
          <legend>{combatant.name}</legend>
          <p className="combat-note">💨 S'enfuit quand le tour se joue.</p>
          <button type="button" className="secondary combat-flee" aria-label={`${combatant.name} reste`} onClick={() => noteWild(({ said: now }) => ({ said: without(now, combatant.id) }))}>Annuler</button>
        </fieldset>
      );
    }
    if (bySite(combatant)) {
      const aimed = active.find((one) => one.id === targets[0]);
      return (
        <fieldset key={combatant.id} className="combat-by-site">
          <legend>{combatant.name} (joué par le site)</legend>
          <p className="combat-note">
            {plan.rests ? `${combatant.name} doit se reposer ce tour.` : `Le site joue ${used?.name ?? STRUGGLE_MOVE.name}${aimed && aimed.id !== combatant.id ? ` sur ${aimed.name}` : ""}.`}
          </p>
          {transformRow(combatant)}
          {fleeRow(combatant)}
        </fieldset>
      );
    }
    const aside = setAside(combatant);
    const trainer = combatant.owner !== undefined && trainers?.[combatant.owner] ? ` (${trainers[combatant.owner]})` : "";
    if (aside) {
      return (
        <fieldset key={combatant.id}>
          <legend>Capacité {ofName(combatant.name)}{trainer}</legend>
          <p className="combat-note">{aside}</p>
          {combatant.id === firstAlly?.id && itemBox}
        </fieldset>
      );
    }
    const range = used?.hits && typeof used.hits !== "number" ? used.hits : null;
    const sideOf = (one: Combatant) => (one.side === combatant.side ? " (allié)" : "");
    const aimedAt = plan.held ? active.find((one) => one.id === targets[0]) : undefined;
    const most = Math.min(plan.upTo, among.length);
    return (
      <fieldset key={combatant.id}>
        <legend>Capacité {ofName(combatant.name)}{trainer}{other ? " (jouée par le meneur)" : ""}</legend>
        {plan.rests ? (
          <p className="combat-note">{combatant.name} doit se reposer ce tour.</p>
        ) : plan.held ? (
          <p className="combat-note">Capacité imposée ce tour : {used?.name}{aimedAt ? ` sur ${aimedAt.name}` : ""}.</p>
        ) : (
          <>
            {plan.again && <p className="combat-note">Encore : {combatant.name} doit réutiliser {used?.name}.</p>}
            {move === STRUGGLE && <p className="combat-note">{combatant.name} ne peut utiliser aucune de ses capacités : il utilise Lutte.</p>}
            {other && chosen.move === null && !plan.again && move !== STRUGGLE && <p className="combat-note">Proposition du site : {used?.name ?? "aucune"}</p>}
            <div className="combat-move-buttons">
              {combatant.moves.map((item, index) => {
                const refusal = refusalOf(current, combatant, index);
                return (
                  <button
                    key={index} type="button" className="secondary" aria-pressed={move === index} disabled={Boolean(refusal)}
                    title={refusal ? `${refusal} empêche ${combatant.name} de l'utiliser ce tour.` : tipOf(item)}
                    onClick={() => setChoice(combatant, { move: index })}
                  >
                    {item.name} <small>{moveLine(item)}</small>
                    {refusal && <small className="combat-move-refused">Bloquée par {refusal}</small>}
                  </button>
                );
              })}
              {move === STRUGGLE && (
                <button type="button" className="secondary" aria-pressed title={tipOf(STRUGGLE_MOVE)}>
                  {STRUGGLE_MOVE.name} <small>{moveLine(STRUGGLE_MOVE)}</small>
                </button>
              )}
            </div>
            {/* What the move does, under the eyes of who chooses it: a pointer shows nothing on a phone. */}
            {used?.description && <p className="combat-note combat-move-text"><strong>{used.name}</strong> : {used.description}</p>}
            {used?.effect && <p className="combat-note combat-move-text">À appliquer par le meneur : {used.effect}</p>}
            {most === 1 && among.length > 1 && (
              <label>Cible
                <select aria-label={`Cible ${ofName(combatant.name)}`} value={targets[0]} onChange={(event) => setChoice(combatant, { targets: [event.target.value], move })}>
                  {among.map((one) => <option key={one.id} value={one.id}>{one.name}{sideOf(one)}</option>)}
                </select>
              </label>
            )}
            {most > 1 && (
              <div className="combat-targets" role="group" aria-label={`Cibles ${ofName(combatant.name)}`}>
                <span>Cibles ({most} au plus{used?.split ? ", la puissance est partagée entre elles" : ""})</span>
                {among.map((one) => {
                  const aimed = targets.includes(one.id);
                  return (
                    <label className="combat-check" key={one.id}>
                      <input
                        type="checkbox" checked={aimed}
                        // One target at least; no more than the move may hit.
                        disabled={aimed ? targets.length === 1 : targets.length >= most}
                        onChange={() => setChoice(combatant, { targets: aimed ? targets.filter((id) => id !== one.id) : [...targets, one.id], move })}
                      />
                      {one.name}{sideOf(one)}
                    </label>
                  );
                })}
              </div>
            )}
            {range && (
              <label>Nombre de coups (vide : tiré de {range.min} à {range.max})
                <input type="number" min={1} max={10} value={chosen.hits} onChange={(event) => setChoice(combatant, { hits: event.target.value })} />
              </label>
            )}
          </>
        )}
        {combatant.volatile.Confusion !== undefined && (
          <label>Pari {other ? "du meneur" : "du joueur"} (confusion)
            <select value={chosen.bet} onChange={(event) => setChoice(combatant, { bet: event.target.value as Parity })}>
              <option value="impair">Impair</option>
              <option value="pair">Pair</option>
            </select>
          </label>
        )}
        {/* The object of the bag under the choice of the move of the trainer (demand of 28/12/2026): once for its side. */}
        {!other && combatant.id === firstAlly?.id && itemBox}
        {swapRow(combatant)}
        {transformRow(combatant)}
        {fleeRow(combatant)}
      </fieldset>
    );
  }

  const autoBox = auto && (
    <label className="combat-check combat-auto" title="Le site joue à la place du meneur ; décochée, le meneur reprend la main dès ce tour.">
      <input
        type="checkbox" checked={auto.on}
        onChange={(event) => {
          auto.onChange(event.target.checked);
          // The site sends at once the Pokémon the other side was to choose.
          if (!event.target.checked) return;
          try {
            const next = withAutoEntries(current, true);
            if (next !== current) onChange(next);
          } catch (caught) {
            setError(caught instanceof Error ? caught.message : "Action impossible.");
          }
        }}
      />
      Auto : le site joue {otherPlayer}
    </label>
  );

  // The Pokémon the trainers still have to send in before the next turn (an official fight, demand of 28/12/2026).
  const choosing = SIDES.flatMap((side) => {
    const among = entryChoices(current, side);
    return among.length > 0 ? [{ side, among }] : [];
  });
  const fielded = active.filter((combatant) => combatant.side === "joueurs");
  const firstAlly = fielded[0];
  /** Out of sight: a Pokémon of a side that keeps its reserve secret, as long as it never entered the fight. */
  const unseen = (combatant: Combatant) => Boolean(secret?.includes(combatant.side) && combatant.waiting && !combatant.entered && !combatant.fled && !combatant.captured);
  /**
   * The ways to send a Pokémon of the reserve into the fight from its card (demand of 28/12/2026): into a free place of
   * the field, or while the turn is prepared in the place of a Pokémon of its side, without the cost of a turn.
   */
  const sendsOf = (combatant: Combatant): CardSend[] => {
    if (current.outcome || waiting || busy || !combatant.waiting || bySite(combatant)) return [];
    if (choosing.some(({ among }) => among.some((one) => one.id === combatant.id))) {
      return [{
        key: "enter", label: "➡️ Envoyer en combat", name: `Envoyer ${combatant.name} en combat`,
        title: `${combatant.name} entre en combat.`, run: () => attempt((state) => sendIn(state, combatant.id)),
      }];
    }
    if (choosing.length > 0 || !mayEnter(current, combatant)) return [];
    return active.filter((one) => one.side === combatant.side && one.owner === combatant.owner && !swapRefusal(current, one.id)).map((one) => ({
      key: one.id, label: `🔄 Remplacer ${one.name}`, name: `Envoyer ${combatant.name} à la place ${ofName(one.name)}`,
      title: `Sans coût de tour : ${one.name} revient en réserve, ${combatant.name} entre et joue ce tour.`,
      run: () => attempt((state) => swapIn(state, one.id, combatant.id)),
    }));
  };
  // The challenger gives up the duel, a Pokémon on the field or not.
  const giveUpText = opponent === undefined ? "Le challenger abandonne le duel" : "Les joueurs abandonnent le combat";
  const giveUp = () => attempt((state) => abandon(state, "joueurs", `${giveUpText}.`));
  const allFlee = () => attempt((state) => playTurn(state, fielded.map((combatant) => ({ kind: "flee", actor: combatant.id, whole: true }))));

  /**
   * The game master lets a character leave: at once when it has nobody on the field, against a trainer, or when nobody
   * stays; else with the turn, before any move, and the others fight on.
   */
  function letLeave(seat: PlayerSeat) {
    const own = current.combatants.filter((combatant) => combatant.side === "joueurs" && seat.tools.belongs(combatant));
    if (duel || !own.some(isActive)) {
      const text = championDuel ? giveUpText : duel ? `${seat.name} abandonne le combat` : `${seat.name} prend la fuite`;
      if (attempt((state) => abandon(state, "joueurs", `${text}.`, { owner: own[0]?.owner, flees: !duel }))) players?.onTaken([seat.character]);
      return;
    }
    const accepted = { ...leaving, [seat.character]: step };
    const everybody = fielded.every((combatant) => accepted[seatOf(combatant)?.character ?? ""] === step);
    if (!everybody) setLeaving(accepted);
    else if (allFlee()) players?.onTaken(seats.map((one) => one.character));
  }

  /** What is said of a character whose player chooses on their own screen; null: nothing to say of it now. */
  function lineOf(seat: PlayerSeat): SeatLine | null {
    const { character, name, choice } = seat;
    const line = (state: SeatLine["state"], text: string, actions: SeatLine["actions"] = []): SeatLine => ({ character, name, state, text, actions });
    if (leaves(seat)) return line("ready", "🏳️ quitte le combat quand le tour se joue", [{ label: "Annuler", run: () => setLeaving((all) => without(all, character)) }]);
    const standing = stands(seat);
    if (choice?.leave && standing) {
      return line("asks", textOf(choice), [
        { label: "Accepter", run: () => letLeave(seat) },
        { label: "Refuser", title: "Son joueur choisit autre chose pour ce tour", run: () => players?.onTaken([character], true) },
      ]);
    }
    const sends = choosing.some(({ side, among }) => side === "joueurs" && among.some(seat.tools.belongs));
    const on = fielded.filter(seat.tools.belongs);
    if (choosing.length > 0 ? !sends : on.length === 0 && !standing) return null;
    // It threw its Ball in this turn: it is played.
    if (on.length > 0 && on.every(threw)) return null;
    const instead = { label: "Jouer à sa place", title: "Ce que vous choisissez ici compte à la place du choix du joueur, pour ce tour", run: () => setTaken((all) => ({ ...all, [character]: step })) };
    if (takenOver(seat)) {
      if (!seat.awaited && !standing) return null;
      return line("ready", `🎲 vous jouez à la place du joueur${standing ? ` (son choix : ${textOf(choice!)})` : ""}`, [
        { label: standing ? "Suivre son choix" : "Attendre son choix", run: () => setTaken((all) => without(all, character)) },
      ]);
    }
    if (holdsBall(seat)) return line("ready", "🎯 Ball prête : elle tient lieu de tour", [instead]);
    if (standing) return line("ready", `📱 ${textOf(choice!)}`, [instead]);
    if (!seat.awaited) return null;
    return line("waits", sends ? "⏳ choisit le Pokémon à envoyer…" : choice ? "⏳ son choix ne tient plus : à refaire sur son écran…" : "⏳ choisit sur son écran…");
  }
  const lines = seats.flatMap((seat) => lineOf(seat) ?? []);
  const seatList = <PlayerSeats lines={lines} />;
  const asking = lines.filter((line) => line.state === "asks").map((line) => line.name);
  const awaited = lines.filter((line) => line.state === "waits").map((line) => line.name);
  // The Balls that may leave before the turn is played; one made ready for a Pokémon that just came out of another waits for the next turn.
  const aims = (balls?.on ?? []).flatMap((aim) => {
    const target = opponents.find((combatant) => combatant.id === aim.id);
    return target && !out.includes(target) ? [{ ...aim, target }] : [];
  });
  const toThrow = aims.filter((aim) => aim.ready.length > 0);
  const holding = seats.filter((seat) => toThrow.some((aim) => aim.ready.includes(seat.character)) && fielded.some((combatant) => seat.tools.belongs(combatant) && throws(combatant)))
    .map((seat) => seat.name);
  /** What keeps the turn from being played; then what is to be known before it is. */
  const blocked = asking.length > 0 ? `🏳️ Répondez d'abord à la demande ${ofNames(asking)}.`
    : holding.length > 0 ? `🎯 ${holding.length > 1 ? "Balls prêtes" : "Ball prête"} (${listed(holding)}) : à lancer d'abord, ou jouez à ${holding.length > 1 ? "leur" : "sa"} place.` : "";
  const unanswered = awaited.length > 0 ? `⏳ Sans attendre ${listed(awaited)} : ce qui est affiché ici sera joué.` : "";

  /** The Balls the players made ready, for each wild Pokémon they are for. */
  const ballBox = !duel && balls && aims.length > 0 && (
    <fieldset className="combat-capture">
      <legend>Capture</legend>
      {toThrow.length === 0 && <p className="combat-note">Aucune Ball prête : les joueurs les préparent depuis la rencontre, sur leur écran.</p>}
      {(toThrow.length > 0 ? toThrow : aims.slice(0, 1)).map(({ target, ready }) => {
        const several = ready.length > 1 ? "s" : "";
        const who = opponents.length > 1 && ready.length > 0;
        return (
          <div className="combat-capture-row" key={target.id}>
            {ready.length > 0 && (
              <p className="combat-note">
                {who ? `${target.name} : ` : ""}{ready.length} Ball{several} prête{several}{who ? ` (${listed(ready.map((id) => trainers?.[id] ?? "?"))})` : ""}, tirée{several} des sacs.
              </p>
            )}
            <button className="secondary" type="button" disabled={busy || ready.length === 0} onClick={() => void throwReady(target)}>
              Lancer {ready.length > 1 ? "les Balls prêtes" : "la Ball prête"}{who ? ` sur ${target.name}` : ""}
            </button>
          </div>
        );
      })}
    </fieldset>
  );

  const itemBox = items && (
    <div className="combat-capture combat-items" role="group" aria-label="Objet du sac">
      <span className="combat-items-title">Objet du sac</span>
      {usable.length === 0 || !itemOn ? (
        <p className="combat-note">Aucun objet du sac ne sert en combat.</p>
      ) : (
        <>
          <label>Objet
            <select value={chosenStock ? stockKey(chosenStock) : ""} onChange={(event) => setItemName(event.target.value)}>
              {usable.map((one) => (
                <option key={stockKey(one)} value={stockKey(one)}>
                  {one.quantity === null ? one.item : `${one.item} (${one.quantity})`}{one.owner !== undefined && trainers?.[one.owner] ? ` · ${trainers[one.owner]}` : ""}
                </option>
              ))}
            </select>
          </label>
          <label>Sur
            <select aria-label="Pokémon qui reçoit l'objet" value={itemOn.id} onChange={(event) => setItemTarget(event.target.value)}>
              {allies.map((combatant) => <option key={combatant.id} value={combatant.id}>{combatant.name}{combatant.hp <= 0 ? " (K.O.)" : ""}</option>)}
            </select>
          </label>
          <button className="secondary" type="button" disabled={busy || Boolean(itemRefusal)} title={itemRefusal ?? "L'objet ne prend pas le tour : le Pokémon joue encore sa capacité. Un objet par tour."} onClick={() => void useItem()}>
            Utiliser
          </button>
          {itemRefusal && <small className="combat-note">{itemRefusal}</small>}
        </>
      )}
    </div>
  );

  return (
    <>
      <p className="combat-intro">
        Tour {current.turn + (current.outcome ? 0 : 1)} · Météo : {weatherLabel(current)} · {current.night ? "Nuit" : "Jour"} · {seasonLabel(current.season)} ·
        Graine des dés : <code>{current.seed}</code>
      </p>
      {field.length > 0 && (
        <ul className="combat-tags combat-field-tags" aria-label="Terrain">
          {field.map((label) => <li key={label} className="combat-tag">{label}</li>)}
        </ul>
      )}

      <section className="combat-field">
        {(["joueurs", "adversaires"] as const).map((side) => {
          const laid = sideLabels(current, side);
          return (
            <div className={`combat-side combat-side-${side}`} key={side}>
              {laid.length > 0 ? (
                <ul className="combat-tags combat-side-tags" aria-label={side === "joueurs" ? "Camp des joueurs" : "Camp adverse"}>
                  {laid.map((label) => <li key={label} className="combat-tag">{label}</li>)}
                </ul>
              ) : anyLaid && <div className="combat-tags combat-side-tags" aria-hidden="true" />}
              {current.combatants.filter((combatant) => combatant.side === side && !unseen(combatant)).map((combatant) => (
                <FighterCard
                  key={combatant.id} battle={current} combatant={combatant}
                  pokemon={(combatant.form && combatant.mega ? lookup(combatant.form) ?? workbookEntry(combatant.form) : undefined) ?? entries[combatant.id]}
                  onChange={(change) => attempt((state) => withCombatant(state, combatant.id, change))}
                  trainer={combatant.owner !== undefined ? trainers?.[combatant.owner] : undefined}
                  sends={sendsOf(combatant)}
                />
              ))}
              {(() => {
                const kept = current.combatants.filter((combatant) => combatant.side === side && unseen(combatant)).length;
                return kept > 0 && (
                  <p className="combat-note combat-hidden-reserve">
                    🫥 {kept > 1 ? `${kept} autres Pokémon en réserve : montrés` : "1 autre Pokémon en réserve : montré"} à {kept > 1 ? "leur" : "son"} entrée en combat.
                  </p>
                );
              })()}
            </div>
          );
        }).flatMap((element, index) => (index === 1 ? [<span key="versus" className="combat-versus" aria-hidden="true">⚔️</span>, element] : [element]))}
      </section>

      {current.outcome ? (
        <>
          <p className="combat-outcome" role="status">{current.log.at(-1)?.text}</p>
          {reward}
        </>
      ) : waiting && choosing.length === 0 ? (
        <section className="panel combat-actions combat-after-ball" aria-label="Après la Ball ratée">
          <p className="combat-after-ball-title">{waiting.name} est sorti de la Ball : le meneur choisit s'il attaque ou s'enfuit.</p>
          {out.filter((one) => said[one.id] === "attack").map((one) => (
            <p className="combat-note" key={one.id}>
              {one.name} attaque quand le tour se joue.{" "}
              <button type="button" className="secondary combat-flee" aria-label={`Changer ce que fait ${one.name}`} onClick={() => noteWild(({ said: now }) => ({ said: without(now, one.id) }))}>Changer</button>
            </p>
          ))}
          {seatList}
          {/* The trainers who threw no Ball play in the same turn, and the other wild Pokémon too. */}
          {fielded.filter((combatant) => !threw(combatant)).map(actorPanel)}
          {opponents.map(actorPanel)}
          {toThrow.length > 0 && ballBox}
          <div className="combat-buttons">
            <button className="primary" type="button" disabled={busy || blocked !== ""} onClick={() => tell(waiting, "attack")}>Il attaque</button>
            {/* A click: this Pokémon flees, the next one enters; a long click: its whole team flees (demand of 27/12/2026). */}
            <HoldButton
              title={opponents.length > 1 ? "Clic : il s'enfuit, les autres continuent ; clic maintenu : tous les Pokémon sauvages s'enfuient" : "Clic : il s'enfuit, le suivant entre ; clic maintenu : toute l'équipe sauvage s'enfuit"}
              disabled={busy || (blocked !== "" && opponents.length > 1)}
              onClick={() => tell(waiting, "flee")}
              onHold={() => tell(waiting, "flee", true)}
            >
              Il s'enfuit
            </HoldButton>
            {(blocked || unanswered) && <p className="combat-note combat-turn-note">{blocked || unanswered}</p>}
          </div>
        </section>
      ) : choosing.length > 0 ? (
        <section className="panel combat-actions combat-entries" aria-label="Pokémon qui entrent en combat">
          {seatList}
          {choosing.map(({ side, among }) => {
            const roster = rosterOf(current, side);
            const field = roster.field ?? 1;
            const on = current.combatants.filter((combatant) => combatant.side === side && isActive(combatant)).length;
            const who = side === "joueurs" ? (championDuel ? "Le challenger" : "Les joueurs") : opponent ?? (duel ? "Le champion" : "Le meneur");
            return (
              <fieldset key={side} className="combat-entry-choice">
                <legend>{who} {who === "Les joueurs" ? "choisissent" : "choisit"} {field - on > 1 ? `les ${field - on} Pokémon qui entrent` : "le Pokémon qui entre"} en combat</legend>
                {/* « Auto » over the choice of the other side: the site then sends its first Pokémon in reserve. */}
                {side === "adversaires" && autoBox}
                {!(secret?.includes(side)) && <p className="combat-note">Un clic dans le cadre d'un Pokémon l'envoie aussi en combat.</p>}
                {roster.most !== undefined && (
                  <p className="combat-note">Pokémon engagés : {enteredCount(current, side)} / {roster.most}. Une fois ce nombre atteint, les autres ne peuvent plus entrer.</p>
                )}
                <div className="combat-entry-buttons">
                  {among.map((combatant) => (
                    <button key={combatant.id} type="button" className="secondary" onClick={() => attempt((state) => sendIn(state, combatant.id))}>
                      {combatant.name} <small>{combatant.owner !== undefined && trainers?.[combatant.owner] ? `${trainers[combatant.owner]} · ` : ""}Nv {combatant.level} · PV {combatant.hp} / {combatant.stats.hp}{combatant.status ? ` · ${combatant.status.name}` : ""}{combatant.entered ? " · déjà entré" : ""}</small>
                    </button>
                  ))}
                </div>
              </fieldset>
            );
          })}
          {duel && (
            <div className="combat-buttons">
              <button className="secondary" type="button" title={giveUpText} onClick={giveUp}>Abandonner</button>
            </div>
          )}
        </section>
      ) : (
        <section className="panel combat-actions" aria-label="Actions du tour">
          {seatList}
          {/* The players first, then « Auto » over the choice of the moves of the other side (demand of 28/12/2026). */}
          {fielded.map(actorPanel)}
          {opponents.length > 0 && autoBox}
          {opponents.map(actorPanel)}
          <div className="combat-buttons">
            <button className="primary" type="button" disabled={busy || blocked !== ""} onClick={() => void play()}>Jouer le tour</button>
            {duel ? (
              <button className="secondary" type="button" title={giveUpText} onClick={giveUp}>
                Abandonner
              </button>
            ) : (
              <>
                <button className="secondary" type="button" title={fielded.length > 1 ? "Le meneur accepte la fuite de tous les joueurs" : "Le meneur accepte la fuite du joueur"} onClick={allFlee}>Fuir</button>
                {/* A click: the wild Pokémon flees, the next one enters; a long click: the whole wild team (demand of 27/12/2026). */}
                <HoldButton
                  title={opponents.length > 1 ? "Clic : tous ceux du terrain fuient, les suivants entrent ; clic maintenu : toute l'équipe sauvage fuit" : "Clic : le Pokémon sauvage fuit, le suivant entre ; clic maintenu : toute l'équipe sauvage fuit"}
                  onClick={() => attempt((state) => playTurn(state, opponents.map((combatant) => ({ kind: "flee", actor: combatant.id }))))}
                  onHold={() => attempt((state) => playTurn(state, opponents.map((combatant) => ({ kind: "flee", actor: combatant.id, whole: true }))))}
                >
                  {opponents.length > 1 ? "Les sauvages fuient" : "Le sauvage fuit"}
                </HoldButton>
              </>
            )}
            {(blocked || unanswered) && <p className="combat-note combat-turn-note">{blocked || unanswered}</p>}
          </div>
          {/* No Pokémon of the players on the field (all wait for a choice): the object goes under the buttons. */}
          {!firstAlly && itemBox}
          {ballBox}
          {!duel && !balls && aimedBall && (
            <fieldset className="combat-capture">
              <legend>Capture</legend>
              {opponents.length > 1 && (
                <label>Pokémon visé
                  <select value={aimedBall.id} onChange={(event) => setBallTarget(event.target.value)}>
                    {opponents.map((combatant) => <option key={combatant.id} value={combatant.id}>{combatant.name}</option>)}
                  </select>
                </label>
              )}
              <label>Ball
                <select value={ball} onChange={(event) => setBall(event.target.value as Ball)}>
                  {BALLS.map((name) => <option key={name} value={name}>{name}</option>)}
                </select>
              </label>
              <label title="Titre, Baie Nanab (+15)…">Bonus
                <input type="number" value={captureBonus} placeholder="0" onChange={(event) => setCaptureBonus(event.target.value)} />
              </label>
              {/* Capsticked with the upgrades of a Centre Ranger (questionnaire 138): not before R2, the flying ones from R6. */}
              <label title="Non : le Pokémon n'a pas été capstické ; sinon, le Centre Ranger de la dernière amélioration du Capstick">Capstick
                <select value={capstickLevel} onChange={(event) => setCapstickLevel(Number(event.target.value))}>
                  {CAPSTICK_CENTERS.map((center, level) => {
                    const refused = level > 0 && aimedBall ? capstickRefusal(level, { types: aimedBall.types }) : null;
                    return (
                      <option key={level} value={level} disabled={refused !== null} title={refused ?? undefined}>
                        {level === 0 ? "Non" : `${center} (+${CAPSTICK_BONUSES[level]})`}
                      </option>
                    );
                  })}
                </select>
              </label>
              <button className="secondary" type="button" onClick={() => throwAt(aimedBall)}>Lancer la Ball</button>
            </fieldset>
          )}
        </section>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {notes.length > 0 && (
        <ul className="combat-notes" role="status" aria-label="Choix qui n'ont pas pu être joués">
          {notes.map((note) => <li key={note}>{note}</li>)}
        </ul>
      )}

      <section className="panel combat-log" aria-label="Journal du combat">
        <h2>Journal du combat</h2>
        {turns.length === 0 ? <p className="empty">Le combat commence.</p> : (
          <ol>
            {[...turns].reverse().map(({ turn, events }) => (
              <li key={turn}>
                <strong>Tour {turn}</strong>
                <ul>
                  {events.map((event, index) => (
                    <li key={index} className={`combat-event combat-event-${event.kind}`}>
                      {event.text}
                      {event.rolls.length > 0 && (
                        <small> 🎲 {event.rolls.map((roll) => `${roll.label} : ${roll.value} (d${roll.sides})`).join(", ")}</small>
                      )}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  );
}
