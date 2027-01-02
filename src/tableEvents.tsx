import { useEffect, useRef, useState } from "react";
import { CloseIcon } from "./components/Icons";
import { PLACE_LABELS } from "./data/encounterRules";
import type { GameAdapter } from "./data/gameAdapter";
import { isMissingFunction } from "./data/rpc";
import { loadSpeciesNames, type NameOf } from "./data/speciesNames";
import { shopName, zoneLabel, zoneName } from "./data/zoneNames";
import { diceOutcome } from "./domain/character";
import { effectsText, spiceEffects } from "./domain/rules/camping";
import { clockLabel, durationLabel, isNight } from "./domain/rules/clock";
import { basketText, signedPtdr, type BasketLine } from "./domain/rules/shop";
import { listed, ofName, ofNames, thatName } from "./domain/words";
import { isBattleShown } from "./liveBattles";
import { log } from "./logger";
import type { MapWeather, Table, TableEvent } from "./types";

/**
 * The journal of the tables, live (questionnaires 63 and 67, migration 0010): the site reads it again every few
 * seconds, announces to the user what the others did at their tables (the dice of the sheets, the rises of level,
 * the evolutions, the heals) and notes it in the journal of the site. The base has no live channel the site could
 * use with its own sessions: reading again is the simplest safe way.
 */

/** How often the journal is read again, in milliseconds. */
export const JOURNAL_POLL_MS = 4000;
/** How long an announcement stays, in milliseconds. */
export const TOAST_MS = 8000;

/** What the journal says when a game master changes the weather of the table (migration 0028). */
const WEATHER_TEXTS: Partial<Record<MapWeather, string>> = {
  Zénith: "☀️ Le soleil est au zénith",
  Pluie: "🌧️ Il se met à pleuvoir",
  Grêle: "🌨️ La grêle se met à tomber",
  "Tempête de sable": "🌪️ Une tempête de sable se lève",
};

const text = (value: unknown) => (typeof value === "string" ? value : "");
/** The HP before or after a change: none stored means the Pokémon was, or is, at its full HP. */
const hpValue = (value: unknown) => (typeof value === "number" ? String(value) : "pleins");
/** The name of a Pokémon the journal notes by its form (migration 0011); « un Pokémon » when the names are not there. */
const species = (formId: unknown, nameOf?: NameOf) => (typeof formId === "string" && nameOf?.(formId)) || "un Pokémon";
const upper = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);
/** Objects of a bag: « Potion », « Poké Ball ×5 ». */
const amount = (item: unknown, quantity: unknown) => `${text(item) || "un objet"}${typeof quantity === "number" && quantity > 1 ? ` ×${quantity}` : ""}`;
/** « Iris », « Iris et Noé », « Iris, Noé et Zoé »; « certains personnages » when there is none. */
const namesIn = (names: unknown) => (Array.isArray(names) ? names.map(text).filter(Boolean) : []);
const list = (names: unknown) => listed(namesIn(names)) || "certains personnages";
/** What a basket of a shop held (migration 0021), its first lines in the journals. */
export const goodsOf = (lines: unknown, most = 4) => basketText(
  (Array.isArray(lines) ? lines as Array<Partial<BasketLine> | null> : []).map((line) => ({
    item: text(line?.item) || "un objet", quantity: Number(line?.quantity) || 1, crafted: line?.crafted === true, level: Number(line?.level) || undefined,
  })), most,
) || "un objet";
/** « (Marché, Coin Plante-au-feu) », after what was bought or sold there. */
export const shopOf = (payload: Record<string, unknown>) => {
  const where = [shopName(text(payload.shop)), zoneName(text(payload.zone))].filter(Boolean).join(", ");
  return where && ` (${where})`;
};
/** Where a Pokémon caught went (migration 0011). */
const DESTINATIONS: Record<string, string> = { team: "équipe", pc: "PC", "closed-ball": "Ball fermée (équipe complète)" };

/** The events that name a Pokémon by its form: the names are loaded before they are said. */
export function namesPokemon(event: TableEvent): boolean {
  return typeof event.payload.formId === "string" || typeof event.payload.attracted === "string";
}

