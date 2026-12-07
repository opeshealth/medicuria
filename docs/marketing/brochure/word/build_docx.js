// Builds editable Word brochures from content.<lang>.json.  Run: node build_docx.js   (needs the npm package "docx"; set NODE_PATH if installed elsewhere)
const fs = require("fs"), path = require("path");
const D = require("docx");
const { Document, Packer, Paragraph, TextRun, ImageRun, Table, TableRow, TableCell, WidthType, ShadingType, BorderStyle, AlignmentType, Footer, PageNumber, LevelFormat, HeadingLevel, VerticalAlign, TableLayoutType } = D;

const NAVY = "0A2540", BLUE = "0B5FA5", MUTED = "4A5B6C", MIST = "F3F7F9", LINE = "D5DEE6", WHITE = "FFFFFF", PALE = "B9C8D6", NAVYLINE = "2C4A69";
const SZ = { xs: 16, sm: 19, md: 22, lg: 28, xl: 40, x2: 56, x3: 88 };   // half-points: 8, 9.5, 11, 14, 20, 28, 44 pt
const W = 9638;                                                         // A4 content width in DXA with 20 mm margins
const BODY = "Arial", HEAD = "Georgia";
const HERE = __dirname, BRAND = path.join(HERE, "..", "..", "..", "brand");
const company = JSON.parse(fs.readFileSync(path.join(HERE, "company.json"), "utf8"));

function pngSize(buf) { return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) }; }
function img(file, widthPx, extra = {}) {
  const data = fs.readFileSync(file);
  const isJpg = /\.jpe?g$/i.test(file);
  const s = isJpg ? { w: 4, h: 3 } : pngSize(data);
  return new ImageRun({ type: isJpg ? "jpg" : "png", data, transformation: { width: widthPx, height: Math.round(widthPx * s.h / s.w) }, ...extra });
}
const none = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
const noBorders = { top: none, bottom: none, left: none, right: none };
const line = (c = LINE, sz = 4) => ({ style: BorderStyle.SINGLE, size: sz, color: c });
const boxBorders = (c = LINE) => ({ top: line(c), bottom: line(c), left: line(c), right: line(c) });

function runs(rs, o = {}) {
  return rs.map(r => new TextRun({ text: r.x, bold: r.b || o.bold, font: o.font || BODY, size: o.size || SZ.md, color: o.color || NAVY, italics: o.italics, allCaps: o.caps, characterSpacing: o.spacing }));
}
const pal = dark => dark ? { ink: WHITE, muted: PALE, blue: WHITE, line: NAVYLINE } : { ink: NAVY, muted: MUTED, blue: BLUE, line: LINE };

function para(b, dark, opts = {}) {
  const p = pal(dark), t = b.t;
  const pb = opts.pageBreakBefore;
  switch (t) {
    case "eyebrow": return new Paragraph({ pageBreakBefore: pb, keepNext: true, spacing: { before: pb ? 0 : 280, after: 80 }, children: runs(b.r, { size: SZ.xs, bold: true, color: p.blue, caps: true, spacing: 30 }) });
    case "title": return new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: pb, keepNext: true, spacing: { before: pb ? 0 : 200, after: 160 }, children: runs(b.r, { font: HEAD, size: dark ? (opts.sub ? SZ.xl : SZ.x3) : SZ.x2, color: p.ink }) });
    case "lead": return new Paragraph({ spacing: { after: 200 }, children: runs(b.r, { size: SZ.lg, color: p.muted }) });
    case "h3": return new Paragraph({ heading: HeadingLevel.HEADING_3, keepNext: true, spacing: { before: 240, after: 80 }, children: runs(b.r, { size: SZ.lg, bold: true, color: p.ink }) });
    case "note": return new Paragraph({ spacing: { before: 60, after: 120 }, children: runs(b.r, { size: SZ.sm, color: p.muted }) });
    case "tag": return new Paragraph({ spacing: { before: 40, after: 120 }, children: runs(b.r, { size: SZ.sm, bold: true, color: p.blue }) });
    case "bullet": return new Paragraph({ numbering: { reference: "bul", level: 0 }, spacing: { after: 60 }, children: runs(b.r, { color: p.ink }) });
    default: return new Paragraph({ pageBreakBefore: pb, spacing: { after: 120 }, children: runs(b.r, { color: p.ink }) });
  }
}
function cellParas(blocks, dark, lang) {
  const out = [];
  for (const b of blocks) {
    if (!b) continue;
    if (b.t === "img") { out.push(...imgPara(b.key, lang, dark).map(p => p)); continue; }
    const p = pal(dark);
    if (b.t === "h3") out.push(new Paragraph({ keepNext: true, spacing: { before: 40, after: 60 }, children: runs(b.r, { size: 26, bold: true, color: p.ink }) }));
    else if (b.t === "tag" || b.t === "eyebrow") out.push(new Paragraph({ spacing: { after: 40 }, children: runs(b.r, { size: SZ.xs, bold: true, color: p.blue, caps: b.t === "eyebrow" }) }));
    else if (b.t === "note") out.push(new Paragraph({ spacing: { after: 60 }, children: runs(b.r, { size: SZ.sm, color: p.muted }) }));
    else if (b.r) out.push(new Paragraph({ spacing: { after: 80 }, children: runs(b.r, { size: SZ.md, color: p.muted }) }));
  }
  return out.length ? out : [new Paragraph("")];
}
const spacer = (after = 120) => new Paragraph({ spacing: { after }, children: [] });

