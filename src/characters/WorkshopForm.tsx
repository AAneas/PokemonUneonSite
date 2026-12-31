import { useState } from "react";
import { itemInfo, itemLabel, useItems } from "../data/itemsData";
import { canCraft, ingredientInBag, PORTABLE_ONLY, WORKSHOP_RECIPES, type Ingredient } from "../data/workshop";
import { ptdrText } from "../domain/rules/shop";
import type { BagItem } from "../types";

const wayText = (way: readonly Ingredient[], nameOf: (one: Ingredient) => string) =>
  way.map((one) => `${one.quantity > 1 ? `${one.quantity} ` : ""}${nameOf(one)}`).join(" + ");

/**
 * The workshop (DOCUMENT_CODAGE §17): its recipes, each way to make an object a button of its ingredients, « Fabriquer »
 * while the bag holds them. With the Atelier Pokéball of the bag (demand of 27/12/2026), or at the Regroupement Chantier,
 * whose workshop makes everything but what only the first one does (`portable` false).
 */
export function WorkshopForm({ bag, label, hint, portable, readable = true, busy, onCraft, onCancel }: {
  bag: readonly BagItem[];
  label: string;
  hint: string;
  portable: boolean;
  /** False: the recipes the bag does not allow stay hidden. */
  readable?: boolean;
  busy: boolean;
  onCraft: (result: string, option: number) => void;
  /** None: the window around it closes it. */
  onCancel?: () => void;
}) {
  const data = useItems();
  const [ready, setReady] = useState(true);
  const only = ready || !readable;
  const recipes = WORKSHOP_RECIPES
    .filter((recipe) => portable || !PORTABLE_ONLY.includes(recipe.result))
    .map((recipe) => ({ ...recipe, ways: recipe.options.map((option, index) => ({ option, index, ready: canCraft(bag, option) })) }))
    .filter((recipe) => !only || recipe.ways.some((way) => way.ready));
  return (
    <div className="bag-use workshop" role="group" aria-label={label}>
      <p className="hint">{hint}</p>
      {readable && (
        <label className="checkbox-line">
          <input type="checkbox" checked={ready} onChange={(event) => setReady(event.target.checked)} />
          Seulement ce que le sac permet
        </label>
      )}
      {recipes.length === 0 && <p className="empty">Le sac ne contient les ingrédients d'aucune recette.</p>}
      <ul className="workshop-recipes">
        {recipes.map((recipe) => (
          <li key={recipe.result}>
            <strong>{itemLabel(data, recipe.result)}</strong>
            <span className="workshop-ways">
              {recipe.ways.filter((way) => !only || way.ready).map((way) => {
                const ingredients = wayText(way.option, (one) => ingredientInBag(bag, one) ?? one.item);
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
      {onCancel && (
        <div className="bag-use-actions">
          <button type="button" className="secondary" disabled={busy} onClick={onCancel}>Fermer</button>
        </div>
      )}
    </div>
  );
}

/** Every recipe of the workshop, to read, with the price of each object: to buy it, or what it is made of. */
export function RecipeTable() {
  const data = useItems();
  const priced = (item: string) => {
    const price = itemInfo(data, item)?.price;
    return price ? ` (${ptdrText(price)})` : "";
  };
  return (
    <div className="recipe-table-wrap">
      <table className="recipe-table">
        <thead><tr><th scope="col">Objet</th><th scope="col">Ingrédients</th></tr></thead>
        <tbody>
          {WORKSHOP_RECIPES.map(({ result, options }) => (
            <tr key={result}>
              <th scope="row">{itemLabel(data, result)}<small>{priced(result)}</small></th>
              <td>{options.map((way) => wayText(way, (one) => (one.item === "Leurre" ? "un leurre, au choix" : `${itemLabel(data, one.item)}${priced(one.item)}`))).join(" ou ")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
