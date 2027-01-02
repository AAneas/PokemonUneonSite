/**
 * A fight of the table on the screen of each of its members (order of the V0, step 2; migration 0018): the player of a
 * character who fights chooses there what its Pokémon do, the others watch it live (questionnaire 89). The browser of the
 * game master plays the fight (TableBattle, ArenaDuels); this page only shows what the base lets its reader see of it (the
 * HP by expertise, the types of an opponent by the Pokédex of the character) and sends their choice. Nothing of the dice.
 *
 * It is read every few seconds while a fight goes on, then when the journal of the table says that something happened.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { FacingArtwork } from "../components/FacingArtwork";
import { getTypeColor, TypeIcon } from "../components/TypeIcon";
import { usePokemonEntries } from "../characters/pokemonInfo";
import type { GameAdapter } from "../data/gameAdapter";
import { BATTLE_MOVED_ON, RpcError } from "../data/rpc";
import { HP_TONES, SEX_LABELS } from "../domain/character";
import { choiceText, cleanChoice, encountersOf, type ActorOrders, type FightOrders, type MoveOrder, type PlayerChoice, type SeenBattle, type SeenFighter } from "../domain/combat/sharedBattle";
import { listed, ofName } from "../domain/words";
import { showBattleOf } from "../liveBattles";
import { log } from "../logger";
import { FIGHT_POLL_MS, QUIET_POLL_MS, repeat, type Repeated } from "../polling";
import type { SharedBattle } from "../types";
import type { PokemonEntry } from "../types/pokemon";
import { NO_DRAFT, answers, composed, draftOf, effectText, enteringOf, moveOf, playingOf, targetsOf, type Draft, type PokemonDraft } from "./playerDraft";
import "./combat.css";
import "./playerBattle.css";

const SEX_SIGNS = { m: "♂", f: "♀" } as const;
const PLACES: Partial<Record<SeenFighter["place"], string>> = { ko: "K.O.", parti: "A quitté le combat", capturé: "Capturé" };

/** A fight whose content was read. */
type ReadBattle = SharedBattle & { shown: SeenBattle };

/** Those going on first, then the last that ended; those of the reader before the others. */
const readable = (battles: readonly SharedBattle[]): ReadBattle[] => battles.filter((one): one is ReadBattle => one.shown !== undefined).reverse()
  .sort((a, b) => Number(a.ended) - Number(b.ended) || Number(b.mine.length > 0) - Number(a.mine.length > 0));

/**
 * The fight on the screen after a reading: the one that was stays, its end included, until the reader picks another. A
 * fight that has just started is followed, unless the reader is in the middle of theirs.
 */
function followed(battles: readonly ReadBattle[], onScreen: string, known: ReadonlySet<string>): string {
  const current = battles.find((one) => one.id === onScreen);
  const started = battles.filter((one) => !one.ended && !known.has(one.id));
  const own = started.find((one) => one.mine.length > 0);
  if (current && !current.ended && (current.mine.length > 0 || !own)) return current.id;
  return (own ?? started[0] ?? current ?? battles[0])?.id ?? "";
}
/** A choice of the reader is awaited there. */
const awaits = (one: ReadBattle) => !one.ended && one.mine.some((character) => one.shown.waits.includes(character) && !one.chosen.includes(character) && !one.balls.includes(character));

/** The HP as this reader may know them: in numbers, as a bar, or in words. */
function hpText(one: SeenFighter): string {
  if (one.hp !== undefined && one.maxHp !== undefined) return `PV ${one.hp} / ${one.maxHp}`;
  return one.word ?? "";
}

