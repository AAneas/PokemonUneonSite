import type { TeamMember } from "../characters/TeamViews";

/**
 * The Pokémon caught while the team was full, without the Capstick: each waits in its closed Ball. It goes to the PC as it is, with
 * the Capstick or from a Centre Pokémon (31/12/2026); from there it comes in the team as any other.
 */
export function ClosedBalls({ members, busy, onStore, onRelease = null }: {
  members: readonly TeamMember[];
  busy: boolean;
  /** null: it cannot go to the PC from here. */
  onStore: ((member: TeamMember) => void) | null;
  /** null: only its trainer releases it. */
  onRelease?: ((member: TeamMember) => void) | null;
}) {
  if (members.length === 0) return null;
  return (
    <div className="stored-pokemon">
      <h3>🔒 Balls fermées <small>({members.length})</small></h3>
      <p className="hint">
        Capturés alors que l'équipe était complète.{" "}
        {onStore ? "Une fois au PC, ils peuvent rejoindre l'équipe." : "Le Capstick les envoie au PC ; sans lui, c'est au Centre Pokémon."}
      </p>
      <ul className="stored-list">
        {members.map((member) => (
          <li key={member.pokemon.id}>
            <span>{member.entry?.emoji} {member.name} · Niv. {member.pokemon.level}{member.pokemon.shiny ? " ✨" : ""}</span>
            {onStore && <button type="button" className="secondary" disabled={busy} aria-label={`Envoyer au PC : ${member.name}`} onClick={() => onStore(member)}>💻 Envoyer au PC</button>}
            {onRelease && <button type="button" className="link-button" disabled={busy} aria-label={`Relâcher ${member.name}`} onClick={() => onRelease(member)}>Relâcher</button>}
          </li>
        ))}
      </ul>
    </div>
  );
}
