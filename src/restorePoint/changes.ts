import { formatHeight } from "../characters/HeightField";
import { titleShown } from "../characters/titles";
import { DISCOVERIES } from "../characters/discoveries";
import { orderedBadges } from "../data/badges";
import { hourForm, isDayNightForm } from "../data/dayForms";
import { VITAMIN_LABELS } from "../data/itemsData";
import { isSeasonalForm } from "../data/seasonForms";
import { zoneLabel } from "../data/zoneNames";
import { cleanHeight, expertiseLabel, genderOf, pokemonName, SCENARIOS, SEX_LABELS } from "../domain/character";
import { capstickUpgradeLabel } from "../domain/rules/capture";
import { clockLabel, DAY_STARTS } from "../domain/rules/clock";
import { ofName } from "../domain/words";
import type { OwnedPokemon, PointCharacter, TableState } from "../types";

/**
 * What changed between a restore point and now (demand of 30/12/2026): one line for each thing that is no longer the
 * same, with its place on the pages that show the point (`spot`), so that the list leads to it.
 */

/** The pages of a character; the table has one of its own. */
export type PointPage = "fiche" | "equipe" | "pc" | "sac" | "pokedex";

export interface PointChange {
  /** The place of what changed on the page: each change has its own. */
  spot: string;
  /** The character whose pages show it; null: the page of the table. */
  character: string | null;
  page: PointPage | null;
  text: string;
  /** What it is about, at a glance: ⬆️ for a level, 🎒 for the bag. */
  emoji: string;
}

/** The full name of a form in the Pokédex: « Larveyette hiver ». */
export type FormName = (formId: string) => string;

export const NONE = "—";

/** A line of the sheet. */
export interface Fact {
  key: string;
  label: string;
  value: string;
  /** Too long for the list, which only says that it changed. */
  long?: boolean;
}

export function characterLabel(character: Pick<PointCharacter, "sheet" | "npc">): string {
  return `${character.sheet.name || "Personnage sans nom"}${character.npc ? " (PNJ)" : ""}`;
}

/** The theme of each line of the sheet, then of a Pokémon, by its key. */
const FACT_EMOJIS: Readonly<Record<string, string>> = {
  nom: "🪪", genre: "⚧️", age: "🎂", taille: "📏", titre: "🎖️", expertise: "🎓", ptdr: "⭐", capstick: "🌀", ameliorations: "🔧", badges: "🏅", tera: "💎",
  nuzlocke: "💀", actif: "🎮", montee: "🔒", illustration: "🖼️", histoire: "📖",
};
const POKEMON_EMOJIS: Readonly<Record<string, string>> = {
  espece: "✨", surnom: "🏷️", sexe: "⚧️", chromatique: "🌟", place: "📦", niveau: "⬆️", pv: "❤️", statut: "🤒", objet: "🎁", capacites: "💥", vitamines: "💊", type: "🎨",
};

/** The lines of the sheet of a character; what the point is too old to know is left out. */
export function characterFacts(character: PointCharacter): Fact[] {
  const { sheet } = character;
  const height = cleanHeight(sheet.heightCm);
  const facts: Array<Fact | null> = [
    { key: "nom", label: "Nom", value: sheet.name || NONE },
    { key: "genre", label: "Genre", value: genderOf(sheet.gender).label },
    { key: "age", label: "Âge", value: sheet.age || NONE },
    { key: "taille", label: "Taille", value: height === null ? NONE : formatHeight(height) },
    { key: "titre", label: "Titre", value: character.title ? titleShown(character.title, sheet.gender) : NONE },
    { key: "expertise", label: "Expertise", value: expertiseLabel(character.expertise) },
    { key: "ptdr", label: "Points de réputation", value: character.ptdr.toLocaleString("fr-FR") },
    character.capstick === undefined ? null : { key: "capstick", label: "Capstick", value: character.capstick ? "obtenu" : "non" },
    character.capstickUpgrades === undefined ? null
      : { key: "ameliorations", label: "Améliorations du Capstick", value: capstickUpgradeLabel(character.capstickUpgrades) },
    character.badges === undefined ? null : { key: "badges", label: "Badges", value: orderedBadges(character.badges).join(", ") || NONE },
    character.teraType === undefined ? null : { key: "tera", label: "Type Téra", value: character.teraType ?? NONE },
    { key: "nuzlocke", label: "Mode Nuzlocke", value: character.nuzlocke ? "oui" : "non" },
    character.npc ? null : { key: "actif", label: "Personnage actif de son joueur", value: character.activeIn.length > 0 ? "oui" : "non" },
    character.npc ? null : { key: "montee", label: "Montée de l'équipe permise au joueur", value: (character.levelUpLockedIn ?? []).length > 0 ? "non" : "oui" },
    { key: "illustration", label: "Illustration", value: sheet.illustration || NONE, long: true },
    { key: "histoire", label: "Histoire", value: sheet.story.trim() || NONE, long: true },
  ];
  return facts.filter((fact): fact is Fact => fact !== null);
}

