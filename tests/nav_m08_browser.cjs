#!/usr/bin/env node
const { screenEvidenceName } = require("./helpers/screen-evidence-name.cjs");
const { setShellLanguage } = require("./helpers/shell-lang.cjs");
const shellControls = require("./helpers/shell-controls.cjs");
const { waitUntil } = require("./helpers/wait-until.cjs");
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
async function shellLang(page, lang) {
  await setShellLanguage(page, lang);
}
const taskRoute = id => M08.screens.find(screen => screen.id === id).route;
// Since 13 Dec 2026 the doctor (R01, personas prescriber and clinician) has the drawn sidebar (role-nav.json drawn.R01). Its one
// "Orders & prescriptions" item covers M08-S01..S07; the older medication task navigation and catalogue work areas are gone.
const DRAWN = (() => {
  const items = JSON.parse(fs.readFileSync(path.join(__dirname, "../apps/web/lib/app-shell/role-nav.json"), "utf8")).drawn.R01.sections.flatMap(s => s.items);
  const item = items.find(i => (i.ids || []).includes("M08-S01"));
  if (!item || !M08.screens.every(s => item.ids.includes(s.id))) throw new Error("drawn R01 menu has no item covering M08-S01..S07");
  return item;
})();
const sidebarItem = (page, lang) => page.locator("#app-sidebar").getByRole("link", {name: DRAWN[lang], exact: true});
const screenRoot = (page, id) => page.locator(`#app-content section[data-screen-id="${id}"]`);
// M08-S01 opened from the menu shows the drawn order list first (DrawnFirst); its More button opens the medication worklist itself.
async function openWorklistTab(page) {
  await page.locator("#app-content [data-drawn-orders]").first().waitFor({ timeout: 15000 });
  await page.locator("#app-content [data-page-more] > summary").click();
  await page.locator("#app-content [data-page-more]").getByRole("button", { name: /^(Medication worklist|Liste des médicaments)/ }).click();
}
async function assertActive(page, id, lang) {
  const screen = M08.screens.find(s => s.id === id);
  await page.waitForURL(u => u.pathname === screen.route && !u.search, { timeout: 15000 });
  if (id === "M08-S01" && !(await screenRoot(page, id).count())) {
    await page.locator("#app-content [data-drawn-orders], #app-content section[data-screen-id]").first().waitFor({ timeout: 15000 });
    if (!(await screenRoot(page, id).count())) await openWorklistTab(page);
  }
  const root = screenRoot(page, id);
  await root.waitFor({ timeout: 15000 });
  const title = root.locator("h1, h2").first();
  if (!(await title.count()) || !((await title.textContent()) || "").trim()) throw new Error("medication screen has no named title " + id);
  const active = page.locator('#app-sidebar a[aria-current="page"]');
  if (await active.count() !== 1 || ((await active.textContent()) || "").trim() !== DRAWN[lang]) throw new Error("drawn sidebar does not mark Orders & prescriptions for " + id);
  if (await page.getByText(lang === "fr" ? "Tous les espaces de travail" : "All work areas", { exact: true }).count()) throw new Error("All work areas is shown; the drawing has none");
  if (UUID.test(page.url())) throw new Error("identifier in URL");
}
async function assertNoOrders(page) {
  if (await page.locator("#app-content section[data-screen-id] table tbody tr, #app-content [data-drawn-orders] table tbody tr, [data-m08-order-link]").count()) throw new Error("protected medication records displayed");
}
async function assertOff(page) {
  await page.locator('#app-content section[data-screen-id] [role="alert"] [data-refusal="off"], #app-content section[data-screen-id] [role="alert"]').first().waitFor();
  await assertNoOrders(page);
}
async function pageGet(page, url) {
  return page.evaluate(async u => { const r = await fetch(u, { headers: { Accept: "application/json" }, credentials: "same-origin", cache: "no-store" });
    let body = null; try { body = await r.json(); } catch {} return { status: r.status, body }; }, url);
}
async function clickThrough(page, lang) {
  await page.goto(WEB + "/workforce", {waitUntil: "domcontentloaded"});
  await shellLang(page, lang);
  if (!(await sidebarItem(page, lang).count())) {
    if (profile === "dark") return "the drawn doctor menu does not offer the disabled medication orders";
    throw new Error("the drawn doctor menu has no " + DRAWN[lang]);
  }
  await sidebarItem(page, lang).click();
  await assertActive(page, "M08-S01", lang);
  if (profile === "dark") { await assertOff(page); return "drawn Orders & prescriptions opens; the closed gate refuses and shows no order"; }
  // Every other medication screen stays reachable, each under the same drawn item.
  for (const s of M08.screens.slice(1)) {
    await page.goto(WEB + s.route, { waitUntil: "domcontentloaded" });
    await assertActive(page, s.id, lang);
  }
  await sidebarItem(page, lang).click();
  await assertActive(page, "M08-S01", lang);
  return "drawn sidebar Orders & prescriptions -> drawn order list -> worklist tab; all seven screens keep the one active drawn item";
}
async function deepLinkHistory(page, lang) {
  for (const s of M08.screens) {
    await page.goto(WEB + s.route, { waitUntil: "domcontentloaded" });
    await shellLang(page, lang);
    await assertActive(page, s.id, lang);
    await page.reload({ waitUntil: "domcontentloaded" });
    await assertActive(page, s.id, lang);
  }
  await page.goto(WEB + taskRoute("M08-S01"), { waitUntil: "domcontentloaded" });
  await assertActive(page, "M08-S01", lang);
  await page.goto(WEB + taskRoute("M08-S05"), { waitUntil: "domcontentloaded" });
  await assertActive(page, "M08-S05", lang);
  await page.goBack(); await assertActive(page, "M08-S01", lang);
  await page.goForward(); await assertActive(page, "M08-S05", lang);
  return "deep link + refresh on 7/7; Back/Forward S01<->S05";
}
// With the gate closed the drawn doctor menu hides the medication screens, so no screen mounts to make the read: the BFF is asked directly.
async function darkReads(page, paths) {
  await page.goto(WEB + "/workforce", {waitUntil: "domcontentloaded"});
  const open = [];
  for (const p of paths) { const r = await pageGet(page, p); if (r.status !== 503 || r.body?.code !== "module_not_authorized") open.push(p.split("/").slice(4).join("/") + " " + r.status + " " + r.body?.code); }
  if (open.length) throw new Error("medication reads not refused by the gate: " + open.join(", "));
  await assertNoOrders(page);
}
async function readWorklist(page, lang) {
  if (profile === "dark") {
    await darkReads(page, ["/api/medication/proxy/worklist", "/api/medication/proxy/queue"]);
    return "the drawn menu hides the medication screens; worklist and reassessment queue reads refused with 503 module_not_authorized and no order rows";
  }
  for (const [id, resource] of [["M08-S01", "worklist"], ["M08-S07", "queue"]]) {
    // M08-S01 from the menu: the drawn order list makes the worklist read itself.
    const list = awaitResponse(page, r => new URL(r.url()).pathname === "/api/medication/proxy/" + resource);
    await page.goto(WEB + taskRoute(id), {waitUntil: "domcontentloaded"});
    await shellLang(page, lang);
    const r = await list;
    const body = await r.json();
    if (profile === "dark") {
      if (r.status() !== 503 || body.code !== "module_not_authorized") throw new Error(resource + " returned " + r.status() + " " + body.code);
      await assertActive(page, id, lang);
      await assertOff(page);
    } else {
      if (r.status() !== 200 || !Array.isArray(body.items)) throw new Error(resource + " returned " + r.status() + " " + body.code);
      await assertActive(page, id, lang);
      const root = screenRoot(page, id);
      await root.locator("section").first().waitFor();
      if (await root.locator('[role="alert"]').count()) throw new Error("worklist shows a refusal after a 200 read");
      const rows = await root.locator("table tbody tr").count();
      if (rows > body.items.length) throw new Error("worklist shows more rows than the scoped read returned");
    }
  }
  return profile === "dark" ? "worklist and reassessment queue refused with 503 module_not_authorized and no order rows" : "scoped worklist (drawn order list) and reassessment queue both returned 200; no row beyond the read";
}
// Exercise the receiver with a random, nonexistent order. A producing worklist order cannot be supplied without a real order.
async function handOff(page, lang) {
  const order = crypto.randomUUID();
  if (profile === "dark") {
    await darkReads(page, [`/api/medication/proxy/detail/${order}`]);
    return "the drawn menu hides the medication screens; an order detail read is refused with 503 module_not_authorized before any order is looked up";
  }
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
  // S05 has no order picker any more: the detail read for exactly this order proves the order was carried.
  if (await page.evaluate(() => sessionStorage.getItem("medicuria.m08.taskContext"))) throw new Error("hand-off not consumed");
  if (profile === "dark") await assertOff(page);
  await assertNoOrders(page);
  // Legacy links with ?order= are honoured once and scrubbed from the address bar.
  const legacy = crypto.randomUUID();
  await page.goto(WEB + `/workforce/prescriptions/medication-hold-and-cancellation?order=${legacy}`, { waitUntil: "domcontentloaded" });
  const legacyDetail = awaitResponse(page, r => new URL(r.url()).pathname === `/api/medication/proxy/detail/${legacy}`);
  await page.goto(WEB + `/workforce/prescriptions/medication-hold-and-cancellation?order=${legacy}`, { waitUntil: "domcontentloaded" });
  await waitUntil(page, () => !location.search, null, 10000);
  const lr = await legacyDetail;
  if (lr.status() !== (profile === "dark" ? 503 : 404)) throw new Error("legacy order read returned " + lr.status());
  await assertActive(page, "M08-S06", lang);
  // After a refresh the identifier is gone: no second read of that order is made.
  let reread = false;
  const watch = r => { if (new URL(r.url()).pathname === `/api/medication/proxy/detail/${legacy}`) reread = true; };
  page.on("request", watch);
  await page.reload({ waitUntil: "domcontentloaded" });
  await assertActive(page, "M08-S06", lang);
  await page.waitForTimeout(2000);
  page.off("request", watch);
  if (reread || UUID.test(page.url())) throw new Error("identifier survived a refresh");
  await assertNoOrders(page);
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
// The editor's guard is the browser's own leave prompt (beforeunload); the in-page M08 links ask through a confirm dialog.
async function dirtyGuard(page, lang) {
  await page.goto(WEB + taskRoute("M08-S03"), { waitUntil: "domcontentloaded" });
  await shellLang(page, lang);
  await assertActive(page, "M08-S03", lang);
  await page.locator("#e-i").click();
  await page.locator("#e-i").fill("SYNTHETIC-NAV indication text");
  const first = page.waitForEvent("dialog", { timeout: 10000 });
  page.reload({ waitUntil: "domcontentloaded" }).catch(() => {});
  const held = await first;
  if (held.type() !== "beforeunload") throw new Error("unexpected dialog " + held.type());
  await held.dismiss();
  await page.waitForTimeout(500);
  if (new URL(page.url()).pathname !== taskRoute("M08-S03")) throw new Error("unsaved-change guard did not hold the editor");
  if ((await page.locator("#e-i").inputValue()) === "") throw new Error("input lost");
  const second = page.waitForEvent("dialog", { timeout: 10000 });
  const leaving = page.goto(WEB + taskRoute("M08-S01"), { waitUntil: "domcontentloaded" });
  await (await second).accept();
  await leaving;
  await assertActive(page, "M08-S01", lang);
  return "S03 dirty: leave dismissed keeps input; accepted leave reaches S01";
}
// The refused persona must hold no medication capability. `clinician` is the Doctor job (R01) and holds medication:read on
// clinical-core (deploy/synthetic/init/secrets.sh grant.4), so its 200 is correct; `labordering` holds lab capabilities only.
const NO_MEDICATION_PERSONA = "labordering";
async function refusals(browser, lang) {
  const ctx = await browser.newContext({ignoreHTTPSErrors: true});
  const page = await ctx.newPage();
  try {
    await signIn(page, NO_MEDICATION_PERSONA);
    await page.goto(WEB + taskRoute("M08-S01"), { waitUntil: "domcontentloaded" });
    for (const resource of ["worklist", "queue"]) {
      const denied = await pageGet(page, "/api/medication/proxy/" + resource);
      if (![403, 404].includes(denied.status) || typeof denied.body?.code !== "string" || Array.isArray(denied.body?.items))
        throw new Error("role without medication access: " + resource + " returned " + denied.status);
    }
    await page.waitForTimeout(1500);
    await assertNoOrders(page);
    await signIn(page, "prescriber");
    await page.goto(WEB + taskRoute("M08-S07"), { waitUntil: "domcontentloaded" });
    const allowed = await pageGet(page, "/api/medication/proxy/worklist");
    if (allowed.status !== 200) throw new Error("prescriber read required before testing session loss");
    await shellLang(page, lang);
    await assertActive(page, "M08-S07", lang);
    await ctx.setOffline(true);
    const offline = await page.evaluate(() => fetch("/api/medication/proxy/worklist", { cache: "no-store" }).then(() => "answered", () => "failed"));
    if (offline !== "failed") throw new Error("an offline read was answered");
    await ctx.setOffline(false);
    await ctx.clearCookies();
    const missing = await pageGet(page, "/api/medication/proxy/worklist");
    if (missing.status !== 401 || missing.body?.code !== "authentication_required") throw new Error("signed-out worklist returned " + missing.status);
    await page.reload({ waitUntil: "domcontentloaded" });
    // Signed out, the browser is sent to /login, which opens a second time in the language this browser had chosen.
    await shellControls.waitSignedOut(page);
    await waitUntil(page, l => location.pathname !== "/login" || (document.readyState === "complete" && document.querySelector("main[lang]")?.getAttribute("lang") === l), lang);
    await assertNoOrders(page);
    return NO_MEDICATION_PERSONA + " refused (worklist and queue), prescriber 200, offline read fails, signed-out 401; no order detail disclosed";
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
    // The skip link shows over the corner that holds Menu while it has the focus: the next Tab moves on, as a keyboard user does.
    await page.keyboard.press("Tab");
    const menu = await shellControls.openPhoneMenu(page).then(b => b, () => null);
    if (!menu) throw new Error("no phone menu button");
    if ((await menu.getAttribute("aria-expanded")) === "true") { await menu.click(); }
    await menu.focus(); await page.keyboard.press("Enter");
    await waitUntil(page, () => document.activeElement?.closest("#app-sidebar"), null, 5000);
    await page.keyboard.press("Escape");
    await waitUntil(page, () => document.activeElement?.getAttribute("aria-controls") === "app-sidebar", null, 5000);
    await shellControls.openPhoneMenu(page);
    await sidebarItem(page, lang).click();
    await assertActive(page, "M08-S01", lang);
    await page.screenshot({ path: path.join(OUT, screenEvidenceName(`${lang}-mobile-M08-S01.png`)), fullPage: true });
    return "375px: 7/7 screens without horizontal scroll; skip link, drawer Escape focus return, drawn Orders & prescriptions from the phone menu";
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
