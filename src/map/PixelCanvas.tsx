import { memo, useLayoutEffect, useMemo, useRef } from "react";
import type { SeasonLetter } from "../data/seasonForms";
import type { ZoneMap } from "../domain/map/zoneMap";
import { paintMap, type Pixels } from "./paint";

/** A page without canvas (the tests) shows none: nothing is painted for it. */
const canPaint = () => typeof CanvasRenderingContext2D !== "undefined";

/** Pixels on the page, as large as the stylesheet wants; a drawing only: what it shows is told beside it. */
export function PixelCanvas({ pixels, className }: { pixels: Pixels | null; className?: string }) {
  const node = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    if (!pixels || !canPaint()) return;
    node.current?.getContext("2d")?.putImageData(new ImageData(new Uint8ClampedArray(pixels.data.buffer), pixels.width, pixels.height), 0, 0);
  }, [pixels]);
  return <canvas ref={node} className={className} width={pixels?.width} height={pixels?.height} aria-hidden="true" />;
}

/** The ground of a zone and its buildings, painted again only when the map or the season changes. */
export const MapGround = memo(function MapGround({ map, season }: { map: ZoneMap; season: SeasonLetter }) {
  const pixels = useMemo(() => (canPaint() ? paintMap(map, season) : null), [map, season]);
  return <PixelCanvas pixels={pixels} className="terrain-canvas" />;
});
