import { FormEvent, useEffect, useMemo, useState } from "react";
import { ComboBox } from "./components/ComboBox";
import { getTypeLabel } from "./components/TypeIcon";
import { conditionBesidesLevel, stagesFinder } from "./data/evolution";
import { pokedexEntry, usePokedex } from "./data/pokemonData";
import {
  cleanSpeciesChanges, setAppliedSpeciesChanges, speciesChangeText, speciesDiff, SPECIES_LIMITS, SPECIES_STAT_LABELS,
} from "./speciesChanges";
import { getSpeciesEditor, proposeSpeciesChange } from "./suggestionsDialog";
import type { SpeciesChanges, SpeciesEvolution } from "./types";
import type { PokemonEntry } from "./types/pokemon";

/**
 * For a game master, under the sheet of a Pokémon of the Pokédex: the mode of edition of its species (its types, its
 * talent, its description, its base statistics, what it evolves into). Saved for the tables the game master leads, it
 * holds there at once; proposed for the whole site, it waits in the « Boîte à propositions » until a game master
 * applies it with « Appliquer » (DOCUMENT_CODAGE.md, « Pokédex : mode édition » and « Proposition de modification
 * d'espèce »; migration 0011). Only what differs from the version of the site is kept.
 */
export function SpeciesChangeProposal({ pokemon }: { pokemon: PokemonEntry }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="species-change" aria-label="Modification de l'espèce">
      <button type="button" className="secondary species-change-toggle" aria-expanded={open} onClick={() => setOpen((shown) => !shown)}>
        ✏️ Modifier l'espèce
      </button>
      {open && <SpeciesChangeForm pokemon={pokemon} />}
    </section>
  );
}

/** An evolution as the form holds it: the Pokémon as typed (« Herbizarre (U2) »), the level and the condition as typed. */
interface EvolutionDraft {
  pokemon: string;
  level: string;
  condition: string;
}

const FIELDS = ["types", "ability", "description", "baseStats"] as const;

