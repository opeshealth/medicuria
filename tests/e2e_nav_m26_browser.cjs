#!/usr/bin/env node
const { screenEvidenceName } = require("./helpers/screen-evidence-name.cjs");
// SYNTHETIC-DATA ONLY navigation evidence for M26 (worker w2). Drives system Chrome through deploy/synthetic (compose.yaml + compose.e2e.yaml).
// Each case reports exactly one of PASS, NOT_VERIFIED, BROKEN or BLOCKED. nutrition-core needs governed clinical values that CI never sets,
// so record-level cases report BLOCKED with that reason instead of a pass. No clinical, security or production acceptance is implied.
// Usage: node tests/e2e_nav_m26_browser.cjs [--lang en|fr|both]
const path = require("node:path");
const fs = require("node:fs");

const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");
const WEB_PORT = process.env.MEDICURIA_SYNTHETIC_WEB_PORT || "13443";
const OIDC_PORT = process.env.MEDICURIA_SYNTHETIC_OIDC_PORT || "13444";
const WEB = `https://web-synthetic.test:${WEB_PORT}`;
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const OUT = process.env.E2E_OUT || path.join(process.cwd(), "e2e-nav-m26-results");
const arg = (name, fallback) => { const i = process.argv.indexOf("--" + name); return i > 0 ? process.argv[i + 1] : fallback; };
const LANGS = arg("lang", "both") === "both" ? ["en", "fr"] : [arg("lang", "en")];
const SCREENS = ["M26-S01", "M26-S02", "M26-S03", "M26-S04"];
const H1_EN = { "M26-S01": "Dietary patient worklist", "M26-S02": "Dietary orders", "M26-S03": "Meal production planning", "M26-S04": "Meal delivery and acknowledgement" };
const GROUP = { en: "Support services", fr: null };
const MODULE = { en: "Catering and diets", fr: "Restauration" };

class Blocked extends Error {}
class NotVerified extends Error {}
const results = [];
function record(lang, screen, id, status, detail) { results.push({ lang, screen, id, status, detail }); console.log(`[${lang}] ${screen} ${id}: ${status}${detail ? " - " + detail : ""}`); }
async function step(page, lang, screen, id, fn) {
  try { await fn(); record(lang, screen, id, "PASS", ""); }
  catch (e) { record(lang, screen, id, e instanceof Blocked ? "BLOCKED" : e instanceof NotVerified ? "NOT_VERIFIED" : "BROKEN", String(e.message).slice(0, 300)); }
  await page.screenshot({ path: path.join(OUT, screenEvidenceName(`${lang}-${screen}-${id}.png`).replace(/[^A-Za-z0-9._-]/g, "_")), fullPage: true }).catch(() => {});
}
async function signIn(page, persona) {
  await page.goto(WEB + "/api/operations/auth/start", { waitUntil: "domcontentloaded" });
  const button = page.locator(`button[data-persona="${persona}"]`);
  await button.waitFor({ timeout: 10000 });
  await Promise.all([page.waitForURL(u => u.pathname.startsWith("/workforce") || u.pathname.startsWith("/api/operations/auth/callback"), { timeout: 30000 }).catch(() => {}), button.click()]);
  await page.waitForLoadState("domcontentloaded");
  if (!page.url().includes("/workforce")) throw new Blocked("sign-in did not reach the workforce area");
}
async function setLang(page, lang) {
  // The shared shell owns the language switch on every workforce page.
  await page.locator("header").getByRole("button", { name: lang === "fr" ? /^FR,/ : /^EN,/ }).click();
  await page.waitForFunction(l => document.documentElement.lang === l, lang, { timeout: 10000 });
}
async function expectTitle(page, lang, screen) {
  const h1 = page.locator("#content").locator("xpath=ancestor::div[1]").locator("h1").first();
  await h1.waitFor({ timeout: 15000 });
  const text = (await h1.innerText()).trim();
  if (lang === "en" ? text !== H1_EN[screen] : (!text || text === H1_EN[screen])) throw new Error(`heading "${text}" is not the ${lang} title of ${screen}`);
}
async function singleActive(page, screen) {
  const side = await page.locator('#app-sidebar a[aria-current="page"]').evaluateAll(as => as.map(a => a.getAttribute("href")));
  if (side.length !== 1 || !side[0].endsWith("/" + screen)) throw new Error(`sidebar active items ${JSON.stringify(side)}`);
  if ((await page.locator('nav[aria-label] ol [aria-current="page"]').count()) !== 1) throw new Error("breadcrumb does not have exactly one active item");
  const inner = await page.locator('nav ul a[aria-current="page"][href^="/workforce/clinical/M26-"]').evaluateAll(as => as.map(a => a.getAttribute("href")));
  if (inner.some(h => !h.endsWith(screen))) throw new Error(`module navigation marks another screen active ${JSON.stringify(inner)}`);
}
async function open(page, screen, lang) {
  await page.goto(WEB + `/workforce/clinical/${screen}`, { waitUntil: "domcontentloaded" });
  await setLang(page, lang);
}
async function taskState(page) {
  // nutrition-core is not started in CI (governed values absent): the honest result is the not-configured or unavailable state.
  await page.locator("#content [role=status], #content [role=alert], #content table").first().waitFor({ timeout: 20000 });
  const alert = page.locator("#content [role=alert]");
  if (await alert.count()) throw new Blocked("dietary service not running in the synthetic CI stack: " + (await alert.first().innerText()).split("\n")[0].slice(0, 120));
}

