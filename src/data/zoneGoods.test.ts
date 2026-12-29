import { describe, expect, it } from "vitest";
import drops from "./drops.json";
import shops from "./shops.json";
import { rollDrop, type DropTable, type ZoneShops } from "./zoneGoods";
import zones from "./zones.json";

const TABLES = drops as unknown as Record<string, DropTable>;
const SHOPS = shops as unknown as Record<string, ZoneShops>;
const known = new Set(zones.map((zone) => zone.id));

describe("the goods of the zones", () => {
  it("covers every face of the die of each zone, once", () => {
    for (const [zone, table] of Object.entries(TABLES)) {
      expect(known.has(zone), zone).toBe(true);
      let next = 1;
      for (const entry of table.entries) {
        expect(entry.min, `${zone} ${entry.item}`).toBe(next);
        next = entry.max + 1;
      }
      expect(next, zone).toBe(table.die + 1);
    }
  });

  it("gives a price above 0 to what a shop sells, or none for the game master to set", () => {
    for (const [zone, { shops: list }] of Object.entries(SHOPS)) {
      expect(known.has(zone), zone).toBe(true);
      for (const { entries } of list) {
        for (const entry of entries) expect(entry.price === null || entry.price > 0, `${zone} ${entry.item}`).toBe(true);
      }
    }
  });

  it("rolls once, or twice for a Dénicheur, who keeps the rarest", () => {
    const table: DropTable = { die: 10, entries: [{ min: 1, max: 9, emoji: "🫐", item: "Baie Oran" }, { min: 10, max: 10, emoji: "💎", item: "Pépite" }] };
    const dice = (...results: number[]) => () => (results.shift()! - 1) / 10;
    expect(rollDrop(table, false, dice(4))).toMatchObject({ rolls: [4], entry: { item: "Baie Oran" } });
    expect(rollDrop(table, true, dice(4, 10))).toMatchObject({ rolls: [4, 10], entry: { item: "Pépite" } });
    expect(rollDrop(table, true, dice(10, 4))).toMatchObject({ entry: { item: "Pépite" } });
  });
});
