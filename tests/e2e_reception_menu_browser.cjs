#!/usr/bin/env node
// SYNTHETIC-DATA ONLY browser evidence: every entry of the drawn Reception menu (R08 receptionist, persona "registrar") opens a real page.
// The menu is read from apps/web/lib/app-shell/role-nav.json (drawn.R08, "@Rxx" aliases followed), never hardcoded here. An entry carrying a
// hospital setting (Stock requests: m01.reception.stockRequestsScreen, hidden when HIDDEN) is read through the same address AppShell uses;
// when the setting hides it, the entry must be absent from the sidebar instead of opened.
// Step "reception-menu-every-entry": EN and FR x 1280x800 and 375x812 (phone: the Menu button is opened first), each entry clicked in the
// sidebar. Each page: a visible h1/h2 in main, no "Not available to your role" / "Non accessible à votre rôle" text (the real strings in
// ReceptionDesk.tsx and ReceptionPages.tsx), no denied/refusé alert, no console error or page error, no 5xx response, no horizontal page
// overflow, and the clicked entry is the one sidebar link with aria-current="page". One screenshot per entry.
// The waiting-room display and patient phone self check-in are menu entries (?desk=screen, ?desk=phone) and are walked like the others;
// their public pages (/check-in, the display) are not menu entries and are covered by tests/e2e_reception_queue_browser.cjs.
// Step "reception-menu-print-preview-options" (desktop): on each Reception page with a Print button (Arrivals, Appointments, Today's queue,
// Check-in points, Patient documents, Handover, Reports, Stock requests) the preview opens; Paper is switched (sheet data-paper and pv-<size>
// class follow), Language FR + EN and then the language other than the screen's are chosen (the sheet changes each time), window.print is
// stubbed, Print is clicked and the newest medicuria_operations.m31_print_releases row must carry that language and paper (V1274 columns);
// then FR + EN is chosen and printed again, and that row must carry language "both".
// NOT_VERIFIED only when the page has nothing to print, or when the hospital print-language setting fixes the language (select disabled).
// Every case reports exactly one of PASS, NOT_VERIFIED, BROKEN or BLOCKED (house format, tests/helpers/drawn-module-nav.cjs). Nothing here
// is clinical, security or production acceptance.
// Usage: node tests/e2e_reception_menu_browser.cjs [--lang en|fr|both]
// Env: PLAYWRIGHT_CORE_PATH, CHROME_PATH, MEDICURIA_SYNTHETIC_WEB_PORT (13443), MEDICURIA_SYNTHETIC_OIDC_PORT (13444), E2E_OUT
const path = require("node:path");
const { waitUntil } = require("./helpers/wait-until.cjs");
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");
const { screenEvidenceName } = require("./helpers/screen-evidence-name.cjs");
const { setShellLanguage } = require("./helpers/shell-lang.cjs");
const shellControls = require("./helpers/shell-controls.cjs");
const { personaSignIn } = require("./helpers/persona-sign-in.cjs");
const fx = require("./helpers/reception-staff-fixtures.cjs");
const { Blocked, NotVerified } = require("./helpers/drawn-module-nav.cjs");

const WEB_PORT = process.env.MEDICURIA_SYNTHETIC_WEB_PORT || "13443";
const OIDC_PORT = process.env.MEDICURIA_SYNTHETIC_OIDC_PORT || "13444";
const e2eEnv = require("./helpers/e2e-env.cjs");
const WEB = e2eEnv.WEB_ORIGIN; // E2E_WEB_ORIGIN, default the CI host
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const OUT = process.env.E2E_OUT || path.join(process.cwd(), "e2e-reception-menu-results");
const arg = (name, fallback) => { const i = process.argv.indexOf("--" + name); return i > 0 ? process.argv[i + 1] : fallback; };
const LANGS = arg("lang", "both") === "both" ? ["en", "fr"] : [arg("lang", "en")];
const VIEWPORTS = { desktop: { width: 1280, height: 800 }, phone: { width: 375, height: 812 } };
const ROLE = "R08", PERSONA = "registrar";
// The "no right" wording the reception screens really show (ReceptionDesk.tsx / ReceptionPages.tsx text dictionaries).
const DENIED_TEXT = { en: ["Not available to your role"], fr: ["Non accessible à votre rôle", "Non disponible pour votre rôle"] };
const DENIED_ALERT = { en: /denied/i, fr: /refusé/i };

