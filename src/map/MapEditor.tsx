import { useDeferredValue, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { Dialog } from "../components/Dialog";
import { Required } from "../components/Required";
import type { GameAdapter } from "../data/gameAdapter";
import { siteMap } from "../data/maps";
import { NOTE_MOVED_ON, RpcError } from "../data/rpc";
import { seasonLetter } from "../data/seasonForms";
import { WORKSHOP_ZONE } from "../data/workshop";
import { loadShops } from "../data/zoneGoods";
import { CENTER_ZONES, isRoute, shopLabel, ZONES, zoneLabel, zoneName } from "../data/zoneNames";
import { addPlace, changePlace, lineBetween, paintSpots, rectangleOf, resizeMap, sameMap, sameTiles, type Side } from "../domain/map/editMap";
import { fromTiled, MAP_FILE_MAX, SHEET_FILE, toTiled } from "../domain/map/tiled";
import { TILES, tileOfId, type TileId } from "../domain/map/tiles";
import {
  grasslessWays, inside, LOOK_NAMES, MAP_MAX, openingOf, placeAt, PLACE_LOOKS, PLACE_NAME_MAX, PLACE_NOTE_MAX, PLACES_MAX, readZoneMap, sameSpot, type MapPlace, type PlaceLook, type ZoneMap,
} from "../domain/map/zoneMap";
import { ofName } from "../domain/words";
import { log } from "../logger";
import { saveFile } from "../saveFile";
import { decodeText, fileBytes } from "../scene/noteFile";
import type { MapSpot } from "../types";
import { paintSheet, paintTile } from "./paint";
import { MapGround, PixelCanvas } from "./PixelCanvas";
import { useMapScroll } from "./useMapScroll";
import "./map.css";

/**
 * The editor of the map of a zone, for the game masters of a table (DOCUMENT_CODAGE.md, S18): its ground, its places, where one comes
 * in. What they change is for their table only, even in the middle of a game. Each change can be taken back; nothing is sent until it
 * is saved. A map goes out to Tiled, and comes back from it.
 */

type Tool = "main" | "pinceau" | "rectangle" | "remplir" | "lieux" | "arrivees";
const TOOLS: ReadonlyArray<{ id: Tool; emoji: string; name: string; hint: string }> = [
  { id: "main", emoji: "✋", name: "Se déplacer sur la carte", hint: "Glissez la carte pour voir le reste." },
  { id: "pinceau", emoji: "🖌️", name: "Pinceau", hint: "Dessinez avec la tuile choisie." },
  { id: "rectangle", emoji: "▭", name: "Rectangle", hint: "Glissez d'un coin à l'autre." },
  { id: "remplir", emoji: "🪣", name: "Remplir", hint: "Un clic change toutes les tuiles pareilles qui se touchent." },
  { id: "lieux", emoji: "🏠", name: "Lieux", hint: "Cliquez sur un lieu pour le changer, glissez-le pour le déplacer." },
  { id: "arrivees", emoji: "🚩", name: "Arrivées", hint: "Choisissez d'où l'on vient, puis cliquez là où l'on arrive." },
];
const DRAWS: readonly Tool[] = ["pinceau", "rectangle", "remplir"];
const SIDES: ReadonlyArray<{ side: Side; name: string }> = [{ side: "haut", name: "en haut" }, { side: "bas", name: "en bas" }, { side: "gauche", name: "à gauche" }, { side: "droite", name: "à droite" }];

/** What a new place is at first: as the maps of the site draw it. */
const NEW_PLACES: Readonly<Record<PlaceLook, Pick<MapPlace, "w" | "h" | "emoji" | "name">>> = {
  maison: { w: 4, h: 4, emoji: "🏠", name: "Maison" }, centre: { w: 5, h: 5, emoji: "💖", name: "Centre Pokémon" }, magasin: { w: 5, h: 4, emoji: "🏪", name: "Magasin" },
  batiment: { w: 6, h: 5, emoji: "🏢", name: "Bâtiment" }, tente: { w: 3, h: 3, emoji: "⛺", name: "Tente" }, panneau: { w: 1, h: 1, emoji: "🪧", name: "Panneau" }, rien: { w: 1, h: 1, emoji: "📍", name: "Lieu" },
};
/** How many changes can be taken back. */
const HISTORY = 200;

const at = ({ x, y }: MapSpot) => ({ "--x": x, "--y": y }) as CSSProperties;
const lengthOf = (text: string) => Array.from(text).length;

/** A tile of the palette. */
function Swatch({ id }: { id: TileId }) {
  const pixels = useMemo(() => paintTile(id, seasonLetter()), [id]);
  return <PixelCanvas pixels={pixels} />;
}

/** One place of the map, as it is written. */
function PlaceForm({ place, map, openings, onChange, onDelete }: {
  place: MapPlace;
  map: ZoneMap;
  /** What a click on it may open. */
  openings: ReadonlyArray<{ value: string; name: string }>;
  onChange: (changes: Partial<MapPlace>) => void;
  onDelete: () => void;
}) {
  const note = lengthOf(place.note ?? "");
  const size = (key: "x" | "y" | "w" | "h", name: string, min: number, max: number) => (
    <label>{name}
      <input type="number" min={min} max={max} value={place[key]} onChange={(event) => { const value = Number(event.target.value); if (event.target.value !== "" && Number.isInteger(value)) onChange({ [key]: value }); }} />
    </label>
  );
  return (
    <div className="map-place-form" role="group" aria-label={`Lieu : ${place.name}`}>
      <label>Nom <Required /><input type="text" required value={place.name} aria-invalid={!place.name.trim() || lengthOf(place.name) > PLACE_NAME_MAX} onChange={(event) => onChange({ name: event.target.value })} /></label>
      <label>Emoji<input type="text" value={place.emoji} onChange={(event) => onChange({ emoji: event.target.value })} /></label>
      <label>Aspect
        <select value={place.look} onChange={(event) => onChange({ look: event.target.value as PlaceLook, solid: undefined })}>
          {PLACE_LOOKS.map((look) => <option key={look} value={look}>{LOOK_NAMES[look]}</option>)}
        </select>
      </label>
      {place.look === "rien" && <label className="checkbox"><input type="checkbox" checked={place.solid === true} onChange={(event) => onChange({ solid: event.target.checked || undefined })} />Personne n'y marche</label>}
      <label>Un clic ouvre
        <select value={place.opens ?? ""} onChange={(event) => onChange({ opens: event.target.value || undefined })}>
          <option value="">sa description</option>
          {openings.map(({ value, name }) => <option key={value} value={value}>{name}</option>)}
        </select>
      </label>
      <label>Description<textarea rows={3} value={place.note ?? ""} onChange={(event) => onChange({ note: event.target.value || undefined })} /></label>
      {note > PLACE_NOTE_MAX && <p className="error">{note} caractères : {PLACE_NOTE_MAX} au plus.</p>}
      <div className="map-place-size">
        {size("x", "Colonne", 0, map.width - place.w)}{size("y", "Ligne", 0, map.height - place.h)}{size("w", "Largeur", 1, map.width)}{size("h", "Hauteur", 1, map.height)}
      </div>
      <button type="button" className="secondary" onClick={onDelete}>🗑️ Supprimer ce lieu</button>
    </div>
  );
}

export default function MapEditor({ adapter, tableId, zone, map: first, version: firstVersion, onSaved, onClose }: {
  adapter: GameAdapter;
  tableId: string;
  zone: string;
  /** The map as the table has it now, and its version. */
  map: ZoneMap;
  version: number;
  onSaved: (version: number, map: ZoneMap) => void;
  onClose: () => void;
}) {
  const [map, setMap] = useState(first);
  const [past, setPast] = useState<ZoneMap[]>([]);
  const [future, setFuture] = useState<ZoneMap[]>([]);
  /** The map as last saved, or as it was opened. */
  const [kept, setKept] = useState(first);
  const [version, setVersion] = useState(firstVersion);
  const [tool, setTool] = useState<Tool>("main");
  const [tile, setTile] = useState<TileId>("herbe");
  const [selected, setSelected] = useState<number | null>(null);
  const [adding, setAdding] = useState<PlaceLook | null>(null);
  const [from, setFrom] = useState("");
  const [over, setOver] = useState<MapSpot | null>(null);
  const [corner, setCorner] = useState<MapSpot | null>(null);
  const [shops, setShops] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  /** Another game master saved this map meanwhile: theirs. */
  const [theirs, setTheirs] = useState<{ version: number; map: ZoneMap } | null>(null);
  const view = useRef<HTMLDivElement>(null);
  const ground = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const hand = useMapScroll(view, { spot: null, columns: map.width, scene: zone });
  useEffect(() => {
    let current = true;
    loadShops().then((found) => { if (current) setShops(found[zone]?.shops.map(({ name }) => name) ?? []); }, () => undefined);
    return () => { current = false; };
  }, [zone]);

  const dirty = !sameMap(map, kept);
  /** What one gesture, or one field being written, changed already: it is taken back at once. */
  const gesture = useRef("");
  const change = (next: ZoneMap, name = "") => {
    setNotice("");
    if (next === map) return;
    if (!name || gesture.current !== name) {
      setPast((before) => [...before, map].slice(-HISTORY));
      setFuture([]);
    }
    gesture.current = name;
    setMap(next);
  };
  const travel = (back: boolean) => {
    const [source, target] = back ? [past, setFuture] as const : [future, setPast] as const;
    const next = source[source.length - 1];
    if (!next) return;
    gesture.current = "";
    target((before) => [...before, map]);
    (back ? setPast : setFuture)((before) => before.slice(0, -1));
    setMap(next);
    setSelected(null);
  };

  // ——— The pointer on the map ———
  const spotOf = (event: PointerEvent): MapSpot | null => {
    const box = ground.current?.getBoundingClientRect();
    if (!box?.width) return null;
    const spot = { x: Math.floor(((event.clientX - box.left) / box.width) * map.width), y: Math.floor(((event.clientY - box.top) / box.height) * map.height) };
    return inside(map, spot) ? spot : null;
  };
  /** What the pointer holds: the last tile drawn, or a place and where it is held. */
  const held = useRef<{ last: MapSpot; place?: number; dx: number; dy: number } | null>(null);
  const strokes = useRef(0);
  const { char } = tileOfId(tile);
  const down = (event: PointerEvent<HTMLDivElement>) => {
    const spot = spotOf(event);
    if (!spot || event.button !== 0 || tool === "main") return;
    setError("");
    strokes.current += 1;
    if (tool === "remplir") change(paintSpots(map, sameTiles(map, spot), char));
    else if (tool === "arrivees") change(map.arrivals[from] && sameSpot(map.arrivals[from], spot) ? map : { ...map, arrivals: { ...map.arrivals, [from]: spot } });
    else if (tool === "lieux") {
      const index = map.places.indexOf(placeAt(map, spot)!);
      if (adding) {
        const { w, h, ...said } = NEW_PLACES[adding];
        const next = addPlace(map, { ...said, w, h, x: spot.x - Math.floor((w - 1) / 2), y: spot.y - Math.floor((h - 1) / 2), look: adding, ...(adding === "centre" && CENTER_ZONES.includes(zone) ? { opens: "centre" } : {}) });
        if (next === map) setError(`Une carte a ${PLACES_MAX} lieux au plus.`);
        else setSelected(map.places.length);
        change(next);
        setAdding(null);
        return;
      }
      setSelected(index < 0 ? null : index);
      if (index < 0) return;
      held.current = { last: spot, place: index, dx: spot.x - map.places[index].x, dy: spot.y - map.places[index].y };
    } else {
      held.current = { last: spot, dx: 0, dy: 0 };
      if (tool === "rectangle") setCorner(spot);
      else change(paintSpots(map, [spot], char), `trait ${strokes.current}`);
    }
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const spot = spotOf(event);
    if (spot === null ? over !== null : !over || !sameSpot(spot, over)) setOver(spot);
    const now = held.current;
    if (!spot || !now || sameSpot(spot, now.last)) return;
    if (now.place !== undefined) change(changePlace(map, now.place, { x: spot.x - now.dx, y: spot.y - now.dy }), `lieu ${strokes.current}`);
    else if (tool === "pinceau") change(paintSpots(map, lineBetween(now.last, spot), char), `trait ${strokes.current}`);
    held.current = { ...now, last: spot };
  };
  const up = () => {
    if (corner && held.current) change(paintSpots(map, rectangleOf(corner, held.current.last), char));
    held.current = null;
    setCorner(null);
  };
  const shortcut = (event: KeyboardEvent) => {
    // In a field, they are those of its text.
    if (!(event.ctrlKey || event.metaKey) || (event.target as Element).closest("input, textarea")) return;
    const key = event.key.toLowerCase();
    if (key !== "z" && key !== "y") return;
    event.preventDefault();
    travel(key === "z" && !event.shiftKey);
  };

  // ——— Saving, files ———
  const wrong = map.places.findIndex((place) => !place.name.trim() || lengthOf(place.name) > PLACE_NAME_MAX || lengthOf(place.note ?? "") > PLACE_NOTE_MAX);
  async function save(onto = version) {
    if (wrong >= 0) {
      setTool("lieux");
      setSelected(wrong);
      setError(`Un lieu a un nom de ${PLACE_NAME_MAX} caractères au plus, et une description de ${PLACE_NOTE_MAX}.`);
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const next = readZoneMap(map);
      // As the site has it: the table then follows what the site corrects.
      const saved = await adapter.saveZoneMap(tableId, zone, sameMap(next, siteMap(zone)) ? null : next, onto);
      log("action", `🗺️ Carte enregistrée : ${zoneLabel(zone)}`);
      setVersion(saved.version);
      setMap(next);
      setKept(next);
      setTheirs(null);
      setNotice("Carte enregistrée pour cette table.");
      onSaved(saved.version, next);
    } catch (caught) {
      if (caught instanceof RpcError && caught.code === NOTE_MOVED_ON) {
        try {
          const found = await adapter.zoneMap(tableId, zone);
          setTheirs({ version: found.version, map: found.map === null ? siteMap(zone) : readZoneMap(found.map) });
        } catch {
          setError(caught.message);
        }
      } else setError(caught instanceof Error ? caught.message : "Enregistrement impossible.");
    } finally {
      setBusy(false);
    }
  }
  const takeTheirs = () => {
    if (!theirs) return;
    change(theirs.map);
    setKept(theirs.map);
    setVersion(theirs.version);
    setTheirs(null);
  };
  async function load(chosen: File | undefined) {
    if (file.current) file.current.value = "";
    if (!chosen) return;
    setError("");
    try {
      if (chosen.size > MAP_FILE_MAX) throw new Error("Ce fichier est trop lourd pour être une carte.");
      const text = decodeText(await fileBytes(chosen));
      let raw: unknown;
      try {
        raw = JSON.parse(text);
      } catch {
        throw new Error("Ce fichier n'est pas une carte : dans Tiled, exportez-la en JSON.");
      }
      change(fromTiled(raw));
      setSelected(null);
      setNotice(`« ${chosen.name} » est lue : enregistrez-la pour que la table la voie.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Fichier illisible.");
    }
  }
  const saveSheet = () => {
    const { width, height, data } = paintSheet(seasonLetter());
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d")?.putImageData(new ImageData(new Uint8ClampedArray(data.buffer), width, height), 0, 0);
    canvas.toBlob((image) => { void image?.arrayBuffer().then((bytes) => saveFile({ name: SHEET_FILE, type: "image/png", content: new Uint8Array(bytes) })); });
  };
  const close = () => { if (!dirty || window.confirm("Fermer sans enregistrer ce que vous avez changé sur cette carte ?")) onClose(); };

  const place = selected === null ? undefined : map.places[selected];
  const openings = useMemo(() => {
    const known = [
      ...(CENTER_ZONES.includes(zone) ? [{ value: "centre", name: "le Centre Pokémon" }] : []),
      ...shops.map((name) => ({ value: `magasin:${name}`, name: `le magasin « ${shopLabel(name)} »` })),
      ...(zone === WORKSHOP_ZONE ? [{ value: "atelier", name: "l'atelier" }] : []),
      ...ZONES.filter(({ id }) => id !== zone).map(({ id }) => ({ value: `sortie:${id}`, name: `une sortie vers ${zoneLabel(id)}` })),
    ];
    // What a file says stays, even if this zone does not have it.
    return place?.opens && openingOf(place) && !known.some(({ value }) => value === place.opens) ? [{ value: place.opens, name: place.opens }, ...known] : known;
  }, [zone, shops, place]);
  const preview = corner && over ? { x: Math.min(corner.x, over.x), y: Math.min(corner.y, over.y), w: Math.abs(corner.x - over.x) + 1, h: Math.abs(corner.y - over.y) + 1 } : over && DRAWS.includes(tool) ? { ...over, w: 1, h: 1 } : null;
  // A Route bars every way between its exits with tall grass: what is missing is told, not refused.
  const drawn = useDeferredValue(map);
  const ways = useMemo(() => (isRoute(zone) ? grasslessWays(drawn) : []), [zone, drawn]);
  const origins = ["", ...Object.keys(map.arrivals).filter((id) => id !== "")];
  const originName = (id: string) => (id === "" ? "n'importe où" : zoneLabel(id));
  return (
    <Dialog className="map-editor" titleId="map-editor-title" title={`✏️ Carte : ${zoneLabel(zone)}`} aside={<span className="hint">{map.width} × {map.height} tuiles</span>} busy={busy} onClose={close}>
      <div className="panel map-editor-all" onKeyDown={shortcut}>
        <div className="map-tools">
          <div className="map-tool-choice" role="group" aria-label="Outils">
            {TOOLS.map(({ id, emoji, name }) => (
              <button key={id} type="button" className="secondary" aria-label={name} title={name} aria-pressed={tool === id} onClick={() => { setTool(id); setAdding(null); }}>{emoji}</button>
            ))}
          </div>
          <div className="map-tool-choice">
            <button type="button" className="secondary" aria-label="Annuler" title="Annuler (Ctrl + Z)" disabled={past.length === 0} onClick={() => travel(true)}>↶</button>
            <button type="button" className="secondary" aria-label="Rétablir" title="Rétablir (Ctrl + Y)" disabled={future.length === 0} onClick={() => travel(false)}>↷</button>
          </div>
          <details className="map-size">
            <summary>📐 Taille</summary>
            <div>
              {SIDES.map(({ side, name }) => (
                <p key={side}><span>Une ligne {name}</span>
                  <button type="button" className="secondary" aria-label={`Retirer une ligne ${name}`} title="Retirer" disabled={resizeMap(map, side, -1) === map} onClick={() => change(resizeMap(map, side, -1))}>−</button>
                  <button type="button" className="secondary" aria-label={`Ajouter une ligne ${name}`} title="Ajouter" disabled={(side === "haut" || side === "bas" ? map.height : map.width) >= MAP_MAX} onClick={() => change(resizeMap(map, side, 1))}>+</button>
                </p>
              ))}
            </div>
          </details>
          <span className="hint">{adding ? `Cliquez là où mettre : ${LOOK_NAMES[adding]}.` : TOOLS.find(({ id }) => id === tool)?.hint}</span>
        </div>
        <div className="map-editor-body">
          <div className="map-side">
            {tool === "main" && (
              <ul className="map-help">
                {TOOLS.slice(1).map(({ id, emoji, name, hint }) => <li key={id}><button type="button" className="link-button" onClick={() => setTool(id)}>{emoji} {name}</button><span>{hint}</span></li>)}
              </ul>
            )}
            {DRAWS.includes(tool) && (
              <div className="map-palette" role="group" aria-label="Tuiles">
                {TILES.map(({ id, name, solid }) => (
                  <button key={id} type="button" aria-label={name} title={`${name}${solid ? " (on n'y marche pas)" : ""}`} aria-pressed={tile === id} onClick={() => setTile(id)}><Swatch id={id} /></button>
                ))}
                <p>{tileOfId(tile).name}{tileOfId(tile).solid && <small> — on n'y marche pas</small>}</p>
              </div>
            )}
            {tool === "lieux" && (
              <>
                <div className="map-add" role="group" aria-label="Ajouter un lieu">
                  {PLACE_LOOKS.map((look) => (
                    <button key={look} type="button" className="secondary" aria-pressed={adding === look} title={`Ajouter : ${LOOK_NAMES[look]}`} onClick={() => setAdding(adding === look ? null : look)}>➕ {LOOK_NAMES[look]}</button>
                  ))}
                </div>
                <label className="map-list">Lieu
                  <select value={selected ?? ""} onChange={(event) => setSelected(event.target.value === "" ? null : Number(event.target.value))}>
                    <option value="">{map.places.length === 0 ? "aucun" : `${map.places.length} sur cette carte`}</option>
                    {map.places.map((one, index) => <option key={index} value={index}>{one.emoji} {one.name}</option>)}
                  </select>
                </label>
                {place && selected !== null && (
                  <PlaceForm
                    key={selected} place={place} map={map} openings={openings}
                    onChange={(changes) => change(changePlace(map, selected, changes), `champ ${selected} ${Object.keys(changes)[0]}`)}
                    onDelete={() => { change(changePlace(map, selected, null)); setSelected(null); }}
                  />
                )}
              </>
            )}
            {tool === "arrivees" && (
              <div className="map-arrivals">
                <label>On vient de
                  <select value={from} onChange={(event) => setFrom(event.target.value)}>
                    <option value="">n'importe où</option>
                    {ZONES.filter(({ id }) => id !== zone).map(({ id }) => <option key={id} value={id}>{zoneLabel(id)}</option>)}
                  </select>
                </label>
                <ul>
                  {origins.filter((id) => map.arrivals[id]).map((id) => (
                    <li key={id}>
                      <button type="button" className="link-button" onClick={() => setFrom(id)}>🚩 {originName(id)}</button>
                      <button type="button" className="link-button" aria-label={`Retirer l'arrivée : ${originName(id)}`} title="Retirer" onClick={() => { const { [id]: _gone, ...others } = map.arrivals; change({ ...map, arrivals: others }); }}>✕</button>
                    </li>
                  ))}
                </ul>
                {!map.arrivals[""] && <p className="hint">Sans « n'importe où », on arrive au milieu de la carte.</p>}
              </div>
            )}
          </div>
          <div className="terrain-stage" style={{ "--w": map.width, "--h": map.height } as CSSProperties}>
            <div ref={view} className="terrain-view" tabIndex={0} role="group" aria-label={`Carte ${ofName(zoneName(zone))}`} {...(tool === "main" ? hand.handlers : {})}>
              <div ref={ground} className="terrain-ground" data-tool={tool} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => setOver(null)}>
                <MapGround map={map} season={seasonLetter()} />
                <div className="map-grid" aria-hidden="true" />
                {map.places.map((one, index) => (
                  <span key={index} className="map-place" aria-hidden="true" data-selected={(tool === "lieux" && index === selected) || undefined} style={{ ...at(one), "--pw": one.w, "--ph": one.h } as CSSProperties}>
                    <span>{one.emoji} {one.name}</span>
                  </span>
                ))}
                {tool === "arrivees" && Object.entries(map.arrivals).map(([id, spot]) => (
                  <span key={id} className="map-flag" aria-hidden="true" data-selected={id === from || undefined} style={at(spot)}>🚩<span>{originName(id)}</span></span>
                ))}
                {preview && <span className="map-preview" aria-hidden="true" style={{ ...at(preview), "--pw": preview.w, "--ph": preview.h } as CSSProperties} />}
              </div>
            </div>
          </div>
        </div>
        {ways.length > 0 && (
          <p className="hint">⚠️ Sans traverser de hautes herbes, on va {ways.map(([from, to]) => `de « ${zoneName(from)} » à « ${zoneName(to)} »`).join(", ")} : la rencontre obligatoire de la Route s'évite.</p>
        )}
        {theirs && (
          <div className="map-theirs" role="alert">
            <p>Un autre meneur a enregistré cette carte pendant que vous la changiez.</p>
            <button type="button" className="secondary" onClick={takeTheirs}>Prendre la sienne</button>
            <button type="button" className="secondary" disabled={busy} onClick={() => void save(theirs.version)}>La remplacer par la mienne</button>
          </div>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        {notice && <p className="map-notice" role="status">{notice}</p>}
        <div className="map-editor-actions">
          <button type="button" className="primary" disabled={busy || !dirty} onClick={() => void save()}>💾 Enregistrer pour cette table</button>
          <button type="button" className="secondary" disabled={sameMap(map, siteMap(zone))} onClick={() => { change(siteMap(zone)); setSelected(null); }}>↺ Carte du site</button>
          <span className="map-files">
            <button type="button" className="secondary" title="Un fichier pour l'éditeur Tiled (mapeditor.org)" onClick={() => saveFile({ name: `carte-${zone}.tmj`, type: "application/json", content: JSON.stringify(toTiled(map)) })}>📤 Exporter vers Tiled</button>
            <button type="button" className="secondary" title={`L'image des tuiles, à mettre dans le même dossier que la carte : ${SHEET_FILE}`} onClick={saveSheet}>🖼️ Tuiles pour Tiled</button>
            <button type="button" className="secondary" title="Une carte de Tiled, en JSON" onClick={() => file.current?.click()}>📥 Importer</button>
            <input ref={file} type="file" accept=".tmj,.json,application/json" hidden aria-label="Carte à importer" onChange={(event) => void load(event.target.files?.[0])} />
          </span>
        </div>
      </div>
    </Dialog>
  );
}
