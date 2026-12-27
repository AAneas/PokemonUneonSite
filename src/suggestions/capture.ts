import type { CaptureContext, SuggestionAttachment } from "../types";
import { HTML_MAX_LENGTH } from "./attachments";

/*
 * The block of HTML of an element designated in the mode of inspection (questionnaire 130): the element as it was at
 * that moment (text typed, boxes ticked, choices of the lists, open details), the page it was on and how the page was
 * shown. A password typed is never taken; nor are scripts, handlers or heavy pictures.
 */

/** What marks the elements of the mode of inspection itself, never taken. */
export const INSPECTOR_ATTRIBUTE = "data-inspector";

/** Writes into the copy what the user changed in the element, which the HTML alone does not keep. */
function copyState(original: Element, copy: Element): void {
  if (original instanceof HTMLInputElement && copy instanceof HTMLInputElement) {
    if (original.type === "password") copy.removeAttribute("value");
    else if (original.type === "checkbox" || original.type === "radio") copy.toggleAttribute("checked", original.checked);
    else if (original.type !== "file") copy.setAttribute("value", original.value);
  } else if (original instanceof HTMLTextAreaElement && copy instanceof HTMLTextAreaElement) {
    copy.textContent = original.value;
  } else if (original instanceof HTMLOptionElement && copy instanceof HTMLOptionElement) {
    copy.toggleAttribute("selected", original.selected);
  } else if (original instanceof HTMLDetailsElement && copy instanceof HTMLDetailsElement) {
    copy.toggleAttribute("open", original.open);
  } else if (original instanceof HTMLDialogElement && copy instanceof HTMLDialogElement) {
    copy.toggleAttribute("open", original.open);
  }
  const children = original.children;
  const copies = copy.children;
  for (let index = 0; index < children.length && index < copies.length; index += 1) copyState(children[index], copies[index]);
}

/** Takes out of the copy what is not to be kept: scripts, handlers, the mode of inspection, heavy pictures. */
function clean(copy: Element): void {
  copy.querySelectorAll(`script, noscript, [${INSPECTOR_ATTRIBUTE}]`).forEach((element) => element.remove());
  for (const element of [copy, ...copy.querySelectorAll("*")]) {
    for (const attribute of [...element.attributes]) {
      const name = attribute.name.toLowerCase();
      if (name.startsWith("on")) element.removeAttribute(attribute.name);
      else if ((name === "src" || name === "href" || name === "srcset") && /^\s*(javascript|data):/i.test(attribute.value)) {
        element.setAttribute(attribute.name, attribute.value.length > 200 || /^\s*javascript:/i.test(attribute.value) ? "about:blank#retire" : attribute.value);
      }
    }
  }
}

/** The HTML of an element, in the state shown, cut to the length kept by the database when it is too long. */
export function serializeElement(element: Element, maxLength = HTML_MAX_LENGTH): string {
  const copy = element.cloneNode(true) as Element;
  copyState(element, copy);
  clean(copy);
  let html = copy.outerHTML;
  if (html.length <= maxLength) return html;
  // First the drawings of the icons, then the end.
  copy.querySelectorAll("svg").forEach((svg) => { svg.innerHTML = ""; });
  html = copy.outerHTML;
  if (html.length <= maxLength) return html;
  const note = `<!-- … coupé : ${html.length - maxLength} caractères de plus -->`;
  return html.slice(0, maxLength - note.length) + note;
}

function headingOf(element: Element): string | null {
  const heading = element.querySelector(":scope > h1, :scope > h2, :scope > h3, :scope > header h1, :scope > header h2, :scope > header h3, :scope > legend");
  const text = heading?.textContent?.replace(/\s+/g, " ").trim();
  return text ? text.slice(0, 80) : null;
}

/** Where the element was: the titles of the page and of the parts around it, the outermost first. */
export function pageOf(element: Element): string {
  const titles: string[] = [];
  for (let current: Element | null = element; current && current !== document.body; current = current.parentElement) {
    const title = headingOf(current);
    if (title && !titles.includes(title)) titles.unshift(title);
  }
  const main = document.querySelector("main h1, h1")?.textContent?.replace(/\s+/g, " ").trim();
  if (main && !titles.includes(main) && !element.closest("[role=dialog]")) titles.unshift(main.slice(0, 80));
  return (titles.length ? titles.slice(-3) : [document.title]).join(" › ");
}

/** How the page was shown: theme, colour, window, language, version of the site, and the root for the preview. */
export function captureContext(): CaptureContext {
  const root = document.documentElement;
  let color: string | undefined;
  try {
    color = localStorage.getItem("pokemon-uneon:color") ?? undefined;
  } catch {
    color = undefined;
  }
  return {
    theme: root.classList.contains("theme-dark") ? "sombre" : "clair",
    color,
    window: `${window.innerWidth}×${window.innerHeight}${window.devicePixelRatio && window.devicePixelRatio !== 1 ? ` (×${window.devicePixelRatio})` : ""}`,
    language: [root.lang, navigator.language].filter(Boolean).join(", ") || undefined,
    version: typeof __SITE_VERSION__ === "string" ? __SITE_VERSION__ : undefined,
    rootClass: root.className.slice(0, 300) || undefined,
    rootStyle: (root.getAttribute("style") ?? "").slice(0, 6000) || undefined,
  };
}

/** The address of the page, without what follows « ? » (nothing personal goes into a proposal). */
function addressOf(): string {
  return `${location.origin}${location.pathname}${location.hash}`;
}

/** The block joined to the proposal for an element designated. */
export function captureElement(element: Element): Extract<SuggestionAttachment, { kind: "html" }> {
  return {
    kind: "html",
    html: serializeElement(element),
    page: pageOf(element),
    address: addressOf(),
    context: captureContext(),
    capturedAt: new Date().toISOString(),
  };
}