/** The moment of a restore point, as the lists show it: « 26/12/2026 à 14:03 ». */
export function restorePointDate(value: unknown): string {
  const date = typeof value === "string" ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return "?";
  return `${date.toLocaleDateString("fr-FR")} à ${date.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;
}

/** What made a restore point, in a few words: « avant l'évolution de Salamèche (Sacha) ». */
export function restoreReasonText(reason: unknown, payload: unknown, nameOf?: NameOf): string {
  const details = (payload && typeof payload === "object" ? payload : {}) as Record<string, unknown>;
  const who = text(details.characterName) || "un personnage";
  switch (reason) {
    case "evolution":
      return `avant l'évolution ${ofName(text(details.from) || "un Pokémon")} en ${text(details.to) || "?"} (${who})`;
    case "character_added":
      return `avant l'arrivée ${ofName(who)} dans la table`;
    case "character_removed":
      return `avant le retrait ${ofName(who)} de la table`;
    case "character_deleted":
      return `avant la suppression ${ofName(who)}`;
    case "restore":
      return `avant le retour au point du ${restorePointDate(details.pointAt)}`;
    // Migration 0011: a point follows each Ball thrown, and comes before a Pokémon released or sent to the PC, or an
    // object given.
    case "capture":
      return details.outcome === "captured"
        ? `après la capture ${ofName(species(details.formId, nameOf))} par ${who}`
        : `après le lancer raté ${ofName(who)} sur ${species(details.formId, nameOf)}`;
    case "release":
      return `avant ${thatName(who)} relâche ${text(details.pokemon) || "un Pokémon"}`;
    case "gift":
      return `avant le don ${ofName(amount(details.item, details.quantity))} ${ofName(who)} à ${text(details.toName) || "un personnage"}`;
    case "deposit":
      return `avant ${thatName(who)} envoie ${text(details.nickname) || species(details.formId, nameOf)} au PC`;
    // Migration 0018: before each fight.
    case "battle":
      return `avant le ${details.kind === "duel" ? "duel" : "combat"} contre ${text(details.opponent) || opponents(details, nameOf)}`;
    // Migration 0021: before a basket is bought or sold, and before the table goes to another zone.
    case "purchase":
      return `avant l'achat ${ofName(who)} : ${goodsOf(details.lines)}${shopOf(details)}`;
    case "sale":
      return `avant la vente ${ofName(who)} : ${goodsOf(details.lines)}${shopOf(details)}`;
    case "zone":
      return `avant le départ de la table : ${zoneName(text(details.from)) || "?"} → ${zoneName(text(details.to)) || "?"}`;
    default:
      return "";
  }
}

const restoreReason = (reason: unknown, payload: unknown, nameOf?: NameOf) => {
  const words = restoreReasonText(reason, payload, nameOf);
  return words ? ` (${words})` : "";
};

/** The Pokémon a fight faces: several of them (migration 0030), or one. */
const opponents = (payload: Record<string, unknown>, nameOf?: NameOf) => (Array.isArray(payload.formIds) ? list(payload.formIds.map((id) => species(id, nameOf)))
  : typeof payload.formId === "string" ? species(payload.formId, nameOf) : "un Pokémon sauvage");

