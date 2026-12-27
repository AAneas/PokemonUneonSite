import { describe, expect, it } from "vitest";
import { STRUGGLE, cannotLeave, forcedAction, playTurn, withStage, type BattleState } from "./battle";
import { act, dmg, fight, get, hits, loaded, mon, plain, told } from "./fightTesting";

/** The effects of the moves (DOCUMENT_CODAGE.md, annexe I, « Effets des capacités »): what takes more than one hit. */

const charge = plain("Charge");
const beam = plain("Rayon", { category: "Spéciale" });
const after = (state: BattleState, ...turns: Array<Parameters<typeof playTurn>[1]>) => turns.reduce((current, actions) => playTurn(current, actions, loaded()), state);

describe("a move that takes two turns", () => {
  it("is prepared out of reach, then strikes whatever is chosen", () => {
    const start = fight([mon("a", ["Vol"]), mon("b", [charge, "Fatal-Foudre", "Tornade"])]);
    const up = playTurn(start, [act("a", "b"), act("b", "a")], loaded());
    expect(told(up)).toEqual(["Alpha prépare Vol : il est hors d'atteinte.", "Bêta utilise Charge sur Alpha.", "Alpha est hors d'atteinte."]);
    expect(forcedAction(up, "a")).toEqual({ kind: "move", move: 0, target: "b" });
    const down = playTurn(up, [], loaded());
    expect(hits(down, "b")).toEqual([dmg(90)]);
    expect(get(down, "a").conditions.charging).toBeUndefined();
    // Some moves reach it all the same, « Tornade » twice as hard.
    expect(hits(playTurn(start, [act("a", "b"), act("b", "a", 1)], loaded()), "a")).toEqual([dmg(110)]);
    expect(hits(playTurn(start, [act("a", "b"), act("b", "a", 2)], loaded()), "a")).toEqual([dmg(40, { bonus: 2 })]);
  });

  it("hides under the ground or under water", () => {
    const dig = fight([mon("a", ["Tunnel", "Plongée"]), mon("b", ["Séisme", "Surf", charge])]);
    expect(hits(playTurn(dig, [act("a", "b"), act("b", "a")], loaded()), "a")).toEqual([dmg(100, { bonus: 2 })]);
    expect(hits(playTurn(dig, [act("a", "b"), act("b", "a", 1)], loaded()), "a")).toEqual([]);
    expect(hits(playTurn(dig, [act("a", "b", 1), act("b", "a", 1)], loaded()), "a")).toEqual([dmg(90)]);
    expect(hits(playTurn(dig, [act("a", "b", 1), act("b", "a", 2)], loaded()), "a")).toEqual([]);
  });

  it("is used at once under the weather that helps it, and may raise a statistic while it is prepared", () => {
    const solar = (weather: BattleState["weather"]) => playTurn(fight([mon("a", ["Lance-Soleil"]), mon("b", [charge])], { weather }), [act("a", "b")], loaded());
    expect(hits(solar("Zénith"), "b")).toEqual([dmg(120)]);
    expect(told(solar("Rien"))).toEqual(["Alpha prépare Lance-Soleil."]);
    const shot = fight([mon("a", ["Fulgurayon"]), mon("b", [charge])]);
    const ready = playTurn(shot, [act("a", "b")], loaded());
    expect(get(ready, "a").stages.specialAttack).toBe(1);
    expect(hits(playTurn(ready, [], loaded()), "b")).toEqual([dmg(130, { attack: 150 })]);
  });

  it("is lost when its user cannot play on the second turn", () => {
    const start = fight([mon("a", ["Piqué"], { stats: { speed: 10 } }), mon("b", ["Coup d'Boule"])]);
    const ready = playTurn(start, [act("a", "b")], loaded());
    const afraid = playTurn(ready, [act("b", "a")], loaded());
    expect(told(afraid)).toContain("Alpha a peur : il ne peut pas agir.");
    expect(get(afraid, "a").conditions.charging).toBeUndefined();
    expect(forcedAction(afraid, "a")).toBeNull();
  });

  it("burns who strikes « Bec-Canon » with a physical move while it is prepared", () => {
    const start = fight([mon("a", ["Bec-Canon"]), mon("b", [charge, beam])]);
    const burnt = playTurn(start, [act("a", "b"), act("b", "a")], loaded());
    expect(get(burnt, "b").status?.name).toBe("Brûlure");
    expect(get(playTurn(start, [act("a", "b"), act("b", "a", 1)], loaded()), "b").status).toBeNull();
    expect(hits(playTurn(burnt, [], loaded()), "b")).toEqual([dmg(100)]);
  });

  it("goes through a protection for « Revenant », not for « Hantise »", () => {
    const start = fight([mon("a", ["Revenant", "Hantise"]), mon("b", ["Abri"])]);
    const through = after(start, [act("a", "b")], [act("b", "b")]);
    expect(hits(through, "b")).toEqual([dmg(120)]);
    const stopped = after(start, [act("a", "b", 1)], [act("b", "b")]);
    expect(hits(stopped, "b")).toEqual([]);
    expect(told(stopped)).toContain("Bêta se protège.");
  });
});

