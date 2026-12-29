/**
 * Colours of the site. One colour chosen by the user gives every shade of the interface: page, panels, lists,
 * fields, borders, texts and buttons. The light or dark theme only makes these shades lighter or darker.
 * The texts are always readable: their contrast with what is behind them is checked, and fixed when too low.
 */

export type Theme = "light" | "dark";

export interface SiteColor {
  id: string;
  label: string;
  /** A "#rrggbb" colour, or RAINBOW. */
  value: string;
}

export const RAINBOW = "rainbow";

/** The palette offered to the user; the first one is the colour of the site before any choice. */
export const SITE_COLORS: SiteColor[] = [
  { id: "rouge-pale", label: "Rouge pâle", value: "#fff3f1" },
  { id: "rouge-vif", label: "Rouge vif", value: "#dc2626" },
  { id: "bordeaux", label: "Rouge bordeaux", value: "#6d071a" },
  { id: "rose-bonbon", label: "Rose bonbon", value: "#ff9ecb" },
  { id: "fuchsia", label: "Rose fuchsia vif", value: "#e6188f" },
  { id: "violet", label: "Violet", value: "#7a2fc2" },
  { id: "mauve", label: "Mauve", value: "#c79be0" },
  { id: "bleu-fonce", label: "Bleu foncé", value: "#1c2f7c" },
  { id: "cyan", label: "Cyan", value: "#35cde6" },
  { id: "vert", label: "Vert", value: "#23893f" },
  { id: "jaune", label: "Jaune", value: "#ffd43b" },
  { id: "orange", label: "Orange", value: "#ff922b" },
  { id: "marron", label: "Marron", value: "#7b4a25" },
  { id: "blanc", label: "Blanc", value: "#ffffff" },
  { id: "noir", label: "Noir", value: "#0d0d0d" },
  { id: "gris", label: "Gris", value: "#9a9a9a" },
  { id: "arc-en-ciel", label: "Arc-en-ciel", value: RAINBOW },
];

export const DEFAULT_SITE_COLOR = SITE_COLORS[0].value;

/**
 * The four ways a gradient of the user's colours crosses the page, each given by a gesture of the menu 🎨
 * (src/components/SiteColorChoice.tsx), with its CSS direction.
 */
export const GRADIENT_DIRECTIONS = {
  /** Ctrl + click: from the top left corner to the bottom right one. */
  diagonal: "to bottom right",
  /** Shift + click: from the left edge to the right one. */
  horizontal: "to right",
  /** Right click: from the top right corner to the bottom left one. */
  antidiagonal: "to bottom left",
  /** Long press: from the top edge to the bottom one. */
  vertical: "to bottom",
} as const;

export type GradientDirection = keyof typeof GRADIENT_DIRECTIONS;

/**
 * A gradient of the site: its colours ("#rrggbb", or RAINBOW for all the colours of the rainbow in a row), in the order
 * they were picked. One colour alone is still one: the rainbow alone then goes in the direction of the gradient.
 */
export interface SiteGradient {
  direction: GradientDirection;
  colors: string[];
}

