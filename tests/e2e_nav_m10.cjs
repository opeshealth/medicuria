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
    record(screen, lang, name, "BROKEN", String(e.message).slice(0, 300));
  }
}

const staffArea = require("./e2e_staff_work_area.cjs");
const signIn = (page, persona = PERSONA) => staffArea.signIn(page, WEB, persona);
const API = "/api/nursing/proxy/my-tasks?limit=1";
const nursingTasks = {
  en: ["Back to worklist","Care plan","Care tasks","Handover","Plan review"],
  fr: ["Retour à la liste de travail","Plan de soins","Tâches de soins","Transmission","Revue du plan"]
};
function taskControl(page, screen, lang) {
  const nav = page.getByRole("navigation", {name: lang === "fr" ? "Espace infirmier" : "Nursing workspace", exact: true});
  return nav.getByRole("button", {name: nursingTasks[lang][mod.screens.findIndex(s => s.id === screen.id)], exact: true});
}
async function setShellLang(page, lang) {
  const label = lang === "fr" ? "FR, afficher cette page en français" : "EN, show this page in English";
  const alt = lang === "fr" ? "FR, show this page in French" : "EN, afficher cette page en anglais";
  const btn = page.locator(`header button[aria-label="${label}"], header button[aria-label="${alt}"]`).first();
  await btn.click();
  await page.waitForFunction(l => document.documentElement.lang === l, lang, { timeout: 10000 });
}
async function assertRealScreen(page, screen) {
  const real = page.locator(`[data-real-screen-id="${screen.id}"]`);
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
  await active.first().waitFor({state: "attached"});
  const n = await active.count();
  if (n !== 1) throw new Error(`${n} active sidebar items`);
  if ((await active.getAttribute("href")) !== screen.route) throw new Error("active sidebar item is a different screen");
  const crumb = page.locator('nav[aria-label="Breadcrumb"] [aria-current="page"], nav[aria-label="Fil d’Ariane"] [aria-current="page"]');
  if ((await crumb.count()) !== 1) throw new Error("breadcrumb does not have exactly one current item");
  const text = (await crumb.textContent() || "").trim();
  if (text !== screen[lang]) throw new Error(`breadcrumb current item is "${text}", expected "${screen[lang]}"`);
  if (await taskControl(page, screen, lang).getAttribute("aria-current") !== "page") throw new Error("incorrect current nursing task");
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
      const screenLang = await page.locator(`[data-real-screen-id="${screen.id}"]`).first().getAttribute("lang");
      if (screenLang !== lang) throw new Error("nursing body language differs from the shell");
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
    await check(screen.id, lang, "scoped nursing worklist", async () => {
      const response = await pageGet(page, API);
      if (response.status !== 200 || !Array.isArray(JSON.parse(response.text).tasks)) throw new Error("nurse planner worklist returned " + response.status);
    });
    await check(screen.id, lang, "signed-out session", async () => {
      await page.goto(WEB + screen.route);
      await ctx.clearCookies();
      await page.reload();
      await page.locator('header a[href="/login"]').waitFor();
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
    await page.locator('header a[href="/login"]').waitFor();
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
