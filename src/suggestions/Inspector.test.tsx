import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SuggestionsButton } from "../components/SiteControls";
import { clearLogs, log, openLogs, setLogUser, useLogsOpen } from "../logger";
import LogsScreen from "../LogsScreen";
import { closeSuggestions, useSuggestionsOpen } from "../suggestionsDialog";
import { clearDraft, getDraft, setDraftAccount, setDraftText } from "./draft";
import { HOLD_MS, InspectorOverlay, startInspection, stopInspection, takeInspectionNotice, useInspecting } from "./Inspector";

/** Tells whether the box and the journal are open, and whether the mode of inspection is on. */
function Probe() {
  const open = useSuggestionsOpen();
  const inspecting = useInspecting();
  const logs = useLogsOpen();
  return <p data-testid="probe">{`${open ? "boîte" : ""} ${inspecting ? "inspection" : ""} ${logs ? "journal" : ""}`.trim()}</p>;
}

describe("mode inspection", () => {
  const onClick = vi.fn();
  let button: HTMLButtonElement;

  beforeEach(() => {
    vi.useFakeTimers();
    setDraftAccount("a");
    render(<><main><h1>Pokédex</h1><button type="button" onClick={onClick}>Valider</button><input aria-label="Nom" defaultValue="" /></main><InspectorOverlay /><Probe /></>);
    button = screen.getByRole("button", { name: "Valider" });
    // jsdom draws nothing: the element under the pointer is the button.
    document.elementFromPoint = vi.fn(() => button);
  });
  afterEach(() => {
    act(() => { if (document.documentElement.classList.contains("inspecting")) stopInspection(); closeSuggestions(); });
    vi.useRealTimers();
    clearDraft();
    setDraftAccount(null);
    takeInspectionNotice();
    onClick.mockReset();
  });

  it("frames the element under the pointer, and a click does nothing", () => {
    act(() => startInspection());
    expect(document.documentElement).toHaveClass("inspecting");
    expect(screen.getByRole("status")).toHaveTextContent("Maintenez le clic sur un élément");
    fireEvent.pointerMove(button);
    expect(document.querySelector(".inspector-frame")).not.toBeNull();

    fireEvent.pointerDown(button);
    act(() => { vi.advanceTimersByTime(HOLD_MS - 100); });
    fireEvent.pointerUp(button);
    fireEvent.mouseDown(button);
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
    expect(getDraft().attachments).toEqual([]);
    expect(screen.getByTestId("probe")).toHaveTextContent("inspection");
  });

  it("takes the HTML of the element held half a second, then opens the box again", () => {
    act(() => startInspection());
    fireEvent.pointerMove(button);
    fireEvent.pointerDown(button);
    act(() => { vi.advanceTimersByTime(HOLD_MS); });
    expect(document.querySelector(".inspector-frame.taken")).not.toBeNull();
    fireEvent.pointerUp(button);
    fireEvent.click(button);
    act(() => { vi.advanceTimersByTime(1); });
    expect(onClick).not.toHaveBeenCalled();
    expect(getDraft().attachments).toEqual([expect.objectContaining({ kind: "html", html: expect.stringContaining("Valider"), page: "Pokédex" })]);
    expect(screen.getByTestId("probe")).toHaveTextContent("boîte");
    expect(document.documentElement).not.toHaveClass("inspecting");
    expect(takeInspectionNotice()).toEqual({ text: "Élément ajouté à votre proposition.", error: false });
    // Out of the mode, the button works again.
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("gives up with Escape or « Annuler », back to the box", () => {
    act(() => startInspection());
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.getByTestId("probe")).toHaveTextContent("boîte");
    act(() => { closeSuggestions(); startInspection(); });
    fireEvent.click(screen.getByRole("button", { name: "Annuler (Échap)" }));
    expect(screen.getByTestId("probe")).toHaveTextContent("boîte");
    expect(getDraft().attachments).toEqual([]);
  });
});

describe("journal et pastille de 📥", () => {
  afterEach(() => {
    act(() => { closeSuggestions(); clearDraft(); setDraftAccount(null); });
    clearLogs();
    setLogUser(null);
    localStorage.clear();
  });

  it("sends an error of the journal of the account to the box, with the entries before it", () => {
    setLogUser("Sacha", "a");
    log("action", "Ouvre le Pokédex");
    log("erreur", "Lecture impossible", "réseau");
    act(() => { setDraftAccount("a"); openLogs(); });
    render(<><LogsScreen /><Probe /></>);
    fireEvent.click(screen.getByRole("button", { name: /Proposer/ }));
    expect(screen.getByTestId("probe")).toHaveTextContent("boîte");
    expect(screen.getByTestId("probe")).not.toHaveTextContent("journal");
    expect(getDraft().attachments).toEqual([expect.objectContaining({
      kind: "journal",
      entries: [expect.objectContaining({ kind: "action", message: "Ouvre le Pokédex" }), expect.objectContaining({ kind: "erreur", message: "Lecture impossible", details: "réseau" })],
    })]);
    expect(JSON.stringify(getDraft())).not.toContain("Sacha");
  });

  it("offers nothing before the sign-in, nor for the errors of another account", () => {
    setLogUser("Ondine", "b");
    log("erreur", "Erreur d'un autre compte");
    act(() => openLogs());
    const view = render(<LogsScreen />);
    expect(screen.queryByRole("button", { name: /Proposer/ })).not.toBeInTheDocument();
    view.unmount();
    act(() => setDraftAccount("a"));
    render(<LogsScreen />);
    expect(screen.queryByRole("button", { name: /Proposer/ })).not.toBeInTheDocument();
  });

  it("marks 📥 while a proposal is being written", () => {
    render(<SuggestionsButton />);
    expect(screen.getByRole("button", { name: "Boîte à propositions" })).toBeInTheDocument();
    act(() => { setDraftAccount("a"); setDraftText("Une idée"); });
    expect(screen.getByRole("button", { name: "Boîte à propositions — brouillon en cours" }).querySelector(".suggestions-mark")).not.toBeNull();
  });
});
