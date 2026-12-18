#!/usr/bin/env node
const { screenEvidenceName } = require("./helpers/screen-evidence-name.cjs");
// SYNTHETIC-DATA ONLY navigation evidence for M04 (Encounters, admission and beds), worker w4.
// Drives system Chrome through the deploy/synthetic stack (compose.yaml + compose.e2e.yaml). For every M04 screen it clicks
// group -> module -> screen in the app shell, checks the real task renders (not the unintegrated placeholder), deep link, refresh,
// Back/Forward, a single active sidebar item and breadcrumb, EN/FR and a mobile viewport. It then checks denial, session expiry and
// the worklist -> record path. Each case gets exactly one status: PASS, NOT_VERIFIED, BROKEN or BLOCKED. No acceptance is implied.
// Usage: node tests/nav_w4_m04_browser.cjs
// Env: PLAYWRIGHT_CORE_PATH, CHROME_PATH, MEDICURIA_SYNTHETIC_WEB_PORT (13443), E2E_OUT
const path = require("node:path");
const fs = require("node:fs");

const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");
const WEB = `https://web-synthetic.test:${process.env.MEDICURIA_SYNTHETIC_WEB_PORT || "13443"}`;
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const OUT = process.env.E2E_OUT || path.join(process.cwd(), "nav-w4-m04-results");
const catalog = require("../apps/web/lib/app-shell/catalog.json");

const MODULE = "M04";
const group = catalog.groups.find(g => g.modules.some(m => m.id === MODULE));
const mod = group.modules.find(m => m.id === MODULE);
const VIEWPORTS = { desktop: { width: 1366, height: 900 }, mobile: { width: 375, height: 812 } };
const NAV_PERSONA = "wardmanager"; // seeded synthetic persona whose demo home is M04-S01
const DENIED_PERSONA = "scheduler"; // seeded synthetic persona with no clinical audience

class Blocked extends Error {}
class Broken extends Error {}
const results = [];
function record(id, status, detail) {
  results.push({ id, status, detail: detail || "" });
  console.log(`${id}: ${status}${detail ? " - " + detail : ""}`);
}
async function run(id, fn) {
  try { const note = await fn(); record(id, "PASS", note); }
  catch (e) {
    if (e instanceof Blocked) record(id, "BLOCKED", e.message);
    else if (e instanceof Broken) record(id, "BROKEN", e.message);
    else record(id, "NOT_VERIFIED", "runner error: " + String(e.message).slice(0, 300));
  }
}
const shot = async (page, name) => { try { await page.screenshot({ path: path.join(OUT, screenEvidenceName(name + ".png")), fullPage: false }); } catch { /* evidence only */ } };

