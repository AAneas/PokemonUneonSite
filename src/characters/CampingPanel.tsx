import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { Required } from "../components/Required";
import type { GameAdapter } from "../data/gameAdapter";
import { itemInfo, sortedBag, useItems } from "../data/itemsData";
import { pokemonName } from "../domain/character";
import {
  BONUS_SPICE, CAMPER_TITLE, campHealShare, COOK_TITLE, COOKING_SECONDS, cookingDone, cookingScore, cookingStep, effectsText, FAN_TYPE, foodCureText,
  foodHealText, GREEN_ZONE, inGreenZone, isFood, potAct, potHelpers, regularStirring, SPICE_EFFECTS, spiceBonus, spiceEffects, spiceText, startCooking,
  stirringSpeed, STIR_RANGE, STIR_TURN, turnBetween,
  type Cooking, type PotAction, type PotHelper, type PotSide, type SpiceEffect,
} from "../domain/rules/camping";
import { ofName } from "../domain/words";
import type { Character, CookingArrows, CookingLetters, OwnedPokemon, TableCharacter } from "../types";
import { setCookingKeys, useUserData } from "../userData";
import { moveData, starterOf, usePokemonEntries } from "./pokemonInfo";
import "./camping.css";

/*
 * The game of camping and cooking that the Tente starts, out of a fight (slice 9, S36, questionnaire 123; demands of
 * 28 and 29/12/2026), in a window over the page: one food of the bag, chosen at the left of the pot (a button by food), the
 * Épices bonus put in the six boxes of the pot (one effect each; a box to tick too beside the pot), then « Cuisiner »: the
 * foods leave, the pot comes to the middle and, after a countdown, the game starts: its heat stays in the green zone while the spoon turns regularly. A
 * Pokémon of the team (or of the players who help) heats with a move Feu, Vol or Électrique, another cools with a move
 * Eau or Glace; without one that heats the player fans the fire, without one that cools the fire dies down alone.
 *
 * The keys: E or ↑ heats, D or ↓ cools (one pair for each hand; the same places on an AZERTY and a QWERTY keyboard), the
 * space bar stirs; the player may take Q and D, or ← and →, instead (kept with their settings). A left click heats, a
 * right click cools; the pointer in circles on the pot stirs. The player proposes the meal to a game master, who validates it (migration 0015); a game master validates at once. A click out of the window before
 * the game starts gives it up: there is no button « Annuler ».
 */

type FullCharacter = Extract<TableCharacter, { full: true }>;

const STEP_SECONDS = 0.1;
/** Once the meal is ready, the clicks and the keys still on their way are ignored for a moment: nothing sent, nothing closed. */
const SETTLE_MS = 800;
/** How long the help of a Pokémon flies from its emoji to the pot. */
const BURST_MS = 700;
/** What the countdown counts, a second each, between « Cuisiner » and the start of the game. */
const COUNTDOWN = 3;
/** The pot before the game starts. */
const READY = startCooking();

/** The keys of the pot, by their place on the keyboard (`event.code`): the one that heats, the one that cools. */
const LETTER_KEYS: Readonly<Record<CookingLetters, readonly [string, string]>> = { ED: ["KeyE", "KeyD"], QD: ["KeyA", "KeyD"] };
const ARROW_KEYS: Readonly<Record<CookingArrows, readonly [string, string]>> = { vertical: ["ArrowUp", "ArrowDown"], horizontal: ["ArrowLeft", "ArrowRight"] };
const ARROW_LABELS: Readonly<Record<CookingArrows, readonly [string, string]>> = { vertical: ["↑", "↓"], horizontal: ["←", "→"] };
const STIR_KEY = "Space";

/** What the help of a move looks like, by its type. */
const TYPE_GLYPHS: Readonly<Record<string, string>> = { Feu: "🔥", Vol: "💨", Électrique: "⚡", Eau: "💧", Glace: "❄️" };

/** The six boxes of the pot, from top to bottom: three on its left, three on its right, their labels beside. */
const BOXES: ReadonlyArray<{ side: "left" | "right"; effects: readonly SpiceEffect[] }> = [
  { side: "left", effects: ["XP", "Attaque", "Défense"] },
  { side: "right", effects: ["Vitesse", "Attaque Spé.", "Défense Spé."] },
];

