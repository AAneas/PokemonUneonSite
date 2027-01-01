import { describe, expect, it } from "vitest";
import {
  STRUGGLE, cannotLeave, forcedAction, playTurn, refusalOf, suggestAction, swapIn, targetChoices, throwBall, withCombatant,
  type BattleState, type CombatantInput,
} from "./battle";
import { act, dmg, fight, get, hits, loaded, mon, plain, told } from "./fightTesting";
import { applyBattleItem } from "./transform";

/** The effects of the moves (DOCUMENT_CODAGE.md, annexe I, « Effets des capacités »): the field, and what a Pokémon may no longer do. */

const charge = plain("Charge");
const beam = plain("Rayon", { category: "Spéciale" });
const after = (state: BattleState, ...turns: Array<Parameters<typeof playTurn>[1]>) => turns.reduce((current, actions) => playTurn(current, actions, loaded()), state);
const order = (state: BattleState) => state.log.filter((event) => event.turn === state.turn && event.kind === "move").map((event) => event.actor);

describe("the weather and the field", () => {
  it("change for 5 turns when a move brings a weather, then the weather of the place comes back", () => {
    const start = fight([mon("a", ["Danse Pluie"]), mon("b", ["Rugissement"])], { weather: "Zénith" });
    const rain = playTurn(start, [act("a", "a")], loaded());
    expect(rain).toMatchObject({ weather: "Pluie", zoneWeather: "Zénith", weatherTurns: 4 });
    expect(told(rain)).toContain("La météo devient Pluie pour 5 tours.");
    expect(told(playTurn(rain, [act("a", "a")], loaded()))).toContain("La météo est déjà Pluie.");
    const back = after(rain, [], [], [], []);
    expect(told(back)).toContain("La météo redevient Zénith.");
    expect(back).toMatchObject({ weather: "Zénith", turn: 5 });
    expect(back.weatherTurns).toBeUndefined();
  });

  it("stop the moves that strike first and strengthen the Psy ones under « Champ Psychique »", () => {
    const start = fight([mon("a", ["Champ Psychique", plain("Onde", { type: "Psy", category: "Spéciale" }), "Vaste Pouvoir"]), mon("b", ["Vive-Attaque"]), mon("d", [charge])]);
    const field = playTurn(start, [act("a", "a")], loaded());
    expect(field.terrain).toEqual({ name: "Champ Psychique", left: 4 });
    const kept = playTurn(field, [act("a", "b", 1), act("b", "a")], loaded());
    expect(told(kept)).toContain("Champ Psychique protège Alpha des capacités prioritaires.");
    expect(hits(kept)).toEqual([dmg(40, { bonus: 1.3 })]);
    // « Vaste Pouvoir »: every opponent, half as strong again.
    expect(hits(playTurn(field, [act("a", "b", 2)], loaded()))).toEqual([dmg(120, { bonus: 1.3 }), dmg(120, { bonus: 1.3 })]);
    // A Pokémon in the air is not on the field.
    const flying = playTurn(withCombatant(field, "a", (one) => { one.types = ["Vol"]; }), [act("b", "a")], loaded());
    expect(hits(flying, "a")).toHaveLength(1);
    const over = after(field, [], [], [], []);
    expect(told(over)).toContain("Champ Psychique prend fin.");
    expect(over.terrain).toBeUndefined();
  });

  it("let the slowest play first under « Distorsion », which its second use ends", () => {
    const start = fight([mon("a", ["Distorsion", charge]), mon("b", [charge])]);
    const twisted = playTurn(start, [act("a", "a"), act("b", "a")], loaded());
    expect(order(twisted)).toEqual(["a", "b"]);
    expect(order(playTurn(twisted, [act("a", "b", 1), act("b", "a")], loaded()))).toEqual(["b", "a"]);
    const untwisted = playTurn(twisted, [act("a", "a"), act("b", "a")], loaded());
    expect(told(untwisted)).toContain("L'ordre des tours redevient normal.");
    expect(untwisted.trickRoom).toBeUndefined();
  });
});

