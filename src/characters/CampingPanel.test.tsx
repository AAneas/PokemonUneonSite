import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { GameAdapter } from "../data/gameAdapter";
import { loadItems } from "../data/itemsData";
import { emptySheet } from "../domain/character";
import type { CampMeal, CampRequest, Character, OwnedPokemon, Table, TableCharacter } from "../types";
import { BagPanel } from "./BagPanel";
import { CampingPanel, CampStatus } from "./CampingPanel";

// The game of camping and cooking that the Tente of the bag starts (slice 9, S36, questionnaire 123; demands of
// 28/12/2026; migration 0015).

const TABLES: Table[] = [{ id: "t1", name: "Uneon" } as Table];

function pokemon(id: string, moves: string[], extra: Partial<OwnedPokemon> = {}): OwnedPokemon {
  return {
    id, formId: "U4", nickname: "", sex: "m", level: 20, hp: null, status: null, shiny: false, moves, heldItem: null, slot: 1,
    starter: false, region: "", createdAt: "", ...extra,
  };
}

function character(overrides: Partial<Character> = {}): Character {
  return {
    id: "iris", userId: "u1", ownerName: "Alex", npc: false, draft: false, sheet: { ...emptySheet("t1"), name: "Iris" },
    ptdr: 0, expertise: "confirme", nuzlocke: false, title: null, capstick: false, tableIds: ["t1"], activeIn: ["t1"],
    pokemon: [pokemon("p1", ["Flammèche", "Charge"])],
    items: [{ item: "Baie Oran", quantity: 2 }, { item: "Tente", quantity: 1 }, { item: "Petit Champignon", quantity: 1 }],
    createdAt: "", updatedAt: "", ...overrides,
  };
}

function fakeAdapter() {
  // Zoé plays at the same table: her Carapuce knows Pistolet à O.
  const zoe = {
    ...character({ id: "zoe", userId: "u2", sheet: { ...emptySheet("t1"), name: "Zoé" }, pokemon: [pokemon("p2", ["Pistolet à O"], { formId: "U7" })] }),
    full: true, active: true,
  };
  return {
    // What the bag of a game master asks besides.
    listTableItems: vi.fn(async () => []),
    addItem: vi.fn(async () => []),
    setItemPocket: vi.fn(async () => undefined),
    listTableCharacters: vi.fn(async (): Promise<TableCharacter[]> => [{ ...character(), full: true, active: true }, zoe as TableCharacter]),
    proposeCamp: vi.fn(async (_table: string, _character: string, meal: CampMeal): Promise<Character> =>
      character({ campRequest: { ...meal, at: "2026-12-28T10:00:00Z" } })),
    answerCamp: vi.fn(async (_table: string, _character: string, accept: boolean): Promise<Character> =>
      character({
        campRequest: null,
        spice: accept ? { effect: "Défense", effects: ["Défense"], bonus: 30, food: "Baie Oran", score: 90, at: "2026-12-28T10:01:00Z" } : null,
      })),
  };
}

/** The camping of Iris, as the Tente of her bag opens it. */
function open(overrides: Partial<Character> = {}, more: { master?: boolean; tableId?: string | null } = {}) {
  const adapter = fakeAdapter();
  const one = character(overrides);
  const changed = vi.fn();
  const closed = vi.fn();
  render(<CampingPanel adapter={adapter as unknown as GameAdapter} character={one} tableId={more.tableId === undefined ? "t1" : more.tableId} master={more.master ?? false}
    team={one.pokemon.filter((each) => each.slot !== null)} onChanged={changed} onClose={closed} />);
  return { adapter, changed, closed, dialog: screen.getByRole("dialog", { name: "Camping de Iris" }) };
}

