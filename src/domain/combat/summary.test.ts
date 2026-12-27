import { describe, expect, it } from "vitest";
import { conditionLabels, fieldLabels, forcedAction, playTurn, sideLabels, stageLabels, weatherLabel, withCombatant, type BattleState } from "./battle";
import { act, fight, get, loaded, mon, plain } from "./fightTesting";

/** What the screen of a fight says besides its journal (summary.ts). */

const charge = plain("Charge");
const after = (state: BattleState, ...turns: Array<Parameters<typeof playTurn>[1]>) => turns.reduce((current, actions) => playTurn(current, actions, loaded()), state);
const labels = (state: BattleState, id: string) => conditionLabels(state, get(state, id));

describe("what the screen says of a fight", () => {
  it("names the stages of a Pokémon that moved", () => {
    const start = fight([mon("a", [charge]), mon("b", [charge])]);
    expect(stageLabels(get(start, "a"))).toEqual([]);
    const changed = withCombatant(start, "a", (one) => { one.stages.attack = 2; one.stages.speed = -1; one.stages.evasion = 6; });
    expect(stageLabels(get(changed, "a"))).toEqual(["Attaque +2", "Vitesse −1", "Esquive +6"]);
  });

  it("names what a Pokémon prepares, has to do, or may no longer do", () => {
    const start = fight([mon("a", ["Vol", "Ultralaser", "Clonage", "Provoc"]), mon("b", ["Rugissement", charge, "Encore", "Coud Ombre"])]);
    expect(labels(start, "a")).toEqual([]);

    const up = playTurn(start, [act("a", "b")], loaded());
    expect(labels(up, "a")).toEqual(["Prépare Vol (hors d'atteinte)"]);
    expect(forcedAction(up, "a")).toEqual({ kind: "move", move: 0, target: "b" });

    const tired = playTurn(start, [act("a", "b", 1)], loaded());
    expect(labels(tired, "a")).toEqual(["Doit se reposer"]);
    expect(forcedAction(tired, "a")).toEqual({ kind: "rest" });
    expect(forcedAction(playTurn(tired, [], loaded()), "a")).toBeNull();

    expect(labels(playTurn(start, [act("a", "a", 2)], loaded()), "a")).toEqual(["Clone (100 PV)"]);

    // « Provoc » for 3 turns, the one it is used on included: two are left.
    const taunted = playTurn(start, [act("a", "b", 3)], loaded());
    expect(labels(taunted, "b")).toEqual(["Provoc (2 tours)"]);

    // Alpha used « Vol », then Bêta holds it to it and keeps it in the fight.
    const held = after(start, [act("a", "b")], [act("b", "a", 2)], [act("b", "a", 3)]);
    expect(labels(held, "a")).toEqual(["Retenu par Bêta", "Encore : Vol (3 fois)"]);
    expect(forcedAction(held, "a")).toEqual({ kind: "move", move: 0 });
    // Nothing holds it once the Pokémon that held it is gone.
    expect(labels(withCombatant(held, "b", (one) => { one.hp = 0; }), "a")).toEqual(["Encore : Vol (3 fois)"]);
  });

  it("names the item of a Pokémon, and what a move left on it", () => {
    const start = fight([mon("a", ["Vampigraine", "Requiem", "Puissance", "Stockage"], { item: "Loupe" }), mon("b", ["Rugissement"])]);
    expect(labels(start, "a")).toEqual(["Objet : Loupe"]);
    expect(labels(playTurn(start, [act("a", "b")], loaded()), "b")).toEqual(["Vampigraine"]);
    expect(labels(playTurn(start, [act("a", "a", 1)], loaded()), "b")).toEqual(["Requiem (K.O. dans 3 tours)"]);
    expect(labels(playTurn(start, [act("a", "a", 2)], loaded()), "a")).toEqual(["Critique +2", "Objet : Loupe"]);
    expect(labels(after(start, [act("a", "a", 3)], [act("a", "a", 3)]), "a")).toEqual(["Stockage ×2", "Objet : Loupe"]);
  });

  it("names what holds for a side, for the fight and for its weather", () => {
    const start = fight([
      mon("a", ["Protection", "Picots", "Vœu", "Danse Pluie"]), mon("b", ["Champ Psychique", "Distorsion", "Prescience", "Vœu Soin"]),
      mon("d", ["Rugissement"]), mon("s", [charge], { waiting: true }),
    ], { weather: "Zénith" });
    expect([sideLabels(start, "joueurs"), sideLabels(start, "adversaires"), fieldLabels(start), weatherLabel(start)]).toEqual([[], [], [], "Zénith"]);

    const screened = playTurn(start, [act("a", "a"), act("b", "b")], loaded());
    expect(sideLabels(screened, "joueurs")).toEqual(["Protection (4 tours)"]);
    expect(fieldLabels(screened)).toEqual(["Champ Psychique (4 tours)"]);

    const laid = after(start, [act("a", "a", 1), act("b", "b", 1)], [act("a", "a", 1), act("b", "a", 2)]);
    expect(sideLabels(laid, "adversaires")).toEqual(["Picots ×2"]);
    expect(fieldLabels(laid)).toEqual(["Distorsion (3 tours)", "Prescience sur Alpha (fin du tour 4)"]);

    const wished = playTurn(start, [act("a", "a", 2), act("b", "b", 3)], loaded());
    expect(sideLabels(wished, "joueurs")).toEqual(["Vœu (200 PV à la fin du tour 2)"]);
    // Delta is still in the fight: the wish waits for the next Pokémon of its side to enter.
    expect(get(wished, "b").hp).toBe(0);
    expect(sideLabels(wished, "adversaires")).toEqual(["Vœu Soin (pour le prochain entrant)"]);

    const rain = playTurn(start, [act("a", "a", 3)], loaded());
    expect(weatherLabel(rain)).toBe("Pluie (4 tours, puis Zénith)");
    expect(weatherLabel(playTurn(fight([mon("a", ["Danse Pluie"]), mon("b", [charge])]), [act("a", "a")], loaded()))).toBe("Pluie (4 tours)");
  });
});
