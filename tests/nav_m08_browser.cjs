#!/usr/bin/env node
// M08 medication prescribing - NAVIGATION browser evidence (worker w5). SYNTHETIC DATA ONLY; M08 stays behind the Issue #71 gate.
// The synthetic stack does not set MEDICURIA_M08_ENABLED or an authorization reference, so every M08 BFF call must refuse with
// module_not_authorized. This lane proves navigation around that honest refusal: shell click-through, deep link, refresh, Back/Forward,
// single active item and breadcrumb, one-use order hand-off (no identifier in the URL), legacy query scrub, unsaved-change guard,
// expired session, offline, EN/FR and a 375px viewport. Order create/authorize/readback cannot run while gated and is reported BLOCKED.
// No acceptance, clinical or security claim is made. Usage: node tests/nav_m08_browser.cjs [--lang en|fr|both]
const path = require("node:path");
const fs = require("node:fs");
const crypto = require("node:crypto");
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");

const WEB_PORT = process.env.MEDICURIA_SYNTHETIC_WEB_PORT || "13443";
const OIDC_PORT = process.env.MEDICURIA_SYNTHETIC_OIDC_PORT || "13444";
const WEB = `https://web-synthetic.test:${WEB_PORT}`;
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const OUT = process.env.E2E_OUT || path.join(process.cwd(), "nav-m08-results");
const arg = (n, d) => { const i = process.argv.indexOf("--" + n); return i > 0 ? process.argv[i + 1] : d; };
const LANGS = arg("lang", "both") === "both" ? ["en", "fr"] : [arg("lang", "en")];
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
    if (page && !page.isClosed()) await page.screenshot({ path: path.join(OUT, `${lang}-${id}.png`), fullPage: true }).catch(() => {});
  }
}
const awaitResponse = (page, match) => { const p = page.waitForResponse(match, { timeout: 20000 }); p.catch(() => {}); return p; };

async function signIn(page, persona) {
  await page.goto(WEB + "/api/operations/auth/start", { waitUntil: "domcontentloaded" });
  const button = page.locator(`button[data-persona="${persona}"]`);
  await button.waitFor({ timeout: 10000 });
  await Promise.all([page.waitForURL(u => u.pathname.startsWith("/workforce") || u.pathname.startsWith("/api/operations/auth/callback"), { timeout: 30000 }).catch(() => {}), button.click()]);
  await page.waitForLoadState("domcontentloaded");
  if (!page.url().includes("/workforce")) throw new Blocked("sign-in did not reach the workforce area");
}
async function shellLang(page, lang) {
  await page.locator("header").getByRole("button", { name: lang === "fr" ? /^FR,/ : /^EN,/ }).click();
  await page.waitForFunction(l => document.documentElement.lang === l, lang, { timeout: 10000 });
}
// Exactly one aria-current item in the sidebar (pointing at the screen), a breadcrumb ending with the catalog label, the rendered task marker,
// the in-page task list marking the same task, and no identifier in the URL.
async function assertActive(page, screen, lang) {
  const s = M08.screens.find(x => x.id === screen);
  await page.waitForFunction(r => location.pathname === r, s.route, { timeout: 15000 });
  const active = await page.locator('#app-sidebar a[aria-current="page"]').evaluateAll(as => as.map(a => a.getAttribute("href")));
  if (active.length !== 1 || active[0] !== s.route) throw new Error(`active sidebar items ${JSON.stringify(active)} for ${screen}`);
  const outside = await page.locator('#app-content [aria-current="page"]').count();
  if (outside) throw new Error(`${outside} extra aria-current item(s) inside the screen`);
  const crumb = (await page.locator('nav ol li [aria-current="page"]').allTextContents()).map(x => x.trim());
  if (crumb.length !== 1 || crumb[0] !== s[lang]) throw new Error(`breadcrumb ${JSON.stringify(crumb)} expected ${s[lang]}`);
  await page.getByText(`M08 · ${screen}`).first().waitFor({ timeout: 15000 });
  await page.locator(`[data-m08-current="${screen}"]`).waitFor({ timeout: 10000 });
  if (UUID.test(page.url()) || new URL(page.url()).search) throw new Error("identifier or query in URL");
}
async function openSidebarModule(page) {
  if ((page.viewportSize()?.width || 1280) < 768) {
    const menu = page.locator('button[aria-controls="app-sidebar"]');
    if ((await menu.getAttribute("aria-expanded")) !== "true") await menu.click();
  }
  const lang = await page.evaluate(() => document.documentElement.lang === "fr" ? "fr" : "en");
  const details = page.locator("#app-sidebar details").filter({ has: page.locator("summary span", { hasText: M08[lang] }) }).first();
  if (!(await details.evaluate(d => d.open))) await details.locator("summary").click();
  return details;
}
// The gate must refuse, and the screen must say so without showing any order row.
async function assertGated(page, why) {
  await page.locator('[role="alert"] [data-refusal], [role="alert"]').first().waitFor({ timeout: 15000 });
  if (await page.locator("#app-content table tbody tr").count()) throw new Error(`order rows shown while ${why}`);
}

