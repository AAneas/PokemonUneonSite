import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";

/**
 * A small window beside what was clicked on a map: that of the terrain, or that of the region in the Smartphone. It shows whole in what
 * scrolls, takes the focus, and closes with its cross or with Échap. `frame`: what takes the focus back.
 */
export function MapMenu({ name, title, frame, onClose, children, ...look }: {
  name: string;
  title: ReactNode;
  frame: string;
  onClose: () => void;
  children: ReactNode;
  className: string;
  style?: CSSProperties;
  "data-left"?: true;
  "data-up"?: true;
}) {
  const node = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = node.current;
    const around = box?.closest<HTMLElement>(frame);
    box?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    (box?.querySelector<HTMLElement>("button:not(.link-button)") ?? box?.querySelector("button"))?.focus({ preventScroll: true });
    // Closed, the arrows serve again at once.
    return () => { if (!document.activeElement || document.activeElement === document.body) around?.focus({ preventScroll: true }); };
  }, [frame]);
  return (
    <div ref={node} role="group" aria-label={name} {...look} onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); onClose(); } }}>
      <p className="map-menu-title"><strong>{title}</strong><button type="button" className="link-button" aria-label="Fermer" title="Fermer" onClick={onClose}>✕</button></p>
      {children}
    </div>
  );
}