describe("a move that binds its user", () => {
  it("makes it rest on the next turn, when it landed", () => {
    const start = fight([mon("a", ["Ultralaser"]), mon("b", [charge])]);
    const fired = playTurn(start, [act("a", "b")], loaded());
    expect(forcedAction(fired, "a")).toEqual({ kind: "rest" });
    const rested = playTurn(fired, [act("a", "b")], loaded());
    expect(told(rested)).toEqual(["Alpha se repose."]);
    expect(forcedAction(rested, "a")).toBeNull();
    expect(forcedAction(playTurn(start, [act("a", "b")], loaded({ Précision: 91 })), "a")).toBeNull();
  });

  it("repeats « Colère » for 2 or 3 turns, then confuses it", () => {
    const start = fight([mon("a", ["Colère", charge]), mon("b", [charge], { stats: { hp: 5000 } })]);
    const first = playTurn(start, [act("a", "b")], loaded({ "Durée : Colère": 2 }));
    expect(told(first)).toContain("Alpha ne peut plus s'arrêter : Colère pendant 3 tours.");
    expect(forcedAction(first, "a")).toEqual({ kind: "move", move: 0, target: "b" });
    const second = playTurn(first, [act("a", "b", 1)], loaded());
    expect(hits(second, "b")).toEqual([dmg(120)]);
    expect(get(second, "a").volatile.Confusion).toBeUndefined();
    const third = playTurn(second, [act("a", "b", 1)], loaded());
    expect(get(third, "a").volatile.Confusion).toBe(0);
    expect(forcedAction(third, "a")).toBeNull();
    // A turn that misses ends it without confusion.
    const missed = playTurn(withStage(first, "a", "accuracy", -1), [act("a", "b")], loaded({ Précision: 100 }));
    expect(get(missed, "a").conditions.locked).toBeUndefined();
    expect(get(missed, "a").volatile.Confusion).toBeUndefined();
  });

  it("repeats « Brouhaha » for 3 turns, during which nobody sleeps", () => {
    const start = fight([mon("a", ["Brouhaha"]), mon("c", [charge], { status: ["Sommeil"] }), mon("b", ["Spore"], { status: ["Sommeil"], stats: { hp: 5000 } })]);
    const loud = playTurn(start, [act("a", "b"), act("b", "a")], loaded());
    expect(told(loud)).toEqual(expect.arrayContaining(["Charlie se réveille.", "Bêta se réveille.", "Alpha ne peut pas s'endormir."]));
    expect(get(loud, "a").conditions.locked).toMatchObject({ left: 2, noSleep: true });
    const over = after(loud, [], []);
    expect(get(over, "a").conditions.locked).toBeUndefined();
    expect(get(playTurn(over, [act("b", "a")], loaded()), "a").status?.name).toBe("Sommeil");
  });
});

