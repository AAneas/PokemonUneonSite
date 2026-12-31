import { useCallback, useEffect, useRef, useState } from "react";
import { ItemExtra, ItemPicture } from "../characters/BagPanel";
import { moveData } from "../characters/pokemonInfo";
import { folded } from "../components/ComboBox";
import { Dialog } from "../components/Dialog";
import { MoveParts } from "../components/MoveSummary";
import type { GameAdapter } from "../data/gameAdapter";
import { categoryLabel, CT_CATEGORY, isUnique, itemEffectText, itemInfo, OTHER_CATEGORY, useItems } from "../data/itemsData";
import { shopLabel, zoneLabel } from "../data/zoneNames";
import { basketText, goodsText, MOST_IN_BASKET, ptdrText, type TradeKind } from "../domain/rules/shop";
import { log } from "../logger";
import { QUIET_POLL_MS, repeat, type Repeated } from "../polling";
import type { ShopGood, ShopOperation, ShopVisit } from "../types";
import { operationText, ShopOperations } from "./ShopOperations";
import "./shop.css";

/**
 * A shop of the zone of the table, over its page (DOCUMENT_CODAGE.md, slice 5; decisions of 30/12/2026): a basket of what
 * is bought and one of what is sold, each validated at once; leaving with something in a basket asks whether to buy it.
 * What was bought or sold is cancelled here until the character leaves. The base decides (migration 0021): it is read
 * again and again, as a game master may give an object, or take the table to another zone.
 */

const KINDS: Readonly<Record<TradeKind, { tab: string; basket: string; to: string; verb: string; done: string }>> = {
  purchase: { tab: "🛒 Acheter", basket: "🛒 À acheter", to: "acheter", verb: "Acheter", done: "Acheté" },
  sale: { tab: "💰 Vendre", basket: "💰 À vendre", to: "vendre", verb: "Vendre", done: "Vendu" },
};
/** In this order when both baskets are validated: what is sold pays what is bought. */
const TRADES: readonly TradeKind[] = ["sale", "purchase"];
/** A Pokémon sold (« Motisma ») is in no pocket. */
const POKEMON_GROUP = "Pokémon";

/** An object of the shop to buy, or one of the bag to sell. */
interface Row {
  item: string;
  pocket: string;
  /** null: not sold yet. */
  price: number | null;
  /** How many the character has. */
  owned: number;
  /** One for a character: in the basket or not, without a quantity. */
  unique: boolean;
  /** The most of it in the basket. */
  most: number;
  /** This merchant pays half as much again for it (S29). */
  bonus: boolean;
}

type Line = { item: string; quantity: number; price: number };
type Basket = Readonly<Record<string, number>>;

const messageOf = (caught: unknown, fallback: string) => (caught instanceof Error ? caught.message : fallback);
const totalOf = (lines: readonly Line[]) => lines.reduce((sum, line) => sum + line.price * line.quantity, 0);

function Quantity({ item, value, most, disabled, onChange }: { item: string; value: number; most: number; disabled: boolean; onChange: (value: number) => void }) {
  return (
    <span className="shop-quantity">
      <button type="button" className="icon-button quantity-step" disabled={disabled || value <= 0} aria-label={`Un de moins : ${item}`} onClick={() => onChange(value - 1)}>−</button>
      <input
        type="text" inputMode="numeric" placeholder="0" maxLength={7} aria-label={`Quantité : ${item}`} disabled={disabled}
        value={value > 0 ? String(value) : ""} onChange={(event) => onChange(Math.min(most, Number(event.target.value.replace(/\D/g, ""))))}
      />
      <button type="button" className="icon-button quantity-step" disabled={disabled || value >= most} aria-label={`Un de plus : ${item}`} onClick={() => onChange(value + 1)}>+</button>
    </span>
  );
}

