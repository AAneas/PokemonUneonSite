import { useCallback, useEffect, useRef, useState } from "react";
import { ItemExtra, ItemPicture } from "../characters/BagPanel";
import { moveData, startingMoves } from "../characters/pokemonInfo";
import { folded } from "../components/ComboBox";
import { Dialog } from "../components/Dialog";
import { MoveParts } from "../components/MoveSummary";
import type { GameAdapter } from "../data/gameAdapter";
import { categoryLabel, CT_CATEGORY, isUnique, itemEffectText, itemInfo, OTHER_CATEGORY, sortedBag, useItems } from "../data/itemsData";
import { shopLabel, zoneLabel } from "../data/zoneNames";
import { basketText, goodsText, LEAST_AFTER_PURCHASE, MOST_IN_BASKET, MOST_POKEMON, ptdrText, type BasketLine, type TradeKind, type TradeLine } from "../domain/rules/shop";
import { log } from "../logger";
import { QUIET_POLL_MS, repeat, type Repeated } from "../polling";
import type { ShopGood, ShopOperation, ShopVisit } from "../types";
import { operationText, ShopOperations } from "./ShopOperations";
import "./shop.css";

/**
 * A shop of the zone of the table, over its page (DOCUMENT_CODAGE.md, slice 5; decisions of 30 and 31/12/2026): a basket of
 * what is bought and one of what is sold, each validated at once; leaving with something in a basket asks whether to buy it.
 * The character is in the shop as long as this window is open: what was bought or sold is cancelled here until then. The
 * base decides (migrations 0021 to 0023): it is read again and again, as a game master may give an object, start a fight, or
 * take the table to another zone.
 */

const KINDS: Readonly<Record<TradeKind, { tab: string; basket: string; to: string; verb: string; done: string }>> = {
  purchase: { tab: "🛒 Acheter", basket: "🛒 À acheter", to: "acheter", verb: "Acheter", done: "Acheté" },
  sale: { tab: "💰 Vendre", basket: "💰 À vendre", to: "vendre", verb: "Vendre", done: "Vendu" },
};
/** In this order when both baskets are validated: what is sold pays what is bought. */
const TRADES: readonly TradeKind[] = ["sale", "purchase"];
/** A Pokémon sold (« Motisma ») is in no pocket. */
const POKEMON_GROUP = "Pokémon";
/** The lures, then the CT, come after everything else (demand of 31/12/2026). */
const LAST_POCKETS: readonly string[] = ["Leurres", CT_CATEGORY];
/** « Trésors » is « Exploration » in the shops, and only there (demand of 31/12/2026). */
const TREASURES = "Trésors";
const pocketName = (pocket: string) => (pocket === TREASURES ? "Exploration" : pocket);
const pocketLabel = (pocket: string) => (pocket === POKEMON_GROUP ? `🕹️ ${pocket}` : categoryLabel(pocket).replace(pocket, pocketName(pocket)));

/** An object of the shop to buy, or one of the bag to sell: those made at the workshop have their own line, under the others. */
interface Row {
  /** Its line in the basket. */
  key: string;
  item: string;
  pocket: string;
  /** null: none yet, it is not sold. */
  price: number | null;
  /** How many the character has. */
  owned: number;
  /** One at a time (a unique object): in the basket or not, without a quantity. */
  single: boolean;
  /** The most of it in the basket. */
  most: number;
  /** This merchant pays half as much again for it (S29). */
  bonus: boolean;
  /** Made at the workshop: sold back at the price of what went into it. */
  crafted: boolean;
  /** Others of the same object were made of dearer or cheaper ones: its price tells it from them. */
  among: boolean;
  /** A Pokémon to buy: its form, and its level. */
  pokemon: { id: string; level: number; shiny: boolean } | null;
}

type Line = BasketLine & { key: string; price: number; pokemonId?: string };
type Basket = Readonly<Record<string, number>>;

