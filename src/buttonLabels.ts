import { useEffect } from "react";
import { useUserData } from "./userData";

/**
 * The buttons that are only an emoji (questionnaire 69): in « Libellé » mode, each one is written with its name, the
 * one screen readers already read (its aria-label, else its tooltip). The page marks them as they appear; the CSS
 * writes the name in place of the emoji.
 */

/**
 * Buttons that stay as they are: a switch drawn with its emoji, the small crosses that close or take away, the picture of an
 * object or of a Pokémon that walks about, the signs that add or take one, the hours of the bar of the hour, what stands on a map.
 */
const KEPT = ".theme-switch, .event-toast-close, .phobia-remove, .color-swatch, .bag-emoji, .pc-walker-body, .bag-stepper button, .quantity-step, .clock-point, .clock-offer-no, .terrain-token, .phone-place, .phone-status button";

/** A text without any letter nor digit: an emoji, a sign. */
const NO_WORD = /^[^\p{L}\p{N}]*$/u;

function mark(root: ParentNode): void {
  root.querySelectorAll<HTMLElement>("button, a.profile-link").forEach((element) => {
    if (element.matches(KEPT)) return;
    // The buttons of a table carry its name for screen readers (« Renommer Table de Chen »): written out, the
    // tooltip says the same without it (« Renommer la table »).
    const name = (element.matches(".table-action") && element.getAttribute("title")) || element.getAttribute("aria-label") || element.getAttribute("title");
    const text = (element.textContent ?? "").trim();
    if (name && text && NO_WORD.test(text)) {
      if (element.dataset.label !== name) element.dataset.label = name;
    } else if (element.dataset.label !== undefined) {
      delete element.dataset.label;
    }
  });
}

export function useButtonLabels(): void {
  const { buttonLabels } = useUserData();
  useEffect(() => {
    const root = document.documentElement;
    if (buttonLabels !== "label") {
      delete root.dataset.buttonLabels;
      return;
    }
    root.dataset.buttonLabels = "label";
    mark(document);
    if (typeof MutationObserver === "undefined") return;
    let pending = false;
    const observer = new MutationObserver(() => {
      if (pending) return;
      pending = true;
      // Once per frame at most, whatever the number of changes.
      requestAnimationFrame(() => {
        pending = false;
        mark(document);
      });
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["aria-label", "title"] });
    return () => {
      observer.disconnect();
      delete root.dataset.buttonLabels;
    };
  }, [buttonLabels]);
}
