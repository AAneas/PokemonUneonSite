/**
 * A .xlsx file, as small as it can be: sheets of texts and numbers, the first row of each in bold. Such a file is
 * a ZIP archive of a few XML texts. They are stored here without compression, which every spreadsheet reads, so
 * the site needs no library to write one.
 */

export type Cell = string | number | boolean | null | undefined;

export interface Sheet {
  /** Shown on its tab: 31 characters at most, without [ ] : * ? / \ (they are replaced). */
  name: string;
  /** The first row holds the titles of the columns. */
  rows: Cell[][];
}

const XML_HEADER = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const RELATIONSHIPS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE = "http://schemas.openxmlformats.org/package/2006";
const CONTENT = "application/vnd.openxmlformats-officedocument.spreadsheetml";
/** What a browser is told when it saves the file. */
export const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
/** The longest text a cell takes. */
const MAX_CELL_LENGTH = 32767;

const encoder = new TextEncoder();

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xEDB88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});

/** The checksum that a ZIP archive keeps of each of its files. */
export function crc32(bytes: Uint8Array): number {
  let crc = 0xFFFFFFFF;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

/** A text as XML takes it: without the characters it forbids, and with its own written out. */
function xml(text: string): string {
  return text
    .replace(/[^\x09\x0A\x0D\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** The letters of a column: 0 → A, 25 → Z, 26 → AA. */
function columnName(index: number): string {
  let name = "";
  for (let rest = index + 1; rest > 0; rest = Math.floor((rest - 1) / 26)) name = String.fromCharCode(65 + (rest - 1) % 26) + name;
  return name;
}

function cellText(cell: Cell): string {
  if (cell === null || cell === undefined) return "";
  if (typeof cell === "boolean") return cell ? "oui" : "non";
  return String(cell).slice(0, MAX_CELL_LENGTH);
}

/** The names of the sheets as a spreadsheet accepts them: none empty, none twice, 31 characters at most. */
export function sheetNames(names: readonly string[]): string[] {
  const taken = new Set<string>();
  return names.map((given, index) => {
    const clean = given.replace(/[[\]:*?/\\]/g, " ").replace(/\s+/g, " ").replace(/^[\s']+|[\s']+$/g, "") || `Feuille ${index + 1}`;
    let name = clean.slice(0, 31).trim();
    for (let copy = 2; taken.has(name.toLowerCase()); copy += 1) {
      const suffix = ` (${copy})`;
      name = `${clean.slice(0, 31 - suffix.length).trim()}${suffix}`;
    }
    taken.add(name.toLowerCase());
    return name;
  });
}

function sheetXml(sheet: Sheet): string {
  const widths: number[] = [];
  const rows = sheet.rows.map((cells, rowIndex) => {
    const content = cells.map((cell, columnIndex) => {
      const text = cellText(cell);
      if (!text) return "";
      // Wide enough for its longest text, within reason.
      widths[columnIndex] = Math.max(widths[columnIndex] ?? 0, Math.min(60, [...text].length + 2));
      const start = `<c r="${columnName(columnIndex)}${rowIndex + 1}"${rowIndex === 0 ? ' s="1"' : ""}`;
      if (typeof cell === "number" && Number.isFinite(cell)) return `${start}><v>${cell}</v></c>`;
      return `${start} t="inlineStr"><is><t xml:space="preserve">${xml(text)}</t></is></c>`;
    }).join("");
    return `<row r="${rowIndex + 1}">${content}</row>`;
  }).join("");
  const columns = Array.from(widths, (width, index) =>
    `<col min="${index + 1}" max="${index + 1}" width="${Math.max(10, width ?? 0)}" customWidth="1"/>`).join("");
  return `${XML_HEADER}<worksheet xmlns="${MAIN}">${columns ? `<cols>${columns}</cols>` : ""}<sheetData>${rows}</sheetData></worksheet>`;
}

/** Two fonts, the second one bold for the first row of each sheet, and the « Normal » style that every cell follows: the least a spreadsheet asks for. */
const STYLES = `${XML_HEADER}<styleSheet xmlns="${MAIN}">`
  + '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
  + '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
  + '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
  + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
  + '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
  + '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>'
  + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>'
  + "</styleSheet>";

interface ArchiveFile {
  name: string;
  data: Uint8Array;
}

/** A ZIP archive of files stored as they are. */
function zip(files: ArchiveFile[], date: Date): Uint8Array<ArrayBuffer> {
  // The date as the format writes it: two seconds apart, from 1980 on.
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
  const day = (Math.max(0, date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  const contents: Uint8Array[] = [];
  const directory: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const name = encoder.encode(file.name);
    const checksum = crc32(file.data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034B50, true);
    local.setUint16(4, 20, true);
    local.setUint16(10, time, true);
    local.setUint16(12, day, true);
    local.setUint32(14, checksum, true);
    local.setUint32(18, file.data.length, true);
    local.setUint32(22, file.data.length, true);
    local.setUint16(26, name.length, true);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014B50, true);
    entry.setUint16(4, 20, true);
    entry.setUint16(6, 20, true);
    entry.setUint16(12, time, true);
    entry.setUint16(14, day, true);
    entry.setUint32(16, checksum, true);
    entry.setUint32(20, file.data.length, true);
    entry.setUint32(24, file.data.length, true);
    entry.setUint16(28, name.length, true);
    entry.setUint32(42, offset, true);
    contents.push(new Uint8Array(local.buffer), name, file.data);
    directory.push(new Uint8Array(entry.buffer), name);
    offset += 30 + name.length + file.data.length;
  }
  const directorySize = directory.reduce((size, part) => size + part.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054B50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, directorySize, true);
  end.setUint32(16, offset, true);
  const archive = new Uint8Array(offset + directorySize + 22);
  let position = 0;
  for (const part of [...contents, ...directory, new Uint8Array(end.buffer)]) {
    archive.set(part, position);
    position += part.length;
  }
  return archive;
}

/** The bytes of a .xlsx file with these sheets, in this order. `date` is the one the file says it was written at. */
export function buildXlsx(sheets: Sheet[], date = new Date()): Uint8Array<ArrayBuffer> {
  if (!sheets.length) throw new Error("Un fichier .xlsx a au moins une feuille.");
  const names = sheetNames(sheets.map((sheet) => sheet.name));
  const numbers = sheets.map((_, index) => index + 1);
  const files: Array<[string, string]> = [
    ["[Content_Types].xml", `${XML_HEADER}<Types xmlns="${PACKAGE}/content-types">`
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      + '<Default Extension="xml" ContentType="application/xml"/>'
      + `<Override PartName="/xl/workbook.xml" ContentType="${CONTENT}.sheet.main+xml"/>`
      + numbers.map((number) => `<Override PartName="/xl/worksheets/sheet${number}.xml" ContentType="${CONTENT}.worksheet+xml"/>`).join("")
      + `<Override PartName="/xl/styles.xml" ContentType="${CONTENT}.styles+xml"/>`
      + "</Types>"],
    ["_rels/.rels", `${XML_HEADER}<Relationships xmlns="${PACKAGE}/relationships">`
      + `<Relationship Id="rId1" Type="${RELATIONSHIPS}/officeDocument" Target="xl/workbook.xml"/>`
      + "</Relationships>"],
    ["xl/workbook.xml", `${XML_HEADER}<workbook xmlns="${MAIN}" xmlns:r="${RELATIONSHIPS}"><sheets>`
      + numbers.map((number) => `<sheet name="${xml(names[number - 1])}" sheetId="${number}" r:id="rId${number}"/>`).join("")
      + "</sheets></workbook>"],
    ["xl/_rels/workbook.xml.rels", `${XML_HEADER}<Relationships xmlns="${PACKAGE}/relationships">`
      + numbers.map((number) => `<Relationship Id="rId${number}" Type="${RELATIONSHIPS}/worksheet" Target="worksheets/sheet${number}.xml"/>`).join("")
      + `<Relationship Id="rId${sheets.length + 1}" Type="${RELATIONSHIPS}/styles" Target="styles.xml"/>`
      + "</Relationships>"],
    ["xl/styles.xml", STYLES],
    ...sheets.map((sheet, index): [string, string] => [`xl/worksheets/sheet${index + 1}.xml`, sheetXml(sheet)]),
  ];
  return zip(files.map(([name, text]) => ({ name, data: encoder.encode(text) })), date);
}
