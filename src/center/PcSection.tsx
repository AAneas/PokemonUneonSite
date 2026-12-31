import { lazy, Suspense, useState, type ReactNode } from "react";
import type { TeamMember } from "../characters/TeamViews";
import { Dialog } from "../components/Dialog";
import type { GameAdapter } from "../data/gameAdapter";
import { pcAccess } from "../domain/rules/pc";
import type { Character } from "../types";
import { ClosedBalls } from "./ClosedBalls";
import { PcList } from "./PcList";

/**
 * The PC on the sheet of a character (questionnaire 120), which its player and its game masters see: a click opens the whole card
 * of a Pokémon. The exchange with the team opens from here with the Capstick, or for an NPC; else, at a Centre Pokémon.
 */

// Loaded once opened.
const PcWindow = lazy(() => import("./PcWindow"));

export function PcSection({ adapter, character, tableId, master, stored, sealed, busy, error, cardOf, onCardClosed, onStore, onRelease, onChanged }: {
  adapter: GameAdapter;
  character: Character;
  /** The table it is changed from, if any. */
  tableId: string | null;
  master: boolean;
  stored: readonly TeamMember[];
  sealed: readonly TeamMember[];
  busy: boolean;
  /** Why the last change of the card did not go through. */
  error: string;
  cardOf: (member: TeamMember) => ReactNode;
  onCardClosed: () => void;
  /** A closed Ball goes to the PC. */
  onStore: (member: TeamMember) => void;
  /** null: only its trainer releases a Pokémon. */
  onRelease: ((member: TeamMember) => void) | null;
  onChanged: (character: Character) => void;
}) {
  const [openedId, setOpenedId] = useState<string | null>(null);
  /** The exchange is open, a Pokémon of the PC chosen at first, or none. */
  const [exchange, setExchange] = useState<{ first: string | null } | null>(null);
  const access = pcAccess(character);
  const [orderError, setOrderError] = useState("");
  const reorder = async (order: string[]) => {
    setOrderError("");
    try {
      onChanged(await adapter.orderPc(tableId, character.id, order));
    } catch (caught) {
      setOrderError(caught instanceof Error ? caught.message : "Changement de l'ordre impossible.");
      throw caught;
    }
  };
  const opened = stored.find(({ pokemon }) => pokemon.id === openedId);
  if (stored.length === 0 && sealed.length === 0 && !access.store) return null;
  const closeCard = () => {
    setOpenedId(null);
    onCardClosed();
  };
  return (
    <section className="panel pc-section" aria-labelledby="sheet-pc">
      <header className="sheet-header">
        <h2 id="sheet-pc">💻 PC <small>({stored.length})</small></h2>
        {access.store && (
          <div className="sheet-actions">
            <button type="button" className="secondary" onClick={() => setExchange({ first: null })}>🔁 Intervertir avec l'équipe</button>
          </div>
        )}
      </header>
      {!access.store && <p className="hint">On intervertit l'équipe et le PC au Centre Pokémon, sur la page de la table.</p>}
      {orderError && <p className="error" role="alert">{orderError}</p>}
      <PcList members={stored} order={character.pcOrder} capstick={character.capstick === true} master={master} onChoose={setOpenedId} onReorder={reorder} />
      <ClosedBalls members={sealed} busy={busy} onStore={access.store ? onStore : null} onRelease={onRelease} />
      {opened && (
        <Dialog className="pc-card-dialog" titleId="pc-card-title" title={opened.name} onClose={closeCard}>
          {error && <p className="error" role="alert">{error}</p>}
          {cardOf(opened)}
          {access.take && (
            <div className="panel pc-card-actions">
              <button type="button" className="secondary" onClick={() => { closeCard(); setExchange({ first: opened.pokemon.id }); }}>👥 Prendre dans l'équipe…</button>
            </div>
          )}
        </Dialog>
      )}
      {exchange && (
        <Suspense fallback={<div className="account-overlay"><p className="panel empty" role="status">Ouverture du PC…</p></div>}>
          <PcWindow adapter={adapter} tableId={tableId} character={character} master={master} first={exchange.first} onChanged={onChanged} onClose={() => setExchange(null)} />
        </Suspense>
      )}
    </section>
  );
}
