import { lazy, Suspense, useMemo, useState } from "react";
import { addTrialMarks } from "./combatTrialMarks";
import { ComboBox, type ComboOption } from "./components/ComboBox";
import { MoveParts } from "./components/MoveSummary";
import { PokemonArtwork } from "./components/PokemonArtwork";
import { SiteControls } from "./components/SiteControls";
import { TypeIcon } from "./components/TypeIcon";
import capacitesData from "./data/capacites.json";
import { workbookPokedex } from "./data/pokemonData";
import {
  MAX_MOVES, createBattle, isActive, playTurn, statusesOf, suggestAction, throwBall, withCombatant,
  type BattleAction, type BattleState, type Combatant, type Move,
} from "./domain/combat/battle";
import { defaultMoves, learnsetOf as blockOf, movesetOf, sexesOf, toMove, type BattleForms, type Learnset, type MoveData, type Sex } from "./domain/combat/moveData";
import { BALLS, type Ball } from "./domain/rules/capture";
import { WEATHERS, type Weather } from "./domain/rules/damage";
import { MAJOR_STATUSES, VOLATILE_STATUSES, type MajorStatus, type Parity } from "./domain/rules/status";
import { statsAtLevel } from "./domain/rules/stats";
import { log } from "./logger";
import type { PokemonEntry } from "./types/pokemon";

// The Pokédex, to choose a Pokémon with 📕: downloaded at the first click only.
const PokedexScreen = lazy(() => import("./PokedexScreen"));

const { moves: MOVES, learnsets: LEARNSETS, battleForms: BATTLE_FORMS } = capacitesData as unknown as { moves: MoveData[]; learnsets: Learnset[]; battleForms: BattleForms };
const MOVES_BY_NAME = new Map(MOVES.map((move) => [move.name, move]));
// A fight needs statistics: the Pokémon whose base statistics are still to be written are left out.
const FIGHTERS = workbookPokedex.filter((pokemon) => pokemon.baseStats?.length === 6);
const FIGHTERS_BY_ID = new Map(FIGHTERS.map((pokemon) => [pokemon.id, pokemon]));
const labelOf = (pokemon: PokemonEntry) => `${pokemon.nameFr} [${pokemon.id}]`;
const FIGHTERS_BY_LABEL = new Map(FIGHTERS.map((pokemon) => [labelOf(pokemon), pokemon]));
/** The list of the field « Pokémon »: each one with its emoji at the left of its name (decision of 27/12/2026). */
const FIGHTER_OPTIONS: ComboOption[] = FIGHTERS.map((pokemon) => ({ value: labelOf(pokemon), emoji: pokemon.emoji ?? undefined }));
/** Every move of the workbook, for « Toutes les capacités ». */
const MOVE_OPTIONS: ComboOption[] = [...MOVES].sort((a, b) => a.name.localeCompare(b.name, "fr"))
  .map((move) => ({ value: move.name, hint: [move.type, move.category].filter(Boolean).join(" · ") || undefined, title: move.effect }));
const LEARNSET_BY_ID = new Map<string, Learnset | undefined>();
/**
 * What the workbook gives a Pokémon to learn, read once: its block, without the lines kept for others of its family;
 * that of its sex when each sex has one. A Méga-evolution or a Gigamax form keeps the moves of the Pokémon that
 * changes form: `origin`, one of those it may come from, the first by default.
 */
function learnsetOf(pokemonId: string, sex?: Sex, origin?: string) {
  const id = movesetOf(BATTLE_FORMS, pokemonId, origin);
  const key = `${id}|${sex ?? ""}`;
  if (!LEARNSET_BY_ID.has(key)) LEARNSET_BY_ID.set(key, blockOf(LEARNSETS, id, sex));
  return LEARNSET_BY_ID.get(key);
}
const SEX_LABELS: Record<Sex, string> = { m: "Mâle", f: "Femelle" };
const NAMES_BY_ID = new Map(workbookPokedex.map((pokemon) => [pokemon.id, pokemon.nameFr]));
/** An official Pokémon ("0493") is not in the workbook: it is named by its number. */
const originName = (id: string) => NAMES_BY_ID.get(id) ?? `Pokémon officiel n° ${id}`;

