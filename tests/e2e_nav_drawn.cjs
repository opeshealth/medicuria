// SYNTHETIC-DATA ONLY navigation runner for the drawn pharmacist (R11) and laboratory (R15) pages (owner, 13 Dec 2026: a total swap).
// Drives system Chrome through deploy/synthetic (compose.yaml + compose.e2e.yaml). Each case reports exactly one of PASS, NOT_VERIFIED,
// BROKEN or BLOCKED. A case that could not run is never a PASS. No clinical, security or acceptance claim is made.
// The pages come from the drawn sidebar (apps/web/lib/app-shell/role-nav.json drawn.<role>), not from the module catalogue: nothing the
// drawing lacks is opened. No patient data is put in URLs or logs: only page addresses and HTTP statuses are logged.
// Env: PLAYWRIGHT_CORE_PATH, CHROME_PATH, MEDICURIA_SYNTHETIC_WEB_PORT (13443), MEDICURIA_SYNTHETIC_OIDC_PORT (13444), E2E_OUT
const path = require("node:path");
const fs = require("node:fs");
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");
const { screenEvidenceName } = require("./helpers/screen-evidence-name.cjs");
const staffArea = require("./e2e_staff_work_area.cjs");

const WEB_PORT = process.env.MEDICURIA_SYNTHETIC_WEB_PORT || "13443";
const OIDC_PORT = process.env.MEDICURIA_SYNTHETIC_OIDC_PORT || "13444";
const WEB = `https://web-synthetic.test:${WEB_PORT}`;
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";

class Blocked extends Error {}

/**
 * cfg: {module, role:"R11"|"R15", persona, deniedPersona, api, marker(lang)=>css selector of the drawn page root, rowAction:{en,fr}, out}
 */
