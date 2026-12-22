// SYNTHETIC-DATA ONLY navigation cases for one module's pages as the drawn job menus show them (owner, 13 Dec 2026: the drawn sidebar
// replaces the role's whole menu; no breadcrumbs; undrawn pages are not offered). The menus come from apps/web/lib/app-shell/role-nav.json
// (drawn.<role>, "@Rxx" aliases followed), never from the module catalogue. Pattern: tests/e2e_nav_drawn.cjs.
// Each case reports exactly one of PASS, NOT_VERIFIED, BROKEN or BLOCKED. A case that could not run is never a PASS.
// No clinical, security or acceptance claim is made. No patient data is put in URLs or logs: only page addresses and HTTP statuses.
// Env: PLAYWRIGHT_CORE_PATH, CHROME_PATH, MEDICURIA_SYNTHETIC_WEB_PORT (13443), MEDICURIA_SYNTHETIC_OIDC_PORT (13444), E2E_OUT
const path = require("node:path");
const { waitUntil } = require("./wait-until.cjs");
const fs = require("node:fs");
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");
const shellControls = require("./shell-controls.cjs");
const { screenEvidenceName } = require("./screen-evidence-name.cjs");
const staffArea = require("../e2e_staff_work_area.cjs");

const WEB_PORT = process.env.MEDICURIA_SYNTHETIC_WEB_PORT || "13443";
const OIDC_PORT = process.env.MEDICURIA_SYNTHETIC_OIDC_PORT || "13444";
const WEB = `https://web-synthetic.test:${WEB_PORT}`;
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const ROOT = path.join(__dirname, "..", "..");

class Blocked extends Error {}
class NotVerified extends Error {}

const roleNav = JSON.parse(fs.readFileSync(path.join(ROOT, "apps/web/lib/app-shell/role-nav.json"), "utf8"));
const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "apps/web/lib/app-shell/catalog.json"), "utf8"));
const SCREENS = new Map(catalog.groups.flatMap(g => g.modules.flatMap(m => m.screens.map(s => [s.id, s]))));

/** The drawn menu of a role, "@Rxx" aliases followed (as AppShell drawnMenu does). */
function drawnMenu(role) {
  let menu = roleNav.drawn[role];
  if (typeof menu === "string" && menu.startsWith("@")) menu = roleNav.drawn[menu.slice(1)];
  if (!menu || typeof menu !== "object") throw new Error(`role-nav.json has no drawn menu for ${role}`);
  return menu;
}
const menuItems = menu => [...menu.sections.flatMap(s => s.items), ...(menu.after || [])];
const pathAndQuery = u => { const url = new URL(u, WEB); return url.pathname + url.search; };

/**
 * cfg: {
 *   module: "M06", out: "e2e-nav-m06-results", api: BFF read path (GET) a signed-out visitor must get 401 for,
 *   deniedPersona: a persona whose role has no right to the module's records (BFF must answer 401/403, or cfg.deniedStatuses),
 *   roles: [{role:"R06", persona:"wardnurse", items:["Vital signs"], screens:true}],
 *     refused: screens the role's drawn menu leaves out and the page refuses: the address must lead to My work with the notice;
 *     items: drawn item English labels to walk; screens: also deep-link every catalogue screen of the module as this persona.
 *   extra: optional async ({browser, check, record, Blocked, NotVerified, WEB, OUT, signIn}) => void, for module journeys,
 *   failOnBlocked: exit 1 on BLOCKED too (default: only BROKEN fails).
 * }
 */
