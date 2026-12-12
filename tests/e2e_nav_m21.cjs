#!/usr/bin/env node
const { screenEvidenceName } = require("./helpers/screen-evidence-name.cjs");
// SYNTHETIC-DATA ONLY navigation runner for M21 Procurement and suppliers (worker w7, navigation work order ORIGINAL_CLAUDE).
// Drives system Chrome through deploy/synthetic (compose.yaml + compose.e2e.yaml). Each case reports exactly one of
// PASS, NOT_VERIFIED, BROKEN or BLOCKED. A case that could not run is never a PASS. No clinical, security or acceptance claim is made.
// No patient data is put in URLs or logs: only screen IDs and HTTP statuses are logged.
// Env: PLAYWRIGHT_CORE_PATH, CHROME_PATH, MEDICURIA_SYNTHETIC_WEB_PORT (13443), MEDICURIA_SYNTHETIC_OIDC_PORT (13444), E2E_OUT
const path = require("node:path");
const fs = require("node:fs");
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");

const MODULE = "M21";
const PERSONA = "procurement";
const DENIED_PERSONA = "registrar"; // holds no m21 permission
const WEB_PORT = process.env.MEDICURIA_SYNTHETIC_WEB_PORT || "13443";
const OIDC_PORT = process.env.MEDICURIA_SYNTHETIC_OIDC_PORT || "13444";
const WEB = `https://web-synthetic.test:${WEB_PORT}`;
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const OUT = process.env.E2E_OUT || path.join(process.cwd(), "e2e-nav-m21-results");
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

async function signIn(page, persona = PERSONA) {
  await page.goto(WEB + "/api/operations/auth/start", { waitUntil: "domcontentloaded" });
  const button = page.locator(`button[data-persona="${persona}"]`);
  await button.waitFor({ timeout: 10000 }).catch(() => { throw new Blocked(`persona ${persona} not offered by the synthetic issuer`); });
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
// The shared OperationsWorkbench (M21..M37) is not owned by w7, so no marker attribute is added to it.
// The real task is recognised by the workbench heading, the "M21 . <screen>" eyebrow and the absence of the placeholder.
const REAL = 'main[aria-labelledby="workbench-heading"]';
async function assertRealScreen(page, screen) {
  const real = page.locator(REAL);
  const placeholder = page.locator(`[data-domain-state="unintegrated"]`);
  await Promise.race([real.first().waitFor({ timeout: 15000 }), placeholder.first().waitFor({ timeout: 15000 })]).catch(() => {});
  if (await placeholder.count()) throw new Error("route renders the unintegrated placeholder, not the real task");
  if (!(await real.count())) throw new Error("operations workbench not rendered");
  const eyebrow = (await real.first().locator("p").first().textContent()) || "";
  if (!eyebrow.includes(screen.id)) throw new Error("workbench eyebrow does not name this screen");
}
async function waitAuthorized(page) {
  const real = page.locator(REAL).first();
  await page.waitForFunction(sel => { const m = document.querySelector(sel); return m && !m.querySelector('[role="status"]'); }, REAL, { timeout: 20000 }).catch(() => {});
  if (await real.locator('a[href="/api/operations/auth/start"]').count()) throw new Blocked("workbench asks for operations sign-in");
  if (!(await real.locator("section[aria-label]").count())) {
    const alert = (await real.locator('[role="alert"]').first().textContent().catch(() => "")) || "";
    throw new Blocked("operations BFF refused or is unavailable: " + alert.trim().slice(0, 120));
  }
}
// Requests go through the page so they use the browser's host mapping and the page's own cookies.
async function pageGet(page, url) {
  return page.evaluate(async u => {
    const r = await fetch(u, { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } });
    return { status: r.status, text: await r.text() };
  }, url.replace(WEB, ""));
}
const API = WEB + "/api/operations/proxy/M21/items?limit=50";
async function readBack(page) {
  const res = await pageGet(page, API);
  if (res.status !== 200) throw new Error(`readback GET answered ${res.status}`);
  return JSON.parse(res.text);
}
async function createViaUi(page, recordType, title) {
  const panel = page.locator('section[aria-labelledby="create-record-heading"]');
  if (!(await panel.count())) throw new Error("create panel not offered on this screen");
  const select = panel.locator("select").first();
  if (await select.count()) await select.selectOption(recordType).catch(() => {});
  await panel.locator("#create-M21-title").fill(title);
  const [res] = await Promise.all([
    page.waitForResponse(r => r.url().endsWith("/api/operations/proxy/M21/items") && r.request().method() === "POST", { timeout: 20000 }),
    panel.locator('button[type="submit"]').click()]);
  if (res.status() === 403) throw new Blocked("BFF denied create (403) for the procurement persona");
  if (res.status() >= 300) throw new Error(`create POST answered ${res.status()}`);
  return res.json();
}
async function openRecord(page, title) {
  const btn = page.locator("section[aria-label] button[aria-pressed]", { hasText: title }).first();
  await btn.waitFor({ timeout: 15000 });
  await btn.click();
  const heading = page.locator("#record-detail-heading");
  await heading.waitFor({ timeout: 15000 });
  if (((await heading.textContent()) || "").trim() !== title) throw new Error("detail heading is not the opened record");
}
async function closeRecord(page, screen) {
  await page.locator('section[aria-labelledby="record-detail-heading"] button', { hasText: /Close|Fermer/ }).first().click();
  await page.locator("#record-detail-heading").waitFor({ state: "detached", timeout: 10000 });
  if (new URL(page.url()).pathname !== stripHash(screen.route)) throw new Error("closing the record left the screen");
  await assertRealScreen(page, screen);
}
const shared = { submittedTitle: null };
async function recordFlow(page, screen, lang) {
  await page.goto(WEB + screen.route, { waitUntil: "domcontentloaded" });
  await assertRealScreen(page, screen);
  await waitAuthorized(page);
  const stamp = `SYNTHETIC-DEMO nav w7 ${screen.id} ${lang} ${Date.now()}`;
  if (screen.id === "M21-S01" || screen.id === "M21-S02" || screen.id === "M21-S06") {
    const type = screen.id === "M21-S06" ? "SUPPLIER" : "REQUISITION";
    const created = await createViaUi(page, type, stamp);
    const rows = await readBack(page);
    const row = rows.find(r => r.id === created.id);
    if (!row || row.fields.title !== stamp || row.recordType !== type) throw new Error("persisted record not read back with the saved title and type");
    await page.reload({ waitUntil: "domcontentloaded" });
    await waitAuthorized(page);
    await openRecord(page, stamp);
    if (screen.id === "M21-S02") {
      const submit = page.locator('section[aria-labelledby="record-detail-heading"] button', { hasText: /^(Submit|Soumettre)/i }).first();
      if (!(await submit.count())) throw new Error("SUBMIT transition not offered on a DRAFT requisition");
      const [res] = await Promise.all([page.waitForResponse(r => r.url().includes(`/M21/items/${created.id}/transitions`), { timeout: 20000 }), submit.click()]);
      const body = ((await res.text().catch(() => "")) || "").slice(0, 80);
      if (res.status() === 403 && body.includes("required_business_field_missing")) throw new NotVerified("SUBMIT refused with required_business_field_missing: this runner fills only the title, and no SYNTHETIC-DEMO supplier, cost centre or code values are seeded for the remaining fields");
      if (res.status() === 403) throw new Blocked("BFF denied SUBMIT (403 " + body + ")");
      if (res.status() >= 300) throw new Error(`SUBMIT answered ${res.status()}`);
      const after = (await readBack(page)).find(r => r.id === created.id);
      if (!after || after.status === row.status || after.version <= row.version) throw new Error("submitted status and version not read back");
      shared.submittedTitle = stamp;
    }
    await closeRecord(page, screen);
    return;
  }
  // S03 approval, S04 order, S05 receipt and match need a record in SUBMITTED/APPROVED/ORDERED status
  // and an independent actor. The synthetic issuer defines no persona holding m21:approve, order or receive.
  if (screen.id === "M21-S03" && shared.submittedTitle) {
    await openRecord(page, shared.submittedTitle);
    const approve = page.locator('section[aria-labelledby="record-detail-heading"] button', { hasText: /^(Approve|Approuver)/i }).first();
    if (await approve.count()) {
      const [res] = await Promise.all([page.waitForResponse(r => r.url().includes("/transitions"), { timeout: 20000 }), approve.click()]);
      if (res.status() < 300) throw new Error("the maker approved their own requisition: the BFF did not enforce maker-checker");
    }
    await closeRecord(page, screen);
    throw new Blocked("worklist>record>return works, but approval needs an independent synthetic approver persona with m21:approve, which the synthetic issuer does not define; the maker's own approval is refused");
  }
  throw new Blocked(`${screen.id} needs a requisition already approved or ordered and a synthetic persona with the next m21 permission; none is seeded`);
}

