import type { MoveData } from "../domain/combat/moveData";
import { TypeIcon } from "./TypeIcon";

/**
 * The pictures of the categories of the moves, those of Pokémon Home without their frame (Poképédia, « Catégorie de
 * capacité », demand of 27/12/2026): shorter than their names on the cards of the team.
 */
export const CATEGORY_ICONS: Readonly<Record<string, string>> = {
  Physique: "https://www.pokepedia.fr/images/thumb/9/99/Autocollant_Cat%C3%A9gorie_Physique_HOME.png/45px-Autocollant_Cat%C3%A9gorie_Physique_HOME.png",
  Spéciale: "https://www.pokepedia.fr/images/thumb/8/83/Autocollant_Cat%C3%A9gorie_Sp%C3%A9ciale_HOME.png/45px-Autocollant_Cat%C3%A9gorie_Sp%C3%A9ciale_HOME.png",
  Statut: "https://www.pokepedia.fr/images/thumb/a/a1/Autocollant_Cat%C3%A9gorie_Statut_HOME.png/45px-Autocollant_Cat%C3%A9gorie_Statut_HOME.png",
};

/**
 * What a move is, its parts apart by a middle dot: its type, its power (none for a status move), physical, special or
 * status, its accuracy; its effect after them, on the same line when it holds there whole, else below.
 */
export function MoveParts({ name, move, categoryIcon = false }: { name: string; move: MoveData | undefined; categoryIcon?: boolean }) {
  if (!move) return <><strong>{name}</strong></>;
  const power = move.power === null ? move.powerNote ?? "?" : move.power === 0 ? "—" : String(move.power);
  // « 100 % » never split at the end of a line.
  const accuracy = move.alwaysHits ? "—" : move.accuracy !== null ? `${move.accuracy}\u00a0%` : move.accuracyNote ?? "?";
  const parts = [
    <strong key="name">{move.name}</strong>,
    move.type ? <TypeIcon key="type" type={move.type} /> : <span key="type">type variable</span>,
    ...(move.category === "Statut" ? [] : [<span key="power">Puissance {power}</span>]),
    categoryIcon && move.category && CATEGORY_ICONS[move.category]
      ? <img key="category" className="move-category" src={CATEGORY_ICONS[move.category]} alt={move.category} title={move.category} referrerPolicy="no-referrer" loading="lazy" />
      : <span key="category">{move.category ?? "catégorie variable"}</span>,
    <span key="accuracy">Précision {accuracy}</span>,
  ];
  return (
    <>
      {parts.flatMap((part, index) => index === 0 ? [part] : [<span key={`dot${index}`} className="move-dot" aria-hidden="true"> · </span>, part])}
      {move.effect && <><span className="move-dot move-dot-effect" aria-hidden="true"> · </span><span className="move-effect">{move.effect}</span></>}
    </>
  );
}
