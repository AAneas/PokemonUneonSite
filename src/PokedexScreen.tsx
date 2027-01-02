import { createContext, memo, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { turnArtwork, useArtworkDirection } from "./artworkDirections";
import captureIcon from "./assets/capture.png";
import { EVOLUTIONS, evolutionSteps, writtenCondition } from "./data/evolution";
import type { GameAdapter } from "./data/gameAdapter";
import { inPokedexOrder } from "./data/pokedexOrder";
import { parseSourceId, requestOfficials, usePokedex, workbookPokedex } from "./data/pokemonData";
import { byRank, holdsSearch, isLiteral, nameRank, nameSearch, type NameRank, type NameSearch } from "./data/pokemonNames";
import { getTypeMatchups } from "./data/typeEffectiveness";
import {
  artworkSource, attackPoses, baseSex, hasShinyArtwork, nextPose, otherPoses, poseAppearance, poseLabel, resolveArtwork, sexLabel, sexPoses,
  type Sex,
} from "./components/artworkPoses";
import { LargePokemon } from "./components/LargePokemon";
import { PokemonArtwork, type ArtworkVariant } from "./components/PokemonArtwork";
import { SiteControls } from "./components/SiteControls";
import { ChoiceFilter } from "./components/ChoiceFilter";
import { TypeFilter } from "./components/TypeFilter";
import { getTypeColor, getTypeGroup, getTypeLabel, TypeIcon } from "./components/TypeIcon";
import { shrinkToLongestLine } from "./components/wrappedText";
import type { PokedexMark as CharacterMark, SpoilerMode } from "./types";
import type { PokemonEntry, PokemonForm, PokemonNames } from "./types/pokemon";
import { useFontSize } from "./preferences";
import { listTypeLayout } from "./pokedexTypeLayout";
import { SpeciesChangeProposal } from "./SpeciesChangeForm";
import { isPhobic, setPokedexColumns, setStatsView, setSpoilers, toggleWanted, useUserData } from "./userData";
import { ColumnSplitter } from "./components/ColumnSplitter";
import { MAP_ZONES, mapZoneId, RegionMap, ZONE_MAP, type MapDweller } from "./components/RegionMap";
import type { PokedexColumns } from "./types";
import { ofName } from "./domain/words";

const STAT_LABELS = ["PV", "Attaque", "Défense", "Att. spéciale", "Déf. spéciale", "Vitesse"];
const MASTER_ONLY_HABITAT = /Ville que l'on crée\s*:\s*Hameau De Lait|Échange avec Crystal|Repère Team des Teams\s*:\s*Repère φ2 \(Phi-deux\)|Colonnes Lances?/i;
const ENCOUNTER_METHODS = ["Hautes Herbes", "Visible", "De jour", "De nuit", "Dans l'eau"];
const HABITAT_EMOJIS: Record<string, string> = {
  "Bourg Saint Fines-Herbes": "🌿",
  "Plaine Conscience": "⛺️",
  "Coin Plante-au-feu": "🏕️",
  "Forêt Alizé": "🌲",
  "Regroupement Chantier": "👷🏼‍♂️",
  "Mine de rien": "⛏️",
  "Métropole Igone": "🏙️",
  "Ligne Ifuge": "🚂",
  "Volcan Fer": "🌋",
  "Côte Eau": "🌊",
  "Canal Terre": "🌅",
  "Épave Enture": "🚢",
  "Val Sahérienne": "🐉",
  "Désert aux ions": "🏜️",
  "Bourgade Âge-Lointain": "🧚🏻‍♀️",
  "Marais Veur": "🌸",
  "Cité Les Viseurs": "🌃",
  "Pente Nue": "🏔️",
  "Commune Hiver": "☃️",
  "Mont Struosité": "🗻",
  "Cimetière Rance": "🪦",
  "Hameau Diable": "👺",
  Sinnoh: "🔴",
  "Colonnes Lance": "🏛️",
  "Monde distorsion": "🌀",
  "Échanges Crystal": "💎",
  "Repère φ2": "🦹",
  Casino: "🎰",
  "Hameau de Lait": "🥛",
};
/**
 * Places that only the game master sees. They have no sheet of their own in the workbook: the Pokémon found there
 * are read from the "Habitat" column of the Pokédex sheet. `strip` removes the name of the place from a line of
 * that column, which leaves the conditions of the encounter.
 */
const MASTER_ZONES: Array<{ zone: string; pattern: RegExp; strip: RegExp }> = [
  { zone: "Colonnes Lance", pattern: /Colonnes Lances?/i, strip: /Colonnes Lances?/i },
  { zone: "Échanges Crystal", pattern: /Échange avec Crystal/i, strip: /Échange avec Crystal\s*(?:si\s+)?/i },
  { zone: "Repère φ2", pattern: /Repère φ2/i, strip: /\s*:?\s*Repère Team des Teams\s*:\s*Repère φ2 \(Phi-deux\)/i },
  { zone: "Casino", pattern: /Casino/i, strip: /Casino\s*(?:de\s+)?/i },
  { zone: "Hameau de Lait", pattern: /Hameau De Lait/i, strip: /(?:Ville que l'on crée\s*:\s*)?Hameau De Lait\s*(?:-\s*)?/i },
];
/** Width in pixels of the artwork in the lists, chosen with a slider and kept from one visit to the next. */
const LIST_ART_SIZE = { min: 24, max: 120, step: 4, initial: 40, storageKey: "pokemon-uneon:list-art-size" };
const HABITAT_ZONE_ORDER = Object.keys(HABITAT_EMOJIS);
/** What the "Habitat" column of Latios and Latias says once renamed: they roam the region, as far as this town. */
const ROAMS_UNEON = "Parcourt Uneon";
const ROAMED_ZONES = HABITAT_ZONE_ORDER.slice(0, HABITAT_ZONE_ORDER.indexOf("Hameau Diable") + 1);
/** The town that the players build: a place of the game master. */
const HAMEAU_DE_LAIT = "Hameau de Lait";
/** The places of Sinnoh: the only ones where its Pokémon are met. Uneon has the others ("Sinnoh" names the region). */
const SINNOH_ZONES = ["Colonnes Lance", "Monde distorsion"];
const UNEON_ZONES = HABITAT_ZONE_ORDER.filter((zone) => zone !== "Sinnoh" && !SINNOH_ZONES.includes(zone));
/** The first entry of the list of habitats, "Tous": the whole region of the tab. */
const ALL_ZONES = "";
const ALL_ZONES_LABEL = "🗺️ Tous";
/** The town where the journey starts: listed among the habitats of Uneon even when no Pokémon is found there. */
const FIRST_TOWN = "Bourg Saint Fines-Herbes";
/** « Ordre officiel » as an emoji, when the name of the habitat lacks room (demand of 27/12/2026). */
const ORDER_EMOJI = "🔢";
/** Whether the list of habitats is folded, kept from one visit to the next. */
const ZONES_FOLDED_KEY = "pokemon-uneon:habitats-folded";
/** Under this width the three panels are cramped, or stacked: the list of habitats starts folded away. */
const NARROW_SCREEN = "(max-width: 1000px)";
/** Under this width the types of a row go under its name (the stylesheet, `.pokemon-type-tags`). */
const TYPES_UNDER_NAME = "(max-width: 760px)";
/** What the "Habitat" column of the workbook still writes, and what the site shows instead. */
const HABITAT_RENAMES: Array<[RegExp, string]> = [
  [/Mont Strueux/gi, "Mont Struosité"],
  // Latios and Latias roam the whole region.
  [/Partout sauf Repère des Teams et Fondation Æther \(unique\)/gi, ROAMS_UNEON],
];
/** The kind of a place, written before its name ("Route 8 : ", "Détour 3 : "): only the game master sees it. */
const PLACE_KIND = /(?:Route|Ville|Grande ville|Détour)(?![\p{L}\p{N}])[^:]*:\s*/iu;
const STARTS_WITH_PLACE_KIND = /^(?:Route|Ville|Grande ville|Détour)(?![\p{L}\p{N}])/iu;
/** How or when a Pokémon is met in a place: written before the place in the column, shown after it in brackets. */
const HABITAT_CONDITION = /^(?:de jour|de nuit|dans l['’]eau(?: de (?:jour|nuit))?|en hiver|sur la côte|à faire revivre|mini-jeu mine|unique|après la fin du jeu|spécifique à un scénario(?: post-game)?)$/i;
/** The conditions that a zone sheet of the workbook also tells: the time of day, in the water. */
const TIME_OR_WATER = /^(?:de jour|de nuit|dans l['’]eau(?: de (?:jour|nuit))?)$/i;
/** "Dans l'eau Route 8 : Pente Nue": the colon is missing between the condition and the place. */
const CONDITION_WITHOUT_COLON = /^(de jour|de nuit|dans l['’]eau)\s+(?=(?:Route|Ville|Grande ville|Détour)(?![\p{L}\p{N}]))/iu;
/** Conditions that players are not told: the places they come with are hidden from them. */
const MASTER_ONLY_CONDITION = /^(?:après la fin du jeu|spécifique à un scénario)/i;
const AFTER_GAME_CONDITION = /^après la fin du jeu/i;
/** The entries that close the list of a Pokémon: what is written before the earlier places does not apply to them. */
const HABITAT_LIST_END = /^(?:Échange|Empruntable|Repère|Ville que l['’]on crée)/i;
const HIDDEN_FROM_PLAYERS = new Set([
  "Mew clône raté",
  "Méga-Mew clône raté",
  "Ogerpon+Pêchaminus",
  "Zygarde+Dracaufeu",
  "Zygarde+Mewtwo",
  "Zygarde+Xerneas",
  "Zygarde+Xerneas+Yveltal",
  "Zygarde+Yveltal",
]);
// The official Pokémon go no higher than those of the workbook (255): the scale is known before they are loaded.
const MAX_BASE_STAT = workbookPokedex.reduce(
  (maximum, pokemon) => pokemon.nameFr === "Cadavroc" ? maximum : Math.max(maximum, ...(pokemon.baseStats ?? []), ...pokemon.alternateBaseStats.flat()),
  0,
);

/**
 * The "habitats" of the official Pokémon: the region of the games where each first appeared, by its national number.
 * A regional form belongs to its region (Hisui has its own line, after Sinnoh); a Mega or Gigantamax form stays
 * with its species.
 */
const GENERATIONS: Array<{ zone: string; last: number }> = [
  { zone: "1G · Kanto", last: 151 },
  { zone: "2G · Johto", last: 251 },
  { zone: "3G · Hoenn", last: 386 },
  { zone: "4G · Sinnoh", last: 493 },
  { zone: "5G · Unys", last: 649 },
  { zone: "6G · Kalos", last: 721 },
  { zone: "7G · Alola", last: 809 },
  { zone: "8G · Galar", last: 905 },
  { zone: "9G · Paldea", last: 1025 },
  { zone: "10G · Vents&Vagues", last: Infinity },
];
const REGIONAL_FORMS: Array<[RegExp, string]> = [
  [/ d['’]Alola\b/i, "7G · Alola"],
  [/ de Galar\b/i, "8G · Galar"],
  [/ de Hisui\b/i, "4G · Hisui"],
  [/ de Paldea\b/i, "9G · Paldea"],
];
const GENERATION_ZONES = GENERATIONS.flatMap(({ zone }) => zone === "4G · Sinnoh" ? [zone, "4G · Hisui"] : [zone]);

/** The region where an official Pokémon first appeared, as listed under "Par habitat". */
function generationZone(pokemon: PokemonEntry): string | null {
  const regional = REGIONAL_FORMS.find(([pattern]) => pattern.test(pokemon.nameFr));
  if (regional) return regional[1];
  const national = parseSourceId(pokemon.sourceId)?.national;
  return national === undefined ? null : GENERATIONS.find(({ last }) => national <= last)!.zone;
}

const SPOILER_MODES: Array<{ mode: SpoilerMode; label: string; title: string; emoji: string }> = [
  { mode: "hidden", label: "Emoji", title: "Emoji dans les listes ; Méga, Gigamax et onglet Sinnoh cachés", emoji: "🐭" },
  { mode: "thumbnails", label: "Vignettes", title: "Images des listes affichées ; Méga, Gigamax et onglet Sinnoh cachés", emoji: "🖼️" },
  { mode: "shown", label: "Affichés", title: "Images des listes, Méga, Gigamax et onglet Sinnoh affichés", emoji: "👀" },
];

/**
 * The animal of the mode « Emoji »: a mouse, or the first of these whose phobia the user has not ticked (decision
 * relayed by Doc, 26/12/2026).
 */
const EMOJI_ANIMALS: ReadonlyArray<{ emoji: string; phobia?: string }> = [
  { emoji: "🐭", phobia: "rongeurs" },
  { emoji: "🐶", phobia: "chiens" },
  { emoji: "🐱" },
];

export function emojiModeAnimal(phobias: ReadonlySet<string>): string {
  return EMOJI_ANIMALS.find((animal) => !animal.phobia || !phobias.has(animal.phobia))!.emoji;
}

const OFFICIAL_ORDER_KEY = "pokemon-uneon:official-order";

function storedOfficialOrder(): boolean {
  try {
    return localStorage.getItem(OFFICIAL_ORDER_KEY) === "1";
  } catch {
    return false;
  }
}

type Category = "official" | "uneon" | "sinnoh" | "custom";
/**
 * A choice of the filter « Possession », several at once (demand of 27/12/2026): owned (now or before), wanted, seen
 * (owned some day too), never owned.
 */
type MarkFilter = "owned" | "wanted" | "seen" | "missing";
/**
 * The state its Poké Ball shows, the most important one (questionnaires 70 to 76): « possédé » now (red, ✓), « voulu »
 * (blue, small heart), « possédé précédemment » (pink, ✓ in dots), « vu » (green, an eye), or nothing (grey). Without
 * the Pokédex of each character (migration 0011 not applied yet): « possédé » by a character of the account, « voulu »
 * or nothing.
 */
type MarkState = "owned" | "wanted" | "previous" | "seen" | "none";
const NO_POKEMON: ReadonlySet<string> = new Set();
const NO_CHARACTERS: ReadonlyArray<{ id: string; name: string }> = [];
/** The marks of a species in the Pokédex shown: one character, or every character of the account together. */
interface SpeciesMarks { seen: boolean; owned: boolean; current: boolean; shiny: boolean; wanted: boolean }

/** What a click on a Poké Ball does: the Pokémon becomes wanted, or no longer, in the Pokédex shown. */
const WantedToggle = createContext<(pokemonId: string) => void>(toggleWanted);

/** A list of marks of a character with a Pokémon wanted, or no longer. */
function withWanted(marks: CharacterMark[], pokemonId: string, wanted: boolean): CharacterMark[] {
  if (marks.some((mark) => mark.pokemonId === pokemonId)) return marks.map((mark) => mark.pokemonId === pokemonId ? { ...mark, wanted } : mark);
  return wanted ? [...marks, { pokemonId, seen: false, owned: false, current: false, shiny: false, wanted: true }] : marks;
}

/** The widths of the columns of the Pokédex, as a ratio, until the user sets theirs (habitats, list, sheet). */
const DEFAULT_COLUMNS: PokedexColumns = [2, 5, 3];
/** The least width of each column, in pixels; the habitats folded keep 46 pixels. */
const COLUMN_LEAST = [150, 200, 280];
const FOLDED_WIDTH = 46;
/** The space between two columns, where the line that changes their widths is. */
const COLUMN_GAP = 18;

/** The columns of the grid of the Pokédex: the three panels and, between them, the lines that change their widths. */
export function columnsTemplate([habitats, list, sheet]: PokedexColumns, folded: boolean): string {
  const first = folded ? `${FOLDED_WIDTH}px` : `minmax(${COLUMN_LEAST[0]}px, ${habitats}fr)`;
  return `${first} ${COLUMN_GAP}px minmax(${folded ? 0 : COLUMN_LEAST[1]}px, ${list}fr) ${COLUMN_GAP}px minmax(${COLUMN_LEAST[2]}px, ${sheet}fr)`;
}

/**
 * The ratio after the line `line` (0: between the habitats and the list; 1: between the list and the sheet) moved
 * by `dx` pixels from the widths `start` the panels had when it was pressed: the two panels beside it share their width
 * again, each keeping its least width. Folded, the habitats keep their share of the ratio.
 */
export function movedColumns(start: readonly number[], line: 0 | 1, dx: number, before: PokedexColumns, folded: boolean): PokedexColumns {
  const widths = [...start];
  const pair = widths[line] + widths[line + 1];
  const least = (index: number) => (folded && index === 1 ? 0 : COLUMN_LEAST[index]);
  // Too narrow already for both: nothing moves.
  if (!(pair >= least(line) + least(line + 1))) return before;
  widths[line] = Math.min(pair - least(line + 1), Math.max(least(line), widths[line] + dx));
  widths[line + 1] = pair - widths[line];
  const round = (value: number) => Math.round(value * 100) / 100;
  if (folded) {
    // Only the list and the sheet: their share of the ratio is kept.
    const share = before[1] + before[2];
    const both = widths[1] + widths[2];
    return [before[0], round((widths[1] / both) * share), round((widths[2] / both) * share)];
  }
  const total = widths[0] + widths[1] + widths[2];
  return [round((widths[0] / total) * 10), round((widths[1] / total) * 10), round((widths[2] / total) * 10)];
}

/** Mega and Gigantamax forms are not listed while the spoiler mode hides them. */
function isSpoilerForm(pokemon: PokemonEntry): boolean {
  return /^Méga-/i.test(pokemon.nameFr) || /\bGigamax\b/i.test(pokemon.nameFr);
}

/**
 * How the search found the Pokémon: by its code (0, as the name itself), or by one of its names in every language,
 * the closest first (see `nameRank`: the names a few wrong keys away are found too); null when nowhere. A search that
 * starts with a zero, such as "011", also finds the codes whose number starts with what follows: 11 and 111, but
 * neither 211 nor U311.
 */
function searchRank(pokemon: PokemonEntry, code: string, names: NameSearch): NameRank | null {
  if ([pokemon.id, pokemon.sourceId].some((value) => normalize(value).includes(code))) return 0;
  const start = /^0+(\d+)$/.exec(code)?.[1];
  if (start !== undefined && (/\d+/.exec(pokemon.sourceId)?.[0] ?? "").startsWith(start)) return 0;
  return nameRank(pokemon, names);
}

/** Colours of the frame of a row or of the sheet: the first type at the top left, the second at the bottom right. */
function typeFrame(types: string[]): CSSProperties {
  const first = getTypeColor(types[0] ?? "Inconnu");
  return { "--type-1": first, "--type-2": types[1] ? getTypeColor(types[1]) : first } as CSSProperties;
}

function normalize(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/** The lines of the "Habitat" column of the workbook: one per place. */
function rawHabitatLines(pokemon: PokemonEntry): string[] {
  return (pokemon.habitat ?? "").split(/,|\r?\n/)
    .map((habitat) => HABITAT_RENAMES.reduce((line, [from, to]) => line.replace(from, to), habitat.trim()))
    .filter(Boolean);
}

/** "De nuit" → "de nuit": a condition is written in brackets, after the name of the place. */
function lowerFirst(text: string): string {
  return text.charAt(0).toLocaleLowerCase("fr") + text.slice(1);
}

/**
 * The lines of the "Habitats" section of the sheet: one per place, with the conditions of the encounter after
 * its name, in brackets ("Plaine Conscience (de nuit)").
 *
 * In the column, a condition is written before a place ("De nuit : Route 1 : Plaine Conscience") and also
 * applies to the places listed after it, until another condition or the entries that close the list: the zone
 * sheets of the workbook confirm it. Players read neither the kind of a place ("Route 1 : ") nor the places and
 * conditions kept for the game master.
 */
function habitatLines(pokemon: PokemonEntry, isMaster: boolean, postGame = false): string[] {
  const lines: Array<{ line: string; rank: number }> = [];
  // The conditions of the last place that had some.
  let inherited: string[] = [];
  // A condition cut from its place by a comma: "Dans l'eau, de nuit : Route 5 : Canal Terre".
  let pending: string[] = [];
  for (const raw of rawHabitatLines(pokemon)) {
    const segments = raw.replace(CONDITION_WITHOUT_COLON, "$1 : ").split(/\s*:\s*/);
    if (segments.length === 1 && HABITAT_CONDITION.test(segments[0])) {
      pending.push(segments[0]);
      continue;
    }
    const own = pending;
    pending = [];
    while (segments.length > 1 && HABITAT_CONDITION.test(segments[0])) own.push(segments.shift()!);
    const closesList = HABITAT_LIST_END.test(segments[0]);
    const hasKind = segments.length > 1 && STARTS_WITH_PLACE_KIND.test(segments[0]);
    // "Casino de Métropole Igone" and the like neither take the conditions written earlier nor end them.
    const written = own.length ? own : hasKind && !closesList ? inherited : [];
    if (closesList) inherited = [];
    else if (own.length) inherited = own;
    // Where the zone sheet disagrees with the column on the time or the water, the zone sheet is right.
    // "Casino de Métropole Igone" is not that zone.
    const sheet = /casino/i.test(raw)
      ? undefined
      : pokemon.habitats.find((habitat) => habitat.conditions && normalize(raw).includes(normalize(habitat.zone)));
    const conditions = sheet?.conditions
      ? [...sheet.conditions, ...written.filter((condition) => !TIME_OR_WATER.test(condition))]
      : written;

    // Once a table of the player is over (« Partie terminée », questionnaire 138), the encounters of after the game too.
    const masterOnly = MASTER_ONLY_HABITAT.test(raw) || /casino|monde distorsion/i.test(raw)
      || conditions.some((condition) => MASTER_ONLY_CONDITION.test(condition) && !(postGame && AFTER_GAME_CONDITION.test(condition)));
    if (masterOnly && !isMaster) continue;
    const place = isMaster
      ? segments.join(" : ")
      : hasKind
        ? segments.slice(1).join(" : ")
        // "Plateau Mnipotence près de Détour 3 : Mont Struosité": the kind of the place is inside the sentence.
        : segments.join(" : ").replace(PLACE_KIND, "");
    const line = `${place}${conditions.length ? ` (${conditions.map(lowerFirst).join(", ")})` : ""}`.trim();
    if (line && !lines.some((entry) => entry.line === line)) lines.push({ line, rank: habitatRank(raw) });
  }
  // In the order of the list of habitats beside the Pokémon; the same place twice keeps the order of the column.
  return lines.sort((a, b) => a.rank - b.rank).map((entry) => entry.line);
}

/**
 * Where a line of the "Habitat" column comes in the list of habitats: "Casino de Métropole Igone" with the Casino,
 * "Ville arène glace : Commune hiver" with Commune Hiver. A place that the list has not comes last.
 */
function habitatRank(raw: string): number {
  const zone = MASTER_ZONES.find(({ pattern }) => pattern.test(raw))?.zone
    ?? HABITAT_ZONE_ORDER.find((name) => normalize(raw).includes(normalize(name)));
  return zone ? HABITAT_ZONE_ORDER.indexOf(zone) : HABITAT_ZONE_ORDER.length;
}

type HabitatEntry = { zone: string; methods: string[] };
const habitatEntriesCache = new WeakMap<PokemonEntry, { master?: HabitatEntry[]; player?: HabitatEntry[]; after?: HabitatEntry[] }>();

/**
 * The habitats of a Pokémon that the given role may see, each with the conditions of the encounter; `postGame`: a
 * player one of whose tables is over sees the encounters of after the game too (questionnaire 138).
 */
function visibleHabitatEntries(pokemon: PokemonEntry, isMaster: boolean, postGame = false): HabitatEntry[] {
  // Asked for every Pokémon of every habitat at each render: computed once per Pokémon and role.
  let cached = habitatEntriesCache.get(pokemon);
  if (!cached) habitatEntriesCache.set(pokemon, cached = {});
  return cached[isMaster ? "master" : postGame ? "after" : "player"] ??= computeHabitatEntries(pokemon, isMaster, postGame);
}

function computeHabitatEntries(pokemon: PokemonEntry, isMaster: boolean, postGame = false): HabitatEntry[] {
  // An official Pokémon is listed under the region of its first appearance.
  if (pokemon.category === "official") {
    const zone = generationZone(pokemon);
    return zone ? [{ zone, methods: [] }] : [];
  }
  const entries = pokemon.habitats.flatMap(({ zone, encounters }) => {
    if (!isMaster && zone === "Monde distorsion") return [];
    const visibleEncounters = encounters.filter((encounter) =>
      isMaster || ((postGame || !encounter.postGame) && !encounter.casino && !encounter.scenario),
    );
    if (!visibleEncounters.length) return [];

    const methods = ENCOUNTER_METHODS.filter((method) =>
      visibleEncounters.some((encounter) => encounter.methods.includes(method)),
    );
    if ((isMaster || postGame) && visibleEncounters.some((encounter) => encounter.postGame)) methods.push("Après la fin du jeu");
    if (isMaster && visibleEncounters.some((encounter) => encounter.scenario)) methods.push("Scénario");
    if (isMaster && visibleEncounters.some((encounter) => encounter.casino)) methods.push("Casino");
    return [{ zone, methods }];
  });
  // Latios and Latias may be met anywhere up to the Hameau Diable: each of these habitats lists them.
  const roams = rawHabitatLines(pokemon).includes(ROAMS_UNEON);
  if (roams) {
    for (const zone of ROAMED_ZONES) {
      if (!entries.some((entry) => entry.zone === zone)) entries.push({ zone, methods: [ROAMS_UNEON] });
    }
  }
  if (!isMaster) return entries;

  const lines = rawHabitatLines(pokemon);
  for (const { zone, pattern, strip } of MASTER_ZONES) {
    const matching = lines.filter((line) => pattern.test(line));
    if (!matching.length) continue;
    const conditions = matching.map((line) => line.replace(strip, "").trim()).filter(Boolean);
    entries.push({ zone, methods: [...new Set(conditions)] });
  }
  // The town built by the players is part of the region that Latios and Latias roam.
  if (roams && !entries.some((entry) => entry.zone === HAMEAU_DE_LAIT)) entries.push({ zone: HAMEAU_DE_LAIT, methods: [ROAMS_UNEON] });
  return entries;
}

function isFoundIn(pokemon: PokemonEntry, zone: string, isMaster: boolean, postGame = false): boolean {
  return visibleHabitatEntries(pokemon, isMaster, postGame).some((entry) => entry.zone === zone);
}

/** The name of a habitat as the lists show it, after its emoji; "Tous" for the whole region. */
function zoneLabel(zone: string): string {
  if (zone === ALL_ZONES) return ALL_ZONES_LABEL;
  if (GENERATION_ZONES.includes(zone)) return zone;
  const emoji = habitatEmoji(zone);
  return emoji ? `${emoji} ${zone}` : zone;
}

/** The habitats that the map of the region frames. */
const MAP_ZONE_NAMES = new Set(MAP_ZONES.filter((zone) => ZONE_MAP.zones[zone.id]).map((zone) => zone.name));

/** Whether one of `pokemon` lives in a zone that the map frames, as the role sees its habitats. */
function livesOnMap(pokemon: PokemonEntry[], isMaster: boolean, postGame: boolean): boolean {
  return pokemon.some((one) => visibleHabitatEntries(one, isMaster, postGame).some((entry) => MAP_ZONE_NAMES.has(entry.zone)));
}

/**
 * The map of the region (questionnaire 138, demands of 27/12/2026). With the sheet of `focus` open: only the zones where
 * it lives are framed, with its emoji in the mode « Emoji » or its artwork; without a sheet, the zones where the
 * Pokémon of `pokemon` live are framed, and none is drawn. The other zones are greyed. With `zone`, only that habitat
 * is framed, more boldly.
 */
/** The artwork a sheet shows: its form, its sex, its pose, in shiny colours or not. */
interface ShownArtwork {
  pokemon: PokemonEntry;
  variant: ArtworkVariant;
}

function PokedexMap({ pokemon, focus, focusArt, isMaster, postGame, emojiMode, zone, label, onClose }: {
  pokemon: PokemonEntry[];
  focus: PokemonEntry | null;
  /** The artwork its sheet shows (demand of 27/12/2026); its main artwork otherwise. */
  focusArt?: ShownArtwork | null;
  isMaster: boolean;
  postGame: boolean;
  emojiMode: boolean;
  zone?: string;
  label: string;
  onClose: () => void;
}) {
  const { zones, dwellers, bold } = useMemo(() => {
    // The Pokémon of an open sheet: in every zone where it lives, the list showing one zone or not (27/12/2026).
    const zonesOf = (one: PokemonEntry) => [...new Set(visibleHabitatEntries(one, isMaster, postGame).map((entry) => entry.zone))]
      .filter((place) => focus !== null || zone === undefined || place === zone)
      .flatMap((place) => mapZoneId(place) ?? []);
    const framed = new Set((focus ? [focus] : pokemon).flatMap(zonesOf));
    const byZone: Record<string, MapDweller[]> = {};
    if (focus) {
      for (const id of framed) {
        byZone[id] = [{
          key: focus.id,
          name: focus.nameFr,
          picture: emojiMode
            ? <span aria-hidden="true">{focus.emoji ?? "❔"}</span>
            : <PokemonArtwork pokemon={focusArt?.pokemon ?? focus} variant={focusArt?.variant} thumbnail={96} interactive={false} />,
        }];
      }
    }
    const chosen = zone === undefined ? undefined : mapZoneId(zone);
    return {
      zones: chosen && !focus ? [chosen] : Object.keys(ZONE_MAP.zones).filter((id) => framed.has(id)),
      dwellers: byZone,
      // The zone of the list, bolder, when the Pokémon of the sheet lives there.
      bold: chosen && (!focus || framed.has(chosen)) ? chosen : undefined,
    };
  }, [pokemon, focus, focusArt, isMaster, postGame, emojiMode, zone]);
  return <RegionMap zones={zones} label={label} onClose={onClose} dwellers={dwellers} grayOthers chosen={bold} />;
}

function storedZonesFolded(): boolean {
  try {
    const stored = localStorage.getItem(ZONES_FOLDED_KEY);
    if (stored !== null) return stored === "1";
  } catch {
    // Private browsing: as on a first visit.
  }
  // On a narrow screen the Pokémon come first, and the habitats when asked for.
  return typeof matchMedia === "function" && matchMedia(NARROW_SCREEN).matches;
}

function storedListArtSize(): number {
  try {
    const size = Number(localStorage.getItem(LIST_ART_SIZE.storageKey));
    return size >= LIST_ART_SIZE.min && size <= LIST_ART_SIZE.max ? size : LIST_ART_SIZE.initial;
  } catch {
    return LIST_ART_SIZE.initial;
  }
}

function habitatEmoji(habitat: string): string {
  const parts = habitat.split(":");
  const place = normalize(parts[parts.length - 1].trim());
  const match = Object.entries(HABITAT_EMOJIS).find(([name]) =>
    place.includes(normalize(name)) || normalize(habitat).includes(normalize(name)),
  );
  return match?.[1] ?? "";
}

/** What follows the French name on a list row: " · English name · identifier · conditions", without the missing parts. */
function rowDetails(parts: Array<string | null | false>): string {
  return parts.filter(Boolean).map((part) => ` · ${part}`).join("");
}

function calculateStats(baseStats: number[], level: number): number[] {
  return baseStats.map((base, index) => {
    const scaledBase = Math.floor((2 * base * level) / 100);
    return index === 0
      ? Math.floor((scaledBase + level + 10) * 1.23)
      : Math.floor((scaledBase + 5) * 1.27);
  });
}

function talentUrl(name: string): string {
  return `https://www.pokepedia.fr/${encodeURIComponent(name.trim().replace(/\s+/g, "_"))}`;
}

/**
 * The talents of a cell of the workbook: "M : Rivalité ; F : Cran" gives one per sex, and "Puanteur ?" a talent
 * that is not certain. Neither the sex nor the question mark belongs to the name, nor to its address.
 */
function parseTalents(value: string): Array<{ sex: Sex | null; name: string; uncertain: boolean }> {
  return value.split(/\s*;\s*/).filter(Boolean).map((part) => {
    const sex = /^([MF])\s*:\s*/.exec(part);
    const rest = sex ? part.slice(sex[0].length) : part;
    return {
      sex: sex ? (sex[1] === "M" ? "m" : "f") : null,
      name: rest.replace(/\s*\?\s*$/, "").trim(),
      uncertain: /\?\s*$/.test(rest),
    };
  });
}

/** Each talent leads to its own page; a talent kept for one sex comes after the sign of that sex. */
function Talents({ value }: { value: string }) {
  return (
    <>
      {parseTalents(value).map(({ sex, name, uncertain }, index) => (
        <span key={`${sex ?? ""}${name}`}>
          {index > 0 && " ; "}
          {sex && <><span role="img" aria-label={sexLabel(sex)}>{sex === "m" ? "♂️" : "♀️"}</span>{" "}</>}
          <a href={talentUrl(name)} target="_blank" rel="noreferrer">{name}</a>
          {uncertain && " ?"}
        </span>
      ))}
    </>
  );
}

/** Heights are kept in centimetres: 40 → "40 cm", 190 → "1,9 m". */
function formatHeight(heightCm: number): string {
  return heightCm < 100 ? `${heightCm}\u00a0cm` : `${(heightCm / 100).toLocaleString("fr-FR", { maximumFractionDigits: 2 })}\u00a0m`;
}

/** Masses are kept in grams: 700 → "700 g", 4300 → "4,3 kg". */
function formatMass(massG: number): string {
  return massG < 1000 ? `${massG}\u00a0g` : `${(massG / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 3 })}\u00a0kg`;
}

function formatShare(share: number): string {
  return `${(share * 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 })}\u00a0%`;
}

/** "DE" → 🇩🇪: a flag is written with the two letters of its country, which are drawn as the flag. */
function flagEmoji(country: string): string {
  return String.fromCodePoint(...[...country.toUpperCase()].map((letter) => 0x1f1e6 + letter.charCodeAt(0) - 65));
}

/** The names of a Pokémon in the other languages, in the order of the sheet, each after the flag of a country where it is spoken. */
const NAME_LANGUAGES: Array<{ key: keyof PokemonNames; language: string; country: string }> = [
  { key: "de", language: "Allemand", country: "DE" },
  { key: "ja", language: "Japonais", country: "JP" },
  { key: "ko", language: "Coréen", country: "KR" },
  { key: "it", language: "Italien", country: "IT" },
  { key: "es", language: "Espagnol", country: "ES" },
  // The names that Poképédia and Bulbapedia give are those of Brazil.
  { key: "pt", language: "Portugais", country: "BR" },
  { key: "zhYue", language: "Chinois cantonais", country: "HK" },
  { key: "zhCmn", language: "Chinois mandarin", country: "CN" },
];

/**
 * The names of the official species in the other languages, except those written as in French or English (the
 * Italian "Pikachu"): they would tell nothing more.
 *
 * The Mandarin name is given as "traditional / simplified", and its traditional writing is most often the Cantonese
 * name of the line above. What both lines would say is said once (decision of 28/12/2026): written the same, only
 * the Mandarin line is shown; otherwise the Mandarin line leaves out the writing the Cantonese line already gives.
 */
function otherNames(pokemon: PokemonEntry): Array<{ language: string; flag: string; name: string }> {
  const { species } = pokemon;
  if (!species) return [];
  const same = (name: string) => name.trim().toLocaleLowerCase("fr");
  const known = new Set([pokemon.nameFr, pokemon.nameEn, species.officialName, species.officialNameEn]
    .filter((name): name is string => Boolean(name)).map(same));
  const cantonese = species.names.zhYue?.trim();
  const mandarin = (species.names.zhCmn ?? "").split("/").map((name) => name.trim()).filter(Boolean);
  const repeated = Boolean(cantonese) && mandarin[0] === cantonese;
  return NAME_LANGUAGES.flatMap(({ key, language, country }) => {
    if (key === "zhYue" && repeated && mandarin.length === 1) return [];
    const name = key === "zhCmn" && repeated && mandarin.length > 1 ? mandarin.slice(1).join(" / ") : species.names[key];
    if (!name || known.has(same(name))) return [];
    // The Japanese name in katakana, then as registered in Latin letters.
    return [{ language, flag: flagEmoji(country), name: key === "ja" && species.names.jaRomaji ? `${name} (${species.names.jaRomaji})` : name }];
  });
}

/** The page of an official species on Bulbapedia, named after it in English: "Bulbasaur_(Pokémon)". */
function bulbapediaPage(nameEn: string): string {
  return `https://bulbapedia.bulbagarden.net/wiki/${encodeURIComponent(`${nameEn} (Pokémon)`.replace(/ /g, "_"))}`;
}

/**
 * The English name of the sheet. That of an official Pokémon leads to the page of its species on Bulbapedia.
 * Hovered or focused, it shows the names in the other languages, when there are some to show.
 */
function EnglishName({ pokemon, showNames }: { pokemon: PokemonEntry; showNames: boolean }) {
  const names = showNames ? otherNames(pokemon) : [];
  const officialName = pokemon.species?.officialNameEn;
  const page = pokemon.category === "official" && officialName ? bulbapediaPage(officialName) : null;
  const tooltipId = names.length ? "other-names" : undefined;
  // For a Pokémon of the workbook, these are the names of its official species: the tooltip says which one.
  const speciesName = pokemon.category !== "official" && pokemon.species?.officialName !== pokemon.nameFr ? pokemon.species?.officialName : null;
  return (
    <p className="pokemon-name-en">
      <span className="other-names-anchor">
        {page
          ? <a href={page} target="_blank" rel="noreferrer" aria-describedby={tooltipId} title={names.length ? undefined : "Voir sa page sur Bulbapedia"}>{pokemon.nameEn}</a>
          : tooltipId ? <span tabIndex={0} aria-describedby={tooltipId}>{pokemon.nameEn}</span> : pokemon.nameEn}
        {tooltipId && (
          <span className="other-names" role="tooltip" id={tooltipId}>
            {speciesName && <span className="other-names-title">Noms {ofName(speciesName)}</span>}
            {names.map(({ language, flag, name }) => (
              <span className="other-name" key={language}>
                <span className="flag" role="img" aria-label={language} title={language}>{flag}</span> {name}
              </span>
            ))}
          </span>
        )}
      </span>
    </p>
  );
}

/**
 * What the species is in the official games: height, mass, egg groups, sexes, capture rate (for the game
 * master) and whether it is legendary. For a Pokémon of Uneon or Sinnoh, these are the data of the official
 * Pokémon that bears its national number: the sheet says which one. Lines that tell nothing are left out: the
 * egg group "Inconnu", the share of sexes of a Pokémon without sex, "Légendaire : non".
 */
function SpeciesFacts({ pokemon, isMaster }: { pokemon: PokemonEntry; isMaster: boolean }) {
  const { species } = pokemon;
  if (!species) return null;
  const official = pokemon.category === "official";
  const { femaleRatio } = species;
  const facts: Array<[string, ReactNode]> = [];
  if (species.heightCm !== null) facts.push(["Taille", `${species.heightIsMinimum ? "plus de " : ""}${formatHeight(species.heightCm)}`]);
  if (species.massG !== null) facts.push(["Masse", formatMass(species.massG)]);
  const eggGroups = species.eggGroups.filter((group) => group !== "Inconnu");
  if (eggGroups.length) facts.push([eggGroups.length > 1 ? "Groupes d’œuf" : "Groupe d’œuf", eggGroups.join(", ")]);
  if (typeof femaleRatio === "number") {
    // The signs of the sexes say what the shares are.
    facts.push(["Ratio", (
      <span aria-label={`${formatShare(1 - femaleRatio)} de mâles, ${formatShare(femaleRatio)} de femelles`}>
        {femaleRatio < 1 && <>♂️ {formatShare(1 - femaleRatio)}</>}
        {femaleRatio > 0 && femaleRatio < 1 && " · "}
        {femaleRatio > 0 && <>♀️ {formatShare(femaleRatio)}</>}
      </span>
    )]);
  }
  if (isMaster && species.captureRate !== null) facts.push(["Taux de capture", species.captureRate]);
  // Where the games let one get it, region by region (Poképédia): for the official Pokémon only.
  if (official && pokemon.regions?.length) facts.push([pokemon.regions.length > 1 ? "Régions" : "Région", pokemon.regions.join(", ")]);
  if (!facts.length && !species.legendary) return null;

  return (
    <section className="pokemon-species" aria-labelledby="species-title">
      <h3 id="species-title">{official ? "Caractéristiques" : "Espèce officielle"}</h3>
      {!official && <p className="pokemon-species-source">D’après {species.officialName} ({species.officialId}), dans les jeux officiels.</p>}
      {facts.length > 0 && (
        <dl>
          {facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
      )}
      {species.legendary && <p className="pokemon-legendary">Légendaire</p>}
    </section>
  );
}

/** One Pokémon of an evolution chain, with those it evolves into and how. */
interface EvolutionNode {
  name: string;
  entry: PokemonEntry | null;
  children: Array<{ condition: string | null; node: EvolutionNode }>;
}

const PRE_EVOLUTIONS = new Map<number, number>(
  Object.entries(EVOLUTIONS).flatMap(([from, targets]) => targets.map((target): [number, number] => [target, Number(from)])),
);

/** The national number of a species of the workbook ("25"), or null for a form ("M6", "25A") and the others. */
function speciesNumber(pokemon: PokemonEntry): number | null {
  const parsed = parseSourceId(pokemon.sourceId);
  return parsed && !parsed.prefix && !parsed.suffix ? parsed.national : null;
}

/** What a game master, or the site, set a Pokémon to evolve into, in place of what the data says; null when unchanged. */
function overriddenSteps(entry: PokemonEntry | null): Array<{ condition: string | null; id: string }> | null {
  return entry?.evolutions?.map((evolution) => ({ condition: writtenCondition(evolution), id: evolution.to })) ?? null;
}

/** Whether a chain shows a Pokémon. */
function chainHas(node: EvolutionNode, pokemon: PokemonEntry): boolean {
  return node.entry === pokemon || node.children.some((child) => chainHas(child.node, pokemon));
}

/**
 * The evolution chain of a Pokémon, from its first stage, among `relatives` (the Pokémon of its tab). An official
 * Pokémon says what it evolves into; a Pokémon of the workbook only how, so its chain follows the national numbers
 * of the official games, and each step says how it evolves in Uneon. What a game master, or the site, changed comes
 * first: a Pokémon then evolves into what they wrote, and nothing else.
 */
function evolutionTree(pokemon: PokemonEntry, relatives: PokemonEntry[]): EvolutionNode | null {
  const byId = new Map(relatives.map((entry) => [entry.id, entry]));
  byId.set(pokemon.id, pokemon);
  // The Pokémon a change says evolves into this one.
  const changedParent = (entry: PokemonEntry) =>
    relatives.find((other) => other.id !== entry.id && overriddenSteps(other)?.some((step) => step.id === entry.id));
  const leaf = (name: string): EvolutionNode => ({ name, entry: null, children: [] });
  /** The chain from `root`, but from the Pokémon itself when a change took it out of that chain. */
  const fromRoot = (root: PokemonEntry, build: (entry: PokemonEntry) => EvolutionNode) => {
    const tree = build(root);
    return chainHas(tree, pokemon) ? tree : build(pokemon);
  };
  /** Ten steps back at most: no chain is that long, and a loop in the data stops there. */
  const rootOf = (parentOf: (entry: PokemonEntry) => PokemonEntry | undefined) => {
    let root = pokemon;
    for (let steps = 0, parent = parentOf(root); parent && parent !== pokemon && steps < 10; steps += 1, parent = parentOf(root)) root = parent;
    return root;
  };
  if (pokemon.category === "official") {
    const byName = new Map(relatives.map((entry) => [entry.nameFr, entry]));
    const parentOf = (entry: PokemonEntry) => changedParent(entry)
      ?? relatives.find((other) => !overriddenSteps(other) && evolutionSteps(other.evolution).some((step) => step.name === entry.nameFr));
    const visited = new Set<string>();
    const build = (entry: PokemonEntry): EvolutionNode => {
      visited.add(entry.nameFr);
      const changed = overriddenSteps(entry);
      const steps = changed
        ? changed.map((step) => ({ condition: step.condition, target: byId.get(step.id) ?? null, name: byId.get(step.id)?.nameFr ?? step.id }))
        : evolutionSteps(entry.evolution).map((step) => ({ condition: step.condition, target: byName.get(step.name) ?? null, name: step.name }));
      return {
        name: entry.nameFr,
        entry,
        children: steps.filter((step) => !visited.has(step.name))
          .map((step) => ({ condition: step.condition, node: step.target ? build(step.target) : (visited.add(step.name), leaf(step.name)) })),
      };
    };
    return fromRoot(rootOf(parentOf), build);
  }
  const number = speciesNumber(pokemon);
  if (number === null && !overriddenSteps(pokemon) && !changedParent(pokemon)) return null;
  const byNumber = new Map<number, PokemonEntry>();
  for (const entry of relatives) {
    const own = speciesNumber(entry);
    if (own !== null && !byNumber.has(own)) byNumber.set(own, entry);
  }
  if (number !== null) byNumber.set(number, pokemon);
  const parentOf = (entry: PokemonEntry) => {
    const changed = changedParent(entry);
    if (changed) return changed;
    const national = speciesNumber(entry);
    const parent = national === null ? undefined : byNumber.get(PRE_EVOLUTIONS.get(national) ?? -1);
    // A Pokémon a change made evolve into others no longer evolves into this one.
    return parent && !overriddenSteps(parent) ? parent : undefined;
  };
  const visited = new Set<PokemonEntry>();
  const build = (entry: PokemonEntry): EvolutionNode => {
    visited.add(entry);
    const changed = overriddenSteps(entry);
    if (changed) {
      return {
        name: entry.nameFr,
        entry,
        children: changed.flatMap((step) => {
          const target = byId.get(step.id);
          return target && visited.has(target) ? [] : [{ condition: step.condition, node: target ? build(target) : leaf(step.id) }];
        }),
      };
    }
    const national = speciesNumber(entry);
    const targets = national === null ? [] : (EVOLUTIONS[String(national)] ?? [])
      .map((target) => byNumber.get(target))
      .filter((target): target is PokemonEntry => target !== undefined && !visited.has(target));
    return {
      name: entry.nameFr,
      entry,
      // How it evolves in Uneon, written once for all the Pokémon it may evolve into.
      children: targets.map((target) => ({ condition: targets.length === 1 ? entry.evolution : null, node: build(target) })),
    };
  };
  return fromRoot(rootOf(parentOf), build);
}

/**
 * The evolution chain of the sheet, laid out the same in the sheet of each of its Pokémon: each stage in a box, the
 * arrow between two with how it evolves under it. Only the Pokémon of the sheet stands out; a click on another one
 * opens its sheet.
 */
function EvolutionChain({ tree, current, onSelect }: { tree: EvolutionNode; current: PokemonEntry; onSelect: (pokemon: PokemonEntry) => void }) {
  const node = (item: EvolutionNode): ReactNode => (
    <span className="evolution-step">
      {item.entry === current
        ? <strong className="evolution-stage evolution-current" aria-current="true">{item.name}</strong>
        : item.entry
          ? <button type="button" className="evolution-stage evolution-link" onClick={() => onSelect(item.entry!)}>{item.name}</button>
          : <span className="evolution-stage">{item.name}</span>}
      {item.children.length === 1 && step(item.children[0])}
      {item.children.length > 1 && (
        <span className="evolution-branches">
          {item.children.map((child) => <span key={child.node.name} className="evolution-branch">{step(child)}</span>)}
        </span>
      )}
    </span>
  );
  const step = ({ condition, node: child }: EvolutionNode["children"][number]): ReactNode => (
    <>
      <span className="evolution-arrow" aria-label={condition ? `évolue (${condition}) en` : "évolue en"}>
        <span aria-hidden="true">→</span>
        {condition && <small aria-hidden="true">{condition}</small>}
      </span>
      {node(child)}
    </>
  );
  return <div className="evolution-chain">{node(tree)}</div>;
}

/** The Pokémon as one of its other forms: what that form changes, the rest as the main form. */
function withForm(pokemon: PokemonEntry, form: PokemonForm | undefined): PokemonEntry {
  if (!form) return pokemon;
  const pick = <T,>(value: T | undefined, fallback: T): T => value === undefined ? fallback : value;
  return {
    ...pokemon,
    types: form.types ?? pokemon.types,
    ability: pick(form.ability, pokemon.ability),
    hiddenAbility: pick(form.hiddenAbility, pokemon.hiddenAbility),
    baseStats: pick(form.baseStats, pokemon.baseStats),
    // A form has only the artworks of Poképédia: not those of the Drive drawn for the main form (Arceus).
    images: { ...pokemon.images, drive: null, shinyDrive: null, wiki: form.wiki, shinyWiki: form.shinyWiki },
    ...(pokemon.species ? {
      species: { ...pokemon.species, heightCm: pick(form.heightCm, pokemon.species.heightCm), massG: pick(form.massG, pokemon.species.massG) },
    } : {}),
  };
}

/**
 * For the game master: which way the main artwork faces. A click turns it round, which is saved at once and
 * for everyone (see src/artworkDirections.ts).
 */
function DirectionToggle({ pokemon }: { pokemon: PokemonEntry }) {
  const { facesRight, checked } = useArtworkDirection(pokemon);
  const side = facesRight ? "droite" : "gauche";
  return (
    <button
      type="button"
      className={`artwork-toggle direction-toggle${checked ? "" : " unchecked"}`}
      aria-label={`Sens de l’illustration : vers la ${side}${checked ? "" : " (non vérifié)"}. Inverser`}
      title={`L’illustration principale regarde vers la ${side}${checked ? "" : " (sens non vérifié)"}. Cliquer pour inverser.`}
      onClick={() => turnArtwork(pokemon)}
    >
      {facesRight ? "➡️" : "⬅️"}
    </button>
  );
}

function TypeIcons({ types, isMaster, className, round = false }: {
  types: string[];
  isMaster: boolean;
  className?: string;
  /** The round logos of the types, in a row too narrow for the usual pictures. */
  round?: boolean;
}) {
  const accessibleTypes = types.map((type) => getTypeLabel(type, isMaster)).join(", ");
  return (
    <span className={`pokemon-type-tags${className ? ` ${className}` : ""}`} aria-label={`Types : ${accessibleTypes}`}>
      {types.map((type) => <TypeIcon key={type} type={type} isMaster={isMaster} round={round} />)}
    </span>
  );
}

/**
 * Shows the first of `texts` that fits in the width left on its line, or nothing when none does.
 * The stylesheet does the choosing (`.fitting-text`), so list them from the longest to the shortest.
 * Screen readers only get the first one.
 */
function FittingText({ texts, nested = false }: { texts: string[]; nested?: boolean }) {
  const [text, ...shorter] = texts;
  return (
    <span className="fitting-text" aria-hidden={nested || undefined}>
      {text !== undefined && <><span>{text}</span><FittingText texts={shorter} nested /></>}
    </span>
  );
}

/**
 * The Poké Ball next to the name (questionnaires 70 to 76): red with ✓ while the character (or one of the account) has
 * the Pokémon, which a click does not take away; otherwise a click marks it as wanted, blue with a small heart, and
 * gives it back its colour before (grey, candy pink for one owned before, green for one seen). Stars: it had a shiny one.
 */
function PokedexMark({ pokemon, state, shiny = false }: { pokemon: PokemonEntry; state: MarkState; shiny?: boolean }) {
  const toggle = useContext(WantedToggle);
  const stars = shiny ? <span className="capture-stars" aria-hidden="true">✨</span> : null;
  if (state === "owned") {
    return (
      <span
        className="capture-toggle"
        data-state="owned"
        role="img"
        aria-label={`Possédé${shiny ? ", chromatique" : ""} : ${pokemon.nameFr}`}
        title={`Possédé par un de vos personnages${shiny ? " (chromatique)" : ""}`}
      >
        <BallSymbol state="owned" />
        {stars}
      </span>
    );
  }
  const wanted = state === "wanted";
  const title = wanted ? "Voulu (cliquer pour annuler)"
    : state === "previous" ? "Possédé précédemment (cliquer pour le marquer comme voulu)"
    : state === "seen" ? "Vu (cliquer pour le marquer comme voulu)"
    : "Marquer comme voulu";
  return (
    <button
      type="button"
      className="capture-toggle"
      data-state={state}
      aria-label={`Voulu : ${pokemon.nameFr}`}
      aria-pressed={wanted}
      title={`${title}${shiny ? " — chromatique" : ""}`}
      onClick={() => toggle(pokemon.id)}
    >
      <BallSymbol state={state} />
      {stars}
    </button>
  );
}

/** The Poké Ball of a state and its symbol, drawn alone. */
function BallSymbol({ state }: { state: MarkState }) {
  return (
    <>
      <img src={captureIcon} alt="" />
      {state === "owned" && <span className="capture-symbol" aria-hidden="true">✓</span>}
      {state === "wanted" && <span className="capture-symbol" aria-hidden="true">♥</span>}
      {/* Drawn (demand of 27/12/2026): a ✓ and its ring in short dots, an eye that reads at this size. */}
      {state === "previous" && (
        <span className="capture-symbol capture-symbol-previous" aria-hidden="true">
          <svg viewBox="0 0 12 12"><circle cx="6" cy="6" r="5.2" fill="none" stroke="currentColor" strokeWidth="1" strokeDasharray="1.3 1.1" /><path d="M3.4 6.3l1.8 1.8 3.6-3.8" fill="none" stroke="currentColor" strokeWidth="1.3" strokeDasharray="1.2 .8" strokeLinecap="round" /></svg>
        </span>
      )}
      {state === "seen" && (
        <span className="capture-symbol capture-symbol-seen" aria-hidden="true">
          <svg viewBox="0 0 12 12"><path d="M1.3 6C2.6 3.6 4.2 2.7 6 2.7S9.4 3.6 10.7 6C9.4 8.4 7.8 9.3 6 9.3S2.6 8.4 1.3 6Z" fill="none" stroke="currentColor" strokeWidth="1.1" /><circle cx="6" cy="6" r="1.9" fill="currentColor" /><circle cx="6.6" cy="5.4" r=".55" fill="var(--field)" /></svg>
        </span>
      )}
    </>
  );
}

/** The Poké Ball of a choice of the filter « Possession », at the left of its name (demand of 27/12/2026). */
function FilterBall({ state }: { state: MarkState }) {
  return <span className="capture-toggle capture-legend" data-state={state} aria-hidden="true"><BallSymbol state={state} /></span>;
}

/** One Pokémon of a list. A click anywhere on the row opens its sheet, except on the capture logo. */
const PokemonRow = memo(function PokemonRow({
  pokemon,
  details,
  title,
  selected,
  mark,
  shiny,
  typesKnown,
  isMaster,
  artworkWidth,
  roundTypes = false,
  onSelect,
}: {
  pokemon: PokemonEntry;
  /** What follows the French name. */
  details: string;
  title?: string;
  selected: boolean;
  mark: MarkState;
  /** It had a shiny one: stars on its Poké Ball. */
  shiny: boolean;
  /** A character of the account has it, or had it: its types are known. */
  typesKnown: boolean;
  isMaster: boolean;
  /** Width of the artwork in pixels, or null when the spoiler mode hides it. */
  artworkWidth: number | null;
  /** The round logos of the types: the row is too narrow for the usual pictures (`listTypeLayout`). */
  roundTypes?: boolean;
  onSelect: (pokemon: PokemonEntry) => void;
}) {
  // The mode « Emoji »: the emoji of the Pokémon stands for its artwork, and one that no character of the account has
  // (its ball is not red) shows neither its types nor their colours around its row (decision of 26/12/2026); nor one
  // that no character had before (pink).
  const emojiMode = artworkWidth === null;
  const typesShown = !emojiMode || typesKnown;
  return (
    <div
      className={`pokemon-row${typesShown ? " type-frame" : ""}${selected ? " selected" : ""}${emojiMode ? " without-art" : ""}`}
      style={typesShown ? typeFrame(pokemon.types) : undefined}
      title={title}
    >
      {emojiMode
        ? <span className="pokemon-list-emoji" aria-hidden="true">{pokemon.emoji ?? "❔"}</span>
        : <PokemonArtwork pokemon={pokemon} className="pokemon-list-art" lazy thumbnail={artworkWidth} />}
      <PokedexMark pokemon={pokemon} state={mark} shiny={shiny} />
      <button className="pokemon-row-open" type="button" aria-current={selected || undefined} onClick={() => onSelect(pokemon)}>
        <span className="pokemon-list-name">
          <strong>{pokemon.nameFr}</strong>
          <small>{details}</small>
        </span>
      </button>
      {typesShown && <TypeIcons types={pokemon.types} isMaster={isMaster} round={roundTypes} />}
    </div>
  );
});

/**
 * The forms of the sheet, in the order of the list: the main one first, but for Zarbi, whose letters come in the
 * order of the alphabet ("F" among them), then "!" and "?".
 */
function formOptions(entry: PokemonEntry): Array<{ index: number; name: string }> {
  const options = [
    { index: 0, name: entry.formName ?? "Forme de base" },
    ...(entry.forms ?? []).map((form, index) => ({ index: index + 1, name: form.name })),
  ];
  if (entry.category !== "official" || speciesNumber(entry) !== 201) return options;
  const letter = (name: string) => name.replace(/^Zarbi /, "");
  const rank = (name: string) => /^[A-Z]$/.test(letter(name)) ? letter(name).charCodeAt(0) : letter(name) === "!" ? 1000 : 1001;
  return options.sort((a, b) => rank(a.name) - rank(b.name));
}

function PokemonDetails({
  pokemon: entry,
  isMaster,
  postGame = false,
  emojiMode = false,
  mark,
  markShiny = false,
  formIndex,
  onFormChange,
  relatives,
  onSelect,
  onArtwork,
}: {
  pokemon: PokemonEntry | null;
  isMaster: boolean;
  /** A table of the player is over: the encounters of after the game are shown (questionnaire 138). */
  postGame?: boolean;
  /** The mode spoiler « Emoji »: the map shows the emoji of the Pokémon rather than its artwork. */
  emojiMode?: boolean;
  mark: MarkState;
  /** It had a shiny one: stars on its Poké Ball. */
  markShiny?: boolean;
  /** The form shown: 0 for the main one, otherwise one more than its place in `pokemon.forms`. */
  formIndex: number;
  onFormChange: (index: number) => void;
  /** The Pokémon of its tab, among which its evolution chain is drawn. */
  relatives: PokemonEntry[];
  onSelect: (pokemon: PokemonEntry) => void;
  /** The artwork shown changed: the map of the list draws that one (demand of 27/12/2026). */
  onArtwork?: (id: string, shown: ShownArtwork) => void;
}) {
  const [level, setLevel] = useState(5);
  const [levelInput, setLevelInput] = useState("5");
  const [shiny, setShiny] = useState(false);
  // "base", "a" (attacking) or the letter of another artwork: see src/components/artworkPoses.ts.
  const [pose, setPose] = useState("base");
  // The artwork shown large over the page, after a click on it.
  const [zoomed, setZoomed] = useState(false);
  const [map, setMap] = useState(false);
  const closeMap = useCallback(() => setMap(false), []);
  const { phobias, statsView } = useUserData();
  const shownForm = entry ? withForm(entry, entry.forms?.[formIndex - 1]) : null;
  const shownVariant = shownForm ? resolveArtwork(shownForm, pose, shiny).variant : null;
  useEffect(() => {
    if (entry && shownForm && shownVariant) onArtwork?.(entry.id, { pokemon: shownForm, variant: shownVariant });
    // The form is known by its place: withForm gives a new object at each drawing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entry, formIndex, shownVariant, onArtwork]);

  useEffect(() => {
    if (!zoomed) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setZoomed(false); };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [zoomed]);

  function updateLevel(value: number) {
    const nextLevel = Math.min(100, Math.max(1, Math.round(value)));
    setLevel(nextLevel);
    setLevelInput(String(nextLevel));
  }

  if (!entry) return <p className="empty">Sélectionne un Pokémon pour consulter sa fiche.</p>;

  // The sheet tells of the form chosen; the capture and the direction of the artwork are those of the Pokémon.
  const pokemon = withForm(entry, entry.forms?.[formIndex - 1]);
  const artwork = resolveArtwork(pokemon, pose, shiny);
  const sexes = sexPoses(pokemon);
  const others = otherPoses(pokemon);
  // While Métamorph looks like another Pokémon, only the attacking artwork of that appearance is offered.
  const appearance = poseAppearance(pokemon, pose);
  const attacks = attackPoses(pokemon, pose);
  const shownLabel = poseLabel(pokemon, artwork.pose);
  const mainSex = baseSex(pokemon);
  // The sex of the artwork shown; the attacking and special artworks are those of the main sex.
  const shownSex = pose === "m" || pose === "f" ? pose : mainSex;
  const nextSex = nextPose(pose, sexes);
  const nextSexLabel = nextSex === "m" || nextSex === "f" ? sexLabel(nextSex) : mainSex ? sexLabel(mainSex) : "principale";
  const source = artworkSource(pokemon, artwork.pose, artwork.shiny);
  const relations = getTypeMatchups(pokemon.types);
  const habitats = habitatLines(pokemon, isMaster, postGame);
  const statsAtLevel = pokemon.baseStats ? calculateStats(pokemon.baseStats, level) : null;
  const official = pokemon.category === "official";
  const zoomable = !isPhobic(pokemon, phobias);
  const evolutions = evolutionTree(entry, relatives);
  const chainShown = evolutions !== null && evolutions.children.length > 0;

  return (
    <>
      <div className="pokemon-detail-intro">
      <div className="pokemon-detail-figure">
      {/* A click shows it large; on a phobic Pokémon, the click blurs or clears it instead. */}
      <div
        className={`pokemon-detail-art-wrap${pokemon.id === "U487O+890" ? " transparent-art" : ""}${zoomable ? " zoomable" : ""}`}
        {...(zoomable ? {
          role: "button",
          tabIndex: 0,
          "aria-label": `Agrandir l’illustration ${ofName(pokemon.nameFr)}`,
          title: "Agrandir",
          onClick: () => setZoomed(true),
          onKeyDown: (event: React.KeyboardEvent) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setZoomed(true); } },
        } : {})}
      >
        <PokemonArtwork pokemon={pokemon} className="pokemon-detail-art" variant={artwork.variant} />
      </div>
      {zoomed && (
        <div className="artwork-zoom" role="dialog" aria-modal="true" aria-label={`Illustration ${ofName(pokemon.nameFr)}`} onClick={() => setZoomed(false)}>
          <LargePokemon pokemon={pokemon} variant={artwork.variant} />
        </div>
      )}
      <div className="artwork-toggles">
        {/* As the appearances of Métamorph: the other forms of an official Pokémon, each with its own data. */}
        {/* Few forms: their pictures (exactly ten: the nine not shown); many (Zarbi, Prismillon): a list. */}
        {entry.forms && entry.forms.length > 0 && formOptions(entry).length <= 10 && (
          <div className={`form-thumbnails${formOptions(entry).length === 10 ? " form-thumbnails-nine" : ""}`} role="group" aria-label="Forme">
            {formOptions(entry).filter(({ index }) => formOptions(entry).length < 10 || index !== formIndex).map(({ index, name }) => (
              <button
                key={index}
                type="button"
                aria-label={name}
                aria-pressed={formIndex === index}
                onClick={() => { onFormChange(index); setPose("base"); }}
              >
                <PokemonArtwork pokemon={withForm(entry, entry.forms?.[index - 1])} thumbnail={40} interactive={false} />
                <span>{name}</span>
              </button>
            ))}
          </div>
        )}
        {entry.forms && entry.forms.length > 0 && formOptions(entry).length > 10 && (
          <select
            className="artwork-select form-select"
            aria-label="Forme"
            value={formIndex}
            onChange={(event) => {
              onFormChange(Number(event.target.value));
              setPose("base");
            }}
          >
            {formOptions(entry).map(({ index, name }) => <option key={index} value={index}>{name}</option>)}
          </select>
        )}
        {hasShinyArtwork(pokemon) && (
          <button
            type="button"
            className="artwork-toggle"
            aria-label="Version chromatique"
            aria-pressed={shiny}
            onClick={() => setShiny((current) => !current)}
          >
            🌟
          </button>
        )}
        {attacks.length > 0 && (
          <button
            type="button"
            className="artwork-toggle"
            aria-label="Version attaquante"
            aria-pressed={attacks.includes(pose)}
            title={attacks.length > 1 && attacks.includes(pose) ? `Version attaquante ${attacks.indexOf(pose) + 1} sur ${attacks.length}` : "Version attaquante"}
            onClick={() => setPose((current) => nextPose(current, attackPoses(pokemon, current), poseAppearance(pokemon, current) ?? "base"))}
          >
            A
          </button>
        )}
        {sexes.length > 0 && (
          <button
            type="button"
            className="artwork-toggle sex-toggle"
            aria-label={`Afficher l’illustration ${nextSexLabel}`}
            title={shownSex ? `Illustration ${sexLabel(shownSex)}` : "Illustration mâle ou femelle"}
            onClick={() => setPose(nextSex)}
          >
            {/* The sign of the sex shown; a click shows the other one. */}
            <span aria-hidden="true">{shownSex === "f" ? "♀️" : "♂️"}</span>
          </button>
        )}
        {others.length > 3 && (
          <select
            className="artwork-select"
            aria-label="Autre illustration"
            value={others.includes(pose) ? pose : appearance ?? "base"}
            onChange={(event) => setPose(event.target.value)}
          >
            <option value="base">Autre illustration…</option>
            {others.map((other) => <option key={other} value={other}>{poseLabel(pokemon, other) ?? other}</option>)}
          </select>
        )}
        {others.length > 0 && others.length <= 3 && (
          <button
            type="button"
            className="artwork-toggle"
            aria-label="Autre illustration"
            aria-pressed={others.includes(pose)}
            title={others.includes(pose) ? `Autre illustration ${others.indexOf(pose) + 1} sur ${others.length}` : "Autre illustration"}
            onClick={() => setPose((current) => nextPose(current, others))}
          >
            Autre
          </button>
        )}
        {isMaster && <DirectionToggle pokemon={entry} />}
      </div>
      {shownLabel && <p className="artwork-caption">Illustration : {shownLabel}</p>}
      {artwork.notice && <p className="artwork-unavailable">{artwork.notice}</p>}
      </div>
      {/* "Pokémon officiel · 0001 · 🐸 · " then the capture logo. The identifiers are for the game master only. */}
      <p className="eyebrow pokemon-detail-eyebrow">
        <span>
          {official
            ? "Pokémon officiel"
            : pokemon.category === "sinnoh" ? "Pokémon de Sinnoh" : pokemon.category === "custom" ? "Pokémon personnalisé" : "Pokémon d’Uneon"}
          {isMaster && ` · ${pokemon.id}`}
          {pokemon.emoji && <> · <span className="pokemon-emoji" aria-hidden="true">{pokemon.emoji}</span></>}
          {" ·"}
        </span>
        <PokedexMark pokemon={entry} state={mark} shiny={markShiny} />
      </p>
      <h2>
        {/* The name of an official Pokémon leads to its page; another one to where the artwork shown comes from. */}
        {pokemon.page
          ? <a href={pokemon.page} target="_blank" rel="noreferrer" title="Voir sa page sur Poképédia">{pokemon.nameFr}</a>
          : source ? <a href={source} target="_blank" rel="noreferrer" title="Voir l’illustration d’origine">{pokemon.nameFr}</a> : pokemon.nameFr}
      </h2>
      <div className="pokemon-detail-name-meta">
        {/* The names in the other languages: those of an official Pokémon for everyone, the others for the game master. */}
        {pokemon.nameEn && <EnglishName pokemon={pokemon} showNames={official || isMaster} />}
        <TypeIcons types={pokemon.types} isMaster={isMaster} className="detail-types" />
      </div>
      {pokemon.ability && (
        <p>
          <b>Talent :</b> <Talents value={pokemon.ability} />
          {pokemon.hiddenAbility && <> · <b>Talent caché :</b> <Talents value={pokemon.hiddenAbility} /></>}
          {isMaster && pokemon.starterAbility && <> · <b>Si Pokémon de départ :</b> <Talents value={pokemon.starterAbility} /></>}
        </p>
      )}
      {!pokemon.ability && isMaster && pokemon.starterAbility && <p><b>Si Pokémon de départ :</b> <Talents value={pokemon.starterAbility} /></p>}
      {chainShown
        ? <div className="pokemon-evolution"><b>Évolution :</b><EvolutionChain tree={evolutions} current={entry} onSelect={onSelect} /></div>
        : entry.evolutions
          // A game master, or the site, took its evolutions away.
          ? entry.evolutions.length === 0 && <p><b>Évolution :</b> n’évolue pas.</p>
          : pokemon.evolution && <p><b>Évolution :</b> {pokemon.evolution}</p>}
      {pokemon.movement && <p><b>Déplacement :</b> {pokemon.movement}</p>}
      {pokemon.description && <p><b>Information :</b> {pokemon.description}</p>}
      </div>
      {habitats.length > 0 && (
        <section className="pokemon-habitats" aria-labelledby="habitat-title">
          <div className="pokemon-habitats-heading">
            <h3 id="habitat-title">Habitats</h3>
            {/* The map of the region: the zones where it lives in colour, with its emoji or artwork (questionnaire 138). */}
            {livesOnMap([pokemon], isMaster, postGame) && (
              <button
                type="button"
                className="icon-button map-button"
                aria-label={`Voir sur la carte où vit ${pokemon.nameFr}`}
                title="Voir sur la carte"
                onClick={() => setMap(true)}
              >
                🗺️
              </button>
            )}
          </div>
          {map && (
            <PokedexMap pokemon={[pokemon]} focus={pokemon} focusArt={{ pokemon, variant: artwork.variant }} isMaster={isMaster} postGame={postGame} emojiMode={emojiMode} label={`où vit ${pokemon.nameFr}`} onClose={closeMap} />
          )}
          <ul>{habitats.map((habitat) => (
            <li key={habitat}>
              {habitatEmoji(habitat) && <span aria-hidden="true">{habitatEmoji(habitat)} </span>}
              {habitat}
            </li>
          ))}</ul>
        </section>
      )}
      <section className="pokemon-matchups" aria-labelledby="matchups-title">
        <h3 id="matchups-title">Faiblesses, résistances et immunités</h3>
        {([
          ["Faiblesses", relations.weaknesses],
          ["Résistances", relations.resistances],
          ["Immunités", relations.immunities],
        ] as const).filter(([, matchups]) => matchups.length > 0).map(([label, matchups]) => (
          <div className="pokemon-matchup-row" key={label}>
            <b>{label}</b>
            <span className="pokemon-matchup-icons" aria-label={`${label} : ${matchups.map(({ type }) => getTypeLabel(type, isMaster)).join(", ")}`}>
              {matchups.map(({ type, multiplier }) => (
                <span className="pokemon-matchup" key={type} title={`${getTypeLabel(type, isMaster)} ×${String(multiplier).replace(".", ",")}`}>
                  <TypeIcon type={type} isMaster={isMaster} />
                  {multiplier !== 0 && <small>×{String(multiplier).replace(".", ",")}</small>}
                </span>
              ))}
            </span>
          </div>
        ))}
      </section>
      {/* What an official Pokémon is, for everyone; what the species of another Pokémon is, for the game master. */}
      {(official || isMaster) && <SpeciesFacts pokemon={pokemon} isMaster={isMaster} />}
      {isMaster && (
        <section className="pokemon-stats" aria-labelledby="stats-title">
          <div className="pokemon-stats-heading">
            <h3 id="stats-title">Statistiques de base</h3>
            <button
              type="button"
              className="secondary stats-view-toggle"
              aria-label={statsView === "radar" ? "Afficher les statistiques en barres" : "Afficher les statistiques en radar"}
              title={statsView === "radar" ? "Afficher en barres" : "Afficher en radar"}
              onClick={() => setStatsView(statsView === "radar" ? "bars" : "radar")}
            >
              <span aria-hidden="true">{statsView === "radar" ? "📊" : "🕸️"}</span>
            </button>
          </div>
          {pokemon.baseStats && statsAtLevel ? (
            <>
              <div className="pokemon-level-control">
                <label htmlFor="pokemon-level">Niveau :</label>
                <input
                  id="pokemon-level"
                  type="number"
                  min="1"
                  max="100"
                  step="1"
                  value={levelInput}
                  onChange={(event) => {
                    const value = event.target.value;
                    setLevelInput(value);
                    if (value === "") return;
                    const numericValue = Number(value);
                    if (Number.isFinite(numericValue)) updateLevel(numericValue);
                  }}
                  onBlur={() => { if (levelInput === "") setLevelInput(String(level)); }}
                />
                <input
                  type="range"
                  min="1"
                  max="100"
                  step="1"
                  value={level}
                  aria-label="Niveau avec le curseur"
                  onChange={(event) => updateLevel(Number(event.target.value))}
                />
              </div>
              {statsView === "radar" && <StatsRadar stats={pokemon.baseStats} max={pokemon.nameFr === "Cadavroc" ? 320 : MAX_BASE_STAT} />}
              {pokemon.baseStats.map((value, index) => (
                <div className="pokemon-stat" key={STAT_LABELS[index]}>
                  <span>{STAT_LABELS[index]}</span>
                  <b>{value}</b>
                  {statsView !== "radar" && <span className="pokemon-stat-bar"><i style={{ width: `${Math.min(100, value / (pokemon.nameFr === "Cadavroc" ? 320 : MAX_BASE_STAT) * 100)}%` }} /></span>}
                  <strong className="pokemon-level-stat" aria-label={`${STAT_LABELS[index]} au niveau ${level}`}>{statsAtLevel[index]}</strong>
                </div>
              ))}
            </>
          ) : <p>Statistiques de cette forme non renseignées.</p>}
        </section>
      )}
      {/* A game master proposes a change of the species for the whole site: of the Pokémon itself, not of a form of it. */}
      {isMaster && formIndex === 0 && <SpeciesChangeProposal key={entry.id} pokemon={entry} />}
    </>
  );
}

export default function PokedexScreen({
  onBack, backLabel = "Retour aux tables", isMaster = false, owned = NO_POKEMON, initialPokemonId, initialZone, adapter, characters = NO_CHARACTERS,
  initialCharacterId = null, pick, postGame = false,
}: {
  onBack: () => void;
  /** Where the button ↩️ leads: the tables, or the character sheet the Pokédex was opened from. */
  backLabel?: string;
  isMaster?: boolean;
  /** The Pokémon of the characters of the account: « possédés », their Poké Ball red. */
  owned?: ReadonlySet<string>;
  /** Opened from a character sheet: on the sheet of this Pokémon, in its tab (questionnaire 111). */
  initialPokemonId?: string;
  /** Opened from the map of the Smartphone: on the Pokémon of this habitat only, by its name (questionnaire 119). */
  initialZone?: string;
  /** The base, for the Pokédex of each character (migration 0011, questionnaires 70 to 76). */
  adapter?: Pick<GameAdapter, "loadPokedex" | "setPokedexWanted">;
  /** The characters of the account (not its NPCs): each has a Pokédex of its own. */
  characters?: ReadonlyArray<{ id: string; name: string }>;
  /** The Pokédex shown first: that of the character of the sheet, or of the active one of the table it was opened from. */
  initialCharacterId?: string | null;
  /** Opened to choose a Pokémon (the test fight, 📕): the one shown is chosen with a button of the header. */
  pick?: { onPick: (pokemon: PokemonEntry) => void; allows?: (pokemon: PokemonEntry) => boolean; refused?: string };
  /** A table of the user is over (« Partie terminée », questionnaire 138): its players see the encounters of after the game. */
  postGame?: boolean;
}) {
  // Only a game master may switch between both views; anyone else stays in the player view.
  const [masterChoice, setMasterChoice] = useState<boolean | null>(null);
  const masterView = isMaster && (masterChoice ?? true);
  const afterGame = !masterView && postGame;
  const { spoilers, wanted, phobias, pokedexColumns } = useUserData();
  // The widths of the columns while a line is dragged; then those saved for the user (demand of 27/12/2026).
  const [draggedColumns, setDraggedColumns] = useState<PokedexColumns | null>(null);
  const columns = draggedColumns ?? pokedexColumns ?? DEFAULT_COLUMNS;
  const layoutRef = useRef<HTMLDivElement>(null);
  const dragStart = useRef<number[]>([]);
  // The Pokédex of each character (migration 0011): read once; without it (base not up to date, no character), the
  // Poké Balls say what the account owns and wants, as before.
  const [characterMarks, setCharacterMarks] = useState<Record<string, CharacterMark[]> | null>(null);
  const [pokedexOf, setPokedexOf] = useState<string>(
    () => initialCharacterId && characters.some((character) => character.id === initialCharacterId) ? initialCharacterId : "all");
  const hasCharacters = characters.length > 0;
  const readMarks = useCallback(() => {
    if (!adapter || !hasCharacters) return () => undefined;
    let current = true;
    adapter.loadPokedex().then((found) => { if (current) setCharacterMarks(found); }, () => undefined);
    return () => { current = false; };
  }, [adapter, hasCharacters]);
  useEffect(() => readMarks(), [readMarks]);
  const marks = hasCharacters ? characterMarks : null;
  // A character who has not seen anything yet has a Pokédex too, empty.
  const shownPokedex = marks && characters.some((character) => character.id === pokedexOf) ? pokedexOf : "all";
  /** The marks of each species in the Pokédex shown; together, those of every character add up. */
  const speciesMarks = useMemo(() => {
    const found = new Map<string, SpeciesMarks>();
    if (!marks) return found;
    const none = { seen: false, owned: false, current: false, shiny: false, wanted: false };
    for (const [characterId, list] of Object.entries(marks)) {
      if (shownPokedex !== "all" && characterId !== shownPokedex) continue;
      for (const mark of list) {
        const was = found.get(mark.pokemonId);
        found.set(mark.pokemonId, was
          ? { seen: was.seen || mark.seen, owned: was.owned || mark.owned, current: was.current || mark.current, shiny: was.shiny || mark.shiny, wanted: was.wanted || mark.wanted }
          : { seen: mark.seen, owned: mark.owned, current: mark.current, shiny: mark.shiny, wanted: mark.wanted });
      }
    }
    return found;
  }, [marks, shownPokedex]);
  const markOf = useCallback((pokemonId: string): MarkState => {
    if (!marks) {
      return owned.has(pokemonId) ? "owned" : wanted.has(pokemonId) ? "wanted" : "none";
    }
    const found = speciesMarks.get(pokemonId);
    if (found?.current) return "owned";
    // Every character together: what the account wants too (the characters made later get it).
    if (found?.wanted || (shownPokedex === "all" && wanted.has(pokemonId))) return "wanted";
    return found?.owned ? "previous" : found?.seen ? "seen" : "none";
  }, [marks, speciesMarks, shownPokedex, owned, wanted]);
  const shinyOf = useCallback((pokemonId: string) => speciesMarks.get(pokemonId)?.shiny === true, [speciesMarks]);
  /** Seen in the Pokédex shown: a species owned, even before, counts as seen (questionnaire 75). */
  const seenOf = useCallback((pokemonId: string) => {
    const found = speciesMarks.get(pokemonId);
    return found !== undefined && (found.seen || found.owned);
  }, [speciesMarks]);
  /** The choices of « Possession » a species answers: a Pokémon owned before is « owned » too. */
  const marksOf = useCallback((pokemonId: string): MarkFilter[] => {
    const state = markOf(pokemonId);
    const found = speciesMarks.get(pokemonId);
    const ownedEver = state === "owned" || state === "previous" || found?.owned === true;
    return [
      ...(ownedEver ? ["owned" as const] : ["missing" as const]),
      ...(state === "wanted" || found?.wanted === true ? ["wanted" as const] : []),
      ...(seenOf(pokemonId) ? ["seen" as const] : []),
    ];
  }, [markOf, speciesMarks, seenOf]);
  /** Its types are known: a character of the account has it, or had it. */
  const typesKnownOf = useCallback((pokemonId: string) => owned.has(pokemonId) || speciesMarks.get(pokemonId)?.owned === true, [owned, speciesMarks]);
  /**
   * A click on a Poké Ball: wanted, or no longer, in the Pokédex of the character shown; together, in that of every
   * character and in the list of the account, that the characters made later get.
   */
  const toggleMark = useCallback((pokemonId: string) => {
    if (!adapter || !marks) {
      toggleWanted(pokemonId);
      return;
    }
    const next = markOf(pokemonId) !== "wanted";
    if (shownPokedex === "all" && wanted.has(pokemonId) !== next) toggleWanted(pokemonId);
    setCharacterMarks((current) => current && Object.fromEntries(Object.entries(current).map(([characterId, list]) =>
      [characterId, shownPokedex === "all" || characterId === shownPokedex ? withWanted(list, pokemonId, next) : list])));
    adapter.setPokedexWanted(shownPokedex === "all" ? null : shownPokedex, pokemonId, next).catch(() => { readMarks(); });
  }, [adapter, marks, markOf, shownPokedex, wanted, readMarks]);
  // Until the user chooses: hidden for players, shown for game masters.
  const chosenSpoilers: SpoilerMode = spoilers ?? (isMaster ? "shown" : "hidden");
  // « Affichés » is for the game masters: a player chooses between « cachés » and « vignettes », and one who had
  // chosen « affichés » keeps the artworks of the lists (decision relayed by Doc, questionnaire 54, 26/12/2026).
  const spoilerModes = isMaster ? SPOILER_MODES : SPOILER_MODES.filter(({ mode }) => mode !== "shown");
  const spoilerMode: SpoilerMode = !isMaster && chosenSpoilers === "shown" ? "thumbnails" : chosenSpoilers;
  // "Vignettes" keeps back what "cachés" does, but the artworks of the lists.
  const spoilersHidden = spoilerMode !== "shown";
  const spoilerChoice = spoilerModes.find(({ mode }) => mode === spoilerMode)!;
  const [listArtSize, setListArtSize] = useState(storedListArtSize);
  // Unticked, the families stand together (Pichu before Pikachu); ticked, every list follows the national numbers.
  const [officialOrder, setOfficialOrder] = useState(storedOfficialOrder);
  const [chosenCategory, setCategory] = useState<Category>("uneon");
  // The tab of Sinnoh is for the game master, and waits for the spoiler mode: Uneon stands in for it meanwhile.
  const sinnohShown = masterView && !spoilersHidden;
  const category: Category = chosenCategory === "sinnoh" && !sinnohShown ? "uneon" : chosenCategory;
  const [query, setQuery] = useState("");
  // The habitat chosen in the list of habitats of each tab; none stands for ALL_ZONES ("Tous"), the whole region
  // of the tab. Each tab keeps its own: what one tab shows never depends on the tab seen before it.
  const [selectedZones, setSelectedZones] = useState<Partial<Record<Category, string>>>(() => (initialZone ? { uneon: initialZone } : {}));
  const [zonesFolded, setZonesFolded] = useState(storedZonesFolded);
  // The types unticked in the filter: none at first, so every type is shown.
  const [excludedTypes, setExcludedTypes] = useState<ReadonlySet<string>>(() => new Set());
  // The choices of « Possession » unticked: none at first, so every Pokémon is shown.
  const [excludedMarks, setExcludedMarks] = useState<ReadonlySet<MarkFilter>>(() => new Set());
  const [selected, setSelected] = useState<PokemonEntry | null>(null);
  // The form shown in the sheet of an official Pokémon, for as long as that sheet stays open.
  const [formChoice, setFormChoice] = useState<{ id: string; index: number } | null>(null);
  const formIndex = selected && formChoice?.id === selected.id ? formChoice.index : 0;
  const { pokedex, officials } = usePokedex();

  // The official Pokémon are downloaded with their tab, with a sheet (the names of its species in the other languages,
  // its size…: those of a Pokémon of Uneon come from them) and with a search (the names in every language).
  const needsOfficials = category === "official" || selected !== null || query.trim() !== "";
  useEffect(() => {
    if (needsOfficials && officials === "idle") requestOfficials();
  }, [needsOfficials, officials]);

  const availablePokemon = useMemo(
    () => pokedex.filter((pokemon) =>
      (masterView || (pokemon.category !== "sinnoh" && !HIDDEN_FROM_PLAYERS.has(pokemon.nameFr)))
      && !(spoilersHidden && isSpoilerForm(pokemon))),
    [pokedex, masterView, spoilersHidden],
  );
  // Opened from a character sheet: on the sheet of its Pokémon, in its tab, once it is known (an official Pokémon comes
  // with the others); the Pokédex as usual when it is not listed.
  const [target, setTarget] = useState(initialPokemonId ?? null);
  useEffect(() => {
    if (target === null) return;
    const found = availablePokemon.find((pokemon) => pokemon.id === target);
    if (found) {
      setCategory(found.category);
      setSelected(found);
      setTarget(null);
    } else if (officials === "idle") requestOfficials();
    else if (officials !== "loading") setTarget(null);
  }, [target, availablePokemon, officials]);
  // A sheet left open by a Pokémon that is no longer listed (spoiler mode, player view) is closed. Once the
  // official Pokémon arrive, every entry is new: the sheet open stays, with the data of its official species.
  useEffect(() => {
    if (selected && !availablePokemon.includes(selected)) {
      setSelected(availablePokemon.find((pokemon) => pokemon.id === selected.id) ?? null);
    }
  }, [selected, availablePokemon]);
  /** The filters shared by every habitat: a Pokémon stays when one of its types is ticked, and for its capture. */
  const passesFilters = useCallback((pokemon: PokemonEntry) =>
    (excludedTypes.size === 0 || pokemon.types.some((type) => !excludedTypes.has(getTypeGroup(type))))
    && (excludedMarks.size === 0 || marksOf(pokemon.id).some((choice) => !excludedMarks.has(choice))),
  [excludedTypes, excludedMarks, marksOf]);
  const categoryPokemon = useMemo(() => {
    const listed = availablePokemon.filter((pokemon) => pokemon.category === category);
    // The lists of the workbook keep their order (the families already stand together there); the official one takes it.
    return officialOrder || category === "official" ? inPokedexOrder(listed, officialOrder) : listed;
  }, [availablePokemon, category, officialOrder]);
  // The types without a picture of their own share one entry of the filter: "Inconnu".
  const types = useMemo(
    () => [...new Set(categoryPokemon.flatMap((pokemon) => pokemon.types.map(getTypeGroup)))].sort((a, b) => a.localeCompare(b, "fr")),
    [categoryPokemon],
  );
  // The places of Sinnoh list whoever is met there, Pokémon of Uneon too; those of the other tabs, the Pokémon of the tab.
  const zoneCandidates = useMemo(
    () => category === "sinnoh" ? availablePokemon.filter((pokemon) => pokemon.category !== "official") : categoryPokemon,
    [availablePokemon, categoryPokemon, category],
  );
  /** The habitats of the tab, in the order of the journey: Sinnoh has its own places, which Uneon has not. */
  const zones = useMemo(
    () => (category === "official" ? GENERATION_ZONES : category === "sinnoh" ? SINNOH_ZONES : UNEON_ZONES).filter((zone) =>
      (category === "uneon" && zone === FIRST_TOWN) || zoneCandidates.some((pokemon) => isFoundIn(pokemon, zone, masterView, afterGame)),
    ),
    [zoneCandidates, category, masterView, afterGame],
  );
  // A habitat that the view no longer lists (a place of the game master) gives way to the whole region.
  const selectedZone = selectedZones[category] ?? ALL_ZONES;
  const zone = zones.includes(selectedZone) ? selectedZone : ALL_ZONES;
  const filteredPokemon = useMemo(() => categoryPokemon.filter(passesFilters), [categoryPokemon, passesFilters]);
  const zonePool = useMemo(
    () => zoneCandidates === categoryPokemon ? filteredPokemon : zoneCandidates.filter(passesFilters),
    [zoneCandidates, categoryPokemon, filteredPokemon, passesFilters],
  );
  /**
   * What both lists show. The search looks for Pokémon in the habitat chosen; when none has that name there,
   * it looks for the habitats of that name instead, and lists their Pokémon.
   */
  const listing = useMemo(() => {
    const search = normalize(query.trim());
    const names = nameSearch(query);
    const ranks = new Map<PokemonEntry, NameRank | null>();
    const rankOf = (pokemon: PokemonEntry): NameRank | null => {
      if (!names) return null;
      if (!ranks.has(pokemon)) ranks.set(pokemon, searchRank(pokemon, search, names));
      return ranks.get(pokemon) ?? null;
    };
    // The name itself first, then those that start with the search, those that hold it, and the near ones last.
    const matching = (list: PokemonEntry[]) => names ? byRank(list, rankOf) : list;
    const named = matching(filteredPokemon);
    const namedInZones = zonePool === filteredPokemon ? named : matching(zonePool);
    const found = zone === ALL_ZONES ? named : namedInZones.filter((pokemon) => isFoundIn(pokemon, zone, masterView, afterGame));
    // A habitat of that name is listed unless a Pokémon bears it as typed: the near names do not hide a habitat.
    const namedZones = names && !found.some((pokemon) => isLiteral(rankOf(pokemon)))
      ? zones.filter((name) => holdsSearch(name, names))
      : [];
    // `counted`: the Pokémon counted beside each habitat. With a search, the counts tell where its Pokémon are found.
    // `all`: those of "Tous", the whole region of the tab.
    if (!namedZones.length) return { pokemon: found, zones, zone, counted: namedInZones, all: named.length, searchesZones: false };
    return {
      pokemon: zonePool.filter((pokemon) => namedZones.some((name) => isFoundIn(pokemon, name, masterView, afterGame))),
      zones: namedZones,
      // The rows tell how each Pokémon is met in one habitat: none when the search names several.
      zone: namedZones.length === 1 ? namedZones[0] : ALL_ZONES,
      counted: zonePool,
      all: filteredPokemon.length,
      searchesZones: true,
    };
  }, [query, zone, zones, filteredPokemon, zonePool, masterView, afterGame]);
  const zoneCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const pokemon of listing.counted) {
      for (const name of new Set(visibleHabitatEntries(pokemon, masterView, afterGame).map((entry) => entry.zone))) {
        counts.set(name, (counts.get(name) ?? 0) + 1);
      }
    }
    return counts;
  }, [listing.counted, masterView, afterGame]);

  const shownZones = listing.zones;
  const habitatListRef = useRef<HTMLElement>(null);
  // The size of the text, chosen in the menu of the colours: the names wrap elsewhere once it changes.
  const fontSize = useFontSize();
  // A habitat name too long for one line wraps: narrow it to its longest line, so the Pokémon count gets the room left.
  useLayoutEffect(() => {
    const list = habitatListRef.current;
    if (zonesFolded || !list || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => shrinkToLongestLine(list.querySelectorAll<HTMLElement>(".habitat-name")));
    observer.observe(list);
    return () => observer.disconnect();
  }, [zonesFolded, shownZones, fontSize]);

  // The slider moves by small steps: the reduced images only change when the artwork passes one of these widths.
  // No artwork in the rows while the spoiler mode hides it: the sheet still shows it.
  const artworkWidth = spoilerMode === "hidden" ? null : [48, 96].find((width) => listArtSize <= width) ?? LIST_ART_SIZE.max;
  // The room of the rows decides how their types are drawn (demand of 27/12/2026): one above the other when the row is
  // tall enough, smaller pictures and then round logos when the name would not show. Under 760 px the types go under
  // the name, which keeps its room: the usual pictures, side by side.
  const [listElement, setListElement] = useState<HTMLDivElement | null>(null);
  const [listRoom, setListRoom] = useState({ width: 0, narrow: false });
  useLayoutEffect(() => {
    if (!listElement) return;
    const measure = () => {
      const padding = parseFloat(getComputedStyle(listElement).paddingRight) || 0;
      const width = listElement.clientWidth - padding;
      const narrow = typeof matchMedia === "function" && matchMedia(TYPES_UNDER_NAME).matches;
      setListRoom((current) => current.width === width && current.narrow === narrow ? current : { width, narrow });
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(listElement);
    return () => observer.disconnect();
  }, [listElement]);
  const typeLayout = listRoom.narrow
    ? { stacked: false, size: "full" as const }
    : listTypeLayout(listRoom.width, listArtSize, artworkWidth === null, fontSize / 100);
  const roundTypes = typeLayout.size === "round";
  // The map of the list: where its Pokémon live, or the habitat chosen with its Pokémon.
  const [listMap, setListMap] = useState(false);
  const closeListMap = useCallback(() => setListMap(false), []);
  // The artwork the sheet shows, for the map of the list.
  const [sheetArt, setSheetArt] = useState<{ id: string; shown: ShownArtwork } | null>(null);
  const noteSheetArt = useCallback((id: string, shown: ShownArtwork) => setSheetArt({ id, shown }), []);
  const listOnMap = useMemo(
    () => listing.zone === ALL_ZONES ? livesOnMap(listing.pokemon, masterView, afterGame) : mapZoneId(listing.zone) !== undefined,
    [listing, masterView, afterGame],
  );
  const selectedId = selected?.id;
  // Rows are rebuilt only when their content changes, not at each step of the slider (which only sets a CSS variable).
  const rows = useMemo(() => listing.pokemon.map((pokemon) => {
    // In a habitat, each row tells how the Pokémon is met there.
    const methods = listing.zone === ALL_ZONES
      ? ""
      : visibleHabitatEntries(pokemon, masterView, afterGame).find((entry) => entry.zone === listing.zone)?.methods.join(", ") ?? "";
    return (
      <PokemonRow
        key={pokemon.id}
        pokemon={pokemon}
        details={rowDetails([
          pokemon.nameEn ?? (listing.zone === ALL_ZONES && "Nom anglais non renseigné"),
          // The identifiers, official numbers too, are for the game master.
          masterView && pokemon.id,
          methods,
        ])}
        title={methods || undefined}
        selected={selectedId === pokemon.id}
        mark={markOf(pokemon.id)}
        shiny={shinyOf(pokemon.id)}
        typesKnown={typesKnownOf(pokemon.id)}
        isMaster={masterView}
        artworkWidth={artworkWidth}
        roundTypes={roundTypes}
        onSelect={setSelected}
      />
    );
  }), [listing, selectedId, markOf, shinyOf, typesKnownOf, masterView, afterGame, artworkWidth, roundTypes]);
  // The Pokémon of the tab of the sheet, among which its evolution chain is drawn.
  const relatives = useMemo(
    () => selected ? availablePokemon.filter((pokemon) => pokemon.category === selected.category) : [],
    [availablePokemon, selected?.category],
  );
  // « N Pokémon, dont X possédés et Y vus » (questionnaire 75; a species owned, even before, counts as seen).
  const ownedCount = useMemo(() => listing.pokemon.filter((pokemon) => markOf(pokemon.id) === "owned").length, [listing, markOf]);
  const seenCount = useMemo(() => (marks ? listing.pokemon.filter((pokemon) => seenOf(pokemon.id)).length : 0), [listing, marks, seenOf]);
  const countParts = [
    ownedCount ? `${ownedCount} possédé${ownedCount > 1 ? "s" : ""}` : "",
    seenCount ? `${seenCount} vu${seenCount > 1 ? "s" : ""}` : "",
  ].filter(Boolean);
  const withParts = countParts.length > 0 && excludedMarks.size === 0;
  const resultCount = `${listing.pokemon.length} Pokémon${withParts ? `, dont ${countParts.join(" et ")}` : ""}`;
  const shortResultCount = `${listing.pokemon.length} Pkmn${withParts ? `, ${countParts.join(", ")}` : ""}`;
  const leastResultCount = `${listing.pokemon.length} Pkmn`;
  // While the name of the habitat does not hold whole on its line (demand of 27/12/2026): the count shorter
  // (« N Pkmn, X possédés, Y vus », then « N Pkmn »), then « Ordre officiel » as an emoji, then without that button,
  // then without the count. 0: everything at length; 5: the name alone.
  const listHeaderRef = useRef<HTMLDivElement>(null);
  const [squeeze, setSqueeze] = useState(0);
  useLayoutEffect(() => {
    const header = listHeaderRef.current;
    if (!header) return;
    const measure = () => {
      const title = header.querySelector<HTMLElement>("h2");
      const count = header.querySelector<HTMLElement>(".pokedex-result-count");
      const order = header.querySelector<HTMLElement>(".order-toggle");
      // Not laid out (a test, a hidden page): nothing to measure.
      if (!title || !count || !order || header.clientWidth === 0) return;
      const context = document.createElement("canvas").getContext("2d");
      if (!context) return;
      const textWidth = (element: HTMLElement, text: string) => {
        const style = getComputedStyle(element);
        context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        return context.measureText(text).width;
      };
      const frame = (element: HTMLElement) => {
        const style = getComputedStyle(element);
        return ["paddingLeft", "paddingRight", "borderLeftWidth", "borderRightWidth"]
          .reduce((sum, side) => sum + (parseFloat(style[side as "paddingLeft"]) || 0), 0);
      };
      const gap = parseFloat(getComputedStyle(header).columnGap) || 0;
      const name = title.scrollWidth;
      const orderFull = textWidth(order, "Ordre officiel") + frame(order) + gap;
      const orderEmoji = textWidth(order, ORDER_EMOJI) + frame(order) + gap;
      const counts = [resultCount, shortResultCount, leastResultCount].map((text) => textWidth(count, text) + gap);
      const widths = [
        name + orderFull + counts[0],
        name + orderFull + counts[1],
        name + orderFull + counts[2],
        name + orderEmoji + counts[2],
        name + counts[2],
      ];
      const fits = widths.findIndex((width) => width <= header.clientWidth);
      setSqueeze(fits === -1 ? 5 : fits);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    return () => observer.disconnect();
  }, [resultCount, shortResultCount, leastResultCount, listing.zone]);

  function changeCategory(value: Category) {
    setCategory(value);
    setSelected(null);
  }

  function changeSearch(value: string) {
    setQuery(value);
    setSelected(null);
  }

  function chooseZone(name: string) {
    setSelectedZones((current) => ({ ...current, [category]: name }));
    // A habitat found by its name is now the one chosen: the search has done its work.
    if (listing.searchesZones) setQuery("");
    setSelected(null);
  }

  /**
   * The line between two panels, that the user drags to change their widths (demand of 27/12/2026): the ratio is saved
   * for the user, and the widths follow it when the window changes size.
   */
  function splitter(line: 0 | 1) {
    const panels = () => [...(layoutRef.current?.children ?? [])].filter((child) => !child.classList.contains("column-splitter"))
      .map((child) => child.getBoundingClientRect().width);
    let moved: PokedexColumns | null = null;
    return (
      <ColumnSplitter
        label={line === 0 ? "Largeur des habitats et de la liste" : "Largeur de la liste et de la fiche"}
        onStart={() => { dragStart.current = panels(); }}
        onMove={(dx) => {
          if (dragStart.current.length !== 3 || !Number.isFinite(dx)) return;
          moved = movedColumns(dragStart.current, line, dx, columns, zonesFolded);
          setDraggedColumns(moved);
        }}
        onEnd={() => {
          if (moved) setPokedexColumns(moved);
          setDraggedColumns(null);
        }}
        onReset={() => setPokedexColumns(null)}
      />
    );
  }

  function toggleZones() {
    const folded = !zonesFolded;
    setZonesFolded(folded);
    try {
      localStorage.setItem(ZONES_FOLDED_KEY, folded ? "1" : "0");
    } catch {
      // Private browsing: the list still folds, until the page is closed.
    }
  }

  function changeTypes(excluded: Set<string>) {
    setExcludedTypes(excluded);
    setSelected(null);
  }

  function changeMarkFilter(excluded: Set<MarkFilter>) {
    setExcludedMarks(excluded);
    setSelected(null);
  }

  function changeListArtSize(size: number) {
    setListArtSize(size);
    try {
      localStorage.setItem(LIST_ART_SIZE.storageKey, String(size));
    } catch {
      // Private browsing: the size still applies, until the page is closed.
    }
  }

  function changeOfficialOrder(value: boolean) {
    setOfficialOrder(value);
    try {
      localStorage.setItem(OFFICIAL_ORDER_KEY, value ? "1" : "0");
    } catch {
      // Private browsing: the order still applies, until the page is closed.
    }
  }

  function changeRoleView() {
    const nextMasterView = !masterView;
    setMasterChoice(nextMasterView);
    if (!nextMasterView && category === "sinnoh") {
      setCategory("uneon");
      setSelected(null);
    }
  }

  const categories: Array<{ value: Category; label: string }> = [
    { value: "uneon", label: "Uneon" },
    ...(sinnohShown ? [{ value: "sinnoh" as const, label: "Sinnoh" }] : []),
    { value: "official", label: "Pokémon officiels" },
    { value: "custom", label: "Pokémon personnalisés" },
  ];

  /** One habitat of the list, or "Tous": a click lists its Pokémon. */
  const zoneButton = (name: string, count: number) => {
    // Written in full when the habitat name leaves room for it, otherwise shorter and shorter.
    const countTexts = [`${count} Pokémon`, `${count} Pkmn`, `${count} Pk`, `${count}P`, `${count}`];
    const active = name === listing.zone;
    return (
      <button
        className={`${active ? "active" : ""}${count ? "" : " without-pokemon"}`.trim()}
        type="button"
        key={name || "tous"}
        aria-pressed={active}
        onClick={() => chooseZone(name)}
      >
        <span className="habitat-name">{zoneLabel(name)}</span><small><FittingText texts={countTexts} /></small>
      </button>
    );
  };

  return (
    // While no sheet is open, the page fits in the window and only the lists scroll.
    // Once a sheet is open, the lists are as tall as that sheet.
    // A click on a Poké Ball marks the Pokémon as wanted in the Pokédex shown.
    <WantedToggle.Provider value={toggleMark}>
    <main
      className={`pokedex-page ${selected ? "shows-sheet" : "fits-window"}`}
      style={{ "--list-art-size": `${listArtSize}px`, "--list-name-lines": Math.max(1, Math.floor(listArtSize / 18)) } as CSSProperties}
    >
      <header className="pokedex-header">
        <h1>Pokédex</h1>
        <div className="pokedex-header-actions">
          {isMaster && (
            <button
              className="secondary"
              type="button"
              aria-label={`Passer en vue ${masterView ? "Joueur" : "Meneur"}`}
              aria-pressed={masterView}
              onClick={changeRoleView}
            >
              <span aria-hidden="true">{masterView ? "🎲" : "🧑"} </span>Vue {masterView ? "Meneur" : "Joueur"}
            </button>
          )}
          {/* Emoji, then vignettes, then (for a game master) affichés, then emoji again: the emoji of the mode in use. */}
          <button
            className="secondary"
            type="button"
            aria-label={`Mode spoiler : ${spoilerChoice.label}`}
            title={`Mode spoiler : ${spoilerChoice.label}. ${spoilerChoice.title}`}
            onClick={() => setSpoilers(spoilerModes[(spoilerModes.indexOf(spoilerChoice) + 1) % spoilerModes.length].mode)}
          >
            <span aria-hidden="true">{spoilerMode === "hidden" ? emojiModeAnimal(phobias) : spoilerChoice.emoji}</span>
          </button>
          {pick && (selected
            ? (
              <button
                className="primary"
                type="button"
                disabled={pick.allows ? !pick.allows(selected) : false}
                title={pick.allows && !pick.allows(selected) ? pick.refused : undefined}
                onClick={() => pick.onPick(selected)}
              >
                Choisir {selected.nameFr}
              </button>
            )
            : <span className="pokedex-pick-hint">Ouvrez la fiche d'un Pokémon pour le choisir.</span>)}
          <SiteControls className="secondary" suggestions />
          <button className="secondary" type="button" aria-label={backLabel} title={backLabel} onClick={onBack}>↩️</button>
        </div>
      </header>

      <nav className="pokedex-tabs" aria-label="Listes du Pokédex">
        {categories.map(({ value, label }) => (
          <button className={category === value ? "active" : ""} key={value} type="button" onClick={() => changeCategory(value)}>
            {label}
            {/* The official Pokémon are only counted once downloaded. */}
            {(value !== "official" || officials === "loaded") && <> <span>{availablePokemon.filter((pokemon) => pokemon.category === value).length}</span></>}
          </button>
        ))}
      </nav>

      <div className="pokedex-filters">
        <label>
          <span>Rechercher un Pokémon</span>
          <input
            type="search"
            value={query}
            onChange={(event) => changeSearch(event.target.value)}
            placeholder={category === "official"
              ? "Nom (toutes langues) ou numéro"
              : masterView ? "Nom (toutes langues), ID ou habitat" : "Nom (toutes langues) ou habitat"}
          />
        </label>
        <TypeFilter types={types} excluded={excludedTypes} isMaster={masterView} onChange={changeTypes} />
        {/* Each character has a Pokédex of its own, that only its player sees (questionnaires 70 to 72). */}
        {marks && (
          <label>
            <span>Pokédex de</span>
            <select value={shownPokedex} onChange={(event) => { setPokedexOf(event.target.value); setSelected(null); }}>
              <option value="all">Pokédex total</option>
              {characters.map((character) => (
                <option key={character.id} value={character.id}>{character.name || "Personnage sans nom"}</option>
              ))}
            </select>
          </label>
        )}
        <ChoiceFilter
          label="Possession"
          choices={[
            { value: "owned", label: "Possédés", icon: <FilterBall state="owned" /> },
            { value: "wanted", label: "Voulus", icon: <FilterBall state="wanted" /> },
            ...(marks ? [{ value: "seen" as const, label: "Vus", icon: <FilterBall state="seen" /> }] : []),
            // Last (demand of 27/12/2026).
            { value: "missing", label: "Non possédés", icon: <FilterBall state="none" /> },
          ]}
          excluded={excludedMarks}
          onChange={changeMarkFilter}
        />
        {spoilerMode !== "hidden" && (
          <label className="list-art-size">
            <span>Taille des vignettes</span>
            <input
              type="range"
              min={LIST_ART_SIZE.min}
              max={LIST_ART_SIZE.max}
              step={LIST_ART_SIZE.step}
              value={listArtSize}
              aria-valuetext={`${listArtSize} pixels`}
              onChange={(event) => changeListArtSize(Number(event.target.value))}
            />
          </label>
        )}
      </div>
      <div
        ref={layoutRef}
        className={`pokedex-layout${zonesFolded ? " zones-folded" : ""}`}
        style={{ "--pokedex-columns": columnsTemplate(columns, zonesFolded) } as CSSProperties}
      >
        {/* Every tab lists its habitats: "Tous" for the whole region, then each place. The arrow folds the list away. */}
        <section className="habitat-list panel" aria-label="Liste des habitats" ref={habitatListRef}>
          <h2>
            <button
              className="habitat-fold"
              type="button"
              aria-expanded={!zonesFolded}
              aria-controls={zonesFolded ? undefined : "habitat-zones"}
              title={zonesFolded ? "Déplier la liste des habitats" : "Replier la liste des habitats"}
              onClick={toggleZones}
            >
              <span>Par habitat</span>
              <span className="habitat-fold-arrow" aria-hidden="true" />
            </button>
          </h2>
          {!zonesFolded && (
            <div className="habitat-zones" id="habitat-zones">
              {!listing.searchesZones && zoneButton(ALL_ZONES, listing.all)}
              {shownZones.map((name) => zoneButton(name, zoneCounts.get(name) ?? 0))}
            </div>
          )}
        </section>
        {splitter(0)}
        <section className="pokedex-list-panel panel" aria-label="Résultats du Pokédex">
          <div className="pokedex-list-header" ref={listHeaderRef}>
            <h2>
              {listing.searchesZones && listing.zone === ALL_ZONES
                ? `${shownZones.length} habitats`
                : listOnMap
                  ? (
                    // The emoji of the habitat, and its name too, open the map of the region (demands of 27/12/2026).
                    <button
                      type="button"
                      className="list-map-button"
                      aria-label={listing.zone === ALL_ZONES ? "Voir sur la carte où vivent ces Pokémon" : `Voir ${listing.zone} sur la carte`}
                      title="Voir sur la carte"
                      onClick={() => setListMap(true)}
                    >
                      <span className="icon-button map-button">{listing.zone === ALL_ZONES ? "🗺️" : habitatEmoji(listing.zone) || "🗺️"}</span>
                      {" "}{listing.zone === ALL_ZONES ? "Tous" : listing.zone}
                    </button>
                  )
                  : zoneLabel(listing.zone)}
            </h2>
            {listMap && listOnMap && (
              <PokedexMap
                pokemon={listing.pokemon}
                focus={selected}
                focusArt={selected && sheetArt?.id === selected.id ? sheetArt.shown : null}
                isMaster={masterView}
                postGame={afterGame}
                emojiMode={artworkWidth === null}
                zone={listing.zone === ALL_ZONES ? undefined : listing.zone}
                label={listing.zone === ALL_ZONES ? "où vivent les Pokémon de la liste" : `${listing.zone} et ses Pokémon`}
                onClose={closeListMap}
              />
            )}
            {/* Pressed, the list follows the national numbers; a click again gives back the order of the families. */}
            <button
              type="button"
              className="order-toggle"
              aria-pressed={officialOrder}
              aria-label={squeeze >= 3 ? "Ordre officiel" : undefined}
              title={officialOrder ? "Revenir à l'ordre des familles" : "Trier par numéro national"}
              hidden={squeeze >= 4}
              onClick={() => changeOfficialOrder(!officialOrder)}
            >
              {squeeze >= 3 ? ORDER_EMOJI : "Ordre officiel"}
            </button>
            <div className="pokedex-result-count" title={squeeze >= 1 ? resultCount : undefined} hidden={squeeze >= 5}>
              {category === "official" && officials !== "loaded" ? "" : squeeze === 0 ? resultCount : squeeze === 1 ? shortResultCount : leastResultCount}
            </div>
          </div>
          {category === "official" && officials !== "loaded" ? (
            <p className="empty" role="status">
              {officials === "failed" ? "Impossible de charger les Pokémon officiels." : "Chargement des Pokémon officiels…"}
              {officials === "failed" && (
                <button className="secondary empty-action" type="button" onClick={requestOfficials}>Réessayer</button>
              )}
            </p>
          ) : listing.pokemon.length ? (
            <div
              className={`pokemon-list${typeLayout.stacked ? " types-stacked" : ""}${typeLayout.size === "full" ? "" : ` types-${typeLayout.size}`}`}
              ref={setListElement}
              data-lazy-scroll
            >
              {rows}
            </div>
          ) : (
            <p className="empty">
              {listing.zone === ALL_ZONES ? "Aucun Pokémon ne correspond à cette recherche." : "Aucun Pokémon trouvé dans cet habitat."}
              {/* The search and the filters only look in the habitat chosen: a way out when their Pokémon are elsewhere. */}
              {listing.zone !== ALL_ZONES && listing.all > 0 && (
                <button className="secondary empty-action" type="button" onClick={() => chooseZone(ALL_ZONES)}>
                  Chercher dans tous les habitats ({listing.all})
                </button>
              )}
            </p>
          )}
        </section>
        {splitter(1)}
        {/* The frame is in the colours of the form shown. */}
        <aside
          className={`pokedex-detail panel${selected ? " type-frame" : ""}`}
          style={selected ? typeFrame(withForm(selected, selected.forms?.[formIndex - 1]).types) : undefined}
          aria-label="Détails du Pokémon sélectionné"
        >
          <PokemonDetails
            key={selected?.id ?? "empty"}
            pokemon={selected}
            isMaster={masterView}
            postGame={afterGame}
            emojiMode={spoilerMode === "hidden"}
            mark={selected ? markOf(selected.id) : "none"}
            markShiny={selected ? shinyOf(selected.id) : false}
            formIndex={formIndex}
            onFormChange={(index) => selected && setFormChoice({ id: selected.id, index })}
            relatives={relatives}
            onSelect={setSelected}
            onArtwork={noteSheetArt}
          />
        </aside>
      </div>
    </main>
    </WantedToggle.Provider>
  );
}

/** The six base statistics drawn as a hexagon, each axis from the centre to the largest value of the Pokédex. */
function StatsRadar({ stats, max }: { stats: readonly number[]; max: number }) {
  const size = 220;
  const centre = size / 2;
  const radius = 72;
  const point = (index: number, ratio: number) => {
    const angle = -Math.PI / 2 + (index * Math.PI * 2) / stats.length;
    return [centre + Math.cos(angle) * radius * ratio, centre + Math.sin(angle) * radius * ratio] as const;
  };
  const polygon = (ratio: (index: number) => number) => stats.map((_, index) => point(index, ratio(index)).join(",")).join(" ");
  return (
    <svg className="stats-radar" viewBox={`-40 0 ${size + 80} ${size}`} role="img" aria-label={`Radar : ${stats.map((value, index) => `${STAT_LABELS[index]} ${value}`).join(", ")}`}>
      {[0.25, 0.5, 0.75, 1].map((ratio) => <polygon key={ratio} className="stats-radar-grid" points={polygon(() => ratio)} />)}
      {stats.map((_, index) => {
        const [x, y] = point(index, 1);
        return <line key={index} className="stats-radar-grid" x1={centre} y1={centre} x2={x} y2={y} />;
      })}
      <polygon className="stats-radar-value" points={polygon((index) => Math.min(1, stats[index] / max))} />
      {stats.map((value, index) => {
        const [x, y] = point(index, 1.3);
        return <text key={index} x={x} y={y} textAnchor="middle" dominantBaseline="middle">{STAT_LABELS[index]} {value}</text>;
      })}
    </svg>
  );
}
