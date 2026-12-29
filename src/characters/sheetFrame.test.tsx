import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FRAME_MIN, fittedInsets, movedInsets, useSheetFrame } from "./sheetFrame";

// The width of the frames of a character sheet (demand of 28/12/2026): no cap, a side dragged changes the width of all
// the frames together; with Maj or Ctrl, the other side moves as much, the other way.

describe("the margins of the frames of a sheet", () => {
  const start = { left: 100, right: 100 };

  it("moves the side dragged only, as far as the side of the page", () => {
    // The right side, to the right: wider on the right.
    expect(movedInsets(start, "right", 40, false, 1000)).toEqual({ left: 100, right: 60 });
    expect(movedInsets(start, "right", 150, false, 1000)).toEqual({ left: 100, right: 0 });
    // The left side, to the left: wider on the left; to the right: narrower.
    expect(movedInsets(start, "left", -40, false, 1000)).toEqual({ left: 60, right: 100 });
    expect(movedInsets(start, "left", -400, false, 1000)).toEqual({ left: 0, right: 100 });
    expect(movedInsets(start, "left", 40, false, 1000)).toEqual({ left: 140, right: 100 });
  });

  it("never makes the frames narrower than their least width", () => {
    const narrow = movedInsets(start, "right", -600, false, 1000);
    expect(narrow).toEqual({ left: 100, right: 580 });
    expect(1000 - narrow.left - narrow.right).toBe(FRAME_MIN);
    const both = movedInsets(start, "left", 300, true, 1000);
    expect(both).toEqual({ left: 340, right: 340 });
    expect(1000 - both.left - both.right).toBe(FRAME_MIN);
    // A page already narrower than that: nothing gets narrower.
    expect(movedInsets({ left: 0, right: 0 }, "right", -50, false, 300)).toEqual({ left: 0, right: 0 });
  });

  it("moves the other side as much, the other way, with Maj or Ctrl", () => {
    expect(movedInsets(start, "right", 40, true, 1000)).toEqual({ left: 60, right: 60 });
    expect(movedInsets(start, "left", -40, true, 1000)).toEqual({ left: 60, right: 60 });
    expect(movedInsets(start, "right", -40, true, 1000)).toEqual({ left: 140, right: 140 });
    // A side already against the page stays there.
    expect(movedInsets({ left: 30, right: 100 }, "right", 50, true, 1000)).toEqual({ left: 0, right: 50 });
  });

  it("makes the margins kept hold in a page that got narrower", () => {
    const kept = { left: 200, right: 200 };
    expect(fittedInsets(kept, 1000)).toBe(kept);
    expect(fittedInsets({ left: 400, right: 400 }, 1000)).toEqual({ left: 340, right: 340 });
    expect(fittedInsets({ left: 300, right: 100 }, 500)).toEqual({ left: 135, right: 45 });
    expect(fittedInsets({ left: 50, right: 50 }, 300)).toEqual({ left: 0, right: 0 });
    // Not laid out: as kept.
    expect(fittedInsets(kept, 0)).toBe(kept);
  });
});

/** jsdom has no PointerEvent: without it, the pointer events lose their button and their position. */
class TestPointerEvent extends MouseEvent {
  pointerId: number;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 1;
  }
}

function Frames() {
  const frame = useSheetFrame();
  return (
    <main data-testid="page">
      <div data-testid="sheet" className={`character-sheet${frame.sized ? " sized" : ""}`} ref={frame.ref} style={frame.style}>
        <section>Identité</section>
        {frame.handles}
      </div>
    </main>
  );
}

