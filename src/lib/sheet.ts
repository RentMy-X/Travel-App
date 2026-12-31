import { deflateRawSync, inflateRawSync } from "node:zlib";

/**
 * A small spreadsheet writer and reader (Jesse, Dec 31: edit the packing list in Excel). Writes one Excel file with drop-down choices;
 * reads what Excel, Google Sheets or LibreOffice makes of it, also as CSV. Only text and numbers: no formulas are ever run.
 */
export class SheetError extends Error {}

// ---------- Zip: an Excel file is one ----------
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

function zip(files: [string, string][]): Buffer {
  const parts: Buffer[] = [], dir: Buffer[] = [];
  let at = 0;
  for (const [name, text] of files) {
    const n = Buffer.from(name), raw = Buffer.from(text), data = deflateRawSync(raw), h = Buffer.alloc(30), d = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 8); h.writeUInt16LE(0x21, 12);
    h.writeUInt32LE(crc(raw), 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26);
    d.writeUInt32LE(0x02014b50, 0); d.writeUInt16LE(20, 4); h.copy(d, 6, 4, 30); d.writeUInt32LE(at, 42);
    parts.push(h, n, data); dir.push(d, n); at += 30 + n.length + data.length;
  }
  const size = dir.reduce((s, b) => s + b.length, 0), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(size, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, ...dir, end]);
}
/** The biggest a part may be when unpacked, so that a tiny file can't fill the server's memory. */
const MOST = 12e6;
function unzip(b: Buffer): (name: string) => string | null {
  const end = b.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  if (end < 0) throw new SheetError("damaged");
  const at = new Map<string, number>();
  for (let i = 0, p = b.readUInt32LE(end + 16); i < b.readUInt16LE(end + 10) && b.readUInt32LE(p) === 0x02014b50; i++) {
    const n = b.readUInt16LE(p + 28);
    at.set(b.toString("utf8", p + 46, p + 46 + n), p);
    p += 46 + n + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
  }
  return (name) => {
    const p = at.get(name);
    if (p == null) return null;
    const h = b.readUInt32LE(p + 42), from = h + 30 + b.readUInt16LE(h + 26) + b.readUInt16LE(h + 28), data = b.subarray(from, from + b.readUInt32LE(p + 20));
    return (b.readUInt16LE(p + 10) === 8 ? inflateRawSync(data, { maxOutputLength: MOST }) : data).toString("utf8");
  };
}

// ---------- Writing ----------
export type Cell = string | number;
export type Column = { title: string; width: number; /** The choices of a drop-down. */ choices?: string[]; /** Another answer than the choices is allowed too. */ free?: boolean; quiet?: boolean };
// Characters that may not be in the file at all are left out.
const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const letter = (n: number): string => (n > 25 ? letter(Math.floor(n / 26) - 1) : "") + String.fromCharCode(65 + (n % 26));
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main", REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", PKG = "http://schemas.openxmlformats.org/package/2006";
const cell = (v: Cell, r: number, c: number, s: number) => (v === "" ? s ? `<c r="${letter(c)}${r}" s="${s}"/>` : "" : typeof v === "number" ? `<c r="${letter(c)}${r}" s="${s}"><v>${v}</v></c>` : `<c r="${letter(c)}${r}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`);
const rowsXml = (rows: Cell[][], style: (r: number, c: number) => number, tall = 0) => rows.map((l, r) => `<row r="${r + 1}"${!r && tall ? ` ht="${tall}" customHeight="1"` : ""}>${l.map((v, c) => cell(v, r + 1, c, style(r, c))).join("")}</row>`).join("");

