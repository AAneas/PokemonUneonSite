import { describe, expect, it } from "vitest";
import { BADGES } from "../../data/badges";
import workbook from "../../data/pokedex.json";
import {
  CHAMPIONS, PTDR_BASES, TRUE_TEAM_LEVEL, championFaces, championLevel, championMost, championTeam, championTeamSize, championTrueTeam, championsOf,
  duelReward, evolvedAt, isPair, ptdrProposal, type Champion,
} from "./gym";

const dwayne = CHAMPIONS.find((champion) => champion.id === "dwayne") as Champion;
const solal = CHAMPIONS.find((champion) => champion.id === "solal") as Champion;
const rose = CHAMPIONS.find((champion) => champion.id === "rose") as Champion;

describe("the champions of the arenas", () => {
  it("has the fifteen champions of the eight arenas and the rival of the first, each with a badge of the site and Pokémon", () => {
    expect(CHAMPIONS).toHaveLength(16);
    expect(CHAMPIONS.filter((champion) => !champion.standsFor)).toHaveLength(15);
    const badges = new Set(BADGES.map((one) => one.badge));
    for (const champion of CHAMPIONS) {
      expect(badges.has(champion.badge), champion.name).toBe(true);
      expect(champion.team.length, champion.name).toBeGreaterThan(0);
    }
    // Two champions in the cities of two arenas, the challenger chooses (questionnaire 144).
    expect(championsOf(2).map((champion) => champion.name)).toEqual(["Dwayne", "Charles"]);
    expect(championsOf(1).map((champion) => [champion.name, champion.badge])).toEqual([["Solal", "Piment"], ["Rose", "Piment"]]);
  });

  it("lets Rose stand for Solal at the first arena: her own Pokémon of a type of the arena, then his (28/12/2026)", () => {
    expect(rose).toMatchObject({ arena: 1, city: solal.city, badge: "Piment", tera: solal.tera, standsFor: "solal", trueTeam: [] });
    const entries = new Map((workbook as unknown as Array<{ id: string; nameFr: string; types: string[] }>).map((entry) => [entry.id, entry]));
    const names = (members: readonly { id: string }[]) => members.map((member) => entries.get(member.id)?.nameFr);
    // Of her first team: Kokiyas de rivière (Eau), and Ptitard (Eau), her substitute; not Mammochon, which she only
    // catches after her fight (29/12/2026).
    expect(names(rose.team)).toEqual(["Kokiyas de rivière"]);
    expect(names(rose.alternates.slice(0, 1))).toEqual(["Ptitard"]);
    // Then the Pokémon of Solal, in his order.
    expect(rose.alternates.slice(1)).toEqual([...solal.team, ...solal.alternates]);
    for (const member of [...rose.team, ...rose.alternates]) {
      expect(entries.get(member.id)?.types.some((type) => ["Eau", "Plante", "Feu"].includes(type)), member.id).toBe(true);
    }
    // Two Pokémon at the first arena, hers first; her badge is that of Solal.
    expect(championTeam(rose, 0, 2).map((pick) => pick.pokemonId)).toEqual([rose.team[0].id, rose.alternates[0].id]);
    expect(championMost(rose, 0, false)).toBe(2);
    expect(duelReward(rose, "victoire", [])).toBe("badge");
    expect(duelReward(rose, "défaite", [])).toBe("offered");
    expect(duelReward(rose, "victoire", ["Piment"])).toBe("owned");
  });

  it("has an illustration for each champion of the Drive folder, by the identifier of its file only", () => {
    for (const champion of CHAMPIONS) {
      for (const file of champion.art ?? []) expect(file, champion.name).toMatch(/^[A-Za-z0-9_-]{20,60}$/);
      expect((champion.art ?? []).length, champion.name).toBeLessThanOrEqual(championFaces(champion).length);
    }
    expect(CHAMPIONS.filter((champion) => !champion.art?.length).map((champion) => champion.id)).toEqual(["levy-tatia"]);
    // Both faces of the champions the scenario hesitates on; the pairs too.
    expect(championFaces(solal)).toEqual(["Solal"]);
    expect(CHAMPIONS.filter((champion) => championFaces(champion).length > 1).map(championFaces)).toEqual([
      ["Éole", "Carolina"], ["Drago", "Roy"], ["Adèle", "Arthéon"], ["Lévy", "Tatia"],
    ]);
    expect(CHAMPIONS.find((champion) => champion.id === "eole")?.art).toHaveLength(2);
  });

  it("proposes the PtdR of a fight: its base, 5 % a level of gap, a tenth at least; half lost after a defeat (questionnaire 95)", () => {
    expect(PTDR_BASES).toEqual({ sauvage: 20, dresseur: 100, champion: 500, boss: 1000 });
    expect(ptdrProposal(500, 11, 11, "victoire")).toBe(500);
    // The opponent three levels ahead: 15 % more; four levels behind: 20 % less.
    expect(ptdrProposal(500, 13, 10, "victoire")).toBe(575);
    expect(ptdrProposal(500, 11, 15, "victoire")).toBe(400);
    // Never under a tenth of the base.
    expect(ptdrProposal(500, 11, 100, "victoire")).toBe(50);
    expect(ptdrProposal(20, 5, 100, "victoire")).toBe(2);
    // A defeat: the loss proposed is half what the victory would have given.
    expect(ptdrProposal(500, 13, 10, "défaite")).toBe(-288);
    expect(ptdrProposal(500, 11, 11, "défaite")).toBe(-250);
  });

  it("adapts the level and the size of the team to the badges of the challenger (slice 12, questionnaire 113)", () => {
    expect(championLevel(0)).toBe(11);
    expect(championLevel(2)).toBe(38);
    expect(championLevel(12)).toBe(77);
    expect(championTeamSize(0)).toBe(2);
    expect(championTeamSize(7)).toBe(6);
    // Faced with three badges, Dwayne fights at the level of the fourth arena: his Ace two levels higher.
    const team = championTeam(dwayne, 3, 4);
    expect(team.map((pick) => pick.level)).toEqual([49, 49, 49, 51]);
    expect(team.map((pick) => pick.pokemonId)).toEqual(dwayne.team.slice(0, 4).map((member) => member.id));
    // The number fixed before the fight: its substitutes after its Pokémon of the arena.
    expect(championTeam(solal, 0, 3).map((pick) => pick.pokemonId)).toEqual([solal.team[0].id, solal.team[1].id, solal.alternates[0].id]);
    expect(championTeam(solal, 0, 1)).toEqual([{ pokemonId: solal.team[0].id, level: 11, mega: false }]);
  });

  it("evolves each Pokémon as far as its level allows", () => {
    const chain: Record<string, { to: string; level: number }> = { A: { to: "B", level: 16 }, B: { to: "C", level: 36 } };
    const evolveAt = (id: string, level: number) => (chain[id] && chain[id].level <= level ? chain[id].to : null);
    expect(evolvedAt("A", 10, evolveAt)).toBe("A");
    expect(evolvedAt("A", 20, evolveAt)).toBe("B");
    expect(evolvedAt("A", 40, evolveAt)).toBe("C");
  });

  it("gives the badge to the winner; after a defeat, offers it at the first arena only (questionnaire 145)", () => {
    expect(duelReward(dwayne, "victoire", [])).toBe("badge");
    expect(duelReward(dwayne, "défaite", [])).toBeNull();
    expect(duelReward(solal, "défaite", [])).toBe("offered");
    expect(duelReward(solal, "victoire", ["Piment"])).toBe("owned");
    expect(duelReward(solal, "défaite", ["Piment"])).toBeNull();
  });

  it("has a « vraie équipe » for each champion, around the level 90, and pairs that fight in a duo (28/12/2026)", () => {
    expect(TRUE_TEAM_LEVEL).toBe(90);
    const team = championTrueTeam(solal, 6);
    expect(team.map((pick) => pick.pokemonId)).toEqual(solal.trueTeam.map((member) => member.id));
    expect(team.map((pick) => pick.level)).toEqual([90, 90, 90, 90, 90, 92]);
    expect(team.find((pick) => pick.pokemonId === "U776")?.mega).toBe(true);
    expect(championTrueTeam(solal, 2).map((pick) => pick.level)).toEqual([90, 92]);
    // Its whole « vraie équipe »; its arena team as its badges allow.
    expect(championMost(solal, 0, true)).toBe(6);
    expect(championMost(solal, 0, false)).toBe(2);
    expect(CHAMPIONS.filter(isPair).map((champion) => champion.name)).toEqual(["Adèle et Arthéon", "Lévy et Tatia"]);
    // Each champion on its own, with both names of those who have two.
    expect(CHAMPIONS.map((champion) => champion.name)).toEqual(expect.arrayContaining(["Éole/Carolina", "Drago/Roy"]));
  });

  it("sends Larveyette, Couverdure and Manternel in the form of the season, whatever the file says (28/12/2026)", () => {
    const violette = CHAMPIONS.find((champion) => champion.id === "violette")!;
    // The file writes her Manternel in its form of summer.
    const place = violette.trueTeam.findIndex((member) => member.id === "U542E");
    expect(place).toBeGreaterThanOrEqual(0);
    expect(championTrueTeam(violette, 6, new Date(2026, 6, 14))[place].pokemonId).toBe("U542E");
    expect(championTrueTeam(violette, 6, new Date(2026, 11, 28))[place].pokemonId).toBe("U542H");
    expect(championTrueTeam(violette, 6, new Date(2026, 3, 2))[place].pokemonId).toBe("U542P");
    // An arena team too, after its evolutions: a Larveyette of summer that evolved fights as a Couverdure of autumn.
    const grower = { ...solal, team: [{ id: "U540E" }], alternates: [] };
    const evolveAt = (pokemonId: string, level: number) => (pokemonId === "U540E" && level >= 10 ? "U541E" : null);
    expect(championTeam(grower, 0, 1, evolveAt, new Date(2026, 9, 5))).toEqual([{ pokemonId: "U541A", level: 11, mega: false }]);
  });
});
