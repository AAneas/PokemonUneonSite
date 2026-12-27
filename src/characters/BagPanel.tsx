import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type RefObject } from "react";
import { ComboBox, folded, type ComboOption } from "../components/ComboBox";
import { useFloatingBelow } from "../components/floating";
import { TypeIcon } from "../components/TypeIcon";
import type { GameAdapter } from "../data/gameAdapter";
import { categoryLabel, CT_CATEGORY, itemExtra, itemInfo, itemLabel, OTHER_CATEGORY, sortedBag, useItems, type ItemInfo, type ItemsData } from "../data/itemsData";
import { isMissingFunction } from "../data/rpc";
import { log } from "../logger";
import type { BagItem, Character, Table, TableItem } from "../types";
import { CtPicker } from "./CtPicker";

/*
 * The bag of a character (migration 0011, questionnaire 79): its objects by category, the effect of each under the
 * pointer; a game master of a table where it plays fills it or takes out of it; its player gives objects to another
 * character of the table. The Capstick is a rare object of the character, given by the box of the sheet.
 */

/** The most of one object a bag keeps, as the base. */
const MOST = 1_000_000_000;

export function bagFailure(caught: unknown, fallback: string): string {
  if (isMissingFunction(caught)) return `${fallback.replace(/\.$/, "")} : la base n'est pas encore à jour (migration 0011).`;
  return caught instanceof Error ? caught.message : fallback;
}

/** The bag after a Pokémon holds `item` (null: none) instead of `held`: what the base does, before it is read again. */
export function bagAfterHold(bag: readonly BagItem[], item: string | null, held: string | null): BagItem[] {
  const next = new Map(bag.map((line) => [line.item, line.quantity]));
  if (item !== null) next.set(item, (next.get(item) ?? 0) - 1);
  if (held !== null) next.set(held, (next.get(held) ?? 0) + 1);
  return [...next].filter(([, quantity]) => quantity > 0)
    .map(([name, quantity]) => ({ item: name, quantity }))
    .sort((a, b) => a.item.localeCompare(b.item, "fr"));
}

/** What is told at the right of an object: what a berry cures, the type of a stone, the Pokémon of a fossil. */
export function ItemExtra({ info }: { info: ItemInfo | null }) {
  const extra = itemExtra(info);
  if (!extra) return null;
  if (extra.cures) {
    return (
      <span className="item-extra" title={`Soigne : ${extra.cures.map((cure) => cure.label.toLowerCase()).join(", ")}`}>
        {extra.cures.map((cure) => (cure.type
          ? <TypeIcon key={cure.label} type={cure.type} />
          : <span key={cure.label} aria-hidden="true">{cure.emoji}</span>))}
      </span>
    );
  }
  if (extra.type) return <span className="item-extra"><TypeIcon type={extra.type} /> {extra.type}</span>;
  return <span className="item-extra">{extra.pokemon}</span>;
}

/** The lines of a bag by category, in the order of the rules; the Capstick among the rare objects. */
function bagGroups(bag: readonly BagItem[], data: ItemsData | null, capstick: boolean) {
  const groups = new Map<string, Array<BagItem & { capstick?: true }>>();
  if (capstick) groups.set("Objets rares", [{ item: "Capstick", quantity: 1, capstick: true }]);
  for (const line of sortedBag(bag, data)) {
    const category = itemInfo(data, line.item)?.category ?? line.category ?? OTHER_CATEGORY;
    groups.set(category, [...(groups.get(category) ?? []), line]);
  }
  const order = data?.categories ?? [];
  const rank = (category: string) => (order.includes(category) ? order.indexOf(category) : order.length);
  return [...groups].sort(([a], [b]) => rank(a) - rank(b));
}