const STAT_LABELS = [["hp", "PV"], ["attack", "Attaque"], ["defense", "Défense"], ["specialAttack", "Atq. spé."], ["specialDefense", "Déf. spé."], ["speed", "Vitesse"]] as const;
/** Each team goes up to six Pokémon, all of them in the fight at once, as the engine and the fights of hordes play it. */
const MAX_TEAM = 6;
type TeamName = "left" | "right";
const TEAMS: Record<TeamName, { side: "joueurs" | "adversaires"; prefix: string; title: string }> = {
  left: { side: "joueurs", prefix: "j", title: "Équipe du joueur" },
  right: { side: "adversaires", prefix: "s", title: "Pokémon sauvages" },
};

interface FighterChoice {
  /** For React: stays with the Pokémon while the team changes. */
  key: number;
  pokemonId: string;
  /** What is typed in the field of the Pokémon, until it names one. */
  query: string;
  level: number;
  /** Only for a Pokémon whose moves depend on its sex. */
  sex?: Sex;
  /** Only for a Méga or a Gigamax: the Pokémon that changed form, whose moves it keeps. */
  origin?: string;
  moves: string[];
}

let nextKey = 1;
function choiceOf(pokemonId: string, level: number, key = nextKey++): FighterChoice {
  const pokemon = FIGHTERS_BY_ID.get(pokemonId) ?? FIGHTERS[0];
  const origin = BATTLE_FORMS[pokemon.id]?.[0];
  const sex = sexesOf(LEARNSETS, movesetOf(BATTLE_FORMS, pokemon.id, origin))[0];
  return { key, pokemonId: pokemon.id, query: labelOf(pokemon), level, ...(origin ? { origin } : {}), ...(sex ? { sex } : {}), moves: defaultMoves(learnsetOf(pokemon.id, sex, origin), level) };
}

/** The first two Pokémon whose moves the workbook gives: a fight is ready as soon as the page opens. */
const DEFAULT_IDS = LEARNSETS.flatMap((learnset) => learnset.ids.slice(0, 1)).filter((id) => FIGHTERS_BY_ID.has(id));

/**
 * Every move the species may learn, whatever its level (decision of 27/12/2026): by its level first, in the order of
 * the levels, then otherwise (on evolving, level still to be chosen), then by a CT; how it learns each one.
 */
function speciesMoves(learnset: Learnset | undefined): Array<{ name: string; how: string }> {
  if (!learnset) return [];
  const usable = learnset.moves.filter((learned) => !learned.only);
  const byLevel = usable.filter((learned) => learned.level !== undefined).sort((a, b) => a.level! - b.level!);
  const otherwise = usable.filter((learned) => learned.level === undefined && learned.when !== "CT");
  const byCt = usable.filter((learned) => learned.level === undefined && learned.when === "CT");
  const seen = new Set<string>();
  return [...byLevel, ...otherwise, ...byCt].flatMap((learned) => {
    if (seen.has(learned.move)) return [];
    seen.add(learned.move);
    const how = learned.level !== undefined ? (learned.level === 0 ? "Départ" : `Niv. ${learned.level}`)
      : learned.when === "Evo" ? "Évolution" : learned.when ?? "Niveau à préciser";
    return [{ name: learned.move, how }];
  });
}

/** A move on a button of the fight: its type, its power (none for a status move), its category, its accuracy. */
function moveLine(move: Move): string {
  const power = move.category === "Statut" ? "" : move.powers ? move.powers.join("+") : move.power > 0 ? String(move.power) : "—";
  return [move.type, power, move.category, move.accuracy === null ? "toujours" : `${move.accuracy} %`].filter(Boolean).join(" · ");
}

