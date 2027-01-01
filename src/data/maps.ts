import { readZoneMap, type ZoneMap } from "../domain/map/zoneMap";
import data from "./maps.json";

/**
 * The maps of the site, one for each zone (V0, step 7): a first draft, drawn on 01/01/2027 from the places the Scénario and the workbook
 * give (DOCUMENT_CODAGE.md, S18), careful for the zones of the V0 (up to « Mine de rien »), quicker for the others. To correct one: the
 * editor of the site, then its export, whose lines go in maps.json.
 */
const read = new Map<string, ZoneMap>();

/** The map of a zone, as the site gives it; a meadow for a zone it does not know. */
export function siteMap(zone: string): ZoneMap {
  const known = read.get(zone);
  if (known) return known;
  const map = readZoneMap((data as Record<string, unknown>)[zone] ?? { rows: Array.from({ length: 24 }, () => ".".repeat(32)) });
  read.set(zone, map);
  return map;
}
