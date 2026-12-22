#!/usr/bin/env node
// SYNTHETIC-DATA ONLY navigation evidence for M03 (triage, queue, consultation) on the drawn screens (owner, 13 Dec 2026: the drawn UI
// replaces each role's UI). Since then nobody opens M03 through the module catalogue (group > module > screen, header EN/FR, breadcrumb):
// the pages come from the drawn sidebar of each role (apps/web/lib/app-shell/role-nav.json drawn.<role>), as tests/e2e_nav_drawn.cjs does.
//   - nurse (R06, wardnurse, 3-nurse.html): "Triage queue" (M03-S01, NurseTriage) and "Inpatients" for back/forward
//   - doctor (R01, clinician, 2-doctor.html): "Patient queue" (M03-S01, DoctorPatientQueue) and "Consultations" (M05-S01)
//   - emergency (R05, triagenurse, 10-emergency.html): "New arrival" and "Emergency patients" (the emergency intake of M03)
// Cases per page: drawn sidebar click (EN), deep link and refresh (the page persists over a reload), back and forward, French from the
// shell's language menu (and after a reload), keyboard skip link, 375px phone menu without sideways scroll, unsigned deep link (401),
// the wrong role refused (server 401/403 and no worklist action shown), signed-out session (401). Each case gets exactly one status:
// PASS, BROKEN, BLOCKED (cannot run in this stack, with the reason) or NOT_VERIFIED. Nothing here is clinical, security or production
// acceptance. No patient identifier is written to the log or the summary; screenshots show synthetic data only.
// The intake save, the PostgreSQL read-back and the triage-to-consultation hand-off are proved by tests/m03_triage_to_consultation.browser.cjs.
// Usage: node tests/nav_m03_triage_browser.cjs
// Env: PLAYWRIGHT_CORE_PATH, CHROME_PATH, MEDICURIA_SYNTHETIC_WEB_PORT (13443), MEDICURIA_SYNTHETIC_OIDC_PORT (13444), E2E_OUT
const path = require("node:path");
const fs = require("node:fs");
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");
const { screenEvidenceName } = require("./helpers/screen-evidence-name.cjs");
const shellControls = require("./helpers/shell-controls.cjs");
const staffArea = require("./e2e_staff_work_area.cjs");

const WEB_PORT = process.env.MEDICURIA_SYNTHETIC_WEB_PORT || "13443";
const OIDC_PORT = process.env.MEDICURIA_SYNTHETIC_OIDC_PORT || "13444";
const WEB = `https://web-synthetic.test:${WEB_PORT}`;
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const OUT = process.env.E2E_OUT || path.join(process.cwd(), "nav-m03-results");
const DENIED_PERSONA = "cashier"; // R25: no triage or consultation capability in deploy/synthetic/init

// Each lane: one drawn role, its persona, the two drawn sidebar items walked (labels as role-nav.json writes them), the drawn page marker
// for each, the BFF read that page makes (for the unsigned, signed-out and wrong-role cases) and its worklist action (for the refusal case).
const LANES = [
  { role: "R06", persona: "wardnurse", lane: "nurse",
    pages: [
      { en: "Triage queue", fr: "File de triage", marker: '[data-nurse-triage="queue"]', api: "/api/clinical/triage/facility-queue?view=FACILITY_QUEUE", action: /^(Triage|Trier)$/ },
      { en: "Inpatients", fr: "Hospitalisés", marker: "#app-content" },
    ] },
  { role: "R01", persona: "clinician", lane: "doctor",
    pages: [
      { en: "Patient queue", fr: "File d’attente", marker: '[data-drawn-doctor="patient-queue"]', api: "/api/clinical/triage/consultation/queue", action: /^(Open|Ouvrir|Attend|Recevoir)$/ },
      { en: "Consultations", fr: "Consultations", marker: "[data-drawn-consultations]", api: "/api/clinical/triage/consultation/queue?scope=mine-in-consultation" },
    ] },
  { role: "R05", persona: "triagenurse", lane: "emergency",
    pages: [
      { en: "New arrival", fr: "Nouvelle arrivée", marker: "#app-content" },
      { en: "Emergency patients", fr: "Patients des urgences", marker: "#app-content" },
    ] },
];

