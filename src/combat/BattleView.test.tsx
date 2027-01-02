import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import CombatScreen from "../CombatScreen";
import { hold } from "./playersTesting";
import { ofName } from "../domain/words";

// The bracelet, the objects of the bag and « Auto » in the fight to try the rules (questionnaires 99, 131 and 145):
// Mimiqui against Hippopotas mâle, both with a bracelet that allows every type and the Méga-evolution.

const logText = (container: HTMLElement) => container.querySelector(".combat-log")?.textContent ?? "";
const hpOf = (container: HTMLElement) => Array.from(container.querySelectorAll(".combat-hp-text"), (element) => element.textContent ?? "");
const braceletOf = (name: string) => within(screen.getByRole("group", { name: `Bracelet ${ofName(name)}` }));

function startFight(distortion = false) {
  const view = render(<CombatScreen onBack={() => undefined} />);
  if (distortion) fireEvent.click(screen.getByRole("checkbox", { name: /Monde Distorsion atteint/ }));
  fireEvent.click(screen.getByRole("button", { name: "Lancer le combat" }));
  return view;
}

describe("the bracelet in the fight to try the rules", () => {
  it("terastallizes a Pokémon into the type chosen, once a fight for its side", () => {
    const { container } = startFight();
    const bracelet = braceletOf("Mimiqui");
    fireEvent.change(bracelet.getByRole("combobox", { name: "Type Téra de Mimiqui" }), { target: { value: "Feu" } });
    fireEvent.click(bracelet.getByRole("button", { name: /Téracristalliser/ }));
    expect(logText(container)).toContain("Mimiqui se téracristallise : il devient de type Feu.");
    expect(within(screen.getByRole("article", { name: "Mimiqui" })).getByText("💎 Téra Feu")).toBeInTheDocument();
    // A see-through crystal of its new type behind its illustration (demand of 28/12/2026).
    expect(screen.getByRole("article", { name: "Mimiqui" }).querySelector(".combat-tera-crystal")).not.toBeNull();
    expect(screen.getByRole("article", { name: "Hippopotas mâle" }).querySelector(".combat-tera-crystal")).toBeNull();

    // The bracelet must recharge: no Méga-evolution for its side in this fight; the other side still has its own.
    const after = braceletOf("Mimiqui");
    expect(after.getByRole("button", { name: /Méga-évoluer/ })).toBeDisabled();
    expect(after.getByText(/Une seule transformation par combat : le bracelet doit se recharger/)).toBeInTheDocument();
    expect(braceletOf("Hippopotas mâle").getByRole("button", { name: /Téracristalliser/ })).toBeEnabled();
  });

  it("allows one transformation of each kind once the Monde Distorsion is reached", () => {
    const { container } = startFight(true);
    fireEvent.click(braceletOf("Mimiqui").getByRole("button", { name: /Téracristalliser/ }));
    const mega = braceletOf("Mimiqui").getByRole("button", { name: /Méga-évoluer/ });
    expect(mega).toBeEnabled();
    fireEvent.click(mega);
    expect(logText(container)).toMatch(/Mimiqui méga-évolue/);
    const card = within(screen.getByRole("article", { name: "Mimiqui" }));
    expect(card.getByText("🧬 Méga")).toBeInTheDocument();
    // 100 points more shared by its six statistics: its maximum HP rise, its HP with them (demand of 28/12/2026).
    const [, hp, most] = /^PV (\d+) \/ (\d+)$/.exec(hpOf(container)[0]) ?? [];
    expect(Number(most)).toBeGreaterThan(38);
    expect(hp).toBe(most);
    // Both buttons are spent.
    expect(braceletOf("Mimiqui").getByRole("button", { name: /Méga-évoluer/ })).toBeDisabled();
    expect(braceletOf("Mimiqui").getByRole("button", { name: /Téracristalliser/ })).toBeDisabled();
  });
});

