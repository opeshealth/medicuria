#!/usr/bin/env node
const { screenEvidenceName } = require("./helpers/screen-evidence-name.cjs");
// Navigation and read-only browser evidence for M08. Only the synthetic stack is supported.
// The enabled synthetic profile exercises the real prescriber reads. The dark profile verifies
// the Issue #71 gate before admission. Neither profile creates or authorizes medication orders.
const path = require("node:path");
const fs = require("node:fs");
const crypto = require("node:crypto");
const { execFileSync } = require("node:child_process");
const { pathToFileURL } = require("node:url");
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");
const { revealAccount } = require("../deploy/synthetic/e2e/reveal-account.cjs");

const WEB_PORT = process.env.MEDICURIA_SYNTHETIC_WEB_PORT || "13443";
const OIDC_PORT = process.env.MEDICURIA_SYNTHETIC_OIDC_PORT || "13444";
const WEB = `https://web-synthetic.test:${WEB_PORT}`;
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const arg = (n, d) => { const i = process.argv.indexOf("--" + n); return i > 0 ? process.argv[i + 1] : d; };
const LANGS = arg("lang", "both") === "both" ? ["en", "fr"] : [arg("lang", "en")];
const profile = arg("profile", "dark");
if (!["enabled", "dark"].includes(profile)) throw new Error("expected --profile enabled or dark");
const OUT = path.join(process.env.E2E_OUT || path.join(process.cwd(), "nav-m08-results"), profile);
const catalog = JSON.parse(fs.readFileSync(path.join(__dirname, "../apps/web/lib/app-shell/catalog.json"), "utf8"));
const group = catalog.groups.find(g => g.modules.some(m => m.id === "M08"));
const M08 = group.modules.find(m => m.id === "M08");
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

class Blocked extends Error {}
const results = [];
function record(lang, id, status, detail, extra = {}) { results.push({ lang, id, status, detail, ...extra }); console.log(`[${lang}] ${id}: ${status}${detail ? " - " + detail : ""}`); }
async function step(lang, id, page, fn) {
  const network = [];
  const onResp = async r => { const u = new URL(r.url()); if (!u.pathname.startsWith("/api/")) return;
    let code = ""; if (r.status() >= 400) { try { const j = await r.json(); code = " " + String(j.code || j.error || "").slice(0, 60); } catch {} }
    network.push(`${r.request().method()} ${u.pathname.replace(new RegExp(UUID, "gi"), "{uuid}")} ${r.status()}${code}`); };
  page?.on("response", onResp);
  try { const detail = await fn(); record(lang, id, "PASS", detail || "", { network }); }
  catch (e) { record(lang, id, e instanceof Blocked ? "BLOCKED" : "FAIL", String(e.message).slice(0, 300), { network }); }
  finally {
    page?.off("response", onResp);
    if (page && !page.isClosed()) await page.screenshot({ path: path.join(OUT, screenEvidenceName(`${lang}-${id}.png`)), fullPage: true }).catch(() => {});
  }
}
const awaitResponse = (page, match) => { const p = page.waitForResponse(match, { timeout: 20000 }); p.catch(() => {}); return p; };