describe("a move that protects", () => {
  it("is played first and stops what is aimed at its user this turn", () => {
    const start = fight([mon("a", [charge, "Rugissement"]), mon("b", ["Abri"])]);
    const guarded = playTurn(start, [act("a", "b"), act("b", "b")], loaded());
    expect(told(guarded)).toEqual(["Bêta utilise Abri.", "Bêta se protège.", "Alpha utilise Charge sur Bêta.", "Bêta se protège."]);
    expect(get(guarded, "b").hp).toBe(400);
    expect(get(playTurn(start, [act("a", "b", 1), act("b", "b")], loaded()), "b").stages.attack).toBe(0);
    // The turn after, nothing is left of it.
    expect(hits(playTurn(guarded, [act("a", "b")], loaded()), "b")).toEqual([dmg(40)]);
  });

  it("holds half as often each time it is used in a row", () => {
    const start = fight([mon("a", [charge]), mon("b", ["Abri", "Détection", charge])]);
    const once = playTurn(start, [act("b", "b")], loaded());
    const dice = loaded({ Détection: 50 });
    const twice = playTurn(once, [act("a", "b"), act("b", "b", 1)], dice);
    expect(dice.rolls[0]).toEqual({ label: "Détection", sides: 100, value: 50 });
    expect(get(twice, "b").hp).toBe(400);
    const failed = playTurn(once, [act("a", "b"), act("b", "b", 1)], loaded({ Détection: 51 }));
    expect(told(failed)).toContain("Détection échoue.");
    expect(get(failed, "b").hp).toBeLessThan(400);
    // One time out of four the third time; all the chances again after another move.
    expect(get(playTurn(twice, [act("a", "b"), act("b", "b")], loaded({ Abri: 26 })), "b").hp).toBeLessThan(400);
    const dice2 = loaded();
    playTurn(after(twice, [act("b", "a", 2)]), [act("b", "b")], dice2);
    expect(dice2.rolls).toEqual([]);
  });

  it("is pierced by the moves that say so", () => {
    const start = fight([mon("a", ["Ruse", "Shuriken obscurs"]), mon("b", ["Abri"])]);
    expect(hits(playTurn(start, [act("a", "b"), act("b", "b")], loaded()), "b")).toEqual([dmg(30)]);
    expect(hits(playTurn(start, [act("a", "b", 1), act("b", "b")], loaded()), "b")).toEqual([dmg(110)]);
  });

  it("makes a physical move pay for « Blockhaus », « Piège de Fil » and « Rempart Brûlant »", () => {
    const start = fight([mon("a", [charge, beam]), mon("b", ["Blockhaus", "Piège de Fil", "Rempart Brûlant"])]);
    expect(get(playTurn(start, [act("a", "b"), act("b", "b")], loaded()), "a").status?.name).toBe("Poison");
    expect(get(playTurn(start, [act("a", "b", 1), act("b", "b")], loaded()), "a").status).toBeNull();
    expect(get(playTurn(start, [act("a", "b"), act("b", "b", 1)], loaded()), "a").stages.speed).toBe(-1);
    expect(get(playTurn(start, [act("a", "b"), act("b", "b", 2)], loaded()), "a").status?.name).toBe("Brûlure");
  });

  it("covers a whole side against the moves that hit several Pokémon, for « Garde Large »", () => {
    const start = fight([mon("a", ["Séisme", charge]), mon("b", ["Garde Large"]), mon("d", [charge])]);
    const wide = playTurn(start, [act("a", "b"), act("b", "b")], loaded());
    expect(told(wide)).toEqual(expect.arrayContaining(["Garde Large protège le camp de Bêta ce tour.", "Garde Large protège Bêta.", "Garde Large protège Delta."]));
    expect(hits(wide)).toEqual([]);
    expect(hits(playTurn(start, [act("a", "b", 1), act("b", "b")], loaded()), "b")).toEqual([dmg(40)]);
  });

  it("leaves 1 HP with « Ténacité », as « Faux-Chage » does to its target", () => {
    const start = fight([mon("a", [charge, "Faux-Chage"]), mon("b", ["Ténacité", charge], { hp: 10 })]);
    const endured = playTurn(start, [act("a", "b"), act("b", "b")], loaded());
    expect(get(endured, "b").hp).toBe(1);
    expect(told(endured)).toContain("Bêta tient bon.");
    expect(get(playTurn(start, [act("a", "b", 1), act("b", "a", 1)], loaded()), "b").hp).toBe(1);
    expect(get(playTurn(start, [act("a", "b"), act("b", "a", 1)], loaded()), "b").hp).toBe(0);
  });
});

