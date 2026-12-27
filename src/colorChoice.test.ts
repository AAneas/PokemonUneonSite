import { describe, expect, it } from "vitest";
import { gradientOrder, hexToHsv, hsvToHex, moveSiteColor, pickSiteColor, previewOf, randomSiteColor } from "./colorChoice";
import { isSiteColor, MAX_GRADIENT_COLORS, parseGradient, RAINBOW } from "./palette";

const RED = "#dc2626";
const BLUE = "#1c2f7c";
const GREEN = "#23893f";

describe("choice of the colour of the site", () => {
  it("chooses one colour with a plain click, and begins or adds to a gradient with the other gestures", () => {
    expect(pickSiteColor(`gradient:diagonal:${RED},${BLUE}`, GREEN, null)).toBe(GREEN);
    expect(pickSiteColor(RED, BLUE, "horizontal")).toBe(`gradient:horizontal:${BLUE}`);
    expect(pickSiteColor(`gradient:horizontal:${BLUE}`, GREEN, "vertical")).toBe(`gradient:vertical:${BLUE},${GREEN}`);
    // The same gesture on a colour of the gradient takes it out; the last one out leaves it alone.
    expect(pickSiteColor(`gradient:vertical:${BLUE},${GREEN}`, BLUE, "vertical")).toBe(`gradient:vertical:${GREEN}`);
    expect(pickSiteColor(`gradient:vertical:${GREEN}`, GREEN, "diagonal")).toBe(GREEN);
    expect(pickSiteColor(`gradient:vertical:${GREEN}`, RAINBOW, "diagonal")).toBe(`gradient:diagonal:${GREEN},rainbow`);
    expect(pickSiteColor(RAINBOW, RAINBOW, "vertical")).toBe("gradient:vertical:rainbow");
    expect(pickSiteColor(`gradient:vertical:${GREEN}`, RAINBOW, null)).toBe(RAINBOW);
  });

  it("stops at the largest gradient", () => {
    const full = Array.from({ length: MAX_GRADIENT_COLORS }, (_, index) => `#0000${index.toString(16).padStart(2, "0")}`);
    const value = `gradient:diagonal:${full.join(",")}`;
    expect(pickSiteColor(value, RED, "diagonal")).toBe(value);
    expect(previewOf(value, RED)).toBeNull();
  });

  it("previews the colour under the pointer alone, or added to the gradient being made", () => {
    expect(previewOf(RED, BLUE)).toBe(BLUE);
    expect(previewOf(RED, RED)).toBeNull();
    expect(previewOf(`gradient:antidiagonal:${RED}`, BLUE)).toBe(`gradient:antidiagonal:${RED},${BLUE}`);
    expect(previewOf(`gradient:antidiagonal:${RED},${BLUE}`, BLUE)).toBeNull();
    expect(previewOf(`gradient:antidiagonal:${RED}`, RAINBOW)).toBe(`gradient:antidiagonal:${RED},rainbow`);
  });

  it("draws one colour or, one time out of two, a gradient of 2 to 4 colours", () => {
    const sequence = (values: number[]) => () => values.shift() ?? 0.5;
    expect(randomSiteColor(sequence([0.2, 0, 1, 1]))).toBe("#ff0000");
    const gradient = parseGradient(randomSiteColor(sequence([0.7, 0.3, 0.99])));
    expect(gradient?.direction).toBe("horizontal");
    expect(gradient?.colors).toHaveLength(4);
    for (let draw = 0; draw < 200; draw += 1) expect(isSiteColor(randomSiteColor())).toBe(true);
  });

  it("moves one colour of the gradient, unless the gradient has it already", () => {
    expect(moveSiteColor(`gradient:diagonal:${RED},${BLUE}`, 1, GREEN)).toBe(`gradient:diagonal:${RED},${GREEN}`);
    expect(moveSiteColor(`gradient:diagonal:${RED},${BLUE}`, 1, RED)).toBe(`gradient:diagonal:${RED},${BLUE}`);
    expect(moveSiteColor(RED, 0, GREEN)).toBe(GREEN);
  });

  it("numbers the colours of the gradient from 1", () => {
    expect(gradientOrder(`gradient:diagonal:${RED},${BLUE}`, BLUE)).toBe(2);
    expect(gradientOrder(`gradient:diagonal:${RED},${BLUE}`, GREEN)).toBe(0);
    expect(gradientOrder(RED, RED)).toBe(0);
  });

  it("converts between hue, saturation, value and the code of a colour", () => {
    expect(hsvToHex({ h: 0, s: 1, v: 1 })).toBe("#ff0000");
    expect(hsvToHex({ h: 120, s: 1, v: 1 })).toBe("#00ff00");
    expect(hsvToHex({ h: 240, s: 0.5, v: 0.5 })).toBe("#404080");
    expect(hsvToHex({ h: 300, s: 0, v: 1 })).toBe("#ffffff");
    for (const hex of [RED, BLUE, GREEN, "#ffd43b", "#000000", "#9a9a9a"]) {
      expect(hsvToHex(hexToHsv(hex))).toBe(hex);
    }
    expect(hexToHsv("#00ffff")).toEqual({ h: 180, s: 1, v: 1 });
  });
});
