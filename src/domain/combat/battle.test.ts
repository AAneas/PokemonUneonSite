import { describe, expect, it } from "vitest";
import { scriptedDice } from "../dice";
import {
  createBattle, createCombatant, effectiveSpeed, playTurn, suggestAction, throwBall, withCombatant, withStage,
  type BattleAction, type BattleState, type CombatantInput, type Move,
} from "./battle";

const charge: Move = { name: "Charge", type: "Normal", category: "Physique", power: 40, accuracy: 100 };
const rugissement: Move = { name: "Rugissement", type: "Normal", category: "Statut", power: 0, accuracy: 100, effect: "Baisse l'attaque adverse" };
const stats = { hp: 60, attack: 17, defense: 21, specialAttack: 30, specialDefense: 12, speed: 20 };

/** Row 9 of 💥Combats: level 10, Attack 17, power 40, Normal, against a Defense of 21: 6 damage, 9 on a critical hit. */
const player: CombatantInput = { id: "j", name: "Évoli", side: "joueurs", level: 10, types: ["Feu"], stats, moves: [charge, rugissement] };
const wild: CombatantInput = { id: "s", name: "Zigzaton", side: "adversaires", level: 10, types: ["Ténèbres", "Poison"], stats: { ...stats, speed: 10 }, moves: [charge] };

const attack = (actor: string, target: string, move = 0, extra: Partial<Extract<BattleAction, { kind: "move" }>> = {}): BattleAction =>
  ({ kind: "move", actor, target, move, ...extra });
const hpOf = (state: BattleState, id: string) => state.combatants.find((combatant) => combatant.id === id)!.hp;
const battle = (players: CombatantInput[] = [player], wilds: CombatantInput[] = [wild], options: { weather?: BattleState["weather"] } = {}) =>
  createBattle({ combatants: [...players, ...wilds], seed: "combat-de-test", ...options });