const roleNav = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "apps/web/lib/app-shell/role-nav.json"), "utf8"));
function drawnMenu(role) {
  let menu = roleNav.drawn[role];
  if (typeof menu === "string" && menu.startsWith("@")) menu = roleNav.drawn[menu.slice(1)];
  if (!menu || typeof menu !== "object") throw new Error(`role-nav.json has no drawn menu for ${role}`);
  return menu;
}
const MENU = drawnMenu(ROLE);
const ENTRIES = [
  ...(MENU.home ? [{ ...MENU.home, href: MENU.home.href || "/workforce", home: true }] : []),
  ...MENU.sections.flatMap(s => s.items), ...(MENU.after || []),
].filter(i => i.href);

const results = [];
const record = (screen, lang, check, status, detail) => {
  results.push({ module: "reception-menu", screen, lang, check, status, detail: detail || "" });
  console.log(`[${lang}] ${screen} ${check}: ${status}${detail ? " - " + detail : ""}`);
};
const statusOf = e => e instanceof Blocked ? "BLOCKED" : e instanceof NotVerified ? "NOT_VERIFIED" : "BROKEN";
const shot = (page, name) => page.screenshot({ path: path.join(OUT, screenEvidenceName(name + ".png").replace(/[^A-Za-z0-9._-]/g, "_")), fullPage: true }).catch(() => {});

const signIn = (page, persona = PERSONA) => personaSignIn(page, WEB, persona, Blocked);
async function setLang(page, lang) {
  await setShellLanguage(page, lang);
  await waitUntil(page, l => document.querySelector("main")?.lang === l, lang, 10000).catch(() => {});
}
// The value of an item's hiding setting, read through the address AppShell reads (null when unreadable: the shown default applies).
async function settingValue(page, setting) {
  return page.evaluate(async s => {
    try {
      const r = await fetch(s.read, { credentials: "same-origin", headers: { accept: "application/json" }, cache: "no-store" });
      if (!r.ok) return null;
      const body = await r.json();
      const e = (body?.settings || []).find(x => x?.key === s.key);
      return typeof e?.value === "string" ? e.value : null;
    } catch { return null; }
  }, setting);
}
const sidebar = page => page.locator("#app-sidebar");
const sameTarget = (a, b) => { const x = new URL(a, WEB), y = new URL(b, WEB); return x.pathname === y.pathname && x.search === y.search; };

async function openFromMenu(page, entry, lang, phone) {
  if (phone) await shellControls.openPhoneMenu(page);
  const link = sidebar(page).getByRole("link", { name: entry[lang], exact: true }).first();
  await link.waitFor({ state: "visible", timeout: 15000 }).catch(() => { throw new Error(`"${entry[lang]}" is not visible in the sidebar`); });
  await Promise.all([page.waitForURL(u => sameTarget(u.toString(), entry.href), { timeout: 20000 }), link.click()]);
  await page.waitForLoadState("domcontentloaded");
}

