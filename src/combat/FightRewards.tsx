/**
 * The end of a fight of a table, for its game master: how it was written, the object of the zone (§17) that each wild Pokémon beaten or caught
 * left (the base drew it, RunningFight asked for it), then the PtdR (questionnaire 95) and the level the site proposes.
 */
import { useState } from "react";
import { hourForm } from "../data/dayForms";
import type { GameAdapter } from "../data/gameAdapter";
import { FINDER_TITLE } from "../data/zoneGoods";
import type { Combatant } from "../domain/combat/battle";
import type { Moment } from "../domain/rules/clock";
import { PTDR_BASES, ptdrProposal } from "../domain/rules/gym";
import { listed, ofName } from "../domain/words";
import type { Character } from "../types";
import { isTaken, receiverOf, type FightEnd, type TableFight } from "./tableFight";
import { teamOf } from "./tableFighters";

export function FightRewards({ adapter, fight, moment, nameOf, onUpdate, onRetry }: {
  adapter: GameAdapter;
  fight: TableFight;
  moment: Moment | null;
  /** The name of a form. */
  nameOf: (formId: string) => string;
  onUpdate: (change: (fight: TableFight) => TableFight) => void;
  /** Writes the end of the fight again, and asks for the objects nobody has yet. */
  onRetry: () => void;
}) {
  /** The PtdR typed in place of those proposed. */
  const [typedPtdr, setTypedPtdr] = useState<string | null>(null);
  const [rewarding, setRewarding] = useState(false);
  const { battle, characters, foes, kind, tableId, end } = fight;
  const outcome = battle.outcome;
  if (!outcome) return null;
  if (!fight.official) return <div className="panel arena-reward" role="status" aria-label="Fin du combat"><p>Fin de l'essai : les fiches et la rencontre n'ont pas changé.</p></div>;

  const saving = fight.sheet === "pending";
  const wildOf = (id: string) => battle.combatants.find((one) => one.id === id);
  const beaten = foes.filter(({ id }) => (wildOf(id)?.hp ?? 1) <= 0);
  /** A wild Pokémon was beaten, even when the last one was caught or left. */
  const won = outcome === "victoire" || (outcome !== "défaite" && beaten.length > 0);
  const top = (kept: (one: Combatant) => boolean) => Math.max(0, ...battle.combatants.filter((one) => kept(one) && (one.entered || !one.waiting)).map((one) => one.level));
  const theirs = top((one) => one.side === "adversaires" && (!won || beaten.length === 0 || one.hp <= 0));
  // The same for everybody: from the strongest Pokémon of each side. « Étrennes » doubles what is won.
  const ours = top((one) => one.side === "joueurs");
  const doubled = won && battle.sides.joueurs.coins === true;
  const proposal = (won || outcome === "défaite") && ours > 0 && theirs > 0
    ? Math.abs(ptdrProposal(kind === "rencontre" ? PTDR_BASES.sauvage : PTDR_BASES.dresseur, theirs, ours, won ? "victoire" : "défaite")) * (doubled ? 2 : 1) : null;
  const amount = typedPtdr === null ? proposal ?? 0 : Math.max(0, Math.floor(Number(typedPtdr) || 0));
  const waiting = characters.filter((character) => !end.ptdr[character.id]);
  const several = characters.length > 1;

  async function reward(task: () => Promise<Partial<FightEnd>>, fallback: string) {
    setRewarding(true);
    try {
      const change = await task();
      onUpdate((current) => ({ ...current, end: { ...current.end, ...change, error: undefined } }));
    } catch (caught) {
      onUpdate((current) => ({ ...current, end: { ...current.end, error: caught instanceof Error ? caught.message : fallback } }));
    } finally {
      setRewarding(false);
    }
  }

  /** The same PtdR for each character of the fight; those who already have theirs, when one could not be written, are left. */
  const givePtdr = (change: number) => reward(async () => {
    // What its journal of the PtdR says (migration 0021).
    const wild = (won ? beaten : foes).map(({ id }) => fight.entries[id].nameFr);
    const note = `${won ? "Victoire" : "Défaite"} contre ${wild.length > 0 ? `${listed(wild)} sauvage${wild.length > 1 ? "s" : ""}` : fight.name}`;
    for (const character of waiting) {
      // Added to the balance of the sheet as it is now; it may go under 0 (DOCUMENT_CODAGE.md, section 17).
      const changed = change === 0 ? null : await adapter.changePtdr(tableId, character.id, change, "battle", note);
      const given = { change, total: changed?.ptdr ?? null };
      onUpdate((current) => ({ ...current, end: { ...current.end, ptdr: { ...current.end.ptdr, [character.id]: given } } }));
    }
    return {};
  }, "PtdR impossibles à enregistrer.");

  const raiseTeam = (character: Character) => reward(async () => {
    // Named by the form of the hour it is: the hour may have changed since the fight read the sheets.
    const labels = Object.fromEntries(teamOf(character).map((pokemon) => [pokemon.id, pokemon.nickname.trim() || nameOf(hourForm(pokemon.formId, pokemon.sex, moment))]));
    await adapter.levelUpTeam(tableId, character.id, 1, labels);
    return { levels: { ...end.levels, [character.id]: (end.levels[character.id] ?? 0) + 1 } };
  }, "Montée de niveau impossible.");

  return (
    <div className="panel arena-reward" role="status" aria-label="Fin du combat">
      <p className="combat-note">{saving ? "Enregistrement des PV et des statuts…" : fight.sheet === "done" ? "PV et statuts enregistrés sur les fiches." : `Non enregistré : ${fight.sheet}`}</p>
      {!saving && fight.sheet !== "done" && <button className="secondary" type="button" onClick={onRetry}>Réessayer</button>}
      {foes.filter((foe) => isTaken(foe, battle)).map((foe) => {
        const encounter = fight.encounters[foe.encounter];
        if (!encounter || (!encounter.loot && saving)) return null;
        const { loot } = encounter;
        const name = wildOf(foe.id)?.name ?? nameOf(encounter.formId);
        const error = end.lootErrors?.[foe.id];
        return (
          <div key={foe.id} className="arena-reward-row" role="group" aria-label={foes.length > 1 ? `Objet laissé par ${name}` : "Objet laissé"}>
            {loot ? (
              <p>🎁 {loot.item ? <>{name} laisse <strong>{loot.item}</strong> à {loot.characterName || "un personnage"}.</> : `${foes.length > 1 ? `${name} : aucun` : "Aucun"} objet laissé dans cette zone.`}</p>
            ) : (
              <>
                {error && <span className="error" role="alert">Objet laissé : {error}</span>}
                <button className="secondary" type="button" onClick={onRetry}>🎁 Donner l'objet laissé{foes.length > 1 ? ` par ${name}` : ""} à {receiverOf(fight, foe, battle).sheet.name}</button>
              </>
            )}
            {loot?.item && characters.find((character) => character.id === loot.characterId)?.title === FINDER_TITLE && (
              <small className="combat-note">Titre {FINDER_TITLE} : deux tirages, le plus rare est gardé.</small>
            )}
          </div>
        );
      })}
      {proposal !== null && waiting.length > 0 && (
        <div className="arena-reward-row" role="group" aria-label={won ? "PtdR gagnés" : "PtdR perdus"}>
          <label>💰 {won ? "PtdR gagnés" : "PtdR perdus"}{several ? " par chacun" : ""}{" "}
            <input type="number" min={0} step={1} value={typedPtdr ?? String(proposal)} onChange={(event) => setTypedPtdr(event.target.value)} />
          </label>
          <button className="secondary" type="button" disabled={rewarding || saving} onClick={() => void givePtdr(won ? amount : -amount)}>
            {won ? "Donner" : "Retirer"} les PtdR{several ? " à chacun" : ` à ${characters[0].sheet.name}`}
          </button>
          {doubled && <small className="combat-note">« Étrennes » : gain doublé.</small>}
        </div>
      )}
      {characters.map((character) => {
        const name = character.sheet.name;
        const given = end.ptdr[character.id];
        const levels = end.levels[character.id] ?? 0;
        if (!given && !won && outcome !== "capture") return null;
        return (
          <div key={character.id} className="arena-reward-row" role="group" aria-label={`Récompenses ${ofName(name)}`}>
            <strong>{name}</strong>
            {given && <span>💰 {given.change >= 0 ? `${given.change} PtdR donnés` : `${-given.change} PtdR retirés`}{given.total === null ? "" : ` (${given.total} désormais)`}</span>}
            {(won || outcome === "capture") && (
              <button
                className="secondary" type="button" disabled={rewarding || saving} title={`Toute l'équipe ${ofName(name)} monte d'un niveau, comme avec le bouton de sa fiche`}
                onClick={() => void raiseTeam(character)}
              >
                ⬆️ Monter l'équipe d'un niveau{levels > 0 ? ` (+${levels})` : ""}
              </button>
            )}
          </div>
        );
      })}
      {end.error && <p className="error" role="alert">{end.error}</p>}
    </div>
  );
}
