import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import CombatScreen from "./CombatScreen";
import { LocalAdapter } from "./data/localAdapter";
import { endUserSession } from "./userData";

const logOf = (container: HTMLElement) => within(container.querySelector<HTMLElement>(".combat-log")!);
const hpOf = (container: HTMLElement) => Array.from(container.querySelectorAll(".combat-hp-text"), (element) => element.textContent ?? "");

describe("the fight to try the rules", () => {
  it("opens on two Pokémon of the workbook, with their statistics and the moves of their level", () => {
    const { container } = render(<CombatScreen onBack={() => undefined} />);
    expect(screen.getByRole("heading", { name: "Combat (essai)" })).toBeInTheDocument();
    const forms = container.querySelectorAll<HTMLElement>(".combat-fighter-form");
    expect(forms).toHaveLength(2);
    expect(within(forms[0]).getByLabelText("Pokémon")).toHaveValue("Mimiqui [U778]");
    expect(within(forms[0]).getByLabelText("Niveau")).toHaveValue(10);
    // Mimiqui at level 10: its last four moves.
    const moves = Array.from(forms[0].querySelectorAll("select"), (select) => select.value);
    expect(moves).toEqual(["Étonnement", "Photocopie", "Ombre Portée", "Rugissement"]);
    expect(forms[0].querySelector(".combat-stats")?.textContent).toContain("PV38");
  });

  it("gives the moves of the new level when the level changes, and four moves at most", () => {
    const { container } = render(<CombatScreen onBack={() => undefined} />);
    const form = container.querySelector<HTMLElement>(".combat-fighter-form")!;
    fireEvent.change(within(form).getByLabelText("Niveau"), { target: { value: "1" } });
    expect(Array.from(form.querySelectorAll("select"), (select) => select.value)).toEqual(["Griffe", "Étonnement", "Photocopie", ""]);
    expect(form.querySelectorAll("select")).toHaveLength(4);
  });

  it("changes the Pokémon when its name is typed in full", () => {
    const { container } = render(<CombatScreen onBack={() => undefined} />);
    const form = container.querySelector<HTMLElement>(".combat-fighter-form")!;
    fireEvent.change(within(form).getByLabelText("Pokémon"), { target: { value: "Gourmelet [U915]" } });
    // Gourmelet at level 10: ⌊(⌊2 × 50 × 10 / 100⌋ + 10 + 10) × 1,23⌋ = 36 HP.
    expect(form.querySelector(".combat-stats")?.textContent).toContain("PV36");
  });

  it("offers a Pokémon the moves of its own lines in a block a family shares, and those without a level apart", () => {
    const { container } = render(<CombatScreen onBack={() => undefined} />);
    const form = container.querySelector<HTMLElement>(".combat-fighter-form")!;
    const groupOf = (label: string) => Array.from(form.querySelector(`select optgroup[label^="${label}"]`)?.querySelectorAll("option") ?? [], (option) => option.value);

    // Motisma Course at level 10: the moves of every Motisma and those of its game, not those of the other games.
    fireEvent.change(within(form).getByLabelText("Pokémon"), { target: { value: "Motisma Course [U479F]" } });
    expect(groupOf("Apprises")).toEqual(["Frotte-Frimousse", "Danse Flammes", "Charge"]);
    expect(Array.from(form.querySelectorAll("select"), (select) => select.value)).toEqual(["Frotte-Frimousse", "Danse Flammes", "Charge", ""]);
    expect(form.querySelector('select optgroup[label^="Sans niveau"]')).toBeNull();

    // Charbi: the workbook has its moves, but not their levels yet.
    fireEvent.change(within(form).getByLabelText("Pokémon"), { target: { value: "Charbi [U837]" } });
    expect(groupOf("Apprises")).toEqual([]);
    expect(groupOf("Sans niveau")).toContain("Gyroballe");
    expect(groupOf("Sans niveau")).not.toContain("Pisto-Poing");
    expect(within(form).queryByText(/ne donne pas encore les capacités/)).not.toBeInTheDocument();

    // Hippopotas femelle: the block « Hippopotas » writes the talent of the male only.
    fireEvent.change(within(form).getByLabelText("Pokémon"), { target: { value: "Hippopotas femelle [U449f]" } });
    expect(within(form).getByText(/ne donne pas encore les capacités/)).toBeInTheDocument();
  });

  it("asks the sex of a Pokémon whose sexes learn differently, and gives a Méga-evolution the moves of its Pokémon", () => {
    const { container } = render(<CombatScreen onBack={() => undefined} />);
    const form = container.querySelector<HTMLElement>(".combat-fighter-form")!;
    const first = () => form.querySelector("select optgroup")?.querySelector("option")?.value;

    // Kidgourou: one entry of the Pokédex, a block for the male and one for the female.
    fireEvent.change(within(form).getByLabelText("Pokémon"), { target: { value: "Kidgourou [U115-1]" } });
    expect(within(form).getByLabelText("Sexe")).toHaveValue("m");
    expect(first()).toBe("Mimi-Queue");
    fireEvent.change(within(form).getByLabelText("Sexe"), { target: { value: "f" } });
    expect(first()).toBe("Groz'Yeux");

    // Méga-Dracaufeu: a change of form in a fight, with the moves of Dracaufeu.
    fireEvent.change(within(form).getByLabelText("Pokémon"), { target: { value: "Méga-Dracaufeu [UM6]" } });
    expect(within(form).queryByLabelText("Sexe")).not.toBeInTheDocument();
    expect(within(form).getByText(/Capacités de Dracaufeu/)).toBeInTheDocument();
    expect(within(form).queryByText(/ne donne pas encore les capacités/)).not.toBeInTheDocument();
    expect(within(form).queryByLabelText("Pokémon d'origine")).not.toBeInTheDocument();

    // Tomberro Gigamax may come from Tomberro of day or of night: it keeps the moves of the one that changed form.
    fireEvent.change(within(form).getByLabelText("Pokémon"), { target: { value: "Tomberro Gigamax [UG972]" } });
    expect(within(form).getByLabelText("Pokémon d'origine")).toHaveValue("U972J");
    expect(within(form).getByText(/Capacités de Tomberro de jour/)).toBeInTheDocument();
    fireEvent.change(within(form).getByLabelText("Pokémon d'origine"), { target: { value: "U972N" } });
    expect(within(form).getByText(/Capacités de Tomberro de nuit/)).toBeInTheDocument();
  });

  it("plays turns, writes them in its journal with their dice, and stops at the end of the fight", () => {
    const { container } = render(<CombatScreen onBack={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Lancer le combat" }));
    expect(hpOf(container)).toEqual(["PV 38 / 38", "PV 40 / 40"]);
    expect(logOf(container).getByText("Le combat commence.")).toBeInTheDocument();

    // Ombre Portée, the third move, deals damage.
    fireEvent.click(within(container.querySelector<HTMLElement>(".combat-move-buttons")!).getByRole("button", { name: /Ombre Portée/ }));
    fireEvent.click(screen.getByRole("button", { name: "Jouer le tour" }));
    expect(logOf(container).getByText("Tour 1")).toBeInTheDocument();
    expect(logOf(container).getByText("Mimiqui utilise Ombre Portée sur Hippopotas mâle.")).toBeInTheDocument();
    expect(container.querySelector(".combat-log")?.textContent).toMatch(/Précision : \d+ \(d100\)/);

    for (let turn = 2; turn <= 40 && screen.queryByRole("button", { name: "Jouer le tour" }); turn += 1) {
      fireEvent.click(screen.getByRole("button", { name: "Jouer le tour" }));
    }
    expect(screen.queryByRole("button", { name: "Jouer le tour" })).not.toBeInTheDocument();
    expect(screen.getByRole("status").textContent).toMatch(/Victoire|Défaite/);
    expect(hpOf(container).some((text) => text.includes("K.O."))).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Nouveau combat" }));
    expect(screen.getByRole("button", { name: "Lancer le combat" })).toBeInTheDocument();
  });

  it("stops on a flight without touching the HP", () => {
    const { container } = render(<CombatScreen onBack={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Lancer le combat" }));
    fireEvent.click(screen.getByRole("button", { name: "Fuir" }));
    expect(screen.getByRole("status")).toHaveTextContent("Le combat s'arrête sur une fuite.");
    expect(hpOf(container)).toEqual(["PV 38 / 38 · A quitté le combat", "PV 40 / 40"]);
  });

  it("throws a Ball: the Master Ball always catches, and the journal keeps the roll", () => {
    const { container } = render(<CombatScreen onBack={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Lancer le combat" }));
    fireEvent.change(screen.getByLabelText("Ball"), { target: { value: "Master Ball" } });
    fireEvent.click(screen.getByRole("button", { name: "Lancer la Ball" }));
    expect(container.querySelector(".combat-log")?.textContent).toMatch(/Master Ball sur Hippopotas mâle : capturé .*Capture : \d+ \(d100\)/);
    expect(screen.getByRole("status")).toHaveTextContent("Le combat s'arrête sur une capture.");
    expect(hpOf(container)[1]).toContain("Capturé");
  });

  it("lets the game master set the HP and the status of a Pokémon", () => {
    const { container } = render(<CombatScreen onBack={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Lancer le combat" }));
    const wild = within(container.querySelectorAll<HTMLElement>(".combat-fighter")[1]);
    fireEvent.change(wild.getByLabelText("PV"), { target: { value: "7" } });
    fireEvent.change(wild.getByLabelText("Statut"), { target: { value: "Paralysie" } });
    expect(hpOf(container)[1]).toBe("PV 7 / 40 · Paralysie");
  });
});

describe("the way to the fight", () => {
  afterEach(async () => {
    await new LocalAdapter().signOut();
    localStorage.clear();
    endUserSession();
    vi.restoreAllMocks();
  });

  async function connect(name: string) {
    fireEvent.change(await screen.findByLabelText("Pseudonyme"), { target: { value: name } });
    fireEvent.change(screen.getByLabelText("Mot de passe"), { target: { value: "motdepasse-123" } });
    await waitFor(() => expect(screen.getByRole("button", { name: "Se connecter" })).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Se connecter" }));
    expect(await screen.findByRole("heading", { name: "Mes tables" })).toBeInTheDocument();
  }

  it("is shown to game masters only, and comes back to the tables", async () => {
    const adapter = new LocalAdapter();
    const chen = await adapter.signUp("Chen", "motdepasse-123");
    const table = await adapter.createTable(chen.id, "Table de Chen");
    await adapter.signOut();
    const ondine = await adapter.signUp("Ondine", "motdepasse-123");
    await adapter.joinTable(ondine.id, table.inviteCode);
    await adapter.signOut();

    const first = render(<App />);
    await connect("Ondine");
    expect(screen.queryByRole("button", { name: "Combat (essai)" })).not.toBeInTheDocument();
    await new LocalAdapter().signOut();
    first.unmount();

    render(<App />);
    await connect("Chen");
    fireEvent.click(await screen.findByRole("button", { name: "Combat (essai)" }));
    expect(await screen.findByRole("heading", { name: "Combat (essai)" }, { timeout: 15_000 })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retour aux tables" }));
    expect(await screen.findByRole("heading", { name: "Mes tables" })).toBeInTheDocument();
  }, 40_000);
});
