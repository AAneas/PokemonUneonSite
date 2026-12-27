import { describe, expect, it } from "vitest";
import { playTurn, withCombatant, withStage, type BattleState } from "./battle";
import { act, dmg, fight, get, hits, loaded, mon, plain, told } from "./fightTesting";

/** The effects of the moves (DOCUMENT_CODAGE.md, annexe I, « Effets des capacités »): what a hit does besides its damage. */

const charge = plain("Charge");
/** Plays the turns one after the other with dice that let everything happen. */
const after = (state: BattleState, ...turns: Array<Parameters<typeof playTurn>[1]>) => turns.reduce((current, actions) => playTurn(current, actions, loaded()), state);

describe("the statuses a move gives", () => {
  it("come with the chances the workbook writes, on the third roll", () => {
    const start = fight([mon("a", ["Flammèche"]), mon("b", [charge])]);
    expect(get(playTurn(start, [act("a", "b")], loaded({ "Effet : Brûlure": 10 })), "b").status?.name).toBe("Brûlure");
    expect(get(playTurn(start, [act("a", "b")], loaded({ "Effet : Brûlure": 11 })), "b").status).toBeNull();
  });

  it("are sure for the moves that only give them", () => {
    const given = (move: string, results = {}) => get(playTurn(fight([mon("a", [move]), mon("b", [charge])]), [act("a", "b")], loaded(results)), "b");
    expect(given("Cage Éclair").status?.name).toBe("Paralysie");
    expect(given("Toxik").status?.name).toBe("Poison grave");
    expect(given("Feu Follet").status?.name).toBe("Brûlure");
    expect(given("Spore", { "Sommeil (d3 + 1 tours)": 3 }).status).toEqual({ name: "Sommeil", turns: 4 });
    expect(given("Onde Folie").volatile.Confusion).toBe(0);
    // The accuracy of the move is still rolled.
    expect(given("Cage Éclair", { Précision: 91 }).status).toBeNull();
  });

  it("are drawn among several for the moves that say so", () => {
    const start = fight([mon("a", ["Griffes Funestes", "Triplattaque"]), mon("b", [charge])]);
    expect(get(playTurn(start, [act("a", "b")], loaded({ "Effet : statut": 50, "Statut tiré": 2 })), "b").status?.name).toBe("Paralysie");
    expect(get(playTurn(start, [act("a", "b")], loaded({ "Effet : statut": 51 })), "b").status).toBeNull();
    expect(get(playTurn(start, [act("a", "b", 1)], loaded({ "Effet : statut": 20, "Statut tiré": 2 })), "b").status?.name).toBe("Gel");
    expect(get(playTurn(start, [act("a", "b", 1)], loaded({ "Effet : statut": 21 })), "b").status).toBeNull();
  });

  it("depend on what happened this turn for « Feu Envieux »", () => {
    const start = fight([mon("a", ["Feu Envieux"], { stats: { speed: 10 } }), mon("b", ["Danse Lames", charge])]);
    expect(get(playTurn(start, [act("a", "b"), act("b", "b")], loaded()), "b").status?.name).toBe("Brûlure");
    expect(get(playTurn(start, [act("a", "b"), act("b", "a", 1)], loaded()), "b").status).toBeNull();
  });

  it("make a Pokémon fall in love with one of the other sex only", () => {
    const loves = (first?: "m" | "f", second?: "m" | "f") => {
      const start = fight([mon("a", ["Attraction"], first ? { sex: first } : {}), mon("b", [charge], second ? { sex: second } : {})]);
      return playTurn(start, [act("a", "b")], loaded());
    };
    expect(get(loves("m", "f"), "b").volatile.Amour).toBeDefined();
    expect(get(loves("m", "m"), "b").volatile.Amour).toBeUndefined();
    expect(told(loves("f", "f"))).toContain("Bêta y reste insensible.");
    // A sex nobody gave does not prevent it.
    expect(get(loves(undefined, "f"), "b").volatile.Amour).toBeDefined();
    const half = fight([mon("a", ["Canon d'amour"], { sex: "f" }), mon("b", [charge], { sex: "m" })]);
    expect(get(playTurn(half, [act("a", "b")], loaded({ "Effet : Amour": 50 })), "b").volatile.Amour).toBeDefined();
    expect(get(playTurn(half, [act("a", "b")], loaded({ "Effet : Amour": 51 })), "b").volatile.Amour).toBeUndefined();
  });

  it("frighten a Pokémon that has still to play: it loses its turn", () => {
    const start = fight([mon("a", ["Coup d'Boule"]), mon("b", [charge])]);
    const afraid = playTurn(start, [act("a", "b"), act("b", "a")], loaded({ "Effet : peur": 30 }));
    expect(told(afraid)).toContain("Bêta a peur : il ne peut pas agir.");
    expect(get(afraid, "a").hp).toBe(400);
    expect(get(playTurn(start, [act("a", "b"), act("b", "a")], loaded({ "Effet : peur": 31 })), "a").hp).toBeLessThan(400);
    // A Pokémon that already played has nothing to lose: the die is not rolled.
    const dice = loaded();
    playTurn(fight([mon("a", ["Coup d'Boule"], { stats: { speed: 10 } }), mon("b", [charge])]), [act("a", "b"), act("b", "a")], dice);
    expect(dice.rolls.map((roll) => roll.label)).not.toContain("Effet : peur");
  });

  it("let « Bluff » strike first and frighten, on the first turn of its user only", () => {
    const start = fight([mon("a", ["Bluff"], { stats: { speed: 10 } }), mon("b", [charge])]);
    const first = playTurn(start, [act("a", "b"), act("b", "a")], loaded());
    expect(told(first).slice(0, 3)).toEqual(["Alpha utilise Bluff sur Bêta.", `Bêta perd ${dmg(40, { type: "Normal" })} PV.`, "Bêta a peur."]);
    expect(get(first, "a").hp).toBe(400);
    const second = playTurn(first, [act("a", "b"), act("b", "a")], loaded());
    expect(told(second)).toContain("Bluff échoue : ce n'est plus le premier tour de Alpha au combat.");
  });

  it("are cured by the moves that say so", () => {
    const start = fight([mon("a", ["Aromathérapie", "Ébullition"], { status: ["Gel"] }), mon("c", [charge], { status: ["Poison"] }), mon("b", [charge], { status: ["Gel"] })]);
    const cured = playTurn(start, [act("a", "b")], loaded({ Dégel: 100 }));
    // Frozen, it cannot use it.
    expect(get(cured, "a").status?.name).toBe("Gel");
    const thawed = playTurn(withCombatant(start, "a", (one) => { one.status = null; }), [act("a", "b")], loaded());
    expect(get(thawed, "c").status).toBeNull();
    // « Ébullition » thaws its user, which uses it frozen, and its target.
    const boiled = playTurn(start, [act("a", "b", 1)], loaded({ Dégel: 100, "Effet : Brûlure": 100 }));
    expect(get(boiled, "a").status).toBeNull();
    expect(get(boiled, "b").status).toBeNull();
    expect(told(boiled)).toContain("Alpha dégèle.");
  });
});

