import { useEffect } from "react";
import { genderOf } from "../domain/character";
import type { Character, Table } from "../types";

/**
 * What « Mes tables » shows of the characters without loading their pages (DOCUMENT_CODAGE.md, §14): the invitation
 * to make a first character, and the choice of a character for a table. Light: no Pokédex here.
 */

/** The page of the characters to show: the list, the creation, a sheet, or the characters of a table. */
export type CharacterView =
  | { kind: "list" }
  /** `tableId`: the table whose page it was begun from, where its end leads back. */
  | { kind: "wizard"; tableId?: string }
  /** `tableId`: the table it is read from, which a game master of it may change it for. */
  | { kind: "sheet"; characterId: string; tableId: string | null }
  | { kind: "table"; tableId: string };

/** The name a character goes by, even before it has one. */
export function characterName(character: Pick<Character, "sheet">): string {
  return character.sheet.name || "Personnage sans nom";
}

export function CharacterLabel({ character }: { character: Character }) {
  return <>{genderOf(character.sheet.gender).emoji} {characterName(character)}{character.npc ? " (PNJ)" : ""}</>;
}

/**
 * At the first sign-in, and as long as the user has no character: the creation is offered (decision of 25/12/2026).
 * Not offered to a user who only masters tables (decision of 26/12/2026); a creation begun blocks nothing.
 */
export function CharacterIntro({ busy, onCreate }: { busy: boolean; onCreate: () => void }) {
  return (
    <section className="account-notice panel character-intro" aria-labelledby="character-intro-title">
      <div>
        <h2 id="character-intro-title">Votre premier personnage</h2>
        <p>Créez votre dresseur et choisissez son premier Pokémon.</p>
      </div>
      <div className="character-intro-actions">
        <button type="button" className="primary" disabled={busy} onClick={onCreate}>Créer mon personnage</button>
      </div>
    </section>
  );
}

/**
 * On joining a table, or from its card: one of the user's characters to play there, or a new one (decision of
 * 25/12/2026). NPCs play in the tables their game master leads.
 */
export function TableCharacterChooser({ table, characters, mastered, busy, onPick, onCreate, onClose }: {
  table: Table;
  characters: Character[];
  /** True when the user leads the table: their NPCs may play there too. */
  mastered: boolean;
  busy: boolean;
  onPick: (character: Character) => void;
  onCreate: () => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose]);
  const free = characters.filter((character) => !character.draft && !character.tableIds.includes(table.id) && (mastered || !character.npc));
  return (
    <div className="account-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="account-dialog character-chooser" role="dialog" aria-modal="true" aria-labelledby="character-chooser-title">
        <header className="account-dialog-header">
          <h2 id="character-chooser-title">Personnage pour « {table.name} »</h2>
          <button type="button" className="secondary" aria-label="Fermer" title="Fermer" onClick={onClose}>✕</button>
        </header>
        {free.length > 0 && (
          <>
            <p>Faire jouer un de vos personnages à cette table :</p>
            <ul className="character-choices">
              {free.map((character) => (
                <li key={character.id}>
                  <button type="button" className="secondary" disabled={busy} onClick={() => onPick(character)}>
                    <CharacterLabel character={character} />
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        <div className="character-chooser-actions">
          <button type="button" className="primary" disabled={busy} onClick={onCreate}>Créer un nouveau personnage</button>
          <button type="button" className="secondary" disabled={busy} onClick={onClose}>Plus tard</button>
        </div>
      </div>
    </div>
  );
}
