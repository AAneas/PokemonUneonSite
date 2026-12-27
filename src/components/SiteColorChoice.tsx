import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { gradientOrder, hexToHsv, hsvToHex, moveSiteColor, pickSiteColor, previewOf } from "../colorChoice";
import { buildPalette, contrast, parseGradient, RAINBOW, SITE_COLORS, type GradientDirection } from "../palette";
import { currentSiteColor, previewSiteColor, setSiteColor, useSiteColor, useTheme } from "../theme";

/** As the page of the rainbow: every colour from the top left, and red again at the bottom right. */
const RAINBOW_SWATCH = "linear-gradient(135deg, #e53935, #fb8c00, #fdd835, #43a047, #1e88e5, #8e24aa, #e53935)";
/** How long a press lasts before it adds the colour to a gradient, from the top edge to the bottom one. */
export const LONG_PRESS_MS = 500;
/** A press that moves further than this is not a long press any more. */
const LONG_PRESS_SLOP = 8;
/** How long the pointer stays on a colour before the site shows it, and off it before the site shows its own again. */
export const PREVIEW_DELAY_MS = 250;
const GRADIENT_HINT = "\nCtrl + clic, Maj + clic, clic droit ou appui long : dégradé";

interface Point {
  clientX: number;
  clientY: number;
}

type Pick = (color: string, direction: GradientDirection | null) => void;

function isHex(value: string): boolean {
  return /^#[0-9a-f]{6}$/i.test(value);
}

/** The number written on a colour: white or dark, whichever reads best on it (white, outlined, on the rainbow). */
function numberColor(color: string): string {
  if (!isHex(color)) return "#ffffff";
  return contrast("#ffffff", color) >= contrast("#1a1a1a", color) ? "#ffffff" : "#1a1a1a";
}

/** The pipette of the browser (Edge, Chrome, Opera); absent elsewhere, and then so is its button. */
type EyeDropperClass = new () => { open(): Promise<{ sRGBHex: string }> };
const eyeDropper = (): EyeDropperClass | undefined => (globalThis as { EyeDropper?: EyeDropperClass }).EyeDropper;
/** Stands for the colour under the pipette, until the browser gives it. */
const PIPETTE = "pipette";

/** The colour the pipette gives, "#rrggbb" or "rgb(r, g, b)" depending on the browser, as "#rrggbb". */
export function pickedHex(value: string): string | null {
  if (isHex(value)) return value.toLowerCase();
  const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(value);
  if (!rgb) return null;
  return "#" + rgb.slice(1, 4).map((part) => Math.min(255, Number(part)).toString(16).padStart(2, "0")).join("");
}

function hueDistance(first: number, second: number): number {
  const distance = Math.abs(first - second) % 360;
  return Math.min(distance, 360 - distance);
}

/**
 * The gestures on a colour: a plain click chooses it alone; Ctrl (or ⌘) + click, Shift + click, right click and a
 * long press (mouse or finger) add it to a gradient, each in its own direction (src/colorChoice.ts).
 */
function useGestures() {
  const press = useRef<{ timer: number; x: number; y: number } | null>(null);
  /** The click that ends a long press must not choose the colour alone afterwards. */
  const longPressed = useRef(false);
  /** A long press on a touch screen also opens the context menu: that is not a right click. */
  const touch = useRef(false);
  const stop = () => {
    if (press.current) window.clearTimeout(press.current.timer);
    press.current = null;
  };
  useEffect(() => stop, []);

  return (colorAt: (point: Point) => string | null, pick: Pick) => ({
    onPointerDown(event: PointerEvent) {
      stop();
      longPressed.current = false;
      touch.current = event.pointerType === "touch";
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const point = { clientX: event.clientX, clientY: event.clientY };
      const timer = window.setTimeout(() => {
        press.current = null;
        const color = colorAt(point);
        if (!color) return;
        longPressed.current = true;
        pick(color, "vertical");
      }, LONG_PRESS_MS);
      press.current = { timer, x: event.clientX, y: event.clientY };
    },
    onPointerMove(event: PointerEvent) {
      if (press.current && Math.hypot(event.clientX - press.current.x, event.clientY - press.current.y) > LONG_PRESS_SLOP) stop();
    },
    onPointerUp: stop,
    onPointerCancel: stop,
    onClick(event: MouseEvent) {
      if (longPressed.current) {
        longPressed.current = false;
        return;
      }
      const color = colorAt(event);
      if (color) pick(color, event.ctrlKey || event.metaKey ? "diagonal" : event.shiftKey ? "horizontal" : null);
    },
    onContextMenu(event: MouseEvent) {
      event.preventDefault();
      if (longPressed.current || touch.current) return;
      const color = colorAt(event);
      if (color) pick(color, "antidiagonal");
    },
    onKeyDown() {
      longPressed.current = false;
    },
  });
}