async function run(cfg) {
  const OUT = process.env.E2E_OUT || path.join(process.cwd(), cfg.out);
  const results = [];
  const record = (screen, lang, check, status, detail) => {
    results.push({ module: cfg.module, screen, lang, check, status, detail: detail || "" });
    console.log(`[${lang}] ${screen} ${check}: ${status}${detail ? " - " + detail : ""}`);
  };
  const check = async (screen, lang, name, fn) => {
    try { await fn(); record(screen, lang, name, "PASS"); }
    catch (e) {
      const status = e instanceof Blocked ? "BLOCKED" : e instanceof NotVerified ? "NOT_VERIFIED" : "BROKEN";
      record(screen, lang, name, status, String(e.message).slice(0, 300));
    }
  };
  const signIn = (page, persona) => staffArea.signIn(page, WEB, persona);
  const sidebar = page => page.locator("#app-sidebar");
  const apiStatus = async (page, url) => {
    if (!page.url().startsWith(WEB)) await page.goto(WEB + "/workforce", { waitUntil: "domcontentloaded" });
    return page.evaluate(async u => (await fetch(u, { headers: { Accept: "application/json" }, credentials: "same-origin", cache: "no-store" })).status, url);
  };

  // The page a drawn item opens: a named title, never the unintegrated placeholder or the old "All work areas" catalogue.
  async function assertDrawnPage(page, lang) {
    // A drawn page may keep a hidden home heading before its own (reception: display:none on a desk page); the title is the first visible h1.
    const title = page.locator("main h1:visible, #app-content h1:visible").first();
    await title.waitFor({ timeout: 15000 }).catch(() => { throw new Error("the page has no title (h1)"); });
    if (!((await title.textContent()) || "").trim()) throw new Error("the page title is empty");
    if (await page.locator('[data-domain-state="unintegrated"]').count()) throw new Error("the unintegrated placeholder is rendered");
    // The account menu keeps the entry (AppShell.tsx, role-nav.json "allAreas"); on the page and the drawn sidebar it is never shown, in either language.
    if (await page.getByText(lang === "fr" ? "Tous les espaces de travail" : "All work areas", { exact: true }).locator("visible=true").count()) throw new Error("All work areas is shown; the drawn menu has none");
  }
  async function assertActive(page, label) {
    const active = sidebar(page).locator('a[aria-current="page"]');
    const n = await active.count();
    if (label === null) { if (n !== 0) throw new Error(`${n} active sidebar items; expected none`); return; }
    if (n !== 1) throw new Error(`${n} active sidebar items`);
    const text = ((await active.textContent()) || "").trim();
    if (text !== label) throw new Error(`the active sidebar item is "${text}", expected "${label}"`);
  }
  const drawnLink = (page, item, lang) => sidebar(page).getByRole("link", { name: item[lang], exact: true }).first();

  async function itemCases(ctx, role, item, lang, index) {
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(String(e).slice(0, 160)));
    const id = `${role.role}:${item.en}`;
    const allowed = [item.href, ...(item.ids || []).map(s => SCREENS.get(s)?.route)].filter(Boolean).map(h => pathAndQuery(h.split("#")[0]));
    let href = null;
    const here = () => pathAndQuery(page.url());
    try {
      await check(id, lang, "sign-in", () => signIn(page, role.persona));
      await check(id, lang, "click drawn sidebar item", async () => {
        await page.goto(WEB + "/workforce", { waitUntil: "domcontentloaded" });
        await shellControls.setShellLang(page, lang);
        const link = drawnLink(page, item, lang);
        await link.waitFor({ timeout: 15000 }).catch(() => { throw new Error(`drawn item "${item[lang]}" missing from the sidebar`); });
        href = pathAndQuery(((await link.getAttribute("href")) || "").split("#")[0]);
        if (!allowed.includes(href)) throw new Error(`the item opens ${href}, which is neither its drawn address nor one of its pages`);
        await link.click();
        await page.waitForURL(u => pathAndQuery(u.href) === href, { timeout: 15000 });
        await assertDrawnPage(page, lang);
        await assertActive(page, item[lang]);
      });
      if (!href) { record(id, lang, "deep link, refresh, back/forward, locale, keyboard, signed out", "BLOCKED", "the drawn item was not found, so its address is unknown"); return; }
      await check(id, lang, "deep link", async () => {
        await page.goto(WEB + href, { waitUntil: "domcontentloaded" });
        if (here() !== href) throw new Error(`deep link landed on ${here()}`);
        await assertDrawnPage(page, lang);
        await assertActive(page, item[lang]);
      });
      await check(id, lang, "refresh", async () => {
        await page.reload({ waitUntil: "domcontentloaded" });
        if (here() !== href) throw new Error(`refresh landed on ${here()}`);
        await assertDrawnPage(page, lang);
        await assertActive(page, item[lang]);
      });
      await check(id, lang, "back/forward", async () => {
        const hrefs = await sidebar(page).locator('a[href^="/workforce"]').evaluateAll(as => as.map(a => a.getAttribute("href")));
        const raw = hrefs.find(h => pathAndQuery(h.split("#")[0]) !== href);
        if (!raw) throw new NotVerified("the drawn menu offers no second page");
        const other = raw.split("#")[0];
        await sidebar(page).locator(`a[href="${raw}"]`).first().click();
        await page.waitForURL(u => pathAndQuery(u.href) === pathAndQuery(other), { timeout: 15000 });
        await page.goBack({ waitUntil: "domcontentloaded" });
        await page.waitForURL(u => pathAndQuery(u.href) === href, { timeout: 15000 }).catch(() => { throw new Error("Back did not return to the page"); });
        await assertDrawnPage(page, lang);
        await assertActive(page, item[lang]);
        await page.goForward({ waitUntil: "domcontentloaded" });
        await page.waitForURL(u => pathAndQuery(u.href) === pathAndQuery(other), { timeout: 15000 }).catch(() => { throw new Error("Forward did not return to the next page"); });
      });
      await check(id, lang, "locale", async () => {
        await page.goto(WEB + href, { waitUntil: "domcontentloaded" });
        await waitUntil(page, l => document.documentElement.lang === l && document.querySelector("main")?.closest("[lang]")?.getAttribute("lang") === l, lang, 10000)
          .catch(() => { throw new Error(`the page did not follow the shell language ${lang}`); });
        await assertActive(page, item[lang]);
      });
      await check(id, lang, "keyboard focus", async () => {
        await page.goto(WEB + href, { waitUntil: "domcontentloaded" });
        await page.keyboard.press("Tab");
        const first = await page.evaluate(() => document.activeElement?.getAttribute("href"));
        if (first !== "#app-content") throw new Error(`first Tab stop is ${first}, expected the skip link`);
        await page.keyboard.press("Enter");
        if (await page.evaluate(() => document.activeElement?.id) !== "app-content") throw new Error("skip link did not move focus to the content");
      });
      await check(id, lang, "signed-out session", async () => {
        await page.goto(WEB + href, { waitUntil: "domcontentloaded" });
        await ctx.clearCookies();
        await page.reload({ waitUntil: "domcontentloaded" });
        await shellControls.waitSignedOut(page, 10000);
        if (cfg.api) { const s = await apiStatus(page, cfg.api); if (s !== 401) throw new Error("signed-out request returned HTTP " + s); }
      });
      if (errors.length) record(id, lang, "page errors", "BROKEN", errors.join(" | "));
    } finally {
      await page.screenshot({ path: path.join(OUT, screenEvidenceName(`${lang}-${role.role}-${index}.png`)), fullPage: true }).catch(() => {});
      await page.close();
    }
  }

  // Every catalogue screen of the module opened by address as this role: a replaced page goes to its drawn page; otherwise the page
  // renders and the drawn item that holds the screen is the one current item (none when the drawing holds no item for it).
  async function screenCases(ctx, role, menu, screen, lang) {
    const page = await ctx.newPage();
    const id = `${screen.id}@${role.role}`;
    try {
      await check(id, lang, "sign-in", () => signIn(page, role.persona));
      await check(id, lang, "screen address under the drawn menu", async () => {
        await page.goto(WEB + "/workforce", { waitUntil: "domcontentloaded" });
        await shellControls.setShellLang(page, lang);
        await page.goto(WEB + screen.route.split("#")[0], { waitUntil: "domcontentloaded" });
        if ((role.refused || []).includes(screen.id)) {
          if (menuItems(menu).some(i => (i.ids || []).includes(screen.id))) throw new Error("the drawn menu offers a page that is listed as refused");
          await page.waitForURL(u => pathAndQuery(u.href) === "/workforce?refused=1", { timeout: 15000 }).catch(() => { throw new Error(`the page was not refused: ${pathAndQuery(page.url())}`); });
          await page.locator("[data-refused-notice]").first().waitFor({ timeout: 15000 }).catch(() => { throw new Error("no notice says the page is not open to this role"); });
          return;
        }
        const replaced = menu.replaces && !(menu.keep || []).includes(screen.id) ? menu.replaces[screen.id] ?? menu.replaces["*"] ?? null : null;
        if (replaced) {
          await page.waitForURL(u => pathAndQuery(u.href) === pathAndQuery(replaced), { timeout: 15000 }).catch(() => { throw new Error(`the old page was not replaced by ${replaced}`); });
        } else if (new URL(page.url()).pathname !== screen.route.split("#")[0]) throw new Error(`the address landed on ${new URL(page.url()).pathname}`);
        await assertDrawnPage(page, lang);
        const current = pathAndQuery(page.url());
        const holder = menuItems(menu).find(i => (i.href && pathAndQuery(i.href) === current) || (!replaced && (i.ids || []).includes(screen.id)));
        if (holder && !(await drawnLink(page, holder, lang).count())) throw new NotVerified(`drawn item "${holder[lang]}" is not shown to this session (its area is closed)`);
        await assertActive(page, holder ? holder[lang] : null);
      });
    } finally {
      await page.screenshot({ path: path.join(OUT, screenEvidenceName(`${lang}-${role.role}-${screen.id}.png`)), fullPage: true }).catch(() => {});
      await page.close();
    }
  }

  async function unsignedCase(browser, id, href) {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
    const page = await ctx.newPage();
    await check(id, "en", "unsigned deep link", async () => {
      await page.goto(WEB + href, { waitUntil: "domcontentloaded" });
      await shellControls.waitSignedOut(page, 10000);
      if (await page.locator("#app-sidebar a[aria-current]").count()) throw new Error("an unsigned visitor sees the drawn menu");
      if (cfg.api) { const s = await apiStatus(page, cfg.api); if (s !== 401) throw new Error("unsigned request returned HTTP " + s); }
    });
    await ctx.close();
  }
  async function deniedCase(browser, id, href) {
    if (!cfg.deniedPersona) return record(id, "en", "role denied", "NOT_VERIFIED", "no other role configured for this lane");
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
    const page = await ctx.newPage();
    await check(id, "en", "role denied", async () => {
      await signIn(page, cfg.deniedPersona);
      await page.goto(WEB + href, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(1500);
      if (await sidebar(page).locator(`a[href="${href}"]`).count()) throw new Error("the other role's drawn menu offers this page");
      if (!cfg.api) throw new NotVerified("no module read endpoint configured to check the refusal");
      const s = await apiStatus(page, cfg.api);
      // A BFF that hides a refused module as not_found (clinical-cell admission) lists 404 in cfg.deniedStatuses.
      if (!(cfg.deniedStatuses || [401, 403]).includes(s)) throw new Error("unexpected status for the other role: " + s);
    });
    await ctx.close();
  }
  async function mobileCase(browser, role, item, href) {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    await check(`${role.role}:${item.en}`, "en", "mobile 375", async () => {
      await signIn(page, role.persona);
      await page.goto(WEB + href, { waitUntil: "domcontentloaded" });
      await assertDrawnPage(page, "en");
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (overflow > 1) throw new Error(`horizontal page scroll of ${overflow}px`);
      await shellControls.openPhoneMenu(page);
      if (!(await drawnLink(page, item, "en").isVisible())) throw new Error("the page is unreachable from the menu at 375px");
    });
    await page.screenshot({ path: path.join(OUT, screenEvidenceName(`mobile-${role.role}-${item.en}.png`)), fullPage: true }).catch(() => {});
    await ctx.close();
  }

  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ headless: true, executablePath: CHROME,
    args: [`--host-resolver-rules=MAP web-synthetic.test 127.0.0.1:${WEB_PORT}, MAP oidc-synthetic.test 127.0.0.1:${OIDC_PORT}`, "--no-sandbox"] });
  const moduleScreens = [...SCREENS.values()].filter(s => s.id.startsWith(cfg.module + "-"));
  const walked = [];
  for (const role of cfg.roles) {
    const menu = drawnMenu(role.role);
    const items = role.items.map(en => {
      const item = menuItems(menu).find(i => i.en === en);
      if (!item) throw new Error(`role-nav.json drawn.${role.role} has no item "${en}"`);
      return item;
    });
    for (const lang of ["en", "fr"]) {
      for (const [index, item] of items.entries()) {
        const ctx = await browser.newContext({ ignoreHTTPSErrors: true, locale: lang === "fr" ? "fr-FR" : "en-CA" });
        await itemCases(ctx, role, item, lang, index);
        await ctx.close();
      }
      if (role.screens) for (const screen of moduleScreens) {
        const ctx = await browser.newContext({ ignoreHTTPSErrors: true, locale: lang === "fr" ? "fr-FR" : "en-CA" });
        await screenCases(ctx, role, menu, screen, lang);
        await ctx.close();
      }
    }
    for (const item of items) {
      const href = item.href ? pathAndQuery(item.href.split("#")[0]) : (item.ids || []).map(s => SCREENS.get(s)?.route).find(Boolean)?.split("#")[0];
      if (!href) continue;
      walked.push(`${role.role}:${item.en}`);
      await unsignedCase(browser, `${role.role}:${item.en}`, href);
      await deniedCase(browser, `${role.role}:${item.en}`, href);
      await mobileCase(browser, role, item, href);
    }
  }
  if (cfg.extra) {
    try { await cfg.extra({ browser, check, record, Blocked, NotVerified, WEB, OUT, signIn }); }
    catch (e) { record(cfg.module, "en", "module journeys", "BROKEN", String(e.message).slice(0, 300)); }
  }
  await browser.close();
  for (const id of walked) for (const c of ["offline", "unsaved changes", "conflict", "unknown outcome", "next-module journey"])
    if (!results.some(r => r.screen === id && r.check === c)) record(id, "en", c, "NOT_VERIFIED", "not exercised by this runner");
  const count = s => results.filter(r => r.status === s).length;
  const ids = [...new Set(results.map(r => r.screen))];
  const perScreen = Object.fromEntries(ids.map(s => {
    const rs = results.filter(r => r.screen === s);
    return [s, rs.some(r => r.status === "BROKEN") ? "BROKEN" : rs.some(r => r.status === "BLOCKED") ? "BLOCKED" : rs.every(r => r.status === "PASS") ? "PASS" : "NOT_VERIFIED"];
  }));
  const summary = { module: cfg.module, drawn: true, roles: cfg.roles.map(r => ({ role: r.role, persona: r.persona, items: r.items })),
    sha: process.env.GITHUB_SHA || null,
    run: process.env.GITHUB_RUN_ID ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : null,
    cases: results.length, pass: count("PASS"), notVerified: count("NOT_VERIFIED"), broken: count("BROKEN"), blocked: count("BLOCKED"), perScreen, results };
  fs.writeFileSync(path.join(OUT, "summary.json"), JSON.stringify(summary, null, 2));
  console.log(`SUMMARY ${cfg.module} drawn pass=${summary.pass} not_verified=${summary.notVerified} broken=${summary.broken} blocked=${summary.blocked} perScreen=${JSON.stringify(perScreen)}`);
  process.exitCode = summary.broken || (cfg.failOnBlocked && summary.blocked) ? 1 : 0;
}

module.exports = { run, Blocked, NotVerified, WEB };
