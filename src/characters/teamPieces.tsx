import { useEffect, useRef, useState } from "react";
import { StatusIcon } from "../components/StatusIcon";
import { getTypeLabel, TypeIcon } from "../components/TypeIcon";
import { useFitLevel } from "../components/useFitLevel";
import { getTypeMatchups } from "../data/typeEffectiveness";
import { MAJOR_STATUSES } from "../domain/rules/status";
import type { Stats } from "../domain/rules/stats";
import { ofName } from "../domain/words";
import type { Expertise } from "../types";

/** Pieces of the cards of a team, in every layout (demands of 28/12/2026). */

/** What a Pokémon holds, at the bottom right of its illustration: its emoji, or its picture where a card is alone on its line. */
export interface HeldShown {
  name: string;
  emoji: string;
  effect: string;
  /** Its picture (column A of the workbook), if any. */
  image?: string;
}

export function HeldBadge({ held, className = "" }: { held: HeldShown; className?: string }) {
  const [broken, setBroken] = useState(false);
  const image = held.image && !broken ? held.image : null;
  return (
    <span className={`held-badge${image ? " has-image" : ""}${className ? ` ${className}` : ""}`} title={`Tient : ${held.name}${held.effect ? ` · ${held.effect}` : ""}`}>
      <span className="held-emoji" aria-hidden="true">{held.emoji}</span>
      {image && <img className="held-image" src={image} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} />}
      <span className="visually-hidden">Tient : {held.name}</span>
    </span>
  );
}

/**
 * One Pokémon rises by one level (demands of 28/12/2026): a game master, or its player while the rise of the team is
 * allowed to them; the whole team keeps its own button.
 */
export function LevelUpButton({ label, level, disabled = false, onLevelUp }: { label: string; level: number; disabled?: boolean; onLevelUp: () => void }) {
  return (
    <button
      type="button"
      className="secondary level-up-one"
      aria-label={`Faire monter ${label} d'un niveau`}
      title={`Faire monter ${label} d'un niveau (niveau ${level + 1})`}
      disabled={disabled}
      onClick={onLevelUp}
    >
      ⬆️
    </button>
  );
}

/** Where a finger (or the mouse) takes a card at once to move it in the team. */
export function DragGrip() {
  return <span className="drag-grip" data-drag-grip="" aria-hidden="true" title="Glisser pour changer l'ordre de l'équipe">⠿</span>;
}

/**
 * « Modifier le Pokémon », at the top right of its card in every view (demand of 28/12/2026): written where the card is
 * wide enough, a sheet and its pencil otherwise (`compact`, chosen by who shows it from its width), the words then under the
 * pointer, and always for the screen readers.
 */
export function EditPokemonButton({ onEdit, compact = false, className = "" }: { onEdit: () => void; compact?: boolean; className?: string }) {
  return (
    <button
      type="button"
      className={`secondary pokemon-edit${compact ? " compact" : ""}${className ? ` ${className}` : ""}`}
      aria-label="Modifier le Pokémon"
      title={compact ? "Modifier le Pokémon" : undefined}
      onClick={onEdit}
    >
      {compact ? "📝" : "Modifier le Pokémon"}
    </button>
  );
}

/**
 * Weaknesses, resistances and immunities are shown to a game master and to an « Avancé » or « Expert » trainer (demand
 * of 28/12/2026, the level confirmed the same day); everyone still finds them in the Pokédex.
 */
export function showsMatchups(expertise: Expertise, master: boolean): boolean {
  return master || expertise === "avance" || expertise === "expert";
}

const MULTIPLIERS: Readonly<Record<number, string>> = { 2: "×2", 4: "×4", 0.5: "×½", 0.25: "×¼" };

/**
 * Its weaknesses, resistances and immunities, from its types: on each line the round logos gathered by multiplier, the
 * nearest to 1 first, each group followed by its multiplier and a small space (demand of 28/12/2026: « feu, combat,
 * acier, fée ×½ », then « plante, insecte ×¼ »).
 */
