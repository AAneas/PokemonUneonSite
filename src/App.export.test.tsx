import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { LocalAdapter } from "./data/localAdapter";
import { resetOfficials } from "./data/pokemonData";
import { emptySheet } from "./domain/character";
import { ofName } from "./domain/words";
import { setAppliedSpeciesChanges } from "./speciesChanges";
import { endUserSession } from "./userData";

// For the game masters: the export of the tables they lead to the spreadsheet, in « Mon compte », and the restore points
// of a table, on « Mes tables ».

async function connect(name: string, password = "motdepasse-123") {
  fireEvent.change(await screen.findByLabelText("Pseudonyme"), { target: { value: name } });
  fireEvent.change(screen.getByLabelText("Mot de passe"), { target: { value: password } });
  await waitFor(() => expect(screen.getByRole("button", { name: "Se connecter" })).toBeInTheDocument());
  fireEvent.click(screen.getByRole("button", { name: "Se connecter" }));
  expect(await screen.findByRole("heading", { name: "Mes tables" })).toBeInTheDocument();
}

/** Chen leads a table where Ondine and Pierre play; Iris, the character of Pierre, plays there; Ondine leads another one. */
async function tableOfChen() {
  const adapter = new LocalAdapter();
  const chen = await adapter.signUp("Chen", "motdepasse-123");
  const table = await adapter.createTable(chen.id, "Table de Chen");
  await adapter.signOut();
  const ondine = await adapter.signUp("Ondine", "motdepasse-123");
  await adapter.joinTable(ondine.id, table.inviteCode);
  await adapter.createTable(ondine.id, "Table d'Ondine");
  await adapter.signOut();
  const pierre = await adapter.signUp("Pierre", "motdepasse-123");
  await adapter.joinTable(pierre.id, table.inviteCode);
  const draft = await adapter.createCharacter({ tableId: table.id });
  await adapter.saveCharacter(draft.id, { ...emptySheet(table.id), name: "Iris", starter: { pokemonId: "U1", nickname: "", sex: "f", shiny: false } });
  await adapter.completeCharacter(draft.id, { 1: ["Charge"], 2: ["Charge"], 5: ["Charge"] });
  await adapter.signOut();
  return { adapter, table };
}

const card = (name: string) =>
  within(screen.getByRole("button", { name: `Copier le code d'invitation ${ofName(name)}` }).closest(".table-card") as HTMLElement);

/** Opens « Mon compte » and gives its panel « Exporter mes données ». */
async function exportPanel() {
  fireEvent.click(screen.getByRole("button", { name: "Mon compte", exact: true } as never));
  return within((await screen.findByRole("heading", { name: "Exporter mes données" })).closest("section") as HTMLElement);
}

