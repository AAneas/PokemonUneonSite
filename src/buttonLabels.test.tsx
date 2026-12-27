import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useButtonLabels } from "./buttonLabels";
import { ColorPicker } from "./components/SiteControls";
import { currentUserSettings, endUserSession } from "./userData";

function Page() {
  useButtonLabels();
  return (
    <>
      <ColorPicker />
      <button type="button" aria-label="Déconnexion" title="Déconnexion">⏻</button>
      <button type="button" title="Enregistrer">Enregistrer</button>
    </>
  );
}

describe("the buttons in emoji or written with their name", () => {
  afterEach(() => {
    localStorage.clear();
    endUserSession();
  });

  it("writes the buttons that are only an emoji with their name, as the user chose in the menu of the colours", async () => {
    render(<Page />);
    fireEvent.click(screen.getByRole("button", { name: "Choisir la couleur du site" }));
    const toggle = screen.getByRole("button", { name: "Boutons en emoji" });
    expect(toggle).toHaveTextContent("🔧");
    expect(document.documentElement.dataset.buttonLabels).toBeUndefined();

    fireEvent.click(toggle);
    expect(screen.getByRole("button", { name: "Boutons en libellés" })).toHaveTextContent(/^A$/);
    expect(currentUserSettings().buttonLabels).toBe("label");
    expect(document.documentElement.dataset.buttonLabels).toBe("label");
    await waitFor(() => expect(screen.getByRole("button", { name: "Déconnexion" })).toHaveAttribute("data-label", "Déconnexion"));
    // A button already written in words stays as it is; so does the switch of the theme.
    expect(screen.getByRole("button", { name: "Enregistrer" })).not.toHaveAttribute("data-label");
    expect(screen.getByRole("switch", { name: "Thème sombre" })).not.toHaveAttribute("data-label");

    fireEvent.click(screen.getByRole("button", { name: "Boutons en libellés" }));
    expect(document.documentElement.dataset.buttonLabels).toBeUndefined();
  });
});
