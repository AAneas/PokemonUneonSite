import { useEffect, useState } from "react";
import { bagFailure } from "../characters/BagPanel";
import { characterName } from "../characters/CharacterPrompts";
import { RecipeTable, WorkshopForm } from "../characters/WorkshopForm";
import { Dialog } from "../components/Dialog";
import type { GameAdapter } from "../data/gameAdapter";
import { WORKSHOP_ITEM } from "../data/workshop";
import { log } from "../logger";
import type { BagItem, Character } from "../types";
import "./shop.css";

/**
 * The workshop, over the page of the table (DOCUMENT_CODAGE.md, slice 5): that of the Regroupement Chantier when the table is
 * there, else the Atelier Pokéball of the bag of the character. Without either, its recipes are only read. A player who does not
 * have the Atelier Pokéball reads only those the bag allows (demand of 31/12/2026).
 */
export default function WorkshopWindow({ adapter, tableId, character, readable, here, wait, onCrafted, onClose }: {
  adapter: GameAdapter;
  tableId: string;
  character: Character | null;
  /** The viewer may read every recipe. */
  readable: boolean;
  /** The table is at the Regroupement Chantier. */
  here: boolean;
  /** Why nothing is made for now; "": nothing. */
  wait: string;
  /** The bag of the character changed. */
  onCrafted: () => void;
  onClose: () => void;
}) {
  // The bag as the last object made left it, until the table is read again.
  const [bag, setBag] = useState<readonly BagItem[]>(character?.items ?? []);
  useEffect(() => setBag(character?.items ?? []), [character?.items]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const portable = bag.some((line) => line.item === WORKSHOP_ITEM && line.quantity > 0);
  const place = here ? "Atelier du Regroupement Chantier" : portable ? WORKSHOP_ITEM : null;

  async function craft(who: Character, result: string, option: number) {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const changed = await adapter.craftItem(tableId, who.id, result, option);
      setBag(changed.items ?? []);
      setNotice(`Fabriqué : ${result}.`);
      log("action", `🛠️ ${characterName(who)} fabrique ${result}`);
      onCrafted();
    } catch (caught) {
      setError(bagFailure(caught, "Fabrication impossible.", "0013"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      className="workshop-dialog" titleId="workshop-title" title={`🛠️ ${character && place ? place : "Recettes de l'atelier"}`}
      aside={character && place && <span className="shop-balance">{characterName(character)}</span>} onClose={onClose}
    >
      <section className="panel">
        {error && <p className="error" role="alert">{error}</p>}
        {wait && character && place && <p className="hint">{wait}</p>}
        {notice && <p className="success" role="status">{notice}</p>}
        {character && place ? (
          <WorkshopForm
            bag={bag} label={`Fabriquer : ${place}`} portable={portable} readable={readable} busy={busy || wait !== ""}
            hint={`Hors combat, avec les ingrédients du sac.${portable ? "" : " Le Miel demande l'Atelier Pokéball."}`}
            onCraft={(result, option) => { void craft(character, result, option); }}
          />
        ) : (
          <>
            <p className="hint">Pour fabriquer, hors combat : l'atelier du Regroupement Chantier (sauf le Miel), ou l'Atelier Pokéball n'importe où.</p>
            {readable && <RecipeTable />}
          </>
        )}
      </section>
    </Dialog>
  );
}
