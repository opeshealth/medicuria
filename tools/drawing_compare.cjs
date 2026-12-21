"use strict";
// Side-by-side comparison of an approved drawing with the running build. Both are real pages, so both are opened in ONE hidden browser and
// what a person can see is read from each: headings, buttons, columns, labels, hints, choices, filters, icons, sizes and colours, EN and FR.
// Read-only: it opens pages, tabs and header forms; it never saves, sends or prints. Demo or a local address only, never live.
//   node tools/drawing_compare.cjs <config.json> <out folder>     (PLAYWRIGHT_CORE_PATH, CHROME_PATH)
// config: {"drawing":"docs/drawings/4-reception.html","role":"job-receptionist","pages":{"Arrivals":"/workforce?desk=arrivals",...}}
const fs = require("node:fs"), path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");
const cfg = JSON.parse(fs.readFileSync(process.argv[2], "utf8")), out = process.argv[3];
const WEB = (process.env.E2E_WEB_ORIGIN || "https://medicuria.hospital:13443").replace(/\/+$/, "");
if (!/^https?:\/\/(localhost|127\.0\.0\.1|[\w.-]+\.test|medicuria\.hospital)(:\d+)?$/.test(WEB)) throw new Error("demo or local only");

const LANG_COOKIE = "synq_lang"; // LANGUAGE_PREFERENCE of the web app

