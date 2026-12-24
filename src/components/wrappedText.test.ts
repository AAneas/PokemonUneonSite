import { afterEach, describe, expect, it, vi } from "vitest";
import { shrinkToLongestLine } from "./wrappedText";

/** jsdom lays nothing out: gives an element a box, and its text one rectangle per line (left and right edges). */
function layOut(element: HTMLElement, box: { left: number; width: number }, lineRightEdges: number[]) {
  vi.spyOn(element, "getBoundingClientRect").mockReturnValue({ left: box.left, width: box.width } as DOMRect);
  lines.set(element, lineRightEdges.map((right) => ({ left: box.left, right }) as DOMRect));
}

const lines = new Map<Node, DOMRect[]>();

describe("shrinkToLongestLine", () => {
  afterEach(() => {
    lines.clear();
    vi.restoreAllMocks();
    Reflect.deleteProperty(Range.prototype, "getClientRects");
  });

  it("narrows wrapped texts to their longest line and leaves the others alone", () => {
    Range.prototype.getClientRects = function getClientRects(this: Range) {
      return (lines.get(this.commonAncestorContainer) ?? []) as unknown as DOMRectList;
    };
    const wrapped = document.createElement("span");
    const onOneLine = document.createElement("span");
    const noLongerWrapped = document.createElement("span");
    noLongerWrapped.style.width = "90px";
    // Two lines ending at 150.2 and 120 in a box that spans 10 to 210: 140.2 would be enough.
    layOut(wrapped, { left: 10, width: 200 }, [150.2, 120]);
    layOut(onOneLine, { left: 10, width: 140.2 }, [150.2]);
    layOut(noLongerWrapped, { left: 10, width: 60 }, [70]);

    shrinkToLongestLine([wrapped, onOneLine, noLongerWrapped]);

    expect(wrapped.style.width).toBe("141px");
    expect(onOneLine.style.width).toBe("");
    // The width set when it was wrapped must not survive.
    expect(noLongerWrapped.style.width).toBe("");
  });
});
