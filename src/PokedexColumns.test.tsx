import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import PokedexScreen, { columnsTemplate, movedColumns } from "./PokedexScreen";
import { setPokedexColumns } from "./userData";

// The widths of the three columns of the Pokédex, set by hand and saved for the user as a ratio (demand of 27/12/2026).

describe("the columns of the Pokédex", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    setPokedexColumns(null);
  });

  it("gives the grid its columns from the ratio, with the lines between them", () => {
    expect(columnsTemplate([2, 5, 3], false)).toBe("minmax(150px, 2fr) 18px minmax(200px, 5fr) 18px minmax(280px, 3fr)");
    // Folded, the habitats keep 46 pixels.
    expect(columnsTemplate([2, 5, 3], true)).toBe("46px 18px minmax(0px, 5fr) 18px minmax(280px, 3fr)");
  });

  it("shares the width of the two panels beside a line moved, each keeping its least width", () => {
    // 200, 500 and 300 pixels: the first line moved 100 pixels to the right.
    expect(movedColumns([200, 500, 300], 0, 100, [2, 5, 3], false)).toEqual([3, 4, 3]);
    // Not under the least width of the habitats (150), nor of the sheet (280).
    expect(movedColumns([200, 500, 300], 0, -500, [2, 5, 3], false)).toEqual([1.5, 5.5, 3]);
    expect(movedColumns([200, 500, 300], 1, 500, [2, 5, 3], false)).toEqual([2, 5.2, 2.8]);
    // Folded: the habitats keep their share of the ratio, the list and the sheet share theirs.
    expect(movedColumns([46, 500, 500], 1, 100, [2, 4, 4], true)).toEqual([2, 4.8, 3.2]);
    // Panels already too narrow: nothing moves.
    expect(movedColumns([0, 0, 0], 0, 50, [2, 5, 3], false)).toEqual([2, 5, 3]);
  });

  it("changes the widths with the line between two panels, the arrow keys too, and a double click gives back those of the site", () => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      const width = this.classList.contains("habitat-list") ? 200 : this.classList.contains("pokedex-list-panel") ? 500 : this.classList.contains("pokedex-detail") ? 300 : 0;
      return { width, height: 0, x: 0, y: 0, top: 0, left: 0, right: width, bottom: 0, toJSON: () => ({}) } as DOMRect;
    });
    render(<PokedexScreen onBack={vi.fn()} />);
    const layout = () => document.querySelector<HTMLElement>(".pokedex-layout")!;
    const lines = screen.getAllByRole("separator");
    expect(lines.map((line) => line.getAttribute("aria-label"))).toEqual(["Largeur des habitats et de la liste", "Largeur de la liste et de la fiche"]);
    expect(layout().style.getPropertyValue("--pokedex-columns")).toBe(columnsTemplate([2, 5, 3], false));

    // Dragged with the pointer: the widths follow it, then the ratio is kept.
    // (jsdom has no PointerEvent: one made of the events of the mouse, that keep where the pointer is.)
    vi.stubGlobal("PointerEvent", class extends MouseEvent {});
    fireEvent.pointerDown(lines[1], { button: 0, clientX: 700 });
    fireEvent.pointerMove(lines[1], { clientX: 676 });
    fireEvent.pointerUp(lines[1]);
    vi.unstubAllGlobals();
    expect(layout().style.getPropertyValue("--pokedex-columns")).toBe(columnsTemplate([2, 4.76, 3.24], false));
    // The right arrow: 24 pixels to the right.
    fireEvent.keyDown(lines[0], { key: "ArrowRight" });
    expect(layout().style.getPropertyValue("--pokedex-columns")).toBe(columnsTemplate([2.24, 4.76, 3], false));
    fireEvent.doubleClick(lines[0]);
    expect(layout().style.getPropertyValue("--pokedex-columns")).toBe(columnsTemplate([2, 5, 3], false));
  });
});
