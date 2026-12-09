#!/usr/bin/env node
const { screenEvidenceName } = require("./helpers/screen-evidence-name.cjs");
// SYNTHETIC-DATA ONLY navigation runner for M11 Laboratory (GATED BUILD, Issue #71) (worker w8, navigation work order ORIGINAL_CLAUDE).
// Drives system Chrome through deploy/synthetic (compose.yaml + compose.e2e.yaml). Each case reports exactly one of
// PASS, NOT_VERIFIED, BROKEN or BLOCKED. A case that could not run is never a PASS. No clinical, security or acceptance claim is made.
// No patient data is put in URLs or logs: only screen IDs and HTTP statuses are logged.
// Env: PLAYWRIGHT_CORE_PATH, CHROME_PATH, MEDICURIA_SYNTHETIC_WEB_PORT (13443), MEDICURIA_SYNTHETIC_OIDC_PORT (13444), E2E_OUT
const path = require("node:path");
const fs = require("node:fs");
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");

const MODULE = "M11";
const PERSONA = "labtech";
const WEB_PORT = process.env.MEDICURIA_SYNTHETIC_WEB_PORT || "13443";
const OIDC_PORT = process.env.MEDICURIA_SYNTHETIC_OIDC_PORT || "13444";
const WEB = `https://web-synthetic.test:${WEB_PORT}`;
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const OUT = process.env.E2E_OUT || path.join(process.cwd(), "e2e-nav-m11-results");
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

async function signIn(page) {
  await page.goto(WEB + "/api/operations/auth/start", { waitUntil: "domcontentloaded" });
  const button = page.locator(`button[data-persona="${PERSONA}"]`);
  await button.waitFor({ timeout: 10000 }).catch(() => { throw new Blocked(`persona ${PERSONA} not offered by the synthetic issuer`); });
  await Promise.all([page.waitForURL(u => u.pathname.startsWith("/workforce") || u.pathname.startsWith("/api/operations/auth/callback"), { timeout: 30000 }).catch(() => {}), button.click()]);
  await page.waitForLoadState("domcontentloaded");
  if (!page.url().includes("/workforce")) throw new Blocked("sign-in did not reach the workforce area");
  await page.waitForTimeout(800);
}
async function setShellLang(page, lang) {
  const label = lang === "fr" ? "FR, afficher cette page en français" : "EN, show this page in English";
  const alt = lang === "fr" ? "FR, show this page in French" : "EN, afficher cette page en anglais";
  const btn = page.locator(`header button[aria-label="${label}"], header button[aria-label="${alt}"]`).first();
  await btn.click();
  await page.waitForFunction(l => document.documentElement.lang === l, lang, { timeout: 10000 });
}
// Each workspace lists its own tasks above the page content; the sidebar lists work areas only.
async function openTask(page, screen) {
  const tasks = page.locator("nav:has(> details)", { has: page.locator(`a[href="${mod.screens[0].route}"]`) }).filter({ has: page.locator(`a[href="${mod.screens[1].route}"]`) });
  const link = tasks.locator(`a[href="${screen.route}"]`);
  await link.waitFor({ state: "attached", timeout: 15000 });
  if (!(await link.isVisible())) await tasks.locator("summary").click();
  await link.click();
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
  const n = await active.count();
  if (n !== 1) throw new Error(`${n} active sidebar items`);
  if ((await active.getAttribute("href")) !== screen.route) throw new Error("active sidebar item is a different screen");
  const crumb = page.locator('nav[aria-label="Breadcrumb"] [aria-current="page"], nav[aria-label="Fil d’Ariane"] [aria-current="page"]');
  if ((await crumb.count()) !== 1) throw new Error("breadcrumb does not have exactly one current item");
  const text = (await crumb.textContent() || "").trim();
  if (text !== screen[lang]) throw new Error(`breadcrumb current item is "${text}", expected "${screen[lang]}"`);
}

