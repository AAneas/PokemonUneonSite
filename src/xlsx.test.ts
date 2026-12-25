import { crc32 as nodeCrc32 } from "node:zlib";
import { describe, expect, it } from "vitest";
import { buildXlsx, crc32 } from "./xlsx";

/** The files of a ZIP archive, read as its format says: from the directory at its end, each checked on the way. */
function unzip(archive: Uint8Array): Map<string, Uint8Array> {
  const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
  const decoder = new TextDecoder();
  const end = archive.length - 22;
  expect(view.getUint32(end, true)).toBe(0x06054B50);
  const count = view.getUint16(end + 10, true);
  expect(view.getUint16(end + 8, true)).toBe(count);
  let position = view.getUint32(end + 16, true);
  expect(position + view.getUint32(end + 12, true)).toBe(end);
  const files = new Map<string, Uint8Array>();
  for (let index = 0; index < count; index += 1) {
    expect(view.getUint32(position, true)).toBe(0x02014B50);
    const size = view.getUint32(position + 24, true);
    const nameLength = view.getUint16(position + 28, true);
    const name = decoder.decode(archive.subarray(position + 46, position + 46 + nameLength));
    // The file itself, behind a header that says the same as the directory: stored as it is, with its checksum.
    const offset = view.getUint32(position + 42, true);
    expect(view.getUint32(offset, true)).toBe(0x04034B50);
    expect(view.getUint16(offset + 8, true)).toBe(0);
    expect(view.getUint32(offset + 18, true)).toBe(size);
    expect(view.getUint32(offset + 22, true)).toBe(size);
    expect(decoder.decode(archive.subarray(offset + 30, offset + 30 + nameLength))).toBe(name);
    const data = archive.subarray(offset + 30 + nameLength, offset + 30 + nameLength + size);
    expect(view.getUint32(offset + 14, true)).toBe(nodeCrc32(data));
    expect(view.getUint32(position + 16, true)).toBe(nodeCrc32(data));
    files.set(name, data);
    position += 46 + nameLength;
  }
  expect(position).toBe(end);
  return files;
}

/** The XML texts of a .xlsx file, each read as a document: none is malformed. */
function documents(archive: Uint8Array): Map<string, Document> {
  return new Map([...unzip(archive)].map(([name, data]) => {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(data);
    expect(text.startsWith('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>')).toBe(true);
    const document = new DOMParser().parseFromString(text, "application/xml");
    expect(document.getElementsByTagName("parsererror")).toHaveLength(0);
    return [name, document];
  }));
}

const attributes = (document: Document | undefined, tag: string, attribute: string) =>
  Array.from(document?.getElementsByTagName(tag) ?? [], (element) => element.getAttribute(attribute));

/** The cells of a sheet: their reference → their text, or their number. */
function cells(sheet: Document | undefined): Record<string, string | number> {
  return Object.fromEntries(Array.from(sheet?.getElementsByTagName("c") ?? [], (cell) => {
    const text = cell.getElementsByTagName("t")[0]?.textContent;
    expect(cell.getAttribute("t")).toBe(text === undefined ? null : "inlineStr");
    return [cell.getAttribute("r"), text ?? Number(cell.getElementsByTagName("v")[0]?.textContent)];
  }));
}

describe("a .xlsx file written by the site", () => {
  it("computes the checksum that a ZIP archive keeps of its files", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xCBF43926);
    expect(crc32(new Uint8Array())).toBe(0);
    const bytes = Uint8Array.from({ length: 5000 }, (_, index) => (index * 31 + 7) % 256);
    expect(crc32(bytes)).toBe(nodeCrc32(bytes));
  });

  it("holds its sheets of texts and numbers, the first row of each in bold", () => {
    const archive = buildXlsx([
      {
        name: "Compte",
        rows: [["Donnée", "Valeur"], ["Pseudonyme", "Élodie & <Cie> \"x\" 🎉"], ["Captures", 12], ["Créateur", true], ["Vide", null, "après"], ["Zéro", 0], ["Faux", false]],
      },
      { name: "Pokémon capturés", rows: [["Identifiant", "Pokémon"]] },
    ], new Date(2026, 11, 25, 19, 40, 30));
    const files = documents(archive);
    expect([...files.keys()]).toEqual([
      "[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/styles.xml",
      "xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml",
    ]);

    // Each part that the file names is in it.
    expect(attributes(files.get("[Content_Types].xml"), "Override", "PartName").map((part) => part?.slice(1)).sort())
      .toEqual([...files.keys()].filter((name) => name.startsWith("xl/") && !name.includes("_rels")).sort());
    expect(attributes(files.get("_rels/.rels"), "Relationship", "Target")).toEqual(["xl/workbook.xml"]);
    expect(attributes(files.get("xl/_rels/workbook.xml.rels"), "Relationship", "Target"))
      .toEqual(["worksheets/sheet1.xml", "worksheets/sheet2.xml", "styles.xml"]);
    expect(attributes(files.get("xl/_rels/workbook.xml.rels"), "Relationship", "Id")).toEqual(["rId1", "rId2", "rId3"]);
    expect(attributes(files.get("xl/workbook.xml"), "sheet", "name")).toEqual(["Compte", "Pokémon capturés"]);
    expect(attributes(files.get("xl/workbook.xml"), "sheet", "r:id")).toEqual(["rId1", "rId2"]);

    const sheet = files.get("xl/worksheets/sheet1.xml");
    expect(cells(sheet)).toEqual({
      A1: "Donnée", B1: "Valeur", A2: "Pseudonyme", B2: "Élodie & <Cie> \"x\" 🎉", A3: "Captures", B3: 12, A4: "Créateur", B4: "oui",
      A5: "Vide", C5: "après", A6: "Zéro", B6: 0, A7: "Faux", B7: "non",
    });
    // Bold: the second style of styles.xml, for the first row only.
    expect(attributes(sheet, "c", "s")).toEqual(["1", "1", ...Array.from({ length: 12 }, () => null)]);
    expect(files.get("xl/styles.xml")?.getElementsByTagName("b")).toHaveLength(1);
    // A column for each one used, wide enough for its longest text.
    expect(attributes(sheet, "col", "width")).toEqual(["12", "22", "10"]);
    expect(cells(files.get("xl/worksheets/sheet2.xml"))).toEqual({ A1: "Identifiant", B1: "Pokémon" });
  });

  it("gives each sheet a name that a spreadsheet accepts, and leaves out what XML forbids", () => {
    const files = documents(buildXlsx([
      { name: "Table : « L'Antre / du [Dragon] » ?", rows: [["a\u0000b\u000Bc\uFFFEd\uD800e\tf\ng", "x".repeat(40000)]] },
      { name: "'Compte'", rows: [] },
      { name: "compte", rows: [[]] },
      { name: "  ", rows: [] },
      { name: "y".repeat(40), rows: [] },
      { name: "y".repeat(31), rows: [] },
    ]));
    expect(attributes(files.get("xl/workbook.xml"), "sheet", "name")).toEqual([
      "Table « L'Antre du Dragon »", "Compte", "compte (2)", "Feuille 4", "y".repeat(31), `${"y".repeat(27)} (2)`,
    ]);
    const first = cells(files.get("xl/worksheets/sheet1.xml"));
    expect(first.A1).toBe("abcde\tf\ng");
    // The longest text that a cell takes.
    expect(first.B1).toHaveLength(32767);
    expect(cells(files.get("xl/worksheets/sheet3.xml"))).toEqual({});
    expect(() => buildXlsx([])).toThrow("au moins une feuille");
  });
});