describe("the stages a move changes", () => {
  it("go up and down by what the workbook writes", () => {
    const start = fight([mon("a", ["Rugissement", "Danse Lames", "Cotogarde", "Charme"]), mon("b", [charge])]);
    const lowered = playTurn(start, [act("a", "b")], loaded());
    expect(get(lowered, "b").stages.attack).toBe(-1);
    expect(told(lowered)).toContain("L'Attaque de Bêta baisse (−1).");
    const raised = playTurn(start, [act("a", "b", 1)], loaded());
    expect(get(raised, "a").stages.attack).toBe(2);
    expect(told(raised)).toEqual(["Alpha utilise Danse Lames.", "L'Attaque de Alpha augmente beaucoup (+2)."]);
    expect(told(playTurn(start, [act("a", "b", 2)], loaded()))).toContain("La Défense de Alpha augmente énormément (+3).");
    expect(get(playTurn(start, [act("a", "b", 3)], loaded()), "b").stages.attack).toBe(-2);
    // Six stages at most.
    const full = playTurn(withStage(start, "a", "attack", 5), [act("a", "b", 1)], loaded());
    expect(get(full, "a").stages.attack).toBe(6);
    expect(told(full)).toContain("L'Attaque de Alpha augmente (+1).");
    expect(told(playTurn(full, [act("a", "b", 1)], loaded()))).toContain("L'Attaque de Alpha ne peut plus augmenter.");
  });

  it("change with the chances of the move", () => {
    const start = fight([mon("a", ["Psyko", "Pouvoir Antique"]), mon("b", [charge])]);
    expect(get(playTurn(start, [act("a", "b")], loaded({ "Effet : Défense Spéciale": 10 })), "b").stages.specialDefense).toBe(-1);
    expect(get(playTurn(start, [act("a", "b")], loaded({ "Effet : Défense Spéciale": 11 })), "b").stages.specialDefense).toBe(0);
    const label = "Effet : Attaque, Défense, Attaque Spéciale, Défense Spéciale, Vitesse";
    expect(get(playTurn(start, [act("a", "b", 1)], loaded({ [label]: 10 })), "a").stages).toMatchObject({ attack: 1, defense: 1, specialAttack: 1, specialDefense: 1, speed: 1, accuracy: 0 });
    expect(get(playTurn(start, [act("a", "b", 1)], loaded({ [label]: 11 })), "a").stages.attack).toBe(0);
  });

  it("change for the user of a move that costs it", () => {
    const start = fight([mon("a", ["Close Combat", "Surchauffe"]), mon("b", [charge])]);
    const close = playTurn(start, [act("a", "b")], loaded());
    expect(hits(close)).toEqual([dmg(120, { type: "Combat" })]);
    expect(get(close, "a").stages).toMatchObject({ defense: -1, specialDefense: -1 });
    expect(get(playTurn(start, [act("a", "b", 1)], loaded()), "a").stages.specialAttack).toBe(-2);
    // Not when the move missed.
    expect(get(playTurn(start, [act("a", "b", 1)], loaded({ Précision: 91 })), "a").stages.specialAttack).toBe(0);
  });

  it("change the damage", () => {
    const start = fight([mon("a", ["Danse Lames", charge]), mon("b", [charge])]);
    const next = after(start, [act("a", "a")], [act("a", "b", 1)]);
    expect(hits(next)).toEqual([dmg(40, { attack: 200 })]);
  });

  it("draw the statistic of « Acupression »", () => {
    const start = fight([mon("a", ["Acupression"]), mon("b", [charge])]);
    expect(get(playTurn(start, [act("a", "a")], loaded({ Acupression: 7 })), "a").stages.evasion).toBe(2);
    expect(get(playTurn(start, [act("a", "a")], loaded({ Acupression: 1 })), "a").stages.attack).toBe(2);
  });

  it("stay as they are under « Brume », but for what a Pokémon does to itself", () => {
    const start = fight([mon("a", ["Rugissement"]), mon("b", ["Brume", "Close Combat"])]);
    const misty = playTurn(start, [act("b", "b")], loaded());
    expect(misty.sides.adversaires.screens.Brume).toBe(4);
    const kept = playTurn(misty, [act("a", "b"), act("b", "a", 1)], loaded());
    expect(told(kept)).toContain("La Brume protège Bêta.");
    expect(get(kept, "b").stages).toMatchObject({ attack: 0, defense: -1, specialDefense: -1 });
  });

  it("go up for « Dard Mortel » when its target faints", () => {
    const start = fight([mon("a", ["Dard Mortel"]), mon("b", [charge], { hp: 1 }), mon("d", [charge])]);
    expect(get(playTurn(start, [act("a", "b")], loaded()), "a").stages.attack).toBe(1);
    expect(get(playTurn(start, [act("a", "d")], loaded()), "a").stages.attack).toBe(0);
  });

  it("are reset, copied, swapped and inverted", () => {
    const moves = ["Buée Noire", "Bain de Smog", "Boost", "Permucœur"];
    let start = fight([mon("a", moves), mon("b", ["Permuforce", "Renversement"])]);
    start = withStage(withStage(withStage(start, "a", "attack", 2), "b", "attack", -1), "b", "speed", 3);
    const stagesOf = (state: BattleState, id: string) => { const { attack, speed } = get(state, id).stages; return [attack, speed]; };
    const reset = playTurn(start, [act("a", "b")], loaded());
    expect([stagesOf(reset, "a"), stagesOf(reset, "b")]).toEqual([[0, 0], [0, 0]]);
    const smog = playTurn(start, [act("a", "b", 1)], loaded());
    expect([stagesOf(smog, "a"), stagesOf(smog, "b")]).toEqual([[2, 0], [0, 0]]);
    const copied = playTurn(start, [act("a", "b", 2)], loaded());
    expect([stagesOf(copied, "a"), stagesOf(copied, "b")]).toEqual([[-1, 3], [-1, 3]]);
    const swapped = playTurn(start, [act("a", "b", 3)], loaded());
    expect([stagesOf(swapped, "a"), stagesOf(swapped, "b")]).toEqual([[-1, 3], [2, 0]]);
    // « Permuforce »: only those of the Attack and of the Special Attack.
    const force = playTurn(start, [act("b", "a")], loaded());
    expect([stagesOf(force, "a"), stagesOf(force, "b")]).toEqual([[-1, 0], [2, 3]]);
    const inverted = playTurn(start, [act("b", "a", 1)], loaded());
    expect(stagesOf(inverted, "a")).toEqual([-2, 0]);
  });

  it("leave the statistics themselves to « Astuce Force », « Partage Force » and « Permuvitesse »", () => {
    const start = fight([mon("a", ["Astuce Force", "Partage Force", "Permuvitesse"], { stats: { attack: 150, defense: 50, specialAttack: 70 } }), mon("b", [charge])]);
    expect(get(playTurn(start, [act("a", "a")], loaded()), "a").stats).toMatchObject({ attack: 50, defense: 150 });
    const shared = playTurn(start, [act("a", "b", 1)], loaded());
    expect(get(shared, "a").stats).toMatchObject({ attack: 125, specialAttack: 85 });
    expect(get(shared, "b").stats).toMatchObject({ attack: 125, specialAttack: 85 });
    const swapped = playTurn(start, [act("a", "b", 2)], loaded());
    expect([get(swapped, "a").stats.speed, get(swapped, "b").stats.speed]).toEqual([90, 100]);
  });
});