async function clickThrough(page, lang) {
  await page.goto(WEB + "/workforce", { waitUntil: "domcontentloaded" });
  await shellLang(page, lang);
  if (!(await page.locator("#app-sidebar h2", { hasText: group[lang] }).count())) throw new Error(`group heading ${group[lang]} not in sidebar`);
  for (const s of M08.screens) {
    const details = await openSidebarModule(page);
    await details.getByRole("link", { name: s[lang], exact: true }).click();
    await assertActive(page, s.id, lang);
  }
  // In-page task list: same route contract, same single active item.
  await page.locator("#app-content nav[aria-label=M08]").getByRole("link").first().click();
  await assertActive(page, M08.screens[0].id, lang);
  return "7/7 screens reached by sidebar click, plus in-page task list; one active item and breadcrumb each";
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
  const details = await openSidebarModule(page);
  await details.getByRole("link", { name: M08.screens[4][lang], exact: true }).click();
  await assertActive(page, "M08-S05", lang);
  await page.goBack(); await assertActive(page, "M08-S01", lang);
  await page.goForward(); await assertActive(page, "M08-S05", lang);
  return "deep link + refresh on 7/7; Back/Forward S01<->S05";
}
async function gate(page, lang) {
  const list = awaitResponse(page, r => new URL(r.url()).pathname === "/api/medication/proxy/worklist");
  await page.goto(WEB + "/workforce/clinical/M08-S01", { waitUntil: "domcontentloaded" });
  await shellLang(page, lang);
  const r = await list;
  let code = ""; try { code = (await r.json()).code; } catch {}
  if (r.status() !== 503 || code !== "module_not_authorized") throw new Error(`worklist answered ${r.status()} ${code}; the synthetic stack must keep M08 gated`);
  await assertGated(page, "gated");
  if (!(await page.locator('[data-refusal="off"]').count())) throw new Error("refusal is not the switched-off state");
  return "worklist 503 module_not_authorized; switched-off refusal shown, no rows";
}
// One-use order hand-off: a synthetic random order UUID arrives on M08-S05 through sessionStorage, the screen asks the BFF (which refuses), and the URL never holds it.
async function handOff(page, lang) {
  const order = crypto.randomUUID();
  await page.goto(WEB + "/workforce/clinical/M08-S01", { waitUntil: "domcontentloaded" });
  await page.evaluate(o => sessionStorage.setItem("medicuria.m08.taskContext", JSON.stringify({ order: o, at: Date.now() })), order);
  const detail = awaitResponse(page, r => new URL(r.url()).pathname === `/api/medication/proxy/detail/${order}`);
  const details = await openSidebarModule(page);
  await details.getByRole("link", { name: M08.screens[4][lang], exact: true }).click();
  await assertActive(page, "M08-S05", lang);
  const r = await detail;
  if (r.status() !== 503) throw new Error(`order detail answered ${r.status()} while gated`);
  if ((await page.locator("#md-order").inputValue()) !== order) throw new Error("order not carried to S05");
  if (await page.evaluate(() => sessionStorage.getItem("medicuria.m08.taskContext"))) throw new Error("hand-off not consumed");
  await assertGated(page, "gated");
  // Legacy links with ?order= are honoured once and scrubbed from the address bar.
  const legacy = crypto.randomUUID();
  await page.goto(WEB + `/workforce/clinical/M08-S06?order=${legacy}`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => !location.search, null, { timeout: 10000 });
  if ((await page.locator("#md-order").inputValue()) !== legacy) throw new Error("legacy order link not honoured");
  await assertActive(page, "M08-S06", lang);
  await page.reload({ waitUntil: "domcontentloaded" });
  if ((await page.locator("#md-order").inputValue()) !== "") throw new Error("identifier survived a refresh");
  return "S01 -> S05 with opaque order (BFF re-checked: 503), consumed once; legacy ?order= scrubbed and not restored on refresh";
}
async function dirtyGuard(page, lang) {
  await page.goto(WEB + "/workforce/clinical/M08-S03", { waitUntil: "domcontentloaded" });
  await shellLang(page, lang);
  await page.locator("#e-i").fill("SYNTHETIC-NAV indication text");
  let prompted = false;
  page.once("dialog", d => { prompted = true; d.dismiss(); });
  await page.locator("#app-content nav[aria-label=M08]").getByRole("link").first().click();
  await page.waitForTimeout(500);
  if (!prompted || !page.url().endsWith("/M08-S03")) throw new Error("unsaved-change guard did not hold the editor");
  if ((await page.locator("#e-i").inputValue()) === "") throw new Error("input lost");
  page.once("dialog", d => d.accept());
  await page.locator("#app-content nav[aria-label=M08]").getByRole("link").first().click();
  await assertActive(page, "M08-S01", lang);
  return "S03 dirty: leave dismissed keeps input; accepted leave reaches S01";
}
async function refusals(browser, lang) {
  const out = [];
  const c = await browser.newContext({ ignoreHTTPSErrors: true }); const p = await c.newPage();
  try {
    await signIn(p, "prescriber");
    await p.context().clearCookies();
    const r1 = awaitResponse(p, r => new URL(r.url()).pathname === "/api/medication/proxy/worklist");
    await p.goto(WEB + "/workforce/clinical/M08-S01", { waitUntil: "domcontentloaded" });
    const s1 = await r1;
    if (s1.status() < 400) throw new Error(`worklist answered ${s1.status()} without a session`);
    await assertGated(p, "signed out");
    out.push(`expired=${s1.status()}`);
    await signIn(p, "prescriber");
    await p.goto(WEB + "/workforce/clinical/M08-S01", { waitUntil: "domcontentloaded" });
    await p.locator('[role="alert"]').first().waitFor({ timeout: 15000 });
    await c.setOffline(true);
    await p.locator("#app-content section").getByRole("button").first().click();
    await p.locator('p[role="alert"]').waitFor({ timeout: 10000 });
    await c.setOffline(false);
    if (await p.locator("#app-content table tbody tr").count()) throw new Error("rows shown offline");
    out.push("offline=alert, no rows");
  } finally { await c.close(); }
  return out.join(", ");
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
    const details = await openSidebarModule(page);
    await details.getByRole("link", { name: M08.screens[3][lang], exact: true }).click();
    await assertActive(page, "M08-S04", lang);
    await page.screenshot({ path: path.join(OUT, `${lang}-mobile-M08-S04.png`), fullPage: true });
    return "375px: 7/7 screens without horizontal scroll; skip link, drawer Escape focus return, drawer click";
  } finally { await ctx.close(); }
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ headless: true, executablePath: CHROME,
    args: [`--host-resolver-rules=MAP web-synthetic.test 127.0.0.1:${WEB_PORT}, MAP oidc-synthetic.test 127.0.0.1:${OIDC_PORT}`, "--no-sandbox"] });
  for (const lang of LANGS) {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, locale: lang === "fr" ? "fr-CA" : "en-CA" });
    await ctx.tracing.start({ screenshots: true, snapshots: true });
    const page = await ctx.newPage();
    page.on("pageerror", e => console.log(`[${lang}] pageerror: ${String(e).slice(0, 200)}`));
    await step(lang, "M08-signin", page, () => signIn(page, "prescriber"));
    await step(lang, "M08-click-through", page, () => clickThrough(page, lang));
    await step(lang, "M08-deep-link-history", page, () => deepLinkHistory(page, lang));
    await step(lang, "M08-gate-refusal", page, () => gate(page, lang));
    await step(lang, "M08-order-hand-off", page, () => handOff(page, lang));
    await step(lang, "M08-unsaved-guard", page, () => dirtyGuard(page, lang));
    await step(lang, "M08-order-journey-readback", null, async () => { throw new Blocked("M08 is gated (Issue #71): the synthetic stack sets no MEDICURIA_M08_ENABLED/authorization reference, so no order can be created, authorized or read back"); });
    await step(lang, "M08-refusals", null, () => refusals(browser, lang));
    await step(lang, "M08-mobile-keyboard", null, () => mobile(browser, lang));
    await ctx.tracing.stop({ path: path.join(OUT, `${lang}-trace.zip`) }).catch(() => {});
    await ctx.close();
  }
  await browser.close();
  const count = s => results.filter(r => r.status === s).length;
  const summary = { module: "M08", head: process.env.GITHUB_SHA || null, run: process.env.GITHUB_RUN_ID || null, steps: results.length, passed: count("PASS"), failed: count("FAIL"), blocked: count("BLOCKED"), results };
  fs.writeFileSync(path.join(OUT, "summary.json"), JSON.stringify(summary, null, 2));
  console.log(`SUMMARY passed=${summary.passed}/${summary.steps} failed=${summary.failed} blocked=${summary.blocked}`);
  // BLOCKED cases are reported in summary.json and the PR; only a FAIL fails the lane.
  process.exitCode = summary.failed ? 1 : 0;
})().catch(e => { console.error(e); process.exit(2); });
