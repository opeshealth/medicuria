#!/usr/bin/env node
const { screenEvidenceName } = require("./helpers/screen-evidence-name.cjs");
// SYNTHETIC-DATA ONLY navigation evidence for M03 (Triage and emergency intake), screens M03-S01..M03-S05.
// Drives system Chrome through deploy/synthetic (compose.yaml + compose.e2e.yaml), the same stack as tests/e2e_synthetic_browser.cjs.
// Each case gets exactly one status: PASS, BROKEN (observed behaviour contradicts the navigation contract), BLOCKED (cannot run in
// this stack, with the reason) or NOT_VERIFIED (not exercised). Nothing here is clinical, security or production acceptance.
// No patient identifier is written to the log or the summary; screenshots show synthetic data only.
// Usage: node tests/nav_m03_triage_browser.cjs
// Env: PLAYWRIGHT_CORE_PATH, CHROME_PATH, MEDICURIA_SYNTHETIC_WEB_PORT (13443), MEDICURIA_SYNTHETIC_OIDC_PORT (13444), E2E_OUT
const path = require("node:path");
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");

const WEB_PORT = process.env.MEDICURIA_SYNTHETIC_WEB_PORT || "13443";
const OIDC_PORT = process.env.MEDICURIA_SYNTHETIC_OIDC_PORT || "13444";
const WEB = `https://web-synthetic.test:${WEB_PORT}`;
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const OUT = process.env.E2E_OUT || path.join(process.cwd(), "nav-m03-results");
const COMPOSE = ["compose", "-f", "deploy/synthetic/compose.yaml", "-f", "deploy/synthetic/compose.e2e.yaml"];
const PERSONA = "triagenurse"; // the only synthetic persona holding any triage capability (grant.3 in deploy/synthetic/init/secrets.sh)

function sql(db, query) {
  return execFileSync("docker", [...COMPOSE, "exec", "-T", "postgres", "sh", "-c",
    `PGPASSWORD=$(cat /run/medicuria/postgres_password) psql -U postgres -d ${db} -At -v ON_ERROR_STOP=1 -c "${query}"`],
  { encoding: "utf8" }).trim();
}

// Catalog labels (apps/web/lib/app-shell/catalog.json) and each screen's own task marker and heading.
const MODULE = { en: "Triage and emergency intake", fr: "Triage et accueil des urgences" };
const GROUP = { en: "Patient access", fr: "Accueil des patients" };
const SCREENS = [
  { id: "M03-S01", en: "Triage queue", fr: "File de triage", marker: '[data-real-screen-id="M03-S01"]', h: { en: "Triage worklist", fr: "File de triage" } },
  { id: "M03-S02", en: "Emergency intake", fr: "Accueil des urgences", marker: 'main:has-text("M03-S02")', h: { en: "Emergency intake", fr: "Admission en urgence" } },
  { id: "M03-S03", en: "Triage assessment", fr: "Évaluation de triage", marker: '[data-m03-command-screen="M03-S03"]', h: { en: "Triage assessment", fr: "Évaluation de triage" } },
  { id: "M03-S04", en: "Triage reassessment", fr: "Réévaluation de triage", marker: '[data-m03-command-screen="M03-S04"]', h: { en: "Triage reassessment", fr: "Réévaluation de triage" } },
  { id: "M03-S05", en: "Queue assignment and handover", fr: "Affectation de file et transmission", marker: '[data-m03-command-screen="M03-S05"]', h: { en: "Queue assignment and handover", fr: "Affectation et transmission en file" } },
];
const route = id => `/workforce/clinical/${id}`;

class Blocked extends Error {}
class Broken extends Error {}
const results = [];
function record(screen, kase, status, detail = "") {
  results.push({ screen, case: kase, status, detail });
  console.log(`${screen} ${kase}: ${status}${detail ? " - " + detail : ""}`);
}
async function check(screen, kase, fn) {
  try { const note = await fn(); record(screen, kase, "PASS", note || ""); }
  catch (e) {
    if (e instanceof Blocked) record(screen, kase, "BLOCKED", e.message);
    else if (e instanceof Broken) record(screen, kase, "BROKEN", e.message);
    else record(screen, kase, "BROKEN", "unexpected: " + String(e.message).slice(0, 240));
  }
}
const notVerified = (screen, kase, why) => record(screen, kase, "NOT_VERIFIED", why);

