import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { characterName } from "../characters/CharacterPrompts";
import { isOver, placedBefore, useDragOrder, type DragAway } from "../characters/dragOrder";
import { usePokemonEntries } from "../characters/pokemonInfo";
import { Art, MemberSheet, MembersTable, MemberTile, PcViewChoice, SheetScope, teamMember, type TeamMember } from "../characters/TeamViews";
import { Dialog, Question } from "../components/Dialog";
import type { GameAdapter } from "../data/gameAdapter";
import { useItems } from "../data/itemsData";
import { zoneLabel } from "../data/zoneNames";
import { TEAM_SIZE } from "../domain/rules/capture";
import { pcAccess } from "../domain/rules/pc";
import { log, logError } from "../logger";
import { repeat } from "../polling";
import type { Character, PcHeldItem } from "../types";
import { setPcHeldItem, useUserData } from "../userData";
import { ClosedBalls } from "./ClosedBalls";
import { PcList } from "./PcList";
import { pcOrdered } from "./pcOrder";

/**
 * The team of a character and its PC, side by side (DOCUMENT_CODAGE.md, slice 4; decisions of 31/12/2026): one Pokémon of the team
 * and one of the PC change places, or one goes to the PC, or comes back from it. At the Centre Pokémon of the zone of the table, the
 * team is healed too, and the closed Balls go to the PC. Opened from the sheet, the PC alone: with the Capstick, or for an NPC. A
 * player does nothing while no game master is connected. The base decides (migration 0024).
 *
 * They are also dragged (demand of 01/01/2027): from the team to the PC, from the PC to the team while it has room, and to another
 * place of their own list, which nothing but their trainer decides.
 */

/** How often what the PC waits for is read again, while it is open away from a Centre Pokémon. */
const WAIT_POLL_MS = 60_000;

/** Away from a Centre Pokémon, why nothing goes to the PC nor comes back for now; "": nothing. */
function useAwayWait(adapter: GameAdapter, { id, npc, tableIds }: Character, tableId: string | null, away: boolean): string {
  const [wait, setWait] = useState("");
  const tables = (tableId === null ? tableIds : [tableId]).join(" ");
  useEffect(() => {
    if (!away) return undefined;
    const reading = repeat(async () => {
      const found = await Promise.all(tables.split(" ").filter(Boolean).map((one) => adapter.tableShopping(one)));
      setWait(found.some(({ fighting }) => fighting.includes(id)) ? "Ce personnage est en combat : le PC attend la fin du combat."
        : npc || found.some(({ masterOnline }) => masterOnline) ? "" : "Aucun meneur n'est connecté : le PC attend son retour.");
    }, () => WAIT_POLL_MS);
    return () => reading.stop();
  }, [adapter, away, id, npc, tables]);
  return wait;
}

interface Leaving {
  member: TeamMember;
  /** What happens once its object is settled: it goes back to the bag, or not. */
  go: (toBag: boolean) => void;
}

/** What a Pokémon sent to the PC holds: it keeps it, or it goes back to the bag (31/12/2026). */
function HeldQuestion({ member, onChoose, onBack }: { member: TeamMember; onChoose: (choice: PcHeldItem, always: boolean) => void; onBack: () => void }) {
  const [always, setAlways] = useState(false);
  return (
    <Question
      id="pc-held" title={<>{member.name} tient un objet : {member.held!.emoji} {member.held!.name}</>} onBack={onBack}
      text={<p>Au PC, ce Pokémon garde l'objet, ou l'objet revient dans le sac ?</p>}
    >
      <label className="checkbox"><input type="checkbox" checked={always} onChange={(event) => setAlways(event.target.checked)} /> Toujours effectuer ce choix</label>
      <div className="dialog-question-actions">
        <button type="button" className="primary" onClick={() => onChoose("keep", always)}>Il garde l'objet</button>
        <button type="button" className="primary" onClick={() => onChoose("bag", always)}>L'objet revient au sac</button>
        <button type="button" className="link-button" onClick={onBack}>Annuler</button>
      </div>
    </Question>
  );
}

