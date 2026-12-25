import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { turnArtwork, useArtworkDirection } from "./artworkDirections";
import captureIcon from "./assets/capture.png";
import { pokedex } from "./data/pokemonData";
import { getTypeMatchups } from "./data/typeEffectiveness";
import {
  artworkSource, attackPoses, baseSex, hasShinyArtwork, nextPose, otherPoses, poseAppearance, poseLabel, resolveArtwork, sexLabel, sexPoses,
  type Sex,
} from "./components/artworkPoses";
import { PokemonArtwork } from "./components/PokemonArtwork";
import { SiteControls } from "./components/SiteControls";
import { getTypeColor, getTypeGroup, getTypeLabel, TypeIcon } from "./components/TypeIcon";
import { shrinkToLongestLine } from "./components/wrappedText";
import type { PokemonEntry, PokemonNames } from "./types/pokemon";
import { setSpoilers, toggleCaptured, useUserData } from "./userData";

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
/** Whether the list of habitats is folded, kept from one visit to the next. */
const ZONES_FOLDED_KEY = "pokemon-uneon:habitats-folded";
/** Under this width the three panels are cramped, or stacked: the list of habitats starts folded away. */
const NARROW_SCREEN = "(max-width: 1000px)";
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
const MAX_BASE_STAT = pokedex.reduce(
  (maximum, pokemon) => pokemon.nameFr === "Cadavroc" ? maximum : Math.max(maximum, ...(pokemon.baseStats ?? []), ...pokemon.alternateBaseStats.flat()),
  0,
);

type Category = "official" | "uneon" | "sinnoh" | "custom";
type CaptureFilter = "all" | "captured" | "missing";

/** Mega and Gigantamax forms are not listed while the spoiler mode hides them. */
function isSpoilerForm(pokemon: PokemonEntry): boolean {
  return /^Méga-/i.test(pokemon.nameFr) || /\bGigamax\b/i.test(pokemon.nameFr);
}

/**
 * True when the name or the code of the Pokémon holds the search. A search that starts with a zero, such as
 * "011", also finds the codes whose number starts with what follows: 11 and 111, but neither 211 nor U311.
 */