describe("the sides of the frames of a sheet", () => {
  const KEY = "uneon.fiche.marges";
  const box = (left: number, right: number) => ({ left, right, width: right - left, top: 0, bottom: 0, height: 0, x: left, y: 0, toJSON: () => ({}) }) as DOMRect;

  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal("PointerEvent", TestPointerEvent);
    // A page 1400 pixels wide, whose frames the site lays 980 pixels wide in its middle.
    vi.spyOn(Element.prototype, "clientWidth", "get").mockImplementation(function (this: Element) { return this.tagName === "MAIN" ? 1400 : 0; });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      return this.tagName === "MAIN" ? box(0, 1400) : box(210, 1190);
    });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.classList.remove("resizing-frames");
    localStorage.clear();
  });

  it("keeps the width the site gives until a side is moved", () => {
    render(<Frames />);
    const sheet = screen.getByTestId("sheet");
    expect(sheet).not.toHaveClass("sized");
    expect(sheet.style.marginLeft).toBe("");
    expect(screen.getAllByRole("separator").map((side) => side.getAttribute("aria-label")))
      .toEqual(["Bord gauche des cadres de la fiche", "Bord droit des cadres de la fiche"]);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("widens all the frames without a cap while a side is dragged, and keeps the width in the browser", () => {
    render(<Frames />);
    const sheet = screen.getByTestId("sheet");
    const right = screen.getByRole("separator", { name: "Bord droit des cadres de la fiche" });
    fireEvent.pointerDown(right, { button: 0, clientX: 1190 });
    expect(document.body).toHaveClass("resizing-frames");
    fireEvent.pointerMove(right, { clientX: 1290 });
    // Wider than the 980 pixels of before, on the right only.
    expect(sheet).toHaveClass("sized");
    expect(sheet.style).toMatchObject({ maxWidth: "none", marginLeft: "210px", marginRight: "110px" });
    // As far as the side of the page.
    fireEvent.pointerMove(right, { clientX: 1900 });
    expect(sheet.style.marginRight).toBe("0px");
    fireEvent.pointerUp(right);
    expect(document.body).not.toHaveClass("resizing-frames");
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ left: 210, right: 0 });
    // Found again when the sheet is opened later.
    cleanup();
    render(<Frames />);
    expect(screen.getByTestId("sheet").style).toMatchObject({ marginLeft: "210px", marginRight: "0px" });
  });

  it("moves both sides with Maj or Ctrl, and comes back to the width of the site with a double click", () => {
    render(<Frames />);
    const sheet = screen.getByTestId("sheet");
    const left = screen.getByRole("separator", { name: "Bord gauche des cadres de la fiche" });
    fireEvent.pointerDown(left, { button: 0, clientX: 210 });
    fireEvent.pointerMove(left, { clientX: 110, shiftKey: true });
    expect(sheet.style).toMatchObject({ marginLeft: "110px", marginRight: "110px" });
    fireEvent.pointerMove(left, { clientX: 260, ctrlKey: true });
    expect(sheet.style).toMatchObject({ marginLeft: "260px", marginRight: "260px" });
    // Without the key, the side dragged alone, from where the drag started.
    fireEvent.pointerMove(left, { clientX: 160 });
    expect(sheet.style).toMatchObject({ marginLeft: "160px", marginRight: "210px" });
    fireEvent.pointerUp(left);
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ left: 160, right: 210 });
    fireEvent.doubleClick(left);
    expect(sheet).not.toHaveClass("sized");
    expect(sheet.style.marginLeft).toBe("");
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("follows the arrows of the keyboard, and Origine or Échap for the width of the site", () => {
    render(<Frames />);
    const sheet = screen.getByTestId("sheet");
    const right = screen.getByRole("separator", { name: "Bord droit des cadres de la fiche" });
    fireEvent.keyDown(right, { key: "ArrowRight" });
    expect(sheet.style).toMatchObject({ marginLeft: "210px", marginRight: "194px" });
    fireEvent.keyDown(right, { key: "ArrowLeft", shiftKey: true });
    expect(sheet.style).toMatchObject({ marginLeft: "226px", marginRight: "210px" });
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ left: 226, right: 210 });
    fireEvent.keyDown(right, { key: "Home" });
    expect(sheet).not.toHaveClass("sized");
    expect(localStorage.getItem(KEY)).toBeNull();
  });
});