/** The graduations of the thermometer: one every ten degrees. */
const TICKS = Array.from({ length: 11 }, (_, index) => index * 10);

type LayoutMap = { get(code: string): string | undefined };

/**
 * What the keyboard writes on the letters of the pot: « Q » at the left of « S » on an AZERTY keyboard, where a QWERTY
 * one has « A » (« E » and « D » are the same). The browser tells it when it can; else the key, the first time pressed.
 */
function useKeyLabels() {
  const [labels, setLabels] = useState<Record<string, string>>({ KeyA: "Q", KeyE: "E", KeyD: "D" });
  const learn = useCallback((code: string, written: string) => {
    if (!/^Key[AED]$/.test(code) || written.length !== 1) return;
    setLabels((now) => (now[code] === written.toUpperCase() ? now : { ...now, [code]: written.toUpperCase() }));
  }, []);
  useEffect(() => {
    const keyboard = (navigator as Navigator & { keyboard?: { getLayoutMap?: () => Promise<LayoutMap> } }).keyboard;
    keyboard?.getLayoutMap?.().then((map) => { for (const code of ["KeyA", "KeyE", "KeyD"]) learn(code, map.get(code) ?? ""); }).catch(() => undefined);
  }, [learn]);
  return { labels, learn };
}

/** A meal already gave its Pokémon HP back at this table, this game day (migration 0026): another one gives none. */
const ateToday = (character: Character, tableId: string | null) => tableId !== null && character.mealIn?.includes(tableId) === true;

