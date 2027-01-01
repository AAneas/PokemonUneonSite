import { ZONES } from "../../data/zoneNames";
import type { Scenario, SceneNote, SceneNoteDraft } from "../../types";

/**
 * The scene notes of a table (migration 0027; DOCUMENT_CODAGE.md, annexe I.6): texts of the scenario that only its game masters
 * read, each with a part to say to the players. Nothing happens by itself. The base applies the same rules (`clean_scene_note`).
 */

/** The longest title and the longest of its two texts, in characters as a reader counts them; the most notes a table keeps. */
export const NOTE_TITLE_MAX = 120;
export const NOTE_TEXT_MAX = 10_000;
export const NOTES_MAX = 500;

/** The zone of a note of no zone: what is read before a session, after it, at any time. */
export const GENERAL = "";

/** The scenarios a note is written for, as the scenarios of a table (src/domain/character.ts). */
export const NOTE_SCENARIOS: ReadonlyArray<{ value: Scenario; label: string }> = [
  { value: "campagne", label: "Campagne" },
  { value: "prologue1", label: "Prologue 1" },
  { value: "prologue2", label: "Prologue 2" },
];

/** What the base answers to anyone but a game master of the table. */
export const NOTES_FOR_MASTERS = "Les notes de scène sont réservées aux meneurs de la table.";
export const NOTE_GONE = "Cette note n'existe plus.";
export const NOTE_CHANGED = "Cette note a été modifiée entre-temps.";
export const NOTES_CHANGED = "Les notes ont changé entre-temps : relisez-les avant de les ranger.";
export const TOO_MANY_NOTES = `Une table garde ${NOTES_MAX} notes de scène au plus.`;
export const NOTHING_TO_TELL = "Cette note n'a rien à dire aux joueurs.";
export const NO_NOTE = "Aucune note à importer.";
/** What the site answers while the base does not have them yet. */
export const NOTES_MISSING = "La base n'est pas encore à jour : les notes de scène attendent la migration 0027.";
/** The same, for what a note says sent to the journal. */
export const TELLING_MISSING = "La base n'est pas encore à jour : l'envoi dans le journal attend la migration 0028.";

/** « 10 000 », as the messages of the base write it. */
const count = (value: number) => String(value).replace(/\B(?=(\d{3})+$)/g, " ");

/** The characters of a text as a reader counts them: an emoji outside the first plane is one, not two. */
export function textLength(text: string): number {
  return Array.from(text).length;
}

/**
 * A text as the base keeps it (DOCUMENT_CODAGE.md, annexe P): its lines end with « \n », whatever the keyboard that typed them;
 * nothing a base refuses (U+0000, half a pair of UTF-16); neither space nor empty line around it.
 */
export function cleanNoteText(text: unknown): string {
  return (typeof text === "string" ? text : "")
    .replace(/[\uD800-\uDFFF]/gu, "\uFFFD")
    .replace(/\u0000/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/^[ \t\n]+|[ \t\n]+$/g, "");
}

/** What a game master wrote, as it is kept; refuses what the base would refuse, with its words. */
export function cleanSceneNote(draft: SceneNoteDraft): SceneNoteDraft {
  const scenario = NOTE_SCENARIOS.find((one) => one.value === draft?.scenario)?.value;
  if (!scenario) throw new Error("Scénario inconnu.");
  const zone = draft.zone ?? GENERAL;
  if (zone !== GENERAL && !ZONES.some((one) => one.id === zone)) throw new Error("Zone inconnue.");
  const title = cleanNoteText(draft.title).replace(/[\t\n]+/g, " ");
  if (!title) throw new Error("Le titre de la note est requis.");
  if (textLength(title) > NOTE_TITLE_MAX) throw new Error(`Le titre de la note dépasse ${NOTE_TITLE_MAX} caractères.`);
  const spoken = cleanNoteText(draft.spoken);
  if (textLength(spoken) > NOTE_TEXT_MAX) throw new Error(`Le texte à dire aux joueurs dépasse ${count(NOTE_TEXT_MAX)} caractères.`);
  const secret = cleanNoteText(draft.secret);
  if (textLength(secret) > NOTE_TEXT_MAX) throw new Error(`Le texte pour le meneur seul dépasse ${count(NOTE_TEXT_MAX)} caractères.`);
  return { scenario, zone, title, spoken, secret };
}

/** The notes of a file, as they are kept; what is wrong names its note: « Note 3 : … ». */
export function cleanSceneNotes(drafts: readonly SceneNoteDraft[]): SceneNoteDraft[] {
  if (!Array.isArray(drafts) || drafts.length === 0) throw new Error(NO_NOTE);
  if (drafts.length > NOTES_MAX) throw new Error(TOO_MANY_NOTES);
  return drafts.map((draft, index) => {
    try {
      return cleanSceneNote(draft);
    } catch (caught) {
      throw new Error(`Note ${index + 1} : ${caught instanceof Error ? caught.message : "illisible."}`);
    }
  });
}

/** Where a note is read: its scenario and its zone. */
export function notePlace(note: Pick<SceneNote, "scenario" | "zone">): string {
  return `${note.scenario} ${note.zone}`;
}

const scenarioRank = (scenario: Scenario) => NOTE_SCENARIOS.findIndex((one) => one.value === scenario);
/** The general notes first, then the zones in the order of the journey. */
const zoneRank = (zone: string) => (zone === GENERAL ? -1 : ZONES.findIndex((one) => one.id === zone));

/** The notes in the order of a file: the scenarios, the general notes then the zones of the journey, then their own order. */
export function sortSceneNotes<Note extends Pick<SceneNote, "id" | "scenario" | "zone" | "position">>(notes: readonly Note[]): Note[] {
  return [...notes].sort((a, b) => scenarioRank(a.scenario) - scenarioRank(b.scenario) || zoneRank(a.zone) - zoneRank(b.zone)
    || a.position - b.position || a.id.localeCompare(b.id));
}
