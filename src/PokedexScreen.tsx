import { useMemo, useState } from "react";
import pokemonData from "./data/pokedex.json";
import { getTypeMatchups } from "./data/typeEffectiveness";
import { PokemonArtwork, hasArtworkVariant, type ArtworkVariant } from "./components/PokemonArtwork";
import { getTypeLabel, TypeIcon } from "./components/TypeIcon";
import type { PokemonEntry } from "./types/pokemon";

const pokedex = pokemonData as PokemonEntry[];
const PAGE_SIZE = 40;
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
};
const LONG_HABITATS = new Set(["Bourg Saint Fines-Herbes", "Regroupement Chantier", "Bourgade Âge-Lointain"]);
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

function habitatLines(pokemon: PokemonEntry, isMaster: boolean): string[] {
  if (!pokemon.habitat) return [];
  const habitats = pokemon.habitat
    .split(/,|\r?\n/)
    .map((habitat) => habitat.trim())
    .filter((habitat) => habitat && (isMaster || (!MASTER_ONLY_HABITAT.test(habitat) && !/casino/i.test(habitat) && !/monde distorsion/i.test(habitat))));
  return habitats
    .map((habitat) => isMaster
      ? habitat
      : habitat.replace(/(^|:\s*)(?:Route|Ville)\b[^:]*:\s*/i, (_match, prefix: string) => prefix ? " : " : "").trim())
    .filter(Boolean);
}

