/**
 * The champion a challenger fights, chosen among frames as the starter at the creation of a character (demand of
 * 28/12/2026): its illustration (both faces side by side when it has two), then the number of its arena with the
 * illustration of its badge, its name, and the small logo of its favourite type: the Téra type of its badge.
 *
 * The illustrations are the files of the Drive folder of the characters, known by their identifier only
 * (src/data/champions.json); a champion without one, or whose picture does not load, shows its initials.
 */
import { useEffect, useRef, useState } from "react";
import { TypeIcon } from "../components/TypeIcon";
import { BADGES, badgeImage } from "../data/badges";
import { CHAMPIONS, championFaces, type Champion } from "../domain/rules/gym";
import { ofName } from "../domain/words";

/** The address of an illustration of the Drive folder of the characters, `size` pixels at most. */
export function championArt(file: string, size = 192): string {
  return `https://lh3.googleusercontent.com/d/${file}=s${size}`;
}

/** The types a champion favours: the Téra types of its badge. */
export function favouriteTypes(champion: Champion): readonly string[] {
  return BADGES.find((one) => one.badge === champion.badge)?.types ?? [];
}

/** The champion whose place a rival takes at its arena, if it is one. */
export function hostOf(champion: Champion): Champion | undefined {
  return champion.standsFor ? CHAMPIONS.find((one) => one.id === champion.standsFor) : undefined;
}

function ChampionArts({ champion }: { champion: Champion }) {
  const [failed, setFailed] = useState<readonly string[]>([]);
  const files = (champion.art ?? []).filter((file) => !failed.includes(file));
  if (files.length === 0) {
    return (
      <span className="arena-champion-arts" aria-hidden="true">
        {championFaces(champion).map((face) => <span key={face} className="arena-champion-initial">{face.charAt(0)}</span>)}
      </span>
    );
  }
  return (
    <span className={`arena-champion-arts${files.length > 1 ? " is-two" : ""}`}>
      {files.map((file) => (
        <img
          key={file} className="arena-champion-art" src={championArt(file)} alt="" loading="lazy" referrerPolicy="no-referrer"
          onError={() => setFailed((all) => [...all, file])}
        />
      ))}
    </span>
  );
}

export function ChampionPicker({ value, label, onChange }: {
  /** The identifier of the champion chosen. */
  value: string;
  /** The name of the list: whose champion it is. */
  label: string;
  onChange: (championId: string) => void;
}) {
  const list = useRef<HTMLUListElement>(null);
  // The list scrolls: the champion chosen stays in sight, the page itself does not move.
  useEffect(() => {
    const frame = list.current;
    const chosen = frame?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!frame || !chosen) return;
    const top = chosen.offsetTop;
    if (top < frame.scrollTop || top + chosen.offsetHeight > frame.scrollTop + frame.clientHeight) frame.scrollTop = Math.max(0, top - 4);
  }, [value]);

  return (
    <ul className="arena-champions" aria-label={label} ref={list}>
      {CHAMPIONS.map((champion) => {
        const badge = badgeImage(champion.badge, 64);
        const types = favouriteTypes(champion);
        const host = hostOf(champion);
        const told = `${champion.name}, arène ${champion.arena}, badge ${champion.badge}${host ? `, à la place ${ofName(host.name)}` : ""}`;
        return (
          <li key={champion.id}>
            <button
              type="button" className="arena-champion" aria-pressed={champion.id === value} aria-label={told}
              title={`${told} (${champion.city}) · type${types.length > 1 ? "s" : ""} de prédilection : ${types.join(", ")}`}
              onClick={() => onChange(champion.id)}
            >
              <ChampionArts champion={champion} />
              <span className="arena-champion-arena">
                Arène {champion.arena}
                {badge
                  ? <img className="arena-champion-badge" src={badge} alt="" loading="lazy" referrerPolicy="no-referrer" />
                  : <span className="arena-champion-badge-name">{champion.badge}</span>}
              </span>
              <span className="arena-champion-name">{champion.name}</span>
              {host && <small className="arena-champion-stands">à la place {ofName(host.name)}</small>}
              <span className="arena-champion-types">{types.map((type) => <TypeIcon key={type} type={type} isMaster round />)}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
