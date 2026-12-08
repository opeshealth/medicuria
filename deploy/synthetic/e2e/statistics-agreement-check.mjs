// SYNTHETIC DEMO ONLY. Proves that the screen table, the CSV file, the Excel sheet and the printout of the statistician workspace agree, on the
// figures of the running demo. For one period it signs in as the statistician and, for each of the 16 areas, reads the figures ONCE through the web
// tier, then builds the four outputs with the SAME library functions the web app uses (apps/web/lib/statistics/*.mjs) and compares them cell by cell:
// row counts, every value, the status words and the note words, in English and in French. The CSV and the workbook are written and READ BACK, so what
// is compared is what a file really holds. Read only: nothing is saved, printed or recorded in the demo.
//   node deploy/synthetic/e2e/statistics-agreement-check.mjs                       last full month
//   node deploy/synthetic/e2e/statistics-agreement-check.mjs 2026-11               one month
//   node deploy/synthetic/e2e/statistics-agreement-check.mjs 2026-11-01 2026-11-30 any period of at most 366 days
//   options: --zone=Africa/Douala  --facility="name printed on the documents"  --own-only (do not call agreementReport of table.mjs)
// One JSON line per area, then a summary line. Exit 1 on any difference or unreadable area; an area whose module is switched off is SKIPPED.
import {signIn} from "./demo-session.mjs";
import * as table from "../../../apps/web/lib/statistics/table.mjs";
import {parseCsv, parseCsvRecords, statCsv} from "../../../apps/web/lib/statistics/csv.mjs";
import {readXlsx, xlsxBytes} from "../../../apps/web/lib/statistics/xlsx.mjs";
import {applyPaperRegisters, paperWardCodes} from "../../../apps/web/lib/statistics/paper.mjs";
import {ENDPOINT_AREAS} from "../../../apps/web/lib/statistics/areas.mjs";

const {agreement, digest, displayValue, flatRows, noteLabel, reasonLabel, rowsFromCells, statusLabel, tableCells} = table;
const AREAS = Object.keys(ENDPOINT_AREAS);
const LANGS = ["en", "fr"];

// ---- arguments
const args = process.argv.slice(2), flags = Object.fromEntries(args.filter(a => a.startsWith("--")).map(a => { const [k, ...v] = a.slice(2).split("="); return [k, v.length ? v.join("=") : true]; }));
const days = args.filter(a => !a.startsWith("--"));
const iso = d => d.toISOString().slice(0, 10);
const monthOf = (y, m) => [iso(new Date(Date.UTC(y, m - 1, 1))), iso(new Date(Date.UTC(y, m, 0)))];
let from, to;
if (days.length === 0) { const n = new Date(); [from, to] = monthOf(n.getUTCFullYear(), n.getUTCMonth()); }
else if (days.length === 1 && /^\d{4}-(0[1-9]|1[0-2])$/.test(days[0])) [from, to] = monthOf(Number(days[0].slice(0, 4)), Number(days[0].slice(5)));
else if (days.length === 2) [from, to] = days;
const realDay = s => /^\d{4}-\d{2}-\d{2}$/.test(s ?? "") && iso(new Date(s + "T00:00:00Z")) === s;
if (!realDay(from) || !realDay(to) || to < from || (Date.parse(to) - Date.parse(from)) / 86400000 + 1 > 366) {
  console.error("Period not understood. Give nothing (last full month), YYYY-MM, or two days YYYY-MM-DD YYYY-MM-DD (at most 366 days).");
  process.exit(2);
}
const ZONE = typeof flags.zone === "string" ? flags.zone : process.env.STAT_ZONE || "Africa/Douala";
const FACILITY = typeof flags.facility === "string" ? flags.facility : process.env.STAT_FACILITY || "Demo facility (SYNTHETIC)";
const say = o => console.log(JSON.stringify(o));

