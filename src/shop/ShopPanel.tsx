import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import type { GameAdapter } from "../data/gameAdapter";
import { isMissingFunction } from "../data/rpc";
import { loadShops, type ZoneShops } from "../data/zoneGoods";
import { CENTER_ZONES, shopLabel, ZONES, zoneLabel } from "../data/zoneNames";
import { WORKSHOP_ITEM, WORKSHOP_ZONE } from "../data/workshop";
import { characterName } from "../characters/CharacterPrompts";
import { restsAt } from "../domain/character";
import type { Opening } from "../domain/map/zoneMap";
import { basketText, ptdrText } from "../domain/rules/shop";
import { ofName } from "../domain/words";
import { log, logError } from "../logger";
import { repeat, type Repeated } from "../polling";
import type { Character, ShopOperation, Table, TableCharacter, TableShopping } from "../types";
import { operationText, ShopOperations } from "./ShopOperations";
import "./shop.css";

/**
 * The places of the zone of the table, on its page: the map opens them too, with a click (DOCUMENT_CODAGE.md, decision of 30/12/2026).
 * A click takes a character to its Centre Pokémon (31/12/2026) or to a merchant, out of any fight. Beside them, the workshop: that of
 * the Regroupement Chantier, the Atelier Pokéball of the bag, else its recipes to read, for a game master or who has that object
 * (31/12/2026). A game master moves the table to another zone here, and takes back what was bought or sold.
 */

// Loaded once the Centre Pokémon, a shop, or the workshop, is entered.
const PcWindow = lazy(() => import("../center/PcWindow"));
const ShopWindow = lazy(() => import("./ShopWindow"));
const WorkshopWindow = lazy(() => import("./WorkshopWindow"));

/** What was bought and sold is read again with each event of the journal; else only a game master who comes or leaves changes. */
const SHOPPING_POLL_MS = 60_000;

/** The characters the user may take to these places: their own, the active one first; every one of the table for a game master. */
function shoppers(characters: TableCharacter[] | null, userId: string, master: boolean): Array<Character & { full: true; active: boolean }> {
  const rank = (one: Character & { active: boolean }) => (one.userId !== userId ? 2 : one.active && !one.npc ? 0 : 1);
  return (characters ?? []).filter((one): one is Character & { full: true; active: boolean } => one.full && !one.draft && (master || one.userId === userId))
    .sort((a, b) => rank(a) - rank(b));
}

const NOBODY = "Il faut un personnage à cette table pour y entrer.";
const NOTHING_HERE = "Ce lieu n'ouvre rien dans cette zone.";

/** What was clicked on the map: a place of the zone, and who goes there. */
export interface PlaceAsked {
  opening: Opening;
  characterId: string | null;
  /** Another number for each click. */
  n: number;
}

