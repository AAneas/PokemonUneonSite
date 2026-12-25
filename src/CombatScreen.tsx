import { useMemo, useState } from "react";
import { PokemonArtwork } from "./components/PokemonArtwork";
import { SiteControls } from "./components/SiteControls";
import { TypeIcon } from "./components/TypeIcon";
import capacitesData from "./data/capacites.json";
import { workbookPokedex } from "./data/pokemonData";
import {
  MAX_MOVES, createBattle, isActive, playTurn, statusesOf, suggestAction, throwBall, withCombatant,
  type BattleAction, type BattleState, type Combatant,
} from "./domain/combat/battle";
import { defaultMoves, learnsetOf as blockOf, learntMoves, movesetOf, otherMoves, sexesOf, toMove, type BattleForms, type Learnset, type MoveData, type Sex } from "./domain/combat/moveData";
import { BALLS, type Ball } from "./domain/rules/capture";
import { WEATHERS, type Weather } from "./domain/rules/damage";
import { MAJOR_STATUSES, VOLATILE_STATUSES, type MajorStatus, type Parity } from "./domain/rules/status";
import { statsAtLevel } from "./domain/rules/stats";
import { log } from "./logger";
import type { PokemonEntry } from "./types/pokemon";

const { moves: MOVES, learnsets: LEARNSETS, battleForms: BATTLE_FORMS } = capacitesData as unknown as { moves: MoveData[]; learnsets: Learnset[]; battleForms: BattleForms };
const MOVES_BY_NAME = new Map(MOVES.map((move) => [move.name, move]));
// A fight needs statistics: the Pokémon whose base statistics are still to be written are left out.
const FIGHTERS = workbookPokedex.filter((pokemon) => pokemon.baseStats?.length === 6);
const FIGHTERS_BY_ID = new Map(FIGHTERS.map((pokemon) => [pokemon.id, pokemon]));
const labelOf = (pokemon: PokemonEntry) => `${pokemon.nameFr} [${pokemon.id}]`;
const FIGHTERS_BY_LABEL = new Map(FIGHTERS.map((pokemon) => [labelOf(pokemon), pokemon]));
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

const PLAYER = "joueur";
const WILD = "sauvage";
const STAT_LABELS = [["hp", "PV"], ["attack", "Attaque"], ["defense", "Défense"], ["specialAttack", "Atq. spé."], ["specialDefense", "Déf. spé."], ["speed", "Vitesse"]] as const;

