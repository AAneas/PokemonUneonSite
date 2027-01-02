/**
 * The damage calculator of the game master (DOCUMENT_CODAGE.md, section 6; questionnaire 162, 28/12/2026): a tool to
 * prepare a session. The game master chooses a Pokémon that attacks, one of its moves and a target, and reads what the
 * move would deal, from the least to the most, with the very rules of the fights of the site (calculator.ts rehearses
 * a turn of the fight). Nothing is saved, and no sheet is read nor changed.
 */
import { useMemo, useState } from "react";
import { currentSeason, type EncounterSeason } from "../data/encounterRules";
import { STAGE_NAMES, isDamaging, type Stages } from "../domain/combat/battle";
import { estimateDamage, type DamageEstimate, type DamageSide, type Span } from "../domain/combat/calculator";
import { WEATHERS, effectivenessText, type Weather } from "../domain/rules/damage";
import { MAJOR_STATUSES, type MajorStatus } from "../domain/rules/status";
import { MAX_STAGE, MIN_STAGE, statsAtLevel } from "../domain/rules/stats";
import { ofName } from "../domain/words";
import { logError } from "../logger";
import type { PokemonEntry, SpeciesData } from "../types/pokemon";
import { FIGHTERS, FIGHTERS_BY_ID, SEASONS, movesOf } from "./combatData";
import { DEFAULT_IDS, FighterForm, choiceOf, type FighterChoice } from "./FighterForm";

/** The stages that change damage. */
const STAGES = ["attack", "defense", "specialAttack", "specialDefense", "speed"] as const satisfies ReadonlyArray<keyof Stages>;
/** With the accuracy taken into account (demand of 29/12/2026), that of the attacker and the evasion of the target too. */
type StageKey = typeof STAGES[number] | "accuracy" | "evasion";

/** What the game master sets for a Pokémon besides its species and its level. */
interface Settings {
  /** null: all its HP. */
  hp: number | null;
  status: MajorStatus | "";
  stages: Record<StageKey, number>;
}
const FRESH: Settings = { hp: null, status: "", stages: { attack: 0, defense: 0, specialAttack: 0, specialDefense: 0, speed: 0, accuracy: 0, evasion: 0 } };
/** As the fight to try the rules. */
const DEFAULT_LEVEL = 10;
const MULTIPLIERS: Record<number, string> = { 0: "0", 0.25: "¼", 0.5: "½", 2: "2", 4: "4" };

/** One move alone for the calculator: the first of its moves that deals damage, when it has one. */
function withOneMove(choice: FighterChoice): FighterChoice {
  if (choice.moves.length <= 1) return choice;
  const damaging = choice.moves.find((name) => movesOf([name]).some(isDamaging));
  return { ...choice, moves: [damaging ?? choice.moves[0]] };
}

function hpOf(entry: PokemonEntry, choice: FighterChoice, settings: Settings): { hp: number; max: number } {
  const max = statsAtLevel(entry.baseStats!, choice.level).hp;
  return { hp: settings.hp === null ? max : Math.max(1, Math.min(max, settings.hp)), max };
}

function sideOf(entry: PokemonEntry, choice: FighterChoice, settings: Settings, species: SpeciesData | undefined, moveNames: readonly string[]): DamageSide {
  return {
    name: entry.nameFr, level: choice.level, types: entry.types, baseStats: entry.baseStats!, moves: movesOf(moveNames),
    hp: hpOf(entry, choice, settings).hp,
    status: settings.status ? [settings.status] : [],
    stages: settings.stages,
    // Kilograms, for the moves that weigh, once the official Pokémon told them.
    ...(species?.massG ? { massKg: species.massG / 1000 } : {}),
  };
}

const spanText = ({ min, max }: Span) => (min === max ? String(min) : `${min} à ${max}`);
const shareText = ({ min, max }: Span, of: number) => spanText({ min: Math.round((100 * min) / of), max: Math.round((100 * max) / of) });

