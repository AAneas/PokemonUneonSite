import { describe, expect, it } from "vitest";
import { defaultMoves } from "../domain/combat/moveData";
import { gigamaxOf, learnsetOf, megaFormsOf, movesOf, workbookEntry } from "./combatData";

// The forms a Pokémon takes when it mega-evolves (demand of 28/12/2026): its Méga form, the one chosen when it has
// several; the illustration of its Gigamax when it has no Méga form.

describe("the forms of a Méga-evolution", () => {
  it("gives the Méga form of the Pokédex: statistics, types, talent and illustration", () => {
    const [form, ...others] = megaFormsOf("U6", "m");
    expect(others).toEqual([]);
    expect(form.id).toBe("UM6");
    expect(form.form).toMatchObject({ id: "UM6", name: "Méga-Dracaufeu", types: workbookEntry("UM6")!.types });
    expect(form.form.baseStats).toHaveLength(6);
  });

  it("proposes each Méga form of a Pokémon that has several", () => {
    expect(megaFormsOf("U898").map((choice) => choice.id).sort()).toEqual(["UM898", "UMG898"]);
  });

  it("finds the Gigamax form of a Pokémon without a Méga form, for its illustration", () => {
    expect(megaFormsOf("U248R")).toEqual([]);
    expect(gigamaxOf("U248R")).toMatch(/^UG/);
    expect(gigamaxOf("U1")).toBeNull();
  });

  it("names the forms of an official Pokémon after its number", () => {
    const entries = new Map([
      ["0006", { id: "0006", nameFr: "Dracaufeu", types: ["Feu", "Vol"], baseStats: [78, 84, 78, 109, 85, 100] }],
      ["M0006X", { id: "M0006X", nameFr: "Méga-Dracaufeu X", types: ["Feu", "Dragon"], baseStats: [78, 130, 111, 130, 85, 100], ability: "Griffe Dure" }],
      ["M0006Y", { id: "M0006Y", nameFr: "Méga-Dracaufeu Y", types: ["Feu", "Vol"], baseStats: [78, 104, 78, 159, 115, 100], ability: "Sécheresse" }],
      ["G0006", { id: "G0006", nameFr: "Dracaufeu Gigamax", types: ["Feu", "Vol"], baseStats: [78, 84, 78, 109, 85, 100] }],
    ]);
    const lookup = (id: string) => entries.get(id) as never;
    expect(megaFormsOf("0006", "m", lookup).map((choice) => [choice.form.name, choice.form.talent])).toEqual([["Méga-Dracaufeu X", "Griffe Dure"], ["Méga-Dracaufeu Y", "Sécheresse"]]);
    expect(gigamaxOf("0006", lookup)).toBe("G0006");
  });
});

describe("the moves of the official Pokémon", () => {
  it("teaches those the workbook does not know what Poképédia gives them, rather than Lutte alone", () => {
    const moves = movesOf(defaultMoves(learnsetOf("0297"), 49));
    expect(moves).toHaveLength(4);
    expect(moves.every((move) => move.power !== undefined || move.category === "Statut")).toBe(true);
  });

  it("lends a champion of Uneon the workbook does not teach yet the moves of the official Pokémon of its number", () => {
    expect(learnsetOf("U297")).toBeUndefined();
    expect(defaultMoves(learnsetOf("U297", undefined, undefined, true), 49)).toEqual(defaultMoves(learnsetOf("0297"), 49));
    expect(defaultMoves(learnsetOf("U6", "m", undefined, true), 8)).toEqual(defaultMoves(learnsetOf("U6", "m"), 8));
    expect(defaultMoves(learnsetOf("U6", "m", undefined, true), 8)).not.toEqual(defaultMoves(learnsetOf("0006"), 8));
  });
});