describe("what a move lays on the other side", () => {
  /** The moves are laid one turn after the other, then the opponent faints and the next one enters. */
  const entering = (lay: string[], entrant: Parameters<typeof mon>[2] = {}) => {
    const moves = [...new Set(lay)];
    let state = fight([mon("a", [...moves, charge]), mon("b", ["Rugissement"], { hp: 1 }), mon("s", ["Rugissement"], { waiting: true, ...entrant })]);
    for (const move of lay) state = playTurn(state, [act("a", "a", moves.indexOf(move))], loaded());
    return playTurn(state, [act("a", "b", moves.length)], loaded());
  };

  it("hurts the Pokémon that enters on the ground: more with each layer of « Picots »", () => {
    const one = entering(["Picots"]);
    expect(told(one)).toEqual(expect.arrayContaining(["Second entre en combat.", "Second perd 50 PV (Picots)."]));
    expect(get(entering(["Picots", "Picots"]), "s").hp).toBe(400 - 66);
    expect(get(entering(["Picots", "Picots", "Picots"]), "s").hp).toBe(300);
    const four = entering(["Picots", "Picots", "Picots", "Picots"]);
    expect(four.log.map((event) => event.text)).toContain("Picots ne peut plus être posé.");
    expect(get(entering(["Picots"], { types: ["Vol"] }), "s").hp).toBe(400);
  });

  it("poisons it with « Pics Toxik », badly with two layers", () => {
    expect(get(entering(["Pics Toxik"]), "s").status?.name).toBe("Poison");
    expect(get(entering(["Pics Toxik", "Pics Toxik"]), "s").status?.name).toBe("Poison grave");
    for (const type of ["Vol", "Poison", "Acier"]) expect(get(entering(["Pics Toxik"], { types: [type] }), "s").status, type).toBeNull();
  });

  it("hurts it by its weakness to the Roche type with « Piège de Roc », slows it with « Toile Gluante »", () => {
    expect(get(entering(["Piège de Roc"]), "s").hp).toBe(350);
    expect(get(entering(["Piège de Roc"], { types: ["Feu"] }), "s").hp).toBe(300);
    expect(get(entering(["Piège de Roc"], { types: ["Combat"] }), "s").hp).toBe(375);
    expect(get(entering(["Piège de Roc"], { types: ["Vol"] }), "s").hp).toBe(300);
    expect(get(entering(["Toile Gluante"]), "s").stages.speed).toBe(-1);
    expect(get(entering(["Toile Gluante", "Picots"]), "s")).toMatchObject({ hp: 350, stages: { speed: -1 } });
  });

  it("is taken away by « Tour Rapide », « Anti-Brume » and « Grand Nettoyage »", () => {
    const start = fight([mon("a", ["Picots", "Vampigraine", "Clonage"]), mon("b", ["Tour Rapide", "Anti-Brume", "Grand Nettoyage", "Protection"])]);
    const laid = after(start, [act("a", "a")], [act("a", "b", 1), act("b", "b", 3)], [act("a", "a", 2)]);
    expect(laid.sides.adversaires).toMatchObject({ hazards: { Picots: 1 }, screens: { Protection: 3 } });
    expect(get(laid, "b").conditions.seeded).toBeDefined();
    const spun = playTurn(laid, [act("b", "a")], loaded());
    expect(told(spun)).toContain("Bêta se libère de ce qui le retenait, et des pièges posés dans son camp.");
    expect(spun.sides.adversaires.hazards).toEqual({});
    expect(get(spun, "b")).toMatchObject({ stages: { speed: 1 } });
    expect(get(spun, "b").conditions.seeded).toBeUndefined();
    // « Anti-Brume »: the hazards and the screens of both sides; its target is easier to hit.
    const cleared = playTurn(laid, [act("b", "a", 1)], loaded());
    expect(cleared.sides.adversaires).toMatchObject({ hazards: {}, screens: {} });
    // The clone of Alpha stops what is aimed at it, not what is done to the field.
    expect(get(cleared, "a").conditions.substitute).toBeDefined();
    // « Grand Nettoyage »: the hazards and the clones.
    const tidy = playTurn(laid, [act("b", "b", 2)], loaded());
    expect(tidy.sides.adversaires.hazards).toEqual({});
    expect(get(tidy, "a").conditions.substitute).toBeUndefined();
    expect(get(tidy, "b").stages).toMatchObject({ attack: 1, speed: 1 });
  });
});

