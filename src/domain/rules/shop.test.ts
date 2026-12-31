import { describe, expect, it } from "vitest";
import { basketText, bonusMerchant, craftedPrices, ctPrice, goodsText, MUSEUM, ptdrText, resaleIn, signedPtdr } from "./shop";

const plain = (text: string) => text.replace(/\s/g, " ");

describe("the rules of the shops", () => {
  it("buys back at the same price, half as much again for fossils and eight treasures at the museum (S29, 31/12/2026)", () => {
    expect(bonusMerchant("Nautile", "Fossiles")).toBe(MUSEUM);
    const treasures = ["Pépite", "Maxi Pépite", "Perle", "Os Rare", "Grande Perle", "Morceau d'Étoile", "Perle Triple", "Morceau de Comète"];
    expect(treasures.map((item) => bonusMerchant(item, "Trésors"))).toEqual(treasures.map(() => MUSEUM));
    expect([bonusMerchant("Repousse", "Trésors"), bonusMerchant("Potion", null), bonusMerchant("Potion", undefined)]).toEqual([null, null, null]);
    const back = (shop: string, price: number, bonusAt: string | null) => resaleIn(shop, { item: "Nautile", price, bonusAt });
    expect(back("Marché", 7000, MUSEUM)).toBe(7000);
    expect(back(MUSEUM, 7000, MUSEUM)).toBe(10_500);
    expect(back(MUSEUM, 200, null)).toBe(200);
    // Whole PtdR.
    expect(back(MUSEUM, 125, MUSEUM)).toBe(187);
  });

  it("buys back a CT at half its price (31/12/2026)", () => {
    expect([800, 1050, 125].map((price) => resaleIn("Marché", { item: "CT Charge", price, bonusAt: null }))).toEqual([400, 525, 62]);
  });

  it("buys back an object made at the workshop at the price of its ingredients, never above that of the object (31/12/2026)", () => {
    const prices: Record<string, number> = { "Baie Oran": 100, "Baie Sitrus": 300, Potion: 200, "Super Potion": 700, "Hyper Potion": 1500, Miel: 100, "Baie Nanab": 150 };
    const crafted = craftedPrices([
      // Its ingredient is made too, further in the list.
      { result: "Hyper Potion", options: [[{ item: "Super Potion", quantity: 3 }]] },
      { result: "Super Potion", options: [[{ item: "Potion", quantity: 2 }, { item: "Baie Sitrus", quantity: 1 }], [{ item: "Baie Oran", quantity: 1 }, { item: "Baie Sitrus", quantity: 1 }]] },
      { result: "Potion", options: [[{ item: "Baie Oran", quantity: 1 }]] },
      // Dearer to make than to buy; without any price.
      { result: "Miel", options: [[{ item: "Baie Nanab", quantity: 1 }]] },
      { result: "Mystère", options: [[{ item: "Caillou", quantity: 1 }]] },
    ], (item) => prices[item] ?? null);
    expect(Object.fromEntries(crafted)).toEqual({ "Hyper Potion": 1200, "Super Potion": 400, Potion: 100, Miel: 100 });
  });

  it("prices a CT by the power of its move when the workbook does not (S28)", () => {
    expect(ctPrice("Statut", null)).toBe(1000);
    // 400 + 40 × 10, 400 + 90 × 60, to the nearest 50.
    expect([ctPrice("Physique", 40), ctPrice("Spéciale", 90), ctPrice("Physique", 75)]).toEqual([800, 5800, 3800]);
    // A power that is not a number: the game master says.
    expect([ctPrice("Physique", null), ctPrice("Physique", 0), ctPrice(null, undefined)]).toEqual([null, null, null]);
  });

  it("writes PtdR and baskets", () => {
    expect([1400, 0, -200].map((amount) => plain(ptdrText(amount)))).toEqual(["1 400 PtdR", "0 PtdR", "−200 PtdR"]);
    expect([1400, 0, -200].map((amount) => plain(signedPtdr(amount)))).toEqual(["+1 400 PtdR", "0 PtdR", "−200 PtdR"]);
    expect([goodsText({ item: "Potion", quantity: 1 }), plain(goodsText({ item: "Potion", quantity: 1200 }))]).toEqual(["Potion", "Potion ×1 200"]);
    expect([goodsText({ item: "Potion", quantity: 1, crafted: true }), goodsText({ item: "Potion", quantity: 2, crafted: true }), goodsText({ item: "Motisma", quantity: 1, level: 25 })])
      .toEqual(["Potion (fabriqué)", "Potion ×2 (fabriqués)", "Motisma (niveau 25)"]);
    const lines = ["Poké Ball", "Potion", "Miel"].map((item) => ({ item, quantity: 2 }));
    expect([basketText(lines), basketText(lines, 2), basketText(lines, 1), basketText([])]).toEqual([
      "Poké Ball ×2, Potion ×2, Miel ×2", "Poké Ball ×2, Potion ×2 et un autre objet", "Poké Ball ×2 et 2 autres objets", "",
    ]);
  });
});
