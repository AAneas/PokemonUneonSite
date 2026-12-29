import { describe, expect, it } from "vitest";
import {
  ALL_EFFECTS, campHeal, campHealShare, chosenEffects, COOKING_SECONDS, cookingDone, cookingScore, cookingStep, effectsLabel, effectsText, FAN_TYPE,
  foodCures, foodCureText, foodHeal, foodHealText, GREEN_CENTRE, GREEN_ZONE, helpingType, isFood, isSpiceEffect, potAct, potAim, potHelpers,
  regularStirring, SPICE_EFFECTS, spiceBonus, spiceEffects, spiceText, startCooking, STIR_TURN, stirringSpeed, turnBetween, withSpice,
} from "./camping";
import { statsAtLevel } from "./stats";

/** No gust and no flare. */
const calm = () => 0.99;

describe("camping and cooking (slice 9, S36)", () => {
  it("makes a meal of berries, mushrooms, honey or milk only; the Épice bonus is not a food", () => {
    expect(["Baie Oran", "Baie Nanab", "Petit Champignon", "Champignon Suave", "Miel", "Lait Meumeu"].every(isFood)).toBe(true);
    expect(["Potion", "Épice bonus", "Tente", "Pépite"].some(isFood)).toBe(false);
  });

  it("puts one Épice bonus in the box of each effect chosen, kept in the order of the boxes (demand of 28/12/2026)", () => {
    expect(SPICE_EFFECTS).toEqual(["XP", "Attaque", "Défense", "Attaque Spé.", "Défense Spé.", "Vitesse"]);
    expect(isSpiceEffect("Attaque")).toBe(true);
    expect(isSpiceEffect("Précision")).toBe(false);
    // « Tout » is no box: it is how the six are written in one text.
    expect(isSpiceEffect(ALL_EFFECTS)).toBe(false);
    expect(chosenEffects([])).toEqual([]);
    expect(chosenEffects(["Vitesse", "Attaque"])).toEqual(["Attaque", "Vitesse"]);
    expect(chosenEffects(["Attaque", "Attaque"])).toBeNull();
    expect(chosenEffects(["Tout"])).toBeNull();
    expect(chosenEffects(["Attaque", 3])).toBeNull();
    expect(chosenEffects("Attaque")).toBeNull();
    expect(effectsLabel(["Attaque", "Vitesse"])).toBe("Attaque, Vitesse");
    expect(effectsLabel([...SPICE_EFFECTS])).toBe("Tout");
    expect(effectsLabel([])).toBe("");
    expect(effectsText(["Attaque"])).toBe("Attaque");
    expect(effectsText(["Attaque", "Vitesse"])).toBe("Attaque et Vitesse");
    expect(effectsText(["XP", "Attaque", "Vitesse"])).toBe("XP, Attaque et Vitesse");
    expect(effectsText([...SPICE_EFFECTS])).toBe("tout");
    // The effects of a spice: its list, or what its text tells (a spice of before the boxes).
    expect(spiceEffects({ effect: "whatever", effects: ["XP"] })).toEqual(["XP"]);
    expect(spiceEffects({ effect: "Attaque, Vitesse" })).toEqual(["Attaque", "Vitesse"]);
    expect(spiceEffects({ effect: "Tout" })).toEqual([...SPICE_EFFECTS]);
    expect(spiceEffects({ effect: "" })).toEqual([]);
    expect(spiceEffects(null)).toEqual([]);
  });

  it("gives a spice of +10, +20 or +30 % by the score, on each statistic chosen, never the HP", () => {
    expect([0, 39, 40, 69, 70, 100].map(spiceBonus)).toEqual([10, 10, 20, 20, 30, 30]);
    const stats = statsAtLevel([45, 49, 49, 65, 65, 45], 20);
    expect(withSpice(stats, { effect: "Attaque", bonus: 20 })).toEqual({ ...stats, attack: Math.floor(stats.attack * 1.2) });
    expect(withSpice(stats, { effects: ["Attaque", "Vitesse"], bonus: 20 }))
      .toEqual({ ...stats, attack: Math.floor(stats.attack * 1.2), speed: Math.floor(stats.speed * 1.2) });
    // The list counts before the text kept beside it.
    expect(withSpice(stats, { effect: "Tout", effects: ["Défense"], bonus: 30 })).toEqual({ ...stats, defense: Math.floor(stats.defense * 1.3) });
    const all = withSpice(stats, { effect: "Tout", bonus: 10 });
    expect(all.hp).toBe(stats.hp);
    expect(all.speed).toBe(Math.floor(stats.speed * 1.1));
    expect(all.specialDefense).toBe(Math.floor(stats.specialDefense * 1.1));
    // The XP is not counted by the site yet.
    expect(withSpice(stats, { effect: "XP", bonus: 30 })).toEqual(stats);
    expect(withSpice(stats, { effects: [], bonus: 30 })).toBe(stats);
    expect(withSpice(stats, null)).toBe(stats);
    expect(spiceText({ effect: "Tout", bonus: 30 })).toBe("tout +30 %");
    expect(spiceText({ effect: "Vitesse", bonus: 10 })).toBe("Vitesse +10 %");
    expect(spiceText({ effects: ["Attaque", "Vitesse"], bonus: 20 })).toBe("Attaque et Vitesse +20 %");
  });

  it("gives back up to half the HP max by the score, ×1,5 with the title Campeur, plus the effect of the food", () => {
    expect(campHeal(80, 100, false)).toBe(40);
    expect(campHeal(80, 50, false)).toBe(20);
    expect(campHeal(80, 100, true)).toBe(60);
    expect(campHeal(80, 0, true)).toBe(0);
    expect([campHealShare(100, false), campHealShare(87, false), campHealShare(87, true), campHealShare(0, true)]).toEqual([50, 43, 65, 0]);
    expect(foodHeal("Baie Oran", 0, false)).toBe(11);
    expect(foodHeal("Baie Oran", 0.999, false)).toBe(15);
    expect(foodHeal("Baie Oran", 0.999, true)).toBe(22);
    expect(foodHeal("Baie Sitrus", 0.5, false)).toBe(31);
    // The title Cuisinier strengthens the berries only.
    expect(foodHeal("Lait Meumeu", 0.5, true)).toBe(100);
    expect(foodHeal("Petit Champignon", 0.5, true)).toBe(0);
    expect(foodHealText("Baie Oran", false)).toBe("11 à 15");
    expect(foodHealText("Baie Oran", true)).toBe("16 à 22");
    expect(foodHealText("Lait Meumeu", true)).toBe("100");
    expect(foodHealText("Miel", false)).toBeNull();
    expect(foodCures("Baie Prine", "Gel")).toBe(true);
    expect(foodCures("Baie Fraive", "Brûlure")).toBe(true);
    expect(foodCures("Baie Fraive", "Sommeil")).toBe(false);
    expect(foodCures("Baie Ceriz", "Paralysie")).toBe(true);
    expect(foodCures("Baie Oran", "Poison")).toBe(false);
    expect(foodCureText("Baie Prine")).toBe("soigne toutes les altérations d'état");
    expect(foodCureText("Baie Fraive")).toBe("soigne le poison et la brûlure");
    expect(foodCureText("Baie Ceriz")).toBe("soigne le sommeil, le gel et la paralysie");
    expect(foodCureText("Baie Oran")).toBeNull();
  });

  it("lets a Pokémon heat with a move Feu, Vol or Électrique, another cool with Eau or Glace: the highest level first", () => {
    expect(helpingType(["Normal", "Plante"], "heat")).toBeNull();
    expect(helpingType(["Normal", "Vol"], "heat")).toBe("Vol");
    expect(helpingType(["Électrique", "Feu"], "heat")).toBe("Feu");
    expect(helpingType(["Glace", "Eau"], "cool")).toBe("Eau");
    // The wind fans the fire: it does not cool any more.
    expect(helpingType(["Vol"], "cool")).toBeNull();
    expect(FAN_TYPE).toBe("Vol");
    const team = [
      { id: "a", level: 12, moveTypes: ["Feu"] },
      { id: "b", level: 30, moveTypes: ["Électrique", "Eau"] },
      { id: "c", level: 30, moveTypes: ["Vol"] },
      { id: "d", level: 50, moveTypes: ["Normal", "Glace"] },
    ];
    // The ties of level are drawn: here « c » before « b ».
    const draws: Record<string, number> = { a: 0.5, b: 0.9, c: 0.1, d: 0.3 };
    expect(potHelpers(team, "heat", (id) => draws[id])).toEqual([
      { id: "c", level: 30, type: "Vol" }, { id: "b", level: 30, type: "Électrique" }, { id: "a", level: 12, type: "Feu" },
    ]);
    expect(potHelpers(team, "cool", (id) => draws[id])).toEqual([{ id: "d", level: 50, type: "Glace" }, { id: "b", level: 30, type: "Eau" }]);
    expect(potHelpers([{ id: "e", level: 5, moveTypes: ["Normal"] }], "heat")).toEqual([]);
  });

  it("brings the help of a Pokémon a little closer to the middle of the green zone, the more so the higher its level", () => {
    expect(GREEN_CENTRE).toBe(57.5);
    expect([potAim(0), potAim(50), potAim(100), potAim(250)]).toEqual([0, 0.2, 0.4, 0.4]);
    const cold = startCooking();
    expect(potAct(cold, "chauffer").heat).toBe(51);
    expect(potAct(cold, "chauffer", 50).heat).toBe(52.3);
    expect(potAct(cold, "chauffer", 100).heat).toBe(53.6);
    // Past the middle, it comes back towards it.
    expect(potAct({ ...cold, heat: 50 }, "chauffer", 100).heat).toBe(62.6);
    expect(potAct({ ...cold, heat: 80 }, "refroidir", 100).heat).toBe(61.4);
    // Away from the middle, the level changes nothing; the fan of the player has none.
    expect(potAct({ ...cold, heat: 60 }, "chauffer", 100).heat).toBe(76);
    expect(potAct({ ...cold, heat: 50 }, "refroidir", 100).heat).toBe(34);
    expect(potAct(cold, "attiser", 100).heat).toBe(43);
    expect(potAct({ ...cold, heat: 95 }, "chauffer").heat).toBe(100);
    expect(potAct({ ...cold, heat: 5 }, "refroidir").heat).toBe(0);
  });

  it("scores the time in the green zone and the time stirring regularly, half each, over 30 seconds", () => {
    let cooking = startCooking();
    expect(cooking.heat).toBeLessThan(GREEN_ZONE[0]);
    // The fan raises the heat, the fire dies down by itself.
    cooking = potAct(potAct(cooking, "attiser"), "attiser");
    expect(cooking.heat).toBe(51);
    cooking = cookingStep(cooking, 1, 1, calm);
    expect(cooking.heat).toBe(48);
    expect(cooking).toMatchObject({ elapsed: 1, inZone: 1, regular: 1 });
    // Too slow a spoon does not count; below the green zone (42 at the end of these 2 seconds) neither.
    cooking = cookingStep(cooking, 2, 0.2, calm);
    expect(cooking).toMatchObject({ elapsed: 3, heat: 42, inZone: 1, regular: 1 });
    expect(potAct(cooking, "refroidir").heat).toBe(26);
    expect(potAct(cooking, "chauffer").heat).toBe(58);

    // Always in the zone (the fire fanned when the heat falls under 55), always regular: 100.
    let perfect = { ...startCooking(), heat: 60 };
    for (let second = 0; second < COOKING_SECONDS; second += 1) {
      perfect = cookingStep(perfect.heat < 55 ? potAct(perfect, "attiser") : perfect, 1, 1, calm);
    }
    expect(cookingDone(perfect)).toBe(true);
    expect(cookingScore(perfect)).toBe(100);
    // Once over, nothing changes any more.
    expect(cookingStep(perfect, 5, 0, calm)).toBe(perfect);
    expect(potAct(perfect, "chauffer")).toBe(perfect);
    // Doing nothing: the fire goes out, the spoon stays still.
    let idle = startCooking();
    for (let second = 0; second < COOKING_SECONDS; second += 1) idle = cookingStep(idle, 1, 0, calm);
    expect(cookingScore(idle)).toBe(0);
    // A gust of wind now and then.
    const gusts = [0, 0];
    expect(cookingStep({ ...startCooking(), heat: 60 }, 1, 1, () => gusts.shift() ?? 0.99).heat).toBe(45);
  });

  it("measures the spoon: an eighth of a turn a press, the part of a turn around the pot, the turns of the last second", () => {
    // A press of « Remuer » (demand of 28/12/2026): two a second are regular, one is too slow, more than twelve too fast.
    expect(STIR_TURN).toBe(0.125);
    expect([regularStirring(STIR_TURN), regularStirring(2 * STIR_TURN), regularStirring(12 * STIR_TURN), regularStirring(13 * STIR_TURN)])
      .toEqual([false, true, true, false]);
    const centre = { x: 100, y: 100 };
    expect(turnBetween(centre, { x: 150, y: 100 }, { x: 100, y: 150 })).toBeCloseTo(0.25);
    expect(turnBetween(centre, { x: 100, y: 150 }, { x: 150, y: 100 })).toBeCloseTo(-0.25);
    expect(turnBetween(centre, { x: 50, y: 101 }, { x: 50, y: 99 })).toBeCloseTo(0.0064, 3);
    expect(stirringSpeed([{ at: 0, turn: 0.5 }, { at: 600, turn: -0.25 }, { at: 1200, turn: 0.5 }], 1500)).toBe(0.75);
  });
});