// ---- the four outputs, each made the way the web app makes it
const dash = s => s === "" ? "—" : s;
/** The order of the figure table on screen and on paper (components/statistics/FigureTable.tsx, groupedRows): indicators in the order they first appear, the total of each first. */
function groupedRows(rows) {
  const groups = new Map();
  for (const r of rows) {
    if (r.status === "NOT_CAPTURED") continue;
    const k = r.area + "|" + r.indicatorKey;
    groups.has(k) ? groups.get(k).push(r) : groups.set(k, [r]);
  }
  return [...groups.values()].flatMap(g => [...g.filter(r => r.breakdown === ""), ...g.filter(r => r.breakdown !== "")]);
}
const idOf = r => JSON.stringify([r.area, r.indicatorKey, r.breakdown]);
/** What the screen shows for the rows (FigureTable and NotCapturedList): the value, the numerator and denominator, the status word and the note word apart. */
function screenRows(rows, lang) {
  return [
    ...groupedRows(rows).map(r => ({id: idOf(r), kind: "figure", indicator: r.indicator, value: displayValue(r, lang), numerator: dash(r.numerator), denominator: dash(r.denominator),
      status: statusLabel(r.status, lang), note: r.note ? noteLabel(r.note, lang) : ""})),
    ...rows.filter(r => r.status === "NOT_CAPTURED").map(r => ({id: idOf(r), kind: "notCaptured", indicator: r.indicator, value: "", numerator: "", denominator: "", status: "", note: reasonLabel(r.note, lang)})),
  ];
}
/** What the printout shows (components/statistics/StatPrint.tsx, DocPage): the same cells, with the status and its note in one cell, joined by " · ". */
function printRows(rows, lang) {
  return [
    ...groupedRows(rows).map(r => ({id: idOf(r), kind: "figure", indicator: r.indicator, value: displayValue(r, lang), numerator: dash(r.numerator), denominator: dash(r.denominator),
      statusCell: statusLabel(r.status, lang) + (r.note ? " · " + noteLabel(r.note, lang) : "")})),
    ...rows.filter(r => r.status === "NOT_CAPTURED").map(r => ({id: idOf(r), kind: "notCaptured", indicator: r.indicator, value: "", numerator: "", denominator: "", statusCell: reasonLabel(r.note, lang)})),
  ];
}
/** The CSV as components/statistics/download.ts (csvText) writes it: the table under the meta lines, with the digest; status and note in the words of `lang`. */
function csvOf(rows, lang) {
  return statCsv(rows, {lang, title: "Statistics agreement check (SYNTHETIC)", facility: FACILITY, period: from + " / " + to, generated: "Generated: " + new Date().toISOString(), digest: digest(rows),
    notes: ["Reference: " + digest(rows).slice(0, 12), "Language: " + lang]});
}
/** The workbook as download.ts (workbook) writes it: the figures sheet holds the same cells as the CSV; then the not-captured sheet and the about sheet. */
function workbookOf(rows, lang) {
  const t = tableCells(rows, lang);
  return xlsxBytes({meta: {title: "Statistics agreement check (SYNTHETIC)"}, sheets: [
    {name: "Figures", header: true, rows: [t.columns, ...t.rows]},
    {name: "Not captured", header: true, rows: [["Area", "Indicator", "Reason"], ...rows.filter(r => r.status === "NOT_CAPTURED").map(r => [r.area, r.indicator, reasonLabel(r.note, lang)])]},
    {name: "About", rows: [["Reference", digest(rows).slice(0, 12)], ["SHA-256", digest(rows)]]},
  ]});
}