describe("what a Pokémon may no longer do", () => {
  it("is to use a status move under « Provoc », for 3 turns", () => {
    const start = fight([mon("a", ["Provoc"]), mon("b", ["Rugissement", charge])]);
    const taunted = playTurn(start, [act("a", "b"), act("b", "a")], loaded());
    expect(told(taunted)).toEqual(expect.arrayContaining(["Bêta ne peut plus utiliser que des capacités qui infligent des dégâts (3 tours).", "Bêta ne peut pas utiliser Rugissement (Provoc)."]));
    expect([refusalOf(taunted, get(taunted, "b"), 0), refusalOf(taunted, get(taunted, "b"), 1)]).toEqual(["Provoc", null]);
    const later = after(taunted, [], []);
    expect(told(later)).toContain("Bêta n'est plus provoqué.");
    expect(refusalOf(later, get(later, "b"), 0)).toBeNull();
    // A Pokémon that may use none of its moves is proposed « Lutte ».
    const helpless = playTurn(fight([mon("a", ["Provoc"]), mon("b", ["Rugissement"])]), [act("a", "b")], loaded());
    expect(suggestAction(helpless, "b")).toEqual({ kind: "move", actor: "b", move: STRUGGLE, target: "a" });
  });

  it("is to choose its move under « Encore », 3 times", () => {
    const start = fight([mon("a", ["Encore", charge]), mon("b", [charge, "Rugissement"])]);
    expect(told(playTurn(start, [act("a", "b")], loaded()))).toContain("Encore échoue.");
    const used = playTurn(start, [act("a", "b", 1), act("b", "a")], loaded());
    const held = playTurn(used, [act("a", "b"), act("b", "a", 1)], loaded());
    expect(told(held)).toEqual(expect.arrayContaining(["Bêta doit réutiliser Charge 3 fois.", "Bêta utilise Charge sur Alpha."]));
    expect(forcedAction(held, "b")).toEqual({ kind: "move", move: 0 });
    expect(refusalOf(held, get(held, "b"), 1)).toBe("Encore");
    const last = after(held, [act("b", "a", 1)], [act("b", "a", 1)]);
    expect(hits(last, "a")).toHaveLength(1);
    expect(get(last, "b").conditions.encore).toBeUndefined();
    expect(told(playTurn(last, [act("b", "a", 1)], loaded()))).toContain("Bêta utilise Rugissement sur Alpha.");
  });

  it("is to use its last move under « Entrave », for 4 turns", () => {
    const start = fight([mon("a", ["Entrave", charge]), mon("b", [charge, "Rugissement"])]);
    expect(told(playTurn(start, [act("a", "b")], loaded()))).toContain("Entrave échoue.");
    const used = playTurn(start, [act("a", "b", 1), act("b", "a")], loaded());
    const disabled = playTurn(used, [act("a", "b"), act("b", "a")], loaded());
    expect(told(disabled)).toEqual(expect.arrayContaining(["Bêta ne peut plus utiliser Charge (4 tours).", "Bêta ne peut pas utiliser Charge (Entrave)."]));
    const still = after(disabled, [], []);
    expect(refusalOf(still, get(still, "b"), 0)).toBe("Entrave");
    const free = playTurn(still, [], loaded());
    expect(told(free)).toContain("Bêta peut de nouveau utiliser Charge.");
    expect(refusalOf(free, get(free, "b"), 0)).toBeNull();
  });

  it("is to use the same move twice in a row under « Tourmente », a sound move under « Exécu-Son », a move its opponent knows under « Possessif »", () => {
    const torment = fight([mon("a", ["Tourmente"]), mon("b", [charge, "Rugissement"])]);
    const tormented = playTurn(torment, [act("a", "b"), act("b", "a")], loaded());
    expect(hits(tormented, "a")).toHaveLength(1);
    expect([refusalOf(tormented, get(tormented, "b"), 0), refusalOf(tormented, get(tormented, "b"), 1)]).toEqual(["Tourmente", null]);
    expect(told(playTurn(tormented, [act("b", "a")], loaded()))).toContain("Bêta ne peut pas utiliser Charge (Tourmente).");
    const other = playTurn(tormented, [act("b", "a", 1)], loaded());
    expect(refusalOf(other, get(other, "b"), 0)).toBeNull();

    const silence = fight([mon("a", ["Exécu-Son"]), mon("b", ["Rugissement", charge])]);
    const silenced = playTurn(silence, [act("a", "b"), act("b", "a")], loaded());
    expect(told(silenced)).toContain("Bêta ne peut pas utiliser Rugissement (Exécu-Son).");
    expect(refusalOf(silenced, get(silenced, "b"), 1)).toBeNull();
    const heard = playTurn(silenced, [], loaded());
    expect(told(heard)).toContain("Bêta peut de nouveau utiliser ses capacités sonores.");

    const imprison = fight([mon("a", ["Possessif", charge]), mon("b", [charge, "Rugissement"])]);
    const imprisoned = playTurn(imprison, [act("a", "a"), act("b", "a")], loaded());
    expect(told(imprisoned)).toContain("Bêta ne peut pas utiliser Charge (Possessif).");
    expect(refusalOf(imprisoned, get(imprisoned, "b"), 1)).toBeNull();
  });

  it("is to play every turn under « Danse entraînante »", () => {
    const start = fight([mon("a", ["Danse entraînante"]), mon("b", [charge])]);
    const dancing = playTurn(start, [act("a", "b"), act("b", "a")], loaded());
    expect(told(dancing)).toContain("Bêta ne peut agir qu'un tour sur deux.");
    const turns = [1, 2, 3].reduce<BattleState[]>((states) => [...states, playTurn(states.at(-1) ?? dancing, [act("b", "a")], loaded())], []);
    expect(turns.map((state) => hits(state, "a").length)).toEqual([1, 0, 1]);
  });

  it("is to leave the fight when a move holds it", () => {
    const start = fight([mon("a", ["Coud Ombre", "Croque Fort", "Ligotage"]), mon("b", ["Rugissement"])]);
    const bound = playTurn(start, [act("a", "b")], loaded());
    expect(told(bound)).toContain("Bêta ne peut plus quitter le combat.");
    expect([cannotLeave(bound, get(bound, "b")), cannotLeave(bound, get(bound, "a"))]).toEqual([true, false]);
    const held = playTurn(bound, [{ kind: "flee", actor: "b" }], loaded());
    expect(told(held)).toContain("Bêta ne peut pas quitter le combat.");
    expect(held.outcome).toBeNull();
    // Nothing holds it once the Pokémon that held it is gone.
    const gone = withCombatant(bound, "a", (one) => { one.hp = 0; });
    expect(cannotLeave(gone, get(gone, "b"))).toBe(false);
    const both = playTurn(start, [act("a", "b", 1)], loaded());
    expect([cannotLeave(both, get(both, "b")), cannotLeave(both, get(both, "a"))]).toEqual([true, true]);
    // A trap: 1/8 of its HP at the end of each turn, for 4 or 5 turns.
    const trapped = playTurn(start, [act("a", "b", 2)], loaded({ "Durée du piège": 2 }));
    expect(told(trapped)).toEqual(expect.arrayContaining(["Bêta est pris au piège pour 5 tours.", "Bêta perd 50 PV (piège)."]));
    expect(cannotLeave(trapped, get(trapped, "b"))).toBe(true);
    const free = after(trapped, [], [], [], []);
    expect(told(free)).toContain("Bêta est libéré du piège.");
    expect(get(free, "b").hp).toBe(400 - dmg(15) - 5 * 50);
    expect(cannotLeave(free, get(free, "b"))).toBe(false);
  });
});