describe("a clone", () => {
  it("costs a quarter of the HP and takes the hits in place of its Pokémon", () => {
    const start = fight([mon("a", ["Clonage"]), mon("b", [charge, "Rugissement", "Mégaphone", "Flammèche"])]);
    const cloned = playTurn(start, [act("a", "a"), act("b", "a")], loaded());
    expect(told(cloned)).toEqual(["Alpha utilise Clonage.", "Alpha crée un clone de 100 PV contre 100 PV.", "Bêta utilise Charge sur Alpha.", `Le clone de Alpha perd ${dmg(40)} PV.`]);
    expect(get(cloned, "a").hp).toBe(300);
    expect(get(cloned, "a").conditions.substitute).toEqual({ hp: 100 - dmg(40) });
    // It stops what the moves of the others would do to its Pokémon…
    const safe = playTurn(cloned, [act("b", "a", 1)], loaded());
    expect(told(safe)).toContain("Le clone protège Alpha.");
    expect(get(safe, "a").stages.attack).toBe(0);
    expect(get(playTurn(cloned, [act("b", "a", 3)], loaded()), "a").status).toBeNull();
    // … but « Mégaphone » goes round it.
    expect(get(playTurn(cloned, [act("b", "a", 2)], loaded()), "a").hp).toBe(300 - dmg(90));
    // It disappears with its last HP, and what is left of the hit is lost.
    const broken = after(cloned, [act("b", "a")], [act("b", "a")], [act("b", "a")]);
    expect(told(broken)).toContain("Le clone de Alpha disparaît.");
    expect(get(broken, "a").hp).toBe(300);
    expect(get(broken, "a").conditions.substitute).toBeUndefined();
  });

  it("cannot be made twice, nor by a Pokémon that has not got the HP", () => {
    const start = fight([mon("a", ["Clonage"], { hp: 100 }), mon("b", [charge])]);
    expect(told(playTurn(start, [act("a", "a")], loaded()))).toContain("Alpha n'a pas assez de PV.");
    const twice = after(fight([mon("a", ["Clonage"]), mon("b", [charge])]), [act("a", "a")], [act("a", "a")]);
    expect(told(twice)).toContain("Alpha a déjà un clone.");
    expect(get(twice, "a").hp).toBe(300);
  });

  it("is made of snow for « Bonhomme de neige »: free, bigger under Grêle, and it melts", () => {
    const snow = (weather: BattleState["weather"]) => playTurn(fight([mon("a", ["Bonhomme de neige"], { types: ["Glace"] }), mon("b", ["Flammèche"])], { weather }), [act("a", "a")], loaded());
    expect(get(snow("Rien"), "a")).toMatchObject({ hp: 400, conditions: { substitute: { hp: 80, melts: true } } });
    expect(get(snow("Grêle"), "a").conditions.substitute?.hp).toBe(100);
    const melted = playTurn(snow("Rien"), [act("b", "a")], loaded());
    expect(told(melted)).toContain("Le clone de Alpha fond.");
    expect(get(melted, "a").conditions.substitute).toBeUndefined();
  });
});