// ---- the comparison of this script (always run; agreementReport of table.mjs is added to it when that function exists)
function compare(rows, lang) {
  const diffs = [];
  const add = (where, field, a, b, id) => { diffs.push({lang, where, field, ...(id ? {row: id} : {}), a, b}); };
  const cells = tableCells(rows, lang);
  const screen = screenRows(rows, lang), print = printRows(rows, lang);
  const csvText = csvOf(rows, lang);
  const csv = parseCsv(csvText);
  const book = readXlsx(workbookOf(rows, lang));
  const sheet = book.sheets[0]?.rows ?? [];
  const xlsxColumns = sheet[0] ?? [], xlsxCells = sheet.slice(1);
  const xlsxRows = rowsFromCells(xlsxColumns, xlsxCells);

  // Row counts: the flat rows, the screen (figures + not captured), the printout, the CSV and the figures sheet all hold the same number of rows.
  const counts = {flat: rows.length, screen: screen.length, print: print.length, csv: csv.rows.length, xlsx: xlsxRows.length};
  for (const [name, n] of Object.entries(counts)) if (n !== rows.length) add(name, "rowCount", String(rows.length), String(n));

  // Every cell of both files against the table the screen is made from, text for text.
  const csvCells = parseCsvRecords(csvText).map(r => r.map(c => /^'[=+\-@\t\r]/.test(c) ? c.slice(1) : c));
  const gap = csvCells.findIndex(r => r.length === 1 && r[0] === "");
  const csvBody = csvCells.slice(gap + 2).filter(r => !(r.length === 1 && r[0] === ""));
  // A row whose last cells are empty is written without them in a sheet and read back padded; both sides are padded to the header width.
  const pad = r => cells.columns.map((_, i) => String(r?.[i] ?? ""));
  for (const [name, columns, body] of [["csv", csv.columns, csvBody], ["xlsx", xlsxColumns, xlsxCells]]) {
    if (JSON.stringify(columns) !== JSON.stringify(cells.columns)) add(name, "columns", cells.columns.join("|"), columns.join("|"));
    for (let i = 0; i < Math.max(cells.rows.length, body.length); i++) {
      const want = pad(cells.rows[i]), got = pad(body[i]);
      for (let c = 0; c < cells.columns.length; c++) if (want[c] !== got[c]) add(name, "cell " + cells.columns[c], want[c], got[c], "line " + (i + 1));
    }
  }
  // The status and the note of a file are the words the screen shows, in the language of the file: never an internal code, never other words.
  const CODES = new Set(["OBSERVED", "MISSING", "NOT_APPLICABLE", "UNDEFINED", "NOT_CAPTURED"]);
  for (const [name, columns, body] of [["csv", csv.columns, csvBody], ["xlsx", xlsxColumns, xlsxCells]]) {
    const si = columns.indexOf("status"), ni = columns.indexOf("note");
    rows.forEach((r, i) => {
      const status = String(body[i]?.[si] ?? ""), note = String(body[i]?.[ni] ?? "");
      if (status !== statusLabel(r.status, lang)) add(name, "status words", statusLabel(r.status, lang), status, idOf(r));
      if (CODES.has(status)) add(name, "status written as a code", statusLabel(r.status, lang), status, idOf(r));
      if (note !== (r.note ? noteLabel(r.note, lang) : "")) add(name, "note words", r.note ? noteLabel(r.note, lang) : "", note, idOf(r));
    });
  }
  // The library's own row-by-row comparison (value, numerator, denominator, unit, counts, status, note) of each file read back against the screen rows.
  for (const [name, back] of [["csv", csv.rows], ["xlsx", xlsxRows]])
    for (const d of agreement(rows, back).differences) add(name, "agreement " + d.field, d.a, d.b, JSON.stringify([d.area, d.indicatorKey, d.breakdown]));

  // The words: what the screen shows against what the printout shows, and against what each file shows once it is read back and displayed.
  const printed = new Map(print.map(p => [p.id, p]));
  const fromFile = name => new Map(screenRows(name === "csv" ? csv.rows : xlsxRows, lang).map(s => [s.id, s]));
  const files = {csv: fromFile("csv"), xlsx: fromFile("xlsx")};
  for (let i = 0; i < screen.length; i++) {
    const s = screen[i], p = printed.get(s.id);
    if (!p) add("print", "row", "present", "absent", s.id);
    else {
      if (print[i]?.id !== s.id) add("print", "order", s.id, print[i]?.id ?? "", s.id);
      for (const f of ["indicator", "value", "numerator", "denominator"]) if (s[f] !== p[f]) add("print", f, s[f], p[f], s.id);
      const cell = s.kind === "figure" ? s.status + (s.note ? " · " + s.note : "") : s.note;
      if (cell !== p.statusCell) add("print", "status and note words", cell, p.statusCell, s.id);
    }
    for (const [name, map] of Object.entries(files)) {
      const f = map.get(s.id);
      if (!f) { add(name, "row", "present", "absent", s.id); continue; }
      for (const k of ["value", "numerator", "denominator", "status", "note"]) if (s[k] !== f[k]) add(name, k + " words", s[k], f[k], s.id);
    }
  }
  // A figure that is not a recorded number is never shown as a number, and a recorded zero is shown as zero.
  for (const r of rows) {
    const shown = displayValue(r, lang);
    if (r.status !== "OBSERVED" && shown !== statusLabel(r.status, lang)) add("screen", "absent figure shown as a figure", statusLabel(r.status, lang), shown, idOf(r));
    if (r.status !== "OBSERVED" && r.value !== "") add("screen", "absent figure carries a value", "", r.value, idOf(r));
  }
  // The digest printed on a document identifies the same rows in every output.
  for (const [name, back] of [["csv", csv.rows], ["xlsx", xlsxRows]]) if (digest(back) !== digest(rows)) add(name, "digest", digest(rows), digest(back));

  // agreementReport(screenRows, csvText, xlsxRows, printRows) of table.mjs, when it is there: the flat rows of the screen, the CSV text as saved, the cells of
  // the figures sheet read back from the workbook (column names first), and the flat rows the printout is made from, in the order they print.
  let library = null;
  if (typeof table.agreementReport === "function" && !flags["own-only"]) {
    try {
      const report = table.agreementReport(rows, csvText, sheet, [...groupedRows(rows), ...rows.filter(r => r.status === "NOT_CAPTURED")]);
      const list = Array.isArray(report?.differences) ? report.differences : [];
      const equal = typeof report?.equal === "boolean" ? report.equal : list.length === 0;
      library = {equal, differences: list.length, counts: report?.counts ?? null, languages: report?.languages ?? null, skipped: report?.skipped ?? null};
      for (const [name, n] of Object.entries(report?.counts ?? {})) if (["csv", "xlsx", "print"].includes(name) && n !== rows.length) add("agreementReport " + name, "rowCount", String(rows.length), String(n));
      for (const name of report?.skipped ?? []) add("agreementReport " + name, "not compared", "compared", "skipped");
      // A file must read as the language it was written in; null means the words are the same in both languages for these rows.
      for (const name of ["csv", "xlsx"]) { const l = report?.languages?.[name]; if (l && l !== lang) add("agreementReport " + name, "language of the words", lang, l); }
      if (!equal) for (const d of list.length ? list : [{field: "agreementReport says the outputs differ"}])
        add("agreementReport " + (d.source ?? ""), String(d.field ?? "difference"), String(d.a ?? ""), String(d.b ?? ""), d.indicatorKey ? JSON.stringify([d.area, d.indicatorKey, d.breakdown]) : undefined);
    } catch (e) { library = {error: String(e?.message ?? e)}; add("agreementReport", "threw", "", library.error); }
  }
  return {diffs, counts, library, digest: digest(rows)};
}

// ---- run
const stat = await signIn("analyticsviewer");
// The totals entered from paper registers are laid over the figures before any output is made, exactly as the screens do (lib/statistics/reports.ts, loadPaperTotals).
let wards = [], entries = [], paperNote = null;
{
  const s = await stat.get("/api/analytics/proxy/facility-settings");
  if (s.status === 200) wards = paperWardCodes(s.data);
  else if (s.status !== 403 && s.status !== 404) paperNote = `paper-register wards not readable (HTTP ${s.status}): figures compared as the services gave them`;
  if (wards.length) {
    const e = await stat.get(`/api/analytics/proxy/stat-manual-entries?from=${from}&to=${to}`);
    if (e.status === 200 && Array.isArray(e.data?.items)) entries = e.data.items;
    else paperNote = `paper-register totals not readable (HTTP ${e.status}): those wards read as missing, as on the screens`;
  }
}
let failed = 0, skipped = 0, compared = 0, totalRows = 0;
const usedLibrary = typeof table.agreementReport === "function" && !flags["own-only"];
for (const area of AREAS) {
  let r;
  try { r = await stat.get(`/api/statistics/${area}?from=${from}&to=${to}&zone=${encodeURIComponent(ZONE)}`); }
  catch (e) { failed++; say({area, result: "FAIL", reason: "no answer: " + e.message}); continue; }
  if (r.status === 503) { skipped++; say({area, result: "SKIPPED", status: 503, reason: "module not switched on in this stack, or the service did not answer", error: r.data?.error ?? null}); continue; }
  if (r.status !== 200 || r.data?.area !== area || !Array.isArray(r.data.rows) || !Array.isArray(r.data.indicators)) {
    failed++; say({area, result: "FAIL", status: r.status, reason: "the figures could not be read", error: r.data?.error ?? null}); continue;
  }
  const data = {...r.data, notCaptured: Array.isArray(r.data.notCaptured) ? r.data.notCaptured : [], quality: Array.isArray(r.data.quality) ? r.data.quality : []};
  const laid = applyPaperRegisters([data], wards, entries).responses;
  const diffs = [], counts = {}, libs = {}; let rowCount = 0, sum = "";
  for (const lang of LANGS) {
    const rows = flatRows(laid, FACILITY, lang);
    const c = compare(rows, lang);
    diffs.push(...c.diffs); counts[lang] = c.counts; libs[lang] = c.library; rowCount = rows.length; sum = c.digest;
  }
  compared++; totalRows += rowCount;
  if (diffs.length) failed++;
  say({area, result: diffs.length ? "FAIL" : "PASS", rows: rowCount, figures: data.rows.length, notCaptured: data.notCaptured.length, counts: counts.en, digest: sum.slice(0, 12),
    comparedWith: usedLibrary ? "own comparison and agreementReport" : "own comparison", ...(usedLibrary ? {agreementReport: libs} : {}),
    differences: diffs.length, ...(diffs.length ? {first: diffs.slice(0, 10)} : {})});
}
say({summary: failed ? "FAILED" : compared ? "ALL AGREE" : "NOTHING COMPARED", from, to, zone: ZONE, areas: AREAS.length, compared, skipped, failed, rows: totalRows, languages: LANGS,
  paperWards: wards.length, ...(paperNote ? {paperNote} : {}), agreementReport: typeof table.agreementReport === "function" ? (flags["own-only"] ? "present, not used (--own-only)" : "used") : "not in table.mjs yet: own comparison only"});
process.exit(failed || !compared ? 1 : 0);
