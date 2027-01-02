import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { LocalAdapter, writeLocalUserSettings } from "./data/localAdapter";
import { endUserSession } from "./userData";
import { ofName } from "./domain/words";

async function connect(name: string, password = "motdepasse-123") {
  fireEvent.change(await screen.findByLabelText("Pseudonyme"), { target: { value: name } });
  fireEvent.change(screen.getByLabelText("Mot de passe"), { target: { value: password } });
  await waitFor(() => expect(screen.getByRole("button", { name: "Se connecter" })).toBeInTheDocument());
  fireEvent.click(screen.getByRole("button", { name: "Se connecter" }));
  expect(await screen.findByRole("heading", { name: "Mes tables" })).toBeInTheDocument();
}

/** Chen created a table; Ondine and Pierre joined it, and Ondine was made a game master. */
async function tableOfChen() {
  const adapter = new LocalAdapter();
  const chen = await adapter.signUp("Chen", "motdepasse-123");
  const table = await adapter.createTable(chen.id, "Table de Chen");
  await adapter.signOut();
  const ondine = await adapter.signUp("Ondine", "motdepasse-123");
  await adapter.joinTable(ondine.id, table.inviteCode);
  await adapter.signOut();
  const pierre = await adapter.signUp("Pierre", "motdepasse-123");
  await adapter.joinTable(pierre.id, table.inviteCode);
  await adapter.signOut();
  await adapter.signIn("Chen", "motdepasse-123");
  await adapter.promoteToMaster(table.id, ondine.id);
  await adapter.signOut();
  return { adapter, chen, ondine, pierre, table };
}

const card = (name: string) =>
  screen.getByRole("button", { name: `Copier le code d'invitation ${ofName(name)}` }).closest(".table-card") as HTMLElement;

describe("Managing a table", () => {
  afterEach(async () => {
    await new LocalAdapter().signOut();
    localStorage.clear();
    endUserSession();
    vi.restoreAllMocks();
  });

  it("makes a game master a player again, never the creator, and removes a player after asking", async () => {
    const { adapter, chen } = await tableOfChen();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<App />);
    await connect("Ondine");
    const table = within(card("Table de Chen"));
    // The creator is not a button: only the other game masters can be made players again.
    expect(table.queryByRole("button", { name: "Chen" })).not.toBeInTheDocument();
    expect(table.getByRole("button", { name: "Ondine" })).toHaveAttribute("title", "Faire repasser joueur");

    fireEvent.click(table.getByRole("button", { name: "Retirer Pierre" }));
    expect(confirm).toHaveBeenCalled();
    await waitFor(async () => {
      const { memberships } = await adapter.listTables(chen.id);
      expect(memberships.map((member) => member.displayName)).not.toContain("Pierre");
    });
  }, 20000);

  it("lets a player leave the table, and only the creator delete it, after asking", async () => {
    const { adapter, chen } = await tableOfChen();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const first = render(<App />);
    await connect("Pierre");
    expect(within(card("Table de Chen")).queryByRole("button", { name: "Supprimer Table de Chen" })).not.toBeInTheDocument();
    fireEvent.click(within(card("Table de Chen")).getByRole("button", { name: "Quitter Table de Chen" }));
    expect(await screen.findByText("Aucune table pour le moment.")).toBeInTheDocument();
    await new LocalAdapter().signOut();
    first.unmount();

    render(<App />);
    await connect("Chen");
    expect(within(card("Table de Chen")).queryByRole("button", { name: "Quitter Table de Chen" })).not.toBeInTheDocument();
    fireEvent.click(within(card("Table de Chen")).getByRole("button", { name: "Supprimer Table de Chen" }));
    expect(await screen.findByText("Aucune table pour le moment.")).toBeInTheDocument();
    expect((await adapter.listTables(chen.id)).tables).toEqual([]);
  }, 20000);

  it("renames the table and gives it a new invitation code", async () => {
    const { adapter, chen, table } = await tableOfChen();
    vi.spyOn(window, "prompt").mockReturnValue("Table d'Ondine");
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<App />);
    await connect("Chen");
    fireEvent.click(within(card("Table de Chen")).getByRole("button", { name: "Renommer Table de Chen" }));
    expect(await screen.findByRole("button", { name: "Copier le code d'invitation de Table d'Ondine" })).toBeInTheDocument();

    fireEvent.click(within(card("Table d'Ondine")).getByRole("button", { name: "Nouveau code d'invitation (Table d'Ondine)" }));
    await waitFor(async () => expect((await adapter.listTables(chen.id)).tables[0].inviteCode).not.toBe(table.inviteCode));
    await adapter.signIn("Pierre", "motdepasse-123");
    const lost = await adapter.signUp("Brock", "motdepasse-123");
    await expect(adapter.joinTable(lost.id, table.inviteCode)).rejects.toThrow("Code d'invitation introuvable.");
  }, 20000);

  it("shows the phobias of the table to its game masters only, without who ticked them", async () => {
    const { ondine, pierre } = await tableOfChen();
    writeLocalUserSettings(pierre.id, { phobias: ["araignees"], customPhobias: ["les ballons", "Bruit"] });
    writeLocalUserSettings(ondine.id, { phobias: ["araignees", "clowns"] });
    const first = render(<App />);
    await connect("Chen");
    const table = within(card("Table de Chen"));
    fireEvent.click(table.getByRole("button", { name: "Phobies de la table (Table de Chen)" }));
    const list = within(table.getByRole("list", { name: "Phobies de Table de Chen" }));
    expect(list.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "Araignées et scorpions", "Bruit", "Clowns et mimes", "Les ballons",
    ]);
    // A click in the list leaves it open; a click elsewhere, or the Escape key, closes it.
    const shown = () => table.queryByRole("list", { name: "Phobies de Table de Chen" });
    fireEvent.mouseDown(list.getByText("Bruit"));
    expect(shown()).toBeInTheDocument();
    fireEvent.mouseDown(document.body);
    expect(shown()).not.toBeInTheDocument();
    fireEvent.click(table.getByRole("button", { name: "Phobies de la table (Table de Chen)" }));
    expect(shown()).toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(shown()).not.toBeInTheDocument();
    expect(screen.queryByText(/ballons.*(Pierre|Ondine)/)).not.toBeInTheDocument();
    await new LocalAdapter().signOut();
    first.unmount();

    render(<App />);
    await connect("Pierre");
    expect(screen.queryByRole("button", { name: /^Phobies de la table/ })).not.toBeInTheDocument();
  }, 20000);

  it("hides the phobia button of a table where no one ticked any", async () => {
    await tableOfChen();
    render(<App />);
    await connect("Chen");
    expect(screen.queryByRole("button", { name: /^Phobies de la table/ })).not.toBeInTheDocument();
  }, 20000);
});