describe("a turn of a fight", () => {
  it("plays the fastest first, with a d100 for accuracy then a d20 for the critical hit", () => {
    const dice = scriptedDice([50, 10, 50, 10]);
    const next = playTurn(battle(), [attack("s", "j"), attack("j", "s")], dice);

    expect(next.log.filter((event) => event.kind === "move").map((event) => event.actor)).toEqual(["j", "s"]);
    expect(dice.rolls.map((roll) => roll.label)).toEqual(["Précision", "Critique", "Précision", "Critique"]);
    expect(hpOf(next, "s")).toBe(60 - 6);
    expect(next.turn).toBe(1);
    expect(next.attacked).toBe(true);
    expect(next.outcome).toBeNull();
  });

  it("does not change the state it was given", () => {
    const start = battle();
    const copy = JSON.stringify(start);
    playTurn(start, [attack("j", "s")]);
    expect(JSON.stringify(start)).toBe(copy);
  });

  it("deals a critical hit on a 20 of the d20, on 19 too with a Griffe Rasoir", () => {
    expect(hpOf(playTurn(battle(), [attack("j", "s")], scriptedDice([50, 20])), "s")).toBe(60 - 9);
    expect(hpOf(playTurn(battle(), [attack("j", "s")], scriptedDice([50, 19])), "s")).toBe(60 - 6);
    const sharp = battle([{ ...player, item: "Griffe Rasoir" }]);
    const next = playTurn(sharp, [attack("j", "s")], scriptedDice([50, 19]));
    expect(hpOf(next, "s")).toBe(60 - 9);
    expect(next.log.find((event) => event.kind === "damage")).toMatchObject({ critical: true, damage: 9 });
  });

  it("misses when the d100 is above the accuracy, and rolls no critical hit then", () => {
    const dice = scriptedDice([96]);
    const next = playTurn(battle([{ ...player, moves: [{ ...charge, accuracy: 95 }] }]), [attack("j", "s")], dice);
    expect(hpOf(next, "s")).toBe(60);
    expect(next.log.map((event) => event.kind)).toEqual(["move", "miss"]);
    expect(dice.rolls).toHaveLength(1);
  });

  it("lets a Loupe turn a miss into a hit", () => {
    const players = [{ ...player, item: "Loupe" as const, moves: [{ ...charge, accuracy: 80 }] }];
    expect(hpOf(playTurn(battle(players), [attack("j", "s")], scriptedDice([88, 1])), "s")).toBe(54);
  });

  it("always hits with an accuracy of « - », at −6 accuracy and +6 evasion", () => {
    let state = battle([{ ...player, moves: [{ ...charge, accuracy: null }] }]);
    state = withStage(state, "j", "accuracy", -6);
    state = withStage(state, "s", "evasion", 6);
    const dice = scriptedDice([1]);
    const next = playTurn(state, [attack("j", "s")], dice);
    expect(hpOf(next, "s")).toBe(54);
    expect(dice.rolls.map((roll) => roll.label)).toEqual(["Critique"]);
  });

  it("adds the STAB, and uses the special statistics for a special move", () => {
    const stab = battle([{ ...player, types: ["Normal"] }]);
    expect(hpOf(playTurn(stab, [attack("j", "s")], scriptedDice([1, 1])), "s")).toBe(60 - 8);
    // Special Attack 30 against Special Defense 12: ⌊6 × 30 × 40 / 12⌋ = 600; 600 / 50 + 2 = 14; × 1,29 = 18,06.
    const special = battle([{ ...player, moves: [{ ...charge, name: "Météores", category: "Spéciale" }] }]);
    expect(hpOf(playTurn(special, [attack("j", "s")], scriptedDice([1, 1])), "s")).toBe(60 - 18);
  });

  it("has no effect on a type that is immune, without a critical roll", () => {
    const dice = scriptedDice([1]);
    const next = playTurn(battle([player], [{ ...wild, types: ["Spectre"] }]), [attack("j", "s")], dice);
    expect(hpOf(next, "s")).toBe(60);
    expect(next.log.map((event) => event.kind)).toEqual(["move", "no-effect"]);
    expect(dice.rolls).toHaveLength(1);
  });

  it("applies the weather to the damage", () => {
    const fire = { ...charge, name: "Flammèche", type: "Feu", category: "Spéciale" as const };
    const players = [{ ...player, types: ["Eau"], moves: [fire] }];
    const wilds = [{ ...wild, types: ["Normal"] }];
    const damage = (weather: BattleState["weather"]) => 60 - hpOf(playTurn(battle(players, wilds, { weather }), [attack("j", "s")], scriptedDice([1, 1])), "s");
    expect([damage("Rien"), damage("Zénith"), damage("Pluie")]).toEqual([18, 27, 9]);
  });

  it("rolls accuracy and critical hit for each hit of a move of 2 to 5 hits", () => {
    const fury: Move = { ...charge, name: "Combo-Griffe", power: 18, hits: { min: 2, max: 5 } };
    // The number of hits (18 on the d20: 5 hits), then a d100 and a d20 for each hit.
    const dice = scriptedDice([18, 1, 1, 1, 20, 100, 1, 1, 1, 1]);
    const next = playTurn(battle([{ ...player, moves: [{ ...fury, accuracy: 90 }] }]), [attack("j", "s")], dice);
    expect(dice.rolls.filter((roll) => roll.label === "Critique")).toHaveLength(4);
    expect(dice.rolls.filter((roll) => roll.label === "Précision")).toHaveLength(5);
    const hits = next.log.filter((event) => event.kind === "damage");
    expect(hits.map((event) => event.critical)).toEqual([false, true, false, false]);
    expect(next.log.filter((event) => event.kind === "miss")).toHaveLength(1);
    // ⌊6 × 17 × 18 / 21⌋ = 87; 87 / 50 = 1; 1 + 2 = 3; × 1,29 = 3,87: 4 by hit, 6 on a critical hit.
    expect(hpOf(next, "s")).toBe(60 - 4 - 6 - 4 - 4);
  });

  it("gives each hit its own power when they differ", () => {
    const axel: Move = { ...charge, name: "Triple Axel", power: 20, powers: [20, 40, 60] };
    const next = playTurn(battle([{ ...player, moves: [axel] }]), [attack("j", "s")], scriptedDice([1, 1, 1, 1, 1, 1]));
    // ⌊⌊6 × 17 × power / 21⌋ / 50⌋ + 2 = 3, 5 then 7; × 1,29: 4, 6 and 9 damage.
    expect(next.log.filter((event) => event.kind === "damage").map((event) => event.damage)).toEqual([4, 6, 9]);
  });

  it("lets the game master give the number of hits", () => {
    const fury: Move = { ...charge, power: 18, hits: { min: 2, max: 5 } };
    const next = playTurn(battle([{ ...player, moves: [fury] }]), [attack("j", "s", 0, { hits: 2 })], scriptedDice([1, 1, 1, 1]));
    expect(next.log.filter((event) => event.kind === "damage")).toHaveLength(2);
  });

  it("plays a status move with an accuracy roll and no damage, and leaves its effect to the game master", () => {
    const next = playTurn(battle(), [attack("j", "s", 1)], scriptedDice([40]));
    expect(hpOf(next, "s")).toBe(60);
    expect(next.attacked).toBe(false);
    expect(next.log.map((event) => event.kind)).toEqual(["move", "effect"]);
    expect(next.log[1].text).toContain("Baisse l'attaque adverse");
  });

  it("gives a status with the third roll", () => {
    const ember: Move = { ...charge, name: "Flammèche", type: "Feu", inflicts: { status: "Brûlure", chance: 10 } };
    const players = [{ ...player, moves: [ember] }];
    const burnt = playTurn(battle(players), [attack("j", "s")], scriptedDice([1, 1, 10]));
    expect(burnt.combatants[1].status).toEqual({ name: "Brûlure", turns: 0 });
    // The burn takes 1/16 of 60 HP at the end of the turn.
    expect(burnt.log.at(-1)).toMatchObject({ kind: "status-damage", damage: 3, status: "Brûlure" });
    const spared = playTurn(battle(players), [attack("j", "s")], scriptedDice([1, 1, 11]));
    expect(spared.combatants[1].status).toBeNull();
    // The roll of the effect that did not happen stays under its move.
    expect(spared.log.at(-1)).toMatchObject({ kind: "effect", text: "Pas d'effet supplémentaire.", rolls: [{ label: "Effet : Brûlure", value: 11 }] });
    // A Pokémon that already has a status keeps it.
    const frozen = playTurn(battle(players, [{ ...wild, status: ["Paralysie"] }]), [attack("j", "s")], scriptedDice([1, 1, 1]));
    expect(frozen.combatants[1].status?.name).toBe("Paralysie");
    expect(frozen.log.some((event) => event.kind === "no-effect" && event.status === "Brûlure")).toBe(true);
  });

  it("keeps four moves at most", () => {
    expect(() => createCombatant({ ...player, moves: [charge, charge, charge, charge, charge] })).toThrow("4 capacités");
    expect(createCombatant({ ...player, moves: [charge, charge, charge, charge] }).moves).toHaveLength(4);
  });

  it("refuses two actions of the same Pokémon, an unknown move or an unknown target", () => {
    expect(() => playTurn(battle(), [attack("j", "s"), attack("j", "s")])).toThrow("une action par tour");
    expect(() => playTurn(battle(), [attack("j", "s", 3)])).toThrow("capacité");
    expect(() => playTurn(battle(), [attack("j", "x")])).toThrow("Cible inconnue");
  });
});

