// Construit DOCUMENT_CODAGE.md (propre) et DOCUMENT_CODAGE.docx (existant + insertions)
// à partir d'une source Markdown balisée :
//   <!--docx after="début du texte d'un bloc existant"-->  ... <!--/docx-->
//   <!--docx before="..."--> ... <!--/docx-->
//   <!--docx replace="..."--> ... <!--/docx-->
//   <!--docx delete="début" to="fin"-->            (suppression inclusive, sans contenu)
// Le texte hors balises est considéré comme déjà présent dans le docx.
// Usage (depuis la racine du dépôt) : npm run docs
// Entrées : docs/build/sources/*.md (concaténés par ordre alphabétique),
//           docs/build/docx-base/ (document Word d'origine décompressé, sans ses images),
//           docs/document-codage-images/ (images du document Word, remises dans word/media).
// Sorties : DOCUMENT_CODAGE.md et DOCUMENT_CODAGE.docx à la racine du dépôt.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const sourcesDir = path.join(here, 'sources');
const docxDir = path.join(here, 'docx-base');
const mediaDir = path.join(root, 'docs/document-codage-images');
const buildDir = path.join(os.tmpdir(), 'pokemon-uneon-docx-build');
const outDocx = path.join(root, 'DOCUMENT_CODAGE.docx');
const outMd = path.join(root, 'DOCUMENT_CODAGE.md');
const src = fs.readdirSync(sourcesDir).filter((f) => f.endsWith('.md')).sort()
  .map((f) => fs.readFileSync(path.join(sourcesDir, f), 'utf8')).join('').replace(/\r\n/g, '\n');

// ---------- 1. Markdown propre + opérations ----------
const openRe = /^<!--docx (after|before|replace|delete)="([^"]*)"(?: to="([^"]*)")?\s*-->$/;
const clean = [];
const ops = [];
let cur = null;
for (const line of src.split('\n')) {
  const o = line.match(openRe);
  if (o) {
    if (cur) throw new Error(`Balise imbriquée : ${line}`);
    const op = { mode: o[1], anchor: o[2], to: o[3], content: [] };
    if (op.mode === 'delete') ops.push(op); else cur = op;
    continue;
  }
  if (line.trim() === '<!--/docx-->') {
    if (!cur) throw new Error('Fermeture sans ouverture');
    ops.push(cur); cur = null; continue;
  }
  if (cur) cur.content.push(line);
  clean.push(line);
}
if (cur) throw new Error(`Balise non fermée : ${cur.anchor}`);
fs.writeFileSync(outMd, clean.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n');

// ---------- 2. Copie du docx extrait ----------
fs.rmSync(buildDir, { recursive: true, force: true });
fs.cpSync(docxDir, buildDir, { recursive: true });
fs.cpSync(mediaDir, path.join(buildDir, 'word/media'), { recursive: true });
const docPath = path.join(buildDir, 'word/document.xml');
const relsPath = path.join(buildDir, 'word/_rels/document.xml.rels');
const numPath = path.join(buildDir, 'word/numbering.xml');
const corePath = path.join(buildDir, 'docProps/core.xml');
let xml = fs.readFileSync(docPath, 'utf8');
let rels = fs.readFileSync(relsPath, 'utf8');

const norm = (s) => s.replace(/\s+/g, ' ').trim();
const textOf = (x) => (x.match(/<w:t(?:\s[^>]*)?>[\s\S]*?<\/w:t>/g) || [])
  .map((t) => t.replace(/<[^>]+>/g, '')).join('')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

const bStart = xml.indexOf('<w:body>') + '<w:body>'.length;
const sectAt = xml.lastIndexOf('<w:sectPr');
const head = xml.slice(0, bStart);
const tail = xml.slice(sectAt);
const body = xml.slice(bStart, sectAt);
const blockRe = /<w:tbl>[\s\S]*?<\/w:tbl>|<w:p[ >][\s\S]*?<\/w:p>/g;
let blocks = [];
let last = 0;
let m;
while ((m = blockRe.exec(body))) {
  blocks.push({ gap: body.slice(last, m.index), core: m[0], orig: true, text: norm(textOf(m[0])) });
  last = blockRe.lastIndex;
}
const trailing = body.slice(last);

function find(anchor) {
  const a = norm(anchor);
  let c = blocks.filter((b) => b.orig && b.text.startsWith(a));
  if (c.length > 1) {
    const exact = c.filter((b) => b.text === a);
    if (exact.length === 1) c = exact;
  }
  if (c.length !== 1) throw new Error(`Ancre « ${anchor} » : ${c.length} correspondance(s)`);
  return c[0];
}

// ---------- 3. Conversion Markdown -> WordprocessingML ----------
let bookmarkId = 1000;
let relId = 1000;
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escAttr = (s) => esc(s).replace(/"/g, '&quot;');

function run(text, o = {}) {
  let rpr = '';
  if (o.code) rpr += '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas" w:eastAsia="Consolas"/>';
  if (o.b) rpr += '<w:b/><w:bCs/>';
  if (o.i) rpr += '<w:i/><w:iCs/>';
  if (o.color) rpr += `<w:color w:val="${o.color}"/>`;
  if (o.link) rpr += '<w:color w:val="0563C1"/><w:u w:val="single"/>';
  const sz = o.sz || (o.code ? 19 : 0);
  if (sz) rpr += `<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>`;
  return `<w:r>${rpr ? `<w:rPr>${rpr}</w:rPr>` : ''}<w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;
}

function inline(text, base = {}) {
  const re = /\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let out = '';
  let pos = 0;
  let t;
  while ((t = re.exec(text))) {
    if (t.index > pos) out += run(text.slice(pos, t.index), base);
    if (t[1] !== undefined) out += inline(t[1], { ...base, b: true });
    else if (t[2] !== undefined) out += run(t[2], { ...base, code: true });
    else {
      const label = t[3];
      const href = t[4];
      if (href.startsWith('#')) {
        out += `<w:hyperlink w:anchor="${escAttr(href.slice(1))}" w:history="1">${run(label, { ...base, link: true })}</w:hyperlink>`;
      } else if (/^https?:/.test(href)) {
        const id = `rId${relId++}`;
        rels = rels.replace('</Relationships>',
          `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${escAttr(href)}" TargetMode="External"/></Relationships>`);
        out += `<w:hyperlink r:id="${id}" w:history="1">${run(label, { ...base, link: true })}</w:hyperlink>`;
      } else {
        out += run(label, base);
      }
    }
    pos = re.lastIndex;
  }
  if (pos < text.length) out += run(text.slice(pos), base);
  return out;
}

