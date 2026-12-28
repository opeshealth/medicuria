// SYNTHETIC-DATA ONLY navigation runner for the drawn pharmacist (R11) and laboratory (R15) pages (owner, 13 Dec 2026: a total swap).
// Drives system Chrome through deploy/synthetic (compose.yaml + compose.e2e.yaml). Each case reports exactly one of PASS, NOT_VERIFIED,
// BROKEN or BLOCKED. A case that could not run is never a PASS. No clinical, security or acceptance claim is made.
// The pages come from the drawn sidebar (apps/web/lib/app-shell/role-nav.json drawn.<role>), not from the module catalogue: nothing the
// drawing lacks is opened. No patient data is put in URLs or logs: only page addresses and HTTP statuses are logged.
// Env: PLAYWRIGHT_CORE_PATH, CHROME_PATH, MEDICURIA_SYNTHETIC_WEB_PORT (13443), MEDICURIA_SYNTHETIC_OIDC_PORT (13444), E2E_OUT
const path = require("node:path");
const { waitUntil } = require("./helpers/wait-until.cjs");
const fs = require("node:fs");
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");
const shellControls = require("./helpers/shell-controls.cjs");
const { screenEvidenceName } = require("./helpers/screen-evidence-name.cjs");
const staffArea = require("./e2e_staff_work_area.cjs");

const WEB_PORT = process.env.MEDICURIA_SYNTHETIC_WEB_PORT || "13443";
const OIDC_PORT = process.env.MEDICURIA_SYNTHETIC_OIDC_PORT || "13444";
const WEB = `https://web-synthetic.test:${WEB_PORT}`;
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";

class Blocked extends Error {}

/**
 * cfg: {module, role (role-nav.json drawn key), persona, deniedPersona, api, marker: css selector of the drawn page root, rowAction:{en,fr}, out,
 *       worklist?: async (page, lang, {pageGet, signIn, Blocked, assertDrawn}) => void   (replaces the row action > side panel case; throw Blocked when it cannot run)}
 * A drawn item the shell hides for this session (its module is not open to the persona) is reported NOT_VERIFIED, never opened by URL as if it were on the menu.
 * An item whose href carries a query (e.g. ?view=settings) is matched on path and query.
 */
