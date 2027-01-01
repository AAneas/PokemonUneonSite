import { TILES, tileOfChar } from "./tiles";
import { checkSides, readZoneMap, type MapPlace, type ZoneMap } from "./zoneMap";

/**
 * The maps of the zones in the format of Tiled (https://www.mapeditor.org; DOCUMENT_CODAGE.md, S18): a layer of tiles « Sol », and two
 * layers of objects, « Lieux » and « Arrivées ». The tiles are those of a sheet of 8 columns, in the order of tiles.ts. A map made
 * in Tiled comes in too, whatever the size of its tiles: its tiles are known by their class (« herbe », « eau »…), else by their place
 * in the sheet.
 */

/** The side of a tile of the sheet, in pixels, and how many it has on a line: as src/map/paint.ts draws it. */
const SIDE = 16;
const COLUMNS = 8;
/** The file of the sheet, beside that of the map. */
export const SHEET_FILE = "tuiles-uneon.png";
/** No map weighs that much, in bytes: what is heavier is another file, picked by mistake. */
export const MAP_FILE_MAX = 5 * 1024 * 1024;
/** Tiled turns a tile with the four highest bits of its number. */
const TURNS = 0x1fffffff;

interface TiledProperty { name: string; type: string; value: unknown }
interface TiledObject { id: number; name: string; type: string; x: number; y: number; width: number; height: number; rotation: number; visible: boolean; point?: boolean; properties?: TiledProperty[] }

/** The map as Tiled reads it. */
export function toTiled(map: ZoneMap): object {
  const property = (name: string, value: string | boolean | undefined): TiledProperty[] => (value === undefined ? [] : [{ name, type: typeof value === "boolean" ? "bool" : "string", value }]);
  let id = 0;
  const object = (one: Omit<TiledObject, "id" | "rotation" | "visible">): TiledObject => ({ id: (id += 1), rotation: 0, visible: true, ...one });
  const places = map.places.map((place) => object({
    name: place.name, type: place.look, x: place.x * SIDE, y: place.y * SIDE, width: place.w * SIDE, height: place.h * SIDE,
    properties: [...property("emoji", place.emoji), ...property("note", place.note), ...property("ouvre", place.opens), ...property("obstacle", place.solid)],
  }));
  const arrivals = Object.entries(map.arrivals).map(([zone, spot]) => object({ name: zone, type: "arrivee", x: spot.x * SIDE + SIDE / 2, y: spot.y * SIDE + SIDE / 2, width: 0, height: 0, point: true }));
  const layer = { opacity: 1, visible: true, x: 0, y: 0 };
  return {
    type: "map", version: "1.10", tiledversion: "1.11.0", orientation: "orthogonal", renderorder: "right-down", infinite: false, compressionlevel: -1,
    width: map.width, height: map.height, tilewidth: SIDE, tileheight: SIDE, nextlayerid: 4, nextobjectid: id + 1,
    tilesets: [{
      firstgid: 1, name: "uneon", tilewidth: SIDE, tileheight: SIDE, margin: 0, spacing: 0, columns: COLUMNS, tilecount: Math.ceil(TILES.length / COLUMNS) * COLUMNS,
      image: SHEET_FILE, imagewidth: COLUMNS * SIDE, imageheight: Math.ceil(TILES.length / COLUMNS) * SIDE, tiles: TILES.map((tile, index) => ({ id: index, type: tile.id })),
    }],
    layers: [
      { ...layer, id: 1, name: "Sol", type: "tilelayer", width: map.width, height: map.height, data: map.rows.flatMap((row) => Array.from(row, (char) => TILES.indexOf(tileOfChar(char)!) + 1)) },
      { ...layer, id: 2, name: "Lieux", type: "objectgroup", draworder: "topdown", objects: places },
      { ...layer, id: 3, name: "Arrivées", type: "objectgroup", draworder: "topdown", objects: arrivals },
    ],
  };
}

type Raw = Record<string, unknown>;
const listOf = (value: unknown): Raw[] => (Array.isArray(value) ? value.filter((one): one is Raw => typeof one === "object" && one !== null) : []);
const numberOf = (value: unknown, otherwise = 0) => (typeof value === "number" && Number.isFinite(value) ? value : otherwise);

/** What a text in base 64 stands for, a character a byte; null when it is not one. */
function binary(text: string): string | null {
  try {
    return atob(text.trim());
  } catch {
    return null;
  }
}