export default function PcWindow({ adapter, tableId, character: given, center = null, wait: centerWait = "", master, first = null, onChanged, onClose }: {
  adapter: GameAdapter;
  /** The table it is changed from; null: none. */
  tableId: string | null;
  character: Character;
  /** The zone whose Centre Pokémon this is; null: the PC alone. */
  center?: string | null;
  /** Why the Centre Pokémon does not serve for now. */
  wait?: string;
  /** The viewer leads a table where the character plays. */
  master: boolean;
  /** The Pokémon of the PC chosen at first. */
  first?: string | null;
  onChanged: (character: Character) => void;
  onClose: () => void;
}) {
  // What the base gave back here is newer than what the page read before it.
  const [changed, setChanged] = useState<Character | null>(null);
  const character = changed && Date.parse(changed.updatedAt) > Date.parse(given.updatedAt) ? changed : given;
  const items = useItems();
  const entries = usePokemonEntries(character.pokemon.map((pokemon) => pokemon.formId));
  const members = useMemo(
    () => character.pokemon.map((pokemon) => teamMember(pokemon, entries.get(pokemon.formId), character.expertise, master, items, character.teraType ?? null)),
    [character, entries, items, master],
  );
  const team = members.filter(({ pokemon }) => pokemon.slot !== null);
  const stored = useMemo(() => members.filter(({ pokemon }) => pokemon.slot === null && !pokemon.sealed), [members]);
  const sealed = members.filter(({ pokemon }) => pokemon.slot === null && pokemon.sealed);
  const [outId, setOutId] = useState<string | null>(null);
  const [backId, setBackId] = useState(first);
  /** The one of the team that would leave it, the one of the PC that would come in it. */
  const out = team.find(({ pokemon }) => pokemon.id === outId);
  const back = stored.find(({ pokemon }) => pokemon.id === backId);
  const { pcHeldItem, pcCard } = useUserData();
  const [leaving, setLeaving] = useState<Leaving | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const name = characterName(character);
  const access = pcAccess(character, center !== null);
  const awayWait = useAwayWait(adapter, character, tableId, center === null);
  const wait = center !== null ? centerWait : awayWait;
  /** Nothing changes for now. */
  const still = busy || wait !== "";
  const full = team.length >= TEAM_SIZE;
  const tired = team.filter(({ pokemon }) => pokemon.hp !== null || pokemon.status !== null);

  async function act(action: () => Promise<Character>, done: string, emoji = "💻") {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const next = await action();
      setChanged(next);
      setOutId(null);
      setBackId(null);
      setNotice(done);
      log("action", `${emoji} ${name} — ${done}`);
      onChanged(next);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Échange impossible.");
    } finally {
      setBusy(false);
    }
  }

  /** A Pokémon of the team goes to the PC: what it holds is settled first. */
  function leave(member: TeamMember, action: (toBag: boolean) => Promise<Character>, done: string) {
    const go = (toBag: boolean) => { void act(() => action(toBag), `${done}${toBag && member.held ? ` ${member.held.name} revient dans le sac.` : ""}`); };
    if (member.held && pcHeldItem === null) setLeaving({ member, go });
    else go(pcHeldItem === "bag");
  }
  const store = (member: TeamMember) => leave(member, (toBag) => adapter.storePokemon(tableId, member.pokemon.id, toBag), `${member.name} est au PC.`);
  const swap = (from: TeamMember, to: TeamMember) => leave(from, (toBag) => adapter.takePokemon(tableId, to.pokemon.id, from.pokemon.id, toBag),
    `${to.name} rejoint l'équipe à la place de ${from.name}, qui est au PC.`);
  const take = (member: TeamMember) => { void act(() => adapter.takePokemon(tableId, member.pokemon.id, null, false), `${member.name} rejoint l'équipe.`); };

  /** A new place in its own list: nothing is said, it shows. */
  async function arrange(action: () => Promise<Character>) {
    setError("");
    setNotice("");
    try {
      const next = await action();
      setChanged(next);
      onChanged(next);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Changement de l'ordre impossible.");
      throw caught;
    }
  }
  /** It changed lists; then it takes the place it was dropped at. Failing that, it stays where the base put it. */
  async function thenPlace(moved: Promise<Character>, place: (next: Character) => Promise<Character>): Promise<Character> {
    const next = await moved;
    return place(next).catch((caught: unknown) => {
      logError("Pokémon déplacé, sans la place voulue", caught);
      return next;
    });
  }

  const capstickOnly = "Le Capstick envoie au PC ; pour en ramener un Pokémon, il faut un Centre Pokémon, ou l'amélioration du Centre Ranger 8.";
  /** Why one of the team is not dropped in the PC, or one of the PC in the team; "": it is. */
  const keptInTeam = wait || (team.length < 2 ? "Il faut garder au moins un Pokémon dans l'équipe." : "");
  const keptInPc = wait || (!access.take ? capstickOnly : full ? "L'équipe est complète : choisissez aussi le Pokémon qui part au PC, puis « Intervertir »." : "");
  const teamBox = useRef<HTMLElement>(null);
  const storedBox = useRef<HTMLElement>(null);
  const placeInPc = useRef<((x: number, y: number) => string | null) | null>(null);
  const [dragged, setDragged] = useState<{ id: string; over: boolean } | null>(null);
  const ghost = useRef<HTMLDivElement | null>(null);
  const pointer = useRef({ x: 0, y: 0 });
  const followPointer = () => { if (ghost.current) ghost.current.style.transform = `translate(${pointer.current.x}px, ${pointer.current.y}px)`; };
  const awayTo = (box: RefObject<HTMLElement | null>, refusal: string, drop: (id: string, x: number, y: number) => void): DragAway => ({
    move(id, x, y) {
      pointer.current = { x, y };
      followPointer();
      const over = isOver(box.current, x, y);
      setDragged((before) => (before?.id === id && before.over === over ? before : { id, over }));
      return over;
    },
    drop(id, x, y) {
      if (refusal) {
        setNotice("");
        setError(refusal);
      } else drop(id, x, y);
    },
    end: () => setDragged(null),
  });
  const { order: teamOrder, bind, at: placeInTeam } = useDragOrder(team.map(({ pokemon }) => pokemon.id), !busy, (order) => arrange(() => adapter.reorderTeam(tableId, character.id, order)), {
    away: awayTo(storedBox, keptInTeam, (id, x, y) => {
      const before = placeInPc.current?.(x, y) ?? null;
      const member = team.find(({ pokemon }) => pokemon.id === id);
      if (!member) return;
      leave(member, (toBag) => {
        const moved = adapter.storePokemon(tableId, id, toBag);
        return before === null ? moved : thenPlace(moved, (next) => adapter.orderPc(tableId, character.id, placedBefore(
          pcOrdered(next.pokemon.filter((one) => one.slot === null && !one.sealed), next.pcOrder ?? []).map((one) => one.id), id, before)));
      }, `${member.name} est au PC.`);
    }),
  });
  const toTeam = awayTo(teamBox, keptInPc, (id, x, y) => {
    const before = placeInTeam(x, y);
    const member = stored.find(({ pokemon }) => pokemon.id === id);
    if (!member) return;
    void act(() => {
      const moved = adapter.takePokemon(tableId, id, null, false);
      return before === null ? moved : thenPlace(moved, (next) => adapter.reorderTeam(tableId, character.id, placedBefore(
        next.pokemon.filter((one) => one.slot !== null).map((one) => one.id), id, before)));
    }, `${member.name} rejoint l'équipe.`);
  });
  const moving = dragged && members.find(({ pokemon }) => pokemon.id === dragged.id);
  /** How a list shows while one of the other is dragged: it may be dropped there, it is over it, or it may not. */
  const target = (from: boolean, refusal: string) => (!moving || !from ? undefined : refusal ? "no" : dragged!.over ? "over" : "yes");

  /** What to do next, or why a button waits. */
  const hint = wait ? ""
    : out && !back && team.length < 2 ? `Il faut garder au moins un Pokémon dans l'équipe${access.take ? " : choisissez aussi celui du PC qui prend sa place" : ""}.`
    : !access.take ? (access.store ? capstickOnly : "")
    : !out && !back ? "Choisissez un Pokémon de l'équipe, un du PC, ou un de chaque pour les intervertir ; ou faites-les glisser."
    : !out && full ? "L'équipe est complète : choisissez aussi le Pokémon qui part au PC."
    : out && back ? `${out.name} ⇄ ${back.name} : leurs fiches sont plus bas.` : `${(out ?? back)!.name} : sa fiche est plus bas.`;

  return (
    <Dialog
      className="pc-dialog" titleId="pc-window-title" busy={busy}
      title={center !== null ? <>💖 Centre Pokémon <small>{zoneLabel(center)}</small></> : "💻 PC"}
      aside={<><span className="pc-owner">{name}</span><PcViewChoice /></>}
      // Escape in the question goes back to the window.
      onClose={() => { if (leaving) setLeaving(null); else if (!busy) onClose(); }}
      over={leaving && (
        <HeldQuestion
          member={leaving.member} onBack={() => setLeaving(null)}
          onChoose={(choice, always) => {
            if (always) setPcHeldItem(choice);
            setLeaving(null);
            leaving.go(choice === "bag");
          }}
        />
      )}
    >
      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p className="success" role="status">{notice}</p>}
      {wait && <p className="notice pc-wait" role="status">{wait}</p>}
      {center !== null && (
        <section className="panel pc-care" aria-label="Soins">
          <p>
            {tired.length === 0 ? "Toute l'équipe est en pleine forme."
              : tired.length === 1 ? `${tired[0].name} a besoin de soins.` : `${tired.length} Pokémon de l'équipe ont besoin de soins.`}
          </p>
          <button type="button" className="primary" disabled={still || tired.length === 0} onClick={() => { void act(() => adapter.healAtCenter(tableId!, character.id), "Toute l'équipe est soignée.", "💖"); }}>
            💖 Soigner l'équipe
          </button>
        </section>
      )}
      <div className="pc-board">
        <section ref={teamBox} className="panel pc-team" aria-label="Équipe" data-drop={target(moving?.pokemon.slot === null, keptInPc)}>
          <h3>👥 Équipe <small>({team.length} / {TEAM_SIZE})</small></h3>
          <ul className="pc-tiles" aria-label="Pokémon de l'équipe">
            {teamOrder.map((id) => team.find(({ pokemon }) => pokemon.id === id)!).map((member) => (
              <li key={member.pokemon.id}><MemberTile member={member} pressed={member === out} details drag={bind(member.pokemon.id)} onClick={() => setOutId(member === out ? null : member.pokemon.id)} /></li>
            ))}
            {Array.from({ length: Math.max(0, TEAM_SIZE - team.length) }, (_, index) => <li key={index} className="pc-free" aria-hidden="true" />)}
          </ul>
        </section>
        <section ref={storedBox} className="panel pc-stored" aria-label="PC" data-drop={target(typeof moving?.pokemon.slot === "number", keptInTeam)}>
          <h3>💻 PC <small>({stored.length})</small></h3>
          <PcList
            members={stored} order={character.pcOrder} capstick={character.capstick === true} master={master} chosen={back?.pokemon.id ?? null}
            onChoose={(id) => setBackId(id === backId ? null : id)}
            onReorder={(order) => arrange(() => adapter.orderPc(tableId, character.id, order))} away={toTeam} placeAt={placeInPc}
          />
          <ClosedBalls members={sealed} busy={still} onStore={access.store ? store : null} />
        </section>
        <div className="panel pc-exchange" role="group" aria-label="Échange">
          <button type="button" className="secondary" disabled={still || !access.store || !out || team.length < 2} onClick={() => store(out!)}>💻 Envoyer au PC</button>
          <button type="button" className="primary" disabled={still || !access.take || !out || !back} onClick={() => swap(out!, back!)}>🔁 Intervertir</button>
          <button type="button" className="secondary" disabled={still || !access.take || !back || full} onClick={() => take(back!)}>👥 Prendre dans l'équipe</button>
          {hint && <p className="hint">{hint}</p>}
        </div>
        <SheetScope.Provider value="pc">
          {pcCard === "tableau" ? (out || back) && (
            <div className="pc-chosen-both"><MembersTable members={[out, back].filter((one) => one !== undefined)} master={master} /></div>
          ) : (
            <>
              {out && <div className="pc-chosen-team"><MemberSheet view={pcCard} member={out} master={master} /></div>}
              {back && <div className="pc-chosen-stored"><MemberSheet view={pcCard} member={back} master={master} /></div>}
            </>
          )}
        </SheetScope.Provider>
      </div>
      {moving && createPortal(
        <div className="pc-ghost" aria-hidden="true" ref={(node) => { ghost.current = node; followPointer(); }}><span><Art member={moving} small /></span></div>,
        document.body,
      )}
      {pcHeldItem !== null && (
        <p className="panel pc-habit">
          Objet d'un Pokémon envoyé au PC : {pcHeldItem === "keep" ? "il le garde" : "il revient au sac"}, sans demander.{" "}
          <button type="button" className="link-button" onClick={() => setPcHeldItem(null)}>Demander à chaque fois</button>
        </p>
      )}
    </Dialog>
  );
}
