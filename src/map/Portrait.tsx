import { useState } from "react";
import { useIllustration } from "../characters/Illustration";
import type { GameAdapter } from "../data/gameAdapter";
import type { Person } from "./people";

/** The illustration of a character, in small; the emoji of its gender without one, or while it cannot be shown. */
export function Portrait({ adapter, person }: { adapter: GameAdapter; person: Person }) {
  const { src } = useIllustration(adapter, person.illustration);
  const [broken, setBroken] = useState<string | null>(null);
  if (!src || broken === src) return <span className="portrait-emoji" aria-hidden="true">{person.emoji}</span>;
  // Google reduces the images of the Drive folder: a few kilobytes are enough here.
  return <img className="portrait" src={src.replace(/&sz=w\d+$/, "&sz=w128")} alt="" draggable={false} referrerPolicy="no-referrer" onError={() => setBroken(src)} />;
}