/** `help`: lines for a second sheet, each a heading and what it means. The drop-down choices stand on a third, hidden one. */
export function writeXlsx(name: string, columns: Column[], rows: Cell[][], help: [string, string][]): Buffer {
  const lists = columns.flatMap((c, i) => (c.choices?.length ? [{ i, c, choices: c.choices }] : [])), last = Math.max(1000, rows.length + 200), end = letter(columns.length - 1);
  const checks = lists.map(({ i, c, choices }, n) => `<dataValidation type="list" allowBlank="1" ${c.free ? "" : `showErrorMessage="1" errorTitle="${esc(c.title)}" error="Choose one of the list." `}sqref="${letter(i)}2:${letter(i)}${last}"><formula1>Choices!$${letter(n)}$1:$${letter(n)}$${choices.length}</formula1></dataValidation>`).join("");
  const deep = Math.max(0, ...lists.map((l) => l.choices.length));
  const sheet = (inner: string) => `${HEAD}<worksheet xmlns="${MAIN}">${inner}</worksheet>`;
  const sheets = [name, "Help", "Choices"];
  return zip([
    ["[Content_Types].xml", `${HEAD}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`],
    ["_rels/.rels", `${HEAD}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s)}" sheetId="${i + 1}"${i === 2 ? ' state="hidden"' : ""} r:id="rId${i + 1}"/>`).join("")}</sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'${esc(name)}'!$A$1:$${end}$${rows.length + 1}</definedName></definedNames></workbook>`],
    ["xl/_rels/workbook.xml.rels", `${HEAD}<Relationships xmlns="${PKG}/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId9" Type="${REL}/styles" Target="styles.xml"/></Relationships>`],
    // Styles: 0 plain, 1 heading, 2 grey, 3 bold, 4 wrapped.
    ["xl/styles.xml", `${HEAD}<styleSheet xmlns="${MAIN}"><fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><sz val="11"/><color rgb="FF8A8D90"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFC2410C"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"><alignment vertical="top"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ["xl/worksheets/sheet1.xml", sheet(`<sheetViews><sheetView tabSelected="1" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${columns.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width}" customWidth="1"/>`).join("")}</cols><sheetData>${rowsXml([columns.map((c) => c.title), ...rows], (r, c) => (r ? (columns[c].quiet ? 2 : 0) : 1), 48)}</sheetData><autoFilter ref="A1:${end}${rows.length + 1}"/>${checks ? `<dataValidations count="${lists.length}">${checks}</dataValidations>` : ""}`)],
    ["xl/worksheets/sheet2.xml", sheet(`<cols><col min="1" max="1" width="30" customWidth="1"/><col min="2" max="2" width="90" customWidth="1"/></cols><sheetData>${rowsXml(help, (_, c) => (c ? 4 : 3))}</sheetData>`)],
    ["xl/worksheets/sheet3.xml", sheet(`<sheetData>${rowsXml(Array.from({ length: deep }, (_, r) => lists.map((l) => l.choices[r] ?? "")), () => 0)}</sheetData>`)],
  ]);
}

// ---------- Reading ----------
const plain = (s: string) => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(amp|lt|gt|quot|apos));/gi, (_, h, d, n) => (n ? { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }[n.toLowerCase() as "amp"]! : String.fromCodePoint(Math.min(0x10ffff, h ? parseInt(h, 16) : +d)))).replace(/_x000D_/g, "");
const attr = (s: string, n: string) => new RegExp(`(?:^|\\s)(?:\\w+:)?${n}\\s*=\\s*["']([^"']*)["']`).exec(s)?.[1];
/** Every element of that name: its attributes and what is inside. */
const all = (x: string, n: string) => [...x.matchAll(new RegExp(`<(?:\\w+:)?${n}(?=[\\s/>])([^>]*?)(?:/>|>([\\s\\S]*?)</(?:\\w+:)?${n}>)`, "g"))].map((m) => ({ a: m[1], x: m[2] ?? "" }));
const texts = (x: string) => all(x.replace(/<(?:\w+:)?rPh[\s>][\s\S]*?<\/(?:\w+:)?rPh>/g, ""), "t").map((t) => plain(t.x)).join("");
const column = (ref: string) => [...ref].reduce((n, c) => (c >= "A" && c <= "Z" ? n * 26 + c.charCodeAt(0) - 64 : n), 0) - 1;
/** 0.67 can be kept as 0.67000000000000004. */
const number = (v: string) => (Number.isFinite(Number(v)) && v.trim() ? String(Number(Number(v).toPrecision(12))) : v);

function readXlsx(b: Buffer): string[][][] {
  const file = unzip(b), book = file("xl/workbook.xml");
  if (!book) throw new SheetError("kind");
  const rels = new Map(all(file("xl/_rels/workbook.xml.rels") ?? "", "Relationship").map((r) => [attr(r.a, "Id"), attr(r.a, "Target") ?? ""]));
  const shared = all(file("xl/sharedStrings.xml") ?? "", "si").map((s) => texts(s.x));
  return all(book, "sheet").slice(0, 10).map((s) => {
    const to = rels.get(/(?:^|\s)\w+:id\s*=\s*["']([^"']*)["']/.exec(s.a)?.[1]) ?? "", x = file(to.startsWith("/") ? to.slice(1) : `xl/${to}`) ?? "";
    const out: string[][] = [];
    for (const r of all(x, "row")) {
      const n = Number(attr(r.a, "r") ?? out.length + 1) - 1, line: string[] = [];
      if (!(n >= 0 && n < 20000)) continue;
      for (const c of all(r.x, "c")) {
        const ref = attr(c.a, "r"), i = ref ? column(ref) : line.length, t = attr(c.a, "t"), v = all(c.x, "v")[0]?.x ?? "";
        if (i < 0 || i > 200) continue;
        line[i] = t === "s" ? shared[+v] ?? "" : t === "inlineStr" ? texts(c.x) : t === "b" ? (v === "1" ? "Yes" : "No") : t === "str" || t === "e" ? plain(v) : number(v);
      }
      out[n] = Array.from(line, (v) => v ?? "");
    }
    return Array.from(out, (l) => l ?? []);
  });
}

/** Excel saves a CSV file in Windows' own letters, unless "CSV UTF-8" is chosen. */
function decode(b: Buffer): string {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder("utf-16le").decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder("utf-16be").decode(b);
  try { return new TextDecoder("utf-8", { fatal: true }).decode(b); } catch { return new TextDecoder("windows-1252").decode(b); }
}
function readCsv(text: string): string[][] {
  // "sep=;" on the first line is Excel's own way to say it. It stays a row, so that the row numbers are those the rider sees.
  const said = /^sep=(.)\r?\n/i.exec(text)?.[1], first = text.split(/\r?\n/).find((l) => l.trim() && !/^sep=/i.test(l)) ?? "", bare = first.replace(/"[^"]*"/g, "");
  const sep = said ?? [";", "\t", ","].map((c) => [c, bare.split(c).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [[]];
  let v = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c !== '"') v += c; else if (text[i + 1] === '"') { v += c; i++; } else quoted = false; }
    else if (c === '"' && !v) quoted = true;
    else if (c === sep) { rows.at(-1)!.push(v); v = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; rows.at(-1)!.push(v); v = ""; rows.push([]); }
    else v += c;
  }
  rows.at(-1)!.push(v);
  return rows;
}

/** The rows of every sheet in the file, as text. Throws a SheetError ("kind": not a spreadsheet that can be read, "old": an old Excel or locked file, "damaged"). */
export function readSheets(b: Buffer): string[][][] {
  if (b.subarray(0, 4).toString("hex") === "d0cf11e0") throw new SheetError("old");
  if (b[0] === 0x50 && b[1] === 0x4b) { try { return readXlsx(b); } catch (e) { throw e instanceof SheetError ? e : new SheetError("damaged"); } }
  const text = decode(b);
  if (text.includes("\u0000")) throw new SheetError("kind");
  return [readCsv(text)];
}
