import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { LocalAdapter, writeLocalUserSettings } from "./data/localAdapter";
import { workbookPokedex } from "./data/pokemonData";
import { clearLogs, getLogs, installGlobalLogging, logUserName, setLogUser } from "./logger";
import { currentUserSettings, endUserSession } from "./userData";
import { ofName } from "./domain/words";

// The account of a user beyond signing in: a forgotten password, another pseudonym, the end of a session. The
// site saves in the browser here; `npm run test:db` checks the same paths on the database.

installGlobalLogging();
const PASSWORD = "motdepasse-123";

async function typeName(name: string) {
  fireEvent.change(await screen.findByLabelText("Pseudonyme"), { target: { value: name } });
}

async function connect(name: string, password = PASSWORD) {
  await typeName(name);
  fireEvent.change(screen.getByLabelText("Mot de passe"), { target: { value: password } });
  fireEvent.click(await screen.findByRole("button", { name: "Se connecter" }));
}

const tables = () => screen.findByRole("heading", { name: "Mes tables" });

async function signOut() {
  fireEvent.click(screen.getByRole("button", { name: "Déconnexion" }));
  await screen.findByLabelText("Pseudonyme");
}

/** Another tab of the browser changed what it keeps: this one is told, as a browser does. */
function otherTabChanged(key: string) {
  window.dispatchEvent(new StorageEvent("storage", { key }));
}

/** Chen created a table; Ondine and Pierre joined it, and Ondine was made a game master. Nobody is signed in. */
async function tableOfChen() {
  const adapter = new LocalAdapter();
  const chen = await adapter.signUp("Chen", PASSWORD);
  const table = await adapter.createTable(chen.id, "Table de Chen");
  await adapter.signOut();
  const ondine = await adapter.signUp("Ondine", PASSWORD);
  await adapter.joinTable(ondine.id, table.inviteCode);
  await adapter.signOut();
  const pierre = await adapter.signUp("Pierre", PASSWORD);
  await adapter.joinTable(pierre.id, table.inviteCode);
  await adapter.signOut();
  await adapter.signIn("Chen", PASSWORD);
  await adapter.promoteToMaster(table.id, ondine.id);
  await adapter.signOut();
  return { adapter, chen, ondine, pierre, table };
}

const card = (name: string) =>
  screen.getByRole("button", { name: `Copier le code d'invitation ${ofName(name)}` }).closest(".table-card") as HTMLElement;

/** What a file handed to the browser holds. */
function read(blob: Blob, how: "readAsText" | "readAsArrayBuffer"): Promise<string | ArrayBuffer | null> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader[how](blob);
  });
}

// A browser saves a file through an address made for it, which jsdom does not make: the files are kept here.
const savedFiles: Blob[] = [];
Object.assign(URL, {
  createObjectURL: (blob: Blob) => `blob:essai-${savedFiles.push(blob)}`,
  revokeObjectURL: () => undefined,
});