const bookmark = (name) => {
  if (!name) return '';
  const id = bookmarkId++;
  return `<w:bookmarkStart w:id="${id}" w:name="${escAttr(name)}"/><w:bookmarkEnd w:id="${id}"/>`;
};
const para = (runs, ppr = '') => `<w:p>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ''}${runs}</w:p>`;
const tight = '<w:spacing w:before="0" w:after="0" w:line="276" w:lineRule="auto"/>';

function table(rows) {
  const n = Math.max(...rows.map((r) => r.length));
  const total = 9936;
  const lens = [...Array(n)].map((_, c) => Math.max(...rows.map((r) => (r[c] || '').length)));
  const weights = lens.map((l) => Math.max(3, Math.sqrt(l)));
  const sum = weights.reduce((a, b) => a + b, 0);
  const widths = weights.map((w) => Math.round((total * w) / sum));
  const side = (s) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="A6A6A6"/>`;
  const borders = `<w:tcBorders>${['top', 'left', 'bottom', 'right'].map(side).join('')}</w:tcBorders>`;
  let x = `<w:tbl><w:tblPr><w:tblW w:type="dxa" w:w="${total}"/><w:tblLayout w:type="fixed"/><w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="1" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/></w:tblPr>`;
  x += `<w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>`;
  rows.forEach((r, i) => {
    x += `<w:tr>${i === 0 ? '<w:trPr><w:tblHeader/></w:trPr>' : ''}`;
    for (let c = 0; c < n; c++) {
      const shd = i === 0 ? '<w:shd w:val="clear" w:color="auto" w:fill="D9EAF7"/>' : '';
      x += `<w:tc><w:tcPr><w:tcW w:type="dxa" w:w="${widths[c]}"/>${borders}${shd}</w:tcPr>`;
      x += para(inline(r[c] || '', { sz: 18, b: i === 0 }), '<w:spacing w:before="20" w:after="20"/>');
      x += '</w:tc>';
    }
    x += '</w:tr>';
  });
  return `${x}</w:tbl>`;
}

const splitRow = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '')
  .split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));

function mdToBlocks(md) {
  const out = [];
  const lines = md.split('\n');
  let pendingBm = '';
  let parBuf = [];
  const flushPar = () => {
    if (!parBuf.length) return;
    out.push(para(bookmark(pendingBm) + inline(parBuf.join(' '))));
    pendingBm = '';
    parBuf = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let mm;
    if (!line.trim()) { flushPar(); continue; }
    if ((mm = line.match(/^<a id="([^"]+)"><\/a>$/))) { flushPar(); pendingBm = mm[1]; continue; }
    if ((mm = line.match(/^(#{1,4}) (.*)$/))) {
      flushPar();
      out.push(para(bookmark(pendingBm) + inline(mm[2]), `<w:pStyle w:val="Heading${mm[1].length}"/>`));
      pendingBm = '';
      continue;
    }
    if (line.startsWith('```')) {
      flushPar();
      const code = [];
      for (i++; i < lines.length && !lines[i].startsWith('```'); i++) code.push(lines[i]);
      const runs = code.map((c) => `<w:t xml:space="preserve">${esc(c)}</w:t>`).join('<w:br/>');
      out.push(para(`<w:r><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas" w:eastAsia="Consolas"/><w:sz w:val="17"/><w:szCs w:val="17"/></w:rPr>${runs}</w:r>`,
        '<w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/>'));
      continue;
    }
    if (line.trim().startsWith('|')) {
      flushPar();
      const rows = [];
      for (; i < lines.length && lines[i].trim().startsWith('|'); i++) {
        if (/^\|\s*:?-{3,}/.test(lines[i].trim())) continue;
        rows.push(splitRow(lines[i]));
      }
      i--;
      out.push(table(rows));
      out.push(para(''));
      continue;
    }
    if ((mm = line.match(/^(\s*)[-*] (.*)$/))) {
      flushPar();
      const lvl = Math.min(2, Math.floor(mm[1].length / 2));
      out.push(para(bookmark(pendingBm) + inline(mm[2]), `<w:numPr><w:ilvl w:val="${lvl}"/><w:numId w:val="90"/></w:numPr>${tight}`));
      pendingBm = '';
      continue;
    }
    if ((mm = line.match(/^(\s*)(\d+)\. (.*)$/))) {
      flushPar();
      out.push(para(run(`${mm[2]}. `) + inline(mm[3]), `${tight}<w:ind w:left="360" w:hanging="360"/>`));
      continue;
    }
    if ((mm = line.match(/^> ?(.*)$/))) {
      flushPar();
      out.push(para(inline(mm[1], { i: true, color: '5A5A5A' }), '<w:ind w:left="360"/>'));
      continue;
    }
    parBuf.push(line.trim());
  }
  flushPar();
  return out.map((core) => ({ gap: '', core, orig: false, text: '' }));
}