/** What a line is called: « Potion », « Potion (fabriqués) », « Motisma de Uneon », « Motisma de Uneon chromatique ». */
const rowName = ({ item, crafted, among, price, pokemon }: Row) => (crafted ? `${item} (fabriqués${among ? `, ${ptdrText(price ?? 0)}` : ""})`
  : pokemon?.id.startsWith("U") ? item.replace(/( chromatique)?$/, " de Uneon$1") : item);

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
  // The visit this window opened, which ends with it; `gone`: the window closed before the answer.
  const opened = useRef<string | null>(null);
  const gone = useRef(false);
  const goOut = useCallback(async () => {
    const id = opened.current;
    opened.current = null;
    // Not said to the base (no network): that visit ends when its character next enters a shop.
    if (id) await adapter.leaveShop(id).catch(() => undefined);
  }, [adapter]);
  const enter = useCallback(async () => {
    setError("");
    try {
      const { goods: sold, ...entered } = await adapter.enterShop(tableId, characterId, zone, shop);
      opened.current = entered.id;
      if (gone.current) {
        await goOut();
        return;
      }
      setGoods(sold);
      show(entered);
    } catch (caught) {
      setError(messageOf(caught, "Impossible d'entrer dans ce magasin."));
    }
  }, [adapter, tableId, characterId, zone, shop, show, goOut]);
  useEffect(() => {
    gone.current = false;
    // Once the window is there to stay: React opens it twice while the site is developed, and each entry ends the one before.
    const timer = window.setTimeout(() => { void enter(); });
    return () => {
      window.clearTimeout(timer);
      gone.current = true;
      void goOut();
    };
  }, [enter, goOut]);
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
  // In the order of the list of the objects a game master gives (demand of 31/12/2026).
  const rows: Record<TradeKind, Row[]> = {
    purchase: sortedBag(goods.map(({ item, price, pokemonId, level, shiny }): Row => {
      const owned = pokemonId ? 0 : ownedOf(item);
      const single = !pokemonId && isUnique(items, item);
      return {
        key: item, item, owned, single, bonus: false, crafted: false, among: false, price,
        pocket: pokemonId ? POKEMON_GROUP : pocketOf(item), most: pokemonId ? MOST_POKEMON : !single ? MOST_IN_BASKET : owned > 0 ? 0 : 1,
        pokemon: pokemonId ? { id: pokemonId, level: level ?? 1, shiny } : null,
      };
    }), items),
    // Those made at the workshop just under the others of the same object, at their own prices.
    sale: sortedBag(bag.filter((line) => !line.unique).flatMap((line): Row[] => {
      const { item, crafted = 0 } = line;
      const made = Object.entries(line.craftedValues ?? {}).sort(([a], [b]) => Number(a) - Number(b));
      const common = { item, single: false, pocket: pocketOf(item, line.category), pokemon: null };
      const row = (key: string, owned: number, price: number | null, crafted: boolean): Row[] =>
        (owned > 0 && price ? [{ ...common, key, owned, price, crafted, among: crafted && made.length > 1, bonus: !crafted && line.bonus, most: Math.min(owned, MOST_IN_BASKET) }] : []);
      // No object has a line break in its name.
      return [...row(item, line.quantity - crafted, line.price, false), ...made.flatMap(([value, many]) => row(`${item}\n${value}`, many, Number(value), true))];
    }), items),
  };
  // Never more than there is: an object may have left the bag since.
  const linesOf = (of: TradeKind): Line[] => rows[of].flatMap(({ key, item, price, most, crafted, pokemon }): Line[] => {
    const quantity = Math.min(baskets[of][key] ?? 0, most);
    if (quantity === 0 || price === null) return [];
    return [{ key, item, quantity, price, ...(crafted && { crafted }), ...(pokemon && { level: pokemon.level, pokemonId: pokemon.id }) }];
  });
  const waiting = TRADES.filter((of) => linesOf(of).length > 0);
  const who = visit?.characterName || "Ce personnage";
  /** Why nothing is bought nor sold for now. */
  const wait = visit?.fighting ? `${who} est en combat : les achats et les ventes attendent la fin du combat.`
    : visit?.masterOnline === false ? "Aucun meneur de la table n'est connecté : les achats et les ventes attendent son retour." : "";
  const mayTrade = visit?.open === true && !wait;

  const put = (key: string, quantity: number) => setBaskets((all) => ({ ...all, [kind]: { ...all[kind], [key]: Math.max(0, quantity) } }));
  const empty = (of: TradeKind) => setBaskets((all) => ({ ...all, [of]: {} }));

  async function act(action: () => Promise<string>, failure: string): Promise<boolean> {
    setError("");
    setNotice("");
    setBusy(true);
    change.current += 1;
    try {
      setNotice(await action());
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
    show(await adapter.tradeInShop(visit!.id, of, lines.map(({ item, quantity, price, crafted, level, pokemonId }): TradeLine => ({
      item, quantity, ...(crafted && { crafted, price }), ...(pokemonId && { moves: startingMoves(pokemonId, null, level ?? 1) }),
    })), total));
    empty(of);
    onTraded();
    const done = `${KINDS[of].done} : ${basketText(lines, 6)}, pour ${ptdrText(total)}.`;
    log("action", `${shopLabel(shop)} (${visit!.characterName}) — ${done}`);
    return done;
  }, of === "purchase" ? "Achat impossible." : "Vente impossible.");

  const cancel = (operation: ShopOperation) => act(async () => {
    await adapter.cancelShopOperation(operation.id);
    onTraded();
    show(await adapter.readShop(visit!.id));
    log("action", `↩️ ${shopLabel(shop)} (${visit!.characterName}) — annulé : ${operationText(operation)}`);
    return `Annulé : ${operationText(operation)}.`;
  }, "Annulation impossible.");

  async function leave() {
    setBusy(true);
    await goOut();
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
  const order = [...(items?.categories ?? []).filter((one) => !LAST_POCKETS.includes(one)), POKEMON_GROUP, ...LAST_POCKETS];
  pockets.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const chosenPocket = pockets.includes(pocket) ? pocket : "";
  const moveOf = (row: Row) => (row.pocket === CT_CATEGORY ? moveData(row.item.replace(/^CT\s+/i, "")) : undefined);
  const shown = rows[kind].filter((row) => (!chosenPocket || row.pocket === chosenPocket) && folded(`${rowName(row)} ${moveOf(row)?.type ?? ""}`).includes(wanted));
  const lines = linesOf(kind);
  const total = totalOf(lines);
  const balance = visit?.ptdr ?? 0;
  const after = balance + (kind === "purchase" ? -total : total);
  const tooLow = `Un achat ne fait pas descendre le solde sous ${ptdrText(LEAST_AFTER_PURCHASE)}.`;
  const refused = kind === "purchase" && total > 0 && after < LEAST_AFTER_PURCHASE;
  // Before leaving, what is sold pays what is bought.
  const spent = totalOf(linesOf("purchase"));
  const refusedBeforeLeaving = wait || (spent > 0 && balance + totalOf(linesOf("sale")) - spent < LEAST_AFTER_PURCHASE ? tooLow : "");
  const saleRules = kind === "purchase" ? "" : [
    bag.some((line) => line.unique || line.price === null) && "Les objets uniques et ceux qui n'ont pas de prix ne se revendent pas.",
    pockets.includes(CT_CATEGORY) && "Une CT se revend à la moitié de son prix.",
    rows.sale.some((row) => row.crafted) && "Un objet fabriqué se revend au prix des objets qui ont servi à le faire, sans dépasser le sien.",
  ].filter(Boolean).join(" ");

  const rowOf = (row: Row, index: number, inside: readonly Row[]) => {
    const info = itemInfo(items, row.item);
    const move = moveOf(row);
    const quantity = Math.min(baskets[kind][row.key] ?? 0, row.most);
    const name = rowName(row);
    const under = row.crafted && inside[index - 1]?.item === row.item;
    const effect = move || under ? "" : row.pokemon ? "Il rejoint l'équipe s'il y a une place, sinon le PC avec le Capstick, sinon il attend dans sa Ball fermée." : itemEffectText(info);
    return (
      <li key={row.key} className="shop-row" data-chosen={quantity > 0 || undefined} data-under={under || undefined}>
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
          {move ? <>CT <MoveParts name={move.name} move={move} categoryIcon /></> : <><strong>{row.crafted ? row.item : name}</strong><ItemExtra info={info} /></>}
          {row.pokemon?.shiny && <span title="Chromatique"> ✨</span>}
          {row.pokemon && <small> niveau {row.pokemon.level}</small>}
          {row.crafted && <small className="shop-crafted" title="Fait à l'atelier : il se revend au prix des objets qui ont servi à le faire">Fabriqué</small>}
          {row.owned > 0 && !row.single && <small className="shop-owned"> ×{row.owned.toLocaleString("fr-FR")} dans le sac</small>}
          {effect && <small className="shop-effect">{effect}</small>}
        </div>
        <span className="shop-price">
          {row.price !== null ? ptdrText(row.price) : <span title="Son prix arrive avec la mise à jour de la base">pas encore en vente</span>}
          {row.bonus && <small title="Ce marchand donne une fois et demie son prix">×1,5</small>}
        </span>
        <span className="shop-choice">
          {row.price === null ? null : row.single ? (
            row.most === 0 ? <small className="shop-owned">déjà dans le sac</small> : (
              <button type="button" className="secondary" disabled={busy} aria-label={`${quantity > 0 ? "Retirer du panier" : "Mettre dans le panier"} : ${name}`} onClick={() => put(row.key, 1 - quantity)}>
                {quantity > 0 ? "Retirer" : "Ajouter"}
              </button>
            )
          ) : (
            <>
              <Quantity item={name} value={quantity} most={row.most} disabled={busy} onChange={(value) => put(row.key, value)} />
              {kind === "sale" && <button type="button" className="link-button" disabled={busy || quantity === row.most} aria-label={`Tout vendre : ${name}`} onClick={() => put(row.key, row.most)}>Tout</button>}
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
                {refusedBeforeLeaving && <p className="hint">{refusedBeforeLeaving}</p>}
                {error && <p className="error" role="alert">{error}</p>}
                <div className="shop-question-actions">
                  <button type="button" className="primary" disabled={busy || refusedBeforeLeaving !== ""} onClick={() => { void buyThenLeave(); }}>Oui</button>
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
              {who} n'est plus dans ce magasin : la table a changé de zone, ou un magasin est ouvert pour ce personnage dans une autre page.{" "}
              <button type="button" className="link-button" disabled={busy} onClick={() => { void enter(); }}>Y retourner</button>
            </p>
          ) : wait && <p className="notice shop-notice" role="status">{wait}</p>}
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
                    <button key={one} type="button" className="secondary" aria-pressed={chosenPocket === one} onClick={() => setPocket(one)}>{one ? pocketLabel(one) : "Tout"}</button>
                  ))}
                </div>
              )}
              {rows[kind].length === 0 && <p className="empty">{kind === "sale" ? "Rien à vendre dans le sac." : "Rien à vendre ici."}</p>}
              {rows[kind].length > 0 && shown.length === 0 && <p className="empty">Aucun objet de ce nom.</p>}
              {pockets.map((one) => {
                const inside = shown.filter((row) => row.pocket === one);
                return inside.length > 0 && (
                  <div key={one}>
                    <h3>{pocketLabel(one)}</h3>
                    <ul className="shop-rows" aria-label={pocketName(one)}>{inside.map(rowOf)}</ul>
                  </div>
                );
              })}
              {saleRules && <p className="hint">{saleRules}</p>}
            </section>
            <div className="shop-side">
              <section className="panel shop-basket" aria-label="Panier">
                <h3>{KINDS[kind].basket}</h3>
                {lines.length === 0 ? <p className="hint">Le panier est vide.</p> : (
                  <ul className="shop-basket-lines">
                    {lines.map((line) => (
                      <li key={line.key}>
                        <span>{goodsText(line)}</span>
                        <b>{ptdrText(line.price * line.quantity)}</b>
                        <button type="button" className="icon-button quantity-step" disabled={busy} aria-label={`Retirer du panier : ${goodsText({ ...line, quantity: 1 })}`} title="Retirer du panier" onClick={() => put(line.key, 0)}>✕</button>
                      </li>
                    ))}
                  </ul>
                )}
                {lines.length > 0 && (
                  <p className="shop-after" data-negative={after < 0 || undefined}>
                    Total : <strong>{ptdrText(total)}</strong>. Solde après {kind === "purchase" ? "l'achat" : "la vente"} : <strong>{ptdrText(after)}</strong>.
                  </p>
                )}
                {refused && <p className="shop-refused" role="status">{tooLow}</p>}
                <div className="shop-basket-actions">
                  <button type="button" className="primary" disabled={busy || !mayTrade || refused || lines.length === 0} onClick={() => { void trade(kind); }}>
                    {KINDS[kind].verb}{lines.length > 0 ? ` pour ${ptdrText(total)}` : ""}
                  </button>
                  {lines.length > 0 && <button type="button" className="link-button" disabled={busy} onClick={() => empty(kind)}>Vider</button>}
                </div>
              </section>
              {visit.operations.length > 0 && (
                <section className="panel shop-done" aria-label="Depuis l'ouverture du magasin">
                  <h3>🧾 Depuis l'ouverture du magasin</h3>
                  <ShopOperations operations={visit.operations} busy={busy} onCancel={(operation) => { void cancel(operation); }} />
                  <p className="hint">Tout s'annule ici tant que cette fenêtre est ouverte ; ensuite, seul un meneur de la table annule.</p>
                </section>
              )}
            </div>
          </div>
        </>
      )}
    </Dialog>
  );
}
