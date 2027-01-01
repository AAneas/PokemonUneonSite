import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { artworkDirection } from "../artworkDirections";
import type { DragBinding } from "../characters/dragOrder";
import { Art, type TeamMember } from "../characters/TeamViews";
import { reducedMotion } from "../components/reducedMotion";
import { useWidth } from "../components/useWidth";

/**
 * The Pokémon of a PC walking about in a meadow (questionnaire 120: « free roam »), as illustrations or as emojis. Each goes its own
 * way, looking where it goes; the one under the pointer, or with the focus, stops and tells its name; a click chooses it. They
 * stand still when the user asks for less motion. The ground is larger than what shows of it, by the number of those who walk
 * there (01/01/2027): the mouse drags it by its
 * background, a finger scrolls it. Without the Capstick it is a virtual grid: the meadow is that of the Centre Ranger (01/01/2027).
 */

/** More would be too much for the page. */
export const MOST_WALKING = 100;
/** The room each adds to the ground, in square pixels; how high the ground shows at most (`.pc-meadow`). */
const ROOM = 20_000;
const HEIGHT = 420;
/** So many at most begin in the middle, in sight. */
const FEW = 15;
/** How far one goes at once, in pixels. */
const REACH = 260;
/** In pixels a second. */
const SPEED = 38;

interface Spot {
  /** From 0, the left (or the top) of the meadow, to 1. */
  x: number;
  y: number;
}

/** Whole in the meadow wherever it is, whatever its own size. */
const place = ({ x, y }: Spot) => `translate(calc(${x.toFixed(3)} * (100cqw - 100%)), calc(${y.toFixed(3)} * (100cqh - 100%)))`;
/** Lower in the meadow: nearer, over the others. */
const depth = ({ y }: Spot) => String(Math.round(y * 100));
const within = (value: number) => Math.min(1, Math.max(0, value));

function Walker({ member, pictures, chosen, spread, drag, onChoose }: { member: TeamMember; pictures: boolean; chosen: boolean; spread: number; drag?: DragBinding; onChoose: () => void }) {
  const node = useRef<HTMLDivElement>(null);
  const [start] = useState<Spot>(() => ({ x: 0.5 + (Math.random() - 0.5) * spread, y: 0.5 + (Math.random() - 0.5) * spread }));
  const at = useRef(start);
  const walk = useRef<Animation | null>(null);
  /** What keeps it where it is: the pointer, the focus. */
  const holders = useRef(new Set<string>());

  const { entry } = member;
  useEffect(() => {
    const element = node.current;
    if (!element || typeof element.animate !== "function" || reducedMotion()) return undefined;
    let timer = 0;
    const rest = () => { timer = window.setTimeout(go, 400 + Math.random() * 3000); };
    const go = () => {
      if (holders.current.size > 0) {
        rest();
        return;
      }
      const from = at.current;
      const { clientWidth = 0, clientHeight = 0 } = element.offsetParent ?? {};
      const step = (size: number) => (Math.random() - 0.5) * 2 * Math.min(1, REACH / (size || REACH));
      const to = { x: within(from.x + step(clientWidth)), y: within(from.y + step(clientHeight)) };
      const far = Math.hypot((to.x - from.x) * clientWidth, (to.y - from.y) * clientHeight);
      // The emojis look to the left, as most illustrations do.
      const looksRight = pictures && entry !== undefined && artworkDirection(entry).facesRight;
      element.toggleAttribute("data-turned", (to.x > from.x) !== looksRight);
      element.toggleAttribute("data-walking", true);
      element.style.zIndex = depth(to);
      const going = element.animate([{ transform: place(from) }, { transform: place(to) }], { duration: Math.max(300, (far / SPEED) * 1000) });
      walk.current = going;
      going.onfinish = () => {
        at.current = to;
        walk.current = null;
        element.style.transform = place(to);
        element.toggleAttribute("data-walking", false);
        rest();
      };
    };
    rest();
    return () => {
      window.clearTimeout(timer);
      walk.current?.cancel();
      walk.current = null;
      element.toggleAttribute("data-walking", false);
    };
  }, [entry, pictures]);

  const stop = (by: string) => () => {
    holders.current.add(by);
    walk.current?.pause();
  };
  const goOn = (by: string) => () => {
    holders.current.delete(by);
    if (holders.current.size === 0) walk.current?.play();
  };
  return (
    <div ref={node} className="pc-walker" style={{ transform: place(start), zIndex: depth(start) }}>
      {/* The picture alone stops it and chooses it: its name, and the room around, let the others be reached. */}
      <button
        type="button"
        className="pc-walker-body"
        aria-pressed={chosen}
        aria-label={`${member.name}, niv. ${member.pokemon.level}`}
        onPointerEnter={stop("pointer")}
        onPointerLeave={goOn("pointer")}
        onFocus={stop("focus")}
        onBlur={goOn("focus")}
        onClick={onChoose}
        {...drag}
      >
        <span className="pc-walker-picture">
          {pictures || !entry?.emoji ? <Art member={member} small /> : <span className="pc-walker-emoji">{entry.emoji}</span>}
        </span>
      </button>
      <span className="pc-walker-name" aria-hidden="true">{member.name} · {member.pokemon.level}</span>
    </div>
  );
}

