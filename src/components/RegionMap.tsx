import { useEffect, type CSSProperties, type ReactNode } from "react";
import zoneMapData from "../data/zoneMap.json";
import zoneData from "../data/zones.json";
import { contrast } from "../palette";

/** The zones of Uneon, in the order of the journey. */
export const MAP_ZONES = zoneData as Array<{ id: string; name: string; emoji: string; kind: string }>;

/**
 * Where each zone of Uneon lies on the illustrated map of the region (the Drive image given on 26/12/2026, the one
 * of DOCUMENT_CODAGE): a box in pixels of that image, [left, top, width, height], drawn by the author on a capture of
 * the map (26/12/2026), and the colour of its frame and of its area: the one the author drew it in, or the one they
 * asked for instead ("rainbow" for the Bourg Saint Fines-Herbes). The Coin Plante-au-feu keeps the colour of the
 * site; the Épave Enture is hidden from the map.
 */
export const ZONE_MAP = zoneMapData as unknown as {
  image: string; width: number; height: number;
  zones: Record<string, [number, number, number, number]>;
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
  return color && contrast(color, "#000000") < 4.5 ? "region-map-label on-light" : "region-map-label";
}

/** A Pokémon drawn in a zone of the map: its emoji or its artwork, as the spoiler mode wants. */
export interface MapDweller {
  key: string;
  name: string;
  picture: ReactNode;
}

/** The largest and the smallest pictures in a zone, in pixels of the map; 2 px between two of them. */
const DWELLER_MAX = 44;
const DWELLER_MIN = 16;

/**
 * The size of the pictures of `count` Pokémon in a zone framed by `box`, in pixels of the map: the largest that lets
 * them all in. When even the smallest do not, as many as hold, the last place telling how many are left (« +N »).
 */
export function dwellerLayout(box: [number, number, number, number], count: number): { size: number; shown: number } {
  const fit = (size: number) => Math.floor((box[2] - 4) / (size + 2)) * Math.floor((box[3] - 4) / (size + 2));
  for (let size = DWELLER_MAX; size >= DWELLER_MIN; size -= 2) {
    if (fit(size) >= count) return { size, shown: count };
  }
  return { size: DWELLER_MIN, shown: Math.max(0, fit(DWELLER_MIN) - 1) };
}

/**
 * The map of the region, with the zones of `zones` framed in their colour, and the Pokémon of `dwellers` drawn in them.
 * With `grayOthers`, the other zones are greyed. `chosen` is framed more boldly. A click anywhere, or Échap, closes it.
 */
export function RegionMap({ zones, label, onClose, dwellers, grayOthers = false, chosen }: {
  /** The identifiers of the zones framed. */
  zones: string[];
  /** What the map shows, for screen readers: « Carte de la région : … ». */
  label: string;
  onClose: () => void;
  dwellers?: Record<string, MapDweller[]>;
  grayOthers?: boolean;
  chosen?: string;
}) {
  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [onClose]);
  const percent = (value: number, total: number) => `${(value / total) * 100}%`;
  const place = (box: [number, number, number, number]): CSSProperties => ({
    left: percent(box[0], ZONE_MAP.width), top: percent(box[1], ZONE_MAP.height),
    width: percent(box[2], ZONE_MAP.width), height: percent(box[3], ZONE_MAP.height),
  });
  const nameOf = (id: string) => MAP_ZONES.find((item) => item.id === id)?.name;
  const absent = grayOthers ? Object.keys(ZONE_MAP.zones).filter((id) => !zones.includes(id)) : [];
  return (
    <div className="artwork-zoom region-map" role="dialog" aria-modal="true" aria-label={`Carte de la région : ${label}`} onClick={onClose}>
      <figure className="region-map-figure">
        <img
          src={`https://drive.google.com/thumbnail?id=${ZONE_MAP.image}&sz=w1000`}
          alt="Carte de la région d'Uneon"
          referrerPolicy="no-referrer"
          width={ZONE_MAP.width}
          height={ZONE_MAP.height}
        />
        {absent.map((id) => (
          <span key={id} className="region-map-zone absent" title={nameOf(id)} style={place(ZONE_MAP.zones[id])}>
            <span className="region-map-label on-light">{nameOf(id)}</span>
          </span>
        ))}
        {zones.map((id) => {
          const box = ZONE_MAP.zones[id];
          if (!box) return null;
          const color = ZONE_MAP.colors[id];
          const name = nameOf(id);
          const here = dwellers?.[id] ?? [];
          const { size, shown } = dwellerLayout(box, here.length);
          return (
            <span
              key={id}
              className={`region-map-zone${color === "rainbow" ? " rainbow" : ""}${id === chosen ? " chosen" : ""}`}
              title={name}
              style={{ ...place(box), ...(color && color !== "rainbow" ? { "--zone-color": color } as CSSProperties : {}) }}
            >
              <span className={zoneLabelClass(color)}>{name}</span>
              {here.length > 0 && (
                <span
                  className="region-map-dwellers"
                  role="list"
                  aria-label={`Pokémon de ${name}`}
                  style={{ "--map-icon": `calc(100cqi * ${size} / ${ZONE_MAP.width})` } as CSSProperties}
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
      </figure>
    </div>
  );
}
