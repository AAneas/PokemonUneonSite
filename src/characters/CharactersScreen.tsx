import { useCallback, useEffect, useState } from "react";
import { PokemonArtwork } from "../components/PokemonArtwork";
import { SiteControls } from "../components/SiteControls";
import type { GameAdapter } from "../data/gameAdapter";
import { genderOf, pokemonName } from "../domain/character";
import { log } from "../logger";
import type { AppUser, Character, Table, TableCharacter, TableMembership } from "../types";
import { CharacterLabel, characterName, type CharacterView } from "./CharacterPrompts";
import { CharacterSheetView } from "./CharacterSheet";
import { CharacterWizard } from "./CharacterWizard";
import { starterOf, usePokemonEntries } from "./pokemonInfo";

/**
 * The pages of the characters (DOCUMENT_CODAGE.md, §14): « Mes personnages », the creation, a sheet, and the
 * characters of a table. Loaded only when one of them is opened: they read the Pokédex.
 */

function reason(caught: unknown, fallback: string): string {
  return caught instanceof Error ? caught.message : fallback;
}

interface Props {
  adapter: GameAdapter;
  user: AppUser;
  tables: Table[];
  memberships: TableMembership[];
  /** The characters of the account, as last read. */
  characters: Character[];
  view: CharacterView;
  onView: (view: CharacterView) => void;
  /** The characters changed: they are to be read again. */
  onChanged: () => Promise<void> | void;
  /** Back to « Mes tables ». */
  onBack?: () => void;
  onSignOut: () => void;
}

function FirstPokemon({ character }: { character: Character }) {
  const first = character.pokemon[0];
  const entries = usePokemonEntries(first ? [first.formId] : []);
  if (!first) return <span className="empty">Aucun Pokémon</span>;
  const entry = entries.get(first.formId);
  const species = entry?.nameFr ?? starterOf(first.formId)?.name ?? first.formId;
  return (
    <span className="first-pokemon">
      {entry && <PokemonArtwork pokemon={entry} variant={first.shiny ? "shiny" : "normal"} className="first-pokemon-art" thumbnail={40} />}
      {pokemonName(first.nickname, species)} · Niv. {first.level}{first.shiny ? " ✨" : ""}
    </span>
  );
}

