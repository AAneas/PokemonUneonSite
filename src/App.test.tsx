import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import App from "./App";
import { LocalAdapter } from "./data/localAdapter";
import { clearLogs, closeLogs, getLogs, installGlobalLogging } from "./logger";
import { DEFAULT_SITE_COLOR } from "./palette";
import { currentSiteColor, setSiteColor, setTheme } from "./theme";
import { endUserSession } from "./userData";

// As src/main.tsx does when the site starts.
installGlobalLogging();

/** What the site loads at first use (the Pokédex, the « Boîte à propositions ») takes longer on a busy computer. */
const LAZY = { timeout: 12000 };

/** Signs up or signs in, depending on whether the name is known, and waits for the tables. */
async function connect(name: string, password = "motdepasse-123") {
  fireEvent.change(await screen.findByLabelText("Pseudonyme"), { target: { value: name } });
  fireEvent.change(screen.getByLabelText("Mot de passe"), { target: { value: password } });
  // The button says which of the two it does once the name has been looked up.
  await new Promise((resolve) => setTimeout(resolve, 0));
  fireEvent.click(document.querySelector<HTMLButtonElement>("form button[type='submit']")!);
  expect(await screen.findByRole("heading", { name: "Mes tables" })).toBeInTheDocument();
}

async function openPokedex() {
  fireEvent.click(screen.getByRole("button", { name: "Pokédex" }));
  await waitFor(() => expect(document.querySelector(".pokedex-header")).toBeInTheDocument(), LAZY);
  return within(document.querySelector<HTMLElement>(".pokedex-header")!);
}

/** Opens the menu of the look of the site, unless it is already open. */
const openLook = () => {
  const button = screen.getByRole("button", { name: "Apparence du site" });
  if (button.getAttribute("aria-expanded") !== "true") fireEvent.click(button);
};
const pickColor = (label: string) => {
  openLook();
  fireEvent.click(within(screen.getByRole("group", { name: "Couleur du site" })).getByRole("button", { name: label }));
};
/** The theme switch is in the menu of the look of the site: off for the light theme, on for the dark one. */
const pickTheme = (theme: "sombre" | "clair") => {
  openLook();
  const themeSwitch = screen.getByRole("switch", { name: "Thème sombre" });
  expect(themeSwitch).toHaveAttribute("aria-checked", String(theme === "clair"));
  fireEvent.click(themeSwitch);
  expect(themeSwitch).toHaveAttribute("aria-checked", String(theme === "sombre"));
};

