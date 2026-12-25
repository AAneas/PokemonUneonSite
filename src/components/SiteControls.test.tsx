import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { closeSuggestions, setSuggestionProposer, useSuggestionsOpen } from "../suggestionsDialog";
import { endUserSession } from "../userData";
import { SiteControls } from "./SiteControls";

function SuggestionsState() {
  return <output>{useSuggestionsOpen() ? "ouverte" : "fermée"}</output>;
}

describe("SiteControls", () => {
  afterEach(() => {
    localStorage.clear();
    endUserSession();
    closeSuggestions();
    setSuggestionProposer(null);
  });

  it("searches the phobias, and writes down other fears as « Autre : … »", () => {
    render(<SiteControls />);
    fireEvent.click(screen.getByRole("button", { name: "Phobies" }));
    const menu = within(screen.getByRole("group", { name: "Phobies" }));
    // The word "trypophobie" is gone; the rest of its line stays.
    expect(menu.getByLabelText("Trous et alvéoles groupés")).toBeInTheDocument();
    expect(menu.queryByText(/trypophobie/i)).not.toBeInTheDocument();

    const field = menu.getByRole("searchbox", { name: "Rechercher ou ajouter une phobie" });
    expect(menu.getByRole("button", { name: "Ajouter" })).toBeDisabled();
    fireEvent.change(field, { target: { value: "serpent" } });
    expect(menu.getAllByRole("checkbox")).toHaveLength(1);
    expect(menu.getByLabelText("Serpents et anguilles")).toBeInTheDocument();

    fireEvent.change(field, { target: { value: "  Papillons " } });
    fireEvent.click(menu.getByRole("button", { name: "Ajouter" }));
    expect(field).toHaveValue("");
    fireEvent.change(field, { target: { value: "Ballons" } });
    fireEvent.submit(field.closest("form")!);
    // Once only.
    fireEvent.change(field, { target: { value: "papillons" } });
    fireEvent.click(menu.getByRole("button", { name: "Ajouter" }));
    expect(menu.getByText("Autre :").parentElement).toHaveTextContent(/^Autre : Papillons×, Ballons×$/);

    fireEvent.click(menu.getByRole("button", { name: "Retirer « Papillons »" }));
    expect(menu.getByText("Autre :").parentElement).toHaveTextContent(/^Autre : Ballons×$/);
  });

  it("opens the « Boîte à propositions » over the page once signed in", () => {
    const { rerender } = render(<><SiteControls /><SuggestionsState /></>);
    expect(screen.queryByRole("button", { name: "Boîte à propositions" })).not.toBeInTheDocument();
    rerender(<><SiteControls suggestions /><SuggestionsState /></>);
    const button = screen.getByRole("button", { name: "Boîte à propositions" });
    expect(button).toHaveTextContent("📥");
    expect(button).toHaveAttribute("title", "Boîte à propositions");
    fireEvent.click(button);
    expect(screen.getByRole("status")).toHaveTextContent("ouverte");
  });

  it("turns another fear into a proposal to create that phobia", async () => {
    const propose = vi.fn(async () => undefined);
    setSuggestionProposer(propose);
    render(<SiteControls />);
    fireEvent.click(screen.getByRole("button", { name: "Phobies" }));
    const menu = within(screen.getByRole("group", { name: "Phobies" }));
    fireEvent.change(menu.getByRole("searchbox", { name: "Rechercher ou ajouter une phobie" }), { target: { value: " Papillons " } });
    fireEvent.click(menu.getByRole("button", { name: "Ajouter" }));
    await waitFor(() => expect(propose).toHaveBeenCalledWith("Créer la phobie « Papillons »"));
  });
});
