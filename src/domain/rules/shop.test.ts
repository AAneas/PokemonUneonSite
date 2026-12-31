import { describe, expect, it } from "vitest";
import { basketText, bonusMerchant, ctPrice, goodsText, MUSEUM, ptdrText, resaleIn, signedPtdr } from "./shop";

const plain = (text: string) => text.replace(/\s/g, " ");

describe("the rules of the shops", () => {
  it("buys back at the same price, half as much again for fossils and nuggets at the museum (S29)", () => {
    expect(bonusMerchant("Nautile", "Fossiles")).toBe(MUSEUM);
    expect(["Pépite", "Maxi Pépite"].map((item) => bonusMerchant(item, "Trésors"))).toEqual([MUSEUM, MUSEUM]);
    expect([bonusMerchant("Perle", "Trésors"), bonusMerchant("Potion", null), bonusMerchant("Potion", undefined)]).toEqual([null, null, null]);
    expect(resaleIn("Marché", 7000, MUSEUM)).toBe(7000);
    expect(resaleIn(MUSEUM, 7000, MUSEUM)).toBe(10_500);
    expect(resaleIn(MUSEUM, 200, null)).toBe(200);
    // Whole PtdR.
    expect(resaleIn(MUSEUM, 125, MUSEUM)).toBe(187);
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
    const lines = ["Poké Ball", "Potion", "Miel"].map((item) => ({ item, quantity: 2 }));
    expect([basketText(lines), basketText(lines, 2), basketText(lines, 1), basketText([])]).toEqual([
      "Poké Ball ×2, Potion ×2, Miel ×2", "Poké Ball ×2, Potion ×2 et un autre objet", "Poké Ball ×2 et 2 autres objets", "",
    ]);
  });
});
