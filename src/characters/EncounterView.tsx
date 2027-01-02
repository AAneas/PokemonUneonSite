import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import captureIcon from "../assets/capture.png";
import { BallIcon } from "../components/BallIcon";
import { PokemonArtwork } from "../components/PokemonArtwork";
import { reducedMotion } from "../components/reducedMotion";
import { TypeIcon } from "../components/TypeIcon";
import { ENCOUNTER_ZONES, PLACE_LABELS } from "../data/encounterRules";
import type { GameAdapter } from "../data/gameAdapter";
import { itemLabel, useItems } from "../data/itemsData";
import { isMissingFunction } from "../data/rpc";
import { HP_TONES, SEX_EMOJIS, SEX_LABELS, hpText, keptNickname, pokemonName, restsAt } from "../domain/character";
import { encountersOf } from "../domain/combat/sharedBattle";
import { BARTER_PRICE, barterOffer, barterRefusal, traderOf } from "../domain/rules/barter";
import { CAPSTICK_BONUSES, NANAB_BONUS } from "../domain/rules/capture";
import { MAJOR_STATUSES, VOLATILE_STATUSES } from "../domain/rules/status";
import { ofName } from "../domain/words";
import { log } from "../logger";
import "../combat/playerBattle.css";
import type { EncounterGround } from "../map/wild";
import type { BallThrow, Encounter, EncounterAction, EncounterChanges, Expertise, FightLaunch, SharedBattle, TableCharacter, ThrowRequest } from "../types";
import { isBeaten, throwers, type Thrower } from "./encounterList";
import { HpControl } from "./SheetActions";
import { starterOf, starterVariant, startingMoves, usePokemonEntries } from "./pokemonInfo";
import { scannerOf, strengthBeside, teamOf, type ScanTeam } from "./scan";

/*
 * One encounter of a table, in its panel (EncounterPanel.tsx): the wild Pokémon, the Balls thrown, its trade, what its game master does with it,
 * the Ball of a player, and the fight.
 */

/** How long the Ball takes to shake once, in milliseconds (as the animation of styles.css). */
export const SHAKE_MS = 700;
/** How long the little stars of a success last, in milliseconds (as the animation of styles.css); then the nickname is asked. */
export const STARS_MS = 1000;
/** The Balls that serve against a wild Pokémon, as the base: the Snatch Ball does not. */
export const WILD_BALLS = ["Poké Ball", "Super Ball", "Hyper Ball", "Master Ball", "Rapide Ball", "Filet Ball", "Faiblo Ball", "Chrono Ball", "Soin Ball", "Safari Ball"];
const STATUSES = [...MAJOR_STATUSES, ...VOLATILE_STATUSES];
const DESTINATIONS: Record<NonNullable<BallThrow["destination"]>, string> = {
  team: "dans l'équipe",
  pc: "au PC",
  "closed-ball": "dans sa Ball fermée (équipe complète)",
};

export function failure(caught: unknown, fallback: string): string {
  if (isMissingFunction(caught)) return `${fallback.replace(/\.$/, "")} : la base n'est pas encore à jour (migration 0011).`;
  return caught instanceof Error ? caught.message : fallback;
}

const nameOf = (one: Thrower) => `${one.sheet.name || "Personnage sans nom"}${one.npc ? " (PNJ)" : ""}`;

/** The name of the species of an encounter: « Roucool ». */
export function useSpecies(encounters: readonly Encounter[]): (encounter: Encounter) => string {
  const entries = usePokemonEntries(encounters.map((one) => one.formId));
  return ({ formId }) => entries.get(formId)?.nameFr ?? starterOf(formId)?.name ?? `Pokémon ${formId}`;
}

