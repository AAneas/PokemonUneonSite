import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { reducedMotion } from "../components/reducedMotion";
import { firstZone, PLACE_LABELS, zonesOfScenario } from "../data/encounterRules";
import type { GameAdapter } from "../data/gameAdapter";
import { isMissingFunction } from "../data/rpc";
import { restsAt } from "../domain/character";
import { encountersOf } from "../domain/combat/sharedBattle";
import { log } from "../logger";
import type { EncounterGround } from "../map/wild";
import { FIGHT_POLL_MS, QUIET_POLL_MS, repeat, type Repeated } from "../polling";
import type { ChosenEncounter, Encounter, EncounterPlace, FightLaunch, Scenario, SharedBattle, TableCharacter } from "../types";
import { keptEncounters, soughtTypes, throwers, type Thrower } from "./encounterList";
import { EncounterView, failure, useSpecies } from "./EncounterView";

const ChosenEncounterForm = lazy(() => import("./ChosenEncounterForm"));

/*
 * The simple capture (migration 0011, slice 1): a game master of the table starts an encounter, a wild Pokémon that
 * the base draws for the zone, the place and the hour of the table; the players throw the Balls of the bag of their character.
 * Each player who wants makes a Ball ready in the turn; it stays in the bag until the game master throws the Balls
 * ready, in the order they choose (28/12/2026). All the pages of the table follow the encounter, read again every few
 * seconds and with each new event of the journal. The base draws the
 * d100, which nobody sees: the Ball shakes one to three times, then closes or opens. After a Ball that failed, the game
 * master says what the Pokémon does.
 *
 * Each character has its own encounter (migration 0030), and all of them go on at the same time: each one has its tab.
 */

/** How often the encounters of the table are read again while one goes on, in milliseconds. */
export const ENCOUNTER_POLL_MS = FIGHT_POLL_MS;
const NO_BATTLES: readonly SharedBattle[] = [];

/** A character has one encounter at a time, whose tab stays when another takes its place. */
const tabOf = ({ fed, metBy }: Encounter) => (fed === undefined ? "" : metBy ?? "table");