/** What the journal says of an object of a bag (migration 0011). */
function itemText(payload: Record<string, unknown>, who: string, from: string, nameOf?: NameOf): string {
  const pokemon = text(payload.pokemon) || "un Pokémon";
  switch (payload.action) {
    case "add":
      return `🎒 Ajout au sac ${ofName(who)} : ${amount(payload.item, payload.quantity)}${from}`;
    case "remove":
      return `🎒 Retrait du sac ${ofName(who)} : ${amount(payload.item, payload.quantity)}${from}`;
    // Migration 0021: a wild Pokémon beaten or caught.
    case "drop":
      return `🎁 ${upper(species(payload.formId, nameOf))} laisse ${text(payload.item) || "un objet"} à ${who}${from}`;
    // Migration 0030: the one of the day, in the zone.
    case "ground":
      return `🎒 ${who} ramasse ${amount(payload.item, payload.quantity)} au sol${from}`;
    case "give":
      return `🎁 ${who} donne ${amount(payload.item, payload.quantity)} à ${text(payload.toName) || "un personnage"}${from}`;
    case "hold":
      return `🎒 ${upper(pokemon)} (${who}) tient ${text(payload.item) || "un objet"}${from}`;
    case "take":
      return `🎒 ${who} reprend ${text(payload.item) || "un objet"} à ${pokemon}${from}`;
    case "use": {
      // Migration 0013: what the object did, when the base did it.
      const did = [
        typeof payload.healed === "number" && payload.healed > 0 ? `+${payload.healed} PV` : "",
        typeof payload.revived === "number" ? (payload.revived > 1 ? `${payload.revived} Pokémon ranimés` : "ranimé") : "",
        typeof payload.cured === "string" ? `${payload.cured.toLowerCase()} soignée` : "",
        typeof payload.level === "number" ? `niveau ${payload.level}` : "",
        typeof payload.learned === "string" ? `apprend ${payload.learned}${typeof payload.forgot === "string" ? ` à la place ${ofName(payload.forgot)}` : ""}` : "",
        typeof payload.raised === "string" ? `${RAISED[payload.raised] ?? payload.raised} +2` : "",
        typeof payload.evolved === "string" ? `évolue en ${payload.evolved}` : "",
        typeof payload.teraType === "string" ? `type Téra ${payload.teraType}` : "",
        typeof payload.form === "string" ? `prend la forme ${payload.form}` : "",
        typeof payload.mainType === "string" ? `devient de type ${payload.mainType}` : "",
        // Migration 0030: a Miel, a Repousse.
        typeof payload.attracted === "string" ? `attire ${species(payload.attracted, nameOf)}` : "",
        payload.repels === true ? "pas de rencontre obligatoire avant de changer de zone" : "",
      ].filter(Boolean).join(", ");
      return `🎒 ${who} utilise ${text(payload.item) || "un objet"}${payload.pokemon ? ` sur ${text(payload.pokemon)}` : ""}${did ? ` (${did})` : ""}${from}`;
    }
    case "craft": {
      // Migration 0013: made with the Atelier Pokéball.
      const used = Array.isArray(payload.ingredients)
        ? payload.ingredients.map((one) => amount((one as Record<string, unknown>)?.item, (one as Record<string, unknown>)?.quantity)).join(" + ")
        : "";
      return `🛠️ ${who} fabrique ${amount(payload.item, payload.quantity)}${used ? ` avec ${used}` : ""}${from}`;
    }
    default:
      return `🎒 Le sac ${ofName(who)} change${from}`;
  }
}

/** The statistics a vitamin raises (migration 0013). */
const RAISED: Record<string, string> = {
  hp: "PV", attack: "Attaque", defense: "Défense", specialAttack: "Attaque spéciale", specialDefense: "Défense spéciale", speed: "Vitesse",
};

/** What the journal says of the Capstick, a Pokémon and who uses it (migration 0030). */
const CAPSTICK_TEXTS: Record<string, (pokemon: string, who: string) => string> = {
  try: (pokemon, who) => `${who} essaie de capsticker ${pokemon}`,
  stop: (pokemon, who) => `${who} renonce à capsticker ${pokemon}`,
  caught: (pokemon, who) => `${who} prend le contrôle ${ofName(pokemon)}`,
  attack: (pokemon, who) => `Capstick raté : ${pokemon} attaque ${who}`,
  flee: (pokemon) => `Capstick raté : ${pokemon} s'enfuit`,
  stay: (pokemon) => `Capstick raté : ${pokemon} reste là`,
  free: (pokemon) => `${upper(pokemon)} est libéré`,
};

