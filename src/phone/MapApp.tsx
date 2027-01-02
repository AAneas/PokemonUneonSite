import { useLayoutEffect, useMemo, useState, type CSSProperties } from "react";
import { besideZone, regionSpot, RegionFigure, ZONE_MAP } from "../components/RegionMap";
import { siteMap } from "../data/maps";
import { seasonLetter } from "../data/seasonForms";
import { ZONES, zoneLabel, zoneName } from "../data/zoneNames";
import { openingOf, type MapPlace } from "../domain/map/zoneMap";
import { isNight } from "../domain/rules/clock";
import { log } from "../logger";
import { MapMenu } from "../map/MapMenu";
import { MapGround } from "../map/PixelCanvas";
import { peopleOf, placesOf, playedBy, type Person } from "../map/people";
import { Portrait } from "../map/Portrait";
import { useTableMap } from "../map/useTableMap";
import type { PhoneServices } from "./apps";
import { MapZoom } from "./MapZoom";
import "../map/map.css";

const ON_MAP = Object.keys(ZONE_MAP.zones);
/** The region opens at least this wide, in pixels: whole on a phone, its zones are too small for a finger. */
const REGION_WIDTH = 680;
/** Where a point is in a width or a height, from 0 to 1. */
const share = (at: number, size: number) => Math.min(1, Math.max(0, (at + 0.5) / size));
/** On the map of the zone: at its edge, what stands there shows whole (`phone.css`). */
const placed = (across: number, down: number) => ({ "--across": `${across * 100}%`, "--down": `${down * 100}%` }) as CSSProperties;

/** Someone on a map, in small. */
interface Logo { person: Person; zone: string; across: number; down: number }

/**
 * The map (DOCUMENT_CODAGE.md, §9; questionnaire 119): the zone of the table with its places, a click on a shop opening it; and the
 * whole region, where a click on a zone opens its menu. Both show who is where: the characters of the players, and the NPCs once their box
 * is ticked. A zone of the region shows its frame and its name where someone is, when its menu is open, or under the pointer (01/01/2027).
 */
