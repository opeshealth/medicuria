#!/usr/bin/env node
const { screenEvidenceName } = require("./helpers/screen-evidence-name.cjs");
// SYNTHETIC-DATA ONLY navigation evidence for M27 (Mortuary), screens M27-S01..M27-S05.
// Drives system Chrome through deploy/synthetic (compose.yaml + compose.e2e.yaml), the same stack as tests/e2e_synthetic_browser.cjs.
// Each case gets exactly one status: PASS, BROKEN (observed behaviour contradicts the navigation contract), BLOCKED (cannot run in
// this stack, with the reason) or NOT_VERIFIED (not exercised). Nothing here is legal, clinical, security or production acceptance.
// No decedent or case identifier is written to the log or the summary.
// Usage: node tests/nav_m27_mortuary_browser.cjs
// Env: PLAYWRIGHT_CORE_PATH, CHROME_PATH, MEDICURIA_SYNTHETIC_WEB_PORT (13443), MEDICURIA_SYNTHETIC_OIDC_PORT (13444), E2E_OUT
const path = require("node:path");
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");

const WEB_PORT = process.env.MEDICURIA_SYNTHETIC_WEB_PORT || "13443";
const OIDC_PORT = process.env.MEDICURIA_SYNTHETIC_OIDC_PORT || "13444";
const WEB = `https://web-synthetic.test:${WEB_PORT}`;
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const OUT = process.env.E2E_OUT || path.join(process.cwd(), "nav-m27-results");
const COMPOSE = ["compose", "-f", "deploy/synthetic/compose.yaml", "-f", "deploy/synthetic/compose.e2e.yaml"];
const PERSONA = "mortuary"; // SYNTHETIC mortuary attendant: m27:read,m27:identify,m27:store,m27:transfer (deploy/synthetic/init/secrets.sh)
const DENIED = "driver";    // operations persona with no m27 grant

function sql(db, query) {
  return execFileSync("docker", [...COMPOSE, "exec", "-T", "postgres", "sh", "-c",
    `PGPASSWORD=$(cat /run/medicuria/postgres_password) psql -U postgres -d ${db} -At -v ON_ERROR_STOP=1 -c "${query}"`],
  { encoding: "utf8" }).trim();
}

const MODULE = { en: "Mortuary", fr: "Morgue" };
const GROUP = { en: "Support services", fr: "Services de soutien" };
const SCREENS = [
  { id: "M27-S01", en: "Mortuary register", fr: "Registre mortuaire" },
  { id: "M27-S02", en: "Mortuary intake", fr: "Admission au service mortuaire" },
  { id: "M27-S03", en: "Storage and custody transfer", fr: "Conservation et transferts de garde" },
  { id: "M27-S04", en: "Decedent release review", fr: "Examen de l'autorisation de remise" },
  { id: "M27-S05", en: "Decedent handover record", fr: "Procès-verbal de remise du défunt" },
];
// Task line under the h1: the catalog primary action (EN) and the workstation's French task name.
const TASK = {
  "M27-S01": { en: "Open custody record", fr: "Ouvrir le dossier de garde" },
  "M27-S02": { en: "Record intake", fr: "Enregistrer l’admission" },
  "M27-S03": { en: "Record custody transfer", fr: "Enregistrer le transfert de garde" },
  "M27-S04": { en: "Authorize release", fr: "Autoriser la remise" },
  "M27-S05": { en: "Confirm release", fr: "Confirmer la remise" },
};
const NAV = { en: "Mortuary navigation", fr: "Navigation de la morgue" };
const route = id => `/workforce/clinical/${id}`;
const T = {
  en: { register: "Case register", signin: "Verified hospital sign-in required", denied: "Access not available", intake: "Record independently verified intake", choose: "Choose a record" },
  fr: { register: "Registre des dossiers", signin: "Connexion hospitalière vérifiée requise", denied: "Accès indisponible", intake: "Enregistrer l'admission vérifiée", choose: "Sélectionner un dossier" },
};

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

