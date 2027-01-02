import { useEffect, type CSSProperties, type ReactNode } from "react";
import zoneMapData from "../data/zoneMap.json";
import zoneData from "../data/zones.json";
import { contrast } from "../palette";
import { ofName } from "../domain/words";

/** The zones of Uneon, in the order of the journey. */
export const MAP_ZONES = zoneData as Array<{ id: string; name: string; emoji: string; kind: string }>;

/**
 * Where each zone of Uneon lies on the illustrated map of the region (the Drive image given on 26/12/2026, the one
 * of DOCUMENT_CODAGE): a box in pixels of that image, [left, top, width, height], drawn by the author on a capture of
 * the map (26/12/2026), and the colour of its frame and of its area: the one the author drew it in, or the one they
 * asked for instead ("rainbow" for the Bourg Saint Fines-Herbes; "plante-eau-feu" for the Coin Plante-au-feu, green,
 * blue then red from left to right, demand of 27/12/2026); the Épave Enture is hidden from the map. A fifth number turns the box around its centre, in degrees: the Canal
 * Terre follows the canal, across the map (demand of 27/12/2026), behind the other zones.
 */
export type ZoneBox = [number, number, number, number] | [number, number, number, number, number];
export const ZONE_MAP = zoneMapData as unknown as {
  image: string; width: number; height: number;
  zones: Record<string, ZoneBox>;
  colors: Record<string, string>;
};

/** The identifier of the zone named `name` (a habitat of the Pokédex), when the map frames it. */
export function mapZoneId(name: string): string | undefined {
  const zone = MAP_ZONES.find((item) => item.name === name);
  return zone && ZONE_MAP.zones[zone.id] ? zone.id : undefined;
}

/**
 * The name of a zone on the map, in the colour of its frame on black (demand of 27/12/2026); on white when that colour
 * reads badly on black (a contrast under 4.5, as the texts of the site). A rainbow zone: a line in the rainbow under it.
 */
export function zoneLabelClass(color: string | undefined): string {
  if (color === "rainbow") return "region-map-label rainbow";
  if (color === TRIO) return "region-map-label trio";
  return color && contrast(color, "#000000") < 4.5 ? "region-map-label on-light" : "region-map-label";
}

/** The colours of the Coin Plante-au-feu: a frame green, blue then red, as the three types of its name. */
const TRIO = "plante-eau-feu";

/**
 * The name of a zone on its label. The Coin Plante-au-feu: « Plante » in green, « au » in blue, « feu » in red, the
 * rest in white (demand of 27/12/2026).
 */
function ZoneName({ name, color }: { name: string | undefined; color: string | undefined }) {
  const parts = color === TRIO ? name?.match(/^(.*?)Plante-au-feu$/) : null;
  if (!parts) return <>{name}</>;
  return <>{parts[1]}<span className="trio-plante">Plante</span>-<span className="trio-eau">au</span>-<span className="trio-feu">feu</span></>;
}

/** A Pokémon drawn in a zone of the map: its emoji or its artwork, as the spoiler mode wants. */
export interface MapDweller {
  key: string;
  name: string;
  picture: ReactNode;
}

/**
 * The smallest pictures in a zone, in pixels of the map; 2 px between two of them. The largest: almost the whole frame
 * (demand of 27/12/2026), the picture staying the small one (`thumbnail`).
 */
const DWELLER_MIN = 16;

/**
 * The size of the pictures of `count` Pokémon in a zone framed by `box`, in pixels of the map: the largest that lets
 * them all in. When even the smallest do not, as many as hold, the last place telling how many are left (« +N »).
 * `columns` and `rows`: how they are laid out, for the stylesheet to keep them whole inside the frame.
 */
export function dwellerLayout(box: ZoneBox, count: number): { size: number; shown: number; columns: number; rows: number } {
  const across = (size: number) => Math.max(1, Math.floor((box[2] - 4) / (size + 2)));
  const down = (size: number) => Math.max(1, Math.floor((box[3] - 4) / (size + 2)));
  const place = (size: number, shown: number, items: number) => {
    const columns = Math.max(1, Math.min(items, across(size)));
    return { size, shown, columns, rows: Math.max(1, Math.ceil(items / columns)) };
  };
  const largest = Math.max(DWELLER_MIN, Math.min(box[2], box[3]) - 6);
  for (let size = largest; size >= DWELLER_MIN; size -= 2) {
    if (across(size) * down(size) >= count) return place(size, count, count);
  }
  const room = across(DWELLER_MIN) * down(DWELLER_MIN);
  const shown = Math.max(0, room - 1);
  return place(DWELLER_MIN, shown, shown + 1);
}

