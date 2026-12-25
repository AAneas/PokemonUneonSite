import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LogsScreen from "./LogsScreen";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { clearLogs, closeLogs, getLogs, log, logError, setLogUser } from "./logger";

describe("LogsScreen", () => {
  beforeEach(() => {
    closeLogs();
    clearLogs();
    setLogUser(null);
  });

  it("lists every action and error, the latest first, with who did it", () => {
    log("action", "Clic : « Pokédex »");
    setLogUser("Sacha");
    logError("Erreur", new Error("fiche illisible"));
    log("info", "Écran : mes tables");
    render(<LogsScreen />);

    const entries = within(screen.getByRole("list", { name: "Entrées du journal" })).getAllByRole("listitem");
    expect(entries.map((entry) => entry.querySelector(".log-message")!.textContent)).toEqual([
      "Écran : mes tables",
      "Erreur — Error : fiche illisible",
      "Clic : « Pokédex »",
    ]);
    expect(entries.map((entry) => entry.querySelector(".log-user")!.textContent)).toEqual(["Sacha", "Sacha", "Non connecté"]);
    expect(entries[1]).toHaveClass("log-erreur");
    expect(entries[1].querySelector("pre")).toHaveTextContent("Error: fiche illisible");
    expect(screen.getByRole("status")).toHaveTextContent("3 entrées, dont 1 erreur.");
  });

  it("shows the errors only, copies and clears", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    log("action", "Recherche");
    logError("Erreur", new Error("panne"));
    render(<LogsScreen />);
    const list = () => within(screen.getByRole("list", { name: "Entrées du journal" })).getAllByRole("listitem");

    fireEvent.click(screen.getByRole("button", { name: "Erreurs seulement" }));
    expect(list()).toHaveLength(1);
    expect(list()[0]).toHaveTextContent("Erreur — Error : panne");

    fireEvent.click(screen.getByRole("button", { name: "Copier" }));
    expect(await screen.findByText(/Journal copié\./)).toBeInTheDocument();
    expect(writeText.mock.calls[0][0]).toContain("[erreur]  (non connecté)  Erreur — Error : panne");

    fireEvent.click(screen.getByRole("button", { name: "Effacer" }));
    // Clearing is itself a click, recorded after the journal is emptied… by the next action only.
    expect(getLogs().some((entry) => entry.message.includes("panne"))).toBe(false);
    expect(screen.getByText("Aucune erreur enregistrée.")).toBeInTheDocument();
  });

  it("is offered when a part of the site crashes, with the error written in it", () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    function Broken(): never {
      throw new Error("fiche cassée");
    }
    render(<ErrorBoundary><Broken /></ErrorBoundary>);
    quiet.mockRestore();

    expect(screen.getByRole("alert")).toHaveTextContent("Une erreur est survenue");
    expect(getLogs().some((entry) => entry.kind === "erreur" && entry.message.includes("fiche cassée"))).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Ouvrir le journal" }));
    expect(screen.getByRole("heading", { name: "Journal" })).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Entrées du journal" })).toHaveTextContent("fiche cassée");
  });
});
