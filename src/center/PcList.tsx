import { useMemo, useState, type MutableRefObject } from "react";
import { useDragOrder, type DragAway } from "../characters/dragOrder";
import { MemberTile, type TeamMember } from "../characters/TeamViews";
import { TypeFilter } from "../components/TypeFilter";
import { setPcDisplay, useUserData } from "../userData";
import { PC_SORTS, pcOrdered, pcShown, pcTypes, type PcSort } from "./pcOrder";
import { Promenade } from "./Promenade";
import "./center.css";

/**
 * The Pokémon of a PC (questionnaire 120): one list, with a search, its types and its order; or the same ones walking about. How it
 * shows is kept with the settings of the account. They are dragged to their place in « Mon ordre », and away from the list where the
 * window has another place for them (demands of 01/01/2027).
 */

const UNORDERED: readonly string[] = [];

export function PcList({ members, order = UNORDERED, capstick = false, master, chosen = null, onChoose, onReorder = null, away, placeAt }: {
  members: readonly TeamMember[];
  /** The order their trainer gave them. */
  order?: readonly string[];
  /** Their trainer has the Capstick: they walk about in the meadow of the Centre Ranger; else on a virtual grid. */
  capstick?: boolean;
  master: boolean;
  chosen?: string | null;
  onChoose: (id: string) => void;
  /** All of them in a new order; null: it does not change. */
  onReorder?: ((order: string[]) => Promise<void>) | null;
  /** Where one may be dropped out of the list. */
  away?: DragAway;
  /** Tells whose place a point is, for what is dropped from elsewhere; null: no place there. */
  placeAt?: MutableRefObject<((x: number, y: number) => string | null) | null>;
}) {
  const { pcView, pcPictures } = useUserData();
  const [query, setQuery] = useState("");
  const [excluded, setExcluded] = useState<ReadonlySet<string>>(() => new Set());
  const [sort, setSort] = useState<PcSort>("own");
  const types = useMemo(() => pcTypes(members), [members]);
  const shown = useMemo(() => pcShown(members, query, excluded, sort, order), [members, query, excluded, sort, order]);
  const walking = pcView === "walk";
  /** The places are those of « Mon ordre »: a search puts the closest names first, the promenade has none. */
  const placed = onReorder !== null && !walking && sort === "own" && query.trim() === "";
  const { order: live, bind, at } = useDragOrder(shown.map(({ pokemon }) => pokemon.id), placed || away !== undefined, (next) => {
    // Those the types hide keep their place.
    const rest = [...next];
    return onReorder?.(pcOrdered(members.map(({ pokemon }) => pokemon), order).map(({ id }) => (next.includes(id) ? rest.shift()! : id)));
  }, { fixed: !placed, away });
  if (placeAt) placeAt.current = placed ? at : null;
  if (members.length === 0) return <p className="empty">Aucun Pokémon au PC.</p>;
  const other = walking ? { pcView: "list", emoji: "📋", label: "Liste" } as const : { pcView: "walk", emoji: "🌳", label: "Promenade" } as const;
  return (
    <>
      <div className="pc-tools">
        <label>
          <span className="filter-label">Chercher</span>
          <input type="search" placeholder="Surnom, espèce…" value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
        <TypeFilter types={types} excluded={excluded} isMaster={master} onChange={setExcluded} />
        <label>
          <span className="filter-label">Trier par</span>
          <select value={sort} onChange={(event) => setSort(event.target.value as PcSort)}>
            {PC_SORTS.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        {/* One button, which goes from one to the other: it shows where it leads (demand of 01/01/2027). */}
        <button type="button" className="secondary pc-view" aria-label={other.label} title={`Passer à l'affichage : ${other.label}`} onClick={() => setPcDisplay({ pcView: other.pcView })}>{other.emoji}</button>
        {walking && (
          <label className="checkbox" title="Leurs illustrations, ou leurs emojis">
            <input type="checkbox" checked={pcPictures} onChange={(event) => setPcDisplay({ pcPictures: event.target.checked })} />
            Images
          </label>
        )}
      </div>
      {shown.length === 0 ? <p className="empty">Aucun Pokémon ne correspond à ces filtres.</p>
        : walking ? <Promenade members={shown} pictures={pcPictures} capstick={capstick} chosen={chosen} bind={away ? bind : undefined} onChoose={onChoose} />
        : (
          <ul className="pc-tiles pc-stored-tiles" aria-label="Pokémon du PC" data-lazy-scroll="" data-drag-clip="">
            {live.map((id) => shown.find(({ pokemon }) => pokemon.id === id)!).map((member) => (
              <li key={member.pokemon.id}>
                <MemberTile member={member} pressed={member.pokemon.id === chosen} details lazy drag={bind(member.pokemon.id)} onClick={() => onChoose(member.pokemon.id)} />
              </li>
            ))}
          </ul>
        )}
    </>
  );
}