export function Matchups({ types, master, className = "" }: { types: readonly string[]; master: boolean; className?: string }) {
  const { weaknesses, resistances, immunities } = getTypeMatchups([...types]);
  const rows = ([["Faiblesses", weaknesses], ["Résistances", resistances], ["Immunités", immunities]] as const).filter(([, list]) => list.length > 0);
  if (rows.length === 0) return null;
  return (
    <dl className={`matchups${className ? ` ${className}` : ""}`}>
      {rows.map(([label, list]) => {
        // 2 before 4, ½ before ¼: the multiplier the nearest to 1 first.
        const multipliers = [...new Set(list.map(({ multiplier }) => multiplier))].sort((a, b) => Math.abs(Math.log2(a || 1)) - Math.abs(Math.log2(b || 1)));
        const groups = multipliers.map((multiplier) => ({ multiplier, types: list.filter((one) => one.multiplier === multiplier).map((one) => one.type) }));
        const spoken = groups.map((group) => `${group.types.map((type) => getTypeLabel(type, master)).join(", ")}${MULTIPLIERS[group.multiplier] ? ` ${MULTIPLIERS[group.multiplier]}` : ""}`).join(" ; ");
        return (
          <div key={label} className="matchups-row">
            <dt>{label}</dt>
            <dd aria-label={`${label} : ${spoken}`}>
              {groups.map((group) => (
                <span key={group.multiplier} className="matchup-group">
                  {group.types.map((type) => (
                    <span key={type} className="matchup" title={`${getTypeLabel(type, master)} ×${String(group.multiplier).replace(".", ",")}`}>
                      <TypeIcon type={type} isMaster={master} round />
                    </span>
                  ))}
                  {MULTIPLIERS[group.multiplier] && <small>{MULTIPLIERS[group.multiplier]}</small>}
                </span>
              ))}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

/**
 * The names of the statistics, shorter and shorter while the table does not hold in its place (demand of 28/12/2026):
 * in full; then « spéciale » as « spé. »; then « Atq spé » and « Def spé »; then the initials only.
 */
export const STAT_NAMES: ReadonlyArray<readonly [keyof Stats, readonly [string, string, string, string]]> = [
  ["hp", ["PV", "PV", "PV", "PV"]],
  ["attack", ["Attaque", "Attaque", "Attaque", "A"]],
  ["defense", ["Défense", "Défense", "Défense", "D"]],
  ["specialAttack", ["Attaque spéciale", "Attaque spé.", "Atq spé", "As"]],
  ["specialDefense", ["Défense spéciale", "Défense spé.", "Def spé", "Ds"]],
  ["speed", ["Vitesse", "Vitesse", "Vitesse", "V"]],
];

/** The name of a statistic, at one of these lengths: 0 in full, 3 its initials. */
export function statName(key: keyof Stats, length: 0 | 1 | 2 | 3): string {
  return STAT_NAMES.find(([one]) => one === key)![1][length];
}

/** The statistics as a table: one line of names, one of numbers. */
export function StatsTable({ stats, className = "" }: { stats: Stats; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const level = useFitLevel(ref, 3, STAT_NAMES.map(([key]) => stats[key]).join());
  return (
    <div ref={ref} className={`stats-fit${className ? ` ${className}` : ""}`} data-fit={level}>
      <table className="stats-fit-table">
        <tbody>
          <tr>{STAT_NAMES.map(([key, names]) => <th key={key} scope="col" title={level > 0 && names[level] !== names[0] ? names[0] : undefined}>{names[level]}</th>)}</tr>
          <tr>{STAT_NAMES.map(([key]) => <td key={key}>{stats[key]}</td>)}</tr>
        </tbody>
      </table>
    </div>
  );
}

/** The statuses a type cannot get (demand of 28/12/2026): a game master is not offered them. */
const STATUS_IMMUNITIES: Readonly<Record<string, readonly string[]>> = {
  Feu: ["Brûlure"], Glace: ["Gel"], Électrique: ["Paralysie"], Poison: ["Poison", "Poison grave"],
};

/** The statuses a Pokémon of these types may be given; the one it has stays offered, whatever its types. */
export function statusChoices(types: readonly string[], current = ""): string[] {
  const barred = new Set(types.flatMap((type) => STATUS_IMMUNITIES[type] ?? []));
  return MAJOR_STATUSES.filter((status) => status === current || !barred.has(status));
}

/**
 * The status of a Pokémon, chosen by a game master where it is shown (demands of 28/12/2026): the large labels of
 * Écarlate et Violet in place of words, « — » for none; only the statuses its types allow.
 */
export function StatusPicker({ label, value, types, onChange }: { label: string; value: string; types: readonly string[]; onChange: (status: string) => void }) {
  const [open, setOpen] = useState(false);
  const host = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => { if (!host.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);
  const choose = (status: string) => { onChange(status); setOpen(false); };
  return (
    <span className="status-picker" ref={host} onKeyDown={(event) => { if (event.key === "Escape" && open) { event.stopPropagation(); setOpen(false); } }}>
      <button type="button" className="secondary status-picker-button" aria-haspopup="listbox" aria-expanded={open} aria-label={`Statut ${ofName(label)} : ${value || "aucun"}`} title="Changer le statut" onClick={() => setOpen((shown) => !shown)}>
        {value ? <StatusIcon status={value} size="large" /> : <span className="status-picker-none" aria-hidden="true">—</span>}
      </button>
      {open && (
        <span className="status-picker-list" role="listbox" aria-label="Statut">
          <button type="button" className="secondary" role="option" aria-selected={value === ""} aria-label="Aucun statut" title="Aucun statut" onClick={() => choose("")}>—</button>
          {statusChoices(types, value).map((status) => (
            <button key={status} type="button" className="secondary" role="option" aria-selected={status === value} aria-label={status} onClick={() => choose(status)}>
              <StatusIcon status={status} size="large" />
            </button>
          ))}
        </span>
      )}
    </span>
  );
}
