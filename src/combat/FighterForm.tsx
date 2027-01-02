/**
 * The form of one Pokémon of a fight to try the rules, and of the damage calculator: its species (typed, or chosen in
 * the Pokédex), its level, the Pokémon it comes from and its sex when its moves depend on them, its statistics at that
 * level, then its moves — up to four for a fight, one alone for the calculator.
 */
import { useMemo, useState, type ReactNode } from "react";
import { ComboBox } from "../components/ComboBox";
import { MoveParts } from "../components/MoveSummary";
import { PokemonArtwork } from "../components/PokemonArtwork";
import { TypeIcon } from "../components/TypeIcon";
import { MAX_MOVES } from "../domain/combat/battle";
import { defaultMoves, movesetOf, sexesOf, type Learnset, type Sex } from "../domain/combat/moveData";
import { statsAtLevel } from "../domain/rules/stats";
import { ofName } from "../domain/words";
import {
  BATTLE_FORMS, FIGHTERS, FIGHTERS_BY_ID, FIGHTERS_BY_LABEL, FIGHTER_OPTIONS, LEARNSETS, MOVES_BY_NAME, MOVE_OPTIONS, SEX_LABELS, labelOf, learnsetOf,
  originName,
} from "./combatData";

const STAT_LABELS = [["hp", "PV"], ["attack", "Attaque"], ["defense", "Défense"], ["specialAttack", "Atq. spé."], ["specialDefense", "Déf. spé."], ["speed", "Vitesse"]] as const;

export interface FighterChoice {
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
export function choiceOf(pokemonId: string, level: number, key = nextKey++): FighterChoice {
  const pokemon = FIGHTERS_BY_ID.get(pokemonId) ?? FIGHTERS[0];
  const origin = BATTLE_FORMS[pokemon.id]?.[0];
  const sex = sexesOf(LEARNSETS, movesetOf(BATTLE_FORMS, pokemon.id, origin))[0];
  return { key, pokemonId: pokemon.id, query: labelOf(pokemon), level, ...(origin ? { origin } : {}), ...(sex ? { sex } : {}), moves: defaultMoves(learnsetOf(pokemon.id, sex, origin), level) };
}

/** The first two Pokémon whose moves the workbook gives: a fight is ready as soon as the page opens. */
export const DEFAULT_IDS = LEARNSETS.flatMap((learnset) => learnset.ids.slice(0, 1)).filter((id) => FIGHTERS_BY_ID.has(id));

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

export function FighterForm({ title, choice, onChange, onRemove, onPokedex, single = false, withoutMoves = false, children }: {
  title: string;
  choice: FighterChoice;
  onChange: (choice: FighterChoice) => void;
  /** Taken out of its team; absent for the last one of a team. */
  onRemove?: () => void;
  /** Opens the Pokédex to choose it there. */
  onPokedex: () => void;
  /** One move alone (the damage calculator): a click on another one takes its place, and a change of level keeps it. */
  single?: boolean;
  /** No move to choose (the target of the damage calculator). */
  withoutMoves?: boolean;
  /** Shown under its statistics: what else is set for it. */
  children?: ReactNode;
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
  const full = !single && choice.moves.length >= MAX_MOVES;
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
    onChange({ ...choice, level, moves: single ? choice.moves : defaultMoves(learnset, level) });
  }
  function changeSex(sex: Sex) {
    onChange({ ...choice, sex, moves: defaultMoves(learnsetOf(pokemon.id, sex, choice.origin), choice.level) });
  }
  function changeOrigin(origin: string) {
    const sex = sexesOf(LEARNSETS, origin)[0];
    onChange({ ...choice, origin, ...(sex ? { sex } : { sex: undefined }), moves: defaultMoves(learnsetOf(pokemon.id, sex, origin), choice.level) });
  }
  function toggle(name: string) {
    if (single) onChange({ ...choice, moves: [name] });
    else if (choice.moves.includes(name)) onChange({ ...choice, moves: choice.moves.filter((move) => move !== name) });
    else if (!full) onChange({ ...choice, moves: [...choice.moves, name] });
  }
  function addOther(value: string) {
    setOther(value);
    if (!MOVES_BY_NAME.has(value)) return;
    if (single) onChange({ ...choice, moves: [value] });
    else if (!choice.moves.includes(value) && !full) onChange({ ...choice, moves: [...choice.moves, value] });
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
      {children}
      {/* As on the sheet: a click chooses or leaves a move; every move the species may learn, then all the others. */}
      {!withoutMoves && (
        <fieldset className="combat-moves">
          <legend>{single ? "Capacité" : `Capacités : ${choice.moves.length} / ${MAX_MOVES}`}</legend>
          {!learnset && <p className="combat-note">Le classeur ne donne pas encore les capacités de ce Pokémon : choisissez-les dans la liste complète.</p>}
          {origin && <p className="combat-note">Capacités {ofName(originName(origin))} : une Méga-évolution ou une forme Gigamax garde celles du Pokémon qui se transforme.</p>}
          {listed.length > 0 && (
            <ul className="move-list move-choices" aria-label={`Capacités ${ofName(pokemon.nameFr)}`}>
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
      )}
    </article>
  );
}
