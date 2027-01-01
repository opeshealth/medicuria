#!/usr/bin/env node
const { screenEvidenceName } = require("./helpers/screen-evidence-name.cjs");
// SYNTHETIC-DATA ONLY navigation runner for M10 Nursing care (GATED BUILD, Issue #71) (worker w7, navigation work order ORIGINAL_CLAUDE).
// Drives system Chrome through deploy/synthetic (compose.yaml + compose.e2e.yaml). Each case reports exactly one of
// PASS, NOT_VERIFIED, BROKEN or BLOCKED. A case that could not run is never a PASS. No clinical, security or acceptance claim is made.
// No patient data is put in URLs or logs: only screen IDs and HTTP statuses are logged.
// Env: PLAYWRIGHT_CORE_PATH, CHROME_PATH, MEDICURIA_SYNTHETIC_WEB_PORT (13443), MEDICURIA_SYNTHETIC_OIDC_PORT (13444), E2E_OUT
const path = require("node:path");
const fs = require("node:fs");
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");
const shellControls = require("./helpers/shell-controls.cjs");

const MODULE = "M10";
const PERSONA = "nurseplanner";
const WEB_PORT = process.env.MEDICURIA_SYNTHETIC_WEB_PORT || "13443";
const OIDC_PORT = process.env.MEDICURIA_SYNTHETIC_OIDC_PORT || "13444";
const WEB = `https://web-synthetic.test:${WEB_PORT}`;
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const OUT = process.env.E2E_OUT || path.join(process.cwd(), "e2e-nav-m10-results");
const catalog = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "apps/web/lib/app-shell/catalog.json"), "utf8"));
const group = catalog.groups.find(g => g.modules.some(m => m.id === MODULE));
const mod = group.modules.find(m => m.id === MODULE);
const stripHash = r => r.split("#")[0];

const results = [];
function record(screen, lang, check, status, detail) {
  results.push({ module: MODULE, screen, lang, check, status, detail: detail || "" });
  console.log(`[${lang}] ${screen} ${check}: ${status}${detail ? " - " + detail : ""}`);
}
async function check(screen, lang, name, fn) {
  try { await fn(); record(screen, lang, name, "PASS"); }
  catch (e) {
    record(screen, lang, name, e instanceof NotVerified ? "NOT_VERIFIED" : "BROKEN", String(e.message).slice(0, 300));
  }
}
class NotVerified extends Error {}