describe("the end of a fight", () => {
  const weak = { ...wild, hp: 5 };

  it("is a victory when every opponent fainted, and the Pokémon that fainted does not play", () => {
    const dice = scriptedDice([1, 1]);
    const next = playTurn(battle([player], [weak]), [attack("j", "s"), attack("s", "j")], dice);
    expect(next.outcome).toBe("victoire");
    expect(hpOf(next, "s")).toBe(0);
    expect(hpOf(next, "j")).toBe(60);
    expect(next.log.map((event) => event.kind)).toEqual(["move", "damage", "faint", "outcome"]);
    expect(() => playTurn(next, [])).toThrow("terminé");
  });

  it("is a defeat when every Pokémon of the players fainted", () => {
    const next = playTurn(battle([{ ...player, hp: 3, stats: { ...stats, speed: 1 } }]), [attack("s", "j")], scriptedDice([1, 1]));
    expect(next.outcome).toBe("défaite");
  });

  it("stops on a flight, which changes no HP", () => {
    const start = battle([{ ...player, hp: 31 }]);
    const next = playTurn(start, [{ kind: "flee", actor: "j" }, attack("s", "j")], scriptedDice([]));
    expect(next.outcome).toBe("fuite");
    expect(next.combatants.map((combatant) => combatant.hp)).toEqual([31, 60]);
    expect(next.log.map((event) => event.kind)).toEqual(["flee", "outcome"]);
  });

  it("goes on while a Pokémon of the players is left, and aims at the next opponent when the target is gone", () => {
    const second = { ...player, id: "j2", name: "Pichu", stats: { ...stats, speed: 5 } };
    const other = { ...wild, id: "s2", name: "Chenipan", stats: { ...stats, speed: 1 } };
    const start = battle([player, second], [weak, other]);
    const next = playTurn(start, [{ kind: "flee", actor: "j2" }, attack("j", "s"), attack("s2", "j2")], scriptedDice([1, 1, 1, 1]));
    expect(next.outcome).toBeNull();
    expect(hpOf(next, "s")).toBe(0);
    // Chenipan aimed at Pichu, who left: it hits Évoli.
    expect(hpOf(next, "j")).toBe(60 - 6);
    expect(hpOf(next, "j2")).toBe(60);
  });
});