export function EncounterView({ adapter, encounter, encounters, master, userId, characters, battles, grounds, writing, onChange, onAgain, onThrown, onReady, onFight }: {
  adapter: GameAdapter;
  encounter: Encounter;
  /** All those of the table: a fight may bring several together. */
  encounters: readonly Encounter[];
  /** The user leads the table. */
  master: boolean;
  userId: string;
  characters: TableCharacter[] | null;
  /** The fights of the table, as last read. */
  battles: readonly SharedBattle[];
  /** Where each Pokémon is on the map; null: not known, or the table has one encounter at a time (before the migration 0030). */
  grounds: ReadonlyMap<string, EncounterGround> | null;
  /** Sends a change: what was read meanwhile does not come back over it. */
  writing: <T>(action: () => Promise<T>) => Promise<T>;
  onChange: (encounter: Encounter) => void;
  /** The encounters are to be read again at once. */
  onAgain: () => void;
  onThrown: () => void;
  onReady?: () => void;
  /** Without a fight to start, the page of the fights opens as it is. */
  onFight?: (launch: Omit<FightLaunch, "tableId">) => void;
}) {
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  // The Ball shaking now, then its outcome told; each with « <encounter>:<number of the throw> ».
  const [shaking, setShaking] = useState<BallThrow | null>(null);
  const [told, setTold] = useState<{ key: string; ball: BallThrow; stars?: boolean } | null>(null);
  const shown = useRef<string | null>(null);

  // A new Ball thrown, by anyone: it shakes, then the outcome is told. One thrown before the page opened is told at once.
  // Only a new throw starts again: the encounter read every few seconds does not cut the shakes short.
  const last = encounter.lastThrow ?? null;
  const lastKey = last ? `${encounter.id}:${last.n}` : null;
  const lastRef = useRef(last);
  lastRef.current = last;
  const speciesName = useSpecies([encounter])(encounter);
  // Once the Ball of a character of the user has closed, they may give a nickname to the Pokémon caught.
  const nicknameRef = useRef<() => void>(() => undefined);
  nicknameRef.current = () => {
    const caughtId = encounter.capturedPokemonId;
    const ball = encounter.lastThrow;
    if (!caughtId || !ball || ball.outcome !== "captured" || !throwers(characters, userId, false).some((one) => one.id === ball.characterId)) return;
    // The name of the species alone, without its season, its sex or its moment, as at the creation (demand of 30/12/2026).
    const plain = pokemonName("", speciesName);
    const answer = window.prompt(`Quel surnom donner à ${plain} ? (laisser tel quel pour garder le nom de l'espèce)`, plain);
    const nickname = keptNickname(answer ?? "", speciesName);
    if (nickname) {
      adapter.updatePokemon(null, caughtId, { nickname }).then(onThrown, (problem: unknown) => setError(failure(problem, "Surnom impossible.")));
    }
  };
  useEffect(() => {
    const ball = lastRef.current;
    if (shown.current === null) {
      shown.current = lastKey ?? "";
      if (ball && lastKey) setTold({ key: lastKey, ball });
      return;
    }
    if (!ball || !lastKey || lastKey === shown.current) return;
    shown.current = lastKey;
    if (reducedMotion()) {
      setShaking(null);
      setTold({ key: lastKey, ball });
      nicknameRef.current();
      return;
    }
    setShaking(ball);
    let timer = window.setTimeout(() => {
      const caught = ball.outcome === "captured";
      setShaking(null);
      setTold({ key: lastKey, ball, stars: caught });
      // The question stops the page: the stars go first.
      if (caught) timer = window.setTimeout(() => nicknameRef.current(), STARS_MS);
    }, (ball.shakes + 1) * SHAKE_MS);
    return () => window.clearTimeout(timer);
  }, [lastKey]);

  const active = encounter.state === "active" ? encounter : null;
  /** The fight against it goes on. */
  const fought = battles.some((one) => !one.ended && encountersOf(one).includes(encounter.id));
  // What was told of a Ball thrown in an encounter before this one is not shown any more.
  const toldHere = told?.key.startsWith(`${encounter.id}:`) ? told.ball : null;
  const choices = throwers(characters, userId, master);
  const reference = scannerOf(characters, userId, master);
  // The Balls of the same turn thrown before the last one: told at once, above it.
  const turn = encounter.turnThrows ?? [];
  const earlier = turn.length > 1 && turn[turn.length - 1].n === encounter.lastThrow?.n ? turn.slice(0, -1) : [];

  async function run(action: () => Promise<void>, fallback: string) {
    setError("");
    setMessage("");
    setBusy(true);
    try {
      await writing(action);
    } catch (caught) {
      setError(failure(caught, fallback));
    } finally {
      setBusy(false);
    }
  }
  const change = (changes: EncounterChanges) => active && run(async () => onChange(await adapter.updateEncounter(active.id, changes)), "Changement impossible.");
  const cancel = (characterId: string) => active && run(async () => {
    onChange(await adapter.cancelThrow(active.id, characterId));
    onReady?.();
  }, "Retrait impossible.");
  const act = (action: EncounterAction) => run(async () => {
    onChange(await adapter.encounterAction(encounter.id, action));
    if (action === "request_reroll") setMessage("Une autre rencontre est demandée au meneur.");
  }, "Action impossible.");

  return (
    <>
      <WildPokemon encounter={encounter} master={master} shaking={shaking !== null} team={teamOf(reference)} expertise={reference?.expertise ?? "debutant"} />
      {(shaking || toldHere) && earlier.map((ball) => <ThrowShown key={ball.n} ball={ball} shaking={false} />)}
      {shaking ? <ThrowShown ball={shaking} shaking /> : toldHere && <ThrowShown ball={toldHere} shaking={false} stars={told?.stars} />}
      {/* Not while the Ball shakes: the outcome would be known before it closes or opens. */}
      {!active && !shaking && !(encounter.state === "captured" && toldHere) && <EncounterOutcome encounter={encounter} />}
      {!active && !shaking && encounter.loot?.item && (
        <p className="encounter-outcome">🎁 {speciesName} laisse <strong>{encounter.loot.item}</strong> à {encounter.loot.characterName || "un personnage"}.</p>
      )}
      {master && !shaking && awaitsLoot(encounter) && choices.length > 0 && (
        <LootForm
          encounter={encounter} characters={choices} name={speciesName} busy={busy}
          onGive={(characterId) => run(async () => {
            onChange(await adapter.giveDrop(encounter.id, characterId));
            log("action", `🎁 Objet laissé par ${speciesName}`);
            onThrown();
          }, "Objet impossible à donner.")}
        />
      )}
      {active && traderOf(active.formId) && (master || choices.length > 0) && (
        <BarterForm
          encounter={active}
          throwers={choices}
          busy={busy}
          master={master}
          name={speciesName}
          onBarter={(characterId, item) => run(async () => {
            onChange(await adapter.barter(active.id, characterId, item));
            log("action", `🔁 Troc : une Baie Nanab contre ${item}`);
            onThrown();
          }, "Troc impossible.")}
          onRefuse={() => act("flee")}
        />
      )}
      {message && <p role="status">{message}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {active && master && (
        <MasterControls
          encounter={active}
          busy={busy}
          shaking={shaking !== null}
          fought={fought}
          twice={!fought && active.place === "herbes" && encounters.some((one) => one.id !== active.id && one.state === "active" && one.place === "herbes" && one.zone === active.zone && one.formId === active.formId)}
          onChange={change}
          onAction={act}
          onCancel={cancel}
          onResolve={(order) => run(async () => {
            const result = await adapter.resolveThrows(active.id, order);
            log("action", `🎯 ${result.throws.length} Ball${result.throws.length > 1 ? "s" : ""} lancée${result.throws.length > 1 ? "s" : ""}${result.pokemon ? " : capturé !" : ""}`);
            onChange(result.encounter);
            onThrown();
          }, "Lancer impossible.")}
        />
      )}
      {active && !master && (active.throwRequests?.length ?? 0) > 0 && (
        <ThrowQueue requests={active.throwRequests ?? []} mine={(id) => choices.some((one) => one.id === id)} busy={busy} onCancel={cancel} />
      )}
      {active && (
        <ThrowForm
          encounter={active}
          throwers={choices}
          busy={busy}
          master={master}
          onThrow={(throwerId, ball, moves) => run(async () => {
            const result = await adapter.throwBall(active.id, throwerId, ball, moves);
            log("action", `🎯 ${ball} prête`);
            setMessage(result.message);
            onChange(result.encounter);
            onReady?.();
            // A character has one Ball ready at a time: the one it had for another Pokémon is back in its bag.
            if (encounters.length > 1) onAgain();
          }, "Lancer impossible.")}
          onFeed={active.fed === false && !fought && !traderOf(active.formId) ? (characterId) => run(async () => {
            await adapter.feedPokemon(active.tableId, characterId, active.id);
            log("action", `🍌 ${BARTER_PRICE} donnée à ${speciesName}`);
            onAgain();
            onThrown();
          }, `${BARTER_PRICE} impossible à donner.`) : undefined}
          onRequestReroll={fought ? undefined : () => act("request_reroll")}
          onScan={() => act("scan")}
        />
      )}
      {active && fought && (
        <p className="encounter-actions">
          <span className="hint">⚔️ Ce Pokémon est en combat.</span>
          {master && onFight && <button type="button" className="secondary" onClick={() => onFight({ characters: [], encounters: [encounter.id] })}>⚔️ Mener le combat</button>}
        </p>
      )}
      {active && !fought && master && onFight && (
        <FightForm
          encounter={active} encounters={encounters} characters={choices} battles={battles} grounds={grounds} disabled={busy || shaking !== null || isBeaten(active)}
          onFight={(fighters, foes) => onFight({ characters: fighters, encounters: foes })}
        />
      )}
      {active && !fought && !master && (
        <p className="hint">⚔️ Pour l'affronter : le meneur lance le combat, qui s'affiche alors sur cette page ; vous y choisissez vos actions.</p>
      )}
    </>
  );
}

/**
 * The wild Pokémon: its artwork, name, level, types, HP as a share (in numbers too for a game master) and status; once
 * scanned, how strong it is beside the team (questionnaire 138).
 */
function WildPokemon({ encounter, master, shaking, team, expertise }: {
  encounter: Encounter;
  master: boolean;
  shaking: boolean;
  team?: ScanTeam;
  /** Of the character of the player: how the HP are told. */
  expertise: Expertise;
}) {
  const entries = usePokemonEntries([encounter.formId, ...(team?.pokemon.map((pokemon) => pokemon.formId) ?? [])]);
  const entry = entries.get(encounter.formId);
  const strength = encounter.typesKnown === false ? null : strengthBeside(entries, encounter, team);
  const species = entry?.nameFr ?? starterOf(encounter.formId)?.name ?? `Pokémon ${encounter.formId}`;
  // A base before the migration 0019 sends the share to everyone: the word is then made here.
  const hpPercent = encounter.hpPercent ?? 100;
  const hpWord = encounter.hpWord ?? (!master && expertise === "debutant" ? hpText(hpPercent, 100, "debutant", false) : null);
  const hpShown = encounter.maxHp != null ? ` (${encounter.hp ?? encounter.maxHp} / ${encounter.maxHp})` : "";
  return (
    <div className="encounter-pokemon">
      <div className="encounter-art">
        {entry ? <PokemonArtwork pokemon={entry} variant={starterVariant(entry, encounter.sex, encounter.shiny)} /> : <span className="pokemon-art-placeholder" aria-hidden="true">?</span>}
      </div>
      <div className="encounter-facts">
        <h3>
          {entry?.emoji ? `${entry.emoji} ` : ""}{species} sauvage
          {encounter.sex && <span title={SEX_LABELS[encounter.sex]}> {SEX_EMOJIS[encounter.sex]}</span>}
          {encounter.shiny && <span title="Chromatique"> ✨</span>}
        </h3>
        <p className="team-card-line">
          <span>Niv. {encounter.level}</span>
          {encounter.typesKnown === false ? <TypeIcon type="Inconnu" /> : encounter.types.map((type) => <TypeIcon key={type} type={type} />)}
          <span>{ENCOUNTER_ZONES.find((zone) => zone.id === encounter.zone)?.name ?? encounter.zone} · {PLACE_LABELS[encounter.place]}{encounter.period ? ` · ${encounter.period}` : ""}</span>
        </p>
        {hpWord === null && <div className="encounter-hp" role="meter" aria-label="PV du Pokémon sauvage" aria-valuemin={0} aria-valuemax={100} aria-valuenow={hpPercent} aria-valuetext={`${hpPercent} %${hpShown}`}>
          <i style={{ width: `${hpPercent}%` }} data-low={hpPercent <= 20 || undefined} />
        </div>}
        <p className="team-card-line">
          {/* As in a fight (S14, answer of 29/12/2026): words for a beginner, then the bar alone, then the numbers. */}
          {hpWord === null ? (master || expertise === "expert") && <span>PV : {hpPercent} %{hpShown}</span>
            : <span>PV : <span className={`player-hp-word is-${HP_TONES[hpWord]}`}>{hpWord}</span></span>}
          <span>Statut : {encounter.status ?? "—"}</span>
          {encounter.turns > 0 && <span>Tours : {encounter.turns}</span>}
        </p>
        {encounter.metByName && <p className="hint">Rencontré par {encounter.metByName}{encounter.mandatory && " dès l'entrée dans les hautes herbes : fuir ramène ce personnage d'où il venait"}.</p>}
        {(encounter.fed || encounter.capstick) && (
          <p className="team-card-line">
            {encounter.fed && <span>🍌 A mangé une {BARTER_PRICE} : +{NANAB_BONUS} à la capture</span>}
            {encounter.capstick ? <span>🌀 Capstické : +{CAPSTICK_BONUSES[encounter.capstick] ?? 0} à la capture</span> : null}
          </p>
        )}
        {encounter.carries && encounter.state === "active" && <p className="hint">🎒 Il passait pour « {encounter.carries} » : battu ou capturé, il le laisse.</p>}
        {strength && <p className="encounter-strength" data-degree={strength.degree}>📱 {strength.text}.</p>}
        {encounter.restricted && <p className="hint">Ce Pokémon ne peut pas être capturé avant l'amélioration finale du Capstick.</p>}
        {/* Not while the Ball shakes: it would tell that the Ball failed. */}
        {encounter.awaiting && !shaking && <p className="hint">Après la Ball ratée, le meneur dit ce que fait le Pokémon.</p>}
      </div>
    </div>
  );
}

/**
 * The Ball thrown: it shakes, then closes (caught) or opens. As in the games, little stars spring from a Ball that has
 * just closed (`stars`), and its button stays grey (demand of 30/12/2026).
 */
function ThrowShown({ ball, shaking, stars = false }: { ball: BallThrow; shaking: boolean; stars?: boolean }) {
  const shakes = `${ball.shakes} secousse${ball.shakes > 1 ? "s" : ""}`;
  const text = shaking
    ? `${ball.characterName} lance une ${ball.ball}…`
    : ball.outcome === "captured"
      ? `🎉 Capturé avec la ${ball.ball} ${ofName(ball.characterName)} après ${shakes}${ball.destination ? `, ${DESTINATIONS[ball.destination]}` : ""} !`
      : `💢 Le Pokémon sort de la ${ball.ball} ${ofName(ball.characterName)} après ${shakes}.`;
  return (
    <div className={`encounter-throw${shaking ? " is-shaking" : ""}`} data-outcome={shaking ? undefined : ball.outcome}>
      <span className="encounter-ball-place" aria-hidden="true">
        <span className="encounter-ball" style={shaking ? { animationIterationCount: ball.shakes, animationDuration: `${SHAKE_MS}ms` } : undefined}>
          <BallIcon ball={ball.ball} caught={!shaking && ball.outcome === "captured"} />
        </span>
        {stars && <span className="encounter-stars">{["left", "middle", "right"].map((side) => <i key={side} data-side={side}>★</i>)}</span>}
      </span>
      <p role="status">{text}</p>
    </div>
  );
}

function EncounterOutcome({ encounter }: { encounter: Encounter }) {
  const entries = usePokemonEntries([encounter.formId]);
  const species = entries.get(encounter.formId)?.nameFr ?? starterOf(encounter.formId)?.name ?? "Le Pokémon";
  const text = encounter.state === "captured"
    ? `${species} a été capturé${encounter.capturedByName ? ` par ${encounter.capturedByName}` : ""}.`
    : encounter.state === "fled" ? `${species} s'est enfui.` : "La rencontre est terminée.";
  return <p className="encounter-outcome">{text}</p>;
}

/**
 * A wild Pokémon beaten or caught whose object nobody has yet: beaten out of a fight of the site, or its fight was left before
 * its end. A base before the migration 0021 knows nothing of it.
 */
const awaitsLoot = ({ state, hp, loot }: Encounter) => loot === null && (state === "captured" || (state === "ended" && hp === 0));

/** The game master says who gets the object: at first who met the Pokémon, else who caught it. */
function LootForm({ encounter, characters, name, busy, onGive }: {
  encounter: Encounter;
  characters: Thrower[];
  name: string;
  busy: boolean;
  onGive: (characterId: string) => void;
}) {
  const [chosen, setChosen] = useState("");
  const receiver = [chosen, encounter.metBy, encounter.capturedBy].map((id) => characters.find((one) => one.id === id)).find(Boolean)
    ?? characters.find((one) => one.active && !one.npc) ?? characters[0];
  return (
    <form className="encounter-start" aria-label="Objet laissé" onSubmit={(event) => { event.preventDefault(); onGive(receiver.id); }}>
      <span>🎁 {name} laisse un objet à</span>
      <select aria-label="Personnage qui le reçoit" value={receiver.id} onChange={(event) => setChosen(event.target.value)}>
        {characters.map((one) => <option key={one.id} value={one.id}>{nameOf(one)}</option>)}
      </select>
      <button type="submit" className="secondary" disabled={busy}>Donner</button>
    </form>
  );
}

/** The Balls made ready, seen by the players: their own may be taken back before the game master throws it. */
function ThrowQueue({ requests, mine, busy, onCancel }: {
  requests: ThrowRequest[];
  mine: (characterId: string) => boolean;
  busy: boolean;
  onCancel: (characterId: string) => void;
}) {
  return (
    <div className="encounter-queue" role="group" aria-label="Balls prêtes">
      <p className="hint">Balls prêtes : le meneur choisit l'ordre des lancers ; une Ball ne quitte le sac que si elle est lancée.</p>
      <ul>
        {requests.map((request) => (
          <li key={request.characterId}>
            <span>{request.characterName} : {request.ball}</span>
            {mine(request.characterId) && (
              <button type="button" className="secondary" disabled={busy} onClick={() => onCancel(request.characterId)}>Retirer ma Ball</button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The order the game master gives to the Balls ready: kept while they stay ready, the new ones at the end. */
function useThrowOrder(requests: readonly ThrowRequest[]) {
  const ids = requests.map((request) => request.characterId);
  const [order, setOrder] = useState<string[]>(ids);
  const key = ids.join(",");
  useEffect(() => {
    setOrder((current) => [...current.filter((id) => ids.includes(id)), ...ids.filter((id) => !current.includes(id))]);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` names the Balls ready.
  }, [key]);
  const shown = [...order.filter((id) => ids.includes(id)), ...ids.filter((id) => !order.includes(id))];
  const move = (id: string, by: -1 | 1) => setOrder(() => {
    const next = [...shown];
    const at = next.indexOf(id);
    const to = at + by;
    if (at < 0 || to < 0 || to >= next.length) return next;
    [next[at], next[to]] = [next[to], next[at]];
    return next;
  });
  return { order: shown, move };
}

/** A game master changes the wild Pokémon, says what follows, and throws the Balls ready in the order they choose. */
function MasterControls({ encounter, busy, shaking, fought, twice, onChange, onAction, onCancel, onResolve }: {
  encounter: Encounter;
  busy: boolean;
  /** A Ball shakes: what follows a failed one waits until it opens. */
  shaking: boolean;
  /** A fight goes on against it: no other one takes its place. */
  fought: boolean;
  /** Another character met the same Pokémon in the tall grass: the game master may draw another one. */
  twice: boolean;
  onChange: (changes: EncounterChanges) => void;
  onAction: (action: EncounterAction) => void;
  /** Takes back the Ball a character made ready. */
  onCancel: (characterId: string) => void;
  /** Throws the Balls ready, in this order (identifiers of characters). */
  onResolve: (order: string[]) => void;
}) {
  const requests = encounter.throwRequests ?? [];
  const { order, move } = useThrowOrder(requests);
  const [level, setLevel] = useState(String(encounter.level));
  const [bonus, setBonus] = useState(String(encounter.bonus ?? 0));
  useEffect(() => setLevel(String(encounter.level)), [encounter.level]);
  useEffect(() => setBonus(String(encounter.bonus ?? 0)), [encounter.bonus]);
  const levelValue = Math.trunc(Number(level));
  const bonusValue = Math.trunc(Number(bonus));
  const submitLevel = (event: FormEvent) => {
    event.preventDefault();
    if (Number.isFinite(levelValue) && levelValue >= 1 && levelValue <= 100) onChange({ level: levelValue });
  };
  const submitBonus = (event: FormEvent) => {
    event.preventDefault();
    if (Number.isFinite(bonusValue)) onChange({ bonus: bonusValue });
  };
  return (
    <div className="encounter-master" aria-label="Commandes du meneur" role="group">
      {encounter.rerollRequest && (
        <p className="encounter-request">
          <span>Un joueur demande une autre rencontre.</span>
          {!fought && <button type="button" className="secondary" disabled={busy} onClick={() => onAction("reroll")}>Accorder</button>}
          <button type="button" className="secondary" disabled={busy} onClick={() => onAction("refuse_reroll")}>Refuser</button>
        </p>
      )}
      {encounter.awaiting && !shaking && (
        <p className="encounter-request">
          <span>Après la Ball ratée, le Pokémon :</span>
          <button type="button" className="secondary" disabled={busy} onClick={() => onAction("stay")}>reste</button>
          <button type="button" className="secondary" disabled={busy} onClick={() => onAction("attack")}>attaque</button>
          <button type="button" className="secondary" disabled={busy} onClick={() => onAction("flee")}>s'enfuit</button>
        </p>
      )}
      {requests.length > 0 && (
        <div className="encounter-queue" role="group" aria-label="Ordre des lancers">
          <p><b>Balls prêtes</b>, dans l'ordre des lancers : tant que le Pokémon n'est pas capturé, la suivante part.</p>
          <ol>
            {order.map((id, index) => {
              const request = requests.find((one) => one.characterId === id)!;
              return (
                <li key={id}>
                  <span>{request.characterName} : {request.ball}</span>
                  <button type="button" className="icon-button" disabled={busy || index === 0} aria-label={`Lancer avant : ${request.characterName}`} onClick={() => move(id, -1)}>▲</button>
                  <button type="button" className="icon-button" disabled={busy || index === order.length - 1} aria-label={`Lancer après : ${request.characterName}`} onClick={() => move(id, 1)}>▼</button>
                  <button type="button" className="icon-button" disabled={busy} aria-label={`Retirer la Ball ${ofName(request.characterName)}`} onClick={() => onCancel(id)}>✕</button>
                </li>
              );
            })}
          </ol>
          <button type="button" className="primary" disabled={busy || shaking || encounter.awaiting} onClick={() => onResolve(order)}>
            🎯 Lancer dans cet ordre
          </button>
          {encounter.awaiting && !shaking && <span className="hint"> Dites d'abord ce que fait le Pokémon après la Ball ratée.</span>}
        </div>
      )}
      <div className="encounter-master-fields">
        <form onSubmit={submitLevel} className="encounter-field">
          <label>Niveau <input type="number" min={1} max={100} value={level} onChange={(event) => setLevel(event.target.value)} /></label>
          <button type="submit" className="secondary" disabled={busy || levelValue === encounter.level}>Fixer</button>
        </form>
        <HpControl hp={encounter.hp ?? null} max={encounter.maxHp ?? null} label="ce Pokémon sauvage" onSet={async (hp) => onChange({ hp })} />
        <label className="encounter-field">
          Statut
          <select value={encounter.status ?? ""} disabled={busy} onChange={(event) => onChange({ status: event.target.value || null })}>
            <option value="">aucun</option>
            {STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
          </select>
        </label>
        <p className="encounter-field">
          <span>Tours : {encounter.turns}</span>
          <button type="button" className="secondary" disabled={busy} onClick={() => onChange({ turns: encounter.turns + 1 })}>Tour suivant</button>
        </p>
        <form onSubmit={submitBonus} className="encounter-field" title={`Bonus de capture que le meneur ajoute (titre de dresseur…)${encounter.fed ? `, avec les +${NANAB_BONUS} de la ${BARTER_PRICE}` : ""}`}>
          <label>Bonus <input type="number" min={-100} max={100} value={bonus} onChange={(event) => setBonus(event.target.value)} /></label>
          <button type="submit" className="secondary" disabled={busy || bonusValue === (encounter.bonus ?? 0)}>Fixer</button>
        </form>
        <label className="checkbox">
          <input type="checkbox" checked={encounter.attacked} disabled={busy} onChange={(event) => onChange({ attacked: event.target.checked })} />
          Il a été attaqué (la Rapide Ball perd son bonus)
        </label>
        <label className="checkbox">
          <input type="checkbox" checked={encounter.wantsToJoin === true} disabled={busy} onChange={(event) => onChange({ wantsToJoin: event.target.checked })} />
          Il veut rejoindre l'équipe
        </label>
      </div>
      <p className="encounter-actions">
        <button type="button" className="secondary" disabled={busy} onClick={() => onAction("flee")}>💨 Il s'enfuit</button>
        {encounter.mandatory && (
          <button type="button" className="secondary" disabled={busy} title="Ce personnage fuit la rencontre obligatoire : il revient d'où il venait" onClick={() => onAction("escape")}>🏃 {encounter.metByName || "Le personnage"} s'enfuit</button>
        )}
        {!fought && <button type="button" className={twice ? "primary" : "secondary"} disabled={busy} onClick={() => onAction("reroll")}>🔄 Autre rencontre</button>}
        <button type="button" className="secondary" disabled={busy} title={encounter.fed === undefined ? undefined : "S'il n'est ni battu, ni capturé, ni enfui, il reste visible sur la carte jusqu'à ce que la table quitte la zone"} onClick={() => onAction("end")}>Terminer la rencontre</button>
      </p>
      {twice && <p className="hint">Ce Pokémon est déjà sorti pour un autre personnage : vous pouvez en tirer un autre.</p>}
    </div>
  );
}

/** A Ball of the bag of a character, thrown by its player (or a game master of the table). */
function ThrowForm({ encounter, throwers: choices, busy, master, onThrow, onFeed, onRequestReroll, onScan }: {
  encounter: Encounter;
  throwers: Thrower[];
  busy: boolean;
  master: boolean;
  onThrow: (characterId: string, ball: string, moves: string[]) => void;
  /** A Baie Nanab of the bag makes it easier to catch, once; none: it eats none now. */
  onFeed?: (characterId: string) => void;
  /** None: it is being fought, no other one takes its place. */
  onRequestReroll?: () => void;
  /** The player scans the wild Pokémon: « seen » for their character, and they see its types. */
  onScan: () => void;
}) {
  const items = useItems();
  // The choices stand while they are offered; otherwise who met it, else the first one (the character the user plays here, its first Ball).
  const [chosenThrower, setThrowerId] = useState("");
  /** Who camps throws nothing until a game master moves the clock (migration 0026); a game master throws for anyone. */
  const camps = (one: Parameters<typeof restsAt>[0]) => !master && restsAt(one, encounter.tableId);
  const thrower = choices.find((one) => one.id === chosenThrower) ?? choices.find((one) => one.id === encounter.metBy && !camps(one)) ?? choices.find((one) => !camps(one)) ?? choices[0] ?? null;
  const resting = thrower !== null && camps(thrower);
  const throwerId = thrower?.id ?? "";
  const balls = useMemo(
    () => (thrower?.items ?? []).filter((line) => WILD_BALLS.includes(line.item) && line.quantity > 0),
    [thrower],
  );
  const [chosenBall, setBall] = useState("");
  const ball = balls.some((line) => line.item === chosenBall) ? chosenBall : balls[0]?.item ?? "";
  const nanabs = thrower?.items?.find((line) => line.item === BARTER_PRICE)?.quantity ?? 0;
  if (choices.length === 0) return null;
  // Every character may make a Ball ready, in any turn: the game master throws them in the order they choose.
  const blocked = encounter.restricted || resting;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!thrower || !ball || blocked) return;
    onThrow(thrower.id, ball, startingMoves(encounter.formId, encounter.sex, encounter.level));
  };
  return (
    <form className="encounter-throw-form" aria-label="Lancer une Ball" onSubmit={submit}>
      {choices.length > 1 && (
        <select aria-label="Personnage qui lance" value={throwerId} onChange={(event) => setThrowerId(event.target.value)}>
          {choices.map((one) => <option key={one.id} value={one.id}>{nameOf(one)}</option>)}
        </select>
      )}
      {balls.length > 0 ? (
        <select aria-label="Ball" value={ball} onChange={(event) => setBall(event.target.value)}>
          {balls.map((line) => <option key={line.item} value={line.item}>{`${itemLabel(items, line.item)} (×${line.quantity})`}</option>)}
        </select>
      ) : (
        <span className="hint">Aucune Ball dans le sac {ofName(thrower?.sheet.name || "ce personnage")}.</span>
      )}
      <button type="submit" className="secondary" disabled={busy || !ball || blocked || !thrower}>
        <img src={captureIcon} alt="" className="dice-pokeball" /> Lancer
      </button>
      {onFeed && nanabs > 0 && !resting && (
        <button type="button" className="secondary" disabled={busy} title={`Il sera plus facile à capturer (+${NANAB_BONUS}), une seule fois`} onClick={() => onFeed(throwerId)}>🍌 Lui donner une {BARTER_PRICE} ({nanabs})</button>
      )}
      {resting && <span className="hint">⛺ {thrower.sheet.name || "Ce personnage"} campe jusqu'à ce que le meneur avance l'heure.</span>}
      {!master && onRequestReroll && !encounter.rerollRequest && (
        <button type="button" className="secondary" disabled={busy} onClick={onRequestReroll}>Demander une autre rencontre</button>
      )}
      {!master && encounter.rerollRequest && <span className="hint">Une autre rencontre est demandée au meneur.</span>}
      {!master && encounter.typesKnown === false && (
        <button type="button" className="secondary" disabled={busy} onClick={onScan} title="Ses types deviennent visibles de la table, et il est « vu » dans le Pokédex de votre personnage.">📱 Scanner</button>
      )}
    </form>
  );
}

/**
 * The trade of Sapereau and Excavarenne (slice 14, questionnaire 148): a Baie Nanab of the bag against an object of its
 * offer, as many times as the bag has Baies Nanab; the player stops when they want. Refused before any trade, or without
 * a Baie Nanab, the Pokémon flees without a fight: the game master says so. After a trade, it stays.
 */
function BarterForm({ encounter, throwers: choices, busy, master, name, onBarter, onRefuse }: {
  encounter: Encounter;
  throwers: Thrower[];
  busy: boolean;
  master: boolean;
  /** The name of its species. */
  name: string;
  onBarter: (characterId: string, item: string) => void;
  onRefuse: () => void;
}) {
  const items = useItems();
  const [chosenTrader, setTraderId] = useState("");
  const trader = choices.find((one) => one.id === chosenTrader) ?? choices[0] ?? null;
  const bartered = encounter.bartered ?? [];
  const offer = barterOffer(encounter.formId, bartered);
  const [chosenItem, setItem] = useState("");
  const item = offer.includes(chosenItem) ? chosenItem : offer[0] ?? "";
  const nanabs = trader?.items?.find((line) => line.item === BARTER_PRICE)?.quantity ?? 0;
  const refusal = !trader ? null : !master && restsAt(trader, encounter.tableId) ? "⛺ Ce personnage campe jusqu'à ce que le meneur avance l'heure."
    : barterRefusal(encounter.formId, bartered, item, nanabs);
  const traded = bartered.length > 0;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (trader && item && !refusal) onBarter(trader.id, item);
  };
  return (
    <form className="encounter-barter" aria-label="Troc" onSubmit={submit}>
      <p className="encounter-barter-title">🔁 {name} propose un objet contre une Baie Nanab.</p>
      {choices.length > 1 && (
        <select aria-label="Personnage qui échange" value={trader?.id ?? ""} onChange={(event) => setTraderId(event.target.value)}>
          {choices.map((one) => <option key={one.id} value={one.id}>{nameOf(one)}</option>)}
        </select>
      )}
      <select aria-label="Objet proposé" value={item} onChange={(event) => setItem(event.target.value)}>
        {offer.map((one) => <option key={one} value={one}>{itemLabel(items, one)}</option>)}
      </select>
      {trader && (
        <button type="submit" className="secondary" disabled={busy || Boolean(refusal)} title={refusal ?? undefined}>Échanger une Baie Nanab</button>
      )}
      {trader && <span className="hint">{refusal ?? `${trader.sheet.name || "Ce personnage"} a ${nanabs} Baie${nanabs > 1 ? "s" : ""} Nanab.`}</span>}
      {master && !traded && (
        <button type="button" className="secondary" disabled={busy} onClick={onRefuse} title="Refus du troc, ou pas de Baie Nanab : il s'enfuit sans combat.">Refus : il s'enfuit</button>
      )}
      {traded && (
        <p className="hint encounter-barter-after">
          Déjà échangé : {bartered.join(", ")}. {name} reste tant qu'un joueur est dans la zone : on peut encore échanger, l'affronter ou le capturer.
        </p>
      )}
    </form>
  );
}

/**
 * The game master starts the fight: the other wild Pokémon it brings together, then the characters who take part; one alone needs no choice. At
 * first, those of the same section (one stretch of tall grass, or all those in sight), with who met them and who came beside them.
 */
function FightForm({ encounter, encounters, characters, battles, grounds, disabled, onFight }: {
  encounter: Encounter;
  encounters: readonly Encounter[];
  characters: Thrower[];
  battles: readonly SharedBattle[];
  grounds: ReadonlyMap<string, EncounterGround> | null;
  disabled: boolean;
  onFight: (characters: string[], encounters: string[]) => void;
}) {
  const [facing, setFacing] = useState<Record<string, boolean>>({});
  const [taking, setTaking] = useState<Record<string, boolean>>({});
  const nameOfFoe = useSpecies(encounters);
  if (characters.length === 0) return null;
  const going = battles.filter((one) => !one.ended);
  const fights = (id: string) => going.some((one) => one.characters.includes(id));
  const active = encounters.filter((one) => one.state === "active");
  const section = grounds?.get(encounter.id)?.section;
  const others = active.filter((one) => one.id !== encounter.id && !isBeaten(one) && !going.some((battle) => encountersOf(battle).includes(one.id)));
  const faces = (one: Encounter) => facing[one.id] ?? (section !== undefined && grounds?.get(one.id)?.section === section);
  const foes = [encounter, ...others.filter(faces)];
  const elsewhere = (id: string) => active.some((one) => one.metBy === id && !foes.includes(one));
  // Nobody in particular met it, or the map does not say who is near: every character of the players.
  const open = foes.some((one) => !one.metBy || !grounds?.has(one.id));
  const near = new Set(foes.flatMap((one) => [...(one.metBy ? [one.metBy] : []), ...(grounds?.get(one.id)?.with ?? [])]));
  // A character is in one fight at a time.
  const takesPart = (one: Thrower) => !fights(one.id) && (characters.length === 1
    || (taking[one.id] ?? (near.has(one.id) || (open && !one.npc && !restsAt(one, encounter.tableId) && !elsewhere(one.id)))));
  const team = characters.filter(takesPart).map((one) => one.id);
  const stateOf = (one: Thrower) => (restsAt(one, encounter.tableId) ? " (⛺ au camp)" : fights(one.id) ? " (⚔️ en combat)" : elsewhere(one.id) ? " (🌿 autre rencontre)" : "");
  return (
    <form className="encounter-start" aria-label="Combat contre ce Pokémon" onSubmit={(event) => { event.preventDefault(); if (team.length > 0) onFight(team, foes.map((one) => one.id)); }}>
      {others.length > 0 && (
        <div className="encounter-foes" role="group" aria-label="Autres Pokémon du combat">
          <span>Avec lui :</span>
          {others.map((one) => (
            <label key={one.id} className="checkbox">
              <input type="checkbox" checked={faces(one)} onChange={(event) => setFacing((all) => ({ ...all, [one.id]: event.target.checked }))} />
              {nameOfFoe(one)}{one.metByName ? ` (${one.metByName})` : ""}
            </label>
          ))}
        </div>
      )}
      {characters.length > 1 && characters.map((one) => (
        <label key={one.id} className="checkbox">
          <input type="checkbox" checked={takesPart(one)} disabled={fights(one.id)} onChange={(event) => setTaking((all) => ({ ...all, [one.id]: event.target.checked }))} />
          {nameOf(one)}{stateOf(one)}
        </label>
      ))}
      <button type="submit" className="primary encounter-fight" disabled={disabled || team.length === 0}>⚔️ Lancer le combat{foes.length > 1 ? ` contre ${foes.length} Pokémon` : ""}</button>
    </form>
  );
}