async function signIn(page, persona) {
  await page.goto(WEB + "/api/operations/auth/start", { waitUntil: "domcontentloaded" });
  const button = page.locator(`button[data-persona="${persona}"]`);
  try { await button.waitFor({ timeout: 10000 }); } catch { throw new Blocked(`persona ${persona} not offered by the synthetic issuer`); }
  await Promise.all([page.waitForURL(u => u.pathname.startsWith("/workforce"), { timeout: 30000 }).catch(() => {}), button.click()]);
  await page.waitForLoadState("domcontentloaded");
  if (!page.url().includes("/workforce")) throw new Blocked("sign-in did not reach the workforce area");
}
async function shellLang(page, lang) {
  const b = page.locator('header [role="group"] button', { hasText: lang.toUpperCase() }).first();
  await b.waitFor({ timeout: 10000 });
  if ((await b.getAttribute("aria-pressed")) !== "true") await b.click();
  await page.waitForFunction(l => document.documentElement.lang === l || document.querySelector(`header [role="group"] button[aria-pressed="true"]`)?.textContent?.trim().toLowerCase() === l, lang, { timeout: 10000 });
}
async function realTask(page, id) {
  const placeholder = await page.locator(`main[data-canonical-route="${id}"][data-domain-state="unintegrated"]`).count();
  if (placeholder) throw new Broken(`${id} renders the unintegrated placeholder (HTTP 200 without the task)`);
  try { await page.locator(`main[data-real-screen-id="${id}"]`).first().waitFor({ timeout: 15000 }); }
  catch { throw new Broken(`${id}: no main[data-real-screen-id] rendered`); }
}
async function activeChecks(page, screen) {
  const side = await page.$$eval('#app-sidebar [aria-current="page"]', els => els.map(e => e.getAttribute("href")));
  if (side.length !== 1 || side[0] !== screen.route) throw new Broken(`sidebar active items ${JSON.stringify(side)} (want exactly ${screen.route})`);
  const crumbs = await page.$$eval('header ~ * nav ol [aria-current="page"], nav ol [aria-current="page"]', els => [...new Set(els)].length);
  if (crumbs !== 1) throw new Broken(`breadcrumb active items: ${crumbs} (want 1)`);
  // In-content workstation navs also mark aria-current; more than one current page in the document is a navigation defect.
  const all = await page.$$eval('a[aria-current="page"]:not(#app-sidebar a):not(header a)', els => els.map(e => e.getAttribute("href")));
  if (all.length > 0) throw new Broken(`in-content nav also marks aria-current=page: ${JSON.stringify(all)}`);
}
async function clickThrough(page, screen, lang, viewport) {
  await page.goto(WEB + "/workforce", { waitUntil: "domcontentloaded" });
  await shellLang(page, lang);
  if (viewport === "mobile") {
    const menu = page.locator('button[aria-controls="app-sidebar"]');
    await menu.click();
    await page.locator('#app-sidebar[data-open]').waitFor({ timeout: 5000 }).catch(() => { throw new Broken("mobile menu did not open the sidebar"); });
  }
  const section = page.locator("#app-sidebar section", { has: page.locator("h2", { hasText: group[lang] }) });
  if (!(await section.count())) throw new Broken(`group "${group[lang]}" missing from the sidebar`);
  const details = section.locator("details", { has: page.locator("summary", { hasText: mod[lang] }) }).first();
  if ((await details.getAttribute("open")) === null) await details.locator("summary").click();
  await Promise.all([page.waitForURL(u => u.pathname === screen.route, { timeout: 20000 }), details.locator(`a[href="${screen.route}"]`).click()]);
}
async function screenCase(browser, screen, lang, viewport) {
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: VIEWPORTS[viewport], locale: lang === "fr" ? "fr-FR" : "en-GB" });
  const page = await ctx.newPage();
  try {
    await signIn(page, NAV_PERSONA);
    await clickThrough(page, screen, lang, viewport);
    await realTask(page, screen.id);
    await activeChecks(page, screen);
    const label = await page.locator('nav ol [aria-current="page"]').first().textContent();
    if (!label || !label.includes(screen[lang])) throw new Broken(`breadcrumb "${label}" does not name ${screen[lang]}`);
    if (viewport === "mobile") {
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (overflow > 1) throw new Broken(`horizontal page scroll of ${overflow}px at 375px`);
    }
    await page.reload({ waitUntil: "domcontentloaded" });
    await realTask(page, screen.id);
    await page.goBack({ waitUntil: "domcontentloaded" });
    if (new URL(page.url()).pathname !== "/workforce") throw new Broken(`Back went to ${new URL(page.url()).pathname}`);
    await page.goForward({ waitUntil: "domcontentloaded" });
    if (new URL(page.url()).pathname !== screen.route) throw new Broken(`Forward went to ${new URL(page.url()).pathname}`);
    await realTask(page, screen.id);
    await page.keyboard.press("Tab");
    const focus = await page.evaluate(() => document.activeElement?.getAttribute("href"));
    if (focus !== "#app-content") throw new Broken(`first Tab focus is ${focus}, not the skip link`);
    // Deep link in a fresh tab of the same session.
    const deep = await ctx.newPage();
    await deep.goto(WEB + screen.route, { waitUntil: "domcontentloaded" });
    await realTask(deep, screen.id);
    await shot(deep, `${screen.id}-${lang}-${viewport}`);
    await deep.close();
    return "click, deep link, refresh, Back/Forward, active item, skip-link focus";
  } finally { await ctx.close(); }
}