async function run(cfg) {
  const { screenPath } = await import("../apps/web/lib/app-shell/workforce-routes.mjs");
  const nav = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "apps/web/lib/app-shell/role-nav.json"), "utf8")).drawn[cfg.role];
  const seenIds = new Set();
  // Several drawn items may share a first screen (HR: Staff and Recruitment are both M24-S01): the label keeps their results apart.
  const uniqueId = (id, item) => { const out = seenIds.has(id) ? `${id} ${item.en}` : id; seenIds.add(id); return out; };
  const pages = nav.sections.flatMap(s => s.items).map(item => ({ id: uniqueId(item.ids?.[0] || item.href, item), en: item.en, fr: item.fr,
    route: (item.href || screenPath(item.ids[0])).split("#")[0] })).filter(p => p.route && p.route.startsWith("/workforce/"));
  // Two drawn items may share one address and differ only in the query (Reports is ?view=reports on the address of Medication Review). An item without
  // a query is reached only when the address does not ask for one of those other views; otherwise a click between the two counts as done before it is.
  const atRoute = (u, route) => {
    const want = new URL(route, WEB);
    if (u.pathname !== want.pathname) return false;
    if (want.search) return u.search === want.search;
    return !pages.some(p => { const other = new URL(p.route, WEB); return other.search && other.pathname === u.pathname && other.search === u.search; });
  };
  const fileSafe = s => s.replace(/[^A-Za-z0-9._-]+/g, "-");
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
  const setShellLang = shellControls.setShellLang;
  const pageGet = async (page, url) => {
    if (!page.url().startsWith(WEB)) await page.goto(WEB + "/workforce", { waitUntil: "domcontentloaded" });
    return page.evaluate(async u => { const r = await fetch(u, { headers: { Accept: "application/json" }, credentials: "same-origin" }); return { status: r.status, text: await r.text() }; }, url);
  };
  // The drawn page, never an older screen: its drawn root, one named drawn title, and none of the older workbench markers.
  async function assertDrawn(page, lang) {
    const root = page.locator(cfg.marker);
    await root.first().waitFor({ timeout: 15000 }).catch(() => { throw new Error("the drawn page is not rendered"); });
    if (await page.locator('main[data-testid^="pharmacy-M13-"], [data-lab-workbench], [data-domain-state="unintegrated"]').count()) throw new Error("an older screen is rendered");
    // The account menu keeps the entry (AppShell.tsx, role-nav.json "allAreas"); on the page and the drawn sidebar it is never shown, in either language.
    if (await page.getByText(lang === "fr" ? "Tous les espaces de travail" : "All work areas", { exact: true }).locator("visible=true").count()) throw new Error("All work areas is shown; the drawing has none");
    const title = root.first().locator("h1, h2").first();
    if (!(await title.count()) || !((await title.textContent()) || "").trim()) throw new Error("the drawn page has no named title");
  }
  async function assertActive(page, screen, lang) {
    const url = new URL(page.url());
    if (!atRoute(url, screen.route)) throw new Error(`path is ${url.pathname}${url.search}`);
    const active = sidebar(page).locator('a[aria-current="page"]');
    if (await active.count() !== 1) throw new Error(`${await active.count()} active sidebar items`);
    if (((await active.textContent()) || "").trim() !== screen[lang]) throw new Error("the active sidebar item is another drawn page");
  }

  // The drawn items this persona's session actually shows (the shell hides an item whose pages the session may not open).
  async function shownPages(browser, lang) {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, locale: lang === "fr" ? "fr-FR" : "en-CA" });
    const page = await ctx.newPage();
    try {
      await staffArea.signIn(page, WEB, cfg.persona);
      await page.goto(WEB + "/workforce", { waitUntil: "domcontentloaded" });
      await setShellLang(page, lang);
      await sidebar(page).locator("a").first().waitFor({ timeout: 15000 });
      const shown = [];
      for (const p of pages) if (await sidebar(page).getByRole("link", { name: p[lang], exact: true }).count()) shown.push(p);
      return shown;
    } finally { await ctx.close(); }
  }

  async function screenCases(ctx, screen, lang, index, shown) {
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(String(e).slice(0, 160)));
    try {
      await check(screen.id, lang, "sign-in", () => staffArea.signIn(page, WEB, cfg.persona));
      await check(screen.id, lang, "click drawn sidebar item", async () => {
        await page.goto(WEB + "/workforce", { waitUntil: "domcontentloaded" });
        await setShellLang(page, lang);
        await sidebar(page).getByRole("link", { name: screen[lang], exact: true }).click();
        await page.waitForURL(u => atRoute(u, screen.route), { timeout: 15000 });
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
        const at = shown.indexOf(screen);
        const other = shown.slice(at + 1).concat(shown.slice(0, at)).find(p => p.route !== screen.route);
        if (!other) throw new Blocked("no other drawn page on this session's sidebar");
        await sidebar(page).getByRole("link", { name: other[lang], exact: true }).click();
        await page.waitForURL(u => atRoute(u, other.route), { timeout: 15000 });
        await page.goBack({ waitUntil: "domcontentloaded" });
        await page.waitForURL(u => atRoute(u, screen.route), { timeout: 15000 }).catch(() => { throw new Error("Back did not return to the page"); });
        await assertDrawn(page, lang);
        await page.goForward({ waitUntil: "domcontentloaded" });
        await page.waitForURL(u => atRoute(u, other.route), { timeout: 15000 }).catch(() => { throw new Error("Forward did not return to the next page"); });
      });
      await check(screen.id, lang, "locale", async () => {
        await page.goto(WEB + screen.route, { waitUntil: "domcontentloaded" });
        await waitUntil(page, ({ sel, l }) => { const el = document.querySelector(sel); return el && el.closest("[lang]")?.getAttribute("lang") === l; }, { sel: cfg.marker, l: lang }, 10000)
          .catch(() => { throw new Error(`the drawn page did not follow the shell language ${lang}`); });
      });
      await check(screen.id, lang, "keyboard focus", async () => {
        await page.goto(WEB + screen.route, { waitUntil: "domcontentloaded" });
        await page.keyboard.press("Tab");
        if (await page.evaluate(() => document.activeElement?.getAttribute("href")) !== "#app-content") throw new Error("the first Tab stop is not the skip link");
        await page.keyboard.press("Enter");
        // A page that opens its form in front on arrival (the nurse's "new task" address) may take the focus into that dialog right after the skip link
        // moved it to the content: the focus is then inside the content's own dialog, which is where a keyboard user must be.
        if (!(await page.evaluate(() => document.activeElement?.id === "app-content" || !!document.activeElement?.closest('[role="dialog"],dialog')))) throw new Error("skip link did not move focus to the content");
      });
      if (index === 0 && cfg.worklist) await check(screen.id, lang, "scoped worklist", () => cfg.worklist(page, lang, { pageGet, Blocked, assertDrawn, signIn: persona => staffArea.signIn(page, WEB, persona) }));
      else if (index === 0) await check(screen.id, lang, "worklist>side panel>close", async () => {
        await page.goto(WEB + screen.route, { waitUntil: "domcontentloaded" });
        const res = await pageGet(page, cfg.api);
        if (res.status !== 200) throw new Blocked("worklist unavailable: HTTP " + res.status);
        await assertDrawn(page, lang);
        if (!cfg.rowAction) throw new Blocked("no worklist row action configured for this module");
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
        await shellControls.waitSignedOut(page);
        const api = await pageGet(page, cfg.api);
        if (api.status !== 401) throw new Error("Signed-out request returned HTTP " + api.status);
      });
      if (errors.length) record(screen.id, lang, "page errors", "BROKEN", errors.join(" | "));
    } finally {
      await page.screenshot({ path: path.join(OUT, fileSafe(screenEvidenceName(`${lang}-${cfg.role}-${index}.png`))), fullPage: true }).catch(() => {});
      await page.close();
    }
  }

  async function unsignedCase(browser, screen) {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
    const page = await ctx.newPage();
    await check(screen.id, "en", "unsigned deep link", async () => {
      await page.goto(WEB + screen.route, { waitUntil: "domcontentloaded" });
      await shellControls.waitSignedOut(page);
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
      if (cfg.rowAction && await page.locator(cfg.marker).getByRole("button", { name: cfg.rowAction.en }).count()) throw new Error("the other role sees worklist actions");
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
      await shellControls.openPhoneMenu(page);
      // The phone menu slides in: wait for the item rather than sampling it mid-transition.
      const link = sidebar(page).getByRole("link", { name: screen.en, exact: true });
      await link.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {});
      await link.waitFor({ state: "visible", timeout: 5000 }).catch(() => { throw new Error("the page is unreachable from the menu at 375px"); });
    });
    await page.screenshot({ path: path.join(OUT, fileSafe(screenEvidenceName(`mobile-${cfg.role}-${screen.route.split("/").pop()}.png`))), fullPage: true }).catch(() => {});
    await ctx.close();
  }

  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ headless: true, executablePath: CHROME,
    args: [`--host-resolver-rules=MAP web-synthetic.test 127.0.0.1:${WEB_PORT}, MAP oidc-synthetic.test 127.0.0.1:${OIDC_PORT}`, "--no-sandbox"] });
  const shownEn = [];
  for (const lang of ["en", "fr"]) {
    let shown;
    try { shown = await shownPages(browser, lang); }
    catch (e) { record(cfg.role, lang, "drawn sidebar", "BROKEN", "the drawn sidebar did not load: " + String(e.message).slice(0, 200)); continue; }
    if (!shown.length) { record(cfg.role, lang, "drawn sidebar", "BROKEN", "no drawn item is shown to " + cfg.persona); continue; }
    if (lang === "en") shownEn.push(...shown);
    for (const [index, screen] of pages.entries()) {
      if (!shown.includes(screen)) { record(screen.id, lang, "signed-in navigation", "NOT_VERIFIED", `"${screen[lang]}" is not on ${cfg.persona}'s drawn sidebar this session (its pages are not open to this persona)`); continue; }
      const ctx = await browser.newContext({ ignoreHTTPSErrors: true, locale: lang === "fr" ? "fr-FR" : "en-CA" });
      await screenCases(ctx, screen, lang, shown.indexOf(screen), shown);
      await ctx.close();
    }
  }
  for (const screen of pages) { await unsignedCase(browser, screen); await deniedCase(browser, screen); if (shownEn.includes(screen)) await mobileCase(browser, screen); }
  await browser.close();
  for (const screen of pages) for (const c of ["offline", "unsaved changes", "conflict", "unknown outcome", "next-module journey"])
    record(screen.id, "en", c, "NOT_VERIFIED", "not exercised by this runner");
  const count = s => results.filter(r => r.status === s).length;
  const perScreen = Object.fromEntries([...new Set(results.map(r => r.screen))].map(id => ({ id })).map(s => {
    const rs = results.filter(r => r.screen === s.id);
    return [s.id, rs.some(r => r.status === "BROKEN") ? "BROKEN" : rs.some(r => r.status === "BLOCKED") ? "BLOCKED" : rs.every(r => r.status === "PASS") ? "PASS" : "NOT_VERIFIED"];
  }));
  const summary = { module: cfg.module, role: cfg.role, persona: cfg.persona, drawn: true, sha: process.env.GITHUB_SHA || null,
    run: process.env.GITHUB_RUN_ID ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : null,
    cases: results.length, pass: count("PASS"), notVerified: count("NOT_VERIFIED"), broken: count("BROKEN"), blocked: count("BLOCKED"), perScreen, results };
  fs.writeFileSync(path.join(OUT, "summary.json"), JSON.stringify(summary, null, 2));
  console.log(`SUMMARY ${cfg.module} drawn pass=${summary.pass} not_verified=${summary.notVerified} broken=${summary.broken} blocked=${summary.blocked} perScreen=${JSON.stringify(perScreen)}`);
  process.exitCode = summary.broken || (cfg.failOnBlocked && summary.blocked) ? 1 : 0;
}

module.exports = { run };
