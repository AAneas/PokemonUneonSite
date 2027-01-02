/**
 * The team of a character, in the view and with the strip the user chose (demands of 28/12/2026, the choice made on
 * 29/12/2026). Two choices on their own, kept with the settings of the account:
 * - the view, how a Pokémon is drawn: the three layouts of its card (compact, card, list), the summary of the games, a
 *   table that compares the team, dense sheets;
 * - the strip, how one goes from a Pokémon to another: none, and every sheet follows the other, or a strip and the sheet
 *   of the Pokémon chosen in it. The table has none.
 */
import { createContext, useContext, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { CATEGORY_ICONS } from "../components/MoveSummary";
import { PokemonArtwork } from "../components/PokemonArtwork";
import { StatusIcon } from "../components/StatusIcon";
import { getTypeColor, TypeIcon } from "../components/TypeIcon";
import { useWidth } from "../components/useWidth";
import { itemInfo, type ItemsData } from "../data/itemsData";
import { shownTypes } from "../data/workshop";
import { hpText, SEX_LABELS, showsStats } from "../domain/character";
import { statsAtLevel, withVitamins, type Stats } from "../domain/rules/stats";
import { ofName } from "../domain/words";
import type { Expertise, OwnedPokemon, TeamCardLayout, TeamStatsView, TeamStrip } from "../types";
import type { PokemonEntry } from "../types/pokemon";
import { setPcSheets, setTeamCard, setTeamStats, setTeamStrip, useUserData } from "../userData";
import { useDragOrder, type DragBinding } from "./dragOrder";
import { HoldSelect } from "./HoldSelect";
import { moveData, starterOf, starterVariant, talentOf } from "./pokemonInfo";
import { DragGrip, EditPokemonButton, HeldBadge, LevelUpButton, Matchups, showsMatchups, statName, StatsTable, type HeldShown } from "./teamPieces";
import "./teamViews.css";

/** The views, in the order of the list that chooses them. */
export const TEAM_VIEWS: ReadonlyArray<{ id: TeamCardLayout; emoji: string; label: string }> = [
  { id: "B", emoji: "🔳", label: "Compacte" },
  { id: "C", emoji: "🎴", label: "Carte" },
  { id: "D", emoji: "📋", label: "Liste" },
  { id: "jeu", emoji: "🎮", label: "Façon jeu" },
  { id: "tableau", emoji: "📊", label: "Tableau" },
  { id: "fiches", emoji: "🗂️", label: "Fiches" },
];

/** The strips, for every view but the table: never three by two on a narrow page. */
export const TEAM_STRIPS: ReadonlyArray<{ id: TeamStrip; label: string }> = [
  { id: "aucun", label: "Sans bandeau" },
  { id: "ligne", label: "Bandeau : une ligne" },
  { id: "colonne", label: "Bandeau : colonne" },
  { id: "pastilles", label: "Bandeau : pastilles" },
  { id: "jeu", label: "Bandeau : façon jeu" },
];

/** The view is one of the layouts of the card of a Pokémon: its class. */
function cardLayout(view: TeamCardLayout): "b" | "c" | "d" | null {
  return view === "B" ? "b" : view === "C" ? "c" : view === "D" ? "d" : null;
}

const STAT_KEYS: ReadonlyArray<keyof Stats> = ["hp", "attack", "defense", "specialAttack", "specialDefense", "speed"];
/** As the summary of the games: PV on top, then clockwise Attaque, Défense, Vitesse, Def spé, Atq spé. */
const HEXAGON: ReadonlyArray<keyof Stats> = ["hp", "attack", "defense", "speed", "specialDefense", "specialAttack"];
/** The words of a beginner, as a share: their colour only (no gauge for them, demand of 28/12/2026). */
const COARSE: Readonly<Record<string, number>> = { "En pleine forme": 1, "Fatigué": 0.45, "À bout de forces": 0.15, "K.O.": 0 };

export interface TeamMember {
  pokemon: OwnedPokemon;
  entry: PokemonEntry | undefined;
  name: string;
  species: string;
  types: string[];
  /** The types whose moves get the bonus of the same type (STAB): its own, and the Téra type of its trainer. */
  stab: string[];
  stats: Stats | null;
  /** The viewer may see its statistics (a game master, or an expert trainer). */
  showStats: boolean;
  /** The viewer may see its weaknesses, resistances and immunities. */
  showMatchups: boolean;
  /** Its HP as numbers, when the viewer sees them (and so its gauge). */
  hp: { current: number; max: number } | null;
  /** Its HP as the viewer sees them: numbers or words. */
  hpWords: string | null;
  /** Its status as a picture: K.O. at 0 HP, whatever status it had (demand of 28/12/2026), else its major status. */
  status: string | null;
  talent: string | null;
  held: HeldShown | null;
}

export function teamMember(pokemon: OwnedPokemon, entry: PokemonEntry | undefined, expertise: Expertise, master: boolean, items: ItemsData | null, teraType: string | null = null): TeamMember {
  const species = entry?.nameFr ?? starterOf(pokemon.formId)?.name ?? `Pokémon ${pokemon.formId}`;
  const stats = entry?.baseStats?.length === 6 ? withVitamins(statsAtLevel(entry.baseStats, pokemon.level), pokemon.vitamins) : null;
  const words = stats ? hpText(pokemon.hp, stats.hp, expertise, master) : null;
  const numbers = words?.match(/^(\d+) \/ (\d+)$/);
  const info = pokemon.heldItem ? itemInfo(items, pokemon.heldItem) : null;
  const types = shownTypes(entry?.types ?? starterOf(pokemon.formId)?.types ?? [], pokemon.mainType);
  return {
    pokemon, entry, species, name: pokemon.nickname.trim() || species, types,
    stab: teraType && !types.includes(teraType) ? [...types, teraType] : types,
    stats, showStats: showsStats(expertise, master), showMatchups: showsMatchups(expertise, master),
    hp: numbers ? { current: Number(numbers[1]), max: Number(numbers[2]) } : null,
    hpWords: words,
    status: pokemon.hp === 0 ? "K.O." : pokemon.status ?? null,
    talent: talentOf(entry, pokemon.starter) || null,
    held: pokemon.heldItem ? { name: pokemon.heldItem, emoji: info?.emoji || "🎀", effect: info?.effect ?? "", image: info?.image } : null,
  };
}

export function typeColors(member: TeamMember): CSSProperties {
  return { "--type-1": getTypeColor(member.types[0] ?? "Inconnu"), "--type-2": getTypeColor(member.types[member.types.length - 1] ?? "Inconnu") } as CSSProperties;
}

function hpShare(member: TeamMember): number | null {
  if (member.hp) return member.hp.max > 0 ? member.hp.current / member.hp.max : null;
  return member.hpWords !== null ? COARSE[member.hpWords] ?? null : null;
}

function hpTone(share: number): "high" | "mid" | "low" {
  return share > 0.5 ? "high" : share > 0.2 ? "mid" : "low";
}
const HP_COLORS = { high: "#22b14c", mid: "#f0b400", low: "#e0321e" } as const;

function reason(caught: unknown, fallback: string): string {
  return caught instanceof Error ? caught.message : fallback;
}

/**
 * Its HP (demands of 28/12/2026). A beginner reads words in the colour of their state, without a gauge. Otherwise
 * « N/X » before the frame « PV » and the gauge, green, yellow then red. Whoever may change them (a game master) types N
 * where it is written (it counts after a short pause, or at once with Entrée), drags the round handle the gauge shows
 * under the pointer, or adds and takes away with « + » and « - » the number written at their right (1 when empty),
 * which then goes from its field.
 */
export function HpLine({ member, onSet = null, compact = false }: { member: TeamMember; onSet?: ((hp: number | null) => Promise<void>) | null; compact?: boolean }) {
  if (!member.hp) {
    const share = member.hpWords !== null ? COARSE[member.hpWords] : undefined;
    return <span className={`team-view-hp-words${share !== undefined ? ` ${hpTone(share)}` : ""}`}>PV : {member.hpWords ?? "BST à compléter"}</span>;
  }
  return <HpGauge current={member.hp.current} max={member.hp.max} label={member.name} onSet={onSet} compact={compact} />;
}

function HpGauge({ current, max, label, onSet, compact }: { current: number; max: number; label: string; onSet: ((hp: number | null) => Promise<void>) | null; compact: boolean }) {
  const [preview, setPreview] = useState<number | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const timer = useRef<number | null>(null);
  const track = useRef<HTMLSpanElement>(null);
  const dragging = useRef(false);
  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);
  const shown = preview ?? current;
  const share = max > 0 ? Math.max(0, Math.min(1, shown / max)) : 0;
  const step = Math.max(1, Math.trunc(Number(amount)) || 1);

  async function commit(next: number) {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    if (!onSet || !Number.isFinite(next)) return;
    const bounded = Math.max(0, Math.min(max, Math.round(next)));
    if (bounded === current) {
      setPreview(null);
      setDraft(null);
      return;
    }
    setBusy(true);
    setError("");
    try {
      await onSet(bounded >= max ? null : bounded);
      setDraft(null);
    } catch (caught) {
      setError(reason(caught, "Changement des PV impossible."));
    } finally {
      setBusy(false);
      setPreview(null);
    }
  }
  /** « + » or « - »: the number at their right is added or taken away, then leaves its field (demand of 28/12/2026). */
  function stepBy(sign: 1 | -1) {
    void commit(current + sign * step);
    setAmount("");
  }
  function later(next: number, wait: number) {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { void commit(next); }, wait);
  }
  function typed(value: string) {
    setDraft(value);
    const number = Number(value);
    if (value.trim() !== "" && Number.isFinite(number)) later(number, 700);
    else if (timer.current) window.clearTimeout(timer.current);
  }
  function fromPointer(clientX: number): number {
    const box = track.current?.getBoundingClientRect();
    if (!box || box.width === 0) return current;
    return Math.round(Math.max(0, Math.min(1, (clientX - box.left) / box.width)) * max);
  }
  function down(event: PointerEvent<HTMLSpanElement>) {
    if (!onSet || busy || event.button !== 0) return;
    event.preventDefault();
    dragging.current = true;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setPreview(fromPointer(event.clientX));
  }
  function moved(event: PointerEvent<HTMLSpanElement>) {
    if (dragging.current) setPreview(fromPointer(event.clientX));
  }
  function up(event: PointerEvent<HTMLSpanElement>) {
    if (!dragging.current) return;
    dragging.current = false;
    void commit(fromPointer(event.clientX));
  }
  function keys(event: KeyboardEvent<HTMLSpanElement>) {
    const tenth = Math.max(1, Math.round(max / 10));
    const moves: Record<string, number> = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -tenth, PageUp: tenth };
    let next: number | null = null;
    if (event.key in moves) next = shown + moves[event.key];
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = max;
    if (next === null) return;
    event.preventDefault();
    const bounded = Math.max(0, Math.min(max, next));
    setPreview(bounded);
    later(bounded, 600);
  }

  const tone = hpTone(share);
  const text = `${shown}/${max}`;
  return (
    <span className={`team-view-hp${compact ? " compact" : ""}${onSet ? " editable" : ""}${preview !== null ? " previewing" : ""}`} title={onSet ? undefined : `PV : ${text}`}>
      {!compact && (
        <span className="team-view-hp-amount">
          {onSet ? (
            <input
              type="number"
              className="team-view-hp-current"
              aria-label={`PV actuels ${ofName(label)}`}
              min={0}
              max={max}
              value={draft ?? String(shown)}
              disabled={busy}
              onChange={(event) => typed(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") { event.preventDefault(); void commit(Number(draft ?? shown)); }
                if (event.key === "Escape") { if (timer.current) window.clearTimeout(timer.current); setDraft(null); }
              }}
              onBlur={() => { if (draft !== null && timer.current) void commit(Number(draft)); }}
            />
          ) : shown}
          /{max}
        </span>
      )}
      <span className="team-view-hp-label" aria-hidden="true">PV</span>
      <span
        ref={track}
        className="team-view-hp-track"
        role={onSet ? undefined : "meter"}
        aria-label={onSet ? undefined : `PV : ${text}`}
        aria-valuemin={onSet ? undefined : 0}
        aria-valuemax={onSet ? undefined : max}
        aria-valuenow={onSet ? undefined : shown}
        onPointerDown={down}
        onPointerMove={moved}
        onPointerUp={up}
        onPointerCancel={() => { dragging.current = false; setPreview(null); }}
      >
        <span className={`team-view-hp-fill ${tone}`} style={{ width: `${share > 0 ? Math.max(3, Math.round(share * 100)) : 0}%` }} />
        {onSet && (
          <span
            className="team-view-hp-thumb"
            role="slider"
            tabIndex={0}
            aria-label={`Régler les PV ${ofName(label)}`}
            aria-valuemin={0}
            aria-valuemax={max}
            aria-valuenow={shown}
            aria-valuetext={`${text} PV`}
            style={{ left: `${share * 100}%` }}
            onKeyDown={keys}
          />
        )}
      </span>
      {onSet && !compact && (
        <span className="team-view-hp-steps">
          <button type="button" className="secondary" aria-label="Ajouter" title={`Ajouter ${step} PV`} disabled={busy || current >= max} onClick={() => stepBy(1)}>+</button>
          <button type="button" className="secondary" aria-label="Retirer" title={`Retirer ${step} PV`} disabled={busy || current <= 0} onClick={() => stepBy(-1)}>-</button>
          <input type="number" className="team-view-hp-step" min={1} aria-label={`Nombre de PV à ajouter ou retirer à ${label}`} placeholder="1" value={amount} onChange={(event) => setAmount(event.target.value)} />
        </span>
      )}
      {error && <span className="error" role="alert">{error}</span>}
    </span>
  );
}