export function BagPanel({ adapter, character, own, masterTable, contextTable, tables, onChanged }: {
  adapter: GameAdapter;
  character: Character;
  /** The viewer is its player. */
  own: boolean;
  /** A table where the character plays and that the viewer leads: they fill the bag. */
  masterTable: string | null;
  /** The table the sheet was opened from, if any. */
  contextTable: string | null;
  tables: Table[];
  onChanged: (character: Character) => void;
}) {
  const data = useItems();
  const bag = character.items ?? [];
  const [stepping, setStepping] = useState<string | null>(null);
  const [stepError, setStepError] = useState("");
  const groups = useMemo(() => bagGroups(bag, data, character.capstick === true), [bag, data, character.capstick]);
  // Without the migration 0011 the base gives no bag: only a game master is told.
  if (character.items === undefined) {
    return masterTable ? <section className="panel bag-panel" aria-label="Sac"><p className="hint">Le sac attend la mise à jour de la base (migration 0011).</p></section> : null;
  }
  const empty = groups.length === 0;
  /** One more or one less of an object, by a game master: at 0 it leaves the bag. */
  const step = async (item: string, by: 1 | -1) => {
    if (!masterTable || stepping) return;
    setStepping(item);
    setStepError("");
    try {
      onChanged({ ...character, items: await adapter.addItem(masterTable, character.id, item, by) });
    } catch (caught) {
      setStepError(bagFailure(caught, by > 0 ? "Ajout impossible." : "Retrait impossible."));
    } finally {
      setStepping(null);
    }
  };
  return (
    <section className="panel bag-panel" aria-labelledby="sheet-bag">
      <header className="sheet-header">
        <h2 id="sheet-bag">🎒 Sac</h2>
      </header>
      {empty && <p className="empty">Le sac est vide.</p>}
      {groups.map(([category, lines]) => (
        <div key={category} className="bag-group">
          <h3>{categoryLabel(category)}</h3>
          <ul className="bag-lines">
            {lines.map((line) => {
              const info = itemInfo(data, line.item);
              return (
                <li key={line.item} className="bag-line" title={info?.effect || undefined}>
                  <span>{itemLabel(data, line.item)}<ItemExtra info={info} /></span>
                  {!line.capstick && <b aria-label={`${line.quantity} exemplaire${line.quantity > 1 ? "s" : ""}`}>×{line.quantity.toLocaleString("fr-FR")}</b>}
                  {!line.capstick && masterTable && (
                    <span className="bag-stepper">
                      <button type="button" className="icon-button" disabled={stepping !== null || line.quantity >= MOST} aria-label={`Ajouter un exemplaire : ${line.item}`} onClick={() => { void step(line.item, 1); }}>▲</button>
                      <button type="button" className="icon-button" disabled={stepping !== null} aria-label={`Retirer un exemplaire : ${line.item}`} onClick={() => { void step(line.item, -1); }}>▼</button>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {stepError && <p className="error" role="alert">{stepError}</p>}
      {masterTable && <BagFiller adapter={adapter} character={character} tableId={masterTable} data={data} onChanged={onChanged} />}
      {/* Its player gives; so does the game master who made an NPC (a shopkeeper, a professor…). */}
      {own && bag.length > 0 && (
        <BagGift adapter={adapter} character={character} contextTable={contextTable} tables={tables} data={data} onChanged={onChanged} />
      )}
    </section>
  );
}

/**
 * The pocket of an object of no list, chosen by the game master the first time it goes in a bag, for this table
 * (demand of 27/12/2026): a pocket ticked, or else the one typed, created then. It floats under the form of the bag.
 */
function PocketDialog({ item, pockets, anchor, onChoose, onCancel }: {
  item: string;
  pockets: string[];
  anchor: RefObject<HTMLElement | null>;
  onChoose: (pocket: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [typed, setTyped] = useState("");
  const [chosen, setChosen] = useState("");
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useFloatingBelow(anchor, box, true, false);
  const wanted = typed.replace(/\s+/g, " ").trim().slice(0, 40);
  const shown = wanted ? pockets.filter((pocket) => folded(pocket).includes(folded(wanted))) : pockets;
  // The pocket ticked while it shows; else the one typed (an existing one when it is the same, case and accents aside).
  const pocket = (chosen && shown.includes(chosen) ? chosen : "")
    || (wanted ? pockets.find((one) => folded(one) === folded(wanted)) ?? wanted : "");
  const confirm = () => {
    if (!pocket || busy) return;
    setBusy(true);
    void onChoose(pocket).finally(() => setBusy(false));
  };
  // Enter in the field stores the object, without sending the form of the bag.
  const enter = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    confirm();
  };

  return (
    <div ref={box} className="phobia-menu bag-pocket-dialog" role="dialog" aria-label={`Poche de « ${item} »`}>
      <p>« {item} » n'est pas dans la liste des objets : dans quelle poche du sac va-t-il, pour cette table ? Cochez-en une, ou tapez le nom d'une nouvelle.</p>
      <div className="phobia-search">
        <input type="search" aria-label="Rechercher ou créer une poche" placeholder="Rechercher ou nommer une poche…" value={typed} maxLength={40} onChange={(event) => setTyped(event.target.value)} onKeyDown={enter} />
      </div>
      {wanted && !pockets.some((one) => folded(one) === folded(wanted)) && !(chosen && shown.includes(chosen)) && (
        <p className="hint">Nouvelle poche : « {wanted} »</p>
      )}
      <div className="bag-pocket-choices" role="radiogroup" aria-label="Poches">
        {shown.map((pocket) => (
          <label key={pocket}>
            <input type="radio" name="bag-pocket" checked={chosen === pocket} onChange={() => setChosen(pocket)} />
            {categoryLabel(pocket)}
          </label>
        ))}
      </div>
      <div className="bag-pocket-actions">
        <button type="button" className="primary" disabled={!pocket || busy} onClick={confirm}>
          Ranger et ajouter
        </button>
        <button type="button" className="secondary" disabled={busy} onClick={onCancel}>Annuler</button>
      </div>
    </div>
  );
}

/** A game master puts objects in the bag, or takes some out: those of the rules, or one they name. */
function BagFiller({ adapter, character, tableId, data, onChanged }: {
  adapter: GameAdapter;
  character: Character;
  tableId: string;
  data: ItemsData | null;
  onChanged: (character: Character) => void;
}) {
  const [category, setCategory] = useState("");
  const [name, setName] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  // The objects the game masters of this table named, with their pocket (migration 0012).
  const [tableItems, setTableItems] = useState<TableItem[]>([]);
  useEffect(() => {
    let current = true;
    adapter.listTableItems(tableId).then((found) => { if (current) setTableItems(found); }, () => undefined);
    return () => { current = false; };
  }, [adapter, tableId]);
  // The Capstick is given by the box of the sheet, not put in the bag. The pocket of the CT offers a CT of each move
  // of the game; at the right: what a care gives back (« 20 PV »), what a berry cures, the type of a stone, the Pokémon
  // of a fossil; then the objects of this table.
  const choices = useMemo((): ComboOption[] => {
    if (category === CT_CATEGORY) return [];
    const listed = (data?.items ?? [])
      .filter((item) => item.name.toLowerCase() !== "capstick" && (!category || item.category === category))
      .map((item): ComboOption => {
        const extra = itemExtra(item) ? <ItemExtra info={item} /> : undefined;
        return { value: item.name, emoji: item.emoji, hint: item.heals ?? extra ?? (category ? undefined : item.category), title: item.effect || undefined };
      });
    const named = tableItems
      .filter((item) => !itemInfo(data, item.item) && (!category || item.category === category))
      .map((item): ComboOption => ({ value: item.item, hint: category ? undefined : item.category }));
    return [...listed, ...named];
  }, [category, data, tableItems]);
  const count = Math.trunc(Number(quantity));
  const valid = name.trim() !== "" && Number.isFinite(count) && count >= 1 && count <= MOST;
  const [asking, setAsking] = useState(false);
  const bag = character.items ?? [];
  // The pockets of the rules, then those the game masters of this table created.
  const rules = data?.categories ?? [];
  const pockets = [
    ...rules,
    ...[...new Set([...tableItems.map((item) => item.category), ...bag.flatMap((line) => (line.category ? [line.category] : []))])]
      .filter((pocket) => !rules.includes(pocket)).sort((a, b) => a.localeCompare(b, "fr")),
  ];
  /** An object of no list whose pocket nobody chose yet at this table: the game master is asked. */
  const unknown = (item: string) => !itemInfo(data, item)
    && !tableItems.some((one) => folded(one.item) === folded(item)) && !bag.some((line) => line.item === item && line.category);

  async function change(sign: 1 | -1, pocket?: string) {
    if (!valid) return;
    if (sign > 0 && !pocket && unknown(name.trim())) {
      setAsking(true);
      return;
    }
    setError("");
    setBusy(true);
    try {
      if (pocket) {
        await adapter.setItemPocket(tableId, name.trim(), pocket);
        setTableItems((current) => [...current.filter((one) => folded(one.item) !== folded(name.trim())), { item: name.trim(), category: pocket }]);
      }
      const items = await adapter.addItem(tableId, character.id, name.trim(), sign * count);
      log("action", `🎒 ${sign > 0 ? "Ajout" : "Retrait"} de ${name.trim()} ×${count} (${character.sheet.name})`);
      onChanged({ ...character, items });
      setName("");
      setQuantity("1");
      setAsking(false);
    } catch (caught) {
      setError(bagFailure(caught, sign > 0 ? "Ajout impossible." : "Retrait impossible."));
    } finally {
      setBusy(false);
    }
  }

  const submit = (event: FormEvent) => { event.preventDefault(); void change(1); };
  return (
    <form ref={formRef} className="bag-form" aria-label="Remplir le sac" onSubmit={submit}>
      <select aria-label="Catégorie" value={category} onChange={(event) => setCategory(event.target.value)}>
        <option value="">Toutes les catégories</option>
        {(data?.categories ?? []).filter((item) => item !== OTHER_CATEGORY).map((item) => <option key={item} value={item}>{categoryLabel(item)}</option>)}
      </select>
      {category === CT_CATEGORY
        ? <CtPicker value={name} onChange={setName} />
        : (
          <ComboBox
            ariaLabel="Objet"
            value={name}
            maxLength={60}
            placeholder="Objet (de la liste ou autre)"
            options={choices}
            onChange={setName}
            stepper
          />
        )}
      <input className="bag-quantity" type="number" aria-label="Quantité" min={1} max={MOST} value={quantity} onChange={(event) => setQuantity(event.target.value)} />
      <button type="submit" className="secondary" disabled={!valid || busy}>Ajouter</button>
      <button type="button" className="secondary" disabled={!valid || busy} onClick={() => { void change(-1); }}>Retirer</button>
      {asking && <PocketDialog item={name.trim()} pockets={pockets} anchor={formRef} onChoose={(pocket) => change(1, pocket)} onCancel={() => setAsking(false)} />}
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}

/** Its player gives objects to another character of the table, an NPC too; a restore point comes first. */
function BagGift({ adapter, character, contextTable, tables, data, onChanged }: {
  adapter: GameAdapter;
  character: Character;
  contextTable: string | null;
  tables: Table[];
  data: ItemsData | null;
  onChanged: (character: Character) => void;
}) {
  const bag = sortedBag(character.items ?? [], data);
  const choices = character.tableIds.filter((id) => tables.some((table) => table.id === id));
  const first = (contextTable && choices.includes(contextTable) ? contextTable : null)
    ?? character.activeIn.find((id) => choices.includes(id)) ?? choices[0] ?? null;
  const [open, setOpen] = useState(false);
  const [tableId, setTableId] = useState<string | null>(first);
  const [item, setItem] = useState(bag[0]?.item ?? "");
  const [quantity, setQuantity] = useState("1");
  const [recipients, setRecipients] = useState<Array<{ id: string; name: string }> | null>(null);
  const [to, setTo] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => setTableId(first), [first]);
  useEffect(() => {
    if (!open || !tableId) return;
    let current = true;
    setRecipients(null);
    adapter.listTableCharacters(tableId).then((found) => {
      if (!current) return;
      const others = found.filter((one) => one.id !== character.id && !one.draft)
        .map((one) => ({ id: one.id, name: `${one.full ? one.sheet.name : one.name || "Personnage sans nom"}${one.npc ? " (PNJ)" : ""}` }));
      setRecipients(others);
      setTo((chosen) => (others.some((one) => one.id === chosen) ? chosen : others[0]?.id ?? ""));
    }, (caught: unknown) => { if (current) setError(bagFailure(caught, "Lecture des personnages de la table impossible.")); });
    return () => { current = false; };
  }, [adapter, open, tableId, character.id]);

  if (choices.length === 0) return null;
  const held = bag.find((line) => line.item === item);
  const count = Math.trunc(Number(quantity));
  const valid = held !== undefined && Number.isFinite(count) && count >= 1 && count <= held.quantity && to !== "" && tableId !== null;
  const tableName = (id: string) => tables.find((table) => table.id === id)?.name ?? "la table";

  async function give(event: FormEvent) {
    event.preventDefault();
    if (!valid || !tableId) return;
    setError("");
    setBusy(true);
    try {
      const items = await adapter.giveItem(tableId, character.id, item, count, to);
      const toName = recipients?.find((one) => one.id === to)?.name ?? "";
      log("action", `🎁 ${character.sheet.name} donne ${item} ×${count} à ${toName}`);
      onChanged({ ...character, items });
      setOpen(false);
      setQuantity("1");
    } catch (caught) {
      setError(bagFailure(caught, "Don impossible."));
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <div className="bag-gift">
        <button type="button" className="secondary" onClick={() => { setOpen(true); setItem((chosen) => (bag.some((line) => line.item === chosen) ? chosen : bag[0]?.item ?? "")); }}>🎁 Donner…</button>
      </div>
    );
  }
  return (
    <form className="bag-form bag-gift" aria-label="Donner un objet" onSubmit={(event) => { void give(event); }}>
      {choices.length > 1 && (
        <select aria-label="Table" value={tableId ?? ""} onChange={(event) => setTableId(event.target.value || null)}>
          {choices.map((id) => <option key={id} value={id}>{tableName(id)}</option>)}
        </select>
      )}
      <select aria-label="Objet à donner" value={item} onChange={(event) => setItem(event.target.value)}>
        {bag.map((line) => <option key={line.item} value={line.item}>{`${itemLabel(data, line.item)} (×${line.quantity})`}</option>)}
      </select>
      <input className="bag-quantity" type="number" aria-label="Quantité à donner" min={1} max={held?.quantity ?? 1} value={quantity} onChange={(event) => setQuantity(event.target.value)} />
      <select aria-label="À" value={to} disabled={!recipients?.length} onChange={(event) => setTo(event.target.value)}>
        {recipients === null && <option value="">Chargement…</option>}
        {recipients?.length === 0 && <option value="">Aucun autre personnage à cette table</option>}
        {recipients?.map((one) => <option key={one.id} value={one.id}>{one.name}</option>)}
      </select>
      <button type="submit" className="secondary" disabled={!valid || busy}>Donner</button>
      <button type="button" className="secondary" disabled={busy} onClick={() => setOpen(false)}>Annuler</button>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}
