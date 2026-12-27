import type { Suggestion } from "../types";
import { categoryLabel } from "./attachments";

/*
 * « Copier pour Claude » (questionnaire 130): a proposal as Markdown, for a game master to paste into Claude Code:
 * its text, its category and status, the answer, the comments, the addresses of its images, its blocks of HTML with
 * where they come from, and its extracts of the journal.
 */

export const STATUS_TEXT: Record<Suggestion["status"], string> = {
  pending: "En attente", accepted: "Validée", done: "Faite", refused: "Refusée",
};

function fence(text: string, language = ""): string {
  // A fence longer than any run of backquotes inside.
  const longest = Math.max(2, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const marks = "`".repeat(longest + 1);
  return `${marks}${language}\n${text}\n${marks}`;
}

export function suggestionMarkdown(suggestion: Suggestion, imageUrl?: (file: string) => string | null): string {
  const lines: string[] = [];
  const category = categoryLabel(suggestion.category);
  lines.push(`## Proposition du ${suggestion.createdAt.slice(0, 10)} (${STATUS_TEXT[suggestion.status]}${category ? `, ${category}` : ""})`, "");
  lines.push(suggestion.text, "");
  if (suggestion.answer) lines.push(`**Réponse du meneur :** ${suggestion.answer}`, "");
  if (suggestion.comments.length) {
    lines.push("### Commentaires", "", ...suggestion.comments.map((comment) => `- ${comment.text.replace(/\n/g, " ")}`), "");
  }
  const attachments = suggestion.attachments ?? [];
  const images = attachments.filter((item) => item.kind === "image");
  if (images.length) {
    lines.push("### Images", "");
    images.forEach((item, index) => {
      if ("url" in item) lines.push(`- ${item.url}`);
      else if ("file" in item) lines.push(`- Image envoyée n° ${index + 1}${imageUrl?.(item.file) ? ` : ${imageUrl(item.file)}` : " (à voir dans la boîte à propositions)"}`);
    });
    lines.push("");
  }
  attachments.forEach((item) => {
    if (item.kind === "html") {
      lines.push(`### Élément de la page${item.page ? ` : ${item.page}` : ""}`, "");
      if (item.address) lines.push(`- Adresse : ${item.address}`);
      const context = item.context;
      if (context) {
        const parts = [context.theme && `thème ${context.theme}`, context.color && `couleur ${context.color}`, context.window && `fenêtre ${context.window}`,
          context.language && `langue ${context.language}`, context.version && `version ${context.version}`].filter(Boolean);
        if (parts.length) lines.push(`- Affichage : ${parts.join(", ")}`);
      }
      if (item.capturedAt) lines.push(`- Pris le : ${item.capturedAt}`);
      lines.push("", fence(item.html, "html"), "");
    } else if (item.kind === "journal") {
      lines.push("### Extrait du journal", "", ...item.entries.map((entry) => {
        const details = entry.details ? ` — ${entry.details.replace(/\n/g, " ")}` : "";
        return `- ${entry.time ?? ""} [${entry.kind}] ${entry.message.replace(/\n/g, " ")}${details}`;
      }), "");
    }
  });
  return lines.join("\n").trimEnd() + "\n";
}