describe("a side whose Pokémon fight one after the other", () => {
  const weak = { ...wild, hp: 5 };
  const reserve = { ...wild, id: "s2", name: "Chenipan", waiting: true };

  it("keeps the next Pokémon in reserve, out of reach, until the one before faints: it enters at the end of the turn", () => {
    const start = battle([player], [weak, reserve]);
    expect(start.combatants[2].waiting).toBe(true);
    // Not a target while it waits: the move aimed at it goes to the Pokémon in the fight.
    expect(suggestAction(start, "j")).toMatchObject({ target: "s" });
    const next = playTurn(start, [attack("j", "s"), attack("s", "j")], scriptedDice([1, 1]));
    expect(next.outcome).toBeNull();
    expect(hpOf(next, "s")).toBe(0);
    expect(next.combatants[2].waiting).toBeUndefined();
    expect(next.log.map((event) => event.kind)).toEqual(["move", "damage", "faint", "enter"]);
    expect(next.log.at(-1)!.text).toBe("Chenipan entre en combat.");
    // Then it fights; once it faints too, the fight is won.
    const won = playTurn(withCombatant(next, "s2", (combatant) => { combatant.hp = 5; }), [attack("j", "s2")], scriptedDice([1, 1]));
    expect(won.outcome).toBe("victoire");
  });

  it("brings the next one in after a capture, and leaves with the whole side on a flight of the whole side", () => {
    const { state } = throwBall(battle([player], [wild, reserve]), "s", { ball: "Master Ball" }, scriptedDice([1]));
    expect(state.outcome).toBeNull();
    expect(state.log.map((event) => event.text).at(-1)).toBe("Chenipan entre en combat.");
    const fled = playTurn(battle([player, { ...player, id: "j2", name: "Pichu", waiting: true }]), [{ kind: "flee", actor: "j", whole: true }], scriptedDice([]));
    expect(fled.outcome).toBe("fuite");
    expect(fled.combatants.find((combatant) => combatant.id === "j2")!.fled).toBe(true);
  });

  it("brings the next wild Pokémon in when one flees alone (a click), not when its whole team flees (a long click)", () => {
    const alone = playTurn(battle([player], [wild, reserve]), [{ kind: "flee", actor: "s" }], scriptedDice([]));
    expect(alone.outcome).toBeNull();
    expect(alone.combatants.find((combatant) => combatant.id === reserve.id)).toMatchObject({ fled: false });
    expect(alone.log.map((event) => event.text)).toContain("Chenipan entre en combat.");
    const all = playTurn(battle([player], [wild, reserve]), [{ kind: "flee", actor: "s", whole: true }], scriptedDice([]));
    expect(all.outcome).toBe("fuite");
  });
});

