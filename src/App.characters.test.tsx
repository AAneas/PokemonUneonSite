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
    // No character yet: the undetermined gender.
    expect(screen.getByRole("button", { name: "Mes personnages" })).toHaveTextContent("🧒");
    // Iris makes a table: she masters all hers and plays at none.
    fireEvent.change(screen.getByLabelText("Nom de la campagne"), { target: { value: "Table d'Iris" } });
    fireEvent.click(screen.getByRole("button", { name: "Créer" }));
    await waitFor(() => expect(screen.queryByRole("region", { name: "Votre premier personnage" })).not.toBeInTheDocument());
  }, 20000);

  it("joins a table by its code, typed or pasted, at the first step of the creation", async () => {
    const { table } = await tableOfChen();
    render(<App />);
    await connect("Iris");
    fireEvent.click(await screen.findByRole("button", { name: "Créer mon personnage" }));
    const field = await screen.findByLabelText("Rejoindre une autre table : code d'invitation", {}, SLOW);
    expect(screen.getByRole("button", { name: "Rejoindre" })).toBeDisabled();
    fireEvent.change(field, { target: { value: "zzzz" } });
    fireEvent.click(screen.getByRole("button", { name: "Rejoindre" }));
    expect(await screen.findByText("Code d'invitation introuvable.")).toBeInTheDocument();

    // Pasted with spaces around it, in small letters: joined at once, and chosen for the character.
    const clipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { readText: async () => ` ${table.inviteCode.toLowerCase()} \n` } });
    try {
      fireEvent.click(screen.getByRole("button", { name: "Coller et rejoindre" }));
      expect(await screen.findByRole("radio", { name: /^Table de Chen/ }, SLOW)).toBeChecked();
    } finally {
      if (clipboard) Object.defineProperty(navigator, "clipboard", clipboard);
      else Reflect.deleteProperty(navigator, "clipboard");
    }
    expect(screen.queryByText("Code d'invitation introuvable.")).not.toBeInTheDocument();
    expect(screen.getByText("Vous avez rejoint « Table de Chen » : votre personnage y jouera.")).toBeInTheDocument();
    expect(field).toHaveValue("");
    await waitFor(async () => expect((await new LocalAdapter().listCharacters())[0].sheet.tableId).toBe(table.id), SLOW);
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
    // Taken up again, the creation opens on the first step where something required is missing.
    expect(screen.getByRole("button", { name: /Premier Pokémon/ })).toHaveAttribute("aria-current", "step");
    step("Partie");
    expect(screen.getByRole("radio", { name: "Table de Chen — Prologue 1 (niveau 2)" })).toBeChecked();
    expect(screen.queryByRole("checkbox", { name: /Nuzlocke/ })).not.toBeInTheDocument();

    // The name and the first Pokémon are required: marked, with a negative sound.
    step("Récapitulatif");
    fireEvent.click(screen.getByRole("button", { name: "Créer le personnage" }));
    expect(await screen.findByText("Il manque le nom du dresseur et le premier Pokémon.")).toBeInTheDocument();
    expect(played.slice(0, 2)).toEqual([220, 147]);
    const name = screen.getByLabelText(/^Nom du dresseur/);
    expect(name).toHaveAttribute("aria-invalid", "true");
    // A required field is marked by a star that says so; the age offered is kept.
    expect(screen.getByTitle("Obligatoire")).toHaveTextContent("*");
    expect(screen.getByRole("textbox", { name: "Âge" })).toHaveValue("12 ans");
    expect(screen.queryByText(/facultatif/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Taille")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Histoire du dresseur, du Pokémon, et de leur rencontre")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Premier Pokémon/ })).toHaveClass("missing");
    fireEvent.change(name, { target: { value: "Iris" } });
    expect(name).not.toHaveAttribute("aria-invalid");

    // The very first character starts from the official Pokémon, then takes the form of this role-play it wants.
    step("Premier Pokémon");
    expect(screen.queryByLabelText("Origine")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Rechercher"), { target: { value: "bulbizarre" } });
    const choices = within(screen.getByRole("list", { name: "Pokémon de départ" })).getAllByRole("button");
    expect(choices).toHaveLength(1);
    fireEvent.click(choices[0]);
    const forms = await screen.findByRole("dialog", { name: "Une forme régionale" });
    expect(forms).toHaveTextContent("Dans ce jeu de rôle, il existe une forme régionale de Bulbizarre.");
    fireEvent.click(within(forms).getByRole("button", { name: /Bulbizarre de Uneon/ }));
    expect(screen.queryByRole("dialog", { name: "Une forme régionale" })).not.toBeInTheDocument();
    const chosen = await screen.findByLabelText("Pokémon choisi", {}, SLOW);
    // Only a game master makes it shiny.
    expect(within(chosen).queryByRole("button", { name: "Chromatique" })).not.toBeInTheDocument();
    fireEvent.change(within(chosen).getByLabelText("Surnom"), { target: { value: "Bubu" } });
    const female = within(chosen).queryByRole("radio", { name: "♀️ Femelle" });
    if (female) fireEvent.click(female);

    step("Apparence");
    expect(screen.queryByLabelText("Coque du Smartphone")).not.toBeInTheDocument();
    step("Récapitulatif");
    expect(screen.getByText(female ? "Bubu (Bulbizarre ♀️)" : "Bubu (Bulbizarre)")).toBeInTheDocument();
    expect(screen.getByText(/^Iris, 12 ans$/)).toBeInTheDocument();
    expect(screen.queryByText(/Après la création/)).not.toBeInTheDocument();
    // 777 at the d1000: the player may refuse the shiny colours.
    vi.spyOn(Math, "random").mockReturnValue(0.7765);
    fireEvent.click(screen.getByRole("button", { name: "Créer le personnage" }));
    const shiny = await screen.findByRole("dialog", { name: "Votre Pokémon de départ s'avère être chromatique, cela vous convient-il ?" }, SLOW);
    vi.mocked(Math.random).mockRestore();
    fireEvent.click(within(shiny).getByRole("button", { name: "Non" }));

    expect(await screen.findByRole("heading", { name: "Fiche de personnage" }, SLOW)).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: /Iris/, level: 2 }, SLOW)).toBeInTheDocument();
    const [stored] = storedCharacters();
    expect(stored).toMatchObject({ draft: false, sheet: { name: "Iris", age: "12 ans", shell: "v1" }, tables: [expect.objectContaining({ tableId: table.id })] });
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
    expect(screen.getByLabelText(/^Nom du dresseur/)).toHaveValue("Iris la Brave");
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
    await adapter.saveCharacter(draft.id, { ...emptySheet(table.id), name: "Iris la Brave", story: "Partie de rien.", starter: { pokemonId: "U1", nickname: "", sex: "f", shiny: false } });
    await adapter.completeCharacter(draft.id, { 1: ["Charge"], 2: ["Charge"], 5: ["Charge"] });
    await adapter.signOut();
    await adapter.signIn("Chen", "motdepasse-123");
    for (const [item, quantity] of [["Potion", 3], ["Hyper Ball", 2], ["Bracelet Téra", 1], ["Poké Ball", 5]] as const) {
      await adapter.addItem(table.id, draft.id, item, quantity);
    }
    await adapter.signOut();

    const first = render(<App />);
    await connect("Chen");
    fireEvent.click(screen.getByRole("button", { name: "Personnages de la table (Table de Chen)" }));
    const listed = await screen.findByRole("heading", { name: "Personnages de « Table de Chen »" }, SLOW);
    const list = listed.closest("section") as HTMLElement;
    expect(await within(list).findByText("Joué par Iris · personnage actif", {}, SLOW)).toBeInTheDocument();
    // Its bag: « 1 Hyper Ball », the rare objects first, then in the order of the list of the objects.
    expect(await within(list).findByText("🎒 1 Bracelet Téra · 5 Poké Ball · 2 Hyper Ball · 3 Potion", {}, SLOW)).toBeInTheDocument();
    // The line of the character opens its sheet.
    expect(within(list).queryByRole("button", { name: "Voir la fiche" })).not.toBeInTheDocument();
    fireEvent.click(within(list).getByRole("button", { name: /Iris la Brave/ }));
    expect(await screen.findByRole("heading", { name: /Iris la Brave/, level: 2 }, SLOW)).toBeInTheDocument();
    expect(screen.getByText("Partie de rien.")).toBeInTheDocument();
    const team = await screen.findByRole("article", { name: "Bulbizarre" }, SLOW);
    // Its HP as numbers, which the game master changes where they are written.
    expect(await within(team).findByRole("spinbutton", { name: "PV actuels de Bulbizarre" }, SLOW)).toBeInTheDocument();
    expect(within(team).getByRole("table")).toBeInTheDocument();
    // No gender, no shell, no Nuzlocke, no title nor badges yet: the story with the rest.
    const identity = screen.getByRole("region", { name: /Iris la Brave/ });
    expect(identity).toHaveTextContent("Partie de rien.");
    expect(identity).not.toHaveTextContent(/Genre|Coque|Nuzlocke|Badges|Titre/);
    expect(identity).toHaveTextContent("Points de réputation");

    fireEvent.click(screen.getByRole("button", { name: "Modifier la fiche" }));
    const editor = screen.getByRole("form", { name: "Modifier la fiche" });
    // The fields shown become fields to fill in place.
    expect(within(editor).getByLabelText("Nom du dresseur")).toHaveValue("Iris la Brave");
    fireEvent.change(within(editor).getByLabelText(/Points de réputation/), { target: { value: "2500" } });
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
    // The journal of the PtdR notes them; the game master takes some back there, and says why (S30, migration 0021).
    fireEvent.click(screen.getByRole("button", { name: "Journal des PtdR" }));
    const journal = within(await screen.findByRole("dialog", { name: "🧾 Journal des PtdR" }, SLOW));
    expect(await journal.findByText("➕ Donnés par le meneur", {}, SLOW)).toBeInTheDocument();
    expect(journal.getByText("🌱 Solde de départ")).toBeInTheDocument();
    fireEvent.change(journal.getByRole("spinbutton", { name: "Montant" }), { target: { value: "100" } });
    fireEvent.change(journal.getByRole("textbox", { name: "Motif" }), { target: { value: "Taxi" } });
    fireEvent.click(journal.getByRole("button", { name: "➖ Retirer" }));
    expect(await journal.findByText("➖ Retirés par le meneur : Taxi", {}, SLOW)).toBeInTheDocument();
    fireEvent.click(journal.getByRole("button", { name: "Fermer" }));
    expect(await screen.findByText(/^2\s?400$/)).toBeInTheDocument();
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
    // They read the journal of their PtdR, without changing anything there.
    fireEvent.click(screen.getByRole("button", { name: "Journal des PtdR" }));
    const read = within(await screen.findByRole("dialog", { name: "🧾 Journal des PtdR" }, SLOW));
    expect(await read.findByText("➖ Retirés par le meneur : Taxi", {}, SLOW)).toBeInTheDocument();
    expect(read.queryByRole("form")).not.toBeInTheDocument();
  }, 30000);

  it("lets the game master give HP, heal, raise and evolve the team, rolls the dice in front of the table, and keeps it all in its journal", async () => {
    const { adapter, table } = await tableOfChen();
    const iris = await adapter.signUp("Iris", "motdepasse-123");
    await adapter.joinTable(iris.id, table.inviteCode);
    const draft = await adapter.createCharacter({ tableId: table.id });
    await adapter.saveCharacter(draft.id, { ...emptySheet(table.id), name: "Iris", starter: { pokemonId: "U4", nickname: "", sex: "f", shiny: false } });
    await adapter.completeCharacter(draft.id, { 1: ["Rugissement"], 2: ["Rugissement"], 5: ["Rugissement"] });
    await adapter.signOut();
    vi.spyOn(window, "confirm").mockReturnValue(true);

    const first = render(<App />);
    await connect("Chen");
    fireEvent.click(screen.getByRole("button", { name: "Personnages de la table (Table de Chen)" }));
    expect(await screen.findByRole("heading", { name: "Journal de la table" }, SLOW)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "💖 Soigner toute la table" })).toBeInTheDocument();
    fireEvent.click(await screen.findByTitle("Ouvrir la fiche", {}, SLOW));
    const card = await screen.findByRole("article", { name: "Salamèche" }, SLOW);
    expect(card.querySelector(".team-card-line")).toHaveTextContent(/^Niv\. 2/);

    // Precise HP, then the whole team healed.
    const hp = await within(card).findByRole("spinbutton", { name: "PV actuels de Salamèche" }, SLOW);
    fireEvent.change(hp, { target: { value: "5" } });
    fireEvent.keyDown(hp, { key: "Enter" });
    await waitFor(() => expect(storedCharacters()[0].pokemon[0].hp).toBe(5));
    await waitFor(() => expect(hp).toBeEnabled());
    fireEvent.change(within(card).getByRole("spinbutton", { name: "Nombre de PV à ajouter ou retirer à Salamèche" }), { target: { value: "2" } });
    fireEvent.click(within(card).getByRole("button", { name: "Retirer" }));
    await waitFor(() => expect(hp).toHaveValue(3));
    fireEvent.click(screen.getByRole("button", { name: "Soigner l'équipe" }));
    await waitFor(() => expect(hp).toHaveValue(Number(hp.getAttribute("max"))));

    // Chromatic with the button 🌟 after its sex, no longer a box to tick.
    fireEvent.click(within(screen.getByRole("article", { name: "Salamèche" })).getByRole("button", { name: "Modifier le Pokémon" }));
    const shiny = within(screen.getByRole("article", { name: "Salamèche" })).getByRole("button", { name: "Chromatique" });
    expect(shiny).toHaveAttribute("aria-pressed", "false");
    expect(within(screen.getByRole("article", { name: "Salamèche" })).queryByRole("checkbox", { name: "Chromatique" })).not.toBeInTheDocument();
    fireEvent.click(shiny);
    expect(shiny).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(screen.getByRole("article", { name: "Salamèche" })).getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(storedCharacters()[0].pokemon[0].shiny).toBe(true));

    // One level up, without asking (questionnaire 68): the move to learn is told to its player, not to the game master.
    fireEvent.click(screen.getByRole("button", { name: "⬆️ Monter toute l'équipe d'un niveau" }));
    await waitFor(() => expect(screen.getByRole("article", { name: "Salamèche" }).querySelector(".team-card-line")).toHaveTextContent(/^Niv\. 3/));
    expect(screen.queryByText(/peut apprendre/)).not.toBeInTheDocument();
    // A game master may also bring it down by one, and up again.
    fireEvent.click(screen.getByRole("button", { name: "Faire redescendre toute l'équipe d'un niveau" }));
    await waitFor(() => expect(screen.getByRole("article", { name: "Salamèche" }).querySelector(".team-card-line")).toHaveTextContent(/^Niv\. 2/));
    fireEvent.click(screen.getByRole("button", { name: "⬆️ Monter toute l'équipe d'un niveau" }));
    await waitFor(() => expect(screen.getByRole("article", { name: "Salamèche" }).querySelector(".team-card-line")).toHaveTextContent(/^Niv\. 3/));

    // The dice: announced to the table, or in secret for its game master.
    const dice = screen.getByRole("region", { name: "Dés" });
    expect(dice).toHaveTextContent("Les jets sont annoncés à « Table de Chen ».");
    fireEvent.click(within(dice).getByRole("checkbox", { name: "En secret (meneurs seulement)" }));
    expect(within(dice).getByRole("button", { name: "Lancer le dé" })).toHaveTextContent("🎲");
    expect(within(dice).getByRole("button", { name: "d100 (capture)" }).querySelector("img")).toBeInTheDocument();
    fireEvent.click(within(dice).getByRole("button", { name: "d1000 (chromaticité)" }));
    // The number alone is shown; what was rolled, and for whom, is told under the pointer.
    const rolled = within(dice).getByRole("status", { name: "Résultat du dé" });
    await waitFor(() => expect(rolled).toHaveTextContent(/^\d+$/));
    expect(rolled).toHaveAttribute("title", expect.stringMatching(/^d1000 \(chromaticité\) : \d+ — en secret, pour les meneurs de « Table de Chen »$/));

    // A game master may make it evolve at any time.
    fireEvent.click(screen.getByRole("button", { name: "Faire évoluer en Reptincel" }));
    expect(await screen.findByRole("article", { name: "Reptincel" }, SLOW)).toBeInTheDocument();

    // The journal of the table keeps it all, the latest first.
    fireEvent.click(screen.getByRole("button", { name: "Retour aux tables" }));
    fireEvent.click(await screen.findByRole("button", { name: "Personnages de la table (Table de Chen)" }, SLOW));
    const journal = (await screen.findByRole("heading", { name: "Journal de la table" }, SLOW)).closest("section") as HTMLElement;
    await waitFor(() => expect(within(journal).getAllByRole("listitem")).toHaveLength(8));
    // A rise of level may be taken back from the journal by a game master.
    expect(within(journal).getAllByRole("listitem").map((item) => item.textContent?.replace(/^[^C]*Chen/, ""))).toEqual([
      "✨ Salamèche (Iris) évolue en Reptincel",
      expect.stringMatching(/^🎲 Iris : d1000 \(chromaticité\) → \d+ — en secret$/),
      "⬆️ L'équipe de Iris monte d'un niveau : Salamèche niv. 3Annuler",
      "⬇️ L'équipe de Iris redescend d'un niveau : Salamèche niv. 2",
      "⬆️ L'équipe de Iris monte d'un niveau : Salamèche niv. 3Annuler",
      "💖 L'équipe de Iris est soignée",
      "❤️ Salamèche (Iris) : PV 5 → 3",
      "❤️ Salamèche (Iris) : PV pleins → 5",
    ]);
    // Filtered by kind: the dice only.
    fireEvent.click(within(journal).getByRole("checkbox", { name: "🎲 Dés" }));
    expect(within(journal).getAllByRole("listitem")).toHaveLength(1);
    fireEvent.click(within(journal).getByRole("checkbox", { name: "🎲 Dés" }));
    // The returns to a restore point have their own filter: the table never went back to one here.
    fireEvent.click(within(journal).getByRole("checkbox", { name: "⏪ Retours" }));
    expect(within(journal).queryByRole("listitem")).not.toBeInTheDocument();
    expect(within(journal).getByText("Rien ne correspond à ces filtres.")).toBeInTheDocument();
    fireEvent.click(within(journal).getByRole("checkbox", { name: "⏪ Retours" }));
    expect(within(journal).getAllByRole("listitem")).toHaveLength(8);
    first.unmount();
    // Another tab: the game master stays connected.
    sessionStorage.clear();

    // Its player: no HP to give nor team to heal, no secret die; the journal without the secret die nor the HP in numbers.
    render(<App />);
    await connect("Iris");
    const tableCard = screen.getByRole("button", { name: "Copier le code d'invitation de Table de Chen" }).closest(".table-card") as HTMLElement;
    fireEvent.click(within(tableCard).getByRole("button", { name: /Iris/ }));
    const own = await screen.findByRole("article", { name: "Reptincel" }, SLOW);
    expect(within(own).queryByRole("form", { name: /PV de/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Soigner l'équipe" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "⬆️ Monter toute l'équipe d'un niveau" })).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Dés" })).queryByRole("checkbox")).not.toBeInTheDocument();
    // Reptincel evolves at level 36: nothing for its player before.
    expect(within(own).queryByRole("button", { name: /Faire évoluer/ })).not.toBeInTheDocument();
    const seen = await new LocalAdapter().listTableEvents(0, table.id);
    expect(seen.map((item) => item.type)).toEqual(["hp", "hp", "heal", "level_up", "level_up", "level_up", "evolution"]);
    expect(seen[0].payload).not.toHaveProperty("to");

    // Its player raises it: told of the move to learn, which opens the moves of the Pokémon, a row to tick each.
    fireEvent.click(screen.getByRole("button", { name: "⬆️ Monter toute l'équipe d'un niveau" }));
    expect(await screen.findByText("Reptincel peut apprendre Purédpois (niv. 4).", {}, SLOW)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Voir les capacités" }));
    const moves = within(screen.getByRole("article", { name: "Reptincel" })).getByRole("list", { name: "Capacités apprenables" });
    const poison = within(moves).getByRole("button", { name: /^Purédpois/ });
    expect(poison).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(poison);
    expect(poison).toHaveAttribute("aria-pressed", "true");
    // Moves of a higher level stay hidden.
    expect(within(moves).queryByRole("button", { name: /^Feu Follet/ })).not.toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("article", { name: "Reptincel" })).getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(storedCharacters()[0].pokemon[0].moves).toContain("Purédpois"));
  }, 40000);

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
