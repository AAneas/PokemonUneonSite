import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SITE_COLOR } from "../palette";
import { currentFontSize, currentVolume, DEFAULT_FONT_SIZE, DEFAULT_VOLUME, setFontSize, setVolume } from "../preferences";
import { closeSuggestions, setSuggestionProposer, useSuggestionsOpen } from "../suggestionsDialog";
import { currentSiteColor, currentTheme, setSiteColor, setTheme } from "../theme";
import { endUserSession, setButtonLabels } from "../userData";
import { SiteControls } from "./SiteControls";

function SuggestionsState() {
  return <output>{useSuggestionsOpen() ? "ouverte" : "fermée"}</output>;
}

describe("SiteControls", () => {
  afterEach(() => {
    setTheme("light");
    setSiteColor(DEFAULT_SITE_COLOR);
    setButtonLabels("emoji");
    setFontSize(DEFAULT_FONT_SIZE);
    setVolume(DEFAULT_VOLUME);
    localStorage.clear();
    endUserSession();
    closeSuggestions();
    setSuggestionProposer(null);
  });

  it("makes the texts bigger or smaller, step by step, from the menu of the look of the site", () => {
    render(<SiteControls />);
    fireEvent.click(screen.getByRole("button", { name: "Choisir la couleur du site" }));
    const size = within(screen.getByRole("group", { name: "Taille du texte" }));
    const smaller = size.getByRole("button", { name: "Réduire le texte" });
    const bigger = size.getByRole("button", { name: "Agrandir le texte" });
    expect(size.getByRole("status")).toHaveTextContent("100 %");

    fireEvent.click(bigger);
    expect(size.getByRole("status")).toHaveTextContent("115 %");
    expect(currentFontSize()).toBe(115);
    expect(document.documentElement.style.getPropertyValue("--font-scale")).toBe("1.15");
    fireEvent.click(bigger);
    fireEvent.click(bigger);
    expect(size.getByRole("status")).toHaveTextContent("150 %");
    // The biggest size: nothing further.
    expect(bigger).toBeDisabled();

    for (let step = 0; step < 4; step += 1) fireEvent.click(smaller);
    expect(size.getByRole("status")).toHaveTextContent("85 %");
    expect(smaller).toBeDisabled();
    expect(bigger).toBeEnabled();
  });

  it("sets the volume of the sounds, down to none", () => {
    render(<SiteControls />);
    fireEvent.click(screen.getByRole("button", { name: "Choisir la couleur du site" }));
    const volume = screen.getByRole("slider", { name: "Volume des sons" });
    expect(volume).toHaveValue("100");
    expect(volume).toHaveAttribute("aria-valuetext", "100 %");
    expect(volume.closest("label")).toHaveTextContent("🔊 Volume100 %");

    fireEvent.change(volume, { target: { value: "35" } });
    expect(currentVolume()).toBe(35);
    expect(volume).toHaveValue("35");
    fireEvent.change(volume, { target: { value: "0" } });
    expect(currentVolume()).toBe(0);
    expect(volume.closest("label")).toHaveTextContent("🔇 Volume0 %");
  });

  it("puts the look and the sound back as the site first shows them", () => {
    render(<SiteControls />);
    fireEvent.click(screen.getByRole("button", { name: "Choisir la couleur du site" }));
    const reset = screen.getByRole("button", { name: "Réinitialiser" });
    // Nothing was changed yet.
    expect(reset).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Agrandir le texte" }));
    fireEvent.change(screen.getByRole("slider", { name: "Volume des sons" }), { target: { value: "10" } });
    fireEvent.click(screen.getByRole("switch", { name: "Thème sombre" }));
    fireEvent.click(screen.getByRole("button", { name: "Boutons en emoji" }));
    setSiteColor("#2e9e41");
    expect(reset).toBeEnabled();

    fireEvent.click(reset);
    expect(currentFontSize()).toBe(100);
    expect(currentVolume()).toBe(100);
    expect(currentTheme()).toBe("light");
    expect(currentSiteColor()).toBe(DEFAULT_SITE_COLOR);
    expect(screen.getByRole("button", { name: "Boutons en emoji" })).toBeInTheDocument();
    expect(document.documentElement.style.getPropertyValue("--font-scale")).toBe("");
    expect(reset).toBeDisabled();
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