async function signIn(page) {
  await page.goto(WEB + "/api/operations/auth/start", { waitUntil: "domcontentloaded" });
  const button = page.locator(`button[data-persona="${PERSONA}"]`);
  await button.waitFor({ state: "attached", timeout: 15000 });
  // Accounts outside the featured cards sit in the collapsed "More existing accounts" list of the synthetic issuer.
  if (!(await button.isVisible())) await page.locator("details summary").click();
  await button.waitFor({ timeout: 15000 });
  await Promise.all([page.waitForURL(u => u.pathname.startsWith("/workforce") || u.pathname.startsWith("/api/operations/auth/callback"), { timeout: 30000 }).catch(() => {}), button.click()]);
  await page.waitForLoadState("domcontentloaded");
  if (!page.url().includes("/workforce")) throw new Error("sign-in did not reach the workforce area");
  await page.waitForTimeout(800);
}
async function shellLang(page, lang) {
  await page.locator(`header button[aria-pressed]`, { hasText: lang.toUpperCase() }).first().click();
  await page.waitForFunction(l => document.documentElement.lang === l, lang, { timeout: 5000 });
  await page.waitForTimeout(300);
}
const sidebar = page => page.locator("aside#app-sidebar");
async function activeState(page, id, lang) {
  const s = SCREENS.find(x => x.id === id);
  const active = sidebar(page).locator('a[aria-current="page"]');
  const n = await active.count();
  if (n !== 1) throw new Broken(`${n} active sidebar items, expected 1`);
  const href = await active.first().getAttribute("href");
  if (href !== route(id)) throw new Broken(`active sidebar item points to ${href}`);
  const label = (await active.first().innerText()).trim();
  if (label !== s[lang]) throw new Broken(`active sidebar label "${label}" is not the ${lang} catalog label`);
  const crumb = page.locator('nav[aria-label="Breadcrumb"], nav[aria-label="Fil d’Ariane"]').first().locator('[aria-current="page"]');
  if (await crumb.count() !== 1 || (await crumb.innerText()).trim() !== s[lang]) throw new Broken("shell breadcrumb does not end at the screen");
}
async function taskRendered(page, id, lang) {
  const s = SCREENS.find(x => x.id === id);
  await page.locator(s.marker).first().waitFor({ timeout: 15000 });
  const heading = page.getByRole("heading", { name: s.h[lang], exact: true });
  if (!(await heading.count())) throw new Broken(`heading "${s.h[lang]}" not rendered`);
}
async function breadcrumbCount(page) {
  // Shell breadcrumb plus any breadcrumb a screen renders inside the content area.
  return page.locator('nav[aria-label="Breadcrumb"], nav[aria-label="Fil d’Ariane"], #app-content nav.syn-live-breadcrumb, #app-content nav.syn-audit-crumb').count();
}