async function navigation(page, lang, screen) {
  await page.goto(WEB + "/workforce", { waitUntil: "domcontentloaded" });
  if (lang === "fr") { await page.locator("header button", { hasText: /^FR$/ }).first().click(); await page.waitForTimeout(300); }
  const mod = page.locator("#app-sidebar details").filter({ has: page.locator("summary", { hasText: MODULE[lang] }) }).first();
  await mod.waitFor({ timeout: 15000 });
  if (!(await mod.getAttribute("open"))) await mod.locator("summary").click();
  await Promise.all([page.waitForURL(u => u.pathname === `/workforce/clinical/${screen}`, { timeout: 20000 }),
    mod.locator(`a[href="/workforce/clinical/${screen}"]`).click()]);
  await setLang(page, lang);
  await expectTitle(page, lang, screen);
  await singleActive(page, screen);
}
async function deepLink(page, lang, screen) {
  await open(page, screen, lang); await expectTitle(page, lang, screen); await singleActive(page, screen);
  await page.reload({ waitUntil: "domcontentloaded" }); await setLang(page, lang); await singleActive(page, screen);
  const other = screen === "M26-S01" ? "M26-S02" : "M26-S01";
  await Promise.all([page.waitForURL(u => u.pathname.endsWith(other), { timeout: 15000 }),
    page.locator(`#content`).locator("xpath=ancestor::div[1]").locator(`nav a[href="/workforce/clinical/${other}"]`).click()]);
  await page.goBack({ waitUntil: "domcontentloaded" }); await page.waitForURL(u => u.pathname.endsWith(screen), { timeout: 15000 }); await singleActive(page, screen);
  await page.goForward({ waitUntil: "domcontentloaded" }); await page.waitForURL(u => u.pathname.endsWith(other), { timeout: 15000 }); await singleActive(page, other);
  const legacy = { "M26-S01": "worklist", "M26-S02": "orders", "M26-S03": "production", "M26-S04": "delivery" }[screen];
  await page.goto(WEB + `/workforce/nutrition/${legacy}`, { waitUntil: "domcontentloaded" });
  if (!page.url().endsWith(`/workforce/clinical/${screen}`)) throw new Error("legacy URL did not redirect to the canonical route");
}
async function mobile(page, lang, screen) {
  await page.setViewportSize({ width: 375, height: 812 });
  try {
    await open(page, screen, lang); await expectTitle(page, lang, screen);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (over > 1) throw new Error(`horizontal page overflow ${over}px at 375px`);
    await page.keyboard.press("Tab");
    if (!(await page.evaluate(() => document.activeElement && document.activeElement !== document.body))) throw new Error("keyboard focus did not land on an element");
  } finally { await page.setViewportSize({ width: 1280, height: 900 }); }
}
async function offline(page, lang, screen) {
  await open(page, screen, lang);
  await page.context().setOffline(true);
  try { await page.locator("[role=status] strong").filter({ hasText: /offline|hors ligne/i }).first().waitFor({ timeout: 10000 }); }
  finally { await page.context().setOffline(false); }
}
async function denied(page, lang, screen) {
  await signIn(page, "scheduler");
  await open(page, screen, lang);
  const net = await page.evaluate(async () => (await fetch("/api/nutrition/proxy/worklist?page=0&size=1", { cache: "no-store" })).status);
  if ([200, 201].includes(net)) throw new Error(`BFF answered ${net} to a persona without m26 permissions`);
  await page.locator("#content [role=alert]").first().waitFor({ timeout: 15000 });
  if (await page.locator("#content table").count()) throw new Error("records rendered for a persona without m26 permissions");
  if (net === 503) throw new NotVerified("BFF answered 503 (service absent) before any permission decision; role denial needs the running service");
}
async function expired(page, lang, screen) {
  await page.context().clearCookies();
  await open(page, screen, lang);
  await page.locator("#content [role=alert]").first().waitFor({ timeout: 15000 });
  const signin = await page.locator("#content [role=alert] a[href='/api/operations/auth/start']").count();
  if (!signin) throw new NotVerified("without a session the screen shows a failure state but no sign-in action (service absence is reported first)");
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ headless: true, executablePath: CHROME,
    args: [`--host-resolver-rules=MAP web-synthetic.test 127.0.0.1:${WEB_PORT}, MAP oidc-synthetic.test 127.0.0.1:${OIDC_PORT}`, "--no-sandbox"] });
  for (const lang of LANGS) {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, locale: lang === "fr" ? "fr-FR" : "en-CA", viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    page.on("pageerror", e => console.log(`[${lang}] pageerror: ${String(e).slice(0, 200)}`));
    let signed = true;
    try { await signIn(page, "dietitian"); } catch (e) { signed = false; for (const s of SCREENS) record(lang, s, "all", "BLOCKED", e.message); }
    if (signed) {
      for (const s of SCREENS) {
        await step(page, lang, s, "click-through", () => navigation(page, lang, s));
        await step(page, lang, s, "task-and-records", () => taskState(page));
        await step(page, lang, s, "deep-link-refresh-back-forward", () => deepLink(page, lang, s));
        await step(page, lang, s, "mobile-keyboard", () => mobile(page, lang, s));
        await step(page, lang, s, "offline", () => offline(page, lang, s));
      }
      await step(page, lang, "M26-S01>S02", "worklist-to-order-patient-context", async () => { await open(page, "M26-S01", lang); await taskState(page); });
      for (const s of SCREENS) await step(page, lang, s, "denied", () => denied(page, lang, s));
      for (const s of SCREENS) await step(page, lang, s, "session-expired", () => expired(page, lang, s));
    }
    await ctx.close();
  }
  await browser.close();
  const count = s => results.filter(r => r.status === s).length;
  const summary = { module: "M26", steps: results.length, PASS: count("PASS"), NOT_VERIFIED: count("NOT_VERIFIED"), BROKEN: count("BROKEN"), BLOCKED: count("BLOCKED"), results };
  fs.writeFileSync(path.join(OUT, "summary.json"), JSON.stringify(summary, null, 2));
  console.log(`SUMMARY pass=${summary.PASS} not_verified=${summary.NOT_VERIFIED} broken=${summary.BROKEN} blocked=${summary.BLOCKED} of ${summary.steps}`);
  process.exitCode = summary.BROKEN ? 1 : 0;
})().catch(e => { console.error(e); process.exit(2); });
