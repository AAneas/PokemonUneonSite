import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import pokemonData from "./data/pokedex.json";
import { getTypeMatchups } from "./data/typeEffectiveness";
import { PokemonArtwork, hasArtworkVariant, type ArtworkVariant } from "./components/PokemonArtwork";
import { ThemeToggle } from "./components/ThemeToggle";
import { getTypeLabel, TypeIcon } from "./components/TypeIcon";
import { shrinkToLongestLine } from "./components/wrappedText";
import type { PokemonEntry } from "./types/pokemon";

const pokedex = pokemonData as PokemonEntry[];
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
  "Monde distorsion": "🌀",
  "Colonnes Lance": "🏛️",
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
type View = "pokedex" | "habitats";

function normalize(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/** The lines of the "Habitat" column of the workbook: one per place. */
function rawHabitatLines(pokemon: PokemonEntry): string[] {
  return (pokemon.habitat ?? "").split(/,|\r?\n/).map((habitat) => habitat.trim()).filter(Boolean);
}

function habitatLines(pokemon: PokemonEntry, isMaster: boolean): string[] {
  const habitats = rawHabitatLines(pokemon)
    .filter((habitat) => (isMaster || (!MASTER_ONLY_HABITAT.test(habitat) && !/casino/i.test(habitat) && !/monde distorsion/i.test(habitat))));
  return habitats
    .map((habitat) => isMaster
      ? habitat
      : habitat.replace(/(^|:\s*)(?:Route|Ville|Grande ville)\b[^:]*:\s*/i, (_match, prefix: string) => prefix ? " : " : "").trim())
    .filter(Boolean);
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
      isMaster || (!encounter.postGame && !encounter.casino),
    );
    if (!visibleEncounters.length) return [];

    const methods = ENCOUNTER_METHODS.filter((method) =>
      visibleEncounters.some((encounter) => encounter.methods.includes(method)),
    );
    if (isMaster && visibleEncounters.some((encounter) => encounter.postGame)) methods.push("Après la fin du jeu");
    if (isMaster && visibleEncounters.some((encounter) => encounter.casino)) methods.push("Casino");
    return [{ zone, methods }];
  });
  if (!isMaster) return entries;

  const lines = rawHabitatLines(pokemon);
  for (const { zone, pattern, strip } of MASTER_ZONES) {
    const matching = lines.filter((line) => pattern.test(line));
    if (!matching.length) continue;
    const conditions = matching.map((line) => line.replace(strip, "").trim()).filter(Boolean);
    entries.push({ zone, methods: [...new Set(conditions)] });
  }
  return entries;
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