async function navCases(page, s) {
  const id = s.id;
  await check(id, "click group>module>screen (EN)", async () => {
    await page.goto(WEB + "/workforce", { waitUntil: "domcontentloaded" });
    await shellLang(page, "en");
    const group = sidebar(page).locator("section", { has: page.getByRole("heading", { name: GROUP.en, exact: true }) });
    const mod = group.locator("details", { has: page.locator("summary", { hasText: MODULE.en }) });
    await mod.locator("summary").click();
    await mod.getByRole("link", { name: s.en, exact: true }).click();
    await page.waitForURL(u => u.pathname === route(id), { timeout: 15000 });
    await taskRendered(page, id, "en");
    await activeState(page, id, "en");
  });
  await check(id, "single breadcrumb", async () => {
    const n = await breadcrumbCount(page);
    if (n !== 1) throw new Broken(`${n} breadcrumb trails rendered (shell plus the screen's own trail to /workforce/clinical)`);
  });
  await check(id, "deep link and refresh", async () => {
    await page.goto(WEB + route(id), { waitUntil: "domcontentloaded" });
    await taskRendered(page, id, "en");
    await page.reload({ waitUntil: "domcontentloaded" });
    await taskRendered(page, id, "en");
    await activeState(page, id, "en");
  });
  await check(id, "back and forward", async () => {
    const other = id === "M03-S01" ? "M03-S02" : "M03-S01";
    await sidebar(page).getByRole("link", { name: SCREENS.find(x => x.id === other).en, exact: true }).click();
    await page.waitForURL(u => u.pathname === route(other), { timeout: 15000 });
    await taskRendered(page, other, "en");
    await page.goBack({ waitUntil: "domcontentloaded" });
    await page.waitForURL(u => u.pathname === route(id));
    await taskRendered(page, id, "en"); await activeState(page, id, "en");
    await page.goForward({ waitUntil: "domcontentloaded" });
    await page.waitForURL(u => u.pathname === route(other));
    await taskRendered(page, other, "en"); await activeState(page, other, "en");
  });
  await check(id, "FR from shell switch", async () => {
    await page.goto(WEB + route(id), { waitUntil: "domcontentloaded" });
    await shellLang(page, "fr");
    await taskRendered(page, id, "fr");
    await activeState(page, id, "fr");
    await page.reload({ waitUntil: "domcontentloaded" });
    await taskRendered(page, id, "fr");
    await shellLang(page, "en");
  });
  await check(id, "keyboard skip link", async () => {
    await page.goto(WEB + route(id), { waitUntil: "domcontentloaded" });
    await page.locator("body").press("Tab");
    const first = await page.evaluate(() => document.activeElement?.getAttribute("href"));
    if (first !== "#app-content") throw new Broken(`first Tab stop is ${first}, not the skip link`);
    await page.keyboard.press("Enter");
    const focused = await page.evaluate(() => document.activeElement?.id);
    if (focused !== "app-content") throw new Broken(`skip link moved focus to "${focused}"`);
  });
  await page.screenshot({ path: path.join(OUT, screenEvidenceName(`${id}-desktop.png`)), fullPage: true }).catch(() => {});
}

async function mobileCases(browser, storage, s) {
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, storageState: storage, viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await check(s.id, "mobile drawer, Escape and no horizontal scroll", async () => {
    await page.goto(WEB + "/workforce", { waitUntil: "domcontentloaded" });
    const menu = page.locator("header button[aria-controls='app-sidebar']");
    await menu.click();
    if (await menu.getAttribute("aria-expanded") !== "true") throw new Broken("menu did not open");
    await page.keyboard.press("Escape");
    if (await menu.getAttribute("aria-expanded") !== "false") throw new Broken("Escape did not close the drawer");
    if (!(await page.evaluate(() => document.activeElement?.getAttribute("aria-controls") === "app-sidebar"))) throw new Broken("focus did not return to the menu button");
    await menu.click();
    const mod = sidebar(page).locator("details", { has: page.locator("summary", { hasText: MODULE.en }) });
    await mod.locator("summary").click();
    await mod.getByRole("link", { name: s.en, exact: true }).click();
    await page.waitForURL(u => u.pathname === route(s.id), { timeout: 15000 });
    await taskRendered(page, s.id, "en");
    if (await menu.getAttribute("aria-expanded") !== "false") throw new Broken("drawer stayed open after navigation");
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (over > 1) throw new Broken(`page scrolls horizontally by ${over}px at 375px`);
  });
  await page.screenshot({ path: path.join(OUT, screenEvidenceName(`${s.id}-mobile.png`)), fullPage: true }).catch(() => {});
  await ctx.close();
}