const staffArea = require("./e2e_staff_work_area.cjs");
const signIn = (page, persona = PERSONA) => staffArea.signIn(page, WEB, persona);
const API = "/api/nursing/proxy/my-tasks?limit=1";
// Since 13 Dec 2026 the nurse (R06) sees the drawn sidebar (role-nav.json drawn.R06): no breadcrumbs, no in-page nursing task bar.
// Each M10 screen is lit by the drawn item whose ids hold it (Inpatients, Tasks, Handover); the runner checks that item instead.
const drawnNav = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "apps/web/lib/app-shell/role-nav.json"), "utf8")).drawn.R06;
const drawnItems = [...drawnNav.sections.flatMap(s => s.items), ...(drawnNav.after || [])];
const drawnItemFor = screen => drawnItems.find(i => (i.ids || []).includes(screen.id));
const drawnLink = (page, item, lang) => page.locator("#app-sidebar").getByRole("link", { name: item[lang], exact: true });
// The drawn item opens its address (href) or the first of its pages this session may open, so a click may land on any of its M10 pages.
const itemRoutes = item => item.href ? [item.href.split("?")[0]] : mod.screens.filter(s => (item.ids || []).includes(s.id)).map(s => stripHash(s.route));
const setShellLang = shellControls.setShellLang;
// The nurse has one drawn Tasks page: "new task" (M10-S02) and "task rules" (M10-S05) open it at their own address (nurseView in NursingWorkbench.tsx).
const shownScreen = screen => ["M10-S02", "M10-S05"].includes(screen.id) ? "M10-S03" : screen.id;
// Screens whose address opens a form at once: the id of the field that takes the cursor on arrival.
const ARRIVES_IN_FIELD = { "M10-S02": "nt-new-what" };
async function assertRealScreen(page, screen) {
  const real = page.locator(`[data-real-screen-id="${shownScreen(screen)}"]`);
  const placeholder = page.locator(`[data-domain-state="unintegrated"]`);
  await Promise.race([real.first().waitFor({ timeout: 15000 }), placeholder.first().waitFor({ timeout: 15000 })]).catch(() => {});
  if (await placeholder.count()) throw new Error("route renders the unintegrated placeholder, not the real task");
  if (!(await real.count())) throw new Error("real screen marker data-real-screen-id not rendered");
}
async function assertActive(page, screen, lang) {
  const url = new URL(page.url());
  if (url.pathname !== stripHash(screen.route)) throw new Error(`path is ${url.pathname}`);
  if (url.search) throw new Error("unexpected query string on a canonical route");
  if (url.hash) throw new Error("identifier or fragment left in the URL");
  const active = page.locator('#app-sidebar a[aria-current="page"]');
  const item = drawnItemFor(screen);
  // A screen no drawn nurse item holds (M10-S01 ward nursing worklist) lights no item, as tests/helpers/drawn-module-nav.cjs expects.
  if (!item) { await page.waitForTimeout(500); const none = await active.count(); if (none !== 0) throw new Error(`${none} active sidebar items; no drawn item holds this screen`); return; }
  await active.first().waitFor({ state: "attached" });
  const n = await active.count();
  if (n !== 1) throw new Error(`${n} active sidebar items`);
  const text = ((await active.textContent()) || "").trim();
  if (text !== item[lang]) throw new Error(`active drawn item is "${text}", expected "${item[lang]}"`);
  if (await page.locator('nav[aria-label="Breadcrumb"], nav[aria-label="Fil d’Ariane"]').count()) throw new Error("a breadcrumb is shown; the drawing has none");
}

// Requests go through the page so they use the browser's host mapping and the page's own cookies.
async function pageGet(page, url) {
  return page.evaluate(async u => {
    const r = await fetch(u, { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } });
    return { status: r.status, text: await r.text() };
  }, url.replace(WEB, ""));
}