describe("The account of a user", () => {
  afterEach(async () => {
    await new LocalAdapter().signOut();
    localStorage.clear();
    endUserSession();
    setLogUser(null);
    clearLogs();
    savedFiles.length = 0;
    vi.restoreAllMocks();
  });

  it("gives a forgotten password back: asked on the sign-in page, a temporary one from a game master, then a new one", async () => {
    const { adapter } = await tableOfChen();
    render(<App />);
    // « Mot de passe oublié » only shows for a pseudonym that is already an account's.
    expect(await screen.findByLabelText("Pseudonyme")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mot de passe oublié" })).not.toBeInTheDocument();
    await typeName("Personne");
    expect(await screen.findByRole("button", { name: "Créer un compte" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mot de passe oublié" })).not.toBeInTheDocument();
    await typeName("pierre");
    fireEvent.click(await screen.findByRole("button", { name: "Mot de passe oublié" }));
    expect(await screen.findByText(/^Demande enregistrée\. Un meneur d'une de vos tables/)).toBeInTheDocument();

    // Chen, a game master of his table, finds the request and writes a temporary password, in clear.
    await connect("Chen");
    const panel = (await screen.findByRole("heading", { name: "Mots de passe oubliés" })).closest("section") as HTMLElement;
    const field = within(panel).getByLabelText(/^Pierre \(demande du /);
    expect(field).not.toHaveAttribute("type", "password");
    fireEvent.change(field, { target: { value: "provisoire-42" } });
    fireEvent.click(within(panel).getByRole("button", { name: "Enregistrer le mot de passe temporaire de Pierre" }));
    expect(await screen.findByText(/^Mot de passe temporaire enregistré pour Pierre\. Donnez-le-lui/)).toBeInTheDocument();
    // Answered: nothing left to write.
    await waitFor(() => expect(screen.queryByLabelText(/^Pierre \(demande du /)).not.toBeInTheDocument());
    await signOut();

    // Pierre signs in with it: he only gets to choose his own, and is not asked the temporary one again.
    await connect("Pierre", "provisoire-42");
    expect(await screen.findByRole("heading", { name: "Nouveau mot de passe" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Mot de passe temporaire")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Mes tables" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Nouveau mot de passe", { selector: "input" }), { target: { value: "nouveau-secret" } });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    expect(await tables()).toBeInTheDocument();
    expect(screen.queryByRole("status", { name: "Mot de passe oublié signalé" })).not.toBeInTheDocument();
    await signOut();

    // Only the new password opens the account, and no password went into the journal.
    await expect(adapter.signIn("Pierre", "provisoire-42")).rejects.toThrow("Pseudonyme ou mot de passe incorrect.");
    await expect(adapter.signIn("Pierre", PASSWORD)).rejects.toThrow("Pseudonyme ou mot de passe incorrect.");
    await expect(adapter.signIn("Pierre", "nouveau-secret")).resolves.toMatchObject({ mustChangePassword: false, passwordResetRequestedAt: null });
    const journal = JSON.stringify(getLogs());
    expect(journal).toContain("Saisie : « Pierre (demande du ");
    expect(journal).toContain("Saisie : « Nouveau mot de passe » = « ••• »");
    expect(journal).toContain("Mot de passe temporaire pour un membre : réussi");
    expect(journal).not.toMatch(/provisoire-42|nouveau-secret|motdepasse-123/);
  }, 20000);

  it("asks the temporary password again when the page was loaded again, and lets the user sign out instead", async () => {
    const { adapter, pierre } = await tableOfChen();
    await adapter.requestPasswordReset("Pierre");
    await adapter.signIn("Chen", PASSWORD);
    await adapter.setTemporaryPassword(pierre.id, "provisoire-42");
    await adapter.signOut();
    await adapter.signIn("Pierre", "provisoire-42");

    const first = render(<App />);
    expect(await screen.findByRole("heading", { name: "Nouveau mot de passe" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Se déconnecter" }));
    expect(await screen.findByLabelText("Pseudonyme")).toBeInTheDocument();
    first.unmount();

    // Signed out without choosing: the temporary password still opens the same screen, and nothing else.
    await adapter.signIn("Pierre", "provisoire-42");
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Nouveau mot de passe" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Mot de passe temporaire"), { target: { value: "faux" } });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Mot de passe actuel incorrect.");
    // The new password is left empty: no rule, the pseudonym is then enough.
    fireEvent.change(screen.getByLabelText("Mot de passe temporaire"), { target: { value: "provisoire-42" } });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    expect(await tables()).toBeInTheDocument();
    await signOut();
    await expect(adapter.signIn("pierre", "")).resolves.toMatchObject({ mustChangePassword: false });
  }, 20000);

  it("tells the user who is signed in that a forgotten password was signalled for their account, and cancels it", async () => {
    const { adapter } = await tableOfChen();
    render(<App />);
    await connect("Pierre");
    await tables();
    expect(screen.queryByRole("status", { name: "Mot de passe oublié signalé" })).not.toBeInTheDocument();

    // Anyone may click « Mot de passe oublié » with his pseudonym: here, from another tab.
    await adapter.requestPasswordReset("PIERRE");
    otherTabChanged("capture-styler.users");
    const warning = within(await screen.findByRole("status", { name: "Mot de passe oublié signalé" }));
    expect(warning.getByText(/^Un mot de passe oublié a été signalé pour votre compte le /)).toBeInTheDocument();
    // His table has game masters: one of them is who may write him a temporary password.
    expect(warning.getByText(/un meneur d'une de vos tables peut vous écrire un mot de passe temporaire\.$/)).toBeInTheDocument();
    fireEvent.click(warning.getByRole("button", { name: "Annuler la demande" }));
    await waitFor(() => expect(screen.queryByRole("status", { name: "Mot de passe oublié signalé" })).not.toBeInTheDocument());
    await signOut();

    // Nothing left for the game master to answer.
    await connect("Chen");
    await tables();
    expect(screen.queryByRole("heading", { name: "Mots de passe oubliés" })).not.toBeInTheDocument();
    expect(await adapter.listPasswordResetRequests()).toEqual([]);
  }, 20000);

  it("lets any game master give a password back to an account that has no game master in its tables, and marks it", async () => {
    const { adapter } = await tableOfChen();
    // Sacha has no table, hence no game master of his own: he is told who may write him a temporary password.
    await adapter.signUp("Sacha", PASSWORD);
    await adapter.signOut();
    render(<App />);
    await connect("Sacha");
    await tables();
    await adapter.requestPasswordReset("Sacha");
    otherTabChanged("capture-styler.users");
    const warning = within(await screen.findByRole("status", { name: "Mot de passe oublié signalé" }));
    expect(warning.getByText(/n'importe quel meneur du site peut vous écrire un mot de passe temporaire, car vous n'êtes dans aucune table menée par quelqu'un d'autre\.$/)).toBeInTheDocument();
    await signOut();

    // Chen, a game master of the site: the request of his player as before, and the one of Sacha, marked.
    await adapter.requestPasswordReset("Pierre");
    await connect("Chen");
    const panel = within((await screen.findByRole("heading", { name: "Mots de passe oubliés" })).closest("section") as HTMLElement);
    expect(panel.getByLabelText(/^Pierre \(demande du /)).toBeInTheDocument();
    expect(panel.queryByLabelText(/^Pierre .*sans meneur/)).not.toBeInTheDocument();
    const field = panel.getByLabelText(/^Sacha \(demande du .*, sans meneur\)$/);
    expect(panel.getByText(/^« Sans meneur » : ce compte n'est dans aucune table menée par quelqu'un d'autre, donc n'importe quel meneur du site peut le dépanner\./)).toBeInTheDocument();
    fireEvent.change(field, { target: { value: "provisoire-7" } });
    fireEvent.click(panel.getByRole("button", { name: "Enregistrer le mot de passe temporaire de Sacha" }));
    expect(await screen.findByText(/^Mot de passe temporaire enregistré pour Sacha\. Donnez-le-lui/)).toBeInTheDocument();
    // Only the request of Pierre is left: what « sans meneur » means goes with the request it was about.
    await waitFor(() => expect(panel.queryByText(/^« Sans meneur »/)).not.toBeInTheDocument());
    expect(panel.getByLabelText(/^Pierre \(demande du /)).toBeInTheDocument();
    await signOut();

    await connect("Sacha", "provisoire-7");
    expect(await screen.findByRole("heading", { name: "Nouveau mot de passe" })).toBeInTheDocument();
    expect(JSON.stringify(getLogs())).not.toMatch(/provisoire-7|motdepasse-123/);
  }, 20000);

  it("creates an account without a password: the pseudonym is then enough to sign in", async () => {
    render(<App />);
    await typeName("Sacha");
    fireEvent.click(await screen.findByRole("button", { name: "Créer un compte" }));
    expect(screen.queryByText(/facultatif/)).not.toBeInTheDocument();
    expect(await tables()).toBeInTheDocument();
    await signOut();
    // Signed out by the user: the page does not say that the session ended.
    expect(screen.queryByText("Votre session a pris fin : reconnectez-vous.")).not.toBeInTheDocument();

    await typeName("  sacha ");
    fireEvent.click(await screen.findByRole("button", { name: "Se connecter" }));
    expect(await tables()).toBeInTheDocument();
    expect(screen.getByText("Sacha", { selector: "strong" })).toBeInTheDocument();
  }, 20000);

  it("lets the user take another pseudonym when it is free, and frees the old one", async () => {
    const { adapter } = await tableOfChen();
    render(<App />);
    await connect("Pierre");
    await tables();
    fireEvent.click(screen.getByRole("button", { name: "Mon compte" }));
    const field = screen.getByLabelText("Nouveau pseudonyme");
    expect(field).toHaveValue("Pierre");

    fireEvent.change(field, { target: { value: "chen" } });
    fireEvent.click(screen.getByRole("button", { name: "Modifier" }));
    expect(await screen.findByText("Ce pseudonyme est déjà pris.")).toBeInTheDocument();
    fireEvent.change(field, { target: { value: "  Pierrot " } });
    fireEvent.click(screen.getByRole("button", { name: "Modifier" }));
    expect(await screen.findByText(/^Pseudonyme modifié : c'est « Pierrot » qu'il faut maintenant écrire/)).toBeInTheDocument();

    // The page shows it at once, in the table too, and does not announce to the user what they just did.
    expect(screen.getByText("Pierrot", { selector: "strong" })).toBeInTheDocument();
    await waitFor(() => expect(within(card("Table de Chen")).getByText("Pierrot")).toBeInTheDocument());
    expect(screen.queryByRole("status", { name: "Pseudonyme changé" })).not.toBeInTheDocument();
    expect(await adapter.findPseudonymes("Pierre")).toEqual({ exact: null, suggestions: [] });
    await signOut();
    await connect("pierrot");
    expect(await tables()).toBeInTheDocument();
    expect(screen.queryByRole("status", { name: "Pseudonyme changé" })).not.toBeInTheDocument();
  }, 20000);

  it("gathers the password and the account in one window over the page, closed by a click outside it or Escape", async () => {
    await tableOfChen();
    render(<App />);
    await connect("Pierre");
    await tables();
    expect(screen.queryByRole("button", { name: "Modifier le mot de passe" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Mon compte" }));
    const dialog = within(screen.getByRole("dialog", { name: "Mon compte" }));
    for (const heading of ["Modifier mon mot de passe", "Exporter mes données"]) expect(dialog.getByRole("heading", { name: heading })).toBeInTheDocument();
    expect(dialog.getByLabelText("Nouveau pseudonyme")).toBeInTheDocument();
    // A click in the window keeps it; outside it, the window closes.
    fireEvent.mouseDown(dialog.getByLabelText("Nouveau mot de passe"));
    expect(screen.getByRole("dialog", { name: "Mon compte" })).toBeInTheDocument();
    fireEvent.mouseDown(document.querySelector(".account-overlay")!);
    expect(screen.queryByRole("dialog", { name: "Mon compte" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Mon compte" }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Mon compte" })).not.toBeInTheDocument();
  }, 20000);

  it("lets a game master rename a player of the table, never another game master", async () => {
    const { adapter } = await tableOfChen();
    const prompt = vi.spyOn(window, "prompt").mockReturnValue(" Pierrot ");
    render(<App />);
    await connect("Chen");
    await tables();
    // Game masters are not renamed by one another: Ondine has no such button.
    expect(within(card("Table de Chen")).queryByRole("button", { name: "Renommer le joueur Ondine" })).not.toBeInTheDocument();
    fireEvent.click(within(card("Table de Chen")).getByRole("button", { name: "Renommer le joueur Pierre" }));
    expect(prompt).toHaveBeenCalledWith(expect.stringContaining("Nouveau pseudonyme de Pierre"), "Pierre");
    expect(await screen.findByRole("button", { name: "Renommer le joueur Pierrot" })).toBeInTheDocument();

    prompt.mockReturnValue("ondine");
    fireEvent.click(screen.getByRole("button", { name: "Renommer le joueur Pierrot" }));
    expect(await screen.findByText("Ce pseudonyme est déjà pris.")).toBeInTheDocument();
    // Nothing is asked when the game master gives up, or leaves the pseudonym as it is.
    const renamed = vi.spyOn(LocalAdapter.prototype, "renameMember");
    prompt.mockReturnValue(null);
    fireEvent.click(screen.getByRole("button", { name: "Renommer le joueur Pierrot" }));
    prompt.mockReturnValue("Pierrot");
    fireEvent.click(screen.getByRole("button", { name: "Renommer le joueur Pierrot" }));
    expect(renamed).not.toHaveBeenCalled();
    await signOut();

    // The player signs in with the new pseudonym, the only one that names the account now.
    expect(await adapter.findPseudonymes("Pierre")).toEqual({ exact: null, suggestions: [] });
    await connect("pierrot");
    expect(await tables()).toBeInTheDocument();
    expect(screen.getByText("Pierrot", { selector: "strong" })).toBeInTheDocument();
    // A player sees no button to rename anyone.
    expect(screen.queryByRole("button", { name: /^Renommer le joueur/ })).not.toBeInTheDocument();
  }, 20000);

  it("exports what the site keeps about the account in one click, as a JSON file or as a spreadsheet", async () => {
    const { pierre, table } = await tableOfChen();
    const [wanted] = workbookPokedex;
    writeLocalUserSettings(pierre.id, { spoilers: "thumbnails", statsView: "radar", wanted: [wanted.id], phobias: ["araignees"], customPhobias: ["Clowns tristes"] });
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function click(this: HTMLAnchorElement) { names.push(this.download); });
    render(<App />);
    await connect("Pierre");
    await tables();
    await waitFor(() => expect(currentUserSettings().wanted).toEqual([wanted.id]));
    fireEvent.click(screen.getByRole("button", { name: "Mon compte" }));

    fireEvent.click(screen.getByRole("button", { name: "Exporter en JSON" }));
    expect(await screen.findByText(/^Fichier « pokemon-uneon-Pierre-\d{4}-\d\d-\d\d\.json » envoyé dans vos téléchargements\.$/)).toBeInTheDocument();
    expect(names).toEqual([expect.stringMatching(/^pokemon-uneon-Pierre-\d{4}-\d\d-\d\d\.json$/)]);
    expect(savedFiles[0].type).toBe("application/json");
    const text = await read(savedFiles[0], "readAsText") as string;
    expect(JSON.parse(text)).toMatchObject({
      site: "Pokémon Uneon",
      compte: { pseudonyme: "Pierre", identifiant: pierre.id },
      tables: [{ nom: "Table de Chen", role: "joueur", createur: false, sansMeneur: false }],
      reglages: { spoilers: "vignettes", statistiques: "radar", phobies: ["Araignées et scorpions"], autresPeurs: ["Clowns tristes"] },
      pokemonVoulus: [{ identifiant: wanted.id, nom: wanted.nameFr }],
      personnages: [],
    });
    // Only what is his: neither the other members of the table, nor its invitation code.
    expect(text).not.toContain("Ondine");
    expect(text).not.toContain(table.inviteCode);

    fireEvent.click(screen.getByRole("button", { name: "Exporter en .xlsx (Excel)" }));
    expect(await screen.findByText(/^Fichier « pokemon-uneon-Pierre-\d{4}-\d\d-\d\d\.xlsx » envoyé/)).toBeInTheDocument();
    expect(savedFiles[1].type).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    // A ZIP archive, whose texts are stored as they are: the sheets and what they hold can be read in it.
    const archive = new TextDecoder().decode(await read(savedFiles[1], "readAsArrayBuffer") as ArrayBuffer);
    expect(archive.startsWith("PK")).toBe(true);
    for (const sheet of ["Compte", "Tables", "Réglages", "Pokémon voulus", "Illustrations dévoilées"]) expect(archive).toContain(`<sheet name="${sheet}"`);
    expect(archive).toContain(`>${wanted.nameFr}</t>`);
    expect(archive).toContain(">Table de Chen</t>");
    expect(archive).not.toContain(table.inviteCode);
    expect(getLogs().map((entry) => entry.message)).toEqual(expect.arrayContaining(["Clic : « Exporter en JSON »", "Clic : « Exporter en .xlsx (Excel) »"]));
  }, 20000);

  it("deletes the account once the user has confirmed, without asking the password again, saying what becomes of its tables", async () => {
    const { adapter, chen, ondine, pierre } = await tableOfChen();
    // Chen also created a table that has a player only, and one where he is alone.
    await adapter.signIn("Chen", PASSWORD);
    const orphan = await adapter.createTable(chen.id, "Orpheline");
    await adapter.createTable(chen.id, "Seule");
    await adapter.signIn("Pierre", PASSWORD);
    await adapter.joinTable(pierre.id, orphan.inviteCode);
    await adapter.signOut();
    writeLocalUserSettings(chen.id, { wanted: ["U1"] });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const deleted = vi.spyOn(LocalAdapter.prototype, "deleteAccount");

    render(<App />);
    await connect("Chen");
    await tables();
    fireEvent.click(screen.getByRole("button", { name: "Mon compte" }));
    const panel = within(screen.getByRole("heading", { name: "Supprimer mon compte" }).closest("section") as HTMLElement);
    const fate = within(panel.getByRole("list", { name: "Ce que deviennent vos tables" }));
    expect(fate.getByText("« Table de Chen » : un autre de ses meneurs en deviendra le créateur.")).toBeInTheDocument();
    expect(fate.getByText(/^« Orpheline » : restera à ses joueurs, sans meneur et figée, jusqu'à ce qu'un meneur du site la reprenne\.$/)).toBeInTheDocument();
    expect(fate.getByText("« Seule » : sera supprimée, puisque vous y êtes seul.")).toBeInTheDocument();

    // The password is not asked again (decision of 25/12/2026): a confirmation is all it takes. Not confirmed:
    // nothing is asked of the accounts.
    expect(panel.queryByLabelText(/mot de passe/i)).not.toBeInTheDocument();
    fireEvent.click(panel.getByRole("button", { name: "Supprimer mon compte" }));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("Supprimer pour de bon le compte « Chen » ?"));
    expect(deleted).not.toHaveBeenCalled();
    // Confirmed, and refused: the panel says why, and the account is still there.
    confirm.mockReturnValue(true);
    deleted.mockRejectedValueOnce(new Error("Le serveur ne répond pas : vérifiez votre connexion à Internet."));
    fireEvent.click(panel.getByRole("button", { name: "Supprimer mon compte" }));
    expect(await panel.findByRole("alert")).toHaveTextContent("Le serveur ne répond pas : vérifiez votre connexion à Internet.");
    expect(screen.getByRole("heading", { name: "Mes tables" })).toBeInTheDocument();
    expect(await adapter.findPseudonymes("Chen")).toMatchObject({ exact: "Chen" });
    fireEvent.click(panel.getByRole("button", { name: "Supprimer mon compte" }));

    // Back on the sign-in page, which says why; the pseudonym is free again.
    expect(await screen.findByText("Votre compte a été supprimé.")).toBeInTheDocument();
    expect(screen.getByLabelText("Pseudonyme")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Mes tables" })).not.toBeInTheDocument();
    expect(await adapter.findPseudonymes("Chen")).toEqual({ exact: null, suggestions: [] });
    expect(localStorage.getItem(`capture-styler.user-settings.${chen.id}`)).toBeNull();
    // What the account did stays in the journal, signed « Compte supprimé »; no password went into it.
    const journal = getLogs();
    expect(journal.map((entry) => entry.message)).toContain("Suppression du compte : réussi");
    expect(journal.filter((entry) => logUserName(entry) === "Chen")).toEqual([]);
    expect(journal.filter((entry) => logUserName(entry) === "Compte supprimé").length).toBeGreaterThan(3);
    expect(JSON.stringify(journal)).not.toMatch(/motdepasse-123/);

    // His first table went to its other game master, who came first; the second one has none; the third is gone.
    await adapter.signIn("Ondine", PASSWORD);
    expect((await adapter.listTables(ondine.id)).tables).toEqual([expect.objectContaining({ name: "Table de Chen", ownerId: ondine.id })]);
    await adapter.signIn("Pierre", PASSWORD);
    expect((await adapter.listTables(pierre.id)).tables.map((item) => `${item.name} : ${item.ownerId === ondine.id ? "Ondine" : item.ownerId}`).sort())
      .toEqual(["Orpheline : null", "Table de Chen : Ondine"]);
  }, 20000);

  it("shows a table left without a game master as frozen to its players, and lets a game master of the site take it over", async () => {
    const { adapter, pierre } = await tableOfChen();
    // Dora created a table that Pierre joined, then deleted her account.
    const dora = await adapter.signUp("Dora", "");
    const orphan = await adapter.createTable(dora.id, "Orpheline");
    await adapter.signIn("Pierre", PASSWORD);
    await adapter.joinTable(pierre.id, orphan.inviteCode);
    await adapter.signIn("Dora", "");
    await adapter.deleteAccount();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);

    render(<App />);
    // Pierre, a player: the table is frozen, with nothing to copy; he may leave it, and has nothing to take over.
    await connect("Pierre");
    await tables();
    const frozen = within(screen.getByText("Orpheline").closest(".table-card") as HTMLElement);
    expect(frozen.getByText("Partie sans meneur")).toBeInTheDocument();
    expect(frozen.getByText(/^Son créateur a supprimé son compte : cette table est figée jusqu'à ce qu'un meneur la reprenne\./)).toBeInTheDocument();
    expect(frozen.queryByRole("button", { name: /^Copier le code/ })).not.toBeInTheDocument();
    expect(frozen.getByRole("button", { name: "Quitter Orpheline" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Parties sans meneur" })).not.toBeInTheDocument();
    // His other table is as it was.
    expect(within(card("Table de Chen")).queryByText("Partie sans meneur")).not.toBeInTheDocument();
    await signOut();

    // Chen, game master of another table: he sees it with its players, and takes it over.
    await connect("Chen");
    await tables();
    const list = within((await screen.findByRole("heading", { name: "Parties sans meneur" })).closest("article") as HTMLElement);
    expect(list.getByText("Orpheline")).toBeInTheDocument();
    expect(list.getByText("Joueurs : Pierre")).toBeInTheDocument();
    fireEvent.click(list.getByRole("button", { name: "Reprendre Orpheline" }));
    expect(confirm).toHaveBeenCalledWith("Reprendre « Orpheline » ? Vous en deviendrez le créateur et le meneur ; ses joueurs y restent.");
    // The table is his now, with its player, and nothing is left to take over.
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Parties sans meneur" })).not.toBeInTheDocument());
    const taken = within(card("Orpheline"));
    expect(taken.getByText(/^Meneur · /)).toBeInTheDocument();
    expect(taken.getByRole("button", { name: "Supprimer Orpheline" })).toBeInTheDocument();
    expect(taken.queryByText("Partie sans meneur")).not.toBeInTheDocument();
    expect(getLogs().map((entry) => entry.message)).toContain("Reprise d'une partie sans meneur : réussi");

    // He has the rights of any game master of the table, also towards the player who was there before him
    // (decision of 25/12/2026): here, giving him another pseudonym.
    vi.spyOn(window, "prompt").mockReturnValue("Pierrot");
    fireEvent.click(taken.getByRole("button", { name: "Renommer le joueur Pierre" }));
    expect(await within(card("Orpheline")).findByRole("button", { name: "Renommer le joueur Pierrot" })).toBeInTheDocument();
    expect(await adapter.findPseudonymes("Pierre")).toEqual({ exact: null, suggestions: [] });
  }, 20000);

  it("tells the user whose pseudonym was changed elsewhere, until they have read it", async () => {
    const { adapter } = await tableOfChen();
    render(<App />);
    await connect("Pierre");
    await tables();
    // On another tab of this browser here; with the database, by a game master of his table or on another device.
    await adapter.changePseudonyme("Pierrot");
    otherTabChanged("capture-styler.users");
    const notice = within(await screen.findByRole("status", { name: "Pseudonyme changé" }));
    expect(notice.getByText(/vous vous appelez maintenant « Pierrot » \(avant : « Pierre »\)/)).toBeInTheDocument();
    expect(screen.getByText("Pierrot", { selector: "strong" })).toBeInTheDocument();
    fireEvent.click(notice.getByRole("button", { name: "Compris" }));
    expect(screen.queryByRole("status", { name: "Pseudonyme changé" })).not.toBeInTheDocument();
  }, 20000);

  it("goes back to the sign-in page, saying why, when the session ended elsewhere", async () => {
    await tableOfChen();
    render(<App />);
    await connect("Pierre");
    await tables();
    // The session of this tab ended (its account changed in another tab of this browser).
    sessionStorage.removeItem("capture-styler.session");
    otherTabChanged("capture-styler.users");
    expect(await screen.findByText("Votre session a pris fin : reconnectez-vous.")).toBeInTheDocument();
    expect(screen.getByLabelText("Pseudonyme")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Mes tables" })).not.toBeInTheDocument();
    // Signing in again brings the tables back.
    await connect("Pierre");
    expect(await tables()).toBeInTheDocument();
  }, 20000);

  it("looks a pseudonym up once every 300 ms at most, for the latest text only", async () => {
    await tableOfChen();
    const lookups = vi.spyOn(LocalAdapter.prototype, "findPseudonymes");
    render(<App />);
    const field = await screen.findByLabelText("Pseudonyme");
    fireEvent.change(field, { target: { value: "P" } });
    await waitFor(() => expect(lookups).toHaveBeenCalledTimes(1));
    // Typed quickly: nothing is asked for each letter…
    for (const text of ["Pi", "Pie", "Pier"]) fireEvent.change(field, { target: { value: text } });
    expect(lookups).toHaveBeenCalledTimes(1);
    // … only for the latest text, once the 300 ms are over.
    expect(await screen.findByRole("button", { name: "Pierre" })).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(lookups.mock.calls.map(([query]) => query)).toEqual(["P", "Pier"]);

    // A suggestion is the pseudonym of an account: chosen, the page offers to sign in at once.
    fireEvent.click(screen.getByRole("button", { name: "Pierre" }));
    expect(field).toHaveValue("Pierre");
    expect(screen.getByRole("button", { name: "Se connecter" })).toBeInTheDocument();
  }, 20000);

  it("offers to try again when the server cannot be reached as the site opens", async () => {
    const current = vi.spyOn(LocalAdapter.prototype, "currentUser")
      .mockRejectedValueOnce(new Error("Le serveur ne répond pas : vérifiez votre connexion à Internet."));
    render(<App />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Le serveur ne répond pas : vérifiez votre connexion à Internet.");
    expect(screen.queryByLabelText("Pseudonyme")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByLabelText("Pseudonyme")).toBeInTheDocument();
    expect(current).toHaveBeenCalledTimes(2);
  }, 20000);
});