describe("what changes who is hit, and when", () => {
  it("sends its target to the end of the turn with « À la Queue »", () => {
    const start = fight([mon("a", ["À la Queue"]), mon("c", [charge]), mon("b", [charge]), mon("d", [charge])]);
    const actions = [act("a", "b"), act("b", "a"), act("c", "b"), act("d", "a")];
    expect(order(playTurn(start, actions, loaded()))).toEqual(["a", "c", "d", "b"]);
    expect(order(playTurn(start, actions.slice(1), loaded()))).toEqual(["b", "c", "d"]);
  });

  it("draws the moves aimed at one Pokémon with « Par Ici »", () => {
    const start = fight([mon("a", [charge]), mon("c", ["Par Ici"]), mon("b", [charge, "Séisme"])]);
    const drawn = playTurn(start, [act("c", "c"), act("b", "a")], loaded());
    expect(told(drawn)).toEqual(expect.arrayContaining(["Charlie attire les capacités adverses.", "Bêta utilise Charge sur Charlie."]));
    expect([get(drawn, "a").hp, get(drawn, "c").hp]).toEqual([400, 400 - dmg(40)]);
    expect(hits(playTurn(start, [act("c", "c"), act("b", "a", 1)], loaded()))).toEqual([dmg(100), dmg(100)]);
  });

  it("makes the next move sure with « Verrouillage »", () => {
    const start = fight([mon("a", ["Verrouillage", plain("Tir", { accuracy: 50 })]), mon("b", ["Rugissement"])]);
    const aimed = playTurn(start, [act("a", "b")], loaded());
    const dice = loaded({ Précision: 100 });
    const shot = playTurn(aimed, [act("a", "b", 1)], dice);
    expect(hits(shot, "b")).toEqual([dmg(40)]);
    expect(dice.rolls.map((roll) => roll.label)).toEqual(["Critique"]);
    expect(hits(playTurn(shot, [act("a", "b", 1)], loaded({ Précision: 100 })), "b")).toEqual([]);
  });

  it("strikes before a Pokémon that is about to attack with « Coup Bas »", () => {
    const start = fight([mon("a", ["Coup Bas"], { stats: { speed: 10 } }), mon("b", [charge, "Rugissement"])]);
    const first = playTurn(start, [act("a", "b"), act("b", "a")], loaded());
    expect(order(first)).toEqual(["a", "b"]);
    expect(hits(first, "b")).toEqual([dmg(70)]);
    expect(told(playTurn(start, [act("a", "b"), act("b", "a", 1)], loaded()))).toContain("Coup Bas échoue : la cible ne prépare pas d'attaque.");
  });

  it("hits several Pokémon when the workbook says so, the power shared for some", () => {
    const start = fight([mon("a", ["Tempête Florale", "Séisme", "Éclat Spectral", "Poudreuse"]), mon("c", [charge]), mon("b", [charge]), mon("d", [charge])]);
    expect(hits(playTurn(start, [act("a", "b")], loaded()))).toEqual([dmg(90)]);
    expect(hits(playTurn(start, [act("a", "b", 0, { targets: ["d"] })], loaded()))).toEqual([dmg(45), dmg(45)]);
    expect(hits(playTurn(start, [act("a", "b", 0, { targets: ["d", "c"] })], loaded()))).toEqual([dmg(30), dmg(30), dmg(30)]);
    // Every other Pokémon, its ally too; every opponent; two opponents at most.
    const quake = playTurn(start, [act("a", "b", 1)], loaded());
    expect(quake.log.filter((event) => event.kind === "damage").map((event) => event.target)).toEqual(["c", "b", "d"]);
    const barrage = playTurn(start, [act("a", "b", 2)], loaded());
    expect(barrage.log.filter((event) => event.kind === "damage").map((event) => event.target)).toEqual(["b", "d"]);
    expect(hits(playTurn(start, [act("a", "b", 3, { targets: ["d", "c"] })], loaded({ "Effet : Gel": 100 })))).toHaveLength(2);
  });

  it("tells whom a move may be aimed at", () => {
    const state = fight([mon("a", ["Séisme", charge, "Tempête Florale", "Riposte"]), mon("c", ["Coup d'Main", "Malédiction", "Vibra Soin"]), mon("b", [charge]), mon("d", [charge])]);
    const choices = (actor: string, move: number) => { const { among, upTo } = targetChoices(state, actor, move); return [among.map((other) => other.id), upTo]; };
    expect(choices("a", 0)).toEqual([[], 0]);
    expect(choices("a", 1)).toEqual([["b", "d"], 1]);
    expect(choices("a", 2)).toEqual([["b", "d", "c"], 3]);
    expect(choices("a", 3)).toEqual([[], 0]);
    expect(choices("a", STRUGGLE)).toEqual([["b", "d"], 1]);
    expect(choices("c", 0)).toEqual([["a"], 1]);
    expect(choices("c", 1)).toEqual([[], 0]);
    expect(choices("c", 2)).toEqual([["b", "d", "a"], 1]);
    // A Spectre Pokémon curses a target.
    const ghost = fight([mon("a", ["Malédiction"], { types: ["Spectre"] }), mon("b", [charge])]);
    expect(targetChoices(ghost, "a", 0).among.map((other) => other.id)).toEqual(["b"]);
  });
});

