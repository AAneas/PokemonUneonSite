import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PokemonArtwork } from "../components/PokemonArtwork";
import { TypeIcon } from "../components/TypeIcon";
import type { GameAdapter } from "../data/gameAdapter";
import { requestOfficials } from "../data/pokemonData";
import zoneData from "../data/zones.json";
import {
  DEFAULT_SHELL, FOREIGN_ORIGIN, GENDERS, keptNickname, MISSING_LABELS, missingFields, movesByLevel, REGIONS, SCENARIOS, SEX_LABELS, SHEET_LIMITS,
  SHELLS, sexOptions, startingLevel, withStarter, type MissingField,
} from "../domain/character";
import { log } from "../logger";
import { playNegative, playPositive } from "../sounds";
import type { Character, CharacterSheet, PokemonSex, Table, TableMembership } from "../types";
import type { PokemonEntry } from "../types/pokemon";
import { STARTER_CATEGORIES, STARTERS, starterOf, startingMoves, talentOf, usePokemonEntries, type StarterEntry } from "./pokemonInfo";

/**
 * The creation of a character, in steps (DOCUMENT_CODAGE.md, §14 and S25): saved as a draft at each change, and in
 * the way of the rest of the site until it ends. The name of the trainer and the first Pokémon are required
 * (decision of 25/12/2026); when one is missing, it is marked and a negative sound is played.
 */

export const ZONES = zoneData as Array<{ id: string; name: string; emoji: string; kind: string }>;

const STEPS = [
  { key: "partie", label: "Partie" },
  { key: "pokemon", label: "Premier Pokémon" },
  { key: "dresseur", label: "Dresseur" },
  { key: "apparence", label: "Apparence" },
  { key: "fin", label: "Récapitulatif" },
] as const;
type Step = typeof STEPS[number]["key"];
/** The step where a missing field is filled. */
const STEP_OF: Record<MissingField, Step> = { name: "dresseur", starter: "pokemon" };
/** How many Pokémon the list shows at once: a search narrows it. */
const SHOWN = 48;
/** How long after the last change the draft is saved. */
const SAVE_DELAY = 600;

function reason(caught: unknown, fallback: string): string {
  return caught instanceof Error ? caught.message : fallback;
}

const isAddress = (text: string) => /^https?:\/\/\S+$/i.test(text.trim());

/** Without accents nor capitals: « evoli » finds Évoli. */
function searchKey(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("fr");
}

