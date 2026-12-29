/**
 * What the game master reads of the sharing of their fights (sharing.ts): whether the players follow them, and the fights of
 * the table that this page does not play, to go on with or to stop.
 */
import { useState } from "react";
import { HoldButton } from "../components/HoldButton";
import type { SharedBattle } from "../types";

export const NOT_SHARED_YET = "la base n'est pas encore à jour (migration 0018)";

/** How the players follow a fight written on the sheets. */
export function SharingNote({ shared, reason, trouble, moved }: {
  shared: boolean;
  /** Why they do not. */
  reason?: string;
  /** Why they do not see the last turn yet. */
  trouble: string;
  /** Another screen went on with the fight. */
  moved: boolean;
}) {
  return (
    <>
      {moved && <p className="combat-note" role="status">🔄 Ce combat a continué sur un autre écran : le voici tel qu'il y est.</p>}
      {shared && trouble && <p className="error" role="alert">Les joueurs ne voient pas encore ce tour : {trouble}</p>}
      {!shared && reason && <p className="combat-note" role="status">📱 Les joueurs ne suivent pas ce combat sur leur écran : {reason}.</p>}
    </>
  );
}

export function OtherBattles({ battles, busy, nameOf, onResume, onStop }: {
  battles: readonly SharedBattle[];
  busy: boolean;
  /** The name of a character of the table. */
  nameOf: (character: string) => string | undefined;
  onResume: (battle: SharedBattle) => void;
  onStop: (battle: SharedBattle) => void;
}) {
  const [hint, setHint] = useState(false);
  if (battles.length === 0) return null;
  return (
    <ul className="combat-elsewhere" aria-label="Combats déjà lancés">
      {battles.map((battle) => {
        const names = battle.characters.flatMap((id) => nameOf(id) ?? []);
        const who = names.length > 1 ? `${names.slice(0, -1).join(", ")} et ${names[names.length - 1]}` : names[0] ?? "un personnage";
        return (
          <li key={battle.id}>
            <span>
              ⚔️ <strong>{who} contre {battle.title || "la rencontre en cours"}</strong> : {battle.ended ? "fini, ses récompenses restent à donner." : "en cours ; le reprendre le continue ici, là où il en est."}
            </span>
            <button className="primary" type="button" disabled={busy} onClick={() => onResume(battle)}>Reprendre</button>
            <HoldButton title="Clic maintenu : arrêter ce combat pour tout le monde" onClick={() => setHint(true)} onHold={() => { setHint(false); onStop(battle); }}>Arrêter</HoldButton>
          </li>
        );
      })}
      {hint && <li className="combat-note">Maintenez le clic pour arrêter ce combat pour tout le monde.</li>}
    </ul>
  );
}