/**
 * The side of the pictures, for the stylesheet: the size chosen in pixels of the map, as large as the map is shown, but
 * never more than the frame holds once its border is taken away (`--frame-loss`), so that no picture is cut.
 */
function dwellerSide(box: ZoneBox, { size, columns, rows }: { size: number; columns: number; rows: number }): string {
  const ofMap = (value: number) => `100cqi * ${value} / ${ZONE_MAP.width}`;
  return `max(4px, min(calc(${ofMap(size)}), calc((${ofMap(box[2])} - var(--frame-loss)) / ${columns} - 2px), calc((${ofMap(box[3])} - var(--frame-loss)) / ${rows} - 2px)))`;
}

/** The side of the map a zone is near, where a name in the middle of its frame would go out of a small map. */
const edgeOf = ([left, , width]: ZoneBox) => {
  const middle = (left + width / 2) / ZONE_MAP.width;
  return middle < 0.25 ? "left" : middle > 0.75 ? "right" : undefined;
};

const percent = (value: number, total: number) => `${(value / total) * 100}%`;

/** Where a point of a zone is on the map: `across` and `down`, from 0 to 1, say where it is in the frame of the zone. Null: not on the map. */
export function regionSpot(zone: string, across: number, down: number): { left: string; top: string } | null {
  const box = ZONE_MAP.zones[zone];
  if (!box) return null;
  const [left, top, width, height, turn = 0] = box;
  const [cos, sin] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)];
  const [x, y] = [(across - 0.5) * width, (down - 0.5) * height];
  return { left: percent(left + width / 2 + x * cos - y * sin, ZONE_MAP.width), top: percent(top + height / 2 + x * sin + y * cos, ZONE_MAP.height) };
}

/** Beside the frame of a zone, toward the middle of the map: where its menu opens. A zone turned around its centre: from there. */
export function besideZone(zone: string): CSSProperties {
  const [left, top, width, height, turn] = ZONE_MAP.zones[zone];
  const [middle, turned] = [{ x: left + width / 2, y: top + height / 2 }, Boolean(turn)];
  const across = percent(middle.x < ZONE_MAP.width / 2 ? (turned ? middle.x : left + width) : ZONE_MAP.width - (turned ? middle.x : left), ZONE_MAP.width);
  const down = percent(middle.y < ZONE_MAP.height / 2 ? (turned ? middle.y : top) : ZONE_MAP.height - (turned ? middle.y : top + height), ZONE_MAP.height);
  return { [middle.x < ZONE_MAP.width / 2 ? "left" : "right"]: across, [middle.y < ZONE_MAP.height / 2 ? "top" : "bottom"]: down };
}

/** When every zone has its name at once, these names stand elsewhere than over their frame: they would hide, or be hidden by, others. */
const NAME_PLACES: Readonly<Record<string, "right" | "below" | "inside" | "end">> = { R1: "right", R2: "below", D3: "inside", R5: "end" };

interface FigureProps {
  /** The identifiers of the zones framed. */
  zones: string[];
  dwellers?: Record<string, MapDweller[]>;
  grayOthers?: boolean;
  chosen?: string;
  /** Each zone is then a button (the map of the Smartphone). */
  onPick?: (zone: string) => void;
  /** With `onPick`: those the table knows; the others have a lighter frame. */
  known?: readonly string[];
  /** With `onPick`: those whose frame and name always show; the others show theirs under the pointer, or when the keyboard reaches them. */
  named?: readonly string[];
  /** What is drawn over the map. */
  children?: ReactNode;
}

/**
 * The map of the region, with the zones of `zones` framed in their colour, and the Pokémon of `dwellers` drawn in them.
 * With `grayOthers`, the other zones are greyed. `chosen` is framed more boldly.
 */
