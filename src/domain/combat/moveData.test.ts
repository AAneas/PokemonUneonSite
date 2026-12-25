import { describe, expect, it } from "vitest";
import capacitesData from "../../data/capacites.json";
import { workbookPokedex } from "../../data/pokemonData";
import { DIVINE_TYPE, TYPE_NAMES } from "../../data/typeEffectiveness";
import {
  defaultMoves, learnsetOf, learntMoves, movesetOf, otherMoves, readInflictedStatus, readPriority, sexesOf, toMove,
  type BattleForms, type Learnset, type MoveData, type Sex,
} from "./moveData";

const { moves, learnsets, battleForms } = capacitesData as unknown as { moves: MoveData[]; learnsets: Learnset[]; battleForms: BattleForms };
const named = (name: string) => toMove(moves.find((move) => move.name === name)!);
/** Every move a Pokémon learns by a level, in the order of its block. */
const levelled = (pokemonId: string, sex?: Sex, origin?: string) => learntMoves(learnsetOf(learnsets, movesetOf(battleForms, pokemonId, origin), sex), 100);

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

  it("are those of its own lines, in a block the forms or the stages of a family share", () => {
    const family: Learnset = {
      pokemon: "Passerouge",
      ids: ["a", "b"],
      moves: [
        { move: "Charge", level: 1 }, { move: "Cru-Ailes", level: 29, ids: ["a"] }, { move: "Picore", level: 29, ids: ["b"] },
        { move: "Vol", when: "CT" }, { move: "Roulade" }, { move: "Abri", ids: [] }, { move: "Secret", level: 3, only: "evo ?" },
      ],
    };
    expect(learnsetOf([family], "c")).toBeUndefined();
    expect(learntMoves(learnsetOf([family], "a"), 100)).toEqual(["Charge", "Cru-Ailes"]);
    expect(learntMoves(learnsetOf([family], "b"), 28)).toEqual(["Charge"]);
    expect(learntMoves(learnsetOf([family], "b"), 29)).toEqual(["Charge", "Picore"]);
    // Without a level: by a CT, or at a level the workbook has still to choose. A line for nobody stays out.
    expect(otherMoves(learnsetOf([family], "a"))).toEqual(["Vol", "Roulade"]);
    expect(otherMoves(undefined)).toEqual([]);
  });

  it("are those of its sex when each sex has a block, and those of its Pokémon for a Méga-evolution", () => {
    const male: Learnset = { pokemon: "Kid", ids: ["k"], sex: "m", moves: [{ move: "Mimi-Queue", level: 1 }] };
    const female: Learnset = { pokemon: "Kid", ids: ["k"], sex: "f", moves: [{ move: "Groz'Yeux", level: 1 }] };
    const plain: Learnset = { pokemon: "Kanga", ids: ["g"], moves: [{ move: "Charge", level: 1 }] };
    const blocks = [male, female, plain];
    expect(sexesOf(blocks, "k")).toEqual(["m", "f"]);
    expect(sexesOf(blocks, "g")).toEqual([]);
    expect(learntMoves(learnsetOf(blocks, "k", "f"), 100)).toEqual(["Groz'Yeux"]);
    expect(learntMoves(learnsetOf(blocks, "k"), 100)).toEqual(["Mimi-Queue"]);
    expect(learntMoves(learnsetOf(blocks, "g", "f"), 100)).toEqual(["Charge"]);
    // A Méga keeps the moves of the Pokémon that changes form: one of those it may come from, the first by default.
    const forms = { Mk: ["k", "g"] };
    expect(movesetOf(forms, "Mk")).toBe("k");
    expect(movesetOf(forms, "Mk", "g")).toBe("g");
    expect(movesetOf(forms, "Mk", "x")).toBe("k");
    expect(movesetOf(forms, "k")).toBe("k");
    expect(learntMoves(learnsetOf(blocks, movesetOf(forms, "Mk"), "f"), 100)).toEqual(["Groz'Yeux"]);
  });
});