export function Promenade({ members, pictures, capstick, chosen, bind, onChoose }: {
  members: readonly TeamMember[];
  pictures: boolean;
  capstick: boolean;
  chosen: string | null;
  /** They may be dragged away. */
  bind?: (id: string) => DragBinding;
  onChoose: (id: string) => void;
}) {
  const view = useRef<HTMLDivElement>(null);
  const width = useWidth(view);
  const walking = members.slice(0, MOST_WALKING);
  /** The ground against what shows of it: just that for nobody, then larger with each one. */
  const size = width > 0 ? Math.sqrt(1 + (walking.length * ROOM) / (width * HEIGHT)) : 1;
  /** Where the mouse took the ground, and how far it had scrolled then. */
  const held = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const [holding, setHolding] = useState(false);
  // Its middle in sight at first.
  const measured = width > 0;
  useLayoutEffect(() => {
    const element = view.current;
    if (!element || !measured) return;
    element.scrollLeft = (element.scrollWidth - element.clientWidth) / 2;
    element.scrollTop = (element.scrollHeight - element.clientHeight) / 2;
  }, [measured]);

  function hold(event: PointerEvent<HTMLDivElement>) {
    // A finger scrolls by itself; one that walks is not the ground, nor is the scroll bar.
    if (event.pointerType === "touch" || event.button !== 0 || event.target === event.currentTarget || (event.target as Element).closest(".pc-walker-body")) return;
    const { scrollLeft: left, scrollTop: top } = event.currentTarget;
    held.current = { x: event.clientX, y: event.clientY, left, top };
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setHolding(true);
  }
  function pull(event: PointerEvent<HTMLDivElement>) {
    if (!held.current) return;
    event.currentTarget.scrollLeft = held.current.left - (event.clientX - held.current.x);
    event.currentTarget.scrollTop = held.current.top - (event.clientY - held.current.y);
  }
  function release() {
    held.current = null;
    setHolding(false);
  }
  return (
    <>
      <div
        ref={view} className="pc-meadow" role="group" aria-label="Promenade des Pokémon du PC"
        data-ground={capstick ? "meadow" : "grid"} data-holding={holding || undefined}
        onPointerDown={hold} onPointerMove={pull} onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}
      >
        <div className="pc-ground" style={{ width: `${(size * 100).toFixed(1)}%`, height: `${(size * 100).toFixed(1)}%` }}>
          {walking.map((member) => (
            <Walker
              key={member.pokemon.id} member={member} pictures={pictures} chosen={member.pokemon.id === chosen} spread={walking.length > FEW ? 1 : 1 / size}
              drag={bind?.(member.pokemon.id)} onChoose={() => onChoose(member.pokemon.id)}
            />
          ))}
        </div>
      </div>
      {members.length > MOST_WALKING && (
        <p className="hint">{MOST_WALKING} Pokémon sur {members.length} se promènent : la recherche, les types et le tri en montrent d'autres.</p>
      )}
    </>
  );
}