function readText(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

// A browser saves a file through an address made for it, which jsdom does not make: the files are kept here.
const savedFiles: Blob[] = [];
Object.assign(URL, {
  createObjectURL: (blob: Blob) => `blob:essai-${savedFiles.push(blob)}`,
  revokeObjectURL: () => undefined,
});

describe("The export of a table and its restore points, on « Mes tables »", () => {
  afterEach(async () => {
    await new LocalAdapter().signOut();
    localStorage.clear();
    endUserSession();
    setAppliedSpeciesChanges({});
    resetOfficials();
    savedFiles.length = 0;
    vi.restoreAllMocks();
  });

  it("lets a game master export the table they lead from « Mon compte », as a .xlsx file", async () => {
    await tableOfChen();
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function click(this: HTMLAnchorElement) { names.push(this.download); });
    render(<App />);
    await connect("Chen");
    // Nothing on the card of the table any more: the export is in « Mon compte ».
    expect(card("Table de Chen").queryByRole("button", { name: /^Exporter / })).not.toBeInTheDocument();

    const panel = await exportPanel();
    // One table led: no list to tick, the file comes at once.
    fireEvent.click(panel.getByRole("button", { name: "Exporter mes tables" }));
    expect(await panel.findByText(/^Fichier « pokemon-uneon-table-Table-de-Chen-\d{4}-\d{2}-\d{2}\.xlsx » envoyé dans vos téléchargements\.$/, undefined, { timeout: 15000 })).toBeInTheDocument();
    expect(panel.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(names).toHaveLength(1);
    expect(names[0]).toMatch(/^pokemon-uneon-table-Table-de-Chen-\d{4}-\d{2}-\d{2}\.xlsx$/);
    expect(savedFiles).toHaveLength(1);
    expect(savedFiles[0].type).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    // Its tabs, as the workbook of the protagonists names them; the pseudonym of the player is not in it.
    const text = await readText(savedFiles[0]);
    for (const tab of ["💻PC", "🐸Iris", "Lisez-moi"]) expect(text).toContain(`<sheet name="${tab}"`);
    expect(text).toContain("Bulbizarre");
    expect(text).not.toContain("Pierre");
  }, 30000);

  it("lets a game master who leads several tables tick those to export, one file each", async () => {
    const { adapter } = await tableOfChen();
    const chen = await adapter.signIn("Chen", "motdepasse-123");
    await adapter.createTable(chen.id, "Seconde table");
    await adapter.signOut();
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function click(this: HTMLAnchorElement) { names.push(this.download); });
    render(<App />);
    await connect("Chen");

    const panel = await exportPanel();
    fireEvent.click(panel.getByRole("button", { name: "Exporter mes tables" }));
    // Both are ticked at first; none ticked, nothing to export.
    const choice = within(panel.getByRole("group", { name: "Tables à exporter" }));
    expect(choice.getByRole("checkbox", { name: "Table de Chen" })).toBeChecked();
    expect(choice.getByRole("checkbox", { name: "Seconde table" })).toBeChecked();
    fireEvent.click(choice.getByRole("checkbox", { name: "Table de Chen" }));
    fireEvent.click(choice.getByRole("checkbox", { name: "Seconde table" }));
    expect(choice.getByRole("button", { name: "Exporter" })).toBeDisabled();
    fireEvent.click(choice.getByRole("checkbox", { name: "Seconde table" }));
    fireEvent.click(choice.getByRole("button", { name: "Exporter" }));
    expect(await panel.findByText(/^Fichier « pokemon-uneon-table-Seconde-table-.+\.xlsx » envoyé/, undefined, { timeout: 15000 })).toBeInTheDocument();
    expect(names).toEqual([expect.stringMatching(/^pokemon-uneon-table-Seconde-table-/)]);
    // The list closes once the files are sent; asked again, both tables give a file.
    fireEvent.click(panel.getByRole("button", { name: "Exporter mes tables" }));
    fireEvent.click(within(panel.getByRole("group", { name: "Tables à exporter" })).getByRole("button", { name: "Exporter" }));
    expect(await panel.findByText(/^Fichiers envoyés dans vos téléchargements : « pokemon-uneon-table-Table-de-Chen-.+ », « pokemon-uneon-table-Seconde-table-.+ »\.$/, undefined, { timeout: 15000 })).toBeInTheDocument();
    expect(names).toHaveLength(3);
    // « Annuler » closes the list without a file.
    fireEvent.click(panel.getByRole("button", { name: "Exporter mes tables" }));
    fireEvent.click(panel.getByRole("button", { name: "Annuler" }));
    expect(panel.queryByRole("group", { name: "Tables à exporter" })).not.toBeInTheDocument();
    expect(names).toHaveLength(3);
  }, 30000);

  it("never offers the export to a player, and a game master only exports the tables they lead", async () => {
    await tableOfChen();
    const first = render(<App />);
    await connect("Pierre");
    expect((await exportPanel()).queryByRole("button", { name: "Exporter mes tables" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Exporter .* vers le tableur$/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Fermer" }));
    expect(card("Table de Chen").queryByRole("button", { name: "Points de restauration (Table de Chen)" })).not.toBeInTheDocument();
    await new LocalAdapter().signOut();
    first.unmount();

    // Ondine leads her own table, and plays at that of Chen: only hers is exported.
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function click(this: HTMLAnchorElement) { names.push(this.download); });
    render(<App />);
    await connect("Ondine");
    expect(card("Table d'Ondine").getByRole("button", { name: "Points de restauration (Table d'Ondine)" })).toBeInTheDocument();
    expect(card("Table de Chen").queryByRole("button", { name: /^Points de restauration/ })).not.toBeInTheDocument();
    const panel = await exportPanel();
    fireEvent.click(panel.getByRole("button", { name: "Exporter mes tables" }));
    expect(await panel.findByText(/^Fichier « pokemon-uneon-table-Table-d-Ondine-.+\.xlsx » envoyé/, undefined, { timeout: 15000 })).toBeInTheDocument();
    expect(names).toEqual([expect.stringMatching(/^pokemon-uneon-table-Table-d-Ondine-/)]);
  }, 30000);

  it("says why an export failed", async () => {
    await tableOfChen();
    vi.spyOn(LocalAdapter.prototype, "exportTable").mockRejectedValue(new Error("Seul un meneur de la table peut l'exporter vers le tableur."));
    render(<App />);
    await connect("Chen");
    const panel = await exportPanel();
    fireEvent.click(panel.getByRole("button", { name: "Exporter mes tables" }));
    expect(await panel.findByRole("alert")).toHaveTextContent("Export impossible pour « Table de Chen » : Seul un meneur de la table peut l'exporter vers le tableur.");
    expect(savedFiles).toHaveLength(0);
  }, 30000);

  it("opens the restore points of a table for its game master, who goes back to one", async () => {
    const { adapter, table } = await tableOfChen();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<App />);
    await connect("Chen");
    expect(await adapter.listTableCharacters(table.id)).toHaveLength(1);

    fireEvent.click(card("Table de Chen").getByRole("button", { name: "Points de restauration (Table de Chen)" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Points de restauration — Table de Chen" }));
    const point = await dialog.findByText(/avant l'arrivée d'Iris dans la table$/);
    fireEvent.click(within(point.closest("li") as HTMLElement).getByRole("button", { name: "Revenir" }));
    expect(await dialog.findByText(/^La table est revenue au point du /)).toBeInTheDocument();
    // Before Iris came: she no longer plays there, and the return itself may be undone.
    expect(await adapter.listTableCharacters(table.id)).toEqual([]);
    expect(await dialog.findByText(/avant le retour au point du /)).toBeInTheDocument();
    expect((await adapter.listTableEvents(0, table.id)).at(-1)).toMatchObject({ type: "restore" });

    fireEvent.click(dialog.getByRole("button", { name: "Fermer" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Points de restauration — Table de Chen" })).not.toBeInTheDocument());
  }, 30000);
});