function visibleHabitatEntries(pokemon: PokemonEntry, isMaster: boolean): Array<{ zone: string; methods: string[] }> {
  return pokemon.habitats.flatMap(({ zone, encounters }) => {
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
}

function habitatEmoji(habitat: string): string {
  const parts = habitat.split(":");
  const place = normalize(parts[parts.length - 1].trim());
  const match = Object.entries(HABITAT_EMOJIS).find(([name]) =>
    place.includes(normalize(name)) || normalize(habitat).includes(normalize(name)),
  );
  return match?.[1] ?? "";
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
      <div className={`pokemon-detail-art-wrap${pokemon.id === "U487O+890" ? " transparent-art" : ""}`}>
        <PokemonArtwork pokemon={pokemon} className="pokemon-detail-art" variant={variant} />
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
      <p className="eyebrow">
        {pokemon.category === "sinnoh" ? "Pokémon de Sinnoh" : pokemon.category === "custom" ? "Pokémon personnalisé" : "Pokémon d’Uneon"} · {pokemon.id}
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
  const [darkTheme, setDarkTheme] = useState(false);
  const [category, setCategory] = useState<Category>("uneon");
  const [view, setView] = useState<View>("pokedex");
  const [query, setQuery] = useState("");
  const [habitatQuery, setHabitatQuery] = useState("");
  const [selectedHabitat, setSelectedHabitat] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [page, setPage] = useState(0);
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

  const habitatSearchResults = useMemo(() => {
    const search = normalize(habitatQuery.trim());
    if (!search) return { pokemon: categoryPokemon, habitats: allHabitats };
    const pokemonResults = categoryPokemon.filter((pokemon) =>
      (typeFilter === "all" || pokemon.types.includes(typeFilter))
      && [pokemon.nameFr, pokemon.nameEn ?? "", pokemon.id, pokemon.sourceId]
        .some((value) => normalize(value).includes(search)),
    );
    if (pokemonResults.length > 0) {
      return { pokemon: pokemonResults, habitats: allHabitats };
    }
    const habitatMatches = allHabitats.filter((zone) => normalize(zone).includes(search));
    return { pokemon: categoryPokemon.filter((pokemon) =>
      visibleHabitatEntries(pokemon, masterView).some((h) => habitatMatches.includes(h.zone))),
      habitats: habitatMatches };
  }, [categoryPokemon, habitatQuery, typeFilter, masterView, allHabitats]);

  const habitatPokemon = categoryPokemon.filter((pokemon) =>
    (typeFilter === "all" || pokemon.types.includes(typeFilter))
    && visibleHabitatEntries(pokemon, masterView).some((habitat) => habitat.zone === selectedHabitat),
  );
  const visibleItems = view === "habitats" && habitatQuery.trim()
    ? habitatSearchResults.pokemon
    : view === "habitats"
      ? habitatPokemon
      : filtered;
  const pageCount = Math.ceil(visibleItems.length / PAGE_SIZE);
  const pageItems = visibleItems.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  function changeCategory(value: Category) {
    setCategory(value);
    setPage(0);
    setSelected(null);
  }

  function changeSearch(value: string) {
    setQuery(value);
    setPage(0);
    setSelected(null);
  }

  function changeHabitatSearch(value: string) {
    setHabitatQuery(value);
    // Reset selected habitat if it no longer matches
    const search = normalize(value.trim());
    const matches = HABITAT_ZONE_ORDER.filter((zone) =>
      zone === "Bourg Saint Fines-Herbes" || categoryPokemon.some((pokemon) => visibleHabitatEntries(pokemon, masterView).some((habitat) => habitat.zone === zone)),
    ).filter((zone) => !search || normalize(zone).includes(search));
    if (!matches.includes(selectedHabitat)) {
      setSelectedHabitat(matches[0] ?? "");
    }
    setPage(0);
    setSelected(null);
  }

  function changeView(value: View) {
    setView(value);
    setPage(0);
    setSelected(null);
  }

  function changeType(value: string) {
    setTypeFilter(value);
    setPage(0);
    setSelected(null);
  }

  function changeRoleView() {
    const nextMasterView = !masterView;
    setMasterView(nextMasterView);
    if (!nextMasterView && category === "sinnoh") {
      setCategory("uneon");
      setPage(0);
      setSelected(null);
    }
  }

  const categories: Array<{ value: Category; label: string }> = [
    { value: "uneon", label: "Uneon" },
    ...(masterView ? [{ value: "sinnoh" as const, label: "Sinnoh" }] : []),
    { value: "official", label: "Pokémon officiels" },
    { value: "custom", label: "Pokémon personnalisés" },
  ];

  return (
    <main className={`pokedex-page${darkTheme ? " theme-dark" : ""}`}>
      <header className="pokedex-header">
        <div>
          <p className="eyebrow">Pokémon Uneon</p>
          <h1>Pokédex</h1>
        </div>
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
          <button
            className="secondary"
            type="button"
            aria-label={`Passer au thème ${darkTheme ? "clair" : "sombre"}`}
            aria-pressed={darkTheme}
            onClick={() => setDarkTheme((current) => !current)}
            title={darkTheme ? "Thème sombre" : "Thème clair"}
          >
            {darkTheme ? "🌛" : "🔅"}
          </button>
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

      {category === "official" && view === "pokedex" ? (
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
                  placeholder="Nom français, anglais ou ID"
                />
              </label>
            ) : (
              <label>
                <span>Rechercher un Pokémon ou un habitat</span>
                <input
                  type="search"
                  value={habitatQuery}
                  onChange={(event) => changeHabitatSearch(event.target.value)}
                  placeholder="Nom de Pokémon, ID ou habitat"
                />
              </label>
            )}
            <TypeFilter types={types} value={typeFilter} isMaster={masterView} onChange={changeType} />
          </div>
          {view === "pokedex" ? (
            <div className="pokedex-layout">
              <section className="pokedex-list-panel panel" aria-label="Résultats du Pokédex">
                <div className="pokedex-result-count">{filtered.length} Pokémon</div>
                {category === "official" ? (
                  <p className="empty">Les données officielles ne sont pas importées.</p>
                ) : pageItems.length ? (
                  <div className="pokemon-list">
                    {pageItems.map((pokemon) => (
                          <button
                            className={`pokemon-row${selected?.id === pokemon.id ? " selected" : ""}`}
                            key={pokemon.id}
                            type="button"
                            onClick={() => setSelected(pokemon)}
                          >
                            <PokemonArtwork pokemon={pokemon} className="pokemon-list-art" />
                        <span className="pokemon-list-name">
                          <strong>{pokemon.nameFr}</strong>
                          <small>{pokemon.nameEn ?? "Nom anglais non renseigné"} · {pokemon.id}</small>
                        </span>
                        <TypeIcons types={pokemon.types} isMaster={masterView} />
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="empty">Aucun Pokémon ne correspond à cette recherche.</p>
                )}
                {pageCount > 1 && (
                  <div className="pokedex-pagination">
                    <button type="button" className="secondary" onClick={() => setPage((value) => Math.max(0, value - 1))} disabled={page === 0}>Précédent</button>
                    <span>Page {page + 1} sur {pageCount}</span>
                    <button type="button" className="secondary" onClick={() => setPage((value) => Math.min(pageCount - 1, value + 1))} disabled={page + 1 >= pageCount}>Suivant</button>
                  </div>
                )}
              </section>
              <aside className="pokedex-detail panel" aria-label="Détails du Pokémon sélectionné">
                <PokemonDetails key={selected?.id ?? "empty"} pokemon={selected} isMaster={masterView} />
              </aside>
            </div>
              ) : (
            <div className="habitat-layout">
              <section className="habitat-list panel" aria-label="Liste des habitats">
                <h2>Par habitat</h2>
                { (habitatQuery.trim() ? habitatSearchResults.habitats : allHabitats).length ? (habitatQuery.trim() ? habitatSearchResults.habitats : allHabitats).map((habitat) => {
                  const count = categoryPokemon.filter((pokemon) =>
                    (typeFilter === "all" || pokemon.types.includes(typeFilter))
                    && visibleHabitatEntries(pokemon, masterView).some((entry) => entry.zone === habitat),
                  ).length;
                  const countLabel = LONG_HABITATS.has(habitat) ? `${count} Pkmn` : `${count} Pokémon`;
                  return (
                    <button className={habitat === selectedHabitat ? "active" : ""} type="button" key={habitat} onClick={() => { setSelectedHabitat(habitat); setSelected(null); setPage(0); }}>
                      <span>{habitatEmoji(habitat) ? `${habitatEmoji(habitat)} ` : ""}{habitat}</span><small>{countLabel}</small>
                    </button>
                  );
                }) : <p className="empty">Aucun habitat renseigné.</p>}
              </section>
              <section className="habitat-pokemon panel" aria-label="Pokémon de l’habitat sélectionné">
                <div className="habitat-pokemon-header">
                  <h2>{selectedHabitat || "Choisis un habitat"}</h2>
                  <div className="pokedex-result-count">{visibleItems.length} Pokémon</div>
                </div>
                {pageItems.length ? (
                  <div className="pokemon-list">
                    {pageItems.map((pokemon) => {
                      const methods = visibleHabitatEntries(pokemon, masterView)
                        .find((entry) => entry.zone === selectedHabitat)?.methods ?? [];
                      return (
                          <button
                            className={`pokemon-row${selected?.id === pokemon.id ? " selected" : ""}`}
                            key={pokemon.id}
                            type="button"
                            title={methods.join(" · ")}
                            onClick={() => setSelected(pokemon)}
                          >
                            <PokemonArtwork pokemon={pokemon} className="pokemon-list-art" />
                            <span className="pokemon-list-name">
                            <strong>{pokemon.nameFr}</strong>
                            <small>{pokemon.nameEn}</small>
                            <small>{pokemon.id}</small>
                            {methods.length > 0 && <small>{methods.join(" · ")}</small>}
                          </span>
                          <TypeIcons types={pokemon.types} isMaster={masterView} />
                        </button>
                      );
                    })}
                  </div>
                ) : <p className="empty">Aucun Pokémon trouvé dans cet habitat.</p>}
                {pageCount > 1 && (
                  <div className="pokedex-pagination">
                    <button type="button" className="secondary" onClick={() => setPage((value) => Math.max(0, value - 1))} disabled={page === 0}>Précédent</button>
                    <span>Page {page + 1} sur {pageCount}</span>
                    <button type="button" className="secondary" onClick={() => setPage((value) => Math.min(pageCount - 1, value + 1))} disabled={page + 1 >= pageCount}>Suivant</button>
                  </div>
                )}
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
