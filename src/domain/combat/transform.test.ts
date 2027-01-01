import { describe, expect, it } from "vitest";
import { statsAtLevel } from "../rules/stats";
import { playTurn } from "./battle";
import { act, dmg, fight, get, hits, loaded, mon, plain, told } from "./fightTesting";
import { applyBattleItem, battleItemRefusal, hpOutOfFight, isBattleItem, megaBaseStats, megaEvolve, terastallize, transformRefusal } from "./transform";
import { withdraw } from "./turn";

describe("the Bracelet Téra and Téra-Méga in a fight", () => {
  it("terastallizes a Pokémon: it defends with the type of the badge alone, and its moves of that type get the STAB", () => {
    const start = fight([mon("a", [plain("Coup Feu", { type: "Feu" })]), mon("b", [plain("Coup")])]);
    const tera = terastallize(start, "a", "Feu");
    expect(get(tera, "a").types).toEqual(["Feu"]);
    expect(get(tera, "a").tera).toBe("Feu");
    expect(told(tera, 1)).toEqual(["Alpha se téracristallise : il devient de type Feu."]);
    // The STAB ×1,25 of its Téra type.
    const after = playTurn(tera, [act("a", "b")], loaded());
    expect(hits(after, "b")).toEqual([dmg(40, { type: "Feu", stab: true })]);
    // The fight it comes from never changes.
    expect(get(start, "a").types).toEqual(["Neutre"]);
  });

  it("never adds the STAB of its Téra type to that of its own types (questionnaire 131)", () => {
    const start = fight([mon("a", [plain("Coup Feu", { type: "Feu" })], { types: ["Feu"] }), mon("b", [plain("Coup")])]);
    const after = playTurn(terastallize(start, "a", "Feu"), [act("a", "b")], loaded());
    expect(hits(after, "b")).toEqual([dmg(40, { type: "Feu", stab: true })]);
  });

  it("allows one transformation a fight, Téra or Méga; one of each kind once the table entered the Monde Distorsion", () => {
    const start = fight([mon("a", [plain("Coup")]), mon("c", [plain("Coup")]), mon("b", [plain("Coup")])]);
    const tera = terastallize(start, "a", "Feu");
    expect(transformRefusal(tera, "joueurs", "mega", false)).toMatch(/^Une seule transformation par combat/);
    expect(() => megaEvolve(tera, "c", [80, 80, 80, 80, 80, 80], null)).toThrow(/Une seule transformation/);
    expect(() => terastallize(tera, "c", "Eau")).toThrow(/déjà utilisée/);
    // The other side has its own bracelet.
    expect(transformRefusal(tera, "adversaires", "tera", false)).toBeNull();
    // After the Monde Distorsion: one of each kind, never twice the same.
    const both = megaEvolve(tera, "c", [80, 80, 80, 80, 80, 80], null, true);
    expect(get(both, "c").mega).toBe(true);
    expect(() => terastallize(both, "c", "Eau", true)).toThrow(/déjà utilisée/);
    // A new fight: the bracelet recharged.
    expect(transformRefusal(start, "joueurs", "tera", false)).toBeNull();
  });

  it("mega-evolves with 100 points more shared by its six statistics, its HP among them; or with its Méga form", () => {
    expect(megaBaseStats([50, 100, 50, 50, 50, 0])).toEqual([67, 133, 67, 67, 66, 0]);
    expect(megaBaseStats([45, 49, 49, 65, 65, 45]).reduce((a, b) => a + b, 0)).toBe(45 + 49 + 49 + 65 + 65 + 45 + 100);
    expect(megaBaseStats([50, 100, 50, 50, 50, 50])).toEqual([65, 129, 64, 64, 64, 64]);
    const start = fight([mon("a", [plain("Coup")], { level: 50 }), mon("b", [plain("Coup")])]);
    const mega = megaEvolve(start, "a", [50, 100, 50, 50, 50, 50], null);
    const stats = statsAtLevel(megaBaseStats([50, 100, 50, 50, 50, 50]), 50);
    expect(get(mega, "a").stats).toEqual(stats);
    expect(told(mega, 1)).toEqual(["Alpha méga-évolue."]);
    const form = megaEvolve(start, "a", [50, 100, 50, 50, 50, 50], { name: "Méga-Alpha", types: ["Dragon", "Feu"], baseStats: [50, 150, 60, 60, 60, 60] });
    expect(get(form, "a").types).toEqual(["Dragon", "Feu"]);
    expect(told(form, 1)).toEqual(["Alpha méga-évolue en Méga-Alpha."]);
    expect(() => megaEvolve(form, "a", [50, 100, 50, 50, 50, 50], null, true)).toThrow(/déjà méga-évolué/);
  });

  it("lasts until the end of the fight: in reserve, after a K.O. and whatever a move had changed before (01/01/2027)", () => {
    const soaked = () => {
      const start = fight([mon("a", [plain("Coup")]), mon("b", [plain("Coup")])]);
      Object.assign(get(start, "a"), { types: ["Eau"], conditions: { lasting: { types: ["Neutre"] } } });
      return start;
    };
    const tera = terastallize(soaked(), "a", "Feu");
    withdraw(tera, get(tera, "a"));
    expect(get(tera, "a")).toMatchObject({ tera: "Feu", types: ["Feu"], waiting: true });
    const mega = megaEvolve(soaked(), "a", [50, 100, 50, 50, 50, 50], { name: "Méga-Alpha", types: ["Dragon"], baseStats: [50, 150, 60, 60, 60, 60] });
    const { stats } = get(mega, "a");
    withdraw(mega, get(mega, "a"));
    get(mega, "a").hp = 0;
    expect(get(applyBattleItem(mega, "Rappel", "a"), "a")).toMatchObject({ mega: true, types: ["Dragon"], stats });
  });

  it("keeps as a Méga what its statistics won, stages or points, and takes the types of its Méga form, even changed by a move (answer of 01/01/2027)", () => {
    const base = [50, 100, 50, 50, 50, 50];
    const form = { name: "Méga-Alpha", types: ["Dragon"], baseStats: [50, 150, 60, 60, 60, 60] };
    const start = fight([mon("a", [plain("Coup")], { types: ["Roche", "Vol"] }), mon("b", [plain("Coup")])]);
    const raised = get(start, "a");
    raised.stages = { ...raised.stages, attack: 1, speed: -1 };
    raised.types = ["Roche", "Eau"];
    raised.conditions = { lasting: { types: ["Roche", "Vol"], stats: { attack: 30, defense: -500 } } };
    const own = statsAtLevel(form.baseStats, raised.level);
    const mega = get(megaEvolve(start, "a", base, form), "a");
    expect(mega).toMatchObject({ types: ["Dragon"], stages: { attack: 1, speed: -1 }, stats: { ...own, attack: own.attack + 30, defense: 1 } });
    expect(mega.conditions).toEqual({ lasting: { stats: { attack: 30, defense: -500 } } });
    // Without a Méga form, its types are its own: those a move had changed come back.
    expect(get(megaEvolve(start, "a", base, null), "a")).toMatchObject({ types: ["Roche", "Vol"], stages: { attack: 1, speed: -1 } });
    // Terastallized before (after the Monde Distorsion), it keeps the type of the badge; its STAB become those of its Méga form.
    const both = get(megaEvolve(terastallize(start, "a", "Feu"), "a", base, form, true), "a");
    expect(both).toMatchObject({ types: ["Feu"], stabTypes: ["Dragon", "Feu"], stages: { attack: 1 } });
    expect(get(terastallize(megaEvolve(start, "a", base, form), "a", "Feu", true), "a")).toMatchObject({ types: ["Feu"], stabTypes: ["Dragon", "Feu"] });
  });

  it("changes the maximum HP with the Méga-evolution, and the HP with them, in proportion (28/12/2026)", () => {
    // 400 HP at most before; 504 as its Méga form, at the level 100.
    const base = [50, 100, 50, 50, 50, 50];
    const form = { name: "Méga-Alpha", types: ["Neutre"], baseStats: [150, 150, 60, 60, 60, 60] };
    expect(statsAtLevel(form.baseStats, 100).hp).toBe(504);
    const start = (extra: { hp?: number; stats?: { hp: number } } = {}) => fight([mon("a", [plain("Coup")], { level: 100, ...extra }), mon("b", [plain("Coup")])]);
    const full = megaEvolve(start(), "a", base, form);
    expect(get(full, "a")).toMatchObject({ hp: 504, plainHp: 400 });
    expect(get(full, "a").stats.hp).toBe(504);
    // Half its HP stay half; its last HP stays one, even as a Méga form with fewer HP.
    const half = megaEvolve(start({ hp: 200 }), "a", base, form);
    expect(get(half, "a").hp).toBe(252);
    expect(get(megaEvolve(start({ hp: 1 }), "a", base, form), "a").hp).toBe(1);
    const small = megaEvolve(start({ hp: 1 }), "a", base, { ...form, baseStats: [1, 150, 60, 60, 60, 60] });
    expect(get(small, "a")).toMatchObject({ hp: 1, plainHp: 400 });
    expect(get(small, "a").stats.hp).toBe(137);
    // A Méga form with the base HP of its Pokémon, as in the official games: nothing changes.
    const plainMost = statsAtLevel(base, 100).hp;
    const same = megaEvolve(start({ hp: 123, stats: { hp: plainMost } }), "a", base, { ...form, baseStats: [50, 150, 60, 60, 60, 60] });
    expect(get(same, "a").hp).toBe(123);
    expect(get(same, "a").stats.hp).toBe(plainMost);

    // Out of the fight, on its sheet: its HP brought back to its own maximum, in proportion.
    expect(hpOutOfFight(get(full, "a"))).toEqual({ hp: 400, most: 400 });
    expect(hpOutOfFight(get(half, "a"))).toEqual({ hp: 200, most: 400 });
    expect(hpOutOfFight({ ...get(half, "a"), hp: 200 })).toEqual({ hp: 159, most: 400 });
    expect(hpOutOfFight({ ...get(half, "a"), hp: 0 })).toEqual({ hp: 0, most: 400 });
    expect(hpOutOfFight({ ...get(half, "a"), hp: 1 })).toEqual({ hp: 1, most: 400 });
    // A Pokémon that did not mega-evolve: its HP as they are.
    expect(hpOutOfFight(get(start({ hp: 37 }), "a"))).toEqual({ hp: 37, most: 400 });
  });
});

