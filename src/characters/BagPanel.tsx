import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type RefObject } from "react";
import { ComboBox, folded, type ComboOption } from "../components/ComboBox";
import { useFloatingBelow } from "../components/floating";
import { TypeIcon } from "../components/TypeIcon";
import type { GameAdapter } from "../data/gameAdapter";
import { badgeTypes } from "../data/badges";
import type { EvolutionStage } from "../data/evolution";
import {
  categoryLabel, CT_CATEGORY, itemEffectText, itemExtra, itemInfo, itemLabel, itemUse, lureType, OTHER_CATEGORY, resaleText, sortedBag, TERA_BRACELET,
  TERA_MEGA_BRACELET, useItems, VITAMIN_LABELS, VITAMIN_MOST, VITAMIN_POINTS, vitaminStat,
  type ItemInfo, type ItemsData, type ItemUse,
} from "../data/itemsData";
import { usePokedex } from "../data/pokemonData";
import { isMissingFunction } from "../data/rpc";
import { canCraft, FORM_ITEMS, ingredientInBag, otherForms, shownTypes, SILVALLY_ROBOT, SILVALLY_TYPES, WORKSHOP_RECIPES } from "../data/workshop";
import { rememberLure } from "../fishingLure";
import { log } from "../logger";
import type { BagItem, Character, ItemChoice, OwnedPokemon, Table, TableItem } from "../types";
import { CtPicker } from "./CtPicker";

/*
 * The bag of a character (migration 0011, questionnaire 79): its objects by category, the effect of each under the
 * pointer; a game master of a table where it plays fills it or takes out of it; its player gives objects to another
 * character of the table. The Capstick is a rare object of the character, given by the box of the sheet. A click on an
 * object of the bag uses it (migration 0013), but for the Balls, the objects held, the Épice bonus, the treasures (but
 * Repousse and Miel), the fossils and the Canne à Pêche.
 */

/** The most of one object a bag keeps, as the base. */
const MOST = 1_000_000_000;

export function bagFailure(caught: unknown, fallback: string, migration = "0011"): string {
  if (isMissingFunction(caught)) return `${fallback.replace(/\.$/, "")} : la base n'est pas encore à jour (migration ${migration}).`;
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
        {extra.cures.map((cure) => <span key={cure.label} aria-hidden="true">{cure.emoji}</span>)}
      </span>
    );
  }
  // The logo of the type is enough (demand of 27/12/2026).
  if (extra.type) return <span className="item-extra"><TypeIcon type={extra.type} /></span>;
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

/** The evolutions an object gives a Pokémon: those whose condition names it (« Pierre Lune », « Nv30, Protecteur »). */
export function evolutionsWith(stages: readonly EvolutionStage[], item: string): EvolutionStage[] {
  const name = item.toLowerCase();
  return stages.filter((stage) => (stage.condition ?? "").toLowerCase().includes(name));
}

/**
 * What a click on an object of the bag opens (demand of 27/12/2026): its effect, the Pokémon of the team it is used
 * on, « Utiliser ». A CT asks which Pokémon learns it (when several may) and, beyond four moves, which one it forgets;
 * a stone, the Pokémon that evolves and into what; a vitamin tells what it raises; the Bracelet Téra takes the type of a
 * badge; for a game master, it changes into the Bracelet Téra-Méga. Repousse, Miel and the lures name no Pokémon.
 */
