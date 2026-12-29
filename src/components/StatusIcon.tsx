import { statusEmoji } from "../data/itemsData";

/**
 * A status as a picture, never written (demand of 28/12/2026): large, the labels of Pokémon Écarlate et Violet; small,
 * the round icons of Légendes Pokémon : Arceus (Poképédia, « Image de statut » of both games). Its name stays under the
 * pointer and for the screen readers. The statuses of a fight that have no picture are emojis.
 */
const POKEPEDIA = "https://www.pokepedia.fr/images/";
const STATUS_PICTURES: Readonly<Record<string, { large: string; small: string }>> = {
  Brûlure: { large: "3/31/Miniature_Statut_Br%C3%BBlure_EV.png", small: "6/6c/Ic%C3%B4ne_Statut_Br%C3%BBlure_LPA.png" },
  Gel: { large: "a/a2/Miniature_Statut_Gel_EV.png", small: "f/ff/Ic%C3%B4ne_Statut_Gelure_LPA.png" },
  Paralysie: { large: "6/63/Miniature_Statut_Paralysie_EV.png", small: "4/46/Ic%C3%B4ne_Statut_Paralysie_LPA.png" },
  Poison: { large: "9/95/Miniature_Statut_Poison_EV.png", small: "6/62/Ic%C3%B4ne_Statut_Poison_LPA.png" },
  "Poison grave": { large: "9/98/Miniature_Statut_Poison_grave_EV.png", small: "6/6a/Ic%C3%B4ne_Statut_Poison_grave_LPA.png" },
  Sommeil: { large: "f/f2/Miniature_Statut_Sommeil_EV.png", small: "3/3e/Ic%C3%B4ne_Statut_Somnolence_LPA.png" },
  "K.O.": { large: "3/37/Miniature_Statut_K.O._EV.png", small: "8/80/Ic%C3%B4ne_Statut_K.O._LPA.png" },
};
/** The statuses of a fight without a picture (demand of 28/12/2026). */
export const STATUS_EMOJIS: Readonly<Record<string, string>> = {
  Vampigraine: "🌱", Peur: "😨", Malédiction: "👻", Confusion: "💫", Attraction: "💕", Amour: "💕",
};

export function statusPicture(status: string, size: "large" | "small"): string | null {
  const picture = STATUS_PICTURES[status];
  return picture ? POKEPEDIA + picture[size] : null;
}

export function StatusIcon({ status, size, className = "" }: { status: string; size: "large" | "small"; className?: string }) {
  const picture = statusPicture(status, size);
  if (picture) {
    return <img className={`status-icon status-icon-${size}${className ? ` ${className}` : ""}`} src={picture} alt={status} title={status} referrerPolicy="no-referrer" />;
  }
  const emoji = STATUS_EMOJIS[status] ?? statusEmoji(status);
  return <span className={`status-icon status-icon-emoji${className ? ` ${className}` : ""}`} role="img" aria-label={status} title={status}>{emoji ?? status}</span>;
}
