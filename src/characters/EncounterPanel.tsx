import { lazy, Suspense, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import captureIcon from "../assets/capture.png";
import { BallIcon } from "../components/BallIcon";
import { PokemonArtwork } from "../components/PokemonArtwork";
import { reducedMotion } from "../components/reducedMotion";
import { TypeIcon } from "../components/TypeIcon";
import { badgeTypes } from "../data/badges";
import { ENCOUNTER_ZONES, firstZone, PLACE_LABELS, zonesOfScenario } from "../data/encounterRules";
import type { GameAdapter } from "../data/gameAdapter";
import { itemLabel, useItems } from "../data/itemsData";
import { isMissingFunction } from "../data/rpc";
import { HP_TONES, SEX_LABELS, hpText, keptNickname, pokemonName, restsAt } from "../domain/character";
import { BARTER_PRICE, barterOffer, barterRefusal, traderOf } from "../domain/rules/barter";
import { MAJOR_STATUSES, VOLATILE_STATUSES } from "../domain/rules/status";
import { STRENGTH_LABELS, strengthDegree, strengthOf } from "../domain/rules/strength";
import { log } from "../logger";
import { FIGHT_POLL_MS, QUIET_POLL_MS, repeat, type Repeated } from "../polling";
import "../combat/playerBattle.css";
import type { BallThrow, ChosenEncounter, Encounter, EncounterAction, EncounterChanges, EncounterPlace, Expertise, OwnedPokemon, Scenario, TableCharacter, ThrowRequest } from "../types";
import { HpControl } from "./SheetActions";
import { starterOf, starterVariant, startingMoves, usePokemonEntries } from "./pokemonInfo";

const ChosenEncounterForm = lazy(() => import("./ChosenEncounterForm"));

/*
 * The simple capture (migration 0011, slice 1): a game master of the table starts an encounter, a wild Pokémon that
 * the base draws for the zone, the place and the hour of the table; the players throw the Balls of the bag of their character.
 * Each player who wants makes a Ball ready in the turn; it stays in the bag until the game master throws the Balls
 * ready, in the order they choose (migration 0012): one after the other until the Pokémon is caught. The base rolls the
 * d100, which nobody sees: the Ball shakes one to three times, then closes or opens. After a Ball that failed, the game
 * master says what the Pokémon does.
 */

/** How often the encounter of the table is read again while it goes on, in milliseconds. */
export const ENCOUNTER_POLL_MS = FIGHT_POLL_MS;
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
const SEX_EMOJIS = { m: "♂️", f: "♀️" } as const;

function failure(caught: unknown, fallback: string): string {
  if (isMissingFunction(caught)) return `${fallback.replace(/\.$/, "")} : la base n'est pas encore à jour (migration 0011).`;
  return caught instanceof Error ? caught.message : fallback;
}

/** The characters of the table whose Balls the user may throw: theirs, every one for a game master; the active first. */
function throwers(characters: TableCharacter[] | null, userId: string, master: boolean) {
  return (characters ?? [])
    .filter((character): character is Extract<TableCharacter, { full: true }> => character.full && !character.draft
      && (character.userId === userId || master))
    .sort((a, b) => Number(b.userId === userId) - Number(a.userId === userId) || Number(b.active) - Number(a.active));
}

export function EncounterPanel({ adapter, tableId, master, userId, characters, scenario = "campagne", zone, version = 0, onThrown, onReady, onFight }: {
  adapter: GameAdapter;
  tableId: string;
  /** The user leads the table. */
  master: boolean;
  userId: string;
  /** The scenario of the table: some zones are met in one only. */
  scenario?: Scenario;
  /** The zone the table is in (migration 0021): the first one offered for an encounter. */
  zone?: string;
  /** The characters of the table, as last read: the bags of those of the user give the Balls. */
  characters: TableCharacter[] | null;
  /** Grows with each new event of the journal: the encounter is read again at once. */
  version?: number;
  /** A Ball was thrown, or an object given: the bags and the teams are to be read again. */
  onThrown: () => void;
  /** A Ball was made ready, or taken back: it stands for the turn of its thrower in the fight. */
  onReady?: () => void;
  /** The game master starts the fight against it, with these characters. */
  onFight?: (characters: string[]) => void;
}) {
  // undefined until read; null: no encounter at this table.
  const [encounter, setEncounter] = useState<Encounter | null | undefined>(undefined);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [choosing, setChoosing] = useState(false);
  // The Ball shaking now, then its outcome told; each with « <encounter>:<number of the throw> ».
  const [shaking, setShaking] = useState<BallThrow | null>(null);
  const [told, setTold] = useState<{ key: string; ball: BallThrow; stars?: boolean } | null>(null);
  const shown = useRef<string | null>(null);
  const reader = useRef<Repeated | null>(null);
  const versionRead = useRef(version);
  // Counts the changes sent, at their start and at their end: an encounter read meanwhile may be older than theirs.
  const writes = useRef(0);

  useEffect(() => {
    if (missing) return;
    let current = true;
    let going = false;
    const repeated = repeat(async () => {
      const before = writes.current;
      try {
        const found = await adapter.getTableEncounter(tableId);
        going = found !== null;
        if (current && writes.current === before) setEncounter(found);
      } catch (caught) {
        if (current && isMissingFunction(caught)) setMissing(true);
      }
    }, () => (going ? ENCOUNTER_POLL_MS : QUIET_POLL_MS));
    reader.current = repeated;
    return () => {
      current = false;
      repeated.stop();
    };
  }, [adapter, tableId, missing]);
  useEffect(() => {
    if (versionRead.current === version) return;
    versionRead.current = version;
    reader.current?.again();
  }, [version]);

  // A new Ball thrown, by anyone: it shakes, then the outcome is told. One thrown before the page opened is told at once.
  // Only a new throw starts again: the encounter read every few seconds does not cut the shakes short.
  const last = encounter?.lastThrow ?? null;
  const lastKey = encounter && last ? `${encounter.id}:${last.n}` : null;
  const lastRef = useRef(last);
  lastRef.current = last;
  const readOnce = encounter !== undefined;
  // Once the Ball of a character of the user has closed, they may give a nickname to the Pokémon caught.
  const speciesEntries = usePokemonEntries(encounter ? [encounter.formId] : []);
  const nicknameRef = useRef<() => void>(() => undefined);
  nicknameRef.current = () => {
    const caughtId = encounter?.capturedPokemonId;
    const ball = encounter?.lastThrow;
    if (!encounter || !caughtId || !ball || ball.outcome !== "captured" || !throwers(characters, userId, false).some((one) => one.id === ball.characterId)) return;
    const species = speciesEntries.get(encounter.formId)?.nameFr ?? starterOf(encounter.formId)?.name ?? `Pokémon ${encounter.formId}`;
    // The name of the species alone, without its season, its sex or its moment, as at the creation (demand of 30/12/2026).
    const plain = pokemonName("", species);
    const answer = window.prompt(`Quel surnom donner à ${plain} ? (laisser tel quel pour garder le nom de l'espèce)`, plain);
    const nickname = keptNickname(answer ?? "", species);
    if (nickname) {
      adapter.updatePokemon(null, caughtId, { nickname }).then(onThrown, (problem: unknown) => setError(failure(problem, "Surnom impossible.")));
    }
  };
  useEffect(() => {
    if (!readOnce) return;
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
  }, [readOnce, lastKey]);

  if (missing) {
    return master ? <section className="panel encounter-panel" aria-label="Rencontre"><p className="hint">La capture attend la mise à jour de la base (migration 0011).</p></section> : null;
  }
  if (encounter === undefined) return null;
  const active = encounter?.state === "active" ? encounter : null;
  if (!active && !encounter && !master) return null;
  // What was told of a Ball thrown in an encounter before this one is not shown any more.
  const toldHere = told && encounter && told.key.startsWith(`${encounter.id}:`) ? told.ball : null;
  const choices = throwers(characters, userId, master);
  // The team beside which the scan tells how strong the wild Pokémon is: the character of the player, the active one of
  // the table for a game master.
  const reference = master
    ? (characters ?? []).find((character): character is Extract<TableCharacter, { full: true }> => character.full && character.active && !character.draft)
    : throwers(characters, userId, false)[0];
  const referenceTeam = reference
    ? { name: reference.sheet.name || "votre personnage", pokemon: reference.pokemon.filter((pokemon) => pokemon.slot !== null) }
    : undefined;
  const speciesName = encounter ? speciesEntries.get(encounter.formId)?.nameFr ?? starterOf(encounter.formId)?.name ?? `Pokémon ${encounter.formId}` : "";
  // The Balls of the same turn thrown before the last one: told at once, above it.
  const turn = encounter?.turnThrows ?? [];
  const earlier = turn.length > 1 && turn[turn.length - 1].n === encounter?.lastThrow?.n ? turn.slice(0, -1) : [];

  async function run(action: () => Promise<void>, fallback: string) {
    setError("");
    setMessage("");
    setBusy(true);
    writes.current += 1;
    try {
      await action();
    } catch (caught) {
      setError(failure(caught, fallback));
    } finally {
      writes.current += 1;
      setBusy(false);
    }
  }

  const start = (zone: string, place: EncounterPlace, type: string | null) => run(async () => {
    const started = await (type ? adapter.startEncounter(tableId, zone, place, type) : adapter.startEncounter(tableId, zone, place));
    log("action", `🌿 Rencontre lancée (${PLACE_LABELS[place]})`);
    setEncounter(started);
  }, "Impossible de lancer une rencontre.");

  const startChosen = (chosen: ChosenEncounter) => run(async () => {
    const started = await adapter.startChosenEncounter(tableId, chosen);
    log("action", `❗ Rencontre choisie (${PLACE_LABELS[chosen.place]})`);
    setEncounter(started);
    setChoosing(false);
  }, "Impossible de lancer cette rencontre.");

  const change = (changes: EncounterChanges) => active && run(async () => {
    setEncounter(await adapter.updateEncounter(active.id, changes));
  }, "Changement impossible.");

  const cancel = (characterId: string) => active && run(async () => {
    setEncounter(await adapter.cancelThrow(active.id, characterId));
    onReady?.();
  }, "Retrait impossible.");

  const act = (action: EncounterAction) => encounter && run(async () => {
    setEncounter(await adapter.encounterAction(encounter.id, action));
    if (action === "request_reroll") setMessage("Une autre rencontre est demandée au meneur.");
  }, "Action impossible.");

  return (
    <section className="panel encounter-panel" aria-labelledby="encounter-title">
      <header className="sheet-header">
        <h2 id="encounter-title">🌿 Rencontre</h2>
      </header>
      {encounter && <WildPokemon encounter={encounter} master={master} shaking={shaking !== null} team={referenceTeam} expertise={reference?.expertise ?? "debutant"} />}
      {(shaking || toldHere) && earlier.map((ball) => <ThrowShown key={ball.n} ball={ball} shaking={false} />)}
      {shaking ? <ThrowShown ball={shaking} shaking /> : toldHere && <ThrowShown ball={toldHere} shaking={false} stars={told?.stars} />}
      {/* Not while the Ball shakes: the outcome would be known before it closes or opens. */}
      {encounter && !active && !shaking && !(encounter.state === "captured" && toldHere) && <EncounterOutcome encounter={encounter} />}
      {encounter && !active && !shaking && encounter.loot?.item && (
        <p className="encounter-outcome">🎁 {speciesName} laisse <strong>{encounter.loot.item}</strong> à {encounter.loot.characterName || "un personnage"}.</p>
      )}
      {encounter && master && !shaking && awaitsLoot(encounter) && choices.length > 0 && (
        <LootForm
          encounter={encounter} characters={choices} name={speciesName} busy={busy}
          onGive={(characterId) => run(async () => {
            setEncounter(await adapter.giveDrop(encounter.id, characterId));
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
            setEncounter(await adapter.barter(active.id, characterId, item));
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
          onChange={change}
          onAction={act}
          onCancel={cancel}
          onResolve={(order) => run(async () => {
            const result = await adapter.resolveThrows(active.id, order);
            log("action", `🎯 ${result.throws.length} Ball${result.throws.length > 1 ? "s" : ""} lancée${result.throws.length > 1 ? "s" : ""}${result.pokemon ? " : capturé !" : ""}`);
            setEncounter(result.encounter);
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
            setEncounter(result.encounter);
            onReady?.();
          }, "Lancer impossible.")}
          onRequestReroll={() => act("request_reroll")}
          onScan={() => act("scan")}
        />
      )}
      {active && master && onFight && <FightForm characters={choices} tableId={tableId} metBy={active.metBy} disabled={busy || shaking !== null} onFight={onFight} />}
      {active && !master && (
        <p className="hint">⚔️ Pour l'affronter : le meneur lance le combat, qui s'affiche alors sur cette page ; vous y choisissez vos actions.</p>
      )}
      {master && !active && <StartForm busy={busy} scenario={scenario} tableZone={zone} types={soughtTypes(characters)} onStart={start} />}
      {master && (
        <details className="encounter-choice" open={choosing} onToggle={(event) => setChoosing(event.currentTarget.open)}>
          <summary>❗ {active ? "Remplacer par un Pokémon choisi" : "Choisir le Pokémon rencontré"}</summary>
          {choosing && (
            <Suspense fallback={<p>Chargement…</p>}>
              <ChosenEncounterForm characters={choices.map((one) => ({ id: one.id, name: `${one.sheet.name || "Personnage sans nom"}${one.npc ? " (PNJ)" : ""}` }))}
                scenario={scenario} zone={zone} busy={busy} onStart={(chosen) => void startChosen(chosen)} />
            </Suspense>
          )}
        </details>
      )}
    </section>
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
  team?: { name: string; pokemon: OwnedPokemon[] };
  /** Of the character of the player: how the HP are told. */
  expertise: Expertise;
}) {
  const entries = usePokemonEntries([encounter.formId, ...(team?.pokemon.map((pokemon) => pokemon.formId) ?? [])]);
  const entry = entries.get(encounter.formId);
  const strength = (formId: string, level: number) => {
    const stats = entries.get(formId)?.baseStats;
    return stats?.length === 6 ? strengthOf(stats, level) : null;
  };
  const wildStrength = strength(encounter.formId, encounter.level);
  const degree = team && encounter.typesKnown !== false && wildStrength !== null
    ? strengthDegree(wildStrength, team.pokemon.flatMap((pokemon) => strength(pokemon.formId, pokemon.level) ?? []))
    : null;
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
        {encounter.metByName && <p className="hint">Rencontré par {encounter.metByName}.</p>}
        {degree && team && (
          <p className="encounter-strength" data-degree={degree}>
            📱 {STRENGTH_LABELS[degree]} par rapport à l'équipe {/^[aeiouyhâàäéèêëîïôöûüœ]/i.test(team.name) ? `d'${team.name}` : `de ${team.name}`}.
          </p>
        )}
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
      ? `🎉 Capturé avec la ${ball.ball} de ${ball.characterName} après ${shakes}${ball.destination ? `, ${DESTINATIONS[ball.destination]}` : ""} !`
      : `💢 Le Pokémon sort de la ${ball.ball} de ${ball.characterName} après ${shakes}.`;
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
  characters: ReturnType<typeof throwers>;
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
        {characters.map((one) => <option key={one.id} value={one.id}>{one.sheet.name || "Personnage sans nom"}{one.npc ? " (PNJ)" : ""}</option>)}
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
function MasterControls({ encounter, busy, shaking, onChange, onAction, onCancel, onResolve }: {
  encounter: Encounter;
  busy: boolean;
  /** A Ball shakes: what follows a failed one waits until it opens. */
  shaking: boolean;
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
          <button type="button" className="secondary" disabled={busy} onClick={() => onAction("reroll")}>Accorder</button>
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
                  <button type="button" className="icon-button" disabled={busy} aria-label={`Retirer la Ball de ${request.characterName}`} onClick={() => onCancel(id)}>✕</button>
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
        <form onSubmit={submitBonus} className="encounter-field" title="Bonus de capture que le meneur ajoute (titre de dresseur, Baie Nanab…)">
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
        <button type="button" className="secondary" disabled={busy} onClick={() => onAction("reroll")}>🔄 Autre rencontre</button>
        <button type="button" className="secondary" disabled={busy} onClick={() => onAction("end")}>Terminer la rencontre</button>
      </p>
    </div>
  );
}

/** A Ball of the bag of a character, thrown by its player (or a game master of the table). */
function ThrowForm({ encounter, throwers: choices, busy, master, onThrow, onRequestReroll, onScan }: {
  encounter: Encounter;
  throwers: ReturnType<typeof throwers>;
  busy: boolean;
  master: boolean;
  onThrow: (characterId: string, ball: string, moves: string[]) => void;
  onRequestReroll: () => void;
  /** The player scans the wild Pokémon: « seen » for their character, and they see its types. */
  onScan: () => void;
}) {
  const items = useItems();
  // The choices stand while they are offered; otherwise the first one (the character the user plays here, its first Ball).
  const [chosenThrower, setThrowerId] = useState("");
  /** Who camps throws nothing until a game master moves the clock (migration 0026); a game master throws for anyone. */
  const camps = (one: Parameters<typeof restsAt>[0]) => !master && restsAt(one, encounter.tableId);
  const thrower = choices.find((one) => one.id === chosenThrower) ?? choices.find((one) => !camps(one)) ?? choices[0] ?? null;
  const resting = thrower !== null && camps(thrower);
  const throwerId = thrower?.id ?? "";
  const balls = useMemo(
    () => (thrower?.items ?? []).filter((line) => WILD_BALLS.includes(line.item) && line.quantity > 0),
    [thrower],
  );
  const [chosenBall, setBall] = useState("");
  const ball = balls.some((line) => line.item === chosenBall) ? chosenBall : balls[0]?.item ?? "";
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
          {choices.map((one) => <option key={one.id} value={one.id}>{one.sheet.name || "Personnage sans nom"}{one.npc ? " (PNJ)" : ""}</option>)}
        </select>
      )}
      {balls.length > 0 ? (
        <select aria-label="Ball" value={ball} onChange={(event) => setBall(event.target.value)}>
          {balls.map((line) => <option key={line.item} value={line.item}>{`${itemLabel(items, line.item)} (×${line.quantity})`}</option>)}
        </select>
      ) : (
        <span className="hint">Aucune Ball dans le sac de {thrower?.sheet.name || "ce personnage"}.</span>
      )}
      <button type="submit" className="secondary" disabled={busy || !ball || blocked || !thrower}>
        <img src={captureIcon} alt="" className="dice-pokeball" /> Lancer
      </button>
      {resting && <span className="hint">⛺ {thrower.sheet.name || "Ce personnage"} campe jusqu'à ce que le meneur avance l'heure.</span>}
      {!master && !encounter.rerollRequest && (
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
  throwers: ReturnType<typeof throwers>;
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
          {choices.map((one) => <option key={one.id} value={one.id}>{one.sheet.name || "Personnage sans nom"}{one.npc ? " (PNJ)" : ""}</option>)}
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

/** The game master starts the fight: the characters who take part, all the players' at first; one alone needs no choice. */
function FightForm({ characters, tableId, metBy, disabled, onFight }: {
  characters: ReturnType<typeof throwers>;
  tableId: string;
  metBy?: string | null;
  disabled: boolean;
  onFight: (characters: string[]) => void;
}) {
  const [taking, setTaking] = useState<Record<string, boolean>>({});
  if (characters.length === 0) return null;
  const takesPart = (one: (typeof characters)[number]) => characters.length === 1 || (taking[one.id] ?? ((!one.npc && !restsAt(one, tableId)) || one.id === metBy));
  const team = characters.filter(takesPart).map((one) => one.id);
  return (
    <form className="encounter-start" aria-label="Combat contre ce Pokémon" onSubmit={(event) => { event.preventDefault(); if (team.length > 0) onFight(team); }}>
      {characters.length > 1 && characters.map((one) => (
        <label key={one.id} className="checkbox">
          <input type="checkbox" checked={takesPart(one)} onChange={(event) => setTaking((all) => ({ ...all, [one.id]: event.target.checked }))} />
          {one.sheet.name || "Personnage sans nom"}{one.npc ? " (PNJ)" : ""}{restsAt(one, tableId) ? " (⛺ au camp)" : ""}
        </label>
      ))}
      <button type="submit" className="primary encounter-fight" disabled={disabled || team.length === 0}>⚔️ Lancer le combat</button>
    </form>
  );
}

/** The types a character of the table can seek with the Capstick: those of the badges of each one who has it (migration 0016). */
function soughtTypes(characters: TableCharacter[] | null): string[] {
  const types = (characters ?? []).flatMap((character) => (character.full && !character.draft && character.capstick ? badgeTypes(character.badges) : []));
  return [...new Set(types)].sort((a, b) => a.localeCompare(b, "fr"));
}

/** A game master starts an encounter: the zone and the place; it is the hour of the table there (decision of 31/12/2026). */
function StartForm({ busy, scenario, tableZone, types, onStart }: {
  busy: boolean;
  scenario: Scenario;
  tableZone?: string;
  /** The types that can be sought with the Capstick; none: the choice is not shown. */
  types: readonly string[];
  onStart: (zone: string, place: EncounterPlace, type: string | null) => void;
}) {
  const [sought, setSought] = useState("");
  const type = types.includes(sought) ? sought : null;
  const zones = zonesOfScenario(scenario);
  const [zoneId, setZoneId] = useState("");
  // The table went elsewhere: so do its encounters.
  useEffect(() => setZoneId(""), [tableZone]);
  const zone = zones.find((one) => one.id === zoneId) ?? firstZone(scenario, tableZone);
  const [place, setPlace] = useState<EncounterPlace>(zone?.places[0] ?? "herbes");
  useEffect(() => {
    if (zone && !zone.places.includes(place)) setPlace(zone.places[0]);
  }, [zone, place]);
  if (!zone) return null;
  const submit = (event: FormEvent) => { event.preventDefault(); onStart(zone.id, place, type); };
  return (
    <form className="encounter-start" aria-label="Lancer une rencontre" onSubmit={submit}>
      <select aria-label="Zone" value={zone.id} onChange={(event) => setZoneId(event.target.value)}>
        {zones.map((one) => <option key={one.id} value={one.id}>{one.name}</option>)}
      </select>
      <select aria-label="Lieu" value={place} onChange={(event) => setPlace(event.target.value as EncounterPlace)}>
        {zone.places.map((one) => <option key={one} value={one}>{PLACE_LABELS[one]}</option>)}
      </select>
      {types.length > 0 && (
        <select
          aria-label="Type cherché au Capstick"
          title="Capstick : un Pokémon de ce type est plus probable, davantage avec chaque amélioration. Les types sont ceux des badges des personnages de la table qui ont le Capstick."
          value={type ?? ""}
          onChange={(event) => setSought(event.target.value)}
        >
          <option value="">🌀 Aucun type cherché</option>
          {types.map((one) => <option key={one} value={one}>🌀 {one}</option>)}
        </select>
      )}
      <button type="submit" className="secondary" disabled={busy}>🌿 Lancer une rencontre</button>
    </form>
  );
}