/** Where a Pokémon of a character is. */
function placeOf(pokemon: OwnedPokemon): string {
  return pokemon.slot !== null ? `équipe, place ${pokemon.slot}` : pokemon.sealed ? "Ball fermée" : "PC";
}

export function pokemonPage(pokemon: OwnedPokemon): PointPage {
  return pokemon.slot !== null ? "equipe" : "pc";
}

/** The lines that tell a Pokémon, by the key of their place on its card. */
export function pokemonFacts(pokemon: OwnedPokemon, nameOf: FormName): Fact[] {
  const vitamins = Object.entries(pokemon.vitamins ?? {}).filter(([, count]) => count)
    .map(([stat, count]) => `${VITAMIN_LABELS[stat as keyof typeof VITAMIN_LABELS]} ×${count}`);
  return [
    { key: "espece", label: "espèce", value: nameOf(pokemon.formId) },
    { key: "surnom", label: "surnom", value: pokemon.nickname.trim() || NONE },
    { key: "sexe", label: "sexe", value: pokemon.sex ? SEX_LABELS[pokemon.sex] : NONE },
    { key: "chromatique", label: "chromatique", value: pokemon.shiny ? "oui" : "non" },
    { key: "place", label: "place", value: placeOf(pokemon) },
    { key: "niveau", label: "niveau", value: String(pokemon.level) },
    { key: "pv", label: "PV", value: pokemon.hp === null ? "au maximum" : pokemon.hp === 0 ? "K.O." : String(pokemon.hp) },
    { key: "statut", label: "statut", value: pokemon.status || NONE },
    { key: "objet", label: "objet tenu", value: pokemon.heldItem || NONE },
    { key: "capacites", label: "capacités", value: pokemon.moves.join(", ") || NONE },
    { key: "vitamines", label: "vitamines", value: vitamins.sort((a, b) => a.localeCompare(b, "fr")).join(", ") || NONE },
    { key: "type", label: "premier type", value: pokemon.mainType || NONE },
  ];
}

type Mark = NonNullable<PointCharacter["pokedex"]>[number];

export function markText(mark: Mark | undefined): string {
  const state = mark?.owned ? "possédé" : mark?.seen ? "vu" : mark?.shiny ? "chromatique" : "inconnu";
  return mark?.shiny && state !== "chromatique" ? `${state} ✨` : state;
}

export const spots = {
  scenario: "table/scenario",
  zone: "table/zone",
  clock: "table/heure",
  dayStart: "table/jour",
  discovery: (key: string) => `table/decouverte/${key}`,
  character: (id: string) => `table/personnage/${id}`,
  fact: (id: string, key: string) => `${id}/fiche/${key}`,
  /** The whole card of a Pokémon: it left, or came. */
  pokemon: (id: string, pokemonId: string) => `${id}/pokemon/${pokemonId}`,
  pokemonFact: (id: string, pokemonId: string, key: string) => `${id}/pokemon/${pokemonId}/${key}`,
  item: (id: string, item: string) => `${id}/sac/${item}`,
  mark: (id: string, pokemonId: string) => `${id}/pokedex/${pokemonId}`,
};

