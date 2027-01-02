import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import CombatScreen from "./CombatScreen";
import { LocalAdapter } from "./data/localAdapter";
import { endUserSession } from "./userData";
import { ofName } from "./domain/words";

const logOf = (container: HTMLElement) => within(container.querySelector<HTMLElement>(".combat-log")!);
const hpOf = (container: HTMLElement) => Array.from(container.querySelectorAll(".combat-hp-text"), (element) => element.textContent ?? "");
/** The moves chosen in a form: its pressed buttons, in the order of the list. */
const chosenOf = (form: HTMLElement) => Array.from(form.querySelectorAll(".move-choice[aria-pressed='true'] strong"), (name) => name.textContent);
/** Every move the list of a form offers, and how each is learnt. */
const listedOf = (form: HTMLElement) => Array.from(form.querySelectorAll(".move-choice"), (button) => `${button.querySelector("strong")?.textContent} (${button.querySelector(".move-how")?.textContent})`);

describe("the fight to try the rules", () => {
  it("opens on two Pokémon of the workbook, with their statistics and the moves of their level", () => {
    const { container } = render(<CombatScreen onBack={() => undefined} />);
    expect(screen.getByRole("heading", { name: "Combat (essai)" })).toBeInTheDocument();
    const forms = container.querySelectorAll<HTMLElement>(".combat-fighter-form");
    expect(forms).toHaveLength(2);
    expect(within(forms[0]).getByLabelText("Pokémon")).toHaveValue("Mimiqui [U778]");
    expect(within(forms[0]).getByLabelText("Niveau")).toHaveValue(10);
    // Mimiqui at level 10: its last four moves, chosen among every move it may learn.
    expect(new Set(chosenOf(forms[0]))).toEqual(new Set(["Étonnement", "Ombre Portée", "Photocopie", "Rugissement"]));
    expect(forms[0].querySelector(".combat-stats")?.textContent).toContain("PV38");
  });

  it("gives the moves of the new level when the level changes, and four moves at most, chosen as on the sheet", () => {
    const { container } = render(<CombatScreen onBack={() => undefined} />);
    const form = container.querySelector<HTMLElement>(".combat-fighter-form")!;
    fireEvent.change(within(form).getByLabelText("Niveau"), { target: { value: "1" } });
    expect([...chosenOf(form)].sort()).toEqual(["Griffe", "Photocopie", "Étonnement"].sort());
    expect(within(form).getByText("Capacités : 3 / 4")).toBeInTheDocument();
    // Every move it may learn is offered, its level first, whatever the level of the Pokémon.
    const free = Array.from(form.querySelectorAll<HTMLElement>(".move-choice[aria-pressed='false']"));
    expect(free.length).toBeGreaterThan(1);
    fireEvent.click(free[0]);
    expect(within(form).getByText("Capacités : 4 / 4")).toBeInTheDocument();
    // A fifth one is refused: the pointer says why.
    const fifth = form.querySelector<HTMLElement>(".move-choice[aria-pressed='false']")!;
    expect(fifth.title).toBe("4 capacités au plus : retirez-en une d'abord.");
    fireEvent.click(fifth);
    expect(chosenOf(form)).toHaveLength(4);
    // Any move of the workbook, with « Toutes les capacités »: first a move is taken away.
    fireEvent.click(form.querySelector<HTMLElement>(".move-choice[aria-pressed='true']")!);
    fireEvent.change(within(form).getByRole("combobox", { name: /autre capacité/ }), { target: { value: "Lance-Flammes" } });
    expect(chosenOf(form)).toContain("Lance-Flammes");
    expect(listedOf(form)[0]).toBe("Lance-Flammes (Autre)");
  });

  it("writes a status move without its power, the category between the power and the accuracy", () => {
    const { container } = render(<CombatScreen onBack={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Lancer le combat" }));
    const buttons = Array.from(container.querySelector<HTMLElement>(".combat-move-buttons")!.querySelectorAll("button small"), (small) => small.textContent);
    expect(buttons).toContain("Normal · Statut · 100 %");
    expect(buttons.some((text) => /^Spectre · \d+ · Physique · 100 %$/.test(text ?? ""))).toBe(true);
  });

  it("changes the Pokémon when its name is typed in full", () => {
    const { container } = render(<CombatScreen onBack={() => undefined} />);
    const form = container.querySelector<HTMLElement>(".combat-fighter-form")!;
    fireEvent.change(within(form).getByLabelText("Pokémon"), { target: { value: "Gourmelet [U915]" } });
    // Gourmelet at level 10: ⌊(⌊2 × 50 × 10 / 100⌋ + 10 + 10) × 1,23⌋ = 36 HP.
    expect(form.querySelector(".combat-stats")?.textContent).toContain("PV36");
  });

  it("changes the Pokémon chosen in the Pokédex, opened from its form, and keeps its level", async () => {
    const { container } = render(<CombatScreen onBack={() => undefined} />);
    const form = container.querySelector<HTMLElement>(".combat-fighter-form")!;
    fireEvent.change(within(form).getByLabelText("Niveau"), { target: { value: "20" } });
    fireEvent.click(within(form).getByRole("button", { name: "Choisir dans le Pokédex" }));
    // The whole Pokédex is on the page: it is read by its selectors until the search shortens its list.
    const dialog = container.querySelector<HTMLElement>(".combat-pokedex-overlay")!;
    await waitFor(() => expect(dialog.querySelector("input[type='search']")).not.toBeNull(), { timeout: 15000 });
    expect(dialog.querySelector("button[aria-label=\"Retour au combat d'essai\"]")).not.toBeNull();
    fireEvent.change(dialog.querySelector<HTMLElement>("input[type='search']")!, { target: { value: "Gourmelet" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /^Gourmelet/ }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Choisir Gourmelet" }));
    expect(container.querySelector(".combat-pokedex-overlay")).toBeNull();
    expect(within(form).getByLabelText("Pokémon")).toHaveValue("Gourmelet [U915]");
    expect(within(form).getByLabelText("Niveau")).toHaveValue(20);
    // The other team is left as it was.
    expect(within(container.querySelectorAll<HTMLElement>(".combat-fighter-form")[1]).getByLabelText("Pokémon")).toHaveValue("Hippopotas mâle [U449m]");
  });

  it("offers a Pokémon the moves of its own lines in a block a family shares, and those without a level apart", () => {
    const { container } = render(<CombatScreen onBack={() => undefined} />);
    const form = container.querySelector<HTMLElement>(".combat-fighter-form")!;
    const names = () => listedOf(form).map((text) => text.replace(/ \(.*\)$/, ""));

    // Motisma Course at level 10: the moves of every Motisma and those of its game, not those of the other games.
    fireEvent.change(within(form).getByLabelText("Pokémon"), { target: { value: "Motisma Course [U479F]" } });
    expect(chosenOf(form)).toEqual(expect.arrayContaining(["Frotte-Frimousse", "Danse Flammes", "Charge"]));
    expect(chosenOf(form)).toHaveLength(3);
    expect(listedOf(form).every((text) => / \(Niv\. \d+\)$| \(Départ\)$/.test(text))).toBe(true);

    // Charbi: the workbook has its moves, but not their levels yet.
    fireEvent.change(within(form).getByLabelText("Pokémon"), { target: { value: "Charbi [U837]" } });
    expect(chosenOf(form)).toEqual([]);
    expect(names()).toContain("Gyroballe");
    expect(names()).not.toContain("Pisto-Poing");
    expect(within(form).queryByText(/ne donne pas encore les capacités/)).not.toBeInTheDocument();

    // Hippopotas femelle: the block « Hippopotas » writes the talent of the male only.
    fireEvent.change(within(form).getByLabelText("Pokémon"), { target: { value: "Hippopotas femelle [U449f]" } });
    expect(within(form).getByText(/ne donne pas encore les capacités/)).toBeInTheDocument();
  });

  it("asks the sex of a Pokémon whose sexes learn differently, and gives a Méga-evolution the moves of its Pokémon", () => {
    const { container } = render(<CombatScreen onBack={() => undefined} />);
    const form = container.querySelector<HTMLElement>(".combat-fighter-form")!;
    const first = () => form.querySelector(".move-choice strong")?.textContent;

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

  it("after a Ball that failed, lets the game master say whether the wild Pokémon flees or attacks", () => {
    const { container } = render(<CombatScreen onBack={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Lancer le combat" }));
    // A bonus that no die makes up for: the Ball fails.
    fireEvent.change(screen.getByLabelText("Bonus"), { target: { value: "-500" } });
    fireEvent.click(screen.getByRole("button", { name: "Lancer la Ball" }));
    expect(container.querySelector(".combat-log")?.textContent).toMatch(/Poké Ball sur Hippopotas mâle : raté/);
    // Nothing else until the game master chooses.
    expect(screen.queryByRole("button", { name: "Jouer le tour" })).not.toBeInTheDocument();
    expect(screen.getByText(/est sorti de la Ball/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Il attaque" }));
    expect(logOf(container).getByText(/^Hippopotas mâle utilise /)).toBeInTheDocument();
    expect(container.querySelector(".combat-log")?.textContent).not.toMatch(/Mimiqui utilise/);
    expect(screen.getByRole("button", { name: "Jouer le tour" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Lancer la Ball" }));
    fireEvent.click(screen.getByRole("button", { name: "Il s'enfuit" }));
    expect(screen.getByRole("status")).toHaveTextContent("Le combat s'arrête sur une fuite.");
  });

  it("makes teams of up to six Pokémon, all of them in the fight, and marks them in the Pokédex for the tests", () => {
    localStorage.clear();
    const { container } = render(<CombatScreen onBack={() => undefined} />);
    const add = (team: string) => screen.getByRole("button", { name: `Ajouter un Pokémon : ${team}` });
    for (let count = 2; count <= 6; count += 1) fireEvent.click(add("Équipe du joueur"));
    expect(screen.queryByRole("button", { name: "Ajouter un Pokémon : Équipe du joueur" })).not.toBeInTheDocument();
    fireEvent.click(add("Pokémon sauvages"));
    expect(container.querySelectorAll(".combat-fighter-form")).toHaveLength(8);
    fireEvent.click(screen.getAllByRole("button", { name: /^Retirer .* de l'équipe$/ })[0]);
    expect(container.querySelectorAll(".combat-fighter-form")).toHaveLength(7);

    fireEvent.click(screen.getByRole("button", { name: "Lancer le combat" }));
    expect(container.querySelectorAll(".combat-fighter")).toHaveLength(7);
    // Two of a species are told apart, and each Pokémon of the fight chooses its move and its target.
    expect(screen.getByRole("article", { name: "Mimiqui 1" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Cible de Mimiqui 1" })).toBeInTheDocument();
    expect(container.querySelectorAll(".combat-actions fieldset .combat-move-buttons")).toHaveLength(7);
    fireEvent.click(screen.getByRole("button", { name: "Jouer le tour" }));
    expect(logOf(container).getByText("Tour 1")).toBeInTheDocument();
    // Eight forms, then seven fighters: slow when every test file runs at once.
  }, 60_000);

  it("lets the game master set the HP and the status of a Pokémon", () => {
    const { container } = render(<CombatScreen onBack={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Lancer le combat" }));
    const wild = within(container.querySelectorAll<HTMLElement>(".combat-fighter")[1]);
    fireEvent.change(wild.getByLabelText("PV"), { target: { value: "7" } });
    fireEvent.change(wild.getByLabelText("Statut"), { target: { value: "Paralysie" } });
    expect(hpOf(container)[1]).toBe("PV 7 / 40 · Paralysie");
  });
});

describe("the effects of the moves in the fight to try the rules", () => {
  /** Gives a Pokémon of the teams these moves only, chosen among all those of the workbook. */
  function setMoves(form: HTMLElement, names: string[]) {
    for (let chosen = form.querySelector<HTMLElement>(".move-choice[aria-pressed='true']"); chosen; chosen = form.querySelector<HTMLElement>(".move-choice[aria-pressed='true']")) fireEvent.click(chosen);
    for (const name of names) fireEvent.change(within(form).getByRole("combobox", { name: /autre capacité/ }), { target: { value: name } });
    expect(chosenOf(form)).toEqual(names);
  }
  /** A fight of Mimiqui against Hippopotas mâle, each with these moves. */
  function fightWith(left: string[], right: string[]) {
    const view = render(<CombatScreen onBack={() => undefined} />);
    const forms = view.container.querySelectorAll<HTMLElement>(".combat-fighter-form");
    setMoves(forms[0], left);
    setMoves(forms[1], right);
    fireEvent.click(screen.getByRole("button", { name: "Lancer le combat" }));
    return view;
  }
  const play = () => fireEvent.click(screen.getByRole("button", { name: "Jouer le tour" }));
  const cardOf = (name: string) => within(screen.getByRole("article", { name }));
  const panelOf = (name: string) => within(screen.getByRole("group", { name: new RegExp(`^Capacité ${ofName(name)}`) }));

  it("plays what a move does by itself, says it under the move and shows it on the Pokémon", () => {
    const { container } = fightWith(["Danse Lames"], ["Armure"]);
    expect(container.querySelector(".combat-move-text")?.textContent).toBe("Danse Lames : Augmente attaque de deux niveaux");
    play();
    expect(logOf(container).getByText("L'Attaque de Mimiqui augmente beaucoup (+2).")).toBeInTheDocument();
    expect(cardOf("Mimiqui").getByText("Attaque +2")).toBeInTheDocument();
    expect(cardOf("Hippopotas mâle").getByText("Défense +1")).toBeInTheDocument();
  });

  it("holds a Pokémon to the move it prepares, and refuses a Ball thrown at a Pokémon out of reach", () => {
    const { container } = fightWith(["Vol"], ["Vol"]);
    play();
    expect(logOf(container).getByText("Mimiqui prépare Vol : il est hors d'atteinte.")).toBeInTheDocument();
    expect(panelOf("Mimiqui").getByText("Capacité imposée ce tour : Vol sur Hippopotas mâle.")).toBeInTheDocument();
    expect(panelOf("Hippopotas mâle").getByText("Capacité imposée ce tour : Vol sur Mimiqui.")).toBeInTheDocument();
    expect(container.querySelector(".combat-move-buttons")).toBeNull();
    expect(cardOf("Mimiqui").getByText("Prépare Vol (hors d'atteinte)")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Lancer la Ball" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Hippopotas mâle est hors d'atteinte : impossible de lui lancer une Ball.");
    play();
    expect(logOf(container).getByText("Tour 2")).toBeInTheDocument();
    expect(container.querySelectorAll(".combat-move-buttons")).toHaveLength(2);
  });

  it("blocks the moves a Pokémon may not use, and gives it « Lutte » when none is left", () => {
    const first = fightWith(["Provoc"], ["Rugissement", "Charge"]);
    play();
    expect(logOf(first.container).getByText("Hippopotas mâle ne peut plus utiliser que des capacités qui infligent des dégâts (3 tours).")).toBeInTheDocument();
    const blocked = panelOf("Hippopotas mâle").getByRole("button", { name: /^Rugissement/ });
    expect(blocked).toBeDisabled();
    expect(blocked).toHaveTextContent("Bloquée par Provoc");
    // The site proposes a move it may use.
    expect(panelOf("Hippopotas mâle").getByRole("button", { name: /^Charge/, pressed: true })).toBeEnabled();
    expect(cardOf("Hippopotas mâle").getByText(/^Provoc \(\d tours?\)$/)).toBeInTheDocument();
    first.unmount();

    const second = fightWith(["Provoc"], ["Rugissement"]);
    play();
    expect(panelOf("Hippopotas mâle").getByText("Hippopotas mâle ne peut utiliser aucune de ses capacités : il utilise Lutte.")).toBeInTheDocument();
    expect(panelOf("Hippopotas mâle").getByRole("button", { name: /^Lutte/, pressed: true })).toBeInTheDocument();
    play();
    expect(logOf(second.container).getByText("Hippopotas mâle utilise Lutte sur Mimiqui.")).toBeInTheDocument();
  });

  it("aims a move at an ally, or at several Pokémon when it may hit several", () => {
    const { container } = render(<CombatScreen onBack={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Ajouter un Pokémon : Équipe du joueur" }));
    fireEvent.click(screen.getByRole("button", { name: "Ajouter un Pokémon : Équipe du joueur" }));
    fireEvent.click(screen.getByRole("button", { name: "Ajouter un Pokémon : Pokémon sauvages" }));
    const forms = container.querySelectorAll<HTMLElement>(".combat-fighter-form");
    expect(forms).toHaveLength(5);
    setMoves(forms[0], ["Coup d'Main", "Tempête Florale"]);
    // Nothing that could make Mimiqui 1 lose its turn.
    setMoves(forms[3], ["Armure"]);
    setMoves(forms[4], ["Armure"]);
    fireEvent.click(screen.getByRole("button", { name: "Lancer le combat" }));

    // « Coup d'Main » is for another Pokémon of its side.
    const target = screen.getByRole("combobox", { name: "Cible de Mimiqui 1" });
    expect(Array.from(target.querySelectorAll("option"), (option) => option.textContent)).toEqual(["Mimiqui 2 (allié)", "Mimiqui 3 (allié)"]);

    // « Tempête Florale » hits up to three Pokémon, its power shared between them.
    fireEvent.click(panelOf("Mimiqui 1").getByRole("button", { name: /^Tempête Florale/ }));
    const group = within(screen.getByRole("group", { name: "Cibles de Mimiqui 1" }));
    expect(group.getByText("Cibles (3 au plus, la puissance est partagée entre elles)")).toBeInTheDocument();
    const boxes = () => group.getAllByRole("checkbox") as HTMLInputElement[];
    expect(boxes().map((box) => box.checked)).toEqual([true, false, false, false]);
    // One target at least.
    expect(boxes()[0]).toBeDisabled();
    fireEvent.click(group.getByLabelText("Hippopotas mâle 2"));
    fireEvent.click(group.getByLabelText("Mimiqui 2 (allié)"));
    expect(boxes().map((box) => box.checked)).toEqual([true, true, true, false]);
    // Three at most.
    expect(boxes()[3]).toBeDisabled();
    fireEvent.click(group.getByLabelText("Mimiqui 2 (allié)"));
    fireEvent.click(screen.getByRole("button", { name: "Jouer le tour" }));
    expect(logOf(container).getByText("Mimiqui 1 utilise Tempête Florale sur Hippopotas mâle 1 et Hippopotas mâle 2.")).toBeInTheDocument();
  }, 60_000);

  it("lets the game master set the stages, the item, the sex and the mass of a Pokémon", () => {
    fightWith(["Danse Lames"], ["Armure"]);
    const wild = cardOf("Hippopotas mâle");
    // Its name tells its sex.
    expect(wild.getByRole("img", { name: "Mâle" })).toBeInTheDocument();
    fireEvent.change(wild.getByLabelText("Attaque"), { target: { value: "3" } });
    fireEvent.change(wild.getByLabelText("Vitesse"), { target: { value: "-9" } });
    expect(wild.getByText("Attaque +3")).toBeInTheDocument();
    expect(wild.getByText("Vitesse −6")).toBeInTheDocument();
    fireEvent.change(wild.getByLabelText("Objet tenu"), { target: { value: "Loupe" } });
    expect(wild.getByText("Objet : Loupe")).toBeInTheDocument();
    fireEvent.change(wild.getByLabelText("Sexe"), { target: { value: "f" } });
    expect(wild.getByRole("img", { name: "Femelle" })).toBeInTheDocument();
    fireEvent.change(wild.getByLabelText("Masse (kg)"), { target: { value: "12.5" } });
    expect(wild.getByLabelText("Masse (kg)")).toHaveValue(12.5);
  });

  it("gives a Pokémon the mass of its species once the official Pokémon are there", async () => {
    fightWith(["Danse Lames"], ["Armure"]);
    // Hippopotas weighs 49,5 kg in the official games.
    await waitFor(() => expect(cardOf("Hippopotas mâle").getByLabelText("Masse (kg)")).toHaveValue(49.5), { timeout: 15_000 });
  }, 20_000);

  it("starts by night or in another season, and shows what the moves make of the weather and of the field", () => {
    const { container } = render(<CombatScreen onBack={() => undefined} />);
    const forms = container.querySelectorAll<HTMLElement>(".combat-fighter-form");
    setMoves(forms[0], ["Danse Pluie"]);
    setMoves(forms[1], ["Picots"]);
    fireEvent.change(screen.getByLabelText("Moment"), { target: { value: "nuit" } });
    fireEvent.change(screen.getByLabelText("Saison"), { target: { value: "automne-hiver" } });
    fireEvent.click(screen.getByRole("button", { name: "Lancer le combat" }));
    const header = () => container.querySelector(".combat-intro")?.textContent ?? "";
    expect(header()).toContain("Météo : Rien · Nuit · Automne-hiver");
    play();
    expect(header()).toContain("Météo : Pluie (4 tours)");
    expect(within(screen.getByRole("list", { name: "Camp des joueurs" })).getByText("Picots")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Camp adverse" })).not.toBeInTheDocument();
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
