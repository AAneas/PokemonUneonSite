/**
 * The characters whose players choose on their own screen (migration 0018), on the screen of the game master who plays the
 * fight: what each one chose, who is still awaited, a Ball ready, a flight that is asked for.
 */
import type { PlayerChoice } from "../domain/combat/sharedBattle";
import type { TrainerTools } from "./battleOrders";

/** A character of the fight. */
export interface PlayerSeat {
  character: string;
  name: string;
  tools: TrainerTools;
  /** Its player chooses on their own screen; the game master plays the others. */
  awaited: boolean;
  /** What was chosen for it, for this step of the fight. */
  choice?: PlayerChoice;
  /** A Ball is ready: it stands for its turn. */
  ball?: boolean;
}

export interface BattlePlayers {
  seats: readonly PlayerSeat[];
  /** What was chosen for these characters is played, or refused: it is not to be played again. */
  onTaken: (characters: readonly string[], refused?: boolean) => void;
}

/** What is said of a character. */
export interface SeatLine {
  character: string;
  name: string;
  /** « ready »: what it does is known; « waits »: not yet; « asks »: the game master has to answer. */
  state: "ready" | "waits" | "asks";
  text: string;
  actions: ReadonlyArray<{ label: string; title?: string; run: () => void }>;
}

export function PlayerSeats({ lines }: { lines: readonly SeatLine[] }) {
  if (lines.length === 0) return null;
  return (
    <ul className="combat-seats" aria-label="Choix des joueurs" aria-live="polite">
      {lines.map(({ character, name, state, text, actions }) => (
        <li key={character} className={`combat-seat is-${state}`}>
          <span className="combat-seat-text"><strong>{name}</strong> {text}</span>
          {actions.map(({ label, title, run }) => (
            <button key={label} type="button" className="secondary" title={title} aria-label={`${label} (${name})`} onClick={run}>{label}</button>
          ))}
        </li>
      ))}
    </ul>
  );
}