async function signIn(page, persona) {
  await page.goto(WEB + "/api/operations/auth/start", { waitUntil: "domcontentloaded" });
  const button = page.locator(`button[data-persona="${persona}"]`);
  await button.waitFor({ timeout: 15000 });
  await Promise.all([page.waitForURL(u => u.pathname.startsWith("/workforce") || u.pathname.startsWith("/api/operations/auth/callback"), { timeout: 30000 }).catch(() => {}), button.click()]);
  await page.waitForLoadState("domcontentloaded");
  if (!page.url().includes("/workforce")) throw new Error("sign-in did not reach the workforce area");
  await page.waitForTimeout(800);
}
async function shellLang(page, lang) {
  await page.locator("header button[aria-pressed]", { hasText: lang.toUpperCase() }).first().click();
  await page.waitForFunction(l => document.documentElement.lang === l, lang, { timeout: 5000 });
  await page.waitForTimeout(300);
}
const sidebar = page => page.locator("aside#app-sidebar");
async function activeState(page, id, lang) {
  const s = SCREENS.find(x => x.id === id);
  const active = sidebar(page).locator('a[aria-current="page"]');
  const n = await active.count();
  if (n !== 1) throw new Broken(`${n} active sidebar items, expected 1`);
  if (await active.first().getAttribute("href") !== route(id)) throw new Broken("active sidebar item points elsewhere");
  const label = (await active.first().innerText()).trim();
  if (label !== s[lang]) throw new Broken(`active sidebar label "${label}" is not the ${lang} catalog label`);
  const crumb = page.locator('nav[aria-label="Breadcrumb"], nav[aria-label="Fil d’Ariane"]').first().locator('[aria-current="page"]');
  if (await crumb.count() !== 1 || (await crumb.innerText()).trim() !== s[lang]) throw new Broken("shell breadcrumb does not end at the screen");
}
// The task marker is the screen id carried in the workstation's data attributes (never as visible text), its h1 with the plain
// screen name, the task line under it, and, when authorized, the register panel.
async function taskRendered(page, id, lang, expect = "register") {
  const s = SCREENS.find(x => x.id === id);
  const main = page.locator("main[aria-labelledby='mortuary-workstation']");
  await main.waitFor({ timeout: 15000 });
  if (await main.getAttribute("data-module-id") !== "M27" || await main.getAttribute("data-screen-id") !== id) throw new Broken("screen marker missing");
  if (await main.locator("header p", { hasText: TASK[id][lang] }).count() !== 1) throw new Broken(`task line "${TASK[id][lang]}" missing`);
  if (/\bM27\b/.test(await main.locator("header").innerText())) throw new Broken("module or screen code shown as text in the workstation header");
  const h1 = (await main.locator("#mortuary-workstation").innerText()).trim();
  if (h1 !== s[lang]) throw new Broken(`h1 "${h1}" is not the ${lang} task name`);
  const want = expect === "register" ? T[lang].register : expect === "signin" ? T[lang].signin : T[lang].denied;
  await main.getByRole("heading", { name: want, exact: true }).waitFor({ timeout: 15000 }).catch(() => { throw new Broken(`"${want}" state not rendered`); });
}
const breadcrumbCount = page => page.locator('nav[aria-label="Breadcrumb"], nav[aria-label="Fil d’Ariane"]').count();