describe("the screens of a side", () => {
  it("halve the damage of the moves of their kind for 5 turns", () => {
    const start = fight([mon("a", [charge, beam, "Casse-Brique"]), mon("b", ["Protection", "Mur Lumière"], { stats: { hp: 5000 } })]);
    const walled = playTurn(start, [act("b", "b")], loaded());
    expect(told(walled)).toContain("Protection protège le camp de Bêta pendant 5 tours.");
    expect(hits(playTurn(walled, [act("a", "b")], loaded()), "b")).toEqual([dmg(40, { bonus: 0.5 })]);
    expect(hits(playTurn(walled, [act("a", "b", 1)], loaded()), "b")).toEqual([dmg(40)]);
    expect(told(playTurn(walled, [act("b", "b")], loaded()))).toContain("Protection est déjà en place.");
    const last = after(walled, [], [], [act("a", "b")]);
    expect(hits(last, "b")).toEqual([dmg(40, { bonus: 0.5 })]);
    const ended = playTurn(last, [act("a", "b")], loaded());
    expect(told(ended)).toContain("Protection prend fin (camp adverse).");
    expect(hits(playTurn(ended, [act("a", "b")], loaded()), "b")).toEqual([dmg(40)]);
    // « Casse-Brique » breaks them before it strikes.
    const broken = playTurn(after(walled, [act("b", "b", 1)]), [act("a", "b", 2)], loaded());
    expect(told(broken)).toContain("Alpha brise Protection et Mur Lumière.");
    expect(hits(broken, "b")).toEqual([dmg(75)]);
    expect(broken.sides.adversaires.screens).toEqual({});
  });

  it("need the hail for « Voile Aurore », which halves everything", () => {
    const veil = (weather: BattleState["weather"]) => playTurn(fight([mon("a", [charge, beam]), mon("b", ["Voile Aurore"], { types: ["Glace"] })], { weather }), [act("b", "b")], loaded());
    expect(told(veil("Rien"))).toContain("Voile Aurore échoue : il ne grêle pas.");
    const veiled = veil("Grêle");
    expect(hits(playTurn(veiled, [act("a", "b")], loaded()), "b")).toEqual([dmg(40, { bonus: 0.5 })]);
    expect(hits(playTurn(veiled, [act("a", "b", 1)], loaded()), "b")).toEqual([dmg(40, { bonus: 0.5 })]);
  });

  it("keep the statuses of the other side away under « Rune Protect »", () => {
    const start = fight([mon("a", ["Toxik", "Onde Folie", "Bâillement"]), mon("b", ["Rune Protect"], { stats: { speed: 200 } })]);
    const safe = playTurn(start, [act("a", "b"), act("b", "b")], loaded());
    expect(told(safe)).toContain("Rune Protect protège Bêta : Poison grave n'a pas d'effet.");
    expect(get(playTurn(safe, [act("a", "b", 1)], loaded()), "b").volatile.Confusion).toBeUndefined();
    expect(get(playTurn(safe, [act("a", "b", 2)], loaded()), "b").conditions.yawn).toBeUndefined();
  });

  it("let « Épée & bouclier » take a quarter off the next attack its user takes", () => {
    const start = fight([mon("a", ["Épée & bouclier"]), mon("b", [charge])]);
    const guarded = playTurn(start, [act("a", "b"), act("b", "a")], loaded());
    expect(hits(guarded, "a")).toEqual([dmg(40, { bonus: 0.75 })]);
    expect(hits(playTurn(guarded, [act("b", "a")], loaded()), "a")).toEqual([dmg(40)]);
  });
});

