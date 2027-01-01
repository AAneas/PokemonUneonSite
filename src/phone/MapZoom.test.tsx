import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TestPointerEvent } from "../components/pointerTesting";
import { MapZoom } from "./MapZoom";

// The frame of the maps of the Smartphone: 400 × 300 on the page, its map exactly as large when whole.

describe("the frame that zooms on a map", () => {
  const clicked = vi.fn();
  beforeEach(() => {
    vi.stubGlobal("PointerEvent", TestPointerEvent);
    const width = (one: Element) => (one.getAttribute("role") === "group" ? 400 : 400 * zoomOf(one.parentElement!));
    vi.spyOn(Element.prototype, "clientWidth", "get").mockImplementation(function (this: Element) { return width(this); });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      const frame = this.getAttribute("role") === "group";
      return new DOMRect(frame ? 0 : -this.parentElement!.scrollLeft, frame ? 0 : -this.parentElement!.scrollTop, width(this), (width(this) * 3) / 4);
    });
  });
  afterEach(() => { cleanup(); clicked.mockReset(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  const zoomOf = (frame: Element) => Number((frame as HTMLElement).style.getPropertyValue("--zoom"));
  const open = (props: { opening?: number; focus?: { x: number; y: number } } = {}) => {
    render(<MapZoom className="" label="Carte" {...props}><div><button type="button" onClick={clicked}>Lieu</button></div></MapZoom>);
    return screen.getByRole("group", { name: "Carte" });
  };
  /** What is under a point of the page, from 0 to 1 on the map. */
  const under = (frame: HTMLElement, x: number, y: number) => [(x + frame.scrollLeft) / (400 * zoomOf(frame)), (y + frame.scrollTop) / (300 * zoomOf(frame))].map((one) => Math.round(one * 1000) / 1000);
  const place = () => screen.getByRole("button", { name: "Lieu" });
  const finger = (pointerId: number, clientX: number, clientY: number) => ({ pointerId, pointerType: "touch", isPrimary: pointerId === 1, buttons: 1, clientX, clientY });

  it("follows the wheel around the pointer, from the whole map to 6 times larger, and holds the page back", () => {
    const frame = open();
    expect(zoomOf(frame)).toBe(1);
    expect(fireEvent.wheel(frame, { deltaY: -100, clientX: 300, clientY: 75 })).toBe(false);
    expect(zoomOf(frame)).toBeCloseTo(Math.exp(0.2));
    expect(under(frame, 300, 75)).toEqual([0.75, 0.25]);
    for (let turn = 0; turn < 20; turn++) fireEvent.wheel(frame, { deltaY: -100, clientX: 300, clientY: 75 });
    expect(zoomOf(frame)).toBe(6);
    expect(under(frame, 300, 75)).toEqual([0.75, 0.25]);
    for (let turn = 0; turn < 20; turn++) fireEvent.wheel(frame, { deltaY: 3, deltaMode: 1, clientX: 300, clientY: 75 });
    expect(zoomOf(frame)).toBe(1);
    expect(under(frame, 300, 75)).toEqual([0.75, 0.25]);
  });

  it("follows two fingers, what is between them staying there; the click after is not one", () => {
    const frame = open();
    fireEvent.pointerDown(place(), finger(1, 150, 150));
    fireEvent.pointerDown(frame, finger(2, 250, 150));
    fireEvent.pointerMove(place(), finger(1, 100, 150));
    fireEvent.pointerMove(frame, finger(2, 300, 150));
    expect(zoomOf(frame)).toBeCloseTo(2);
    expect(under(frame, 200, 150)).toEqual([0.5, 0.5]);
    // Both go aside together: the map goes with them.
    fireEvent.pointerMove(place(), finger(1, 50, 100));
    fireEvent.pointerMove(frame, finger(2, 250, 100));
    expect(zoomOf(frame)).toBeCloseTo(2);
    expect(under(frame, 150, 100)).toEqual([0.5, 0.5]);
    // One finger left: it moves the map.
    fireEvent.pointerUp(frame, finger(2, 250, 100));
    fireEvent.pointerMove(place(), finger(1, 80, 100));
    expect(under(frame, 180, 100)).toEqual([0.5, 0.5]);
    fireEvent.pointerUp(place(), finger(1, 80, 100));
    fireEvent.click(place(), { detail: 1 });
    expect(clicked).not.toHaveBeenCalled();
    fireEvent.click(place(), { detail: 1 });
    expect(clicked).toHaveBeenCalledTimes(1);
  });

  it("is moved by the mouse, even from a place; a click that hardly moves stays one", () => {
    const frame = open({ opening: 800, focus: { x: 0.5, y: 0.5 } });
    expect(zoomOf(frame)).toBe(2);
    expect(under(frame, 200, 150)).toEqual([0.5, 0.5]);
    fireEvent.pointerDown(place(), { clientX: 200, clientY: 150, buttons: 1, isPrimary: true });
    fireEvent.pointerMove(place(), { clientX: 203, clientY: 150, buttons: 1 });
    fireEvent.pointerUp(place(), { clientX: 203, clientY: 150 });
    fireEvent.click(place(), { detail: 1 });
    expect(clicked).toHaveBeenCalledTimes(1);
    fireEvent.pointerDown(place(), { clientX: 200, clientY: 150, buttons: 1, isPrimary: true });
    fireEvent.pointerMove(place(), { clientX: 120, clientY: 130, buttons: 1 });
    expect(under(frame, 120, 130)).toEqual([0.5, 0.5]);
    // Let go out of the frame: coming back without a button, the mouse moves nothing.
    fireEvent.pointerMove(place(), { clientX: 300, clientY: 130, buttons: 0 });
    fireEvent.pointerMove(place(), { clientX: 350, clientY: 130, buttons: 1 });
    expect(under(frame, 120, 130)).toEqual([0.5, 0.5]);
    // The keyboard clicks at any time.
    fireEvent.click(place(), { detail: 0 });
    expect(clicked).toHaveBeenCalledTimes(2);
  });

  it("shows the map whole again with a double click, but not on the buttons of a menu", () => {
    const frame = open({ opening: 800, focus: { x: 0.9, y: 0.1 } });
    frame.firstElementChild!.insertAdjacentHTML("beforeend", '<div class="phone-menu"><p>Zone</p><button type="button">Fermer</button></div>');
    fireEvent.doubleClick(screen.getByRole("button", { name: "Fermer" }));
    expect(zoomOf(frame)).toBe(2);
    fireEvent.doubleClick(place());
    expect(zoomOf(frame)).toBe(1);
    fireEvent.wheel(frame, { deltaY: -100, clientX: 300, clientY: 75 });
    fireEvent.doubleClick(screen.getByText("Zone"));
    expect(zoomOf(frame)).toBe(1);
  });

  it("answers the keys « + », « - » and « 0 »", () => {
    const frame = open();
    fireEvent.keyDown(frame, { key: "+" });
    fireEvent.keyDown(frame, { key: "+" });
    expect(zoomOf(frame)).toBeCloseTo(1.69);
    expect(under(frame, 200, 150)).toEqual([0.5, 0.5]);
    fireEvent.keyDown(frame, { key: "-" });
    expect(zoomOf(frame)).toBeCloseTo(1.3);
    fireEvent.keyDown(frame, { key: "+", ctrlKey: true });
    expect(zoomOf(frame)).toBeCloseTo(1.3);
    fireEvent.keyDown(frame, { key: "0" });
    expect(zoomOf(frame)).toBe(1);
  });
});