describe("the critical hits of a move", () => {
  const critical = (state: BattleState) => state.log.find((event) => event.kind === "damage")?.critical;

  it("come more often for a move with a high rate: on 19 too", () => {
    const start = fight([mon("a", ["Tranche", charge]), mon("b", [charge])]);
    expect(critical(playTurn(start, [act("a", "b")], loaded({ Critique: 19 })))).toBe(true);
    expect(critical(playTurn(start, [act("a", "b")], loaded({ Critique: 18 })))).toBe(false);
    expect(critical(playTurn(start, [act("a", "b", 1)], loaded({ Critique: 19 })))).toBe(false);
  });

  it("come one time out of two after « Puissance », and always with a move of a high rate then", () => {
    const start = playTurn(fight([mon("a", ["Puissance", charge, "Tranche"]), mon("b", [charge])]), [act("a", "a")], loaded());
    expect(get(start, "a").conditions.focus).toBe(2);
    expect(critical(playTurn(start, [act("a", "b", 1)], loaded({ Critique: 11 })))).toBe(true);
    expect(critical(playTurn(start, [act("a", "b", 1)], loaded({ Critique: 10 })))).toBe(false);
    const dice = loaded();
    expect(critical(playTurn(start, [act("a", "b", 2)], dice))).toBe(true);
    expect(dice.rolls.map((roll) => roll.label)).not.toContain("Critique");
  });

  it("are sure for the moves that say so, without a die", () => {
    const dice = loaded();
    const next = playTurn(fight([mon("a", ["Poing Obscur"]), mon("b", [charge])]), [act("a", "b")], dice);
    expect(critical(next)).toBe(true);
    expect(hits(next)).toEqual([dmg(75, { type: "Ténèbres", critical: true })]);
    expect(dice.rolls.map((roll) => roll.label)).toEqual(["Précision"]);
  });

  it("come more often for the allies of « Cri Draconique », the Dragon ones above all", () => {
    const start = fight([mon("a", ["Cri Draconique"]), mon("c", [charge], { types: ["Dragon"] }), mon("r", [charge]), mon("b", [charge])]);
    const cheered = playTurn(start, [act("a", "a")], loaded());
    expect([get(cheered, "a").conditions.focus, get(cheered, "c").conditions.focus, get(cheered, "r").conditions.focus]).toEqual([undefined, 2, 1]);
    const alone = playTurn(fight([mon("a", ["Cri Draconique"]), mon("b", [charge])]), [act("a", "a")], loaded());
    expect(told(alone)).toContain("Cri Draconique échoue : aucun allié au combat.");
  });
});

