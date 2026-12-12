#!/usr/bin/env node
const { screenEvidenceName } = require("./helpers/screen-evidence-name.cjs");
// SYNTHETIC-DATA ONLY navigation runner for M13 Pharmacy dispensing (worker w10, navigation work order ORIGINAL_CLAUDE).
// Drives system Chrome through deploy/synthetic (compose.yaml + compose.e2e.yaml). Each case reports exactly one of
// PASS, NOT_VERIFIED, BROKEN or BLOCKED. A case that could not run is never a PASS. No clinical, security or acceptance claim is made.
// No patient data is put in URLs or logs: only screen IDs and HTTP statuses are logged.
// Env: PLAYWRIGHT_CORE_PATH, CHROME_PATH, MEDICURIA_SYNTHETIC_WEB_PORT (13443), MEDICURIA_SYNTHETIC_OIDC_PORT (13444), E2E_OUT
const path = require("node:path");
const fs = require("node:fs");
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");

const MODULE = "M13";
const PERSONA = "pharmacist"; // holds pharmacy.read,pharmacy.dispense,pharmacy.exception.resolve,medication:release:*
const DENIED_PERSONA = "registrar"; // holds no pharmacy permission
const WEB_PORT = process.env.MEDICURIA_SYNTHETIC_WEB_PORT || "13443";
const OIDC_PORT = process.env.MEDICURIA_SYNTHETIC_OIDC_PORT || "13444";
const WEB = `https://web-synthetic.test:${WEB_PORT}`;
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const OUT = process.env.E2E_OUT || path.join(process.cwd(), "e2e-nav-m13-results");
const catalog = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "apps/web/lib/app-shell/catalog.json"), "utf8"));
const group = catalog.groups.find(g => g.modules.some(m => m.id === MODULE));
const mod = group.modules.find(m => m.id === MODULE);
const stripHash = r => r.split("#")[0];

class Blocked extends Error {}
class NotVerified extends Error {}
const results = [];
function record(screen, lang, check, status, detail) {
  results.push({ module: MODULE, screen, lang, check, status, detail: detail || "" });
  console.log(`[${lang}] ${screen} ${check}: ${status}${detail ? " - " + detail : ""}`);
}
async function check(screen, lang, name, fn) {
  try { await fn(); record(screen, lang, name, "PASS"); }
  catch (e) {
    const status = e instanceof Blocked ? "BLOCKED" : e instanceof NotVerified ? "NOT_VERIFIED" : "BROKEN";
    record(screen, lang, name, status, String(e.message).slice(0, 300));
  }
}

const staffArea = require("./e2e_staff_work_area.cjs");
const signIn = (page, persona = PERSONA) => staffArea.signIn(page, WEB, persona);
function taskNav(page, lang) {
  // 2026-12-05: the sidebar is the only task navigation; its open area lists every screen of the current module.
  return page.locator("#app-sidebar").getByRole("list", {name: lang === "fr" ? "Pages de cet espace" : "Pages in this work area", exact: true});
}
async function setShellLang(page, lang) {
  const label = lang === "fr" ? "FR, afficher cette page en français" : "EN, show this page in English";
  const alt = lang === "fr" ? "FR, show this page in French" : "EN, afficher cette page en anglais";
  const btn = page.locator(`header button[aria-label="${label}"], header button[aria-label="${alt}"]`).first();
  await btn.click();
  await page.waitForFunction(l => document.documentElement.lang === l, lang, { timeout: 10000 });
}
// M13 renders PharmacyWorkbench; its <main> carries data-testid="pharmacy-<screen>" (M13-owned).
async function assertRealScreen(page, screen) {
  const placeholder = page.locator(`[data-domain-state="unintegrated"]`);
  const real = page.locator(`main[data-testid="pharmacy-${screen.id}"]`);
  await Promise.race([real.first().waitFor({ timeout: 15000 }), placeholder.first().waitFor({ timeout: 15000 })]).catch(() => {});
  if (await placeholder.count()) throw new Error("route renders the unintegrated placeholder, not the real task");
  if (!(await real.count())) throw new Error("pharmacy screen marker for this screen not rendered");
  const heading = real.getByRole("heading", {level: 1});
  if (await heading.count() !== 1 || !(await heading.textContent()).trim()) throw new Error("The workstation has no unique, named page heading");
}
const API = "/api/pharmacy/proxy/queue";
async function pageGet(page, url) {
  if (!page.url().startsWith(WEB)) await page.goto(WEB + "/workforce", { waitUntil: "domcontentloaded" });
  return page.evaluate(async u => { const r = await fetch(u, { headers: { Accept: "application/json" }, credentials: "same-origin" }); return { status: r.status, text: await r.text() }; }, url);
}
function errCode(text) { try { return JSON.parse(text).error || ""; } catch { return ""; } }
// The isolated E2E overlay enables the service using its synthetic authorization reference.
// Report the module gate, unavailable dependencies and unseeded stock separately.
const READ = { "M13-S01": "queue", "M13-S02": "queue", "M13-S03": "queue", "M13-S04": "queue", "M13-S05": "exceptions", "M13-S06": "stock", "M13-S07": "movements" };
async function recordFlow(page, screen) {
  await page.goto(WEB + screen.route, { waitUntil: "domcontentloaded" });
  await assertRealScreen(page, screen);
  const res = await pageGet(page, "/api/pharmacy/proxy/" + READ[screen.id]);
  if (res.status !== 200) {
    const code = errCode(res.text);
    if (res.status !== 503 || code !== "module_not_authorized")
      throw new Error("Pharmacy worklist unavailable: HTTP " + res.status + " " + code);
    if (!["M13-S02", "M13-S03", "M13-S04"].includes(screen.id))
      await page.locator('main[data-testid="pharmacy-' + screen.id + '"] [role="alert"]').first().waitFor();
    throw new Blocked("Issue #71 module gate refused the pharmacy request");
  }
  if (screen.id !== "M13-S01") throw new Blocked(`${screen.id} save needs seeded synthetic orders and stock, which the lane does not provide`);
  const open = page.locator(`main[data-testid="pharmacy-M13-S01"] a[href="/workforce/clinical/M13-S02"]`).first();
  if (!(await open.count())) throw new Blocked("dispensing queue is empty: no synthetic order is fed");
  await open.click();
  await page.waitForURL(u => u.pathname === "/workforce/clinical/M13-S02" && !u.search, { timeout: 15000 });
  const order = await page.locator("#pw-order").inputValue();
  if (!/^[0-9a-f-]{36}$/i.test(order)) throw new Error("the workbench did not receive the selected order");
  await page.locator('main a[href="/workforce/clinical/M13-S01"]').first().click();
  await page.waitForURL(u => u.pathname === "/workforce/clinical/M13-S01", { timeout: 15000 });
  throw new Blocked("queue > workbench > back to queue works; reserve and dispense need governed configuration and seeded stock");
}

