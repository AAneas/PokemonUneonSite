import { lazy, Suspense, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { soughtTypes } from "../characters/EncounterPanel";
import { usePokemonEntries } from "../characters/pokemonInfo";
import { PokemonArtwork } from "../components/PokemonArtwork";
import { reducedMotion } from "../components/reducedMotion";
import { zonesOfScenario } from "../data/encounterRules";
import type { GameAdapter } from "../data/gameAdapter";
import { seasonLetter } from "../data/seasonForms";
import { zoneLabel, zoneName } from "../data/zoneNames";
import { MAP_WEATHERS, WEATHER_EMOJIS } from "../domain/map/mapRules";
import {
  around, arrivalOf, doorOf, encounterSpot, inside, isFree, openingOf, pathTo, sameSpot, standsInTheWay, tileAt, type MapPlace, type Opening, type ZoneMap,
} from "../domain/map/zoneMap";
import { isNight } from "../domain/rules/clock";
import { log } from "../logger";
import type { Encounter, MapMove, MapSpot, MapWeather, Table, TableCharacter } from "../types";
import { MapMenu } from "./MapMenu";
import { MapGround } from "./PixelCanvas";
import { peopleOf, placesOf, playedBy, type Person } from "./people";
import { Portrait } from "./Portrait";
import { useMapScroll } from "./useMapScroll";
import { useTableMap } from "./useTableMap";
import { STEP_MS, useWalkers } from "./useWalkers";
import "./map.css";

/*
 * The « terrain » (V0, step 7; DOCUMENT_CODAGE.md, §8 and §10): the map of the zone of the table, with its places and who is there.
 * Each player walks their character by a click or with the arrows; a game master puts anyone anywhere, gathers the group, sets the
 * weather. The first step in the tall grass of a zone is an encounter, and who runs away from it is back where they came from; then one
 * searches it with a button. The map follows the character, or the group; it is smaller during a fight, and shows who fights around
 * the wild Pokémon.
 */

const MapEditor = lazy(() => import("./MapEditor"));

/** The arrows make several steps: the place is sent once they stop, this long after, in milliseconds. */
export const SAVE_MS = 400;
const ARROWS: Readonly<Record<string, MapSpot>> = { ArrowUp: { x: 0, y: -1 }, ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowDown: { x: 0, y: 1 } };
/** A game master moves all the characters of the players together. */
const GROUP = "groupe";
/** A name this near to a side of the map, in tiles, does not go past it. */
const EDGE = 3;

type Menu = { kind: "place"; place: MapPlace } | { kind: "encounter"; spot: MapSpot; name: string };

const at = ({ x, y }: MapSpot) => ({ "--x": x, "--y": y }) as CSSProperties;
const failure = (caught: unknown, fallback: string) => (caught instanceof Error && caught.message ? caught.message : fallback);

/** The menu of what was clicked, toward the middle of the map. */
function TerrainMenu({ name, spot, map, onClose, children }: { name: string; spot: MapSpot; map: ZoneMap; onClose: () => void; children: ReactNode }) {
  return (
    <MapMenu className="terrain-menu" name={name} title={name} frame=".terrain-view" style={at(spot)} data-left={spot.x > map.width / 2 || undefined} data-up={spot.y > map.height / 2 || undefined} onClose={onClose}>{children}</MapMenu>
  );
}

/** A place of the zone: a building, a sign, or an area whose name alone is clicked, the ground around it staying free. */
function PlaceMark({ map, place, onOpen }: { map: ZoneMap; place: MapPlace; onOpen: () => void }) {
  const opening = openingOf(place);
  const middle = place.x + place.w / 2;
  return (
    <button
      type="button" className="terrain-place" data-look={place.look} data-area={!standsInTheWay(place) || undefined} data-exit={opening?.kind === "exit" || undefined}
      data-side={middle < EDGE ? "left" : middle > map.width - EDGE ? "right" : undefined} title={place.name} aria-label={place.look === "panneau" ? place.name : undefined}
      style={{ ...at(place), "--pw": place.w, "--ph": place.h } as CSSProperties} onClick={onOpen}
    >
      {place.look !== "panneau" && (
        <span className="terrain-sign"><span aria-hidden="true">{place.emoji}</span> <span className="terrain-name">{opening?.kind === "exit" ? zoneName(opening.zone) : place.name}</span></span>
      )}
    </button>
  );
}

/** The wild Pokémon met, on the map: its emoji, else its picture. */
function WildToken({ encounter, spot, onOpen }: { encounter: Encounter; spot: MapSpot; onOpen: (name: string) => void }) {
  const entry = usePokemonEntries([encounter.formId]).get(encounter.formId);
  const name = `${entry?.nameFr ?? "Pokémon"} sauvage`;
  return (
    <button type="button" className="terrain-token is-wild" style={at(spot)} title={name} aria-label={name} onClick={() => onOpen(name)}>
      <span className="terrain-figure">
        {entry?.emoji ? <span className="portrait-emoji" aria-hidden="true">{entry.emoji}</span> : entry ? <PokemonArtwork pokemon={entry} thumbnail interactive={false} /> : <span className="portrait-emoji" aria-hidden="true">❔</span>}
      </span>
    </button>
  );
}

export default function Terrain({ adapter, table, master, userId, characters, encounter, version, onOpen, onMoved, onMet, onScan, onPhone }: {
  adapter: GameAdapter;
  table: Table;
  /** The user leads the table. */
  master: boolean;
  userId: string;
  characters: TableCharacter[] | null;
  /** The encounter of the table, as its panel last read it. */
  encounter: Encounter | null;
  /** Grows with the journal of the tables: the places are read again at once. */
  version: number;
  /** A click on a shop, on the Centre Pokémon, on the workshop: who goes there. */
  onOpen: (opening: Opening, characterId: string | null) => void;
  /** The table went to another zone, or its weather changed. */
  onMoved: () => Promise<void> | void;
  /** Someone searched the tall grass: the encounter is to be read again. */
  onMet: () => void;
  /** The Smartphone opens on its scanner. */
  onScan?: () => void;
  /** The Smartphone opens: its round button is in the corner of the window; during a fight, in that of the map, where it hides nothing. */
  onPhone?: () => void;
}) {
  const { state, missing, map, version: mapVersion, broken, again, receive, keepMap, writing } = useTableMap(adapter, table.id, `${version} ${table.zone}`);
  /** Where this page put someone, until the base answers. */
  const [moved, setMoved] = useState<ReadonlyMap<string, MapSpot>>(new Map());
  /** Whom a game master moves. */
  const [chosen, setChosen] = useState("");
  const [type, setType] = useState("");
  const [menu, setMenu] = useState<Menu | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const zone = state?.zone ?? null;
  /** The last step of the character of the user, not sent yet. */
  const unsaved = useRef<MapMove | null>(null);
  const saving = useRef<number | undefined>(undefined);
  // Nothing stays of the zone before: neither what was clicked, nor a step which the base did not know yet.
  useEffect(() => {
    window.clearTimeout(saving.current);
    unsaved.current = null;
    setMoved(new Map());
    setMenu(null);
    setError("");
  }, [zone]);

  // ——— Who is where ———
  const people = useMemo(() => peopleOf(characters), [characters]);
  const self = playedBy(people, userId, master);
  const active = encounter?.state === "active" ? encounter : null;
  const met = useMemo(() => (map && zone && active ? encounterSpot(map, zone, active) : null), [map, zone, active]);
  const placed = useMemo(() => {
    if (!map || !state) return new Map<string, MapSpot>();
    const spots = placesOf(map, state, people, moved);
    // Who fights stands around what is met (sketches of 30/12/2026); the base keeps where they were.
    const fighters = met ? state.fighting.filter((id) => spots.has(id)).sort() : [];
    if (met && fighters.length > 0) {
      const free = around(map, met, fighters.length + 1).filter((spot) => !sameSpot(spot, met));
      fighters.forEach((id, index) => { if (free[index]) spots.set(id, free[index]); });
    }
    return spots;
  }, [map, state, moved, people, met]);
  const { shown, walking, walk } = useWalkers(map, placed);

  const fights = (id: string | undefined) => id !== undefined && state?.fighting.includes(id) === true;
  const small = (state?.fighting.length ?? 0) > 0 && (master || fights(self?.id));
  const mover = master ? people.find((one) => one.id === chosen) : self;
  /** What the map follows: the encounter in a fight, the character moved, else the one in the middle of the group. */
  const watched = (() => {
    if (!map || !state) return null;
    if (small && met) return met;
    const one = mover && shown.get(mover.id);
    if (one) return one;
    const group = people.filter((person) => !person.npc).map((person) => shown.get(person.id)).filter((spot) => spot !== undefined);
    const mean = { x: group.reduce((sum, spot) => sum + spot.x, 0) / group.length, y: group.reduce((sum, spot) => sum + spot.y, 0) / group.length };
    const far = (spot: MapSpot) => Math.hypot(spot.x - mean.x, spot.y - mean.y);
    return group.length > 0 ? group.reduce((best, spot) => (far(spot) < far(best) ? spot : best)) : arrivalOf(map, state.cameFrom);
  })();
  const view = useRef<HTMLDivElement>(null);
  const scroll = useMapScroll(view, { spot: watched, columns: map?.width ?? 1, scene: `${zone} ${map?.width}×${map?.height} ${small}` });

  // ——— The moves ———
  const forget = (ids: readonly string[]) => setMoved((before) => new Map([...before].filter(([id]) => unsaved.current?.characterId === id || !ids.includes(id))));
  const send = async (moves: MapMove[]) => {
    if (!zone) return;
    try {
      receive(await writing(() => adapter.moveOnMap(table.id, zone, moves)));
    } catch (caught) {
      setError(failure(caught, "Déplacement impossible."));
      again();
    } finally {
      forget(moves.map((one) => one.characterId));
    }
  };
  const save = () => {
    window.clearTimeout(saving.current);
    const move = unsaved.current;
    unsaved.current = null;
    if (move) void send([move]);
  };
  const saved = useRef(save);
  saved.current = save;
  // Nothing walked is lost when the page closes.
  useEffect(() => () => saved.current(), []);

  const grassHere = zonesOfScenario(table.scenario ?? "campagne").some((one) => one.id === zone && one.places.includes("herbes"));
  const inGrass = (spot: MapSpot | undefined) => map !== null && spot !== undefined && tileAt(map, spot)?.id === "hautes";
  /** Why a character stays where it is; "": it may go. A game master moves anyone at any time. */
  const wait = !state || master || !self ? "" : fights(self.id) ? `⚔️ ${self.name} est en combat.` : self.resting ? `⛺ ${self.name} campe : il faut attendre que le meneur avance l'heure.`
    : !state.masterOnline ? "Aucun meneur n'est connecté : il faut attendre son retour." : "";

  async function search(id: string, spot: MapSpot, { sought = null, from = null }: { sought?: string | null; from?: MapSpot | null } = {}) {
    if (!zone) return;
    window.clearTimeout(saving.current);
    unsaved.current = null;
    setMenu(null);
    setError("");
    setBusy(true);
    setMoved((before) => new Map(before).set(id, spot));
    try {
      await writing(() => adapter.searchGrass(table.id, id, zone, spot, sought, from));
      log("action", `🌿 ${people.find((one) => one.id === id)?.name ?? "Un personnage"} fouille les hautes herbes (${zoneName(zone)})`);
      onMet();
      // The places say where it is now: read before this page forgets where it put it.
      await adapter.tableMap(table.id).then(receive, again);
    } catch (caught) {
      setError(failure(caught, "Fouille impossible."));
      // No encounter: the character went there all the same.
      await send([{ characterId: id, ...spot }]);
    } finally {
      setBusy(false);
      forget([id]);
    }
  }

  /** The arrow held down. */
  const held = useRef("");
  const nextTo = (here: MapSpot, key: string): MapSpot[] => {
    const step = ARROWS[key];
    const next = step && { x: here.x + step.x, y: here.y + step.y };
    return next && map && isFree(map, next) ? [next] : [];
  };
  // A walk lasts: it asks what is true at each step, not what was when it began.
  const rules = {
    /** One step in the tall grass of the zone is enough to meet a wild Pokémon, the first time. */
    mustMeet: (id: string, spot: MapSpot) => !master && grassHere && !active && !busy && !wait && inGrass(spot)
      && state?.places.some((one) => one.characterId === id && one.zone === zone && one.searched) !== true,
    arrive(id: string, spot: MapSpot, from: MapSpot) {
      const onward = nextTo(spot, held.current);
      if (rules.mustMeet(id, spot)) void search(id, spot, { from });
      else if (onward.length > 0 && !wait) walkAlong(id, spot, onward);
      else {
        setMoved((before) => new Map(before).set(id, spot));
        window.clearTimeout(saving.current);
        saving.current = window.setTimeout(() => saved.current(), SAVE_MS);
      }
    },
  };
  const now = useRef(rules);
  now.current = rules;
  function walkAlong(id: string, here: MapSpot, path: MapSpot[]) {
    if (path.length === 0) return;
    scroll.follow();
    window.clearTimeout(saving.current);
    // Where it came from: the last tile of its walk out of the tall grass, else the one before.
    let [from, last] = [here, here];
    walk(id, path, {
      onStep: (spot) => {
        if (!inGrass(last) || inGrass(from)) from = last;
        last = spot;
        unsaved.current = { characterId: id, ...spot };
        return now.current.mustMeet(id, spot);
      },
      onEnd: (spot) => now.current.arrive(id, spot, from),
    });
  }
  const goTo = (spot: MapSpot) => {
    setMenu(null);
    setError("");
    const here = self && shown.get(self.id);
    if (map && here && !wait && !busy) walkAlong(self.id, here, pathTo(map, here, spot));
  };
  /** A game master puts someone, or the group, where they click. */
  const put = (spot: MapSpot) => {
    setMenu(null);
    setError("");
    const ids = chosen === GROUP ? people.filter((one) => !one.npc).map((one) => one.id) : mover ? [mover.id] : [];
    if (!map || ids.length === 0) return;
    const spots = ids.length === 1 && isFree(map, spot) ? [spot] : around(map, spot, ids.length);
    const moves = ids.map((characterId, index) => ({ characterId, ...spots[index % spots.length] }));
    setMoved((before) => new Map([...before, ...moves.map(({ characterId, x, y }) => [characterId, { x, y }] as const)]));
    log("action", `📍 ${mover?.name ?? "Le groupe"} : ${zoneName(zone ?? "")}`);
    void send(moves);
  };
  const click = (event: MouseEvent<HTMLDivElement>) => {
    if (scroll.wasDragged() || (event.target as Element).closest("button, .terrain-menu")) return;
    const ground = view.current?.querySelector(".terrain-ground")?.getBoundingClientRect();
    if (!map || !ground?.width) return;
    const spot = { x: Math.floor(((event.clientX - ground.left) / ground.width) * map.width), y: Math.floor(((event.clientY - ground.top) / ground.height) * map.height) };
    if (!inside(map, spot)) return;
    if (master && chosen !== "") put(spot);
    else goTo(spot);
  };
  const stepped = useRef(-STEP_MS);
  const press = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") setMenu(null);
    const one = master && chosen !== "" ? undefined : self;
    if (!ARROWS[event.key] || event.target !== event.currentTarget || !one || wait) return;
    event.preventDefault();
    // Without motion, a step for each press, at the same pace; else it walks on by itself as long as the arrow is held.
    const still = reducedMotion();
    held.current = still ? "" : event.key;
    const here = shown.get(one.id);
    if (!here || busy || walking.has(one.id) || (still && event.timeStamp - stepped.current < STEP_MS)) return;
    stepped.current = event.timeStamp;
    setMenu(null);
    walkAlong(one.id, here, nextTo(here, event.key));
  };
  const release = (key?: string) => { if (key === undefined || held.current === key) held.current = ""; };

  async function lead(action: () => Promise<unknown>, done: string, fallback: string) {
    setError("");
    setBusy(true);
    try {
      await writing(action);
      log("action", done);
      await onMoved();
      again();
      setMenu(null);
    } catch (caught) {
      setError(failure(caught, fallback));
    } finally {
      setBusy(false);
    }
  }

  const openPlace = (place: MapPlace) => {
    const opening = openingOf(place);
    setError("");
    if (!opening || opening.kind === "exit") {
      setMenu({ kind: "place", place });
      return;
    }
    setMenu(null);
    onOpen(opening, mover?.id ?? self?.id ?? null);
  };

  if (missing) {
    return master ? <section className="panel terrain" aria-label="Terrain"><p className="hint">🗺️ La carte de la zone attend la mise à jour de la base (migration 0028).</p></section> : null;
  }
  if (!state || !zone) return <section className="panel terrain" aria-label="Terrain"><p className="empty">Chargement du terrain…</p></section>;

  const { weather } = state;
  const searcher = mover && inGrass(shown.get(mover.id)) && !walking.has(mover.id) && grassHere && !fights(mover.id) ? mover : undefined;
  const types = searcher ? soughtTypes((characters ?? []).filter((one) => one.id === searcher.id)) : [];
  const sought = types.includes(type) ? type : "";
  const elsewhere = new Map(state.places.map((one) => [one.characterId, one.zone]));
  /** In the list of a game master: an NPC stays where it was put, here, in another zone, or nowhere. */
  const choiceOf = ({ id, name, npc }: Person) => {
    const where = elsewhere.get(id);
    return npc ? `${name} (PNJ${where === zone ? "" : where ? `, ${zoneName(where)}` : ", sur aucune carte"})` : name;
  };
  const place = menu?.kind === "place" ? menu.place : null;
  const exit = place && openingOf(place);
  return (
    <section className="panel terrain" aria-labelledby="terrain-title" data-small={small || undefined}>
      <header className="sheet-header">
        <h2 id="terrain-title">{zoneLabel(zone)} {weather && !master && <small>{WEATHER_EMOJIS[weather]} {weather}</small>}</h2>
        {master && (
          <div className="sheet-actions">
            <select
              aria-label="Météo" title="Météo de la zone" value={weather ?? ""} disabled={busy}
              onChange={(event) => {
                const next = (event.target.value || null) as MapWeather | null;
                void lead(() => adapter.setTableWeather(table.id, next), `🌦️ Météo : ${next ?? "aucune"}`, "Changement de météo impossible.");
              }}
            >
              <option value="">🌤️ Aucune météo</option>
              {MAP_WEATHERS.map((one) => <option key={one} value={one}>{WEATHER_EMOJIS[one]} {one}</option>)}
            </select>
            <button type="button" className="secondary" aria-label="Modifier la carte" title="Modifier la carte de cette zone, pour cette table" disabled={!map} onClick={() => setEditing(true)}>✏️</button>
          </div>
        )}
      </header>
      {error && <p className="error" role="alert">{error}</p>}
      {broken && master && <p className="hint">La carte enregistrée pour cette table est illisible : celle du site la remplace.</p>}
      <div className="terrain-stage" style={map ? { "--w": map.width, "--h": map.height } as CSSProperties : undefined}>
        <div
          ref={view} className="terrain-view" tabIndex={0} role="group" aria-label={self ? `Terrain : un clic ou les flèches, et ${self.name} s'y rend` : "Terrain"}
          onClick={click} onKeyDown={press} onKeyUp={(event) => release(event.key)} onBlur={() => release()} {...scroll.handlers}
        >
          {map ? (
            <div className="terrain-ground" data-aim={(master && chosen !== "") || (self && !wait) || undefined}>
              <MapGround map={map} season={seasonLetter()} />
              {table.clock != null && isNight(table.clock) && <div className="terrain-night" aria-hidden="true" />}
              {map.places.map((one, index) => <PlaceMark key={index} map={map} place={one} onOpen={() => openPlace(one)} />)}
              {active && met && <WildToken encounter={active} spot={met} onOpen={(name) => setMenu({ kind: "encounter", spot: met, name })} />}
              {people.map((one) => {
                const spot = shown.get(one.id);
                if (!spot) return null;
                const token = { className: `terrain-token${one.id === self?.id ? " is-self" : ""}${one.npc ? " is-npc" : ""}`, style: at(spot), "data-walking": walking.has(one.id) || undefined };
                const figure = (
                  <>
                    <span className="terrain-figure"><Portrait adapter={adapter} person={one} /></span>
                    <span className="terrain-name">{fights(one.id) ? "⚔️ " : one.resting ? "⛺ " : ""}{one.name}</span>
                  </>
                );
                // In another zone it does not slide from where it was. A game master takes a character with a click, then says where it goes.
                const key = `${zone} ${one.id}`;
                return master ? (
                  <button key={key} type="button" {...token} aria-pressed={chosen === one.id} title={`Déplacer ${one.name}`} onClick={() => setChosen((before) => (before === one.id ? "" : one.id))}>{figure}</button>
                ) : <div key={key} {...token}>{figure}</div>;
              })}
              {place && (
                <TerrainMenu key={`${place.x} ${place.y} ${place.name}`} name={`${place.emoji} ${place.name}`} spot={{ x: place.x + Math.floor((place.w - 1) / 2), y: place.y + Math.floor((place.h - 1) / 2) }} map={map} onClose={() => setMenu(null)}>
                  {place.note && <p className="terrain-note">{place.note}</p>}
                  {self && !wait && !(master && chosen !== "") && <button type="button" className="secondary" onClick={() => goTo(doorOf(map, place))}>🚶 Y aller</button>}
                  {exit?.kind === "exit" && (master ? (
                    <button type="button" className="primary" disabled={busy} onClick={() => void lead(() => adapter.setTableZone(table.id, exit.zone), `📍 « ${table.name} » : ${zoneLabel(exit.zone)}`, "Changement de zone impossible.")}>👥 Y mener la table</button>
                  ) : <p className="hint">C'est un meneur qui y mène la table.</p>)}
                </TerrainMenu>
              )}
              {menu?.kind === "encounter" && active && met && (
                <TerrainMenu key={active.id} name={menu.name} spot={met} map={map} onClose={() => setMenu(null)}>
                  {onScan && <button type="button" className="secondary" onClick={() => { setMenu(null); onScan(); }}>📱 Scanner</button>}
                  <button type="button" className="secondary" onClick={() => { setMenu(null); document.getElementById("encounter-title")?.scrollIntoView?.({ block: "start", behavior: reducedMotion() ? "auto" : "smooth" }); }}>🌿 Voir la rencontre</button>
                </TerrainMenu>
              )}
            </div>
          ) : <p className="empty">Chargement de la carte…</p>}
        </div>
        {weather && <div className="terrain-weather" data-weather={weather} aria-hidden="true" />}
        {map && !scroll.following && (
          <button type="button" className="terrain-follow secondary" onClick={scroll.follow}>🎯 Suivre {small && met ? "le combat" : mover?.name ?? "le groupe"}</button>
        )}
        {onPhone && <button type="button" className="phone-button" aria-label="Smartphone" title="Smartphone" onClick={onPhone}>📱</button>}
      </div>
      <div className="terrain-bar">
        {master && (
          <label>Déplacer{" "}
            <select value={chosen} onChange={(event) => setChosen(event.target.value)}>
              <option value="">{self ? `${self.name}, à pied` : "Personne"}</option>
              <option value={GROUP}>👥 Tout le groupe</option>
              {people.map((one) => <option key={one.id} value={one.id}>{choiceOf(one)}</option>)}
            </select>
          </label>
        )}
        {master && chosen !== "" && <span className="hint">Cliquez sur la carte : {chosen === GROUP ? "le groupe s'y rassemble" : `${mover?.name ?? "ce personnage"} y est aussitôt`}.</span>}
        {master && mover?.npc && elsewhere.has(mover.id) && <button type="button" className="secondary" onClick={() => void send([{ characterId: mover.id }])}>🚪 Retirer de la carte</button>}
        {searcher && (
          <>
            {types.length > 0 && (
              <select aria-label="Type attiré au Capstick" title="Type attiré au Capstick" value={sought} disabled={busy || active !== null} onChange={(event) => setType(event.target.value)}>
                <option value="">🌀 N'importe quel type</option>
                {types.map((one) => <option key={one} value={one}>🌀 {one}</option>)}
              </select>
            )}
            <button
              type="button" className="secondary" disabled={busy || active !== null || wait !== ""} title={active ? "Une rencontre est déjà en cours" : undefined}
              onClick={() => { const spot = shown.get(searcher.id); if (spot) void search(searcher.id, spot, { sought: sought || null }); }}
            >🌿 Fouiller les hautes herbes{master ? ` avec ${searcher.name}` : ""}</button>
          </>
        )}
        {wait && <span className="hint">{wait}</span>}
        {!master && characters && !self && <span className="hint">Il faut un personnage à cette table pour s'y déplacer.</span>}
      </div>
      {editing && map && (
        <Suspense fallback={<div className="account-overlay"><p className="panel empty" role="status">Chargement de l'éditeur…</p></div>}>
          <MapEditor
            adapter={adapter} tableId={table.id} zone={zone} map={map} version={mapVersion} onClose={() => setEditing(false)}
            onSaved={(version, next) => { keepMap({ zone, version, map: next }); again(); }}
          />
        </Suspense>
      )}
    </section>
  );
}