function Sex({ member }: { member: TeamMember }) {
  const sex = member.pokemon.sex;
  return sex ? <span className={`team-view-sex-${sex}`} title={SEX_LABELS[sex]}>{sex === "m" ? "♂" : "♀"}</span> : null;
}

/** `small`: a reduced picture; `lazy`, in a long list: downloaded once it comes in sight. */
export function Art({ member, small = false, lazy = false }: { member: TeamMember; small?: boolean; lazy?: boolean }) {
  if (!member.entry) return <span className="pokemon-art-placeholder" aria-hidden="true">?</span>;
  return <PokemonArtwork pokemon={member.entry} variant={starterVariant(member.entry, member.pokemon.sex, member.pokemon.shiny)} thumbnail={small} lazy={lazy} interactive={false} />;
}

/**
 * An illustration, not cut in a circle, over a blurred halo from the colour of its first type (top left) to that of its
 * second (bottom right); what it holds at the bottom right; its status as a small icon at the top left, unless its large
 * label is written at the right of its talent (`status` false; demands of 28/12/2026). The halo stays out of the
 * illustration shown large after a click.
 */
export function ArtFrame({ member, className = "", status = true, children }: { member: TeamMember; className?: string; status?: boolean; children: ReactNode }) {
  return (
    <div className={`team-view-art${className ? ` ${className}` : ""}`} style={typeColors(member)}>
      <span className="team-view-halo" aria-hidden="true" />
      <div className="team-view-art-picture">{children}</div>
      <span className="team-view-art-layer">
        {status && member.status && <StatusIcon status={member.status} size="small" className="team-view-status-small" />}
        {member.held && <HeldBadge held={member.held} className="team-view-art-held" />}
      </span>
    </div>
  );
}