async function assertPage(page, entry, lang, phone, consoleErrors, serverErrors, clientErrors = []) {
  const title = page.locator("main h1:visible, main h2:visible").first();
  await title.waitFor({ timeout: 15000 }).catch(() => { throw new Error("no visible h1/h2 in main"); });
  if (!((await title.textContent()) || "").trim()) throw new Error("the page title is empty");
  await page.waitForLoadState("networkidle", { timeout: 10000 }).catch(() => {});
  for (const t of DENIED_TEXT[lang]) if (await page.locator("main").getByText(t).count()) throw new Error(`"${t}" is shown`);
  const alerts = await page.locator('main [role=alert], main [role=status], main .cx-error').allTextContents();
  const bad = alerts.find(a => DENIED_ALERT[lang].test(a) || DENIED_ALERT.en.test(a));
  if (bad) throw new Error(`denied banner: ${bad.trim().slice(0, 120)}`);
  if (serverErrors.length) throw new Error(`5xx responses: ${serverErrors.join(", ")}`);
  // Name the refused reads, so a 4xx says which endpoint (a page the role cannot use must not fetch it: AGENTS.md section 6).
  if (consoleErrors.length) throw new Error(`console errors: ${consoleErrors.join(" | ")}${clientErrors.length ? " [" + clientErrors.join(", ") + "]" : ""}`);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (overflow > 1) throw new Error(`horizontal page scroll of ${overflow}px`);
  if (phone) await shellControls.openPhoneMenu(page);
  const active = sidebar(page).locator('a[aria-current="page"]');
  const n = await active.count();
  if (n !== 1) throw new Error(`${n} sidebar links with aria-current="page"; expected 1`);
  const text = ((await active.textContent()) || "").trim();
  if (text !== entry[lang]) throw new Error(`aria-current is on "${text}", expected "${entry[lang]}"`);
  if (phone) await page.keyboard.press("Escape").catch(() => {});
}

