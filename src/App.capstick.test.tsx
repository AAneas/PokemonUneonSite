import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { LocalAdapter } from "./data/localAdapter";
import { emptySheet, withStarter } from "./domain/character";
import { ofName } from "./domain/words";
import { endUserSession } from "./userData";

/** Signs in with an account that exists, and waits for the tables. */
async function connect(name: string, password = "motdepasse-123") {
  fireEvent.change(await screen.findByLabelText("Pseudonyme"), { target: { value: name } });
  fireEvent.change(screen.getByLabelText("Mot de passe"), { target: { value: password } });
  await waitFor(() => expect(screen.getByRole("button", { name: "Se connecter" })).toBeInTheDocument());
  fireEvent.click(screen.getByRole("button", { name: "Se connecter" }));
  expect(await screen.findByRole("heading", { name: "Mes tables" })).toBeInTheDocument();
}

/** Chen masters a table that Ondine joined. */
async function tableOfChen() {
  const adapter = new LocalAdapter();
  const chen = await adapter.signUp("Chen", "motdepasse-123");
  const table = await adapter.createTable(chen.id, "Table de Chen");
  await adapter.signOut();
  const ondine = await adapter.signUp("Ondine", "motdepasse-123");
  await adapter.joinTable(ondine.id, table.inviteCode);
  await adapter.signOut();
  return { adapter, chen, ondine, table };
}

describe("Capstick and game masters of a table", () => {
  afterEach(async () => {
    await new LocalAdapter().signOut();
    localStorage.clear();
    endUserSession();
    vi.restoreAllMocks();
  });

  it("shows the Capstick to a player once a game master gave it to one of their characters", async () => {
    const { adapter, table } = await tableOfChen();
    await adapter.signIn("Ondine", "motdepasse-123");
    const draft = await adapter.createCharacter({ tableId: table.id });
    await adapter.saveCharacter(draft.id, withStarter({ ...emptySheet(table.id), name: "Iris" }, { pokemonId: "0001" }));
    const iris = await adapter.completeCharacter(draft.id, { 1: [], 2: [], 5: [] });
    await adapter.signOut();
    const first = render(<App />);
    await connect("Ondine");
    expect(screen.queryByRole("link", { name: "Capstick" })).not.toBeInTheDocument();
    await new LocalAdapter().signOut();
    first.unmount();

    // The Capstick belongs to the character (questionnaire 68): a game master of its table ticks it on its sheet.
    await adapter.signIn("Chen", "motdepasse-123");
    await adapter.updateCharacter(table.id, iris.id, { capstick: true });
    await adapter.signOut();

    render(<App />);
    await connect("Ondine");
    expect(await screen.findByRole("link", { name: "Capstick" })).toHaveAttribute("href", expect.stringMatching(/capture-styler-autonome\.html$/));
  }, 20000);

  it("shows the Capstick to game masters, without a button of the table, and lets them make a player a game master too", async () => {
    const { adapter, chen, table } = await tableOfChen();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<App />);
    await connect("Chen");
    expect(screen.getByRole("link", { name: "Capstick" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Capstick obtenu/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Ondine" }));
    await waitFor(async () => {
      const { memberships } = await adapter.listTables(chen.id);
      expect(memberships.find((member) => member.displayName === "Ondine")?.role).toBe("mj");
    });
    const card = screen.getByRole("button", { name: `Copier le code d'invitation ${ofName(table.name)}` }).closest(".table-card") as HTMLElement;
    // Ondine is now among the game masters, who can make her a player again with a click.
    await waitFor(() => expect(within(card).getByRole("button", { name: "Ondine" })).toHaveAttribute("title", "Faire repasser joueur"));
  }, 20000);

  it("refuses the box and the promotion to someone who is not a game master of the table", async () => {
    const { adapter, ondine, table } = await tableOfChen();
    await adapter.signIn("Ondine", "motdepasse-123");
    await expect(adapter.setCapstickObtained(table.id, true)).rejects.toThrow(/Seul un meneur/);
    await expect(adapter.promoteToMaster(table.id, ondine.id)).rejects.toThrow(/Seul un meneur/);
  });
});