// Runs inside the page: everything visible that is not patient or sample data.
function read(root) {
  const roots = [...document.querySelectorAll(root)]; if (!roots.length) return null;
  const el = { querySelectorAll: q => roots.flatMap(r => [...r.querySelectorAll(q)]) };
  const seen = e => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 1 && r.height > 1 && c.visibility !== "hidden" && c.display !== "none" && +c.opacity !== 0; };
  // Counts and amounts differ by design: digits are read as #, and a trailing count is dropped.
  const clean = s => (s || "").replace(/[↑↓⇅]/g, "").replace(/\s+/g, " ").replace(/\d+/g, "#").replace(/( ?\(?#\)?)+$/, "").trim();
  const own = e => { const c = e.cloneNode(true); c.querySelectorAll("input,select,textarea,svg,i,.sr-only,script,style").forEach(x => x.remove());
    c.querySelectorAll("[class*=sr-only],[class*=srOnly],[class*=visuallyHidden],[class*=visually-hidden],[hidden]").forEach(x => x.remove()); return clean(c.textContent); };
  const list = [], add = (kind, text, e, more) => { if (text && seen(e)) { const c = getComputedStyle(e); list.push({ kind, text, size: c.fontSize, weight: c.fontWeight, color: c.color, back: c.backgroundColor, ...more }); } };
  el.querySelectorAll("h1,h2,h3,.h1,.h2,.pt").forEach(e => add("heading", own(e), e));
  el.querySelectorAll("th").forEach(e => add("column", own(e), e));
  el.querySelectorAll("button,a[href]").forEach(e => { if (e.closest("th")) return;
    const row = !!e.closest("tbody,li"); add("button", own(e), e, { row, icon: !!e.querySelector("svg,i.ti") }); });
  el.querySelectorAll("label").forEach(e => add("label", own(e), e));
  el.querySelectorAll("input[placeholder],textarea[placeholder]").forEach(e => add("hint", clean(e.placeholder), e));
  el.querySelectorAll("select").forEach(e => { const l = (e.labels && e.labels[0] && own(e.labels[0])) || e.getAttribute("aria-label") || ""; [...e.options].forEach(o => { if (seen(e)) list.push({ kind: "choice", text: clean(o.textContent), of: clean(l) }); }); });
  return list;
}
// One line per text and kind; order is compared per kind on the texts both sides have.
function diff(d, b) {
  const r = { compared: 0, same: 0, missing: [], extra: [], order: [], style: [] };
  for (const kind of new Set([...d, ...b].map(x => x.kind))) {
    const key = x => x.text + (x.of ? " [" + x.of + "]" : ""), uniq = l => [...new Map(l.filter(x => x.kind === kind).map(x => [key(x), x])).values()];
    const D = uniq(d), B = uniq(b), dk = D.map(key), bk = B.map(key), both = dk.filter(k => bk.includes(k));
    r.compared += D.length; r.same += both.length;
    // A row button that is absent may only mean the demo has no row in that state today: reported apart.
    dk.filter(k => !bk.includes(k)).forEach(k => r.missing.push((D[dk.indexOf(k)].row ? "(needs a row) " : "") + kind + ": " + k));
    bk.filter(k => !dk.includes(k)).forEach(k => r.extra.push(kind + ": " + k));
    const o = bk.filter(k => dk.includes(k)); if (o.join("|") !== both.join("|")) r.order.push(kind + ": drawn " + both.join(" · ") + "  || built " + o.join(" · "));
    for (const k of both) { const x = D[dk.indexOf(k)], y = B[bk.indexOf(k)], s = [];
      for (const p of ["size", "weight", "color", "back"]) if (x[p] !== y[p] && x[p] !== undefined) s.push(p + " " + x[p] + " -> " + y[p]);
      if (x.icon !== undefined && x.icon !== y.icon) s.push(x.icon ? "icon missing" : "icon not drawn"); if (s.length) r.style.push(kind + ": " + k + " (" + s.join("; ") + ")"); }
  }
  return r;
}
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe" });
  const stop = setTimeout(() => { console.error("stopped: too long"); b.close().finally(() => process.exit(3)); }, +(process.env.COMPARE_LIMIT_MS || 240000));
  const result = {}, seenLists = {};
  try {
    const opt = { viewport: { width: 1672, height: 1000 }, ignoreHTTPSErrors: true };
    // English and French run side by side, each with its own pages and its own sign-in.
    await Promise.all(["en", "fr"].map(async lang => {
      const draw = await (await b.newContext(opt)).newPage(), web = await (await b.newContext(opt)).newPage();
      await draw.goto("file:///" + path.resolve(cfg.drawing).replace(/\\/g, "/")); await draw.waitForTimeout(1200);
      if (cfg.drawingRole) { await draw.selectOption("#cx-role", cfg.drawingRole); await draw.waitForTimeout(300); } // drawings that hold several roles
      await web.goto(WEB + "/login?lang=" + lang).catch(() => web.goto(WEB + "/login?lang=" + lang)); await web.selectOption("select:has(option[value='" + cfg.role + "'])", cfg.role);
      await Promise.all([web.waitForURL(/\/workforce/, { timeout: 40000 }), web.evaluate(r => document.querySelector("option[value='" + r + "']").closest("form").requestSubmit(), cfg.role)]);
      await web.context().addCookies([{ name: cfg.langCookie || LANG_COOKIE, value: lang, url: WEB }]);
      const nav = async name => { // the drawing understands its own clicks in English only, so every step starts there
        await draw.evaluate(() => { delete document.documentElement.dataset.fr; document.body.click(); }); await draw.waitForTimeout(60);
        await draw.evaluate(n => [...document.querySelectorAll("button.nav")].find(x => x.textContent.trim() === n).click(), name); await draw.waitForTimeout(60); };
      const french = async () => { if (lang === "fr") { await draw.evaluate(() => { document.documentElement.dataset.fr = "1"; document.body.click(); }); await draw.waitForTimeout(150); } };
      const save = async (name, note) => {
        const D = await draw.evaluate(read, cfg.drawingRoot || ".page"), B = await web.evaluate(read, cfg.buildRoot || "main, [role=dialog]");
        const file = name.replace(/\W+/g, "-") + "-" + lang; await draw.screenshot({ path: path.join(out, file + "-drawing.png") }); await web.screenshot({ path: path.join(out, file + "-build.png") });
        seenLists[name + " " + lang] = { D, B };
        result[name + " " + lang] = D && B && !note ? diff(D, B) : { error: note || (D ? "build page not read: " + web.url() : "drawing page not read") };
        fs.writeFileSync(path.join(out, "differences.json"), JSON.stringify(result, null, 1)); };
      // A busy PC can drop one connection: a page is asked for three times before it counts as a failure.
      const visit = async u => { for (let i = 1; ; i++) try { return await web.goto(u, { waitUntil: "domcontentloaded" }); } catch (e) { if (i === 3) throw e; await web.waitForTimeout(3000); } };
      const open = async url => { await visit(WEB + url + (url.includes("?") ? "&" : "?") + "lang=" + lang); await web.waitForSelector(cfg.ready || "main h1, main h2", { timeout: 15000 }).catch(() => {}); 
        // A page is read only when its text has stopped growing (names and lists arrive one after another), 12 seconds at most.
        for (let last = -1, still = 0, until = Date.now() + 12000; still < 4 && Date.now() < until;) { await web.waitForTimeout(600); const n = await web.evaluate(() => (document.querySelector("main") || document.body).innerText.length); still = n === last ? still + 1 : 0; last = n; } };
      for (const [name, url] of Object.entries(cfg.pages)) {
        await nav(name); await french(); await open(url); await save(name);
        // "opens": buttons that only open a tab or an empty form, listed by hand in the config. Never list one that saves, sends or prints.
        for (const button of (cfg.opens || {})[name] || []) {
          await nav(name); const find = "[...document.querySelectorAll('.page button')]";
          const at = await draw.evaluate(([f, t]) => eval(f).findIndex(x => x.textContent.replace(/\s+/g, " ").trim().startsWith(t)), [find, button]);
          if (at < 0) { result[name + " > " + button + " " + lang] = { error: "not in the drawing" }; continue; }
          await french(); const label = await draw.evaluate(([f, i]) => eval(f)[i].textContent.replace(/\s+/g, " ").replace(/ ?\d+$/, "").trim(), [find, at]);
          await nav(name); await draw.evaluate(([f, i]) => eval(f)[i].click(), [find, at]); await draw.waitForTimeout(80); await french();
          await open(url); const hit = await web.evaluate(t => { const x = [...document.querySelectorAll("main button, main a, main [role=tab]")].find(e => !e.closest("tbody") && e.textContent.replace(/\s+/g, " ").trim().startsWith(t)); if (x) x.click(); return !!x; }, label);
          await web.waitForTimeout(500); await save(name + " > " + button, hit ? "" : "button not in the build: " + label);
        }
      }
    }));
  } finally { clearTimeout(stop); await b.close(); }
  // French, word for word: the same button or label on both sides in English, with the French each side gives it.
  const french = {}, pair = (a, b) => a && b && a.length === b.length && a.every((x, i) => x.kind === b[i].kind) ? a.map((x, i) => [x.kind + "|" + x.text, b[i].text]) : null;
  for (const k of Object.keys(seenLists).filter(k => k.endsWith(" en"))) { const f = seenLists[k.slice(0, -3) + " fr"], e = seenLists[k]; if (!f) continue;
    const d = pair(e.D, f.D), b = pair(e.B, f.B); if (!d || !b) { console.log("French not paired:", k.slice(0, -3), d ? "" : "drawing", b ? "" : "build"); continue; }
    const m = new Map(b); for (const [t, x] of d) if (m.has(t) && m.get(t) !== x) french[t] = { drawn: x, built: m.get(t), page: k.slice(0, -3) }; }
  fs.writeFileSync(path.join(out, "french.json"), JSON.stringify(french, null, 1));
  let c = 0, s = 0; for (const [k, r] of Object.entries(result)) { if (r.error) { console.log(k, "ERROR", r.error); continue; } c += r.compared; s += r.same; console.log(k.padEnd(26), r.same + "/" + r.compared, "missing", r.missing.length, "extra", r.extra.length, "order", r.order.length, "style", r.style.length); }
  console.log("TOTAL same", s, "of", c);
})().catch(e => { console.error("FAILED", String(e).slice(0, 400)); process.exit(1); });