// The stack's own postgres, read as admin for evidence only (as tests/e2e_reception_arrivals_browser.cjs); the app uses restricted roles.
const COMPOSE = ["compose", "-f", "deploy/synthetic/compose.yaml", "-f", "deploy/synthetic/compose.e2e.yaml"];
function sql(db, query) {
  return e2eEnv.sql(db, query); // E2E_PG_EXEC: CI compose postgres by default, "demo" for the Patroni leader
}
const OPS = "operations_synthetic_test";
// Reception pages with a print button (drawing 4-reception print previews). Matched by drawn href, so labels stay in role-nav.json.
const PRINT_DESKS = ["arrivals", "appointments", "queue", "points", "documents", "handover", "reports", "stock"];
const PAPER_DB = { A4: "A4", A5: "A5", "80mm": "THERMAL_80" };
// The sheet as the test can see it: the frame address and its document language and headings, or the inline sheet's text.
const sheetState = async (page) => {
  const art = page.locator("[data-reception-print-preview] article.pv-paper").first();
  const paper = await art.getAttribute("data-paper"), cls = (await art.getAttribute("class")) || "";
  const frame = art.locator("iframe.pv-frame");
  let src = null, lang = null, heads = "";
  if (await frame.count()) {
    src = await frame.getAttribute("src");
    const fr = await (await frame.elementHandle()).contentFrame();
    if (fr) { await fr.waitForLoadState("domcontentloaded").catch(() => {});
      lang = await fr.evaluate(() => document.documentElement.lang || "").catch(() => null);
      heads = await fr.evaluate(() => [...document.querySelectorAll("h1,h2,h3,th")].map(e => e.textContent.trim()).join("|")).catch(() => ""); }
  } else { lang = await art.evaluate(e => e.closest("[lang]")?.getAttribute("lang") || ""); heads = await art.evaluate(e => [...e.querySelectorAll("h1,h2,h3,th")].map(x => x.textContent.trim()).join("|") || e.innerText.slice(0, 400)); }
  return { paper, cls, src, lang, heads };
};
async function printOptions(page, lang) {
  const btn = page.locator("main [data-reception-print], main button").filter({ has: page.locator("svg.lucide-printer") }).first();
  if (!(await btn.count())) throw new NotVerified("the page has nothing to print on this synthetic day (no Print button)");
  await btn.click();
  const dlg = page.locator("[data-reception-print-preview]").first();
  await dlg.waitFor({ timeout: 10000 }).catch(() => { throw new Error("the print preview did not open"); });
  const [paperSel, langSel] = [dlg.locator(".pv-bar select").nth(0), dlg.locator(".pv-bar select").nth(1)];
  // Paper: switch to another offered size; the sheet's data-paper and pv-<size> class must follow.
  const before = await sheetState(page);
  const target = ["A5", "A4", "80mm"].find(p => p !== before.paper);
  await paperSel.selectOption(target);
  await waitUntil(page, t => document.querySelector("[data-reception-print-preview] article.pv-paper")?.getAttribute("data-paper") === t, target, 5000)
    .catch(() => { throw new Error(`Paper ${target} chosen but the sheet stayed ${before.paper}`); });
  const afterPaper = await sheetState(page);
  if (!afterPaper.cls.includes("pv-" + target)) throw new Error(`sheet class "${afterPaper.cls}" lacks pv-${target}`);
  // Language: EN, FR and FR + EN offered; the sheet must change with each, and the record uses the chosen one.
  if (await langSel.isDisabled()) throw new NotVerified("the print language is fixed by the hospital print-language setting (select disabled); paper switch PASSED");
  const values = await langSel.locator("option").evaluateAll(o => o.map(x => x.value));
  for (const v of ["en", "fr", "both"]) if (!values.includes(v)) throw new Error(`Language option ${v} not offered (${values.join(",")})`);
  const chosen = lang === "en" ? "fr" : "en"; // the language other than the screen's, so a change proves the choice and not the shell
  const seen = {};
  // The preview may open on "both" already (the hospital print-language setting): the other language comes first, so each choice is a real change.
  for (const v of [chosen, "both"]) {
    const prev = await sheetState(page);
    await langSel.selectOption(v);
    await page.waitForTimeout(800);
    const cur = await sheetState(page);
    if (cur.src === prev.src && cur.heads === prev.heads && cur.lang === prev.lang) throw new Error(`Language ${v} chosen but the sheet did not change`);
    seen[v] = cur;
  }
  if (seen[chosen].lang && seen[chosen].lang !== chosen) throw new Error(`sheet language is "${seen[chosen].lang}", expected "${chosen}"`);
  // Print: window.print stubbed (page and frame), then the M31 release must carry the chosen language and paper (V1274 columns).
  await page.evaluate(() => { window.print = () => {}; document.querySelectorAll("iframe").forEach(f => { try { f.contentWindow.print = () => {}; } catch {} }); });
  // Print once per language: the chosen single language, then FR + EN, which V1274 records as "both" (not as its first language).
  for (const v of [chosen, "both"]) {
    await langSel.selectOption(v); await page.waitForTimeout(800); // the walk above ended on "both"
    const t0 = sql(OPS, "SELECT clock_timestamp()");
    await dlg.locator("[data-reception-print-confirm]").click();
    await dlg.locator("[role=status]").first().waitFor({ timeout: 15000 }).catch(() => {});
    let row = "";
    for (let i = 0; i < 20 && !row; i++) {
      row = sql(OPS, `SELECT language||'/'||paper FROM medicuria_operations.m31_print_releases WHERE printed_at >= '${t0}' ORDER BY printed_at DESC LIMIT 1`);
      if (!row) await page.waitForTimeout(500);
    }
    const want = `${v}/${PAPER_DB[target]}`;
    if (!row) throw new Error(`no m31_print_releases row after Print (${v})`);
    if (row !== want) throw new Error(`print release recorded ${row}, expected ${want}`);
  }
  const close = dlg.getByRole("button", { name: lang === "fr" ? "Fermer" : "Close", exact: true }).first();
  if (await close.count()) await close.click(); else await page.keyboard.press("Escape");
}