class Blocked extends Error {}
class Broken extends Error {}
const results = [];
function record(lane, screen, kase, status, detail = "") {
  results.push({ lane, screen, case: kase, status, detail });
  console.log(`${lane} ${screen} ${kase}: ${status}${detail ? " - " + detail : ""}`);
}
async function check(lane, screen, kase, fn) {
  try { const note = await fn(); record(lane, screen, kase, "PASS", note || ""); }
  catch (e) {
    if (e instanceof Blocked) record(lane, screen, kase, "BLOCKED", e.message);
    else if (e instanceof Broken) record(lane, screen, kase, "BROKEN", e.message);
    else record(lane, screen, kase, "BROKEN", "unexpected: " + String(e.message).slice(0, 240));
  }
}

const sidebar = page => page.locator("#app-sidebar");
const target = p => p.route + (p.search || "");
const here = page => { const u = new URL(page.url()); return u.pathname + u.search; };
async function pageGet(page, url) {
  if (!page.url().startsWith(WEB)) await page.goto(WEB + "/workforce", { waitUntil: "domcontentloaded" });
  return page.evaluate(async u => { const r = await fetch(u, { headers: { Accept: "application/json" }, credentials: "same-origin" }); return r.status; }, url);
}
// The URL a drawn item opens: its href, or the catalogue address of its first screen.
async function resolvePages(lane) {
  const { screenPath } = await import("../apps/web/lib/app-shell/workforce-routes.mjs");
  const nav = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "apps/web/lib/app-shell/role-nav.json"), "utf8")).drawn[lane.role];
  const items = nav.sections.flatMap(s => s.items);
  return lane.pages.map(p => {
    const item = items.find(i => i.en === p.en);
    if (!item) throw new Error(`role-nav.json drawn.${lane.role} has no item "${p.en}"`);
    if (item.fr !== p.fr) throw new Error(`role-nav.json drawn.${lane.role} "${p.en}" is "${item.fr}" in French, this runner expects "${p.fr}"`);
    const u = new URL(item.href || screenPath(item.ids[0]), WEB);
    return { ...p, id: item.ids?.[0] || u.pathname, route: u.pathname, search: u.search };
  });
}
async function drawn(page, p, lang) {
  await page.locator(p.marker).first().waitFor({ timeout: 20000 }).catch(() => { throw new Broken(`the drawn page ${p.en} is not rendered`); });
  // The account menu keeps the entry (AppShell.tsx, role-nav.json "allAreas"); on the page and the drawn sidebar it is never shown, in either language.
  if (await page.getByText(lang === "fr" ? "Tous les espaces de travail" : "All work areas", { exact: true }).locator("visible=true").count()) throw new Broken("All work areas is shown; the drawing has none");
  if (await page.locator('nav[aria-label="Breadcrumb"], nav[aria-label="Fil d’Ariane"]').count()) throw new Broken("the older shell breadcrumb is shown on a drawn page");
}
async function active(page, p, lang) {
  if (new URL(page.url()).pathname !== p.route) throw new Broken(`path is ${new URL(page.url()).pathname}, expected ${p.route}`);
  const a = sidebar(page).locator('a[aria-current="page"]');
  const n = await a.count();
  if (n !== 1) throw new Broken(`${n} active sidebar items, expected 1`);
  const label = ((await a.first().textContent()) || "").trim();
  if (!label.startsWith(p[lang])) throw new Broken(`the active sidebar item is "${label}", not the ${lang} drawn label "${p[lang]}"`);
}

