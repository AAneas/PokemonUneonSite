/**
 * The end of the game, proposed to the game master once Giratina-Éthernatos is beaten (demand of 28/12/2026): the
 * discovery « 🏁 Partie terminée » of the table chosen is ticked, as its box among the discoveries of the table does
 * (CharactersScreen, migration 0013). Nothing is ticked by itself: the game master clicks, table by table.
 *
 * ASSUMPTIONS (28/12/2026): « beaten » is a fight won with Giratina-Éthernatos K.O. on the other side, in either of its
 * forms of the Pokédex; the fight is the one of this screen, the only one the site plays against a boss for now.
 */
import { useState } from "react";
import type { GameAdapter } from "../data/gameAdapter";
import type { BattleState } from "../domain/combat/battle";
import { log } from "../logger";
import type { Table } from "../types";

/** The forms of Giratina-Éthernatos in the Pokédex: the last boss of the game. */
export const LAST_BOSS_IDS: readonly string[] = ["U487+890", "U487O+890"];
/** The discovery of a table that tells its game is over (migration 0013). */
export const END_OF_GAME = "apres-jeu";

/** Whether a fight was won against Giratina-Éthernatos: K.O. on the other side, whatever form it took in the fight. */
export function beatLastBoss(battle: BattleState, entries: Readonly<Record<string, { id: string } | undefined>>): boolean {
  if (battle.outcome !== "victoire") return false;
  return battle.combatants.some((one) => one.side === "adversaires" && one.hp <= 0
    && (LAST_BOSS_IDS.includes(entries[one.id]?.id ?? "") || LAST_BOSS_IDS.includes(one.form ?? "")));
}

export function EndGameOffer({ adapter, tables }: {
  adapter: Pick<GameAdapter, "setTableDiscovery">;
  /** The tables of the game master. */
  tables: readonly Table[];
}) {
  // The tables whose game the game master ended from here.
  const [ended, setEnded] = useState<readonly string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (tables.length === 0) return null;
  const over = (table: Table) => ended.includes(table.id) || (table.discoveries?.includes(END_OF_GAME) ?? false);

  async function end(table: Table) {
    setError("");
    setBusy(true);
    try {
      await adapter.setTableDiscovery(table.id, END_OF_GAME, true);
      setEnded((all) => [...all, table.id]);
      log("action", `Découverte de « ${table.name} » : ${END_OF_GAME} cochée après la victoire sur Giratina-Éthernatos`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Changement impossible.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="panel combat-endgame" role="group" aria-label="Fin de la partie">
      <p>🏁 Giratina-Éthernatos est vaincu : la partie est-elle terminée ?</p>
      <div className="combat-endgame-tables">
        {tables.map((table) => (over(table) ? (
          <span key={table.id} className="combat-note">🏁 Partie terminée : {table.name}</span>
        ) : (
          <button key={table.id} className="primary" type="button" disabled={busy} onClick={() => void end(table)}>
            🏁 Partie terminée{tables.length > 1 ? ` : ${table.name}` : ""}
          </button>
        )))}
      </div>
      <p className="combat-note">Rien n'est coché d'office : la case « 🏁 Partie terminée » des découvertes de la table reste modifiable.</p>
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}