async function bff(page, method, url, body, key) {
  return page.evaluate(async ([m, u, b, k]) => {
    const csrf = (document.cookie.split("; ").find(c => c.startsWith("__Host-synq_ops_csrf=")) || "").split("=").slice(1).join("=");
    const headers = { accept: "application/json", "x-synq-ops-csrf": csrf };
    if (b !== null) headers["Content-Type"] = "application/json";
    if (k) headers["Idempotency-Key"] = k;
    const r = await fetch(u, { method: m, cache: "no-store", headers, body: b === null ? undefined : JSON.stringify(b) });
    let json = null; try { json = await r.json(); } catch { json = null; }
    return { status: r.status, json };
  }, [method, url, body ?? null, key || null]);
}
// My workday and Team & roster read the signed-in person's own HR record; a fresh stack has none for the registrar (403 / 400
// staff_record_not_linked). HR links one SYNTHETIC record through the app's own routes. A failure is only logged: the walk then
// reports those two pages BROKEN as before.
async function linkStaffRecord(browser) {
  const as = async (persona, fn) => {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
    try { const p = await ctx.newPage(); await signIn(p, persona); return await fn(p); } finally { await ctx.close(); }
  };
  try {
    fx.guardOrigin(WEB);
    // The registrar's account id: the writer of a print release it records itself (it holds m31:print).
    const me = await as(PERSONA, async p => {
      const id = e2eEnv.newUuid();
      const r = await bff(p, "POST", "/api/operations/proxy/M31/print-releases", { commandId: id, documentKind: "RECEPTION_SHEET",
        documentRef: "SYNTHETIC-E2E-menu", documentVersion: 1, documentTitle: "SYNTHETIC-E2E menu fixture", purpose: null }, id);
      if (!/^[0-9a-f-]{36}$/.test(String(r.json?.releaseId))) throw new Error(`print release answered ${r.status}`);
      return sql(OPS, `SELECT actor_id FROM medicuria_operations.m31_print_releases WHERE release_id='${r.json.releaseId}'`);
    });
    const res = await as(process.env.E2E_HR_PERSONA || "hrofficer", p => fx.ensureRegistrarStaffRecord({ page: p, bff, me }));
    console.log(`fixture registrar staff record: ${res.status}`);
    console.log(`fixture registrar staff record activated: ${await fx.activateRegistrarStaffRecord({ as, bff, staffNumber: res.staffNumber })}`);
  } catch (e) { console.log(`fixture registrar staff record: failed: ${String(e.message).slice(0, 200)}`); }
}