describe("statuses in a fight", () => {
  const withStatus = (status: CombatantInput["status"], extra: Partial<CombatantInput> = {}) => battle([{ ...player, status, ...extra }]);

  it("lowers the Attack of a burnt Pokémon to three quarters", () => {
    // ⌊17 × 0,75⌋ = 12: ⌊6 × 12 × 40 / 21⌋ = 137; 137 / 50 = 2; 2 + 2 = 4; × 1,29 = 5,16.
    const next = playTurn(withStatus(["Brûlure"]), [attack("j", "s")], scriptedDice([1, 1]));
    expect(hpOf(next, "s")).toBe(60 - 5);
    expect(hpOf(next, "j")).toBe(60 - 3);
  });

  it("halves the Speed of a paralysed Pokémon, which loses its turn one time in four", () => {
    const start = withStatus(["Paralysie"]);
    expect(effectiveSpeed(start.combatants[0])).toBe(10);
    const stuck = playTurn(start, [attack("j", "s")], scriptedDice([25]));
    expect(stuck.log.map((event) => event.kind)).toEqual(["skip"]);
    const free = playTurn(start, [attack("j", "s")], scriptedDice([26, 1, 1]));
    expect(hpOf(free, "s")).toBe(54);
  });

  it("thaws a frozen Pokémon one time in five, after five turns at most, or with a Feu move", () => {
    let state = withStatus(["Gel"]);
    for (let turn = 1; turn <= 5; turn += 1) {
      state = playTurn(state, [attack("j", "s")], scriptedDice([21]));
      expect(state.log.at(-1)).toMatchObject({ kind: "skip", status: "Gel" });
    }
    // Sixth turn: no roll, it thaws and plays.
    state = playTurn(state, [attack("j", "s")], scriptedDice([1, 1]));
    expect(state.combatants[0].status).toBeNull();
    expect(hpOf(state, "s")).toBe(54);

    const lucky = playTurn(withStatus(["Gel"]), [attack("j", "s")], scriptedDice([20, 1, 1]));
    expect(lucky.log.map((event) => event.kind)).toEqual(["status-end", "move", "damage"]);

    const fire: Move = { ...charge, name: "Flammèche", type: "Feu" };
    const stillFrozen = playTurn(battle([player], [{ ...wild, status: ["Gel"] }]), [attack("j", "s")], scriptedDice([1, 1]));
    expect(stillFrozen.combatants[1].status?.name).toBe("Gel");
    const thawed = playTurn(battle([{ ...player, moves: [fire] }], [{ ...wild, status: ["Gel"] }]), [attack("j", "s")], scriptedDice([1, 1]));
    expect(thawed.combatants[1].status).toBeNull();
  });

  it("puts a Pokémon to sleep for d3 + 1 turns", () => {
    const lullaby: Move = { name: "Berceuse", type: "Normal", category: "Statut", power: 0, accuracy: 55, inflicts: { status: "Sommeil", chance: 100 } };
    let state = battle([{ ...player, moves: [lullaby] }]);
    // Accuracy 55, then a 3 on the d3: four turns of sleep.
    state = playTurn(state, [attack("j", "s")], scriptedDice([55, 3]));
    expect(state.combatants[1].status).toEqual({ name: "Sommeil", turns: 4 });
    for (let turn = 1; turn <= 4; turn += 1) {
      state = playTurn(state, [attack("s", "j")], scriptedDice([]));
      expect(state.log.at(-1)).toMatchObject({ kind: "skip", status: "Sommeil" });
    }
    state = playTurn(state, [attack("s", "j")], scriptedDice([1, 1]));
    expect(state.combatants[1].status).toBeNull();
    expect(hpOf(state, "j")).toBeLessThan(60);
  });

  it("takes the HP of poison, bad poison and curse at the end of each turn", () => {
    const poisoned = playTurn(withStatus(["Poison"]), [], scriptedDice([]));
    expect(hpOf(poisoned, "j")).toBe(60 - 7);

    let state = withStatus(["Poison grave"], { stats: { ...stats, hp: 160 } });
    const lost: number[] = [];
    for (let turn = 1; turn <= 3; turn += 1) {
      const before = hpOf(state, "j");
      state = playTurn(state, [], scriptedDice([]));
      lost.push(before - hpOf(state, "j"));
    }
    expect(lost).toEqual([10, 20, 40]);

    const cursed = playTurn(withStatus(["Malédiction"]), [], scriptedDice([]));
    expect(hpOf(cursed, "j")).toBe(60 - 15);
  });

  it("makes a confused Pokémon hurt itself when its bet is lost, for five turns at most", () => {
    let state = withStatus(["Confusion"]);
    // It bets on odd by default: an even result is lost.
    state = playTurn(state, [attack("j", "s")], scriptedDice([42]));
    expect(state.log.at(-1)).toMatchObject({ kind: "skip", status: "Confusion", damage: 5 });
    expect(hpOf(state, "j")).toBe(55);
    // A bet on even wins on an even result.
    state = playTurn(state, [attack("j", "s", 0, { bet: "pair" })], scriptedDice([42, 1, 1]));
    expect(hpOf(state, "s")).toBe(54);
    for (let turn = 3; turn <= 5; turn += 1) state = playTurn(state, [attack("j", "s")], scriptedDice([1, 1, 1]));
    expect(state.combatants[0].volatile.Confusion).toBe(5);
    // Sixth turn: the confusion ends, without a roll for it.
    state = playTurn(state, [attack("j", "s")], scriptedDice([1, 1]));
    expect(state.combatants[0].volatile.Confusion).toBeUndefined();
  });

  it("keeps a Pokémon in love from attacking on an even result", () => {
    const even = playTurn(withStatus(["Amour"]), [attack("j", "s")], scriptedDice([8]));
    expect(even.log.map((event) => event.kind)).toEqual(["skip"]);
    const odd = playTurn(withStatus(["Amour"]), [attack("j", "s")], scriptedDice([7, 1, 1]));
    expect(hpOf(odd, "s")).toBe(54);
  });

  it("hurts under the hail but for the Glace type, and can end the fight", () => {
    const ice = { ...wild, types: ["Glace"] };
    const next = playTurn(battle([{ ...player, hp: 2 }], [ice], { weather: "Grêle" }), [], scriptedDice([]));
    expect(hpOf(next, "s")).toBe(60);
    expect(next.log.map((event) => event.kind)).toEqual(["weather-damage", "faint", "outcome"]);
    expect(next.outcome).toBe("défaite");
  });

  it("follows its chances over 1 000 turns with a fixed seed, within 2 %", () => {
    const share = (status: "Paralysie" | "Gel" | "Amour" | "Confusion") => {
      const combatant = { ...player, status: [status], moves: [rugissement], stats: { ...stats, hp: 60_000 } };
      let state = createBattle({ combatants: [combatant, { ...wild, moves: [rugissement] }], seed: `mille-tours-${status}` });
      let skipped = 0;
      for (let turn = 0; turn < 1000; turn += 1) {
        state = playTurn(state, [attack("j", "s")]);
        if (state.log.some((event) => event.kind === "skip")) skipped += 1;
        // Each turn is a new try: the Pokémon is put back as it was, and the journal is emptied.
        state = { ...state, log: [], combatants: [createCombatant(combatant), state.combatants[1]] };
      }
      return skipped / 1000;
    };
    expect(Math.abs(share("Paralysie") - 0.25)).toBeLessThan(0.02);
    expect(Math.abs(share("Gel") - 0.8)).toBeLessThan(0.02);
    expect(Math.abs(share("Amour") - 0.5)).toBeLessThan(0.02);
    expect(Math.abs(share("Confusion") - 0.5)).toBeLessThan(0.02);
  });
});

