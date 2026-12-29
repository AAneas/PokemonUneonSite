import { describe, expect, it } from "vitest";
import capacitesData from "../../data/capacites.json";
import { DIVINE_TYPE, TYPE_NAMES } from "../../data/typeEffectiveness";
import { STRUGGLE_MOVE, isDamaging } from "./battle";
import { readPriority, type MoveData } from "./moveData";
import { effectOf } from "./moveEffect";
import { MOVE_RULES, moveOf, rulesOf } from "./moveEffects";

const { moves } = capacitesData as unknown as { moves: MoveData[] };
const byName = new Map(moves.map((move) => [move.name, move]));
const named = (name: string) => moveOf(byName.get(name)!);
const kindsOf = (name: string) => named(name).effects?.map((effect) => effect.kind);

describe("the table of the effects", () => {
  it("names moves of the workbook only", () => {
    const unknown = Object.keys(MOVE_RULES).filter((name) => !byName.has(name));
    expect(unknown).toEqual([]);
  });

  it("has every move of the workbook that does something besides its damage", () => {
    const missing = moves
      .filter((move) => move.effect || move.powerNote || move.accuracyNote || move.typeNote || move.categoryNote || move.hits === "variable" || move.power === null)
      .filter((move) => !rulesOf(move.name))
      .map((move) => move.name);
    expect(missing).toEqual([]);
  });

  it("leaves every move playable: a type, a category, an accuracy, and a power for those that deal damage", () => {
    const types = [...TYPE_NAMES, DIVINE_TYPE];
    for (const data of moves) {
      const move = moveOf(data);
      expect(types, data.name).toContain(move.type);
      expect(["Physique", "Spéciale", "Statut"], data.name).toContain(move.category);
      if (move.accuracy !== null) expect(move.accuracy, data.name).toBeGreaterThan(0);
      // A move of the workbook with a power written otherwise than as a number has a rule for it, or is left to the game master.
      if (data.power === null && data.category !== "Statut") {
        const worked = Boolean(effectOf(move.effects, "power") || effectOf(move.effects, "damage") || effectOf(move.effects, "copy") || move.power > 0 || move.effect);
        expect(worked, data.name).toBe(true);
      }
    }
  });

  it("keeps the priority the workbook writes, and gives the others none but those that protect or help", () => {
    const others: string[] = [];
    for (const data of moves) {
      const move = moveOf(data);
      const read = data.effect ? readPriority(data.effect) : null;
      if (read) expect(move.priority, data.name).toBe(read.priority);
      else if (move.priority) others.push(data.name);
    }
    // « Bluff » writes « attaque ne premier »; the others have the priority of the official games (the workbook writes none).
    expect(others.sort()).toEqual([
      "Abri", "Blockhaus", "Bluff", "Coup d'Main", "Détection", "Garde Large", "Multi-Aide", "Par Ici", "Piège de Fil", "Poudre Fureur",
      "Rempart Brûlant", "Ténacité",
    ].sort());
  });

  it("keeps the hits the workbook writes, but for the moves whose « x » multiplies their power", () => {
    expect(named("Balle Graine").hits).toEqual({ min: 2, max: 5 });
    expect(named("Stalactite").hits).toEqual({ min: 2, max: 5 });
    expect(named("Coup Double").hits).toBe(2);
    expect(named("Mandibrûle").hits).toBe(4);
    expect(named("Triple Axel").powers).toEqual([20, 40, 60]);
    expect(named("Prolifération").hits).toBe(10);
    for (const name of ["Baston", "Écho", "Force Ajoutée", "Relâche", "Roulade"]) expect(named(name).hits, name).toBeUndefined();
  });

  it("says what each move does with the general functions", () => {
    expect(named("Flammèche").effects).toEqual([{ kind: "status", status: "Brûlure", chance: 10 }]);
    expect(named("Flammèche").inflicts).toBeUndefined();
    expect(named("Flammèche").effect).toBeUndefined();
    expect(named("Flammèche").description).toBe("10% brûler cible");
    expect(named("Déflagration").effects).toEqual([{ kind: "status", status: "Brûlure", chance: 10 }]);
    expect(named("Flamme Bleue").effects).toEqual([{ kind: "status", status: "Brûlure", chance: 20 }]);
    expect(named("Danse Lames")).toMatchObject({ aim: "lanceur", effects: [{ kind: "stages", on: "lanceur", changes: { attack: 2 } }] });
    expect(named("Rugissement")).toMatchObject({ sound: true, effects: [{ kind: "stages", on: "cible", changes: { attack: -1 } }] });
    expect(named("Psyko").effects).toEqual([{ kind: "stages", on: "cible", changes: { specialDefense: -1 }, chance: 10 }]);
    expect(named("Close Combat").effects).toEqual([{ kind: "stages", on: "lanceur", changes: { defense: -1, specialDefense: -1 } }]);
    expect(kindsOf("Crocs Feu")).toEqual(["status", "flinch"]);
    expect(named("Vampibaiser").effects).toEqual([{ kind: "drain", fraction: 3 / 4 }]);
    expect(named("Abîme")).toMatchObject({ accuracy: 30, effects: [{ kind: "damage", rule: "ko" }] });
    expect(named("Glaciation").effects).toEqual([{ kind: "damage", rule: "ko" }, { kind: "level-accuracy", base: 30 }]);
    expect(named("Ball'Météo")).toMatchObject({ power: 50, type: "Normal" });
    expect(named("Séisme").aim).toBe("tous les autres");
    expect(named("Éclat Spectral").aim).toBe("adversaires");
    expect(named("Tempête Florale")).toMatchObject({ aim: "au choix", upTo: 3, split: true });
    expect(named("Abri")).toMatchObject({ priority: 4, aim: "lanceur", effects: [{ kind: "protect" }] });
    expect(named("Vive-Attaque")).toMatchObject({ priority: 1, effects: [] });
    expect(named("Vendetta").priority).toBe(-1);
    expect(named("Charge").effects).toBeUndefined();
  });

  it("leaves to the game master what the fight cannot play, and only that", () => {
    const manual = moves.filter((move) => moveOf(move).effect).map((move) => move.name).sort((a, b) => a.localeCompare(b, "fr"));
    expect(manual).toEqual([
      "Après Vous", "Conversion Jeu", "Danse Buisson", "Dégommage", "Échange", "Éternuement", "Explosion", "Force Nature", "Garde-à-Joues",
      "Imitation", "Mains Jointes", "Métronome", "Picore", "Piqûre", "Pluie Térastrale", "Rayon Spectral", "Soucigraine", "Téra Explosion",
    ].sort((a, b) => a.localeCompare(b, "fr")));
    expect(named("Explosion").effect).toContain("Moiteur");
    expect(named("Explosion").description).toContain("Rend K.O. le lanceur");
  });

  it("keeps « Lutte » as the workbook writes it", () => {
    const struggle = named("Lutte");
    expect(struggle).toMatchObject({ type: STRUGGLE_MOVE.type, category: STRUGGLE_MOVE.category, power: STRUGGLE_MOVE.power, accuracy: STRUGGLE_MOVE.accuracy });
    expect(struggle.effects).toEqual(STRUGGLE_MOVE.effects);
  });

  it("knows which moves deal damage", () => {
    for (const name of ["Charge", "Abîme", "Riposte", "Contre", "Frappe Atlas", "Ball'Météo", "Croc Fatal", "Tout ou Rien", "Relâche"]) expect(isDamaging(named(name)), name).toBe(true);
    for (const name of ["Rugissement", "Abri", "Blabla Dodo", "Métronome", "Dégommage", "Danse Buisson", "Vœu"]) expect(isDamaging(named(name)), name).toBe(false);
  });
});