// Module-level: the BFF must refuse a persona without clinical rights and a session that is gone.
async function denial(browser) {
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  try {
    await signIn(page, DENIED_PERSONA);
    const seen = [];
    page.on("response", r => { const p = new URL(r.url()).pathname; if (p.startsWith("/api/beds/proxy/")) seen.push(`${p} ${r.status()}`); });
    for (const id of ["M04-S01", "M04-S04"]) { await page.goto(WEB + "/workforce/clinical/" + id, { waitUntil: "networkidle" }); await shot(page, `${id}-denied`); }
    if (!seen.length) throw new Broken("no BFF read observed on M04-S01/S04 for the denied persona");
    const leaked = seen.filter(s => / 2\d\d$/.test(s));
    if (leaked.length) throw new Broken(`BFF answered success to the denied persona: ${leaked.join(", ")}`);
    return seen.join("; ");
  } finally { await ctx.close(); }
}
async function expiry(browser) {
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  try {
    await signIn(page, NAV_PERSONA);
    await page.goto(WEB + "/workforce/admissions/encounter-worklist", { waitUntil: "networkidle" });
    await ctx.clearCookies();
    const read = page.waitForResponse(r => new URL(r.url()).pathname.startsWith("/api/beds/proxy/encounter-worklist"), { timeout: 20000 });
    await page.reload({ waitUntil: "domcontentloaded" });
    const r = await read.catch(() => null);
    if (r && r.status() >= 200 && r.status() < 300) throw new Broken(`worklist answered ${r.status()} after the session cookies were removed`);
    if (await page.locator("[data-worklist-encounter]").count()) throw new Broken("worklist rows rendered without a session");
    await shot(page, "M04-S01-expired");
    return r ? `worklist answered ${r.status()} without a session` : "page left the screen without a BFF read (sign-in redirect)";
  } finally { await ctx.close(); }
}
async function worklistToRecord(browser) {
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  try {
    await signIn(page, NAV_PERSONA);
    await page.goto(WEB + "/workforce/admissions/encounter-worklist", { waitUntil: "networkidle" });
    const row = page.locator("[data-worklist-encounter]").first();
    if (!(await row.count())) throw new Blocked("no encounter on the M04-S01 worklist in this synthetic run");
    const encounter = await row.getAttribute("data-worklist-encounter");
    await Promise.all([page.waitForURL(u => u.pathname === "/workforce/admissions/encounter-overview", { timeout: 15000 }), row.locator('a[href="/workforce/admissions/encounter-overview"]').click()]);
    await realTask(page, "M04-S02");
    const carried = await page.locator(`input[value="${encounter}"]`).count();
    if (!carried) throw new Broken("encounter context did not carry from the M04-S01 row into M04-S02");
    if (page.url().includes(encounter)) throw new Broken("encounter identifier placed in the URL");
    await page.goBack({ waitUntil: "domcontentloaded" });
    if (new URL(page.url()).pathname !== "/workforce/admissions/encounter-worklist") throw new Broken("Back from the record did not return to the worklist");
    await realTask(page, "M04-S01");
    return "row -> M04-S02 with context, no identifier in URL, Back to worklist";
  } finally { await ctx.close(); }
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const WEB_PORT = process.env.MEDICURIA_SYNTHETIC_WEB_PORT || "13443", OIDC_PORT = process.env.MEDICURIA_SYNTHETIC_OIDC_PORT || "13444";
  const browser = await chromium.launch({ headless: true, executablePath: CHROME,
    args: [`--host-resolver-rules=MAP web-synthetic.test 127.0.0.1:${WEB_PORT}, MAP oidc-synthetic.test 127.0.0.1:${OIDC_PORT}`, "--no-sandbox"] });
  try {
    for (const screen of mod.screens)
      for (const lang of ["en", "fr"])
        for (const viewport of Object.keys(VIEWPORTS))
          await run(`${screen.id}/${lang}/${viewport}`, () => screenCase(browser, screen, lang, viewport));
    await run("M04/denied-persona", () => denial(browser));
    await run("M04/session-expired", () => expiry(browser));
    await run("M04-S01->M04-S02/worklist-to-record", () => worklistToRecord(browser));
    for (const id of ["offline", "unsaved-changes", "conflict", "unknown-outcome"])
      record(`M04/${id}`, "NOT_VERIFIED", "no browser case written for this state in this lane");
    record("M04-S02->M05/next-module-journey", "NOT_VERIFIED", "no screen-level link from M04 into M05 is exposed on main");
  } finally { await browser.close(); }
  const screens = mod.screens.map(s => {
    const own = results.filter(r => r.id.startsWith(s.id + "/"));
    const status = own.every(r => r.status === "PASS") ? "PASS" : own.some(r => r.status === "BROKEN") ? "BROKEN" : own.some(r => r.status === "BLOCKED") ? "BLOCKED" : "NOT_VERIFIED";
    return { id: s.id, status, cases: own };
  });
  fs.writeFileSync(path.join(OUT, "nav-w4-m04.json"), JSON.stringify({ module: MODULE, persona: NAV_PERSONA, sha: process.env.GITHUB_SHA || null, screens, module_cases: results.filter(r => !/^M04-S0\d\//.test(r.id)) }, null, 2));
  console.log(JSON.stringify(screens.map(s => [s.id, s.status])));
})().catch(e => { console.error(e); process.exit(2); });