describe("a Ball thrown in a fight", () => {
  it("rolls the d100 of the fight and writes a failed capture in its journal", () => {
    // 51 + 0 (full HP) + 30 (level 10) = 81: failed.
    const { state, result } = throwBall(battle(), "s", { ball: "Poké Ball" }, scriptedDice([51]));
    expect(result).toEqual({ outcome: "failed", score: 81 });
    expect(state.outcome).toBeNull();
    expect(state.log).toHaveLength(1);
    expect(state.log[0]).toMatchObject({ kind: "capture", target: "s", rolls: [{ label: "Capture", sides: 100, value: 51 }] });
    expect(state.log[0].text).toContain("raté (résultat 81");
  });

  it("ends the fight on a capture, and never catches the same Pokémon twice", () => {
    const hurt = withCombatant(battle(), "s", (combatant) => { combatant.hp = 6; combatant.status = { name: "Sommeil", turns: 2 }; });
    // 51 + round(40 × 54 / 60) + 15 (asleep) + 30 = 132.
    const { state, result } = throwBall(hurt, "s", { ball: "Poké Ball" }, scriptedDice([51]));
    expect(result).toEqual({ outcome: "captured", score: 132 });
    expect(state.combatants[1].captured).toBe(true);
    expect(state.outcome).toBe("capture");
    expect(() => throwBall(state, "s", { ball: "Poké Ball" })).toThrow("terminé");
    const other = { ...wild, id: "s2", name: "Chenipan" };
    const first = throwBall(battle([player], [wild, other]), "s", { ball: "Master Ball" }, scriptedDice([1]));
    expect(first.state.outcome).toBeNull();
    expect(() => throwBall(first.state, "s", { ball: "Master Ball" })).toThrow("déjà capturé");
  });

  it("uses what the fight knows: the turns for the Chrono Ball, the attacks for the Rapide Ball, the types for the Filet Ball", () => {
    const start = battle();
    const score = (state: BattleState, ball: "Chrono Ball" | "Rapide Ball" | "Filet Ball" | "Poké Ball") => throwBall(state, "s", { ball }, scriptedDice([1])).result.score!;
    expect(score(start, "Rapide Ball") - score(start, "Poké Ball")).toBe(25);
    const later = playTurn(playTurn(start, [attack("j", "s")], scriptedDice([1, 1])), [], scriptedDice([]));
    const base = score(later, "Poké Ball");
    expect(score(later, "Rapide Ball") - base).toBe(0);
    expect(score(later, "Chrono Ball") - base).toBe(10);
    expect(score(later, "Filet Ball") - base).toBe(0);
    const water = battle([player], [{ ...wild, types: ["Eau"] }]);
    expect(score(water, "Filet Ball") - score(water, "Poké Ball")).toBe(25);
  });

  it("refuses a Pokémon that fainted or a legendary one, without a roll", () => {
    const dice = scriptedDice([]);
    const fainted = withCombatant(battle([player], [wild, { ...wild, id: "s2" }]), "s", (combatant) => { combatant.hp = 0; });
    expect(throwBall(fainted, "s", { ball: "Hyper Ball" }, dice).result.outcome).toBe("impossible");
    expect(throwBall(battle(), "s", { ball: "Hyper Ball", restricted: true }, dice).result.outcome).toBe("impossible");
    expect(throwBall(battle(), "s", { ball: "Hyper Ball", restricted: true, trainerCapstickLevel: 4 }, scriptedDice([100])).result.outcome).toBe("captured");
    expect(throwBall(battle(), "s", { ball: "Poké Ball", wantsToJoin: true }, dice).result.outcome).toBe("captured");
  });
});

