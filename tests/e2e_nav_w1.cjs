#!/usr/bin/env node
const { screenEvidenceName } = require("./helpers/screen-evidence-name.cjs");
// SYNTHETIC-DATA ONLY navigation evidence runner for navigation worker w1 (M01, then M25). Engineering evidence, no acceptance claim.
// Drives system Chrome through deploy/synthetic (compose.yaml + compose.e2e.yaml) from the app shell: group -> module -> screen, deep link,
// refresh, Back/Forward, single active menu item and breadcrumb, EN/FR, mobile layout, denial and session expiry, offline, and the linked
// journey into the next module. Every case gets exactly one status: PASS, NOT_VERIFIED, BROKEN or BLOCKED. Nothing is inferred from inventory.
// Usage: node tests/e2e_nav_w1.cjs --module M01|M25
// Env: PLAYWRIGHT_CORE_PATH, CHROME_PATH, MEDICURIA_SYNTHETIC_WEB_PORT (13443), E2E_OUT
const path = require("node:path");
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");

const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");
const WEB = `https://web-synthetic.test:${process.env.MEDICURIA_SYNTHETIC_WEB_PORT || "13443"}`;
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const arg = (name, fallback) => { const i = process.argv.indexOf("--" + name); return i > 0 ? process.argv[i + 1] : fallback; };
const MODULE = arg("module", "M01");
const OUT = path.join(process.env.E2E_OUT || path.join(process.cwd(), "e2e-nav-w1-results"), MODULE);
const COMPOSE = ["compose", "-f", "deploy/synthetic/compose.yaml", "-f", "deploy/synthetic/compose.e2e.yaml"];
const catalog = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "apps/web/lib/app-shell/catalog.json"), "utf8"));

// Per-module actors. "permitted" must hold the module's grants in the synthetic seed; "denied" must not.
const ACTORS = {
  M01: { permitted: "registrar", role: "receptionist", denied: "driver", next: { module: "M02", screen: "M02-S02", persona: "scheduler" } },
  M25: { permitted: "driver", role: "driver", denied: "registrar", next: { module: "M04", screen: "M04-S01", persona: "wardmanager" } },
};
const actor = ACTORS[MODULE];
if (!actor) { console.error("unknown module " + MODULE); process.exit(2); }
let group, mod;
for (const g of catalog.groups) for (const m of g.modules) if (m.id === MODULE) { group = g; mod = m; }
if (!mod) { console.error(MODULE + " is not in the catalog"); process.exit(2); }

function sql(db, query) {
  return execFileSync("docker", [...COMPOSE, "exec", "-T", "postgres", "sh", "-c",
    `PGPASSWORD=$(cat /run/medicuria/postgres_password) psql -U postgres -d ${db} -At -v ON_ERROR_STOP=1 -c "${query}"`], { encoding: "utf8" }).trim();
}

class Status extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const notVerified = m => new Status("NOT_VERIFIED", m), blocked = m => new Status("BLOCKED", m), broken = m => new Status("BROKEN", m);
const results = [];
function record(c) { results.push(c); console.log(`[${c.lang}/${c.viewport}] ${c.screen} ${c.case}: ${c.status}${c.detail ? " - " + c.detail : ""}`); }
async function run(meta, page, fn) {
  const c = { module: MODULE, actor: meta.persona || actor.permitted, role: actor.role, ...meta, status: "PASS", detail: "", screenshot: null, requests: [] };
  const onResp = r => { const u = new URL(r.url()); if (u.pathname.startsWith("/api/")) c.requests.push(`${r.request().method()} ${u.pathname} ${r.status()}`); };
  page?.on("response", onResp);
  try { const d = await fn(c); if (d) c.detail = d; }
  catch (e) { c.status = e instanceof Status ? e.status : "BROKEN"; c.detail = String(e.message).slice(0, 400); }
  page?.off("response", onResp);
  if (page) { try { const f = screenEvidenceName(`${meta.screen}-${meta.case}-${meta.lang}-${meta.viewport}.png`).replace(/[^\w.-]/g, "_"); await page.screenshot({ path: path.join(OUT, f), fullPage: false }); c.screenshot = f; } catch { /* page gone */ } }
  c.requests = c.requests.slice(-12);
  record(c);
}