const label = (pokemon: OwnedPokemon, nameOf: FormName) => pokemonName(pokemon.nickname, nameOf(pokemon.formId));
const scenarioLabel = (value: string) => SCENARIOS.find((scenario) => scenario.value === value)?.label ?? value;

/** The moves learnt and forgotten: « + Charge, − Griffe ». */
function movesText(before: readonly string[], now: readonly string[]): string {
  const changes = [
    ...now.filter((move) => !before.includes(move)).map((move) => `+ ${move}`),
    ...before.filter((move) => !now.includes(move)).map((move) => `− ${move}`),
  ];
  return changes.join(", ") || "dans un autre ordre";
}

function pokemonChanges(character: string, before: OwnedPokemon, now: OwnedPokemon, nameOf: FormName): PointChange[] {
  const page = pokemonPage(before);
  const facts = new Map(pokemonFacts(now, nameOf).map((fact) => [fact.key, fact]));
  return pokemonFacts(before, nameOf).flatMap((fact) => {
    const after = facts.get(fact.key)!;
    if (after.value === fact.value) return [];
    // Larveyette and its line take the form of the season by themselves, others that of the hour: nothing happened to them.
    if (fact.key === "espece" && isSeasonalForm(before.formId) && isSeasonalForm(now.formId) && before.formId.slice(0, 4) === now.formId.slice(0, 4)) return [];
    if (fact.key === "espece" && isDayNightForm(before.formId) && hourForm(before.formId, null, "jour") === hourForm(now.formId, null, "jour")) return [];
    const what = fact.key === "capacites" ? movesText(before.moves, now.moves) : `${fact.value} → ${after.value}`;
    return [{ spot: spots.pokemonFact(character, before.id, fact.key), character, page, emoji: POKEMON_EMOJIS[fact.key], text: `${label(before, nameOf)} : ${fact.label} ${what}` }];
  });
}

function characterChanges(before: PointCharacter, now: PointCharacter, view: { before: TableState; now: TableState }, nameOf: FormName): PointChange[] {
  const { id } = before;
  const changes: PointChange[] = [];
  const facts = new Map(characterFacts(now).map((fact) => [fact.key, fact]));
  for (const fact of characterFacts(before)) {
    const after = facts.get(fact.key);
    if (!after || after.value === fact.value) continue;
    changes.push({ spot: spots.fact(id, fact.key), character: id, page: "fiche", emoji: FACT_EMOJIS[fact.key], text: fact.long ? `${fact.label} : changée` : `${fact.label} : ${fact.value} → ${after.value}` });
  }

  const holder = (state: TableState, pokemonId: string) => state.characters.find((one) => one.id !== id && one.pokemon.some((pokemon) => pokemon.id === pokemonId));
  for (const pokemon of before.pokemon) {
    const after = now.pokemon.find((one) => one.id === pokemon.id);
    if (after) {
      changes.push(...pokemonChanges(id, pokemon, after, nameOf));
      continue;
    }
    const taker = holder(view.now, pokemon.id);
    changes.push({ spot: spots.pokemon(id, pokemon.id), character: id, page: pokemonPage(pokemon), emoji: taker ? "🤝" : "👋", text: `${label(pokemon, nameOf)} : ${taker ? `passé à ${characterLabel(taker)}` : "parti"}` });
  }
  for (const pokemon of now.pokemon) {
    if (before.pokemon.some((one) => one.id === pokemon.id)) continue;
    const giver = holder(view.before, pokemon.id);
    changes.push({ spot: spots.pokemon(id, pokemon.id), character: id, page: pokemonPage(pokemon), emoji: giver ? "🤝" : "🎉", text: `${label(pokemon, nameOf)} : ${giver ? `reçu ${ofName(characterLabel(giver))}` : "arrivé"} (${placeOf(pokemon)})` });
  }

  if (before.items && now.items) {
    const count = (items: typeof before.items, item: string) => items?.find((line) => line.item === item)?.quantity ?? 0;
    const names = [...new Set([...before.items, ...now.items].map((line) => line.item))].sort((a, b) => a.localeCompare(b, "fr"));
    for (const item of names) {
      const [was, is] = [count(before.items, item), count(now.items, item)];
      if (was !== is) changes.push({ spot: spots.item(id, item), character: id, page: "sac", emoji: "🎒", text: `${item} : ${was} → ${is}` });
    }
  }
  if (before.pokedex && now.pokedex) {
    const was = new Map(before.pokedex.map((mark) => [mark.pokemonId, mark]));
    const is = new Map(now.pokedex.map((mark) => [mark.pokemonId, mark]));
    for (const pokemonId of new Set([...was.keys(), ...is.keys()])) {
      const [then, after] = [markText(was.get(pokemonId)), markText(is.get(pokemonId))];
      if (then !== after) changes.push({ spot: spots.mark(id, pokemonId), character: id, page: "pokedex", emoji: "📕", text: `Pokédex, ${nameOf(pokemonId)} : ${then} → ${after}` });
    }
  }
  return changes;
}

