import { describe, expect, it } from "vitest";
import drops from "./drops.json";
import shops from "./shops.json";
import { ANY_CT, drawDrop, rollDrop, soldCts, type DropTable, type ZoneShops } from "./zoneGoods";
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

  it("draws the object left: not a unique one the character has, one of the CT sold for « CT (diverses) », none without a table", () => {
    const table: DropTable = {
      die: 10, entries: [{ min: 1, max: 4, emoji: "🫐", item: "Baie Oran" }, { min: 5, max: 6, emoji: "🎏", item: "Leurre Feu" }, { min: 7, max: 10, emoji: "💿", item: ANY_CT }],
    };
    /** Each result of a die of so many faces. */
    const dice = (...results: Array<[roll: number, die: number]>) => () => { const [roll, die] = results.shift()!; return (roll - 1) / die; };
    const draw = (random: () => number, owned: string[] = [], finder = false) => drawDrop(table, { finder, refused: (item) => owned.includes(item), cts: ["CT Charge", "CT Lutte"] }, random);
    expect(draw(dice([4, 10]))).toBe("Baie Oran");
    expect(draw(dice([5, 10]))).toBe("Leurre Feu");
    // The die has two faces less.
    expect(draw(dice([5, 8], [1, 2]), ["Leurre Feu"])).toBe("CT Charge");
    expect(draw(dice([8, 8], [2, 2]), ["Leurre Feu"])).toBe("CT Lutte");
    expect(draw(dice([1, 10], [6, 10]), [], true)).toBe("Leurre Feu");
    expect(draw(() => 0, ["Baie Oran", "Leurre Feu", ANY_CT])).toBeNull();
    expect(drawDrop(undefined, { finder: false, refused: () => false, cts: [] })).toBeNull();
    // A zone whose shops sell no CT.
    expect(drawDrop(table, { finder: false, refused: () => false, cts: [] }, dice([10, 10], [1, 1]))).toBeNull();
    expect(soldCts(SHOPS.V1)).toHaveLength(59);
    for (const [zone, { entries }] of Object.entries(TABLES)) {
      if (entries.some((entry) => entry.item === ANY_CT)) expect(soldCts(SHOPS[zone]).length, zone).toBeGreaterThan(0);
    }
  });
});
