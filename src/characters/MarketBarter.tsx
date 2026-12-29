import { useState, type FormEvent } from "react";
import { itemLabel, useItems } from "../data/itemsData";
import { BARTER_PRICE, barterOffer, barterRefusal, DIGGER_OFFER, TRADER_FORMS, TRADER_NAMES, type Trader } from "../domain/rules/barter";
import type { Character } from "../types";

/*
 * The trade of the market, without an encounter (demand of 28/12/2026): the Sapereau and Excavarenne of the market of
 * the Coin Plante-au-feu belong to trainers, so they are no wild Pokémon. A game master opens it from the bag of a
 * character, for now: the merchant, the object offered, a Baie Nanab of the bag paid, the object received, with the
 * rules of the trade of an encounter (src/domain/rules/barter.ts).
 */

const TRADERS = Object.keys(TRADER_FORMS) as Trader[];

export function MarketBarter({ character, busy, onBarter, onClose }: {
  character: Character;
  busy: boolean;
  /** Makes the trade; gives what refused it, or null once done. */
  onBarter: (trader: Trader, item: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const items = useItems();
  const [trader, setTrader] = useState<Trader>("sapereau");
  // What the Excavarenne of this visit already gave: out of an encounter the base keeps nothing of it, so the list lasts
  // as long as this form stays open, or until the game master says it is another Excavarenne.
  const [given, setGiven] = useState<string[]>([]);
  const [chosen, setChosen] = useState("");
  const [received, setReceived] = useState("");
  const [error, setError] = useState("");
  const formId = TRADER_FORMS[trader];
  const bartered = trader === "excavarenne" ? given : [];
  const offer = barterOffer(formId, bartered);
  const item = offer.includes(chosen) ? chosen : offer[0] ?? "";
  const nanabs = character.items?.find((line) => line.item === BARTER_PRICE)?.quantity ?? 0;
  const refusal = barterRefusal(formId, bartered, item, nanabs);
  const name = character.sheet.name || "Ce personnage";
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!item || refusal || busy) return;
    setError("");
    void onBarter(trader, item).then((refused) => {
      if (refused) {
        setError(refused);
        return;
      }
      if (trader === "excavarenne" && DIGGER_OFFER.includes(item)) setGiven((before) => [...before, item]);
      setReceived(item);
    });
  };
  return (
    <form className="bag-barter" aria-label="Troc du marché" onSubmit={submit}>
      <p className="bag-barter-title">🔁 Troc du marché : un objet contre une Baie Nanab du sac.</p>
      <label>
        <span>Marchand</span>
        <select aria-label="Marchand" value={trader} onChange={(event) => { setTrader(event.target.value as Trader); setReceived(""); setError(""); }}>
          {TRADERS.map((one) => <option key={one} value={one}>{TRADER_NAMES[one]}</option>)}
        </select>
      </label>
      <label>
        <span>Objet proposé</span>
        <select aria-label="Objet proposé" value={item} onChange={(event) => setChosen(event.target.value)}>
          {offer.map((one) => <option key={one} value={one}>{itemLabel(items, one)}</option>)}
        </select>
      </label>
      <button type="submit" className="secondary" disabled={busy || Boolean(refusal)} title={refusal ?? undefined}>Échanger une Baie Nanab</button>
      <button type="button" className="secondary" disabled={busy} onClick={onClose}>Fermer</button>
      <p className="hint" role="status">
        {received ? `Reçu : ${itemLabel(items, received)}. ` : ""}{refusal ?? `${name} a ${nanabs} Baie${nanabs > 1 ? "s" : ""} Nanab.`}
      </p>
      {given.length > 0 && (
        <p className="hint">
          Déjà donné par cet Excavarenne : {given.join(", ")}.{" "}
          <button type="button" className="link-button" title="Un autre Excavarenne a de nouveau toute son offre." onClick={() => setGiven([])}>Autre Excavarenne</button>
        </p>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}