const PAGE_ORDER: ReadonlyArray<PointPage | null> = [null, "fiche", "equipe", "pc", "sac", "pokedex"];

/** Every change since the point: those of the table, then those of each character, in the order of its pages. */
export function pointChanges(view: { before: TableState; now: TableState }, nameOf: FormName): PointChange[] {
  const { before, now } = view;
  const table = (spot: string, emoji: string, text: string): PointChange => ({ spot, character: null, page: null, emoji, text });
  const changes: PointChange[] = [];
  if (before.scenario !== now.scenario) changes.push(table(spots.scenario, "📜", `Scénario : ${scenarioLabel(before.scenario)} → ${scenarioLabel(now.scenario)}`));
  // A point older than the migration 0021 does not know the zone.
  if (before.zone && now.zone && before.zone !== now.zone) changes.push(table(spots.zone, "📍", `Zone : ${zoneLabel(before.zone)} → ${zoneLabel(now.zone)}`));
  // Nor one older than the migration 0026, the clock.
  if (before.clock != null && now.clock != null && before.clock !== now.clock) changes.push(table(spots.clock, "🕒", `Heure : ${clockLabel(before.clock, before.dayStart ?? 0)} → ${clockLabel(now.clock, now.dayStart ?? 0)}`));
  if (before.dayStart != null && now.dayStart != null && before.dayStart !== now.dayStart) changes.push(table(spots.dayStart, "🕒", `Changement du jour de jeu : ${DAY_STARTS[before.dayStart]} → ${DAY_STARTS[now.dayStart]}`));
  for (const { key, label: discovery } of DISCOVERIES) {
    const [was, is] = [before.discoveries.includes(key), now.discoveries.includes(key)];
    if (was !== is) changes.push(table(spots.discovery(key), "🧭", `${discovery} : ${is ? "coché" : "décoché"}`));
  }
  for (const character of before.characters) {
    if (!now.characters.some((one) => one.id === character.id)) changes.push(table(spots.character(character.id), "👤", `${characterLabel(character)} : ne joue plus à la table`));
  }
  for (const character of now.characters) {
    if (!before.characters.some((one) => one.id === character.id)) changes.push(table(spots.character(character.id), "👤", `${characterLabel(character)} : joue à la table depuis`));
  }
  for (const character of before.characters) {
    const after = now.characters.find((one) => one.id === character.id);
    if (after) changes.push(...characterChanges(character, after, view, nameOf).sort((a, b) => PAGE_ORDER.indexOf(a.page) - PAGE_ORDER.indexOf(b.page)));
  }
  return changes;
}

/** The same changes read from now to the point, as going back to it would make them: their text by their place. */
export function reversedTexts(view: { before: TableState; now: TableState }, nameOf: FormName): Map<string, string> {
  return new Map(pointChanges({ before: view.now, now: view.before }, nameOf).map((change) => [change.spot, change.text]));
}