/** The numbers of the tiles of a layer: in full, or in base 64. */
function numbersOf({ data, encoding, compression, chunks }: Raw): number[] {
  if (Array.isArray(data)) return data.map((one) => numberOf(one));
  if (chunks !== undefined) throw new Error("Cette carte est infinie : dans Tiled, décochez « Infinie » dans les propriétés de la carte.");
  const text = typeof data === "string" && encoding === "base64" && !compression ? binary(data) : null;
  if (text === null) throw new Error("Le format des calques de cette carte n'est pas lu : dans Tiled, choisissez « CSV » dans les propriétés de la carte.");
  const bytes = Uint8Array.from(text, (char) => char.charCodeAt(0));
  const view = new DataView(bytes.buffer);
  return Array.from({ length: Math.floor(bytes.length / 4) }, (_, index) => view.getUint32(index * 4, true));
}

/** The layers of a map, those of its groups too, from the lowest to the highest; not the hidden ones. */
const layersOf = (from: unknown): Raw[] => listOf(from).filter((layer) => layer.visible !== false).flatMap((layer) => (layer.type === "group" ? layersOf(layer.layers) : [layer]));

/** A map of a file: that of Tiled, else one written as the site keeps it. Throws, in the words of the user, what it cannot read. */
export function fromTiled(raw: unknown): ZoneMap {
  if (!raw || typeof raw !== "object") throw new Error("Ce fichier n'est pas une carte.");
  const file = raw as Raw;
  if (Array.isArray(file.rows)) return readZoneMap(file);
  if (!Array.isArray(file.layers)) throw new Error("Ce fichier n'est pas une carte de Tiled.");
  if (typeof file.orientation === "string" && file.orientation !== "orthogonal") throw new Error("Seules les cartes « orthogonales » de Tiled sont lues.");
  const [width, height] = [numberOf(file.width), numberOf(file.height)];
  checkSides(width, height);
  const [across, down] = [numberOf(file.tilewidth, SIDE) || SIDE, numberOf(file.tileheight, SIDE) || SIDE];
  const sheets = listOf(file.tilesets).map((sheet) => ({
    first: numberOf(sheet.firstgid, 1),
    classes: new Map(listOf(sheet.tiles).map((tile) => [numberOf(tile.id), String(tile.type ?? tile.class ?? "")])),
  })).sort((a, b) => b.first - a.first);
  const charOf = (number: number): string | null => {
    const gid = number & TURNS;
    const sheet = gid > 0 ? sheets.find((one) => one.first <= gid) : undefined;
    if (!sheet) return null;
    const named = sheet.classes.get(gid - sheet.first);
    return (TILES.find((tile) => tile.id === named) ?? TILES[gid - sheet.first])?.char ?? null;
  };
  const layers = layersOf(file.layers);
  const grounds = layers.filter((layer) => layer.type === "tilelayer");
  if (grounds.length === 0) throw new Error("Cette carte n'a aucun calque de tuiles.");
  const ground = Array.from({ length: width * height }, () => TILES[0].char);
  // The highest tile hides those under it.
  for (const layer of grounds) numbersOf(layer).forEach((number, index) => { const char = charOf(number); if (char !== null && index < ground.length) ground[index] = char; });

  const places: Raw[] = [];
  const arrivals: Raw = {};
  for (const object of layers.filter((layer) => layer.type === "objectgroup").flatMap((layer) => listOf(layer.objects))) {
    const look = String(object.type ?? object.class ?? "");
    // An object that is itself a tile is held by its bottom left corner.
    const [left, top] = [numberOf(object.x), numberOf(object.y) - (object.gid === undefined ? 0 : numberOf(object.height))];
    if (look === "arrivee") {
      arrivals[String(object.name ?? "")] = { x: Math.floor(left / across), y: Math.floor(top / down) };
      continue;
    }
    const said = new Map(listOf(object.properties).map((one) => [String(one.name), one.value]));
    const place: Record<keyof MapPlace, unknown> = {
      x: Math.round(left / across), y: Math.round(top / down), w: Math.max(1, Math.round(numberOf(object.width) / across)), h: Math.max(1, Math.round(numberOf(object.height) / down)),
      name: object.name, look, emoji: said.get("emoji"), note: said.get("note"), opens: said.get("ouvre"), solid: said.get("obstacle"),
    };
    places.push(place);
  }
  return readZoneMap({ rows: Array.from({ length: height }, (_, y) => ground.slice(y * width, (y + 1) * width).join("")), places, arrivals });
}