const heat = () => Number(screen.getByRole("meter", { name: "Chaleur de la marmite" }).getAttribute("aria-valuenow"));
const timer = () => screen.getByRole("progressbar", { name: "Temps du mini-jeu" });
const pot = () => screen.getByRole("group", { name: /^Marmite/ });
const stage = () => document.querySelector<HTMLElement>(".camping-stage")!;
const overlay = () => document.querySelector<HTMLElement>(".camping-overlay")!;
const key = (code: string, more: KeyboardEventInit = {}) => fireEvent.keyDown(window, { code, ...more });
const food = (name: string) => within(screen.getByRole("group", { name: "Aliment" })).getByRole("button", { name });
const box = (effect: string) => screen.getByRole("button", { name: `Épice ${effect}` });
const boxes = () => screen.queryAllByRole("button", { name: /^Épice / }).map((one) => one.querySelector(".visually-hidden")!.textContent);
const labels = () => [...document.querySelectorAll(".camping-labels li:not(.is-off)")].map((one) => one.textContent);
const result = () => within(screen.getByRole("list", { name: "Résultat du repas" })).getAllByRole("listitem").map((line) => line.textContent);
/** The game starts after its countdown, without a gust of wind nor a flare; the time is in the hands of the test. */
const cook = () => {
  vi.useFakeTimers();
  vi.spyOn(Math, "random").mockReturnValue(0.99);
  fireEvent.click(screen.getByRole("button", { name: "🍲 Cuisiner" }));
  for (const left of ["3", "2", "1"]) {
    expect(document.querySelector(".camping-countdown")).toHaveTextContent(left);
    // Nothing happens in the pot meanwhile.
    key("ArrowUp");
    expect(heat()).toBe(35);
    wait(1000);
  }
  expect(document.querySelector(".camping-countdown")).toBeNull();
};
const wait = (milliseconds: number) => act(() => { vi.advanceTimersByTime(milliseconds); });
const tick = (effect: string) => screen.getByRole("checkbox", { name: effect });