export function RegionFigure({ zones, dwellers, grayOthers = false, chosen, onPick, known, named, children }: FigureProps) {
  const place = (box: ZoneBox): CSSProperties => ({
    left: percent(box[0], ZONE_MAP.width), top: percent(box[1], ZONE_MAP.height),
    width: percent(box[2], ZONE_MAP.width), height: percent(box[3], ZONE_MAP.height),
    ...(box[4] ? { "--zone-turn": `${box[4]}deg` } as CSSProperties : {}),
  });
  const turned = (id: string) => (ZONE_MAP.zones[id]?.[4] ? " turned" : "");
  // A turned zone is drawn first: behind the others.
  const behindFirst = (ids: string[]) => [...ids].sort((a, b) => Number(Boolean(ZONE_MAP.zones[b]?.[4])) - Number(Boolean(ZONE_MAP.zones[a]?.[4])));
  const nameOf = (id: string) => MAP_ZONES.find((item) => item.id === id)?.name;
  const absent = grayOthers ? Object.keys(ZONE_MAP.zones).filter((id) => !zones.includes(id)) : [];
  const drawn = behindFirst([...absent, ...zones]);
  return (
    <figure className="region-map-figure">
      <img
        src={`https://drive.google.com/thumbnail?id=${ZONE_MAP.image}&sz=w1000`}
        alt="Carte de la région d'Uneon"
        referrerPolicy="no-referrer"
        width={ZONE_MAP.width}
        height={ZONE_MAP.height}
      />
      {drawn.map((id) => {
        const box = ZONE_MAP.zones[id];
        if (!box) return null;
        if (!zones.includes(id)) {
          // Where the Pokémon is not: greyed, without a frame (demand of 27/12/2026).
          return (
            <span key={id} className={`region-map-zone absent${turned(id)}`} title={nameOf(id)} style={place(box)}>
              <span className="region-map-label on-light">{nameOf(id)}</span>
            </span>
          );
        }
        const color = ZONE_MAP.colors[id];
        const name = nameOf(id);
        const here = dwellers?.[id] ?? [];
        const layout = dwellerLayout(box, here.length);
        const { shown } = layout;
        const look = {
          className: `region-map-zone${color === "rainbow" ? " rainbow" : color === TRIO ? " trio" : ""}${id === chosen ? " chosen" : ""}${turned(id)}`,
          title: name,
          style: { ...place(box), ...(color && color !== "rainbow" && color !== TRIO ? { "--zone-color": color } as CSSProperties : {}) },
        };
        const label = <span className={zoneLabelClass(color)}><ZoneName name={name} color={color} /></span>;
        if (onPick) {
          return (
            <button key={id} type="button" {...look} aria-label={name} aria-pressed={id === chosen} data-unknown={(known && !known.includes(id)) || undefined} data-quiet={(named && !named.includes(id)) || undefined} data-name={NAME_PLACES[id]} data-edge={edgeOf(box)} onClick={() => onPick(id)}>{label}</button>
          );
        }
        return (
          <span key={id} {...look}>
            {label}
            {here.length > 0 && (
              <span
                className="region-map-dwellers"
                role="list"
                aria-label={`Pokémon ${ofName(name ?? "cette zone")}`}
                style={{ "--map-icon": dwellerSide(box, layout) } as CSSProperties}
              >
                {here.slice(0, shown).map((dweller) => (
                  <span key={dweller.key} className="region-map-dweller" role="listitem" aria-label={dweller.name} title={dweller.name}>
                    {dweller.picture}
                  </span>
                ))}
                {shown < here.length && (
                  <span className="region-map-more" role="listitem" title={here.slice(shown).map((dweller) => dweller.name).join(", ")}>
                    +{here.length - shown}
                  </span>
                )}
              </span>
            )}
          </span>
        );
      })}
      {children}
    </figure>
  );
}

/** The map of the region over the page. A click anywhere, or Échap, closes it. */
export function RegionMap({ label, onClose, ...figure }: Omit<FigureProps, "onPick" | "known" | "named" | "children"> & {
  /** What the map shows, for screen readers: « Carte de la région : … ». */
  label: string;
  onClose: () => void;
}) {
  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [onClose]);
  return (
    <div className="artwork-zoom region-map" role="dialog" aria-modal="true" aria-label={`Carte de la région : ${label}`} onClick={onClose}>
      <RegionFigure {...figure} />
    </div>
  );
}
