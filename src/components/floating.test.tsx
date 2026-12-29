import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ComboBox } from "./ComboBox";

// The list of a field never covers the field (demand of 29/12/2026): jsdom measures nothing, so the sizes are given here.
describe("the list of a field", () => {
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  function open(top: number, height: number): HTMLElement {
    vi.stubGlobal("innerHeight", 600);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(() => ({ top, bottom: top + 30, left: 10, width: 200, height: 30, right: 210, x: 10, y: top, toJSON: () => ({}) }));
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(height);
    render(<ComboBox value="" onChange={() => undefined} ariaLabel="Objet" options={[{ value: "Potion" }]} />);
    fireEvent.focus(screen.getByRole("combobox"));
    return screen.getByRole("listbox");
  }

  it("goes under it when it fits there", () => {
    const list = open(100, 280);
    expect(list.style.top).toBe("132px");
    expect(list.style.maxHeight).toBe("");
  });

  it("goes above it when it is too tall for the room below", () => {
    // 600 - 530 - 6: 64 pixels under the field, 494 above.
    const list = open(500, 280);
    expect(list.style.top).toBe("218px");
  });

  it("is made shorter where neither side has the room", () => {
    const list = open(250, 400);
    // 314 pixels below, 244 above: below, shorter.
    expect(list.style.top).toBe("282px");
    expect(list.style.maxHeight).toBe("314px");
  });
});