export function EncounterPanel({ adapter, tableId, master, userId, characters, scenario = "campagne", zone, version = 0, battles = NO_BATTLES, grounds = null, ask = null, onThrown, onReady, onFight, onEncounters }: {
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
  /** Grows with each new event of the journal: the encounters are read again at once. */
  version?: number;
  /** The fights of the table, as last read: who fights meets nobody, and what is fought is not fought twice. */
  battles?: readonly SharedBattle[];
  /** Where each wild Pokémon is on the map; null: not known, or the base has one encounter at a time (before the migration 0030). */
  grounds?: ReadonlyMap<string, EncounterGround> | null;
  /** The encounter to show; `n` grows each time one is asked for. */
  ask?: { id: string; n: number } | null;
  /** A Ball was thrown, or an object given: the bags and the teams are to be read again. */
  onThrown: () => void;
  /** A Ball was made ready, or taken back: it stands for the turn of its thrower in the fight. */
  onReady?: () => void;
  /** The game master starts a fight against wild Pokémon, with these characters; without one, they go on with that of the page of the fights. */
  onFight?: (launch: Omit<FightLaunch, "tableId">) => void;
  /** The encounters, each time they change, for the map and the scanner. */
  onEncounters?: (encounters: readonly Encounter[]) => void;
}) {
  // undefined until read.
  const [list, setList] = useState<readonly Encounter[] | undefined>(undefined);
  const tell = useRef(onEncounters);
  tell.current = onEncounters;
  useEffect(() => { if (list !== undefined) tell.current?.(list); }, [list]);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [choosing, setChoosing] = useState(false);
  /** The tab opened by the user; null: the first one. */
  const [chosen, setChosen] = useState<string | null>(null);
  const reader = useRef<Repeated | null>(null);
  const versionRead = useRef(version);
  const text = useRef("");
  // Counts the changes sent, at their start and at their end: what was read meanwhile may be older than theirs.
  const writes = useRef(0);
  const writing = useCallback(async <T,>(action: () => Promise<T>): Promise<T> => {
    writes.current += 1;
    try {
      return await action();
    } finally {
      writes.current += 1;
    }
  }, []);
  const again = useCallback(() => reader.current?.again(), []);
  const keep = useCallback((next: Encounter) => {
    text.current = "";
    setList((all) => keptEncounters(all ?? [], next));
  }, []);

  useEffect(() => {
    if (missing) return;
    let current = true;
    let going = false;
    const repeated = repeat(async () => {
      const before = writes.current;
      try {
        const found = await adapter.listEncounters(tableId);
        going = found.length > 0;
        if (!current || writes.current !== before) return;
        const now = JSON.stringify(found);
        if (now === text.current) return;
        text.current = now;
        setList(found);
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
    again();
  }, [version, again]);

  // A player follows the encounter their character has just begun.
  const known = useRef<ReadonlySet<string> | null>(null);
  const own = useMemo(() => new Set((characters ?? []).filter((one) => one.userId === userId && !one.npc).map((one) => one.id)), [characters, userId]);
  useEffect(() => {
    if (!list) return;
    const before = known.current;
    known.current = new Set(list.map(({ id }) => id));
    const begun = before && !master ? list.find((one) => one.state === "active" && !before.has(one.id) && own.has(one.metBy ?? "")) : undefined;
    if (begun) setChosen(tabOf(begun));
  }, [list, master, own]);

  const asked = useRef(ask?.n);
  useEffect(() => {
    if (!ask || asked.current === ask.n) return;
    asked.current = ask.n;
    const one = list?.find(({ id }) => id === ask.id);
    if (one) setChosen(tabOf(one));
    document.getElementById("encounter-title")?.scrollIntoView?.({ block: "start", behavior: reducedMotion() ? "auto" : "smooth" });
  }, [ask, list]);

  const nameOf = useSpecies(list ?? []);
  if (missing) {
    return master ? <section className="panel encounter-panel" aria-label="Rencontre"><p className="hint">La capture attend la mise à jour de la base (migration 0011).</p></section> : null;
  }
  if (list === undefined || (list.length === 0 && !master)) return null;
  // Those that go on first, and those of the characters of the user before the others.
  const sorted = [...list].sort((a, b) => Number(b.state === "active") - Number(a.state === "active") || (master ? 0 : Number(own.has(b.metBy ?? "")) - Number(own.has(a.metBy ?? ""))));
  const shown = sorted.find((one) => tabOf(one) === chosen) ?? sorted[0];
  const going = list.filter((one) => one.state === "active");
  const choices = throwers(characters, userId, master);

  async function run(action: () => Promise<void>, fallback: string) {
    setError("");
    setBusy(true);
    try {
      await writing(action);
    } catch (caught) {
      setError(failure(caught, fallback));
      again();
    } finally {
      setBusy(false);
    }
  }
  const started = (encounter: Encounter) => {
    keep(encounter);
    setChosen(tabOf(encounter));
  };
  /** `who`: each of them has its own; none: one for the whole table. */
  const start = (at: string, place: EncounterPlace, type: string | null, who: readonly Thrower[]) => run(async () => {
    log("action", `🌿 Rencontre lancée (${PLACE_LABELS[place]})`);
    if (who.length === 0) started(await (type ? adapter.startEncounter(tableId, at, place, type) : adapter.startEncounter(tableId, at, place)));
    // One after the other: each answer holds the encounter of one character. A Capstick seeks for its user only.
    for (const [index, one] of who.entries()) {
      const encounter = await adapter.startEncounter(tableId, at, place, type && soughtTypes([one]).includes(type) ? type : null, one.id);
      if (index === 0) started(encounter);
      else keep(encounter);
    }
  }, "Impossible de lancer une rencontre.");
  const startChosen = (wanted: ChosenEncounter) => run(async () => {
    const encounter = await adapter.startChosenEncounter(tableId, wanted);
    log("action", `❗ Rencontre choisie (${PLACE_LABELS[wanted.place]})`);
    started(encounter);
    setChoosing(false);
  }, "Impossible de lancer cette rencontre.");
  /** Who may begin an encounter: who neither fights nor has one; in the base of before, the whole table only. */
  const fights = (id: string) => battles.some((one) => !one.ended && one.characters.includes(id));
  const meets = (id: string) => going.some((one) => one.metBy === id);
  const idle = grounds === null ? null : choices.filter((one) => !fights(one.id) && !meets(one.id));
  /** The encounter of this character (null: of the whole table) is being fought: no other one takes its place. */
  const held = (id: string | null) => going.some((one) => (one.metBy ?? null) === id && battles.some((battle) => !battle.ended && encountersOf(battle).includes(one.id)));
  const choosable = choices.filter((one) => !idle || (!fights(one.id) && !held(one.id)));
  const startForm = (
    <StartForm
      busy={busy} scenario={scenario} tableId={tableId} tableZone={zone} characters={characters} idle={idle}
      whole={held(null) ? null : `👥 Une pour toute la table${going.some((one) => !one.metBy) ? " (remplace celle en cours)" : ""}`} onStart={start}
    />
  );

  return (
    <section className="panel encounter-panel" aria-labelledby="encounter-title">
      <header className="sheet-header">
        <h2 id="encounter-title">🌿 Rencontre{list.length > 1 ? "s" : ""}</h2>
      </header>
      {list.length > 1 && (
        <div className="encounter-tabs" role="tablist" aria-label="Rencontres de la table">
          {sorted.map((one) => {
            const waits = one.state === "active" && ((one.throwRequests?.length ?? 0) > 0 || one.awaiting || one.rerollRequest !== null);
            return (
              <button key={tabOf(one)} type="button" role="tab" className="secondary" aria-selected={one === shown} data-over={one.state !== "active" || undefined} onClick={() => setChosen(tabOf(one))}>
                {nameOf(one)}{one.metByName ? ` · ${one.metByName}` : ""}{one.state !== "active" ? " (finie)" : master && waits ? " 🔔" : ""}
              </button>
            );
          })}
        </div>
      )}
      {/* All of them stay: a Ball shakes, and a nickname is asked, whatever the tab. */}
      {list.map((one) => (
        <div key={tabOf(one)} className="encounter-view" hidden={one !== shown}>
          <EncounterView
            adapter={adapter} encounter={one} encounters={list} master={master} userId={userId} characters={characters} battles={battles} grounds={grounds}
            writing={writing} onChange={keep} onAgain={again} onThrown={onThrown} onReady={onReady} onFight={onFight}
          />
        </div>
      ))}
      {error && <p className="error" role="alert">{error}</p>}
      {master && (going.length === 0 ? startForm : idle && (idle.length > 0 || !held(null)) && (
        <details className="encounter-choice">
          <summary>🌿 Lancer une autre rencontre</summary>
          {startForm}
        </details>
      ))}
      {master && (choosable.length > 0 || choices.length === 0) && (
        <details className="encounter-choice" open={choosing} onToggle={(event) => setChoosing(event.currentTarget.open)}>
          <summary>❗ {going.length > 0 && !idle ? "Remplacer par un Pokémon choisi" : "Choisir le Pokémon rencontré"}</summary>
          {choosing && (
            <Suspense fallback={<p>Chargement…</p>}>
              <ChosenEncounterForm
                characters={choosable.map((one) => ({ id: one.id, name: `${one.sheet.name || "Personnage sans nom"}${one.npc ? " (PNJ)" : ""}${idle && meets(one.id) ? " (remplace sa rencontre)" : ""}` }))}
                scenario={scenario} zone={zone} busy={busy} onStart={(wanted) => void startChosen(wanted)}
              />
            </Suspense>
          )}
        </details>
      )}
    </section>
  );
}

/** Each character of the players who can has its own encounter; or one for the whole table. */
const EACH = "chacun";
const ALL = "table";

/** A game master starts an encounter: who meets it, the zone and the place; it is the hour of the table there (decision of 31/12/2026). */
function StartForm({ busy, scenario, tableId, tableZone, characters, idle, whole, onStart }: {
  busy: boolean;
  scenario: Scenario;
  tableId: string;
  tableZone?: string;
  characters: TableCharacter[] | null;
  /** Who can meet a Pokémon now; null: the base knows one encounter at a time, for the whole table (before the migration 0030). */
  idle: readonly Thrower[] | null;
  /** What one for the whole table is called; null: that of the table is being fought. */
  whole: string | null;
  onStart: (zone: string, place: EncounterPlace, type: string | null, who: readonly Thrower[]) => void;
}) {
  const [sought, setSought] = useState("");
  const [asked, setAsked] = useState("");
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
  const players = (idle ?? []).filter((one) => !one.npc && !restsAt(one, tableId));
  // In the tall grass, one wild Pokémon for each player (rule of the slice 6); elsewhere, one character meets it.
  const offered = [...(players.length > 1 ? [EACH] : []), ...(idle ?? []).map((one) => one.id), ...(whole === null ? [] : [ALL])];
  const first = place === "herbes" && players.length > 1 ? EACH : (players[0] ?? idle?.[0])?.id ?? ALL;
  const who = offered.includes(asked) ? asked : first;
  const meeters = who === EACH ? players : (idle ?? []).filter((one) => one.id === who);
  const types = soughtTypes(meeters.length > 0 ? [...meeters] : characters);
  const type = types.includes(sought) ? sought : null;
  const submit = (event: FormEvent) => { event.preventDefault(); onStart(zone.id, place, type, meeters); };
  return (
    <form className="encounter-start" aria-label="Lancer une rencontre" onSubmit={submit}>
      {idle && (
        <select aria-label="Qui rencontre" value={who} onChange={(event) => setAsked(event.target.value)}>
          {players.length > 1 && <option value={EACH}>👥 Chacun la sienne</option>}
          {idle.map((one) => <option key={one.id} value={one.id}>{one.sheet.name || "Personnage sans nom"}{one.npc ? " (PNJ)" : ""}</option>)}
          {whole !== null && <option value={ALL}>{whole}</option>}
        </select>
      )}
      <select aria-label="Zone" value={zone.id} onChange={(event) => setZoneId(event.target.value)}>
        {zones.map((one) => <option key={one.id} value={one.id}>{one.name}</option>)}
      </select>
      <select aria-label="Lieu" value={place} onChange={(event) => setPlace(event.target.value as EncounterPlace)}>
        {zone.places.map((one) => <option key={one} value={one}>{PLACE_LABELS[one]}</option>)}
      </select>
      {types.length > 0 && (
        <select
          aria-label="Type cherché au Capstick"
          title="Capstick : un Pokémon de ce type est plus probable, davantage avec chaque amélioration. Les types sont ceux des badges des personnages qui ont le Capstick."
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