describe("the objects of the bag in a fight", () => {
  it("serves with the care objects only: never the Tente nor the Atelier, which serve out of a fight", () => {
    expect(isBattleItem("Potion")).toBe(true);
    expect(isBattleItem("Rappel")).toBe(true);
    expect(isBattleItem("Tente")).toBe(false);
    expect(isBattleItem("Atelier Pokéball")).toBe(false);
    expect(isBattleItem("Atelier")).toBe(false);
    const start = fight([mon("a", [plain("Coup")]), mon("b", [plain("Coup")])]);
    expect(battleItemRefusal(start, "Tente", "a")).toBe("« Tente » ne sert pas en combat.");
    expect(() => applyBattleItem(start, "Atelier Pokéball", "a")).toThrow("« Atelier Pokéball » ne sert pas en combat.");
  });

  it("gives back HP, cures a status, brings back a Pokémon K.O., as out of a fight", () => {
    const start = fight([mon("a", [plain("Coup")], { hp: 100, status: ["Paralysie"] }), mon("c", [plain("Coup")], { hp: 0 }), mon("b", [plain("Coup")])]);
    const potion = applyBattleItem(start, "Potion", "a");
    expect(get(potion, "a").hp).toBe(120);
    expect(told(potion, 1)).toEqual(["Potion : Alpha récupère 20 PV."]);
    const cured = applyBattleItem(start, "Baie Ceriz", "a");
    expect(get(cured, "a").status).toBeNull();
    expect(told(cured, 1)).toEqual(["Baie Ceriz : Alpha n'est plus paralysé."]);
    expect(battleItemRefusal(start, "Baie Fraive", "a")).toBe("« Baie Fraive » ne soigne pas l'état de Alpha.");
    expect(battleItemRefusal(start, "Potion", "c")).toBe("Charlie est K.O. : il lui faut un Rappel.");
    const revived = applyBattleItem(start, "Rappel", "c");
    expect(get(revived, "c").hp).toBe(200);
    expect(battleItemRefusal(start, "Rappel", "a")).toBe("Alpha n'est pas K.O.");
    // A range rolled with the dice of the fight.
    const berry = applyBattleItem(start, "Baie Oran", "a", loaded({ "Baie Oran": 3 }));
    expect(get(berry, "a").hp).toBe(113);
  });

  it("refuses what changes nothing: all its HP, no status", () => {
    const start = fight([mon("a", [plain("Coup")]), mon("b", [plain("Coup")])]);
    expect(battleItemRefusal(start, "Potion", "a")).toBe("Alpha a déjà tous ses PV.");
    expect(battleItemRefusal(start, "Guérison", "a")).toBe("Alpha a déjà tous ses PV, sans altération d'état.");
  });
});