describe("the HP a move gives back", () => {
  it("are a part of the maximum HP, which follows the weather or the hour for some", () => {
    const heal = (move: string, options: Parameters<typeof fight>[1] = {}) => get(playTurn(fight([mon("a", [move], { hp: 100 }), mon("b", [charge])], options), [act("a", "a")], loaded()), "a").hp - 100;
    expect(heal("Soin")).toBe(200);
    expect(heal("Paresse")).toBe(200);
    expect(heal("Ptiteuf")).toBe(100);
    expect([heal("Aurore"), heal("Aurore", { weather: "Zénith" }), heal("Aurore", { weather: "Pluie" })]).toEqual([200, 266, 100]);
    expect([heal("Synthèse"), heal("Synthèse", { night: true }), heal("Synthèse", { night: true, weather: "Zénith" })]).toEqual([200, 133, 266]);
    const full = playTurn(fight([mon("a", ["Soin"]), mon("b", [charge])]), [act("a", "a")], loaded());
    expect(told(full)).toContain("Les PV de Alpha sont déjà au maximum.");
  });

  it("are all of them for « Repos », which puts its user to sleep for 2 turns", () => {
    const start = fight([mon("a", ["Repos"], { hp: 100, status: ["Poison"] }), mon("b", ["Rugissement"])]);
    const rested = playTurn(start, [act("a", "a")], loaded());
    expect(get(rested, "a")).toMatchObject({ hp: 400, status: { name: "Sommeil", turns: 2 } });
    const asleep = after(rested, [act("a", "a")], [act("a", "a")]);
    expect(told(asleep)).toEqual(["Alpha dort."]);
    expect(told(playTurn(asleep, [act("a", "a")], loaded()))).toEqual(["Alpha se réveille.", "Alpha utilise Repos.", "Repos échoue : ses PV sont déjà au maximum."]);
  });

  it("come later for « Vœu », and for the next Pokémon for « Vœu Soin »", () => {
    const start = fight([mon("a", ["Vœu", "Vœu Soin"], { hp: 100 }), mon("r", [charge], { hp: 10, status: ["Poison"], waiting: true }), mon("b", ["Rugissement"])]);
    const wished = playTurn(start, [act("a", "a")], loaded());
    expect(get(wished, "a").hp).toBe(100);
    const granted = playTurn(wished, [], loaded());
    expect(told(granted)).toEqual(["Le vœu de Alpha se réalise.", "Alpha récupère 200 PV."]);
    const given = playTurn(start, [act("a", "a", 1)], loaded());
    expect(told(given)).toEqual(expect.arrayContaining(["Alpha est K.O.", "Réserve entre en combat.", "Vœu Soin : Réserve est entièrement soigné."]));
    expect(get(given, "r")).toMatchObject({ hp: 400, status: null });
    // Nobody in reserve: it fails, and its user stays.
    const alone = playTurn(fight([mon("a", ["Vœu Soin"]), mon("b", [charge])]), [act("a", "a")], loaded());
    expect(told(alone)).toContain("Vœu Soin échoue : personne n'attend en réserve.");
    expect(get(alone, "a").hp).toBe(400);
  });

  it("come at the end of each turn for « Anneau Hydro » and « Racines », which holds its user", () => {
    const start = fight([mon("a", ["Anneau Hydro", "Racines"], { hp: 100 }), mon("b", ["Rugissement"])]);
    expect(get(after(start, [act("a", "a")], []), "a").hp).toBe(150);
    const rooted = playTurn(start, [act("a", "a", 1)], loaded());
    expect(get(rooted, "a").hp).toBe(125);
    expect(cannotLeave(rooted, get(rooted, "a"))).toBe(true);
    const held = playTurn(rooted, [{ kind: "flee", actor: "a" }], loaded());
    expect(told(held)).toContain("Alpha ne peut pas quitter le combat.");
    expect(held.outcome).toBeNull();
  });

  it("are for the whole side for « Fontaine de Vie » and « Prière Lunaire », for a chosen Pokémon for others", () => {
    const team = [mon("a", ["Fontaine de Vie", "Prière Lunaire", "Vibra Soin", "Boule Pollen"], { hp: 100 }), mon("c", [charge], { hp: 100, status: ["Brûlure"] }), mon("b", ["Rugissement"])];
    const dew = playTurn(fight(team), [act("a", "a")], loaded());
    expect([get(dew, "a").hp, get(dew, "c").hp]).toEqual([200, 200 - 25]);
    const moon = playTurn(fight(team), [act("a", "a", 1)], loaded());
    expect([get(moon, "a").hp, get(moon, "c").hp, get(moon, "c").status]).toEqual([300, 300, null]);
    expect(get(playTurn(fight(team), [act("a", "c", 2)], loaded()), "c").hp).toBe(300 - 25);
    // « Boule Pollen » heals a Pokémon of its side and hurts the others.
    const pollen = playTurn(fight(team), [act("a", "c", 3)], loaded());
    expect(get(pollen, "c").hp).toBe(300 - 25);
    expect(hits(pollen)).toEqual([]);
    expect(hits(playTurn(fight(team), [act("a", "b", 3)], loaded()), "b")).toEqual([dmg(90)]);
  });

  it("are taken from the target by the moves that drain", () => {
    const drained = (move: string) => { const next = playTurn(fight([mon("a", [move], { hp: 100 }), mon("b", ["Rugissement"])]), [act("a", "b")], loaded()); return [get(next, "a").hp - 100, hits(next)[0]]; };
    expect(drained("Giga-Sangsue")).toEqual([Math.floor(dmg(75) / 2), dmg(75)]);
    expect(drained("Vampibaiser")).toEqual([Math.floor((dmg(50) * 3) / 4), dmg(50)]);
    // « Parabocharge »: half for one Pokémon hit, a quarter for several.
    expect(drained("Parabocharge")).toEqual([Math.floor(dmg(65) / 2), dmg(65)]);
    const several = playTurn(fight([mon("a", ["Parabocharge"], { hp: 100 }), mon("c", [charge]), mon("b", ["Rugissement"])]), [act("a", "b")], loaded());
    expect(hits(several)).toEqual([dmg(65), dmg(65)]);
    expect(get(several, "a").hp).toBe(100 + Math.floor((2 * dmg(65)) / 4));
  });

  it("are refused to a Pokémon under « Dissonance Psy » for 2 turns", () => {
    const start = fight([mon("a", ["Dissonance Psy"]), mon("b", ["Soin"], { hp: 100, stats: { hp: 1000 } })]);
    const blocked = playTurn(start, [act("a", "b"), act("b", "b")], loaded());
    expect(told(blocked)).toContain("Bêta ne peut pas être soigné.");
    const still = playTurn(blocked, [act("b", "b")], loaded());
    expect(told(still)).toEqual(expect.arrayContaining(["Bêta ne peut pas être soigné.", "Bêta peut de nouveau être soigné."]));
    expect(told(playTurn(still, [act("b", "b")], loaded()))).toContain("Bêta récupère 500 PV.");
  });

  it("come from a berry for « Et baie » and « Flaire-baie »", () => {
    const start = fight([mon("a", ["Et baie", "Flaire-baie"], { hp: 100 }), mon("b", ["Rugissement"], { hp: 100 })]);
    const good = playTurn(start, [act("a", "b")], loaded({ "Baie Oran (1 : bonne, 2 : pourrie)": 1, "Baie Oran (10 + 1d5)": 5 }));
    expect(get(good, "b").hp).toBe(115);
    const rotten = playTurn(start, [act("a", "b")], loaded({ "Baie Oran (1 : bonne, 2 : pourrie)": 2, "Baie Oran (10 + 1d5)": 3 }));
    expect(get(rotten, "b").hp).toBe(87);
    expect(told(rotten)).toContain("Bêta perd 13 PV (baie pourrie).");
    expect(get(playTurn(start, [act("a", "a", 1)], loaded({ "Baie Oran (10 + 1d5)": 2 })), "a").hp).toBe(112);
    // A status first: the berry cures it and gives no HP.
    const ill = playTurn(fight([mon("a", ["Flaire-baie"], { hp: 100, status: ["Paralysie"] }), mon("b", ["Rugissement"])]), [act("a", "a")], loaded({ Paralysie: 100 }));
    expect(get(ill, "a")).toMatchObject({ hp: 100, status: null });
  });
});

