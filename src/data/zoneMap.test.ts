import { describe, expect, it } from "vitest";
import zoneMap from "./zoneMap.json";
import zones from "./zones.json";

// The frames of the zones on the map of the region, as the author drew them on 26/12/2026, and their colours.

const boxes = zoneMap.zones as unknown as Record<string, number[]>;
const colors = zoneMap.colors as Record<string, string>;
const idOf = (name: string) => zones.find((zone) => zone.name === name)!.id;

describe("the map of the region", () => {
  it("frames every zone of Uneon but the Épave Enture, inside the image", () => {
    const uneon = zones.filter((zone) => ["ville", "route", "détour"].includes(zone.kind)).map((zone) => zone.id);
    expect(Object.keys(boxes).sort()).toEqual(uneon.filter((id) => id !== idOf("Épave Enture")).sort());
    for (const [id, [left, top, width, height]] of Object.entries(boxes)) {
      expect(left, id).toBeGreaterThanOrEqual(0);
      expect(top, id).toBeGreaterThanOrEqual(0);
      expect(width, id).toBeGreaterThan(20);
      expect(height, id).toBeGreaterThan(20);
      expect(left + width, id).toBeLessThanOrEqual(zoneMap.width);
      expect(top + height, id).toBeLessThanOrEqual(zoneMap.height);
    }
  });

  it("turns the Canal Terre along the canal, its corners inside the image (demand of 27/12/2026)", () => {
    const [left, top, width, height, turn] = boxes[idOf("Canal Terre")];
    expect(turn).toBe(44);
    const [cx, cy] = [left + width / 2, top + height / 2];
    const [cos, sin] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)];
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const [dx, dy] = [(x * width) / 2, (y * height) / 2];
      const corner = [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
      expect(corner[0]).toBeGreaterThanOrEqual(0);
      expect(corner[0]).toBeLessThanOrEqual(zoneMap.width);
      expect(corner[1]).toBeGreaterThanOrEqual(0);
      expect(corner[1]).toBeLessThanOrEqual(zoneMap.height);
    }
    // The only zone turned.
    expect(Object.entries(boxes).filter(([, box]) => box[4]).map(([id]) => id)).toEqual([idOf("Canal Terre")]);
  });

  it("gives each zone the colour the author asked for, the Coin Plante-au-feu keeping the colour of the site", () => {
    expect(Object.fromEntries(Object.entries(colors).map(([id, color]) => [zones.find((zone) => zone.id === id)!.name, color]))).toEqual({
      "Bourg Saint Fines-Herbes": "rainbow",
      "Plaine Conscience": "#B5E61D",
      "Forêt Alizé": "#22B14C",
      "Regroupement Chantier": "#C3C3C3",
      "Mine de rien": "#7F7F7F",
      "Métropole Igone": "#FFFFFF",
      "Ligne Ifuge": "#FFF200",
      "Volcan Fer": "#ED1C24",
      "Côte Eau": "#00A2E8",
      "Canal Terre": "#3F48CC",
      "Val Sahérienne": "#00FFFF",
      "Désert aux ions": "#FFC90E",
      "Bourgade Âge-Lointain": "#FFAEC9",
      "Marais Veur": "#A349A4",
      "Cité Les Viseurs": "#404040",
      "Pente Nue": "#99D9EA",
      "Commune Hiver": "#B2FFFF",
      "Mont Struosité": "#008B8B",
      "Cimetière Rance": "#C8BFE7",
      "Hameau Diable": "#000000",
    });
    expect(colors[idOf("Coin Plante-au-feu")]).toBeUndefined();
    // Every coloured zone is framed.
    for (const id of Object.keys(colors)) expect(boxes[id], id).toBeDefined();
  });
});