function SpeciesChangeForm({ pokemon }: { pokemon: PokemonEntry }) {
  const { pokedex } = usePokedex();
  const editor = getSpeciesEditor();
  const stagesOf = useMemo(() => stagesFinder(pokedex), [pokedex]);
  const byId = useMemo(() => new Map(pokedex.map((entry) => [entry.id, entry])), [pokedex]);
  const nameOf = (id: string) => byId.get(id)?.nameFr ?? id;
  const labelOf = (id: string) => `${nameOf(id)} (${id})`;
  const evolutionsOf = (entry: PokemonEntry): SpeciesEvolution[] =>
    // The level has its own field: the condition keeps the rest (« Nv16, Écaille Draco » → 16 and « Écaille Draco »).
    stagesOf(entry).map((stage) => ({ to: stage.entry.id, level: stage.level, condition: conditionBesidesLevel(stage.condition) }));
  // Every type a Pokémon of the Pokédex has, and those of this one.
  const types = useMemo(
    () => [...new Set([...pokedex.flatMap((entry) => entry.types), ...pokemon.types])].sort((a, b) => a.localeCompare(b, "fr")),
    [pokedex, pokemon.types],
  );
  // What it may evolve into: the Pokémon of its tab.
  const targets = useMemo(() => pokedex.filter((entry) => entry.category === pokemon.category), [pokedex, pokemon.category]);
  const targetOptions = useMemo(() => targets.map((entry) => ({ value: labelOf(entry.id), emoji: entry.emoji ?? undefined })), [targets]);
  const [first, setFirst] = useState(pokemon.types[0] ?? "");
  const [second, setSecond] = useState(pokemon.types[1] ?? "");
  const [ability, setAbility] = useState(pokemon.ability ?? "");
  const [description, setDescription] = useState(pokemon.description ?? "");
  const [stats, setStats] = useState<string[]>(() => SPECIES_STAT_LABELS.map((_, index) => String(pokemon.baseStats?.[index] ?? "")));
  const [evolutions, setEvolutions] = useState<EvolutionDraft[]>(() => evolutionsOf(pokemon).map((evolution) => ({
    pokemon: labelOf(evolution.to), level: evolution.level === null ? "" : String(evolution.level), condition: evolution.condition ?? "",
  })));
  /** The changes the game master made for their tables, once read. */
  const [mine, setMine] = useState<Record<string, SpeciesChanges>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [sending, setSending] = useState(false);
  const id = (field: string) => `species-change-${field}`;
  const own = mine[pokemon.id];

  useEffect(() => {
    let current = true;
    editor?.loadMine().then((read) => { if (current) setMine(read); }, () => undefined);
    return () => { current = false; };
  }, [editor]);

  /**
   * The species as the site has it without the changes of this game master: the sheet, with the fields they changed
   * for their tables as the Pokédex gives them.
   */
  function siteVersion(): PokemonEntry {
    if (!own) return pokemon;
    const raw = pokedexEntry(pokemon.id) ?? pokemon;
    const base: PokemonEntry = { ...pokemon };
    for (const field of FIELDS) if (field in own) Object.assign(base, { [field]: raw[field] });
    if (own.evolutions) base.evolutions = raw.evolutions;
    return base;
  }

  /** What was typed, cleaned as the database would: null after a message. */
  function typedChanges(base: PokemonEntry): SpeciesChanges | null {
    const typed = stats.map((value) => value.trim());
    // The six statistics go together: none typed leaves them as they are.
    if (typed.some(Boolean) && typed.some((value) => !value)) {
      setError("Les six statistiques de base se donnent ensemble.");
      return null;
    }
    const typedEvolutions: SpeciesEvolution[] = [];
    for (const evolution of evolutions) {
      const text = evolution.pokemon.trim();
      if (!text && !evolution.level.trim() && !evolution.condition.trim()) continue;
      const found = /\(([^()]+)\)\s*$/.exec(text)?.[1];
      const target = (found && byId.get(found)) || targets.find((entry) => entry.nameFr.toLocaleLowerCase("fr") === text.toLocaleLowerCase("fr"));
      if (!target) {
        setError(`Pokémon inconnu pour une évolution : « ${text || "vide"} ».`);
        return null;
      }
      const level = evolution.level.trim();
      typedEvolutions.push({ to: target.id, level: level ? Number(level) : null, condition: evolution.condition.trim() || null });
    }
    const changes = speciesDiff(base, {
      types: [first, second].filter(Boolean), ability, description, baseStats: typed.every(Boolean) ? typed.map(Number) : null,
      evolutions: typedEvolutions,
    }, evolutionsOf(base));
    return Object.keys(changes).length ? cleanSpeciesChanges(changes) : {};
  }

  async function run(action: () => Promise<void>) {
    setError("");
    setNotice("");
    setSending(true);
    try {
      await action();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Envoi impossible.");
    } finally {
      setSending(false);
    }
  }

  /** For the tables the game master leads: at once, for them and the accounts of their tables. */
  async function saveForMyTables() {
    const base = siteVersion();
    const changes = typedChanges(base);
    if (changes === null) return;
    if (!Object.keys(changes).length && !own) {
      setError("Rien n'est changé par rapport à la fiche.");
      return;
    }
    if (!editor) {
      setError("Connectez-vous pour modifier l'espèce.");
      return;
    }
    setAppliedSpeciesChanges(await editor.save(pokemon.id, Object.keys(changes).length ? changes : null));
    setMine(await editor.loadMine());
    setNotice(Object.keys(changes).length
      ? "Modification enregistrée pour vos tables : leurs comptes la voient désormais."
      : "Espèce revenue à la version du site pour vos tables.");
  }

  async function backToSite() {
    if (!editor) return;
    setAppliedSpeciesChanges(await editor.save(pokemon.id, null));
    setMine(await editor.loadMine());
    setNotice("Espèce revenue à la version du site pour vos tables.");
  }

  /** For the whole site: what differs from its version, the changes made for the tables included. */
  async function proposeForSite() {
    const base = siteVersion();
    const changes = typedChanges(base);
    if (changes === null) return;
    if (!Object.keys(changes).length) {
      setError("Rien n'est changé par rapport à la fiche.");
      return;
    }
    if (!(await proposeSpeciesChange(pokemon.id, changes, speciesChangeText(base, changes, nameOf, evolutionsOf(base))))) {
      setError("Connectez-vous pour proposer une modification.");
      return;
    }
    setNotice("Proposition envoyée : elle attend dans la boîte à propositions qu'un meneur l'applique à tout le site.");
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    void run(submitter?.dataset.action === "tables" ? saveForMyTables : proposeForSite);
  }

  const changeEvolution = (index: number, field: keyof EvolutionDraft, value: string) =>
    setEvolutions((current) => current.map((evolution, place) => (place === index ? { ...evolution, [field]: value } : evolution)));

  return (
    <form className="species-change-form" onSubmit={submit}>
      <p className="hint">
        Enregistrée pour vos tables, la modification vaut tout de suite pour elles ; proposée pour tout le site, elle attend qu'un meneur l'applique depuis la boîte à propositions. Seul ce qui diffère de la version du site est gardé.
      </p>
      {own && (
        <p className="species-change-own">
          Cette espèce est modifiée pour vos tables.{" "}
          <button type="button" className="link-button" disabled={sending} onClick={() => { void run(backToSite); }}>Revenir à la version du site</button>
        </p>
      )}
      <div className="species-change-row">
        <label htmlFor={id("type-1")}>Type 1</label>
        <select id={id("type-1")} value={first} onChange={(event) => setFirst(event.target.value)}>
          {types.map((type) => <option key={type} value={type}>{getTypeLabel(type, true)}</option>)}
        </select>
        <label htmlFor={id("type-2")}>Type 2</label>
        <select id={id("type-2")} value={second} onChange={(event) => setSecond(event.target.value)}>
          <option value="">Aucun</option>
          {types.map((type) => <option key={type} value={type}>{getTypeLabel(type, true)}</option>)}
        </select>
      </div>
      <label htmlFor={id("ability")}>Talent</label>
      <input id={id("ability")} value={ability} maxLength={SPECIES_LIMITS.ability} onChange={(event) => setAbility(event.target.value)} />
      <label htmlFor={id("description")}>Information</label>
      <textarea id={id("description")} value={description} maxLength={SPECIES_LIMITS.description} rows={3} onChange={(event) => setDescription(event.target.value)} />
      <fieldset className="species-change-stats">
        <legend>Statistiques de base</legend>
        {SPECIES_STAT_LABELS.map((label, index) => (
          <label key={label}>
            <span>{label}</span>
            <input
              type="number"
              inputMode="numeric"
              min={SPECIES_LIMITS.minStat}
              max={SPECIES_LIMITS.maxStat}
              step={1}
              value={stats[index]}
              onChange={(event) => setStats((current) => current.map((value, place) => (place === index ? event.target.value : value)))}
            />
          </label>
        ))}
      </fieldset>
      <fieldset className="species-change-evolutions">
        <legend>Évolutions</legend>
        {evolutions.length === 0 && <p className="hint">N'évolue pas.</p>}
        {evolutions.map((evolution, index) => (
          <div className="species-change-evolution" key={index}>
            <label>
              <span>Évolue en</span>
              <ComboBox ariaLabel="Évolue en" value={evolution.pokemon} options={targetOptions} onChange={(value) => changeEvolution(index, "pokemon", value)} />
            </label>
            <label>
              <span>Niveau</span>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={SPECIES_LIMITS.maxLevel}
                step={1}
                value={evolution.level}
                onChange={(event) => changeEvolution(index, "level", event.target.value)}
              />
            </label>
            <label>
              <span>Condition</span>
              <input value={evolution.condition} maxLength={SPECIES_LIMITS.condition} onChange={(event) => changeEvolution(index, "condition", event.target.value)} />
            </label>
            <button
              type="button"
              className="icon-button"
              aria-label={`Retirer l'évolution ${index + 1}`}
              title="Retirer cette évolution"
              onClick={() => setEvolutions((current) => current.filter((_, place) => place !== index))}
            >
              ✕
            </button>
          </div>
        ))}
        {evolutions.length < SPECIES_LIMITS.evolutions && (
          <button type="button" className="secondary" onClick={() => setEvolutions((current) => [...current, { pokemon: "", level: "", condition: "" }])}>
            Ajouter une évolution
          </button>
        )}
      </fieldset>
      <div className="species-change-actions">
        <button className="primary" type="submit" data-action="tables" disabled={sending}>{sending ? "Envoi…" : "Enregistrer pour mes tables"}</button>
        <button className="secondary" type="submit" data-action="site" disabled={sending}>Proposer pour tout le site</button>
      </div>
      {notice && <p className="success" role="status">{notice}</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}