function cardsTable(b, dark, lang) {
  const cols = b.cols, cw = Math.floor(W / cols), rows = [];
  for (let i = 0; i < b.cells.length; i += cols) {
    const chunk = b.cells.slice(i, i + cols);
    while (chunk.length < cols) chunk.push([]);
    rows.push(new TableRow({ cantSplit: true, children: chunk.map(c => new TableCell({ width: { size: cw, type: WidthType.DXA }, borders: c.length ? boxBorders(pal(dark).line) : noBorders, margins: { top: 100, bottom: 100, left: 140, right: 140 }, children: cellParas(c, dark, lang) })) }));
  }
  return [new Table({ width: { size: cw * cols, type: WidthType.DXA }, columnWidths: Array(cols).fill(cw), rows }), spacer(160)];
}
function factsTable(b) {
  const n = b.cells.length, cw = Math.floor(W / n);
  const cell = c => new TableCell({ width: { size: cw, type: WidthType.DXA }, shading: { type: ShadingType.CLEAR, fill: NAVY, color: "auto" }, borders: { ...noBorders, top: { style: BorderStyle.SINGLE, size: 18, color: "12A594" } }, margins: { top: 140, bottom: 140, left: 180, right: 180 },
    children: [new Paragraph({ spacing: { after: 40 }, children: [new TextRun({ text: c.big, font: HEAD, size: SZ.xl, color: WHITE })] }), new Paragraph({ children: [new TextRun({ text: c.p, font: BODY, size: SZ.md, color: PALE })] })] });
  return [new Table({ width: { size: cw * n, type: WidthType.DXA }, columnWidths: Array(n).fill(cw), rows: [new TableRow({ cantSplit: true, children: b.cells.map(cell) })] }), spacer(160)];
}
function plainTable(b, dark) {
  const widths = b.cols.map(c => Math.round(W * c / 100)), p = pal(dark);
  const rows = b.rows.map(r => new TableRow({ cantSplit: true, children: r.map((x, i) => new TableCell({ width: { size: widths[i], type: WidthType.DXA }, borders: { ...noBorders, bottom: line(p.line) }, margins: { top: 70, bottom: 70, left: 60, right: 60 },
    children: [new Paragraph({ alignment: i === r.length - 1 && r.length > 1 && b.cols[0] > 60 ? AlignmentType.RIGHT : AlignmentType.LEFT, children: runs([{ x, b: i === 0 }], { color: i === 0 ? p.ink : p.muted, size: i === 0 ? SZ.md : SZ.sm }) })] })) }));
  return [new Table({ width: { size: widths.reduce((a, c) => a + c, 0), type: WidthType.DXA, }, columnWidths: widths, rows }), spacer(120)];
}
function bandTable(b) {
  const w1 = Math.round(W * 0.34), w2 = W - w1;
  const head = new TableRow({ cantSplit: true, tableHeader: false, children: [new TableCell({ columnSpan: 2, width: { size: W, type: WidthType.DXA }, shading: { type: ShadingType.CLEAR, fill: MIST, color: "auto" }, borders: boxBorders(), margins: { top: 90, bottom: 90, left: 140, right: 140 },
    children: [new Paragraph({ keepNext: true, children: [new TextRun({ text: b.title, bold: true, font: BODY, size: 26, color: NAVY }), new TextRun({ text: "   " + b.count, font: BODY, size: SZ.sm, color: MUTED })] })] })] });
  const rows = b.items.map(([a, d]) => new TableRow({ cantSplit: true, children: [
    new TableCell({ width: { size: w1, type: WidthType.DXA }, borders: { ...boxBorders(), right: none }, margins: { top: 70, bottom: 70, left: 140, right: 60 }, children: [new Paragraph({ children: [new TextRun({ text: a, bold: true, font: BODY, size: SZ.md, color: NAVY })] })] }),
    new TableCell({ width: { size: w2, type: WidthType.DXA }, borders: { ...boxBorders(), left: none }, margins: { top: 70, bottom: 70, left: 60, right: 140 }, children: [new Paragraph({ children: [new TextRun({ text: d, font: BODY, size: SZ.md, color: MUTED })] })] })] }));
  return [new Table({ width: { size: W, type: WidthType.DXA }, columnWidths: [w1, w2], rows: [head, ...rows] }), spacer(140)];
}
function specTable(b) {
  const w1 = 1900, w2 = W - w1;
  const head = new TableRow({ cantSplit: true, children: [new TableCell({ columnSpan: 2, width: { size: W, type: WidthType.DXA }, shading: { type: ShadingType.CLEAR, fill: MIST, color: "auto" }, borders: boxBorders(), margins: { top: 80, bottom: 80, left: 140, right: 140 }, children: [new Paragraph({ keepNext: true, children: [new TextRun({ text: b.title, bold: true, font: BODY, size: 26, color: NAVY })] })] })] });
  const rows = b.rows.map(([a, d]) => new TableRow({ cantSplit: true, children: [
    new TableCell({ width: { size: w1, type: WidthType.DXA }, borders: { ...boxBorders(), right: none }, margins: { top: 60, bottom: 60, left: 140, right: 60 }, children: [new Paragraph({ children: [new TextRun({ text: a, bold: true, font: BODY, size: SZ.sm, color: BLUE })] })] }),
    new TableCell({ width: { size: w2, type: WidthType.DXA }, borders: { ...boxBorders(), left: none }, margins: { top: 60, bottom: 60, left: 60, right: 140 }, children: [new Paragraph({ children: [new TextRun({ text: d, font: BODY, size: SZ.sm, color: MUTED })] })] })] }));
  return [new Table({ width: { size: W, type: WidthType.DXA }, columnWidths: [w1, w2], rows: [head, ...rows] }), spacer(100)];
}
function imgPara(key, lang, dark) {
  const f = path.join(HERE, "img", `${key}.${lang}.png`);
  if (!key || !fs.existsSync(f)) return [];
  return [new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 120, after: 80 }, children: [img(f, key === "cover-ill" ? 600 : key === "dm-ill" ? 250 : 560)] })];
}
function blockToNodes(b, lang, dark, opts) {
  switch (b.t) {
    case "img": return imgPara(b.key, lang, dark);
    case "cards": return cardsTable(b, dark, lang);
    case "facts": return factsTable(b);
    case "table": return plainTable(b, dark);
    case "band": return bandTable(b);
    case "spec": return specTable(b);
    default: return [para(b, dark, opts)];
  }
}

