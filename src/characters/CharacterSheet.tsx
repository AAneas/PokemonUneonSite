import { useEffect, useState, type FormEvent } from "react";
import { PokemonArtwork } from "../components/PokemonArtwork";
import { TypeIcon } from "../components/TypeIcon";
import type { GameAdapter } from "../data/gameAdapter";
import {
  EXPERTISES, expertiseLabel, FOREIGN_ORIGIN, genderOf, GENDERS, hpText, pokemonName, rollD1000, SEX_LABELS, SHEET_LIMITS, SHELLS, showsStats,
} from "../domain/character";
import { MAJOR_STATUSES } from "../domain/rules/status";
import { statsAtLevel } from "../domain/rules/stats";
import { log } from "../logger";
import type { Character, CharacterChanges, CharacterSheet, Expertise, OwnedPokemon, PokemonChanges, PokemonSex, Table } from "../types";
import type { PokemonEntry } from "../types/pokemon";
import { characterName } from "./CharacterPrompts";
import { IllustrationImage, IllustrationModeration, IllustrationPicker, illustrationSource } from "./Illustration";
import { TitlePicker } from "./TitlePicker";
import { ZONES } from "./CharacterWizard";
import { equipableMoves, learnableMoves, learnedHow, moveData, starterOf, talentOf, usePokemonEntries } from "./pokemonInfo";

/**
 * The sheet of a character (DOCUMENT_CODAGE.md, §14): identity, title, badges, PtdR, story, team, dice. Its player
 * changes its texts and its look, the nicknames and the moves of their Pokémon; a game master of a table where it
 * plays changes everything, numbers included (decision of 25/12/2026).
 */

const STAT_LABELS = [["hp", "PV"], ["attack", "Attaque"], ["defense", "Défense"], ["specialAttack", "Atq. spé."], ["specialDefense", "Déf. spé."], ["speed", "Vitesse"]] as const;

function reason(caught: unknown, fallback: string): string {
  return caught instanceof Error ? caught.message : fallback;
}

function originLabel(origin: string): string {
  if (!origin) return "non précisé";
  if (origin === FOREIGN_ORIGIN) return "une région étrangère";
  const zone = ZONES.find((item) => item.id === origin);
  return zone ? `${zone.emoji} ${zone.name}` : origin;
}

function MoveRow({ name }: { name: string }) {
  const move = moveData(name);
  if (!move) return <li><strong>{name}</strong></li>;
  const power = move.power === null ? move.powerNote ?? "?" : move.power === 0 ? "—" : String(move.power);
  const accuracy = move.alwaysHits ? "toujours" : move.accuracy !== null ? `${move.accuracy} %` : move.accuracyNote ?? "?";
  return (
    <li className="move-row">
      <strong>{move.name}</strong>
      {move.type ? <TypeIcon type={move.type} /> : <span>type variable</span>}
      <span>{move.category ?? "catégorie variable"}</span>
      <span>Puissance {power}</span>
      <span>Précision {accuracy}</span>
      {move.effect && <span className="move-effect">{move.effect}</span>}
    </li>
  );
}