describe("the change of Pokémon in the fight to try the rules", () => {
  it("swaps a Pokémon for one of its reserve without the cost of a turn, from its panel or by a click in a frame", () => {
    const { container } = render(<CombatScreen onBack={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Ajouter un Pokémon : Équipe du joueur" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Entrée en combat : Équipe du joueur" }), { target: { value: "one" } });
    fireEvent.click(screen.getByRole("button", { name: "Lancer le combat" }));
    // Mimiqui 1 fights, Mimiqui 2 waits: its trainer may send it in its place while the turn is prepared.
    expect(screen.getByRole("group", { name: "Capacité de Mimiqui 1" })).toBeInTheDocument();
    const swap = within(screen.getByRole("group", { name: "Changer Mimiqui 1" }));
    const proposed = within(swap.getByRole("combobox", { name: "Remplaçant de Mimiqui 1" })).getAllByRole("option").map((option) => option.textContent);
    expect(proposed).toEqual([expect.stringMatching(/^Mimiqui 2 · Nv 10 · PV \d+ \/ \d+$/)]);
    // The wild Pokémon has nobody in reserve: nothing to change.
    expect(screen.queryByRole("group", { name: "Changer Hippopotas mâle" })).not.toBeInTheDocument();
    fireEvent.click(swap.getByRole("button", { name: "🔄 Changer" }));
    expect(logText(container)).toContain("Mimiqui 1 revient en réserve.");
    expect(logText(container)).toContain("Mimiqui 2 entre en combat.");
    expect(screen.getByRole("group", { name: "Capacité de Mimiqui 2" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Capacité de Mimiqui 1" })).not.toBeInTheDocument();
    // No turn was played: the one that entered still plays this one.
    expect(container.querySelector(".combat-intro")?.textContent).toMatch(/^Tour 1 ·/);

    // The frame of the Pokémon in reserve sends it back: not a click on its settings, a click anywhere else in it.
    const card = screen.getByRole("article", { name: "Mimiqui 1" });
    expect(card).toHaveClass("is-choice");
    expect(within(card).getByRole("button", { name: "Envoyer Mimiqui 1 à la place de Mimiqui 2" })).toHaveTextContent("🔄 Remplacer Mimiqui 2");
    fireEvent.click(within(card).getByText("Réglages du meneur"));
    expect(screen.getByRole("group", { name: "Capacité de Mimiqui 2" })).toBeInTheDocument();
    fireEvent.click(within(card).getByRole("heading"));
    expect(screen.getByRole("group", { name: "Capacité de Mimiqui 1" })).toBeInTheDocument();
    expect(screen.getByRole("article", { name: "Mimiqui 1" })).not.toHaveClass("is-choice");
    fireEvent.click(screen.getByRole("button", { name: "Jouer le tour" }));
    expect(logText(container)).toMatch(/Mimiqui 1 utilise /);
  });
});

describe("a Ball among several wild Pokémon in the fight to try the rules (V0, step 8)", () => {
  /** Mimiqui against two Hippopotas; the Ball aimed at the second one fails, whatever the die. */
  function failedBall() {
    const view = render(<CombatScreen onBack={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Ajouter un Pokémon : Pokémon sauvages" }));
    fireEvent.click(screen.getByRole("button", { name: "Lancer le combat" }));
    fireEvent.change(screen.getByLabelText("Bonus"), { target: { value: "-500" } });
    fireEvent.change(screen.getByLabelText("Pokémon visé"), { target: { value: "s2" } });
    fireEvent.click(screen.getByRole("button", { name: "Lancer la Ball" }));
    expect(logText(view.container)).toContain("Poké Ball sur Hippopotas mâle 2 : raté");
    return { ...view, after: () => within(screen.getByRole("region", { name: "Après la Ball ratée" })) };
  }

  it("asks what the one that came out does, while the others play the turn", () => {
    const { container, after } = failedBall();
    fireEvent.click(after().getByRole("button", { name: "Il s'enfuit" }));
    expect(logText(container)).toContain("Hippopotas mâle 2 prend la fuite");
    // The other one plays (or is kept from it); who threw the Ball does not.
    expect(logText(container)).toMatch(/Hippopotas mâle 1 (utilise|ne peut|a peur)/);
    expect(logText(container)).not.toMatch(/Mimiqui utilise/);
    expect(screen.queryByRole("status")).toBeNull();

    // One left: it ends the fight when it flees.
    fireEvent.click(screen.getByRole("button", { name: "Lancer la Ball" }));
    fireEvent.click(after().getByRole("button", { name: "Il s'enfuit" }));
    expect(screen.getByRole("status")).toHaveTextContent("Le combat s'arrête sur une fuite.");
  });

  it("makes all of them flee when the button is held", async () => {
    const { container, after } = failedBall();
    await hold(after().getByRole("button", { name: "Il s'enfuit" }));
    expect(screen.getByRole("status")).toHaveTextContent("Le combat s'arrête sur une fuite.");
    expect(logText(container)).not.toMatch(/Hippopotas mâle 1 utilise/);
  });
});

describe("the objects of the bag and « Auto » in the fight to try the rules", () => {
  it("uses an object on a Pokémon of the players without taking its turn, one a turn (V1)", async () => {
    const { container } = startFight();
    // Under the choice of the move of the trainer (demand of 28/12/2026).
    const items = () => within(within(screen.getByRole("group", { name: "Capacité de Mimiqui" })).getByRole("group", { name: "Objet du sac" }));
    // At full HP, a Potion does nothing: refused, and said so.
    fireEvent.change(items().getByLabelText("Objet"), { target: { value: "Potion" } });
    expect(items().getByRole("button", { name: "Utiliser" })).toBeDisabled();
    expect(items().getByText("Mimiqui a déjà tous ses PV.")).toBeInTheDocument();

    fireEvent.change(within(screen.getByRole("article", { name: "Mimiqui" })).getByLabelText("PV"), { target: { value: "10" } });
    fireEvent.click(items().getByRole("button", { name: "Utiliser" }));
    // Spent from the bag first (nothing to spend on the bench): the fight changes once that is done.
    await waitFor(() => expect(logText(container)).toContain("Potion : Mimiqui récupère 20 PV."));
    expect(hpOf(container)[0]).toBe("PV 30 / 38");

    // One object a turn: the next one waits for the next turn; the Pokémon still plays its move this turn.
    expect(items().getByRole("button", { name: "Utiliser" })).toBeDisabled();
    expect(items().getByText("Un seul objet par tour : il faut attendre le tour suivant.")).toBeInTheDocument();
    fireEvent.change(within(screen.getByRole("article", { name: "Mimiqui" })).getByLabelText("PV"), { target: { value: "38" } });
    fireEvent.click(screen.getByRole("button", { name: "Jouer le tour" }));
    expect(logText(container)).toMatch(/Mimiqui utilise /);
    expect(screen.queryByText("Un seul objet par tour : il faut attendre le tour suivant.")).not.toBeInTheDocument();
  });

  it("lets the site play the other side with « Auto », and gives it back to the game master once unticked", () => {
    const { container } = startFight();
    expect(container.querySelectorAll(".combat-actions .combat-move-buttons")).toHaveLength(2);
    const box = screen.getByRole("checkbox", { name: "Auto : le site joue les Pokémon adverses" });
    // Over the choice of the moves of the other side, under that of the players (demand of 28/12/2026).
    const before = (one: Element, other: Element) => Boolean(one.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(before(screen.getByRole("group", { name: "Capacité de Mimiqui" }), box)).toBe(true);
    expect(before(box, screen.getByRole("group", { name: "Capacité d'Hippopotas mâle (jouée par le meneur)" }))).toBe(true);
    fireEvent.click(box);
    const played = screen.getByRole("group", { name: "Hippopotas mâle (joué par le site)" });
    expect(within(played).getByText(/^Le site joue .+ sur Mimiqui\.$/)).toBeInTheDocument();
    expect(container.querySelectorAll(".combat-actions .combat-move-buttons")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Jouer le tour" }));
    // It played its turn (it may also have been kept from acting, by fear for instance).
    expect(logText(container)).toMatch(/Tour 1.*Hippopotas mâle/);

    fireEvent.click(screen.getByRole("checkbox", { name: "Auto : le site joue les Pokémon adverses" }));
    expect(container.querySelectorAll(".combat-actions .combat-move-buttons")).toHaveLength(2);
  });
});
