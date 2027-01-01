import { describe, expect, it } from "vitest";
import { createBattle, megaEvolve, terastallize, type BattleState } from "../domain/combat/battle";
import { hpAtLevel, sameShare, statsAtLevel } from "../domain/rules/stats";
import type { OwnedPokemon } from "../types";
import { workbookEntry } from "./combatData";
import { atHour } from "./fightHour";
import { characterFighter, opposingFighter } from "./tableFighters";

const entry = (id: string) => workbookEntry(id)!;
const noSpecies = () => undefined;

/** Feuforêve of a character (70 base HP by day, 60 by night) and a wild Évoli, by day. */
function fight(change: Partial<OwnedPokemon> = {}) {
  const pokemon = { id: "p", formId: "U200J", level: 50, sex: "f", nickname: "", moves: [], hp: null, status: "Poison", heldItem: "Restes", starter: false, vitamins: { hp: 1 }, ...change } as unknown as OwnedPokemon;
  const battle = createBattle({ combatants: [
    { ...characterFighter({ id: "j1", name: pokemon.nickname || entry("U200J").nameFr, pokemon, entry: entry("U200J"), species: undefined, spice: null }), owner: "iris", waiting: false },
    opposingFighter({ id: "s1", name: entry("U133J").nameFr, entry: entry("U133J"), species: undefined, level: 20, sex: "f" }),
  ] });
  return { battle, entries: { j1: entry("U200J"), s1: entry("U133J") }, vitamins: { j1: pokemon.vitamins }, spices: { j1: null }, owned: { j1: pokemon } };
}
const night = <F extends ReturnType<typeof fight>>(one: F) => atHour(one, "nuit", entry, noSpecies);
const mine = (one: ReturnType<typeof fight>) => one.battle.combatants[0];

