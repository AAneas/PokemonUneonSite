import { describe, expect, it } from "vitest";
import officials from "../data/officiels.json";
import { buildPokedex, workbookPokedex, type OfficialPokemon } from "../data/pokemonData";
import workbook from "../data/pokedex.json";
import type { PokemonEntry } from "../types/pokemon";
import {
  equipableMoves, evolvedNames, learnableMoves, learnedHow, starterBoxes, STARTERS, starterOf, startingMoves, withoutDayNight,
} from "./pokemonInfo";

const WHOLE_POKEDEX = buildPokedex(workbook as unknown as PokemonEntry[], officials as unknown as OfficialPokemon[], {}, {});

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

  it("names what each first Pokémon evolves into, for the search: the whole chain, and the species a new pre-evolution comes before", () => {
    // Before the official Pokémon are there, the workbook already names its own species.
    const evolved = evolvedNames(workbookPokedex);
    expect(evolved.get("U23")).toEqual(["Arbok"]);
    expect(evolved.get("U1")).toEqual(["Herbizarre", "Florizarre"]);
    // Petiplant comes before Tropius, which the official games give no pre-evolution.
    expect(evolved.get("U357-1")).toContain("Tropius");
    // Never itself.
    expect(evolved.get("U23")).not.toContain("Abo");
    // Machoc de Sinnoh, in the tab of Sinnoh.
    expect(evolved.get("S66")).toEqual(["Machopeur", "Mackogneur"]);
    for (const starter of STARTERS) expect(evolved.has(starter.ids[0]), starter.pokedexName).toBe(true);
    // An official one says what it becomes, once the official Pokémon are there.
    expect(evolved.get("0023")).toEqual([]);
    expect(evolvedNames(WHOLE_POKEDEX).get("0023")).toEqual(["Arbok"]);
  });

  it("follows the line of each form only (decision of 27/12/2026): Miaouss de Galar alone becomes Berserkatt", () => {
    const evolved = evolvedNames(WHOLE_POKEDEX);
    const becoming = (name: string) => STARTERS.filter((starter) => evolved.get(starter.ids[0])?.includes(name)).map((starter) => starter.pokedexName);
    expect(becoming("Berserkatt")).toEqual(["Miaouss de Galar"]);
    expect(becoming("Persian")).toEqual(expect.arrayContaining(["Miaouss", "Miaouss mâle", "Miaouss femelle"]));
    expect(becoming("Persian")).not.toContain("Miaouss de Galar");
    expect(becoming("Maraiste")).toEqual(["Axoloto"]);
    expect(evolved.get("0194")).toEqual(["Maraiste"]);
    expect(evolved.get("0194P")).toEqual(["Terraiste"]);
    expect(evolved.get("U194")).toEqual(["Axolimbo"]);
    // The whole chain stays: « Flori » finds Bulbizarre, which becomes Florizarre.
    expect(evolved.get("0001")).toEqual(["Herbizarre", "Florizarre"]);
    expect(evolved.get("U1")).toEqual(["Herbizarre", "Florizarre"]);
  });

  it("puts both forms of day and of night of a first Pokémon in one box, the day first", () => {
    const boxes = starterBoxes(STARTERS);
    const eevee = boxes.filter((box) => box.starters.some((starter) => starter.pokedexName.startsWith("Évoli de")));
    expect(eevee).toHaveLength(1);
    expect(eevee[0]).toMatchObject({ day: "U133J", night: "U133N" });
    expect(eevee[0].starter.pokedexName).toBe("Évoli de jour");
    expect(eevee[0].starters.map((starter) => starter.ids[0]).sort()).toEqual(["U133J", "U133N"]);
    // A form of night alone in the list: its form of day beside it, on the left.
    const lumivole = boxes.find((box) => box.starters.some((starter) => starter.ids[0] === "U314T"));
    expect(lumivole).toMatchObject({ day: "U314I", night: "U314T" });
    // One box less for each pair, none for the others.
    const pairs = STARTERS.filter((starter) => starter.dayNight && STARTERS.some((other) => other !== starter && other.dayNight
      && [...other.dayNight.day, ...other.dayNight.night].includes(starter.ids[0]))).length / 2;
    expect(boxes).toHaveLength(STARTERS.length - pairs);
    expect(withoutDayNight("Évoli de jour")).toBe("Évoli");
    expect(withoutDayNight("Lumivole de nuit de Uneon")).toBe("Lumivole de Uneon");
  });

  it("says how a move is learnt, in short", () => {
    expect(learnedHow({ name: "Charge", level: 0 })).toBe("Départ");
    expect(learnedHow({ name: "Charge", level: 12 })).toBe("Niv. 12");
    expect(learnedHow({ name: "Charge", when: "Evo" })).toBe("Évolution");
    expect(learnedHow({ name: "Charge", when: "Res" })).toBe("Res");
    expect(learnedHow({ name: "Charge" })).toBe("Niveau à préciser");
  });
});
