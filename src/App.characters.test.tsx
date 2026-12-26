import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import App from "./App";
import { startingMoves } from "./characters/pokemonInfo";
import { LocalAdapter } from "./data/localAdapter";
import { RpcError } from "./data/rpc";
import { emptySheet } from "./domain/character";
import type { Character } from "./types";
import { endUserSession } from "./userData";

// The characters in the site (DOCUMENT_CODAGE.md, §14): the invitation, the creation that blocks the rest of the
// site once begun, the choice of a character on joining a table, and a database without the characters yet.

/** The notes played by the site: a browser without sound gets this one. */
const played: number[] = [];
class FakeAudioContext {
  state = "running";
  currentTime = 0;
  destination = {};
  createOscillator() {
    return { type: "", frequency: { setValueAtTime: (frequency: number) => played.push(frequency) }, connect: (node: unknown) => node, start() {}, stop() {} };
  }
  createGain() {
    return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: (node: unknown) => node };
  }
  resume() { return Promise.resolve(); }
}

beforeAll(() => {
  Object.assign(window, { AudioContext: FakeAudioContext });
});

/** Signs up or signs in; does not wait for a page, as a creation begun may take it. */
async function submit(name: string, password = "motdepasse-123") {
  fireEvent.change(await screen.findByLabelText("Pseudonyme"), { target: { value: name } });
  fireEvent.change(screen.getByLabelText("Mot de passe"), { target: { value: password } });
  await new Promise((resolve) => setTimeout(resolve, 0));
  fireEvent.click(document.querySelector<HTMLButtonElement>("form button[type='submit']")!);
}

async function connect(name: string) {
  await submit(name);
  expect(await screen.findByRole("heading", { name: "Mes tables" })).toBeInTheDocument();
}

/** Chen leads a table in the first prologue: its characters start at level 2. */
async function tableOfChen() {
  const adapter = new LocalAdapter();
  const chen = await adapter.signUp("Chen", "motdepasse-123");
  const table = await adapter.createTable(chen.id, "Table de Chen");
  await adapter.setTableScenario(table.id, "prologue1");
  await adapter.signOut();
  return { adapter, table };
}

function storedCharacters(): Array<Character & { tables: Array<{ tableId: string }> }> {
  return JSON.parse(localStorage.getItem("capture-styler.characters") ?? "[]");
}

/** The pages of the characters come with the Pokédex, loaded on demand: slow when every test runs at once. */
const SLOW = { timeout: 8000 };

const step = (name: string) => fireEvent.click(within(screen.getByRole("navigation", { name: "Étapes de la création" })).getByRole("button", { name: new RegExp(name) }));