describe("the hour that changes during a fight", () => {
  it("changes the form of both sides, and tells it", () => {
    const after = night(fight());
    expect([after.entries.j1.id, after.entries.s1.id, after.battle.night]).toEqual(["U200Nf", "U133N", true]);
    expect(after.battle.combatants.map((one) => [one.name, one.types])).toEqual([["U200Nf", "j1"], ["U133N", "s1"]].map(([id]) => [entry(id).nameFr, entry(id).types]));
    expect(mine(after).stats).toEqual({ ...statsAtLevel(entry("U200Nf").baseStats!, 50), hp: hpAtLevel(60, 50) + 2 });
    expect(after.battle.log.map((event) => event.text)).toEqual([
      "La nuit tombe.", `${entry("U200J").nameFr} devient ${entry("U200Nf").nameFr}.`, `${entry("U133J").nameFr} devient ${entry("U133N").nameFr}.`,
    ]);
    const back = atHour(after, "jour", entry, noSpecies);
    expect([back.entries.j1.id, back.battle.night, back.battle.log.at(-3)?.text]).toEqual(["U200J", undefined, "Le jour se lève."]);
    expect(mine(back).stats).toEqual(mine(fight()).stats);
  });

  it("keeps the share of HP, the status, the object, the stages and the nickname", () => {
    const before = fight({ hp: 30, nickname: "Feu" });
    mine(before).stages.attack = 2;
    const after = mine(night(before));
    expect(after).toMatchObject({ name: "Feu", hp: sameShare(30, hpAtLevel(70, 50) + 2, hpAtLevel(60, 50) + 2), status: { name: "Poison" }, item: mine(before).item, stages: { attack: 2 } });
    // At its best, it stays so; K.O., too; its last HP stays one.
    const most = hpAtLevel(60, 50) + 2;
    expect([null, 0, 1].map((hp) => mine(night(fight({ hp }))).hp)).toEqual([most, 0, 1]);
  });

  it("leaves a Téracristallisation, a Méga-évolution and what a move changed", () => {
    const tera = fight();
    tera.battle = terastallize(tera.battle, "j1", "Eau");
    expect(mine(night(tera))).toMatchObject({ types: ["Eau"], stabTypes: [...entry("U200Nf").types, "Eau"] });
    const mega = fight();
    mega.battle = megaEvolve(mega.battle, "j1", entry("U200J").baseStats!, null);
    expect(mine(night(mega))).toMatchObject({ stats: mine(mega).stats, hp: mine(mega).hp, plainHp: hpAtLevel(60, 50) + 2 });
    const soaked = fight();
    const { types } = mine(soaked);
    Object.assign(mine(soaked), { types: ["Eau"], conditions: { lasting: { types } } });
    // Its own types are then those of its form of the night: a Méga-évolution without a Méga form gives them back.
    expect(mine(night(soaked))).toMatchObject({ types: ["Eau"], conditions: { lasting: { types: entry("U200Nf").types } } });
    // In reserve too: the change lasts until the end of the fight; its new form keeps what its statistics won.
    const attack = mine(night(fight())).stats.attack;
    Object.assign(mine(soaked), { waiting: true, conditions: { lasting: { types, stats: { attack: 7 } } } });
    expect(mine(night(soaked))).toMatchObject({ types: ["Eau"], stats: { attack: attack + 7, hp: hpAtLevel(60, 50) + 2 } });
  });

  it("numbers the Pokémon that take the same name, and leaves a nickname alone", () => {
    const owned = (sex: "m" | "f", nickname = "") => ({ id: `p${sex}`, formId: `U200N${sex}`, level: 50, sex, nickname, moves: [], hp: null, status: null, heldItem: null, starter: false, vitamins: {} }) as unknown as OwnedPokemon;
    // Two Feuforêve by night, a male and a female, that nothing numbers: their names differ.
    const pair = (nickname = "") => {
      const team = { j1: owned("m", nickname), j2: owned("f") };
      const fighters = Object.entries(team).map(([id, pokemon]) => ({
        ...characterFighter({ id, name: pokemon.nickname || entry(pokemon.formId).nameFr, pokemon, entry: entry(pokemon.formId), species: undefined, spice: null }), owner: "iris", waiting: false,
      }));
      const battle = createBattle({ combatants: [...fighters, opposingFighter({ id: "s1", name: entry("U133N").nameFr, entry: entry("U133N"), species: undefined, level: 20, sex: "f" })], night: true });
      return { battle, entries: { j1: entry("U200Nm"), j2: entry("U200Nf"), s1: entry("U133N") }, vitamins: {}, spices: {}, owned: team };
    };
    const names = (one: { battle: BattleState }) => one.battle.combatants.map((combatant) => combatant.name);
    const day = atHour(pair(), "jour", entry, noSpecies);
    expect(names(day)).toEqual(["Feuforêve de jour 1", "Feuforêve de jour 2", "Évoli de jour"]);
    expect(day.battle.log.map((event) => event.text)).toEqual([
      "Le jour se lève.", "Feuforêve de nuit mâle devient Feuforêve de jour 1.", "Feuforêve de nuit femelle devient Feuforêve de jour 2.", "Évoli de nuit devient Évoli de jour.",
    ]);
    // Their numbers stay: they still tell them apart the next day.
    const again = atHour(day, "nuit", entry, noSpecies);
    expect(names(again)).toEqual(["Feuforêve de nuit mâle 1", "Feuforêve de nuit femelle 2", "Évoli de nuit"]);
    expect(names(atHour(again, "jour", entry, noSpecies))).toEqual(names(day));
    // A nickname stays, even when it is the name of a form.
    const nicknamed = atHour(pair("Feuforêve de nuit mâle"), "jour", entry, noSpecies);
    expect(names(nicknamed)).toEqual(["Feuforêve de nuit mâle", "Feuforêve de jour", "Évoli de jour"]);
    expect(nicknamed.battle.log[1].text).toBe("Feuforêve de nuit mâle change de forme : Feuforêve de jour.");
  });

  it("changes nothing when the fight is over, at the same hour or without a clock", () => {
    const one = fight();
    expect(atHour(one, null, entry, noSpecies)).toBe(one);
    expect(atHour(one, "jour", entry, noSpecies)).toBe(one);
    one.battle.outcome = "victoire";
    expect(night(one)).toBe(one);
  });
});
