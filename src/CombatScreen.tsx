import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { ArenaDuels } from "./combat/ArenaDuels";
import { TableBattle } from "./combat/TableBattle";
import { BattleView, type BattleItemStock } from "./combat/BattleView";
import type { SideTransforms } from "./combat/battlePlan";
import { FIGHTERS, FIGHTERS_BY_ID, SEASONS, movesOf, sexOf } from "./combat/combatData";
import "./combat/combat.css";
import { DamageCalculator } from "./combat/DamageCalculator";
import { EndGameOffer, beatLastBoss } from "./combat/EndGameOffer";
import { DEFAULT_IDS, FighterForm, choiceOf, type FighterChoice } from "./combat/FighterForm";
import type { ZoneTool } from "./combat/ZoneSimulator";
import { SiteControls } from "./components/SiteControls";
import { currentSeason, type EncounterSeason } from "./data/encounterRules";
import type { GameAdapter } from "./data/gameAdapter";
import { requestOfficials, usePokedex } from "./data/pokemonData";
import { TYPE_NAMES } from "./data/typeEffectiveness";
import { BATTLE_ITEM_NAMES, createBattle, withCombatant, type BattleState, type Side } from "./domain/combat/battle";
import { WEATHERS, type Weather } from "./domain/rules/damage";
import { log } from "./logger";
import type { AppUser, FightLaunch, Table, TableMembership } from "./types";
import type { PokemonEntry } from "./types/pokemon";

// The Pokédex, to choose a Pokémon with 📕: downloaded at the first click only.
const PokedexScreen = lazy(() => import("./PokedexScreen"));
const ZoneSimulator = lazy(() => import("./combat/ZoneSimulator"));

/** Each team goes up to six Pokémon, all of them in the fight at once, as the engine and the fights of hordes play it. */
const MAX_TEAM = 6;
type TeamName = "left" | "right";
const TEAMS: Record<TeamName, { side: "joueurs" | "adversaires"; prefix: string; title: string }> = {
  left: { side: "joueurs", prefix: "j", title: "Équipe du joueur" },
  right: { side: "adversaires", prefix: "s", title: "Pokémon sauvages" },
};

/** On the bench, both sides have a bracelet that allows every type and the Méga-evolution of any Pokémon. */
const FREE_TRANSFORMS: Partial<Record<Side, SideTransforms>> = {
  joueurs: { teraTypes: TYPE_NAMES, mega: () => true },
  adversaires: { teraTypes: TYPE_NAMES, mega: () => true },
};
/** On the bench, every object that serves in a fight, as many as wanted. */
const FREE_ITEMS: readonly BattleItemStock[] = BATTLE_ITEM_NAMES.map((item) => ({ item, quantity: null }));

/** The free fight, the fight of a table, the duels of an arena, the damage calculator, or a tool of the zones. */
type Mode = "libre" | "table" | "arene" | "calcul" | ZoneTool;

/** The tabs of the zones, after the tabs of the workbook (demand of 29/12/2026). */
const ZONE_TOOLS: ReadonlyArray<{ tool: ZoneTool; label: string }> = [
  { tool: "rencontres", label: "❗ Rencontres" },
  { tool: "drops", label: "🎁 Drops" },
  { tool: "magasins", label: "🏪 Magasins" },
];

/**
 * A fight to try the rules (DOCUMENT_CODAGE.md, « Slice verticale 2 — Combat minimal ») and the capture
 * (« Slice verticale 1 »): up to six Pokémon against up to six wild ones, played by the game master alone; nothing of
 * it is saved. Given the tables of the game master, the duels of an arena too (slice 12): the challengers of a table
 * against their own copy of the champion, whose end is written on their sheets. A fight won against Giratina-Éthernatos
 * proposes the game master to end the game of their tables (demand of 28/12/2026). The damage calculator too
 * (questionnaire 162): the page is opened by game masters alone (App.tsx).
 */
