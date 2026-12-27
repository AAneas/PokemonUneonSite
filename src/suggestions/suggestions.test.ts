import { afterEach, describe, expect, it } from "vitest";
import type { LogEntry } from "../logger";
import type { Suggestion } from "../types";
import { attachmentsFor, cleanAttachments, cleanCategory, isWebpOrJpeg } from "./attachments";
import { captureContext, captureElement, pageOf, serializeElement } from "./capture";
import { addDraftAttachment, clearDraft, getDraft, removeDraftAttachment, setDraftAccount, setDraftText } from "./draft";
import { identityFoundIn } from "./identity";
import { journalExtract } from "./journal";
import { suggestionMarkdown } from "./markdown";
import { forgetMine, isUnseen, keyOf, markAnswersSeen, newAuthorKey, noteSuggestions, rememberMine, setMineAccount } from "./mine";
import { similarSuggestions } from "./similar";

const WEBP = btoa("RIFF\u0010\u0000\u0000\u0000WEBPVP8 \u0000\u0000");

function suggestion(id: string, text: string, extra: Partial<Suggestion> = {}): Suggestion {
  return { id, text, createdAt: "2026-12-27T10:00:00.000Z", status: "pending", answer: null, answeredAt: null, comments: [], reactions: { up: 0, down: 0, mine: null }, ...extra };
}

afterEach(() => {
  clearDraft();
  setDraftAccount(null);
  setMineAccount(null);
  localStorage.clear();
  document.body.innerHTML = "";
});

describe("attachments", () => {
  it("keeps the known fields only, and refuses what the database refuses", () => {
    expect(cleanAttachments([
      { kind: "image", url: " https://exemple.test/a.png " },
      { kind: "image", data: WEBP },
      { kind: "html", html: "<b>x</b>", page: " Pokédex ", context: { theme: "clair" }, extra: 1 },
      { kind: "journal", entries: [{ kind: "erreur", message: "Oups", user: "Sacha" }] },
    ])).toEqual([
      { kind: "image", url: "https://exemple.test/a.png" },
      { kind: "image", data: WEBP },
      { kind: "html", html: "<b>x</b>", page: "Pokédex", context: { theme: "clair" } },
      { kind: "journal", entries: [{ kind: "erreur", message: "Oups" }] },
    ]);
    const image = { kind: "image", data: WEBP };
    expect(() => cleanAttachments([image, image, image, image])).toThrow("Trois images au plus");
    expect(() => cleanAttachments([{ kind: "image", url: "http://non.sur" }])).toThrow("Adresse d'image invalide.");
    expect(() => cleanAttachments([{ kind: "image", data: btoa("GIF89a-------") }])).toThrow("WebP ou JPEG");
    expect(() => cleanAttachments([{ kind: "html", html: "x".repeat(60001) }])).toThrow("trop long");
    expect(() => cleanAttachments([{ kind: "son" }])).toThrow("Pièce jointe inconnue.");
    expect(() => cleanCategory("spam")).toThrow("Catégorie inconnue.");
    expect(cleanCategory("")).toBeNull();
    expect(isWebpOrJpeg(btoa("\u00ff\u00d8\u00ff\u00e0 JFIF"))).toBe(true);
  });

  it("shows the players the images only", () => {
    const all = cleanAttachments([{ kind: "image", url: "https://exemple.test/a.png" }, { kind: "html", html: "<b>x</b>" }, { kind: "journal", entries: [{ kind: "info", message: "Bonjour" }] }]);
    expect(attachmentsFor(all, false).map((item) => item.kind)).toEqual(["image"]);
    expect(attachmentsFor(all, true)).toHaveLength(3);
  });
});