async function screenCases(ctx, screen, lang) {
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(String(e).slice(0, 160)));
  try {
    await check(screen.id, lang, "sign-in", () => signIn(page));
    await check(screen.id, lang, "click drawn sidebar item", async () => {
      const item = drawnItemFor(screen);
      if (!item) throw new NotVerified("no drawn nurse item holds this screen (role-nav.json drawn.R06); it is reached by address only");
      await page.goto(WEB + "/workforce", { waitUntil: "domcontentloaded" });
      await setShellLang(page, lang);
      await drawnLink(page, item, lang).click();
      const routes = itemRoutes(item);
      await page.waitForURL(u => routes.includes(u.pathname), { timeout: 15000 }).catch(() => { throw new Error(`the drawn item "${item[lang]}" did not open one of its pages`); });
      const landed = mod.screens.find(s => stripHash(s.route) === new URL(page.url()).pathname);
      if (landed) { await assertRealScreen(page, landed); await assertActive(page, landed, lang); }
      else if (((await page.locator('#app-sidebar a[aria-current="page"]').textContent()) || "").trim() !== item[lang]) throw new Error("the opened page does not light its drawn item");
    });
    await check(screen.id, lang, "deep link", async () => {
      await page.goto(WEB + screen.route, { waitUntil: "domcontentloaded" });
      await setShellLang(page, lang);
      await assertRealScreen(page, screen);
      await assertActive(page, screen, lang);
    });
    await check(screen.id, lang, "refresh", async () => {
      await page.reload({ waitUntil: "domcontentloaded" });
      await assertRealScreen(page, screen);
      await assertActive(page, screen, lang);
    });
    await check(screen.id, lang, "back/forward", async () => {
      // Leave through another drawn item, then return with Back and leave again with Forward.
      const own = drawnItemFor(screen);
      const other = drawnItems.find(i => i !== own && (i.ids || []).some(id => id.startsWith("M10-")));
      await drawnLink(page, other, lang).click();
      const otherRoutes = itemRoutes(other);
      await page.waitForURL(u => otherRoutes.includes(u.pathname), { timeout: 15000 });
      const otherPath = new URL(page.url()).pathname;
      // Same-document history: goBack can settle on the router's own replaceState, so wait for the route itself.
      await page.goBack({ waitUntil: "domcontentloaded" });
      await page.waitForURL(u => u.pathname === stripHash(screen.route), { timeout: 15000 }).catch(() => { throw new Error("Back did not return to the screen"); });
      await assertRealScreen(page, screen);
      await page.goForward({ waitUntil: "domcontentloaded" });
      await page.waitForURL(u => u.pathname === otherPath, { timeout: 15000 }).catch(() => { throw new Error("Forward did not return to the next page"); });
      await page.goBack({ waitUntil: "domcontentloaded" });
    });
    await check(screen.id, lang, "locale", async () => {
      await page.goto(WEB + screen.route, { waitUntil: "domcontentloaded" });
      await setShellLang(page, lang);
      await assertRealScreen(page, screen);
      const active = page.locator('#app-sidebar a[aria-current="page"]');
      const text = ((await active.first().textContent()) || "").trim();
      if (text !== drawnItemFor(screen)?.[lang]) throw new Error(`shell label "${text}" not in ${lang}`);
      const screenLang = await page.locator(`[data-real-screen-id="${shownScreen(screen)}"]`).first().getAttribute("lang");
      if (screenLang !== lang) throw new Error("nursing body language differs from the shell");
    });
    await check(screen.id, lang, "keyboard focus", async () => {
      await page.goto(WEB + screen.route, { waitUntil: "domcontentloaded" });
      // "New task" opens the Tasks page with its form ready to write: the cursor arrives in the form's first field (NurseNewTask.tsx). Tab pressed
      // before or after that moment gave two different wrong answers. Here the arrival is waited for and checked, then the keyboard starts from the
      // top of the document, where the skip link must be the first stop.
      const arrives = ARRIVES_IN_FIELD[screen.id];
      if (arrives) {
        // No form on the page after ten seconds (a list the nurse may not write in): the page is then checked as any other.
        const took = await page.waitForFunction(id => document.activeElement?.id === id, arrives, { timeout: 10000 }).then(() => true, () => false);
        // Whether the form took the cursor is not this check's question (the skip link is); it is noted and the keyboard starts from the top.
        if (!took && await page.locator("#" + arrives).count()) console.log(`[${lang}] ${screen.id} note: the form that opens on arrival did not take the cursor within 10 s`);
        await page.evaluate(() => { document.body.tabIndex = -1; document.body.focus(); });
      }
      await page.keyboard.press("Tab");
      const first = await page.evaluate(() => document.activeElement && document.activeElement.getAttribute("href"));
      if (first !== "#app-content") throw new Error(`first Tab stop is ${first}, expected the skip link`);
      await page.keyboard.press("Enter");
      const focused = await page.evaluate(() => document.activeElement && document.activeElement.id);
      if (focused !== "app-content") throw new Error("skip link did not move focus to the content");
    });
    await check(screen.id, lang, "scoped nursing worklist", async () => {
      const response = await pageGet(page, API);
      if (response.status !== 200 || !Array.isArray(JSON.parse(response.text).tasks)) throw new Error("nurse planner worklist returned " + response.status);
    });
    await check(screen.id, lang, "signed-out session", async () => {
      await page.goto(WEB + screen.route);
      await ctx.clearCookies();
      await page.reload();
      await shellControls.waitSignedOut(page);
      const response = await pageGet(page, API);
      if (response.status !== 401) throw new Error("signed-out protected read returned " + response.status);
    });
    await check(screen.id, lang, "role denied", async () => {
      await signIn(page, "clinician");
      const response = await pageGet(page, API);
      if (response.status !== 403) throw new Error("clinical role without nursing task permission returned " + response.status);
    });
    if (errors.length) record(screen.id, lang, "page errors", "BROKEN", errors.join(" | "));
  } finally {
    await page.screenshot({ path: path.join(OUT, screenEvidenceName(`${lang}-${screen.id}.png`)), fullPage: true }).catch(() => {});
    await page.close();
  }
}