describe("what a move leaves on its target", () => {
  it("takes HP at the end of each turn: « Vampigraine » for its user, « Piments » but for a Feu Pokémon", () => {
    const start = fight([mon("a", ["Vampigraine"], { hp: 100 }), mon("b", ["Rugissement"])]);
    const seeded = playTurn(start, [act("a", "b")], loaded());
    expect([get(seeded, "a").hp, get(seeded, "b").hp]).toEqual([150, 350]);
    expect(told(playTurn(seeded, [act("a", "b")], loaded()))).toContain("Bêta est déjà infecté.");
    const pepper = (types: string[]) => get(playTurn(fight([mon("a", ["Piments"]), mon("b", ["Rugissement"], { hp: 200, types })]), [act("a", "b")], loaded()), "b").hp;
    expect([pepper(["Neutre"]), pepper(["Feu"])]).toEqual([150, 250]);
  });

  it("lowers its Speed for 3 turns with « Bombe au Sirop », puts it to sleep a turn later with « Bâillement »", () => {
    const syrup = playTurn(fight([mon("a", ["Bombe au Sirop"]), mon("b", ["Rugissement"])]), [act("a", "b")], loaded());
    expect([syrup, after(syrup, []), after(syrup, [], []), after(syrup, [], [], [])].map((state) => get(state, "b").stages.speed)).toEqual([-1, -2, -3, -3]);
    const yawn = playTurn(fight([mon("a", ["Bâillement"]), mon("b", ["Rugissement"])]), [act("a", "b")], loaded());
    expect(get(yawn, "b").status).toBeNull();
    const asleep = playTurn(yawn, [], loaded());
    expect(told(asleep)).toContain("Bêta s'endort.");
    expect(get(asleep, "b").status?.name).toBe("Sommeil");
  });

  it("knocks everybody out three turns later with « Requiem », but the Spectre Pokémon with « Chant funeste »", () => {
    const start = fight([mon("a", ["Requiem", "Chant funeste"], { types: ["Spectre"] }), mon("c", [charge]), mon("b", ["Rugissement"])]);
    const sung = playTurn(start, [act("a", "a")], loaded());
    expect(told(sung)).toEqual(expect.arrayContaining(["Alpha, Charlie et Bêta tomberont K.O. dans 3 tours, à moins de quitter le combat.", "Requiem : Bêta tombera K.O. dans 3 tours."]));
    const third = after(sung, [], []);
    expect(third.combatants.map((combatant) => combatant.hp)).toEqual([400, 400, 400]);
    const fourth = playTurn(third, [], loaded());
    expect(fourth.combatants.map((combatant) => combatant.hp)).toEqual([0, 0, 0]);
    expect(told(fourth)).toContain("Bêta succombe au requiem.");
    const spared = playTurn(start, [act("a", "a", 1)], loaded());
    expect([get(spared, "a").conditions.perish, get(spared, "c").conditions.perish, get(spared, "b").conditions.perish]).toEqual([undefined, 3, 3]);
  });

  it("curses it for half the HP of a Spectre Pokémon; another one changes its own statistics", () => {
    const other = playTurn(fight([mon("a", ["Malédiction"]), mon("b", [charge])]), [act("a", "b")], loaded());
    expect(told(other)[0]).toBe("Alpha utilise Malédiction.");
    expect(get(other, "a").stages).toMatchObject({ speed: -1, attack: 1, defense: 1 });
    const ghost = playTurn(fight([mon("a", ["Malédiction"], { types: ["Spectre"] }), mon("b", ["Rugissement"])]), [act("a", "b")], loaded());
    expect(get(ghost, "a").hp).toBe(200);
    expect(get(ghost, "b")).toMatchObject({ hp: 300, volatile: { Malédiction: 1 } });
  });

  it("takes its item, or gives it another", () => {
    const start = fight([mon("a", ["Larcin", "Passe-Passe", "Sabotage"]), mon("b", ["Rugissement"], { item: "Loupe" })]);
    const items = (state: BattleState) => [get(state, "a").item, get(state, "b").item];
    expect(items(playTurn(start, [act("a", "b")], loaded()))).toEqual(["Loupe", null]);
    const holding = withCombatant(start, "a", (one) => { one.item = "Griffe Rasoir"; });
    expect(items(playTurn(holding, [act("a", "b")], loaded()))).toEqual(["Griffe Rasoir", "Loupe"]);
    expect(items(playTurn(holding, [act("a", "b", 1)], loaded()))).toEqual(["Loupe", "Griffe Rasoir"]);
    expect(items(playTurn(start, [act("a", "b", 2)], loaded()))).toEqual([null, null]);
  });

  it("changes its types, or brings it down to the ground", () => {
    const start = fight([mon("a", ["Détrempage", "Halloween", "Flamme Ultime"], { types: ["Feu"] }), mon("b", ["Rugissement"], { types: ["Roche", "Vol"] })]);
    expect(get(playTurn(start, [act("a", "b")], loaded()), "b").types).toEqual(["Roche", "Eau"]);
    expect(get(playTurn(start, [act("a", "b", 1)], loaded()), "b").types).toEqual(["Roche", "Vol", "Spectre"]);
    const burnt = playTurn(start, [act("a", "b", 2)], loaded());
    expect(told(burnt)).toContain("Alpha perd le type Feu.");
    expect(get(burnt, "a").types).toEqual([]);

    const air = fight([mon("a", ["Anti-Air", "Séisme"]), mon("b", ["Rugissement"], { types: ["Vol"] })]);
    expect(told(playTurn(air, [act("a", "b", 1)], loaded()))).toContain("Ça n'a aucun effet sur Bêta.");
    const down = playTurn(air, [act("a", "b")], loaded());
    expect(told(down)).toContain("Bêta est cloué au sol : les capacités Sol l'atteignent.");
    expect(hits(playTurn(down, [act("a", "b", 1)], loaded()), "b")).toEqual([dmg(100)]);
    // « Électrisation »: the next move of its target is of the Électrique type.
    const electric = playTurn(fight([mon("a", ["Électrisation"], { types: ["Sol"] }), mon("b", [charge])]), [act("a", "b"), act("b", "a")], loaded());
    expect(told(electric)).toContain("Ça n'a aucun effet sur Alpha.");
    expect(hits(playTurn(electric, [act("b", "a")], loaded()), "a")).toEqual([dmg(40)]);
  });
});