function ItemUseForm({ item, info, use, team, labelOf, stagesOf, learnsCt, teraTypes, teraType, lure, upgrade, busy, onUse, onUpgrade, onCancel }: {
  item: string;
  info: ItemInfo | null;
  use: ItemUse | null;
  team: OwnedPokemon[];
  labelOf: (pokemon: OwnedPokemon) => string;
  /** What a Pokémon may evolve into, as the Pokédex says. */
  stagesOf: (pokemon: OwnedPokemon) => EvolutionStage[];
  /** False when a Pokémon cannot learn the move of a CT. */
  learnsCt: (pokemon: OwnedPokemon, move: string) => boolean;
  /** The types the badges of the character give the Bracelet Téra, and the one chosen. */
  teraTypes: string[];
  teraType: string | null;
  /** The type of a lure. */
  lure: string | null;
  /** A game master may change the Bracelet Téra into the Bracelet Téra-Méga. */
  upgrade: boolean;
  busy: boolean;
  onUse: (pokemon: OwnedPokemon | null, choice: ItemChoice) => void;
  onUpgrade: () => void;
  onCancel: () => void;
}) {
  const ct = info?.category === CT_CATEGORY ? item.replace(/^CT\s+/i, "") : null;
  const stone = info?.category === "Évolution";
  const bracelet = item === TERA_BRACELET || item === TERA_MEGA_BRACELET;
  const stat = vitaminStat(item);
  // The Cartouche changes the form of Motisma, the Clé USB that of Genesect (Silvallié robot has no other form).
  const formItem = FORM_ITEMS[item] ?? null;
  // Out of a fight, the Tente starts the game of camping and cooking, still to come (demand of 27/12/2026).
  const tent = item === "Tente";
  const { pokedex } = usePokedex();
  // The Pokémon it may be used on: those that learn the CT and do not know it yet, those the stone makes evolve.
  const candidates = ct !== null ? team.filter((one) => !one.moves.includes(ct) && learnsCt(one, ct))
    : stone ? team.filter((one) => evolutionsWith(stagesOf(one), item).length > 0)
    : formItem ? team.filter((one) => formItem.test(one.formId))
    : team;
  const [chosen, setChosen] = useState(use?.target === "pokemon" ? candidates[0]?.id ?? "" : "");
  const pokemon = candidates.find((one) => one.id === chosen) ?? null;
  const stages = stone && pokemon ? evolutionsWith(stagesOf(pokemon), item) : [];
  const [to, setTo] = useState("");
  const stage = stages.find((one) => one.entry.id === to) ?? stages[0] ?? null;
  const [forget, setForget] = useState("");
  const mustForget = ct !== null && pokemon !== null && pokemon.moves.length >= 4;
  const [type, setType] = useState(teraType && teraTypes.includes(teraType) ? teraType : teraTypes[0] ?? "");
  const taken = stat && pokemon ? pokemon.vitamins?.[stat] ?? 0 : 0;
  const forms = useMemo(() => (formItem && pokemon
    ? otherForms(pokemon.formId, pokedex.map((entry) => entry.id)).flatMap((id) => pokedex.filter((entry) => entry.id === id).slice(0, 1))
    : []), [formItem, pokemon, pokedex]);
  const [formTo, setFormTo] = useState("");
  const form = forms.find((one) => one.id === formTo) ?? forms[0] ?? null;
  // On Silvallié robot, the Clé USB changes its first type instead: any type but Acier, its own one aside.
  const silvally = item === "Clé USB" && pokemon?.formId === SILVALLY_ROBOT;
  const silvallyNow = silvally && pokemon ? shownTypes(pokedex.find((entry) => entry.id === pokemon.formId)?.types ?? ["Psy"], pokemon.mainType)[0] : null;
  const silvallyTypes = silvally ? SILVALLY_TYPES.filter((one) => one !== silvallyNow) : [];
  const [mainType, setMainType] = useState("");
  const newType = silvallyTypes.includes(mainType) ? mainType : silvallyTypes[0] ?? "";
  const withPokemon = use !== null && !bracelet && (use.target === "pokemon" || use.target === "optional");
  const ready = use !== null && (!withPokemon || use.target !== "pokemon" || pokemon !== null)
    && (!stone || stage !== null) && (!mustForget || (pokemon?.moves.includes(forget) ?? false))
    && (!bracelet || teraTypes.includes(type)) && (!stat || taken < VITAMIN_MOST);
  const choice = (): ItemChoice => {
    if (stone && stage) return { to: stage.entry.id, toLabel: stage.entry.nameFr };
    if (mustForget) return { forget };
    if (bracelet) return { type };
    if (silvally) return { type: newType };
    if (form) return { form: form.id, formLabel: form.nameFr };
    return {};
  };
  const effect = itemEffectText(info);
  return (
    <div className="bag-use" role="group" aria-label={`Utiliser ${item}`}>
      {effect && <p className="hint">{effect}</p>}
      {withPokemon && candidates.length > 0 && (ct === null || candidates.length > 1 || use.target === "optional") && (
        <label>
          <span>Sur</span>
          <select aria-label={`Pokémon sur qui utiliser ${item}`} value={chosen} onChange={(event) => { setChosen(event.target.value); setForget(""); setTo(""); setFormTo(""); setMainType(""); }}>
            {use.target === "optional" && <option value="">Aucun Pokémon</option>}
            {candidates.map((one) => <option key={one.id} value={one.id}>{labelOf(one)}</option>)}
          </select>
        </label>
      )}
      {withPokemon && ct !== null && candidates.length === 1 && use.target === "pokemon" && <p className="hint">Sur {labelOf(candidates[0])}.</p>}
      {stages.length > 1 && (
        <label>
          <span>Évolution</span>
          <select aria-label="Évolution" value={stage?.entry.id ?? ""} onChange={(event) => setTo(event.target.value)}>
            {stages.map((one) => <option key={one.entry.id} value={one.entry.id}>{one.entry.nameFr}</option>)}
          </select>
        </label>
      )}
      {stages.length === 1 && stage && <p className="hint">{pokemon ? labelOf(pokemon) : ""} évolue en {stage.entry.nameFr}.</p>}
      {forms.length > 0 && (
        <label>
          <span>Forme</span>
          <select aria-label="Forme" value={form?.id ?? ""} onChange={(event) => setFormTo(event.target.value)}>
            {forms.map((one) => <option key={one.id} value={one.id}>{one.nameFr}</option>)}
          </select>
        </label>
      )}
      {silvally && (
        <label>
          <span>Type principal</span>
          <select aria-label="Type principal" value={newType} onChange={(event) => setMainType(event.target.value)}>
            {silvallyTypes.map((one) => <option key={one} value={one}>{one}</option>)}
          </select>
        </label>
      )}
      {formItem && !silvally && pokemon && forms.length === 0 && <p className="hint">{labelOf(pokemon)} n'a pas d'autre forme : l'objet est seulement noté comme utilisé.</p>}
      {tent && <p className="hint">Hors combat, elle lance le mini-jeu camping et cuisine, qui n'existe pas encore sur le site.</p>}
      {mustForget && pokemon && (
        <label>
          <span>Oublier</span>
          <select aria-label={`Capacité que ${labelOf(pokemon)} oublie`} value={forget} onChange={(event) => setForget(event.target.value)}>
            <option value="" disabled>Choisir une capacité…</option>
            {pokemon.moves.map((move) => <option key={move} value={move}>{move}</option>)}
          </select>
        </label>
      )}
      {stat && pokemon && (
        <p className="hint">
          {taken < VITAMIN_MOST
            ? `+${VITAMIN_POINTS} en ${VITAMIN_LABELS[stat]} (${taken} sur ${VITAMIN_MOST} déjà pris).`
            : `${labelOf(pokemon)} a déjà pris ${VITAMIN_MOST} ${item}.`}
        </p>
      )}
      {/* Its effect tells already that the type comes from the badges obtained (demand of 27/12/2026). */}
      {bracelet && teraTypes.length > 0 && (
        <label>
          <span>Type Téra</span>
          <select aria-label="Type Téra" value={type} onChange={(event) => setType(event.target.value)}>
            {teraTypes.map((one) => <option key={one} value={one}>{one}</option>)}
          </select>
        </label>
      )}
      {lure && <p className="hint">Il est mis d'office dans le mini-jeu de pêche.</p>}
      {use?.target === "team" && <p className="hint">Sur toute l'équipe.</p>}
      {withPokemon && use.target === "pokemon" && candidates.length === 0 && (
        <p className="hint">
          {ct !== null ? "Aucun Pokémon de l'équipe ne peut apprendre cette capacité."
            : stone ? `Aucun Pokémon de l'équipe n'évolue avec ${item}.`
            : formItem ? `Aucun Pokémon de l'équipe ne change de forme avec ${item}.` : "Aucun Pokémon dans l'équipe."}
        </p>
      )}
      <div className="bag-use-actions">
        {use && !tent && (!bracelet || teraTypes.length > 0) && (
          <button type="button" className="primary" disabled={!ready || busy} onClick={() => onUse(withPokemon ? pokemon : null, choice())}>
            {bracelet ? "Choisir ce type" : silvally ? "Changer de type" : ct !== null ? "Apprendre" : form ? "Changer de forme" : "Utiliser"}
          </button>
        )}
        {upgrade && <button type="button" className="secondary" disabled={busy} onClick={onUpgrade}>Changer en {TERA_MEGA_BRACELET}</button>}
        <button type="button" className="secondary" disabled={busy} onClick={onCancel}>Annuler</button>
      </div>
    </div>
  );
}

/**
 * The Atelier Pokéball, clicked in the bag (demand of 27/12/2026): the recipes of the workshop, each way to make an
 * object with its ingredients; « Fabriquer » while the bag holds them. Out of a fight (DOCUMENT_CODAGE §17).
 */
function WorkshopForm({ bag, info, busy, onCraft, onCancel }: {
  bag: readonly BagItem[];
  info: ItemInfo | null;
  busy: boolean;
  onCraft: (result: string, option: number) => void;
  onCancel: () => void;
}) {
  const data = useItems();
  const [only, setOnly] = useState(true);
  const recipes = WORKSHOP_RECIPES
    .map((recipe) => ({ ...recipe, ways: recipe.options.map((option, index) => ({ option, index, ready: canCraft(bag, option) })) }))
    .filter((recipe) => !only || recipe.ways.some((way) => way.ready));
  const effect = itemEffectText(info);
  return (
    <div className="bag-use workshop" role="group" aria-label="Fabriquer avec l'Atelier Pokéball">
      <p className="hint">{effect ? `${effect} ` : ""}Hors combat, avec les ingrédients du sac.</p>
      <label className="checkbox-line">
        <input type="checkbox" checked={only} onChange={(event) => setOnly(event.target.checked)} />
        Seulement ce que le sac permet
      </label>
      {recipes.length === 0 && <p className="empty">Le sac ne contient les ingrédients d'aucune recette.</p>}
      <ul className="workshop-recipes">
        {recipes.map((recipe) => (
          <li key={recipe.result}>
            <strong>{itemLabel(data, recipe.result)}</strong>
            <span className="workshop-ways">
              {recipe.ways.filter((way) => !only || way.ready).map((way) => {
                const ingredients = way.option.map((one) => `${one.quantity > 1 ? `${one.quantity} ` : ""}${ingredientInBag(bag, one) ?? one.item}`).join(" + ");
                return (
                  <button
                    key={way.index}
                    type="button"
                    className="secondary"
                    disabled={!way.ready || busy}
                    aria-label={`Fabriquer ${recipe.result} avec ${ingredients}`}
                    title={way.ready ? undefined : "Il manque des ingrédients dans le sac."}
                    onClick={() => onCraft(recipe.result, way.index + 1)}
                  >
                    {ingredients}
                  </button>
                );
              })}
            </span>
          </li>
        ))}
      </ul>
      <div className="bag-use-actions">
        <button type="button" className="secondary" disabled={busy} onClick={onCancel}>Fermer</button>
      </div>
    </div>
  );
}

/** What the journal of the site says of an object used. */
function usedText(item: string, pokemon: string | null, character: string): string {
  return `🎒 ${character} utilise ${item}${pokemon ? ` sur ${pokemon}` : ""}`;
}

export function BagPanel({ adapter, character, own, masterTable, contextTable, tables, labelOf = (pokemon) => pokemon.nickname || pokemon.formId,
  stagesOf = () => [], learnsCt = () => true, onChanged }: {
  adapter: GameAdapter;
  character: Character;
  /** The viewer is its player. */
  own: boolean;
  /** A table where the character plays and that the viewer leads: they fill the bag. */
  masterTable: string | null;
  /** The table the sheet was opened from, if any. */
  contextTable: string | null;
  tables: Table[];
  /** The name of a Pokémon of the team, as the sheet tells it. */
  labelOf?: (pokemon: OwnedPokemon) => string;
  /** What a Pokémon may evolve into, for the stones. */
  stagesOf?: (pokemon: OwnedPokemon) => EvolutionStage[];
  /** False when a Pokémon cannot learn the move of a CT. */
  learnsCt?: (pokemon: OwnedPokemon, move: string) => boolean;
  onChanged: (character: Character) => void;
}) {
  const data = useItems();
  const bag = character.items ?? [];
  const [stepping, setStepping] = useState<string | null>(null);
  const [stepError, setStepError] = useState("");
  // The object whose use is open under its line.
  const [using, setUsing] = useState<string | null>(null);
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
  const team = character.pokemon.filter((pokemon) => pokemon.slot !== null && !pokemon.sealed).sort((a, b) => (a.slot ?? 7) - (b.slot ?? 7));
  const mayUse = own || masterTable !== null;
  /** Uses an object of the bag, on a Pokémon or not; a lure goes in the fishing game of its player (on this device). */
  const apply = async (item: string, pokemon: OwnedPokemon | null, choice: ItemChoice) => {
    if (stepping) return;
    setStepping(item);
    setStepError("");
    try {
      const label = pokemon ? labelOf(pokemon) : "";
      const changed = await adapter.applyItem(masterTable ?? contextTable, character.id, item, pokemon?.id ?? null, label, choice);
      const lure = lureType(data, item);
      if (lure) rememberLure(character.userId, lure);
      log("action", usedText(item, pokemon ? label : null, character.sheet.name));
      onChanged(changed);
      setUsing(null);
    } catch (caught) {
      setStepError(bagFailure(caught, "Impossible d'utiliser cet objet.", "0013"));
    } finally {
      setStepping(null);
    }
  };
  /** An object made with the Atelier Pokéball: its window stays open, for the next one. */
  const craft = async (result: string, option: number) => {
    if (stepping) return;
    setStepping("Atelier Pokéball");
    setStepError("");
    try {
      const changed = await adapter.craftItem(masterTable ?? contextTable, character.id, result, option);
      log("action", `🛠️ ${character.sheet.name} fabrique ${result}`);
      onChanged(changed);
    } catch (caught) {
      setStepError(bagFailure(caught, "Fabrication impossible.", "0013"));
    } finally {
      setStepping(null);
    }
  };
  /** A game master changes the Bracelet Téra into the Bracelet Téra-Méga: the new one comes in, then the old one leaves. */
  const upgradeBracelet = async () => {
    if (!masterTable || stepping) return;
    setStepping(TERA_BRACELET);
    setStepError("");
    try {
      await adapter.addItem(masterTable, character.id, TERA_MEGA_BRACELET, 1);
      const items = await adapter.addItem(masterTable, character.id, TERA_BRACELET, -1);
      log("action", `💍 ${TERA_BRACELET} de ${character.sheet.name} changé en ${TERA_MEGA_BRACELET}`);
      onChanged({ ...character, items });
      setUsing(null);
    } catch (caught) {
      setStepError(bagFailure(caught, "Changement impossible."));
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
              const use = line.capstick || !mayUse ? null : itemUse(data, line.item);
              const upgrade = masterTable !== null && line.item === TERA_BRACELET;
              const name = <>{itemLabel(data, line.item)}<ItemExtra info={info} /></>;
              return (
                <li key={line.item} className="bag-line" title={itemEffectText(info) || undefined}>
                  {use || upgrade
                    ? (
                      <button type="button" className="link-button bag-item-use" aria-expanded={using === line.item} onClick={() => setUsing((open) => (open === line.item ? null : line.item))}>
                        {name}
                      </button>
                    )
                    : <span>{name}</span>}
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
          {/* Under the objects of its pocket, the use of the one clicked. */}
          {lines.filter((line) => line.item === using && !line.capstick).map((line) => {
            const use = mayUse ? itemUse(data, line.item) : null;
            const upgrade = masterTable !== null && line.item === TERA_BRACELET;
            if (use && line.item === "Atelier Pokéball") {
              return (
                <WorkshopForm key={line.item} bag={bag} info={itemInfo(data, line.item)} busy={stepping !== null}
                  onCraft={(result, option) => { void craft(result, option); }} onCancel={() => setUsing(null)} />
              );
            }
            return (use || upgrade) && (
              <ItemUseForm
                key={line.item}
                item={line.item}
                info={itemInfo(data, line.item)}
                use={use}
                team={team}
                labelOf={labelOf}
                stagesOf={stagesOf}
                learnsCt={learnsCt}
                teraTypes={badgeTypes(character.badges)}
                teraType={character.teraType ?? null}
                lure={lureType(data, line.item)}
                upgrade={upgrade}
                busy={stepping !== null}
                onUse={(pokemon, choice) => { if (use) void apply(line.item, pokemon, choice); }}
                onUpgrade={() => { void upgradeBracelet(); }}
                onCancel={() => setUsing(null)}
              />
            );
          })}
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
  const [ctTyped, setCtTyped] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  /** « CT » typed alone, whatever its case, opens the choice of the CT (demand of 27/12/2026). */
  const typeName = (typed: string) => {
    if (typed.toLowerCase() === "ct") {
      setCategory(CT_CATEGORY);
      setName("");
      setCtTyped(true);
    } else setName(typed);
  };
  // The objects the game masters of this table named, with their pocket (migration 0012).
  const [tableItems, setTableItems] = useState<TableItem[]>([]);
  useEffect(() => {
    let current = true;
    adapter.listTableItems(tableId).then((found) => { if (current) setTableItems(found); }, () => undefined);
    return () => { current = false; };
  }, [adapter, tableId]);
  // The Capstick is given by the box of the sheet, not put in the bag; nor the Bracelet Téra-Méga, that a game master
  // makes of the Bracelet Téra with a click on it in the bag. The pocket of the CT offers a CT of each move of the
  // game; at the right: what a care gives back (« 20 PV »), what a berry cures, the type of a stone, the Pokémon of a
  // fossil, what a treasure sells for; then the objects of this table.
  const choices = useMemo((): ComboOption[] => {
    if (category === CT_CATEGORY) return [];
    const listed = (data?.items ?? [])
      .filter((item) => item.name.toLowerCase() !== "capstick" && item.name !== TERA_MEGA_BRACELET && (!category || item.category === category))
      .map((item): ComboOption => {
        const extra = itemExtra(item) ? <ItemExtra info={item} /> : undefined;
        return { value: item.name, emoji: item.emoji, hint: item.heals ?? extra ?? resaleText(item) ?? (category ? undefined : item.category), title: item.effect || undefined };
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
      <select aria-label="Catégorie" value={category} onChange={(event) => { setCategory(event.target.value); setCtTyped(false); }}>
        <option value="">Toutes les catégories</option>
        {(data?.categories ?? []).filter((item) => item !== OTHER_CATEGORY).map((item) => <option key={item} value={item}>{categoryLabel(item)}</option>)}
      </select>
      {category === CT_CATEGORY
        ? <CtPicker value={name} onChange={setName} autoFocus={ctTyped} />
        : (
          <ComboBox
            ariaLabel="Objet"
            value={name}
            maxLength={60}
            placeholder="Objet (de la liste ou autre)"
            options={choices}
            onChange={typeName}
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
