import { useEffect, useState } from "react";
import type { GameAdapter } from "../data/gameAdapter";
import { isMissingFunction } from "../data/rpc";
import TRAINER_TITLES from "../data/trainerTitles.json";
import { titleDisabled, titleForm, titleTooltip, titleWarning } from "./titles";

const reason = (caught: unknown, fallback: string) => (caught instanceof Error ? caught.message : fallback);
const normalized = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/**
 * The title of a trainer, given by a game master (questionnaire 62, 26/12/2026): one title from a list that the
 * field at the top searches; "Ajouter" puts a missing title in the list, for every game master. Like the phobias,
 * but a single choice and without the word "Autre".
 */
export function TitlePicker({ adapter, value, onChange }: { adapter: GameAdapter; value: string; onChange: (title: string) => void }) {
  const [titles, setTitles] = useState<string[]>(TRAINER_TITLES);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    adapter.listTrainerTitles()
      .then((found) => { if (alive) setTitles(found); })
      // Without the migration 0008, the titles of the rules only.
      .catch((caught: unknown) => { if (alive && !isMissingFunction(caught)) setError(reason(caught, "Liste des titres illisible.")); });
    return () => { alive = false; };
  }, [adapter]);

  const query = normalized(search.trim());
  // A title given before the list (or since taken out of it) stays shown.
  const all = value && !titles.includes(value) ? [value, ...titles] : titles;
  const shown = all.filter((title) => normalized(title).includes(query));
  const exists = all.some((title) => normalized(title) === query);

  async function add() {
    const name = search.trim();
    if (!name || exists) return;
    setError("");
    setBusy(true);
    try {
      const kept = await adapter.addTrainerTitle(name);
      setTitles((current) => (current.includes(kept) ? current : [...current, kept]));
      onChange(kept);
      setSearch("");
    } catch (caught) {
      setError(isMissingFunction(caught) ? "Ajout impossible : la base n'est pas encore à jour (migration 0008)." : reason(caught, "Ajout du titre impossible."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <fieldset className="title-picker">
      {/* The sheet already says « Titre » at its left (PJ3 of 27/12/2026). */}
      <legend className="visually-hidden">Titre</legend>
      <div className="phobia-search">
        <input
          type="search"
          aria-label="Rechercher ou ajouter un titre"
          placeholder="Rechercher…"
          value={search}
          maxLength={60}
          onChange={(event) => setSearch(event.target.value)}
          onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void add(); } }}
        />
        <button className="secondary" type="button" disabled={busy || !search.trim() || exists} onClick={() => { void add(); }}>Ajouter</button>
      </div>
      <div className="title-list" role="radiogroup" aria-label="Titres">
        {!query && (
          <label className="checkbox"><input type="radio" name="trainer-title" checked={!value} onChange={() => onChange("")} /> Aucun titre</label>
        )}
        {/* Its forms (masculine / feminine), its effect in the tooltip; a title « ??? » cannot be given yet. */}
        {shown.map((title) => {
          const form = titleForm(title);
          const disabled = titleDisabled(title) && value !== title;
          return (
            <label key={title} className={`checkbox${disabled ? " disabled" : ""}`} title={disabled ? "Pas encore disponible (???)" : titleTooltip(title)}>
              <input type="radio" name="trainer-title" aria-label={title} checked={value === title} disabled={disabled} onChange={() => onChange(title)} />
              <span className="title-name">{title}{form && form.feminine !== form.name ? <small> / {form.feminine}</small> : null}</span>
            </label>
          );
        })}
        {shown.length === 0 && <p className="empty">Aucun titre trouvé : « Ajouter » le met dans la liste.</p>}
      </div>
      {value && titleWarning(value) && <p className="title-warning" role="note">⚠️ {titleWarning(value)}</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </fieldset>
  );
}