function TypeFilter({
  types,
  value,
  isMaster,
  onChange,
}: {
  types: string[];
  value: string;
  isMaster: boolean;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const selectedType = value === "all" ? null : value;

  function chooseType(type: string) {
    onChange(type);
    setOpen(false);
  }

  return (
    <div className="type-filter">
      <span className="filter-label">Type</span>
      <button
        className="type-filter-trigger"
        type="button"
        aria-label={`Filtrer par type${selectedType ? ` : ${getTypeLabel(selectedType, isMaster)}` : ""}`}
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((current) => !current)}
      >
        {selectedType ? <TypeIcon type={selectedType} isMaster={isMaster} /> : <span aria-hidden="true">Tous</span>}
        <span aria-hidden="true">⌄</span>
      </button>
      {open && (
        <div className="type-filter-menu" role="group" aria-label="Filtrer par type">
          <button type="button" aria-label="Tous les types" aria-pressed={value === "all"} onClick={() => chooseType("all")}>
            Tous les types
          </button>
          {types.map((type) => (
            <button
              key={type}
              type="button"
              aria-label={getTypeLabel(type, isMaster)}
              aria-pressed={value === type}
              onClick={() => chooseType(type)}
            >
              <TypeIcon type={type} isMaster={isMaster} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function PokemonDetails({ pokemon, isMaster }: { pokemon: PokemonEntry | null; isMaster: boolean }) {
  const [level, setLevel] = useState(5);
  const [levelInput, setLevelInput] = useState("5");
  const [shiny, setShiny] = useState(false);
  const [alternate, setAlternate] = useState(false);

  function updateLevel(value: number) {
    const nextLevel = Math.min(100, Math.max(1, Math.round(value)));
    setLevel(nextLevel);
    setLevelInput(String(nextLevel));
  }

  if (!pokemon) return <p className="empty">Sélectionne un Pokémon pour consulter sa fiche.</p>;

  const requestedVariant: ArtworkVariant = shiny && alternate
    ? "shinyAlternate"
    : alternate
      ? "alternate"
      : shiny
        ? "shiny"
        : "normal";
  const variantAvailable = hasArtworkVariant(pokemon, requestedVariant);
  const variant: ArtworkVariant = shiny && alternate && !variantAvailable
    ? hasArtworkVariant(pokemon, "alternate")
      ? "alternate"
      : hasArtworkVariant(pokemon, "shiny")
        ? "shiny"
        : "normal"
    : requestedVariant;
  const relations = getTypeMatchups(pokemon.types);
  const habitats = habitatLines(pokemon, isMaster);
  const statsAtLevel = pokemon.baseStats ? calculateStats(pokemon.baseStats, level) : null;

  return (
    <>
      <div className="pokemon-detail-intro">
      <div className="pokemon-detail-figure">
      <div className={`pokemon-detail-art-wrap${pokemon.id === "U487O+890" ? " transparent-art" : ""}`}>
        <PokemonArtwork pokemon={pokemon} className="pokemon-detail-art" variant={variant} />
      </div>
      <div className="artwork-toggles">
        {(hasArtworkVariant(pokemon, "shiny") || hasArtworkVariant(pokemon, "shinyAlternate")) && (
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
        {(hasArtworkVariant(pokemon, "alternate") || hasArtworkVariant(pokemon, "shinyAlternate")) && (
          <button
            type="button"
            className="artwork-toggle"
            aria-label="Version attaquante"
            aria-pressed={alternate}
            onClick={() => setAlternate((current) => !current)}
          >
            A
          </button>
        )}
      </div>
      {shiny && alternate && !variantAvailable && (
        <p className="artwork-unavailable">La version attaquante chromatique n’est pas disponible pour cette forme.</p>
      )}
      </div>
      <p className="eyebrow">
        {pokemon.category === "sinnoh" ? "Pokémon de Sinnoh" : pokemon.category === "custom" ? "Pokémon personnalisé" : "Pokémon d’Uneon"}{isMaster && ` · ${pokemon.id}`}
      </p>
      <h2>{pokemon.nameFr}</h2>
      <div className="pokemon-detail-name-meta">
        {pokemon.nameEn && <p className="pokemon-name-en">{pokemon.nameEn}</p>}
        <TypeIcons types={pokemon.types} isMaster={isMaster} className="detail-types" />
      </div>
      {pokemon.ability && <p><b>Talent :</b> <a href={talentUrl(pokemon.ability)} target="_blank" rel="noreferrer">{pokemon.ability}</a>{isMaster && pokemon.starterAbility && <> · <b>Si Pokémon de départ :</b> <a href={talentUrl(pokemon.starterAbility)} target="_blank" rel="noreferrer">{pokemon.starterAbility}</a></>}</p>}
      {!pokemon.ability && isMaster && pokemon.starterAbility && <p><b>Si Pokémon de départ :</b> <a href={talentUrl(pokemon.starterAbility)} target="_blank" rel="noreferrer">{pokemon.starterAbility}</a></p>}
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
  const [masterView, setMasterView] = useState(isMaster);
  const [listArtSize, setListArtSize] = useState(storedListArtSize);
  const [category, setCategory] = useState<Category>("uneon");
  const [view, setView] = useState<View>("pokedex");
  const [query, setQuery] = useState("");
  const [habitatQuery, setHabitatQuery] = useState("");
  const [selectedHabitat, setSelectedHabitat] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [selected, setSelected] = useState<PokemonEntry | null>(null);

  const availablePokemon = useMemo(
    () => pokedex.filter((pokemon) => masterView || (pokemon.category !== "sinnoh" && !HIDDEN_FROM_PLAYERS.has(pokemon.nameFr))),
    [masterView],
  );
  const categoryPokemon = useMemo(
    () => category === "official" ? [] : availablePokemon.filter((pokemon) => pokemon.category === category),
    [availablePokemon, category],
  );
  const types = useMemo(
    () => [...new Set(categoryPokemon.flatMap((pokemon) => pokemon.types))].sort((a, b) => a.localeCompare(b, "fr")),
    [categoryPokemon],
  );
  const filtered = useMemo(() => {
    const search = normalize(query.trim());
    return categoryPokemon.filter((pokemon) => {
      if (typeFilter !== "all" && !pokemon.types.includes(typeFilter)) return false;
      if (!search) return true;
      return [pokemon.nameFr, pokemon.nameEn ?? "", pokemon.id, pokemon.sourceId]
        .some((value) => normalize(value).includes(search));
    });
  }, [categoryPokemon, query, typeFilter]);
  const allHabitats = useMemo(
    () => HABITAT_ZONE_ORDER.filter((zone) =>
      zone === "Bourg Saint Fines-Herbes" || categoryPokemon.some((pokemon) => visibleHabitatEntries(pokemon, masterView).some((habitat) => habitat.zone === zone)),
    ),
    [categoryPokemon, masterView],
  );
  const habitatPokemon = useMemo(
    () => categoryPokemon.filter((pokemon) =>
      (typeFilter === "all" || pokemon.types.includes(typeFilter))
      && visibleHabitatEntries(pokemon, masterView).some((habitat) => habitat.zone === selectedHabitat),
    ),
    [categoryPokemon, typeFilter, masterView, selectedHabitat],
  );

  const habitatSearchResults = useMemo(() => {
    const search = normalize(habitatQuery.trim());
    if (!search) return { pokemon: habitatPokemon, habitats: allHabitats };
    // Search Pokémon within the selected habitat first
    const pokemonResults = habitatPokemon.filter((pokemon) =>
      [pokemon.nameFr, pokemon.nameEn ?? "", pokemon.id, pokemon.sourceId]
        .some((value) => normalize(value).includes(search)),
    );
    if (pokemonResults.length > 0) {
      return { pokemon: pokemonResults, habitats: allHabitats };
    }
    // No Pokémon results in selected habitat → filter habitats
    const habitatMatches = allHabitats.filter((zone) => normalize(zone).includes(search));
    return { pokemon: categoryPokemon.filter((pokemon) =>
      visibleHabitatEntries(pokemon, masterView).some((h) => habitatMatches.includes(h.zone))),
      habitats: habitatMatches };
  }, [habitatPokemon, habitatQuery, typeFilter, masterView, allHabitats, categoryPokemon]);

  const shownHabitats = habitatQuery.trim() ? habitatSearchResults.habitats : allHabitats;
  const habitatListRef = useRef<HTMLElement>(null);
  // A habitat name too long for one line wraps: narrow it to its longest line, so the Pokémon count gets the room left.
  useLayoutEffect(() => {
    const list = habitatListRef.current;
    if (!list || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => shrinkToLongestLine(list.querySelectorAll<HTMLElement>(".habitat-name")));
    observer.observe(list);
    return () => observer.disconnect();
  }, [view, shownHabitats]);

  const visibleItems = view === "habitats" && habitatQuery.trim()
    ? habitatSearchResults.pokemon
    : view === "habitats"
      ? habitatPokemon
      : filtered;

  // The slider moves by small steps: the reduced images only change when the artwork passes one of these widths.
  const artworkWidth = [48, 96].find((width) => listArtSize <= width) ?? LIST_ART_SIZE.max;
  const selectedId = selected?.id;
  // Rows are rebuilt only when their content changes, not at each step of the slider (which only sets a CSS variable).
  const pokedexRows = useMemo(() => view !== "pokedex" ? null : filtered.map((pokemon) => (
    <button
      className={`pokemon-row${selectedId === pokemon.id ? " selected" : ""}`}
      key={pokemon.id}
      type="button"
      onClick={() => setSelected(pokemon)}
    >
      <PokemonArtwork pokemon={pokemon} className="pokemon-list-art" lazy thumbnail={artworkWidth} />
      <span className="pokemon-list-name">
        <strong>{pokemon.nameFr}</strong>
        <small>{rowDetails([pokemon.nameEn ?? "Nom anglais non renseigné", masterView && pokemon.id])}</small>
      </span>
      <TypeIcons types={pokemon.types} isMaster={masterView} />
    </button>
  )), [view, filtered, selectedId, masterView, artworkWidth]);
  const habitatRows = useMemo(() => view !== "habitats" ? null : visibleItems.map((pokemon) => {
    const methods = visibleHabitatEntries(pokemon, masterView)
      .find((entry) => entry.zone === selectedHabitat)?.methods ?? [];
    return (
      <button
        className={`pokemon-row${selectedId === pokemon.id ? " selected" : ""}`}
        key={pokemon.id}
        type="button"
        title={methods.join(", ")}
        onClick={() => setSelected(pokemon)}
      >
        <PokemonArtwork pokemon={pokemon} className="pokemon-list-art" lazy thumbnail={artworkWidth} />
        <span className="pokemon-list-name">
          <strong>{pokemon.nameFr}</strong>
          <small>{rowDetails([pokemon.nameEn, masterView && pokemon.id, methods.join(", ")])}</small>
        </span>
        <TypeIcons types={pokemon.types} isMaster={masterView} />
      </button>
    );
  }), [view, visibleItems, selectedId, masterView, artworkWidth, selectedHabitat]);

  function changeCategory(value: Category) {
    setCategory(value);
    setSelected(null);
  }

  function changeSearch(value: string) {
    setQuery(value);
    setSelected(null);
  }

  function changeHabitatSearch(value: string) {
    setHabitatQuery(value);
    const search = normalize(value.trim());
    // Keep the selected habitat while the search matches one of its Pokémon
    const matchesSelectedHabitatPokemon = search !== "" && habitatPokemon.some((pokemon) =>
      [pokemon.nameFr, pokemon.nameEn ?? "", pokemon.id, pokemon.sourceId]
        .some((field) => normalize(field).includes(search)),
    );
    if (!matchesSelectedHabitatPokemon) {
      // Reset selected habitat if it no longer matches
      const matches = HABITAT_ZONE_ORDER.filter((zone) =>
        zone === "Bourg Saint Fines-Herbes" || categoryPokemon.some((pokemon) => visibleHabitatEntries(pokemon, masterView).some((habitat) => habitat.zone === zone)),
      ).filter((zone) => !search || normalize(zone).includes(search));
      if (!matches.includes(selectedHabitat)) {
        setSelectedHabitat(matches[0] ?? "");
      }
    }
    setSelected(null);
  }

  function changeView(value: View) {
    setView(value);
    setSelected(null);
  }

  function changeType(value: string) {
    setTypeFilter(value);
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
    setMasterView(nextMasterView);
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

  // The official tab only holds a notice: every other one has lists next to the Pokémon sheet.
  const showsLists = category !== "official" || view !== "pokedex";
  // While no sheet is open, the page fits in the window and only the lists scroll.
  const fitsWindow = showsLists && !selected;
  // Once a sheet is open, the lists are as tall as that sheet.
  const showsSheet = showsLists && Boolean(selected);

  return (
    <main
      className={`pokedex-page${fitsWindow ? " fits-window" : ""}${showsSheet ? " shows-sheet" : ""}`}
      style={{ "--list-art-size": `${listArtSize}px` } as CSSProperties}
    >
      <header className="pokedex-header">
        <h1>Pokédex</h1>
        <div className="pokedex-header-actions">
          <button
            className="secondary"
            type="button"
            aria-label={`Passer en vue ${masterView ? "Joueur" : "Meneur"}`}
            aria-pressed={masterView}
            onClick={changeRoleView}
          >
            Vue {masterView ? "Meneur" : "Joueur"}
          </button>
          <ThemeToggle className="secondary" />
          <button className="secondary" type="button" onClick={onBack}>Retour aux tables</button>
        </div>
      </header>

      <nav className="pokedex-tabs" aria-label="Listes du Pokédex">
        {categories.map(({ value, label }) => (
          <button className={view === "pokedex" && category === value ? "active" : ""} key={value} type="button" onClick={() => { changeCategory(value); changeView("pokedex"); }}>
            {label} {value !== "official" && <span>{availablePokemon.filter((pokemon) => pokemon.category === value).length}</span>}
          </button>
        ))}
        <button className={view === "habitats" ? "active" : ""} type="button" onClick={() => changeView("habitats")}>Par habitat</button>
      </nav>

      {!showsLists ? (
        <section className="pokedex-empty panel">
          <h2>Pokémon officiels</h2>
          <p>Les données officielles ne figurent pas dans le classeur importé. Elles seront ajoutées depuis les sources prévues dans une étape dédiée.</p>
        </section>
      ) : (
        <>
          <div className="pokedex-filters">
            {view === "pokedex" ? (
              <label>
                <span>Rechercher un Pokémon</span>
                <input
                  type="search"
                  value={query}
                  onChange={(event) => changeSearch(event.target.value)}
                  placeholder={masterView ? "Nom français, anglais ou ID" : "Nom français ou anglais"}
                />
              </label>
            ) : (
              <label>
                <span>Rechercher un Pokémon ou un habitat</span>
                <input
                  type="search"
                  value={habitatQuery}
                  onChange={(event) => changeHabitatSearch(event.target.value)}
                  placeholder={masterView ? "Nom de Pokémon, ID ou habitat" : "Nom de Pokémon ou habitat"}
                />
              </label>
            )}
            <TypeFilter types={types} value={typeFilter} isMaster={masterView} onChange={changeType} />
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
          </div>
           {view === "pokedex" ? (
             <div className="pokedex-layout">
               <section className="pokedex-list-panel panel" aria-label="Résultats du Pokédex">
                 <div className="pokedex-result-count">{filtered.length} Pokémon</div>
                 {category === "official" ? (
                   <p className="empty">Les données officielles ne sont pas importées.</p>
                 ) : filtered.length ? (
                   <div className="pokemon-list" data-lazy-scroll>{pokedexRows}</div>
                 ) : (
                   <p className="empty">Aucun Pokémon ne correspond à cette recherche.</p>
                 )}
               </section>
              <aside className="pokedex-detail panel" aria-label="Détails du Pokémon sélectionné">
                <PokemonDetails key={selected?.id ?? "empty"} pokemon={selected} isMaster={masterView} />
              </aside>
            </div>
              ) : (
            <div className="habitat-layout">
              <section className="habitat-list panel" aria-label="Liste des habitats" ref={habitatListRef}>
                <h2>Par habitat</h2>
                {shownHabitats.length ? shownHabitats.map((habitat) => {
                  const count = categoryPokemon.filter((pokemon) =>
                    (typeFilter === "all" || pokemon.types.includes(typeFilter))
                    && visibleHabitatEntries(pokemon, masterView).some((entry) => entry.zone === habitat),
                  ).length;
                  // Written in full when the habitat name leaves room for it, otherwise shorter and shorter.
                  const countTexts = [`${count} Pokémon`, `${count} Pkmn`, `${count} Pk`, `${count}P`, `${count}`];
                  return (
                    <button className={habitat === selectedHabitat ? "active" : ""} type="button" key={habitat} onClick={() => { setSelectedHabitat(habitat); setSelected(null); }}>
                      <span className="habitat-name">{habitatEmoji(habitat) ? `${habitatEmoji(habitat)} ` : ""}{habitat}</span><small><FittingText texts={countTexts} /></small>
                    </button>
                  );
                }) : <p className="empty">Aucun habitat renseigné.</p>}
              </section>
              <section className="habitat-pokemon panel" aria-label="Pokémon de l’habitat sélectionné">
                <div className="habitat-pokemon-header">
                  {/* A habitat of the master view is forgotten when the preview goes back to the player view. */}
                  <h2>{allHabitats.includes(selectedHabitat) ? selectedHabitat : "Choisis un habitat"}</h2>
                  <div className="pokedex-result-count">{visibleItems.length} Pokémon</div>
                </div>
                {visibleItems.length ? (
                  <div className="pokemon-list" data-lazy-scroll>{habitatRows}</div>
                ) : <p className="empty">Aucun Pokémon trouvé dans cet habitat.</p>}
              </section>
              <aside className="pokedex-detail panel" aria-label="Détails du Pokémon sélectionné">
                <PokemonDetails key={selected?.id ?? "empty"} pokemon={selected} isMaster={masterView} />
              </aside>
            </div>
          )}
        </>
      )}
    </main>
  );
}