describe("the power of a move the fight works out", () => {
  const first = (state: BattleState) => hits(state)[0];
  const once = (attacker: Parameters<typeof mon>[2], defender: Parameters<typeof mon>[2], move: string, results = {}) =>
    playTurn(fight([mon("a", [move], attacker), mon("b", [charge], defender)]), [act("a", "b")], loaded(results));

  it("follows the HP of the user or of the target", () => {
    expect(first(once({}, {}, "Éruption"))).toBe(dmg(150, { type: "Feu" }));
    expect(first(once({ hp: 200 }, {}, "Éruption"))).toBe(dmg(75, { type: "Feu" }));
    expect(first(once({ hp: 100 }, {}, "Giclédo"))).toBe(dmg(37, { type: "Eau" }));
    expect(first(once({}, {}, "Presse"))).toBe(dmg(120));
    expect(first(once({}, { hp: 100 }, "Presse"))).toBe(dmg(30));
    expect(first(once({}, { hp: 300 }, "Pression Extrême"))).toBe(dmg(75, { type: "Acier" }));
    // The fewer HP left, the stronger.
    expect(first(once({}, {}, "Contre"))).toBe(dmg(20, { type: "Combat" }));
    expect(first(once({ hp: 1 }, {}, "Contre"))).toBe(dmg(200, { type: "Combat" }));
    expect(first(once({ hp: 130 }, {}, "Gigotage"))).toBe(dmg(80));
  });

  it("follows the Speed of both", () => {
    // 25 × 90 / 100.
    expect(first(once({}, {}, "Gyroballe"))).toBe(dmg(22, { type: "Acier" }));
    expect(first(once({ stats: { speed: 10 } }, {}, "Gyroballe"))).toBe(dmg(225, { type: "Acier" }));
    expect(first(once({}, {}, "Boule Élek"))).toBe(dmg(60, { type: "Électrique" }));
    expect(first(once({}, { stats: { speed: 25 } }, "Boule Élek"))).toBe(dmg(150, { type: "Électrique" }));
    expect(first(once({ stats: { speed: 10 } }, {}, "Boule de feu"))).toBe(dmg(40, { type: "Feu" }));
  });

  it("follows the mass of the target, or of both", () => {
    expect(first(once({}, { massKg: 5 }, "Balayage"))).toBe(dmg(20, { type: "Combat" }));
    expect(first(once({}, { massKg: 250 }, "Nœud Herbe"))).toBe(dmg(120, { type: "Plante" }));
    expect(first(once({}, {}, "Balayage"))).toBe(dmg(60, { type: "Combat" }));
    expect(first(once({ massKg: 500 }, { massKg: 50 }, "Tacle Lourd"))).toBe(dmg(120, { type: "Acier" }));
    expect(first(once({ massKg: 60 }, { massKg: 50 }, "Tacle Feu"))).toBe(dmg(40, { type: "Feu" }));
    expect(first(once({ massKg: 500 }, {}, "Tacle Lourd"))).toBe(dmg(60, { type: "Acier" }));
  });

  it("follows the stages its user raised", () => {
    const start = fight([mon("a", ["Arrogance", "Force Ajoutée"]), mon("b", [charge])]);
    expect(first(playTurn(start, [act("a", "b")], loaded()))).toBe(dmg(20, { type: "Ténèbres" }));
    const raised = withStage(withStage(withStage(start, "a", "speed", 2), "a", "defense", 1), "a", "evasion", -3);
    expect(first(playTurn(raised, [act("a", "b", 1)], loaded()))).toBe(dmg(80, { type: "Psy" }));
  });

  it("is not needed for the moves that deal a number of HP", () => {
    expect(first(once({}, {}, "Frappe Atlas"))).toBe(50);
    expect(first(once({}, {}, "Draco-rage"))).toBe(40);
    expect(first(once({}, { hp: 301 }, "Croc Fatal"))).toBe(150);
    expect(first(once({ hp: 100 }, {}, "Effort"))).toBe(300);
    expect(told(once({}, { hp: 100 }, "Effort"))).toContain("Ça n'a aucun effet sur Bêta.");
    // Neither a critical hit nor the types change it, but a type that is immune.
    const dice = loaded();
    playTurn(fight([mon("a", ["Ombre Nocturne"]), mon("b", [charge])]), [act("a", "b")], dice);
    expect(dice.rolls.map((roll) => roll.label)).toEqual(["Précision"]);
    expect(told(once({}, { types: ["Normal"] }, "Ombre Nocturne"))).toContain("Ça n'a aucun effet sur Bêta.");
  });

  it("lets « Tout ou Rien » give all the HP of its user", () => {
    const next = playTurn(fight([mon("a", ["Tout ou Rien"], { hp: 150 }), mon("c", [charge]), mon("b", [charge])]), [act("a", "b")], loaded());
    expect(get(next, "b").hp).toBe(250);
    expect(get(next, "a").hp).toBe(0);
    expect(told(next)).toContain("Alpha est K.O.");
  });

  it("knocks out in one hit, 30 times out of 100", () => {
    const fallen = once({}, {}, "Abîme", { Précision: 30 });
    expect(get(fallen, "b").hp).toBe(0);
    expect(told(fallen)).toContain("Bêta perd 400 PV. K.O. en un coup !");
    expect(get(once({}, {}, "Guillotine", { Précision: 31 }), "b").hp).toBe(400);
    expect(told(once({}, { types: ["Vol"] }, "Abîme"))).toContain("Ça n'a aucun effet sur Bêta.");
    // « Glaciation »: 30 plus the level of its user minus that of its target.
    expect(get(once({ level: 60 }, {}, "Glaciation", { Précision: 40 }), "b").hp).toBe(0);
    expect(get(once({ level: 60 }, {}, "Glaciation", { Précision: 41 }), "b").hp).toBe(400);
    expect(get(once({ level: 40 }, {}, "Glaciation", { Précision: 21 }), "b").hp).toBe(400);
  });

  it("is rolled for « Ampleur » and « Cadeau »", () => {
    const quake = once({}, {}, "Ampleur", { Ampleur: 20 });
    expect(told(quake)).toContain("Ampleur : puissance 150.");
    expect(first(quake)).toBe(dmg(150, { type: "Sol" }));
    expect(first(once({}, {}, "Ampleur", { Ampleur: 1 }))).toBe(dmg(10, { type: "Sol" }));
    expect(first(once({}, {}, "Ampleur", { Ampleur: 8 }))).toBe(dmg(70, { type: "Sol" }));
    expect(first(once({}, {}, "Cadeau", { Cadeau: 40 }))).toBe(dmg(40, { type: "Normal" }));
    expect(first(once({}, {}, "Cadeau", { Cadeau: 70 }))).toBe(dmg(80, { type: "Normal" }));
    expect(first(once({}, {}, "Cadeau", { Cadeau: 80 }))).toBe(dmg(120, { type: "Normal" }));
    const gift = once({}, { hp: 100 }, "Cadeau", { Cadeau: 81 });
    expect(get(gift, "b").hp).toBe(180);
    expect(hits(gift)).toEqual([]);
  });

  it("grows with the hits taken, the allies that fainted, the Pokémon of the team", () => {
    const angry = fight([mon("a", ["Poing de Colère"]), mon("b", [charge, plain("Double", { hits: 2 })])]);
    expect(first(playTurn(angry, [act("a", "b")], loaded()))).toBe(dmg(50, { type: "Spectre" }));
    const hit = after(angry, [act("b", "a", 1)], [act("a", "b")]);
    expect(hits(hit, "b")).toEqual([dmg(150, { type: "Spectre" })]);
    const mourning = fight([mon("a", ["Hommage Posthume", "Baston"]), mon("c", [charge], { hp: 0 }), mon("r", [charge]), mon("b", [charge])]);
    expect(first(playTurn(mourning, [act("a", "b")], loaded()))).toBe(dmg(100, { type: "Spectre" }));
    // « Baston »: 10 for each Pokémon of its side that can still fight.
    expect(hits(playTurn(mourning, [act("a", "b", 1)], loaded()), "b")).toEqual([dmg(20, { type: "Ténèbres" })]);
  });

  it("is stored by « Stockage », for « Relâche » and « Avale »", () => {
    const start = fight([mon("a", ["Stockage", "Relâche", "Avale"], { hp: 100 }), mon("b", [charge])]);
    expect(told(playTurn(start, [act("a", "b", 1)], loaded()))).toContain("Relâche échoue : aucun Stockage.");
    const stored = after(start, [act("a", "a")], [act("a", "a")]);
    expect(get(stored, "a").conditions.stockpile).toBe(2);
    expect(get(stored, "a").stages).toMatchObject({ defense: 2, specialDefense: 2 });
    const released = playTurn(stored, [act("a", "b", 1)], loaded());
    expect(first(released)).toBe(dmg(200, { type: "Normal" }));
    expect(get(released, "a").conditions.stockpile).toBeUndefined();
    const swallowed = playTurn(stored, [act("a", "a", 2)], loaded());
    expect(get(swallowed, "a").hp).toBe(300);
    expect(get(swallowed, "a").conditions.stockpile).toBeUndefined();
    // Three at most.
    const full = after(stored, [act("a", "a")], [act("a", "a")]);
    expect(get(full, "a").conditions.stockpile).toBe(3);
    expect(told(full)).toContain("Stockage échoue : trois stockages au plus.");
  });

  it("grows with each use in a row for « Écho » and « Taillade »", () => {
    const sturdy = { stats: { hp: 5000 } };
    const echo = fight([mon("a", ["Écho", charge]), mon("b", [charge], sturdy)]);
    const echoes = [1, 2, 3, 4, 5, 6].reduce<BattleState[]>((states) => [...states, playTurn(states.at(-1) ?? echo, [act("a", "b")], loaded())], []);
    expect(echoes.map(first)).toEqual([40, 80, 120, 160, 200, 200].map((power) => dmg(power, { type: "Normal" })));
    // Another move in between: it starts again.
    expect(first(after(echoes[1], [act("a", "b", 1)], [act("a", "b")]))).toBe(dmg(40, { type: "Normal" }));

    const cut = fight([mon("a", ["Taillade"]), mon("b", [charge], sturdy)]);
    const accuracy = [1, 1, 1, 1, 100, 1];
    const cuts = accuracy.reduce<BattleState[]>((states, roll) => [...states, playTurn(states.at(-1) ?? cut, [act("a", "b")], loaded({ Précision: roll }))], []);
    expect(cuts.map((state) => first(state) ?? 0)).toEqual([40, 80, 160, 160, 0, 40].map((power) => (power ? dmg(power, { type: "Insecte" }) : 0)));
  });

  it("doubles at each turn of « Roulade », which its user cannot stop for 5 turns", () => {
    const start = fight([mon("a", ["Roulade", charge, "Boul'Armure"]), mon("b", [charge], { stats: { hp: 5000 } })]);
    const turns = [0, 1, 1, 1, 1, 0].reduce<BattleState[]>((states, move) => [...states, playTurn(states.at(-1) ?? start, [act("a", "b", move)], loaded())], []);
    // The move asked for does not matter from the second to the fifth turn; the sixth one starts again.
    expect(turns.map((state) => hits(state, "b")[0])).toEqual([30, 60, 120, 240, 480, 30].map((power) => dmg(power, { type: "Roche" })));
    expect(told(turns[0])).toContain("Alpha ne peut plus s'arrêter : Roulade pendant 5 tours.");
    expect(get(turns[3], "a").conditions.locked).toMatchObject({ move: 0, left: 1 });
    expect(get(turns[4], "a").conditions.locked).toBeUndefined();
    // After « Boul'Armure », twice as strong.
    expect(hits(after(start, [act("a", "a", 2)], [act("a", "b")]), "b")).toEqual([dmg(60, { type: "Roche" })]);
    // A turn that misses ends it.
    const missed = playTurn(turns[0], [act("a", "b")], loaded({ Précision: 100 }));
    expect(get(missed, "a").conditions.locked).toBeUndefined();
    expect(hits(playTurn(missed, [act("a", "b")], loaded()), "b")).toEqual([dmg(30, { type: "Roche" })]);
  });

  it("follows the level, and the type the season or the hour", () => {
    const cover = (season: "été" | "automne") => playTurn(fight([mon("a", ["Tir de Couverture"]), mon("b", [charge], { types: ["Combat"] })], { season }), [act("a", "b")], loaded());
    // Glace in autumn, Fée in summer: twice as strong against a Combat Pokémon.
    expect(first(cover("automne"))).toBe(dmg(80));
    expect(first(cover("été"))).toBe(dmg(80, { effectiveness: 2 }));
    const trick = (night: boolean) => playTurn(fight([mon("a", ["Un bonbon ou un sort", "Larcimplore"]), mon("b", [charge], { types: ["Normal"] })], { night }), [act("a", "b")], loaded());
    expect(first(trick(false))).toBe(dmg(80));
    expect(told(trick(true))).toContain("Ça n'a aucun effet sur Bêta.");
    const steal = (night: boolean) => playTurn(fight([mon("a", ["Larcimplore"]), mon("b", [charge], { types: ["Spectre"] })], { night }), [act("a", "b")], loaded());
    expect(told(steal(false))).toContain("Ça n'a aucun effet sur Bêta.");
    expect(first(steal(true))).toBe(dmg(60, { effectiveness: 2 }));
  });
});

