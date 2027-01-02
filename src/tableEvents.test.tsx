import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GameAdapter } from "./data/gameAdapter";
import { RpcError } from "./data/rpc";
import { showBattleOf } from "./liveBattles";
import { clearLogs, getLogs } from "./logger";
import { clockAt, DAY } from "./domain/rules/clock";
import { eventText, isShinyRoll, JOURNAL_POLL_MS, restorePointDate, restoreReasonText, TableEventToasts, TOAST_MS, useTableEvents } from "./tableEvents";
import type { Table, TableEvent } from "./types";

const TABLE: Table = { id: "t1", name: "Table de Chen", inviteCode: "ABC", ownerId: "chen", updatedAt: "", capstickObtained: false, scenario: "campagne" } as Table;

function event(id: number, type: TableEvent["type"], payload: Record<string, unknown>, authorId = "chen", secret = false): TableEvent {
  return { id, tableId: "t1", type, secret, authorId, authorName: "Chen", characterId: "c1", payload, createdAt: "2026-12-26T20:00:00Z" };
}

describe("The text of an event", () => {
  it("says each event in a sentence, the HP in numbers to game masters only", () => {
    expect(eventText(event(1, "dice", { sides: 20, value: 14, label: "", characterName: "Iris" }), false)).toBe("🎲 Iris : d20 → 14");
    expect(eventText(event(1, "dice", { sides: 1000, value: 777, label: "chromaticité", characterName: "Iris" }, "chen", true), true))
      .toBe("🎲 Iris : d1000 (chromaticité) → 777 — en secret");
    expect(eventText(event(2, "level_up", { characterName: "Iris", pokemon: [{ label: "Bubu (Bulbizarre)", level: 6 }], fromTable: "Ailleurs" }), false))
      .toBe("⬆️ L'équipe d'Iris monte d'un niveau : Bubu (Bulbizarre) niv. 6 (depuis « Ailleurs »)");
    expect(eventText(event(3, "evolution", { characterName: "Iris", from: "Bubu (Bulbizarre)", to: "Herbizarre" }), false)).toBe("✨ Bubu (Bulbizarre) (Iris) évolue en Herbizarre");
    expect(eventText(event(4, "heal", { characterName: "Iris" }), false)).toBe("💖 L'équipe d'Iris est soignée");
    expect(eventText(event(5, "zone", { zone: "R1" }), false)).toBe("📍 La table est maintenant ici : ⛺️ Plaine Conscience");
    expect(eventText(event(6, "zone", { weather: "Pluie" }), false)).toBe("🌧️ Il se met à pleuvoir");
    expect(eventText(event(7, "zone", { weather: null }), false)).toBe("🌤️ Le temps se calme");
    expect(eventText(event(5, "heal_table", { count: 2 }), false)).toBe("💖 Toute la table est soignée (2 personnages)");
    expect(eventText(event(6, "hp", { characterName: "Iris", label: "Bubu", from: null, to: 7 }), true)).toBe("❤️ Bubu (Iris) : PV pleins → 7");
    expect(eventText(event(6, "hp", { characterName: "Iris", label: "Bubu" }), false)).toBe("❤️ Les PV de Bubu (Iris) ont changé");
  });

  it("says the objects, the releases, the tiers of the Pokédex, the encounters and the Balls thrown (migration 0011)", () => {
    const names = (formId: string) => ({ U16: "Roucool" } as Record<string, string>)[formId];
    expect(eventText(event(10, "item", { characterName: "Iris", action: "add", item: "Poké Ball", quantity: 5 }), false)).toBe("🎒 Ajout au sac d'Iris : Poké Ball ×5");
    expect(eventText(event(10, "item", { characterName: "Iris", action: "remove", item: "Potion", quantity: 1 }), false)).toBe("🎒 Retrait du sac d'Iris : Potion");
    expect(eventText(event(10, "item", { characterName: "Iris", action: "give", item: "Potion", quantity: 2, toName: "Zoé", fromTable: "Ailleurs" }), false))
      .toBe("🎁 Iris donne Potion ×2 à Zoé (depuis « Ailleurs »)");
    expect(eventText(event(10, "item", { characterName: "Iris", action: "hold", item: "Potion", pokemon: "Bubu" }), false)).toBe("🎒 Bubu (Iris) tient Potion");
    expect(eventText(event(10, "item", { characterName: "Iris", action: "take", item: "Potion", pokemon: "Bubu" }), false)).toBe("🎒 Iris reprend Potion à Bubu");
    // Migration 0013: an object used, and what it did.
    expect(eventText(event(10, "item", { characterName: "Iris", action: "use", item: "Potion", pokemon: "Bubu", healed: 20 }), false)).toBe("🎒 Iris utilise Potion sur Bubu (+20 PV)");
    expect(eventText(event(10, "item", { characterName: "Iris", action: "use", item: "Baie Ceriz", pokemon: "Bubu", cured: "Sommeil" }), false)).toBe("🎒 Iris utilise Baie Ceriz sur Bubu (sommeil soignée)");
    expect(eventText(event(10, "item", { characterName: "Iris", action: "use", item: "Cendres Sacrées", revived: 2 }), false)).toBe("🎒 Iris utilise Cendres Sacrées (2 Pokémon ranimés)");
    expect(eventText(event(10, "item", { characterName: "Iris", action: "use", item: "Smartphone", kept: true }), false)).toBe("🎒 Iris utilise Smartphone");
    expect(eventText(event(10, "item", { characterName: "Iris", action: "use", item: "Cartouche de jeu vidéo", pokemon: "Moto", form: "Motisma Course", kept: true }), false))
      .toBe("🎒 Iris utilise Cartouche de jeu vidéo sur Moto (prend la forme Motisma Course)");
    expect(eventText(event(10, "item", { characterName: "Iris", action: "use", item: "Clé USB", pokemon: "Robo", mainType: "Feu", kept: true }), false))
      .toBe("🎒 Iris utilise Clé USB sur Robo (devient de type Feu)");
    expect(eventText(event(10, "item", { characterName: "Iris", action: "craft", item: "Super Potion", quantity: 1,
      ingredients: [{ item: "Potion", quantity: 1 }, { item: "Baie Sitrus", quantity: 1 }] }), false))
      .toBe("🛠️ Iris fabrique Super Potion avec Potion + Baie Sitrus");
    expect(eventText(event(11, "release", { characterName: "Iris", pokemon: "Bubu" }), false)).toBe("🕊️ Iris relâche Bubu");
    expect(eventText(event(12, "pokedex", { characterName: "Iris", kind: "seen", count: 10, ptdr: 50 }), false)).toBe("📕 Pokédex d'Iris : 10 Pokémon vus → +50 PtdR");
    expect(eventText(event(12, "pokedex", { characterName: "Iris", kind: "owned", count: 20, ptdr: 100 }), false)).toBe("📕 Pokédex d'Iris : 20 Pokémon possédés → +100 PtdR");
    expect(eventText(event(13, "encounter", { action: "start", formId: "U16", level: 3, place: "herbes", characterName: "Iris" }), false, names)).toMatch(/^🌿 Rencontre d'Iris : /);
    expect(eventText(event(13, "encounter", { action: "start", formId: "U16", level: 3, shiny: true, place: "herbes" }), false, names))
      .toBe("🌿 Rencontre : Roucool sauvage chromatique ✨, niv. 3 (Hautes herbes)");
    // Without the names (no network): « un Pokémon ».
    expect(eventText(event(13, "encounter", { action: "flee", formId: "U16" }), false)).toBe("💨 Un Pokémon s'enfuit");
    expect(eventText(event(13, "encounter", { action: "escape", formId: "U16", characterName: "Iris", back: true }), false)).toBe("🏃 Iris fuit un Pokémon et revient sur ses pas");
    expect(eventText(event(13, "encounter", { action: "escape", formId: "U16", characterName: "Iris", back: false }), false)).toBe("🏃 Iris fuit un Pokémon");
    expect(eventText(event(13, "encounter", { action: "reroll_request", formId: "U16", characterName: "Iris" }), false, names)).toBe("🔁 Iris demande une autre rencontre que Roucool");
    expect(eventText(event(13, "encounter", { action: "throw_request", formId: "U16", characterName: "Zoé", ball: "Super Ball" }), false, names))
      .toBe("🎯 Zoé prépare une Super Ball pour Roucool");
    expect(eventText(event(13, "encounter", { action: "throws_left", formId: "U16", names: ["Zoé"], captured: true }), false, names))
      .toBe("🎯 Roucool est capturé : la Ball de Zoé n'est pas partie : Zoé choisit à nouveau quoi faire");
    expect(eventText(event(13, "encounter", { action: "throws_left", formId: "U16", names: ["Zoé", "Lou", "Iris"], captured: false }), false, names))
      .toBe("🎯 Les Balls de Zoé, de Lou et d'Iris ne sont pas parties : Zoé, Lou et Iris choisissent à nouveau quoi faire");
    expect(eventText(event(13, "encounter", { action: "scan", formId: "U16", characterName: "Iris" }), false, names)).toBe("📱 Iris scanne Roucool");
    expect(eventText(event(14, "capture", { characterName: "Iris", ball: "Super Ball", outcome: "captured", shakes: 3, destination: "team", formId: "U16", level: 3, shiny: false }), false, names))
      .toBe("🎉 Iris capture Roucool (niv. 3) avec une Super Ball → équipe");
    expect(eventText(event(14, "capture", { characterName: "Iris", ball: "Poké Ball", outcome: "failed", shakes: 1, destination: null, formId: "U16", level: 3, shiny: false }), false, names))
      .toBe("💢 Roucool sort de la Poké Ball d'Iris après 1 secousse");
  });

  it("says what a character does with what is in sight on the map, and what stays there (migration 0030)", () => {
    const names = (formId: string) => ({ U16: "Roucool", U223: "Rémoraid" } as Record<string, string>)[formId];
    const met = (payload: Record<string, unknown>) => eventText(event(15, "encounter", { formId: "U16", characterName: "Iris", ...payload }), false, names);
    const item = (payload: Record<string, unknown>) => eventText(event(15, "item", { characterName: "Iris", ...payload }), false, names);
    expect(met({ action: "end", stays: true })).toBe("🏁 Fin de la rencontre avec Roucool, qui reste là");
    expect(met({ action: "escape", stays: true, back: false })).toBe("🏃 Iris fuit Roucool, qui reste là");
    expect(met({ action: "escape", stays: true, back: true })).toBe("🏃 Iris fuit Roucool, qui reste là, et revient sur ses pas");
    expect(met({ action: "nanab" })).toBe("🍌 Iris donne une Baie Nanab à Roucool");
    expect(met({ action: "scent", pokemon: "Odile (Mystherbe)" })).toBe("🌸 Le Doux Parfum d'Odile (Mystherbe) (Iris) attire Roucool");
    expect(met({ action: "ground", item: "Potion", formId: "U223" })).toBe("❗ Iris veut ramasser Potion : c'était Rémoraid !");
    expect(["try", "stop", "caught", "attack", "flee", "stay", "free", "autre"].map((outcome) => met({ action: "capstick", outcome }))).toEqual([
      "🌀 Iris essaie de capsticker Roucool", "🌀 Iris renonce à capsticker Roucool", "🌀 Iris prend le contrôle de Roucool", "🌀 Capstick raté : Roucool attaque Iris",
      "🌀 Capstick raté : Roucool s'enfuit", "🌀 Capstick raté : Roucool reste là", "🌀 Roucool est libéré", "🌀 Capstick d'Iris sur Roucool",
    ]);
    expect(item({ action: "ground", item: "Potion", quantity: 1 })).toBe("🎒 Iris ramasse Potion au sol");
    expect(item({ action: "use", item: "Miel", attracted: "U16" })).toBe("🎒 Iris utilise Miel (attire Roucool)");
    expect(item({ action: "use", item: "Repousse", repels: true })).toBe("🎒 Iris utilise Repousse (pas de rencontre obligatoire avant de changer de zone)");
  });

  it("says what is bought and sold in the shops, where the table goes and what a wild Pokémon leaves (migration 0021)", () => {
    const names = (formId: string) => ({ U16: "Roucool" } as Record<string, string>)[formId];
    const plain = (payload: Record<string, unknown>, type: TableEvent["type"] = "shop") => eventText(event(30, type, payload), false, names).replace(/\s/g, " ");
    const basket = { characterName: "Iris", zone: "V2", shop: "Marché", total: 1400, lines: [{ item: "Poké Ball", quantity: 5 }, { item: "Potion", quantity: 2 }] };
    expect(plain({ ...basket, action: "purchase" })).toBe("🛒 Iris achète Poké Ball ×5, Potion ×2 → −1 400 PtdR (Marché, Coin Plante-au-feu)");
    expect(plain({ ...basket, action: "sale", shop: "Boutique" })).toBe("💰 Iris vend Poké Ball ×5, Potion ×2 → +1 400 PtdR (Boutique du Centre Pokémon, Coin Plante-au-feu)");
    expect(plain({ ...basket, action: "purchase_cancelled" })).toBe("↩️ Achat d'Iris annulé : Poké Ball ×5, Potion ×2 → +1 400 PtdR (Marché, Coin Plante-au-feu)");
    expect(plain({ ...basket, action: "sale_cancelled" })).toBe("↩️ Vente d'Iris annulée : Poké Ball ×5, Potion ×2 → −1 400 PtdR (Marché, Coin Plante-au-feu)");
    const many = ["Poké Ball", "Potion", "Miel", "Engrais", "Repousse", "Rappel"].map((item) => ({ item, quantity: 1 }));
    expect(plain({ ...basket, action: "purchase", lines: many })).toBe("🛒 Iris achète Poké Ball, Potion, Miel, Engrais et 2 autres objets → −1 400 PtdR (Marché, Coin Plante-au-feu)");
    expect(plain({ action: "purchase", lines: "?" })).toBe("🛒 Un personnage achète un objet → 0 PtdR");
    // Made at the workshop, or a Pokémon (migration 0022).
    expect(plain({ ...basket, action: "sale", lines: [{ item: "Potion", quantity: 1 }, { item: "Potion", quantity: 2, crafted: true }] }))
      .toBe("💰 Iris vend Potion, Potion ×2 (fabriqués) → +1 400 PtdR (Marché, Coin Plante-au-feu)");
    expect(plain({ ...basket, action: "purchase", lines: [{ item: "Motisma", quantity: 1, level: 25 }] })).toBe("🛒 Iris achète Motisma (niveau 25) → −1 400 PtdR (Marché, Coin Plante-au-feu)");
    expect(plain({ zone: "R1" }, "zone")).toBe("📍 La table est maintenant ici : ⛺️ Plaine Conscience");
    expect(plain({ characterName: "Iris", action: "drop", item: "Baie Oran", quantity: 1, formId: "U16" }, "item")).toBe("🎁 Roucool laisse Baie Oran à Iris");
    expect(eventText(event(31, "item", { characterName: "Iris", action: "drop", item: "Baie Oran", quantity: 1, formId: "U16" }), false)).toBe("🎁 Un Pokémon laisse Baie Oran à Iris");

    expect(restoreReasonText("purchase", basket)).toBe("avant l'achat d'Iris : Poké Ball ×5, Potion ×2 (Marché, Coin Plante-au-feu)");
    expect(restoreReasonText("sale", { ...basket, shop: "Musée", zone: "V3" })).toBe("avant la vente d'Iris : Poké Ball ×5, Potion ×2 (Musée, Regroupement Chantier)");
    expect(restoreReasonText("zone", { from: "V1", to: "R1" })).toBe("avant le départ de la table : Bourg Saint Fines-Herbes → Plaine Conscience");
    expect(restoreReasonText("zone", {})).toBe("avant le départ de la table : ? → ?");
  });

  it("says what goes to the PC and what comes back, and a team healed at the Centre Pokémon (migration 0024)", () => {
    const names = (formId: string) => ({ U16: "Roucool", U4: "Salamèche" } as Record<string, string>)[formId];
    const said = (payload: Record<string, unknown>) => eventText(event(40, "pc", { characterName: "Iris", ...payload }), false, names);
    expect(said({ action: "store", formId: "U4", nickname: "Sala" })).toBe("💻 Iris envoie Sala au PC");
    expect(said({ action: "store", formId: "U4", nickname: "", item: "Baie Oran" })).toBe("💻 Iris envoie Salamèche au PC (Baie Oran revient dans le sac)");
    expect(said({ action: "take", formId: "U16", nickname: "", fromTable: "Ailleurs" })).toBe("💻 Iris prend Roucool dans son équipe (depuis « Ailleurs »)");
    expect(said({ action: "swap", formId: "U16", nickname: "Coco", outFormId: "U4", outNickname: "" })).toBe("🔁 Iris prend Coco dans son équipe à la place de Salamèche, envoyé au PC");
    expect(said({ action: "swap", formId: "U16", nickname: "", outFormId: "U4", outNickname: "Sala", item: "Restes" }))
      .toBe("🔁 Iris prend Roucool dans son équipe à la place de Sala, envoyé au PC (Restes revient dans le sac)");
    expect(eventText(event(41, "heal", { characterName: "Iris", place: "center" }), false)).toBe("💖 L'équipe d'Iris est soignée au Centre Pokémon");
    expect(restoreReasonText("deposit", { characterName: "Iris", formId: "U4", nickname: "" }, names)).toBe("avant qu'Iris envoie Salamèche au PC");
  });

  it("says the meals of the camping, proposed, validated or refused (migration 0015)", () => {
    expect(eventText(event(15, "camp", { action: "propose", characterName: "Iris", food: "Baie Oran", effect: "Attaque", score: 94 }), false))
      .toBe("⛺ Iris propose un repas de camping : Baie Oran, épice Attaque, score 94 / 100");
    expect(eventText(event(16, "camp", { action: "accept", characterName: "Iris", food: "Baie Oran", effect: "Tout", bonus: 30, score: 94, healed: 2 }), false))
      .toBe("⛺ Repas d'Iris validé : Baie Oran, épice tout +30 %, 2 Pokémon soignés");
    expect(eventText(event(17, "camp", { action: "accept", characterName: "Iris", food: "Miel", effect: "XP", bonus: 10, score: 5, healed: 0 }), false))
      .toBe("⛺ Repas d'Iris validé : Miel, épice XP +10 %");
    expect(eventText(event(18, "camp", { action: "refuse", characterName: "Iris", food: "Miel" }), false)).toBe("⛺ Repas d'Iris refusé (Miel)");
    // One Épice bonus by effect (demand of 28/12/2026): the list of the effects, or no spice at all.
    expect(eventText(event(19, "camp", { action: "propose", characterName: "Iris", food: "Miel", effects: ["Attaque", "Vitesse"], effect: "Attaque, Vitesse", score: 72 }), false))
      .toBe("⛺ Iris propose un repas de camping : Miel, épice Attaque et Vitesse, score 72 / 100");
    expect(eventText(event(20, "camp", { action: "accept", characterName: "Iris", food: "Miel", effects: ["Attaque", "Vitesse"], effect: "Attaque, Vitesse", bonus: 30, score: 72, healed: 1 }), false))
      .toBe("⛺ Repas d'Iris validé : Miel, épice Attaque et Vitesse +30 %, 1 Pokémon soigné");
    expect(eventText(event(21, "camp", { action: "propose", characterName: "Iris", food: "Baie Oran", effects: [], effect: "", score: 50 }), false))
      .toBe("⛺ Iris propose un repas de camping : Baie Oran, sans épice, score 50 / 100");
    expect(eventText(event(22, "camp", { action: "accept", characterName: "Iris", food: "Baie Oran", effects: [], effect: "", bonus: null, score: 50, healed: 3 }), false))
      .toBe("⛺ Repas d'Iris validé : Baie Oran, sans épice, 3 Pokémon soignés");
    // A second meal the same game day, then the end of the rest without moving the clock (migration 0026).
    expect(eventText(event(23, "camp", { action: "accept", characterName: "Iris", food: "Miel", effects: [], effect: "", bonus: null, score: 50, healed: 0, again: true }), false))
      .toBe("⛺ Repas d'Iris validé : Miel, sans épice, sans PV : un repas en a déjà rendu aujourd'hui");
    expect(eventText(event(24, "camp", { action: "end", characterName: "Iris" }), false)).toBe("⛺ Fin du camping d'Iris");
  });

  it("says how long the clock of the table went on, the hour it is, and whether night fell (migration 0026)", () => {
    const moved = (from: number, to: number) => eventText(event(50, "clock", { from, to }), false);
    expect(moved(clockAt(1, 14), clockAt(1, 15))).toBe("🕒 1 h plus tard : Jour 1, 15 h");
    expect(moved(clockAt(1, 14), clockAt(1, 22))).toBe("🕒 8 h plus tard : Jour 1, 22 h — la nuit tombe 🌙");
    expect(moved(clockAt(1, 22), clockAt(2, 6))).toBe("🕒 8 h plus tard : Jour 2, 6 h — le jour se lève ☀️");
    expect(moved(clockAt(1, 14), clockAt(1, 14) + 2 * DAY)).toBe("🕒 2 jours plus tard : Jour 3, 14 h");
    expect(moved(clockAt(2, 6), clockAt(1, 22))).toBe("🕒 L'heure de la table recule : Jour 1, 22 h");
    // The game day changes at the hour a game master chose.
    expect(eventText(event(50, "clock", { from: clockAt(2, 1), to: clockAt(2, 2), dayStart: 6 }), false)).toBe("🕒 1 h plus tard : Jour 1, 2 h");
    expect(eventText(event(50, "clock", { dayStart: 6 }), false)).toBe("🕒 Le jour de jeu change désormais à 6 h, au début de la journée");
    expect(eventText(event(50, "clock", { dayStart: 0 }), false)).toBe("🕒 Le jour de jeu change désormais à minuit");
    expect(eventText(event(50, "clock", {}), false)).toBe("🕒 L'heure de la table a changé");
    // A whole game day in the PC.
    expect(eventText(event(51, "heal", { characterName: "Iris", place: "pc", count: 1 }), false)).toBe("💖 Après un jour au PC, un Pokémon d'Iris n'a plus son statut");
    expect(eventText(event(51, "heal", { characterName: "Iris", place: "pc", count: 3, fromTable: "Ailleurs" }), false))
      .toBe("💖 Après un jour au PC, 3 Pokémon d'Iris n'ont plus leur statut (depuis « Ailleurs »)");
  });
});

describe("The restore points, in words", () => {
  // Written in the time of the reader: the same moment, whatever the time zone of who runs this.
  const moment = new Date(2026, 11, 26, 14, 3).toISOString();

  it("dates a point as the lists show it", () => {
    expect(restorePointDate(moment)).toBe("26/12/2026 à 14:03");
    for (const unreadable of [undefined, null, 3, "", "hier"]) expect(restorePointDate(unreadable)).toBe("?");
  });

  it("says before what each point was made", () => {
    expect(restoreReasonText("evolution", { characterName: "Iris", from: "Bubu (Bulbizarre)", to: "Herbizarre" })).toBe("avant l'évolution de Bubu (Bulbizarre) en Herbizarre (Iris)");
    expect(restoreReasonText("character_added", { characterName: "Iris" })).toBe("avant l'arrivée d'Iris dans la table");
    expect(restoreReasonText("character_removed", { characterName: "Iris" })).toBe("avant le retrait d'Iris de la table");
    expect(restoreReasonText("character_deleted", { characterName: "Iris" })).toBe("avant la suppression d'Iris");
    expect(restoreReasonText("restore", { pointAt: moment })).toBe("avant le retour au point du 26/12/2026 à 14:03");
    // Migration 0011: after a Ball thrown, before a Pokémon released or sent to the PC, or an object given.
    const names = (formId: string) => (formId === "U16" ? "Roucool" : undefined);
    expect(restoreReasonText("capture", { characterName: "Iris", formId: "U16", outcome: "captured" }, names)).toBe("après la capture de Roucool par Iris");
    expect(restoreReasonText("capture", { characterName: "Iris", formId: "U16", outcome: "failed" })).toBe("après le lancer raté d'Iris sur un Pokémon");
    expect(restoreReasonText("release", { characterName: "Iris", pokemon: "Bubu" })).toBe("avant qu'Iris relâche Bubu");
    expect(restoreReasonText("gift", { characterName: "Iris", toName: "Zoé", item: "Potion", quantity: 2 })).toBe("avant le don de Potion ×2 d'Iris à Zoé");
    expect(restoreReasonText("deposit", { characterName: "Iris", formId: "U16", nickname: "" }, names)).toBe("avant qu'Iris envoie Roucool au PC");
    expect(restoreReasonText("deposit", { characterName: "Iris", formId: "U16", nickname: "Bubu" }, names)).toBe("avant qu'Iris envoie Bubu au PC");
    // What is not readable is said without it, rather than breaking the list.
    expect(restoreReasonText("evolution", null)).toBe("avant l'évolution d'un Pokémon en ? (un personnage)");
    expect(restoreReasonText("character_added", "Iris")).toBe("avant l'arrivée d'un personnage dans la table");
    expect(restoreReasonText("autre", {})).toBe("");
  });

  it("says the fights of the table, who fights whom and how it ended, and the point made before each (migration 0018)", () => {
    const names = (formId: string) => ({ U16: "Roucool", U19: "Rattata" } as Record<string, string>)[formId];
    const wild = { action: "start", kind: "rencontre", names: ["Iris", "Noé"], opponent: "", formId: "U16" };
    expect(eventText(event(20, "battle", wild), false, names)).toBe("⚔️ Combat : Iris et Noé contre Roucool");
    // Several encounters in one fight (migration 0030).
    expect(eventText(event(20, "battle", { ...wild, formIds: ["U16", "U19"] }), false, names)).toBe("⚔️ Combat : Iris et Noé contre Roucool et Rattata");
    expect(restoreReasonText("battle", { kind: "rencontre", opponent: null, formId: "U16", formIds: ["U16", "U19"] }, names)).toBe("avant le combat contre Roucool et Rattata");
    expect(eventText(event(20, "battle", { ...wild, action: "end", outcome: "capture" }), false, names)).toBe("⚔️ Fin du combat (capture) : Iris et Noé contre Roucool");
    expect(eventText(event(20, "battle", { ...wild, names: ["Iris"], formId: null }), false)).toBe("⚔️ Combat : Iris contre un Pokémon sauvage");
    expect(eventText(event(20, "battle", { action: "end", kind: "duel", names: ["Iris"], opponent: "Marion", outcome: "défaite" }), false)).toBe("⚔️ Fin du duel (défaite) : Iris contre Marion");
    // Nobody flees from a champion nor from a trainer: they give up.
    expect(eventText(event(20, "battle", { action: "end", kind: "duel", names: ["Iris"], opponent: "Marion", outcome: "fuite" }), false)).toBe("⚔️ Fin du duel (abandon) : Iris contre Marion");
    expect(eventText(event(20, "battle", { ...wild, action: "end", outcome: "fuite" }), false, names)).toBe("⚔️ Fin du combat (fuite) : Iris et Noé contre Roucool");
    expect(restoreReasonText("battle", { kind: "rencontre", opponent: null, formId: "U16" }, names)).toBe("avant le combat contre Roucool");
    expect(restoreReasonText("battle", { kind: "dresseur", opponent: "Pêcheur", formId: null })).toBe("avant le combat contre Pêcheur");
    expect(restoreReasonText("battle", { kind: "duel", opponent: "Marion", formId: null })).toBe("avant le duel contre Marion");
  });

  it("notes a return in the journal of the table: to which point, made before what", () => {
    expect(eventText(event(7, "restore", { pointAt: moment, reason: "character_removed", point: { characterName: "Iris" } }), false))
      .toBe("⏪ La table revient à son point de restauration du 26/12/2026 à 14:03 (avant le retrait d'Iris de la table)");
    expect(eventText(event(8, "restore", { pointAt: moment, reason: "restore", point: { pointAt: moment } }), true))
      .toBe("⏪ La table revient à son point de restauration du 26/12/2026 à 14:03 (avant le retour au point du 26/12/2026 à 14:03)");
    expect(eventText(event(9, "restore", {}), false)).toBe("⏪ La table revient à son point de restauration du ?");
  });
});

describe("The journal of the tables, live", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    clearLogs();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function Feed({ adapter }: { adapter: GameAdapter }) {
    const { toasts, dismiss } = useTableEvents(adapter, "iris", [TABLE], () => false, true);
    return <TableEventToasts toasts={toasts} onDismiss={dismiss} />;
  }

  it("announces what the others do after the first reading, notes it in the journal of the site, and lets it go", async () => {
    const answers: TableEvent[][] = [
      [event(3, "dice", { sides: 6, value: 2, label: "", characterName: "Vieux" })],
      [event(4, "dice", { sides: 20, value: 14, label: "", characterName: "Ondine" }), event(5, "dice", { sides: 6, value: 1, label: "", characterName: "Iris" }, "iris")],
      [],
    ];
    const listTableEvents = vi.fn(async () => answers.shift() ?? []);
    render(<Feed adapter={{ listTableEvents } as unknown as GameAdapter} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    // The first reading only notes where the journal is.
    expect(listTableEvents).toHaveBeenLastCalledWith(0, null);
    expect(screen.queryByText(/Vieux/)).not.toBeInTheDocument();

    await act(async () => { await vi.advanceTimersByTimeAsync(JOURNAL_POLL_MS); });
    expect(listTableEvents).toHaveBeenLastCalledWith(3, null);
    const toasts = screen.getByRole("status", { name: "Annonces des tables" });
    expect(toasts).toHaveTextContent("Table de Chen🎲 Ondine : d20 → 14");
    // What the user did is theirs: not announced to them.
    expect(toasts).not.toHaveTextContent("Iris");
    expect(getLogs().map((entry) => entry.message)).toContain("Table de Chen — 🎲 Ondine : d20 → 14");

    await act(async () => { await vi.advanceTimersByTimeAsync(JOURNAL_POLL_MS); });
    expect(listTableEvents).toHaveBeenLastCalledWith(5, null);
    await act(async () => { await vi.advanceTimersByTimeAsync(TOAST_MS); });
    expect(toasts).toBeEmptyDOMElement();
  });

  it("tells apart the events that change the table itself: its hour, its zone, its fights, its camps (migration 0026)", async () => {
    const answers: TableEvent[][] = [
      [event(1, "clock", { from: 0, to: 60 })],
      [event(2, "dice", { sides: 20, value: 14, label: "", characterName: "Ondine" })],
      [event(3, "clock", { from: 60, to: 120 }, "iris")],
      [event(4, "camp", { action: "accept" }), event(5, "battle", { action: "end" })],
    ];
    function Versions({ adapter }: { adapter: GameAdapter }) {
      const { version, tablesVersion } = useTableEvents(adapter, "iris", [TABLE], () => false, true);
      return <output>{`${version} ${tablesVersion}`}</output>;
    }
    const adapter = { listTableEvents: vi.fn(async () => answers.shift() ?? []) } as unknown as GameAdapter;
    render(<Versions adapter={adapter} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    const seen = [screen.getByRole("status").textContent];
    for (let turn = 0; turn < 3; turn += 1) {
      await act(async () => { await vi.advanceTimersByTimeAsync(JOURNAL_POLL_MS); });
      seen.push(screen.getByRole("status").textContent);
    }
    // The first reading changes nothing; a die rolled does not read the tables again; what the user did does, as the rest.
    expect(seen).toEqual(["0 0", "1 0", "2 1", "3 2"]);
  });

  it("announces a text of the scenario, cut when it is long, and keeps it out of the journal of the site (migration 0028)", async () => {
    const long = `Il était une fois\n${"🌲".repeat(400)}`;
    expect(eventText(event(1, "scene", { spoken: long }), false)).toBe(`📜 ${long}`);
    const answers: TableEvent[][] = [[], [event(1, "scene", { spoken: "Bonjour !\nBienvenue." }), event(2, "scene", { spoken: long })]];
    render(<Feed adapter={{ listTableEvents: vi.fn(async () => answers.shift() ?? []) } as unknown as GameAdapter} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    await act(async () => { await vi.advanceTimersByTimeAsync(JOURNAL_POLL_MS); });
    const shown = [...document.querySelectorAll(".event-toast.scene > span:nth-child(2)")].map((one) => one.textContent!);
    expect(shown[0]).toBe("📜 Bonjour !\nBienvenue.");
    expect(shown[1]).toMatch(/^📜 Il était une fois\n🌲+… \(la suite est dans le journal de la table\)$/u);
    expect(Array.from(shown[1]).length).toBeLessThan(300);
    const logged = getLogs().map((entry) => entry.message).join("\n");
    expect(logged).toContain("📜 Texte de scène");
    expect(logged).not.toMatch(/Bienvenue|Il était/);
  });

  it("does not announce the HP of a table whose fight is on the screen", async () => {
    const answers: TableEvent[][] = [
      [],
      [event(1, "hp", { characterName: "Ondine", label: "Stari" }), event(2, "heal", { characterName: "Ondine" })],
      [event(3, "hp", { characterName: "Ondine", label: "Stari" })],
    ];
    render(<Feed adapter={{ listTableEvents: vi.fn(async () => answers.shift() ?? []) } as unknown as GameAdapter} />);
    const hide = showBattleOf("t1");
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    await act(async () => { await vi.advanceTimersByTimeAsync(JOURNAL_POLL_MS); });
    const toasts = screen.getByRole("status", { name: "Annonces des tables" });
    expect(toasts).toHaveTextContent("💖 L'équipe d'Ondine est soignée");
    expect(toasts).not.toHaveTextContent("Stari");
    hide();
    await act(async () => { await vi.advanceTimersByTimeAsync(JOURNAL_POLL_MS); });
    expect(toasts).toHaveTextContent("❤️ Les PV de Stari (Ondine) ont changé");
  });

  it("announces a shiny rolled on a sheet on a rainbow, and no other roll", async () => {
    const answers: TableEvent[][] = [
      [],
      [
        event(1, "dice", { sides: 1000, value: 777, label: "chromaticité", characterName: "Ondine" }),
        event(2, "dice", { sides: 1000, value: 776, label: "chromaticité", characterName: "Pierre" }),
        // A plain die of a thousand faces is not the 🌟.
        event(3, "dice", { sides: 1000, value: 777, label: "", characterName: "Flora" }),
      ],
    ];
    render(<Feed adapter={{ listTableEvents: vi.fn(async () => answers.shift() ?? []) } as unknown as GameAdapter} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    await act(async () => { await vi.advanceTimersByTimeAsync(JOURNAL_POLL_MS); });
    const toast = (name: string) => screen.getByText(new RegExp(name)).closest(".event-toast");
    expect(toast("Ondine")).toHaveClass("rainbow");
    expect(toast("Pierre")).not.toHaveClass("rainbow");
    expect(toast("Flora")).not.toHaveClass("rainbow");
    expect(isShinyRoll(event(4, "evolution", { sides: 1000, value: 777, label: "chromaticité" }))).toBe(false);
  });

  it("stops quietly when the base has no journal yet", async () => {
    const listTableEvents = vi.fn(async () => { throw new RpcError("Fonction inconnue", "PGRST202"); });
    render(<Feed adapter={{ listTableEvents } as unknown as GameAdapter} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(JOURNAL_POLL_MS * 3); });
    expect(listTableEvents).toHaveBeenCalledTimes(1);
  });
});