describe("the camping of the Tente", () => {
  beforeAll(async () => { await loadItems(); });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("opens in a window: a food by a button at the left of the pot, « Cuisiner » between the pot and its buttons; no « Annuler », a click out of the window gives it up", async () => {
    const { closed, dialog } = open();
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).not.toHaveTextContent("Hors combat, le meneur valide le camping");
    expect(screen.queryByRole("button", { name: "Annuler" })).not.toBeInTheDocument();
    // The foods of the bag, each by its emoji: neither the Tente, nor an Épice bonus.
    const foods = within(screen.getByRole("group", { name: "Aliment" })).getAllByRole("button");
    expect(foods.map((one) => one.getAttribute("aria-label")).sort()).toEqual(["Baie Oran", "Petit Champignon"]);
    expect(food("Baie Oran")).toHaveTextContent("🫐");
    expect(food("Baie Oran")).toHaveAttribute("title", "Baie Oran ×2");
    expect(foods.map((one) => one.getAttribute("aria-pressed"))).toEqual(["false", "false"]);
    expect(dialog.querySelector(".required-mark")).toHaveAttribute("title", "Obligatoire");
    // The pot is there at once, in the same window, the foods before it; « Cuisiner » waits for a food (demand of 29/12/2026).
    const order = [screen.getByRole("group", { name: "Aliment" }), pot(), screen.getByRole("button", { name: "🍲 Cuisiner" }), screen.getByRole("button", { name: "🔥 Chauffer" })];
    for (let at = 1; at < order.length; at += 1) expect(order[at - 1].compareDocumentPosition(order[at]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("button", { name: "🍲 Cuisiner" })).toBeDisabled();

    // One food at a time.
    fireEvent.click(food("Petit Champignon"));
    fireEvent.click(food("Baie Oran"));
    expect(food("Baie Oran")).toHaveAttribute("aria-pressed", "true");
    expect(food("Petit Champignon")).toHaveAttribute("aria-pressed", "false");
    expect(dialog.querySelector(".camping-food-name")).toHaveTextContent("Baie Oran");
    expect(heat()).toBe(35);
    expect(timer()).toHaveAttribute("aria-valuetext", "Encore 30 s");
    expect(document.querySelector(".camping-timer")).toHaveTextContent("⏱️");
    expect(screen.getByRole("button", { name: "🍲 Cuisiner" })).toBeEnabled();
    // The soup fills the pot, the food in it; the fire under it follows the heat.
    expect(document.querySelector(".camping-soup")).toHaveTextContent("🫐");
    expect(document.querySelector(".camping-ladle")).not.toBeNull();
    expect(document.querySelector(".camping-fire")).toHaveTextContent("🔥🔥🔥");
    expect(stage().style.getPropertyValue("--fire")).toBe("0.35");
    // The thermometer: the flame at its top, the snowflake under its round bottom, graduations on its side.
    const thermometer = document.querySelector(".camping-thermo")!;
    expect(thermometer.firstElementChild).toHaveTextContent("🔥");
    expect(thermometer.lastElementChild).toHaveTextContent("❄️");
    expect(thermometer.querySelector(".camping-thermo-bulb")).not.toBeNull();
    expect(thermometer.querySelectorAll(".camping-thermo-ticks i")).toHaveLength(11);
    // The keys and the clicks are told under the buttons, which wait for the game.
    expect(dialog).toHaveTextContent("E ou ↑ · clic gauche");
    expect(dialog).toHaveTextContent("Espace · souris en rond sur la marmite");
    expect(screen.getByRole("button", { name: "🔥 Chauffer" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "🥄 Remuer" })).toBeDisabled();
    // Without an Épice bonus in the bag, no box on the pot.
    expect(boxes()).toEqual([]);
    expect(labels()).toEqual([]);
    expect(dialog).toHaveTextContent("🌶️ Sans Épice bonus dans le sac, le repas rend seulement des PV.");

    // Before the game starts: a click in the window does nothing, a click out of it or Échap gives the camping up.
    fireEvent.mouseDown(dialog);
    expect(closed).not.toHaveBeenCalled();
    fireEvent.mouseDown(overlay());
    expect(closed).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(closed).toHaveBeenCalledTimes(2);
  });

  it("cooks with the keys and the clicks, helped by the Pokémon of the team and of a player, and proposes the meal to the game master", async () => {
    const { adapter, changed, closed, dialog } = open({ spice: { effect: "Défense", effects: ["Défense"], bonus: 30, food: "Miel", score: 80, at: "" } });
    fireEvent.click(food("Baie Oran"));
    // Salamèche (Flammèche) heats, at the bottom left of the pot; nobody cools.
    expect(screen.getByRole("img", { name: "Salamèche, niveau 20, chauffe la marmite (Feu)" })).toHaveTextContent("🦎");
    expect(screen.queryByRole("button", { name: "❄️ Refroidir" })).not.toBeInTheDocument();
    expect(dialog).toHaveTextContent("Sans Pokémon qui connaît une capacité Eau ou Glace, le feu retombe tout seul.");
    // Zoé helps: her Carapuce cools the pot with Pistolet à O, at the bottom right.
    fireEvent.click(await screen.findByRole("checkbox", { name: "Zoé" }));
    expect(screen.getByRole("img", { name: "Carapuce, niveau 20, refroidit la marmite (Eau)" })).toHaveTextContent("🐢");
    expect(dialog).toHaveTextContent("D ou ↓ · clic droit");

    cook();
    expect(screen.queryByRole("group", { name: "Aliment" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "🍲 Cuisiner" })).not.toBeInTheDocument();
    expect(heat()).toBe(35);
    // E or ↑ heats, at the same place on an AZERTY and a QWERTY keyboard; a key held down counts once.
    key("KeyE");
    expect(heat()).toBe(52);
    expect(stage().style.getPropertyValue("--fire")).toBe("0.515");
    key("KeyE", { repeat: true });
    expect(heat()).toBe(52);
    // The help flies from the emoji to the pot, as the type of the move.
    expect(document.querySelector(".camping-burst.is-heat")).toHaveTextContent("🔥🔥🔥");
    // A right click cools, without the menu of the browser; a left click heats; D or ↓ cools.
    expect(fireEvent.contextMenu(pot())).toBe(false);
    expect(heat()).toBe(36);
    expect(document.querySelector(".camping-burst.is-cool")).toHaveTextContent("💧💧💧");
    fireEvent.click(pot());
    expect(heat()).toBe(52);
    key("ArrowDown");
    expect(heat()).toBe(36);
    key("KeyD");
    expect(heat()).toBe(20);
    // The button heats as the keys: 20 → 37,7 → 54 (at level 20, 8 % of the way left to the middle of the green zone).
    fireEvent.click(screen.getByRole("button", { name: "🔥 Chauffer" }));
    expect(heat()).toBe(38);
    key("ArrowUp");
    expect(heat()).toBe(54);
    // The space bar and the button stir an eighth of a turn each.
    expect(stage().style.getPropertyValue("--stir")).toBe("0deg");
    key("Space");
    expect(stage().style.getPropertyValue("--stir")).toBe("45deg");
    fireEvent.click(screen.getByRole("button", { name: "🥄 Remuer" }));
    expect(stage().style.getPropertyValue("--stir")).toBe("90deg");
    // While the game runs, nothing closes the window.
    fireEvent.mouseDown(overlay());
    fireEvent.keyDown(window, { key: "Escape" });
    expect(closed).not.toHaveBeenCalled();

    // Thirty seconds: the space bar every 300 ms (0,42 turn a second), ↑ when the heat falls under 55.
    for (let tick = 0; tick < 300; tick += 1) {
      if (tick % 3 === 0) key("Space");
      if (tick % 10 === 0 && heat() < 55) key("ArrowUp");
      wait(100);
    }
    expect(timer()).toHaveAttribute("aria-valuetext", "C'est prêt !");
    expect(timer()).toHaveAttribute("aria-valuenow", "30");
    const lines = result();
    const score = Number(/Score : (\d+) \/ 100/.exec(lines[0] ?? "")![1]);
    expect(score).toBeGreaterThanOrEqual(95);
    // A line each; without an Épice bonus in the pot, no spice: the one of the last camping ends.
    expect(lines).toEqual([
      `🏅 Score : ${score} / 100`,
      "🌶️ Épice : aucune (celle du dernier camping, Défense +30 %, prend fin)",
      `❤️ PV rendus : ${Math.floor(score / 2)} % des PV max de chaque Pokémon`,
      "🫐 Baie Oran : 11 à 15 PV de plus pour chaque Pokémon",
    ]);
    // The last clicks of the game neither send the meal, nor close the window.
    const propose = screen.getByRole("button", { name: "Proposer au meneur" });
    expect(propose).toBeDisabled();
    fireEvent.mouseDown(overlay());
    expect(closed).not.toHaveBeenCalled();
    key("ArrowUp");
    expect(screen.getByRole("button", { name: "🔥 Chauffer" })).toBeDisabled();
    wait(1000);
    expect(propose).toBeEnabled();
    expect(document.querySelectorAll(".camping-burst")).toHaveLength(0);
    vi.useRealTimers();

    fireEvent.click(propose);
    expect(await screen.findByText("Repas proposé au meneur : il le valide ou le refuse.")).toBeInTheDocument();
    expect(adapter.proposeCamp).toHaveBeenCalledWith("t1", "iris", { food: "Baie Oran", effects: [], score });
    expect(adapter.answerCamp).not.toHaveBeenCalled();
    expect(changed).toHaveBeenCalledWith(expect.objectContaining({ campRequest: expect.objectContaining({ food: "Baie Oran", score }) }));
    fireEvent.click(screen.getByRole("button", { name: "Fermer" }));
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it("gives the HP back once a game day: says so before the game, in its result and once validated (V0, step 5)", async () => {
    // At another table, the meal of the day is still to come.
    expect(open({ mealIn: ["t2"] }).dialog).not.toHaveTextContent("Un repas a déjà rendu des PV aujourd'hui");
    cleanup();
    const { adapter, dialog } = open({ mealIn: ["t1"] }, { master: true });
    expect(dialog).toHaveTextContent("Un repas a déjà rendu des PV aujourd'hui : celui-ci n'en rendra pas.");
    fireEvent.click(food("Baie Oran"));
    cook();
    expect(dialog).not.toHaveTextContent("Un repas a déjà rendu des PV aujourd'hui");
    for (let tick = 0; tick < 300; tick += 1) {
      if (tick % 3 === 0) key("Space");
      wait(100);
    }
    expect(result().slice(1)).toEqual(["🌶️ Épice : aucune", "❤️ PV rendus : aucun (déjà un repas aujourd'hui)"]);
    wait(1000);
    vi.useRealTimers();
    fireEvent.click(screen.getByRole("button", { name: "Valider le repas" }));
    expect(await screen.findByText("Repas validé, sans PV ni épice.")).toBeInTheDocument();
    expect(adapter.answerCamp).toHaveBeenCalledWith("t1", "iris", true);
  });

  it("puts an Épice bonus of the bag in a box of the pot for each effect; without a Pokémon that heats the player fans the fire, without one that cools nothing cools", async () => {
    const { adapter, dialog } = open({
      items: [{ item: "Tente", quantity: 1 }, { item: "Miel", quantity: 1 }, { item: "Épice bonus", quantity: 2 }],
      pokemon: [pokemon("p1", ["Charge"])],
    }, { master: true });
    // The Épice bonus is no food.
    expect(within(screen.getByRole("group", { name: "Aliment" })).getAllByRole("button").map((one) => one.getAttribute("aria-label"))).toEqual(["Miel"]);
    fireEvent.click(food("Miel"));
    // Six boxes over the pot, their labels on both sides.
    expect(boxes()).toEqual(["Épice XP", "Épice Attaque", "Épice Défense", "Épice Vitesse", "Épice Attaque Spé.", "Épice Défense Spé."]);
    expect(labels()).toEqual(["XP", "Attaque", "Défense", "Vitesse", "Attaque Spé.", "Défense Spé."]);
    expect(dialog).toHaveTextContent("🌶️ Épice bonus : 2 à poser.");
    fireEvent.click(box("Attaque"));
    expect(box("Attaque")).toHaveAttribute("aria-pressed", "true");
    expect(box("Attaque")).toHaveTextContent("🌶️");
    expect(box("XP")).not.toHaveTextContent("🌶️");
    expect(dialog).toHaveTextContent("🌶️ Épice bonus : 1 à poser.");
    // The last spice of the bag: the empty boxes are gone, with their labels.
    fireEvent.click(box("Vitesse"));
    expect(boxes()).toEqual(["Épice Attaque", "Épice Vitesse"]);
    expect(labels()).toEqual(["Attaque", "Vitesse"]);
    expect(dialog).toHaveTextContent("🌶️ Épice bonus : 0 à poser.");
    // A click again takes the spice back to the bag: on the pot, or on the box to tick beside it (demand of 29/12/2026).
    expect(tick("Attaque")).toBeChecked();
    fireEvent.click(tick("Attaque"));
    expect(boxes()).toHaveLength(6);
    expect(box("Attaque")).toHaveAttribute("aria-pressed", "false");
    expect(dialog).toHaveTextContent("🌶️ Épice bonus : 1 à poser.");

    // No Pokémon heats: a fan at the bottom left, « Attiser »; none cools: no button.
    expect(screen.getByRole("img", { name: "Éventail : sans Pokémon pour chauffer, vous attisez le feu" })).toHaveTextContent("🪭");
    expect(screen.getByRole("button", { name: "🪭 Attiser" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "🔥 Chauffer" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "❄️ Refroidir" })).not.toBeInTheDocument();
    expect(document.querySelector(".camping-helper.is-cool")).toBeNull();

    cook();
    // The boxes leave the pot: the spice put in turns in the soup with the food.
    expect(boxes()).toEqual([]);
    expect(labels()).toEqual(["Vitesse"]);
    expect(document.querySelector(".camping-soup")).toHaveTextContent("🍯🌶️");
    // The fan heats less than a Pokémon, as a move Vol looks.
    key("ArrowUp");
    expect(heat()).toBe(43);
    expect(document.querySelector(".camping-burst.is-heat")).toHaveTextContent("💨💨💨");
    // Nobody cools: neither the keys, nor the right click (and still no menu of the browser).
    key("KeyD");
    key("ArrowDown");
    expect(fireEvent.contextMenu(pot())).toBe(false);
    expect(heat()).toBe(43);
    expect(document.querySelector(".camping-burst.is-cool")).toBeNull();

    // Nothing more is done: the fire goes out.
    wait(30_000);
    wait(1000);
    wait(1000);
    expect(heat()).toBe(0);
    expect(result()).toEqual([
      "🏅 Score : 0 / 100",
      "🌶️ Épice : Vitesse +10 % pour tous ses Pokémon, jusqu'au prochain camping",
      "❤️ PV rendus : 0 % des PV max de chaque Pokémon",
    ]);
    vi.useRealTimers();
    // A game master validates at once.
    fireEvent.click(screen.getByRole("button", { name: "Valider le repas" }));
    expect(await screen.findByText("Repas validé : épice Vitesse +10 % pour les Pokémon de Iris.")).toBeInTheDocument();
    expect(adapter.proposeCamp).toHaveBeenCalledWith("t1", "iris", { food: "Miel", effects: ["Vitesse"], score: 0 });
    expect(adapter.answerCamp).toHaveBeenCalledWith("t1", "iris", true);
  });

  it("takes the Pokémon of the highest level on each side; a click on its emoji passes to the next, in a loop; its level brings the heat closer to the middle", async () => {
    open({
      pokemon: [
        pokemon("p1", ["Flammèche"], { slot: 1 }),
        pokemon("p2", ["Tornade"], { slot: 2, formId: "U7", nickname: "Zéphyr", level: 100 }),
        pokemon("p3", ["Éclair", "Poudreuse"], { slot: 3, formId: "U1", level: 50 }),
        // K.O.: it does not help.
        pokemon("p4", ["Flammèche"], { slot: 4, level: 60, hp: 0 }),
      ],
    });
    fireEvent.click(food("Baie Oran"));
    const heater = () => screen.getByRole("button", { name: /chauffe la marmite/ });
    // The wind fans the fire: a move Vol heats.
    expect(heater()).toHaveAccessibleName("Zéphyr, niveau 100, chauffe la marmite (Vol) : passer au Pokémon suivant");
    expect(heater()).toHaveTextContent("🐢");
    // One alone cools: nothing to pick.
    expect(screen.getByRole("img", { name: "Bulbizarre, niveau 50, refroidit la marmite (Glace)" })).toHaveTextContent("🐸");
    fireEvent.click(heater());
    expect(heater()).toHaveAccessibleName("Bulbizarre, niveau 50, chauffe la marmite (Électrique) : passer au Pokémon suivant");
    fireEvent.click(heater());
    expect(heater()).toHaveAccessibleName("Salamèche, niveau 20, chauffe la marmite (Feu) : passer au Pokémon suivant");
    expect(heater()).toHaveTextContent("🦎");
    fireEvent.click(heater());
    expect(heater()).toHaveAccessibleName("Zéphyr, niveau 100, chauffe la marmite (Vol) : passer au Pokémon suivant");

    cook();
    // At level 100, 40 % of the way left to the middle of the green zone: 35 + 16 = 51, then 53,6.
    key("ArrowUp");
    expect(heat()).toBe(54);
    expect(document.querySelector(".camping-burst.is-heat")).toHaveTextContent("💨💨💨");
    // A click on the emoji changes the Pokémon, even during the game: it does not heat.
    fireEvent.click(heater());
    expect(heater()).toHaveAccessibleName("Bulbizarre, niveau 50, chauffe la marmite (Électrique) : passer au Pokémon suivant");
    expect(heat()).toBe(54);
  });

  it("takes the keys the player chooses: Q and D rather than E and D, ← and → rather than ↑ and ↓", async () => {
    open({ pokemon: [pokemon("p1", ["Flammèche"]), pokemon("p2", ["Poudreuse"], { slot: 2, formId: "U1" })] });
    fireEvent.click(food("Baie Oran"));
    const dialog = screen.getByRole("dialog", { name: "Camping de Iris" });
    fireEvent.change(screen.getByRole("combobox", { name: "Lettres" }), { target: { value: "QD" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Flèches" }), { target: { value: "horizontal" } });
    expect(dialog).toHaveTextContent("Q ou ← · clic gauche");
    expect(dialog).toHaveTextContent("D ou → · clic droit");
    cook();
    // The keys not chosen do nothing.
    for (const code of ["KeyE", "ArrowUp", "ArrowDown"]) key(code);
    expect(heat()).toBe(35);
    // The letter is the one the keyboard writes: « A » on a QWERTY keyboard.
    key("KeyA", { key: "a" });
    expect(heat()).toBe(52);
    expect(dialog).toHaveTextContent("A ou ← · clic gauche");
    key("ArrowRight");
    expect(heat()).toBe(36);
    // Kept for the next camping.
    cleanup();
    vi.useRealTimers();
    open();
    expect(screen.getByRole("combobox", { name: "Flèches" })).toHaveValue("horizontal");
    fireEvent.change(screen.getByRole("combobox", { name: "Lettres" }), { target: { value: "ED" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Flèches" }), { target: { value: "vertical" } });
  });

  it("tells why nothing is cooked: no table, no food; a new meal replaces the one that waits", async () => {
    const none = open({}, { tableId: null });
    expect(none.dialog).toHaveTextContent("Ouvrez la fiche depuis une table où joue Iris pour camper.");
    expect(screen.queryByRole("group", { name: "Aliment" })).not.toBeInTheDocument();
    fireEvent.mouseDown(overlay());
    expect(none.closed).toHaveBeenCalledTimes(1);
    cleanup();

    const empty = open({ items: [{ item: "Tente", quantity: 1 }, { item: "Épice bonus", quantity: 3 }] });
    expect(empty.dialog).toHaveTextContent("Sans aliment (baie, champignon, miel, lait) dans le sac, pas de cuisine.");
    expect(screen.queryByRole("group", { name: "Aliment" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "🍲 Cuisiner" })).not.toBeInTheDocument();
    cleanup();

    const waiting = open({ campRequest: { food: "Baie Oran", effects: [], score: 10, at: "" } });
    expect(waiting.dialog).toHaveTextContent("Un repas attend déjà le meneur : le nouveau le remplacera.");
  });

  it("shows on the bag the meal that waits, which a game master validates or refuses, then the spice until the next camping", async () => {
    const adapter = fakeAdapter();
    const changed = vi.fn();
    const waiting = character({ campRequest: { food: "Baie Oran", effects: ["Défense"], score: 90, at: "" } });
    const { rerender } = render(<BagPanel adapter={adapter as unknown as GameAdapter} character={waiting} own={false} masterTable="t1" contextTable="t1" tables={TABLES} onChanged={changed} />);
    expect(screen.getByText(/Repas de camping proposé : Baie Oran, épice Défense, score 90 \/ 100\./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Valider le repas" }));
    await waitFor(() => expect(adapter.answerCamp).toHaveBeenCalledWith("t1", "iris", true));
    await waitFor(() => expect(changed).toHaveBeenCalled());
    const fed = changed.mock.calls.at(-1)![0] as Character;
    rerender(<BagPanel adapter={adapter as unknown as GameAdapter} character={fed} own={false} masterTable="t1" contextTable="t1" tables={TABLES} onChanged={changed} />);
    expect(screen.getByText("🌶️ Épice : Défense +30 % pour tous ses Pokémon, jusqu'au prochain camping.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Valider le repas" })).not.toBeInTheDocument();
  });

  it("writes the meal that waits and the spice: several effects, all of them, none", () => {
    const answered = vi.fn();
    const status = (request: CampRequest | null, extra: Partial<Character> = {}, master = false) => {
      cleanup();
      render(<CampStatus character={character({ campRequest: request, ...extra })} tableId="t1" master={master} busy={false} onAnswer={answered} />);
      return document.querySelector(".camp-status");
    };
    // The player waits for the game master.
    expect(status({ food: "Miel", effects: ["Attaque", "Vitesse"], score: 50, at: "" }))
      .toHaveTextContent("⛺ Repas de camping proposé : Miel, épice Attaque et Vitesse, score 50 / 100. Le meneur le valide ou le refuse.");
    expect(screen.queryByRole("button", { name: "Valider le repas" })).not.toBeInTheDocument();
    expect(status({ food: "Miel", effects: [], score: 50, at: "" })).toHaveTextContent("Miel, sans épice, score 50 / 100.");
    expect(status({ food: "Miel", effects: ["XP", "Attaque", "Défense", "Attaque Spé.", "Défense Spé.", "Vitesse"], score: 50, at: "" }))
      .toHaveTextContent("Miel, épice tout, score 50 / 100.");
    // A meal proposed before the boxes of the pot: one text for its effect.
    expect(status({ food: "Miel", effect: "Tout", bonusSpice: true, score: 50, at: "" } as unknown as CampRequest)).toHaveTextContent("Miel, épice tout, score 50 / 100.");
    // A meal already gave HP back at this table today (migration 0026).
    expect(status({ food: "Miel", effects: [], score: 50, at: "" }, { mealIn: ["t1"] })).toHaveTextContent("Miel, sans épice, score 50 / 100, sans PV (déjà un repas aujourd'hui).");
    expect(status({ food: "Miel", effects: [], score: 50, at: "" }, { mealIn: ["t2"] })).toHaveTextContent("Miel, sans épice, score 50 / 100. Le meneur");
    // The spice of the last camping.
    expect(status(null, { spice: { effect: "Attaque, Vitesse", effects: ["Attaque", "Vitesse"], bonus: 20, food: "Miel", score: 50, at: "" } }))
      .toHaveTextContent("🌶️ Épice : Attaque et Vitesse +20 % pour tous ses Pokémon, jusqu'au prochain camping.");
    expect(status(null)).toBeNull();
    // The game master answers.
    status({ food: "Miel", effects: [], score: 50, at: "" }, {}, true);
    fireEvent.click(screen.getByRole("button", { name: "Refuser" }));
    fireEvent.click(screen.getByRole("button", { name: "Valider le repas" }));
    expect(answered.mock.calls).toEqual([[false], [true]]);
  });
});