describe("what doubles the power of a move", () => {
  const first = (state: BattleState) => hits(state)[0];

  it("is what its user or its target has", () => {
    const one = (move: string, attacker = {}, defender = {}) => first(playTurn(fight([mon("a", [move], attacker), mon("b", [charge], defender)]), [act("a", "b")], loaded()));
    expect(one("Acrobatie")).toBe(dmg(110, { type: "Vol" }));
    expect(one("Acrobatie", { item: "Loupe" })).toBe(dmg(55, { type: "Vol" }));
    // A burn still takes a quarter of the Attack.
    expect(one("Façade", { status: ["Brûlure"] })).toBe(dmg(140, { type: "Normal", attack: 75 }));
    expect(one("Façade")).toBe(dmg(70, { type: "Normal" }));
    expect(one("Châtiment", {}, { status: ["Poison"] })).toBe(dmg(130, { type: "Spectre" }));
    expect(one("Choc Venin", {}, { status: ["Poison grave"] })).toBe(dmg(130, { type: "Poison" }));
    expect(one("Choc Venin", {}, { status: ["Brûlure"] })).toBe(dmg(65, { type: "Poison" }));
    expect(one("Saumure", {}, { hp: 200 })).toBe(dmg(130, { type: "Eau" }));
    expect(one("Saumure", {}, { hp: 201 })).toBe(dmg(65, { type: "Eau" }));
  });

  it("is what happened this turn", () => {
    const slow = { stats: { speed: 10 } };
    // « Assurance »: its target already took a hit this turn.
    const sure = playTurn(fight([mon("a", ["Assurance"], slow), mon("c", [charge]), mon("b", [charge])]), [act("a", "b"), act("c", "b")], loaded());
    expect(hits(sure, "b")).toEqual([dmg(40), dmg(120, { type: "Ténèbres" })]);
    const avalanche = fight([mon("a", ["Avalanche", "Représailles"], slow), mon("b", [charge])]);
    expect(hits(playTurn(avalanche, [act("a", "b"), act("b", "a")], loaded()), "b")).toEqual([dmg(120, { type: "Glace" })]);
    expect(hits(playTurn(avalanche, [act("a", "b")], loaded()), "b")).toEqual([dmg(60, { type: "Glace" })]);
    // « Représailles »: its target played before it.
    expect(hits(playTurn(avalanche, [act("a", "b", 1), act("b", "a")], loaded()), "b")).toEqual([dmg(100, { type: "Ténèbres" })]);
    expect(hits(playTurn(fight([mon("a", ["Représailles"]), mon("b", [charge])]), [act("a", "b"), act("b", "a")], loaded()), "b")).toEqual([dmg(50, { type: "Ténèbres" })]);
    // « Cent Rancunes »: its stages went down this turn (its Attack with them).
    const grudge = playTurn(fight([mon("a", ["Cent Rancunes"], slow), mon("b", ["Rugissement"])]), [act("a", "b"), act("b", "a")], loaded());
    expect(first(grudge)).toBe(dmg(150, { type: "Ténèbres", attack: 66 }));
    // « Chant Canon »: another Pokémon sang it earlier this turn.
    const round = playTurn(fight([mon("a", ["Chant Canon"]), mon("c", ["Chant Canon"]), mon("b", [charge])]), [act("a", "b"), act("c", "b")], loaded());
    expect(hits(round, "b")).toEqual([dmg(60, { type: "Normal" }), dmg(120, { type: "Normal" })]);
  });

  it("is what happened the turn before", () => {
    const start = fight([mon("a", ["Vengeance"]), mon("c", [charge], { hp: 1 }), mon("b", [charge])]);
    const avenged = after(start, [act("b", "c")], [act("a", "b")]);
    expect(first(avenged)).toBe(dmg(140, { type: "Normal" }));
    expect(first(playTurn(avenged, [act("a", "b")], loaded()))).toBe(dmg(70, { type: "Normal" }));
    // « Indignition », « Trépignement »: its move of the turn before missed.
    const angry = fight([mon("a", ["Indignition", plain("Tir", { accuracy: 50 }), "Trépignement"]), mon("b", [charge])]);
    const missed = playTurn(angry, [act("a", "b", 1)], loaded({ Précision: 51 }));
    expect(first(playTurn(missed, [act("a", "b")], loaded()))).toBe(dmg(150, { type: "Feu" }));
    expect(first(playTurn(missed, [act("a", "b", 2)], loaded()))).toBe(dmg(150, { type: "Sol" }));
    expect(first(after(angry, [act("a", "b", 1)], [act("a", "b")]))).toBe(dmg(75, { type: "Feu" }));
  });

  it("is the weather, which also gives its type to « Ball'Météo » and « Bulle Météo »", () => {
    const ball = (weather: BattleState["weather"], move = 0) => playTurn(fight([mon("a", ["Ball'Météo", "Bulle Météo", "Hydrovapeur"]), mon("b", [charge])], { weather }), [act("a", "b", move)], loaded());
    expect(first(ball("Rien"))).toBe(dmg(50, { type: "Normal" }));
    expect(first(ball("Pluie"))).toBe(dmg(100, { type: "Eau", weather: "Pluie" }));
    expect(first(ball("Tempête de sable"))).toBe(dmg(100, { type: "Roche", weather: "Tempête de sable" }));
    expect(first(ball("Rien", 1))).toBe(dmg(50, { type: "Eau" }));
    expect(first(ball("Pluie", 1))).toBe(dmg(100, { type: "Eau", weather: "Pluie" }));
    expect(first(ball("Grêle", 1))).toBe(dmg(50, { type: "Glace", weather: "Grêle" }));
    expect(told(ball("Zénith", 1))).toContain("Bulle Météo échoue : impossible sous Zénith.");
    // « Hydrovapeur »: half as strong again under Zénith, which weakens the other Eau moves.
    expect(first(ball("Zénith", 2))).toBe(dmg(80, { type: "Feu", weather: "Zénith" }));
    expect(first(ball("Pluie", 2))).toBe(dmg(80, { type: "Eau", weather: "Pluie" }));
  });
});

