import { withBlock } from "./baseRules";
import type { ResalePrice } from "./shopPrices";
import type { DropTable, ZoneShops } from "./zoneGoods";

/**
 * What the shops sell, what they give for the objects of a bag, and the objects the wild Pokémon of a zone leave, as the SQL
 * that fills the base with them. The base holds them already (migrations 0021 to 0023): src/db/shop.db.test.ts says when it no
 * longer does; they then go into the migration that is not applied yet, between « -- <magasins> » and « -- </magasins> »,
 * « -- <objets laissés> » and « -- </objets laissés> » (npm run rules:sql, through src/data/shopPrices.test.ts). Never imported
 * by the site.
 */

export const SHOPS_START = "-- <magasins>";
export const SHOPS_END = "-- </magasins>";
export const DROPS_START = "-- <objets laissés>";
export const DROPS_END = "-- </objets laissés>";

const quote = (text: string) => `'${text.replace(/'/g, "''")}'`;

/** The lines of SQL that fill `public.shop_items` and `public.resale_prices`. */
export function shopSql(shops: Readonly<Record<string, ZoneShops>>, resale: readonly ResalePrice[]): string {
  const rows = Object.entries(shops).flatMap(([zone, { shops: list }]) => list.flatMap(({ name, entries }) => entries.map((entry, index) =>
    `(${quote(zone)}, ${quote(name)}, ${index + 1}, ${quote(entry.item)}, ${entry.price ?? "null"}, ${entry.pokemonId ? quote(entry.pokemonId) : "null"}, ${entry.level ?? "null"}, ${entry.shiny === true})`)));
  const counts = Object.entries(shops).flatMap(([zone, { shops: list }]) => list.map(({ name, entries }) => `${name} de ${zone} : ${entries.length}`));
  return [
    `-- Ce que vendent les magasins (${counts.join(" ; ")}).`,
    "delete from public.shop_items;",
    "insert into public.shop_items (zone, shop, rank, item, price, pokemon_id, level, shiny) values",
    `${rows.join(",\n")};`,
    `-- Ce que rapporte un objet revendu (${resale.length} objets).`,
    "delete from public.resale_prices;",
    "insert into public.resale_prices (item, price, bonus_at, crafted_price) values",
    `${resale.map((one) => `(${quote(one.item)}, ${one.price}, ${one.bonusAt === null ? "null" : quote(one.bonusAt)}, ${one.craftedPrice ?? "null"})`).join(",\n")};`,
  ].join("\n");
}

/** The lines of SQL that fill `public.zone_drops`. */
export function dropSql(drops: Readonly<Record<string, DropTable>>): string {
  return [
    `-- Les objets des zones (${Object.entries(drops).map(([zone, { die }]) => `${zone} : dé à ${die} faces`).join(" ; ")}).`,
    "delete from public.zone_drops;",
    "insert into public.zone_drops (zone, first, last, item) values",
    `${Object.entries(drops).flatMap(([zone, { entries }]) => entries.map((entry) => `(${quote(zone)}, ${entry.min}, ${entry.max}, ${quote(entry.item)})`)).join(",\n")};`,
  ].join("\n");
}

/** The migration with its block of shops and its block of objects replaced. */
export function withShops(migration: string, shops: string, drops: string): string {
  return withBlock(withBlock(migration, shops, SHOPS_START, SHOPS_END), drops, DROPS_START, DROPS_END);
}