async function signIn(page, persona) {
  await page.goto(WEB + "/api/operations/auth/start", { waitUntil: "domcontentloaded" });
  const button = page.locator(`button[data-persona="${persona}"]`);
  try { await button.waitFor({ timeout: 10000 }); } catch { throw blocked(`synthetic sign-in persona ${persona} not offered`); }
  await Promise.all([page.waitForURL(u => u.pathname.startsWith("/workforce") || u.pathname.startsWith("/portal"), { timeout: 30000 }).catch(() => {}), button.click()]);
  await page.waitForLoadState("domcontentloaded");
  if (!/\/workforce|\/portal/.test(page.url())) throw blocked("sign-in did not reach the workforce area");
}
async function setLang(page, lang) {
  const b = page.locator(`header [role="group"] button`, { hasText: new RegExp(`^${lang.toUpperCase()}$`) }).first();
  await b.waitFor({ timeout: 10000 });
  await b.click();
  await page.waitForFunction(l => document.documentElement.lang === l, lang, { timeout: 5000 });
}
const settle = page => page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});

// The rendered task: a heading in the content area, the screen ID, no placeholder/not-found text, no mojibake.
async function assertScreen(page, screen, lang) {
  const route = screen.route.split("#")[0];
  if (new URL(page.url()).pathname !== route) throw broken(`landed on ${new URL(page.url()).pathname}, expected ${route}`);
  const content = page.locator("#app-content");
  await content.locator("h1").first().waitFor({ timeout: 15000 }).catch(() => { throw broken("no task heading rendered in #app-content"); });
  const text = await content.innerText();
  if (/coming soon|placeholder|lorem ipsum|page not found|page introuvable/i.test(text)) throw broken("content area shows placeholder or not-found text");
  if (!text.includes(screen.id)) throw broken(`content area does not identify ${screen.id}`);
  const active = await page.locator('#app-sidebar a[aria-current="page"]').evaluateAll(a => a.map(x => x.getAttribute("href")));
  if (active.length !== 1 || active[0] !== route) throw broken(`sidebar active items ${JSON.stringify(active)} (expected exactly ${route})`);
  const crumbs = await page.locator('nav[aria-label] ol [aria-current="page"]').allInnerTexts();
  if (crumbs.length !== 1 || crumbs[0].trim() !== screen[lang]) throw broken(`breadcrumb active ${JSON.stringify(crumbs)} (expected "${screen[lang]}")`);
  const shellText = await page.locator("#app-sidebar, nav[aria-label] ol").allInnerTexts();
  if (/Ã|â€/.test(shellText.join(" "))) throw broken("shell labels contain mis-encoded characters (mojibake)");
  if (/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(page.url())) throw broken("identifier found in URL");
}

async function clickThrough(page, screen, lang, mobile) {
  await page.goto(WEB + "/workforce", { waitUntil: "domcontentloaded" });
  await settle(page);
  await setLang(page, lang);
  if (mobile) { const menu = page.locator("header button[aria-controls='app-sidebar']"); await menu.click(); if (await menu.getAttribute("aria-expanded") !== "true") throw broken("mobile menu did not open"); }
  const sidebar = page.locator("#app-sidebar");
  const section = sidebar.locator("section").filter({ has: page.locator("h2", { hasText: group[lang] }) });
  if (!(await section.count())) throw broken(`group "${group[lang]}" not in sidebar`);
  const details = section.locator("details").filter({ has: page.locator("summary", { hasText: mod[lang] }) }).first();
  await details.locator("summary").click();
  const link = details.locator(`a[href="${screen.route}"]`);
  await link.waitFor({ state: "visible", timeout: 5000 }).catch(() => { throw broken("screen link not visible after opening module"); });
  if ((await link.innerText()).trim() !== screen[lang]) throw broken(`menu label "${(await link.innerText()).trim()}" != catalog "${screen[lang]}"`);
  await Promise.all([page.waitForURL(u => u.pathname === screen.route.split("#")[0], { timeout: 20000 }), link.click()]);
  await settle(page);
  await assertScreen(page, screen, lang);
  if (mobile) {
    if (await page.locator("header button[aria-controls='app-sidebar']").getAttribute("aria-expanded") !== "false") throw broken("mobile menu stays open after navigation");
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (over > 1) throw broken(`horizontal page scroll of ${over}px at phone width`);
  }
}

