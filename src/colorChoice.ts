import { GRADIENT_DIRECTIONS, gradientValue, MAX_GRADIENT_COLORS, parseGradient, type GradientDirection } from "./palette";

/**
 * What a click on a colour of the menu 🎨 makes of the colour of the site (src/components/SiteColorChoice.tsx).
 *
 * A plain click chooses that colour alone. The other gestures (Ctrl + click, Shift + click, right click, long press)
 * pick colours one after the other for a gradient, numbered 1, 2… in the order of the clicks; each gives the
 * direction of the gradient. The same gesture on a colour already numbered takes it out. A gradient of one colour
 * looks like that colour alone, but keeps its number. The rainbow takes its place in a gradient as any colour, all
 * its colours in a row; alone in a gradient, it goes in the direction of the gesture.
 */
export function pickSiteColor(current: string, picked: string, direction: GradientDirection | null): string {
  if (direction === null) return picked;
  const gradient = parseGradient(current);
  if (!gradient) return gradientValue({ direction, colors: [picked] });
  const colors = gradient.colors.includes(picked)
    ? gradient.colors.filter((color) => color !== picked)
    : [...gradient.colors, picked].slice(0, MAX_GRADIENT_COLORS);
  return colors.length ? gradientValue({ direction, colors }) : picked;
}

/**
 * The colour of the site once the colour number `index` of it (from 0) is moved to `color` on the square of shades:
 * the colour alone when it is not a gradient. Unchanged when the gradient already has that colour elsewhere.
 */
export function moveSiteColor(current: string, index: number, color: string): string {
  const gradient = parseGradient(current);
  if (!gradient) return color;
  if (gradient.colors.some((value, other) => other !== index && value === color)) return current;
  return gradientValue({ ...gradient, colors: gradient.colors.map((value, other) => (other === index ? color : value)) });
}

/**
 * What the site looks like with the colour under the pointer: added to the gradient being made when there is one,
 * alone otherwise. Null when it would not change (a colour already numbered, the colour in use, a full gradient).
 */
export function previewOf(current: string, hovered: string): string | null {
  const gradient = parseGradient(current);
  if (gradient) {
    if (gradient.colors.includes(hovered) || gradient.colors.length >= MAX_GRADIENT_COLORS) return null;
    return gradientValue({ ...gradient, colors: [...gradient.colors, hovered] });
  }
  return hovered === current ? null : hovered;
}

/** The number of `color` in the gradient in use, from 1; 0 when it is not part of it. */
export function gradientOrder(current: string, color: string): number {
  return (parseGradient(current)?.colors.indexOf(color) ?? -1) + 1;
}

/**
 * A colour of the site drawn at random (the dice of the menu 🎨): one time out of two a gradient of 2 to 4 colours,
 * in one of the four directions, otherwise one colour. Never too grey nor too dark, so that it shows.
 */
export function randomSiteColor(random: () => number = Math.random): string {
  const color = () => hsvToHex({ h: Math.floor(random() * 360), s: 0.3 + random() * 0.7, v: 0.35 + random() * 0.65 });
  if (random() < 0.5) return color();
  const directions = Object.keys(GRADIENT_DIRECTIONS) as GradientDirection[];
  const direction = directions[Math.min(directions.length - 1, Math.floor(random() * directions.length))];
  const count = 2 + Math.min(2, Math.floor(random() * 3));
  return gradientValue({ direction, colors: Array.from({ length: count }, color) });
}

/** Hue (0 to 360), saturation and value (0 to 1): the free choice of a colour, as a square under a hue slider. */
export interface Hsv {
  h: number;
  s: number;
  v: number;
}

export function hsvToHex({ h, s, v }: Hsv): string {
  const channel = (n: number) => {
    const k = (n + h / 60) % 6;
    return Math.round((v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255);
  };
  return `#${[channel(5), channel(3), channel(1)].map((value) => value.toString(16).padStart(2, "0")).join("")}`;
}

export function hexToHsv(hex: string): Hsv {
  const value = Number.parseInt(hex.slice(1), 16);
  const [red, green, blue] = [(value >> 16) & 255, (value >> 8) & 255, value & 255].map((channel) => channel / 255);
  const max = Math.max(red, green, blue);
  const range = max - Math.min(red, green, blue);
  let h = 0;
  if (range > 0) {
    if (max === red) h = ((green - blue) / range) % 6;
    else if (max === green) h = (blue - red) / range + 2;
    else h = (red - green) / range + 4;
  }
  return { h: (h * 60 + 360) % 360, s: max === 0 ? 0 : range / max, v: max };
}