/** What the journal says of an encounter (migration 0011, slice 1). */
function encounterText(payload: Record<string, unknown>, who: string, nameOf?: NameOf): string {
  const name = species(payload.formId, nameOf);
  switch (payload.action) {
    case "start": {
      const place = PLACE_LABELS[text(payload.place) as keyof typeof PLACE_LABELS];
      const met = text(payload.characterName);
      return `🌿 Rencontre${met ? ` ${ofName(met)}` : ""} : ${name} sauvage${payload.shiny === true ? " chromatique ✨" : ""}, niv. ${String(payload.level ?? "?")}${place ? ` (${place})` : ""}`;
    }
    case "reroll_request":
      return `🔁 ${who} demande une autre rencontre ${thatName(name)}`;
    case "reroll_refused":
      return `🔁 Relance refusée : la rencontre avec ${name} continue (demandée par ${who})`;
    case "reroll":
      return `🔁 Rencontre relancée : ${name} s'en va`;
    case "flee":
      return `💨 ${upper(name)} s'enfuit`;
    // Migration 0030: it stays in sight, until the table leaves the zone.
    case "end":
      return `🏁 Fin de la rencontre avec ${name}${payload.stays === true ? ", qui reste là" : ""}`;
    case "escape": {
      const back = payload.back === true;
      return `🏃 ${who} fuit ${name}${payload.stays === true ? `, qui reste là${back ? "," : ""}` : ""}${back ? " et revient sur ses pas" : ""}`;
    }
    case "throw_request":
      return `🎯 ${who} prépare une ${text(payload.ball) || "Ball"} pour ${name}`;
    case "throws_left": {
      const names = list(payload.names);
      const plural = namesIn(payload.names).length > 1;
      const balls = plural ? `les Balls ${ofNames(namesIn(payload.names))} ne sont pas parties` : `la Ball ${ofName(names)} n'est pas partie`;
      return `🎯 ${payload.captured === true ? `${upper(name)} est capturé : ${balls}` : upper(balls)} : ${names} ${plural ? "choisissent" : "choisit"} à nouveau quoi faire`;
    }
    case "scan":
      return `📱 ${who} scanne ${name}`;
    case "scent":
      return `🌸 Le Doux Parfum ${ofName(text(payload.pokemon) || "un Pokémon")} (${who}) attire ${name}`;
    case "ground":
      return `❗ ${who} veut ramasser ${text(payload.item) || "un objet"} : c'était ${name} !`;
    case "nanab":
      return `🍌 ${who} donne une Baie Nanab à ${name}`;
    case "capstick":
      return `🌀 ${CAPSTICK_TEXTS[text(payload.outcome)]?.(name, who) ?? `Capstick ${ofName(who)} sur ${name}`}`;
    case "barter":
      return `🔁 ${who} échange une Baie Nanab contre ${text(payload.item) || "un objet"} avec ${name}`;
    default:
      return `🌿 Rencontre avec ${name}`;
  }
}

/** What the journal says of a Ball thrown: never the roll (migration 0011, slice 1). */
function captureText(payload: Record<string, unknown>, who: string, from: string, nameOf?: NameOf): string {
  const name = species(payload.formId, nameOf);
  const ball = text(payload.ball) || "Ball";
  const shakes = typeof payload.shakes === "number" ? payload.shakes : 1;
  if (payload.outcome === "captured") {
    const where = DESTINATIONS[text(payload.destination)];
    return `🎉 ${who} capture ${name}${payload.shiny === true ? " chromatique ✨" : ""} (niv. ${String(payload.level ?? "?")}) avec une ${ball}${where ? ` → ${where}` : ""}${from}`;
  }
  return `💢 ${upper(name)} sort de la ${ball} ${ofName(who)} après ${shakes} secousse${shakes > 1 ? "s" : ""}${from}`;
}

/**
 * What the journal says of the camping (migration 0015, slice 9). The spice has one effect for each Épice bonus put in
 * the pot (demand of 28/12/2026): none, and the meal gives back HP only.
 */
function campText(payload: Record<string, unknown>, who: string): string {
  const food = text(payload.food) || "un aliment";
  const effects = effectsText(spiceEffects({
    effect: text(payload.effect), effects: Array.isArray(payload.effects) ? payload.effects.filter((one): one is string => typeof one === "string") : null,
  }));
  switch (payload.action) {
    case "propose":
      return `⛺ ${who} propose un repas de camping : ${food}, ${effects ? `épice ${effects}` : "sans épice"}, score ${String(payload.score ?? "?")} / 100`;
    case "accept": {
      const healed = typeof payload.healed === "number" ? payload.healed : 0;
      return `⛺ Repas ${ofName(who)} validé : ${food}, ${effects ? `épice ${effects} +${String(payload.bonus ?? "?")} %` : "sans épice"}${
        healed ? `, ${healed} Pokémon soigné${healed > 1 ? "s" : ""}` : payload.again === true ? ", sans PV : un repas en a déjà rendu aujourd'hui" : ""}`;
    }
    case "refuse":
      return `⛺ Repas ${ofName(who)} refusé (${food})`;
    // A game master moved nothing but put the end of the rest (migration 0026).
    case "end":
      return `⛺ Fin du camping ${ofName(who)}`;
    default:
      return `⛺ Camping ${ofName(who)}`;
  }
}

/** What the journal says of the clock of the table (migration 0026): how long went by, and the hour it is; then whether night falls.
 * Or the hour its game day changes at from now on. */