async function run(cfg) {
  const { screenPath } = await import("../apps/web/lib/app-shell/workforce-routes.mjs");
  const nav = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "apps/web/lib/app-shell/role-nav.json"), "utf8")).drawn[cfg.role];
  const pages = nav.sections.flatMap(s => s.items).map(item => ({ id: item.ids?.[0] || item.href, en: item.en, fr: item.fr,
    route: (item.href || screenPath(item.ids[0])).split("#")[0] })).filter(p => p.route && p.route.startsWith("/workforce/"));
  const OUT = process.env.E2E_OUT || path.join(process.cwd(), cfg.out);
  const results = [];
  const record = (screen, lang, check, status, detail) => {
    results.push({ module: cfg.module, screen, lang, check, status, detail: detail || "" });
    console.log(`[${lang}] ${screen} ${check}: ${status}${detail ? " - " + detail : ""}`);
  };
  const check = async (screen, lang, name, fn) => {
    try { await fn(); record(screen, lang, name, "PASS"); }
    catch (e) { record(screen, lang, name, e instanceof Blocked ? "BLOCKED" : "BROKEN", String(e.message).slice(0, 300)); }
  };
  const sidebar = page => page.locator("#app-sidebar");
  const setShellLang = async (page, lang) => {
    const label = lang === "fr" ? "FR, afficher cette page en français" : "EN, show this page in English";
    const alt = lang === "fr" ? "FR, show this page in French" : "EN, afficher cette page en anglais";
    await page.locator(`header button[aria-label="${label}"], header button[aria-label="${alt}"]`).first().click();
    await page.waitForFunction(l => document.documentElement.lang === l, lang, { timeout: 10000 });
  };
  const pageGet = async (page, url) => {
    if (!page.url().startsWith(WEB)) await page.goto(WEB + "/workforce", { waitUntil: "domcontentloaded" });
    return page.evaluate(async u => { const r = await fetch(u, { headers: { Accept: "application/json" }, credentials: "same-origin" }); return { status: r.status, text: await r.text() }; }, url);
  };
  // The drawn page, never an older screen: its drawn root, one named drawn title, and none of the older workbench markers.
  async function assertDrawn(page, lang) {
    const root = page.locator(cfg.marker);
    await root.first().waitFor({ timeout: 15000 }).catch(() => { throw new Error("the drawn page is not rendered"); });
    if (await page.locator('main[data-testid^="pharmacy-M13-"], [data-lab-workbench], [data-domain-state="unintegrated"]').count()) throw new Error("an older screen is rendered");
    if (await page.getByText(lang === "fr" ? "Tous les espaces" : "All work areas", { exact: true }).count()) throw new Error("All work areas is shown; the drawing has none");
    const title = root.first().locator("h1, h2").first();
    if (!(await title.count()) || !((await title.textContent()) || "").trim()) throw new Error("the drawn page has no named title");
  }
  async function assertActive(page, screen, lang) {
    const url = new URL(page.url());
    if (url.pathname !== screen.route) throw new Error(`path is ${url.pathname}`);
    const active = sidebar(page).locator('a[aria-current="page"]');
    if (await active.count() !== 1) throw new Error(`${await active.count()} active sidebar items`);
    if (((await active.textContent()) || "").trim() !== screen[lang]) throw new Error("the active sidebar item is another drawn page");
  }

  async function screenCases(ctx, screen, lang, index) {
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(String(e).slice(0, 160)));
    try {
      await check(screen.id, lang, "sign-in", () => staffArea.signIn(page, WEB, cfg.persona));
      await check(screen.id, lang, "click drawn sidebar item", async () => {
        await page.goto(WEB + "/workforce", { waitUntil: "domcontentloaded" });
        await setShellLang(page, lang);
        await sidebar(page).getByRole("link", { name: screen[lang], exact: true }).click();
        await page.waitForURL(u => u.pathname === screen.route, { timeout: 15000 });
        await assertDrawn(page, lang);
        await assertActive(page, screen, lang);
      });
      await check(screen.id, lang, "deep link", async () => {
        await page.goto(WEB + screen.route, { waitUntil: "domcontentloaded" });
        await assertDrawn(page, lang);
        await assertActive(page, screen, lang);
      });
      await check(screen.id, lang, "refresh", async () => {
        await page.reload({ waitUntil: "domcontentloaded" });
        await assertDrawn(page, lang);
        await assertActive(page, screen, lang);
      });
      await check(screen.id, lang, "back/forward", async () => {
        const other = pages[(index + 1) % pages.length];
        await sidebar(page).getByRole("link", { name: other[lang], exact: true }).click();
        await page.waitForURL(u => u.pathname === other.route, { timeout: 15000 });
        await page.goBack({ waitUntil: "domcontentloaded" });
        if (new URL(page.url()).pathname !== screen.route) throw new Error("Back did not return to the page");
        await assertDrawn(page, lang);
        await page.goForward({ waitUntil: "domcontentloaded" });
        if (new URL(page.url()).pathname !== other.route) throw new Error("Forward did not return to the next page");
      });
      await check(screen.id, lang, "locale", async () => {
        await page.goto(WEB + screen.route, { waitUntil: "domcontentloaded" });
        await page.waitForFunction(({ sel, l }) => { const el = document.querySelector(sel); return el && el.closest("[lang]")?.getAttribute("lang") === l; }, { sel: cfg.marker, l: lang }, { timeout: 10000 })
          .catch(() => { throw new Error(`the drawn page did not follow the shell language ${lang}`); });
      });
      await check(screen.id, lang, "keyboard focus", async () => {
        await page.goto(WEB + screen.route, { waitUntil: "domcontentloaded" });
        await page.keyboard.press("Tab");
        if (await page.evaluate(() => document.activeElement?.getAttribute("href")) !== "#app-content") throw new Error("the first Tab stop is not the skip link");
        await page.keyboard.press("Enter");
        if (await page.evaluate(() => document.activeElement?.id) !== "app-content") throw new Error("skip link did not move focus to the content");
      });
      if (index === 0) await check(screen.id, lang, "worklist>side panel>close", async () => {
        await page.goto(WEB + screen.route, { waitUntil: "domcontentloaded" });
        const res = await pageGet(page, cfg.api);
        if (res.status !== 200) throw new Blocked("worklist unavailable: HTTP " + res.status);
        await assertDrawn(page, lang);
        const open = page.locator(cfg.marker).getByRole("button", { name: cfg.rowAction[lang] }).first();
        await open.waitFor({ timeout: 8000 }).catch(() => { throw new Blocked("the worklist is empty: no synthetic order is fed"); });
        await open.click();
        const panel = page.getByRole("dialog");
        await panel.waitFor();
        await panel.getByRole("button", { name: lang === "fr" ? "Fermer" : "Close" }).first().click();
        await panel.waitFor({ state: "detached" });
        throw new Blocked("worklist > side panel > close works; the commands need governed configuration and seeded records");
      });
      await check(screen.id, lang, "signed-out session", async () => {
        await page.goto(WEB + screen.route, { waitUntil: "domcontentloaded" });
        await ctx.clearCookies();
        await page.reload({ waitUntil: "domcontentloaded" });
        await page.locator('header a[href="/login"]').waitFor();
        const api = await pageGet(page, cfg.api);
        if (api.status !== 401) throw new Error("Signed-out request returned HTTP " + api.status);
      });
      if (errors.length) record(screen.id, lang, "page errors", "BROKEN", errors.join(" | "));
    } finally {
      await page.screenshot({ path: path.join(OUT, screenEvidenceName(`${lang}-${cfg.role}-${index}.png`)), fullPage: true }).catch(() => {});
      await page.close();
    }
  }

  async function unsignedCase(browser, screen) {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
    const page = await ctx.newPage();
    await check(screen.id, "en", "unsigned deep link", async () => {
      await page.goto(WEB + screen.route, { waitUntil: "domcontentloaded" });
      await page.locator('header a[href="/login"]').waitFor();
      if (await page.locator(cfg.marker).count()) throw new Error("an unsigned visitor sees the drawn page");
      const api = await pageGet(page, cfg.api);
      if (api.status !== 401) throw new Error("Unsigned request returned HTTP " + api.status);
    });
    await ctx.close();
  }
  async function deniedCase(browser, screen) {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
    const page = await ctx.newPage();
    await check(screen.id, "en", "role denied", async () => {
      await staffArea.signIn(page, WEB, cfg.deniedPersona);
      await page.goto(WEB + screen.route, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(1500);
      const api = await pageGet(page, cfg.api);
      if (![401, 403].includes(api.status)) throw new Error("Unexpected status for the other role: " + api.status);
      if (await page.locator(cfg.marker).getByRole("button", { name: cfg.rowAction.en }).count()) throw new Error("the other role sees worklist actions");
    });
    await ctx.close();
  }
  async function mobileCase(browser, screen) {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    await check(screen.id, "en", "mobile 375", async () => {
      await staffArea.signIn(page, WEB, cfg.persona);
      await page.goto(WEB + screen.route, { waitUntil: "domcontentloaded" });
      await assertDrawn(page, "en");
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (overflow > 1) throw new Error(`horizontal page scroll of ${overflow}px`);
      await page.locator('header button[aria-controls="app-sidebar"]').click();
      if (!(await sidebar(page).getByRole("link", { name: screen.en, exact: true }).isVisible())) throw new Error("the page is unreachable from the menu at 375px");
    });
    await page.screenshot({ path: path.join(OUT, screenEvidenceName(`mobile-${cfg.role}-${screen.route.split("/").pop()}.png`)), fullPage: true }).catch(() => {});
    await ctx.close();
  }

  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ headless: true, executablePath: CHROME,
    args: [`--host-resolver-rules=MAP web-synthetic.test 127.0.0.1:${WEB_PORT}, MAP oidc-synthetic.test 127.0.0.1:${OIDC_PORT}`, "--no-sandbox"] });
  for (const lang of ["en", "fr"]) for (const [index, screen] of pages.entries()) {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, locale: lang === "fr" ? "fr-FR" : "en-CA" });
    await screenCases(ctx, screen, lang, index);
    await ctx.close();
  }
  for (const screen of pages) { await unsignedCase(browser, screen); await deniedCase(browser, screen); await mobileCase(browser, screen); }
  await browser.close();
  for (const screen of pages) for (const c of ["offline", "unsaved changes", "conflict", "unknown outcome", "next-module journey"])
    record(screen.id, "en", c, "NOT_VERIFIED", "not exercised by this runner");
  const count = s => results.filter(r => r.status === s).length;
  const perScreen = Object.fromEntries(pages.map(s => {
    const rs = results.filter(r => r.screen === s.id);
    return [s.id, rs.some(r => r.status === "BROKEN") ? "BROKEN" : rs.some(r => r.status === "BLOCKED") ? "BLOCKED" : rs.every(r => r.status === "PASS") ? "PASS" : "NOT_VERIFIED"];
  }));
  const summary = { module: cfg.module, role: cfg.role, persona: cfg.persona, drawn: true, sha: process.env.GITHUB_SHA || null,
    run: process.env.GITHUB_RUN_ID ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : null,
    cases: results.length, pass: count("PASS"), notVerified: count("NOT_VERIFIED"), broken: count("BROKEN"), blocked: count("BLOCKED"), perScreen, results };
  fs.writeFileSync(path.join(OUT, "summary.json"), JSON.stringify(summary, null, 2));
  console.log(`SUMMARY ${cfg.module} drawn pass=${summary.pass} not_verified=${summary.notVerified} broken=${summary.broken} blocked=${summary.blocked} perScreen=${JSON.stringify(perScreen)}`);
  process.exitCode = summary.broken ? 1 : 0;
}

module.exports = { run };