function matchesSearch(pokemon: PokemonEntry, search: string): boolean {
  if ([pokemon.nameFr, pokemon.nameEn ?? "", pokemon.id, pokemon.sourceId].some((value) => normalize(value).includes(search))) return true;
  const start = /^0+(\d+)$/.exec(search)?.[1];
  return start !== undefined && (/\d+/.exec(pokemon.sourceId)?.[0] ?? "").startsWith(start);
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
function habitatLines(pokemon: PokemonEntry, isMaster: boolean): string[] {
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

    const masterOnly = MASTER_ONLY_HABITAT.test(raw) || /casino|monde distorsion/i.test(raw)
      || conditions.some((condition) => MASTER_ONLY_CONDITION.test(condition));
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
const habitatEntriesCache = new WeakMap<PokemonEntry, { master?: HabitatEntry[]; player?: HabitatEntry[] }>();

/** The habitats of a Pokémon that the given role may see, each with the conditions of the encounter. */
function visibleHabitatEntries(pokemon: PokemonEntry, isMaster: boolean): HabitatEntry[] {
  // Asked for every Pokémon of every habitat at each render: computed once per Pokémon and role.
  let cached = habitatEntriesCache.get(pokemon);
  if (!cached) habitatEntriesCache.set(pokemon, cached = {});
  return cached[isMaster ? "master" : "player"] ??= computeHabitatEntries(pokemon, isMaster);
}

function computeHabitatEntries(pokemon: PokemonEntry, isMaster: boolean): HabitatEntry[] {
  const entries = pokemon.habitats.flatMap(({ zone, encounters }) => {
    if (!isMaster && zone === "Monde distorsion") return [];
    const visibleEncounters = encounters.filter((encounter) =>
      isMaster || (!encounter.postGame && !encounter.casino && !encounter.scenario),
    );
    if (!visibleEncounters.length) return [];

    const methods = ENCOUNTER_METHODS.filter((method) =>
      visibleEncounters.some((encounter) => encounter.methods.includes(method)),
    );
    if (isMaster && visibleEncounters.some((encounter) => encounter.postGame)) methods.push("Après la fin du jeu");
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

function isFoundIn(pokemon: PokemonEntry, zone: string, isMaster: boolean): boolean {
  return visibleHabitatEntries(pokemon, isMaster).some((entry) => entry.zone === zone);
}

/** The name of a habitat as the lists show it, after its emoji; "Tous" for the whole region. */
function zoneLabel(zone: string): string {
  if (zone === ALL_ZONES) return ALL_ZONES_LABEL;
  const emoji = habitatEmoji(zone);
  return emoji ? `${emoji} ${zone}` : zone;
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

/** The names of a Pokémon in the other languages, in the order of the sheet. */
const NAME_LANGUAGES: Array<[keyof PokemonNames, string]> = [
  ["de", "Allemand"],
  ["ja", "Japonais"],
  ["ko", "Coréen"],
  ["it", "Italien"],
  ["es", "Espagnol"],
  ["pt", "Portugais"],
  ["zhYue", "Chinois cantonais"],
  ["zhCmn", "Chinois mandarin"],
];

/**
 * What the species is in the official games: height, mass, egg groups, sexes, capture rate, and its names in
 * the other languages. For a Pokémon of Uneon or Sinnoh, these are the data of the official Pokémon that
 * bears its national number: the sheet says which one.
 */
function SpeciesFacts({ pokemon }: { pokemon: PokemonEntry }) {
  const { species } = pokemon;
  if (!species) return null;
  const official = pokemon.category === "official";
  const { femaleRatio } = species;
  const facts: Array<[string, ReactNode]> = [];
  if (species.heightCm !== null) facts.push(["Taille", `${species.heightIsMinimum ? "plus de " : ""}${formatHeight(species.heightCm)}`]);
  if (species.massG !== null) facts.push(["Masse", formatMass(species.massG)]);
  if (species.eggGroups.length) facts.push([species.eggGroups.length > 1 ? "Groupes d’Œuf" : "Groupe d’Œuf", species.eggGroups.join(", ")]);
  if (femaleRatio === null) facts.push(["Ratio Sexe", "asexué"]);
  else if (femaleRatio !== undefined) {
    facts.push(["Ratio Sexe", (
      <span aria-label={`${formatShare(1 - femaleRatio)} de mâles, ${formatShare(femaleRatio)} de femelles`}>
        {femaleRatio < 1 && <>♂️ {formatShare(1 - femaleRatio)}</>}
        {femaleRatio > 0 && femaleRatio < 1 && " · "}
        {femaleRatio > 0 && <>♀️ {formatShare(femaleRatio)}</>}
      </span>
    )]);
  }
  if (species.captureRate !== null) facts.push(["Taux de capture", species.captureRate]);
  facts.push(["Légendaire", species.legendary ? "oui" : "non"]);
  const names = NAME_LANGUAGES.flatMap(([language, label]): Array<[string, string]> => {
    const name = species.names[language];
    if (!name) return [];
    // The Japanese name in katakana, then as registered in Latin letters.
    return [[label, language === "ja" && species.names.jaRomaji ? `${name} (${species.names.jaRomaji})` : name]];
  });

  return (
    <section className="pokemon-species" aria-labelledby="species-title">
      <h3 id="species-title">{official ? "Caractéristiques" : "Espèce officielle"}</h3>
      {!official && <p className="pokemon-species-source">D’après {species.officialName} ({species.officialId}), dans les jeux officiels.</p>}
      <dl>
        {facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      {names.length > 0 && (
        <details>
          <summary>Noms dans les autres langues</summary>
          <dl>
            {names.map(([label, name]) => <div key={label}><dt>{label}</dt><dd>{name}</dd></div>)}
          </dl>
        </details>
      )}
    </section>
  );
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

function TypeIcons({ types, isMaster, className }: { types: string[]; isMaster: boolean; className?: string }) {
  const accessibleTypes = types.map((type) => getTypeLabel(type, isMaster)).join(", ");
  return (
    <span className={`pokemon-type-tags${className ? ` ${className}` : ""}`} aria-label={`Types : ${accessibleTypes}`}>
      {types.map((type) => <TypeIcon key={type} type={type} isMaster={isMaster} />)}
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
 * Types to show, several at once: each one is ticked or unticked with a click. `excluded` holds the unticked ones.
 * The first button ticks them all, or unticks them all when they all are.
 */
function TypeFilter({
  types,
  excluded,
  isMaster,
  onChange,
}: {
  types: string[];
  excluded: ReadonlySet<string>;
  isMaster: boolean;
  onChange: (excluded: Set<string>) => void;
}) {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const selected = types.filter((type) => !excluded.has(type));
  const allSelected = selected.length === types.length;

  // The menu stays open while types are ticked: a click elsewhere, or the Escape key, closes it.
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !container.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  function toggle(type: string) {
    const next = new Set(excluded);
    if (!next.delete(type)) next.add(type);
    onChange(next);
  }

  const summary = allSelected ? "" : ` : ${selected.length ? selected.map((type) => getTypeLabel(type, isMaster)).join(", ") : "aucun"}`;
  return (
    <div className="type-filter" ref={container}>
      <span className="filter-label">Type</span>
      <button
        className="type-filter-trigger"
        type="button"
        aria-label={`Filtrer par type${summary}`}
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((current) => !current)}
      >
        {selected.length === 1 && !allSelected
          ? <TypeIcon type={selected[0]} isMaster={isMaster} />
          : <span aria-hidden="true">{allSelected ? "Tous" : selected.length ? `${selected.length} types` : "Aucun"}</span>}
        <span aria-hidden="true">⌄</span>
      </button>
      {open && (
        <div className="type-filter-menu" role="group" aria-label="Filtrer par type">
          <button
            type="button"
            className="type-filter-all"
            aria-label={allSelected ? "Aucun type" : "Tous les types"}
            onClick={() => onChange(new Set(allSelected ? types : []))}
          >
            {allSelected ? "Aucun" : "Tous"}
          </button>
          {types.map((type) => (
            <button
              key={type}
              type="button"
              aria-label={getTypeLabel(type, isMaster)}
              aria-pressed={!excluded.has(type)}
              onClick={() => toggle(type)}
            >
              <TypeIcon type={type} isMaster={isMaster} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** The logo next to the name: grey until the user marks the Pokémon as captured, which is kept for their account. */
function CaptureToggle({ pokemon, captured }: { pokemon: PokemonEntry; captured: boolean }) {
  return (
    <button
      type="button"
      className="capture-toggle"
      aria-label={`Capturé : ${pokemon.nameFr}`}
      aria-pressed={captured}
      title={captured ? "Capturé (cliquer pour annuler)" : "Marquer comme capturé"}
      onClick={() => toggleCaptured(pokemon.id)}
    >
      <img src={captureIcon} alt="" />
    </button>
  );
}

/** One Pokémon of a list. A click anywhere on the row opens its sheet, except on the capture logo. */
const PokemonRow = memo(function PokemonRow({
  pokemon,
  details,
  title,
  selected,
  captured,
  isMaster,
  artworkWidth,
  onSelect,
}: {
  pokemon: PokemonEntry;
  /** What follows the French name. */
  details: string;
  title?: string;
  selected: boolean;
  captured: boolean;
  isMaster: boolean;
  /** Width of the artwork in pixels, or null when the spoiler mode hides it. */
  artworkWidth: number | null;
  onSelect: (pokemon: PokemonEntry) => void;
}) {
  return (
    <div
      className={`pokemon-row type-frame${selected ? " selected" : ""}${artworkWidth === null ? " without-art" : ""}`}
      style={typeFrame(pokemon.types)}
      title={title}
    >
      {artworkWidth !== null && <PokemonArtwork pokemon={pokemon} className="pokemon-list-art" lazy thumbnail={artworkWidth} />}
      <CaptureToggle pokemon={pokemon} captured={captured} />
      <button className="pokemon-row-open" type="button" aria-current={selected || undefined} onClick={() => onSelect(pokemon)}>
        <span className="pokemon-list-name">
          <strong>{pokemon.nameFr}</strong>
          <small>{details}</small>
        </span>
      </button>
      <TypeIcons types={pokemon.types} isMaster={isMaster} />
    </div>
  );
});

function PokemonDetails({ pokemon, isMaster, captured }: { pokemon: PokemonEntry | null; isMaster: boolean; captured: boolean }) {
  const [level, setLevel] = useState(5);
  const [levelInput, setLevelInput] = useState("5");
  const [shiny, setShiny] = useState(false);
  // "base", "a" (attacking) or the letter of another artwork: see src/components/artworkPoses.ts.
  const [pose, setPose] = useState("base");

  function updateLevel(value: number) {
    const nextLevel = Math.min(100, Math.max(1, Math.round(value)));
    setLevel(nextLevel);
    setLevelInput(String(nextLevel));
  }

  if (!pokemon) return <p className="empty">Sélectionne un Pokémon pour consulter sa fiche.</p>;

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
  const habitats = habitatLines(pokemon, isMaster);
  const statsAtLevel = pokemon.baseStats ? calculateStats(pokemon.baseStats, level) : null;
  const official = pokemon.category === "official";

  return (
    <>
      <div className="pokemon-detail-intro">
      <div className="pokemon-detail-figure">
      <div className={`pokemon-detail-art-wrap${pokemon.id === "U487O+890" ? " transparent-art" : ""}`}>
        <PokemonArtwork pokemon={pokemon} className="pokemon-detail-art" variant={artwork.variant} />
      </div>
      <div className="artwork-toggles">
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
            <span className={shownSex === "m" ? "shown" : undefined}>♂️</span>
            <span aria-hidden="true">/</span>
            <span className={shownSex === "f" ? "shown" : undefined}>♀️</span>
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
        {isMaster && <DirectionToggle pokemon={pokemon} />}
      </div>
      {shownLabel && <p className="artwork-caption">Illustration : {shownLabel}</p>}
      {artwork.notice && <p className="artwork-unavailable">{artwork.notice}</p>}
      </div>
      <p className="eyebrow">
        {official
          ? "Pokémon officiel"
          : pokemon.category === "sinnoh" ? "Pokémon de Sinnoh" : pokemon.category === "custom" ? "Pokémon personnalisé" : "Pokémon d’Uneon"}
        {/* The number of an official Pokémon is no secret; the identifiers of the workbook are for the game master. */}
        {(isMaster || official) && ` · ${pokemon.id}`}
      </p>
      <div className="pokemon-detail-title">
        <CaptureToggle pokemon={pokemon} captured={captured} />
        <h2>
          {pokemon.emoji && <span className="pokemon-emoji" aria-hidden="true">{pokemon.emoji}</span>}
          {/* The name of an official Pokémon leads to its page; another one to where the artwork shown comes from. */}
          {pokemon.page
            ? <a href={pokemon.page} target="_blank" rel="noreferrer" title="Voir sa page sur Poképédia">{pokemon.nameFr}</a>
            : source ? <a href={source} target="_blank" rel="noreferrer" title="Voir l’illustration d’origine">{pokemon.nameFr}</a> : pokemon.nameFr}
        </h2>
      </div>
      <div className="pokemon-detail-name-meta">
        {pokemon.nameEn && <p className="pokemon-name-en">{pokemon.nameEn}</p>}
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
      {pokemon.evolution && <p><b>Évolution :</b> {pokemon.evolution}</p>}
      {pokemon.movement && <p><b>Déplacement :</b> {pokemon.movement}</p>}
      {pokemon.description && <p><b>Information :</b> {pokemon.description}</p>}
      </div>
      {habitats.length > 0 && (
        <section className="pokemon-habitats" aria-labelledby="habitat-title">
          <h3 id="habitat-title">Habitats</h3>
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
      {(official || isMaster) && <SpeciesFacts pokemon={pokemon} />}
      {isMaster && (
        <section className="pokemon-stats" aria-labelledby="stats-title">
          <h3 id="stats-title">Statistiques de base</h3>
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
              {pokemon.baseStats.map((value, index) => (
                <div className="pokemon-stat" key={STAT_LABELS[index]}>
                  <span>{STAT_LABELS[index]}</span>
                  <b>{value}</b>
                  <span className="pokemon-stat-bar"><i style={{ width: `${Math.min(100, value / (pokemon.nameFr === "Cadavroc" ? 320 : MAX_BASE_STAT) * 100)}%` }} /></span>
                  <strong className="pokemon-level-stat" aria-label={`${STAT_LABELS[index]} au niveau ${level}`}>{statsAtLevel[index]}</strong>
                </div>
              ))}
            </>
          ) : <p>Statistiques de cette forme non renseignées.</p>}
        </section>
      )}
    </>
  );
}

export default function PokedexScreen({ onBack, isMaster = false }: { onBack: () => void; isMaster?: boolean }) {
  // Only a game master may switch between both views; anyone else stays in the player view.
  const [masterChoice, setMasterChoice] = useState<boolean | null>(null);
  const masterView = isMaster && (masterChoice ?? true);
  const { spoilers, captured } = useUserData();
  // Until the user chooses: hidden for players, shown for game masters.
  const spoilersHidden = (spoilers ?? (isMaster ? "shown" : "hidden")) === "hidden";
  const [listArtSize, setListArtSize] = useState(storedListArtSize);
  const [category, setCategory] = useState<Category>("uneon");
  const [query, setQuery] = useState("");
  // The habitat chosen in the list of habitats of each tab; none stands for ALL_ZONES ("Tous"), the whole region
  // of the tab. Each tab keeps its own: what one tab shows never depends on the tab seen before it.
  const [selectedZones, setSelectedZones] = useState<Partial<Record<Category, string>>>({});
  const [zonesFolded, setZonesFolded] = useState(storedZonesFolded);
  // The types unticked in the filter: none at first, so every type is shown.
  const [excludedTypes, setExcludedTypes] = useState<ReadonlySet<string>>(() => new Set());
  const [captureFilter, setCaptureFilter] = useState<CaptureFilter>("all");
  const [selected, setSelected] = useState<PokemonEntry | null>(null);

  const availablePokemon = useMemo(
    () => pokedex.filter((pokemon) =>
      (masterView || (pokemon.category !== "sinnoh" && !HIDDEN_FROM_PLAYERS.has(pokemon.nameFr)))
      && !(spoilersHidden && isSpoilerForm(pokemon))),
    [masterView, spoilersHidden],
  );
  // A sheet left open by a Pokémon that is no longer listed (spoiler mode, player view) is closed.
  useEffect(() => {
    if (selected && !availablePokemon.includes(selected)) setSelected(null);
  }, [selected, availablePokemon]);
  /** The filters shared by every habitat: a Pokémon stays when one of its types is ticked, and for its capture. */
  const passesFilters = useCallback((pokemon: PokemonEntry) =>
    (excludedTypes.size === 0 || pokemon.types.some((type) => !excludedTypes.has(getTypeGroup(type))))
    && (captureFilter === "all" || captured.has(pokemon.id) === (captureFilter === "captured")),
  [excludedTypes, captureFilter, captured]);
  const categoryPokemon = useMemo(
    () => availablePokemon.filter((pokemon) => pokemon.category === category),
    [availablePokemon, category],
  );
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
    () => (category === "sinnoh" ? SINNOH_ZONES : UNEON_ZONES).filter((zone) =>
      (category === "uneon" && zone === FIRST_TOWN) || zoneCandidates.some((pokemon) => isFoundIn(pokemon, zone, masterView)),
    ),
    [zoneCandidates, category, masterView],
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
    const matching = (list: PokemonEntry[]) => search ? list.filter((pokemon) => matchesSearch(pokemon, search)) : list;
    const named = matching(filteredPokemon);
    const namedInZones = zonePool === filteredPokemon ? named : matching(zonePool);
    const found = zone === ALL_ZONES ? named : namedInZones.filter((pokemon) => isFoundIn(pokemon, zone, masterView));
    const namedZones = search && !found.length ? zones.filter((name) => normalize(name).includes(search)) : [];
    // `counted`: the Pokémon counted beside each habitat. With a search, the counts tell where its Pokémon are found.
    // `all`: those of "Tous", the whole region of the tab.
    if (!namedZones.length) return { pokemon: found, zones, zone, counted: namedInZones, all: named.length, searchesZones: false };
    return {
      pokemon: zonePool.filter((pokemon) => namedZones.some((name) => isFoundIn(pokemon, name, masterView))),
      zones: namedZones,
      // The rows tell how each Pokémon is met in one habitat: none when the search names several.
      zone: namedZones.length === 1 ? namedZones[0] : ALL_ZONES,
      counted: zonePool,
      all: filteredPokemon.length,
      searchesZones: true,
    };
  }, [query, zone, zones, filteredPokemon, zonePool, masterView]);
  const zoneCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const pokemon of listing.counted) {
      for (const name of new Set(visibleHabitatEntries(pokemon, masterView).map((entry) => entry.zone))) {
        counts.set(name, (counts.get(name) ?? 0) + 1);
      }
    }
    return counts;
  }, [listing.counted, masterView]);

  const shownZones = listing.zones;
  const habitatListRef = useRef<HTMLElement>(null);
  // A habitat name too long for one line wraps: narrow it to its longest line, so the Pokémon count gets the room left.
  useLayoutEffect(() => {
    const list = habitatListRef.current;
    if (zonesFolded || !list || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => shrinkToLongestLine(list.querySelectorAll<HTMLElement>(".habitat-name")));
    observer.observe(list);
    return () => observer.disconnect();
  }, [zonesFolded, shownZones]);

  // The slider moves by small steps: the reduced images only change when the artwork passes one of these widths.
  // No artwork in the rows while the spoiler mode hides it: the sheet still shows it.
  const artworkWidth = spoilersHidden ? null : [48, 96].find((width) => listArtSize <= width) ?? LIST_ART_SIZE.max;
  const selectedId = selected?.id;
  // Rows are rebuilt only when their content changes, not at each step of the slider (which only sets a CSS variable).
  const rows = useMemo(() => listing.pokemon.map((pokemon) => {
    // In a habitat, each row tells how the Pokémon is met there.
    const methods = listing.zone === ALL_ZONES
      ? ""
      : visibleHabitatEntries(pokemon, masterView).find((entry) => entry.zone === listing.zone)?.methods.join(", ") ?? "";
    return (
      <PokemonRow
        key={pokemon.id}
        pokemon={pokemon}
        details={rowDetails([
          pokemon.nameEn ?? (listing.zone === ALL_ZONES && "Nom anglais non renseigné"),
          (masterView || pokemon.category === "official") && pokemon.id,
          methods,
        ])}
        title={methods || undefined}
        selected={selectedId === pokemon.id}
        captured={captured.has(pokemon.id)}
        isMaster={masterView}
        artworkWidth={artworkWidth}
        onSelect={setSelected}
      />
    );
  }), [listing, selectedId, captured, masterView, artworkWidth]);
  const capturedCount = useMemo(() => listing.pokemon.filter((pokemon) => captured.has(pokemon.id)).length, [listing, captured]);
  const resultCount = `${listing.pokemon.length} Pokémon${capturedCount && captureFilter === "all" ? ` · ${capturedCount} capturé${capturedCount > 1 ? "s" : ""}` : ""}`;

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

  function changeCaptureFilter(value: CaptureFilter) {
    setCaptureFilter(value);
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
    ...(masterView ? [{ value: "sinnoh" as const, label: "Sinnoh" }] : []),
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
    <main
      className={`pokedex-page ${selected ? "shows-sheet" : "fits-window"}`}
      style={{ "--list-art-size": `${listArtSize}px` } as CSSProperties}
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
              Vue {masterView ? "Meneur" : "Joueur"}
            </button>
          )}
          <button
            className="secondary"
            type="button"
            aria-pressed={!spoilersHidden}
            title={spoilersHidden
              ? "Images des listes masquées, Méga et Gigamax absents"
              : "Images des listes, Méga et Gigamax affichés"}
            onClick={() => setSpoilers(spoilersHidden ? "shown" : "hidden")}
          >
            Mode spoiler : {spoilersHidden ? "cachés" : "affichés"}
          </button>
          <SiteControls className="secondary" />
          <button className="secondary" type="button" onClick={onBack}>Retour aux tables</button>
        </div>
      </header>

      <nav className="pokedex-tabs" aria-label="Listes du Pokédex">
        {categories.map(({ value, label }) => (
          <button className={category === value ? "active" : ""} key={value} type="button" onClick={() => changeCategory(value)}>
            {label} <span>{availablePokemon.filter((pokemon) => pokemon.category === value).length}</span>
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
              ? "Nom français, anglais ou numéro"
              : masterView ? "Nom français, anglais, ID ou habitat" : "Nom français, anglais ou habitat"}
          />
        </label>
        <TypeFilter types={types} excluded={excludedTypes} isMaster={masterView} onChange={changeTypes} />
        <label>
          <span>Capture</span>
          <select value={captureFilter} onChange={(event) => changeCaptureFilter(event.target.value as CaptureFilter)}>
            <option value="all">Tous</option>
            <option value="captured">Capturés</option>
            <option value="missing">Non capturés</option>
          </select>
        </label>
        {!spoilersHidden && (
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
      <div className={`pokedex-layout${zonesFolded ? " zones-folded" : ""}`}>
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
        <section className="pokedex-list-panel panel" aria-label="Résultats du Pokédex">
          <div className="pokedex-list-header">
            <h2>{listing.searchesZones && listing.zone === ALL_ZONES ? `${shownZones.length} habitats` : zoneLabel(listing.zone)}</h2>
            <div className="pokedex-result-count">{resultCount}</div>
          </div>
          {listing.pokemon.length ? (
            <div className="pokemon-list" data-lazy-scroll>{rows}</div>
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
        <aside className={`pokedex-detail panel${selected ? " type-frame" : ""}`} style={selected ? typeFrame(selected.types) : undefined} aria-label="Détails du Pokémon sélectionné">
          <PokemonDetails key={selected?.id ?? "empty"} pokemon={selected} isMaster={masterView} captured={Boolean(selected && captured.has(selected.id))} />
        </aside>
      </div>
    </main>
  );
}