function clockText(payload: Record<string, unknown>): string {
  const [from, to] = [Number(payload.from), Number(payload.to)];
  const dayStart = typeof payload.dayStart === "number" ? payload.dayStart : 0;
  if (payload.to === undefined && payload.dayStart !== undefined) return `🕒 Le jour de jeu change désormais à ${dayStart === 0 ? "minuit" : `${dayStart} h, au début de la journée`}`;
  if (!Number.isFinite(from) || !Number.isFinite(to)) return "🕒 L'heure de la table a changé";
  if (to < from) return `🕒 L'heure de la table recule : ${clockLabel(to, dayStart)}`;
  const change = isNight(from) === isNight(to) ? "" : isNight(to) ? " — la nuit tombe 🌙" : " — le jour se lève ☀️";
  return `🕒 ${durationLabel(to - from)} plus tard : ${clockLabel(to, dayStart)}${change}`;
}

/** What the journal says of a fight (migration 0018): who fights whom, then how it ended. */
function battleText(payload: Record<string, unknown>, nameOf?: NameOf): string {
  const sides = `${list(payload.names)} contre ${text(payload.opponent) || opponents(payload, nameOf)}`;
  const kind = payload.kind === "duel" ? "duel" : "combat";
  if (payload.action !== "end") return `⚔️ ${upper(kind)} : ${sides}`;
  // Nobody flees from a trainer: the players gave up.
  const outcome = text(payload.outcome) === "fuite" && payload.kind !== "rencontre" ? "abandon" : text(payload.outcome);
  return `⚔️ Fin du ${kind}${outcome ? ` (${outcome})` : ""} : ${sides}`;
}

/** What the journal says of a shop (migration 0021): what was bought or sold there, or taken back. */
function shopText(payload: Record<string, unknown>, who: string, from: string): string {
  const total = typeof payload.total === "number" ? payload.total : 0;
  const gain = payload.action === "sale" || payload.action === "purchase_cancelled";
  const end = `${goodsOf(payload.lines)} → ${signedPtdr(gain ? total : -total)}${shopOf(payload)}${from}`;
  switch (payload.action) {
    case "sale":
      return `💰 ${who} vend ${end}`;
    case "purchase_cancelled":
      return `↩️ Achat ${ofName(who)} annulé : ${end}`;
    case "sale_cancelled":
      return `↩️ Vente ${ofName(who)} annulée : ${end}`;
    default:
      return `🛒 ${who} achète ${end}`;
  }
}

/** What the journal says of an exchange between a team and its PC (migration 0024). */
function pcText(payload: Record<string, unknown>, who: string, from: string, nameOf?: NameOf): string {
  const name = text(payload.nickname) || species(payload.formId, nameOf);
  const back = text(payload.item) ? ` (${text(payload.item)} revient dans le sac)` : "";
  switch (payload.action) {
    case "take":
      return `💻 ${who} prend ${name} dans son équipe${from}`;
    case "swap":
      return `🔁 ${who} prend ${name} dans son équipe à la place ${ofName(text(payload.outNickname) || species(payload.outFormId, nameOf))}, envoyé au PC${back}${from}`;
    default:
      return `💻 ${who} envoie ${name} au PC${back}${from}`;
  }
}

/**
 * What an event says, in a sentence; `master`: the reader leads its table (the HP in numbers are theirs only);
 * `nameOf`: the names of the Pokémon, for the events that note them by their form.
 */