async function keyboardFocus(page, screen, lang) {
  await page.goto(WEB + screen.route, { waitUntil: "domcontentloaded" }); await settle(page); await setLang(page, lang);
  // Fresh load with no prior click, so sequential focus starts at the top of the document.
  await page.reload({ waitUntil: "domcontentloaded" }); await settle(page);
  await page.keyboard.press("Tab");
  const skip = await page.evaluate(() => ({ href: document.activeElement?.getAttribute("href"), text: document.activeElement?.textContent }));
  if (skip.href !== "#app-content") throw broken(`first Tab stop is ${JSON.stringify(skip)}, not the skip link`);
  await page.keyboard.press("Enter");
  const id = await page.evaluate(() => document.activeElement?.id);
  if (id !== "app-content") throw broken(`skip link moved focus to "${id}"`);
  const outline = await page.evaluate(() => { const el = document.querySelector("#app-content a, #app-content button, #app-content input"); if (!el) return null; el.focus(); const s = getComputedStyle(el); return s.outlineStyle !== "none" || s.boxShadow !== "none"; });
  if (outline === false) throw broken("focused control in the screen has no visible focus indicator");
  if (outline === null) throw notVerified("no focusable control in the screen to check the focus indicator");
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const OIDC_PORT = process.env.MEDICURIA_SYNTHETIC_OIDC_PORT || "13444", WEB_PORT = process.env.MEDICURIA_SYNTHETIC_WEB_PORT || "13443";
  const browser = await chromium.launch({ headless: true, executablePath: CHROME, args: [`--host-resolver-rules=MAP web-synthetic.test 127.0.0.1:${WEB_PORT}, MAP oidc-synthetic.test 127.0.0.1:${OIDC_PORT}`, "--no-sandbox"] });
  const ctx = async (mobile) => browser.newContext({ ignoreHTTPSErrors: true, ...(mobile ? { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true } : { viewport: { width: 1366, height: 900 } }) });
  try {
    for (const [viewport, mobile] of [["desktop", false], ["mobile", true]]) {
      const c = await ctx(mobile); const page = await c.newPage();
      let signed = true;
      await run({ screen: MODULE, case: "sign-in", lang: "en", viewport, persona: actor.permitted }, page, async () => { try { await signIn(page, actor.permitted); } catch (e) { signed = false; throw e; } });
      for (const lang of ["en", "fr"]) for (const screen of mod.screens) {
        const meta = { screen: screen.id, lang, viewport, path: screen.route };
        if (!signed) { record({ module: MODULE, ...meta, case: "click-through", status: "BLOCKED", detail: "permitted sign-in failed" }); continue; }
        await run({ ...meta, case: "click-through" }, page, () => clickThrough(page, screen, lang, mobile));
        if (mobile) continue;
        await run({ ...meta, case: "deep-link-refresh" }, page, async () => {
          await page.goto(WEB + screen.route, { waitUntil: "domcontentloaded" }); await settle(page); await setLang(page, lang); await assertScreen(page, screen, lang);
          await page.reload({ waitUntil: "domcontentloaded" }); await settle(page); await assertScreen(page, screen, lang);
        });
        await run({ ...meta, case: "back-forward" }, page, async () => {
          const other = mod.screens.find(s => s.id !== screen.id);
          await page.goto(WEB + other.route, { waitUntil: "domcontentloaded" }); await settle(page);
          await page.goto(WEB + screen.route, { waitUntil: "domcontentloaded" }); await settle(page);
          await page.goBack({ waitUntil: "domcontentloaded" }); await settle(page); await assertScreen(page, other, lang);
          await page.goForward({ waitUntil: "domcontentloaded" }); await settle(page); await assertScreen(page, screen, lang);
        });
        await run({ ...meta, case: "keyboard-focus" }, page, () => keyboardFocus(page, screen, lang));
        await run({ ...meta, case: "offline" }, page, async () => {
          await page.goto(WEB + screen.route, { waitUntil: "domcontentloaded" }); await settle(page);
          await c.setOffline(true);
          try {
            const refresh = page.locator("#app-content button", { hasText: /^(Refresh|Actualiser)$/ }).first();
            if (!(await refresh.count())) throw notVerified("screen has no refresh action to exercise offline");
            await refresh.click(); await page.waitForTimeout(1500);
            if (!(await page.locator('#app-content [role="alert"]').count())) throw broken("offline read gave no alert");
          } finally { await c.setOffline(false); }
        });
      }
      if (!mobile && signed && MODULE !== "M01") record({ module: MODULE, screen: mod.screens[0].id, case: "linked-journey", lang: "en", viewport, status: "NOT_VERIFIED", detail: `no automated save-readback journey into ${actor.next.screen} yet for ${MODULE}` });
      if (!mobile && signed && MODULE === "M01") await run({ screen: "M01-S02", case: "register-readback-journey", lang: "en", viewport, path: "/workforce/patients/new-patient-registration" }, page, () => journeyM01(page));
      await c.close();
    }
    // Denial: a signed-in persona without the module's grants. Expiry: the session cookies are removed mid-session.
    for (const screen of mod.screens) {
      const c = await ctx(false); const page = await c.newPage();
      await run({ screen: screen.id, case: "denied", lang: "en", viewport: "desktop", persona: actor.denied, path: screen.route }, page, async () => {
        await signIn(page, actor.denied);
        const apis = []; page.on("response", r => { if (new URL(r.url()).pathname.startsWith("/api/")) apis.push(r.status()); });
        await page.goto(WEB + screen.route, { waitUntil: "domcontentloaded" }); await settle(page);
        if (!(await page.locator('#app-content [role="alert"]').count())) throw broken(`no refusal shown; API statuses ${JSON.stringify(apis)}`);
        if (apis.some(s => s >= 200 && s < 300) && !apis.some(s => s === 401 || s === 403)) throw notVerified(`refusal shown but BFF answered ${JSON.stringify(apis)}`);
      });
      await c.close();
      const e = await ctx(false); const p2 = await e.newPage();
      await run({ screen: screen.id, case: "session-expired", lang: "en", viewport: "desktop", path: screen.route }, p2, async () => {
        await signIn(p2, actor.permitted);
        await p2.goto(WEB + screen.route, { waitUntil: "domcontentloaded" }); await settle(p2);
        await e.clearCookies();
        await p2.reload({ waitUntil: "domcontentloaded" }); await settle(p2);
        const signin = await p2.locator('#app-content [role="alert"], a[href="/api/operations/auth/start"]').count();
        if (!signin) throw broken("expired session still shows the task with no sign-in prompt");
      });
      await e.close();
    }
  } finally { await browser.close(); }
  const counts = results.reduce((a, r) => (a[r.status] = (a[r.status] || 0) + 1, a), {});
  fs.writeFileSync(path.join(OUT, "results.json"), JSON.stringify({ module: MODULE, sha: process.env.GITHUB_SHA || null, run: process.env.GITHUB_RUN_ID ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : null, counts, results }, null, 1));
  console.log("COUNTS " + JSON.stringify(counts));
}