describe("what a move costs its user", () => {
  it("is a part of the damage dealt for a recoil", () => {
    const recoil = (move: string) => 400 - get(playTurn(fight([mon("a", [move]), mon("b", ["Rugissement"], { stats: { hp: 5000 } })]), [act("a", "b")], loaded()), "a").hp;
    expect(recoil("Bélier")).toBe(Math.floor(dmg(90) / 4));
    expect(recoil("Damoclès")).toBe(Math.floor(dmg(120) / 3));
    expect(recoil("Fracass'Tête")).toBe(Math.floor(dmg(150) / 2));
  });

  it("is half its HP when « Pied Voltige » misses", () => {
    const start = fight([mon("a", ["Pied Voltige", "Volt Assaut"]), mon("b", [charge])]);
    const missed = playTurn(start, [act("a", "b")], loaded({ Précision: 91 }));
    expect(get(missed, "a").hp).toBe(200);
    expect(told(missed)).toContain("Alpha perd 200 PV (attaque manquée).");
    expect(get(playTurn(start, [act("a", "b")], loaded()), "a").hp).toBe(400);
    expect(get(playTurn(start, [act("a", "b", 1)], loaded({ Précision: 96 })), "a").hp).toBe(200);
  });

  it("is a part of its HP whatever happens for « Lutte » and « Métalaser », which a Pokémon must have for « Cognobidon »", () => {
    const start = fight([mon("a", ["Métalaser", "Cognobidon", "Décharnement"]), mon("b", [charge])]);
    const struggle = playTurn(start, [act("a", "b", STRUGGLE)], loaded());
    expect(told(struggle)).toEqual(["Alpha utilise Lutte sur Bêta.", `Bêta perd ${dmg(50)} PV.`, "Alpha perd 50 PV (Lutte)."]);
    expect(get(playTurn(start, [act("a", "b")], loaded({ Précision: 96 })), "a").hp).toBe(200);
    const drummed = playTurn(start, [act("a", "a", 1)], loaded());
    expect(get(drummed, "a")).toMatchObject({ hp: 200, stages: { attack: 6 } });
    expect(told(playTurn(drummed, [act("a", "a", 1)], loaded()))).toContain("Cognobidon échoue : Alpha n'a pas assez de PV.");
    expect(get(playTurn(start, [act("a", "a", 2)], loaded()), "a")).toMatchObject({ hp: 200, stages: { attack: 2, specialAttack: 2, speed: 2 } });
  });

  it("is its life for « Explosion », which hits everybody else, and for « Souvenir »", () => {
    const start = fight([mon("a", ["Explosion", "Souvenir"]), mon("c", [charge]), mon("b", [charge]), mon("d", [charge])]);
    const blown = playTurn(start, [act("a", "b")], loaded());
    expect(hits(blown)).toEqual([dmg(250), dmg(250), dmg(250)]);
    expect(get(blown, "a").hp).toBe(0);
    // What the fight cannot play is left to the game master.
    expect(told(blown)).toContain("Effet à appliquer par le meneur : ne peut pas être utilisée si un Pokémon au combat a le talent Moiteur");
    const remembered = playTurn(start, [act("a", "b", 1)], loaded());
    expect(get(remembered, "a").hp).toBe(0);
    expect(get(remembered, "b").stages).toMatchObject({ attack: -2, specialAttack: -2 });
  });
});
