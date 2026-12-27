import { useEffect, useState, type ReactNode } from "react";
import { cleanHeight, TRAINER_HEIGHT } from "../domain/character";

/** « 1,45 m », « 40 cm ». */
export function formatHeight(heightCm: number): string {
  return heightCm < 100 ? `${heightCm} cm` : `${(heightCm / 100).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} m`;
}

/**
 * The height of the trainer, under their illustration: a slider and a field, in centimetres (decision of 26/12/2026);
 * at their right, the height of their first Pokémon, to compare, then `after` (the switch « Taille fixe »).
 */
export function HeightField({ value, onChange, companion, after }: {
  value: number | null;
  onChange: (heightCm: number | null) => void;
  companion?: { name: string; heightCm: number | null } | null;
  after?: ReactNode;
}) {
  const [text, setText] = useState(value === null ? "" : String(value));
  useEffect(() => { setText(value === null ? "" : String(value)); }, [value]);
  function typed(next: string) {
    setText(next);
    const number = Number(next.replace(",", "."));
    if (next.trim() === "") onChange(null);
    else if (cleanHeight(number) !== null) onChange(cleanHeight(number));
  }
  return (
    <div className="height-field">
      <label htmlFor="trainer-height">Taille du dresseur</label>
      <div className="height-inputs">
        <input
          type="range"
          aria-label="Taille du dresseur (curseur)"
          min={TRAINER_HEIGHT.min}
          max={TRAINER_HEIGHT.max}
          step={1}
          value={value ?? TRAINER_HEIGHT.initial}
          aria-valuetext={`${value ?? TRAINER_HEIGHT.initial} centimètres`}
          onChange={(event) => onChange(Number(event.target.value))}
        />
        <input
          id="trainer-height"
          type="number"
          inputMode="numeric"
          min={TRAINER_HEIGHT.min}
          max={TRAINER_HEIGHT.max}
          placeholder={String(TRAINER_HEIGHT.initial)}
          value={text}
          onChange={(event) => typed(event.target.value)}
        />
        <span>cm</span>
        {companion?.heightCm ? <span className="companion-height">{companion.name} : {formatHeight(companion.heightCm)}</span> : null}
        {after}
      </div>
    </div>
  );
}