export const MAX_GRADIENT_COLORS = 12;
const GRADIENT_PATTERN = /^gradient:(diagonal|horizontal|antidiagonal|vertical):((?:#[0-9a-f]{6}|rainbow)(?:,(?:#[0-9a-f]{6}|rainbow))*)$/i;

/** The gradient written in `value` ("gradient:<direction>:#rrggbb,rainbow,#rrggbb…"), or null for anything else. */
export function parseGradient(value: unknown): SiteGradient | null {
  if (typeof value !== "string") return null;
  const match = GRADIENT_PATTERN.exec(value);
  if (!match) return null;
  const colors = match[2].toLowerCase().split(",");
  return colors.length <= MAX_GRADIENT_COLORS ? { direction: match[1] as GradientDirection, colors } : null;
}

/** How a gradient is kept, as the colour of the site. */
export function gradientValue({ direction, colors }: SiteGradient): string {
  return `gradient:${direction}:${colors.map((color) => color.toLowerCase()).join(",")}`;
}

function isHexColor(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
}

/** A colour of the site: "#rrggbb", RAINBOW or a gradient (see parseGradient). */
export function isSiteColor(value: unknown): value is string {
  return value === RAINBOW || isHexColor(value) || parseGradient(value) !== null;
}

export interface Palette {
  /** CSS custom properties, set on the root element. */
  variables: Record<string, string>;
  /** True when the texts are light on dark surfaces: browser widgets must follow. */
  dark: boolean;
}

interface Oklch { l: number; c: number; h: number }
type Rgb = [number, number, number];

function toLinear(channel: number): number {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function fromLinear(value: number): number {
  return value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055;
}

function parseHex(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function toHex([red, green, blue]: Rgb): string {
  return `#${[red, green, blue].map((channel) => Math.round(channel).toString(16).padStart(2, "0")).join("")}`;
}

export function hexToOklch(hex: string): Oklch {
  const [red, green, blue] = parseHex(hex).map(toLinear);
  const l = Math.cbrt(0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue);
  const m = Math.cbrt(0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue);
  const s = Math.cbrt(0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue);
  const lightness = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const b = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { l: lightness, c: Math.hypot(a, b), h: (Math.atan2(b, a) * 180) / Math.PI };
}

/** The sRGB channels of a colour, each between 0 and 1 when the screen can show it. */
function oklchToLinearRgb({ l: lightness, c, h }: Oklch): Rgb {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

function displayable(rgb: Rgb): boolean {
  return rgb.every((channel) => channel >= -0.0005 && channel <= 1.0005);
}

/** The colour as "#rrggbb"; one too vivid for the screen keeps its lightness and hue, and loses saturation. */
export function oklchToHex(color: Oklch): string {
  const lightness = Math.min(1, Math.max(0, color.l));
  let chroma = Math.max(0, color.c);
  if (!displayable(oklchToLinearRgb({ l: lightness, c: chroma, h: color.h }))) {
    let low = 0;
    let high = chroma;
    for (let step = 0; step < 20; step += 1) {
      const middle = (low + high) / 2;
      if (displayable(oklchToLinearRgb({ l: lightness, c: middle, h: color.h }))) low = middle;
      else high = middle;
    }
    chroma = low;
  }
  const rgb = oklchToLinearRgb({ l: lightness, c: chroma, h: color.h });
  return toHex(rgb.map((channel) => Math.min(255, Math.max(0, fromLinear(Math.min(1, Math.max(0, channel))) * 255))) as Rgb);
}

function luminance(hex: string): number {
  const [red, green, blue] = parseHex(hex).map(toLinear);
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** Contrast ratio between two colours, from 1 (same) to 21 (black on white), as defined by WCAG. */
export function contrast(first: string, second: string): number {
  const [light, dark] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

function lowestContrast(color: string, backgrounds: string[]): number {
  return Math.min(...backgrounds.map((background) => contrast(color, background)));
}

/** Moves a colour away from its backgrounds (darker, or lighter) until it reaches the contrast asked for. */
function readable(color: Oklch, backgrounds: string[], minimum: number, lighter: boolean): string {
  let lightness = color.l;
  let hex = oklchToHex(color);
  while (lowestContrast(hex, backgrounds) < minimum && lightness > 0 && lightness < 1) {
    lightness = Math.min(1, Math.max(0, lightness + (lighter ? 0.01 : -0.01)));
    hex = oklchToHex({ ...color, l: lightness });
  }
  return hex;
}

const FIXED_LIGHT = {
  "--error": "#9b3d35", "--error-bg": "#fff1ef", "--success": "#28783a", "--success-bg": "#eff8f0", "--warning": "#8a5a00",
  "--shadow": "rgba(40, 20, 25, .16)",
};
const FIXED_DARK = {
  "--error": "#ffb4ad", "--error-bg": "#3b2020", "--success": "#9fdcaa", "--success-bg": "#1f3324", "--warning": "#f0c070",
  "--shadow": "rgba(0, 0, 0, .45)",
};

/** The page of the rainbow: every colour from the top left corner, and red again in the bottom right one. */
const RAINBOW_PAGE_LIGHT = "linear-gradient(120deg, #ffd6d6, #ffe6c7 16%, #fff7c2 32%, #d6f5d0 48%, #cfe8ff 64%, #e3d6ff 80%, #ffc4bf)";
const RAINBOW_PAGE_DARK = "linear-gradient(120deg, #4a1218, #4a2a0c 16%, #3f3a0a 32%, #12381a 48%, #0f2c4d 64%, #2c1650 80%, #5c1418)";
/** The rainbow within a gradient: its pages (light ones under dark texts, dark ones under light texts), its buttons. */
const RAINBOW_PAGES_LIGHT = ["#ffd6d6", "#ffe6c7", "#fff7c2", "#d6f5d0", "#cfe8ff", "#e3d6ff"];
const RAINBOW_PAGES_DARK = ["#4a1218", "#4a2a0c", "#3f3a0a", "#12381a", "#0f2c4d", "#2c1650"];
const RAINBOW_FILLS_LIGHT = ["#c62828", "#b85c00", "#8f7300", "#2e7d32", "#1565c0", "#6a1b9a"];
const RAINBOW_FILLS_DARK = ["#ff8a80", "#ffb74d", "#fff176", "#81c784", "#64b5f6", "#ce93d8"];

function rainbowPalette(theme: Theme): Palette {
  if (theme === "dark") {
    return {
      dark: true,
      variables: {
        "--page": "#221416",
        // The colours of the rainbow from the top left corner, back to red in the bottom right one.
        "--page-bg": RAINBOW_PAGE_DARK,
        "--page-text": "#f8efed", "--page-muted": "#dccac7", "--page-heading": "#ffd9d4", "--page-accent": "#ffb1a8", "--page-line": "rgba(255, 255, 255, .22)",
        "--panel": "rgba(24, 17, 17, .8)",
        "--field": "rgba(44, 34, 33, .88)",
        "--soft": "#3d2a28",
        "--soft-strong": "#523431",
        "--hover": "#44302d",
        "--line": "#5c4541",
        "--line-strong": "#b0766c",
        "--text": "#f8efed",
        "--muted": "#d5c5c2",
        // Reds, lighter than the ones of the default colour.
        "--heading": "#ffbfb6",
        "--accent": "#ff8f82",
        "--accent-hover": "#ffb1a8",
        "--accent-fill": "linear-gradient(90deg, #ff8a80, #ffb74d, #fff176, #81c784, #64b5f6, #ce93d8)",
        "--on-accent": "#1a1226",
        ...FIXED_DARK,
      },
    };
  }
  return {
    dark: false,
    variables: {
      "--page": "#fff0ee",
      // The colours of the rainbow from the top left corner, back to red in the bottom right one.
      "--page-bg": RAINBOW_PAGE_LIGHT,
      "--page-text": "#33262a", "--page-muted": "#5c4a4d", "--page-heading": "#b01a1a", "--page-accent": "#d32f2f", "--page-line": "rgba(110, 30, 30, .22)",
      "--panel": "rgba(255, 255, 255, .82)",
      "--field": "rgba(255, 255, 255, .95)",
      "--soft": "#ffeeec",
      "--soft-strong": "#ffdcd8",
      "--hover": "#fff6f5",
      "--line": "#ecd6d3",
      "--line-strong": "#e58f85",
      "--text": "#33262a",
      "--muted": "#6b5659",
      // Reds, lighter than the ones of the default colour.
      "--heading": "#b71c1c",
      "--accent": "#d32f2f",
      "--accent-hover": "#b71c1c",
      "--accent-fill": "linear-gradient(90deg, #c62828, #b85c00, #8f7300, #2e7d32, #1565c0, #6a1b9a)",
      "--on-accent": "#ffffff",
      ...FIXED_LIGHT,
    },
  };
}

/**
 * Every colour of the interface, from the colour chosen for the site (a colour, the rainbow or a gradient).
 *
 * The page takes the colour itself (a deep shade of it in the dark theme). Panels, fields and list rows are
 * calm shades of the same hue, light in the light theme and dark in the dark one: long texts and the many
 * colours of the Pokémon (types, artwork, frames) read best on quiet surfaces, and vivid colours tire the eye
 * over large reading areas. The vivid colour comes back in the buttons. Dark surfaces are never pure black,
 * and their accents are less saturated, as usual guidelines for dark themes advise.
 */
export function buildPalette(color: string, theme: Theme): Palette {
  if (color === RAINBOW) return rainbowPalette(theme);
  const gradient = parseGradient(color);
  if (gradient) return gradientPalette(gradient, theme);
  return colorPalette(isHexColor(color) ? color : DEFAULT_SITE_COLOR, theme);
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** What every shade of the site is drawn from: the chosen colour, in the theme in use. */
function seedOf(color: string, theme: Theme) {
  const seed = hexToOklch(color);
  const neutral = seed.c < 0.006;
  const hue = seed.h;
  const dark = theme === "dark";
  const shade = (lightness: number, chroma: number) => oklchToHex({ l: clamp(lightness, 0, 1), c: neutral ? 0 : chroma, h: hue });
  const textFor = (light: boolean) => shade(light ? 0.95 : 0.29, light ? 0.008 : 0.022);
  const pageChroma = dark ? Math.min(seed.c * 0.6, 0.09) : seed.c;
  return { seed, neutral, hue, dark, shade, textFor, pageChroma };
}

type Seed = ReturnType<typeof seedOf>;

/**
 * The page: the colour as chosen, or a deep shade of it. A pure white page gets a touch of grey, so that the panels
 * stand out. Around the middle lightness neither text reads well enough on it: the page then moves away from the
 * text, as little as needed. Light texts first, then dark ones; `steps` tells how far the page had to move.
 */
function pageChoices({ seed, neutral, dark, shade, textFor, pageChroma }: Seed) {
  const chosenLightness = dark ? 0.13 + 0.064 * seed.l : neutral && seed.l > 0.985 ? 0.975 : seed.l;
  return [true, false].map((light) => {
    let lightness = chosenLightness;
    let steps = 0;
    while (steps < 40 && contrast(textFor(light), shade(lightness, pageChroma)) < 4.6) {
      lightness += light ? -0.01 : 0.01;
      steps += 1;
    }
    return { light, lightness, steps, page: shade(lightness, pageChroma) };
  });
}

/**
 * The colours of a gradient as the page of the site. Every colour of it is a page as when chosen alone, all with
 * the same texts, light or dark (the ones that move the pages the least): what is written on the page reads over
 * every part of it. The rainbow brings all its colours in a row, light or dark to suit these texts. Panels, fields,
 * titles and links take the first colour that is not the rainbow; the buttons, the whole gradient. The rainbow alone
 * is the rainbow of the site, in the direction of the gradient.
 */
function gradientPalette({ direction, colors }: SiteGradient, theme: Theme): Palette {
  const css = GRADIENT_DIRECTIONS[direction];
  const plain = colors.filter((color) => color !== RAINBOW);
  if (!plain.length) {
    const rainbow = rainbowPalette(theme);
    const turn = (value: string) => value.replace(/^linear-gradient\(\d+deg, /, `linear-gradient(${css}, `);
    return { ...rainbow, variables: { ...rainbow.variables, "--page-bg": turn(rainbow.variables["--page-bg"]), "--accent-fill": turn(rainbow.variables["--accent-fill"]) } };
  }
  if (colors.length === 1) return colorPalette(colors[0], theme);
  const choices = new Map(plain.map((color) => [color, pageChoices(seedOf(color, theme))]));
  const moves = (index: number) => [...choices.values()].reduce((sum, choice) => sum + choice[index].steps, 0);
  const side = moves(1) < moves(0) ? 1 : 0;
  const rainbowPages = side === 1 ? RAINBOW_PAGES_LIGHT : RAINBOW_PAGES_DARK;
  const pages = colors.flatMap((color) => (color === RAINBOW ? rainbowPages : [choices.get(color)![side].page]));
  const base = colorPalette(plain[0], theme, { choice: choices.get(plain[0])![side], pages });
  // Each colour fills the buttons as when chosen alone; their text is the one that reads best on all of them.
  const rainbowFills = theme === "dark" ? RAINBOW_FILLS_DARK : RAINBOW_FILLS_LIGHT;
  const fills = colors.flatMap((color) => (color === RAINBOW ? rainbowFills : [colorPalette(color, theme).variables["--accent-fill"]]));
  const darkOnAccent = seedOf(plain[0], theme).shade(0.2, 0.02);
  const worst = (text: string) => Math.min(...fills.map((fill) => contrast(text, fill)));
  return {
    dark: base.dark,
    variables: {
      ...base.variables,
      "--page-bg": `linear-gradient(${css}, ${pages.join(", ")})`,
      "--accent-fill": `linear-gradient(${css}, ${fills.join(", ")})`,
      "--on-accent": worst("#ffffff") >= worst(darkOnAccent) ? "#ffffff" : darkOnAccent,
    },
  };
}

/**
 * The palette of one colour. Within a gradient, `within` gives the page chosen for this colour and every page of
 * the gradient, which what is written on the page must read over.
 */
function colorPalette(color: string, theme: Theme, within?: { choice: ReturnType<typeof pageChoices>[number]; pages: string[] }): Palette {
  const seedTools = seedOf(color, theme);
  const { seed, neutral, hue, dark, shade, textFor, pageChroma } = seedTools;
  const choices = within ? [] : pageChoices(seedTools);
  const { light: pageLight, lightness: pageLightness, page } = within?.choice ?? (choices[1].steps < choices[0].steps ? choices[1] : choices[0]);
  const pages = within?.pages ?? [page];

  // The reading surfaces. A very light page keeps its own colour for them, up to white.
  const paleLight = !dark && pageLightness >= 0.93;
  const surfaceChroma = dark ? Math.min(seed.c * 0.6, 0.05) : paleLight ? seed.c : clamp(seed.c * 0.2, 0.012, 0.03);
  const panelLightness = dark ? pageLightness + 0.035 : Math.max(0.972, Math.min(1, pageLightness + 0.035));
  const fieldLightness = dark ? pageLightness + 0.065 : Math.max(0.99, Math.min(1, pageLightness + 0.065));
  const panel = shade(panelLightness, surfaceChroma);
  const field = shade(fieldLightness, surfaceChroma);
  const text = textFor(dark);
  // Tinted elements (quiet buttons, badges, borders) go from the fields towards the text.
  const towardsText = dark ? 1 : -1;
  const tint = Math.max(surfaceChroma, 0.02);
  const soft = shade(fieldLightness + towardsText * 0.035, tint);
  const softStrong = shade(fieldLightness + towardsText * 0.075, Math.max(tint, 0.035));
  const surfaces = [panel, field];

  const vivid = neutral ? 0 : Math.max(seed.c, seed.l >= 0.9 ? 0.2 : 0.14);
  // Saturated colours vibrate on dark surfaces: the dark theme softens them.
  const accentChroma = dark ? Math.min(vivid, 0.15) : vivid;
  const accent = readable(
    { l: dark ? clamp(fieldLightness + 0.4, 0.62, 0.9) : clamp(fieldLightness - 0.42, 0.27, 0.53), c: accentChroma, h: hue },
    surfaces, 3, dark,
  );
  const accentLightness = hexToOklch(accent).l;
  // Buttons take the colour of the page itself when it stands out from the panels.
  const accentFill = !dark && !paleLight && contrast(page, panel) >= 3 ? page : accent;
  const darkOnAccent = shade(0.2, 0.02);
  const onAccent = contrast("#ffffff", accentFill) >= contrast(darkOnAccent, accentFill) ? "#ffffff" : darkOnAccent;
  const headingStart = (light: boolean) => ({ l: light ? 0.8 : 0.41, c: light ? Math.min(vivid * 0.55, 0.11) : vivid * 0.8, h: hue });

  return {
    dark,
    variables: {
      "--page": page,
      "--page-bg": page,
      // What sits on the page itself: titles, tabs, labels of the filters.
      "--page-text": within
        ? readable({ l: pageLight ? 0.95 : 0.29, c: neutral ? 0 : pageLight ? 0.008 : 0.022, h: hue }, pages, 4.5, pageLight)
        : textFor(pageLight),
      "--page-muted": readable({ l: pageLight ? 0.84 : 0.5, c: neutral ? 0 : pageLight ? 0.012 : 0.03, h: hue }, pages, 4.5, pageLight),
      "--page-heading": pageLight
        ? readable({ l: 0.97, c: neutral ? 0 : 0.02, h: hue }, pages, 4.5, true)
        : readable(headingStart(false), pages, 4.5, false),
      "--page-accent": readable({ l: pageLight ? 0.9 : 0.53, c: pageLight ? Math.min(vivid, 0.08) : vivid, h: hue }, pages, 3, pageLight),
      "--page-line": shade(pageLightness + (pageLight ? 0.1 : -0.08), Math.max(pageChroma * 0.8, neutral ? 0 : 0.02)),
      "--panel": panel,
      "--field": field,
      "--soft": soft,
      "--soft-strong": softStrong,
      "--hover": shade(fieldLightness + towardsText * (dark ? 0.045 : 0.02), tint),
      "--line": shade(fieldLightness + towardsText * 0.105, tint),
      "--line-strong": shade(fieldLightness + towardsText * 0.27, Math.max(tint, accentChroma * 0.45)),
      "--text": text,
      "--muted": readable({ l: dark ? 0.82 : 0.5, c: neutral ? 0 : dark ? 0.012 : 0.03, h: hue }, [...surfaces, soft], 4.5, dark),
      // Headings are also the text of the quiet buttons and of the badges.
      "--heading": readable(headingStart(dark), [...surfaces, soft, softStrong], 4.5, dark),
      "--accent": accent,
      "--accent-hover": oklchToHex({ l: accentLightness + (dark ? 0.07 : -0.12), c: accentChroma * 0.85, h: hue }),
      "--accent-fill": accentFill,
      "--on-accent": onAccent,
      ...(dark ? FIXED_DARK : FIXED_LIGHT),
    },
  };
}