async function signedCases(browser, lane, pages, lang) {
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, locale: lang === "fr" ? "fr-FR" : "en-CA", viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(String(e).slice(0, 160)));
  let signed = false;
  await check(lane.lane, lane.role, `[${lang}] sign-in`, async () => { await staffArea.signIn(page, WEB, lane.persona); signed = true; });
  if (!signed) { await ctx.close(); return; }
  for (const [index, p] of pages.entries()) {
    const other = pages[(index + 1) % pages.length];
    await check(lane.lane, p.id, `[${lang}] click drawn sidebar item`, async () => {
      await page.goto(WEB + "/workforce", { waitUntil: "domcontentloaded" });
      await shellControls.setShellLang(page, lang);
      await sidebar(page).getByRole("link", { name: p[lang] }).first().click();
      await page.waitForURL(u => u.pathname === p.route, { timeout: 15000 });
      await drawn(page, p, lang);
      await active(page, p, lang);
    });
    await check(lane.lane, p.id, `[${lang}] deep link and refresh`, async () => {
      await page.goto(WEB + target(p), { waitUntil: "domcontentloaded" });
      await drawn(page, p, lang);
      await page.reload({ waitUntil: "domcontentloaded" });
      await drawn(page, p, lang);
      await active(page, p, lang);
      if (await page.evaluate(() => document.documentElement.lang) !== lang) throw new Broken(`the language ${lang} did not persist over a reload`);
    });
    await check(lane.lane, p.id, `[${lang}] back and forward`, async () => {
      await page.goto(WEB + target(p), { waitUntil: "domcontentloaded" });
      await drawn(page, p, lang);
      await sidebar(page).getByRole("link", { name: other[lang] }).first().click();
      await page.waitForURL(u => u.pathname + u.search === target(other) || u.pathname === other.route, { timeout: 15000 });
      await page.goBack({ waitUntil: "domcontentloaded" });
      if (here(page) !== target(p)) throw new Broken(`Back opened ${here(page)}`);
      await drawn(page, p, lang); await active(page, p, lang);
      await page.goForward({ waitUntil: "domcontentloaded" });
      if (new URL(page.url()).pathname !== other.route) throw new Broken(`Forward opened ${new URL(page.url()).pathname}`);
      await drawn(page, other, lang);
    });
    if (lang === "en") await check(lane.lane, p.id, "FR from the shell language menu, kept after a reload", async () => {
      await page.goto(WEB + target(p), { waitUntil: "domcontentloaded" });
      await shellControls.setShellLang(page, "fr");
      await drawn(page, p, "fr"); await active(page, p, "fr");
      await page.reload({ waitUntil: "domcontentloaded" });
      await drawn(page, p, "fr"); await active(page, p, "fr");
      await shellControls.setShellLang(page, "en");
      await active(page, p, "en");
    });
    await check(lane.lane, p.id, `[${lang}] keyboard skip link`, async () => {
      await page.goto(WEB + target(p), { waitUntil: "domcontentloaded" });
      await page.locator("body").press("Tab");
      const first = await page.evaluate(() => document.activeElement?.getAttribute("href"));
      if (first !== "#app-content") throw new Broken(`first Tab stop is ${first}, not the skip link`);
      await page.keyboard.press("Enter");
      const focused = await page.evaluate(() => document.activeElement?.id);
      if (focused !== "app-content") throw new Broken(`skip link moved focus to "${focused}"`);
    });
    await page.screenshot({ path: path.join(OUT, screenEvidenceName(`${lane.lane}-${index}-${lang}-desktop.png`)), fullPage: true }).catch(() => {});
  }
  // The session ends: the page offers sign-in again and the BFF refuses the read.
  const withApi = pages.find(p => p.api);
  if (withApi && lang === "en") await check(lane.lane, withApi.id, "signed-out session", async () => {
    await page.goto(WEB + target(withApi), { waitUntil: "domcontentloaded" });
    await ctx.clearCookies();
    await page.reload({ waitUntil: "domcontentloaded" });
    await shellControls.waitSignedOut(page);
    const status = await pageGet(page, withApi.api);
    if (status !== 401) throw new Broken(`signed-out read answered ${status}`);
  });
  if (errors.length) record(lane.lane, lane.role, `[${lang}] page errors`, "BROKEN", errors.join(" | "));
  await ctx.close();
}

async function mobileCases(browser, lane, pages) {
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  try {
    await staffArea.signIn(page, WEB, lane.persona);
  } catch (e) { record(lane.lane, lane.role, "mobile 375 sign-in", "BROKEN", String(e.message).slice(0, 240)); await ctx.close(); return; }
  for (const [index, p] of pages.entries()) {
    await check(lane.lane, p.id, "mobile 375: menu, Escape, item, no sideways scroll", async () => {
      await page.goto(WEB + "/workforce", { waitUntil: "domcontentloaded" });
      const menu = await shellControls.openPhoneMenu(page);
      if (await menu.getAttribute("aria-expanded") !== "true") throw new Broken("the menu did not open");
      await page.keyboard.press("Escape");
      if (await menu.getAttribute("aria-expanded") !== "false") throw new Broken("Escape did not close the menu");
      await shellControls.openPhoneMenu(page);
      const link = sidebar(page).getByRole("link", { name: p.en }).first();
      if (!(await link.isVisible())) throw new Broken("the page is unreachable from the menu at 375px");
      await link.click();
      await page.waitForURL(u => u.pathname === p.route, { timeout: 15000 });
      await drawn(page, p, "en");
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (over > 1) throw new Broken(`page scrolls sideways by ${over}px at 375px`);
    });
    await page.screenshot({ path: path.join(OUT, screenEvidenceName(`${lane.lane}-${index}-mobile.png`)), fullPage: true }).catch(() => {});
  }
  await ctx.close();
}

