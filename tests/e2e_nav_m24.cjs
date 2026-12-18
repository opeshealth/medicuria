#!/usr/bin/env node
const { screenEvidenceName } = require("./helpers/screen-evidence-name.cjs");
// SYNTHETIC-DATA ONLY navigation runner for M24 Human resources and payroll (worker w10, navigation work order ORIGINAL_CLAUDE).
// Drives system Chrome through deploy/synthetic (compose.yaml + compose.e2e.yaml). Each case reports exactly one of
// PASS, NOT_VERIFIED, BROKEN or BLOCKED. A case that could not run is never a PASS. No clinical, security or acceptance claim is made.
// No patient data is put in URLs or logs: only screen IDs and HTTP statuses are logged.
// Env: PLAYWRIGHT_CORE_PATH, CHROME_PATH, MEDICURIA_SYNTHETIC_WEB_PORT (13443), MEDICURIA_SYNTHETIC_OIDC_PORT (13444), E2E_OUT
const path = require("node:path");
const fs = require("node:fs");
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");

const MODULE = "M24";
const PERSONA = "hrmanager"; // holds m24:staff_read,leave_read,leave_decide,roster_read,roster_review
const DENIED_PERSONA = "registrar"; // holds no m24 permission
const WEB_PORT = process.env.MEDICURIA_SYNTHETIC_WEB_PORT || "13443";
const OIDC_PORT = process.env.MEDICURIA_SYNTHETIC_OIDC_PORT || "13444";
const WEB = `https://web-synthetic.test:${WEB_PORT}`;
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const OUT = process.env.E2E_OUT || path.join(process.cwd(), "e2e-nav-m24-results");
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
    record(screen, lang, name, "BROKEN", String(e.message).slice(0, 300));
  }
}

const staffArea = require("./e2e_staff_work_area.cjs");
const signIn = (page, persona = PERSONA) => staffArea.signIn(page, WEB, persona);
function taskControl(page, screen) {
  return page.locator('nav a[data-screen-id="' + screen.id + '"][href="' + screen.route + '"]');
}
async function setShellLang(page, lang) {
  const label = lang === "fr" ? "FR, afficher cette page en français" : "EN, show this page in English";
  const alt = lang === "fr" ? "FR, show this page in French" : "EN, afficher cette page en anglais";
  const btn = page.locator(`header button[aria-label="${label}"], header button[aria-label="${alt}"]`).first();
  await btn.click();
  await page.waitForFunction(l => document.documentElement.lang === l, lang, { timeout: 10000 });
}
// M24 renders its own HrFrame; worker w10 added data-real-screen-id on its <main> (components/hr/ui.tsx, M24-owned).
const REAL = "main[data-real-screen-id]";
async function assertRealScreen(page, screen) {
  const placeholder = page.locator(`[data-domain-state="unintegrated"]`);
  const real = page.locator(`main[data-real-screen-id="${screen.id}"]`);
  await Promise.race([real.first().waitFor({ timeout: 15000 }), placeholder.first().waitFor({ timeout: 15000 })]).catch(() => {});
  if (await placeholder.count()) throw new Error("route renders the unintegrated placeholder, not the real task");
  if (!(await real.count())) throw new Error("HR screen marker for this screen not rendered");
  const tabs = page.locator('div:has(> main[data-real-screen-id]) > nav a[aria-current="page"]');
  const n = await tabs.count();
  if (n !== 1 || (await tabs.first().getAttribute("href")) !== screen.route) throw new Error(`in-screen M24 tabs: ${n} current, expected exactly this screen`);
}
const API = "/api/hr/proxy/staff?size=25";
async function pageGet(page, url) {
  if (!page.url().startsWith(WEB)) await page.goto(WEB + "/workforce", { waitUntil: "domcontentloaded" });
  return page.evaluate(async u => { const r = await fetch(u, { headers: { Accept: "application/json" }, credentials: "same-origin" }); return { status: r.status, text: await r.text() }; }, url);
}
function errCode(text) { try { return JSON.parse(text).error || ""; } catch { return ""; } }
const READ = {"M24-S01":"staff?size=25","M24-S02":"staff?size=25","M24-S03":"rosters?size=25","M24-S04":"leave-requests?size=25","M24-S05":"periods?size=25","M24-S06":"runs?size=25"};
async function recordFlow(page, screen) {
  const url = "/api/hr/proxy/" + READ[screen.id];
  if (screen.id === "M24-S05" || screen.id === "M24-S06") {
    const denied = await pageGet(page, url);
    if (denied.status !== 403) throw new Error("HR manager payroll read returned " + denied.status);
    await signIn(page, screen.id === "M24-S05" ? "payrollofficer" : "payrollapprover");
  }
  await page.goto(WEB + screen.route);
  await assertRealScreen(page, screen);
  const response = await pageGet(page, url);
  if (response.status !== 200 || !Array.isArray(JSON.parse(response.text).items)) throw new Error("scoped HR read returned " + response.status + " " + errCode(response.text));
  if (screen.id === "M24-S01" && JSON.parse(response.text).items.length) {
    await page.locator('main[data-real-screen-id] a[href^="/workforce/human-resources/employment-record?staffId="]').first().click();
    await page.waitForURL(u => u.pathname === "/workforce/human-resources/employment-record");
    await page.locator('main[data-real-screen-id="M24-S02"]').waitFor();
    await page.goBack();
    await assertRealScreen(page, screen);
  }
}