// M01 -> M02: register a synthetic provisional patient, read the row back, then follow into scheduling. Patient context must not travel in the URL.
async function journeyM01(page) {
  const name = `SYNTHETIC-DEMO NAV ${Date.now().toString(36)}`;
  await page.goto(WEB + "/workforce/patients/new-patient-registration", { waitUntil: "domcontentloaded" }); await settle(page); await setLang(page, "en");
  await page.locator("#rg-name").fill(name);
  await page.locator("#rg-dob").fill("1980-01-01");
  await page.locator("#rg-idCode").selectOption("NONE");
  await page.locator("#rg-cleared").check();
  const post = page.waitForResponse(r => r.url().includes("/api/registry/proxy/register") && r.request().method() === "POST");
  await page.getByRole("button", { name: "Register provisional patient" }).click();
  const resp = await post;
  if (resp.status() !== 201) throw broken(`register answered ${resp.status()}`);
  const id = (await resp.json()).patientId;
  if (sql("clinical_synthetic_test", `SELECT count(*) FROM patient_master_index WHERE patient_id='${id}'`) !== "1") throw broken("registered patient not read back from patient_master_index");
  if (page.url().includes(id)) throw broken("patient identifier placed in URL");
  await page.goto(WEB + "/workforce/patients/patient-search", { waitUntil: "domcontentloaded" }); await settle(page);
  await assertScreen(page, mod.screens[0], "en");
  const next = catalog.groups.flatMap(g => g.modules).find(m => m.id === actor.next.module).screens.find(s => s.id === actor.next.screen);
  await page.goto(WEB + next.route, { waitUntil: "domcontentloaded" }); await settle(page);
  const h = await page.locator("#app-content h1").first().innerText().catch(() => "");
  if (!h) throw broken(`next-module screen ${next.id} rendered no task`);
  throw notVerified(`registered and read back; ${next.id} renders, but registrar has no scheduling grant and the selected patient is not carried into ${next.id} (needs a shared patient-context contract)`);
}

main().catch(e => { console.error(e); process.exit(1); });