export function eventText(event: TableEvent, master: boolean, nameOf?: NameOf): string {
  const payload = event.payload;
  const who = text(payload.characterName) || "Un personnage";
  const from = text(payload.fromTable) ? ` (depuis « ${text(payload.fromTable)} »)` : "";
  switch (event.type) {
    case "dice": {
      const label = text(payload.label) ? ` (${text(payload.label)})` : "";
      return `🎲 ${who} : d${String(payload.sides)}${label} → ${String(payload.value)}${event.secret ? " — en secret" : ""}`;
    }
    case "level_up": {
      const pokemon = Array.isArray(payload.pokemon) ? payload.pokemon as Array<{ label?: unknown; level?: unknown }> : [];
      const levels = pokemon.map((item) => `${text(item.label)} niv. ${String(item.level)}`).join(", ");
      // A game master brings it down by one, or takes back a rise (migration 0010).
      if (payload.delta === -1) {
        return `⬇️ L'équipe ${ofName(who)} redescend d'un niveau${payload.undoes ? " (montée annulée)" : ""} : ${levels}${from}`;
      }
      // One Pokémon alone, raised by its player or a game master (migration 0015).
      if (payload.single === true) return `⬆️ ${who} fait monter d'un niveau ${levels}${from}${payload.undone ? " — annulée" : ""}`;
      return `⬆️ L'équipe ${ofName(who)} monte d'un niveau : ${levels}${from}${payload.undone ? " — annulée" : ""}`;
    }
    case "level":
      return `📏 ${text(payload.label) || "Un Pokémon"} (${who}) passe du niveau ${String(payload.from)} au niveau ${String(payload.to)}${from}`;
    case "evolution":
      return `✨ ${text(payload.from) || "Un Pokémon"} (${who}) évolue en ${text(payload.to) || "?"}${from}`;
    case "heal":
      // A whole game day in the PC (migration 0026).
      if (payload.place === "pc") {
        return Number(payload.count) > 1 ? `💖 Après un jour au PC, ${String(payload.count)} Pokémon ${ofName(who)} n'ont plus leur statut${from}`
          : `💖 Après un jour au PC, un Pokémon ${ofName(who)} n'a plus son statut${from}`;
      }
      // By its player or a game master there (migration 0024), else by a game master.
      return `💖 L'équipe ${ofName(who)} est soignée${payload.place === "center" ? " au Centre Pokémon" : ""}${from}`;
    case "heal_table": {
      const count = typeof payload.count === "number" ? payload.count : 0;
      return `💖 Toute la table est soignée (${count} personnage${count > 1 ? "s" : ""})`;
    }
    case "restore":
      return `⏪ La table revient à son point de restauration du ${restorePointDate(payload.pointAt)}${restoreReason(payload.reason, payload.point, nameOf)}`;
    case "hp":
      return master && ("from" in payload || "to" in payload)
        ? `❤️ ${text(payload.label)} (${who}) : PV ${hpValue(payload.from)} → ${hpValue(payload.to)}${from}`
        : `❤️ Les PV ${ofName(text(payload.label))} (${who}) ont changé${from}`;
    case "item":
      return itemText(payload, who, from, nameOf);
    case "release":
      return `🕊️ ${who} relâche ${text(payload.pokemon) || "un Pokémon"}${from}`;
    case "pokedex":
      return `📕 Pokédex ${ofName(who)} : ${String(payload.count ?? "?")} Pokémon ${payload.kind === "owned" ? "possédés" : "vus"} → +${String(payload.ptdr ?? 0)} PtdR${from}`;
    case "encounter":
      return encounterText(payload, who, nameOf);
    case "capture":
      return captureText(payload, who, from, nameOf);
    case "camp":
      return campText(payload, who);
    case "battle":
      return battleText(payload, nameOf);
    case "shop":
      return shopText(payload, who, from);
    case "zone":
      // The same kind tells the weather (migration 0028): both are where the table is.
      return payload.weather === undefined ? `📍 La table est maintenant ici : ${zoneLabel(text(payload.zone)) || "?"}`
        : WEATHER_TEXTS[text(payload.weather) as MapWeather] ?? "🌤️ Le temps se calme";
    case "pc":
      return pcText(payload, who, from, nameOf);
    case "clock":
      return clockText(payload);
    // A text of the scenario, as it was typed (migration 0028).
    case "scene":
      return `📜 ${text(payload.spoken)}`;
    default:
      return "Événement inconnu";
  }
}

/** The most characters of a text of the scenario that its announcement shows: the rest is read in the journal of the table. */
const SCENE_TOAST_MAX = 240;

/** What an announcement says of an event: as the journal, but for a long text of the scenario. */
export function toastText(event: TableEvent, master: boolean, nameOf?: NameOf): string {
  const said = eventText(event, master, nameOf);
  const letters = Array.from(said);
  return event.type === "scene" && letters.length > SCENE_TOAST_MAX ? `${letters.slice(0, SCENE_TOAST_MAX).join("").trimEnd()}… (la suite est dans le journal de la table)` : said;
}

/** A roll of the 🌟 of a sheet that came out shiny (777): it is announced on a rainbow (decision of 26/12/2026). */
export function isShinyRoll(event: TableEvent): boolean {
  return event.type === "dice" && diceOutcome(event.payload.sides, event.payload.value, event.payload.label) === "shiny";
}