async function assertActive(page, screen, lang) {
  const url = new URL(page.url());
  if (url.pathname !== stripHash(screen.route)) throw new Error(`path is ${url.pathname}`);
  if (url.search) throw new Error("unexpected query string on a canonical route");
  const active = page.locator('#app-sidebar a[aria-current="page"]');
  const n = await active.count();
  if (n !== 1) throw new Error(`${n} active sidebar items`);
  if ((await active.getAttribute("href")) !== screen.route) throw new Error("active sidebar item is a different screen");
  const activeTask = taskNav(page, lang).locator('a[aria-current="page"]');
  if (await activeTask.count() !== 1 || await activeTask.getAttribute("href") !== screen.route)
    throw new Error("The task navigator does not select the current pharmacy screen");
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
      if (new URL(page.url()).pathname !== screen.route)
        await taskNav(page, lang).getByRole("link", {name: screen[lang], exact: true}).click();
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
      await taskNav(page, lang).getByRole("link", {name: other[lang], exact: true}).click();
      await page.waitForURL(u => u.pathname === stripHash(other.route), { timeout: 15000 });
      await page.goBack({ waitUntil: "domcontentloaded" });
      if (new URL(page.url()).pathname !== stripHash(screen.route)) throw new Error("Back did not return to the screen");
      await assertRealScreen(page, screen);
      await page.goForward({ waitUntil: "domcontentloaded" });
      if (new URL(page.url()).pathname !== stripHash(other.route)) throw new Error("Forward did not return to the next screen");
      await page.goBack({ waitUntil: "domcontentloaded" });
    });
    await check(screen.id, lang, "locale", async () => {
      await page.goto(WEB + screen.route, { waitUntil: "domcontentloaded" });
      await setShellLang(page, lang);
      const crumb = page.locator('nav[aria-label="Breadcrumb"] [aria-current="page"], nav[aria-label="Fil d’Ariane"] [aria-current="page"]');
      const text = ((await crumb.first().textContent()) || "").trim();
      if (text !== screen[lang]) throw new Error(`shell label "${text}" not in ${lang}`);
      await page.waitForFunction(l => { const el = document.querySelector('main[data-testid^="pharmacy-M13-"]'); return el && el.getAttribute("lang") === l; }, lang, { timeout: 10000 })
        .catch(() => { throw new Error(`pharmacy screen body did not follow the shell language ${lang}`); });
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
    await check(screen.id, lang, "worklist>record>save>return", async () => {
      await recordFlow(page, screen);
    });
    await check(screen.id, lang, "signed-out session", async () => {
      await page.goto(WEB + screen.route, { waitUntil: "domcontentloaded" });
      await ctx.clearCookies();
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.locator('header a[href="/login"]').waitFor();
      const api = await pageGet(page, API);
      if (api.status !== 401) throw new Error("Signed-out pharmacy request returned HTTP " + api.status);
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
    if (await page.locator('main[data-testid^="pharmacy-M13-"] tbody tr').count()) throw new Error("unsigned visitor sees dispensing rows");
    const api = await pageGet(page, API);
    if (api.status !== 401) throw new Error("Unsigned pharmacy request returned HTTP " + api.status);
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
    if (![401, 403].includes(api.status)) throw new Error("Unexpected pharmacy status for the registrar: " + api.status);
    if (await page.locator('main[data-testid^="pharmacy-M13-"] tbody tr').count()) throw new Error("denied persona sees dispensing rows");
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
    const current = taskNav(page, "en").getByRole("link", {name: screen.en, exact: true});
    if (!(await current.isVisible())) throw new Error("Current task is unreachable at 375px");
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
  for (const screen of mod.screens) for (const c of ["offline", "unsaved changes", "conflict", "unknown outcome", "next-module journey"])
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
  process.exitCode = summary.broken ? 1 : 0;
})().catch(e => { console.error(e); process.exit(2); });