export default function MapApp({ places, pokedex }: Pick<PhoneServices, "places" | "pokedex">) {
  const { adapter, table, master, userId, characters, version, enter, changed } = places;
  const { state, missing, map, again } = useTableMap(adapter, table.id, `${version} ${table.zone}`);
  const [view, setView] = useState<"zone" | "region">("zone");
  const [npcs, setNpcs] = useState(false);
  /** The place clicked on the map of the zone, and the zone clicked on that of the region. */
  const [place, setPlace] = useState<MapPlace | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const zone = state?.zone ?? null;
  // Before the new zone shows: a click on it is already for it.
  useLayoutEffect(() => setPlace(null), [zone]);

  const people = useMemo(() => peopleOf(characters), [characters]);
  const self = playedBy(people, userId, master);
  const logos = useMemo((): Logo[] => {
    if (!state || !map) return [];
    const here = placesOf(map, state, people);
    return people.filter((one) => npcs || !one.npc).flatMap((person): Logo[] => {
      const spot = here.get(person.id);
      if (spot) return [{ person, zone: state.zone, across: share(spot.x, map.width), down: share(spot.y, map.height) }];
      // An NPC stays where a game master put it, in a zone the table left.
      const far = person.npc && state.places.find((one) => one.characterId === person.id && one.zone !== state.zone);
      if (!far) return [];
      const { width, height } = siteMap(far.zone);
      return [{ person, zone: far.zone, across: share(far.x, width), down: share(far.y, height) }];
    });
  }, [state, map, people, npcs]);

  async function lead(action: () => Promise<unknown>, done: string) {
    setError("");
    setBusy(true);
    try {
      await action();
      log("action", done);
      await changed();
      again();
    } catch (caught) {
      setError(caught instanceof Error && caught.message ? caught.message : "Changement impossible.");
    } finally {
      setBusy(false);
    }
  }

  if (missing) return <p className="hint">🗺️ La carte attend la mise à jour de la base (migration 0028).</p>;
  if (!state || !zone || !map) return <p className="empty" role="status">Chargement de la carte…</p>;

  const click = (one: MapPlace) => {
    const opening = openingOf(one);
    if (opening?.kind === "exit") {
      setPicked(opening.zone);
      setView("region");
    } else if (opening) enter(opening);
    else setPlace((before) => (before === one ? null : one));
  };
  const logo = ({ person }: Logo, style: CSSProperties) => (
    <span key={person.id} className={`phone-logo${person.npc ? " is-npc" : ""}${person.id === self?.id ? " is-self" : ""}`} style={style} role="img" aria-label={person.name} title={person.name}>
      <Portrait adapter={adapter} person={person} />
    </span>
  );
  /** The menu of a zone. Its Pokémon are for who went there; a game master knows them all. */
  const menu = (id: string, style?: CSSProperties) => {
    const visited = state.visited.includes(id);
    return (
      <MapMenu key={id} className="phone-menu" name={zoneName(id)} title={zoneLabel(id)} frame=".phone-region" style={style} onClose={() => setPicked(null)}>
        {id === zone && <p className="hint">📍 La table est ici.</p>}
        {master || visited ? <button type="button" className="secondary" onClick={() => pokedex({ zone: zoneName(id) })}>📕 Pokémon de la zone</button>
          : <p className="hint">La table n'y est pas encore allée.</p>}
        {master && id !== zone && (
          <>
            <button type="button" className="secondary" disabled={busy} onClick={() => void lead(() => adapter.setTableZone(table.id, id), `📍 « ${table.name} » : ${zoneLabel(id)}`)}>👥 Y mener la table</button>
            <label className="checkbox">
              <input type="checkbox" checked={visited} disabled={busy} onChange={(event) => { const next = event.target.checked; void lead(() => adapter.setZoneVisited(table.id, id, next), `🗺️ ${zoneLabel(id)} : ${next ? "déjà visitée" : "pas encore visitée"}`); }} />
              Déjà visitée
            </label>
          </>
        )}
      </MapMenu>
    );
  };
  // Some zones are kept out of the map of the region: a player knows of them once there.
  const box = ZONE_MAP.zones[zone];
  const outside = ZONES.filter(({ id }) => !ON_MAP.includes(id) && (master || id === zone || state.visited.includes(id)));
  return (
    <div className="phone-map">
      <div className="phone-map-bar">
        <div className="arena-tabs" role="tablist" aria-label="Carte">
          <button type="button" role="tab" className="secondary" aria-selected={view === "zone"} onClick={() => setView("zone")}>🏘️ Zone</button>
          <button type="button" role="tab" className="secondary" aria-selected={view === "region"} onClick={() => setView("region")}>🌍 Région</button>
        </div>
        {people.some((one) => one.npc) && <label className="checkbox"><input type="checkbox" checked={npcs} onChange={(event) => setNpcs(event.target.checked)} /> PNJ</label>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {view === "zone" ? (
        <>
          <h3>{zoneLabel(zone)}</h3>
          <MapZoom key={zone} className="phone-zone-room" label="Carte de la zone">
            <div className="phone-zone" style={{ "--w": map.width, "--h": map.height } as CSSProperties}>
              <MapGround map={map} season={seasonLetter()} />
              {table.clock != null && isNight(table.clock) && <div className="terrain-night" aria-hidden="true" />}
              {map.places.map((one, index) => (
                <button
                  key={index} type="button" className="phone-place" aria-label={one.name} title={one.name} aria-pressed={one === place}
                  style={placed((one.x + one.w / 2) / map.width, (one.y + one.h / 2) / map.height)} onClick={() => click(one)}
                >{one.emoji}</button>
              ))}
              {logos.filter((one) => one.zone === zone).map((one) => logo(one, placed(one.across, one.down)))}
            </div>
          </MapZoom>
          {place && <p className="phone-place-note" role="status"><strong>{place.emoji} {place.name}</strong>{place.note && <span className="terrain-note">{place.note}</span>}</p>}
        </>
      ) : (
        <>
          <MapZoom
            className="phone-region" label="Carte de la région" opening={REGION_WIDTH}
            focus={box && { x: (box[0] + box[2] / 2) / ZONE_MAP.width, y: (box[1] + box[3] / 2) / ZONE_MAP.height }}
            onClick={(event) => { if (!(event.target as Element).closest("button, .phone-menu")) setPicked(null); }}
          >
            <RegionFigure zones={ON_MAP} chosen={picked ?? zone} known={state.visited} named={[zone, ...(picked ? [picked] : []), ...logos.map((one) => one.zone)]} onPick={(id) => setPicked((before) => (before === id ? null : id))}>
              {logos.map((one) => {
                const spot = regionSpot(one.zone, one.across, one.down);
                return spot && logo(one, spot);
              })}
              {picked && ON_MAP.includes(picked) && menu(picked, besideZone(picked))}
            </RegionFigure>
          </MapZoom>
          {outside.length > 0 && (
            <div className="phone-outside">
              <span>Hors de la carte :</span>
              {outside.map(({ id }) => <button key={id} type="button" className="secondary" aria-pressed={picked === id} onClick={() => setPicked((before) => (before === id ? null : id))}>{zoneLabel(id)}{id === zone ? " 📍" : ""}</button>)}
              {picked && !ON_MAP.includes(picked) && menu(picked)}
            </div>
          )}
        </>
      )}
    </div>
  );
}
