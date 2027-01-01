import { describe, expect, it } from "vitest";
import { NO_NOTE, NOTES_MAX, TOO_MANY_NOTES } from "../domain/rules/sceneNotes";
import type { SceneNote } from "../types";
import { decodeText, NOT_A_NOTE_FILE, NOTE_FILE_FORMAT, noteFile, readNoteFile } from "./noteFile";

// Every text here is invented: those of the scenario are in no file of the site.

const TEXT = "Forêt d'Émeraude : « déjà là » 🌲";
const bytes = (...values: number[]) => new Uint8Array(values);
const utf16 = (text: string, little: boolean) => {
  const view = new DataView(new ArrayBuffer(2 + text.length * 2));
  view.setUint16(0, 0xfeff, little);
  for (let index = 0; index < text.length; index += 1) view.setUint16(2 + index * 2, text.charCodeAt(index), little);
  return new Uint8Array(view.buffer);
};
const file = (notes: unknown, more: Record<string, unknown> = {}) => JSON.stringify({ format: NOTE_FILE_FORMAT, version: 1, notes, ...more });

describe("the text of a file, read by its bytes", () => {
  it("is UTF-8, with or without its mark", () => {
    const plain = new TextEncoder().encode(TEXT);
    expect(decodeText(plain)).toBe(TEXT);
    expect(decodeText(bytes(0xef, 0xbb, 0xbf, ...plain))).toBe(TEXT);
    expect(decodeText(bytes())).toBe("");
  });

  it("is UTF-16 when its first bytes say so, in either order", () => {
    expect(decodeText(utf16(TEXT, true))).toBe(TEXT);
    expect(decodeText(utf16(TEXT, false))).toBe(TEXT);
  });

  it("is Windows-1252 when it is not UTF-8", () => {
    // « Été à 5 € », as an old editor of Windows writes it.
    expect(decodeText(bytes(0xc9, 0x74, 0xe9, 0x20, 0xe0, 0x20, 0x35, 0x20, 0x80))).toBe("Été à 5 €");
  });
});

describe("the file of the scene notes", () => {
  const written = [
    { scenario: "campagne", zone: "V1", titre: " Arrivée ", aDire: "Bonjour !\r\nBienvenue.", secret: "Le maire cache une clé.\n" },
    { scenario: "prologue1", zone: "", titre: "Avant la séance", aDire: "", secret: "" },
    { scenario: "campagne", titre: "Sans zone ni texte" },
  ];

  it("is read with its French names, its notes cleaned, in its order", () => {
    expect(readNoteFile(file(written))).toEqual([
      { scenario: "campagne", zone: "V1", title: "Arrivée", spoken: "Bonjour !\nBienvenue.", secret: "Le maire cache une clé." },
      { scenario: "prologue1", zone: "", title: "Avant la séance", spoken: "", secret: "" },
      { scenario: "campagne", zone: "", title: "Sans zone ni texte", spoken: "", secret: "" },
    ]);
    // What else it holds is left aside.
    expect(readNoteFile(file([written[1]], { auteur: "quelqu'un" }))).toHaveLength(1);
  });

  it("says what is wrong in it, and names the note", () => {
    for (const wrong of ["", "Des notes, mais pas du JSON", "{"]) expect(() => readNoteFile(wrong)).toThrow(`${NOT_A_NOTE_FILE} Il n'est pas écrit en JSON.`);
    for (const wrong of ["null", "[]", "12", JSON.stringify({ notes: written }), JSON.stringify({ format: "autre", version: 1, notes: written }), file({ liste: written }), file("notes")]) {
      expect(() => readNoteFile(wrong), wrong).toThrow(NOT_A_NOTE_FILE);
    }
    expect(() => readNoteFile(file(written, { version: 2 }))).toThrow("Ce fichier de notes de scène est d'une version que le site ne lit pas.");
    expect(() => readNoteFile(file([]))).toThrow(NO_NOTE);
    expect(() => readNoteFile(file(Array.from({ length: NOTES_MAX + 1 }, () => written[1])))).toThrow(TOO_MANY_NOTES);
    expect(() => readNoteFile(file([written[0], { ...written[1], titre: "" }]))).toThrow("Note 2 : Le titre de la note est requis.");
    expect(() => readNoteFile(file([written[0], written[1], { ...written[2], zone: "V99" }]))).toThrow("Note 3 : Zone inconnue.");
    expect(() => readNoteFile(file([{ ...written[0], scenario: "Campagne" }]))).toThrow("Note 1 : Scénario inconnu.");
    expect(() => readNoteFile(file([written[0], "une note"]))).toThrow("Note 2 : Scénario inconnu.");
    expect(() => readNoteFile(file([null]))).toThrow("Note 1 : Scénario inconnu.");
    // The names of the site itself are not those of the file.
    expect(() => readNoteFile(file([{ scenario: "campagne", zone: "V1", title: "Arrivée" }]))).toThrow("Note 1 : Le titre de la note est requis.");
  });

  it("is written in the order of the scenarios, of the journey, then of the notes, and read back the same", () => {
    const note = (id: string, scenario: SceneNote["scenario"], zone: string, position: number, title: string): SceneNote =>
      ({ id, scenario, zone, position, title, spoken: `À dire : ${title}\n- suite`, secret: "", version: 3 });
    const notes = [
      note("e", "prologue1", "V8", 1, "Prologue"), note("d", "campagne", "R1", 1, "Route"), note("c", "campagne", "V1", 2, "Village, après"),
      note("b", "campagne", "V1", 1, "Village, avant"), note("a", "campagne", "", 1, "Général"),
    ];
    const saved = noteFile(notes, "  Table d'Émeraude n° 2 ! ", new Date("2027-01-01T10:00:00Z"));
    expect(saved).toMatchObject({ name: "pokemon-uneon-notes-de-scene-Table-d-Émeraude-n-2-2027-01-01.json", type: "application/json" });
    const content = saved.content as string;
    expect(content.endsWith("}\n")).toBe(true);
    expect(JSON.parse(content)).toEqual({
      format: "pokemon-uneon-notes-de-scene", version: 1,
      notes: ["Général", "Village, avant", "Village, après", "Route", "Prologue"].map((title) => {
        const { scenario, zone, spoken, secret } = notes.find((one) => one.title === title)!;
        return { scenario, zone, titre: title, aDire: spoken, secret };
      }),
    });
    expect(readNoteFile(content).map((one) => one.title)).toEqual(["Général", "Village, avant", "Village, après", "Route", "Prologue"]);
    expect(readNoteFile(decodeText(new TextEncoder().encode(content)))[1]).toEqual({ scenario: "campagne", zone: "V1", title: "Village, avant", spoken: "À dire : Village, avant\n- suite", secret: "" });
    expect(noteFile([], "", new Date("2027-01-01T10:00:00Z")).name).toBe("pokemon-uneon-notes-de-scene-table-2027-01-01.json");
  });
});