export interface EventToast {
  key: number;
  tableName: string;
  text: string;
  /** A shiny rolled on a sheet: on a rainbow. */
  rainbow?: boolean;
  /** A text of the scenario: its lines stay. */
  scene?: boolean;
}

/** The events after which the table itself, or what its game masters are proposed, is no longer the same. */
const TABLE_CHANGES: ReadonlySet<TableEvent["type"]> = new Set(["clock", "zone", "restore", "battle", "camp", "encounter"]);

/**
 * Reads the journal of the tables of the user again and again while the page is shown. The first reading only notes
 * where the journal is; what comes after from others is announced and noted in the journal of the site. `version`
 * grows with each new event, for the pages that show what changed; `tablesVersion`, with those that change the table
 * itself. Stops quietly when the base has no journal yet.
 */
export function useTableEvents(adapter: GameAdapter, userId: string, tables: Table[], masterOf: (tableId: string) => boolean, enabled: boolean) {
  const [toasts, setToasts] = useState<EventToast[]>([]);
  const [version, setVersion] = useState(0);
  const [tablesVersion, setTablesVersion] = useState(0);
  const [missing, setMissing] = useState(false);
  const context = useRef({ tables, masterOf });
  context.current = { tables, masterOf };

  useEffect(() => {
    if (!enabled) return;
    let after: number | null = null;
    let stopped = false;
    let timer: number | undefined;
    const schedule = () => { if (!stopped) timer = window.setTimeout(() => { void tick(); }, JOURNAL_POLL_MS); };
    async function tick() {
      if (document.visibilityState === "hidden" && after !== null) { schedule(); return; }
      try {
        const events = await adapter.listTableEvents(after ?? 0, null);
        if (stopped) return;
        // The wild Pokémon are noted by their form: their names come first (loaded once).
        const nameOf = after !== null && events.some(namesPokemon) ? await loadSpeciesNames() : undefined;
        if (stopped) return;
        const last = events.reduce((most, event) => Math.max(most, event.id ?? 0), after ?? 0);
        if (after !== null && events.length > 0) {
          const { tables: known, masterOf: leads } = context.current;
          const fromOthers = events.filter((event) => event.authorId !== userId && event.id !== null);
          const shown = fromOthers.map((event) => ({
            key: event.id as number,
            tableName: known.find((table) => table.id === event.tableId)?.name ?? "Table",
            text: toastText(event, event.tableId !== null && leads(event.tableId), nameOf),
            rainbow: isShinyRoll(event),
            scene: event.type === "scene",
          }));
          // The texts of the scenario stay out of the journal of the site, which a proposal may carry away.
          shown.forEach((toast) => log("info", `${toast.tableName} — ${toast.scene ? "📜 Texte de scène" : toast.text}`));
          // The HP of a fight that is on the screen are already seen there.
          const told = shown.filter((_, index) => fromOthers[index].type !== "hp" || !isBattleShown(fromOthers[index].tableId));
          if (told.length) setToasts((current) => [...current, ...told].slice(-5));
          setVersion((count) => count + 1);
          if (events.some((event) => TABLE_CHANGES.has(event.type))) setTablesVersion((count) => count + 1);
        }
        after = last;
      } catch (caught) {
        if (isMissingFunction(caught)) { setMissing(true); return; }
      }
      schedule();
    }
    void tick();
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [adapter, userId, enabled]);

  // Each announcement goes after a few seconds.
  useEffect(() => {
    if (!toasts.length) return;
    const timer = window.setTimeout(() => setToasts((current) => current.slice(1)), TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [toasts]);

  return { toasts, version, tablesVersion, missing, dismiss: (key: number) => setToasts((current) => current.filter((toast) => toast.key !== key)) };
}

/** The announcements, in a corner, read out by screen readers without taking the focus. */
export function TableEventToasts({ toasts, onDismiss }: { toasts: EventToast[]; onDismiss: (key: number) => void }) {
  return (
    <div className="event-toasts" role="status" aria-live="polite" aria-label="Annonces des tables">
      {toasts.map((toast) => (
        <div key={toast.key} className={`event-toast${toast.rainbow ? " rainbow" : ""}${toast.scene ? " scene" : ""}`}>
          <span className="event-toast-table">{toast.tableName}</span>
          <span>{toast.text}</span>
          <button type="button" className="event-toast-close" aria-label="Fermer l'annonce" onClick={() => onDismiss(toast.key)}><CloseIcon /></button>
        </div>
      ))}
    </div>
  );
}
