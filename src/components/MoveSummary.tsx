import type { MoveData } from "../domain/combat/moveData";
import { TypeIcon } from "./TypeIcon";

/**
 * What a move is, its parts apart by a middle dot: its type, its power (none for a status move), physical, special or
 * status, its accuracy; its effect after them, on the same line when it holds there whole, else below.
 */
export function MoveParts({ name, move }: { name: string; move: MoveData | undefined }) {
  if (!move) return <><strong>{name}</strong></>;
  const power = move.power === null ? move.powerNote ?? "?" : move.power === 0 ? "—" : String(move.power);
  const accuracy = move.alwaysHits ? "toujours" : move.accuracy !== null ? `${move.accuracy} %` : move.accuracyNote ?? "?";
  const parts = [
    <strong key="name">{move.name}</strong>,
    move.type ? <TypeIcon key="type" type={move.type} /> : <span key="type">type variable</span>,
    ...(move.category === "Statut" ? [] : [<span key="power">Puissance {power}</span>]),
    <span key="category">{move.category ?? "catégorie variable"}</span>,
    <span key="accuracy">Précision {accuracy}</span>,
  ];
  return (
    <>
      {parts.flatMap((part, index) => index === 0 ? [part] : [<span key={`dot${index}`} className="move-dot" aria-hidden="true"> · </span>, part])}
      {move.effect && <><span className="move-dot move-dot-effect" aria-hidden="true"> · </span><span className="move-effect">{move.effect}</span></>}
    </>
  );
}
