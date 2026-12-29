import { describe, expect, it } from "vitest";
import { buildPalette, contrast, DEFAULT_SITE_COLOR, hexToOklch, isSiteColor, oklchToHex, parseGradient, RAINBOW, SITE_COLORS, type Theme } from "./palette";

const THEMES: Theme[] = ["light", "dark"];
const plainColors = SITE_COLORS.filter(({ value }) => value !== RAINBOW);

describe("palette of the site", () => {
  it("offers the seventeen colours asked for, the pale red first", () => {
    expect(SITE_COLORS.map(({ label }) => label)).toEqual([
      "Rouge pâle", "Rouge vif", "Rouge bordeaux", "Rose bonbon", "Rose fuchsia vif", "Violet", "Mauve", "Bleu foncé", "Cyan",
      "Vert", "Jaune", "Orange", "Marron", "Blanc", "Noir", "Gris", "Arc-en-ciel",
    ]);
    expect(DEFAULT_SITE_COLOR).toBe("#fff3f1");
    expect(new Set(SITE_COLORS.map(({ value }) => value)).size).toBe(SITE_COLORS.length);
  });

  it("keeps the look the site had before any choice", () => {
    const { variables, dark } = buildPalette(DEFAULT_SITE_COLOR, "light");
    expect(dark).toBe(false);
    expect(variables["--page"]).toBe("#fff3f1");
    expect(variables["--panel"]).toBe("#ffffff");
  });

  it.each(plainColors.flatMap(({ label, value }) => THEMES.map((theme) => [label, theme, value] as const)))(
    "keeps every text readable with %s in the %s theme",
    (_label, theme, value) => {
      const { variables } = buildPalette(value, theme);
      // The page takes the colour chosen: what is written straight on it has its own colours.
      expect(contrast(variables["--page-text"], variables["--page"])).toBeGreaterThanOrEqual(4.5);
      expect(contrast(variables["--page-muted"], variables["--page"])).toBeGreaterThanOrEqual(4.5);
      expect(contrast(variables["--page-heading"], variables["--page"])).toBeGreaterThanOrEqual(4.5);
      expect(contrast(variables["--page-accent"], variables["--page"])).toBeGreaterThanOrEqual(3);
      // Everything else is read on the calm panels and fields.
      const surfaces = [variables["--panel"], variables["--field"]];
      for (const surface of surfaces) {
        expect(contrast(variables["--text"], surface)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(variables["--muted"], surface)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(variables["--heading"], surface)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(variables["--accent"], surface)).toBeGreaterThanOrEqual(3);
      }
      expect(contrast(variables["--on-accent"], variables["--accent-fill"])).toBeGreaterThanOrEqual(4.3);
      // Quiet buttons and badges: tinted backgrounds, under the text or the colour of the headings.
      for (const tinted of [variables["--soft"], variables["--soft-strong"]]) {
        expect(contrast(variables["--text"], tinted)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(variables["--heading"], tinted)).toBeGreaterThanOrEqual(4.5);
      }
      expect(contrast(variables["--muted"], variables["--soft"])).toBeGreaterThanOrEqual(4.5);
      expect(contrast(variables["--error"], variables["--error-bg"])).toBeGreaterThanOrEqual(4.5);
      expect(contrast(variables["--success"], variables["--success-bg"])).toBeGreaterThanOrEqual(4.5);
      // The HP of a Pokémon in words and in colour, written on the panel.
      for (const tone of ["--success", "--warning", "--error"]) expect(contrast(variables[tone], variables["--panel"]), tone).toBeGreaterThanOrEqual(4.5);
    },
  );

  it("gives shades of the colour chosen to the page, the panels and the fields", () => {
    for (const { value } of plainColors) {
      const chosen = hexToOklch(value);
      if (chosen.c < 0.03) continue;
      for (const theme of THEMES) {
        const { variables } = buildPalette(value, theme);
        for (const name of ["--page", "--panel", "--field", "--line"]) {
          const shade = hexToOklch(variables[name]);
          // Very light and very dark shades hold little colour: their hue is only checked when it shows.
          if (shade.c < 0.02) continue;
          const distance = Math.abs(((shade.h - chosen.h + 540) % 360) - 180);
          expect(distance, `${value} ${theme} ${name}`).toBeLessThan(25);
        }
      }
    }
  });

  it("colours the page and keeps the panels calm, light or dark with the theme", () => {
    for (const { value } of plainColors) {
      const chosen = hexToOklch(value);
      for (const theme of THEMES) {
        const { variables } = buildPalette(value, theme);
        const panel = hexToOklch(variables["--panel"]);
        // Tinted neutrals: a hint of the colour, never a saturated surface under the text.
        expect(panel.c, `${value} ${theme}`).toBeLessThan(0.06);
        if (theme === "light") expect(panel.l).toBeGreaterThan(0.9);
        else expect(panel.l).toBeLessThan(0.35);
        // No pure black in the dark theme, where lighter means closer.
        if (theme === "dark") expect(panel.l).toBeGreaterThan(hexToOklch(variables["--page"]).l);
      }
      // A vivid colour chosen is the colour of the page in the light theme.
      if (chosen.c > 0.1 && chosen.l > 0.3 && chosen.l < 0.85) {
        expect(contrast(buildPalette(value, "light").variables["--page"], value), value).toBeLessThan(1.5);
      }
    }
  });

  it("only darkens the shades in the dark theme", () => {
    for (const { value } of plainColors) {
      const light = hexToOklch(buildPalette(value, "light").variables["--page"]).l;
      const dark = hexToOklch(buildPalette(value, "dark").variables["--page"]).l;
      expect(dark).toBeLessThanOrEqual(light);
      expect(dark).toBeLessThan(0.3);
      expect(buildPalette(value, "dark").dark).toBe(true);
    }
  });

  it("accepts any colour of the full picker, and falls back to the default one otherwise", () => {
    expect(isSiteColor("#12ab9F")).toBe(true);
    expect(isSiteColor(RAINBOW)).toBe(true);
    expect(isSiteColor("red")).toBe(false);
    expect(isSiteColor("#fff")).toBe(false);
    expect(isSiteColor(null)).toBe(false);
    expect(buildPalette("#12ab9f", "light").variables["--page"]).toMatch(/^#[0-9a-f]{6}$/);
    expect(buildPalette("n'importe quoi", "light")).toEqual(buildPalette(DEFAULT_SITE_COLOR, "light"));
  });

  it("paints a gradient of the user's colours, in its direction, with what is on the page readable over all of it", () => {
    const value = "gradient:horizontal:#ffd43b,#1c2f7c,#ff9ecb";
    expect(isSiteColor(value)).toBe(true);
    expect(isSiteColor("gradient:sideways:#ffd43b")).toBe(false);
    expect(isSiteColor("gradient:vertical:")).toBe(false);
    expect(isSiteColor("gradient:vertical:#ffd43b,rouge")).toBe(false);
    expect(parseGradient(value)).toEqual({ direction: "horizontal", colors: ["#ffd43b", "#1c2f7c", "#ff9ecb"] });
    const directions = { diagonal: "to bottom right", horizontal: "to right", antidiagonal: "to bottom left", vertical: "to bottom" };
    for (const [direction, css] of Object.entries(directions)) {
      expect(buildPalette(`gradient:${direction}:#ffd43b,#1c2f7c`, "light").variables["--page-bg"].startsWith(`linear-gradient(${css}, `)).toBe(true);
    }
    for (const theme of THEMES) {
      const { variables, dark } = buildPalette(value, theme);
      expect(dark).toBe(theme === "dark");
      const [, stopsText] = /^linear-gradient\(to right, (.+)\)$/.exec(variables["--page-bg"])!;
      const stops = stopsText.split(", ");
      expect(stops).toHaveLength(3);
      expect(variables["--page"]).toBe(stops[0]);
      for (const stop of stops) {
        expect(contrast(variables["--page-text"], stop), `${theme} ${stop}`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(variables["--page-muted"], stop), `${theme} ${stop}`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(variables["--page-heading"], stop), `${theme} ${stop}`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(variables["--page-accent"], stop), `${theme} ${stop}`).toBeGreaterThanOrEqual(3);
      }
      // The buttons take every colour too.
      expect(variables["--accent-fill"]).toMatch(/^linear-gradient\(to right, #[0-9a-f]{6}, #[0-9a-f]{6}, #[0-9a-f]{6}\)$/);
    }
    // The rainbow brings all its colours in a row; alone, it is the rainbow of the site in another direction.
    for (const theme of THEMES) {
      const mixed = buildPalette("gradient:vertical:#1c2f7c,rainbow,#000000", theme).variables;
      const stops = /^linear-gradient\(to bottom, (.+)\)$/.exec(mixed["--page-bg"])![1].split(", ");
      expect(stops).toHaveLength(8);
      for (const stop of stops) expect(contrast(mixed["--page-text"], stop), `${theme} ${stop}`).toBeGreaterThanOrEqual(4.5);
      const alone = buildPalette("gradient:horizontal:rainbow", theme).variables;
      const usual = buildPalette(RAINBOW, theme).variables;
      expect(alone["--page-bg"]).toBe(usual["--page-bg"].replace("120deg", "to right"));
      expect(alone["--heading"]).toBe(usual["--heading"]);
    }
    expect(isSiteColor("gradient:diagonal:rainbow,#ffd43b")).toBe(true);
    // One colour of a gradient looks like that colour alone.
    expect(buildPalette("gradient:vertical:#7a2fc2", "dark")).toEqual(buildPalette("#7a2fc2", "dark"));
  });

  it("paints the rainbow as a gradient behind readable panels", () => {
    for (const theme of THEMES) {
      const { variables, dark } = buildPalette(RAINBOW, theme);
      expect(variables["--page-bg"]).toMatch(/gradient/);
      expect(variables["--page"]).toMatch(/^#[0-9a-f]{6}$/);
      expect(dark).toBe(theme === "dark");
    }
  });

  it("brings the rainbow back to red in the bottom right corner, and writes in lighter reds than the default colour", () => {
    const isRed = (color: string) => {
      const { c, h } = hexToOklch(color);
      const hue = (h + 360) % 360;
      return c > 0.03 && (hue < 45 || hue > 345);
    };
    for (const theme of THEMES) {
      const rainbow = buildPalette(RAINBOW, theme).variables;
      const usual = buildPalette(DEFAULT_SITE_COLOR, theme).variables;
      // The gradient runs from the top left corner to the bottom right one: its last colour is the one of that corner.
      const [, angle, colours] = /^linear-gradient\((\d+)deg, (.+)\)$/.exec(rainbow["--page-bg"])!;
      expect(Number(angle)).toBeGreaterThan(90);
      expect(Number(angle)).toBeLessThan(180);
      const stops = colours.split(", ").map((stop) => stop.split(" ")[0]);
      expect(isRed(stops[stops.length - 1]), `${theme} ${stops[stops.length - 1]}`).toBe(true);
      // Still a rainbow: the other colours come before it.
      expect(stops.filter((stop) => !isRed(stop)).length).toBeGreaterThanOrEqual(5);

      // Titles, links and buttons are red, on the panels and on the page.
      for (const name of ["--heading", "--accent", "--accent-hover", "--page-heading", "--page-accent"]) {
        expect(isRed(rainbow[name]), `${theme} ${name}`).toBe(true);
      }
      // On the panels, lighter reds than the ones of the default colour.
      for (const name of ["--heading", "--accent"]) {
        expect(hexToOklch(rainbow[name]).l, `${theme} ${name}`).toBeGreaterThan(hexToOklch(usual[name]).l);
      }
      // What is written straight on the page stays readable over every colour of the gradient.
      for (const stop of stops) {
        expect(contrast(rainbow["--page-text"], stop), `${theme} ${stop}`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(rainbow["--page-muted"], stop), `${theme} ${stop}`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(rainbow["--page-heading"], stop), `${theme} ${stop}`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(rainbow["--page-accent"], stop), `${theme} ${stop}`).toBeGreaterThanOrEqual(3);
      }
    }
    // In the light theme, the titles written on the page are lighter than the default ones too.
    const light = buildPalette(RAINBOW, "light").variables;
    const usualLight = buildPalette(DEFAULT_SITE_COLOR, "light").variables;
    expect(hexToOklch(light["--page-heading"]).l).toBeGreaterThan(hexToOklch(usualLight["--page-heading"]).l);
    expect(hexToOklch(light["--page-accent"]).l).toBeGreaterThan(hexToOklch(usualLight["--page-accent"]).l);
  });

  it("converts colours to OKLCH and back", () => {
    for (const { value } of plainColors) expect(oklchToHex(hexToOklch(value))).toBe(value);
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
  });
});
