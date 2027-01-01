import type { ExportFile } from "./exportData";

/** Has the browser save the file, as a download. */
export function saveFile(file: ExportFile): void {
  const url = URL.createObjectURL(new Blob([file.content], { type: file.type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  link.click();
  // Not at once: some browsers only start the download after the click has returned.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