describe("the statistics a move is worked out with", () => {
  const first = (state: BattleState) => hits(state)[0];
  const one = (move: string, attacker = {}, defender = {}) => playTurn(fight([mon("a", [move], attacker), mon("b", [charge], defender)]), [act("a", "b")], loaded());

  it("are those the workbook names", () => {
    // « Choc Psy », a special move against the Defense.
    expect(first(one("Choc Psy", {}, { stats: { defense: 50, specialDefense: 200 } }))).toBe(dmg(80, { type: "Psy", defense: 50 }));
    expect(first(one("Big Splash", { stats: { defense: 200 } }))).toBe(dmg(80, { type: "Combat", attack: 200 }));
    expect(first(one("Tricherie", {}, { stats: { attack: 300 } }))).toBe(dmg(95, { type: "Ténèbres", attack: 300 }));
    // « Lames Ultimes »: the highest of Attack and Special Attack, in two hits.
    expect(hits(one("Lames Ultimes", { stats: { specialAttack: 250 } }, { stats: { specialDefense: 50, hp: 5000 } }))).toEqual([dmg(80, { type: "Feu", attack: 250, defense: 50 }), dmg(80, { type: "Feu", attack: 250, defense: 50 })]);
    expect(first(one("Lames Ultimes", { stats: { attack: 250 } }, { stats: { specialDefense: 50 } }))).toBe(dmg(80, { type: "Feu", attack: 250 }));
  });

  it("leave out the stages of the target for « Dark Lariat »", () => {
    const start = withStage(fight([mon("a", ["Dark Lariat", charge]), mon("b", [charge])]), "b", "defense", 6);
    expect(first(playTurn(start, [act("a", "b")], loaded()))).toBe(dmg(85, { type: "Ténèbres" }));
    expect(first(playTurn(start, [act("a", "b", 1)], loaded()))).toBe(dmg(40, { defense: 400 }));
  });

  it("let « Lyophilisation » be super effective against an Eau Pokémon", () => {
    const frozen = one("Lyophilisation", {}, { types: ["Eau"] });
    expect(frozen.log.find((event) => event.kind === "damage")).toMatchObject({ effectiveness: 2 });
    expect(first(frozen)).toBe(dmg(70, { effectiveness: 2 }));
  });
});