function StarterPicker({ sheet, onChange, missing }: {
  sheet: CharacterSheet;
  onChange: (sheet: CharacterSheet) => void;
  missing: boolean;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<StarterEntry["category"] | "all">("all");
  // The official Pokémon carry the share of females of each species, and the artworks of the official forms.
  useEffect(() => requestOfficials(), []);
  const chosenId = sheet.starter?.pokemonId ?? "";
  const chosen = chosenId ? starterOf(chosenId) : undefined;
  const found = useMemo(() => {
    const key = searchKey(query.trim());
    return STARTERS.filter((starter) => (category === "all" || starter.category === category)
      && (!key || searchKey(starter.pokedexName).includes(key) || starter.ids.some((id) => searchKey(id) === key)));
  }, [query, category]);
  const shown = found.slice(0, SHOWN);
  const entries = usePokemonEntries([...shown.flatMap((starter) => starter.ids), ...(chosenId ? [chosenId] : [])]);
  const entry = chosenId ? entries.get(chosenId) : undefined;
  const sexes = sexOptions(entry?.species?.femaleRatio);
  const starter = sheet.starter;

  // A sex the species cannot have is dropped; a species with one sex only gets it.
  useEffect(() => {
    if (!starter) return;
    const sex = starter.sex && sexes.includes(starter.sex) ? starter.sex : sexes.length === 1 ? sexes[0] : null;
    if (sex !== starter.sex) onChange(withStarter(sheet, { sex }));
  }, [starter, sexes.join(), sheet, onChange]);

  function choose(id: string) {
    onChange(withStarter(sheet, { pokemonId: id }));
  }

  const otherForm = chosen?.dayNight
    ? [...chosen.dayNight.day, ...chosen.dayNight.night].find((id) => id !== chosenId)
    : undefined;
  const otherEntry = otherForm ? entries.get(otherForm) : undefined;

  return (
    <div className={`wizard-section${missing ? " missing" : ""}`}>
      <h2>Premier Pokémon</h2>
      <p className="hint">
        Tout Pokémon non évolué de la liste du Scénario, de Uneon ou non. Le chromatique est tiré à la fin de la création
        (777 au d1000) ; vous pourrez alors le refuser.
      </p>
      {missing && <p className="error" role="alert">Choisissez le premier Pokémon de votre dresseur.</p>}
      <div className="starter-filters">
        <label>
          Rechercher
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nom ou numéro" />
        </label>
        <label>
          Origine
          <select value={category} onChange={(event) => setCategory(event.target.value as typeof category)}>
            {STARTER_CATEGORIES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </label>
      </div>
      <ul className="starter-list" aria-label="Pokémon de départ">
        {shown.map((item) => {
          const id = item.ids[0];
          const pokemon = entries.get(id);
          // The form chosen; or, when it is not in the list, the entry of its twin of day or night.
          const selected = id === chosenId || (!shown.some((other) => other.ids.includes(chosenId))
            && Boolean(item.dayNight && [...item.dayNight.day, ...item.dayNight.night].includes(chosenId)));
          return (
            <li key={id}>
              <button
                type="button"
                className={`starter-choice${selected ? " selected" : ""}`}
                aria-pressed={id === chosenId}
                onClick={() => choose(id)}
              >
                {pokemon ? <PokemonArtwork pokemon={pokemon} className="starter-art" thumbnail={48} lazy interactive={false} /> : <span className="pokemon-art-placeholder starter-art" aria-hidden="true">?</span>}
                <span className="starter-name">{item.pokedexName}</span>
                <span className="starter-types">{item.types.map((type) => <TypeIcon key={type} type={type} />)}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {found.length > SHOWN && <p className="hint">{found.length - SHOWN} autres Pokémon : précisez la recherche.</p>}
      {found.length === 0 && <p className="empty">Aucun Pokémon de départ ne correspond.</p>}

      {chosen && starter && (
        <div className="starter-details" aria-label="Pokémon choisi">
          {entry && <PokemonArtwork pokemon={entry} className="starter-details-art" />}
          <div className="starter-details-fields">
            <h3>{entry?.nameFr ?? chosen.pokedexName}</h3>
            <p className="starter-types">{(entry?.types ?? chosen.types).map((type) => <TypeIcon key={type} type={type} />)}</p>
            {talentOf(entry, true) && <p>Talent : {talentOf(entry, true)}</p>}
            {otherForm && (
              <button type="button" className="secondary" onClick={() => choose(otherForm)}>
                Prendre plutôt {otherEntry?.nameFr ?? "l'autre forme"}
              </button>
            )}
            <label htmlFor="starter-nickname">Surnom (facultatif)</label>
            <input
              id="starter-nickname"
              value={starter.nickname}
              maxLength={SHEET_LIMITS.nickname}
              placeholder={chosen.name}
              onChange={(event) => onChange(withStarter(sheet, { nickname: event.target.value }))}
            />
            <fieldset className="inline-choices">
              <legend>Sexe</legend>
              {sexes.length === 0 ? <span>Asexué</span> : sexes.map((sex: PokemonSex) => (
                <label key={sex}>
                  <input type="radio" name="starter-sex" checked={starter.sex === sex} onChange={() => onChange(withStarter(sheet, { sex }))} />
                  {SEX_LABELS[sex]}
                </label>
              ))}
            </fieldset>
            <label htmlFor="starter-region">Région d'origine</label>
            <select id="starter-region" value={starter.region} onChange={(event) => onChange(withStarter(sheet, { region: event.target.value }))}>
              {REGIONS.map((region) => <option key={region} value={region}>{region}</option>)}
            </select>
          </div>
        </div>
      )}
    </div>
  );
}

export function CharacterWizard({ adapter, draft, tables, memberships, userId, onFinished, onAbandoned }: {
  adapter: GameAdapter;
  draft: Character;
  tables: Table[];
  memberships: TableMembership[];
  userId: string;
  onFinished: (character: Character) => void;
  onAbandoned: () => void;
}) {
  const [sheet, setSheet] = useState<CharacterSheet>(() => ({ ...draft.sheet, shell: draft.sheet.shell || DEFAULT_SHELL }));
  const [step, setStep] = useState<Step>("partie");
  const [missing, setMissing] = useState<Set<MissingField>>(new Set());
  const [status, setStatus] = useState<"saved" | "pending" | "error">("saved");
  const [error, setError] = useState("");
  // Apart: a save that succeeds clears it, never the message of a missing field.
  const [saveError, setSaveError] = useState("");
  const [busy, setBusy] = useState(false);
  // The character just made, when its first Pokémon came out shiny: the player may refuse it.
  const [shinyOffer, setShinyOffer] = useState<Character | null>(null);

  const latest = useRef(sheet);
  latest.current = sheet;
  const savedKey = useRef(JSON.stringify(draft.sheet));
  const timer = useRef<number | undefined>(undefined);
  const saving = useRef<Promise<void>>(Promise.resolve());

  /** What is saved: an address of artwork only once it is one, the rest as typed. */
  const toSave = (value: CharacterSheet): CharacterSheet => ({ ...value, illustration: isAddress(value.illustration) ? value.illustration.trim() : "" });

  /** Saves the sheet as it is now, after the saves already asked; resolves once done (or failed). */
  const save = useCallback((): Promise<void> => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    const value = toSave(latest.current);
    const key = JSON.stringify(value);
    saving.current = saving.current.then(async () => {
      if (key === savedKey.current) return;
      try {
        await adapter.saveCharacter(draft.id, value);
        savedKey.current = key;
        setStatus((current) => (current === "error" || JSON.stringify(toSave(latest.current)) === key ? "saved" : current));
        setSaveError("");
      } catch (caught) {
        setStatus("error");
        setSaveError(reason(caught, "Enregistrement impossible."));
      }
    });
    return saving.current;
  }, [adapter, draft.id]);

  useEffect(() => {
    if (JSON.stringify(toSave(sheet)) === savedKey.current) return;
    setStatus("pending");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { void save(); }, SAVE_DELAY);
  }, [sheet, save]);
  // Leaving the page (signing out, another tab of the account) keeps what was typed.
  useEffect(() => () => { void save(); }, [save]);

  const change = useCallback((next: CharacterSheet) => {
    setSheet(next);
    setMissing((current) => {
      if (current.size === 0) return current;
      const still = new Set(missingFields(next).filter((field) => current.has(field)));
      return still.size === current.size ? current : still;
    });
  }, []);
  const field = <K extends keyof CharacterSheet>(key: K) => (value: CharacterSheet[K]) => change({ ...latest.current, [key]: value });

  // The tables a character may join: not those left without a game master; for an NPC, those the user leads.
  const eligible = tables.filter((table) => table.ownerId !== null
    && (!draft.npc || memberships.some((item) => item.tableId === table.id && item.userId === userId && item.role === "mj")));
  const table = tables.find((item) => item.id === sheet.tableId);
  const level = startingLevel(table?.scenario);
  const starterEntries = usePokemonEntries(sheet.starter ? [sheet.starter.pokemonId] : []);
  const starterEntry: PokemonEntry | undefined = sheet.starter ? starterEntries.get(sheet.starter.pokemonId) : undefined;
  const starterName = sheet.starter ? starterOf(sheet.starter.pokemonId)?.name ?? starterEntry?.nameFr ?? sheet.starter.pokemonId : "";

  async function finish() {
    const absent = missingFields(sheet);
    if (absent.length > 0) {
      setMissing(new Set(absent));
      setStep(STEP_OF[absent[0]]);
      setError("");
      playNegative();
      return;
    }
    setBusy(true);
    setError("");
    try {
      const starter = sheet.starter!;
      // A nickname equal to the name of the species is none: it follows the evolution.
      const nickname = keptNickname(starter.nickname, starterName);
      if (nickname !== starter.nickname) {
        latest.current = withStarter(sheet, { nickname });
        setSheet(latest.current);
      }
      await save();
      if (savedKey.current !== JSON.stringify(toSave(latest.current))) return;
      const done = await adapter.completeCharacter(draft.id, movesByLevel((at) => startingMoves(starter.pokemonId, starter.sex, at)));
      log("action", `Personnage créé : ${done.sheet.name}`);
      if (done.pokemon[0]?.shiny) {
        setShinyOffer(done);
        return;
      }
      playPositive();
      onFinished(done);
    } catch (caught) {
      setError(reason(caught, "Création impossible."));
      playNegative();
    } finally {
      setBusy(false);
    }
  }

  async function abandon() {
    if (!window.confirm("Abandonner ce personnage ? Ce qui a été écrit sera perdu.")) return;
    window.clearTimeout(timer.current);
    setBusy(true);
    try {
      await saving.current;
      await adapter.deleteCharacter(draft.id);
      // Nothing left to save: the draft is gone.
      savedKey.current = JSON.stringify(toSave(latest.current));
      onAbandoned();
    } catch (caught) {
      setError(reason(caught, "Abandon impossible."));
    } finally {
      setBusy(false);
    }
  }

  async function answerShiny(keep: boolean) {
    if (!shinyOffer) return;
    setBusy(true);
    try {
      if (!keep) await adapter.refuseShiny(shinyOffer.pokemon[0].id);
      log("action", keep ? "Chromatique gardé" : "Chromatique refusé");
      playPositive();
      onFinished(keep ? shinyOffer : { ...shinyOffer, pokemon: shinyOffer.pokemon.map((pokemon, index) => index === 0 ? { ...pokemon, shiny: false } : pokemon) });
    } catch (caught) {
      setError(reason(caught, "Choix impossible."));
    } finally {
      setBusy(false);
    }
  }

  if (shinyOffer) {
    return (
      <section className="panel wizard shiny-offer" aria-labelledby="shiny-title">
        <h2 id="shiny-title">✨ {starterName} est chromatique !</h2>
        {starterEntry && <PokemonArtwork pokemon={starterEntry} variant="shiny" className="starter-details-art" />}
        <p>Le d1000 est tombé sur 777. Vous pouvez garder ses couleurs chromatiques, ou les refuser.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="wizard-nav">
          <button type="button" className="primary" disabled={busy} onClick={() => { void answerShiny(true); }}>Garder la chromaticité</button>
          <button type="button" className="secondary" disabled={busy} onClick={() => { void answerShiny(false); }}>Refuser</button>
        </div>
      </section>
    );
  }

  const index = STEPS.findIndex((item) => item.key === step);
  const missingAt = (key: Step) => [...missing].some((item) => STEP_OF[item] === key);

  return (
    <section className="panel wizard" aria-labelledby="wizard-title">
      <header className="wizard-header">
        <h2 id="wizard-title">{draft.npc ? "Nouveau PNJ" : "Nouveau personnage"}</h2>
        <span className={`wizard-status ${status}`} role="status">
          {status === "saved" ? "Brouillon enregistré" : status === "pending" ? "Enregistrement…" : "Brouillon non enregistré"}
        </span>
      </header>
      <nav className="wizard-steps" aria-label="Étapes de la création">
        {STEPS.map((item, position) => (
          <button
            type="button"
            key={item.key}
            className={`wizard-step${item.key === step ? " current" : ""}${missingAt(item.key) ? " missing" : ""}`}
            aria-current={item.key === step ? "step" : undefined}
            onClick={() => setStep(item.key)}
          >
            {position + 1}. {item.label}
          </button>
        ))}
      </nav>

      {step === "partie" && (
        <div className="wizard-section">
          <h2>Partie</h2>
          <fieldset className="table-choices">
            <legend>Table où {draft.npc ? "ce PNJ joue" : "votre personnage joue"}</legend>
            {eligible.map((item) => (
              <label key={item.id}>
                <input type="radio" name="wizard-table" checked={sheet.tableId === item.id} onChange={() => field("tableId")(item.id)} />
                {item.name} — {SCENARIOS.find((scenario) => scenario.value === (item.scenario ?? "campagne"))?.label}
              </label>
            ))}
            <label>
              <input type="radio" name="wizard-table" checked={!sheet.tableId || !table} onChange={() => field("tableId")(null)} />
              {draft.npc ? "Aucune table pour l'instant" : "En recherche de partie (aucune table pour l'instant)"} — niveau {startingLevel(null)}
            </label>
          </fieldset>
          <p className="hint">Le premier Pokémon commencera au niveau {level}, avec les 4 dernières capacités apprises à ce niveau.</p>
          <label className="checkbox">
            <input type="checkbox" checked={sheet.nuzlocke === true} onChange={(event) => field("nuzlocke")(event.target.checked)} />
            Mode Nuzlocke (ses règles s'appliqueront après la V1 ; le meneur peut le changer ensuite)
          </label>
        </div>
      )}

      {step === "pokemon" && <StarterPicker sheet={sheet} onChange={change} missing={missing.has("starter")} />}

      {step === "dresseur" && (
        <div className="wizard-section">
          <h2>Dresseur</h2>
          <label htmlFor="trainer-name">Nom du dresseur (obligatoire)</label>
          <input
            id="trainer-name"
            className={missing.has("name") ? "missing" : undefined}
            aria-invalid={missing.has("name") || undefined}
            aria-required="true"
            value={sheet.name}
            maxLength={SHEET_LIMITS.name}
            onChange={(event) => field("name")(event.target.value)}
          />
          {missing.has("name") && <p className="error" role="alert">Le nom du dresseur est obligatoire.</p>}
          <div className="wizard-row">
            <label>
              Âge
              <input value={sheet.age} maxLength={SHEET_LIMITS.age} placeholder="environ 12 ans" onChange={(event) => field("age")(event.target.value)} />
            </label>
            <label>
              Taille
              <input value={sheet.height} maxLength={SHEET_LIMITS.height} placeholder="1,40 m" onChange={(event) => field("height")(event.target.value)} />
            </label>
            <label>
              Genre
              <select value={sheet.gender} onChange={(event) => field("gender")(event.target.value as CharacterSheet["gender"])}>
                {GENDERS.map((gender) => <option key={gender.value} value={gender.value}>{gender.emoji} {gender.label}</option>)}
              </select>
            </label>
          </div>
          <label htmlFor="trainer-story">Histoire (facultatif)</label>
          <textarea id="trainer-story" rows={4} value={sheet.story} maxLength={SHEET_LIMITS.story} onChange={(event) => field("story")(event.target.value)} />
          <label htmlFor="trainer-encounter">Rencontre avec son premier Pokémon (facultatif)</label>
          <textarea id="trainer-encounter" rows={3} value={sheet.encounter} maxLength={SHEET_LIMITS.encounter} onChange={(event) => field("encounter")(event.target.value)} />
          <label htmlFor="trainer-origin">Où vit ce Pokémon</label>
          <select id="trainer-origin" value={sheet.origin} onChange={(event) => field("origin")(event.target.value)}>
            <option value="">(non précisé)</option>
            {ZONES.map((zone) => <option key={zone.id} value={zone.id}>{zone.emoji} {zone.name}</option>)}
            <option value={FOREIGN_ORIGIN}>Une région étrangère</option>
          </select>
        </div>
      )}

      {step === "apparence" && (
        <div className="wizard-section">
          <h2>Apparence</h2>
          <label htmlFor="trainer-illustration">Illustration du dresseur (adresse web, facultatif)</label>
          <input
            id="trainer-illustration"
            type="url"
            value={sheet.illustration}
            maxLength={SHEET_LIMITS.illustration}
            placeholder="https://…"
            onChange={(event) => field("illustration")(event.target.value)}
          />
          {sheet.illustration.trim() && !isAddress(sheet.illustration) && <p className="error">L'adresse doit commencer par https://.</p>}
          {isAddress(sheet.illustration) && <img className="trainer-illustration" src={sheet.illustration.trim()} alt="Illustration du dresseur" referrerPolicy="no-referrer" />}
          <label htmlFor="trainer-shell">Coque du Smartphone</label>
          <select id="trainer-shell" value={sheet.shell} onChange={(event) => field("shell")(event.target.value)}>
            {SHELLS.map((shell) => <option key={shell.value} value={shell.value}>{shell.label}</option>)}
          </select>
        </div>
      )}

      {step === "fin" && (
        <div className="wizard-section">
          <h2>Récapitulatif</h2>
          <dl className="character-facts">
            <dt>Dresseur</dt><dd className={missing.has("name") ? "missing" : undefined}>{sheet.name || "à écrire"}</dd>
            <dt>Premier Pokémon</dt>
            <dd className={missing.has("starter") ? "missing" : undefined}>
              {sheet.starter ? `${sheet.starter.nickname || starterName}${sheet.starter.nickname ? ` (${starterName})` : ""}, niveau ${level}` : "à choisir"}
            </dd>
            <dt>Table</dt><dd>{table?.name ?? "aucune pour l'instant"}</dd>
            <dt>Mode Nuzlocke</dt><dd>{sheet.nuzlocke ? "Oui" : "Non"}</dd>
          </dl>
          <p className="hint">Après la création, vous pourrez encore changer les textes et l'apparence ; le meneur peut tout changer.</p>
        </div>
      )}

      {saveError && <p className="error" role="alert">{saveError}</p>}
      {/* What is still missing, as it is filled. */}
      {missing.size > 0 && <p className="error" role="alert">Il manque {[...missing].map((item) => MISSING_LABELS[item]).join(" et ")}.</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="wizard-nav">
        <button type="button" className="secondary" disabled={index === 0} onClick={() => setStep(STEPS[index - 1].key)}>Précédent</button>
        {index < STEPS.length - 1
          ? <button type="button" className="secondary" onClick={() => setStep(STEPS[index + 1].key)}>Suivant</button>
          : <button type="button" className="primary" disabled={busy} onClick={() => { void finish(); }}>{draft.npc ? "Créer le PNJ" : "Créer le personnage"}</button>}
        <button type="button" className="link-button wizard-abandon" disabled={busy} onClick={() => { void abandon(); }}>Abandonner</button>
      </div>
    </section>
  );
}