/** What one use leaves of the target, or that it is knocked out. */
function verdictOf(estimate: DamageEstimate): string {
  const { usual, critical, targetHp: hp } = estimate;
  const base = usual ?? critical;
  if (!base) return "";
  // A move that its die may leave without damage (« Cadeau ») assures nothing.
  if (base.min >= hp) return estimate.mayDealNothing ? "K.O. en une utilisation, si la capacité inflige des dégâts." : "K.O. assuré en une utilisation.";
  if (base.max >= hp) return "K.O. possible en une utilisation, avec le maximum.";
  if (usual && critical && critical.max >= hp) return "K.O. possible en une utilisation, avec un coup critique.";
  return `Il lui resterait ${spanText({ min: hp - base.max, max: hp - base.min })} PV${usual && critical ? " sans coup critique" : ""}.`;
}

/**
 * A number typed freely: the field shows what is typed as it is typed (emptied, a minus sign alone, « 1. »), and the
 * number it gives is told as soon as it is one, kept within its bounds; once left, it shows the number in use again.
 */
function NumberField({ value, onChange, min, max, step = 1 }: { value: number; onChange: (value: number) => void; min: number; max?: number; step?: number }) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <input
      type="number" min={min} max={max} step={step} value={typed ?? value}
      onChange={(event) => {
        const text = event.target.value;
        setTyped(text);
        const number = Number.isInteger(step) ? Math.floor(Number(text)) : Number(text);
        if (text.trim() !== "" && Number.isFinite(number)) onChange(Math.max(min, Math.min(max ?? Infinity, number)));
      }}
      onBlur={() => setTyped(null)}
    />
  );
}

