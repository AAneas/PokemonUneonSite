import { CT_CATEGORY, ctName, type ItemInfo } from "./itemsData";
import { WORKSHOP_RECIPES } from "./workshop";
import type { ZoneShops } from "./zoneGoods";
import { bonusMerchant, craftedPrices, ctPrice } from "../domain/rules/shop";
import { isUniqueItem } from "../domain/rules/uniqueItems";

/**
 * What the shops give for the objects of a bag, from: the price of the list of the objects, and for a CT the price of the
 * shops, else that of the rule S28 (src/domain/rules/shop.ts tells what is given of it). The unique objects are left out, never
 * sold back, and so is what has no price. The base has them too (src/db/shop.db.test.ts); the local mode reads them here.
 */
export interface ResalePrice {
  item: string;
  price: number;
  /** The merchant who pays half as much again; null: none does. */
  bonusAt: string | null;
  /** What one made at the workshop before the migration 0023 brings back; null: the workshop does not make it. */
  craftedPrice: number | null;
}

export interface PricedMove {
  name: string;
  category?: string | null;
  power?: number | null;
}

export function resalePrices(items: readonly ItemInfo[], shops: Readonly<Record<string, ZoneShops>>, moves: readonly PricedMove[]): ResalePrice[] {
  const sold = new Map(Object.values(shops).flatMap((zone) => zone.shops).flatMap((shop) => shop.entries)
    .flatMap((entry) => (entry.price === null || entry.pokemonId ? [] : [[entry.item, entry.price] as const])));
  const listed = new Map(items.map((item) => [item.name, item.price]));
  const crafted = craftedPrices(WORKSHOP_RECIPES, (item) => listed.get(item) ?? null);
  const goods = items.flatMap((item): ResalePrice[] => (item.price === null || isUniqueItem(item.name, item.category) ? []
    : [{ item: item.name, price: item.price, bonusAt: bonusMerchant(item.name, item.category), craftedPrice: crafted.get(item.name) ?? null }]));
  const cts = [...new Map(moves.map((move) => [ctName(move.name), move]))].flatMap(([item, move]): ResalePrice[] => {
    const price = sold.get(item) ?? ctPrice(move.category, move.power);
    return price === null ? [] : [{ item, price, bonusAt: bonusMerchant(item, CT_CATEGORY), craftedPrice: null }];
  });
  return [...goods, ...cts.sort((a, b) => (a.item < b.item ? -1 : 1))];
}

let loading: Promise<ReadonlyMap<string, ResalePrice>> | null = null;

/** The same prices by the name of the object, in lower case, read at first need. */
export function loadResalePrices(): Promise<ReadonlyMap<string, ResalePrice>> {
  loading ??= Promise.all([import("./items.json"), import("./shops.json"), import("./capacites.json"), import("./capacitesOfficiels.json")])
    .then(([items, shops, moves, officials]) => {
      const listOf = (file: unknown) => (file as { moves: PricedMove[] }).moves;
      // The moves of the workbook win over the official ones of the same name.
      const prices = resalePrices(items.default.items as unknown as ItemInfo[], shops.default as unknown as Record<string, ZoneShops>,
        [...listOf(officials.default), ...listOf(moves.default)]);
      return new Map(prices.map((price) => [price.item.toLowerCase(), price]));
    }).catch((caught: unknown) => {
      // Tried again at the next need.
      loading = null;
      throw caught;
    });
  return loading;
}
