import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import CombatScreen from "../CombatScreen";
import { computeDamage } from "../domain/rules/damage";
import { stageMultiplier, statsAtLevel } from "../domain/rules/stats";
import { FIGHTERS_BY_ID, MOVES_BY_NAME } from "./combatData";

/** The calculator, opened from its tab: the forms of the attacker and of the target, and where the answer is written. */
function open() {
  render(<CombatScreen onBack={() => undefined} />);
  fireEvent.click(screen.getByRole("tab", { name: "🧮 Calculateur de dégâts" }));
  const attacker = screen.getByRole("heading", { name: "Attaquant" }).closest<HTMLElement>("article")!;
  const target = screen.getByRole("heading", { name: "Cible" }).closest<HTMLElement>("article")!;
  return { attacker, target, answer: screen.getByRole("status", { name: "Dégâts estimés" }) };
}

const chosenOf = (form: HTMLElement) => Array.from(form.querySelectorAll(".move-choice[aria-pressed='true'] strong"), (name) => name.textContent);
const choose = (form: HTMLElement, move: string) => fireEvent.change(within(form).getByRole("combobox", { name: /autre capacité/ }), { target: { value: move } });
const pokemon = (form: HTMLElement, label: string) => fireEvent.change(within(form).getByLabelText("Pokémon"), { target: { value: label } });
const linesOf = (answer: HTMLElement) => Array.from(answer.querySelectorAll(".calc-lines li"), (line) => line.textContent ?? "");

/** What the formula of the workbook gives for a move without any effect, between two Pokémon of the Pokédex. */
function expected(attackerId: string, targetId: string, move: string, options: { level?: number; targetLevel?: number; attackStage?: number; burnt?: boolean; bonus?: number; weather?: "Zénith" } = {}) {
  const attacker = FIGHTERS_BY_ID.get(attackerId)!;
  const target = FIGHTERS_BY_ID.get(targetId)!;
  const data = MOVES_BY_NAME.get(move)!;
  const physical = data.category === "Physique";
  const mine = statsAtLevel(attacker.baseStats!, options.level ?? 10);
  const theirs = statsAtLevel(target.baseStats!, options.targetLevel ?? 10);
  const attack = (physical ? mine.attack : mine.specialAttack) * stageMultiplier(options.attackStage ?? 0);
  return {
    ...computeDamage({
      level: options.level ?? 10, attack: Math.floor(attack * (options.burnt ? 0.75 : 1)), power: Number(data.power), moveType: data.type!,
      defense: physical ? theirs.defense : theirs.specialDefense, defenderTypes: target.types, attackerTypes: attacker.types,
      bonus: options.bonus, weather: options.weather,
    }),
    hp: theirs.hp,
  };
}

