// Reads a hospital's own medicine list (CSV or Excel .xlsx) in the browser into lines for the M30 stock-list matcher.
// No third-party parser: CSV is RFC 4180-ish, XLSX is read from its zip (first worksheet, shared strings) with the
// browser's own DecompressionStream. Nothing is uploaded as a file; only the extracted text lines go to the server.
export type StockLine = { name: string; strength?: string; form?: string; amm?: string; raw: string };

export function parseCsv(text: string): string[][] {
 const src = text.replace(/^﻿/, "");
 const first = src.split(/\r?\n/, 1)[0] ?? "";
 const sep = [";", "\t", ","].map(c => [c, first.split(c).length] as const).sort((a, b) => b[1] - a[1])[0][0];
 const rows: string[][] = []; let row: string[] = []; let cell = ""; let q = false;
 for (let i = 0; i < src.length; i++) {
  const ch = src[i];
  if (q) { if (ch === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
  if (ch === '"') q = true;
  else if (ch === sep) { row.push(cell); cell = ""; }
  else if (ch === "\n" || ch === "\r") { if (ch === "\r" && src[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
  else cell += ch;
 }
 if (cell || row.length) { row.push(cell); rows.push(row); }
 return rows.filter(r => r.some(c => c.trim()));
}

async function inflate(data: Uint8Array): Promise<Uint8Array> {
 const ds = new DecompressionStream("deflate-raw");
 const out = new Response(new Blob([data as BlobPart]).stream().pipeThrough(ds));
 return new Uint8Array(await out.arrayBuffer());
}
async function unzip(buf: ArrayBuffer, wanted: (name: string) => boolean): Promise<Map<string, string>> {
 const v = new DataView(buf); const u8 = new Uint8Array(buf); const out = new Map<string, string>();
 let eocd = -1;
 for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66000); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
 if (eocd < 0) throw new Error("not_xlsx");
 const count = v.getUint16(eocd + 10, true); let p = v.getUint32(eocd + 16, true);
 const dec = new TextDecoder();
 for (let n = 0; n < count; n++) {
  if (v.getUint32(p, true) !== 0x02014b50) throw new Error("not_xlsx");
  const method = v.getUint16(p + 10, true), csize = v.getUint32(p + 20, true);
  const nlen = v.getUint16(p + 28, true), elen = v.getUint16(p + 30, true), clen = v.getUint16(p + 32, true), off = v.getUint32(p + 42, true);
  const name = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
  p += 46 + nlen + elen + clen;
  if (!wanted(name)) continue;
  const start = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true);
  const raw = u8.subarray(start, start + csize);
  out.set(name, dec.decode(method === 0 ? raw : await inflate(raw)));
 }
 return out;
}
export async function parseXlsx(buf: ArrayBuffer): Promise<string[][]> {
 const files = await unzip(buf, n => n === "xl/sharedStrings.xml" || /^xl\/worksheets\/sheet\d+\.xml$/.test(n));
 const sheetName = [...files.keys()].filter(n => n.startsWith("xl/worksheets/")).sort()[0];
 if (!sheetName) throw new Error("not_xlsx");
 const xml = (s: string) => new DOMParser().parseFromString(s, "application/xml");
 const shared: string[] = [];
 const ss = files.get("xl/sharedStrings.xml");
 if (ss) for (const si of Array.from(xml(ss).getElementsByTagName("si"))) shared.push(Array.from(si.getElementsByTagName("t")).map(t => t.textContent ?? "").join(""));
 const rows: string[][] = [];
 for (const r of Array.from(xml(files.get(sheetName)!).getElementsByTagName("row"))) {
  const row: string[] = [];
  for (const c of Array.from(r.getElementsByTagName("c"))) {
   const ref = c.getAttribute("r") ?? ""; const col = ref.replace(/\d+/g, "");
   let idx = 0; for (const ch of col) idx = idx * 26 + (ch.charCodeAt(0) - 64); idx = Math.max(0, idx - 1);
   const type = c.getAttribute("t"); const vEl = c.getElementsByTagName("v")[0];
   const val = type === "s" ? shared[Number(vEl?.textContent ?? -1)] ?? "" : type === "inlineStr" ? Array.from(c.getElementsByTagName("t")).map(t => t.textContent).join("") : vEl?.textContent ?? "";
   row[idx] = val;
  }
  rows.push(Array.from(row, x => x ?? ""));
 }
 return rows.filter(r => r.some(c => c && c.trim()));
}

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase().trim();
const HEAD: Record<"name" | "strength" | "form" | "amm", RegExp> = {
 name: /^(name|nom|drug|medicine|medicament|produit|product|designation|dci|inn|libelle|article|item|generic|generique)/,
 strength: /^(strength|dosage|dose|concentration)/,
 form: /^(form|forme|presentation|galenique)/,
 amm: /^(amm|ma |marketing|authori[sz]ation|n.? ?amm)/
};
/** Finds the columns from a header row; without a recognisable header, the first column is the medicine name. */
export function toLines(rows: string[][]): StockLine[] {
 if (!rows.length) return [];
 const head = rows[0].map(c => fold(c ?? ""));
 const col: Partial<Record<keyof typeof HEAD, number>> = {};
 for (const k of Object.keys(HEAD) as (keyof typeof HEAD)[]) { const i = head.findIndex(h => HEAD[k].test(h)); if (i >= 0) col[k] = i; }
 const hasHeader = col.name !== undefined;
 const body = hasHeader ? rows.slice(1) : rows;
 const n = col.name ?? 0;
 return body.map(r => {
  const get = (i?: number) => (i === undefined ? "" : (r[i] ?? "").trim()).slice(0, 300);
  return { name: get(n), strength: get(col.strength) || undefined, form: get(col.form) || undefined, amm: get(col.amm) || undefined, raw: r.filter(Boolean).join(" · ").slice(0, 300) };
 }).filter(l => l.name.length > 0);
}
export async function readStockFile(file: File): Promise<StockLine[]> {
 if (file.size > 5_000_000) throw new Error("too_large");
 if (/\.xlsx$/i.test(file.name)) return toLines(await parseXlsx(await file.arrayBuffer()));
 if (/\.(csv|txt|tsv)$/i.test(file.name)) return toLines(parseCsv(await file.text()));
 throw new Error("unsupported");
}