describe("the moves in several hits", () => {
  it("roll their number of hits as in the games, and each hit for itself", () => {
    const start = fight([mon("a", ["Balle Graine", "Mandibrûle", "Triple Axel"]), mon("b", [charge])]);
    expect(hits(playTurn(start, [act("a", "b")], loaded({ "Nombre de coups": 18 })))).toHaveLength(5);
    expect(hits(playTurn(start, [act("a", "b")], loaded({ "Nombre de coups": 7 })))).toHaveLength(2);
    // Four hits, each with its own chance to burn.
    const burning = playTurn(start, [act("a", "b", 1)], loaded({ "Effet : Brûlure": [100, 100, 10] }));
    expect(hits(burning)).toHaveLength(4);
    expect(get(burning, "b").status?.name).toBe("Brûlure");
    expect(hits(playTurn(start, [act("a", "b", 2)], loaded()))).toEqual([20, 40, 60].map((power) => dmg(power, { type: "Glace" })));
  });

  it("stop at the first miss for « Prolifération », of 10 hits", () => {
    const start = fight([mon("a", ["Prolifération"]), mon("b", [charge])]);
    expect(hits(playTurn(start, [act("a", "b")], loaded()))).toHaveLength(10);
    expect(hits(playTurn(start, [act("a", "b")], loaded({ Précision: [1, 1, 91] })))).toHaveLength(2);
  });

  it("change the stages of their user once (« Rafale Écailles »)", () => {
    const next = playTurn(fight([mon("a", ["Rafale Écailles"]), mon("b", [charge])]), [act("a", "b")], loaded({ "Nombre de coups": 20 }));
    expect(hits(next)).toHaveLength(5);
    expect(get(next, "a").stages).toMatchObject({ speed: 1, defense: -1 });
  });
});
