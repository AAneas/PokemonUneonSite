import { describe, expect, it } from "vitest";
import capacitesData from "../../data/capacites.json";
import { DIVINE_TYPE, TYPE_NAMES } from "../../data/typeEffectiveness";
import { defaultMoves, learntMoves, readInflictedStatus, readPriority, toMove, type Learnset, type MoveData } from "./moveData";

const { moves, learnsets } = capacitesData as unknown as { moves: MoveData[]; learnsets: Learnset[] };
const named = (name: string) => toMove(moves.find((move) => move.name === name)!);

describe("the moves of the workbook", () => {
  it("are all playable: a type of the table, a category, a power and an accuracy", () => {
    expect(moves.length).toBeGreaterThan(600);
    const types = [...TYPE_NAMES, DIVINE_TYPE];
    for (const data of moves) {
      const move = toMove(data);
      expect(types, data.name).toContain(move.type);
      expect(["Physique", "Spéciale", "Statut"], data.name).toContain(move.category);
      expect(move.power, data.name).toBeGreaterThanOrEqual(0);
      if (move.accuracy !== null) expect(move.accuracy, data.name).toBeGreaterThan(0);
    }
    expect(new Set(moves.map((move) => move.name)).size).toBe(moves.length);
  });

  it("keep what the workbook says", () => {
    expect(named("Charge")).toEqual({ name: "Charge", type: "Normal", category: "Physique", power: 40, accuracy: 100 });
    expect(named("Flammèche")).toMatchObject({ type: "Feu", category: "Spéciale", power: 40, inflicts: { status: "Brûlure", chance: 10 } });
    expect(named("Flammèche").effect).toBeUndefined();
    // Always hits: no accuracy to roll.
    expect(named("Météores").accuracy).toBeNull();
  });

  it("turn « 25x » into 2 to 5 hits, « 35*2 » into two hits and « 20+40+60 » into three hits of their own power", () => {
    expect(named("Balle Graine")).toMatchObject({ power: 25, hits: { min: 2, max: 5 } });
    expect(named("Coup Double")).toMatchObject({ power: 35, hits: 2 });
    expect(named("Triple Axel")).toMatchObject({ power: 20, powers: [20, 40, 60] });
  });

  it("leave to the game master what is not a number", () => {
    const abyss = named("Abîme");
    expect(abyss).toMatchObject({ power: 0, category: "Physique", accuracy: 30 });
    expect(abyss.effect).toContain("Force : OHKO");
    expect(named("Abri").effect).toContain("Précision : Forcément, puis divisé par 2");
  });

  it("give their priority to the moves that strike first", () => {
    expect(named("Ombre Portée")).toMatchObject({ priority: 1 });
    expect(named("Ombre Portée").effect).toBeUndefined();
    expect(named("Vive-Attaque").priority).toBe(1);
    expect(named("Vendetta").priority).toBe(-1);
    expect(named("Charge").priority).toBeUndefined();
  });
});

describe("the status read in an effect", () => {
  it("reads one status with its chances", () => {
    expect(readInflictedStatus("10% brûler cible")).toEqual({ status: "Brûlure", chance: 10, whole: true });
    expect(readInflictedStatus("30% paralyser cible")).toEqual({ status: "Paralysie", chance: 30, whole: true });
    expect(readInflictedStatus("50% empoisonner gravement")).toEqual({ status: "Poison grave", chance: 50, whole: true });
    expect(readInflictedStatus("40% d'empoisonner cible")).toEqual({ status: "Poison", chance: 40, whole: true });
    expect(readInflictedStatus("20% de rendre confus")).toEqual({ status: "Confusion", chance: 20, whole: true });
    expect(readInflictedStatus("10% gel cibles")).toEqual({ status: "Gel", chance: 10, whole: true });
  });

  it("says when the effect holds more than the status", () => {
    expect(readInflictedStatus("10% paralyser + 10% apeurer cible")).toEqual({ status: "Paralysie", chance: 10, whole: false });
    expect(named("Crocs Éclair").effect).toContain("le site a déjà tiré : Paralysie, 10 %");
  });

  it("reads a status that is sure", () => {
    expect(readInflictedStatus("Paralyse cible")).toEqual({ status: "Paralysie", chance: 100, whole: true });
    expect(readInflictedStatus("endort la cible")).toEqual({ status: "Sommeil", chance: 100, whole: true });
    expect(readInflictedStatus("empoisonne gravement cible")).toEqual({ status: "Poison grave", chance: 100, whole: true });
    expect(readInflictedStatus("rend cible confuse")).toEqual({ status: "Confusion", chance: 100, whole: true });
  });

  it("leaves to the game master what is not plain", () => {
    expect(readInflictedStatus("6,67% brûler, 6,67% geler, 6,67% paralyser cible")).toBeNull();
    expect(readInflictedStatus("50% d'empoisonner, paralyser ou endormir cible")).toBeNull();
    expect(readInflictedStatus("50% amour cible sexe opposé")).toBeNull();
    expect(readInflictedStatus("puissance double si cible empoisonnée")).toBeNull();
    expect(readInflictedStatus("Doit attaquer Colère pendant 2 ou 3 tours, puis tombe confus")).toBeNull();
    expect(readInflictedStatus("Baisse l'attaque adverse")).toBeNull();
  });

  it("reads the priority", () => {
    expect(readPriority("Priorité +1")).toEqual({ priority: 1, whole: true });
    expect(readPriority("Attaque prioritaire +1, échoue si cible ne prépare pas une attaque")).toEqual({ priority: 1, whole: false });
    expect(readPriority("Permet de choisir l'ordre du tour mais doit se placer en dernier")).toBeNull();
  });
});

describe("the moves a Pokémon knows", () => {
  const mimiqui = learnsets.find((learnset) => learnset.pokemon === "Mimiqui");

  it("are those it learnt by its level, the last four by default", () => {
    expect(learntMoves(mimiqui, 0)).toEqual(["Griffe", "Étonnement", "Photocopie"]);
    expect(defaultMoves(mimiqui, 10)).toEqual(["Étonnement", "Photocopie", "Ombre Portée", "Rugissement"]);
    expect(defaultMoves(mimiqui, 100)).toHaveLength(4);
    expect(defaultMoves(undefined, 50)).toEqual([]);
  });

  it("are all moves of the list", () => {
    const names = new Set(moves.map((move) => move.name));
    for (const learnset of learnsets) for (const learned of learnset.moves) expect(names, `${learnset.pokemon} : ${learned.move}`).toContain(learned.move);
  });
});
