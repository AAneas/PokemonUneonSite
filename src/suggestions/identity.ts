import type { SuggestionAttachment } from "../types";

/*
 * A proposal is anonymous, but a block of HTML or an extract of the journal may show the pseudonym of its author or the
 * name of one of their characters. The box then asks before sending (questionnaire 130).
 */

let names: string[] = [];

/** Lowercase, without accents: « Éloïse » and « eloise » are the same name. */
export function fold(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

/** The pseudonym of the account signed in and the names of its characters; set by the « Boîte à propositions ». */
export function setIdentityNames(list: ReadonlyArray<string | null | undefined>): void {
  const seen = new Set<string>();
  names = [];
  for (const name of list) {
    const clean = name?.trim();
    // A name of one or two letters would be found everywhere.
    if (!clean || clean.length < 3 || seen.has(fold(clean))) continue;
    seen.add(fold(clean));
    names.push(clean);
  }
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** The text of an attachment that others would read: the HTML and its page, or the entries of the journal. */
function textOf(attachment: SuggestionAttachment): string {
  if (attachment.kind === "html") return `${attachment.page ?? ""}\n${attachment.html}`;
  if (attachment.kind === "journal") return attachment.entries.map((entry) => `${entry.message}\n${entry.details ?? ""}`).join("\n");
  return "";
}

/** The names of the user found, as whole words, in the blocks of HTML and the extracts of the journal. */
export function identityFoundIn(attachments: readonly SuggestionAttachment[], list: readonly string[] = names): string[] {
  const text = fold(attachments.map(textOf).join("\n"));
  if (!text.trim()) return [];
  return list.filter((name) => new RegExp(`(?<![\\p{L}\\p{N}])${escape(fold(name))}(?![\\p{L}\\p{N}])`, "u").test(text));
}
