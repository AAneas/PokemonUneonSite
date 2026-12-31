import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ctName, type ItemInfo } from "./itemsData";
import { loadResalePrices, resalePrices, type PricedMove } from "./shopPrices";
import { DROPS_END, DROPS_START, dropSql, SHOPS_END, SHOPS_START, shopSql, withShops } from "./shopSql";
import type { DropTable, ZoneShops } from "./zoneGoods";
import { startZone, ZONES, zoneLabel } from "./zoneNames";
import { generatedBlock } from "./baseRules";
import moves from "./capacites.json";
import officialMoves from "./capacitesOfficiels.json";
import dropsFile from "./drops.json";
import items from "./items.json";
import shopsFile from "./shops.json";

/** The migration the shops go into, while it is not applied (scripts/update-rules-sql.mjs). */
const MIGRATION = resolve(process.cwd(), "supabase/migrations/0021_boutique.sql");
const SHOPS = shopsFile as unknown as Record<string, ZoneShops>;
const DROPS = dropsFile as unknown as Record<string, DropTable>;
const ITEMS = items.items as unknown as ItemInfo[];
const listOf = (file: unknown) => (file as { moves: PricedMove[] }).moves;
const RESALE = resalePrices(ITEMS, SHOPS, [...listOf(officialMoves), ...listOf(moves)]);
const goods = Object.values(SHOPS).flatMap((zone) => zone.shops).flatMap((shop) => shop.entries);

describe("The prices of the shops", () => {
  it("give each object one price, whatever the shop, and never the same object twice in a shop", () => {
    const prices = new Map<string, number>();
    for (const [zone, { shops }] of Object.entries(SHOPS)) {
      expect(ZONES.map((one) => one.id)).toContain(zone);
      for (const shop of shops) {
        expect(new Set(shop.entries.map((entry) => entry.item)).size, `${shop.name} de ${zone}`).toBe(shop.entries.length);
      }
    }
    for (const { item, price, pokemonId } of goods) {
      if (price === null) {
        // Motisma, a Pokémon: the workbook gives none.
        expect(pokemonId, item).toBeTruthy();
        continue;
      }
      expect(price, item).toBeGreaterThan(0);
      expect(prices.get(item) ?? price, item).toBe(price);
      prices.set(item, price);
    }
  });

  it("give back the price of a purchase, never more, but at the museum for a fossil or a nugget", async () => {
    const resale = await loadResalePrices();
    expect(resale.size).toBe(RESALE.length);
    const unsold = new Set<string>();
    for (const { item, price } of goods) {
      const back = resale.get(item.toLowerCase());
      if (back) expect(back.price, item).toBe(price);
      else unsold.add(item);
    }
    // The unique objects are bought, never sold back; Motisma is a Pokémon.
    expect([...unsold].every((item) => /^Leurre /.test(item) || ["Cartouche de jeu vidéo", "Motisma"].includes(item)), [...unsold].join(", ")).toBe(true);
    expect(RESALE.filter((one) => one.bonusAt).every((one) => one.bonusAt === "Musée")).toBe(true);
    expect(resale.get("pépite")?.bonusAt).toBe("Musée");
    expect(resale.get("poké ball")?.bonusAt).toBeNull();
    expect(resale.has("tente")).toBe(false);
  });

  it("give a CT no shop sells the price its power says (S28), and none when its power is not a number", () => {
    const sold = new Set(goods.map((entry) => entry.item));
    const byItem = new Map(RESALE.map((one) => [one.item, one.price]));
    const all = new Map([...listOf(officialMoves), ...listOf(moves)].map((move) => [ctName(move.name), move]));
    for (const [item, move] of all) {
      if (sold.has(item)) continue;
      if (move.category === "Statut") expect(byItem.get(item), item).toBe(1000);
      else if (move.power) expect(byItem.get(item), item).toBe(Math.round((400 + move.power * (move.power - 30)) / 50) * 50);
      else expect(byItem.has(item), item).toBe(false);
    }
  });

  // Written there while the migration is not applied (npm run rules:sql); once it is, into a new one.
  it("are written in the migration 0021, with the objects the wild Pokémon leave", () => {
    const migration = readFileSync(MIGRATION, "utf8");
    const expected = withShops(migration, shopSql(SHOPS, RESALE), dropSql(DROPS));
    if (process.env.WRITE_RULES === "1" && expected !== migration) writeFileSync(MIGRATION, expected);
    else expect(expected === migration, `Les magasins et les objets laissés de la 0021 ne sont plus ceux de src/data/shops.json, items.json et drops.json : npm run rules:sql (entre « ${SHOPS_START} » et « ${SHOPS_END} », « ${DROPS_START} » et « ${DROPS_END} »).`).toBe(true);
    if (process.env.WRITE_RULES !== "1") {
      expect(generatedBlock(migration, SHOPS_START, SHOPS_END).match(/^\('/gm)).toHaveLength(goods.length + RESALE.length);
      expect(generatedBlock(migration, DROPS_START, DROPS_END).match(/^\('/gm)).toHaveLength(Object.values(DROPS).flatMap((table) => table.entries).length);
    }
  });

  it("know the zones of the journey as the base does, and where a table begins", () => {
    const check = /add constraint tables_zone_check\s+check \(zone in \(([^)]*)\)\)/.exec(readFileSync(MIGRATION, "utf8"))![1];
    expect([...check.matchAll(/'([^']+)'/g)].map((found) => found[1])).toEqual(ZONES.map((zone) => zone.id));
    expect([undefined, "campagne", "prologue1", "prologue2"].map((scenario) => startZone(scenario as never))).toEqual(["V1", "V1", "V8", "V9"]);
    expect(zoneLabel("V1")).toMatch(/ Bourg Saint Fines-Herbes$/);
    expect(zoneLabel("ailleurs")).toBe("ailleurs");
  });
});