export default function ShopWindow({ adapter, tableId, characterId, zone, shop, version, onTraded, onClose }: {
  adapter: GameAdapter;
  tableId: string;
  characterId: string;
  zone: string;
  shop: string;
  /** Grows with the journal of the tables: what changed is read at once. */
  version: number;
  /** The bag and the PtdR of the character changed. */
  onTraded: () => void;
  onClose: () => void;
}) {
  const items = useItems();
  const [visit, setVisit] = useState<ShopVisit | null>(null);
  const [goods, setGoods] = useState<readonly ShopGood[]>([]);
  const [kind, setKind] = useState<TradeKind>("purchase");
  const [baskets, setBaskets] = useState<Readonly<Record<TradeKind, Basket>>>({ purchase: {}, sale: {} });
  const [search, setSearch] = useState("");
  const [pocket, setPocket] = useState("");
  const [leaving, setLeaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  // The object whose picture is shown over the page, and the emoji clicked.
  const [picture, setPicture] = useState<string | null>(null);
  const pictureOpener = useRef<HTMLElement | null>(null);
  const closePicture = useCallback(() => {
    setPicture(null);
    pictureOpener.current?.focus();
  }, []);
  const question = useRef<HTMLDivElement>(null);
  useEffect(() => { if (leaving) question.current?.focus(); }, [leaving]);

  // A reading asked before the last change here is older than what is shown.
  const change = useRef(0);
  const show = useCallback((found: ShopVisit) => {
    change.current += 1;
    setVisit(found);
  }, []);
  const enter = useCallback(async () => {
    setError("");
    try {
      const { goods: sold, ...entered } = await adapter.enterShop(tableId, characterId, zone, shop);
      setGoods(sold);
      show(entered);
    } catch (caught) {
      setError(messageOf(caught, "Impossible d'entrer dans ce magasin."));
    }
  }, [adapter, tableId, characterId, zone, shop, show]);
  useEffect(() => { void enter(); }, [enter]);
  const visitId = visit?.id;
  const reading = useRef<Repeated | null>(null);
  useEffect(() => {
    if (!visitId) return undefined;
    reading.current = repeat(async () => {
      const before = change.current;
      const found = await adapter.readShop(visitId);
      if (change.current === before) setVisit(found);
    }, () => QUIET_POLL_MS);
    return () => reading.current?.stop();
  }, [adapter, visitId]);
  useEffect(() => { reading.current?.again(); }, [version]);

  const bag = visit?.bag ?? [];
  const ownedOf = (item: string) => bag.find((line) => line.item.toLowerCase() === item.toLowerCase())?.quantity ?? 0;
  const pocketOf = (item: string, category?: string) => itemInfo(items, item)?.category ?? category ?? OTHER_CATEGORY;
  const rows: Record<TradeKind, Row[]> = {
    purchase: goods.map(({ item, price, pokemonId }) => {
      const owned = ownedOf(item);
      const unique = isUnique(items, item);
      return {
        item, owned, unique, bonus: false, price: pokemonId ? null : price, pocket: pokemonId ? POKEMON_GROUP : pocketOf(item),
        most: !unique ? MOST_IN_BASKET : owned > 0 ? 0 : 1,
      };
    }),
    sale: bag.filter((line) => !line.unique && line.price !== null).map((line) => ({
      item: line.item, owned: line.quantity, unique: false, bonus: line.bonus, price: line.price, pocket: pocketOf(line.item, line.category),
      most: Math.min(line.quantity, MOST_IN_BASKET),
    })),
  };
  // Never more than there is: an object may have left the bag since.
  const linesOf = (of: TradeKind): Line[] => rows[of].flatMap(({ item, price, most }) => {
    const quantity = Math.min(baskets[of][item] ?? 0, most);
    return quantity > 0 && price !== null ? [{ item, quantity, price }] : [];
  });
  const waiting = TRADES.filter((of) => linesOf(of).length > 0);
  const mayTrade = visit?.open === true && visit.masterOnline;

  const put = (item: string, quantity: number) => setBaskets((all) => ({ ...all, [kind]: { ...all[kind], [item]: Math.max(0, quantity) } }));
  const empty = (of: TradeKind) => setBaskets((all) => ({ ...all, [of]: {} }));

  async function act(action: () => Promise<string>, failure: string): Promise<boolean> {
    setError("");
    setNotice("");
    setBusy(true);
    change.current += 1;
    try {
      setNotice(await action());
      onTraded();
      return true;
    } catch (caught) {
      setError(messageOf(caught, failure));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const trade = (of: TradeKind) => act(async () => {
    const lines = linesOf(of);
    const total = totalOf(lines);
    show(await adapter.tradeInShop(visit!.id, of, lines.map(({ item, quantity }) => ({ item, quantity })), total));
    empty(of);
    const done = `${KINDS[of].done} : ${basketText(lines, 6)}, pour ${ptdrText(total)}.`;
    log("action", `${shopLabel(shop)} (${visit!.characterName}) — ${done}`);
    return done;
  }, of === "purchase" ? "Achat impossible." : "Vente impossible.");

  const cancel = (operation: ShopOperation) => act(async () => {
    await adapter.cancelShopOperation(operation.id);
    show(await adapter.readShop(visit!.id));
    log("action", `↩️ ${shopLabel(shop)} (${visit!.characterName}) — annulé : ${operationText(operation)}`);
    return `Annulé : ${operationText(operation)}.`;
  }, "Annulation impossible.");

  async function leave() {
    setBusy(true);
    // Not said to the base (no network): the visit ends there by itself, an hour later.
    if (visit?.open) await adapter.leaveShop(visit.id).catch(() => undefined);
    onClose();
  }
  const askToLeave = () => {
    if (busy) return;
    if (visit?.open && waiting.length > 0) {
      setError("");
      setLeaving(true);
    } else void leave();
  };
  async function buyThenLeave() {
    for (const of of waiting) if (!await trade(of)) return;
    await leave();
  }

  const wanted = folded(search.trim());
  const pockets = [...new Set(rows[kind].map((row) => row.pocket))];
  const order = [...items?.categories ?? [], POKEMON_GROUP];
  pockets.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const chosenPocket = pockets.includes(pocket) ? pocket : "";
  const moveOf = (row: Row) => (row.pocket === CT_CATEGORY ? moveData(row.item.replace(/^CT\s+/i, "")) : undefined);
  const shown = rows[kind].filter((row) => (!chosenPocket || row.pocket === chosenPocket) && folded(`${row.item} ${moveOf(row)?.type ?? ""}`).includes(wanted));
  const lines = linesOf(kind);
  const total = totalOf(lines);
  const after = (visit?.ptdr ?? 0) + (kind === "purchase" ? -total : total);
  const kept = kind === "sale" && bag.some((line) => line.unique || line.price === null);

  const rowOf = (row: Row) => {
    const info = itemInfo(items, row.item);
    const move = moveOf(row);
    const quantity = Math.min(baskets[kind][row.item] ?? 0, row.most);
    const effect = move ? "" : row.pocket === POKEMON_GROUP ? "Un Pokémon : voyez avec le meneur, il ne s'achète pas encore ici." : itemEffectText(info);
    return (
      <li key={row.item} className="shop-row" data-chosen={quantity > 0 || undefined}>
        <div className="shop-item">
          {info?.emoji && (
            <>
              <button
                type="button" className="bag-emoji" aria-label={`Voir l'illustration : ${row.item}`} title="Voir l'illustration"
                onClick={(event) => { pictureOpener.current = event.currentTarget; setPicture(row.item); }}
              >
                {info.emoji}
              </button>
              {" "}
            </>
          )}
          {move ? <>CT <MoveParts name={move.name} move={move} categoryIcon /></> : <><strong>{row.item}</strong><ItemExtra info={info} /></>}
          {row.owned > 0 && !row.unique && <small className="shop-owned"> ×{row.owned.toLocaleString("fr-FR")} dans le sac</small>}
          {effect && <small className="shop-effect">{effect}</small>}
        </div>
        <span className="shop-price">
          {row.price === null ? "à fixer" : ptdrText(row.price)}
          {row.bonus && <small title="Ce marchand donne une fois et demie son prix">×1,5</small>}
        </span>
        <span className="shop-choice">
          {row.price === null ? null : row.unique ? (
            row.most === 0 ? <small className="shop-owned">déjà dans le sac</small> : (
              <button type="button" className="secondary" disabled={busy} aria-label={`${quantity > 0 ? "Retirer du panier" : "Mettre dans le panier"} : ${row.item}`} onClick={() => put(row.item, 1 - quantity)}>
                {quantity > 0 ? "Retirer" : "Ajouter"}
              </button>
            )
          ) : (
            <>
              <Quantity item={row.item} value={quantity} most={row.most} disabled={busy} onChange={(value) => put(row.item, value)} />
              {kind === "sale" && <button type="button" className="link-button" disabled={busy || quantity === row.most} aria-label={`Tout vendre : ${row.item}`} onClick={() => put(row.item, row.most)}>Tout</button>}
            </>
          )}
        </span>
      </li>
    );
  };

  return (
    <Dialog
      className="shop-dialog" titleId="shop-title" title={<>{shopLabel(shop)} <small>{zoneLabel(zone)}</small></>} closeLabel="Quitter le magasin" busy={busy}
      aside={visit && <span className="shop-balance">{visit.characterName || "Personnage sans nom"} · ⭐ <strong>{ptdrText(visit.ptdr)}</strong></span>}
      // Escape in the question goes back to the shop; the picture of an object closes by itself.
      onClose={() => { if (leaving) setLeaving(false); else askToLeave(); }}
      over={(
        <>
          {leaving && visit?.open && (
            <div className="shop-question-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setLeaving(false); }}>
              <div ref={question} className="panel shop-question" role="alertdialog" aria-modal="true" aria-labelledby="shop-question-title" aria-describedby="shop-question-text" tabIndex={-1}>
                <h3 id="shop-question-title">Le panier n'est pas vide</h3>
                <div id="shop-question-text">
                  {waiting.map((of) => <p key={of}>{KINDS[of].basket} : {basketText(linesOf(of), 6)}, pour {ptdrText(totalOf(linesOf(of)))}.</p>)}
                  <p><strong>{waiting.map((of, index) => (index === 0 ? KINDS[of].verb : KINDS[of].to)).join(" et ")} avant de partir ?</strong> Sinon, le panier est vidé.</p>
                </div>
                {!mayTrade && <p className="hint">Aucun meneur de la table n'est connecté : les achats et les ventes attendent son retour.</p>}
                {error && <p className="error" role="alert">{error}</p>}
                <div className="shop-question-actions">
                  <button type="button" className="primary" disabled={busy || !mayTrade} onClick={() => { void buyThenLeave(); }}>Oui</button>
                  <button type="button" className="secondary" disabled={busy} onClick={() => { void leave(); }}>Non</button>
                  <button type="button" className="link-button" disabled={busy} onClick={() => setLeaving(false)}>Rester dans le magasin</button>
                </div>
              </div>
            </div>
          )}
          {picture !== null && <ItemPicture item={picture} info={itemInfo(items, picture)} onClose={closePicture} />}
        </>
      )}
    >
      {error && !leaving && <p className="error" role="alert">{error}</p>}
      {notice && <p className="success" role="status">{notice}</p>}
      {!visit ? !error && <section className="panel"><p className="empty" role="status">Entrée dans le magasin…</p></section> : (
        <>
          {!visit.open ? (
            <p className="notice shop-notice" role="alert">
              {visit.characterName || "Le personnage"} n'est plus dans ce magasin : la table a changé de zone, ou la page est restée longtemps sans être ouverte.{" "}
              <button type="button" className="link-button" disabled={busy} onClick={() => { void enter(); }}>Y retourner</button>
            </p>
          ) : !visit.masterOnline && (
            <p className="notice shop-notice" role="status">Aucun meneur de la table n'est connecté : on peut regarder, les achats et les ventes attendent son retour.</p>
          )}
          <div className="shop-layout">
            <section className="panel shop-goods" role="tabpanel" aria-label={kind === "purchase" ? "Ce que vend le magasin" : "Ce que le magasin achète"}>
              <div className="shop-tools">
                <div className="shop-tabs" role="tablist" aria-label="Acheter ou vendre">
                  {(["purchase", "sale"] as const).map((of) => (
                    <button key={of} type="button" role="tab" className="secondary" aria-selected={kind === of} onClick={() => { setKind(of); setNotice(""); }}>
                      {KINDS[of].tab}{linesOf(of).length > 0 ? ` (${linesOf(of).length})` : ""}
                    </button>
                  ))}
                </div>
                <input type="search" aria-label="Chercher un objet" placeholder="Chercher un objet…" value={search} onChange={(event) => setSearch(event.target.value)} />
              </div>
              {pockets.length > 1 && (
                <div className="shop-pockets" role="group" aria-label="Poche">
                  {["", ...pockets].map((one) => (
                    <button key={one} type="button" className="secondary" aria-pressed={chosenPocket === one} onClick={() => setPocket(one)}>{one ? categoryLabel(one) : "Tout"}</button>
                  ))}
                </div>
              )}
              {rows[kind].length === 0 && <p className="empty">{kind === "sale" ? "Rien à vendre dans le sac." : "Rien à vendre ici."}</p>}
              {rows[kind].length > 0 && shown.length === 0 && <p className="empty">Aucun objet de ce nom.</p>}
              {pockets.map((one) => {
                const inside = shown.filter((row) => row.pocket === one);
                return inside.length > 0 && (
                  <div key={one}>
                    <h3>{categoryLabel(one)}</h3>
                    <ul className="shop-rows" aria-label={one}>{inside.map(rowOf)}</ul>
                  </div>
                );
              })}
              {kept && <p className="hint">Les objets uniques et ceux qui n'ont pas de prix ne se revendent pas.</p>}
            </section>
            <div className="shop-side">
              <section className="panel shop-basket" aria-label="Panier">
                <h3>{KINDS[kind].basket}</h3>
                {lines.length === 0 ? <p className="hint">Le panier est vide.</p> : (
                  <ul className="shop-basket-lines">
                    {lines.map((line) => (
                      <li key={line.item}>
                        <span>{goodsText(line)}</span>
                        <b>{ptdrText(line.price * line.quantity)}</b>
                        <button type="button" className="icon-button quantity-step" disabled={busy} aria-label={`Retirer du panier : ${line.item}`} title="Retirer du panier" onClick={() => put(line.item, 0)}>✕</button>
                      </li>
                    ))}
                  </ul>
                )}
                {lines.length > 0 && (
                  <p className="shop-after" data-negative={after < 0 || undefined}>
                    Total : <strong>{ptdrText(total)}</strong>. Solde après {kind === "purchase" ? "l'achat" : "la vente"} : <strong>{ptdrText(after)}</strong>.
                  </p>
                )}
                <div className="shop-basket-actions">
                  <button type="button" className="primary" disabled={busy || !mayTrade || lines.length === 0} onClick={() => { void trade(kind); }}>
                    {KINDS[kind].verb}{lines.length > 0 ? ` pour ${ptdrText(total)}` : ""}
                  </button>
                  {lines.length > 0 && <button type="button" className="link-button" disabled={busy} onClick={() => empty(kind)}>Vider</button>}
                </div>
              </section>
              {visit.operations.length > 0 && (
                <section className="panel shop-done" aria-label="Pendant cette visite">
                  <h3>🧾 Pendant cette visite</h3>
                  <ShopOperations operations={visit.operations} busy={busy} onCancel={(operation) => { void cancel(operation); }} />
                  <p className="hint">Une fois sorti du magasin, seul un meneur de la table annule.</p>
                </section>
              )}
            </div>
          </div>
        </>
      )}
    </Dialog>
  );
}