describe("capture of an element", () => {
  it("writes the state shown into the HTML, never a password, without scripts nor handlers", () => {
    document.body.innerHTML = `
      <main><h1>Mes tables</h1><section><h2>Mon compte</h2><form id="cible" onsubmit="alert(1)">
        <input name="nom" value="avant"><input type="password" name="secret"><input type="checkbox" name="coche">
        <select name="choix"><option value="a">A</option><option value="b">B</option></select>
        <textarea name="texte">avant</textarea><details><summary>Plus</summary>caché</details>
        <img src="javascript:alert(1)"><script>alert(1)</script><button onclick="alert(1)">Envoyer</button>
      </form></section></main>`;
    const form = document.getElementById("cible") as HTMLFormElement;
    (form.elements.namedItem("nom") as HTMLInputElement).value = "Sacha";
    (form.elements.namedItem("secret") as HTMLInputElement).value = "motdepasse";
    (form.elements.namedItem("coche") as HTMLInputElement).checked = true;
    (form.elements.namedItem("choix") as HTMLSelectElement).value = "b";
    (form.elements.namedItem("texte") as HTMLTextAreaElement).value = "après";
    form.querySelector("details")!.open = true;

    const html = serializeElement(form);
    const copy = new DOMParser().parseFromString(html, "text/html").getElementById("cible")!;
    expect(copy.querySelector<HTMLInputElement>("[name=nom]")!.getAttribute("value")).toBe("Sacha");
    expect(html).not.toContain("motdepasse");
    expect(copy.querySelector("[name=coche]")!.hasAttribute("checked")).toBe(true);
    expect(copy.querySelector("option[value=b]")!.hasAttribute("selected")).toBe(true);
    expect(copy.querySelector("option[value=a]")!.hasAttribute("selected")).toBe(false);
    expect(copy.querySelector("textarea")!.textContent).toBe("après");
    expect(copy.querySelector("details")!.hasAttribute("open")).toBe(true);
    expect(html).not.toMatch(/<script|onclick|onsubmit|javascript:/i);
    // The page itself is left as it was.
    expect(form.querySelector("script")).not.toBeNull();

    expect(pageOf(form.querySelector("button")!)).toBe("Mes tables › Mon compte");
    const block = captureElement(form);
    expect(block).toMatchObject({ kind: "html", page: "Mes tables › Mon compte", address: expect.stringContaining("http") });
    expect(captureContext()).toMatchObject({ theme: "clair", window: expect.stringMatching(/^\d+×\d+/) });
  });

  it("cuts an element too long, the drawings of the icons first", () => {
    document.body.innerHTML = `<div id="long"><svg><path d="${"M0 0 ".repeat(2000)}"/></svg><p>${"texte ".repeat(50)}</p></div>`;
    const element = document.getElementById("long")!;
    const html = serializeElement(element, 1000);
    expect(html.length).toBeLessThanOrEqual(1000);
    expect(html).toContain("texte");
    expect(html).not.toContain("M0 0");
    document.body.innerHTML = `<div id="long">${"<p>texte</p>".repeat(500)}</div>`;
    const cut = serializeElement(document.getElementById("long")!, 1000);
    expect(cut.length).toBe(1000);
    expect(cut).toMatch(/coupé : \d+ caractères de plus -->$/);
  });
});

describe("anonymity", () => {
  it("finds the pseudonym or a character's name, as whole words, accents and case aside", () => {
    const blocks = cleanAttachments([
      { kind: "html", html: "<span class=\"avatar\">S</span><p>Fiche d'ÉLOÏSE</p>" },
      { kind: "journal", entries: [{ kind: "action", message: "Connexion de sacha" }] },
    ]);
    expect(identityFoundIn(blocks, ["Sacha", "Eloise", "Pierre", "Al"])).toEqual(["Sacha", "Eloise"]);
    // « Sachant » is not « Sacha »; the images are not read.
    expect(identityFoundIn(cleanAttachments([{ kind: "html", html: "<p>Sachant</p>" }, { kind: "image", url: "https://exemple.test/Sacha.png" }]), ["Sacha"])).toEqual([]);
  });
});

describe("similar proposals", () => {
  it("finds those sharing words, the closest first", () => {
    const list = [
      suggestion("1", "Ajouter un mini-jeu de pêche à la ligne"),
      suggestion("2", "Des cartes des régions plus grandes"),
      suggestion("3", "Le mini-jeu de pêche est trop difficile"),
    ];
    expect(similarSuggestions("Un mini-jeu de pêche en mer", list).map((item) => item.id)).toEqual(["1", "3"]);
    expect(similarSuggestions("pêche", list)).toEqual([]);
  });
});