function PokemonCard({ pokemon, entry, expertise, master, mayChange, onSave }: {
  pokemon: OwnedPokemon;
  entry: PokemonEntry | undefined;
  expertise: Expertise;
  /** The viewer leads a table where the character plays: they see and change everything. */
  master: boolean;
  /** Its player, or such a game master. */
  mayChange: boolean;
  onSave: (changes: PokemonChanges) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const species = entry?.nameFr ?? starterOf(pokemon.formId)?.name ?? `Pokémon ${pokemon.formId}`;
  const stats = entry?.baseStats?.length === 6 ? statsAtLevel(entry.baseStats, pokemon.level) : null;
  const learnable = learnableMoves(pokemon.formId, pokemon.sex);
  const talent = talentOf(entry, pokemon.starter);
  return (
    <article className="team-card" aria-label={pokemonName(pokemon.nickname, species)}>
      <div className="team-card-art">
        {entry ? <PokemonArtwork pokemon={entry} variant={pokemon.shiny ? "shiny" : "normal"} /> : <span className="pokemon-art-placeholder" aria-hidden="true">?</span>}
      </div>
      <div className="team-card-body">
        <h3>
          {pokemon.slot !== null && <span className="team-slot">#{pokemon.slot}</span>} {entry?.emoji} {pokemonName(pokemon.nickname, species)}
          {pokemon.nickname && <small> ({species})</small>}
          {pokemon.sex && <span title={SEX_LABELS[pokemon.sex]}> {pokemon.sex === "m" ? "♂️" : "♀️"}</span>}
          {pokemon.shiny && <span title="Chromatique"> ✨</span>}
        </h3>
        <p className="team-card-line">
          <span>Niv. {pokemon.level}</span>
          {(entry?.types ?? starterOf(pokemon.formId)?.types ?? []).map((type) => <TypeIcon key={type} type={type} />)}
          {pokemon.region && <span>Origine : {pokemon.region}</span>}
        </p>
        <p className="team-card-line">
          <span>PV : {stats ? hpText(pokemon.hp, stats.hp, expertise, master) : "BST à compléter"}</span>
          <span>Statut : {pokemon.status ?? "aucun"}</span>
          {talent && <span>Talent : {talent}</span>}
        </p>
        {stats && showsStats(expertise, master) && (
          <table className="team-stats">
            <tbody>
              <tr>{STAT_LABELS.map(([, label]) => <th key={label} scope="col">{label}</th>)}</tr>
              <tr>{STAT_LABELS.map(([key]) => <td key={key}>{stats[key]}</td>)}</tr>
            </tbody>
          </table>
        )}
        <h4>Capacités</h4>
        {pokemon.moves.length === 0
          ? <p className="empty">Aucune capacité : le tableur n'en donne pas encore à ce Pokémon.</p>
          : <ul className="move-list">{pokemon.moves.map((name) => <MoveRow key={name} name={name} />)}</ul>}
        {learnable.length > 0 && (
          <details className="learnable">
            <summary>Capacités apprenables ({learnable.length})</summary>
            <ul>
              {learnable.map((move) => (
                <li key={move.name} className={move.level !== undefined && move.level > pokemon.level ? "later" : undefined}>
                  <span className="learnable-how">{learnedHow(move)}</span> {move.name}
                  {moveData(move.name)?.type && <> <TypeIcon type={moveData(move.name)!.type!} /></>}
                </li>
              ))}
            </ul>
          </details>
        )}
        {mayChange && !editing && <button type="button" className="secondary" onClick={() => setEditing(true)}>Modifier ce Pokémon</button>}
        {editing && (
          <PokemonEditor
            pokemon={pokemon}
            master={master}
            choices={equipableMoves(pokemon.formId, pokemon.sex, pokemon.level)}
            onCancel={() => setEditing(false)}
            onSave={async (changes) => { await onSave(changes); setEditing(false); }}
          />
        )}
      </div>
    </article>
  );
}

function PokemonEditor({ pokemon, master, choices, onCancel, onSave }: {
  pokemon: OwnedPokemon;
  master: boolean;
  /** The moves it may use at its level; those it has stay offered. */
  choices: string[];
  onCancel: () => void;
  onSave: (changes: PokemonChanges) => Promise<void>;
}) {
  const [nickname, setNickname] = useState(pokemon.nickname);
  const [moves, setMoves] = useState([...pokemon.moves, "", "", "", ""].slice(0, 4));
  const [level, setLevel] = useState(String(pokemon.level));
  const [hp, setHp] = useState(pokemon.hp === null ? "" : String(pokemon.hp));
  const [status, setStatus] = useState(pokemon.status ?? "");
  const [sex, setSex] = useState<PokemonSex | "">(pokemon.sex ?? "");
  const [shiny, setShiny] = useState(pokemon.shiny);
  const [error, setError] = useState("");
  const offered = [...new Set([...choices, ...pokemon.moves])];

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    const changes: PokemonChanges = { nickname, moves: moves.filter(Boolean) };
    if (master) {
      Object.assign(changes, {
        level: Number(level),
        hp: hp.trim() === "" ? null : Number(hp),
        status: status || null,
        sex: sex || null,
        shiny,
      });
    }
    try {
      await onSave(changes);
    } catch (caught) {
      setError(reason(caught, "Modification impossible."));
    }
  }

  return (
    <form className="pokemon-editor" onSubmit={submit}>
      <label>
        Surnom
        <input value={nickname} maxLength={SHEET_LIMITS.nickname} onChange={(event) => setNickname(event.target.value)} />
      </label>
      <fieldset>
        <legend>Capacités (4 au plus)</legend>
        {moves.map((move, index) => (
          <select key={index} aria-label={`Capacité ${index + 1}`} value={move} onChange={(event) => setMoves(moves.map((item, at) => at === index ? event.target.value : item))}>
            <option value="">(aucune)</option>
            {offered.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        ))}
      </fieldset>
      {master && (
        <div className="wizard-row">
          <label>Niveau<input type="number" min={1} max={1000} value={level} onChange={(event) => setLevel(event.target.value)} /></label>
          <label>PV actuels<input type="number" min={0} value={hp} placeholder="au maximum" onChange={(event) => setHp(event.target.value)} /></label>
          <label>
            Statut
            <select value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">aucun</option>
              {MAJOR_STATUSES.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
          <label>
            Sexe
            <select value={sex} onChange={(event) => setSex(event.target.value as PokemonSex | "")}>
              <option value="">asexué</option>
              <option value="m">{SEX_LABELS.m}</option>
              <option value="f">{SEX_LABELS.f}</option>
            </select>
          </label>
          <label className="checkbox"><input type="checkbox" checked={shiny} onChange={(event) => setShiny(event.target.checked)} /> Chromatique</label>
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="wizard-nav">
        <button type="submit" className="primary">Enregistrer</button>
        <button type="button" className="secondary" onClick={onCancel}>Annuler</button>
      </div>
    </form>
  );
}

/** The dice of the sheet (decision of 25/12/2026): their results are shown, unlike those the rules draw. */
function DiceBox({ who }: { who: string }) {
  const [faces, setFaces] = useState("6");
  const [result, setResult] = useState("");
  function roll(sides: number) {
    const value = sides === 1000 ? rollD1000() : Math.floor(Math.random() * sides) + 1;
    const text = `d${sides} : ${value}`;
    setResult(text);
    log("action", `Dé de la fiche de ${who} — ${text}`);
  }
  const sides = Math.trunc(Number(faces));
  const valid = Number.isFinite(sides) && sides >= 2 && sides <= 100000;
  return (
    <section className="panel dice-box" aria-labelledby="dice-title">
      <h2 id="dice-title">Dés</h2>
      <div className="dice-actions">
        <label>
          Faces
          <input type="number" min={2} max={100000} value={faces} onChange={(event) => setFaces(event.target.value)} />
        </label>
        <button type="button" className="secondary" disabled={!valid} onClick={() => roll(sides)}>Lancer le dé</button>
        <button type="button" className="secondary" title="Capture" onClick={() => roll(100)}>d100</button>
        <button type="button" className="secondary" title="Chromaticité" onClick={() => roll(1000)}>d1000</button>
      </div>
      <p className="dice-result" aria-live="polite">{result}</p>
    </section>
  );
}

function SheetEditor({ adapter, character, master, onCancel, onSave }: {
  adapter: GameAdapter;
  character: Character;
  master: boolean;
  onCancel: () => void;
  onSave: (sheet: CharacterSheet, numbers: CharacterChanges | null) => Promise<void>;
}) {
  const [sheet, setSheet] = useState(character.sheet);
  const [ptdr, setPtdr] = useState(String(character.ptdr));
  const [expertise, setExpertise] = useState<Expertise>(character.expertise);
  const [nuzlocke, setNuzlocke] = useState(character.nuzlocke);
  const [title, setTitle] = useState(character.title ?? "");
  const [error, setError] = useState("");
  const field = <K extends keyof CharacterSheet>(key: K) => (value: CharacterSheet[K]) => setSheet((current) => ({ ...current, [key]: value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (!sheet.name.trim()) {
      setError("Le nom du dresseur est obligatoire.");
      return;
    }
    try {
      await onSave(sheet, master ? { ptdr: Number(ptdr), expertise, nuzlocke, title: title.trim() || null } : null);
    } catch (caught) {
      setError(reason(caught, "Modification impossible."));
    }
  }

  return (
    <form className="panel sheet-editor" onSubmit={submit} aria-label="Modifier la fiche">
      <label>Nom du dresseur<input value={sheet.name} maxLength={SHEET_LIMITS.name} onChange={(event) => field("name")(event.target.value)} /></label>
      <div className="wizard-row">
        <label>Âge<input value={sheet.age} maxLength={SHEET_LIMITS.age} onChange={(event) => field("age")(event.target.value)} /></label>
        <label>Taille<input value={sheet.height} maxLength={SHEET_LIMITS.height} onChange={(event) => field("height")(event.target.value)} /></label>
        <label>
          Genre
          <select value={sheet.gender} onChange={(event) => field("gender")(event.target.value as CharacterSheet["gender"])}>
            {GENDERS.map((gender) => <option key={gender.value} value={gender.value}>{gender.emoji} {gender.label}</option>)}
          </select>
        </label>
      </div>
      <label>Histoire<textarea rows={4} value={sheet.story} maxLength={SHEET_LIMITS.story} onChange={(event) => field("story")(event.target.value)} /></label>
      <label>Rencontre avec son premier Pokémon<textarea rows={3} value={sheet.encounter} maxLength={SHEET_LIMITS.encounter} onChange={(event) => field("encounter")(event.target.value)} /></label>
      <label>
        Où vit ce Pokémon
        <select value={sheet.origin} onChange={(event) => field("origin")(event.target.value)}>
          <option value="">(non précisé)</option>
          {ZONES.map((zone) => <option key={zone.id} value={zone.id}>{zone.emoji} {zone.name}</option>)}
          <option value={FOREIGN_ORIGIN}>Une région étrangère</option>
        </select>
      </label>
      <IllustrationPicker adapter={adapter} value={sheet.illustration} onChange={field("illustration")} master={master} label="Illustration" />
      <label>
        Coque du Smartphone
        <select value={sheet.shell} onChange={(event) => field("shell")(event.target.value)}>
          {SHELLS.map((shell) => <option key={shell.value} value={shell.value}>{shell.label}</option>)}
        </select>
      </label>
      {master && (
        <fieldset className="master-fields">
          <legend>Meneur</legend>
          <div className="wizard-row">
            <label>PtdR<input type="number" step={1} value={ptdr} onChange={(event) => setPtdr(event.target.value)} /></label>
            <label>
              Expertise
              <select value={expertise} onChange={(event) => setExpertise(event.target.value as Expertise)}>
                {EXPERTISES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
            </label>
            <label className="checkbox"><input type="checkbox" checked={nuzlocke} onChange={(event) => setNuzlocke(event.target.checked)} /> Mode Nuzlocke</label>
          </div>
          <TitlePicker adapter={adapter} value={title} onChange={setTitle} />
        </fieldset>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="wizard-nav">
        <button type="submit" className="primary">Enregistrer</button>
        <button type="button" className="secondary" onClick={onCancel}>Annuler</button>
      </div>
    </form>
  );
}

export function CharacterSheetView({ adapter, character, own, masterTable, tables, onChanged, onDeleted }: {
  adapter: GameAdapter;
  character: Character;
  /** The viewer is its player (or the game master who made the NPC). */
  own: boolean;
  /** A table where the character plays and that the viewer leads: they may change everything for it. */
  masterTable: string | null;
  tables: Table[];
  onChanged: (character: Character) => void;
  onDeleted: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const master = masterTable !== null;
  const entries = usePokemonEntries(character.pokemon.map((pokemon) => pokemon.formId));
  const gender = genderOf(character.sheet.gender);
  const name = characterName(character);
  const team = character.pokemon.filter((pokemon) => pokemon.slot !== null);
  const stored = character.pokemon.filter((pokemon) => pokemon.slot === null);
  useEffect(() => setEditing(false), [character.id]);

  async function saveSheet(sheet: CharacterSheet, numbers: CharacterChanges | null) {
    const changed = masterTable
      ? await adapter.updateCharacter(masterTable, character.id, { sheet, ...numbers })
      : await adapter.saveCharacter(character.id, sheet);
    log("action", `Fiche modifiée : ${changed.sheet.name}`);
    onChanged(changed);
    setEditing(false);
  }

  async function savePokemon(pokemon: OwnedPokemon, changes: PokemonChanges) {
    const changed = await adapter.updatePokemon(masterTable, pokemon.id, changes);
    log("action", `Pokémon modifié : ${changed.nickname || changed.formId} (${name})`);
    onChanged({ ...character, pokemon: character.pokemon.map((item) => item.id === changed.id ? changed : item) });
  }

  async function remove() {
    if (!window.confirm(`Supprimer ${name} partout, avec ses Pokémon ? Cette action est définitive.`)) return;
    setError("");
    try {
      await adapter.deleteCharacter(character.id);
      log("action", `Personnage supprimé : ${name}`);
      onDeleted();
    } catch (caught) {
      setError(reason(caught, "Suppression impossible."));
    }
  }

  const illustration = character.sheet.illustration;
  return (
    <div className="character-sheet">
      <section className="panel sheet-identity" aria-labelledby="sheet-name">
        <header className="sheet-header">
          <h2 id="sheet-name">
            <span aria-label={gender.label} title={gender.label}>{gender.emoji}</span>{" "}
            {illustrationSource(illustration) === "web" ? <a href={illustration} target="_blank" rel="noreferrer noopener">{name}</a> : name}
            {character.npc && <small> (PNJ)</small>}
          </h2>
          <div className="sheet-actions">
            <button type="button" className="secondary" aria-label="Imprimer la fiche" title="Imprimer la fiche (PDF par le navigateur)" onClick={() => window.print()}>🖨️</button>
            {(own || master) && !editing && <button type="button" className="secondary" onClick={() => setEditing(true)}>Modifier la fiche</button>}
            {own && <button type="button" className="secondary" aria-label={`Supprimer ${name}`} title="Supprimer ce personnage partout" onClick={() => { void remove(); }}>🗑️</button>}
          </div>
        </header>
        {!own && <p className="hint">Personnage de {character.ownerName}.</p>}
        <div className="sheet-identity-body">
          {illustrationSource(illustration) && (
            <div className="sheet-illustration">
              <IllustrationImage adapter={adapter} illustration={illustration} alt={`Illustration de ${name}`} />
              <IllustrationModeration adapter={adapter} illustration={illustration} master={master} />
            </div>
          )}
          <dl className="character-facts">
            <dt>Âge</dt><dd>{character.sheet.age || "—"}</dd>
            <dt>Taille</dt><dd>{character.sheet.height || "—"}</dd>
            <dt>Genre</dt><dd>{gender.label}</dd>
            <dt>Titre</dt><dd>{character.title ?? "aucun pour l'instant"}</dd>
            <dt>Expertise</dt><dd>{expertiseLabel(character.expertise)}</dd>
            <dt>PtdR</dt><dd>{character.ptdr.toLocaleString("fr-FR")}</dd>
            <dt>Badges</dt><dd>aucun pour l'instant (8 au plus)</dd>
            <dt>Mode Nuzlocke</dt><dd>{character.nuzlocke ? "Oui" : "Non"}</dd>
            <dt>Coque du Smartphone</dt><dd>{SHELLS.find((shell) => shell.value === character.sheet.shell)?.label ?? "Apparence v1"}</dd>
            <dt>Tables</dt>
            <dd>{character.tableIds.length === 0 ? "aucune" : character.tableIds.map((id) => tables.find((table) => table.id === id)?.name ?? "table d'un autre").join(", ")}</dd>
          </dl>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
      </section>

      {editing && <SheetEditor adapter={adapter} character={character} master={master} onCancel={() => setEditing(false)} onSave={saveSheet} />}

      <section className="panel" aria-labelledby="sheet-story">
        <h2 id="sheet-story">Histoire</h2>
        <p className="sheet-text">{character.sheet.story || "Pas encore écrite."}</p>
        <h3>Rencontre avec son premier Pokémon</h3>
        <p className="sheet-text">{character.sheet.encounter || "Pas encore écrite."}</p>
        <p>Où vit ce Pokémon : {originLabel(character.sheet.origin)}</p>
      </section>

      <section className="panel" aria-labelledby="sheet-team">
        <h2 id="sheet-team">Équipe</h2>
        {team.length === 0 && <p className="empty">Aucun Pokémon dans l'équipe.</p>}
        <div className="team-grid">
          {team.map((pokemon) => (
            <PokemonCard
              key={pokemon.id}
              pokemon={pokemon}
              entry={entries.get(pokemon.formId)}
              expertise={character.expertise}
              master={master}
              mayChange={own || master}
              onSave={(changes) => savePokemon(pokemon, changes)}
            />
          ))}
        </div>
        {stored.length > 0 && <p className="hint">{stored.length} Pokémon au PC.</p>}
      </section>

      <DiceBox who={name} />
    </div>
  );
}
