import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import type { GameAdapter } from "../data/gameAdapter";
import { isMissingFunction } from "../data/rpc";
import { loadShops, type ZoneShops } from "../data/zoneGoods";
import { shopLabel, ZONES, zoneLabel } from "../data/zoneNames";
import { WORKSHOP_ITEM, WORKSHOP_ZONE } from "../data/workshop";
import { characterName } from "../characters/CharacterPrompts";
import { basketText, ptdrText } from "../domain/rules/shop";
import { log, logError } from "../logger";
import { repeat, type Repeated } from "../polling";
import type { Character, ShopOperation, Table, TableCharacter, TableShopping } from "../types";
import { operationText, ShopOperations } from "./ShopOperations";
import "./shop.css";

/**
 * The shops of the zone of the table, on its page until the « terrain » opens them (DOCUMENT_CODAGE.md, decision of
 * 30/12/2026): a click on a merchant takes a character in, out of any fight. Beside them, the workshop: that of the
 * Regroupement Chantier, the Atelier Pokéball of the bag, else its recipes to read, for a game master or who has that object
 * (31/12/2026). A game master moves the table to another zone here, and takes back what was bought or sold.
 */

// Loaded once a shop, or the workshop, is entered.
const ShopWindow = lazy(() => import("./ShopWindow"));
const WorkshopWindow = lazy(() => import("./WorkshopWindow"));

/** What was bought and sold is read again with each event of the journal; else only a game master who comes or leaves changes. */
const SHOPPING_POLL_MS = 60_000;

/** The characters the user may take to a shop: their own, the active one first; every one of the table for a game master. */
function shoppers(characters: TableCharacter[] | null, userId: string, master: boolean): Array<Character & { full: true; active: boolean }> {
  const rank = (one: Character & { active: boolean }) => (one.userId !== userId ? 2 : one.active && !one.npc ? 0 : 1);
  return (characters ?? []).filter((one): one is Character & { full: true; active: boolean } => one.full && !one.draft && (master || one.userId === userId))
    .sort((a, b) => rank(a) - rank(b));
}

export function ShopPanel({ adapter, table, master, userId, characters, version, onMoved, onTraded }: {
  adapter: GameAdapter;
  table: Table;
  master: boolean;
  userId: string;
  characters: TableCharacter[] | null;
  /** Grows with the journal of the tables. */
  version: number;
  /** The table went to another zone. */
  onMoved: () => Promise<void> | void;
  /** The bag and the PtdR of a character changed. */
  onTraded: () => void;
}) {
  const { zone } = table;
  const [shops, setShops] = useState<Record<string, ZoneShops> | null>(null);
  const [shopping, setShopping] = useState<TableShopping | null>(null);
  const [chosenShopper, setShopper] = useState("");
  const [chosenZone, setChosenZone] = useState("");
  const [visiting, setVisiting] = useState<{ zone: string; shop: string; characterId: string } | null>(null);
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

  if (!zone) {
    return master ? (
      <section className="panel shop-panel" aria-labelledby="shops-title">
        <h2 id="shops-title">🏪 Magasins</h2>
        <p className="hint">Les magasins attendent la mise à jour de la base (migration 0021).</p>
      </section>
    ) : null;
  }
  const merchants = shops?.[zone]?.shops ?? [];
  const candidates = shoppers(characters, userId, master);
  const shopper = candidates.find((one) => one.id === chosenShopper) ?? candidates[0];
  const operations = shopping?.operations ?? [];
  const workshopHere = zone === WORKSHOP_ZONE;
  const portable = (one: Character | undefined) => one?.items?.some((line) => line.item === WORKSHOP_ITEM) === true;
  const fighting = shopper !== undefined && shopping?.fighting.includes(shopper.id) === true;
  /** A game master reads every recipe of the workshop, and so does a player who has the Atelier Pokéball. */
  const readable = master || candidates.some(portable);
  /** What the button of the workshop opens; null: nothing for this player here. */
  const workshop = shopper && workshopHere ? "Atelier" : portable(shopper) ? WORKSHOP_ITEM : readable ? "Recettes de l'atelier" : null;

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

  const cancel = (operation: ShopOperation) => {
    const who = operation.characterName || "ce personnage";
    const change = operation.kind === "purchase"
      ? `Les objets quittent le sac de ${who}, qui retrouve ${ptdrText(operation.total)}.`
      : `Les objets reviennent dans le sac de ${who}, qui rend ${ptdrText(operation.total)}.`;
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
        <h2 id="shops-title">🏪 Magasins <small>{zoneLabel(zone)}</small></h2>
        {master && (
          <form className="shop-zone" aria-label="Zone de la table" onSubmit={move}>
            <select aria-label="Zone de la table" title="Où est la table : ses magasins sont ceux de cette zone" value={chosenZone || zone} disabled={busy} onChange={(event) => setChosenZone(event.target.value)}>
              {ZONES.map((one) => <option key={one.id} value={one.id}>{zoneLabel(one.id)}</option>)}
            </select>
            {chosenZone !== "" && chosenZone !== zone && <button type="submit" className="secondary" disabled={busy}>Y aller</button>}
          </form>
        )}
      </header>
      {error && <p className="error" role="alert">{error}</p>}
      {shops && merchants.length === 0 && <p className="hint">Aucun magasin dans cette zone.</p>}
      {shops && characters && (
        <>
          <div className="shop-merchants">
            {merchants.map(({ name }) => (
              <button key={name} type="button" className="secondary" disabled={!shopper || fighting} onClick={() => { if (shopper) setVisiting({ zone, shop: name, characterId: shopper.id }); }}>{shopLabel(name)}</button>
            ))}
            {workshop && <button type="button" className="secondary" onClick={() => setCrafting(true)}>🛠️ {workshop}</button>}
            {candidates.length > 1 && (merchants.length > 0 || workshopHere || candidates.some(portable)) && (
              <label>
                avec{" "}
                <select aria-label="Personnage qui y va" value={shopper?.id} onChange={(event) => setShopper(event.target.value)}>
                  {candidates.map((one) => <option key={one.id} value={one.id}>{characterName(one)}{one.npc ? " (PNJ)" : ""}</option>)}
                </select>
              </label>
            )}
          </div>
          {!shopper && merchants.length > 0 && <p className="hint">Il faut un personnage à cette table pour entrer dans un magasin.</p>}
          {merchants.length > 0 && fighting && <p className="hint">{characterName(shopper)} est en combat : ce personnage ira au magasin après.</p>}
          {merchants.length > 0 && shopping?.masterOnline === false && <p className="hint">Aucun meneur connecté : on peut regarder, les achats et les ventes attendent son retour.</p>}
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
            key={`${visiting.shop} ${visiting.characterId}`} adapter={adapter} tableId={table.id} master={master} {...visiting} version={version} onTraded={onTraded}
            onClose={() => { setVisiting(null); reading.current?.again(); }}
          />
        </Suspense>
      )}
      {crafting && (
        <Suspense fallback={<div className="account-overlay"><p className="panel empty" role="status">Chargement de l'atelier…</p></div>}>
          <WorkshopWindow adapter={adapter} tableId={table.id} character={shopper ?? null} readable={readable} here={workshopHere} onCrafted={onTraded} onClose={() => setCrafting(false)} />
        </Suspense>
      )}
    </section>
  );
}