function darkBlock(nodes) {
  return new Table({ width: { size: W, type: WidthType.DXA }, columnWidths: [W], rows: [new TableRow({ children: [new TableCell({ width: { size: W, type: WidthType.DXA }, shading: { type: ShadingType.CLEAR, fill: NAVY, color: "auto" }, borders: noBorders, margins: { top: 360, bottom: 360, left: 400, right: 400 }, children: nodes })] })] });
}
function hl(text) { return new TextRun({ text, font: BODY, size: SZ.md, color: NAVY, highlight: "yellow" }); }
function companyBlock(lang) {
  const kids = [new Paragraph({ spacing: { before: 360, after: 120 }, keepNext: true, children: [new TextRun({ text: company.role[lang], font: BODY, size: SZ.xs, bold: true, color: BLUE, allCaps: true, characterSpacing: 30 })] })];
  const logo = company.logo && path.join(HERE, company.logo);
  if (logo && fs.existsSync(logo)) kids.push(new Paragraph({ spacing: { after: 100 }, children: [img(logo, 200)] }));
  kids.push(new Paragraph({ spacing: { after: 100 }, children: [new TextRun({ text: company.name, font: HEAD, size: SZ.xl, color: NAVY })] }));
  const labels = { en: { address: "Address", phone: "Phone", email: "Email", website: "Website", todo: "[to be added]" }, fr: { address: "Adresse", phone: "Téléphone", email: "Courriel", website: "Site web", todo: "[à compléter]" } }[lang];
  for (const k of ["address", "phone", "email", "website"]) {
    const v = company[k];
    if (!v) { console.warn("company.json: " + k + " is empty, left out of the printed company block"); continue; }
    kids.push(new Paragraph({ spacing: { after: 60 }, children: [new TextRun({ text: labels[k] + ": ", bold: true, font: BODY, size: SZ.md, color: NAVY }), v ? new TextRun({ text: v, font: BODY, size: SZ.md, color: NAVY }) : hl(labels.todo)] }));
  }
  return kids;
}

