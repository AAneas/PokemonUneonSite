import { describe, expect, it } from "vitest";
import { emptySheet } from "../domain/character";
import type { Encounter, TableCharacter } from "../types";
import { isBeaten, keptEncounters, sameMeeter, soughtTypes, throwers } from "./encounterList";

// The encounters of a table as its pages hold them: one for each character (migration 0030), or one at a time before it.

const met = (id: string, metBy: string | null, changes: Partial<Encounter> = {}) => ({ id, metBy, state: "active", fed: false, ...changes }) as Encounter;
/** One of a base before the migration 0030, which says nothing of a Baie Nanab. */
const old = (id: string, metBy: string | null = null) => ({ id, metBy, state: "active" }) as Encounter;

describe("the encounters of a table", () => {
  it("are one for each character and one for the whole table, each taking the place of the last of the same", () => {
    const list = [met("a", "iris"), met("b", null), met("c", "noe")];
    expect(sameMeeter(list, met("d", "noe"))?.id).toBe("c");
    expect(sameMeeter(list, { ...met("d", null), metBy: undefined })?.id).toBe("b");
    expect(sameMeeter(list, met("d", "zoe"))).toBeUndefined();
    const ids = (next: Encounter) => keptEncounters(list, next).map((one) => one.id);
    // Changed, it stays where it is; begun, it is the newest.
    expect(ids(met("a", "iris", { hp: 3 }))).toEqual(["a", "b", "c"]);
    expect(keptEncounters(list, met("a", "iris", { hp: 3 }))[0].hp).toBe(3);
    expect(ids(met("d", "iris"))).toEqual(["b", "c", "d"]);
    expect(ids(met("d", null))).toEqual(["a", "c", "d"]);
    expect(ids(met("d", "zoe"))).toEqual(["a", "b", "c", "d"]);
  });

  it("are one at a time for the whole table with a base of before, whoever meets it", () => {
    expect(sameMeeter([old("a", "iris")], old("b", "noe"))?.id).toBe("a");
    expect(keptEncounters([old("a", "iris")], old("b", "noe")).map((one) => one.id)).toEqual(["b"]);
  });

  it("tell a Pokémon K.O. to whoever reads them: the HP, their share, or a word", () => {
    for (const beaten of [{ hp: 0, hpPercent: 0 }, { hpPercent: 0 }, { hpWord: "K.O." }] as Array<Partial<Encounter>>) expect(isBeaten(beaten), JSON.stringify(beaten)).toBe(true);
    for (const standing of [{ hp: 1, hpPercent: 0 }, { hp: null, hpPercent: 100 }, { hpPercent: 1 }, { hpWord: "À bout de forces" }, {}] as Array<Partial<Encounter>>) expect(isBeaten(standing), JSON.stringify(standing)).toBe(false);
  });
});

describe("the characters of an encounter", () => {
  const character = (id: string, changes: Record<string, unknown> = {}) => ({ id, userId: "moi", npc: false, draft: false, full: true, active: true, capstick: false, badges: [], sheet: { ...emptySheet("t"), name: id }, ...changes }) as unknown as TableCharacter;

  it("are those of the user, the active ones first; all those whose sheet is done for a game master", () => {
    const list = [character("zoe", { userId: "elle" }), character("iris", { active: false }), character("leo"), character("brouillon", { draft: true }), character("caché", { userId: "lui", full: false })];
    expect(throwers(list, "moi", false).map((one) => one.id)).toEqual(["leo", "iris"]);
    expect(throwers(list, "moi", true).map((one) => one.id)).toEqual(["leo", "iris", "zoe"]);
    expect(throwers(null, "moi", true)).toEqual([]);
  });

  it("seek with the Capstick the types of their own badges", () => {
    const stone = character("iris", { capstick: true, badges: ["Fossile"] });
    expect(soughtTypes([stone])).toContain("Roche");
    expect(soughtTypes([stone, character("noe", { badges: ["Fossile"] })])).toEqual(soughtTypes([stone]));
    expect(soughtTypes([character("noe", { badges: ["Fossile"] }), character("zoe", { capstick: true })])).toEqual([]);
    expect(soughtTypes(null)).toEqual([]);
  });
});