/** The meal waiting for a game master, and the spice of the Pokémon until the next camping, shown on the bag. */
export function CampStatus({ character, tableId, master, busy, onAnswer }: {
  character: Character;
  /** The table of the camping. */
  tableId: string | null;
  /** The viewer leads a table where the character plays: they validate or refuse. */
  master: boolean;
  busy: boolean;
  onAnswer: (accept: boolean) => void;
}) {
  const request = character.campRequest ?? null;
  const spice = character.spice ?? null;
  if (!request && !spice) return null;
  const effects = spiceEffects(request);
  return (
    <div className="camp-status">
      {request && (
        <p>
          ⛺ Repas de camping proposé : {request.food}, {effects.length > 0 ? `épice ${effectsText(effects)}` : "sans épice"}, score {request.score} / 100
          {ateToday(character, tableId) ? ", sans PV (déjà un repas aujourd'hui)" : ""}.
          {master
            ? (
              <span className="camp-status-actions">
                <button type="button" className="primary" disabled={busy} onClick={() => onAnswer(true)}>Valider le repas</button>
                <button type="button" className="secondary" disabled={busy} onClick={() => onAnswer(false)}>Refuser</button>
              </span>
            )
            : " Le meneur le valide ou le refuse."}
        </p>
      )}
      {spice && <p>🌶️ Épice : {spiceText(spice)} pour tous ses Pokémon, jusqu'au prochain camping.</p>}
    </div>
  );
}

export function CampingPanel({ adapter, character, tableId, master, team, onChanged, onClose }: {
  adapter: GameAdapter;
  character: Character;
  /** The table of the camping: one where the character plays. */
  tableId: string | null;
  /** The viewer leads that table: the meal is validated at once. */
  master: boolean;
  team: OwnedPokemon[];
  onChanged: (character: Character) => void;
  onClose: () => void;
}) {
  const items = useItems();
  const { labels: written, learn } = useKeyLabels();
  const { cookingLetters, cookingArrows } = useUserData();
  const [heatLetter, coolLetter] = LETTER_KEYS[cookingLetters];
  const [heatArrow, coolArrow] = ARROW_KEYS[cookingArrows];
  const [heatSign, coolSign] = ARROW_LABELS[cookingArrows];
  const bag = character.items ?? [];
  // What a meal is made of; the Épice bonus is not a food: it goes in the boxes of the pot.
  const foods = sortedBag(bag.filter((line) => line.quantity > 0 && isFood(line.item)), items);
  const spices = bag.find((line) => line.item === BONUS_SPICE)?.quantity ?? 0;
  const name = character.sheet.name || "Ce personnage";
  const [food, setFood] = useState<string | null>(null);
  const [effects, setEffects] = useState<SpiceEffect[]>([]);
  const [others, setOthers] = useState<FullCharacter[]>([]);
  const [helping, setHelping] = useState<string[]>([]);
  /** The Pokémon picked on each side of the pot; null: the highest level. */
  const [picked, setPicked] = useState<Record<PotSide, string | null>>({ heat: null, cool: null });
  const [cooking, setCooking] = useState<Cooking | null>(null);
  /** The seconds left before the game starts, once « Cuisiner » is pressed; null: no countdown. */
  const [countdown, setCountdown] = useState<number | null>(null);
  const [angle, setAngle] = useState(0);
  const [bursts, setBursts] = useState<Array<{ id: number; side: PotSide; type: string }>>([]);
  const [settled, setSettled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState("");
  /** The number drawn for each Pokémon, which settles the ties of level once for the whole camping. */
  const [ties] = useState(() => new Map<string, number>());
  const turns = useRef<Array<{ at: number; turn: number }>>([]);
  const last = useRef<{ x: number; y: number } | null>(null);
  const pot = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const lastBurst = useRef(0);
  const timers = useRef(new Set<number>());

  // The other characters of the table, who may help at the pot with the Pokémon of their team.
  useEffect(() => {
    if (!tableId) return undefined;
    let live = true;
    adapter.listTableCharacters(tableId)
      .then((list) => { if (live) setOthers(list.filter((one): one is FullCharacter => one.full && one.id !== character.id && !one.npc)); })
      .catch(() => undefined);
    return () => { live = false; };
  }, [adapter, tableId, character.id]);

  // The keys act in the window from its opening on.
  useEffect(() => { dialog.current?.focus(); }, []);
  useEffect(() => {
    const pending = timers.current;
    return () => { pending.forEach((timer) => window.clearTimeout(timer)); };
  }, []);

  // The Pokémon at the pot: those of the team and of the players who help, but the ones K.O.
  const candidates = useMemo(() => {
    const friends = others.filter((one) => helping.includes(one.id)).flatMap((one) => one.pokemon.filter((each) => each.slot !== null && !each.sealed));
    return [...team, ...friends].filter((each) => each.hp !== 0);
  }, [others, helping, team]);
  const entries = usePokemonEntries(candidates.map((one) => one.formId));
  const { heaters, coolers } = useMemo(() => {
    const tie = (id: string) => {
      let drawn = ties.get(id);
      if (drawn === undefined) {
        drawn = Math.random();
        ties.set(id, drawn);
      }
      return drawn;
    };
    const list = candidates.map((one) => ({ id: one.id, level: one.level, moveTypes: one.moves.map((move) => moveData(move)?.type ?? "") }));
    return { heaters: potHelpers(list, "heat", tie), coolers: potHelpers(list, "cool", tie) };
  }, [candidates, ties]);
  const heater = heaters.find((one) => one.id === picked.heat) ?? heaters[0] ?? null;
  const cooler = coolers.find((one) => one.id === picked.cool) ?? coolers[0] ?? null;

  const counting = countdown !== null;
  const launched = cooking !== null || counting;
  const running = cooking !== null && !cookingDone(cooking);
  const finished = cooking !== null && !running;
  useEffect(() => {
    if (countdown === null) return undefined;
    const timer = window.setTimeout(() => {
      setCountdown(countdown > 1 ? countdown - 1 : null);
      if (countdown <= 1) setCooking(startCooking());
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [countdown]);
  // The game runs ten times a second until its time is over.
  useEffect(() => {
    if (!running) return undefined;
    const timer = window.setInterval(() => {
      setCooking((current) => current && cookingStep(current, STEP_SECONDS, stirringSpeed(turns.current, Date.now())));
    }, STEP_SECONDS * 1000);
    return () => window.clearInterval(timer);
  }, [running]);
  useEffect(() => {
    if (!finished) return undefined;
    const timer = window.setTimeout(() => setSettled(true), SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [finished]);

  const stir = (turn: number) => {
    if (!running) return;
    const now = Date.now();
    turns.current = [...turns.current.filter((one) => one.at > now - 1000), { at: now, turn }];
    setAngle((value) => value + turn * 360);
  };
  /** The help flies from the emoji of that side to the pot. */
  const burst = (side: PotSide, type: string) => {
    lastBurst.current += 1;
    const id = lastBurst.current;
    setBursts((list) => [...list, { id, side, type }]);
    const timer = window.setTimeout(() => {
      timers.current.delete(timer);
      setBursts((list) => list.filter((one) => one.id !== id));
    }, BURST_MS);
    timers.current.add(timer);
  };
  /** The Pokémon of that side helps; without one that heats the player fans the fire, without one that cools nothing cools. */
  const act = (side: PotSide) => {
    if (!running) return;
    const helper = side === "heat" ? heater : cooler;
    if (side === "cool" && !helper) return;
    const action: PotAction = side === "cool" ? "refroidir" : helper ? "chauffer" : "attiser";
    setCooking((current) => current && potAct(current, action, helper?.level ?? 0));
    burst(side, helper?.type ?? FAN_TYPE);
  };
  /** The next Pokémon of that side, in a list that loops. */
  const next = (side: PotSide) => {
    const list = side === "heat" ? heaters : coolers;
    const current = side === "heat" ? heater : cooler;
    if (!current || list.length < 2) return;
    const following = list[(list.findIndex((one) => one.id === current.id) + 1) % list.length];
    setPicked((now) => ({ ...now, [side]: following.id }));
  };
  /** An Épice bonus goes in the box of an effect, or back to the bag. */
  const toggle = (effect: SpiceEffect) => {
    setEffects((list) => (list.includes(effect) ? list.filter((one) => one !== effect) : list.length < spices ? [...list, effect] : list));
  };
  const launch = () => {
    if (!food) return;
    turns.current = [];
    last.current = null;
    setSettled(false);
    setCountdown(COUNTDOWN);
    dialog.current?.focus();
  };

  // Before the game starts a click out of the window gives it up; while it runs nothing closes it; then, once the last
  // clicks have landed, or once the meal is sent.
  const mayClose = !busy && (!launched || sent !== "" || (finished && settled));
  const close = () => { if (mayClose) onClose(); };

  // The keys: the last render answers them.
  const live = useRef({ running, counting, heat: [heatLetter, heatArrow], cool: [coolLetter, coolArrow], act, stir, close });
  useEffect(() => { live.current = { running, counting, heat: [heatLetter, heatArrow], cool: [coolLetter, coolArrow], act, stir, close }; });
  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      const now = live.current;
      if (event.key === "Escape") {
        now.close();
        return;
      }
      if (!(now.running || now.counting) || event.ctrlKey || event.altKey || event.metaKey) return;
      const side: PotSide | null = now.heat.includes(event.code) ? "heat" : now.cool.includes(event.code) ? "cool" : null;
      if (side === null && event.code !== STIR_KEY) return;
      // Neither the page scrolls, nor the button that has the focus is pressed; a key held down counts once. Nothing
      // happens in the pot during the countdown.
      event.preventDefault();
      if (event.repeat || !now.running) return;
      if (side === null) {
        now.stir(STIR_TURN);
        return;
      }
      learn(event.code, event.key);
      now.act(side);
    };
    const up = (event: KeyboardEvent) => { if ((live.current.running || live.current.counting) && event.code === STIR_KEY) event.preventDefault(); };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [learn]);

  const centre = () => {
    const box = pot.current?.getBoundingClientRect();
    return box ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : { x: 0, y: 0 };
  };
  /** A finger or a pen stirs while it is down; a mouse, as it moves over the pot (its buttons heat and cool). */
  const held = (event: ReactPointerEvent<HTMLDivElement>) => event.pointerType === "touch" || event.pointerType === "pen";
  const pointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!running || !held(event)) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    last.current = { x: event.clientX, y: event.clientY };
  };
  const pointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!running) return;
    const point = { x: event.clientX, y: event.clientY };
    if (last.current) stir(turnBetween(centre(), last.current, point));
    if (last.current || !held(event)) last.current = point;
  };
  const pointerEnd = () => { last.current = null; };
  /** A left click on the game heats, a right click cools; not those on its buttons. */
  const within = (event: ReactMouseEvent<HTMLDivElement>, selector: string) => event.target instanceof Element && event.target.closest(selector) !== null;
  const gameClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (!within(event, "button")) act("heat");
  };
  const gameMenu = (event: ReactMouseEvent<HTMLDivElement>) => {
    // The menu of the browser never opens on the pot, nor anywhere on the game while it runs and just after.
    if (running || (finished && !settled) || within(event, ".camping-play")) event.preventDefault();
    if (!within(event, "button")) act("cool");
  };

  const shown = cooking ?? READY;
  const score = cooking ? cookingScore(cooking) : 0;
  const chosen = SPICE_EFFECTS.filter((one) => effects.includes(one));
  const left = spices - chosen.length;
  const foodEmoji = food ? itemInfo(items, food)?.emoji || "🍽️" : "";
  const again = ateToday(character, tableId);
  const foodHeals = food && !again ? foodHealText(food, character.title === COOK_TITLE) : null;
  const foodCures = food ? foodCureText(food) : null;
  const seconds = Math.ceil(COOKING_SECONDS - shown.elapsed - 1e-9);
  const spent = (100 * shown.elapsed) / COOKING_SECONDS;

  const send = async () => {
    if (!tableId || busy || !cooking || !food || !settled) return;
    setBusy(true);
    setError("");
    try {
      let changed = await adapter.proposeCamp(tableId, character.id, { food, effects: chosen, score });
      if (master) changed = await adapter.answerCamp(tableId, character.id, true);
      onChanged(changed);
      setSent(!master ? "Repas proposé au meneur : il le valide ou le refuse."
        : chosen.length > 0 ? `Repas validé : épice ${spiceText({ effects: chosen, bonus: spiceBonus(score) })} pour les Pokémon ${ofName(name)}.`
        : again ? "Repas validé, sans PV ni épice." : `Repas validé : les Pokémon ${ofName(name)} regagnent des PV, sans épice.`);
    } catch (caught) {
      // The adapter tells when the base still waits for the migration 0015.
      setError(caught instanceof Error ? caught.message : "Camping impossible.");
    } finally {
      setBusy(false);
    }
  };

  const byId = new Map(candidates.map((one) => [one.id, one]));
  /** The Pokémon that helps on a side of the pot, at its bottom; the fan of the player when none heats. */
  const spot = (side: PotSide, helper: PotHelper | null, several: boolean) => {
    if (!helper) {
      if (side === "cool") return null;
      return (
        <span className="camping-helper is-heat">
          <span className="camping-helper-emoji" role="img" aria-label="Éventail : sans Pokémon pour chauffer, vous attisez le feu"
            title="Sans Pokémon qui connaît une capacité Feu, Vol ou Électrique, vous attisez le feu : il chauffe moins.">🪭</span>
        </span>
      );
    }
    const owned = byId.get(helper.id);
    const entry = owned ? entries.get(owned.formId) : undefined;
    const species = entry?.nameFr ?? (owned ? starterOf(owned.formId)?.name : undefined) ?? "Pokémon";
    const label = `${pokemonName(owned?.nickname ?? "", species)}, niveau ${helper.level}, ${side === "heat" ? "chauffe" : "refroidit"} la marmite (${helper.type})`;
    const emoji = entry?.emoji || "🐾";
    return (
      <span className={`camping-helper is-${side}`}>
        {several
          ? (
            // Its name is written for the screen readers: the button keeps its emoji whatever the labels of the buttons.
            <button type="button" className="camping-helper-emoji" title={`${label}. Cliquer : le Pokémon suivant.`} onClick={() => next(side)}>
              <span aria-hidden="true">{emoji}</span>
              <span className="visually-hidden">{label} : passer au Pokémon suivant</span>
            </button>
          )
          : <span className="camping-helper-emoji" role="img" aria-label={label} title={label}>{emoji}</span>}
        <small aria-hidden="true">niv. {helper.level}</small>
      </span>
    );
  };

  /**
   * The effects of a side of the pot, a box to tick each, as the boxes of the pot (demand of 29/12/2026): those that may
   * be chosen, then those of the spices put in.
   */
  const labels = ({ side, effects: column }: (typeof BOXES)[number]) => (
    <ul className={`camping-labels is-${side}`}>
      {column.map((effect, row) => (
        <li key={effect} className={`is-${side} is-row-${row}${effects.includes(effect) ? " is-chosen" : ""}${effects.includes(effect) || (!launched && left > 0) ? "" : " is-off"}`}>
          <label>
            <input type="checkbox" checked={effects.includes(effect)} disabled={launched} onChange={() => toggle(effect)} />
            <span>{effect}</span>
          </label>
        </li>
      ))}
    </ul>
  );

  /** The foods of the bag, at the left of the pot until the game starts. */
  const choice = !launched && (
    <div className="camping-foods">
      <span className="camping-foods-label">Aliment <Required /></span>
      <div className="camping-foods-list" role="group" aria-label="Aliment">
        {foods.map((line) => (
          <button key={line.item} type="button" className="camping-food" aria-label={line.item} aria-pressed={food === line.item}
            title={`${line.item} ×${line.quantity.toLocaleString("fr-FR")}`} onClick={() => setFood(line.item)}>
            {itemInfo(items, line.item)?.emoji || "🍽️"}
          </button>
        ))}
      </div>
      <strong className="camping-food-name">{food ?? ""}</strong>
    </div>
  );

  const game = (
    <div className={`camping-game${running ? " is-running" : ""}`} onClick={gameClick} onContextMenu={gameMenu}>
      <div className="camping-timer">
        <span aria-hidden="true">⏱️</span>
        <div className="camping-timer-track" role="progressbar" aria-label="Temps du mini-jeu" aria-valuemin={0} aria-valuemax={COOKING_SECONDS}
          aria-valuenow={Math.floor(shown.elapsed + 1e-9)} aria-valuetext={finished ? "C'est prêt !" : `Encore ${seconds} s`}>
          <span className="camping-timer-fill" style={{ width: `${spent}%` }} />
          <span className="camping-timer-cursor" style={{ left: `${spent}%` }} />
        </div>
        <span className="camping-timer-left">{finished ? "C'est prêt !" : `${seconds} s`}</span>
      </div>
      <div className={`camping-table${launched ? " is-launched" : ""}`}>
      {choice}
      <div className="camping-play">
        {labels(BOXES[0])}
        <div className="camping-stage" style={{ "--stir": `${angle}deg`, "--fire": shown.heat / 100 } as CSSProperties}>
          <div className="camping-fire" aria-hidden="true"><span>🔥</span><span>🔥</span><span>🔥</span></div>
          <div
            ref={pot}
            className={`camping-pot${running ? " is-running" : ""}`}
            role="group"
            aria-label="Marmite : tournez en rond dessus avec la souris ou le doigt pour remuer"
            onPointerDown={pointerDown}
            onPointerMove={pointerMove}
            onPointerUp={pointerEnd}
            onPointerCancel={pointerEnd}
            onPointerLeave={pointerEnd}
          >
            {/* The soup fills the pot and turns with the spoon, the food and the spices in it. */}
            <div className="camping-soup" aria-hidden="true">
              <span className="camping-soup-food">{foodEmoji}</span>
              {launched && BOXES.flatMap(({ side, effects: column }) => column.map((effect, row) => effects.includes(effect) && (
                <span key={effect} className={`camping-soup-spice is-${side} is-row-${row}`}>🌶️</span>
              )))}
              <i className="camping-bubble" /><i className="camping-bubble" /><i className="camping-bubble" /><i className="camping-bubble" />
            </div>
            {/* The spoon keeps its tilt and goes round in the soup, as a ladle. */}
            <div className="camping-ladle-orbit" aria-hidden="true"><span className="camping-ladle" /></div>
            {!launched && (
              <div className="camping-boxes">
                {BOXES.flatMap(({ side, effects: column }) => column.map((effect, row) => (effects.includes(effect) || left > 0) && (
                  <button key={effect} type="button" className={`camping-box is-${side} is-row-${row}`} aria-pressed={effects.includes(effect)}
                    title={effects.includes(effect) ? `Reprendre l'épice ${effect}` : `Poser une ${BONUS_SPICE} : ${effect}`} onClick={() => toggle(effect)}>
                    {effects.includes(effect) && <span className="camping-box-spice" aria-hidden="true">🌶️</span>}
                    <span className="visually-hidden">Épice {effect}</span>
                  </button>
                )))}
              </div>
            )}
          </div>
          {counting && <span key={countdown} className="camping-countdown" role="status">{countdown}</span>}
          {spot("heat", heater, heaters.length > 1)}
          {spot("cool", cooler, coolers.length > 1)}
          {bursts.map((one) => (
            <span key={one.id} className={`camping-burst is-${one.side}`} aria-hidden="true">
              <i>{TYPE_GLYPHS[one.type] ?? "✨"}</i><i>{TYPE_GLYPHS[one.type] ?? "✨"}</i><i>{TYPE_GLYPHS[one.type] ?? "✨"}</i>
            </span>
          ))}
        </div>
        {labels(BOXES[1])}
        <div className={`camping-thermo${inGreenZone(shown.heat) ? " is-good" : ""}`}>
          <span className="camping-thermo-end" aria-hidden="true">🔥</span>
          <div className="camping-thermo-body">
            <div className="camping-thermo-tube" role="meter" aria-label="Chaleur de la marmite" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(shown.heat)}>
              <span className="camping-thermo-fill" style={{ height: `${shown.heat}%` }} />
              <span className="camping-thermo-zone" style={{ bottom: `${GREEN_ZONE[0]}%`, height: `${GREEN_ZONE[1] - GREEN_ZONE[0]}%` }} />
              <span className="camping-thermo-mark" style={{ bottom: `${shown.heat}%` }} />
            </div>
            <span className="camping-thermo-ticks" aria-hidden="true">
              {TICKS.map((tick) => <i key={tick} className={tick % 50 === 0 ? "is-long" : undefined} style={{ bottom: `${tick}%` }} />)}
            </span>
            <span className="camping-thermo-bulb" aria-hidden="true" />
          </div>
          <span className="camping-thermo-end" aria-hidden="true">❄️</span>
        </div>
      </div>
      </div>
      {!launched && (
        <div className="camping-actions">
          <button type="button" className="primary" disabled={food === null} title={food === null ? "Choisissez d'abord un aliment." : undefined} onClick={launch}>🍲 Cuisiner</button>
        </div>
      )}
      {/* The buttons of the pot, with the keys and the clicks that do the same. */}
      <div className="camping-controls">
        <div className="camping-control">
          <button type="button" className="secondary" disabled={!running} aria-keyshortcuts={`${written[heatLetter]} ${heatArrow}`} onClick={() => act("heat")}>
            {heater ? "🔥 Chauffer" : "🪭 Attiser"}
          </button>
          <small><kbd>{written[heatLetter]}</kbd> ou <kbd>{heatSign}</kbd> · clic gauche</small>
        </div>
        <div className="camping-control">
          <button type="button" className="secondary" disabled={!running} aria-keyshortcuts="Space" onClick={() => stir(STIR_TURN)}>🥄 Remuer</button>
          <small><kbd>Espace</kbd> · souris en rond sur la marmite</small>
        </div>
        <div className="camping-control">
          {cooler
            ? (
              <>
                <button type="button" className="secondary" disabled={!running} aria-keyshortcuts={`${written[coolLetter]} ${coolArrow}`} onClick={() => act("cool")}>❄️ Refroidir</button>
                <small><kbd>{written[coolLetter]}</kbd> ou <kbd>{coolSign}</kbd> · clic droit</small>
              </>
            )
            : <small className="camping-control-none">Sans Pokémon qui connaît une capacité Eau ou Glace, le feu retombe tout seul.</small>}
        </div>
      </div>
      {!launched && (
        <>
          <div className="camping-keys" role="group" aria-label="Touches pour chauffer et refroidir">
            <span>⌨️ Touches</span>
            <select aria-label="Lettres" value={cookingLetters} onChange={(event) => setCookingKeys({ cookingLetters: event.target.value as CookingLetters })}>
              {(["ED", "QD"] as const).map((one) => <option key={one} value={one}>{LETTER_KEYS[one].map((code) => written[code]).join(" / ")}</option>)}
            </select>
            <select aria-label="Flèches" value={cookingArrows} onChange={(event) => setCookingKeys({ cookingArrows: event.target.value as CookingArrows })}>
              {(["vertical", "horizontal"] as const).map((one) => <option key={one} value={one}>{ARROW_LABELS[one].join(" / ")}</option>)}
            </select>
          </div>
          <p className="hint camping-spices">
            {spices > 0
              ? `🌶️ ${BONUS_SPICE} : ${left} à poser. Cochez un effet, ou cliquez sa case dans la marmite, pour y mettre une épice ; recliquez pour la reprendre.`
              : `🌶️ Sans ${BONUS_SPICE} dans le sac, le repas rend seulement des PV.`}
          </p>
          {others.length > 0 && (
            <fieldset className="camping-friends">
              <legend>Aident à la marmite</legend>
              {others.map((one) => (
                <label key={one.id} className="camping-check">
                  <input type="checkbox" checked={helping.includes(one.id)}
                    onChange={(event) => setHelping((list) => (event.target.checked ? [...list, one.id] : list.filter((id) => id !== one.id)))} />
                  <span>{one.sheet.name || "Personnage"}</span>
                </label>
              ))}
            </fieldset>
          )}
        </>
      )}
      {cooking !== null && (
        <ul className="camping-state" aria-live="polite">
          <li className={inGreenZone(shown.heat) ? "is-good" : "is-bad"}>
            Feu : {inGreenZone(shown.heat) ? "bon" : shown.heat < GREEN_ZONE[0] ? "trop faible" : "trop fort"}
          </li>
          <li className={regularStirring(shown.stirring) ? "is-good" : "is-bad"}>
            Cuillère : {regularStirring(shown.stirring) ? "régulière" : shown.stirring < STIR_RANGE[0] ? "trop lente" : "trop rapide"}
          </li>
        </ul>
      )}
      {finished && (
        <>
          <ul className="camping-result" aria-label="Résultat du repas">
            <li>🏅 Score : <strong>{score} / 100</strong></li>
            {chosen.length > 0
              ? <li>🌶️ Épice : <strong>{spiceText({ effects: chosen, bonus: spiceBonus(score) })}</strong> pour tous ses Pokémon, jusqu'au prochain camping</li>
              : <li>🌶️ Épice : aucune{character.spice ? ` (celle du dernier camping, ${spiceText(character.spice)}, prend fin)` : ""}</li>}
            <li>❤️ PV rendus : {again ? <><strong>aucun</strong> (déjà un repas aujourd'hui)</> : <><strong>{campHealShare(score, character.title === CAMPER_TITLE)} %</strong> des PV max de chaque Pokémon</>}</li>
            {foodHeals && <li>{foodEmoji} {food} : <strong>{foodHeals} PV</strong> de plus pour chaque Pokémon</li>}
            {foodCures && <li>{foodEmoji} {food} : {foodCures}</li>}
          </ul>
          <div className="camping-actions">
            <button type="button" className="primary" disabled={busy || !settled} onClick={() => { void send(); }}>{master ? "Valider le repas" : "Proposer au meneur"}</button>
          </div>
        </>
      )}
    </div>
  );

  return createPortal(
    <div className="camping-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}>
      <div ref={dialog} className={`camping${!launched && sent === "" && foods.length > 0 ? " is-choosing" : ""}`} role="dialog" aria-modal="true" aria-label={`Camping ${ofName(name)}`} tabIndex={-1}>
        <h2 className="camping-title">⛺ Camping {ofName(name)}</h2>
        {!tableId ? <p className="hint">Ouvrez la fiche depuis une table où joue {name} pour camper.</p>
          : sent ? (
            <>
              <p className="camping-sent" role="status">{sent}</p>
              <div className="camping-actions"><button type="button" className="secondary" onClick={onClose}>Fermer</button></div>
            </>
          )
          : foods.length === 0 ? <p className="hint">Sans aliment (baie, champignon, miel, lait) dans le sac, pas de cuisine.</p>
          : (
            <>
              {!launched && character.campRequest && <p className="hint">Un repas attend déjà le meneur : le nouveau le remplacera.</p>}
              {!launched && again && <p className="hint">Un repas a déjà rendu des PV aujourd'hui : celui-ci n'en rendra pas.</p>}
              {game}
            </>
          )}
        {error && <p className="error" role="alert">{error}</p>}
      </div>
    </div>,
    document.body,
  );
}