/**
 * Its talent and, at its right, the large label of its status (those of Écarlate et Violet) where the sheet has the
 * room (`beside`; demand of 28/12/2026). `children` takes the place of the label: the list a game master picks it in.
 */
export function TalentLine({ member, beside, className = "", children }: { member: TeamMember; beside: boolean; className?: string; children?: ReactNode }) {
  const label = children ?? (beside && member.status ? <StatusIcon status={member.status} size="large" className="status-beside" /> : null);
  if (!member.talent && !label) return null;
  return (
    <p className={`team-view-talent-line${className ? ` ${className}` : ""}`}>
      {member.talent && <span>Talent : <strong>{member.talent}</strong></span>}
      {label}
    </p>
  );
}

/** How strong a statistic is for its level: against a base of 150 at that level. */
function statRatio(stats: Stats, key: keyof Stats, level: number): number {
  return Math.min(1, stats[key] / Math.max(1, statsAtLevel([150, 150, 150, 150, 150, 150], level)[key]));
}

function statColor(ratio: number): string {
  return `hsl(${Math.round(ratio * 150)} 75% 45%)`;
}

/** The statistics as bars, red for the weakest to green for the strongest (Showdown, Bulbapedia). */
export function StatBars({ stats, level }: { stats: Stats; level: number }) {
  return (
    <dl className="team-view-stat-bars">
      {STAT_KEYS.map((key) => {
        const ratio = statRatio(stats, key, level);
        return (
          <div key={key} className="team-view-stat-bar">
            <dt title={statName(key, 0)}>{statName(key, 2)}</dt>
            <dd>
              <span className="team-view-stat-value">{stats[key]}</span>
              <span className="team-view-stat-track"><span style={{ width: `${Math.max(4, Math.round(ratio * 100))}%`, background: statColor(ratio) }} /></span>
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

/** The statistics as a radar (a hexagon), as in the summary of the games. */
export function StatHexagon({ stats, level }: { stats: Stats; level: number }) {
  const center = 100;
  const radius = 58;
  const point = (index: number, share: number): [number, number] => {
    const angle = -Math.PI / 2 + (index * Math.PI) / 3;
    return [center + Math.cos(angle) * radius * share, center + Math.sin(angle) * radius * share];
  };
  const ring = (share: number) => HEXAGON.map((_, index) => point(index, share).join(",")).join(" ");
  const shape = HEXAGON.map((key, index) => point(index, Math.max(0.08, statRatio(stats, key, level))).join(",")).join(" ");
  return (
    <svg className="team-view-hexagon" viewBox="0 0 200 200" role="img" aria-label={HEXAGON.map((key) => `${statName(key, 0)} ${stats[key]}`).join(", ")}>
      {[1, 2 / 3, 1 / 3].map((share) => <polygon key={share} points={ring(share)} className="team-view-hexagon-ring" />)}
      {HEXAGON.map((key, index) => {
        const [x, y] = point(index, 1);
        return <line key={key} x1={center} y1={center} x2={x} y2={y} className="team-view-hexagon-axis" />;
      })}
      <polygon points={shape} className="team-view-hexagon-shape" />
      {HEXAGON.map((key, index) => {
        const [x, y] = point(index, 1.36);
        return (
          <text key={key} x={x} y={y - 6} textAnchor="middle">
            <tspan className="team-view-hexagon-label">{statName(key, 2)}</tspan>
            <tspan x={x} dy="1.2em" className="team-view-hexagon-value">{stats[key]}</tspan>
          </text>
        );
      })}
    </svg>
  );
}

const STATS_VIEWS: ReadonlyArray<{ id: TeamStatsView; emoji: string; label: string }> = [
  { id: "tableau", emoji: "🔢", label: "tableau" },
  { id: "barres", emoji: "📊", label: "barres" },
  { id: "radar", emoji: "🕸️", label: "radar" },
];

/** Where the sheets are: those of the window of the PC have their own look (demand of 01/01/2027). */
export const SheetScope = createContext<"team" | "pc">("team");

/**
 * The statistics, with a button that goes from the table to the bars, then to the radar; its tooltip names the one
 * shown, not the next (demands of 28/12/2026). The table at first; the choice is the same for every sheet, and kept with
 * the settings of the account.
 */
export function StatsBlock({ stats, level }: { stats: Stats; level: number }) {
  const { teamStats, pcStats } = useUserData();
  const pc = useContext(SheetScope) === "pc";
  const view = pc ? pcStats : teamStats;
  const at = Math.max(0, STATS_VIEWS.findIndex((one) => one.id === view));
  const now = STATS_VIEWS[at];
  const next = STATS_VIEWS[(at + 1) % STATS_VIEWS.length];
  return (
    <div className="team-view-stats" data-view={view}>
      <button
        type="button"
        className="secondary team-view-stats-switch"
        aria-label={`Affichage des statistiques : ${now.label}`}
        title={`Affichage des statistiques : ${now.label}`}
        onClick={() => { if (pc) setPcSheets({ pcStats: next.id }); else setTeamStats(next.id); }}
      >
        {now.emoji}
      </button>
      {view === "tableau" && <StatsTable stats={stats} />}
      {view === "barres" && <StatBars stats={stats} level={level} />}
      {view === "radar" && <StatHexagon stats={stats} level={level} />}
    </div>
  );
}

function moveNumbers(name: string): { power: string | null; accuracy: string | null; tooltip: string } {
  const move = moveData(name);
  if (!move) return { power: null, accuracy: null, tooltip: name };
  const power = move.category === "Statut" ? null : move.power === null ? move.powerNote ?? "?" : move.power === 0 ? "—" : String(move.power);
  const accuracy = move.alwaysHits ? "—" : move.accuracy != null ? `${move.accuracy}\u00a0%` : move.accuracyNote ?? "?";
  const tooltip = [name, move.type ?? "type variable", ...(power === null ? [] : [`Puissance ${power}`]), move.category ?? "catégorie variable", `Précision ${accuracy}`, ...(move.effect ? [move.effect] : [])].join(" · ");
  return { power, accuracy, tooltip };
}

/** The move gets the bonus of the same type: one of the types of the Pokémon, or the Téra type of its trainer. */
function isStab(name: string, stab: readonly string[]): boolean {
  const type = moveData(name)?.type;
  return type !== null && type !== undefined && stab.includes(type);
}

/**
 * A move as a tile in the colour of its type (demands of 28/12/2026): towards lighter at its right when physical,
 * towards darker when special, plain for a status; a golden edge when it gets the bonus of the same type; after its
 * accuracy, its effect.
 */
export function MoveTile({ name, stab = [] }: { name: string; stab?: readonly string[] }) {
  const move = moveData(name);
  const type = move?.type ?? "Inconnu";
  const { power, accuracy, tooltip } = moveNumbers(name);
  const icon = move?.category ? CATEGORY_ICONS[move.category] : undefined;
  const golden = isStab(name, stab);
  return (
    <li
      className="team-view-move"
      data-category={move?.category ?? undefined}
      data-stab={golden || undefined}
      style={{ "--move-color": getTypeColor(type) } as CSSProperties}
      title={golden ? `${tooltip} · Bonus de même type (STAB)` : tooltip}
    >
      <TypeIcon type={type} round />
      <strong>{name}</strong>
      {/* « Puiss. » and « Préc. » go when the tile is narrow: the numbers stay, all is under the pointer. */}
      <span className="team-view-move-numbers">
        {power !== null && <><span className="team-view-long">Puiss. </span>{power}</>}
        {power !== null && accuracy !== null && " · "}
        {accuracy !== null && <><span className="team-view-long">Préc. </span>{accuracy}</>}
        {move?.effect && <>{" · "}<span className="team-view-move-effect">{move.effect}</span></>}
      </span>
      {icon && <img className="team-view-move-category" src={icon} alt={move!.category!} referrerPolicy="no-referrer" />}
    </li>
  );
}

/** The moves: four in a row, two by two, or one under the other, never three and one (demand of 28/12/2026). */
export function MoveList({ moves, stab, className = "" }: { moves: readonly string[]; stab: readonly string[]; className?: string }) {
  if (moves.length === 0) return <p className={`empty${className ? ` ${className}` : ""}`}>Aucune capacité : le tableur n'en donne pas encore à ce Pokémon.</p>;
  return (
    <div className={`team-view-moves-box${className ? ` ${className}` : ""}`}>
      <ul className="team-view-moves" data-count={moves.length}>{moves.map((name) => <MoveTile key={name} name={name} stab={stab} />)}</ul>
    </div>
  );
}

/** What the views may do, as the usual cards do. */
export interface TeamActions {
  master: boolean;
  /** Its player, or a game master of the table: « Modifier le Pokémon ». */
  mayChange: boolean;
  /** Those too choose what it holds, but its player while no game master is connected. */
  mayHold: boolean;
  editingId: string | null;
  onEdit: (pokemon: OwnedPokemon) => void;
  /** null: the viewer may not raise one Pokémon. */
  onLevelUp: ((pokemon: OwnedPokemon) => void) | null;
  /** null: the viewer may not change the HP. */
  onSetHp: ((pokemon: OwnedPokemon, hp: number | null) => Promise<void>) | null;
  onHold: (pokemon: OwnedPokemon, item: string | null) => void;
  holdable: ReadonlyArray<{ item: string; quantity: number }>;
  items: ItemsData | null;
  emojiButtons: boolean;
  /** null: the viewer may not change the order of the team. */
  onReorder: ((order: string[]) => void | Promise<void>) | null;
  busy: boolean;
}

function LevelLine({ member, actions, text = `Niv. ${member.pokemon.level}` }: { member: TeamMember; actions: TeamActions; text?: string }) {
  return (
    <span className="team-view-level">
      {text}
      {actions.onLevelUp && member.pokemon.level < 1000 && (
        <LevelUpButton label={member.name} level={member.pokemon.level} disabled={actions.busy} onLevelUp={() => actions.onLevelUp!(member.pokemon)} />
      )}
    </span>
  );
}

function HeldLine({ member, actions, label = true }: { member: TeamMember; actions: TeamActions; label?: boolean }) {
  const may = actions.mayHold && (actions.holdable.length > 0 || member.held !== null);
  if (!member.held && !may) return label ? <span className="team-view-held-line">Objet : —</span> : <span className="team-view-held-line">—</span>;
  return (
    <span className="team-view-held-line">
      {label && "Objet : "}
      {member.held ? <strong title={member.held.effect || undefined}>{member.held.emoji} {member.held.name}</strong> : "—"}
      {may && <HoldSelect label={member.name} held={member.held?.name ?? null} holdable={actions.holdable} items={actions.items} emoji={actions.emojiButtons} onHold={(item) => actions.onHold(member.pokemon, item)} />}
    </span>
  );
}

/** « Modifier le Pokémon », always at the top right of what shows the Pokémon; a sheet and its pencil where it is narrow. */
function EditButton({ member, actions, compact }: { member: TeamMember; actions: TeamActions; compact: boolean }) {
  if (!actions.mayChange) return null;
  return <EditPokemonButton compact={compact} onEdit={() => actions.onEdit(member.pokemon)} />;
}

/** What a sheet takes to be dragged in the team, without the node (each sheet also measures itself). */
function dragProps(drag: DragBinding | undefined): Omit<DragBinding, "ref"> | Record<string, never> {
  if (!drag) return {};
  const { ref: _ref, ...rest } = drag;
  return rest;
}

/** All of one Pokémon as the summary of the games; its own width chooses how its parts are laid. */
function Summary({ member, actions, drag }: { member: TeamMember; actions: TeamActions; drag?: DragBinding }) {
  const node = useRef<HTMLElement | null>(null);
  const facts = useRef<HTMLDivElement>(null);
  const width = useWidth(node);
  const room = useWidth(facts);
  const size = width === 0 || width > 600 ? "wide" : width > 380 ? "medium" : "narrow";
  const beside = room === 0 || room >= 250;
  return (
    <section
      ref={(element) => { node.current = element; drag?.ref(element); }}
      className="team-view-summary"
      data-size={size}
      style={typeColors(member)}
      aria-label={`Résumé : ${member.name}`}
      {...dragProps(drag)}
    >
      {drag && actions.onReorder && <DragGrip />}
      <header className="team-view-summary-head">
        <h3>{member.entry?.emoji} {member.name} <Sex member={member} />{member.pokemon.shiny && <span title="Chromatique"> ✨</span>}</h3>
        <LevelLine member={member} actions={actions} />
        <EditButton member={member} actions={actions} compact={width > 0 && width < 520} />
      </header>
      <ArtFrame member={member} className="team-view-summary-art held-wide" status={!beside}><Art member={member} /></ArtFrame>
      <div className="team-view-summary-facts" ref={facts}>
        <p className="team-view-types">{member.types.map((type) => <TypeIcon key={type} type={type} />)}</p>
        {member.name !== member.species && <p>Espèce : {member.species}</p>}
        <p><HpLine member={member} onSet={actions.onSetHp ? (hp) => actions.onSetHp!(member.pokemon, hp) : null} /></p>
        <TalentLine member={member} beside={beside} />
        <p><HeldLine member={member} actions={actions} /></p>
        {member.showMatchups && <Matchups types={member.types} master={actions.master} />}
      </div>
      {member.showStats && member.stats && <div className="team-view-summary-stats"><StatsBlock stats={member.stats} level={member.pokemon.level} /></div>}
      <MoveList moves={member.pokemon.moves} stab={member.stab} className="team-view-summary-moves" />
    </section>
  );
}

/** The card of a Pokémon (views B, C and D), only to be read: as that of the sheet of its trainer, without what changes it. */
function ReadCard({ member, master }: { member: TeamMember; master: boolean }) {
  const facts = useRef<HTMLDivElement>(null);
  const room = useWidth(facts);
  const beside = room === 0 || room >= 250;
  return (
    <article className="team-card team-view-card" aria-label={member.name} style={typeColors(member)}>
      <div className="team-card-head">
        <h3>{member.entry?.emoji} {member.name}{member.name !== member.species && <small> ({member.species})</small>} <Sex member={member} />{member.pokemon.shiny && <span title="Chromatique"> ✨</span>}</h3>
        <p className="team-card-line">
          <span className="team-card-level">Niv. {member.pokemon.level}</span>
          <span className="team-card-types">{member.types.map((type) => <TypeIcon key={type} type={type} />)}</span>
        </p>
      </div>
      <div className="team-view-card-top">
        <ArtFrame member={member} className="team-view-card-art" status={!beside}><Art member={member} /></ArtFrame>
        <div className="team-view-card-facts" ref={facts}>
          <HpLine member={member} />
          <TalentLine member={member} beside={beside} className="team-card-line" />
          {member.held && <p className="team-card-line team-card-held"><span title={member.held.effect || undefined}>Tient : {member.held.emoji} {member.held.name}</span></p>}
          {member.showMatchups && <Matchups types={member.types} master={master} />}
        </div>
      </div>
      {member.showStats && member.stats && <StatsBlock stats={member.stats} level={member.pokemon.level} />}
      <MoveList moves={member.pokemon.moves} stab={member.stab} />
    </article>
  );
}

const none = () => undefined;
const unmoved: DragBinding = { ref: none, onPointerDown: none, onClickCapture: none };
const readOnly = (master: boolean): TeamActions => ({
  master, mayChange: false, mayHold: false, editingId: null, onEdit: none, onLevelUp: null, onSetHp: null, onHold: none, holdable: [], items: null,
  emojiButtons: true, onReorder: null, busy: false,
});

/** One Pokémon in one of the views, only to be read; the table is for several (`MembersTable`). */
export function MemberSheet({ view, member, master }: { view: Exclude<TeamCardLayout, "tableau">; member: TeamMember; master: boolean }) {
  const layout = cardLayout(view);
  if (layout) return <div className={`team-view-single team-cards-${layout}`}><ReadCard member={member} master={master} /></div>;
  return view === "jeu" ? <Summary member={member} actions={readOnly(master)} /> : <Sheet member={member} actions={readOnly(master)} />;
}

/** Pokémon compared in the table, only to be read. */
export function MembersTable({ members, master }: { members: TeamMember[]; master: boolean }) {
  return <TableView members={members} bind={() => unmoved} actions={readOnly(master)} cardOf={() => null} />;
}

/**
 * All of one Pokémon as a dense sheet. Wide, nothing is wasted (demand of 28/12/2026): who it is on one line,
 * its HP, its weaknesses, resistances and immunities on one line, its moves and its statistics beside.
 */
function Sheet({ member, actions, drag }: { member: TeamMember; actions: TeamActions; drag?: DragBinding }) {
  const node = useRef<HTMLElement | null>(null);
  const width = useWidth(node);
  const stats = member.showStats ? member.stats : null;
  // Two columns beside the illustration, then three once the sheet is wide; with the statistics, later: their column
  // must keep the room to write their names (measured: narrower, they would be cut to their initials).
  const [medium, large] = stats ? [840, 1560] : [640, 1040];
  const size = width === 0 || width >= large ? "large" : width >= medium ? "medium" : "small";
  const beside = size !== "small";
  return (
    <article
      ref={(element) => { node.current = element; drag?.ref(element); }}
      className="team-view-sheet"
      data-size={size}
      data-stats={stats ? undefined : "none"}
      style={typeColors(member)}
      aria-label={member.name}
      {...dragProps(drag)}
    >
      {drag && actions.onReorder && <DragGrip />}
      <EditButton member={member} actions={actions} compact={width > 0 && width < 700} />
      <ArtFrame member={member} className="team-view-sheet-art held-wide" status={!beside}><Art member={member} /></ArtFrame>
      <div className="team-view-sheet-head">
        <h3>{member.entry?.emoji} {member.name} <Sex member={member} />{member.pokemon.shiny && <span title="Chromatique"> ✨</span>}{member.name !== member.species && <small> ({member.species})</small>}</h3>
        <LevelLine member={member} actions={actions} />
        <span className="team-view-types">{member.types.map((type) => <TypeIcon key={type} type={type} />)}</span>
        <TalentLine member={member} beside={beside} />
        <HeldLine member={member} actions={actions} />
      </div>
      <div className="team-view-sheet-hp"><HpLine member={member} onSet={actions.onSetHp ? (hp) => actions.onSetHp!(member.pokemon, hp) : null} /></div>
      {member.showMatchups && <Matchups types={member.types} master={actions.master} className="team-view-sheet-matchups matchups-line" />}
      <MoveList moves={member.pokemon.moves} stab={member.stab} className="team-view-sheet-moves" />
      {stats && <div className="team-view-sheet-stats"><StatsBlock stats={stats} level={member.pokemon.level} /></div>}
    </article>
  );
}

/** A small illustration with its halo and what it holds (bottom right). */
function SmallArt({ member }: { member: TeamMember }) {
  return (
    <span className="team-view-small-art" style={typeColors(member)}>
      <span className="team-view-halo" aria-hidden="true" />
      <Art member={member} small />
      {member.held && <HeldBadge held={member.held} className="team-view-small-held" />}
    </span>
  );
}

/**
 * A Pokémon as a small tile: its illustration with its status, its level and what it holds, its name, its HP. In the
 * strips, the level in a yellow star, or « Niv. 12 » written under the name in the column (choice of 29/12/2026); in the
 * PC, with its species under a nickname, and its types.
 */
export function MemberTile({ member, pressed, onClick, strip = "ligne", details = false, lazy = false, drag }: {
  member: TeamMember;
  pressed: boolean;
  onClick: () => void;
  strip?: "ligne" | "colonne" | "pastilles";
  details?: boolean;
  lazy?: boolean;
  drag?: DragBinding;
}) {
  const { level } = member.pokemon;
  const share = member.hp ? hpShare(member) ?? 1 : null;
  const style = { ...typeColors(member), "--hp": share ?? 1, "--hp-color": share === null ? "var(--type-1)" : HP_COLORS[hpTone(share)] } as CSSProperties;
  const nicknamed = member.name !== member.species;
  return (
    <button
      type="button"
      className="team-view-tile"
      aria-pressed={pressed}
      title={`${member.name}${nicknamed ? ` (${member.species})` : ""}, niv. ${level}${member.hpWords ? ` · PV : ${member.hpWords}` : ""}${member.held ? ` · tient ${member.held.name}` : ""}`}
      style={style}
      onClick={onClick}
      {...drag}
    >
      <span className="team-view-tile-art">
        <span className="team-view-halo" aria-hidden="true" />
        {strip === "pastilles" && <span className="team-view-tile-ring" aria-hidden="true" />}
        <Art member={member} small lazy={lazy} />
        {member.status && <StatusIcon status={member.status} size="small" className="team-view-tile-status" />}
        {/* The level at the top right, what it holds at the bottom right (demand of 28/12/2026). */}
        {strip !== "colonne" && <span className="team-view-tile-level" data-digits={String(level).length}>{level}</span>}
        {member.held && <HeldBadge held={member.held} className="team-view-tile-held" />}
      </span>
      <span className="team-view-tile-name">{member.name}</span>
      {details && nicknamed && <span className="team-view-tile-species">{member.species}</span>}
      {details && <span className="team-view-types">{member.types.map((type) => <TypeIcon key={type} type={type} round />)}</span>}
      {strip === "colonne" && <span className="team-view-tile-level-text"><span className="team-view-tile-niv">Niv. </span>{level}</span>}
      {strip !== "pastilles" && share !== null && <span className="team-view-tile-hp" aria-hidden="true"><span style={{ width: `${Math.max(3, Math.round(share * 100))}%` }} /></span>}
    </button>
  );
}

interface StripProps {
  strip: Exclude<TeamStrip, "aucun">;
  members: TeamMember[];
  at: number;
  onAt: (id: string) => void;
  bind: (id: string) => DragBinding;
}

/** The strip: the six slots of the team of the games, or six small tiles (a line, a column, round portraits). */
function Strip({ strip, members, at, onAt, bind }: StripProps) {
  if (strip === "jeu") {
    return (
      <ol className="team-view-party-slots" aria-label="Équipe">
        {members.map((member, index) => (
          <li key={member.pokemon.id}>
            <button type="button" className="team-view-slot" aria-pressed={index === at} style={typeColors(member)} onClick={() => onAt(member.pokemon.id)} {...bind(member.pokemon.id)}>
              <SmallArt member={member} />
              <span className="team-view-slot-text">
                <span className="team-view-slot-name"><strong>{member.name}</strong> <Sex member={member} /></span>
                <span className="team-view-slot-level">
                  Niv. {member.pokemon.level}
                  {/* The label of its status at the right of its level (demand of 29/12/2026). */}
                  {member.status && <StatusIcon status={member.status} size="large" />}
                </span>
                <HpLine member={member} />
              </span>
            </button>
          </li>
        ))}
      </ol>
    );
  }
  return (
    <ol className="team-view-strip" aria-label="Équipe">
      {members.map((member, index) => (
        <li key={member.pokemon.id}>
          <MemberTile member={member} pressed={index === at} strip={strip} onClick={() => onAt(member.pokemon.id)} drag={bind(member.pokemon.id)} />
        </li>
      ))}
    </ol>
  );
}

function TableView({ members, bind, actions, cardOf }: { members: TeamMember[]; bind: (id: string) => DragBinding; actions: TeamActions; cardOf: (pokemon: OwnedPokemon) => ReactNode }) {
  const showStats = members.some((member) => member.showStats && member.stats);
  const showMatchups = members.some((member) => member.showMatchups);
  const columns = 7 + (showStats ? 5 : 0) + (showMatchups ? 1 : 0) + (actions.onReorder ? 1 : 0) + (actions.mayChange ? 1 : 0);
  return (
    <div className="team-view-table-wrap">
      <table className="team-view-table">
        <thead>
          <tr>
            {actions.onReorder && <th scope="col"><span className="visually-hidden">Ordre</span></th>}
            <th scope="col">Pokémon</th><th scope="col">Niv.</th><th scope="col">Types</th><th scope="col">PV</th>
            {showStats && STAT_KEYS.slice(1).map((key) => <th key={key} scope="col" title={statName(key, 0)}>{statName(key, 2)}</th>)}
            <th scope="col">Talent</th><th scope="col">Objet</th>
            {showMatchups && <th scope="col">Faiblesses…</th>}
            <th scope="col">Capacités</th>
            {actions.mayChange && <th scope="col" className="team-view-edit-head"><span className="visually-hidden">Modifier</span></th>}
          </tr>
        </thead>
        <tbody>
          {members.map((member) => (
            <TableRows key={member.pokemon.id} member={member} actions={actions} bind={bind} showStats={showStats} showMatchups={showMatchups} columns={columns} cardOf={cardOf} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TableRows({ member, actions, bind, showStats, showMatchups, columns, cardOf }: {
  member: TeamMember; actions: TeamActions; bind: (id: string) => DragBinding; showStats: boolean; showMatchups: boolean; columns: number;
  cardOf: (pokemon: OwnedPokemon) => ReactNode;
}) {
  const binding = bind(member.pokemon.id);
  return (
    <>
      <tr style={typeColors(member)} ref={binding.ref} onPointerDown={binding.onPointerDown} onClickCapture={binding.onClickCapture} data-dragging={binding["data-dragging"]}>
        {actions.onReorder && <td className="team-view-grip-cell"><DragGrip /></td>}
        <th scope="row">
          <span className="team-view-table-who">
            <span className="team-view-table-art"><Art member={member} small /></span>
            <span><strong>{member.name}</strong> <Sex member={member} />{member.status && <> <StatusIcon status={member.status} size="small" /></>}</span>
          </span>
        </th>
        <td className="num"><LevelLine member={member} actions={actions} text={String(member.pokemon.level)} /></td>
        <td><span className="team-view-types">{member.types.map((type) => <TypeIcon key={type} type={type} round />)}</span></td>
        <td><HpLine member={member} onSet={actions.onSetHp ? (hp) => actions.onSetHp!(member.pokemon, hp) : null} /></td>
        {showStats && STAT_KEYS.slice(1).map((key) => (
          <td key={key} className="num team-view-heat" style={member.stats && member.showStats ? { "--heat": statRatio(member.stats, key, member.pokemon.level) } as CSSProperties : undefined}>
            {member.stats && member.showStats ? member.stats[key] : "?"}
          </td>
        ))}
        <td>{member.talent ?? "—"}</td>
        <td><HeldLine member={member} actions={actions} label={false} /></td>
        {showMatchups && <td>{member.showMatchups ? <Matchups types={member.types} master={actions.master} className="matchups-inline" /> : "—"}</td>}
        <td>
          <ul className="team-view-chips">
            {member.pokemon.moves.map((name) => {
              const move = moveData(name);
              return (
                <li key={name} data-category={move?.category ?? undefined} data-stab={isStab(name, member.stab) || undefined} style={{ "--move-color": getTypeColor(move?.type ?? "Inconnu") } as CSSProperties} title={moveNumbers(name).tooltip}>{name}</li>
              );
            })}
          </ul>
        </td>
        {/* At the right end of its line, as at the top right of a sheet; a sheet and its pencil, to keep the line low. It stays in
            sight at the right of the table while the table is wider than its place (CSS). */}
        {actions.mayChange && <td className="team-view-edit-cell"><EditButton member={member} actions={actions} compact /></td>}
      </tr>
      {actions.editingId === member.pokemon.id && (
        <tr className="team-view-table-editing"><td colSpan={columns}>{cardOf(member.pokemon)}</td></tr>
      )}
    </>
  );
}

/**
 * The team in the view and with the strip chosen. Without a strip, every sheet, one after the other; with one, the strip
 * and the sheet of the Pokémon chosen in it.
 */
export function TeamView({ view, strip, members, cardOf, actions }: {
  view: TeamCardLayout;
  strip: TeamStrip;
  members: TeamMember[];
  /** The card of a Pokémon: the views B, C and D, and what changes a Pokémon in the others. */
  cardOf: (pokemon: OwnedPokemon, drag?: DragBinding) => ReactNode;
  actions: TeamActions;
}) {
  const [chosen, setChosen] = useState<string | null>(null);
  const { order, bind } = useDragOrder(members.map((member) => member.pokemon.id), actions.onReorder !== null, (next) => actions.onReorder?.(next));
  if (members.length === 0) return null;
  const ordered = order.map((id) => members.find((member) => member.pokemon.id === id)!).filter(Boolean);
  const layout = cardLayout(view);
  if (layout && strip === "aucun") {
    return <div className={`team-grid team-cards-${layout}`}>{ordered.map((member) => cardOf(member.pokemon, bind(member.pokemon.id)))}</div>;
  }
  // The Pokémon chosen stays chosen when the order changes; one being changed is shown.
  const wanted = actions.editingId ?? chosen;
  const at = Math.max(0, ordered.findIndex((member) => member.pokemon.id === wanted));
  /** One Pokémon as the view draws it; its card in the views B, C and D, and in the others while it is changed. */
  const sheetOf = (member: TeamMember, drag?: DragBinding) => {
    if (layout) return <div key={member.pokemon.id} className={`team-view-single team-cards-${layout}`}>{cardOf(member.pokemon)}</div>;
    if (actions.editingId === member.pokemon.id) return <div key={member.pokemon.id} className="team-view-single">{cardOf(member.pokemon)}</div>;
    return view === "jeu"
      ? <Summary key={member.pokemon.id} member={member} actions={actions} drag={drag} />
      : <Sheet key={member.pokemon.id} member={member} actions={actions} drag={drag} />;
  };
  return (
    <div className="team-view">
      {view === "tableau" ? (
        <TableView members={ordered} bind={bind} actions={actions} cardOf={cardOf} />
      ) : strip === "aucun" ? (
        <div className="team-view-list">{ordered.map((member) => sheetOf(member, bind(member.pokemon.id)))}</div>
      ) : (
        <div className={`team-view-strip-wrap strip-${strip}`}>
          <Strip strip={strip} members={ordered} at={at} onAt={setChosen} bind={bind} />
          <div className="team-view-strip-card">{sheetOf(ordered[at])}</div>
        </div>
      )}
    </div>
  );
}

/** The list that chooses how the Pokémon of the window of the PC show, whatever the sheets do. */
export function PcViewChoice() {
  const { pcCard } = useUserData();
  return (
    <select className="team-view-choice" aria-label="Disposition des fiches du PC" title="Disposition des fiches du PC" value={pcCard} onChange={(event) => setPcSheets({ pcCard: event.target.value as TeamCardLayout })}>
      {TEAM_VIEWS.map((one) => <option key={one.id} value={one.id}>{one.emoji} {one.label}</option>)}
    </select>
  );
}

/** The two lists that choose how the team shows: the view, then the strip (every view but the table). */
export function TeamViewChoice() {
  const { teamCard, teamStrip } = useUserData();
  return (
    <>
      <select className="team-view-choice" aria-label="Disposition des fiches" title="Disposition des fiches" value={teamCard} onChange={(event) => setTeamCard(event.target.value as TeamCardLayout)}>
        {TEAM_VIEWS.map((one) => <option key={one.id} value={one.id}>{one.emoji} {one.label}</option>)}
      </select>
      {teamCard !== "tableau" && (
        <select className="team-view-choice" aria-label="Bandeau de l'équipe" title="Bandeau de l'équipe" value={teamStrip} onChange={(event) => setTeamStrip(event.target.value as TeamStrip)}>
          {TEAM_STRIPS.map((one) => <option key={one.id} value={one.id}>{one.label}</option>)}
        </select>
      )}
    </>
  );
}
