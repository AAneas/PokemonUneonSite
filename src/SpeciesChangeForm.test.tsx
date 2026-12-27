import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SpeciesChangeProposal } from "./SpeciesChangeForm";
import { workbookPokedex } from "./data/pokemonData";
import { appliedSpeciesChanges, setAppliedSpeciesChanges } from "./speciesChanges";
import { setSpeciesEditor, setSpeciesProposer } from "./suggestionsDialog";
import type { SpeciesChanges } from "./types";
import type { PokemonEntry } from "./types/pokemon";

// Salamèche de Uneon: Dragon, « Intimidation », 39 / 52 / 43 / 60 / 50 / 65.
const SALAMECHE = workbookPokedex.find((pokemon) => pokemon.id === "U4") as PokemonEntry;
const STATS = ["PV", "Attaque", "Défense", "Att. spéciale", "Déf. spéciale", "Vitesse"];

const change = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const send = () => fireEvent.click(screen.getByRole("button", { name: "Proposer pour tout le site" }));

describe("The proposal of a change of a species", () => {
  const propose = vi.fn(async () => undefined);

  beforeEach(() => {
    propose.mockClear();
    setSpeciesProposer(propose);
    render(<SpeciesChangeProposal pokemon={SALAMECHE} />);
  });
  afterEach(() => {
    setSpeciesProposer(null);
  });

  const open = () => fireEvent.click(screen.getByRole("button", { name: "✏️ Modifier l'espèce" }));

  it("opens on a button, filled with what the sheet says", () => {
    const button = screen.getByRole("button", { name: "✏️ Modifier l'espèce" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByLabelText("Talent")).not.toBeInTheDocument();
    open();
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByLabelText("Type 1")).toHaveValue("Dragon");
    expect(screen.getByLabelText("Type 2")).toHaveValue("");
    expect(screen.getByLabelText("Type 2")).toHaveDisplayValue("Aucun");
    expect(screen.getByLabelText("Talent")).toHaveValue("Intimidation");
    expect(screen.getByLabelText("Information")).toHaveValue(SALAMECHE.description ?? "");
    expect(STATS.map((label) => (screen.getByLabelText(label) as HTMLInputElement).value)).toEqual(["39", "52", "43", "60", "50", "65"]);
    // Every type of the Pokédex may be chosen; only the second one may be none.
    expect(screen.getByLabelText("Type 1").querySelectorAll("option")).toHaveLength(20);
    expect(screen.getByLabelText("Type 2").querySelectorAll("option")).toHaveLength(21);
    // What it evolves into: Reptincel, at the level of the workbook.
    const evolution = within(screen.getByRole("group", { name: "Évolutions" }));
    expect(evolution.getByLabelText("Évolue en")).toHaveValue("Reptincel (U5)");
    expect(evolution.getByLabelText("Niveau")).toHaveValue(16);
    // Closed again by the same button.
    open();
    expect(screen.queryByLabelText("Talent")).not.toBeInTheDocument();
  });

  it("proposes what it evolves into, by the name of the Pokémon", async () => {
    open();
    const evolutions = within(screen.getByRole("group", { name: "Évolutions" }));
    fireEvent.change(evolutions.getByLabelText("Niveau"), { target: { value: "20" } });
    fireEvent.click(evolutions.getByRole("button", { name: "Ajouter une évolution" }));
    fireEvent.change(evolutions.getAllByLabelText("Évolue en")[1], { target: { value: "inconnu" } });
    send();
    expect(await screen.findByRole("alert")).toHaveTextContent("Pokémon inconnu pour une évolution : « inconnu ».");
    fireEvent.change(evolutions.getAllByLabelText("Évolue en")[1], { target: { value: "dracaufeu" } });
    fireEvent.change(evolutions.getAllByLabelText("Condition")[1], { target: { value: "Pierre Feu" } });
    send();
    await waitFor(() => expect(propose).toHaveBeenCalledTimes(1));
    // The level has its own field: the condition keeps the rest of « Nv16, Écaille Draco ».
    const condition = "Écaille Draco";
    expect(SALAMECHE.evolution).toBe("Nv16, Écaille Draco");
    expect(evolutions.getAllByLabelText("Condition")[0]).toHaveValue(condition);
    expect(propose).toHaveBeenCalledWith("U4", {
      evolutions: [{ to: "U5", level: 20, condition }, { to: "U6", level: null, condition: "Pierre Feu" }],
    }, [
      "Modification d'espèce — Salamèche (U4)",
      `Évolutions : Reptincel (niv. 16, ${condition}) → Reptincel (niv. 20, ${condition}) ; Dracaufeu (Pierre Feu)`,
    ].join("\n"));
    // None at all: it no longer evolves.
    fireEvent.click(evolutions.getByRole("button", { name: "Retirer l'évolution 2" }));
    fireEvent.click(evolutions.getByRole("button", { name: "Retirer l'évolution 1" }));
    expect(evolutions.getByText("N'évolue pas.")).toBeInTheDocument();
    send();
    await waitFor(() => expect(propose).toHaveBeenLastCalledWith("U4", { evolutions: [] }, expect.stringContaining("→ aucune")));
  });

  it("sends nothing while nothing differs from the sheet", async () => {
    open();
    send();
    expect(await screen.findByRole("alert")).toHaveTextContent("Rien n'est changé par rapport à la fiche.");
    expect(propose).not.toHaveBeenCalled();
  });

  it("sends only what differs, with a text that says it", async () => {
    open();
    change("Type 2", "Feu");
    change("Talent", "  Brasier ");
    change("PV", "45");
    send();
    expect(await screen.findByRole("status")).toHaveTextContent("Proposition envoyée : elle attend dans la boîte à propositions qu'un meneur l'applique à tout le site.");
    expect(propose).toHaveBeenCalledTimes(1);
    expect(propose).toHaveBeenCalledWith("U4", { types: ["Dragon", "Feu"], ability: "Brasier", baseStats: [45, 52, 43, 60, 50, 65] }, [
      "Modification d'espèce — Salamèche (U4)",
      "Types : Dragon → Dragon, Feu",
      "Talent : Intimidation → Brasier",
      "Statistiques de base (PV / Attaque / Défense / Att. spéciale / Déf. spéciale / Vitesse) : 39 / 52 / 43 / 60 / 50 / 65 → 45 / 52 / 43 / 60 / 50 / 65",
    ].join("\n"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("takes the six base statistics together, or none of them", async () => {
    open();
    change("Vitesse", "");
    send();
    expect(await screen.findByRole("alert")).toHaveTextContent("Les six statistiques de base se donnent ensemble.");
    // None typed: they stay as they are, and the rest is proposed.
    STATS.forEach((label) => change(label, ""));
    change("Talent", "");
    send();
    await waitFor(() => expect(propose).toHaveBeenCalledWith("U4", { ability: null }, "Modification d'espèce — Salamèche (U4)\nTalent : Intimidation → aucun"));
  });

  it("refuses what the database would refuse, before sending it", async () => {
    open();
    change("Type 2", "Dragon");
    send();
    expect(await screen.findByRole("alert")).toHaveTextContent("Les deux types d'une espèce sont différents.");
    // The browser itself keeps a statistic a whole number from 1 to 999: the form is not sent.
    change("Type 2", "");
    const attack = screen.getByLabelText("Attaque") as HTMLInputElement;
    for (const value of ["1000", "0", "52.5"]) {
      change("Attaque", value);
      expect(attack.validity.valid).toBe(false);
      send();
    }
    change("Attaque", "999");
    expect(attack.validity.valid).toBe(true);
    expect(propose).not.toHaveBeenCalled();
  });

  it("shows what the site answers: nobody signed in, or a refusal", async () => {
    open();
    change("Talent", "Brasier");
    propose.mockRejectedValueOnce(new Error("Seul un meneur propose une modification d'espèce."));
    send();
    expect(await screen.findByRole("alert")).toHaveTextContent("Seul un meneur propose une modification d'espèce.");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Proposer pour tout le site" })).toBeEnabled());
    setSpeciesProposer(null);
    send();
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Connectez-vous pour proposer une modification."));
  });
});

describe("The mode of edition of the Pokédex, for the tables of a game master", () => {
  let mine: Record<string, SpeciesChanges> = {};
  const save = vi.fn(async (pokemonId: string, changes: SpeciesChanges | null) => {
    mine = changes ? { ...mine, [pokemonId]: changes } : Object.fromEntries(Object.entries(mine).filter(([id]) => id !== pokemonId));
    return mine;
  });

  beforeEach(() => {
    mine = {};
    save.mockClear();
    setSpeciesEditor({ save, loadMine: async () => mine });
  });
  afterEach(() => {
    setSpeciesEditor(null);
    setAppliedSpeciesChanges({});
  });

  const open = () => fireEvent.click(screen.getByRole("button", { name: "✏️ Modifier l'espèce" }));
  const saveForTables = () => fireEvent.click(screen.getByRole("button", { name: "Enregistrer pour mes tables" }));

  it("saves a change for the tables of the game master, which their Pokédex shows at once, and takes it back", async () => {
    const { unmount } = render(<SpeciesChangeProposal pokemon={SALAMECHE} />);
    open();
    saveForTables();
    expect(await screen.findByRole("alert")).toHaveTextContent("Rien n'est changé par rapport à la fiche.");
    change("Talent", "Brasier");
    saveForTables();
    expect(await screen.findByRole("status")).toHaveTextContent("Modification enregistrée pour vos tables : leurs comptes la voient désormais.");
    expect(save).toHaveBeenCalledWith("U4", { ability: "Brasier" });
    expect(appliedSpeciesChanges()).toEqual({ U4: { ability: "Brasier" } });
    unmount();

    // Opened again on the sheet as it now is: it says so, and goes back to the version of the site.
    render(<SpeciesChangeProposal pokemon={{ ...SALAMECHE, ability: "Brasier" }} />);
    open();
    expect(await screen.findByText(/Cette espèce est modifiée pour vos tables\./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Revenir à la version du site" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Espèce revenue à la version du site pour vos tables.");
    expect(save).toHaveBeenLastCalledWith("U4", null);
    expect(appliedSpeciesChanges()).toEqual({});
  });

  it("proposes for the whole site what the game master changed for their tables", async () => {
    const propose = vi.fn(async () => undefined);
    setSpeciesProposer(propose);
    mine = { U4: { ability: "Brasier" } };
    render(<SpeciesChangeProposal pokemon={{ ...SALAMECHE, ability: "Brasier" }} />);
    open();
    await screen.findByText(/Cette espèce est modifiée pour vos tables\./);
    send();
    await waitFor(() => expect(propose).toHaveBeenCalledWith("U4", { ability: "Brasier" }, "Modification d'espèce — Salamèche (U4)\nTalent : Intimidation → Brasier"));
    setSpeciesProposer(null);
  });
});
