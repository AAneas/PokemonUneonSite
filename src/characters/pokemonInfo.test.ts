import { describe, expect, it } from "vitest";
import { equipableMoves, learnableMoves, learnedHow, STARTERS, starterOf, startingMoves } from "./pokemonInfo";

// What the pages of the characters read of the list of the first Pokémon and of the moves of the workbook.

describe("the first Pokémon and their moves", () => {
  it("finds the entry of each form, a form of day or night keeping its own", () => {
    expect(starterOf("U133J")?.pokedexName).toBe("Évoli de jour");
    expect(starterOf("U133N")?.pokedexName).toBe("Évoli de nuit");
    expect(starterOf("0133")?.pokedexName).toBe("Évoli");
    expect(starterOf("inconnu")).toBeUndefined();
    for (const starter of STARTERS) for (const id of starter.ids) expect(starterOf(id), id).toBe(starter);
  });

  it("starts a Pokémon with four moves at most, the last ones of its level", () => {
    for (const starter of STARTERS.slice(0, 60)) {
      for (const level of [1, 2, 5]) {
        const moves = startingMoves(starter.ids[0], null, level);
        expect(moves.length, `${starter.pokedexName} niveau ${level}`).toBeLessThanOrEqual(4);
        expect(new Set(moves).size).toBe(moves.length);
      }
    }
  });

  it("lists the moves a Pokémon may learn without those of the CTs, which only say whether it may learn them", () => {
    let withMoves = 0;
    for (const starter of STARTERS) {
      const learnable = learnableMoves(starter.ids[0], null);
      if (learnable.length) withMoves += 1;
      expect(learnable.some((move) => move.when === "CT"), starter.pokedexName).toBe(false);
      expect(new Set(learnable.map((move) => move.name)).size).toBe(learnable.length);
      // At its level: those of its level or below, and those learnt otherwise.
      expect(equipableMoves(starter.ids[0], null, 5)).toEqual(learnable.filter((move) => move.level === undefined || move.level <= 5).map((move) => move.name));
    }
    expect(withMoves).toBeGreaterThan(0);
  });

  it("says how a move is learnt, in short", () => {
    expect(learnedHow({ name: "Charge", level: 0 })).toBe("Départ");
    expect(learnedHow({ name: "Charge", level: 12 })).toBe("Niv. 12");
    expect(learnedHow({ name: "Charge", when: "Evo" })).toBe("Évolution");
    expect(learnedHow({ name: "Charge", when: "Res" })).toBe("Res");
    expect(learnedHow({ name: "Charge" })).toBe("Niveau à préciser");
  });
});