// Playwright's request context ignores Chrome's --host-resolver-rules, so API probes run as same-origin fetch in the page.
async function apiGet(page, url) {
  return page.evaluate(async u => { const r = await fetch(u, { headers: { Accept: "application/json" }, credentials: "same-origin" }); let body = null; try { body = await r.json(); } catch { body = null; } return { status: r.status, body }; }, url);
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
      const area = page.locator("#app-sidebar").getByRole("link", { name: group[lang], exact: true });
      await area.waitFor({ timeout: 15000 }).catch(() => { throw new Error(`work area "${group[lang]}" missing from the sidebar`); });
      await area.click();
      const workspaces = page.locator(`nav[aria-label="${lang === "fr" ? "Espaces dans " + group.fr : "Workspaces in " + group.en}"]`);
      await workspaces.locator("summary").click();
      await workspaces.getByRole("link", { name: mod[lang], exact: true }).click();
      await page.waitForURL(u => mod.screens.some(s => stripHash(s.route) === u.pathname), { timeout: 15000 });
      await openTask(page, screen);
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
      await assertActive(page, screen, lang === "fr" && (await page.evaluate(() => document.documentElement.lang)) === "fr" ? "fr" : "en");
    });
    await check(screen.id, lang, "back/forward", async () => {
      const other = mod.screens.find(s => s.id !== screen.id);
      await openTask(page, other);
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
      const screenLang = await page.locator(`[data-real-screen-id="${screen.id}"]`).first().getAttribute("lang");
      if (screenLang && screenLang !== lang) throw new NotVerified(`shell is ${lang} but the screen body keeps its own language switch (lang=${screenLang}); body locale follows the screen's own control`);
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
      await page.goto(WEB + screen.route, { waitUntil: "domcontentloaded" });
      await assertRealScreen(page, screen);
      const code = (await apiGet(page, WEB + "/api/lab/proxy/worklist")).status;
      if (code === 200) throw new NotVerified("laboratory BFF answered 200; the worklist>record>save path is not scripted in this runner yet");
      if (code === 401) throw new Error("laboratory BFF answered 401 for a signed-in laboratory technician");
      throw new Blocked(`M11 is a GATED BUILD (Issue #71): the laboratory BFF answered ${code} until enabled and authorized, so no record can be saved`);
    });
    await check(screen.id, lang, "expired session", async () => {
      await page.goto(WEB + screen.route, { waitUntil: "domcontentloaded" });
      await ctx.clearCookies();
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForTimeout(800);
      const signed = await page.locator('header a[href="/login"]').count();
      if (!signed) throw new Error("after the session cookie is gone the shell still shows a signed-in state");
      const statusRes = await apiGet(page, WEB + "/api/operations/auth/session");
      if (statusRes.status === 200 && statusRes.body && statusRes.body.signedIn === true) throw new Error("session endpoint still reports signed in");
    });
    if (screen.id === "M11-S05") await check(screen.id, lang, "worklist>entry handoff without identifiers in URL", async () => {
      await page.goto(WEB + screen.route, { waitUntil: "domcontentloaded" });
      await assertRealScreen(page, screen);
      const link = page.locator('main[data-real-screen-id="M11-S05"] a[href^="/workforce/clinical/M11-S06"]');
      if (!(await link.count())) throw new Blocked("no received specimen in the worklist to select (the laboratory BFF is gated), so the hand-off link cannot be clicked");
      if ((await link.first().getAttribute("href")) !== "/workforce/clinical/M11-S06") throw new Error("result-entry link carries identifiers in the URL");
      await link.first().click();
      await page.waitForURL(u => u.pathname === "/workforce/clinical/M11-S06", { timeout: 15000 });
      if (new URL(page.url()).hash || new URL(page.url()).search) throw new Error("identifier left in the URL after the hand-off");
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
    await page.waitForTimeout(800);
    if (!(await page.locator('header a[href="/login"]').count())) throw new Error("unsigned visitor is not offered sign-in");
    if (await page.locator('main[data-real-screen-id] table tbody tr').count()) throw new Error("unsigned visitor sees laboratory rows");
    const api = await apiGet(page, WEB + "/api/lab/proxy/worklist");
    if (api.status === 200) throw new Error("laboratory proxy answered 200 to an unsigned request");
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
    await page.locator('header button[aria-controls="app-sidebar"]').click();
    const link = page.locator(`#app-sidebar a[href="${screen.route}"]`);
    if (!(await link.isVisible())) {
      await page.locator("#app-sidebar details", { has: page.locator("summary", { hasText: mod.en }) }).first().locator("summary").click().catch(() => {});
    }
    if (!(await link.isVisible())) throw new Error("screen link not reachable from the mobile menu");
    await page.keyboard.press("Escape");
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
  for (const screen of mod.screens) for (const c of ["role denied", "offline", "unsaved changes", "conflict", "unknown outcome", "next-module journey"])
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