async function unsignedCase(browser, s) {
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  await check(s.id, "unsigned deep link", async () => {
    await page.goto(WEB + route(s.id), { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(800);
    const signIn = page.locator('header a[href="/api/operations/auth/start"]');
    if (!(await signIn.count())) throw new Broken("shell does not offer sign-in to an unsigned visitor");
    if (s.id === "M03-S02") {
      const posted = page.waitForResponse(r => r.url().endsWith("/api/clinical/triage/emergency-intake"));
      await page.getByRole("button", { name: "Register provisional patient and open triage case" }).click();
      const res = await posted;
      if (res.status() !== 401) throw new Broken(`unsigned intake answered ${res.status()}`);
      await page.getByText("Hospital sign-in required.").waitFor({ timeout: 5000 });
    }
    return "screen shell renders without data; the BFF answers 401";
  });
  await ctx.close();
}

// Fill and submit the patient/case identifiers a screen asks for, and return the BFF status the screen received.
async function submitIds(page, id, patient, kase) {
  const s = SCREENS.find(x => x.id === id);
  const scope = page.locator(s.marker).first();
  if (id === "M03-S01") {
    await page.getByLabel("Patient UUID", { exact: true }).fill(patient);
    await page.getByLabel(/Permitted case UUIDs/).fill(kase);
    const r = page.waitForResponse(x => x.url().includes("/api/clinical/triage/views/"));
    await page.getByRole("button", { name: "Read permitted triage cases" }).click();
    return { status: (await r).status(), state: () => page.locator("[data-triage-queue-status]").getAttribute("data-triage-queue-status") };
  }
  await scope.getByLabel("Patient identifier for commands").fill(patient);
  await scope.getByLabel("Case identifier for commands").fill(kase);
  const r = page.waitForResponse(x => x.url().includes("/api/clinical/triage/annotations/"));
  await scope.getByRole("button", { name: "Load case" }).click();
  return { status: (await r).status(), state: async () => (await scope.locator('[role="status"]').first().innerText()).trim() };
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ headless: true, executablePath: CHROME,
    args: [`--host-resolver-rules=MAP web-synthetic.test 127.0.0.1:${WEB_PORT}, MAP oidc-synthetic.test 127.0.0.1:${OIDC_PORT}`, "--no-sandbox"] });
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, locale: "en-CA" });
  const page = await ctx.newPage();
  page.on("pageerror", e => console.log(`pageerror: ${String(e).slice(0, 200)}`));
  await signIn(page);
  const storage = await ctx.storageState();

  for (const s of SCREENS) await navCases(page, s);

  // Journey: intake (save) -> persisted readback -> queue link -> worklist/record on S01, S03, S04, S05.
  let created = null;
  await check("M03-S02", "save and persisted readback", async () => {
    await page.goto(WEB + route("M03-S02"), { waitUntil: "domcontentloaded" });
    await shellLang(page, "en");
    const posted = page.waitForResponse(r => r.url().endsWith("/api/clinical/triage/emergency-intake") && r.request().method() === "POST");
    await page.getByRole("button", { name: "Register provisional patient and open triage case" }).click();
    const res = await posted;
    if (res.status() !== 200) throw new Broken(`emergency intake answered ${res.status()}`);
    created = await res.json();
    if (sql("clinical_synthetic_test", `SELECT count(*) FROM medicuria_triage_secure_cases_quarantine WHERE case_id='${created.caseId}'`) !== "1") throw new Broken("triage case not read back from PostgreSQL");
    if (page.url().includes(created.caseId) || page.url().includes(created.patientId)) throw new Broken("identifier placed in the URL");
    return "POST /api/clinical/triage/emergency-intake 200; case row read back from PostgreSQL";
  });
  await check("M03-S02", "return path to queue", async () => {
    if (!created) throw new Blocked("no intake result");
    await page.getByRole("link", { name: "Go to the triage queue" }).click();
    await page.waitForURL(u => u.pathname === route("M03-S01"), { timeout: 15000 });
    await taskRendered(page, "M03-S01", "en"); await activeState(page, "M03-S01", "en");
  });
  await check("M03-S01", "patient and case context carried from intake", async () => {
    if (!created) throw new Blocked("no intake result");
    const p = await page.getByLabel("Patient UUID", { exact: true }).inputValue();
    if (p !== created.patientId) throw new Broken("the queue opens empty: the new patient and case must be typed again (no server-side or session-scoped context hand-off)");
  });
  for (const id of ["M03-S01", "M03-S03", "M03-S04", "M03-S05"]) {
    await check(id, "worklist/record read for the case just created", async () => {
      if (!created) throw new Blocked("no intake result");
      await page.goto(WEB + route(id), { waitUntil: "domcontentloaded" });
      const r = await submitIds(page, id, created.patientId, created.caseId);
      if (r.status === 200) return "BFF 200";
      if (r.status === 403 || r.status === 404) throw new Blocked(`BFF ${r.status}: the ${PERSONA} persona holds triage:intake/emergency-intake only and no patient scope; no synthetic persona has triage:read/queue/assess/handover, so the worklist->record->save->next path cannot run (denial itself is enforced server-side)`);
      throw new Broken(`BFF answered ${r.status}`);
    });
    await check(id, "denied read shows a safe refusal", async () => {
      const shown = id === "M03-S01" ? await page.locator("[data-triage-queue-status]").getAttribute("data-triage-queue-status")
        : (await page.locator(SCREENS.find(x => x.id === id).marker).first().locator('[role="status"]').first().innerText()).trim();
      if (id === "M03-S01" ? shown !== "denied" : !/role or scope cannot perform this step/.test(shown)) throw new Broken(`refusal state not shown (${String(shown).slice(0, 80)})`);
      if (await page.locator("table tbody tr td", { hasText: created ? created.caseId : "-" }).count()) throw new Broken("case data shown after refusal");
    });
  }
  await check("M03-S02", "offline submit", async () => {
    await page.goto(WEB + route("M03-S02"), { waitUntil: "domcontentloaded" });
    await ctx.setOffline(true);
    await page.getByRole("button", { name: "Register provisional patient and open triage case" }).click();
    await page.getByText("The clinical service is not connected or is unavailable. Nothing was recorded.").waitFor({ timeout: 8000 });
    await ctx.setOffline(false);
  });
  await ctx.setOffline(false);
  await check("M03-S01", "offline read", async () => {
    await page.goto(WEB + route("M03-S01"), { waitUntil: "domcontentloaded" });
    await page.getByLabel("Patient UUID", { exact: true }).fill("00000000-0000-4000-8000-000000000001");
    await page.getByLabel(/Permitted case UUIDs/).fill("00000000-0000-4000-8000-000000000002");
    await ctx.setOffline(true);
    await page.getByRole("button", { name: "Read permitted triage cases" }).click();
    await page.locator('[data-triage-queue-status="unavailable"]').waitFor({ timeout: 8000 });
    await ctx.setOffline(false);
  });
  await ctx.setOffline(false);
  await check("M03-S02", "unsaved changes on leave", async () => {
    await page.goto(WEB + route("M03-S02"), { waitUntil: "domcontentloaded" });
    await page.locator("#ei-name").fill("SYNTHETIC-DEMO unsaved");
    let prompted = false;
    page.once("dialog", d => { prompted = true; d.dismiss().catch(() => {}); });
    await sidebar(page).getByRole("link", { name: "Triage queue", exact: true }).click();
    await page.waitForTimeout(1200);
    if (!prompted && new URL(page.url()).pathname === route("M03-S01")) throw new Broken("an edited intake form is discarded on navigation without a keep/discard choice");
  });
  await check("M03-S02", "expired session", async () => {
    await page.goto(WEB + route("M03-S02"), { waitUntil: "domcontentloaded" });
    await ctx.clearCookies();
    const posted = page.waitForResponse(r => r.url().endsWith("/api/clinical/triage/emergency-intake"));
    await page.getByRole("button", { name: "Register provisional patient and open triage case" }).click();
    const res = await posted;
    if (![401, 403].includes(res.status())) throw new Broken(`intake after session loss answered ${res.status()}`);
    const msg = res.status() === 401 ? "Hospital sign-in required." : "Your role or scope cannot perform emergency intake.";
    await page.getByText(msg).waitFor({ timeout: 5000 });
    return `BFF ${res.status()} after the session cookies were removed`;
  });
  await ctx.close();

  for (const s of SCREENS) await mobileCases(browser, storage, s);
  for (const s of SCREENS) await unsignedCase(browser, s);

  for (const s of SCREENS) {
    notVerified(s.id, "conflict (412) and unknown outcome", "needs a persona with triage command rights on a live case; see BLOCKED read");
    notVerified(s.id, "screen reader", "automated browser only; no assistive-technology run");
  }
  notVerified("M03-S02", "linked journey into M04", "the 'Open emergency encounter' action is disabled: M04 encounter command not integrated on this screen");
  notVerified("M03-S05", "role or facility change re-entry", "one triage persona and one facility in the synthetic stack");

  await browser.close();
  const count = st => results.filter(r => r.status === st).length;
  const summary = { module: "M03", persona: PERSONA, cases: results.length, PASS: count("PASS"), BROKEN: count("BROKEN"), BLOCKED: count("BLOCKED"), NOT_VERIFIED: count("NOT_VERIFIED"), results };
  fs.writeFileSync(path.join(OUT, "summary.json"), JSON.stringify(summary, null, 2));
  console.log(`SUMMARY cases=${summary.cases} PASS=${summary.PASS} BROKEN=${summary.BROKEN} BLOCKED=${summary.BLOCKED} NOT_VERIFIED=${summary.NOT_VERIFIED}`);
})().catch(e => { console.error(e); process.exit(2); });