function Card({ one, entry, trainer, master }: { one: SeenFighter; entry: PokemonEntry | undefined; trainer?: string; master: boolean }) {
  const place = PLACES[one.place];
  const text = hpText(one);
  const tags = [
    ...(one.tera ? [{ label: `💎 Téra ${one.tera}`, tone: "is-changed" }] : []), ...(one.mega ? [{ label: "🧬 Méga", tone: "is-changed" }] : []),
    ...one.stages.map((label) => ({ label, tone: label.includes("+") ? "is-up" : "is-down" })), ...one.tags.map((label) => ({ label, tone: "" })),
  ];
  return (
    <article className={`combat-fighter player-fighter${place ? " is-out" : ""}`} aria-label={one.name}>
      <div className={`combat-art-wrap${one.tera ? " is-tera" : ""}`} style={one.tera ? { "--tera-color": getTypeColor(one.tera) } as React.CSSProperties : undefined}>
        {one.tera && <span className="combat-tera-crystal" aria-hidden="true" />}
        {entry && <FacingArtwork pokemon={entry} side={one.side} className="combat-art" size={128} />}
      </div>
      <h3>
        {one.name}{" "}
        <small>Nv {one.level}{one.sex && <> <span role="img" aria-label={SEX_LABELS[one.sex]} title={SEX_LABELS[one.sex]}>{SEX_SIGNS[one.sex]}</span></>}</small>
      </h3>
      {trainer && <p className="combat-trainer">{trainer}</p>}
      {one.types ? (
        <p className="combat-types">{one.types.map((type) => <TypeIcon key={type} type={type} isMaster={master} />)}</p>
      ) : <p className="combat-note" title="Ce Pokémon n'est pas encore dans le Pokédex de votre personnage">Types inconnus</p>}
      {one.hp !== undefined && <progress className="combat-hp" max={one.maxHp} value={one.hp} aria-label={`PV ${ofName(one.name)}`} />}
      {one.percent !== undefined && <progress className="combat-hp" max={100} value={one.percent} aria-label={`PV ${ofName(one.name)}`} />}
      {(text || place || one.statuses.length > 0) && (
        <p className="combat-hp-text">
          {text && <span className={one.word ? `player-hp-word is-${HP_TONES[one.word] ?? "good"}` : undefined}>{text}</span>}
          {[...(place && place !== one.word ? [place] : []), ...one.statuses].map((label) => <span key={label}>{text || label !== place ? " · " : ""}<strong>{label}</strong></span>)}
        </p>
      )}
      {tags.length > 0 && (
        <ul className="combat-tags" aria-label={`État ${ofName(one.name)}`}>
          {tags.map(({ label, tone }) => <li key={label} className={`combat-tag ${tone}`}>{label}</li>)}
        </ul>
      )}
    </article>
  );
}

/** The Pokémon of a side that are not on the field: in reserve, K.O., gone. */
function Bench({ side, fighters }: { side: SeenFighter["side"]; fighters: readonly SeenFighter[] }) {
  if (fighters.length === 0) return null;
  return (
    <ul className="player-bench" aria-label={side === "joueurs" ? "Autres Pokémon des joueurs" : "Autres Pokémon adverses"}>
      {fighters.map((one) => (
        <li key={one.id} className={PLACES[one.place] ? "is-out" : undefined}>
          {one.name} <small>Nv {one.level} · {[PLACES[one.place] ?? (hpText(one) || "En réserve"), ...one.statuses].join(" · ")}</small>
        </li>
      ))}
    </ul>
  );
}