describe("the blocks of the workbook", () => {
  it("name Pokémon of the Pokédex, each one in a single block, or one for each sex", () => {
    const known = new Set(workbookPokedex.map((pokemon) => pokemon.id));
    const seen = new Set<string>();
    for (const learnset of learnsets) {
      expect(learnset.ids.length, learnset.pokemon).toBeGreaterThan(0);
      for (const id of learnset.ids) {
        expect(known, `${learnset.pokemon} : ${id}`).toContain(id);
        const key = `${id}|${learnset.sex ?? ""}`;
        expect(seen.has(key), `${id} est dans deux blocs`).toBe(false);
        seen.add(key);
        // Decision of the author (25/12/2026): a Méga-evolution or a Gigamax form learns nothing of its own.
        expect(battleForms[id], `${id} : forme de combat`).toBeUndefined();
      }
      for (const learned of learnset.moves) for (const id of learned.ids ?? []) expect(learnset.ids, `${learnset.pokemon} : ${learned.move}`).toContain(id);
    }
    // Decisions of the author (25/12/2026): the block « Rien » is left out; the one of the family of Évoli serves
    // the Pokémon that have no block of their own, and each of them has one.
    expect(learnsets.map((learnset) => learnset.pokemon)).not.toContain("Rien");
    expect(learnsets.map((learnset) => learnset.pokemon)).not.toContain("evoli & evolitions");
  });

  it("give each form of Motisma the moves of its game", () => {
    // Decision of the author (25/12/2026): the column A of the section says which form a line is for.
    expect(learnsets.find((learnset) => learnset.pokemon === "Motisma")?.ids).toEqual(["U479", "U479N", "U479F", "U479C", "U479D", "U479A", "U479I", "U479V", "U479S"]);
    const course = levelled("U479F");
    expect(course).toEqual(expect.arrayContaining(["Frotte-Frimousse", "Charge", "Danse Flammes", "Vitesse Extrême", "Parabocharge"]));
    expect(course).not.toContain("Gyroballe");
    expect(course).not.toContain("Triplattaque");
    // « Normal, Feu », « Tous sauf Spectre », and « Rien »: Motisma without a game.
    expect(levelled("U479N")).toContain("Vitesse Extrême");
    expect(levelled("U479C")).not.toContain("Vitesse Extrême");
    expect(levelled("U479S")).toContain("Hommage Posthume");
    expect(levelled("U479S")).not.toContain("Parabocharge");
    expect(levelled("U479")).toContain("Triplattaque");
    expect(levelled("U479")).toHaveLength(19);
  });

  it("give the stages and the forms of a family the block that names them, with the lines kept for one of them", () => {
    // Passerouge, Braisillon and Flambusard share a block; « <-- » keeps a line for one of them.
    expect(levelled("U661")).toContain("Cru-Ailes");
    expect(levelled("U662")).toContain("Picore");
    expect(levelled("U662")).not.toContain("Cru-Ailes");
    // Évoli of day and of night: « jour », « nuit ». The Méga-evolution and the Gigamax form keep the moves of the
    // Pokémon they come from, in a fight.
    expect(levelled("U133N")).toContain("Provoc");
    expect(levelled("U133J")).not.toContain("Provoc");
    expect(battleForms.UM133).toEqual(["U133J"]);
    expect(levelled("UM133")).toEqual(levelled("U133J"));
    expect(battleForms.UM6).toEqual(["U6"]);
    expect(levelled("UM6")).toEqual(levelled("U6"));
    expect(battleForms.UG130M).toEqual(["U130M"]);
    // Decisions of the author (25/12/2026): a form may come from several Pokémon, official ones included.
    expect(battleForms.UG972).toEqual(["U972J", "U972N"]);
    expect(battleForms.UM493).toEqual(["0493"]);
    expect(battleForms.UM678f).toEqual(["U678"]);
    const battleFormCount = workbookPokedex.filter((pokemon) => /^Méga-| Gigamax$/.test(pokemon.nameFr)).length;
    expect(Object.keys(battleForms)).toHaveLength(battleFormCount);
    expect(levelled("UG130M")).toEqual(levelled("U130M"));
    // Kidgourou: one entry of the Pokédex, a block for each sex.
    expect(sexesOf(learnsets, "U115-1")).toEqual(["m", "f"]);
    expect(levelled("U115-1", "m")[0]).toBe("Mimi-Queue");
    expect(levelled("U115-1", "f")[0]).toBe("Groz'Yeux");
    // Each one has the block that names it the most precisely.
    expect(learnsetOf(learnsets, "U820")?.pokemon).toBe("Rongrigou");
    expect(learnsetOf(learnsets, "U129Rm")?.pokemon).toBe("Magicarpe de rivière mâle");
    expect(learnsetOf(learnsets, "U129M")?.pokemon).toBe("Magicarpe de mer");
    // A block is for the forms whose talent it writes: Léviator of the sea, not the female of the river.
    expect(levelled("U130Rm")[0]).toBe("Trempette");
    expect(levelled("U130M")[0]).toBe("Tourmente");
    expect(learnsetOf(learnsets, "U130Rf")).toBeUndefined();
    expect(levelled("U115m")[0]).toBe("Mimi-Queue");
    expect(levelled("U115f")[0]).toBe("Groz'Yeux");
  });

  it("keep the moves of Charbi and Wagomine, whose levels are still to be chosen", () => {
    for (const id of ["U837", "U838"]) {
      const learnset = learnsetOf(learnsets, id);
      expect(learnset?.pokemon).toBe("Charbi");
      expect(otherMoves(learnset)).toContain("Gyroballe");
      // Kept for Mothracite, which the Pokédex does not have yet.
      expect(otherMoves(learnset)).not.toContain("Pisto-Poing");
    }
  });
});