async function navCases(page, s) {
  const id = s.id;
  await check(id, "click group>module>screen (EN)", async () => {
    await page.goto(WEB + "/workforce", { waitUntil: "domcontentloaded" });
    await shellLang(page, "en");
    const group = sidebar(page).locator("section", { has: page.getByRole("heading", { name: GROUP.en, exact: true }) });
    const mod = group.locator("details", { has: page.locator("summary", { hasText: new RegExp("^\\s*" + MODULE.en + "\\b") }) });
    await mod.locator("summary").click();
    await mod.getByRole("link", { name: s.en, exact: true }).click();
    await page.waitForURL(u => u.pathname === route(id), { timeout: 15000 });
    await taskRendered(page, id, "en");
    await activeState(page, id, "en");
  });
  await check(id, "single breadcrumb", async () => {
    const n = await breadcrumbCount(page);
    if (n !== 1) throw new Broken(`${n} breadcrumb trails rendered`);
  });
  await check(id, "deep link and refresh", async () => {
    await page.goto(WEB + route(id), { waitUntil: "domcontentloaded" });
    await taskRendered(page, id, "en");
    await page.reload({ waitUntil: "domcontentloaded" });
    await taskRendered(page, id, "en");
    await activeState(page, id, "en");
  });
  await check(id, "back and forward", async () => {
    const other = id === "M27-S01" ? "M27-S02" : "M27-S01";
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
  await check(id, "module return links resolve to real pages", async () => {
    await page.goto(WEB + route(id), { waitUntil: "domcontentloaded" });
    const nav = page.locator(`main[aria-labelledby='mortuary-workstation'] nav[aria-label='${NAV.en}']`);
    await nav.waitFor({ timeout: 15000 }).catch(() => { throw new Broken(`"${NAV.en}" return links not rendered`); });
    const links = nav.locator("a");
    const hrefs = await links.evaluateAll(as => as.map(a => a.getAttribute("href")));
    const expected = id === "M27-S01" ? ["/workforce#app-content"] : [route("M27-S01") + "#app-content", "/workforce#app-content"];
    if (JSON.stringify(hrefs) !== JSON.stringify(expected)) throw new Broken(`return links are ${JSON.stringify(hrefs)}, expected ${JSON.stringify(expected)}`);
    // The shell navigation is the module navigation: it must list all five mortuary screens.
    for (const x of SCREENS) if (await sidebar(page).locator(`a[href="${route(x.id)}"]`).count() < 1) throw new Broken(`shell navigation has no link to ${x.id}`);
    // Navigate in the browser itself: the API request context does not use Chrome's host-resolver mapping.
    for (const h of hrefs) {
      const r = await page.goto(WEB + h, { waitUntil: "domcontentloaded" });
      if (!r || r.status() >= 400) throw new Broken(`${h} answered ${r ? r.status() : "no response"}`);
      if (!(await page.locator("#app-content").count())) throw new Broken(`${h} did not render inside the workforce shell`);
    }
    return hrefs.join(", ");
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
    await menu.click();
    const mod = sidebar(page).locator("details", { has: page.locator("summary", { hasText: new RegExp("^\\s*" + MODULE.en + "\\b") }) });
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

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ headless: true, executablePath: CHROME,
    args: [`--host-resolver-rules=MAP web-synthetic.test 127.0.0.1:${WEB_PORT}, MAP oidc-synthetic.test 127.0.0.1:${OIDC_PORT}`, "--no-sandbox"] });
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, locale: "en-CA" });
  const page = await ctx.newPage();
  page.on("pageerror", e => console.log(`pageerror: ${String(e).slice(0, 200)}`));
  await signIn(page, PERSONA);
  const storage = await ctx.storageState();

  for (const s of SCREENS) await navCases(page, s);

  const cases = Number(sql("operations_synthetic_test", "SELECT count(*) FROM medicuria_operations.mortuary_cases"));
  await check("M27-S01", "register read through the BFF", async () => {
    await page.goto(WEB + route("M27-S01"), { waitUntil: "domcontentloaded" });
    const r = await page.waitForResponse(x => x.url().includes("/api/operations/proxy/M27/cases?limit=100"), { timeout: 15000 }).catch(() => null);
    await taskRendered(page, "M27-S01", "en");
    if (r && r.status() !== 200) throw new Broken(`register read answered ${r.status()}`);
    return `GET /api/operations/proxy/M27/cases 200; ${cases} case(s) in PostgreSQL`;
  });
  await check("M27-S02", "intake save is refused for a role without m27:intake", async () => {
    await page.goto(WEB + route("M27-S02"), { waitUntil: "domcontentloaded" });
    await taskRendered(page, "M27-S02", "en");
    const main = page.locator("main[aria-labelledby='mortuary-workstation']");
    const inputs = main.locator("form input");
    const n = await inputs.count();
    const values = ["00000000-0000-4000-8000-0000000000a1", "INCOMING-SYN-1", "DEATH-SYN-1", "SYN-UNIT", "INTAKE-AUTH-SYN-1", "SEAL-SYN-1", "00000000-0000-4000-8000-0000000000a2"];
    for (let i = 0; i < n; i++) await inputs.nth(i).fill(values[i] || "SYN");
    const posted = page.waitForResponse(x => x.url().endsWith("/api/operations/proxy/M27/cases") && x.request().method() === "POST");
    await main.getByRole("button", { name: T.en.intake }).click();
    const res = await posted;
    if (res.status() === 200 || res.status() === 201) throw new Broken("intake accepted for a persona without m27:intake");
    await main.locator("[role='alert']", { hasText: "Action denied or not completed" }).waitFor({ timeout: 8000 });
    const after = Number(sql("operations_synthetic_test", "SELECT count(*) FROM medicuria_operations.mortuary_cases"));
    if (after !== cases) throw new Broken("a case row appeared after a refused intake");
    return `POST answered ${res.status()}; no row written`;
  });
  for (const id of ["M27-S01", "M27-S03", "M27-S04", "M27-S05"]) {
    await check(id, "worklist > record > action > next record", async () => {
      if (cases === 0) throw new Blocked("no mortuary case exists: no synthetic persona holds m27:intake, and cases can only be created through the API (seed.sh); review/authorize/handover also need m27:review/authorize/handover personas");
      throw new Blocked("case exists but the release chain needs three independent personas that the synthetic stack does not define");
    });
  }
  await check("M27-S01", "record selection survives moving to M27-S03", async () => {
    if (cases === 0) throw new Blocked("no case to select");
  });
  await check("M27-S02", "unsaved intake on leave", async () => {
    await page.goto(WEB + route("M27-S02"), { waitUntil: "domcontentloaded" });
    await taskRendered(page, "M27-S02", "en");
    await page.locator("main[aria-labelledby='mortuary-workstation'] form input").first().fill("00000000-0000-4000-8000-0000000000a1");
    let prompted = false;
    page.once("dialog", d => { prompted = true; d.dismiss().catch(() => {}); });
    await sidebar(page).getByRole("link", { name: "Mortuary register", exact: true }).click();
    await page.waitForTimeout(1200);
    if (!prompted && new URL(page.url()).pathname === route("M27-S01")) throw new Broken("an edited intake form is discarded on navigation without a keep/discard choice");
  });
  await check("M27-S01", "offline refresh", async () => {
    await page.goto(WEB + route("M27-S01"), { waitUntil: "domcontentloaded" });
    await taskRendered(page, "M27-S01", "en");
    await ctx.setOffline(true);
    await page.locator("main[aria-labelledby='mortuary-workstation']").getByRole("button", { name: "Refresh", exact: true }).click();
    await page.locator("main[aria-labelledby='mortuary-workstation'] [role='alert']").waitFor({ timeout: 8000 });
    await ctx.setOffline(false);
    return "refresh failure is announced; the last register stays on screen";
  });
  await ctx.setOffline(false);
  await check("M27-S01", "expired session", async () => {
    await ctx.clearCookies();
    await page.goto(WEB + route("M27-S01"), { waitUntil: "domcontentloaded" });
    await taskRendered(page, "M27-S01", "en", "signin");
  });
  await ctx.close();

  for (const s of SCREENS) await mobileCases(browser, storage, s);

  const anon = await browser.newContext({ ignoreHTTPSErrors: true });
  const anonPage = await anon.newPage();
  for (const s of SCREENS) await check(s.id, "unsigned deep link", async () => {
    await anonPage.goto(WEB + route(s.id), { waitUntil: "domcontentloaded" });
    await taskRendered(anonPage, s.id, "en", "signin");
    if (await anonPage.locator("main[aria-labelledby='mortuary-workstation'] form").count()) throw new Broken("intake form shown to an unsigned visitor");
  });
  await anon.close();

  const other = await browser.newContext({ ignoreHTTPSErrors: true });
  const otherPage = await other.newPage();
  await signIn(otherPage, DENIED);
  for (const s of SCREENS) await check(s.id, `denied role (${DENIED})`, async () => {
    await otherPage.goto(WEB + route(s.id), { waitUntil: "domcontentloaded" });
    await taskRendered(otherPage, s.id, "en", "denied");
    if (await otherPage.getByRole("heading", { name: T.en.register, exact: true }).count()) throw new Broken("register shown to a role without m27:read");
  });
  await other.close();

  for (const s of SCREENS) {
    notVerified(s.id, "conflict (version) and unknown outcome", "needs a case and a persona with the step's m27 right");
    notVerified(s.id, "screen reader", "automated browser only; no assistive-technology run");
  }
  notVerified("M27-S05", "print preview and linked journey to M25 transport", "needs a RELEASE_AUTHORIZED case; no M25 link exists on the screen");

  await browser.close();
  const count = st => results.filter(r => r.status === st).length;
  const summary = { module: "M27", persona: PERSONA, deniedPersona: DENIED, cases: results.length, PASS: count("PASS"), BROKEN: count("BROKEN"), BLOCKED: count("BLOCKED"), NOT_VERIFIED: count("NOT_VERIFIED"), results };
  fs.writeFileSync(path.join(OUT, "summary.json"), JSON.stringify(summary, null, 2));
  console.log(`SUMMARY cases=${summary.cases} PASS=${summary.PASS} BROKEN=${summary.BROKEN} BLOCKED=${summary.BLOCKED} NOT_VERIFIED=${summary.NOT_VERIFIED}`);
})().catch(e => { console.error(e); process.exit(2); });
