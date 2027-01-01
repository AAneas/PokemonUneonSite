import { cleanSceneNotes, sortSceneNotes } from "../domain/rules/sceneNotes";
import type { ExportFile } from "../exportData";
import type { SceneNote, SceneNoteDraft } from "../types";

/**
 * The file of the scene notes of a table (DOCUMENT_CODAGE.md, annexe I.6): JSON in UTF-8, with French names as the export of an
 * account. « Exporter » writes it, « Importer » reads it: from a table to another, or the notes someone wrote outside the site.
 *
 *   { "format": "pokemon-uneon-notes-de-scene", "version": 1,
 *     "notes": [ { "scenario": "campagne", "zone": "V1", "titre": "…", "aDire": "…", "secret": "…" } ] }
 *
 * « zone » is empty for a general note; the notes of a zone are read in the order of the file.
 */
export const NOTE_FILE_FORMAT = "pokemon-uneon-notes-de-scene";
export const NOTE_FILE_VERSION = 1;
/** No file of notes weighs that much: what is heavier is another file, picked by mistake, and is not even read. */
export const NOTE_FILE_MAX_BYTES = 50 * 1024 * 1024;

export const NOT_A_NOTE_FILE = "Ce fichier n'est pas un fichier de notes de scène.";
export const NOTE_FILE_TOO_HEAVY = "Ce fichier est trop lourd pour être un fichier de notes de scène.";

/**
 * The text of a file, by its bytes (DOCUMENT_CODAGE.md, annexe P): UTF-8 or UTF-16 when its first bytes say so; else UTF-8; else,
 * for a file that is not UTF-8, Windows-1252, as an old editor of Windows writes it.
 */
export function decodeText(bytes: Uint8Array): string {
  const starts = (...mark: number[]) => mark.every((byte, index) => bytes[index] === byte);
  if (starts(0xef, 0xbb, 0xbf)) return new TextDecoder("utf-8").decode(bytes);
  if (starts(0xff, 0xfe)) return new TextDecoder("utf-16le").decode(bytes);
  if (starts(0xfe, 0xff)) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/** The bytes of a file; through a reader where the browser does not give them itself (an old one). */
export function fileBytes(file: Blob): Promise<Uint8Array> {
  if (typeof file.arrayBuffer === "function") return file.arrayBuffer().then((buffer) => new Uint8Array(buffer));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error ?? new Error("Lecture du fichier impossible."));
    reader.readAsArrayBuffer(file);
  });
}

/** The notes of a file, as they will be kept. What is wrong in it is said in French, and names its note (« Note 3 : … »). */
export function readNoteFile(text: string): SceneNoteDraft[] {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`${NOT_A_NOTE_FILE} Il n'est pas écrit en JSON.`);
  }
  const file = data as { format?: unknown; version?: unknown; notes?: unknown } | null;
  if (!file || typeof file !== "object" || file.format !== NOTE_FILE_FORMAT || !Array.isArray(file.notes)) throw new Error(NOT_A_NOTE_FILE);
  if (file.version !== NOTE_FILE_VERSION) throw new Error("Ce fichier de notes de scène est d'une version que le site ne lit pas.");
  return cleanSceneNotes(file.notes.map((note: unknown) => {
    const given = (note && typeof note === "object" ? note : {}) as Record<string, unknown>;
    return { scenario: given.scenario, zone: given.zone, title: given.titre, spoken: given.aDire, secret: given.secret } as SceneNoteDraft;
  }));
}

/** The name of a table as a part of the name of a file: its letters and digits, the rest as dashes. */
function fileNamePart(text: string): string {
  return [...text.normalize("NFC").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "")].slice(0, 30).join("") || "table";
}

/** The file of these notes, in the order of the scenarios, of the journey, then theirs. */
export function noteFile(notes: readonly SceneNote[], tableName: string, now = new Date()): ExportFile {
  const data = {
    format: NOTE_FILE_FORMAT,
    version: NOTE_FILE_VERSION,
    notes: sortSceneNotes(notes).map((note) => ({ scenario: note.scenario, zone: note.zone, titre: note.title, aDire: note.spoken, secret: note.secret })),
  };
  return {
    name: `pokemon-uneon-notes-de-scene-${fileNamePart(tableName)}-${now.toISOString().slice(0, 10)}.json`,
    type: "application/json",
    content: `${JSON.stringify(data, null, 2)}\n`,
  };
}