async function unsignedCase(browser, screen) {
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  await check(screen.id, "en", "unsigned deep link", async () => {
    await page.goto(WEB + screen.route, { waitUntil: "domcontentloaded" });
    await shellControls.waitSignedOut(page);
    if (await page.locator('main[data-real-screen-id] table tbody tr').count()) throw new Error("unsigned visitor sees nursing rows");
    const api = await pageGet(page, API);
    if (api.status !== 401) throw new Error("unsigned nursing read returned " + api.status);
  });
  await ctx.close();
}

async function mobileCase(browser, screen) {
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await check(screen.id, "en", "mobile 375", async () => {
    await signIn(page);
    await page.goto(WEB + screen.route, { waitUntil: "domcontentloaded" });
    await assertRealScreen(page, screen);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (overflow > 1) throw new Error(`horizontal page scroll of ${overflow}px`);
    await shellControls.openPhoneMenu(page);
    const item = drawnItemFor(screen);
    if (!item || !(await drawnLink(page, item, "en").isVisible())) throw new Error("the drawn item of this screen is unreachable from the menu at 375px");
    await drawnLink(page, item, "en").click();
    const routes = itemRoutes(item);
    await page.waitForURL(u => routes.includes(u.pathname), { timeout: 15000 });
  });
  await page.screenshot({ path: path.join(OUT, screenEvidenceName(`mobile-${screen.id}.png`)), fullPage: true }).catch(() => {});
  await ctx.close();
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ headless: true, executablePath: CHROME,
    args: [`--host-resolver-rules=MAP web-synthetic.test 127.0.0.1:${WEB_PORT}, MAP oidc-synthetic.test 127.0.0.1:${OIDC_PORT}`, "--no-sandbox"] });
  for (const lang of ["en", "fr"]) {
    for (const screen of mod.screens) {
      const ctx = await browser.newContext({ ignoreHTTPSErrors: true, locale: lang === "fr" ? "fr-FR" : "en-CA" });
      await screenCases(ctx, screen, lang);
      await ctx.close();
    }
  }
  for (const screen of mod.screens) { await unsignedCase(browser, screen); await mobileCase(browser, screen); }
  await browser.close();
  // Not exercised by this runner; reported honestly so no case is inferred.
  for (const screen of mod.screens) for (const c of ["worklist>record>save>return", "offline", "unsaved changes", "conflict", "unknown outcome", "next-module journey"])
    record(screen.id, "en", c, "NOT_VERIFIED", "not exercised by this runner");
  const count = s => results.filter(r => r.status === s).length;
  const perScreen = Object.fromEntries(mod.screens.map(s => {
    const rs = results.filter(r => r.screen === s.id);
    const st = rs.some(r => r.status === "BROKEN") ? "BROKEN" : rs.some(r => r.status === "BLOCKED") ? "BLOCKED" : rs.every(r => r.status === "PASS") ? "PASS" : "NOT_VERIFIED";
    return [s.id, st];
  }));
  const summary = { module: MODULE, persona: PERSONA, sha: process.env.GITHUB_SHA || null, run: process.env.GITHUB_RUN_ID ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : null,
    cases: results.length, pass: count("PASS"), notVerified: count("NOT_VERIFIED"), broken: count("BROKEN"), blocked: count("BLOCKED"), perScreen, results };
  fs.writeFileSync(path.join(OUT, "summary.json"), JSON.stringify(summary, null, 2));
  console.log(`SUMMARY ${MODULE} pass=${summary.pass} not_verified=${summary.notVerified} broken=${summary.broken} blocked=${summary.blocked} perScreen=${JSON.stringify(perScreen)}`);
  process.exitCode = summary.broken || summary.blocked ? 1 : 0;
})().catch(e => { console.error(e); process.exit(2); });
