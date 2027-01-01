import { describe, expect, it } from "vitest";
import { ZONES } from "../../data/zoneNames";
import type { SceneNoteDraft } from "../../types";
import { SCENARIOS } from "../character";
import {
  cleanNoteText, cleanSceneNote, cleanSceneNotes, GENERAL, NO_NOTE, NOTE_SCENARIOS, NOTE_TEXT_MAX, NOTE_TITLE_MAX, NOTES_MAX, notePlace, sortSceneNotes, textLength,
  TOO_MANY_NOTES,
} from "./sceneNotes";

// The rules of the scene notes (V0, step 6). The base applies the same ones: src/db/scene.db.test.ts compares them. Every text here
// is invented.

const NOTE: SceneNoteDraft = { scenario: "campagne", zone: "V1", title: "Mémo", spoken: "", secret: "" };

describe("the text of a scene note", () => {
  it("keeps its lines whatever the keyboard, without space nor empty line around it", () => {
    expect(cleanNoteText("\r\n \t Une ligne\r\n\tpuis l'autre\rla dernière \n\n")).toBe("Une ligne\n\tpuis l'autre\nla dernière");
    expect(cleanNoteText("- un\n\n  - deux\n1. trois *")).toBe("- un\n\n  - deux\n1. trois *");
    expect(cleanNoteText(" \n\t\r")).toBe("");
  });

  it("loses only what a base cannot keep", () => {
    expect(cleanNoteText("a\u0000b")).toBe("ab");
    // Half a pair of UTF-16, alone: the sign of what could not be read. A whole pair stays.
    expect(cleanNoteText("a\uD83Cb\uDF32c")).toBe("a\uFFFDb\uFFFDc");
    expect(cleanNoteText("🌲 é \u00A0 ‮ e\u0301")).toBe("🌲 é \u00A0 ‮ e\u0301");
    for (const nothing of [undefined, null, 12, {}, ["texte"]]) expect(cleanNoteText(nothing)).toBe("");
  });

  it("is counted in characters as a reader sees them, not in units of UTF-16", () => {
    expect(textLength("")).toBe(0);
    expect(textLength("été")).toBe(3);
    expect(textLength("🌲🌲")).toBe(2);
    expect("🌲🌲".length).toBe(4);
  });
});

describe("a scene note, as it is kept", () => {
  it("is cleaned: a title on one line, texts with their lines", () => {
    expect(cleanSceneNote({ scenario: "prologue2", zone: "MD", title: " Deux\tmots\r\n\nici ", spoken: "À dire\r\n", secret: "\nÀ garder" }))
      .toEqual({ scenario: "prologue2", zone: "MD", title: "Deux mots ici", spoken: "À dire", secret: "À garder" });
    expect(cleanSceneNote({ ...NOTE, zone: undefined as unknown as string })).toEqual({ ...NOTE, zone: GENERAL });
    // Nothing else of what was given is kept.
    expect(cleanSceneNote({ ...NOTE, id: "x", version: 3 } as SceneNoteDraft)).toEqual(NOTE);
  });

  it("is refused with the words of the base", () => {
    expect(() => cleanSceneNote({ ...NOTE, scenario: "epilogue" as SceneNoteDraft["scenario"] })).toThrow("Scénario inconnu.");
    expect(() => cleanSceneNote({ ...NOTE, zone: "V99" })).toThrow("Zone inconnue.");
    expect(() => cleanSceneNote({ ...NOTE, title: " \n" })).toThrow("Le titre de la note est requis.");
    expect(() => cleanSceneNote({ ...NOTE, title: "🌲".repeat(NOTE_TITLE_MAX + 1) })).toThrow("Le titre de la note dépasse 120 caractères.");
    expect(() => cleanSceneNote({ ...NOTE, spoken: "x".repeat(NOTE_TEXT_MAX + 1) })).toThrow("Le texte à dire aux joueurs dépasse 10 000 caractères.");
    expect(() => cleanSceneNote({ ...NOTE, secret: "x".repeat(NOTE_TEXT_MAX + 1) })).toThrow("Le texte pour le meneur seul dépasse 10 000 caractères.");
    expect(cleanSceneNote({ ...NOTE, title: "🌲".repeat(NOTE_TITLE_MAX), spoken: ` ${"🌲".repeat(NOTE_TEXT_MAX)}\n` }).spoken).toHaveLength(2 * NOTE_TEXT_MAX);
  });

  it("is written for the scenarios of a table, and for the zones of the journey or for none", () => {
    expect(NOTE_SCENARIOS.map((one) => one.value)).toEqual(SCENARIOS.map((one) => one.value));
    for (const { value } of NOTE_SCENARIOS) for (const zone of [GENERAL, ...ZONES.map((one) => one.id)]) expect(cleanSceneNote({ ...NOTE, scenario: value, zone })).toMatchObject({ scenario: value, zone });
  });
});

describe("the notes of a file", () => {
  it("are cleaned all together, and what is wrong names its note", () => {
    expect(cleanSceneNotes([NOTE, { ...NOTE, title: " Autre " }])).toEqual([NOTE, { ...NOTE, title: "Autre" }]);
    expect(() => cleanSceneNotes([])).toThrow(NO_NOTE);
    expect(() => cleanSceneNotes(null as unknown as SceneNoteDraft[])).toThrow(NO_NOTE);
    expect(() => cleanSceneNotes(Array.from({ length: NOTES_MAX + 1 }, () => NOTE))).toThrow(TOO_MANY_NOTES);
    expect(cleanSceneNotes(Array.from({ length: NOTES_MAX }, () => NOTE))).toHaveLength(NOTES_MAX);
    expect(() => cleanSceneNotes([NOTE, NOTE, { ...NOTE, zone: "V99" }])).toThrow("Note 3 : Zone inconnue.");
    expect(() => cleanSceneNotes([null as unknown as SceneNoteDraft])).toThrow("Note 1 : Scénario inconnu.");
  });
});

describe("the order of the scene notes", () => {
  it("is that of the scenarios, of the general notes then of the journey, then their own", () => {
    const note = (id: string, scenario: SceneNoteDraft["scenario"], zone: string, position: number) => ({ id, scenario, zone, position });
    const sorted = [
      note("a", "campagne", "", 1), note("b", "campagne", "", 2), note("c", "campagne", "V1", 1), note("d", "campagne", "V1", 2), note("e", "campagne", "R1", 1),
      note("f", "campagne", "MD", 1), note("g", "prologue1", "", 1), note("h", "prologue1", "V8", 1), note("i", "prologue2", "V9", 1), note("j", "prologue2", "D3", 1),
    ];
    const mixed = [...sorted].reverse();
    expect(sortSceneNotes(mixed)).toEqual(sorted);
    // The list given is left as it was.
    expect(mixed[0].id).toBe("j");
    // Two notes of the same rank, which two game masters may have written at once: always in the same order.
    expect(sortSceneNotes([note("z", "campagne", "V1", 1), note("y", "campagne", "V1", 1)]).map((one) => one.id)).toEqual(["y", "z"]);
    expect(notePlace(sorted[2])).toBe(notePlace(sorted[3]));
    expect(new Set(sorted.map(notePlace)).size).toBe(8);
  });
});