async function assertActive(page, screen, lang) {
  const url = new URL(page.url());
  if (url.pathname !== stripHash(screen.route)) throw new Error(`path is ${url.pathname}`);
  if (url.search) throw new Error("unexpected query string on a canonical route");
  const active = page.locator('#app-sidebar a[aria-current="page"]');
  await active.first().waitFor({state: "attached"});
  const n = await active.count();
  if (n !== 1) throw new Error(`${n} active sidebar items`);
  if ((await active.getAttribute("href")) !== screen.route) throw new Error("active sidebar item is a different screen");
  const crumb = page.locator('nav[aria-label="Breadcrumb"] [aria-current="page"], nav[aria-label="Fil d’Ariane"] [aria-current="page"]');
  if ((await crumb.count()) !== 1) throw new Error("breadcrumb does not have exactly one current item");
  const text = (await crumb.textContent() || "").trim();
  if (text !== screen[lang]) throw new Error(`breadcrumb current item is "${text}", expected "${screen[lang]}"`);
}

async function screenCases(ctx, screen, lang) {
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(String(e).slice(0, 160)));
  try {
    await check(screen.id, lang, "sign-in", () => signIn(page));
    await check(screen.id, lang, "click group>module>screen", async () => {
      await page.goto(WEB + "/workforce", { waitUntil: "domcontentloaded" });
      await setShellLang(page, lang);
      await staffArea.openWorkArea(page, group, mod, lang);
      if (new URL(page.url()).pathname !== screen.route) await taskControl(page, screen, lang).click();
      await page.waitForURL(u => u.pathname === stripHash(screen.route), { timeout: 15000 });
      await assertRealScreen(page, screen);
      await assertActive(page, screen, lang);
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
      const other = mod.screens.find(s => s.id !== screen.id);
      await taskControl(page, other, lang).click();
      await page.waitForURL(u => u.pathname === stripHash(other.route), { timeout: 15000 });
      // Same-document history: goBack can settle on the router's own replaceState, so wait for the route itself.
      await page.goBack({ waitUntil: "domcontentloaded" });
      await page.waitForURL(u => u.pathname === stripHash(screen.route), { timeout: 15000 }).catch(() => { throw new Error("Back did not return to the screen"); });
      await assertRealScreen(page, screen);
      await page.goForward({ waitUntil: "domcontentloaded" });
      await page.waitForURL(u => u.pathname === stripHash(other.route), { timeout: 15000 }).catch(() => { throw new Error("Forward did not return to the next screen"); });
      await page.goBack({ waitUntil: "domcontentloaded" });
    });
    await check(screen.id, lang, "locale", async () => {
      await page.goto(WEB + screen.route, { waitUntil: "domcontentloaded" });
      await setShellLang(page, lang);
      const crumb = page.locator('nav[aria-label="Breadcrumb"] [aria-current="page"], nav[aria-label="Fil d’Ariane"] [aria-current="page"]');
      const text = ((await crumb.first().textContent()) || "").trim();
      if (text !== screen[lang]) throw new Error(`shell label "${text}" not in ${lang}`);
      await page.waitForFunction(l => { const el = document.getElementById("m26-lang"); return el && el.value === l; }, lang, { timeout: 10000 })
        .catch(() => { throw new Error(`HR screen body did not follow the shell language ${lang}`); });
    });
    await check(screen.id, lang, "keyboard focus", async () => {
      await page.goto(WEB + screen.route, { waitUntil: "domcontentloaded" });
      await page.keyboard.press("Tab");
      const first = await page.evaluate(() => document.activeElement && document.activeElement.getAttribute("href"));
      if (first !== "#app-content") throw new Error(`first Tab stop is ${first}, expected the skip link`);
      await page.keyboard.press("Enter");
      const focused = await page.evaluate(() => document.activeElement && document.activeElement.id);
      if (focused !== "app-content") throw new Error("skip link did not move focus to the content");
    });
    await check(screen.id, lang, "scoped HR worklist", async () => {
      await recordFlow(page, screen);
    });
    await check(screen.id, lang, "signed-out session", async () => {
      await page.goto(WEB + screen.route);
      await ctx.clearCookies();
      await page.reload();
      await page.locator('header a[href="/login"]').waitFor();
      const response = await pageGet(page, API);
      if (response.status !== 401) throw new Error("signed-out protected read returned " + response.status);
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
    await page.locator('header a[href="/login"]').waitFor();
    if (await page.locator('main[data-real-screen-id] a[href*="staffId="]').count()) throw new Error("unsigned visitor sees staff records");
    const api = await pageGet(page, API);
    if (api.status !== 401) throw new Error("unsigned HR read returned " + api.status);
  });
  await ctx.close();
}

async function deniedCase(browser, screen) {
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  await check(screen.id, "en", "role denied", async () => {
    await signIn(page, DENIED_PERSONA);
    await page.goto(WEB + screen.route, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1500);
    const api = await pageGet(page, API);
    if (api.status !== 403) throw new Error("role without HR access returned " + api.status);
    if (await page.locator('main[data-real-screen-id] a[href*="staffId="]').count()) throw new Error("denied persona sees staff records");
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
    await staffArea.mobileMenu(page, group, "en");
    const other = mod.screens.find(s => s.id !== screen.id);
    await taskControl(page, other, "en").click();
    await page.waitForURL(u => u.pathname === other.route);
    await assertRealScreen(page, other);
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
  for (const screen of mod.screens) { await unsignedCase(browser, screen); await deniedCase(browser, screen); await mobileCase(browser, screen); }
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