export default function CombatScreen({ onBack, adapter, user, tables = [], memberships = [], launch, onTablesChanged }: {
  onBack: () => void;
  adapter?: GameAdapter;
  user?: AppUser;
  tables?: readonly Table[];
  memberships?: readonly TableMembership[];
  /** The fight started from the encounter of a table: the page opens on it. */
  launch?: FightLaunch;
  /** The hour of a table changed: the tables are to be read again. */
  onTablesChanged?: () => Promise<void> | void;
}) {
  const [mode, setMode] = useState<Mode>(launch ? "table" : "libre");
  // Once opened, the duels stay on the page while the free fight is shown: nothing of them is lost.
  const [arenaOpened, setArenaOpened] = useState(false);
  const [tableOpened, setTableOpened] = useState(launch !== undefined);
  const [calculatorOpened, setCalculatorOpened] = useState(false);
  const [zonesOpened, setZonesOpened] = useState<readonly ZoneTool[]>([]);
  const [teams, setTeams] = useState<Record<TeamName, FighterChoice[]>>(() => ({
    left: [choiceOf(DEFAULT_IDS[0] ?? FIGHTERS[0].id, 10)],
    right: [choiceOf(DEFAULT_IDS[1] ?? FIGHTERS[1].id, 10)],
  }));
  const [weather, setWeather] = useState<Weather>("Rien");
  // Some moves change by night, or with the season: day and the season of today unless the game master says otherwise.
  const [night, setNight] = useState(false);
  const [season, setSeason] = useState<EncounterSeason>(() => currentSeason());
  // The Monde Distorsion reached: the bracelet allows one transformation of each kind a fight (questionnaire 99).
  const [distortion, setDistortion] = useState(false);
  // « Auto »: the site plays the wild Pokémon (questionnaire 145, as in every fight but between players).
  const [auto, setAuto] = useState(false);
  const [battle, setBattle] = useState<BattleState | null>(null);
  const [entries, setEntries] = useState<Record<string, PokemonEntry>>({});
  // The Pokédex opened to choose a Pokémon: the one it shows first, where it goes back to, what is done with the one chosen.
  const [picking, setPicking] = useState<{ pokemonId: string; backLabel: string; onPick: (pokemonId: string) => void; officials?: boolean } | null>(null);
  // For each team: all its Pokémon in the fight at once, or one after the other (demand of 27/12/2026).
  const [oneByOne, setOneByOne] = useState<Record<TeamName, boolean>>({ left: false, right: false });

  // What the official games tell of each species (its mass, the share of its females, whether it is legendary) comes
  // with the official Pokémon: asked for as the page opens, there well before the teams are made.
  const { pokedex: everyPokemon } = usePokedex();
  useEffect(() => requestOfficials(), []);
  const speciesById = useMemo(() => new Map(everyPokemon.map((pokemon) => [pokemon.id, pokemon.species])), [everyPokemon]);
  // The Méga and Gigamax forms of the official Pokémon too, once loaded.
  const lookup = useMemo(() => {
    const byId = new Map(everyPokemon.map((pokemon) => [pokemon.id, pokemon]));
    return (id: string) => byId.get(id);
  }, [everyPokemon]);
  // They came after the fight started: the mass they tell is given to the Pokémon that still miss it.
  useEffect(() => {
    setBattle((current) => {
      if (!current) return current;
      let next = current;
      for (const combatant of current.combatants) {
        const mass = speciesById.get(entries[combatant.id]?.id ?? "")?.massG;
        if (combatant.massKg === undefined && mass) next = withCombatant(next, combatant.id, (target) => { target.massKg = mass / 1000; });
      }
      return next;
    });
  }, [speciesById, entries]);

  const ready = [...teams.left, ...teams.right].every((choice) => choice.moves.length > 0);

  function changeTeam(team: TeamName, change: (list: FighterChoice[]) => FighterChoice[]) {
    setTeams((current) => ({ ...current, [team]: change(current[team]) }));
  }

  function start() {
    const counts = new Map<string, number>();
    for (const choice of [...teams.left, ...teams.right]) {
      const name = FIGHTERS_BY_ID.get(choice.pokemonId)!.nameFr;
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    const numbers = new Map<string, number>();
    const found: Record<string, PokemonEntry> = {};
    const fighters = (["left", "right"] as const).flatMap((team) => teams[team].map((choice, index) => {
      const pokemon = FIGHTERS_BY_ID.get(choice.pokemonId)!;
      const id = `${TEAMS[team].prefix}${index + 1}`;
      found[id] = pokemon;
      // Two Pokémon of the same species are told apart in the journal: « Mimiqui 1 », « Mimiqui 2 ».
      const number = (numbers.get(pokemon.nameFr) ?? 0) + 1;
      numbers.set(pokemon.nameFr, number);
      const species = speciesById.get(pokemon.id);
      return {
        id, side: TEAMS[team].side, name: (counts.get(pokemon.nameFr) ?? 0) > 1 ? `${pokemon.nameFr} ${number}` : pokemon.nameFr,
        level: choice.level, types: pokemon.types, baseStats: pokemon.baseStats!,
        // Each move with what the fight plays of it by itself (moveEffects.ts).
        moves: movesOf(choice.moves),
        sex: sexOf(pokemon, species, choice.sex),
        ...(species?.massG ? { massKg: species.massG / 1000 } : {}),
        talent: pokemon.ability ?? null,
        // One after the other: the first fights, the others wait in reserve.
        ...(oneByOne[team] && index > 0 ? { waiting: true } : {}),
      };
    }));
    setEntries(found);
    setBattle(createBattle({ combatants: fighters, weather, night, season: SEASONS.find((item) => item.value === season)?.season }));
    log("info", `Combat d'essai : ${teams.left.length} contre ${teams.right.length}`);
  }

  // Giratina-Éthernatos beaten: the end of the game is proposed for the tables of the game master (never ticked by itself).
  const mastered = useMemo(
    () => tables.filter((table) => memberships.some((item) => item.tableId === table.id && item.userId === user?.id && item.role === "mj")),
    [tables, memberships, user],
  );
  const endGame = battle && adapter && user && beatLastBoss(battle, entries) ? <EndGameOffer adapter={adapter} tables={mastered} /> : undefined;

  const pokedex = picking && (
    <div className="combat-pokedex-overlay" role="dialog" aria-label="Choisir un Pokémon dans le Pokédex">
      <Suspense fallback={<p className="loading">Chargement du Pokédex…</p>}>
        <PokedexScreen
          isMaster
          backLabel={picking.backLabel}
          onBack={() => setPicking(null)}
          initialPokemonId={picking.pokemonId}
          pick={{
            allows: (pokemon) => (picking.officials ? pokemon.baseStats?.length === 6 : FIGHTERS_BY_ID.has(pokemon.id)),
            refused: "Ses statistiques de base sont à compléter : il ne peut pas encore combattre.",
            onPick: (pokemon) => {
              picking.onPick(pokemon.id);
              setPicking(null);
            },
          }}
        />
      </Suspense>
    </div>
  );

  const free = battle ? (
    <BattleView
      battle={battle} onChange={setBattle} entries={entries} speciesById={speciesById}
      transforms={FREE_TRANSFORMS} distortion={distortion} items={{ stock: FREE_ITEMS }} auto={{ on: auto, onChange: setAuto }} lookup={lookup}
      reward={endGame}
    />
  ) : (
    <>
      <p className="combat-intro">
        Banc d'essai du meneur pour les règles de combat et de capture : jusqu'à six Pokémon contre jusqu'à six Pokémon
        sauvages, tous en jeu en même temps ou l'un après l'autre, avec les statistiques et les capacités du classeur.
        Rien n'est enregistré.
      </p>
      <section className="combat-setup">
        {(["left", "right"] as const).map((team) => (
          <div className="combat-team" key={team}>
            {teams[team].length > 1 && (
              <label className="combat-team-order">Entrée en combat
                <select
                  aria-label={`Entrée en combat : ${TEAMS[team].title}`}
                  value={oneByOne[team] ? "one" : "all"}
                  onChange={(event) => setOneByOne((current) => ({ ...current, [team]: event.target.value === "one" }))}
                >
                  <option value="all">Tous en même temps</option>
                  <option value="one">L'un après l'autre (le suivant entre quand le précédent est K.O.)</option>
                </select>
              </label>
            )}
            {teams[team].map((choice, index) => (
              <FighterForm
                key={choice.key}
                title={teams[team].length > 1 ? `${TEAMS[team].title} ${index + 1}` : TEAMS[team].title}
                choice={choice}
                onChange={(next) => changeTeam(team, (list) => list.map((item) => (item.key === choice.key ? next : item)))}
                onRemove={teams[team].length > 1 ? () => changeTeam(team, (list) => list.filter((item) => item.key !== choice.key)) : undefined}
                onPokedex={() => setPicking({
                  pokemonId: choice.pokemonId, backLabel: "Retour au combat d'essai",
                  onPick: (pokemonId) => changeTeam(team, (list) => list.map((item) => (item.key === choice.key ? choiceOf(pokemonId, item.level, item.key) : item))),
                })}
              />
            ))}
            {teams[team].length < MAX_TEAM && (
              <button
                type="button"
                className="secondary combat-team-add"
                aria-label={`Ajouter un Pokémon : ${TEAMS[team].title}`}
                title={`Ajouter un Pokémon (${MAX_TEAM} au plus)`}
                onClick={() => changeTeam(team, (list) => [...list, choiceOf(list.at(-1)!.pokemonId, list.at(-1)!.level)])}
              >
                {/* Drawn, not written: a « + » of a font never sits right in the middle of the circle. */}
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" /></svg>
              </button>
            )}
          </div>
        ))}
      </section>
      <div className="combat-start">
        <label htmlFor="combat-weather">Météo</label>
        <select id="combat-weather" value={weather} onChange={(event) => setWeather(event.target.value as Weather)}>
          {WEATHERS.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
        <label htmlFor="combat-moment">Moment</label>
        <select id="combat-moment" value={night ? "nuit" : "jour"} onChange={(event) => setNight(event.target.value === "nuit")}>
          <option value="jour">Jour</option>
          <option value="nuit">Nuit</option>
        </select>
        <label htmlFor="combat-season">Saison</label>
        <select id="combat-season" value={season} onChange={(event) => setSeason(event.target.value as EncounterSeason)}>
          {SEASONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
        </select>
        <label className="combat-check combat-auto" title="Le bracelet permet alors une transformation de chaque sorte par combat, au lieu d'une seule.">
          <input type="checkbox" checked={distortion} onChange={(event) => setDistortion(event.target.checked)} />
          🌀 Monde Distorsion atteint
        </label>
        <button className="primary" type="button" disabled={!ready} onClick={start}>Lancer le combat</button>
        {!ready && <span className="combat-note">Chaque Pokémon doit avoir au moins une capacité.</span>}
      </div>
    </>
  );

  return (
    <main className="combat-page">
      <header className="pokedex-header">
        <h1>Combat (essai)</h1>
        <div className="pokedex-header-actions">
          {mode === "libre" && battle && <button className="secondary" type="button" onClick={() => setBattle(null)}>Nouveau combat</button>}
          <SiteControls className="secondary" suggestions />
          <button className="secondary" type="button" aria-label="Retour aux tables" title="Retour aux tables" onClick={onBack}>↩️</button>
        </div>
      </header>
      <div className="combat-modes" role="tablist" aria-label="Sorte de combat">
        <button type="button" role="tab" className="secondary" aria-selected={mode === "libre"} onClick={() => setMode("libre")}>🧪 Combat libre</button>
        {adapter && user && (
          <button type="button" role="tab" className="secondary" aria-selected={mode === "table"} onClick={() => { setMode("table"); setTableOpened(true); }}>⚔️ Combat de la table</button>
        )}
        {adapter && user && (
          <button type="button" role="tab" className="secondary" aria-selected={mode === "arene"} onClick={() => { setMode("arene"); setArenaOpened(true); }}>🏟️ Duels d'arène</button>
        )}
        <button type="button" role="tab" className="secondary" aria-selected={mode === "calcul"} onClick={() => { setMode("calcul"); setCalculatorOpened(true); }}>🧮 Calculateur de dégâts</button>
        {ZONE_TOOLS.map(({ tool, label }) => (
          <button
            key={tool} type="button" role="tab" className="secondary" aria-selected={mode === tool}
            onClick={() => { setMode(tool); setZonesOpened((opened) => (opened.includes(tool) ? opened : [...opened, tool])); }}
          >
            {label}
          </button>
        ))}
      </div>
      <div hidden={mode !== "libre"}>{free}</div>
      {tableOpened && adapter && user && (
        <div hidden={mode !== "table"}>
          <p className="combat-intro">
            Combat des personnages d'une table contre les Pokémon sauvages des rencontres en cours ou contre un dresseur ;
            plusieurs combats peuvent avoir lieu en même temps, un par onglet. Le meneur les mène ici ; chaque joueur suit le
            sien et choisit ses actions sur la page de la table, d'où il prépare aussi ses Balls. À la fin, le site propose
            au meneur l'objet laissé, des PtdR et une montée de niveau.
          </p>
          <TableBattle
            adapter={adapter} user={user} tables={tables} memberships={memberships} launch={launch} onTablesChanged={onTablesChanged}
            onPokedex={(pokemonId, onPick, officials) => setPicking({ pokemonId, backLabel: "Retour au combat de la table", onPick, officials })}
          />
        </div>
      )}
      {arenaOpened && adapter && user && (
        <div hidden={mode !== "arene"}>
          <p className="combat-intro">
            Duels d'arène : chaque challenger affronte sa propre copie d'un champion, un Pokémon à la fois de chaque côté
            (deux contre les paires de la dernière arène, qui ne forment qu'une équipe) ; l'équipe de la copie suit les
            badges choisis, ou c'est sa vraie équipe. Le meneur joue le champion, ou coche « Auto ». Chaque dresseur peut
            changer de Pokémon pendant la préparation du tour, sans coût de tour. En simulation, la fiche ne change que
            par « Reporter sur la fiche » ; en combat officiel, les Pokémon du champion restent cachés jusqu'à leur
            entrée, chaque changement de PV ou de statut est reporté aussitôt sur la fiche, le vainqueur reçoit le badge
            et le site propose des PtdR et une montée de niveau au meneur.
          </p>
          <ArenaDuels adapter={adapter} user={user} tables={tables} memberships={memberships} onTablesChanged={onTablesChanged} />
        </div>
      )}
      {/* Once opened, the calculator stays on the page as the duels do: what was chosen in it is kept. */}
      {calculatorOpened && (
        <div hidden={mode !== "calcul"}>
          <DamageCalculator
            speciesById={speciesById}
            onPokedex={(pokemonId, onPick) => setPicking({ pokemonId, backLabel: "Retour au calculateur de dégâts", onPick })}
          />
        </div>
      )}
      {zonesOpened.map((tool) => (
        <div key={tool} hidden={mode !== tool}>
          <Suspense fallback={<p className="loading">Chargement…</p>}><ZoneSimulator tool={tool} /></Suspense>
        </div>
      ))}
      {pokedex}
    </main>
  );
}