async function signIn(page, persona) {
  await page.goto(WEB + "/api/operations/auth/start", { waitUntil: "domcontentloaded" });
  const button = page.locator(`button[data-persona="${persona}"]`);
  await revealAccount(page, button);
  await Promise.all([page.waitForURL(u => u.pathname.startsWith("/workforce"), {timeout: 30000}), button.click()]);
  await page.waitForLoadState("domcontentloaded");
}
// The drawn shells (data-drawn-bar) keep the language in the account menu: open it, then press "EN, ..." or "FR, ...".
// Shells without a drawn bar still show the language in the header itself.
async function shellLang(page, lang) {
  const name = lang === "fr" ? /^FR,/ : /^EN,/;
  const header = page.locator("header");
  let choice = header.getByRole("button", { name }).and(page.locator(":visible")).first();
  if (!(await choice.isVisible().catch(() => false))) {
    const barLang = header.locator("details[data-bar-lang] > summary").first();
    if (await barLang.isVisible().catch(() => false)) {
      await barLang.click();
      choice = header.locator(`details[data-bar-lang] button[lang="${lang}"]`).first();
    } else {
      await header.locator("details:has([data-menu-lang]) > summary").first().click();
      choice = header.locator("[data-menu-lang]").getByRole("button", { name }).first();
    }
  }
  await choice.click();
  await page.waitForFunction(l => document.documentElement.lang === l, lang, { timeout: 10000 });
  await page.keyboard.press("Escape").catch(() => {});
}
const taskRoute = id => M08.screens.find(screen => screen.id === id).route;
function medicationNav(page, lang) {
  return page.getByRole("navigation", {name: lang === "fr" ? "Prescriptions de médicaments" : "Medication orders", exact: true});
}
function workspaceNav(page, lang) {
  return page.getByRole("navigation", {name: (lang === "fr" ? "Espaces dans " : "Workspaces in ") + group[lang], exact: true});
}
async function assertActive(page, id, lang) {
  const screen = M08.screens.find(s => s.id === id);
  await page.waitForURL(u => u.pathname === screen.route && !u.search);
  const main = page.locator('main[data-screen-id="' + id + '"]');
  await main.locator("h1").waitFor();
  const nav = medicationNav(page, lang);
  const current = nav.locator("[data-m08-current]");
  if (await current.count() !== 1 || await current.getAttribute("data-m08-current") !== id
      || await current.innerText() !== await main.locator("h1").innerText()) throw new Error("wrong current medication task " + id);
  if (await nav.getByRole("link").count() !== M08.screens.length - 1) throw new Error("missing medication task links");
  const crumb = page.locator('nav ol [aria-current="page"]');
  if (await crumb.count() !== 1 || (await crumb.innerText()).trim() !== screen[lang]) throw new Error("wrong medication breadcrumb " + id);
  const sidebarActive = page.locator('#app-sidebar a[aria-current="page"]');
  if (profile === "enabled") {
    if (await sidebarActive.count() !== 1 || await sidebarActive.getAttribute("href") !== screen.route
        || (await sidebarActive.innerText()).trim() !== group[lang]) throw new Error("wrong active work area " + id);
  } else if (await page.locator('#app-sidebar a[href*="/M08-"]').count()) throw new Error("dark medication workspace exposed in the sidebar");
  if (UUID.test(page.url())) throw new Error("identifier in URL");
}
async function clickTask(page, lang, id) {
  await medicationNav(page, lang).locator('a[href="' + taskRoute(id) + '"]').click();
  await assertActive(page, id, lang);
}
async function assertNoOrders(page) {
  if (await page.locator("main[data-screen-id] table tbody tr, main[data-screen-id] dl, [data-m08-order-link]").count()) throw new Error("protected medication records displayed");
}
async function assertOff(page) {
  await page.locator('main[data-screen-id] [role="alert"] [data-refusal="off"]').waitFor();
  await assertNoOrders(page);
}
async function clickThrough(page, lang) {
  await page.goto(WEB + "/workforce", {waitUntil: "domcontentloaded"});
  await shellLang(page, lang);
  await page.locator("#app-sidebar").getByRole("link", {name: group[lang], exact: true}).click();
  const workspaces = workspaceNav(page, lang);
  await workspaces.locator("summary").click();
  if (profile === "dark") {
    if (await workspaces.locator('a[href*="/M08-"]').count()) throw new Error("dark medication workspace offered");
    return "clinical work area opens; the disabled medication workspace is absent";
  }
  await workspaces.getByRole("link", {name: M08[lang], exact: true}).click();
  await assertActive(page, "M08-S01", lang);
  for (const s of M08.screens.slice(1)) await clickTask(page, lang, s.id);
  await clickTask(page, lang, "M08-S01");
  return "clinical work area → medication workspace → all seven tasks and back; active area, task and breadcrumb verified";
}
async function deepLinkHistory(page, lang) {
  for (const s of M08.screens) {
    await page.goto(WEB + s.route, { waitUntil: "domcontentloaded" });
    await shellLang(page, lang);
    await assertActive(page, s.id, lang);
    await page.reload({ waitUntil: "domcontentloaded" });
    await assertActive(page, s.id, lang);
  }
  await page.goto(WEB + "/workforce/clinical/M08-S01", { waitUntil: "domcontentloaded" });
  await clickTask(page, lang, "M08-S05");
  await page.goBack(); await assertActive(page, "M08-S01", lang);
  await page.goForward(); await assertActive(page, "M08-S05", lang);
  return "deep link + refresh on 7/7; Back/Forward S01<->S05";
}
async function readWorklist(page, lang) {
  for (const [id, resource] of [["M08-S01", "worklist"], ["M08-S07", "queue"]]) {
    const list = awaitResponse(page, r => new URL(r.url()).pathname === "/api/medication/proxy/" + resource);
    await page.goto(WEB + taskRoute(id), {waitUntil: "domcontentloaded"});
    await shellLang(page, lang);
    const r = await list;
    const body = await r.json();
    if (profile === "dark") {
      if (r.status() !== 503 || body.code !== "module_not_authorized") throw new Error(resource + " returned " + r.status() + " " + body.code);
      await assertOff(page);
    } else {
      if (r.status() !== 200 || !Array.isArray(body.items)) throw new Error(resource + " returned " + r.status() + " " + body.code);
      const main = page.locator('main[data-screen-id="' + id + '"]');
      await main.locator("section button:enabled").waitFor();
      if (await main.locator('[role="alert"]').count() || await main.locator("table tbody tr").count() !== body.items.length) throw new Error("worklist rendering differs from scoped read");
    }
  }
  return profile === "dark" ? "worklist and reassessment queue refused with 503 module_not_authorized and no order rows" : "scoped worklist and reassessment queue both returned 200; UI matches both reads";
}
// Exercise the receiver with a random, nonexistent order. A producing worklist order cannot be supplied without a real order.
async function handOff(page, lang) {
  const order = crypto.randomUUID();
  // Mounting any M08 task consumes a hand-off. Wait for S01's mount-triggered read
  // before preparing the synthetic receiver input, as a real worklist selection would.
  const worklist = awaitResponse(page, r => new URL(r.url()).pathname === "/api/medication/proxy/worklist");
  await page.goto(WEB + taskRoute("M08-S01"), {waitUntil: "domcontentloaded"});
  const source = await worklist;
  if (source.status() !== (profile === "dark" ? 503 : 200)) throw new Error("unexpected source worklist " + source.status());
  await page.evaluate(o => sessionStorage.setItem("medicuria.m08.taskContext", JSON.stringify({ order: o, at: Date.now() })), order);
  const detail = awaitResponse(page, r => new URL(r.url()).pathname === `/api/medication/proxy/detail/${order}`);
  await page.goto(WEB + taskRoute("M08-S05"), {waitUntil: "domcontentloaded"});
  await assertActive(page, "M08-S05", lang);
  const r = await detail;
  const code = (await r.json()).code;
  if (profile === "dark" ? r.status() !== 503 || code !== "module_not_authorized" : r.status() !== 404 || code !== "not_found") {
    throw new Error("unknown order returned " + r.status() + " " + code);
  }
  if ((await page.locator("#md-order").inputValue()) !== order) throw new Error("order not carried to S05");
  if (await page.evaluate(() => sessionStorage.getItem("medicuria.m08.taskContext"))) throw new Error("hand-off not consumed");
  if (profile === "dark") await assertOff(page);
  await assertNoOrders(page);
  // Legacy links with ?order= are honoured once and scrubbed from the address bar.
  const legacy = crypto.randomUUID();
  await page.goto(WEB + `/workforce/clinical/M08-S06?order=${legacy}`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => !location.search, null, { timeout: 10000 });
  await page.waitForFunction(expected => document.querySelector("#md-order")?.value === expected, legacy);
  await assertActive(page, "M08-S06", lang);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator('main[data-screen-id="M08-S06"] #md-order').waitFor();
  await page.locator('main[data-screen-id="M08-S06"]').getByRole("button", {name: lang === "fr" ? "Charger" : "Load", exact: true}).click();
  await page.getByRole("alert").filter({hasText: lang === "fr" ? "Introuvable" : "Not found"}).waitFor();
  if (await page.locator("#md-order").inputValue()) throw new Error("identifier survived a refresh");
  return "one-use receiver rechecked the opaque order with its BFF; legacy ?order= scrubbed and not restored on refresh";
}
// The web gate answers before the cell is called, so clinical-core's own gate is asked directly on the stack's private network.
// No credential is sent: an open gate answers 401, a closed one 503 before authentication.
function coreGate() {
  const probe = `Promise.all([["GET","worklists/orders"],["POST","orders"]].map(async([method,path])=>{
    const r=await fetch("http://clinical-core:8480/api/v1/medication/"+path,{method,...(method==="POST"?{headers:{"Content-Type":"application/json"},body:"{}"}:{})});
    return method+" "+r.status+" "+(await r.json()).code;})).then(a=>console.log(a.join(",")),e=>{console.error(e);process.exit(1)})`;
  const answer = execFileSync("docker", ["compose", "-f", "compose.yaml", "-f", "compose.e2e.yaml", "exec", "-T", "web", "node", "-e", probe],
    { cwd: path.join(__dirname, "../deploy/synthetic"), encoding: "utf8", timeout: 30000 }).trim();
  const want = profile === "dark" ? "503 module_not_authorized" : "401 authentication_required";
  if (answer !== `GET ${want},POST ${want}`) throw new Error("clinical-core medication gate answered " + answer);
  return "clinical-core read and write without a credential: " + want;
}
// Every browser-reachable medication command, sent by the signed-in prescriber, must be refused by the closed gate.
async function darkWrites(page) {
  const { VERBS } = await import(pathToFileURL(path.join(__dirname, "../apps/web/lib/medication/medication-bff.mjs")));
  const urls = Object.entries(VERBS).filter(([, v]) => v.method === "POST")
    .map(([verb, v]) => "/api/medication/proxy/" + verb + (v.subject === "none" ? "" : "/" + crypto.randomUUID()));
  if (!urls.length) throw new Error("no medication commands found");
  const replies = await page.evaluate(list => Promise.all(list.map(async url => {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    return { url, status: r.status, code: (await r.json()).code };
  })), urls);
  const open = replies.filter(r => r.status !== 503 || r.code !== "module_not_authorized");
  if (open.length) throw new Error("medication commands not refused by the gate: " + open.map(r => r.url.split("/")[4] + " " + r.status + " " + r.code).join(", "));
  return replies.length + " medication commands refused with 503 module_not_authorized";
}
async function dirtyGuard(page, lang) {
  await page.goto(WEB + "/workforce/clinical/M08-S03", { waitUntil: "domcontentloaded" });
  await shellLang(page, lang);
  await page.locator("#e-i").fill("SYNTHETIC-NAV indication text");
  let prompted = false;
  page.once("dialog", d => { prompted = true; d.dismiss(); });
  await medicationNav(page, lang).locator('a[href="' + taskRoute("M08-S01") + '"]').click();
  await page.waitForTimeout(500);
  if (!prompted || !page.url().endsWith("/M08-S03")) throw new Error("unsaved-change guard did not hold the editor");
  if ((await page.locator("#e-i").inputValue()) === "") throw new Error("input lost");
  page.once("dialog", d => d.accept());
  await medicationNav(page, lang).locator('a[href="' + taskRoute("M08-S01") + '"]').click();
  await assertActive(page, "M08-S01", lang);
  return "S03 dirty: leave dismissed keeps input; accepted leave reaches S01";
}
async function refusals(browser, lang) {
  const ctx = await browser.newContext({ignoreHTTPSErrors: true});
  const page = await ctx.newPage();
  const list = () => awaitResponse(page, r => new URL(r.url()).pathname === "/api/medication/proxy/worklist");
  try {
    // "clinician" is the doctor persona and holds medication:read (synthetic grants since 7 Dec), so its worklist read is allowed.
    // The refusal is proven with the triage nurse, whose grants hold no medication capability.
    await signIn(page, "triagenurse");
    const other = list();
    await page.goto(WEB + taskRoute("M08-S01"));
    const denied = await other;
    if (denied.status() !== 404 || (await denied.json()).code !== "not_found") throw new Error("role without medication access returned " + denied.status());
    await assertNoOrders(page);
    await signIn(page, "prescriber");
    const allowed = list();
    await page.goto(WEB + taskRoute("M08-S01"));
    if ((await allowed).status() !== 200) throw new Error("prescriber read required before testing session loss");
    await shellLang(page, lang);
    await ctx.setOffline(true);
    await page.locator('main[data-screen-id="M08-S01"] section button').click();
    await page.getByRole("alert").filter({hasText: lang === "fr" ? "Vous êtes hors ligne" : "You are offline"}).waitFor();
    await assertNoOrders(page);
    await ctx.setOffline(false);
    await ctx.clearCookies();
    const signedOut = list();
    await page.reload();
    const missing = await signedOut;
    if (missing.status() !== 401 || (await missing.json()).code !== "authentication_required") throw new Error("signed-out worklist returned " + missing.status());
    await assertNoOrders(page);
    return "wrong role 404, prescriber 200, localized offline feedback, signed-out 401; no order detail disclosed";
  } finally { await ctx.close(); }
}
async function mobile(browser, lang) {
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  try {
    await signIn(page, "prescriber");
    for (const s of M08.screens) {
      await page.goto(WEB + s.route, { waitUntil: "domcontentloaded" });
      await shellLang(page, lang);
      await assertActive(page, s.id, lang);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (over > 1) throw new Error(`${s.id} scrolls horizontally by ${over}px at 375px`);
    }
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.locator("#app-sidebar").waitFor({ state: "attached" });
    await page.keyboard.press("Tab");
    if (!(await page.evaluate(() => document.activeElement?.getAttribute("href") === "#app-content"))) throw new Error("first Tab is not the skip link");
    const menu = page.locator('button[aria-controls="app-sidebar"]');
    await menu.focus(); await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.activeElement?.closest("#app-sidebar"), null, { timeout: 5000 });
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => document.activeElement?.getAttribute("aria-controls") === "app-sidebar", null, { timeout: 5000 });
    await clickTask(page, lang, "M08-S04");
    await page.screenshot({ path: path.join(OUT, screenEvidenceName(`${lang}-mobile-M08-S04.png`)), fullPage: true });
    return "375px: 7/7 screens without horizontal scroll; skip link, drawer Escape focus return, medication task navigation";
  } finally { await ctx.close(); }
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ headless: true, executablePath: CHROME,
    args: [`--host-resolver-rules=MAP web-synthetic.test 127.0.0.1:${WEB_PORT}, MAP oidc-synthetic.test 127.0.0.1:${OIDC_PORT}`, "--no-sandbox"] });
  for (const lang of LANGS) {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, locale: lang === "fr" ? "fr-CA" : "en-CA" });
    const page = await ctx.newPage();
    page.on("pageerror", e => console.log(`[${lang}] pageerror: ${String(e).slice(0, 200)}`));
    await step(lang, "M08-signin", page, () => signIn(page, "prescriber"));
    await step(lang, "M08-click-through", page, () => clickThrough(page, lang));
    await step(lang, "M08-worklist-and-queue", page, () => readWorklist(page, lang));
    await step(lang, "M08-order-hand-off", page, () => handOff(page, lang));
    await step(lang, "M08-core-gate", null, async () => coreGate());
    if (profile === "enabled") {
      await step(lang, "M08-deep-link-history", page, () => deepLinkHistory(page, lang));
      await step(lang, "M08-unsaved-guard", page, () => dirtyGuard(page, lang));
      await step(lang, "M08-refusals", null, () => refusals(browser, lang));
      await step(lang, "M08-mobile-keyboard", null, () => mobile(browser, lang));
    } else {
      await step(lang, "M08-command-refusals", page, () => darkWrites(page));
      await step(lang, "M08-order-journey-readback", null, async () => { throw new Blocked("Issue #71 gate is closed. No order is created, authorized or read back."); });
    }
    await ctx.close();
  }
  await browser.close();
  const count = s => results.filter(r => r.status === s).length;
  const summary = { module: "M08", profile, head: process.env.GITHUB_SHA || null, run: process.env.GITHUB_RUN_ID || null, steps: results.length, passed: count("PASS"), failed: count("FAIL"), blocked: count("BLOCKED"), results };
  fs.writeFileSync(path.join(OUT, "summary.json"), JSON.stringify(summary, null, 2));
  console.log(`SUMMARY passed=${summary.passed}/${summary.steps} failed=${summary.failed} blocked=${summary.blocked}`);
  const unexpectedBlocks = results.some(r => r.status === "BLOCKED" && (profile !== "dark" || r.id !== "M08-order-journey-readback"));
  process.exitCode = summary.failed || unexpectedBlocks ? 1 : 0;
})().catch(e => { console.error(e); process.exit(2); });