// ---------- 4. Application des opérations ----------
const afterTail = new Map();
for (const op of ops) {
  if (op.mode === 'delete') {
    const i = blocks.indexOf(find(op.anchor));
    const j = blocks.indexOf(find(op.to));
    if (j < i) throw new Error(`Plage inversée : ${op.anchor} → ${op.to}`);
    const removed = blocks.splice(i, j - i + 1);
    const gaps = removed.map((b) => b.gap).join('');
    if (gaps.trim()) blocks[i].gap = gaps + blocks[i].gap;
    continue;
  }
  const anchor = find(op.anchor);
  const gen = mdToBlocks(op.content.join('\n'));
  if (!gen.length) throw new Error(`Contenu vide pour ${op.anchor}`);
  if (op.mode === 'after') {
    const ref = afterTail.get(anchor) || anchor;
    blocks.splice(blocks.indexOf(ref) + 1, 0, ...gen);
    afterTail.set(anchor, gen[gen.length - 1]);
  } else if (op.mode === 'before') {
    blocks.splice(blocks.indexOf(anchor), 0, ...gen);
  } else {
    const i = blocks.indexOf(anchor);
    gen[0].gap = anchor.gap + gen[0].gap;
    blocks.splice(i, 1, ...gen);
    anchor.orig = false;
  }
}