describe("the damage calculator of the game master", () => {
  it("opens from its tab on an attacker with one move and a target, and tells what the move would deal", () => {
    const { attacker, target, answer } = open();
    expect(within(attacker).getByLabelText("Pokémon")).toHaveValue("Mimiqui [U778]");
    expect(within(target).getByLabelText("Pokémon")).toHaveValue("Hippopotas mâle [U449m]");
    // One move alone, one that deals damage; the target has none to choose.
    expect(within(attacker).getByText("Capacité")).toBeInTheDocument();
    expect(chosenOf(attacker)).toHaveLength(1);
    expect(["Étonnement", "Ombre Portée"]).toContain(chosenOf(attacker)[0]);
    expect(target.querySelector(".combat-moves")).toBeNull();

    // « Charge », a Normal move against an Acier and Sol Pokémon: the formula of the workbook, halved by the types.
    choose(attacker, "Charge");
    expect(chosenOf(attacker)).toEqual(["Charge"]);
    const { damage, critical, hp } = expected("U778", "U449m", "Charge");
    expect(damage).toBeGreaterThan(0);
    expect(within(answer).getByText("Charge").closest("p")?.textContent).toBe("Charge de Mimiqui (niv. 10) sur Hippopotas mâle (niv. 10)");
    expect(linesOf(answer)).toEqual([
      `💥 Dégâts : ${damage} PV (${Math.round((100 * damage) / hp)} % des PV max)`,
      `⚡ Coup critique : ${critical} PV (${Math.round((100 * critical) / hp)} %)`,
      "🎯 Efficacité : × ½ — Ce n'est pas très efficace…",
      `❤️ PV de Hippopotas mâle : ${hp} / ${hp}. Il lui resterait ${hp - damage} PV sans coup critique.`,
    ]);
    expect(within(answer).getByText("La capacité est supposée toucher.")).toBeInTheDocument();

    // Another move takes the place of the first one.
    fireEvent.click(within(attacker).getByRole("button", { name: /Ombre Portée/ }));
    expect(chosenOf(attacker)).toEqual(["Ombre Portée"]);
  });

  it("follows the level, the stages, the status, the bonus, the HP and the weather the game master sets", () => {
    const { attacker, target, answer } = open();
    choose(attacker, "Charge");
    const first = () => linesOf(answer)[0];
    const told = (options: Parameters<typeof expected>[3]) => `💥 Dégâts : ${expected("U778", "U449m", "Charge", options).damage} PV`;

    // The move chosen stays when the level changes.
    fireEvent.change(within(attacker).getByLabelText("Niveau"), { target: { value: "50" } });
    expect(chosenOf(attacker)).toEqual(["Charge"]);
    expect(first()).toContain(told({ level: 50 }));

    const settings = within(within(attacker).getByRole("group", { name: "Réglages de l'attaquant" }));
    fireEvent.change(within(settings.getByRole("group", { name: "Crans de l'attaquant" })).getByLabelText("Attaque"), { target: { value: "2" } });
    expect(first()).toContain(told({ level: 50, attackStage: 2 }));
    fireEvent.change(settings.getByLabelText("Statut"), { target: { value: "Brûlure" } });
    expect(first()).toContain(told({ level: 50, attackStage: 2, burnt: true }));
    fireEvent.change(settings.getByLabelText("Bonus (×)"), { target: { value: "2" } });
    expect(first()).toContain(told({ level: 50, attackStage: 2, burnt: true, bonus: 2 }));
    expect(expected("U778", "U449m", "Charge", { level: 50, attackStage: 2, burnt: true, bonus: 2 }).damage).toBeGreaterThan(expected("U778", "U449m", "Charge").damage);

    // A target with 1 HP left: the damage is told whole, and the target is knocked out.
    const theirs = within(within(target).getByRole("group", { name: "Réglages de la cible" }));
    const { hp } = expected("U778", "U449m", "Charge");
    expect(theirs.getByLabelText("PV")).toHaveValue(hp);
    fireEvent.change(theirs.getByLabelText("PV"), { target: { value: "1" } });
    expect(first()).toContain(told({ level: 50, attackStage: 2, burnt: true, bonus: 2 }));
    expect(linesOf(answer).at(-1)).toBe(`❤️ PV de Hippopotas mâle : 1 / ${hp}. K.O. assuré en une utilisation.`);
    // Another target comes with all its HP.
    pokemon(target, "Gourmelet [U915]");
    const other = statsAtLevel(FIGHTERS_BY_ID.get("U915")!.baseStats!, 10).hp;
    expect(theirs.getByLabelText("PV")).toHaveValue(other);

    // The weather: « Flammèche » under Zénith.
    fireEvent.change(settings.getByLabelText("Statut"), { target: { value: "" } });
    fireEvent.change(settings.getByLabelText("Bonus (×)"), { target: { value: "1" } });
    choose(attacker, "Flammèche");
    const dry = expected("U778", "U915", "Flammèche", { level: 50 }).damage;
    const sunny = expected("U778", "U915", "Flammèche", { level: 50, weather: "Zénith" }).damage;
    expect(first()).toContain(`💥 Dégâts : ${dry} PV`);
    fireEvent.change(within(screen.getByRole("heading", { name: "Dégâts" }).closest<HTMLElement>("section")!).getByLabelText("Météo"), { target: { value: "Zénith" } });
    expect(first()).toContain(`💥 Dégâts : ${sunny} PV`);
    expect(sunny).toBeGreaterThan(dry);
  });

  it("shows a number as it is typed, and keeps the number in use while its field is empty or out of bounds", () => {
    const { attacker, target, answer } = open();
    choose(attacker, "Charge");
    const { hp } = expected("U778", "U449m", "Charge");
    const last = () => linesOf(answer).at(-1);
    const field = within(within(target).getByRole("group", { name: "Réglages de la cible" })).getByLabelText("PV");
    // Emptied to type another number: nothing is shown in it, and the target keeps the HP it had.
    fireEvent.change(field, { target: { value: "" } });
    expect(field).toHaveValue(null);
    expect(last()).toContain(`PV de Hippopotas mâle : ${hp} / ${hp}.`);
    fireEvent.change(field, { target: { value: "7" } });
    expect(field).toHaveValue(7);
    expect(last()).toContain(`PV de Hippopotas mâle : 7 / ${hp}.`);
    // More than its maximum HP: all its HP, written once the field is left.
    fireEvent.change(field, { target: { value: "999" } });
    expect(last()).toContain(`PV de Hippopotas mâle : ${hp} / ${hp}.`);
    fireEvent.blur(field);
    expect(field).toHaveValue(hp);
    // All its HP typed back: they follow its level again, where 7 HP typed stay 7 HP.
    fireEvent.change(within(target).getByLabelText("Niveau"), { target: { value: "30" } });
    const grown = statsAtLevel(FIGHTERS_BY_ID.get("U449m")!.baseStats!, 30).hp;
    expect(grown).toBeGreaterThan(hp);
    expect(field).toHaveValue(grown);
    expect(last()).toContain(`PV de Hippopotas mâle : ${grown} / ${grown}.`);
    fireEvent.change(field, { target: { value: "7" } });
    fireEvent.blur(field);
    fireEvent.change(within(target).getByLabelText("Niveau"), { target: { value: "10" } });
    expect(field).toHaveValue(7);
    expect(last()).toContain(`PV de Hippopotas mâle : 7 / ${hp}.`);

    // A stage past +6 counts as +6.
    const stage = within(within(attacker).getByRole("group", { name: "Crans de l'attaquant" })).getByLabelText("Attaque");
    fireEvent.change(stage, { target: { value: "9" } });
    expect(linesOf(answer)[0]).toContain(`💥 Dégâts : ${expected("U778", "U449m", "Charge", { attackStage: 6 }).damage} PV`);
    fireEvent.blur(stage);
    expect(stage).toHaveValue(6);
  });

  it("says when a move deals nothing, and gives a move of several hits from the fewest to the most", () => {
    const { attacker, target, answer } = open();
    // A Normal move does nothing to a Spectre Pokémon.
    choose(attacker, "Charge");
    pokemon(target, "Mimiqui [U778]");
    expect(linesOf(answer)).toEqual(["🚫 Aucun dégât : Ça n'a aucun effet sur Mimiqui."]);
    expect(within(answer).queryByText("La capacité est supposée toucher.")).not.toBeInTheDocument();
    choose(attacker, "Rugissement");
    expect(linesOf(answer)[0]).toBe("🚫 Aucun dégât : cette capacité n'en inflige pas.");

    // « Dard-Nuée »: two to five hits.
    choose(attacker, "Dard-Nuée");
    const one = expected("U778", "U778", "Dard-Nuée");
    expect(linesOf(answer)).toContain("🔁 Coups : 2 à 5");
    expect(linesOf(answer)[0]).toContain(`💥 Dégâts : ${2 * one.damage} à ${5 * one.damage} PV`);
    expect(linesOf(answer)[1]).toContain(`⚡ Coup critique : ${2 * one.critical} à ${5 * one.critical} PV`);
  });

  it("assures no knock-out with a move that its die may leave without damage", () => {
    const { attacker, target, answer } = open();
    pokemon(target, "Gourmelet [U915]");
    const theirs = within(within(target).getByRole("group", { name: "Réglages de la cible" }));
    fireEvent.change(theirs.getByLabelText("PV"), { target: { value: "1" } });
    const max = statsAtLevel(FIGHTERS_BY_ID.get("U915")!.baseStats!, 10).hp;
    // « Charge » knocks out a target with 1 HP left, for sure; « Cadeau » only when its die gives it a power.
    choose(attacker, "Charge");
    expect(linesOf(answer).at(-1)).toBe(`❤️ PV de Gourmelet : 1 / ${max}. K.O. assuré en une utilisation.`);
    choose(attacker, "Cadeau");
    const lines = linesOf(answer);
    expect(lines).toContain(`❤️ PV de Gourmelet : 1 / ${max}. K.O. en une utilisation, si la capacité inflige des dégâts.`);
    expect(lines.some((line) => line.startsWith("🎲 Selon son dé, la capacité peut aussi n'infliger aucun dégât : Gourmelet récupère "))).toBe(true);
  });

  it("chooses a Pokémon in the Pokédex, and keeps what was set when the game master comes back from another tab", async () => {
    const { attacker, target } = open();
    choose(attacker, "Charge");
    fireEvent.click(within(target).getByRole("button", { name: "Choisir dans le Pokédex" }));
    // The whole Pokédex is on the page: it is read by its selectors until the search shortens its list.
    const dialog = document.querySelector<HTMLElement>(".combat-pokedex-overlay")!;
    expect(dialog).toHaveAttribute("aria-label", "Choisir un Pokémon dans le Pokédex");
    await waitFor(() => expect(dialog.querySelector("input[type='search']")).not.toBeNull(), { timeout: 15000 });
    expect(dialog.querySelector("button[aria-label='Retour au calculateur de dégâts']")).not.toBeNull();
    fireEvent.change(dialog.querySelector<HTMLElement>("input[type='search']")!, { target: { value: "Gourmelet" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /^Gourmelet/ }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Choisir Gourmelet" }));
    expect(document.querySelector(".combat-pokedex-overlay")).toBeNull();
    expect(within(target).getByLabelText("Pokémon")).toHaveValue("Gourmelet [U915]");

    // The fight to try the rules is still there, and the calculator keeps its Pokémon and its move.
    fireEvent.click(screen.getByRole("tab", { name: "🧪 Combat libre" }));
    expect(screen.getByRole("button", { name: "Lancer le combat" })).toBeVisible();
    expect(screen.queryByRole("tab", { name: "🏟️ Duels d'arène" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "🧮 Calculateur de dégâts" }));
    expect(within(target).getByLabelText("Pokémon")).toHaveValue("Gourmelet [U915]");
    expect(chosenOf(attacker)).toEqual(["Charge"]);
  });

  it("leaves the accuracy out until the game master ticks it, then tells the chance to hit (29/12/2026)", () => {
    const { attacker, target, answer } = open();
    choose(attacker, "Charge");
    const box = screen.getByRole("checkbox", { name: "Prendre en compte la précision" });
    expect(box).not.toBeChecked();
    expect(answer).not.toHaveTextContent("Chance de toucher");
    expect(answer).toHaveTextContent("La capacité est supposée toucher.");
    expect(within(target).queryByLabelText("Esquive")).toBeNull();
    fireEvent.click(box);
    expect(linesOf(answer)[0]).toBe("🏹 Chance de toucher : 100 %");
    expect(answer).not.toHaveTextContent("La capacité est supposée toucher.");
    fireEvent.change(within(target).getByLabelText("Esquive"), { target: { value: "1" } });
    expect(linesOf(answer)[0]).toBe("🏹 Chance de toucher : 75 %");
    expect(within(attacker).getByLabelText("Précision")).toHaveValue(0);
  });
});