async function assertActive(page, screen, lang) {
  const url = new URL(page.url());
  if (url.pathname !== stripHash(screen.route)) throw new Error(`path is ${url.pathname}`);
  if (url.search) throw new Error("unexpected query string on a canonical route");
  const active = page.locator('#app-sidebar a[aria-current="page"]');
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
      const section = page.locator("#app-sidebar section", { has: page.locator("h2", { hasText: group[lang] }) });
      if (!(await section.count())) throw new Error(`group "${group[lang]}" missing from the sidebar`);
      const details = section.locator("details", { has: page.locator("summary", { hasText: mod[lang] }) }).first();
      await details.locator("summary").click();
      await details.locator(`a[href="${screen.route}"]`).click();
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
      await page.locator(`#app-sidebar a[href="${other.route}"]`).click();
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
      const screenLang = await page.locator(REAL).first().getAttribute("lang");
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
      await recordFlow(page, screen, lang);
    });
    await check(screen.id, lang, "expired session", async () => {
      await page.goto(WEB + screen.route, { waitUntil: "domcontentloaded" });
      await ctx.clearCookies();
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForTimeout(800);
      const signed = await page.locator('header a[href="/api/operations/auth/start"]').count();
      if (!signed) throw new Error("after the session cookie is gone the shell still shows a signed-in state");
      const statusRes = await pageGet(page, WEB + "/api/operations/auth/session").catch(() => null);
      if (statusRes && statusRes.status === 200 && /"signedIn"\s*:\s*true/.test(statusRes.text)) throw new Error("session endpoint still reports signed in");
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
    if (!(await page.locator('header a[href="/api/operations/auth/start"]').count())) throw new Error("unsigned visitor is not offered sign-in");
    if (await page.locator('section[aria-label] button[aria-pressed]').count()) throw new Error("unsigned visitor sees procurement records");
    const api = await pageGet(page, API);
    if (api.status === 200) throw new Error("operations proxy answered 200 to an unsigned request");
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
    if (api.status === 200) throw new Error(`operations proxy answered 200 to persona ${DENIED_PERSONA}, which holds no m21 permission`);
    if (await page.locator('section[aria-label] button[aria-pressed]').count()) throw new Error("denied persona sees procurement records");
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