describe("what a move does for its user and its side", () => {
  it("lifts the whole side above the Sol moves for 5 turns with « Vol Magnétik »", () => {
    const start = fight([mon("a", ["Vol Magnétik"]), mon("c", [charge]), mon("b", ["Séisme"])]);
    const lifted = playTurn(start, [act("a", "a"), act("b", "a")], loaded());
    expect(hits(lifted)).toEqual([]);
    expect(told(lifted).filter((text) => text.startsWith("Ça n'a aucun effet"))).toHaveLength(2);
    const landed = after(lifted, [], [], [], []);
    expect(told(landed)).toEqual(expect.arrayContaining(["Alpha ne lévite plus.", "Charlie ne lévite plus."]));
    expect(hits(playTurn(landed, [act("b", "a")], loaded()))).toHaveLength(2);
  });

  it("lands and loses the Vol type until the end of the turn with « Atterrissage »", () => {
    const start = fight([mon("a", ["Atterrissage"], { hp: 100, types: ["Vol", "Neutre"] }), mon("b", ["Séisme"])]);
    const landed = playTurn(start, [act("a", "a"), act("b", "a")], loaded());
    expect(told(landed)).toEqual(expect.arrayContaining(["Alpha récupère 200 PV.", "Alpha perd le type Vol jusqu'à la fin du tour."]));
    expect(hits(landed, "a")).toEqual([dmg(100)]);
    expect(get(landed, "a").types).toEqual(["Vol", "Neutre"]);
    expect(told(playTurn(landed, [act("b", "a")], loaded()))).toContain("Ça n'a aucun effet sur Alpha.");
  });

  it("strengthens the next Électrique move with « Chargeur », an ally for one turn with « Coup d'Main »", () => {
    const start = fight([mon("a", ["Chargeur", plain("Étincelle", { type: "Électrique" }), charge]), mon("c", ["Coup d'Main", "Multi-Aide"]), mon("b", ["Rugissement"])]);
    const charged = playTurn(start, [act("a", "a")], loaded());
    expect(get(charged, "a").stages.specialDefense).toBe(1);
    // Another move in between does not use it up.
    const shot = playTurn(after(charged, [act("a", "b", 2)]), [act("a", "b", 1)], loaded());
    expect(hits(shot, "b")).toEqual([dmg(40, { bonus: 2 })]);
    expect(hits(playTurn(shot, [act("a", "b", 1)], loaded()), "b")).toEqual([dmg(40)]);
    const helped = playTurn(start, [act("a", "b", 2), act("c", "a")], loaded());
    expect(told(helped)[0]).toBe("Charlie utilise Coup d'Main sur Alpha.");
    expect(hits(helped, "b")).toEqual([dmg(40, { bonus: 1.5 })]);
    expect(hits(playTurn(helped, [act("a", "b", 2)], loaded()), "b")).toEqual([dmg(40)]);
    expect(hits(playTurn(start, [act("a", "b", 2), act("c", "c", 1)], loaded()), "b")).toEqual([dmg(40, { bonus: 1.5 })]);
  });

  it("raises a statistic of the whole side, or of its allies", () => {
    const start = fight([mon("a", ["Grondement", "Brume Capiteuse", "Vent Arrière", "Coaching"]), mon("c", [charge]), mon("b", ["Rugissement"])]);
    const howl = playTurn(start, [act("a", "a")], loaded());
    expect([get(howl, "a").stages.attack, get(howl, "c").stages.attack]).toEqual([1, 1]);
    const mist = playTurn(start, [act("a", "a", 1)], loaded());
    expect([get(mist, "a").stages.specialDefense, get(mist, "c").stages.specialDefense]).toEqual([0, 1]);
    const wind = playTurn(start, [act("a", "a", 2)], loaded());
    expect([get(wind, "a").stages.speed, get(wind, "c").stages.speed]).toEqual([1, 1]);
    expect(get(playTurn(start, [act("a", "c", 3)], loaded()), "c").stages).toMatchObject({ attack: 1, defense: 1 });
    const alone = fight([mon("a", ["Brume Capiteuse", "Coaching"]), mon("b", ["Rugissement"])]);
    expect(told(playTurn(alone, [act("a", "a")], loaded()))).toContain("Brume Capiteuse échoue : aucun allié au combat.");
    expect(told(playTurn(alone, [act("a", "b", 1)], loaded()))).toContain("Coaching échoue : aucun allié au combat.");
  });

  it("sends back the damage of this turn with « Riposte », « Voile Miroir » and « Fulmifer »", () => {
    const start = fight([mon("a", ["Riposte", "Voile Miroir", "Fulmifer"], { stats: { speed: 10 } }), mon("b", [charge, beam, "Rugissement"])]);
    const back = playTurn(start, [act("a", "b"), act("b", "a")], loaded());
    expect(told(back)).toContain("Alpha utilise Riposte sur Bêta.");
    expect(hits(back)).toEqual([dmg(40), 2 * dmg(40)]);
    expect(told(playTurn(start, [act("a", "b"), act("b", "a", 1)], loaded()))).toContain("Riposte échoue : aucun dégât à renvoyer.");
    expect(hits(playTurn(start, [act("a", "b", 1), act("b", "a", 1)], loaded()), "b")).toEqual([2 * dmg(40)]);
    expect(hits(playTurn(start, [act("a", "b", 2), act("b", "a", 1)], loaded()), "b")).toEqual([Math.floor(1.5 * dmg(40))]);
    expect(told(playTurn(start, [act("a", "b", 2), act("b", "a", 2)], loaded()))).toContain("Fulmifer échoue : aucun dégât à renvoyer.");
  });

  it("takes its user with who knocks it out with « Lien du Destin », not two turns in a row", () => {
    const start = fight([mon("a", [charge]), mon("c", [charge]), mon("b", ["Lien du Destin"], { hp: 10, stats: { speed: 200 } })]);
    const bound = playTurn(start, [act("b", "b"), act("a", "b")], loaded());
    expect(told(bound)).toEqual(expect.arrayContaining(["Lien du Destin : Alpha tombe avec Bêta.", "Bêta est K.O.", "Alpha est K.O."]));
    expect(get(bound, "a").hp).toBe(0);
    const twice = after(fight([mon("a", ["Rugissement"]), mon("b", ["Lien du Destin"])]), [act("b", "b")], [act("b", "b")]);
    expect(told(twice)).toContain("Lien du Destin échoue : impossible deux tours de suite.");
    // It holds until its user plays again.
    const late = after(fight([mon("a", [charge]), mon("c", [charge]), mon("b", ["Lien du Destin", "Rugissement"], { hp: 10, stats: { speed: 200 } })]), [act("b", "b")], [act("b", "a", 1), act("a", "b")]);
    expect(get(late, "a").hp).toBe(400);
  });

  it("strikes two turns later with « Prescience »", () => {
    const start = fight([mon("a", ["Prescience"]), mon("b", ["Rugissement"])]);
    const seen = playTurn(start, [act("a", "b")], loaded());
    expect(told(seen)).toContain("Prescience frappera Bêta dans 2 tours.");
    expect(told(playTurn(seen, [act("a", "b")], loaded()))).toContain("Prescience échoue : une attaque est déjà en route vers Bêta.");
    const second = playTurn(seen, [], loaded());
    expect(get(second, "b").hp).toBe(400);
    expect(told(playTurn(second, [], loaded()))).toEqual(["Prescience de Alpha frappe Bêta.", `Bêta perd ${dmg(120)} PV.`]);
  });

  it("gives it the HP of both with « Balance »", () => {
    const next = playTurn(fight([mon("a", ["Balance"], { hp: 100 }), mon("b", ["Rugissement"], { hp: 301 })]), [act("a", "b")], loaded());
    expect([get(next, "a").hp, get(next, "b").hp]).toEqual([200, 200]);
  });

  it("goes back in reserve after « Demi-Tour »: it loses its stages and its confusion, not the statistics a move changed (01/01/2027)", () => {
    const team: CombatantInput[] = [mon("a", ["Demi-Tour", "Danse Lames", "Astuce Force"], { stats: { attack: 150 } }), mon("r", [charge], { waiting: true }), mon("b", ["Onde Folie"])];
    const changed = after(fight(team), [act("a", "a", 1)], [act("a", "a", 2), act("b", "a")]);
    expect(get(changed, "a")).toMatchObject({ stats: { attack: 100, defense: 150 }, stages: { attack: 2 }, volatile: { Confusion: 0 } });
    const switched = playTurn(changed, [act("a", "b")], loaded());
    expect(told(switched)).toEqual(expect.arrayContaining(["Alpha revient en réserve.", "Réserve entre en combat."]));
    expect(get(switched, "a")).toMatchObject({ waiting: true, stats: { attack: 100, defense: 150 }, stages: { attack: 0 }, volatile: {}, conditions: { lasting: { stats: { attack: -50, defense: 50 } } } });
    // Back on the field, it still has them; a second « Astuce Force » puts them as they were.
    const back = swapIn(switched, "r", "a");
    expect(get(back, "a")).toMatchObject({ stats: { attack: 100, defense: 150 } });
    expect(get(playTurn(back, [act("a", "a", 2)], loaded()), "a")).toMatchObject({ stats: { attack: 150, defense: 100 } });
    expect(get(switched, "r").waiting).toBeUndefined();
    expect(switched.outcome).toBeNull();
    // Nobody in reserve: it stays.
    const alone = playTurn(fight([mon("a", ["Demi-Tour"]), mon("b", ["Rugissement"])]), [act("a", "b")], loaded());
    expect(get(alone, "a").waiting).toBeUndefined();
  });

  it("keeps until the end of the fight the types a move changed, in reserve, and after a K.O. and a Rappel (01/01/2027)", () => {
    const start = fight([mon("a", ["Détrempage"]), mon("b", ["Rugissement"], { types: ["Roche", "Vol"] }), mon("s", [charge], { waiting: true, side: "adversaires" })]);
    const soaked = playTurn(start, [act("a", "b")], loaded());
    const swapped = swapIn(soaked, "b", "s");
    expect(get(swapped, "b")).toMatchObject({ waiting: true, types: ["Roche", "Eau"] });
    expect(get(swapIn(swapped, "s", "b"), "b").types).toEqual(["Roche", "Eau"]);
    const fainted = withCombatant(swapped, "b", (one) => { one.hp = 0; });
    expect(get(applyBattleItem(fainted, "Rappel", "b"), "b").types).toEqual(["Roche", "Eau"]);
  });

  it("keeps a type that a move gives to a Pokémon on the ground for this turn only: it takes off with it", () => {
    const start = fight([mon("a", ["Détrempage"], { stats: { speed: 10 } }), mon("b", ["Atterrissage"], { types: ["Normal", "Vol"], stats: { speed: 90 } })]);
    const soaked = playTurn(start, [act("a", "b"), act("b", "b")], loaded());
    expect(told(soaked)).toEqual(expect.arrayContaining(["Bêta perd le type Vol jusqu'à la fin du tour.", "Bêta prend le type Eau."]));
    expect(get(soaked, "b")).toMatchObject({ types: ["Normal", "Eau"], conditions: { lasting: { types: ["Normal", "Vol"] } } });
  });

  it("uses the move of another: « Copie » for the fight, « Photocopie » at once, « Blabla Dodo » asleep", () => {
    const slow = { stats: { speed: 10 } };
    const copied = playTurn(fight([mon("a", ["Copie", "Rugissement"], slow), mon("b", [charge])]), [act("a", "b"), act("b", "a")], loaded());
    expect(told(copied)).toContain("Alpha copie Charge pour la durée du combat.");
    expect(get(copied, "a").moves.map((move) => move.name)).toEqual(["Charge", "Rugissement"]);

    const mirror = fight([mon("a", ["Photocopie"], slow), mon("b", [charge])]);
    const mirrored = playTurn(mirror, [act("a", "b"), act("b", "a")], loaded());
    expect(told(mirrored)).toEqual(expect.arrayContaining(["Alpha utilise Photocopie.", "Alpha utilise Charge sur Bêta."]));
    expect(hits(mirrored, "b")).toEqual([dmg(40)]);
    expect(told(playTurn(mirror, [act("a", "b")], loaded()))).toContain("Photocopie échoue.");

    const sleeper = fight([mon("a", ["Blabla Dodo", "Rugissement", charge], { status: ["Sommeil"] }), mon("b", ["Rugissement"])]);
    const talking = playTurn(sleeper, [act("a", "b")], loaded({ "Blabla Dodo": 2 }));
    expect(told(talking)).toEqual(expect.arrayContaining(["Alpha utilise Blabla Dodo.", "Alpha utilise Charge sur Bêta."]));
    expect(get(talking, "a").status?.name).toBe("Sommeil");
    const awake = playTurn(withCombatant(sleeper, "a", (one) => { one.status = null; }), [act("a", "b")], loaded());
    expect(told(awake)).toContain("Blabla Dodo échoue : Alpha ne dort pas.");
  });

  it("needs its other moves to have been used for « Dernier Recours »", () => {
    const start = fight([mon("a", ["Dernier Recours", charge]), mon("b", ["Rugissement"])]);
    expect(told(playTurn(start, [act("a", "b")], loaded()))).toContain("Dernier Recours échoue : Alpha n'a pas encore utilisé toutes ses autres capacités.");
    expect(hits(after(start, [act("a", "b", 1)], [act("a", "b")]), "b")).toEqual([dmg(140)]);
  });
});