function CharacterList({ adapter, user, tables, memberships, characters, onView, onChanged }: Props) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const isMaster = memberships.some((item) => item.userId === user.id && item.role === "mj");
  const draft = characters.find((character) => character.draft);
  const leads = (tableId: string) => memberships.some((item) => item.tableId === tableId && item.userId === user.id && item.role === "mj");

  async function act(action: () => Promise<unknown>, failure: string) {
    setError("");
    setBusy(true);
    try {
      await action();
      await onChanged();
    } catch (caught) {
      setError(reason(caught, failure));
    } finally {
      setBusy(false);
    }
  }

  function create(npc: boolean) {
    void act(async () => {
      await adapter.createCharacter({ npc, tableId: null });
      onView({ kind: "wizard" });
    }, "Création impossible.");
  }

  function toggleTable(character: Character, table: Table, inTable: boolean) {
    if (!inTable && !window.confirm(`Retirer ${characterName(character)} de « ${table.name} » ? Il reste dans ses autres tables.`)) return;
    void act(() => adapter.setCharacterTable(character.id, table.id, inTable), "Changement de table impossible.");
  }

  return (
    <section className="panel" aria-labelledby="characters-title">
      <header className="sheet-header">
        <h2 id="characters-title">Mes personnages</h2>
        <div className="sheet-actions">
          {draft
            ? <button type="button" className="primary" onClick={() => onView({ kind: "wizard" })}>Reprendre la création</button>
            : <button type="button" className="primary" disabled={busy} onClick={() => create(false)}>Créer un personnage</button>}
          {isMaster && !draft && <button type="button" className="secondary" disabled={busy} onClick={() => create(true)}>Créer un PNJ</button>}
        </div>
      </header>
      {characters.length === 0 && <p className="empty">Aucun personnage pour le moment.</p>}
      <ul className="character-cards">
        {characters.map((character) => {
          // The tables it may play in: those of the user that have a game master; for an NPC, those the user leads.
          const eligible = character.draft ? [] : tables.filter((table) => (table.ownerId !== null || character.tableIds.includes(table.id)) && (!character.npc || leads(table.id)));
          return (
            <li key={character.id} className="character-card">
              <div className="character-card-head">
                <strong><CharacterLabel character={character} /></strong>
                <FirstPokemon character={character} />
                {character.draft
                  ? <button type="button" className="secondary" onClick={() => onView({ kind: "wizard" })}>Reprendre la création</button>
                  : <button type="button" className="secondary" onClick={() => onView({ kind: "sheet", characterId: character.id, tableId: null })}>Voir la fiche</button>}
              </div>
              {eligible.length > 0 && (
                <ul className="character-tables" aria-label={`Tables de ${characterName(character)}`}>
                  {eligible.map((table) => {
                    const inTable = character.tableIds.includes(table.id);
                    const active = character.activeIn.includes(table.id);
                    return (
                      <li key={table.id}>
                        <label className="checkbox">
                          <input type="checkbox" checked={inTable} disabled={busy} onChange={(event) => toggleTable(character, table, event.target.checked)} />
                          Joue à « {table.name} »
                        </label>
                        {inTable && !character.npc && (active
                          ? <span className="active-mark">personnage actif</span>
                          : (
                            <button type="button" className="link-button" disabled={busy} onClick={() => { void act(() => adapter.setActiveCharacter(table.id, character.id), "Choix impossible."); }}>
                              En faire le personnage actif
                            </button>
                          ))}
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}

function TableCharacters({ adapter, tables, tableId, onView }: Pick<Props, "adapter" | "tables" | "onView"> & { tableId: string }) {
  const [list, setList] = useState<TableCharacter[] | null>(null);
  const [error, setError] = useState("");
  const table = tables.find((item) => item.id === tableId);
  useEffect(() => {
    let current = true;
    adapter.listTableCharacters(tableId).then(
      (found) => { if (current) setList(found); },
      (caught: unknown) => { if (current) setError(reason(caught, "Lecture des personnages impossible.")); },
    );
    return () => { current = false; };
  }, [adapter, tableId]);
  return (
    <section className="panel" aria-labelledby="table-characters-title">
      <h2 id="table-characters-title">Personnages de « {table?.name ?? "la table"} »</h2>
      {error && <p className="error" role="alert">{error}</p>}
      {list === null && !error && <p>Chargement…</p>}
      {list?.length === 0 && <p className="empty">Aucun personnage ne joue encore à cette table.</p>}
      <ul className="character-cards">
        {list?.map((character) => {
          const name = character.full ? characterName(character) : character.name || "Personnage sans nom";
          const gender = genderOf(character.full ? character.sheet.gender : character.gender);
          return (
            <li key={character.id} className="character-card">
              <div className="character-card-head">
                <strong>{gender.emoji} {name}{character.npc ? " (PNJ)" : ""}</strong>
                <span>{character.npc ? "PNJ de" : "Joué par"} {character.ownerName}{character.active ? " · personnage actif" : ""}</span>
                {character.full && <FirstPokemon character={character} />}
                {character.full && (
                  <button type="button" className="secondary" onClick={() => onView({ kind: "sheet", characterId: character.id, tableId })}>Voir la fiche</button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** A sheet: one of the user's characters, or one of a table read again from it (for its game masters). */
function SheetPage({ adapter, user, tables, memberships, characters, characterId, tableId, onView, onChanged }: Props & { characterId: string; tableId: string | null }) {
  const own = characters.find((character) => character.id === characterId);
  const [read, setRead] = useState<Character | null>(null);
  const [error, setError] = useState("");
  const leadsTable = tableId !== null && memberships.some((item) => item.tableId === tableId && item.userId === user.id && item.role === "mj");
  // A game master of one of its tables changes everything; the table given wins, else the first such table.
  const masterTable = leadsTable && (own ? own.tableIds.includes(tableId) : true) ? tableId
    : own?.tableIds.find((id) => memberships.some((item) => item.tableId === id && item.userId === user.id && item.role === "mj")) ?? null;

  const load = useCallback(async () => {
    if (own || tableId === null) return;
    const found = (await adapter.listTableCharacters(tableId)).find((character) => character.id === characterId);
    if (found?.full) {
      const { full: _full, active: _active, ...character } = found;
      setRead(character);
    } else setError("Cette fiche n'est pas visible.");
  }, [adapter, own, tableId, characterId]);
  useEffect(() => {
    load().catch((caught: unknown) => setError(reason(caught, "Lecture de la fiche impossible.")));
  }, [load]);

  const character = own ?? read;
  if (!character) return error ? <p className="error" role="alert">{error}</p> : <p>Chargement de la fiche…</p>;
  return (
    <CharacterSheetView
      adapter={adapter}
      character={character}
      own={character.userId === user.id}
      masterTable={masterTable}
      tables={tables}
      onChanged={(changed) => {
        if (!own) setRead(changed);
        void onChanged();
      }}
      onDeleted={() => {
        void onChanged();
        onView({ kind: "list" });
      }}
    />
  );
}

export default function CharactersScreen(props: Props) {
  const { adapter, user, tables, memberships, characters, view, onView, onChanged, onBack, onSignOut } = props;
  const draft = characters.find((character) => character.draft);
  // The creation just ended: the characters are read again before the next page shows.
  const [closing, setClosing] = useState(false);
  const leaveWizard = (next: CharacterView) => {
    setClosing(true);
    onView(next);
    void Promise.resolve(onChanged()).finally(() => setClosing(false));
  };
  const title = view.kind === "wizard" ? "Création" : view.kind === "table" ? "Personnages de la table" : view.kind === "sheet" ? "Fiche de personnage" : "Mes personnages";
  return (
    <main className="characters-page">
      <header className="pokedex-header">
        <h1>{title}</h1>
        <div className="pokedex-header-actions">
          {onBack && view.kind !== "list" && (
            <button type="button" className="secondary" aria-label="Mes personnages" title="Mes personnages" onClick={() => onView({ kind: "list" })}>📇</button>
          )}
          <SiteControls className="secondary" suggestions />
          {onBack
            ? <button className="secondary" type="button" aria-label="Retour aux tables" title="Retour aux tables" onClick={onBack}>↩️</button>
            : <button className="secondary" type="button" aria-label="Déconnexion" title="Déconnexion" onClick={onSignOut}>⏻</button>}
        </div>
      </header>
      {view.kind === "wizard" && draft && !closing && (
        <CharacterWizard
          key={draft.id}
          adapter={adapter}
          draft={draft}
          tables={tables}
          memberships={memberships}
          userId={user.id}
          onFinished={(done) => {
            log("info", `Fiche terminée : ${done.sheet.name}`);
            leaveWizard({ kind: "sheet", characterId: done.id, tableId: null });
          }}
          onAbandoned={() => leaveWizard({ kind: "list" })}
        />
      )}
      {view.kind === "wizard" && (!draft || closing) && <p className="loading-line">Chargement…</p>}
      {view.kind === "list" && <CharacterList {...props} />}
      {view.kind === "table" && <TableCharacters adapter={adapter} tables={tables} tableId={view.tableId} onView={onView} />}
      {view.kind === "sheet" && <SheetPage {...props} characterId={view.characterId} tableId={view.tableId} />}
    </main>
  );
}
