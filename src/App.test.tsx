import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import App from "./App";
import { setTheme } from "./theme";

describe("App", () => {
  afterEach(() => {
    setTheme("light");
    localStorage.clear();
  });

  it("offers the theme button on the sign-in page, and keeps the theme on the next page", async () => {
    const { container } = render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Passer au thème sombre" }));
    expect(document.documentElement).toHaveClass("theme-dark");
    expect(container.querySelector(".auth-page")).toBeInTheDocument();

    // Signing up leads to the tables: the theme button is there too, already on the dark theme.
    fireEvent.change(screen.getByLabelText("Pseudonyme"), { target: { value: "Sacha" } });
    fireEvent.change(screen.getByLabelText("Mot de passe"), { target: { value: "motdepasse-123" } });
    fireEvent.click(screen.getByRole("button", { name: "Créer un compte" }));
    expect(await screen.findByRole("heading", { name: "Mes tables" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Passer au thème clair" }));
    expect(document.documentElement).not.toHaveClass("theme-dark");
  });
});