async function unsignedCase(browser, lane, p) {
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  await check(lane.lane, p.id, "unsigned deep link", async () => {
    await page.goto(WEB + target(p), { waitUntil: "domcontentloaded" });
    await shellControls.waitSignedOut(page);
    if (p.marker !== "#app-content" && await page.locator(p.marker).count()) throw new Broken("an unsigned visitor sees the drawn page");
    if (p.api) { const status = await pageGet(page, p.api); if (status !== 401) throw new Broken(`unsigned read answered ${status}`); }
  });
  await ctx.close();
}

async function deniedCase(browser, lane, p) {
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  await check(lane.lane, p.id, `wrong role (${DENIED_PERSONA}) refused`, async () => {
    await staffArea.signIn(page, WEB, DENIED_PERSONA);
    await page.goto(WEB + target(p), { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1500);
    const status = await pageGet(page, p.api);
    if (![401, 403].includes(status)) throw new Broken(`the other role's read answered ${status}`);
    if (await page.locator(p.marker).getByRole("button", { name: p.action }).count()) throw new Broken("the other role sees worklist actions");
    if (await page.locator(p.marker).getByRole("link", { name: p.action }).count()) throw new Broken("the other role sees worklist actions");
    if (await sidebar(page).getByRole("link", { name: p.en, exact: true }).count()) throw new Broken(`the other role's menu offers "${p.en}"`);
  });
  await ctx.close();
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ headless: true, executablePath: CHROME,
    args: [`--host-resolver-rules=MAP web-synthetic.test 127.0.0.1:${WEB_PORT}, MAP oidc-synthetic.test 127.0.0.1:${OIDC_PORT}`, "--no-sandbox"] });
  for (const lane of LANES) {
    const pages = await resolvePages(lane);
    for (const lang of ["en", "fr"]) await signedCases(browser, lane, pages, lang);
    await mobileCases(browser, lane, pages);
    for (const p of pages) {
      await unsignedCase(browser, lane, p);
      if (p.api && p.action) await deniedCase(browser, lane, p);
    }
  }
  await browser.close();
  for (const [lane, screen, kase, why] of [
    ["emergency", "M03", "intake save and PostgreSQL read-back", "the drawn emergency intake writes are proved by tests/m03_triage_to_consultation.browser.cjs (API) and tests/m03_emergency_arrival_recovery.browser.mjs"],
    ["nurse", "M03-S01", "offline read and offline submit", "not exercised on the drawn queue by this runner"],
    ["nurse", "M03-S01", "conflict (409) and unknown outcome", "covered by tests/m03_triage_to_consultation.browser.cjs (lost reply replay)"],
    ["all", "M03", "screen reader", "automated browser only; no assistive-technology run"],
    ["all", "M03", "role or facility change re-entry", "one facility in the synthetic stack"],
  ]) record(lane, screen, kase, "NOT_VERIFIED", why);
  const count = st => results.filter(r => r.status === st).length;
  const summary = { module: "M03", drawn: true, lanes: LANES.map(l => ({ role: l.role, persona: l.persona })), deniedPersona: DENIED_PERSONA,
    cases: results.length, PASS: count("PASS"), BROKEN: count("BROKEN"), BLOCKED: count("BLOCKED"), NOT_VERIFIED: count("NOT_VERIFIED"), results };
  fs.writeFileSync(path.join(OUT, "summary.json"), JSON.stringify(summary, null, 2));
  console.log(`SUMMARY cases=${summary.cases} PASS=${summary.PASS} BROKEN=${summary.BROKEN} BLOCKED=${summary.BLOCKED} NOT_VERIFIED=${summary.NOT_VERIFIED}`);
  // Non-gating evidence (see the workflow step): the exit code reports only a harness crash; BROKEN cases are in summary.json.
})().catch(e => { console.error(e); process.exit(2); });
