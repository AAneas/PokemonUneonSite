import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { CtPicker } from "./CtPicker";

function Host({ start = "" }: { start?: string }) {
  const [value, setValue] = useState(start);
  return <CtPicker value={value} onChange={setValue} />;
}

const field = () => screen.getByRole("textbox", { name: "Objet" });
const panel = () => within(screen.getByRole("dialog", { name: "Choisir une CT" }));
const names = () => [...document.querySelectorAll(".ct-list [role='option'] strong")].map((one) => one.textContent ?? "");

describe("CtPicker", () => {
  it("lists nothing before an initial is pressed or a name typed, then every move of that initial", () => {
    render(<Host />);
    fireEvent.focus(field());
    expect(panel().queryByRole("listbox")).not.toBeInTheDocument();
    expect(panel().getByText(/Choisissez une initiale/)).toBeInTheDocument();
    // An accent counts for its letter (« Zénith » under Z).
    fireEvent.click(panel().getByRole("button", { name: "Z" }));
    expect(panel().getByRole("button", { name: "Z" })).toHaveAttribute("aria-pressed", "true");
    expect(names()).toContain("Zénith");
    expect(names().every((name) => /^[ZŽ]/iu.test(name.normalize("NFD")))).toBe(true);
    // « Toutes »: every move, without any limit, in a list that scrolls.
    fireEvent.click(panel().getByRole("button", { name: "Toutes" }));
    expect(names().length).toBeGreaterThan(500);
  });

  it("lists as soon as any filter is filled, a move that never misses written « — »", () => {
    render(<Host />);
    fireEvent.focus(field());
    fireEvent.change(panel().getByRole("searchbox", { name: "Effet" }), { target: { value: "bruler" } });
    expect(names()).toContain("Lance-Flammes");
    fireEvent.change(panel().getByRole("searchbox", { name: "Effet" }), { target: { value: "" } });
    expect(panel().getByText(/Choisissez une initiale/)).toBeInTheDocument();
    fireEvent.change(panel().getByRole("textbox", { name: "Précision min." }), { target: { value: "0" } });
    const row = panel().getByRole("option", { name: /^Abri/ });
    expect(row).not.toHaveTextContent("toujours");
    expect(row).toHaveTextContent("—");
    // A dash asks for the moves written « — »: those that never miss, the status moves for the power.
    fireEvent.change(panel().getByRole("textbox", { name: "Précision min." }), { target: { value: "-" } });
    expect(names()).toContain("Abri");
    expect(names()).not.toContain("Lance-Flammes");
    fireEvent.change(panel().getByRole("textbox", { name: "Précision min." }), { target: { value: "" } });
    fireEvent.change(panel().getByRole("textbox", { name: "Puissance min." }), { target: { value: "—" } });
    expect(names()).toContain("Danse Buisson");
    expect(names()).not.toContain("Lance-Flammes");
    // Its height changes by its top edge.
    expect(panel().getByRole("separator", { name: "Hauteur de la fenêtre" })).toBeInTheDocument();
  });

  it("narrows by what is typed, and a click names the CT and closes the window", () => {
    render(<Host />);
    fireEvent.focus(field());
    fireEvent.change(field(), { target: { value: "lance-flamme" } });
    expect(names()).toEqual(["Lance-Flammes"]);
    const row = panel().getByRole("option", { name: /^Lance-Flammes/ });
    expect(row).toHaveTextContent("90");
    expect(row).toHaveTextContent("100 %");
    expect(row).toHaveTextContent("10% brûler cible");
    fireEvent.click(row);
    expect(field()).toHaveValue("CT Lance-Flammes");
    expect(screen.queryByRole("dialog", { name: "Choisir une CT" })).not.toBeInTheDocument();
  });

  it("filters on the type, the power, the accuracy and the effect", () => {
    render(<Host />);
    fireEvent.focus(field());
    fireEvent.click(panel().getByRole("button", { name: "Toutes" }));
    // The types by their logos, several at once, as in the Pokédex.
    fireEvent.click(panel().getByRole("button", { name: "Filtrer par type" }));
    const types = within(panel().getByRole("group", { name: "Filtrer par type" }));
    expect(types.getByRole("button", { name: "Feu" }).querySelector("img, svg, .pokemon-type-icon")).not.toBeNull();
    fireEvent.click(types.getByRole("button", { name: "Aucun type" }));
    fireEvent.click(types.getByRole("button", { name: "Feu" }));
    expect(names()).toContain("Lance-Flammes");
    expect(names()).not.toContain("Écume");
    // A power typed as a filter becomes the sort.
    fireEvent.change(panel().getByRole("textbox", { name: "Puissance min." }), { target: { value: "95" } });
    expect(panel().getByRole("combobox", { name: "Trier par" })).toHaveValue("power");
    expect(names()).not.toContain("Lance-Flammes");
    fireEvent.change(panel().getByRole("textbox", { name: "Puissance min." }), { target: { value: "" } });
    fireEvent.click(types.getByRole("button", { name: "Tous les types" }));
    // A status move has no power: Danse Buisson, written with 100 in the workbook, is not kept by a minimum power.
    fireEvent.change(panel().getByRole("textbox", { name: "Puissance min." }), { target: { value: "50" } });
    expect(names()).not.toContain("Danse Buisson");
    fireEvent.change(panel().getByRole("textbox", { name: "Puissance min." }), { target: { value: "" } });
    expect(names()).toContain("Danse Buisson");
    // A minimum of 0 keeps what is written « — », the status moves too; so does an accuracy of 0.
    fireEvent.change(panel().getByRole("textbox", { name: "Puissance min." }), { target: { value: "0" } });
    expect(names()).toContain("Danse Buisson");
    expect(names()).toContain("Abîme");
    fireEvent.change(panel().getByRole("textbox", { name: "Puissance min." }), { target: { value: "" } });
    fireEvent.change(panel().getByRole("textbox", { name: "Précision min." }), { target: { value: "0" } });
    expect(names()).toContain("Danse Buisson");
    fireEvent.change(panel().getByRole("textbox", { name: "Précision min." }), { target: { value: "" } });
    fireEvent.change(panel().getByRole("textbox", { name: "Précision min." }), { target: { value: "95" } });
    expect(panel().getByRole("combobox", { name: "Trier par" })).toHaveValue("accuracy");
    expect(names()).not.toContain("Ultralaser");
    // A move that never misses passes any accuracy.
    expect(names()).toContain("Abri");
    fireEvent.change(panel().getByRole("searchbox", { name: "Effet" }), { target: { value: "bruler" } });
    expect(names()).toContain("Lance-Flammes");
    expect(names()).not.toContain("Abri");
  });

  it("sorts by name, reversed too, and by power rising or falling", () => {
    render(<Host />);
    fireEvent.focus(field());
    fireEvent.click(panel().getByRole("button", { name: "Toutes" }));
    const first = names();
    expect(first).toEqual([...first].sort((a, b) => a.localeCompare(b, "fr")));
    fireEvent.click(panel().getByRole("button", { name: "Ordre croissant" }));
    expect(names()).toEqual([...first].reverse());
    fireEvent.change(panel().getByRole("combobox", { name: "Trier par" }), { target: { value: "power" } });
    // Falling: the strongest first.
    const strongest = names().slice(0, 3);
    expect(strongest).not.toContain("Abri");
    fireEvent.click(panel().getByRole("button", { name: "Ordre décroissant" }));
    expect(names().slice(0, 3)).not.toEqual(strongest);
  });

  it("closes on Escape", () => {
    render(<Host start="CT Abri" />);
    fireEvent.focus(field());
    expect(panel().getByRole("option", { name: /^Abri/ })).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Choisir une CT" })).not.toBeInTheDocument();
  });
});
