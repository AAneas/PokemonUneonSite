import { createContext, useEffect, useState, type ReactNode } from "react";
import { ofName } from "../domain/words";

/**
 * Shows an image large over the page after a click on it, as the artwork of a sheet of the Pokédex does: a second click
 * (anywhere) or the Escape key closes it (questionnaire 111).
 */
export function Zoomable({ label, large, className = "", children }: {
  /** Who is shown: « Agrandir l’illustration de … ». */
  label: string;
  /** What is shown large. */
  large: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const [zoomed, setZoomed] = useState(false);
  useEffect(() => {
    if (!zoomed) return;
    const close = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // The window under it does not hear it.
      event.stopPropagation();
      setZoomed(false);
    };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [zoomed]);
  return (
    <>
      <div
        className={`zoomable${className ? ` ${className}` : ""}`}
        role="button"
        tabIndex={0}
        aria-label={`Agrandir l’illustration ${ofName(label)}`}
        title="Agrandir"
        onClick={() => setZoomed(true)}
        onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setZoomed(true); } }}
      >
        {children}
      </div>
      {zoomed && (
        <div className="artwork-zoom" role="dialog" aria-modal="true" aria-label={`Illustration ${ofName(label)}`} onClick={() => setZoomed(false)}>
          {large}
        </div>
      )}
    </>
  );
}

/**
 * Opens the Pokédex on the sheet of a Pokémon (its weaknesses, its evolutions…), from a character sheet
 * (questionnaire 111), or on the Pokémon of a zone, by its name, from the map of the Smartphone (questionnaire 119); null where the
 * Pokédex cannot be opened.
 */
export const PokedexLink = createContext<((pokemonId: string | null, characterId?: string | null, zone?: string) => void) | null>(null);