function FighterForm({ title, choice, onChange, onRemove, onPokedex }: {
  title: string;
  choice: FighterChoice;
  onChange: (choice: FighterChoice) => void;
  /** Taken out of its team; absent for the last one of a team. */
  onRemove?: () => void;
  /** Opens the Pokédex to choose it there. */
  onPokedex: () => void;
}) {
  const pokemon = FIGHTERS_BY_ID.get(choice.pokemonId)!;
  const learnset = learnsetOf(pokemon.id, choice.sex, choice.origin);
  const origins = BATTLE_FORMS[pokemon.id] ?? [];
  const origin = origins.length > 0 ? movesetOf(BATTLE_FORMS, pokemon.id, choice.origin) : undefined;
  const sexes = sexesOf(LEARNSETS, movesetOf(BATTLE_FORMS, pokemon.id, choice.origin));
  const species = useMemo(() => speciesMoves(learnset), [learnset]);
  const [other, setOther] = useState("");
  const stats = statsAtLevel(pokemon.baseStats!, choice.level);
  const id = `${title.replace(/\W+/g, "-").toLowerCase()}-${choice.key}`;
  const full = choice.moves.length >= MAX_MOVES;
  // Those chosen out of its own list (« Toutes les capacités ») come first, then everything it may learn.
  const listed = [
    ...choice.moves.filter((name) => !species.some((move) => move.name === name)).map((name) => ({ name, how: "Autre" })),
    ...species,
  ];

  function changePokemon(query: string) {
    const found = FIGHTERS_BY_LABEL.get(query);
    onChange(found ? choiceOf(found.id, choice.level, choice.key) : { ...choice, query });
  }
  function changeLevel(value: string) {
    const level = Math.max(1, Math.min(100, Math.floor(Number(value) || 1)));
    onChange({ ...choice, level, moves: defaultMoves(learnset, level) });
  }
  function changeSex(sex: Sex) {
    onChange({ ...choice, sex, moves: defaultMoves(learnsetOf(pokemon.id, sex, choice.origin), choice.level) });
  }
  function changeOrigin(origin: string) {
    const sex = sexesOf(LEARNSETS, origin)[0];
    onChange({ ...choice, origin, ...(sex ? { sex } : { sex: undefined }), moves: defaultMoves(learnsetOf(pokemon.id, sex, origin), choice.level) });
  }
  function toggle(name: string) {
    if (choice.moves.includes(name)) onChange({ ...choice, moves: choice.moves.filter((move) => move !== name) });
    else if (!full) onChange({ ...choice, moves: [...choice.moves, name] });
  }
  function addOther(value: string) {
    setOther(value);
    if (!MOVES_BY_NAME.has(value)) return;
    if (!choice.moves.includes(value) && !full) onChange({ ...choice, moves: [...choice.moves, value] });
    setOther("");
  }

  return (
    <article className="panel combat-fighter-form" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>
        {title}
        {onRemove && <button type="button" className="secondary combat-fighter-remove" aria-label={`Retirer ${pokemon.nameFr} de l'équipe`} title="Retirer de l'équipe" onClick={onRemove}>✕</button>}
      </h2>
      <div className="combat-fighter-identity">
        <PokemonArtwork pokemon={pokemon} className="combat-art" thumbnail={96} />
        <div>
          <label htmlFor={`${id}-pokemon`}>Pokémon</label>
          <ComboBox
            id={`${id}-pokemon`}
            className="combat-pokemon-field"
            value={choice.query}
            options={FIGHTER_OPTIONS}
            onChange={changePokemon}
            onBlur={() => onChange({ ...choice, query: labelOf(pokemon) })}
            after={<button type="button" className="secondary combat-pokedex-button" aria-label="Choisir dans le Pokédex" title="Choisir dans le Pokédex" onClick={onPokedex}>📕</button>}
          />
          <label htmlFor={`${id}-level`}>Niveau</label>
          <input id={`${id}-level`} type="number" min={1} max={100} value={choice.level} onChange={(event) => changeLevel(event.target.value)} />
          {origins.length > 1 && (
            <>
              <label htmlFor={`${id}-origin`}>Pokémon d'origine</label>
              <select id={`${id}-origin`} value={origin} onChange={(event) => changeOrigin(event.target.value)}>
                {origins.map((item) => <option key={item} value={item}>{originName(item)}</option>)}
              </select>
            </>
          )}
          {sexes.length > 0 && (
            <>
              <label htmlFor={`${id}-sex`}>Sexe</label>
              <select id={`${id}-sex`} value={choice.sex ?? sexes[0]} onChange={(event) => changeSex(event.target.value as Sex)}>
                {sexes.map((sex) => <option key={sex} value={sex}>{SEX_LABELS[sex]}</option>)}
              </select>
            </>
          )}
        </div>
      </div>
      <p className="combat-types">{pokemon.types.map((type) => <TypeIcon key={type} type={type} isMaster />)}</p>
      <dl className="combat-stats">
        {STAT_LABELS.map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{stats[key]}</dd></div>)}
      </dl>
      {/* As on the sheet: a click chooses or leaves a move; every move the species may learn, then all the others. */}
      <fieldset className="combat-moves">
        <legend>Capacités : {choice.moves.length} / {MAX_MOVES}</legend>
        {!learnset && <p className="combat-note">Le classeur ne donne pas encore les capacités de ce Pokémon : choisissez-les dans la liste complète.</p>}
        {origin && <p className="combat-note">Capacités de {originName(origin)} : une Méga-évolution ou une forme Gigamax garde celles du Pokémon qui se transforme.</p>}
        {listed.length > 0 && (
          <ul className="move-list move-choices" aria-label={`Capacités de ${pokemon.nameFr}`}>
            {listed.map(({ name, how }) => {
              const chosen = choice.moves.includes(name);
              return (
                <li key={name}>
                  <button
                    type="button"
                    className={`move-row move-choice${chosen ? " selected" : ""}`}
                    aria-pressed={chosen}
                    title={!chosen && full ? `${MAX_MOVES} capacités au plus : retirez-en une d'abord.` : undefined}
                    onClick={() => toggle(name)}
                  >
                    <MoveParts name={name} move={MOVES_BY_NAME.get(name)} />
                    <span className="move-how">{how}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <label className="combat-other-move">
          <span>Toutes les capacités</span>
          <ComboBox ariaLabel={`${title} : autre capacité`} value={other} options={MOVE_OPTIONS} placeholder="Une capacité du classeur" onChange={addOther} />
        </label>
      </fieldset>
    </article>
  );
}

function FighterCard({ combatant, pokemon, onChange }: { combatant: Combatant; pokemon: PokemonEntry; onChange: (change: (combatant: Combatant) => void) => void }) {
  const statuses = statusesOf(combatant);
  const state = combatant.captured ? "Capturé" : combatant.fled ? "A quitté le combat" : combatant.hp <= 0 ? "K.O." : combatant.waiting ? "En réserve" : statuses.join(", ");
  return (
    <article className={`panel combat-fighter ${isActive(combatant) ? "" : "is-out"}`} aria-label={combatant.name}>
      <PokemonArtwork pokemon={pokemon} className="combat-art" thumbnail={128} />
      <h2>{combatant.name} <small>Nv {combatant.level}</small></h2>
      <p className="combat-types">{combatant.types.map((type) => <TypeIcon key={type} type={type} isMaster />)}</p>
      <progress className="combat-hp" max={combatant.stats.hp} value={combatant.hp} aria-label={`PV de ${combatant.name}`} />
      <p className="combat-hp-text">PV {combatant.hp} / {combatant.stats.hp}{state && <> · <strong>{state}</strong></>}</p>
      <details className="combat-adjust">
        <summary>Réglages du meneur</summary>
        <label>PV
          <input type="number" min={0} max={combatant.stats.hp} value={combatant.hp} onChange={(event) => onChange((target) => { target.hp = Number(event.target.value) || 0; })} />
        </label>
        <label>Statut
          <select
            value={combatant.status?.name ?? ""}
            onChange={(event) => onChange((target) => {
              const name = event.target.value as MajorStatus | "";
              target.status = name ? { name, turns: name === "Sommeil" ? 2 : 0 } : null;
            })}
          >
            <option value="">Aucun</option>
            {MAJOR_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
          </select>
        </label>
        {VOLATILE_STATUSES.map((status) => (
          <label className="combat-check" key={status}>
            <input
              type="checkbox"
              checked={combatant.volatile[status] !== undefined}
              onChange={(event) => onChange((target) => {
                if (event.target.checked) target.volatile[status] = 0;
                else delete target.volatile[status];
              })}
            />
            {status}
          </label>
        ))}
        <label title="Multiplicateur des dégâts : objet tenu, talent, Épice bonus, statistiques modifiées…">Bonus (×)
          <input type="number" min={0} step={0.05} value={combatant.bonus} onChange={(event) => onChange((target) => { target.bonus = Math.max(0, Number(event.target.value) || 0); })} />
        </label>
      </details>
    </article>
  );
}

/** What one Pokémon of the fight does this turn: the move (null: the proposal of the site, for a wild one), at whom. */
interface ActorChoice {
  move: number | null;
  target: string | null;
  hits: string;
  bet: Parity;
}
const NO_CHOICE: ActorChoice = { move: null, target: null, hits: "", bet: "impair" };

/**
 * A fight to try the rules (DOCUMENT_CODAGE.md, « Slice verticale 2 — Combat minimal ») and the capture
 * (« Slice verticale 1 »): up to six Pokémon against up to six wild ones, played by the game master alone. Nothing
 * is saved, but what the provisional marks of the Pokédex keep (combatTrialMarks.ts).
 */
export default function CombatScreen({ onBack }: { onBack: () => void }) {
  const [teams, setTeams] = useState<Record<TeamName, FighterChoice[]>>(() => ({
    left: [choiceOf(DEFAULT_IDS[0] ?? FIGHTERS[0].id, 10)],
    right: [choiceOf(DEFAULT_IDS[1] ?? FIGHTERS[1].id, 10)],
  }));
  const [weather, setWeather] = useState<Weather>("Rien");
  const [battle, setBattle] = useState<BattleState | null>(null);
  const [entries, setEntries] = useState<Record<string, PokemonEntry>>({});
  const [choices, setChoices] = useState<Record<string, ActorChoice>>({});
  const [ball, setBall] = useState<Ball>("Poké Ball");
  const [ballTarget, setBallTarget] = useState<string | null>(null);
  const [captureBonus, setCaptureBonus] = useState("");
  const [capstickLevel, setCapstickLevel] = useState(0);
  // After a Ball that failed, the game master says whether the Pokémon flees or attacks before anything else.
  const [afterBall, setAfterBall] = useState<string | null>(null);
  const [picking, setPicking] = useState<{ team: TeamName; key: number } | null>(null);
  const [error, setError] = useState("");
  // For each team: all its Pokémon in the fight at once, or one after the other (demand of 27/12/2026).
  const [oneByOne, setOneByOne] = useState<Record<TeamName, boolean>>({ left: false, right: false });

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
      return {
        id, side: TEAMS[team].side, name: (counts.get(pokemon.nameFr) ?? 0) > 1 ? `${pokemon.nameFr} ${number}` : pokemon.nameFr,
        level: choice.level, types: pokemon.types, baseStats: pokemon.baseStats!,
        moves: choice.moves.flatMap((name) => { const data = MOVES_BY_NAME.get(name); return data ? [toMove(data)] : []; }),
        // One after the other: the first fights, the others wait in reserve.
        ...(oneByOne[team] && index > 0 ? { waiting: true } : {}),
      };
    }));
    setError("");
    setChoices({});
    setAfterBall(null);
    setBallTarget(null);
    setEntries(found);
    setBattle(createBattle({ combatants: fighters, weather }));
    // PROVISOIRE (combatTrialMarks.ts): the Pokédex shows them owned before (left) and seen (right).
    addTrialMarks(teams.left.map((choice) => choice.pokemonId), teams.right.map((choice) => choice.pokemonId));
    log("info", `Combat d'essai : ${teams.left.length} contre ${teams.right.length}`);
  }

  /** Runs a change of the fight; what the rules refuse is shown instead of breaking the page. */
  function attempt(change: (state: BattleState) => BattleState) {
    if (!battle) return;
    setError("");
    try {
      const next = change(battle);
      setBattle(next);
      if (next.outcome && !battle.outcome) log("info", `Combat d'essai terminé : ${next.outcome}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Action impossible.");
    }
  }

  const picked = picking ? teams[picking.team].find((choice) => choice.key === picking.key) : undefined;
  const pokedex = picking && picked && (
    <div className="combat-pokedex-overlay" role="dialog" aria-label="Choisir un Pokémon dans le Pokédex">
      <Suspense fallback={<p className="loading">Chargement du Pokédex…</p>}>
        <PokedexScreen
          isMaster
          backLabel="Retour au combat d'essai"
          onBack={() => setPicking(null)}
          initialPokemonId={picked.pokemonId}
          pick={{
            allows: (pokemon) => FIGHTERS_BY_ID.has(pokemon.id),
            refused: "Ses statistiques de base sont à compléter : il ne peut pas encore combattre.",
            onPick: (pokemon) => {
              changeTeam(picking.team, (list) => list.map((choice) => (choice.key === picking.key ? choiceOf(pokemon.id, choice.level, choice.key) : choice)));
              setPicking(null);
            },
          }}
        />
      </Suspense>
    </div>
  );

  if (!battle) {
    return (
      <main className="combat-page">
        <header className="pokedex-header">
          <h1>Combat (essai)</h1>
          <div className="pokedex-header-actions">
            <SiteControls className="secondary" suggestions />
            <button className="secondary" type="button" aria-label="Retour aux tables" title="Retour aux tables" onClick={onBack}>↩️</button>
          </div>
        </header>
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
                  onPokedex={() => setPicking({ team, key: choice.key })}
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
          <button className="primary" type="button" disabled={!ready} onClick={start}>Lancer le combat</button>
          {!ready && <span className="combat-note">Chaque Pokémon doit avoir au moins une capacité.</span>}
        </div>
        {pokedex}
      </main>
    );
  }

  const current = battle;
  const active = current.combatants.filter(isActive);
  const opponentsOf = (combatant: Combatant) => active.filter((other) => other.side !== combatant.side);
  const choiceOfActor = (id: string) => choices[id] ?? NO_CHOICE;
  const setChoice = (id: string, change: Partial<ActorChoice>) => setChoices((all) => ({ ...all, [id]: { ...(all[id] ?? NO_CHOICE), ...change } }));
  /** The move and the target a Pokémon plays: those chosen, or the proposal of the site for a wild one (the first move for the others). */
  const planOf = (combatant: Combatant): { move: number; target: string } => {
    const chosen = choiceOfActor(combatant.id);
    const proposed = combatant.side === "adversaires" ? suggestAction(current, combatant.id) : null;
    const move = chosen.move ?? (proposed?.kind === "move" ? proposed.move : 0);
    const targets = opponentsOf(combatant);
    const target = targets.find((other) => other.id === chosen.target)?.id
      ?? (proposed?.kind === "move" && chosen.move === null ? proposed.target : undefined)
      ?? targets[0]?.id ?? "";
    return { move, target };
  };
  const actionOf = (combatant: Combatant): BattleAction => {
    const { move, target } = planOf(combatant);
    const chosen = choiceOfActor(combatant.id);
    const used = combatant.moves[move];
    const asked = Math.floor(Number(chosen.hits));
    const asksHits = Boolean(used?.hits && typeof used.hits !== "number");
    return { kind: "move", actor: combatant.id, move, target, bet: chosen.bet, ...(asksHits && asked > 0 ? { hits: asked } : {}) };
  };
  const wildOnes = active.filter((combatant) => combatant.side === "adversaires");
  const aimedBall = wildOnes.find((combatant) => combatant.id === ballTarget) ?? wildOnes[0];
  const waiting = afterBall ? active.find((combatant) => combatant.id === afterBall) : undefined;

  const turns: Array<{ turn: number; events: BattleState["log"] }> = [];
  for (const event of current.log) {
    if (turns.at(-1)?.turn !== event.turn) turns.push({ turn: event.turn, events: [] });
    turns.at(-1)!.events.push(event);
  }

  function play() {
    attempt((state) => playTurn(state, active.map(actionOf)));
    setChoices((all) => Object.fromEntries(Object.entries(all).map(([id, choice]) => [id, { ...choice, hits: "" }])));
  }

  function throwAt(target: Combatant) {
    setError("");
    try {
      const { state, result } = throwBall(current, target.id, {
        ball,
        bonus: Number(captureBonus) || 0,
        capstickLevel,
        trainerCapstickLevel: capstickLevel,
        restricted: entries[target.id]?.species?.legendary ?? false,
      });
      setBattle(state);
      // The turn of the trainer who threw holds only the Ball: the game master then says what the wild Pokémon does.
      if (result.outcome === "failed") setAfterBall(target.id);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Action impossible.");
    }
  }

  function actorPanel(combatant: Combatant) {
    const chosen = choiceOfActor(combatant.id);
    const { move, target } = planOf(combatant);
    const wild = combatant.side === "adversaires";
    const used = combatant.moves[move];
    const targets = opponentsOf(combatant);
    return (
      <fieldset key={combatant.id}>
        <legend>Capacité de {combatant.name}{wild ? " (jouée par le meneur)" : ""}</legend>
        {wild && chosen.move === null && <p className="combat-note">Proposition du site : {used?.name ?? "aucune"}</p>}
        <div className="combat-move-buttons">
          {combatant.moves.map((item, index) => (
            <button key={item.name} type="button" className="secondary" aria-pressed={move === index} title={item.effect} onClick={() => setChoice(combatant.id, { move: index })}>
              {item.name} <small>{moveLine(item)}</small>
            </button>
          ))}
        </div>
        {targets.length > 1 && (
          <label>Cible
            <select aria-label={`Cible de ${combatant.name}`} value={target} onChange={(event) => setChoice(combatant.id, { target: event.target.value, move })}>
              {targets.map((other) => <option key={other.id} value={other.id}>{other.name}</option>)}
            </select>
          </label>
        )}
        {used?.hits && typeof used.hits !== "number" && (
          <label>Nombre de coups (vide : tiré de 2 à 5)
            <input type="number" min={1} max={10} value={chosen.hits} onChange={(event) => setChoice(combatant.id, { hits: event.target.value })} />
          </label>
        )}
        {combatant.volatile.Confusion !== undefined && (
          <label>Pari {wild ? "du meneur" : "du joueur"} (confusion)
            <select value={chosen.bet} onChange={(event) => setChoice(combatant.id, { bet: event.target.value as Parity })}>
              <option value="impair">Impair</option>
              <option value="pair">Pair</option>
            </select>
          </label>
        )}
      </fieldset>
    );
  }

  return (
    <main className="combat-page">
      <header className="pokedex-header">
        <h1>Combat (essai)</h1>
        <div className="pokedex-header-actions">
          <button className="secondary" type="button" onClick={() => setBattle(null)}>Nouveau combat</button>
          <SiteControls className="secondary" suggestions />
          <button className="secondary" type="button" aria-label="Retour aux tables" title="Retour aux tables" onClick={onBack}>↩️</button>
        </div>
      </header>
      <p className="combat-intro">
        Tour {current.turn + (current.outcome ? 0 : 1)} · Météo : {current.weather} · Graine des dés : <code>{current.seed}</code>
      </p>

      <section className="combat-field">
        {(["joueurs", "adversaires"] as const).map((side) => (
          <div className={`combat-side combat-side-${side}`} key={side}>
            {current.combatants.filter((combatant) => combatant.side === side).map((combatant) => (
              <FighterCard key={combatant.id} combatant={combatant} pokemon={entries[combatant.id]} onChange={(change) => attempt((state) => withCombatant(state, combatant.id, change))} />
            ))}
          </div>
        )).flatMap((element, index) => (index === 1 ? [<span key="versus" className="combat-versus" aria-hidden="true">⚔️</span>, element] : [element]))}
      </section>

      {current.outcome ? (
        <p className="combat-outcome" role="status">{current.log.at(-1)?.text}</p>
      ) : waiting ? (
        <section className="panel combat-actions combat-after-ball" aria-label="Après la Ball ratée">
          <p className="combat-after-ball-title">{waiting.name} est sorti de la Ball : le meneur choisit s'il attaque ou s'enfuit.</p>
          {actorPanel(waiting)}
          <div className="combat-buttons">
            <button className="primary" type="button" onClick={() => { attempt((state) => playTurn(state, [actionOf(waiting)])); setAfterBall(null); }}>Il attaque</button>
            <button className="secondary" type="button" onClick={() => { attempt((state) => playTurn(state, [{ kind: "flee", actor: waiting.id }])); setAfterBall(null); }}>Il s'enfuit</button>
          </div>
        </section>
      ) : (
        <section className="panel combat-actions" aria-label="Actions du tour">
          {active.map(actorPanel)}
          <div className="combat-buttons">
            <button className="primary" type="button" onClick={play}>Jouer le tour</button>
            <button className="secondary" type="button" title="Le meneur accepte la fuite du joueur" onClick={() => attempt((state) => playTurn(state, active.filter((combatant) => combatant.side === "joueurs").map((combatant) => ({ kind: "flee", actor: combatant.id }))))}>Fuir</button>
            <button className="secondary" type="button" title="Le meneur fait fuir les Pokémon sauvages" onClick={() => attempt((state) => playTurn(state, wildOnes.map((combatant) => ({ kind: "flee", actor: combatant.id }))))}>Le sauvage fuit</button>
          </div>
          {aimedBall && (
            <fieldset className="combat-capture">
              <legend>Capture</legend>
              {wildOnes.length > 1 && (
                <label>Pokémon visé
                  <select value={aimedBall.id} onChange={(event) => setBallTarget(event.target.value)}>
                    {wildOnes.map((combatant) => <option key={combatant.id} value={combatant.id}>{combatant.name}</option>)}
                  </select>
                </label>
              )}
              <label>Ball
                <select value={ball} onChange={(event) => setBall(event.target.value as Ball)}>
                  {BALLS.map((name) => <option key={name} value={name}>{name}</option>)}
                </select>
              </label>
              <label title="Titre, Baie Nanab (+15)…">Bonus
                <input type="number" value={captureBonus} placeholder="0" onChange={(event) => setCaptureBonus(event.target.value)} />
              </label>
              <label title="0 : le Pokémon n'a pas été capstické ; 1 à 4 : capstické, selon les améliorations du Capstick (+5 à +20)">Capstick
                <select value={capstickLevel} onChange={(event) => setCapstickLevel(Number(event.target.value))}>
                  {[0, 1, 2, 3, 4].map((level) => <option key={level} value={level}>{level === 0 ? "Non" : `+${level * 5}`}</option>)}
                </select>
              </label>
              <button className="secondary" type="button" onClick={() => throwAt(aimedBall)}>Lancer la Ball</button>
            </fieldset>
          )}
        </section>
      )}
      {error && <p className="error" role="alert">{error}</p>}

      <section className="panel combat-log" aria-labelledby="combat-log-title">
        <h2 id="combat-log-title">Journal du combat</h2>
        {turns.length === 0 ? <p className="empty">Le combat commence.</p> : (
          <ol>
            {[...turns].reverse().map(({ turn, events }) => (
              <li key={turn}>
                <strong>Tour {turn}</strong>
                <ul>
                  {events.map((event, index) => (
                    <li key={index} className={`combat-event combat-event-${event.kind}`}>
                      {event.text}
                      {event.rolls.length > 0 && (
                        <small> 🎲 {event.rolls.map((roll) => `${roll.label} : ${roll.value} (d${roll.sides})`).join(", ")}</small>
                      )}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        )}
      </section>
    </main>
  );
}