describe("App", () => {
  afterEach(async () => {
    await new LocalAdapter().signOut();
    setTheme("light");
    setSiteColor(DEFAULT_SITE_COLOR);
    localStorage.clear();
    endUserSession();
    closeLogs();
    clearLogs();
  });

  it("names its buttons with emoji, their names in the tooltip, and says in the journal who did what", async () => {
    render(<App />);
    await connect("Sacha");
    const profile = within(document.querySelector<HTMLElement>(".profile")!);
    for (const [name, emoji] of [["Pokédex", "📕"], ["Boîte à propositions", "📥"], ["Déconnexion", "⏻"]]) {
      const button = profile.getByRole("button", { name });
      expect(button).toHaveTextContent(emoji);
      expect(button).toHaveAttribute("title", name);
    }
    // « Mon compte » is the circle of the initial of the pseudonym, not a button of its own.
    const account = profile.getByRole("button", { name: "Mon compte" });
    expect(account).toHaveClass("avatar");
    expect(account).toHaveTextContent(/^S$/);
    expect(account).toHaveAttribute("title", "Mon compte");
    expect(profile.getByRole("link", { name: "Pêche" })).toHaveTextContent("🎣");
    expect(getLogs().some((entry) => entry.message === "Connexion : réussi" || entry.message === "Création du compte : réussi")).toBe(true);
    expect(getLogs().at(-1)?.user).toBe("Sacha");
  });

  it("opens the « Boîte à propositions » over the page shown, the tables or the Pokédex", async () => {
    render(<App />);
    await connect("Sacha");
    fireEvent.click(screen.getByRole("button", { name: "Boîte à propositions" }));
    expect(await screen.findByRole("dialog", { name: "Boîte à propositions" }, LAZY)).toBeInTheDocument();
    // The page stays under it.
    expect(screen.getByRole("heading", { name: "Mes tables" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Fermer la boîte à propositions" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    const header = await openPokedex();
    fireEvent.click(header.getByRole("button", { name: "Boîte à propositions" }));
    expect(await screen.findByRole("dialog", { name: "Boîte à propositions" }, LAZY)).toBeInTheDocument();
    expect(document.querySelector(".pokedex-page")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  }, 20000);

  it("keeps a user who masters no table in the player view of the Pokédex", async () => {
    render(<App />);
    await connect("Sacha");
    let header = await openPokedex();
    expect(header.queryByText(/^Vue (Meneur|Joueur)$/)).not.toBeInTheDocument();
    expect(header.getByRole("button", { name: /^Mode spoiler/ })).toHaveAccessibleName("Mode spoiler : Emoji");
    fireEvent.click(header.getByRole("button", { name: "Retour aux tables" }));

    // Creating a table makes its creator a game master: the button appears, on the master view.
    fireEvent.change(screen.getByLabelText("Nom de la campagne"), { target: { value: "Campagne Uneon" } });
    fireEvent.click(screen.getByRole("button", { name: "Créer" }));
    expect(await screen.findByText(/^Meneur · /)).toBeInTheDocument();
    header = await openPokedex();
    expect(header.getByLabelText("Passer en vue Joueur")).toHaveTextContent("Vue Meneur");
  }, 20000);

  it("does not make a game master of the player of someone else's table", async () => {
    const adapter = new LocalAdapter();
    const owner = await adapter.signUp("Chen", "motdepasse-123");
    const table = await adapter.createTable(owner.id, "Table de Chen");
    await adapter.signOut();

    render(<App />);
    await connect("Ondine");
    fireEvent.change(screen.getByLabelText("Code d'invitation"), { target: { value: table.inviteCode } });
    fireEvent.click(screen.getByRole("button", { name: "Rejoindre" }));
    // The table lists its game master, and the role of the user is their own.
    expect(await screen.findByText(/^Joueur · /)).toBeInTheDocument();
    const header = await openPokedex();
    expect(header.queryByText(/^Vue (Meneur|Joueur)$/)).not.toBeInTheDocument();
  }, 20000);

  it("saves the colour and the theme of the site for each user", async () => {
    render(<App />);
    await connect("Sacha");
    pickColor("Violet");
    pickTheme("sombre");
    expect(document.documentElement.style.getPropertyValue("--page")).not.toBe("#fff3f1");

    // The sign-in page keeps the look in use; another choice made there belongs to no account.
    fireEvent.click(screen.getByRole("button", { name: "Déconnexion" }));
    expect(await screen.findByLabelText("Pseudonyme")).toBeInTheDocument();
    expect(currentSiteColor()).toBe("#7a2fc2");
    await connect("Ondine");
    pickColor("Vert");
    pickTheme("clair");
    fireEvent.click(screen.getByRole("button", { name: "Déconnexion" }));

    await connect("Sacha");
    await waitFor(() => expect(currentSiteColor()).toBe("#7a2fc2"));
    expect(document.documentElement).toHaveClass("theme-dark");
    fireEvent.click(screen.getByRole("button", { name: "Déconnexion" }));
    await connect("Ondine");
    await waitFor(() => expect(currentSiteColor()).toBe("#23893f"));
    expect(document.documentElement).not.toHaveClass("theme-dark");
  }, 20000);

  it("opens the journal from any page, without any password in it", async () => {
    render(<App />);
    await connect("Sacha", "secret-bien-gardé");
    // The button of the journal is a newspaper, named for screen readers.
    expect(screen.getByRole("button", { name: "Journal" })).toHaveTextContent(/^📰$/);
    fireEvent.click(screen.getByRole("button", { name: "Journal" }));
    expect(screen.getByRole("heading", { name: "Journal" })).toBeInTheDocument();
    const journal = screen.getByRole("list", { name: "Entrées du journal" });
    expect(journal).toHaveTextContent("Création du compte : réussi");
    expect(journal).toHaveTextContent("Saisie : « Pseudonyme » = « Sacha »");
    expect(journal).toHaveTextContent("Saisie : « Mot de passe » = « ••• »");
    expect(JSON.stringify(getLogs())).not.toContain("secret-bien-gardé");

    // Closing the journal gives back the page as it was.
    fireEvent.click(screen.getByRole("button", { name: "Fermer le journal" }));
    expect(screen.getByRole("heading", { name: "Mes tables" })).toBeVisible();
  });

  it("writes a refused sign-in in the journal", async () => {
    const adapter = new LocalAdapter();
    await adapter.signUp("Sacha", "motdepasse-123");
    await adapter.signOut();
    render(<App />);
    fireEvent.change(await screen.findByLabelText("Pseudonyme"), { target: { value: "Sacha" } });
    fireEvent.change(screen.getByLabelText("Mot de passe"), { target: { value: "mauvais-secret" } });
    fireEvent.click(await screen.findByRole("button", { name: "Se connecter" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    const errors = getLogs().filter((entry) => entry.kind === "erreur");
    expect(errors).toHaveLength(1);
    expect(errors[0].message).toMatch(/^Connexion — /);
    expect(JSON.stringify(getLogs())).not.toContain("mauvais-secret");
  });

  it("offers the theme in the menu of colours on the sign-in page, and keeps the theme on the next page", async () => {
    const { container } = render(<App />);
    await screen.findByRole("button", { name: "Apparence du site" });
    // Outside the menu, no theme switch.
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    pickTheme("sombre");
    expect(document.documentElement).toHaveClass("theme-dark");
    expect(container.querySelector(".auth-page")).toBeInTheDocument();

    // Signing up leads to the tables: the theme switch is there too, already on the dark theme.
    fireEvent.change(screen.getByLabelText("Pseudonyme"), { target: { value: "Sacha" } });
    fireEvent.change(screen.getByLabelText("Mot de passe"), { target: { value: "motdepasse-123" } });
    fireEvent.click(screen.getByRole("button", { name: "Créer un compte" }));
    expect(await screen.findByRole("heading", { name: "Mes tables" })).toBeInTheDocument();
    pickTheme("clair");
    expect(document.documentElement).not.toHaveClass("theme-dark");
  });
});