describe("a Ball in a fight with effects", () => {
  it("cannot be thrown at a Pokémon that is out of reach", () => {
    const up = playTurn(fight([mon("a", [charge]), mon("b", ["Vol"])]), [act("b", "a")], loaded());
    expect(() => throwBall(up, "b", { ball: "Poké Ball" })).toThrow("Bêta est hors d'atteinte : impossible de lui lancer une Ball.");
  });

  it("is thrown in a fight saved before the effects, which has neither sides nor conditions", () => {
    const old = JSON.parse(JSON.stringify(fight([mon("a", [charge]), mon("b", [charge])]))) as BattleState;
    delete (old as Partial<BattleState>).sides;
    for (const combatant of old.combatants) delete (combatant as Partial<typeof combatant>).conditions;
    expect(refusalOf(old, old.combatants[0], 0)).toBeNull();
    expect(cannotLeave(old, old.combatants[0])).toBe(false);
    expect(forcedAction(old, "a")).toBeNull();
    expect(playTurn(old, [act("a", "b")], loaded()).sides.joueurs).toEqual({ screens: {}, hazards: {} });
    expect(throwBall(old, "b", { ball: "Poké Ball" }, loaded()).result.outcome).toBeDefined();
  });
});

describe("the moves given by the user on 29/12/2026", () => {
  it("doubles the PtdR of the end with « Étrennes », and hits every opponent with « Overdrive »", () => {
    const start = fight([mon("a", ["Étrennes", "Overdrive"]), mon("c", ["Mains Jointes"]), mon("b", ["Rugissement"]), mon("d", ["Rugissement"])]);
    const coins = playTurn(start, [act("a", "a", 0), act("c", "a", 0)]);
    expect(coins.sides[get(coins, "a").side].coins).toBe(true);
    const all = playTurn(start, [act("a", "b", 1)]);
    for (const id of ["b", "d"]) expect(get(all, id).hp, id).toBeLessThan(get(start, id).hp);
    expect(get(all, "c").hp).toBe(get(start, "c").hp);
  });
});
