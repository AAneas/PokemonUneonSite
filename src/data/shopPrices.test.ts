import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ctName, type ItemInfo } from "./itemsData";
import { loadResalePrices, resalePrices, type PricedMove } from "./shopPrices";
import { dropSql, SHOPS_START, shopSql, withShops } from "./shopSql";
import { WORKSHOP_RECIPES } from "./workshop";
import type { DropTable, ZoneShops } from "./zoneGoods";
import { startZone, ZONES, zoneLabel } from "./zoneNames";
import moves from "./capacites.json";
import officialMoves from "./capacitesOfficiels.json";
import dropsFile from "./drops.json";
import items from "./items.json";
import shopsFile from "./shops.json";

const migration = (name: string) => resolve(process.cwd(), `supabase/migrations/${name}.sql`);
/** The migration that is not applied yet: the shops go into it when they change (scripts/update-rules-sql.mjs). */
const PENDING = migration("0023_valeur_des_objets_fabriques_et_motisma");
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
    for (const { item, price } of goods) {
      expect(price, item).toBeGreaterThan(0);
      expect(prices.get(item) ?? price, item).toBe(price);
      prices.set(item, price!);
    }
    // A shiny Pokémon costs five times the other (31/12/2026).
    expect([prices.get("Motisma"), prices.get("Motisma chromatique")]).toEqual([10_000, 50_000]);
  });

  it("give back no more than the price of a purchase, but at the museum for what no shop sells", async () => {
    const resale = await loadResalePrices();
    expect(resale.size).toBe(RESALE.length);
    const unsold = new Set<string>();
    for (const { item, price } of goods) {
      const back = resale.get(item.toLowerCase());
      if (back) expect(back.price, item).toBe(price);
      else unsold.add(item);
    }
    // The unique objects are bought, never sold back; Motisma is a Pokémon.
    expect([...unsold].every((item) => /^Leurre /.test(item) || ["Cartouche de jeu vidéo", "Motisma", "Motisma chromatique"].includes(item)), [...unsold].join(", ")).toBe(true);
    // What the museum pays more for is found, never bought: nobody gets richer by going there.
    const museum = RESALE.filter((one) => one.bonusAt);
    expect(museum.every((one) => one.bonusAt === "Musée")).toBe(true);
    expect(museum.filter((one) => goods.some((entry) => entry.item === one.item))).toEqual([]);
    expect(museum).toHaveLength(ITEMS.filter((item) => item.category === "Fossiles").length + 8);
    for (const item of ["pépite", "perle", "os rare", "grande perle", "morceau d'étoile", "perle triple", "morceau de comète"]) expect(resale.get(item)?.bonusAt, item).toBe("Musée");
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

  it("give what an object made at the workshop is worth: what it is made of, so that making never pays by itself", () => {
    const prices = new Map(RESALE.map((one) => [one.item, one]));
    const crafted = Object.fromEntries(RESALE.flatMap((one) => (one.craftedPrice === null ? [] : [[one.item, one.craftedPrice]])));
    expect(crafted).toEqual({
      Potion: 100, "Super Potion": 400, "Hyper Potion": 1500, "Guérison": 3000, Rappel: 2000, "Rappel Max": 4000, Repousse: 200, Miel: 150, "Poké Ball": 200,
      "Super Ball": 300, "Hyper Ball": 350, "Faiblo Ball": 150, "Soin Ball": 100, "Filet Ball": 200, "Chrono Ball": 600, "Rapide Ball": 1000,
    });
    for (const { result, options } of WORKSHOP_RECIPES) {
      const made = prices.get(result)!;
      expect(made.craftedPrice, result).toBeLessThanOrEqual(made.price);
      // Whatever its ingredients were, bought or made too, they brought back as much.
      for (const option of options.filter((ingredients) => ingredients.every((one) => one.item !== "Leurre"))) {
        const ingredients = option.reduce((sum, one) => sum + Math.min(prices.get(one.item)!.price, prices.get(one.item)!.craftedPrice ?? Infinity) * one.quantity, 0);
        expect(made.craftedPrice, `${result} : ${option.map((one) => one.item).join(" + ")}`).toBeLessThanOrEqual(ingredients);
      }
    }
  });

  // The base holds them already: src/db/shop.db.test.ts says when it no longer does. The markers of src/data/shopSql.ts then go
  // into the migration that is not applied yet, and this writes the shops and the objects left between them.
  it.runIf(process.env.WRITE_RULES === "1")("go into the migration that is not applied yet, where it has their markers (npm run rules:sql)", () => {
    const written = readFileSync(PENDING, "utf8");
    if (written.includes(SHOPS_START)) writeFileSync(PENDING, withShops(written, shopSql(SHOPS, RESALE), dropSql(DROPS)));
  });

  it("know the zones of the journey as the base does, and where a table begins", () => {
    const check = /add constraint tables_zone_check\s+check \(zone in \(([^)]*)\)\)/.exec(readFileSync(migration("0021_boutique"), "utf8"))![1];
    expect([...check.matchAll(/'([^']+)'/g)].map((found) => found[1])).toEqual(ZONES.map((zone) => zone.id));
    expect([undefined, "campagne", "prologue1", "prologue2"].map((scenario) => startZone(scenario as never))).toEqual(["V1", "V1", "V8", "V9"]);
    expect(zoneLabel("V1")).toMatch(/ Bourg Saint Fines-Herbes$/);
    expect(zoneLabel("ailleurs")).toBe("ailleurs");
  });
});