function build(lang) {
  const sections = JSON.parse(fs.readFileSync(path.join(HERE, `content.${lang}.json`), "utf8"));
  const logoRev = path.join(BRAND, "medicuria-logo-reversed.png"), sealRev = path.join(BRAND, "medicuria-seal-reversed.png"), logo = path.join(BRAND, "medicuria-logo.png");
  const body = [], cover = [];
  sections.forEach((s, idx) => {
    let first = true;
    if (s.dark) {
      const nodes = [];
      if (idx === 0) {
        nodes.push(new Paragraph({ spacing: { after: 360 }, children: [img(logoRev, 220)] }));
        nodes.push(new Paragraph({ spacing: { after: 120 }, children: runs([{ x: s.blocks[0].r.map(r => r.x).join(""), b: true }], { size: SZ.sm, color: WHITE, caps: true, spacing: 20 }) }));
        for (const b of s.blocks.slice(1)) nodes.push(...blockToNodes(b, lang, true, {}));
        nodes.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 240 }, children: [img(sealRev, 150)] }));
      } else {
        nodes.push(new Paragraph({ spacing: { after: 240 }, children: [img(logoRev, 220)] }));
        let seen = 0;
        for (const b of s.blocks) { if (b.t === "title") seen++; nodes.push(...blockToNodes(b, lang, true, { sub: seen > 1 })); }
        nodes.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 240 }, children: [img(sealRev, 130)] }));
      }
      const tgt = idx === 0 ? cover : body;
      if (idx > 0) tgt.push(new Paragraph({ pageBreakBefore: true, children: [] }));
      tgt.push(darkBlock(nodes));
      if (idx === sections.length - 1) body.push(...companyBlock(lang));
      if (idx === 0) cover.push(new Paragraph({ children: [] }));
      return;
    }
    for (const b of s.blocks) {
      const opts = {};
      if (first && ["eyebrow", "title", "p", "h3"].includes(b.t)) { opts.pageBreakBefore = idx > 1; first = false; }
      body.push(...blockToNodes(b, lang, false, opts));
    }
  });
  const footerText = lang === "fr" ? "Medicuria · medicuria.com · Développé par " + company.name : "Medicuria · medicuria.com · Developed by " + company.name;
  const footer = new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, border: { top: { style: BorderStyle.SINGLE, size: 4, color: LINE, space: 6 } }, children: [new TextRun({ text: footerText + "   |   ", font: BODY, size: SZ.xs, color: MUTED }), new TextRun({ children: [PageNumber.CURRENT], font: BODY, size: SZ.xs, color: MUTED })] })] });
  const doc = new Document({
    creator: company.name, title: lang === "fr" ? "Medicuria : brochure produit" : "Medicuria: product brochure", description: "Medicuria hospital information system brochure",
    styles: { default: { document: { run: { font: BODY, size: SZ.md, color: NAVY } } },
      paragraphStyles: [
        { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: HEAD, size: SZ.x2, color: NAVY, bold: false }, paragraph: { spacing: { before: 200, after: 160 }, keepNext: true, outlineLevel: 0 } },
        { id: "Heading3", name: "Heading 3", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: BODY, size: SZ.lg, color: NAVY, bold: true }, paragraph: { spacing: { before: 240, after: 80 }, keepNext: true, outlineLevel: 2 } },
      ] },
    numbering: { config: [{ reference: "bul", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540, hanging: 270 } } } }] }] },
    sections: [{ properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1134, bottom: 1134, left: 1134, right: 1134, footer: 560 } } }, children: cover },
      { properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1134, bottom: 1134, left: 1134, right: 1134, footer: 560 } } }, footers: { default: footer }, children: body }],
  });
  return Packer.toBuffer(doc).then(buf => { const out = path.join(HERE, "..", "out", `Medicuria-brochure.${lang}.docx`); fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, buf); console.log("wrote", out, buf.length); });
}
(async () => { for (const l of ["en", "fr"]) await build(l); })();