export function ShopPanel({ adapter, table, master, userId, characters, version, ask = null, onMoved, onTraded }: {
  adapter: GameAdapter;
  table: Table;
  master: boolean;
  userId: string;
  characters: TableCharacter[] | null;
  /** Grows with the journal of the tables. */
  version: number;
  ask?: PlaceAsked | null;
  /** The table went to another zone. */
  onMoved: () => Promise<void> | void;
  /** A character changed: its bag and its PtdR, its team. */
  onTraded: () => void;
}) {
  const { zone } = table;
  const [shops, setShops] = useState<Record<string, ZoneShops> | null>(null);
  const [shopping, setShopping] = useState<TableShopping | null>(null);
  const [chosenShopper, setShopper] = useState("");
  const [chosenZone, setChosenZone] = useState("");
  const [visiting, setVisiting] = useState<{ zone: string; shop: string; characterId: string } | null>(null);
  const [healing, setHealing] = useState<{ zone: string; characterId: string } | null>(null);
  const [crafting, setCrafting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    loadShops().then((found) => { if (current) setShops(found); }, (caught: unknown) => logError("Magasins illisibles", caught));
    return () => { current = false; };
  }, []);

  const reading = useRef<Repeated | null>(null);
  const read = useRef(version);
  useEffect(() => {
    if (!zone) return undefined;
    reading.current = repeat(async () => setShopping(await adapter.tableShopping(table.id)), () => SHOPPING_POLL_MS);
    return () => reading.current?.stop();
  }, [adapter, table.id, zone]);
  useEffect(() => {
    if (read.current === version) return;
    read.current = version;
    reading.current?.again();
  }, [version]);
  // A click on the map, once the shops and the characters are read.
  const answered = useRef(0);
  const enter = useRef<(asked: PlaceAsked) => void>(() => undefined);
  const ready = shops !== null && characters !== null;
  useEffect(() => {
    if (!ask || !ready || answered.current === ask.n) return;
    answered.current = ask.n;
    enter.current(ask);
  }, [ask, ready]);

  if (!zone) {
    return master ? (
      <section className="panel shop-panel" aria-labelledby="shops-title">
        <h2 id="shops-title">📍 Lieux</h2>
        <p className="hint">Les lieux de la zone attendent la mise à jour de la base (migration 0021).</p>
      </section>
    ) : null;
  }
  const merchants = shops?.[zone]?.shops ?? [];
  const candidates = shoppers(characters, userId, master);
  const shopper = candidates.find((one) => one.id === chosenShopper) ?? candidates[0];
  const operations = shopping?.operations ?? [];
  const workshopHere = zone === WORKSHOP_ZONE;
  const portable = (one: Character | undefined) => one?.items?.some((line) => line.item === WORKSHOP_ITEM) === true;
  const centerHere = CENTER_ZONES.includes(zone);
  const inFight = (one: Character | undefined) => one !== undefined && shopping?.fighting.includes(one.id) === true;
  const fighting = inFight(shopper);
  /** Who camps goes nowhere until a game master moves the clock, unless a game master takes them there. */
  const camps = (one: Character | undefined) => one !== undefined && !master && restsAt(one, table.id);
  const resting = camps(shopper);
  /** Something here waits for a character, for the end of its fight, for a game master. */
  const places = merchants.length > 0 || centerHere;
  /** A game master reads every recipe of the workshop, and so does a player who has the Atelier Pokéball. */
  const readable = master || candidates.some(portable);
  /** What the button of the workshop opens; null: nothing for this player here. */
  const workshop = shopper && workshopHere ? "Atelier" : portable(shopper) ? WORKSHOP_ITEM : readable ? "Recettes de l'atelier" : null;

  enter.current = ({ opening, characterId }) => {
    const who = candidates.find((one) => one.id === characterId) ?? shopper;
    setError("");
    if (who) setShopper(who.id);
    if (opening.kind === "workshop") {
      if ((who && workshopHere) || portable(who) || readable) setCrafting(true);
      else setError(who ? NOTHING_HERE : NOBODY);
      return;
    }
    const closed = opening.kind === "center" ? !centerHere : opening.kind !== "shop" || !merchants.some(({ name }) => name === opening.shop);
    if (closed) setError(NOTHING_HERE);
    else if (!who) setError(NOBODY);
    else if (inFight(who)) setError(`${characterName(who)} est en combat : ce personnage y entrera après.`);
    else if (camps(who)) setError(`⛺ ${characterName(who)} campe : ce personnage y entrera quand le meneur aura avancé l'heure.`);
    else if (opening.kind === "shop") setVisiting({ zone, shop: opening.shop, characterId: who.id });
    else setHealing({ zone, characterId: who.id });
  };

  async function act(action: () => Promise<void>, failure: string) {
    setError("");
    setBusy(true);
    try {
      await action();
    } catch (caught) {
      setError(isMissingFunction(caught) ? "La base n'est pas encore à jour (migration 0021)." : caught instanceof Error ? caught.message : failure);
    } finally {
      setBusy(false);
    }
  }

  const move = (event: FormEvent) => {
    event.preventDefault();
    void act(async () => {
      await adapter.setTableZone(table.id, chosenZone);
      log("action", `📍 « ${table.name} » : ${zoneLabel(chosenZone)}`);
      await onMoved();
      setChosenZone("");
    }, "Changement de zone impossible.");
  };

  const patient = healing && candidates.find((one) => one.id === healing.characterId);
  /** Why the Centre Pokémon entered does not serve for now. */
  const wait = !healing ? "" : healing.zone !== zone ? "La table a quitté cette zone."
    : inFight(patient ?? undefined) ? "Ce personnage est en combat : les soins et le PC attendent la fin du combat."
    : shopping?.masterOnline === false ? "Aucun meneur de la table n'est connecté : les soins et le PC attendent son retour."
    : camps(patient ?? undefined) ? "⛺ Ce personnage campe : les soins et le PC attendent que le meneur avance l'heure." : "";

  const cancel = (operation: ShopOperation) => {
    const who = operation.characterName || "ce personnage";
    const change = operation.kind === "purchase"
      ? `Les objets quittent le sac ${ofName(who)}, qui retrouve ${ptdrText(operation.total)}.`
      : `Les objets reviennent dans le sac ${ofName(who)}, qui rend ${ptdrText(operation.total)}.`;
    if (!window.confirm(`Annuler ${operationText(operation)} ?\n\n${change}`)) return;
    void act(async () => {
      await adapter.cancelShopOperation(operation.id);
      log("action", `↩️ ${who} — annulé : ${basketText(operation.lines, 4)}`);
      reading.current?.again();
      onTraded();
    }, "Annulation impossible.");
  };

  return (
    <section className="panel shop-panel" aria-labelledby="shops-title">
      <header className="sheet-header">
        <h2 id="shops-title">📍 Lieux <small>{zoneLabel(zone)}</small></h2>
        {master && (
          <form className="shop-zone" aria-label="Zone de la table" onSubmit={move}>
            <select aria-label="Zone de la table" title="Où est la table : ses lieux sont ceux de cette zone" value={chosenZone || zone} disabled={busy} onChange={(event) => setChosenZone(event.target.value)}>
              {ZONES.map((one) => <option key={one.id} value={one.id}>{zoneLabel(one.id)}</option>)}
            </select>
            {chosenZone !== "" && chosenZone !== zone && <button type="submit" className="secondary" disabled={busy}>Y aller</button>}
          </form>
        )}
      </header>
      {error && <p className="error" role="alert">{error}</p>}
      {shops && !places && <p className="hint">Ni Centre Pokémon ni magasin dans cette zone.</p>}
      {shops && characters && (
        <>
          <div className="shop-merchants">
            {centerHere && (
              <button type="button" className="secondary" disabled={!shopper || fighting || resting} onClick={() => { if (shopper) setHealing({ zone, characterId: shopper.id }); }}>💖 Centre Pokémon</button>
            )}
            {merchants.map(({ name }) => (
              <button key={name} type="button" className="secondary" disabled={!shopper || fighting || resting} onClick={() => { if (shopper) setVisiting({ zone, shop: name, characterId: shopper.id }); }}>{shopLabel(name)}</button>
            ))}
            {workshop && <button type="button" className="secondary" onClick={() => setCrafting(true)}>🛠️ {workshop}</button>}
            {candidates.length > 1 && (places || workshopHere || candidates.some(portable)) && (
              <label>
                avec{" "}
                <select aria-label="Personnage qui y va" value={shopper?.id} onChange={(event) => setShopper(event.target.value)}>
                  {candidates.map((one) => <option key={one.id} value={one.id}>{characterName(one)}{one.npc ? " (PNJ)" : ""}</option>)}
                </select>
              </label>
            )}
          </div>
          {!shopper && places && <p className="hint">{NOBODY}</p>}
          {places && fighting && <p className="hint">{characterName(shopper)} est en combat : ce personnage y entrera après.</p>}
          {places && resting && !fighting && <p className="hint">⛺ {characterName(shopper)} campe : ce personnage y entrera quand le meneur aura avancé l'heure.</p>}
          {places && shopping?.masterOnline === false && (
            <p className="hint">Aucun meneur connecté : on peut regarder ; {centerHere ? "les achats, les ventes, les soins et le PC" : "les achats et les ventes"} attendent son retour.</p>
          )}
        </>
      )}
      {operations.length > 0 && (
        <details className="shop-journal">
          <summary>🧾 Journal des achats ({operations.length})</summary>
          {/* A player cancels in the shop, as long as its window is open. */}
          <ShopOperations operations={operations} everywhere busy={busy} onCancel={master ? cancel : null} />
        </details>
      )}
      {visiting && (
        <Suspense fallback={<div className="account-overlay"><p className="panel empty" role="status">Entrée dans le magasin…</p></div>}>
          <ShopWindow
            key={`${visiting.shop} ${visiting.characterId}`} adapter={adapter} tableId={table.id} {...visiting} version={version} onTraded={onTraded}
            resting={camps(candidates.find((one) => one.id === visiting.characterId))}
            onClose={() => { setVisiting(null); reading.current?.again(); }}
          />
        </Suspense>
      )}
      {healing && patient && (
        <Suspense fallback={<div className="account-overlay"><p className="panel empty" role="status">Entrée dans le Centre Pokémon…</p></div>}>
          <PcWindow
            adapter={adapter} tableId={table.id} character={patient} center={healing.zone} wait={wait} master={master}
            onChanged={onTraded} onClose={() => { setHealing(null); reading.current?.again(); }}
          />
        </Suspense>
      )}
      {crafting && (
        <Suspense fallback={<div className="account-overlay"><p className="panel empty" role="status">Chargement de l'atelier…</p></div>}>
          <WorkshopWindow adapter={adapter} tableId={table.id} character={shopper ?? null} readable={readable} here={workshopHere}
            wait={!master && shopping?.masterOnline === false ? "Aucun meneur de la table n'est connecté : l'atelier attend son retour."
              : resting ? "⛺ Ce personnage campe : l'atelier attend que le meneur avance l'heure." : ""} onCrafted={onTraded} onClose={() => setCrafting(false)} />
        </Suspense>
      )}
    </section>
  );
}
