import type { LogEntry } from "../logger";
import type { JournalExtractEntry, SuggestionAttachment } from "../types";
import { JOURNAL_ENTRIES_MAX } from "./attachments";

/*
 * An error of the journal sent as a proposal (idea of the user, questionnaire 130): the error and the entries that
 * come before it for the same account (the 10 before, hypothesis of Claude to be confirmed). Without the pseudonym:
 * the proposal stays anonymous.
 */

function sameAccount(a: LogEntry, b: LogEntry): boolean {
  if (a.userId || b.userId) return a.userId === b.userId;
  return a.user === b.user;
}

function entryOf(entry: LogEntry): JournalExtractEntry {
  return {
    time: entry.time,
    kind: entry.kind,
    message: entry.message.slice(0, 600) || "(vide)",
    ...(entry.details ? { details: entry.details.slice(0, 600) } : {}),
  };
}

/** The extract for the error `entries[index]`, `entries` being the journal from the oldest entry. */
export function journalExtract(entries: readonly LogEntry[], index: number): Extract<SuggestionAttachment, { kind: "journal" }> {
  const error = entries[index];
  const before = entries.slice(0, index).filter((entry) => sameAccount(entry, error)).slice(-(JOURNAL_ENTRIES_MAX - 1));
  return { kind: "journal", entries: [...before, error].map(entryOf) };
}
