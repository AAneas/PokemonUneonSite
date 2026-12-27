import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { buildPalette, DEFAULT_SITE_COLOR, RAINBOW } from "../palette";
import { currentSiteColor, FADE_MS, setSiteColor, setTheme } from "../theme";
import { LONG_PRESS_MS, PREVIEW_DELAY_MS, SiteColorChoice } from "./SiteColorChoice";

const VIOLET = "#7a2fc2";
const CYAN = "#35cde6";
const JAUNE = "#ffd43b";
const pageBackground = () => document.documentElement.style.getPropertyValue("--page-bg");
const colors = () => within(screen.getByRole("group", { name: "Couleur du site" }));
const swatch = (name: string | RegExp) => colors().getByRole("button", { name });

/** jsdom has no PointerEvent: without it, the pointer events lose their button, their kind and their position. */
class TestPointerEvent extends MouseEvent {
  pointerType: string;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerType = init.pointerType ?? "mouse";
  }
}

describe("SiteColorChoice", () => {
  beforeAll(() => {
    vi.stubGlobal("PointerEvent", TestPointerEvent);
  });
  afterAll(() => {
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    // The fades begun end now: no veil left for the next test.
    if (vi.isFakeTimers()) act(() => vi.runOnlyPendingTimers());
    vi.useRealTimers();
    setTheme("light");
    setSiteColor(DEFAULT_SITE_COLOR);
    localStorage.clear();
  });

  it("chooses one colour with a plain click", () => {
    render(<SiteColorChoice />);
    fireEvent.click(swatch("Violet"));
    expect(currentSiteColor()).toBe(VIOLET);
    expect(swatch("Violet")).toHaveAttribute("aria-pressed", "true");
    expect(swatch("Violet")).toHaveTextContent("");
  });

  it("makes a gradient of the colours picked with Ctrl + click, numbered in the order of the clicks", () => {
    render(<SiteColorChoice />);
    fireEvent.click(swatch("Violet"), { ctrlKey: true });
    // One colour of a gradient looks like that colour alone, but keeps its number.
    expect(currentSiteColor()).toBe(`gradient:diagonal:${VIOLET}`);
    expect(pageBackground()).toBe(buildPalette(VIOLET, "light").variables["--page-bg"]);
    expect(swatch("Violet (1)")).toHaveTextContent(/^1$/);

    fireEvent.click(swatch("Cyan"), { ctrlKey: true });
    fireEvent.click(swatch("Jaune"), { ctrlKey: true });
    expect(currentSiteColor()).toBe(`gradient:diagonal:${VIOLET},${CYAN},${JAUNE}`);
    expect(pageBackground()).toMatch(/^linear-gradient\(to bottom right, #[0-9a-f]{6}, #[0-9a-f]{6}, #[0-9a-f]{6}\)$/);
    expect(swatch("Cyan (2)")).toHaveTextContent("2");
    expect(swatch("Jaune (3)")).toHaveAttribute("aria-pressed", "true");

    // The same gesture on a number takes it out; the others move up.
    fireEvent.click(swatch("Violet (1)"), { ctrlKey: true });
    expect(currentSiteColor()).toBe(`gradient:diagonal:${CYAN},${JAUNE}`);
    expect(swatch("Cyan (1)")).toBeInTheDocument();
    expect(swatch("Violet")).toHaveAttribute("aria-pressed", "false");

    // A plain click goes back to one colour, without numbers.
    fireEvent.click(swatch("Violet"));
    expect(currentSiteColor()).toBe(VIOLET);
    expect(swatch("Cyan")).toHaveTextContent("");
  });

  it("gives each gesture its direction: Shift + click, right click, long press", () => {
    vi.useFakeTimers();
    render(<SiteColorChoice />);
    fireEvent.click(swatch("Violet"), { shiftKey: true });
    fireEvent.click(swatch("Cyan"), { shiftKey: true });
    expect(currentSiteColor()).toBe(`gradient:horizontal:${VIOLET},${CYAN}`);
    expect(pageBackground()).toMatch(/^linear-gradient\(to right, /);

    // The last gesture gives the direction of the whole gradient.
    fireEvent.contextMenu(swatch("Jaune"));
    expect(currentSiteColor()).toBe(`gradient:antidiagonal:${VIOLET},${CYAN},${JAUNE}`);
    expect(pageBackground()).toMatch(/^linear-gradient\(to bottom left, /);

    // A long press, with the mouse or a finger: the click that ends it does not choose the colour alone.
    const vert = swatch("Vert");
    fireEvent.pointerDown(vert, { button: 0, pointerType: "touch", clientX: 5, clientY: 5 });
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS));
    fireEvent.pointerUp(vert);
    // A phone opens the context menu after a long press: it is not a right click.
    fireEvent.contextMenu(swatch("Vert (4)"));
    fireEvent.click(swatch("Vert (4)"));
    expect(currentSiteColor()).toBe(`gradient:vertical:${VIOLET},${CYAN},${JAUNE},#23893f`);
    expect(pageBackground()).toMatch(/^linear-gradient\(to bottom, /);

    // A short press is a plain click.
    const orange = swatch("Orange");
    fireEvent.pointerDown(orange, { button: 0, pointerType: "mouse" });
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS / 2));
    fireEvent.pointerUp(orange);
    fireEvent.click(orange);
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS));
    expect(currentSiteColor()).toBe("#ff922b");
  });

  it("puts the rainbow in a gradient as any colour, and turns it alone in the direction of the gesture", () => {
    render(<SiteColorChoice />);
    fireEvent.click(swatch("Arc-en-ciel"));
    expect(currentSiteColor()).toBe(RAINBOW);
    fireEvent.contextMenu(swatch("Arc-en-ciel"));
    expect(currentSiteColor()).toBe("gradient:antidiagonal:rainbow");
    expect(pageBackground()).toMatch(/^linear-gradient\(to bottom left, #ffd6d6, /);
    expect(swatch("Arc-en-ciel (1)")).toHaveTextContent("1");
    fireEvent.click(swatch("Violet"), { ctrlKey: true });
    expect(currentSiteColor()).toBe(`gradient:diagonal:rainbow,${VIOLET}`);
    expect(swatch("Violet (2)")).toBeInTheDocument();
  });

  it("shows the site with the colour under the pointer once it stays a moment, without choosing it", () => {
    vi.useFakeTimers();
    render(<SiteColorChoice />);
    const before = pageBackground();
    fireEvent.pointerEnter(swatch("Violet"));
    // Passing over it is not enough.
    act(() => vi.advanceTimersByTime(PREVIEW_DELAY_MS - 1));
    expect(pageBackground()).toBe(before);
    act(() => vi.advanceTimersByTime(1));
    expect(pageBackground()).toBe(buildPalette(VIOLET, "light").variables["--page-bg"]);
    expect(currentSiteColor()).toBe(DEFAULT_SITE_COLOR);
    expect(localStorage.getItem("pokemon-uneon:color")).toBeNull();
    // Nor is leaving it a moment: on to the next circle, the site does not flash back to its own colour.
    fireEvent.pointerLeave(swatch("Violet"));
    act(() => vi.advanceTimersByTime(PREVIEW_DELAY_MS - 1));
    expect(pageBackground()).toBe(buildPalette(VIOLET, "light").variables["--page-bg"]);
    fireEvent.pointerEnter(swatch("Cyan"));
    act(() => vi.advanceTimersByTime(PREVIEW_DELAY_MS - 1));
    expect(pageBackground()).toBe(buildPalette(VIOLET, "light").variables["--page-bg"]);
    act(() => vi.advanceTimersByTime(1));
    expect(pageBackground()).toBe(buildPalette(CYAN, "light").variables["--page-bg"]);
    fireEvent.pointerLeave(swatch("Cyan"));
    act(() => vi.advanceTimersByTime(PREVIEW_DELAY_MS));
    expect(pageBackground()).toBe(before);

    // Once a gradient is begun, the colour under the pointer is shown added to it.
    fireEvent.click(swatch("Violet"), { shiftKey: true });
    fireEvent.pointerEnter(swatch("Cyan"));
    act(() => vi.advanceTimersByTime(PREVIEW_DELAY_MS));
    expect(pageBackground()).toBe(buildPalette(`gradient:horizontal:${VIOLET},${CYAN}`, "light").variables["--page-bg"]);
    expect(currentSiteColor()).toBe(`gradient:horizontal:${VIOLET}`);
    // A click shows its choice at once.
    fireEvent.click(swatch("Cyan"), { shiftKey: true });
    expect(pageBackground()).toBe(buildPalette(`gradient:horizontal:${VIOLET},${CYAN}`, "light").variables["--page-bg"]);
    fireEvent.pointerLeave(swatch(/^Cyan/));
    act(() => vi.advanceTimersByTime(PREVIEW_DELAY_MS));
    expect(pageBackground()).toBe(buildPalette(`gradient:horizontal:${VIOLET},${CYAN}`, "light").variables["--page-bg"]);
  });

  it("fades the page to the colour hovered and back, the old background on a veil that lets the pointer through", () => {
    vi.useFakeTimers();
    render(<SiteColorChoice />);
    const before = pageBackground();
    const veils = () => Array.from(document.querySelectorAll<HTMLElement>(".colour-veil"));
    fireEvent.pointerEnter(swatch("Violet"));
    act(() => vi.advanceTimersByTime(PREVIEW_DELAY_MS));
    expect(pageBackground()).toBe(buildPalette(VIOLET, "light").variables["--page-bg"]);
    expect(document.documentElement).toHaveClass("colour-fading");
    // As the browser writes it back.
    const old = document.createElement("div");
    old.style.background = before;
    expect(veils().map((veil) => [veil.style.background, veil.style.opacity])).toEqual([[old.style.background, "0"]]);
    act(() => vi.advanceTimersByTime(FADE_MS + 50));
    expect(veils()).toEqual([]);
    expect(document.documentElement).not.toHaveClass("colour-fading");

    fireEvent.pointerLeave(swatch("Violet"));
    act(() => vi.advanceTimersByTime(PREVIEW_DELAY_MS));
    expect(pageBackground()).toBe(before);
    expect(veils()).toHaveLength(1);
    act(() => vi.advanceTimersByTime(FADE_MS + 50));
    expect(veils()).toEqual([]);
  });

  it("shows the colour chosen again once the menu closes", () => {
    vi.useFakeTimers();
    const { unmount } = render(<SiteColorChoice />);
    fireEvent.pointerEnter(swatch("Violet"));
    act(() => vi.advanceTimersByTime(PREVIEW_DELAY_MS));
    expect(pageBackground()).toBe(buildPalette(VIOLET, "light").variables["--page-bg"]);
    unmount();
    expect(pageBackground()).toBe(buildPalette(DEFAULT_SITE_COLOR, "light").variables["--page-bg"]);
  });

  it("picks free colours on a square of shades, whose numbered rounds hide while another hue is shown", () => {
    render(<SiteColorChoice />);
    fireEvent.click(swatch("Couleur personnalisée"));
    const panel = within(screen.getByRole("group", { name: "Couleur personnalisée" }));
    expect(panel.getByText(/Dégradé/).closest(".color-help")).toHaveTextContent(/Ctrl \+ clic.*Maj \+ clic.*clic droit.*appui long/);
    const hue = panel.getByRole("slider", { name: "Teinte" });
    fireEvent.change(hue, { target: { value: "120" } });

    const square = document.querySelector<HTMLElement>(".color-field")!;
    square.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100, x: 0, y: 0, toJSON: () => ({}) });
    // The top right corner: the pure colour of the hue.
    fireEvent.click(square, { ctrlKey: true, clientX: 100, clientY: 0 });
    fireEvent.click(swatch("Violet"), { ctrlKey: true });
    expect(currentSiteColor()).toBe(`gradient:diagonal:#00ff00,${VIOLET}`);
    expect(panel.getByRole("textbox", { name: "Code de la couleur personnalisée" })).toHaveValue("#00ff00");
    const rounds = () => Array.from(square.querySelectorAll(".color-dot")).map((round) => round.textContent);
    expect(rounds()).toEqual(["1"]);

    // Another hue: the round hides, and its colour stays in the gradient.
    fireEvent.change(hue, { target: { value: "200" } });
    expect(rounds()).toEqual([]);
    expect(currentSiteColor()).toBe(`gradient:diagonal:#00ff00,${VIOLET}`);
    fireEvent.change(hue, { target: { value: "120" } });
    expect(rounds()).toEqual(["1"]);

    // The pointer resting over the square shows the site with that shade added.
    vi.useFakeTimers();
    fireEvent.pointerMove(square, { clientX: 50, clientY: 50 });
    act(() => vi.advanceTimersByTime(PREVIEW_DELAY_MS));
    expect(pageBackground()).toBe(buildPalette(`gradient:diagonal:#00ff00,${VIOLET},#408040`, "light").variables["--page-bg"]);
    fireEvent.pointerLeave(square);

    // A plain click on the square: that colour alone.
    fireEvent.click(square, { clientX: 100, clientY: 100 });
    expect(currentSiteColor()).toBe("#000000");
  });

  it("drags a numbered round of the square to another shade, showing the site with it until it is let go", () => {
    render(<SiteColorChoice />);
    fireEvent.click(swatch("Couleur personnalisée"));
    expect(swatch("Couleur personnalisée")).toHaveTextContent("−");
    fireEvent.change(screen.getByRole("slider", { name: "Teinte" }), { target: { value: "120" } });
    const square = document.querySelector<HTMLElement>(".color-field")!;
    square.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100, x: 0, y: 0, toJSON: () => ({}) });
    fireEvent.click(swatch("Violet"), { ctrlKey: true });
    fireEvent.click(square, { ctrlKey: true, clientX: 100, clientY: 0 });
    expect(currentSiteColor()).toBe(`gradient:diagonal:${VIOLET},#00ff00`);

    const round = square.querySelector<HTMLElement>(".color-dot")!;
    expect(round).toHaveTextContent("2");
    fireEvent.pointerDown(round, { button: 0, clientX: 100, clientY: 0 });
    fireEvent.pointerMove(round, { clientX: 50, clientY: 50 });
    // Shown, not chosen yet.
    expect(pageBackground()).toBe(buildPalette(`gradient:diagonal:${VIOLET},#408040`, "light").variables["--page-bg"]);
    expect(currentSiteColor()).toBe(`gradient:diagonal:${VIOLET},#00ff00`);
    fireEvent.pointerUp(round, { clientX: 50, clientY: 50 });
    fireEvent.click(round);
    expect(currentSiteColor()).toBe(`gradient:diagonal:${VIOLET},#408040`);
    expect(square.querySelector<HTMLElement>(".color-dot")!.style.left).toBe("50%");
    expect(Number.parseFloat(square.querySelector<HTMLElement>(".color-dot")!.style.top)).toBeCloseTo(50, 0);

    // The other gestures on a round take its colour out.
    fireEvent.click(square.querySelector(".color-dot")!, { ctrlKey: true });
    expect(currentSiteColor()).toBe(`gradient:diagonal:${VIOLET}`);
    fireEvent.click(swatch("Couleur personnalisée"));
    expect(screen.queryByRole("group", { name: "Couleur personnalisée" })).not.toBeInTheDocument();
    expect(swatch("Couleur personnalisée")).toHaveTextContent("+");
  });

  it("takes the code of a colour from the keyboard", () => {
    render(<SiteColorChoice />);
    fireEvent.click(swatch("Couleur personnalisée"));
    const code = screen.getByRole("textbox", { name: "Code de la couleur personnalisée" });
    fireEvent.change(code, { target: { value: "#12AB9F" } });
    expect(screen.getByRole("slider", { name: "Teinte" })).toHaveValue("175");
    fireEvent.keyDown(code, { key: "Enter" });
    expect(currentSiteColor()).toBe("#12ab9f");
    expect(swatch("Couleur personnalisée")).toHaveAttribute("data-current");
    fireEvent.keyDown(code, { key: "Enter", shiftKey: true });
    expect(currentSiteColor()).toBe("gradient:horizontal:#12ab9f");
  });

  it("takes the colour of a pixel of the page with the pipette of the browser, where there is one", async () => {
    const { unmount } = render(<SiteColorChoice />);
    fireEvent.click(swatch("Couleur personnalisée"));
    // No pipette in this browser: no button.
    expect(screen.queryByRole("button", { name: "Pipette" })).toBeNull();
    unmount();

    const picks = ["#12AB9F", "rgb(255, 0, 0)"];
    vi.stubGlobal("EyeDropper", class {
      open() {
        return Promise.resolve({ sRGBHex: picks.shift()! });
      }
    });
    render(<SiteColorChoice />);
    fireEvent.click(swatch("Couleur personnalisée"));
    fireEvent.click(screen.getByRole("button", { name: "Pipette" }));
    await vi.waitFor(() => expect(currentSiteColor()).toBe("#12ab9f"));
    expect(screen.getByRole("textbox", { name: "Code de la couleur personnalisée" })).toHaveValue("#12ab9f");
    expect(screen.getByRole("slider", { name: "Teinte" })).toHaveValue("175");
    // Its gesture says what the colour becomes, as on the circles: Shift + click begins a gradient with it.
    fireEvent.click(screen.getByRole("button", { name: "Pipette" }), { shiftKey: true });
    await vi.waitFor(() => expect(currentSiteColor()).toBe("gradient:horizontal:#ff0000"));
    vi.unstubAllGlobals();
    vi.stubGlobal("PointerEvent", TestPointerEvent);
  });
});