/**
 * The colours of the menu 🎨: the listed ones as circles, the rainbow, and "+" which opens the free choice among all
 * colours (a square of shades under a hue slider, and the code of the colour). A plain click chooses one colour; the
 * other gestures make a gradient of several, numbered in the order of the clicks (src/colorChoice.ts). The pointer
 * over a colour shows the site with it, added to the gradient when one is being made.
 */
export function SiteColorChoice() {
  const color = useSiteColor();
  const theme = useTheme();
  const gradient = parseGradient(color);
  const plain = isHex(color);
  const plainCustom = plain && !SITE_COLORS.some(({ value }) => value === color);
  const [hovered, setHovered] = useState<string | null>(null);
  const [customOpen, setCustomOpen] = useState(false);
  const [hue, setHue] = useState(() => {
    const shown = gradient ? gradient.colors.filter(isHex).pop() : plain ? color : undefined;
    return shown ? Math.round(hexToHsv(shown).h) : 0;
  });
  const [code, setCode] = useState(plainCustom ? color : "");
  /** A round of the square being dragged: the colour under it, shown on the site until it is let go. */
  const [dragged, setDragged] = useState<{ index: number; color: string } | null>(null);
  const drag = useRef<{ index: number; x: number; y: number; color: string | null } | null>(null);
  const dotTouch = useRef(false);
  const field = useRef<HTMLDivElement>(null);
  const gestures = useGestures();

  // The colour under the pointer shows on the site only once the pointer stays a moment, and goes the same way: no
  // flash of colours while passing over the circles. A click shows its colour at once.
  const hoverCandidate = hovered === null ? null : previewOf(color, hovered);
  const [hoverShown, setHoverShown] = useState<string | null>(null);
  const shownFor = useRef(color);
  useEffect(() => {
    if (shownFor.current !== color) {
      shownFor.current = color;
      setHoverShown(hoverCandidate);
      return;
    }
    const timer = window.setTimeout(() => setHoverShown(hoverCandidate), PREVIEW_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [color, hoverCandidate]);

  // A round dragged shows its colour at once, following the pointer; the colour hovered fades in and out.
  const moved = dragged ? moveSiteColor(color, dragged.index, dragged.color) : null;
  const dragging = moved !== null;
  const candidate = dragging ? (moved === color ? null : moved) : hoverShown;
  useEffect(() => previewSiteColor(candidate, !dragging), [candidate, dragging]);
  // The menu closed: the site fades back to the colour chosen.
  useEffect(() => () => previewSiteColor(null, true), []);

  /** The colour in use is read again: a long press ends after the colour may have changed. */
  const choose: Pick = (picked, direction) => setSiteColor(pickSiteColor(currentSiteColor(), picked, direction));
  const chooseCustom: Pick = (picked, direction) => {
    setCode(picked);
    choose(picked, direction);
  };

  const ring = (value: string): CSSProperties => ({ borderColor: buildPalette(value, theme).variables["--line"] });

  function squareAt({ clientX, clientY }: Point): string | null {
    const box = field.current?.getBoundingClientRect();
    if (!box || box.width <= 0 || box.height <= 0) return null;
    const share = (value: number) => Math.min(1, Math.max(0, value));
    return hsvToHex({ h: hue, s: share((clientX - box.left) / box.width), v: 1 - share((clientY - box.top) / box.height) });
  }

  function typed(value: string) {
    setCode(value);
    if (!isHex(value)) return;
    const { h, s, v } = hexToHsv(value.toLowerCase());
    if (s > 0.02 && v > 0.02) setHue(Math.round(h));
  }

  function typedKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    if (isHex(code)) chooseCustom(code.toLowerCase(), event.ctrlKey || event.metaKey ? "diagonal" : event.shiftKey ? "horizontal" : null);
  }

  // The chosen colours of the hue shown, as rounds on the square; those of another hue wait for it to come back.
  const dots = (gradient ? gradient.colors : plain ? [color] : [])
    .map((value, index) => ({ value, index, order: gradient ? index + 1 : 0 }))
    .filter(({ value }) => isHex(value))
    .map((dot) => {
      const at = dragged?.index === dot.index ? dragged.color : dot.value;
      return { ...dot, at, ...hexToHsv(at) };
    })
    .filter(({ h, s, v }) => s < 0.02 || v < 0.02 || hueDistance(h, hue) < 2);

  /** A round held down and moved takes the colour where it is let go; the other gestures on it take it out. */
  const dotHandlers = (index: number, value: string) => ({
    onPointerDown(event: PointerEvent<HTMLSpanElement>) {
      event.stopPropagation();
      dotTouch.current = event.pointerType === "touch";
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.currentTarget.setPointerCapture?.(event.pointerId);
      drag.current = { index, x: event.clientX, y: event.clientY, color: null };
    },
    onPointerMove(event: PointerEvent<HTMLSpanElement>) {
      event.stopPropagation();
      const current = drag.current;
      if (!current || current.index !== index) return;
      if (current.color === null && Math.hypot(event.clientX - current.x, event.clientY - current.y) < 3) return;
      current.color = squareAt(event) ?? current.color;
      if (current.color) setDragged({ index, color: current.color });
    },
    onPointerUp(event: PointerEvent<HTMLSpanElement>) {
      event.stopPropagation();
      const current = drag.current;
      drag.current = null;
      setDragged(null);
      if (current?.index !== index || !current.color) return;
      setCode(current.color);
      setSiteColor(moveSiteColor(currentSiteColor(), index, current.color));
    },
    onPointerCancel() {
      drag.current = null;
      setDragged(null);
    },
    onClick(event: MouseEvent) {
      event.stopPropagation();
      if (event.ctrlKey || event.metaKey) choose(value, "diagonal");
      else if (event.shiftKey) choose(value, "horizontal");
    },
    onContextMenu(event: MouseEvent) {
      event.preventDefault();
      event.stopPropagation();
      if (!dotTouch.current) choose(value, "antidiagonal");
    },
  });
  const squareGestures = gestures(squareAt, chooseCustom);

  /**
   * The pipette: the next click on the page gives the colour of its pixel. The browser shows it, with a round
   * magnifier and the pixel aimed at in a square; Escape gives up. Its gesture says what the colour becomes: a plain
   * click alone, the others in a gradient, as on the circles.
   */
  function pipette(direction: GradientDirection | null) {
    const Dropper = eyeDropper();
    if (!Dropper) return;
    new Dropper().open().then(
      ({ sRGBHex }) => {
        const picked = pickedHex(sRGBHex);
        if (!picked) return;
        const { h, s, v } = hexToHsv(picked);
        if (s > 0.02 && v > 0.02) setHue(Math.round(h));
        chooseCustom(picked, direction);
      },
      () => {
        // Escape, or the page left: nothing chosen.
      },
    );
  }
  const pipetteHandlers = gestures(() => PIPETTE, (_, direction) => pipette(direction));

  return (
    <div className="color-choices">
      <div className="color-swatches" role="group" aria-label="Couleur du site">
        {SITE_COLORS.map(({ id, label, value }) => {
          const order = gradientOrder(color, value);
          return (
            <button
              key={id}
              type="button"
              className="color-swatch"
              aria-label={order ? `${label} (${order})` : label}
              aria-pressed={value === color || order > 0}
              title={label + GRADIENT_HINT}
              style={{ background: value === RAINBOW ? RAINBOW_SWATCH : value, ...ring(value) }}
              {...gestures(() => value, choose)}
              onPointerEnter={() => setHovered(value)}
              onPointerLeave={() => setHovered(null)}
            >
              {order > 0 && <span className="color-order" data-rainbow={value === RAINBOW || undefined} style={{ color: numberColor(value) }}>{order}</span>}
            </button>
          );
        })}
        <button
          type="button"
          className="color-swatch color-custom"
          data-current={plainCustom || undefined}
          data-open={customOpen || undefined}
          aria-label="Couleur personnalisée"
          aria-expanded={customOpen}
          title={customOpen ? "Fermer la couleur personnalisée" : "Couleur personnalisée"}
          style={plainCustom ? { background: color, ...ring(color) } : undefined}
          onClick={() => setCustomOpen((current) => !current)}
        >
          <span aria-hidden="true" style={plainCustom ? { color: numberColor(color) } : undefined}>{customOpen ? "−" : "+"}</span>
        </button>
      </div>
      {customOpen && (
        <div className="color-custom-panel" role="group" aria-label="Couleur personnalisée">
          {/* The square is for the pointer; the code below gives the same choice from the keyboard. */}
          <div
            ref={field}
            className="color-field"
            aria-hidden="true"
            style={{ "--hue": hue } as CSSProperties}
            {...squareGestures}
            onPointerMove={(event) => {
              squareGestures.onPointerMove(event);
              setHovered(squareAt(event));
            }}
            onPointerLeave={() => setHovered(null)}
          >
            {dots.map(({ value, index, at, order, s, v }) => (
              <span
                key={value}
                className="color-dot"
                data-dragged={dragged?.index === index || undefined}
                title="Glisser pour changer cette couleur"
                style={{ left: `${s * 100}%`, top: `${(1 - v) * 100}%`, background: at, color: numberColor(at) }}
                {...dotHandlers(index, value)}
              >
                {order || ""}
              </span>
            ))}
          </div>
          <input
            type="range"
            className="color-hue"
            min={0}
            max={359}
            value={hue}
            aria-label="Teinte"
            aria-valuetext={`${hue}°`}
            onChange={(event) => setHue(Number(event.target.value))}
          />
          <div className="color-code-row">
            <input
              type="text"
              className="color-code"
              aria-label="Code de la couleur personnalisée"
              placeholder="#rrggbb"
              maxLength={7}
              spellCheck={false}
              value={code}
              onChange={(event) => typed(event.target.value.trim())}
              onKeyDown={typedKey}
            />
            {eyeDropper() && (
              <button
                type="button"
                className="color-eyedropper"
                aria-label="Pipette"
                title={"Pipette : la couleur du pixel du prochain clic sur le site" + GRADIENT_HINT}
                {...pipetteHandlers}
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m2 22 1-1h3l9-9" /><path d="M3 21v-3l9-9" /><path d="m15 6 3.4-3.4a2.1 2.1 0 1 1 3 3L18 9l.4.4a2.1 2.1 0 1 1-3 3l-3.8-3.8a2.1 2.1 0 1 1 3-3l.4.4Z" /></svg>
              </button>
            )}
          </div>
          <div className="color-help">
            <p><b>Dégradé</b> : plusieurs couleurs, numérotées dans l'ordre des clics, dans le sens de la flèche ; l'arc-en-ciel aussi :</p>
            <ul>
              <li><kbd>Ctrl</kbd> + clic ↘</li>
              <li><kbd>Maj</kbd> + clic →</li>
              <li>clic droit ↙</li>
              <li>appui long ↓</li>
            </ul>
            <p>Un simple clic : une seule couleur. Le même geste sur un numéro le retire ; un rond numéroté se fait glisser.</p>
          </div>
        </div>
      )}
    </div>
  );
}