xml = head + blocks.map((b) => b.gap + b.core).join('') + trailing + tail;
fs.writeFileSync(docPath, xml);
fs.writeFileSync(relsPath, rels);

// ---------- 5. Liste à puces multi-niveaux ----------
let num = fs.readFileSync(numPath, 'utf8');
if (!num.includes('w:abstractNumId="90"')) {
  const lvl = (i, ch, left) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="${ch}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${left}" w:hanging="360"/></w:pPr><w:rPr><w:u w:val="none"/></w:rPr></w:lvl>`;
  const abs = `<w:abstractNum w:abstractNumId="90"><w:multiLevelType w:val="hybridMultilevel"/>${lvl(0, '●', 360)}${lvl(1, '○', 720)}${lvl(2, '■', 1080)}</w:abstractNum>`;
  const firstNum = num.indexOf('<w:num ');
  num = num.slice(0, firstNum) + abs + num.slice(firstNum);
  num = num.replace('</w:numbering>', '<w:num w:numId="90"><w:abstractNumId w:val="90"/></w:num></w:numbering>');
  fs.writeFileSync(numPath, num);
}

// ---------- 6. Métadonnées ----------
let core = fs.readFileSync(corePath, 'utf8');
core = core.replace(/<dcterms:modified([^>]*)>[^<]*<\/dcterms:modified>/, '<dcterms:modified$1>2026-12-24T16:00:00Z</dcterms:modified>')
  .replace(/<dc:description>([^<]*)<\/dc:description>/, (all, d) => (d.includes('24/12/2026') ? all
    : `<dc:description>${d} Complétée le 24/12/2026 avec l'ensemble des exigences de a_coder.pdf (annexe F : couverture).</dc:description>`));
fs.writeFileSync(corePath, core);

// ---------- 7. Zip ----------
function walk(dir, base = dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p, base) : [path.relative(base, p).split(path.sep).join('/')];
  });
}
const files = walk(buildDir).sort((a, b) => {
  const rank = (f) => (f === '[Content_Types].xml' ? 0 : f === '_rels/.rels' ? 1 : 2);
  return rank(a) - rank(b) || a.localeCompare(b);
});
const dosTime = (12 << 11);
const dosDate = ((2026 - 1980) << 9) | (12 << 5) | 24;
const locals = [];
const centrals = [];
let offset = 0;
for (const f of files) {
  const data = fs.readFileSync(path.join(buildDir, f));
  const name = Buffer.from(f, 'utf8');
  const crc = zlib.crc32(data);
  const deflated = zlib.deflateRawSync(data, { level: 9 });
  const useDeflate = deflated.length < data.length;
  const payload = useDeflate ? deflated : data;
  const method = useDeflate ? 8 : 0;
  const lh = Buffer.alloc(30);
  lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6);
  lh.writeUInt16LE(method, 8); lh.writeUInt16LE(dosTime, 10); lh.writeUInt16LE(dosDate, 12);
  lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(payload.length, 18); lh.writeUInt32LE(data.length, 22);
  lh.writeUInt16LE(name.length, 26); lh.writeUInt16LE(0, 28);
  locals.push(lh, name, payload);
  const ch = Buffer.alloc(46);
  ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8);
  ch.writeUInt16LE(method, 10); ch.writeUInt16LE(dosTime, 12); ch.writeUInt16LE(dosDate, 14);
  ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(payload.length, 20); ch.writeUInt32LE(data.length, 24);
  ch.writeUInt16LE(name.length, 28); ch.writeUInt16LE(0, 30); ch.writeUInt16LE(0, 32); ch.writeUInt16LE(0, 34);
  ch.writeUInt16LE(0, 36); ch.writeUInt32LE(0, 38); ch.writeUInt32LE(offset, 42);
  centrals.push(ch, name);
  offset += 30 + name.length + payload.length;
}
const cd = Buffer.concat(centrals);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(0, 4); end.writeUInt16LE(0, 6);
end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16); end.writeUInt16LE(0, 20);
fs.writeFileSync(outDocx, Buffer.concat([...locals, cd, end]));
console.log(`ops: ${ops.length}, blocs: ${blocks.length}, fichiers zip: ${files.length}, liens externes: ${relId - 1000}, signets: ${bookmarkId - 1000}`);