describe("extract of the journal", () => {
  it("takes the error and the 10 entries before it of the same account, without who", () => {
    const entries: LogEntry[] = [
      ...Array.from({ length: 12 }, (_, index): LogEntry => ({ time: `t${index}`, kind: "action", message: `Action ${index}`, user: "Sacha", userId: "a" })),
      { time: "autre", kind: "action", message: "D'un autre compte", user: "Ondine", userId: "b" },
      { time: "t12", kind: "erreur", message: "Oups", details: "réseau", user: "Sacha", userId: "a" },
      { time: "après", kind: "action", message: "Après", user: "Sacha", userId: "a" },
    ];
    const extract = journalExtract(entries, 13);
    expect(extract.entries).toHaveLength(11);
    expect(extract.entries[0]).toEqual({ time: "t2", kind: "action", message: "Action 2" });
    expect(extract.entries.at(-1)).toEqual({ time: "t12", kind: "erreur", message: "Oups", details: "réseau" });
    expect(JSON.stringify(extract)).not.toMatch(/Sacha|Ondine|D'un autre compte|Après/);
  });
});

describe("Copier pour Claude", () => {
  it("writes the proposal, its images, blocks and extracts as Markdown", () => {
    const markdown = suggestionMarkdown(suggestion("1", "Le bouton est caché", {
      status: "accepted", category: "bug", answer: "On regarde", comments: [{ id: "c", text: "Moi aussi", createdAt: "" }],
      attachments: [
        { kind: "image", url: "https://exemple.test/a.png" }, { kind: "image", file: "f1", hidden: false },
        { kind: "html", html: "<button>```</button>", page: "Pokédex", context: { theme: "sombre", window: "800×600" } },
        { kind: "journal", entries: [{ time: "t", kind: "erreur", message: "Oups" }] },
      ],
    }));
    expect(markdown).toContain("## Proposition du 2026-12-27 (Validée, 🐞 Bug)");
    expect(markdown).toContain("**Réponse du meneur :** On regarde");
    expect(markdown).toContain("- Moi aussi");
    expect(markdown).toContain("- https://exemple.test/a.png");
    expect(markdown).toContain("Image envoyée n° 2");
    expect(markdown).toContain("### Élément de la page : Pokédex");
    expect(markdown).toContain("- Affichage : thème sombre, fenêtre 800×600");
    // The fence stays longer than the backquotes inside.
    expect(markdown).toContain("````html\n<button>```</button>\n````");
    expect(markdown).toContain("- t [erreur] Oups");
  });
});

describe("draft", () => {
  it("is kept for each account in this browser, and forgotten once everything is emptied", () => {
    setDraftAccount("a");
    setDraftText("Une idée");
    expect(addDraftAttachment({ kind: "image", url: "https://exemple.test/a.png" })).toBeNull();
    expect(JSON.parse(localStorage.getItem("pokemon-uneon:suggestion-draft:a")!)).toMatchObject({ text: "Une idée" });
    setDraftAccount("b");
    expect(getDraft().text).toBe("");
    setDraftAccount("a");
    expect(getDraft().attachments).toHaveLength(1);
    for (let index = 0; index < 2; index += 1) addDraftAttachment({ kind: "image", url: "https://exemple.test/b.png" });
    expect(addDraftAttachment({ kind: "image", url: "https://exemple.test/c.png" })).toBe("3 images au plus par proposition.");
    // Emptied, not only cleared: the text, then each attachment.
    setDraftText("  ");
    getDraft().attachments.slice(0, 2).forEach((item) => removeDraftAttachment(item.id));
    expect(localStorage.getItem("pokemon-uneon:suggestion-draft:a")).not.toBeNull();
    removeDraftAttachment(getDraft().attachments[0].id);
    expect(localStorage.getItem("pokemon-uneon:suggestion-draft:a")).toBeNull();
  });

  it("follows another tab of the same account", () => {
    setDraftAccount("a");
    const value = JSON.stringify({ text: "Écrit ailleurs", category: "bug", attachments: [] });
    localStorage.setItem("pokemon-uneon:suggestion-draft:a", value);
    window.dispatchEvent(new StorageEvent("storage", { key: "pokemon-uneon:suggestion-draft:a", newValue: value }));
    expect(getDraft()).toMatchObject({ text: "Écrit ailleurs", category: "bug" });
  });
});

describe("Mes propositions", () => {
  it("keeps the key of each proposal for this account, and counts the answers not seen", () => {
    setMineAccount("a");
    const key = newAuthorKey();
    expect(key).toMatch(/^[A-Za-z0-9_-]{43}$/);
    rememberMine("s1", key);
    expect(keyOf("s1")).toBe(key);
    setMineAccount("b");
    expect(keyOf("s1")).toBeNull();
    setMineAccount("a");
    const answered = suggestion("s1", "Idée", { status: "accepted", answeredAt: "2026-12-27T11:00:00.000Z" });
    expect(isUnseen(answered)).toBe(true);
    noteSuggestions([answered]);
    markAnswersSeen([answered]);
    expect(isUnseen(answered)).toBe(false);
    // Answered again: new again.
    expect(isUnseen({ ...answered, answeredAt: "2026-12-27T12:00:00.000Z" })).toBe(true);
    forgetMine("s1");
    expect(keyOf("s1")).toBeNull();
  });
});