interface FighterChoice {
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

function choiceOf(pokemonId: string, level: number): FighterChoice {
  const pokemon = FIGHTERS_BY_ID.get(pokemonId) ?? FIGHTERS[0];
  const origin = BATTLE_FORMS[pokemon.id]?.[0];
  const sex = sexesOf(LEARNSETS, movesetOf(BATTLE_FORMS, pokemon.id, origin))[0];
  return { pokemonId: pokemon.id, query: labelOf(pokemon), level, ...(origin ? { origin } : {}), ...(sex ? { sex } : {}), moves: defaultMoves(learnsetOf(pokemon.id, sex, origin), level) };
}

/** The first two Pokémon whose moves the workbook gives: a fight is ready as soon as the page opens. */
const DEFAULT_IDS = LEARNSETS.flatMap((learnset) => learnset.ids.slice(0, 1)).filter((id) => FIGHTERS_BY_ID.has(id));

function moveSummary(move: MoveData): string {
  const power = move.power === null ? move.powerNote : move.powers ? move.powers.join("+") : move.power === 0 ? "—" : `${move.power}${move.hits ? ` × ${move.hits === "variable" ? "?" : move.hits}` : ""}`;
  const accuracy = move.alwaysHits ? "toujours" : move.accuracy ?? move.accuracyNote ?? "?";
  return `${move.type ?? "type variable"}, ${move.category ?? "catégorie variable"}, force ${power}, précision ${accuracy}`;
}

function FighterForm({ title, choice, onChange }: { title: string; choice: FighterChoice; onChange: (choice: FighterChoice) => void }) {
  const pokemon = FIGHTERS_BY_ID.get(choice.pokemonId)!;
  const learnset = learnsetOf(pokemon.id, choice.sex, choice.origin);
  const origins = BATTLE_FORMS[pokemon.id] ?? [];
  const origin = origins.length > 0 ? movesetOf(BATTLE_FORMS, pokemon.id, choice.origin) : undefined;
  const sexes = sexesOf(LEARNSETS, movesetOf(BATTLE_FORMS, pokemon.id, choice.origin));
  const learnt = useMemo(() => learntMoves(learnset, choice.level), [learnset, choice.level]);
  const others = useMemo(() => otherMoves(learnset), [learnset]);
  const stats = statsAtLevel(pokemon.baseStats!, choice.level);
  const id = title.replace(/\W+/g, "-").toLowerCase();

  function changePokemon(query: string) {
    const found = FIGHTERS_BY_LABEL.get(query);
    onChange(found ? choiceOf(found.id, choice.level) : { ...choice, query });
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
  function changeMove(slot: number, name: string) {
    const moves = [...choice.moves];
    if (name) moves[slot] = name;
    else moves.splice(slot, 1);
    onChange({ ...choice, moves: moves.filter(Boolean).slice(0, MAX_MOVES) });
  }

  return (
    <article className="panel combat-fighter-form" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{title}</h2>
      <div className="combat-fighter-identity">
        <PokemonArtwork pokemon={pokemon} className="combat-art" thumbnail={96} />
        <div>
          <label htmlFor={`${id}-pokemon`}>Pokémon</label>
          <input id={`${id}-pokemon`} list="combat-pokemon-list" value={choice.query} onChange={(event) => changePokemon(event.target.value)} onBlur={() => onChange({ ...choice, query: labelOf(pokemon) })} />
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
      <fieldset className="combat-moves">
        <legend>Capacités ({MAX_MOVES} au maximum)</legend>
        {!learnset && <p className="combat-note">Le classeur ne donne pas encore les capacités de ce Pokémon : choisissez-les dans la liste complète.</p>}
        {origin && <p className="combat-note">Capacités de {originName(origin)} : une Méga-évolution ou une forme Gigamax garde celles du Pokémon qui se transforme.</p>}
        {Array.from({ length: MAX_MOVES }, (_, slot) => {
          const name = choice.moves[slot] ?? "";
          const data = MOVES_BY_NAME.get(name);
          return (
            <div className="combat-move-choice" key={slot}>
              <select aria-label={`${title} : capacité ${slot + 1}`} value={name} disabled={slot > choice.moves.length} onChange={(event) => changeMove(slot, event.target.value)}>
                <option value="">—</option>
                {learnt.length > 0 && (
                  <optgroup label={`Apprises au niveau ${choice.level}`}>
                    {learnt.map((move) => <option key={move} value={move}>{move}</option>)}
                  </optgroup>
                )}
                {others.length > 0 && (
                  <optgroup label="Sans niveau dans le classeur (CT, évolution…)">
                    {others.map((move) => <option key={move} value={move}>{move}</option>)}
                  </optgroup>
                )}
                <optgroup label="Toutes les capacités">
                  {MOVES.map((move) => <option key={move.name} value={move.name}>{move.name}</option>)}
                </optgroup>
              </select>
              {data && <small>{moveSummary(data)}</small>}
            </div>
          );
        })}
      </fieldset>
    </article>
  );
}

function FighterCard({ combatant, pokemon, onChange }: { combatant: Combatant; pokemon: PokemonEntry; onChange: (change: (combatant: Combatant) => void) => void }) {
  const statuses = statusesOf(combatant);
  const state = combatant.captured ? "Capturé" : combatant.fled ? "A quitté le combat" : combatant.hp <= 0 ? "K.O." : statuses.join(", ");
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

/**
 * A fight to try the rules (DOCUMENT_CODAGE.md, « Slice verticale 2 — Combat minimal ») and the capture
 * (« Slice verticale 1 »): one Pokémon against a wild one, played by the game master alone. Nothing is saved.
 */
export default function CombatScreen({ onBack }: { onBack: () => void }) {
  const [player, setPlayer] = useState(() => choiceOf(DEFAULT_IDS[0] ?? FIGHTERS[0].id, 10));
  const [wild, setWild] = useState(() => choiceOf(DEFAULT_IDS[1] ?? FIGHTERS[1].id, 10));
  const [weather, setWeather] = useState<Weather>("Rien");
  const [battle, setBattle] = useState<BattleState | null>(null);
  const [playerMove, setPlayerMove] = useState(0);
  // null: the move the site proposes for the wild Pokémon.
  const [wildMove, setWildMove] = useState<number | null>(null);
  const [hits, setHits] = useState("");
  const [bet, setBet] = useState<Parity>("impair");
  const [ball, setBall] = useState<Ball>("Poké Ball");
  const [captureBonus, setCaptureBonus] = useState("");
  const [capstickLevel, setCapstickLevel] = useState(0);
  const [error, setError] = useState("");

  const entries = { [PLAYER]: FIGHTERS_BY_ID.get(player.pokemonId)!, [WILD]: FIGHTERS_BY_ID.get(wild.pokemonId)! };
  const ready = player.moves.length > 0 && wild.moves.length > 0;

  function start() {
    const fighter = (id: string, side: "joueurs" | "adversaires", choice: FighterChoice) => {
      const pokemon = FIGHTERS_BY_ID.get(choice.pokemonId)!;
      return {
        id, side, name: pokemon.nameFr, level: choice.level, types: pokemon.types, baseStats: pokemon.baseStats!,
        moves: choice.moves.map((name) => toMove(MOVES_BY_NAME.get(name)!)),
      };
    };
    setError("");
    setPlayerMove(0);
    setWildMove(null);
    setBattle(createBattle({ combatants: [fighter(PLAYER, "joueurs", player), fighter(WILD, "adversaires", wild)], weather }));
    log("info", `Combat d'essai : ${entries[PLAYER].nameFr} contre ${entries[WILD].nameFr}`);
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
          Banc d'essai du meneur pour les règles de combat et de capture : un Pokémon contre un Pokémon sauvage, avec les
          statistiques et les capacités du classeur. Rien n'est enregistré.
        </p>
        <datalist id="combat-pokemon-list">
          {FIGHTERS.map((pokemon) => <option key={pokemon.id} value={labelOf(pokemon)} />)}
        </datalist>
        <section className="combat-setup">
          <FighterForm title="Pokémon du joueur" choice={player} onChange={setPlayer} />
          <FighterForm title="Pokémon sauvage" choice={wild} onChange={setWild} />
        </section>
        <div className="combat-start">
          <label htmlFor="combat-weather">Météo</label>
          <select id="combat-weather" value={weather} onChange={(event) => setWeather(event.target.value as Weather)}>
            {WEATHERS.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
          <button className="primary" type="button" disabled={!ready} onClick={start}>Lancer le combat</button>
          {!ready && <span className="combat-note">Chaque Pokémon doit avoir au moins une capacité.</span>}
        </div>
      </main>
    );
  }

  const [playerFighter, wildFighter] = battle.combatants;
  const proposed = suggestAction(battle, WILD);
  const proposedMove = proposed?.kind === "move" ? proposed.move : 0;
  const chosenWildMove = wildMove ?? proposedMove;
  const chosenMove = playerFighter.moves[playerMove];
  const asksHits = Boolean(chosenMove?.hits && typeof chosenMove.hits !== "number");
  const turns: Array<{ turn: number; events: BattleState["log"] }> = [];
  for (const event of battle.log) {
    if (turns.at(-1)?.turn !== event.turn) turns.push({ turn: event.turn, events: [] });
    turns.at(-1)!.events.push(event);
  }

  function play() {
    const actions: BattleAction[] = [];
    if (isActive(playerFighter)) {
      const asked = Math.floor(Number(hits));
      actions.push({ kind: "move", actor: PLAYER, move: playerMove, target: WILD, bet, ...(asksHits && asked > 0 ? { hits: asked } : {}) });
    }
    if (isActive(wildFighter)) actions.push({ kind: "move", actor: WILD, move: chosenWildMove, target: PLAYER });
    attempt((state) => playTurn(state, actions));
    setWildMove(null);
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
        Tour {battle.turn + (battle.outcome ? 0 : 1)} · Météo : {battle.weather} · Graine des dés : <code>{battle.seed}</code>
      </p>

      <section className="combat-field">
        <FighterCard combatant={playerFighter} pokemon={entries[PLAYER]} onChange={(change) => attempt((state) => withCombatant(state, PLAYER, change))} />
        <span className="combat-versus" aria-hidden="true">⚔️</span>
        <FighterCard combatant={wildFighter} pokemon={entries[WILD]} onChange={(change) => attempt((state) => withCombatant(state, WILD, change))} />
      </section>

      {battle.outcome ? (
        <p className="combat-outcome" role="status">{battle.log.at(-1)?.text}</p>
      ) : (
        <section className="panel combat-actions" aria-label="Actions du tour">
          <fieldset>
            <legend>Capacité de {playerFighter.name}</legend>
            <div className="combat-move-buttons">
              {playerFighter.moves.map((move, index) => (
                <button key={move.name} type="button" className="secondary" aria-pressed={playerMove === index} title={move.effect} onClick={() => setPlayerMove(index)}>
                  {move.name} <small>{move.type} · {move.power > 0 ? move.power : "—"} · {move.accuracy ?? "toujours"}</small>
                </button>
              ))}
            </div>
            {asksHits && (
              <label>Nombre de coups (vide : tiré de 2 à 5)
                <input type="number" min={1} max={10} value={hits} onChange={(event) => setHits(event.target.value)} />
              </label>
            )}
            {playerFighter.volatile.Confusion !== undefined && (
              <label>Pari du joueur (confusion)
                <select value={bet} onChange={(event) => setBet(event.target.value as Parity)}>
                  <option value="impair">Impair</option>
                  <option value="pair">Pair</option>
                </select>
              </label>
            )}
          </fieldset>
          <fieldset>
            <legend>Capacité de {wildFighter.name} (jouée par le meneur)</legend>
            <label>Proposition du site : {wildFighter.moves[proposedMove]?.name ?? "aucune"}
              <select aria-label={`Capacité de ${wildFighter.name}`} value={chosenWildMove} onChange={(event) => setWildMove(Number(event.target.value))}>
                {wildFighter.moves.map((move, index) => <option key={move.name} value={index}>{move.name}</option>)}
              </select>
            </label>
          </fieldset>
          <div className="combat-buttons">
            <button className="primary" type="button" onClick={play}>Jouer le tour</button>
            <button className="secondary" type="button" title="Le meneur accepte la fuite du joueur" onClick={() => attempt((state) => playTurn(state, [{ kind: "flee", actor: PLAYER }]))}>Fuir</button>
            <button className="secondary" type="button" title="Le meneur fait fuir le Pokémon sauvage" onClick={() => attempt((state) => playTurn(state, [{ kind: "flee", actor: WILD }]))}>Le sauvage fuit</button>
          </div>
          <fieldset className="combat-capture">
            <legend>Capture</legend>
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
            <button
              className="secondary"
              type="button"
              onClick={() => attempt((state) => throwBall(state, WILD, {
                ball,
                bonus: Number(captureBonus) || 0,
                capstickLevel,
                trainerCapstickLevel: capstickLevel,
                restricted: entries[WILD].species?.legendary ?? false,
              }).state)}
            >
              Lancer la Ball
            </button>
          </fieldset>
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