/** What a character does now, for its player to choose. */
function ChoicePanel({ battle, name, orders, choice, ball, master, busy, onChoose, onBall }: {
  battle: ReadBattle;
  name: string;
  orders: FightOrders;
  /** What was already validated for this step. */
  choice?: PlayerChoice;
  /** A Ball is ready for this turn. */
  ball: boolean;
  master: boolean;
  busy: boolean;
  /** null: what was validated is taken back. */
  onChoose: (choice: PlayerChoice | null) => void;
  /** Shows the encounter, where a Ball is made ready. */
  onBall: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(NO_DRAFT);
  const { fighters } = battle.shown;
  const nameOf = (id: string) => fighters.find((one) => one.id === id)?.name ?? "?";
  const orderOf = (id: string) => orders.actors?.flatMap((actor) => [actor, ...actor.reserve]).find((one) => one.id === id);
  const describe = (one: PlayerChoice) => choiceText(one, { nameOf, moveOf: (id, index) => orderOf(id)?.moves.find((move) => move.index === index)?.name, leave: orders.leave });
  const play = (id: string, change: PokemonDraft) => setDraft((now) => ({ ...now, plays: { ...now.plays, [id]: { ...now.plays[id], ...change } } }));
  const standing = choice !== undefined && answers(orders, choice) ? choice : undefined;

  if (ball && orders.asks === "action") {
    return <p role="status">🎯 Votre Ball est prête : elle tient lieu de tour. Pour faire autre chose, retirez-la de la rencontre, plus bas.</p>;
  }
  if (standing) {
    return (
      <div className="player-chosen">
        <p role="status">{standing.leave ? `${describe(standing).replace("demande", "Vous demandez")} : le meneur accepte ou refuse.` : `✅ ${describe(standing)}`}</p>
        <button className="secondary" type="button" disabled={busy} onClick={() => { if (draft === NO_DRAFT) setDraft(draftOf(standing)); onChoose(null); }}>Changer mon choix</button>
      </div>
    );
  }
  if (orders.asks === "rien" && !orders.items) return orders.why ? <p className="combat-note">{orders.why}</p> : null;

  const { choice: answer, missing } = composed(orders, draft);
  const entering = enteringOf(orders, draft);
  const benchText = (id: string) => {
    const one = fighters.find((fighter) => fighter.id === id);
    return one ? [`Nv ${one.level}`, hpText(one), ...one.statuses].filter(Boolean).join(" · ") : "";
  };

  function movePicker(actor: ActorOrders) {
    const playing = playingOf(actor, draft);
    const chosen = draft.plays[playing.id] ?? {};
    const move = moveOf(playing, chosen.move);
    const targets = targetsOf(move, chosen.targets);
    const among = move?.among ?? [];
    const most = Math.min(move?.upTo ?? 0, among.length);
    const sideOf = (id: string) => (fighters.find((one) => one.id === id)?.side === "joueurs" ? " (allié)" : "");
    const moveButton = (one: MoveOrder) => {
      const effect = one.refusal ? "" : effectText(one, battle.shown, master);
      return (
        <button
          key={one.index} type="button" className="secondary" aria-pressed={move?.index === one.index} disabled={Boolean(one.refusal)}
          title={one.refusal ? `${one.refusal} empêche ${playing.name} de l'utiliser ce tour.` : one.text} onClick={() => play(playing.id, { move: one.index })}
        >
          {one.name} <small>{one.line}</small>
          {effect && <small className="player-effect">{effect}</small>}
          {one.refusal && <small className="combat-move-refused">Bloquée par {one.refusal}</small>}
        </button>
      );
    };
    return (
      <fieldset key={actor.id}>
        <legend>{playing.name}</legend>
        {(actor.reserve.length > 0 || actor.stays) && (
          <label className="player-swap">Pokémon qui joue
            <select
              value={playing.id === actor.id ? "" : playing.id} disabled={actor.reserve.length === 0}
              onChange={(event) => setDraft((now) => ({ ...now, swaps: { ...now.swaps, [actor.id]: event.target.value } }))}
            >
              <option value="">{actor.name} (sur le terrain)</option>
              {actor.reserve.map((one) => <option key={one.id} value={one.id}>🔄 {one.name} · {benchText(one.id)}</option>)}
            </select>
          </label>
        )}
        {actor.stays && <p className="combat-note">{actor.stays}</p>}
        {playing.held && <p className="combat-note">{playing.held}</p>}
        {playing.note && <p className="combat-note">{playing.note}</p>}
        {playing.moves.length > 0 && <div className="combat-move-buttons">{playing.moves.map(moveButton)}</div>}
        {move?.text && <p className="combat-note combat-move-text"><strong>{move.name}</strong> : {move.text}</p>}
        {most === 1 && among.length > 1 && (
          <label>Cible
            <select aria-label={`Cible ${ofName(playing.name)}`} value={targets[0]} onChange={(event) => play(playing.id, { targets: [event.target.value] })}>
              {among.map((id) => <option key={id} value={id}>{nameOf(id)}{sideOf(id)}</option>)}
            </select>
          </label>
        )}
        {most > 1 && (
          <div className="combat-targets" role="group" aria-label={`Cibles ${ofName(playing.name)}`}>
            <span>Cibles ({most} au plus{move?.split ? ", la puissance est partagée entre elles" : ""})</span>
            {among.map((id) => {
              const aimed = targets.includes(id);
              return (
                <label className="combat-check" key={id}>
                  <input
                    type="checkbox" checked={aimed} disabled={aimed ? targets.length === 1 : targets.length >= most}
                    onChange={() => play(playing.id, { targets: aimed ? targets.filter((other) => other !== id) : [...targets, id] })}
                  />
                  {nameOf(id)}{sideOf(id)}
                </label>
              );
            })}
          </div>
        )}
        {playing.bets && (
          <label>Pari (confusion)
            <select value={chosen.bet ?? "impair"} onChange={(event) => play(playing.id, { bet: event.target.value as "pair" | "impair" })}>
              <option value="impair">Impair</option>
              <option value="pair">Pair</option>
            </select>
          </label>
        )}
        {!playing.held && (playing.tera || playing.mega) && (
          <div className="combat-transform" role="group" aria-label={`Bracelet ${ofName(playing.name)}`}>
            {playing.tera && (
              <span className="combat-transform-part" title={playing.tera.refusal}>
                <label className="combat-check">
                  <input
                    type="checkbox" checked={chosen.tera !== undefined && !playing.tera.refusal} disabled={Boolean(playing.tera.refusal)}
                    onChange={(event) => play(playing.id, { tera: event.target.checked ? playing.tera!.types[0] : undefined })}
                  /> 💎 Téracristalliser{playing.tera.types.length === 1 ? ` (${playing.tera.types[0]})` : ""}
                </label>
                {playing.tera.types.length > 1 && chosen.tera !== undefined && !playing.tera.refusal && (
                  <select aria-label={`Type Téra ${ofName(playing.name)}`} value={chosen.tera} onChange={(event) => play(playing.id, { tera: event.target.value })}>
                    {playing.tera.types.map((type) => <option key={type} value={type}>{type}</option>)}
                  </select>
                )}
              </span>
            )}
            {playing.mega && (
              <span className="combat-transform-part" title={playing.mega.refusal}>
                <label className="combat-check">
                  <input
                    type="checkbox" checked={chosen.mega !== undefined && !playing.mega.refusal} disabled={Boolean(playing.mega.refusal)}
                    onChange={(event) => play(playing.id, { mega: event.target.checked ? playing.mega!.forms[0]?.id ?? "" : undefined })}
                  /> 🧬 Méga-évoluer{playing.mega.forms.length === 1 ? ` (${playing.mega.forms[0].name})` : ""}
                </label>
                {playing.mega.forms.length > 1 && chosen.mega !== undefined && !playing.mega.refusal && (
                  <select aria-label={`Forme Méga ${ofName(playing.name)}`} value={chosen.mega} onChange={(event) => play(playing.id, { mega: event.target.value })}>
                    {playing.mega.forms.map((form) => <option key={form.id} value={form.id}>{form.name}</option>)}
                  </select>
                )}
              </span>
            )}
            {(playing.tera?.refusal ?? playing.mega?.refusal) && <small className="combat-note">{playing.tera?.refusal ?? playing.mega?.refusal}</small>}
          </div>
        )}
      </fieldset>
    );
  }

  const chosenItem = orders.items?.find((one) => one.item === draft.item?.item);
  return (
    <>
      {choice !== undefined && <p className="combat-note" role="status">Le combat a changé depuis votre choix : choisissez à nouveau.</p>}
      {orders.asks === "rien" && orders.why && <p className="combat-note">{orders.why}</p>}
      {orders.refused && <p className="combat-note" role="status">🏳️ Le meneur a refusé : choisissez autre chose pour ce tour.</p>}
      {orders.enter && (
        <fieldset className="player-entries">
          <legend>{orders.enter.places > 1 ? `${orders.enter.places} Pokémon entrent en combat` : "Pokémon qui entre en combat"}</legend>
          {orders.enter.among.map((id) => {
            const places = orders.enter!.places;
            const on = entering.includes(id);
            return (
              <label key={id} className={`player-entry${on ? " is-on" : ""}`}>
                <input
                  type={places > 1 ? "checkbox" : "radio"} name={`entree-${battle.id}-${name}`} checked={on} disabled={places > 1 && !on && entering.length >= places}
                  onChange={() => setDraft((now) => ({ ...now, enter: places === 1 ? [id] : on ? entering.filter((one) => one !== id) : [...entering, id] }))}
                />
                <span>{nameOf(id)} <small>{benchText(id)}</small></span>
              </label>
            );
          })}
        </fieldset>
      )}
      {orders.actors?.map(movePicker)}
      {(orders.items || orders.itemUsed) && (
        <div className="combat-items" role="group" aria-label="Objet du sac">
          <span className="combat-items-title">Objet du sac</span>
          {orders.items ? (
            <>
              <select
                aria-label="Objet" value={chosenItem?.item ?? ""}
                onChange={(event) => {
                  const picked = orders.items!.find((one) => one.item === event.target.value);
                  setDraft((now) => ({ ...now, item: picked ? { item: picked.item, on: picked.on[0] } : undefined }));
                }}
              >
                <option value="">Aucun</option>
                {orders.items.map((one) => <option key={one.item} value={one.item}>{one.item} ({one.quantity})</option>)}
              </select>
              {chosenItem && (
                <select aria-label="Pokémon qui reçoit l'objet" value={draft.item!.on} onChange={(event) => { const on = event.target.value; setDraft((now) => ({ ...now, item: { item: chosenItem.item, on } })); }}>
                  {chosenItem.on.map((id) => <option key={id} value={id}>{nameOf(id)}</option>)}
                </select>
              )}
              <small className="combat-note">L'objet ne prend pas le tour ; un seul par tour.</small>
            </>
          ) : <small className="combat-note">Un objet a déjà servi ce tour-ci.</small>}
        </div>
      )}
      <div className="combat-buttons">
        <button className="primary" type="button" disabled={busy || missing !== ""} onClick={() => onChoose(answer)}>
          {orders.asks === "entree" ? "Envoyer en combat" : orders.asks === "rien" ? "Utiliser l'objet" : "Valider"}
        </button>
        {encountersOf(battle).length > 0 && orders.asks === "action" && (
          <button className="secondary" type="button" title="La Ball se prépare depuis la rencontre, plus bas ; elle prend votre tour" onClick={onBall}>
            🎯 Préparer une Ball
          </button>
        )}
        {orders.leave && (
          <button className="secondary" type="button" disabled={busy || orders.refused} title="Le meneur accepte ou refuse" onClick={() => onChoose({ leave: true })}>
            🏳️ Demander à {orders.leave}
          </button>
        )}
        {missing && orders.asks !== "rien" && <span className="combat-note">{missing}</span>}
      </div>
    </>
  );
}

export function PlayerBattle({ adapter, tableId, master, version = 0, scans = 0, onBattles, onScan, onBall }: {
  adapter: GameAdapter;
  tableId: string;
  /** The user leads the table: they see all of the fight, and lead it from the page of the fights. */
  master: boolean;
  /** Grows with each new event of the journal (a fight may have started), and with a Ball made ready on this page. */
  version?: number;
  /** Grows with each Pokémon scanned: the fight did not change, what the reader knows of it did. */
  scans?: number;
  /** The fights as last read, for the scanner of the Smartphone. */
  onBattles?: (battles: readonly SharedBattle[]) => void;
  /** Opens the scanner on the Pokémon of the fight (§9: « en combat, une icône l'ouvre directement »). */
  onScan?: () => void;
  /** Shows one of these encounters, those of a fight, where a Ball is made ready. */
  onBall?: (encounters: string[]) => void;
}) {
  const [battles, setBattles] = useState<readonly SharedBattle[]>([]);
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const last = useRef<readonly SharedBattle[]>([]);
  const reading = useRef<Repeated | null>(null);
  const versionRead = useRef(version);
  const scansRead = useRef(scans);
  /** What was read is no longer what the base would say: all of it is to be read again. */
  const stale = useRef(false);
  const tell = useRef(onBattles);
  tell.current = onBattles;
  useEffect(() => tell.current?.(battles), [battles]);

  useEffect(() => {
    let current = true;
    last.current = [];
    setBattles([]);
    const repeated = repeat(async () => {
      const known = stale.current ? {} : Object.fromEntries(last.current.filter((one) => one.shown).map((one) => [one.id, one.seal]));
      stale.current = false;
      const found = await adapter.listBattles(tableId, known);
      if (!current) return;
      // What did not change since the last reading comes without its content.
      const next = found.map((battle) => {
        const before = last.current.find((one) => one.id === battle.id);
        return battle.shown || !before ? battle : { ...battle, shown: before.shown, orders: before.orders };
      });
      if (JSON.stringify(next) === JSON.stringify(last.current)) return;
      const before = new Set(last.current.map((one) => one.id));
      last.current = next;
      setBattles(next);
      setSelected((id) => followed(readable(next), id, before));
    }, () => (last.current.some((one) => !one.ended) ? FIGHT_POLL_MS : last.current.length > 0 ? QUIET_POLL_MS : null));
    reading.current = repeated;
    return () => {
      current = false;
      repeated.stop();
    };
  }, [adapter, tableId]);
  useEffect(() => {
    if (versionRead.current === version) return;
    versionRead.current = version;
    reading.current?.again();
  }, [version]);
  useEffect(() => {
    if (scansRead.current === scans) return;
    scansRead.current = scans;
    stale.current = true;
    reading.current?.again();
  }, [scans]);

  const shownBattles = useMemo(() => readable(battles), [battles]);
  const battle = shownBattles.find((one) => one.id === selected) ?? shownBattles[0];
  const live = shownBattles.some((one) => !one.ended);
  // The HP of the fight are on the screen: the journal of the table does not announce them once more.
  useEffect(() => (live ? showBattleOf(tableId) : undefined), [live, tableId]);
  const entries = usePokemonEntries(battle ? battle.shown.fighters.flatMap((one) => [one.species, ...(one.art ? [one.art] : [])]) : []);
  if (!battle) return null;

  const { shown } = battle;
  const against = (one: ReadBattle) => one.title || listed(one.shown.fighters.filter((fighter) => fighter.side === "adversaires").map((fighter) => fighter.name)) || "un Pokémon sauvage";
  const several = Object.keys(shown.trainers).length > 1;
  const turns: Array<{ turn: number; lines: SeenBattle["log"] }> = [];
  for (const line of shown.log) {
    if (turns[turns.length - 1]?.turn !== line.turn) turns.push({ turn: line.turn, lines: [] });
    turns[turns.length - 1].lines.push(line);
  }

  async function choose(of: ReadBattle, character: string, choice: PlayerChoice | null) {
    setError("");
    setBusy(true);
    try {
      const rev = await adapter.chooseInBattle(of.id, character, of.step, choice);
      if (choice) log("action", "⚔️ Choix envoyé au meneur");
      // Shown at once, before the next reading.
      const kept = (one: SharedBattle): SharedBattle => (one.id !== of.id ? one : {
        ...one, chosen: [...one.chosen.filter((id) => id !== character), ...(choice ? [character] : [])],
        choices: [...one.choices.filter((other) => other.character !== character), ...(choice && rev !== null ? [{ character, rev, choice }] : [])],
      });
      last.current = last.current.map(kept);
      setBattles(last.current);
    } catch (caught) {
      setError(caught instanceof RpcError && caught.code === BATTLE_MOVED_ON ? "Le combat a continué pendant que vous choisissiez." : caught instanceof Error ? caught.message : "Choix impossible à envoyer.");
    } finally {
      setBusy(false);
      reading.current?.again();
    }
  }

  const sideOf = (side: "joueurs" | "adversaires") => {
    const all = shown.fighters.filter((one) => one.side === side);
    const on = all.filter((one) => one.place === "terrain");
    // Nobody on the field: the last one that was stays in sight.
    const cards = on.length > 0 ? on : all.filter((one) => one.entered && one.place !== "réserve").slice(-1);
    const laid = shown.laid[side];
    return (
      <div className={`combat-side combat-side-${side}`} key={side}>
        {laid.length > 0 && (
          <ul className="combat-tags combat-side-tags" aria-label={side === "joueurs" ? "Camp des joueurs" : "Camp adverse"}>
            {laid.map((label) => <li key={label} className="combat-tag">{label}</li>)}
          </ul>
        )}
        {cards.map((one) => (
          <Card
            key={one.id} one={one} entry={(one.art ? entries.get(one.art) : undefined) ?? entries.get(one.species)} master={master}
            trainer={several && one.owner !== undefined ? shown.trainers[one.owner] : undefined}
          />
        ))}
        <Bench side={side} fighters={all.filter((one) => !cards.includes(one))} />
      </div>
    );
  };

  return (
    <section className="panel player-battle" aria-labelledby="player-battle-title">
      {shownBattles.length > 1 && (
        <div className="arena-tabs" role="tablist" aria-label="Combats de la table">
          {shownBattles.map((one) => (
            <button key={one.id} type="button" role="tab" className="secondary" aria-selected={one.id === battle.id} onClick={() => setSelected(one.id)}>
              {one.ended ? "🏁" : "⚔️"} {listed(Object.values(one.shown.trainers))} contre {against(one)}{one.id !== battle.id && awaits(one) && " · à vous de choisir"}
            </button>
          ))}
        </div>
      )}
      <header className="sheet-header">
        <h2 id="player-battle-title">⚔️ {listed(Object.values(shown.trainers))} contre {against(battle)}</h2>
        {onScan && !battle.ended && <button type="button" className="secondary" aria-label="Scanner les Pokémon du combat" title="Scanner les Pokémon du combat" onClick={onScan}>📱</button>}
      </header>
      <p className="combat-note">
        Tour {shown.turn + (shown.outcome ? 0 : 1)} · {shown.weather === "Rien" ? "" : `${shown.weather} · `}{shown.night ? "Nuit" : "Jour"}
        {master && !battle.ended && " · se mène depuis la page ⚔️ Combat"}
      </p>
      {shown.field.length > 0 && (
        <ul className="combat-tags combat-field-tags" aria-label="Terrain">{shown.field.map((label) => <li key={label} className="combat-tag">{label}</li>)}</ul>
      )}
      <div className="combat-field player-field">
        {sideOf("joueurs")}
        <span className="combat-versus" aria-hidden="true">⚔️</span>
        {sideOf("adversaires")}
      </div>
      {battle.ended ? (
        <p className="combat-outcome" role="status">{shown.log[shown.log.length - 1]?.text ?? "Ce combat est terminé."}</p>
      ) : (
        <>
          {battle.mine.flatMap((character) => {
            const orders = battle.orders?.[character];
            if (!orders) return [];
            const name = shown.trainers[character] ?? "Votre personnage";
            const choice = battle.choices.find((one) => one.character === character)?.choice;
            return [
              <section key={`${battle.id}:${character}:${shown.turn}`} className="combat-actions player-choice" aria-label={`Choix ${ofName(name)}`}>
                <h3>{name}</h3>
                <ChoicePanel
                  battle={battle} name={name} orders={orders} choice={choice && cleanChoice(choice)} ball={battle.balls.includes(character)}
                  master={master} busy={busy} onChoose={(one) => void choose(battle, character, one)} onBall={() => onBall?.(encountersOf(battle))}
                />
              </section>,
            ];
          })}
          {shown.waits.length > 0 && (
            <ul className="player-waits" aria-label="Choix des joueurs" aria-live="polite">
              {shown.waits.map((character) => (
                <li key={character}>
                  {battle.chosen.includes(character) ? "✅" : battle.balls.includes(character) && !battle.step.endsWith(":entree") ? "🎯" : "⏳"}{" "}
                  {shown.trainers[character]}{battle.chosen.includes(character) ? " a choisi" : battle.balls.includes(character) && !battle.step.endsWith(":entree") ? " prépare une Ball" : " choisit…"}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <section className="combat-log" aria-label="Journal du combat">
        <h3>Journal du combat</h3>
        {turns.length === 0 ? <p className="empty">Le combat commence.</p> : (
          <ol>
            {turns.slice().reverse().map(({ turn, lines }) => (
              <li key={turn}>
                <strong>Tour {turn}</strong>
                <ul>{lines.map((line, index) => <li key={index} className={`combat-event combat-event-${line.kind}`}>{line.text}</li>)}</ul>
              </li>
            ))}
          </ol>
        )}
      </section>
    </section>
  );
}