describe("a saved fight", () => {
  const play = (state: BattleState) => playTurn(state, [attack("j", "s"), attack("s", "j")]);

  it("gives the same turns for the same seed and the same actions", () => {
    const first = play(play(play(battle())));
    const second = play(play(play(battle())));
    expect(second).toEqual(first);
    expect(first.drawn).toBeGreaterThanOrEqual(12);
  });

  it("goes on from its saved text as if it had never stopped", () => {
    const direct = play(play(battle()));
    const saved = JSON.stringify(play(battle()));
    expect(play(JSON.parse(saved) as BattleState)).toEqual(direct);
  });

  it("writes each roll under the move it was rolled for", () => {
    const glare: Move = { name: "Regard Médusant", type: "Normal", category: "Statut", power: 0, accuracy: 100, inflicts: { status: "Paralysie", chance: 100 } };
    let state = battle([{ ...player, moves: [glare] }]);
    state = playTurn(state, [attack("j", "s"), attack("s", "j")], scriptedDice([40, 80, 50, 2]));
    // Second turn: the wild Pokémon is already paralysed; the accuracy roll of Regard Médusant is not given to the next move.
    state = playTurn(state, [attack("j", "s"), attack("s", "j")], scriptedDice([41, 81, 51, 3]));
    const second = state.log.filter((event) => event.turn === 2);
    expect(second.map((event) => [event.kind, event.actor ?? event.target, event.rolls.map((roll) => roll.value)])).toEqual([
      ["move", "j", []],
      ["no-effect", "s", [41]],
      ["move", "s", [81]],
      ["damage", "s", [51, 3]],
    ]);
  });

  it("keeps every roll in its journal", () => {
    const next = play(battle());
    const rolls = next.log.flatMap((event) => event.rolls);
    expect(rolls).toHaveLength(next.drawn);
    expect(rolls.map((roll) => roll.label)).toEqual(["Précision", "Critique", "Précision", "Critique"]);
  });
});

describe("the move the site proposes for a wild Pokémon", () => {
  it("is the one that should hurt the most", () => {
    const water: Move = { name: "Pistolet à O", type: "Eau", category: "Spéciale", power: 40, accuracy: 100 };
    const strong: Move = { name: "Hydrocanon", type: "Eau", category: "Spéciale", power: 110, accuracy: 30 };
    const state = battle([player], [{ ...wild, moves: [rugissement, charge, water, strong] }]);
    // Against a Feu Pokémon: 40 × 2 for Pistolet à O, 110 × 0,3 × 2 for Hydrocanon, 40 for Charge.
    expect(suggestAction(state, "s")).toEqual({ kind: "move", actor: "s", move: 2, target: "j" });
  });

  it("is its first move when none deals damage, and nothing for a Pokémon out of the fight", () => {
    const state = battle([player], [{ ...wild, moves: [rugissement] }]);
    expect(suggestAction(state, "s")).toMatchObject({ move: 0 });
    expect(suggestAction(battle([player], [{ ...wild, hp: 0 }]), "s")).toBeNull();
  });
});