async function walk(browser, lang, vpName) {
  const phone = vpName === "phone";
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: VIEWPORTS[vpName], ...(phone ? { isMobile: true, hasTouch: true } : {}) });
  const page = await ctx.newPage();
  let consoleErrors = [], serverErrors = [], clientErrors = [];
  page.on("console", m => { if (m.type() === "error") consoleErrors.push(m.text().slice(0, 160)); });
  page.on("pageerror", e => consoleErrors.push(String(e).slice(0, 160)));
  page.on("response", r => { if (r.status() >= 500) serverErrors.push(`${r.status()} ${new URL(r.url()).pathname}`);
    else if (r.status() >= 400 && r.status() !== 401) clientErrors.push(`${r.status()} ${new URL(r.url()).pathname}${new URL(r.url()).search.slice(0, 60)}`); });
  try { await signIn(page); await setLang(page, lang); }
  catch (e) { record(`${ROLE}:sign-in`, lang, `reception-menu-every-entry ${vpName}`, statusOf(e), String(e.message).slice(0, 300)); await ctx.close(); return; }
  for (const entry of ENTRIES) {
    const id = `${ROLE}:${entry.en}`, check = `reception-menu-every-entry ${vpName}`;
    try {
      if (entry.setting) {
        const v = await settingValue(page, entry.setting);
        if (v === entry.setting.hideWhen) {
          if (phone) await shellControls.openPhoneMenu(page);
          const n = await sidebar(page).getByRole("link", { name: entry[lang], exact: true }).count();
          if (phone) await page.keyboard.press("Escape").catch(() => {});
          if (n) throw new Error(`setting ${entry.setting.key}=${v} should hide "${entry[lang]}" but it is in the sidebar`);
          record(id, lang, check, "PASS", `hidden by ${entry.setting.key}=${v}`);
          continue;
        }
      }
      if (entry.area) {
        // AppShell lists an item with an area only when this session may open that area (canOpen). Absent from the sidebar:
        // open its address; a page that refuses the role proves the hiding was right, but the entry itself stays unproven.
        if (phone) await shellControls.openPhoneMenu(page);
        const n = await sidebar(page).getByRole("link", { name: entry[lang], exact: true }).count();
        if (phone) await page.keyboard.press("Escape").catch(() => {});
        if (!n) {
          await page.goto(new URL(entry.href, WEB).toString(), { waitUntil: "domcontentloaded" });
          await page.locator('[data-stock-off="hidden"], [data-stock-off="denied"], main h1, main h2').first().waitFor({ timeout: 15000 }).catch(() => {});
          const refused = (await page.locator('[data-stock-off="denied"]').count()) || (await page.locator("main").innerText().catch(() => "").then(txt => DENIED_TEXT[lang].some(w => txt.includes(w))));
          if (!refused) throw new Error(`"${entry[lang]}" is not in the sidebar, yet its page (${entry.href}) opens for this session`);
          record(id, lang, check, "NOT_VERIFIED", `hidden: this ${PERSONA} session may not open area ${entry.area} in this stack (page refuses the role)`);
          await shot(page, `${lang}-${vpName}-${entry.en}`);
          continue;
        }
      }
      consoleErrors = []; serverErrors = []; clientErrors.length = 0;
      await openFromMenu(page, entry, lang, phone);
      await assertPage(page, entry, lang, phone, consoleErrors, serverErrors, clientErrors);
      record(id, lang, check, "PASS");
    } catch (e) { record(id, lang, check, statusOf(e), String(e.message).slice(0, 300)); }
    await shot(page, `${lang}-${vpName}-${entry.en}`);
    const desk = new URL(entry.href, WEB).searchParams.get("desk");
    if (!phone && PRINT_DESKS.includes(desk) && sameTarget(page.url(), entry.href)) {
      try { await printOptions(page, lang); record(id, lang, "reception-menu-print-preview-options", "PASS"); }
      catch (e) { record(id, lang, "reception-menu-print-preview-options", statusOf(e), String(e.message).slice(0, 300)); }
      await shot(page, `${lang}-${vpName}-${entry.en}-print-options`);
      // A failed step can leave the modal preview open, which would block every later sidebar click: close it (Escape) and check.
      const dlg = page.locator("[data-reception-print-preview]");
      if (await dlg.count()) { await page.keyboard.press("Escape").catch(() => {}); await dlg.first().waitFor({ state: "detached", timeout: 5000 }).catch(() => {}); }
      if (await dlg.count()) await page.goto(new URL(entry.href, WEB).toString(), { waitUntil: "domcontentloaded" }).catch(() => {});
    }
  }
  await ctx.close();
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ headless: true, executablePath: CHROME,
    args: [`--host-resolver-rules=MAP web-synthetic.test 127.0.0.1:${WEB_PORT}, MAP oidc-synthetic.test 127.0.0.1:${OIDC_PORT}`, "--no-sandbox"] });
  try { await linkStaffRecord(browser);
    for (const lang of LANGS) for (const vp of Object.keys(VIEWPORTS)) await walk(browser, lang, vp); }
  finally { await browser.close(); }
  const count = s => results.filter(r => r.status === s).length;
  const ids = [...new Set(results.map(r => r.screen))];
  const perScreen = Object.fromEntries(ids.map(s => {
    const rs = results.filter(r => r.screen === s);
    return [s, rs.some(r => r.status === "BROKEN") ? "BROKEN" : rs.some(r => r.status === "BLOCKED") ? "BLOCKED" : rs.every(r => r.status === "PASS") ? "PASS" : "NOT_VERIFIED"];
  }));
  const summary = { module: "reception-menu", drawn: true, roles: [{ role: ROLE, persona: PERSONA, items: ENTRIES.map(e => e.en) }],
    sha: process.env.GITHUB_SHA || null,
    run: process.env.GITHUB_RUN_ID ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : null,
    cases: results.length, pass: count("PASS"), notVerified: count("NOT_VERIFIED"), broken: count("BROKEN"), blocked: count("BLOCKED"), perScreen, results };
  fs.writeFileSync(path.join(OUT, "summary.json"), JSON.stringify(summary, null, 2));
  console.log(`SUMMARY reception-menu pass=${summary.pass} not_verified=${summary.notVerified} broken=${summary.broken} blocked=${summary.blocked} perScreen=${JSON.stringify(perScreen)}`);
  process.exitCode = summary.broken ? 1 : 0;
})().catch(e => { console.error(e); process.exitCode = 1; });