describe("The characters", () => {
  afterEach(async () => {
    await new LocalAdapter().signOut();
    localStorage.clear();
    endUserSession();
    vi.restoreAllMocks();
    played.length = 0;
  });

  it("offers a first character to a new account, but not to one who only masters tables", async () => {
    render(<App />);
    await connect("Iris");
    const intro = await screen.findByRole("region", { name: "Votre premier personnage" });
    expect(within(intro).getByRole("button", { name: "Créer mon personnage" })).toBeInTheDocument();
    expect(within(intro).queryByRole("button", { name: "Plus tard" })).not.toBeInTheDocument();
    expect(intro).not.toHaveTextContent("Une fois commencée");
    expect(screen.getByRole("button", { name: "Mes personnages" })).toHaveTextContent("📇");
    // Iris makes a table: she masters all hers and plays at none.
    fireEvent.change(screen.getByLabelText("Nom de la campagne"), { target: { value: "Table d'Iris" } });
    fireEvent.click(screen.getByRole("button", { name: "Créer" }));
    await waitFor(() => expect(screen.queryByRole("region", { name: "Votre premier personnage" })).not.toBeInTheDocument());
  }, 20000);

  it("makes a character on joining a table, without blocking the site, at the level of the scenario", async () => {
    const { table } = await tableOfChen();
    render(<App />);
    await connect("Iris");
    fireEvent.change(screen.getByLabelText("Code d'invitation"), { target: { value: table.inviteCode } });
    fireEvent.click(screen.getByRole("button", { name: "Rejoindre" }));
    const chooser = await screen.findByRole("dialog", { name: "Personnage pour « Table de Chen »" });
    fireEvent.click(within(chooser).getByRole("button", { name: "Créer un nouveau personnage" }));

    expect(await screen.findByRole("heading", { name: "Nouveau personnage" }, SLOW)).toBeInTheDocument();
    // Nothing is blocked: back to the tables, a notice recalls the creation begun.
    fireEvent.click(screen.getByRole("button", { name: "Retour aux tables" }));
    const notice = await screen.findByRole("status", { name: "Création en cours" }, SLOW);
    expect(notice).toHaveTextContent("Votre personnage n'est pas terminé.");
    fireEvent.click(within(notice).getByRole("button", { name: "Reprendre la création" }));
    expect(await screen.findByRole("heading", { name: "Nouveau personnage" }, SLOW)).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Table de Chen — Prologue 1 (niveau 2)" })).toBeChecked();

    // The name and the first Pokémon are required: marked, with a negative sound.
    step("Récapitulatif");
    fireEvent.click(screen.getByRole("button", { name: "Créer le personnage" }));
    expect(await screen.findByText("Il manque le nom du dresseur et le premier Pokémon.")).toBeInTheDocument();
    expect(played.slice(0, 2)).toEqual([220, 147]);
    const name = screen.getByLabelText("Nom du dresseur (obligatoire)");
    expect(name).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("button", { name: /Premier Pokémon/ })).toHaveClass("missing");
    fireEvent.change(name, { target: { value: "Iris" } });
    expect(name).not.toHaveAttribute("aria-invalid");

    step("Premier Pokémon");
    fireEvent.change(screen.getByLabelText("Origine"), { target: { value: "uneon" } });
    fireEvent.change(screen.getByLabelText("Rechercher"), { target: { value: "bulbizarre" } });
    const choices = within(screen.getByRole("list", { name: "Pokémon de départ" })).getAllByRole("button");
    expect(choices).toHaveLength(1);
    fireEvent.click(choices[0]);
    const chosen = await screen.findByLabelText("Pokémon choisi", {}, SLOW);
    fireEvent.change(within(chosen).getByLabelText("Surnom (facultatif)"), { target: { value: "Bubu" } });
    const female = within(chosen).queryByRole("radio", { name: "♀️ Femelle" });
    if (female) fireEvent.click(female);

    step("Récapitulatif");
    expect(screen.getByText("Bubu (Bulbizarre), niveau 2")).toBeInTheDocument();
    // 777 at the d1000: the player may refuse the shiny colours.
    vi.spyOn(Math, "random").mockReturnValue(0.7765);
    fireEvent.click(screen.getByRole("button", { name: "Créer le personnage" }));
    expect(await screen.findByRole("heading", { name: "✨ Bulbizarre est chromatique !" }, SLOW)).toBeInTheDocument();
    vi.mocked(Math.random).mockRestore();
    fireEvent.click(screen.getByRole("button", { name: "Refuser" }));

    expect(await screen.findByRole("heading", { name: "Fiche de personnage" }, SLOW)).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: /Iris/, level: 2 }, SLOW)).toBeInTheDocument();
    const [stored] = storedCharacters();
    expect(stored).toMatchObject({ draft: false, sheet: { name: "Iris" }, tables: [expect.objectContaining({ tableId: table.id })] });
    expect(stored.pokemon).toEqual([expect.objectContaining({ formId: "U1", nickname: "Bubu", level: 2, shiny: false, moves: startingMoves("U1", stored.pokemon[0].sex, 2) })]);

    // Back to the tables: the character plays at the table, and the invitation is gone.
    fireEvent.click(screen.getByRole("button", { name: "Retour aux tables" }));
    expect(await screen.findByRole("heading", { name: "Mes tables" }, SLOW)).toBeInTheDocument();
    const card = screen.getByRole("button", { name: "Copier le code d'invitation de Table de Chen" }).closest(".table-card") as HTMLElement;
    expect(within(card).getByRole("button", { name: /Iris/ })).toHaveAttribute("title", "Voir la fiche");
    expect(screen.queryByRole("region", { name: "Votre premier personnage" })).not.toBeInTheDocument();
    expect(screen.queryByRole("status", { name: "Création en cours" })).not.toBeInTheDocument();
  }, 30000);

  it("recalls a creation begun on the tables, until it is finished or given up", async () => {
    const adapter = new LocalAdapter();
    await adapter.signUp("Iris", "motdepasse-123");
    const draft = await adapter.createCharacter({});
    await adapter.saveCharacter(draft.id, { ...emptySheet(), name: "Iris la Brave" });
    await adapter.signOut();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);

    render(<App />);
    await connect("Iris");
    expect(screen.queryByRole("region", { name: "Votre premier personnage" })).not.toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("status", { name: "Création en cours" })).getByRole("button", { name: "Reprendre la création" }));
    expect(await screen.findByRole("heading", { name: "Nouveau personnage" }, SLOW)).toBeInTheDocument();
    step("Dresseur");
    expect(screen.getByLabelText("Nom du dresseur (obligatoire)")).toHaveValue("Iris la Brave");
    fireEvent.click(screen.getByRole("button", { name: "Abandonner" }));
    expect(confirm).toHaveBeenCalled();
    expect(await screen.findByRole("heading", { name: "Mes personnages", level: 1 }, SLOW)).toBeInTheDocument();
    expect(storedCharacters()).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Retour aux tables" }));
    expect(await screen.findByRole("heading", { name: "Mes tables" })).toBeInTheDocument();
    expect(screen.queryByRole("status", { name: "Création en cours" })).not.toBeInTheDocument();
  }, 20000);

  it("keeps the site working when the database does not know the characters yet, and tells its game masters", async () => {
    await tableOfChen();
    vi.spyOn(LocalAdapter.prototype, "listCharacters").mockRejectedValue(new RpcError("Fonction inconnue", "PGRST202"));
    render(<App />);
    await connect("Chen");
    expect(await screen.findByText(/Mise à jour de la base à faire/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mes personnages" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Votre premier personnage" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Scénario de Table de Chen")).not.toBeInTheDocument();
  }, 20000);

  it("shows the sheet to the game master of the table with its numbers, which they change, and in words to a beginner", async () => {
    const { adapter, table } = await tableOfChen();
    const iris = await adapter.signUp("Iris", "motdepasse-123");
    await adapter.joinTable(iris.id, table.inviteCode);
    const draft = await adapter.createCharacter({ tableId: table.id });
    await adapter.saveCharacter(draft.id, { ...emptySheet(table.id), name: "Iris la Brave", story: "Partie de rien.", starter: { pokemonId: "U1", nickname: "", sex: "f", region: "Uneon" } });
    await adapter.completeCharacter(draft.id, { 1: ["Charge"], 2: ["Charge"], 5: ["Charge"] });
    await adapter.signOut();

    const first = render(<App />);
    await connect("Chen");
    fireEvent.click(screen.getByRole("button", { name: "Personnages de la table (Table de Chen)" }));
    const listed = await screen.findByRole("heading", { name: "Personnages de « Table de Chen »" }, SLOW);
    const list = listed.closest("section") as HTMLElement;
    expect(await within(list).findByText("Joué par Iris · personnage actif", {}, SLOW)).toBeInTheDocument();
    fireEvent.click(within(list).getByRole("button", { name: "Voir la fiche" }));
    expect(await screen.findByRole("heading", { name: /Iris la Brave/, level: 2 }, SLOW)).toBeInTheDocument();
    expect(screen.getByText("Partie de rien.")).toBeInTheDocument();
    const team = await screen.findByRole("article", { name: "Bulbizarre" }, SLOW);
    expect(await within(team).findByText(/^PV : \d+ \/ \d+$/, {}, SLOW)).toBeInTheDocument();
    expect(within(team).getByRole("table")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Modifier la fiche" }));
    const editor = screen.getByRole("form", { name: "Modifier la fiche" });
    fireEvent.change(within(editor).getByLabelText("PtdR"), { target: { value: "2500" } });
    // The title: picked from the list, or added to it by the game master.
    const titles = within(editor).getByRole("group", { name: "Titre" });
    expect(await within(titles).findByRole("radio", { name: "Combattant" })).toBeInTheDocument();
    fireEvent.change(within(titles).getByLabelText("Rechercher ou ajouter un titre"), { target: { value: "Gamine" } });
    expect(within(titles).queryByRole("radio", { name: "Combattant" })).not.toBeInTheDocument();
    fireEvent.click(within(titles).getByRole("button", { name: "Ajouter" }));
    expect(await within(titles).findByRole("radio", { name: "Gamine" })).toBeChecked();
    expect(await new LocalAdapter().listTrainerTitles()).toContain("Gamine");
    fireEvent.click(within(editor).getByRole("button", { name: "Enregistrer" }));
    expect(await screen.findByText(/^2\s?500$/)).toBeInTheDocument();
    expect(screen.getByText("Gamine")).toBeInTheDocument();
    first.unmount();
    await new LocalAdapter().signOut();

    // Its player, a beginner: the HP in words, no statistics.
    render(<App />);
    await connect("Iris");
    const card = screen.getByRole("button", { name: "Copier le code d'invitation de Table de Chen" }).closest(".table-card") as HTMLElement;
    fireEvent.click(within(card).getByRole("button", { name: /Iris la Brave/ }));
    const own = await screen.findByRole("article", { name: "Bulbizarre" }, SLOW);
    expect(await within(own).findByText("PV : En pleine forme", {}, SLOW)).toBeInTheDocument();
    expect(within(own).queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getByText("Gamine")).toBeInTheDocument();
  }, 30000);

  it("lets a game master choose the scenario of their table", async () => {
    const { table } = await tableOfChen();
    render(<App />);
    await connect("Chen");
    const scenario = screen.getByLabelText("Scénario de Table de Chen");
    expect(scenario).toHaveValue("prologue1");
    fireEvent.change(scenario, { target: { value: "prologue2" } });
    await waitFor(() => {
      const tables = JSON.parse(localStorage.getItem("capture-styler.tables") ?? "[]") as Array<{ id: string; scenario?: string }>;
      expect(tables.find((item) => item.id === table.id)?.scenario).toBe("prologue2");
    });
    expect(screen.getByLabelText("Scénario de Table de Chen")).toHaveValue("prologue2");
  }, 20000);
});