function SettingsFields({ who, pokemonId, settings, onChange, max, bonus, aim }: {
  /** « l'attaquant », « la cible »: names its fields. */
  who: string;
  /** Another Pokémon comes with all its HP: what was typed for the one before is forgotten. */
  pokemonId: string;
  settings: Settings;
  onChange: (settings: Settings) => void;
  /** Its maximum HP at its level. */
  max: number;
  /** For the attacker: the multiplier of the game master, and how to change it. */
  bonus?: { value: number; onChange: (value: number) => void };
  /** The stage its chance to hit, or to be hit, takes into account; none while accuracy is left out. */
  aim?: "accuracy" | "evasion";
}) {
  const stages: readonly StageKey[] = aim ? [...STAGES, aim] : STAGES;
  return (
    <div className="calc-adjust" role="group" aria-label={`Réglages ${ofName(who)}`}>
      <div className="calc-fields">
        <label>PV
          {/* Its maximum typed: all its HP again, which then follow its level. */}
          <NumberField key={pokemonId} min={1} max={max} value={settings.hp === null ? max : Math.min(max, settings.hp)} onChange={(hp) => onChange({ ...settings, hp: hp >= max ? null : hp })} />
        </label>
        <label>Statut
          <select value={settings.status} onChange={(event) => onChange({ ...settings, status: event.target.value as MajorStatus | "" })}>
            <option value="">Aucun</option>
            {MAJOR_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
          </select>
        </label>
        {bonus && (
          <label title="Multiplicateur des dégâts : objet tenu, talent, Épice bonus…">Bonus (×)
            <NumberField min={0} step={0.05} value={bonus.value} onChange={bonus.onChange} />
          </label>
        )}
      </div>
      <div className="calc-fields" role="group" aria-label={`Crans ${ofName(who)}`}>
        {stages.map((name) => (
          <label key={name}>{STAGE_NAMES[name]}
            <NumberField min={MIN_STAGE} max={MAX_STAGE} value={settings.stages[name]} onChange={(stage) => onChange({ ...settings, stages: { ...settings.stages, [name]: stage } })} />
          </label>
        ))}
      </div>
    </div>
  );
}

export function DamageCalculator({ speciesById, onPokedex }: {
  /** What the official games tell of each species (its mass), once loaded. */
  speciesById: ReadonlyMap<string, SpeciesData | undefined>;
  /** Opens the Pokédex on that Pokémon, to choose another one there. */
  onPokedex: (pokemonId: string, onPick: (pokemonId: string) => void) => void;
}) {
  const [attacker, setAttacker] = useState<FighterChoice>(() => withOneMove(choiceOf(DEFAULT_IDS[0] ?? FIGHTERS[0].id, DEFAULT_LEVEL)));
  const [target, setTarget] = useState<FighterChoice>(() => choiceOf(DEFAULT_IDS[1] ?? FIGHTERS[1].id, DEFAULT_LEVEL));
  const [attackerSettings, setAttackerSettings] = useState<Settings>(FRESH);
  const [targetSettings, setTargetSettings] = useState<Settings>(FRESH);
  const [bonus, setBonus] = useState(1);
  const [weather, setWeather] = useState<Weather>("Rien");
  const [night, setNight] = useState(false);
  const [season, setSeason] = useState<EncounterSeason>(() => currentSeason());
  // « Prendre en compte la précision »: not ticked at first, and the move is then taken to hit (demand of 29/12/2026).
  const [accuracy, setAccuracy] = useState(false);

  const attackerEntry = FIGHTERS_BY_ID.get(attacker.pokemonId)!;
  const targetEntry = FIGHTERS_BY_ID.get(target.pokemonId)!;
  const moveName = attacker.moves[0];
  const move = useMemo(() => (moveName ? movesOf([moveName])[0] : undefined), [moveName]);

  // Another Pokémon comes with all its HP.
  function changeAttacker(next: FighterChoice) {
    if (next.pokemonId !== attacker.pokemonId) setAttackerSettings((current) => ({ ...current, hp: null }));
    setAttacker(withOneMove(next));
  }
  function changeTarget(next: FighterChoice) {
    if (next.pokemonId !== target.pokemonId) setTargetSettings((current) => ({ ...current, hp: null }));
    setTarget(next);
  }

  const result = useMemo((): { estimate: DamageEstimate } | { error: string } | null => {
    if (!moveName) return null;
    try {
      return {
        estimate: estimateDamage({
          attacker: { ...sideOf(attackerEntry, attacker, attackerSettings, speciesById.get(attackerEntry.id), [moveName]), bonus },
          target: sideOf(targetEntry, target, targetSettings, speciesById.get(targetEntry.id), []),
          weather, night, season: SEASONS.find((item) => item.value === season)?.season,
        }),
      };
    } catch (error) {
      // The fight refused the turn: said here, and kept in the journal of the site, in place of a page that breaks.
      logError("Calculateur de dégâts", error);
      return { error: error instanceof Error ? error.message : String(error) };
    }
  }, [attacker, attackerEntry, attackerSettings, bonus, moveName, night, season, speciesById, target, targetEntry, targetSettings, weather]);

  const estimate = result && "estimate" in result ? result.estimate : null;
  const dealt = estimate ? estimate.usual ?? estimate.critical : null;
  const effectiveness = estimate?.effectiveness ?? null;

  return (
    <>
      <p className="combat-intro">
        Outil de préparation : ce qu'une capacité infligerait à une cible, avec les règles de combat du site. Rien n'est enregistré.
      </p>
      <section className="combat-setup">
        <FighterForm
          title="Attaquant" single choice={attacker} onChange={changeAttacker}
          onPokedex={() => onPokedex(attacker.pokemonId, (pokemonId) => changeAttacker(choiceOf(pokemonId, attacker.level, attacker.key)))}
        >
          <SettingsFields
            who="l'attaquant" pokemonId={attacker.pokemonId} settings={attackerSettings} onChange={setAttackerSettings} max={hpOf(attackerEntry, attacker, attackerSettings).max}
            bonus={{ value: bonus, onChange: setBonus }} aim={accuracy ? "accuracy" : undefined}
          />
        </FighterForm>
        {/* The target and the answer share a column: the answer stays beside the moves of the attacker, a long list. */}
        <div className="calc-side">
          <FighterForm
            title="Cible" withoutMoves choice={target} onChange={changeTarget}
            onPokedex={() => onPokedex(target.pokemonId, (pokemonId) => changeTarget(choiceOf(pokemonId, target.level, target.key)))}
          >
            <SettingsFields who="la cible" pokemonId={target.pokemonId} settings={targetSettings} onChange={setTargetSettings} max={hpOf(targetEntry, target, targetSettings).max} aim={accuracy ? "evasion" : undefined} />
          </FighterForm>
          <section className="panel calc-result" aria-labelledby="calc-result-title">
            <h2 id="calc-result-title">Dégâts</h2>
            <div className="calc-conditions">
              <label>Météo
                <select value={weather} onChange={(event) => setWeather(event.target.value as Weather)}>
                  {WEATHERS.map((name) => <option key={name} value={name}>{name}</option>)}
                </select>
              </label>
              <label>Moment
                <select value={night ? "nuit" : "jour"} onChange={(event) => setNight(event.target.value === "nuit")}>
                  <option value="jour">Jour</option>
                  <option value="nuit">Nuit</option>
                </select>
              </label>
              <label>Saison
                <select value={season} onChange={(event) => setSeason(event.target.value as EncounterSeason)}>
                  {SEASONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                </select>
              </label>
              <label className="checkbox">
                <input type="checkbox" checked={accuracy} onChange={(event) => setAccuracy(event.target.checked)} />
                Prendre en compte la précision
              </label>
            </div>
            <div className="calc-answer" role="status" aria-label="Dégâts estimés">
              {!moveName && <p className="combat-note">Choisissez une capacité de l'attaquant.</p>}
              {result && "error" in result && <p className="combat-note">Calcul impossible : {result.error}</p>}
              {estimate && moveName && (
                <>
                  <p className="calc-title">
                    <strong>{moveName}</strong> {ofName(attackerEntry.nameFr)} (niv. {attacker.level}) sur {targetEntry.nameFr} (niv. {target.level})
                  </p>
                  <ul className="calc-lines">
                    {accuracy && (
                      <li className="calc-hit">🏹 Chance de toucher : <strong>{estimate.hitChance === null ? "touche toujours" : `${estimate.hitChance} %`}</strong></li>
                    )}
                    {estimate.usual && (
                      <li className="calc-damage">💥 Dégâts : <strong>{spanText(estimate.usual)} PV</strong> ({shareText(estimate.usual, estimate.targetMaxHp)} % des PV max)</li>
                    )}
                    {estimate.critical && (
                      <li className={estimate.usual ? undefined : "calc-damage"}>
                        ⚡ {estimate.usual ? "Coup critique" : "Dégâts, toujours en coup critique"} : <strong>{spanText(estimate.critical)} PV</strong> ({shareText(estimate.critical, estimate.targetMaxHp)} %{estimate.usual ? "" : " des PV max"})
                      </li>
                    )}
                    {!dealt && (
                      <li className="calc-damage">
                        🚫 Aucun dégât{move && !isDamaging(move) ? " : cette capacité n'en inflige pas." : estimate.told.length > 0 ? ` : ${estimate.told.join(" ")}` : "."}
                      </li>
                    )}
                    {estimate.hits && estimate.hits.max > 1 && <li>🔁 Coups : {spanText(estimate.hits)}</li>}
                    {dealt && effectiveness !== null && effectiveness !== 1 && (
                      <li>🎯 Efficacité : × {MULTIPLIERS[effectiveness] ?? effectiveness} — {effectivenessText(effectiveness)}</li>
                    )}
                    {dealt && <li>❤️ PV {ofName(targetEntry.nameFr)} : {estimate.targetHp} / {estimate.targetMaxHp}. {verdictOf(estimate)}</li>}
                    {estimate.mayDealNothing && <li>🎲 Selon son dé, la capacité peut aussi n'infliger aucun dégât{estimate.told.length > 0 ? ` : ${estimate.told.join(" ")}` : "."}</li>}
                    {move?.effect && <li>✋ À appliquer par le meneur : {move.effect}</li>}
                  </ul>
                  {dealt && !accuracy && <p className="combat-note">La capacité est supposée toucher.</p>}
                </>
              )}
            </div>
          </section>
        </div>
      </section>
    </>
  );
}
