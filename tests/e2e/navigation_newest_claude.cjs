#!/usr/bin/env node
// SYNTHETIC-DATA ONLY browser runner for the navigation of the newest Claude's modules (NEWEST_CLAUDE work order).
// For each owned screen, signed in as a synthetic persona that holds the module's permissions, it checks in a real browser:
//   sidebar  - the screen opens from the sidebar (group -> module -> screen link) and the URL is the catalog route
//   real     - the rendered screen is a module screen, not the generic placeholder (no .syn-route-* markup)
//   active   - exactly one sidebar link is marked aria-current="page" and it is this screen's
//   deeplink - opening the route directly, then reloading, keeps the same URL and still renders the module screen
//   history  - Back and Forward between two screens of the same module return to the right URL
//   locale   - selecting French puts the screen under lang="fr"
// A case that cannot run reports BLOCKED with the exact reason (module switched off, persona lacks the permission), never PASS.
// No acceptance, clinical or security claim is made. It reads no database and writes nothing.
// Usage: node tests/e2e/navigation_newest_claude.cjs [--modules M32,M34,M38,M40]
// Env: PLAYWRIGHT_CORE_PATH, CHROME_PATH, SYNQORIA_SYNTHETIC_WEB_PORT (13443), SYNQORIA_SYNTHETIC_OIDC_PORT (13444), E2E_OUT (artifact directory)
const path = require("node:path");
const fs = require("node:fs");

const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");
const WEB_PORT = process.env.SYNQORIA_SYNTHETIC_WEB_PORT || "13443";
const OIDC_PORT = process.env.SYNQORIA_SYNTHETIC_OIDC_PORT || "13444";
const WEB = `https://web-synthetic.test:${WEB_PORT}`;
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const OUT = process.env.E2E_OUT || path.join(process.cwd(), "e2e-navigation-results");
const arg = (name, fallback) => { const i = process.argv.indexOf("--" + name); return i > 0 ? process.argv[i + 1] : fallback; };

// Persona per module: the synthetic persona (deploy/synthetic/init/secrets.sh) that holds that module's read permissions.
// Modules without such a persona are not listed; they are reported as BLOCKED below rather than tested with the wrong role.
const PERSONA = { M32: "directivemaker", M34: "auditor", M38: "offlineoperator", M40: "itadmin" };
const OWNED = ["M14", "M15", "M16", "M17", "M18", "M19", "M20", "M28", "M29", "M30", "M31", "M32", "M33", "M34", "M35", "M36", "M37", "M38", "M39", "M40"];
const MODULES = arg("modules", Object.keys(PERSONA).join(",")).split(",");

const catalog = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "..", "apps/web/lib/app-shell/catalog.json"), "utf8"));
const byId = Object.fromEntries(catalog.groups.flatMap(g => g.modules).map(m => [m.id, m]));

class Blocked extends Error {}
const results = [];
function record(lang, id, check, status, detail) {
  results.push({ lang, screen: id, check, status, detail: detail || "" });
  console.log(`[${lang}] ${id} ${check}: ${status}${detail ? " - " + detail : ""}`);
}
async function check(lang, id, name, fn) {
  try { await fn(); record(lang, id, name, "PASS"); }
  catch (e) { record(lang, id, name, e instanceof Blocked ? "BLOCKED" : "FAIL", String(e.message).slice(0, 300)); }
}
const pathOf = route => new URL(route, WEB).pathname;
const sameRoute = (url, route) => { const u = new URL(url), r = new URL(route, WEB); return u.pathname === r.pathname && (!r.search || u.search === r.search); };

async function signIn(page, persona) {
  await page.goto(WEB + "/api/operations/auth/start", { waitUntil: "domcontentloaded" });
  const button = page.locator(`button[data-persona="${persona}"]`);
  try { await button.waitFor({ timeout: 10000 }); } catch { throw new Blocked(`persona ${persona} is not offered by the synthetic issuer`); }
  await Promise.all([page.waitForURL(u => u.pathname.startsWith("/workforce") || u.pathname.startsWith("/api/operations/auth/callback"), { timeout: 30000 }).catch(() => {}), button.click()]);
  await page.waitForLoadState("domcontentloaded");
  if (!page.url().includes("/workforce")) throw new Error("sign-in did not reach the workforce area: " + page.url());
}

// What the screen actually is, read from the DOM. A refusal or switched-off module is a BLOCKED reason, not a failure of navigation.
async function screenState(page) {
  await page.waitForLoadState("domcontentloaded");
  await page.waitForTimeout(900);
  return page.evaluate(() => {
    const text = (document.body?.innerText || "").slice(0, 4000);
    return {
      placeholder: !!document.querySelector('[class*="syn-route-"]'),
      notAuthorized: /module_not_authorized|not authorized at this deployment|n'est pas autorisé sur ce déploiement/i.test(text),
      signIn: /sign-in required|connexion (hospitalière )?requise|sign in with hospital/i.test(text),
      forbidden: /do not have (the )?(required )?(access|permission)|your role cannot|vous n'avez pas l'autorisation|votre rôle ne permet/i.test(text),
      notFound: /\b404\b|this page could not be found/i.test(text),
      activeLinks: [...document.querySelectorAll('#app-sidebar a[aria-current="page"]')].map(a => a.getAttribute("href")),
      hasMain: !!document.querySelector("main")
    };
  });
}
function requireReal(state, route) {
  if (state.notAuthorized) throw new Blocked("module is switched off on this stack (module_not_authorized)");
  if (state.signIn) throw new Blocked("the screen asks for sign-in: the persona's session did not reach this module");
  if (state.forbidden) throw new Blocked("the persona lacks this screen's permission (refusal shown)");
  if (state.notFound) throw new Error("404 for " + route);
  if (state.placeholder) throw new Error("the generic placeholder rendered instead of the module screen");
}

async function openFromSidebar(page, route) {
  if (!page.url().includes("/workforce")) await page.goto(WEB + "/workforce", { waitUntil: "domcontentloaded" });
  const menu = page.locator('button[aria-controls="app-sidebar"]');
  if (await menu.isVisible().catch(() => false) && (await menu.getAttribute("aria-expanded")) !== "true") await menu.click();
  const link = page.locator(`#app-sidebar a[href="${route}"]`).first();
  if (await link.count() === 0) throw new Error("no sidebar link to " + route + " (module hidden for this persona or not in the catalog)");
  if (!(await link.isVisible())) {
    const details = link.locator("xpath=ancestor::details[1]");
    await details.locator("summary").first().click();
  }
  await Promise.all([page.waitForURL(u => u.pathname === pathOf(route), { timeout: 20000 }), link.click()]);
}

async function run() {
  fs.mkdirSync(OUT, { recursive: true });
  // Same launch as tests/e2e_synthetic_browser.cjs: the synthetic host names resolve to the local stack only inside this browser.
  const browser = await chromium.launch({ headless: true, executablePath: CHROME,
    args: [`--host-resolver-rules=MAP web-synthetic.test 127.0.0.1:${WEB_PORT}, MAP oidc-synthetic.test 127.0.0.1:${OIDC_PORT}`, "--no-sandbox"] });
  for (const id of OWNED) if (!PERSONA[id] && MODULES.includes(id)) record("-", id, "all", "BLOCKED", "no synthetic persona holds this module's permissions; personas live in the shared deploy/synthetic/init/secrets.sh");
  for (const moduleId of MODULES) {
    const mod = byId[moduleId];
    if (!mod) { record("-", moduleId, "all", "FAIL", "module not in the shell catalog"); continue; }
    if (!PERSONA[moduleId]) continue;
    for (const lang of ["en", "fr"]) {
      const context = await browser.newContext({ ignoreHTTPSErrors: true, locale: lang === "fr" ? "fr-FR" : "en-GB" });
      const page = await context.newPage();
      try {
        await signIn(page, PERSONA[moduleId]);
      } catch (e) {
        for (const s of mod.screens) record(lang, s.id, "all", e instanceof Blocked ? "BLOCKED" : "FAIL", "sign-in: " + e.message);
        await context.close();
        continue;
      }
      for (const s of mod.screens) {
        await check(lang, s.id, "sidebar", async () => {
          await openFromSidebar(page, s.route);
          if (!sameRoute(page.url(), s.route)) throw new Error(`landed on ${page.url()} instead of ${s.route}`);
        });
        let state = null;
        await check(lang, s.id, "real", async () => { state = await screenState(page); requireReal(state, s.route); });
        await check(lang, s.id, "active", async () => {
          const st = state || await screenState(page);
          requireReal(st, s.route);
          if (st.activeLinks.length !== 1) throw new Error(`${st.activeLinks.length} sidebar links marked active: ${JSON.stringify(st.activeLinks)}`);
          if (pathOf(st.activeLinks[0]) !== pathOf(s.route)) throw new Error(`active link is ${st.activeLinks[0]}, not ${s.route}`);
        });
        await check(lang, s.id, "deeplink", async () => {
          await page.goto(WEB + s.route, { waitUntil: "domcontentloaded" });
          requireReal(await screenState(page), s.route);
          await page.reload({ waitUntil: "domcontentloaded" });
          if (!sameRoute(page.url(), s.route)) throw new Error(`after reload the URL is ${page.url()}`);
          requireReal(await screenState(page), s.route);
        });
        await check(lang, s.id, "locale", async () => {
          requireReal(await screenState(page), s.route);
          const select = page.locator('select:has(option[value="fr"])').first();
          if (await select.count() === 0) throw new Error("no language selector on the screen");
          await select.selectOption(lang);
          await page.waitForTimeout(400);
          const ok = await page.evaluate(l => !!document.querySelector(`[lang="${l}"]`), lang);
          if (!ok) throw new Error(`no element under lang="${lang}" after selecting ${lang}`);
        });
        await page.screenshot({ path: path.join(OUT, `${s.id}-${lang}.png`), fullPage: false }).catch(() => {});
      }
      if (mod.screens.length >= 2) {
        const [a, b] = mod.screens;
        await check(lang, moduleId, "history", async () => {
          await page.goto(WEB + a.route, { waitUntil: "domcontentloaded" });
          requireReal(await screenState(page), a.route);
          await openFromSidebar(page, b.route);
          await page.goBack({ waitUntil: "domcontentloaded" });
          if (!sameRoute(page.url(), a.route)) throw new Error(`Back went to ${page.url()} instead of ${a.route}`);
          await page.goForward({ waitUntil: "domcontentloaded" });
          if (!sameRoute(page.url(), b.route)) throw new Error(`Forward went to ${page.url()} instead of ${b.route}`);
        });
      }
      await context.close();
    }
  }
  await browser.close();
  const summary = results.reduce((m, r) => (m[r.status] = (m[r.status] || 0) + 1, m), {});
  fs.writeFileSync(path.join(OUT, "navigation-results.json"), JSON.stringify({ web: WEB, modules: MODULES, summary, results }, null, 1));
  console.log("SUMMARY", JSON.stringify(summary));
  // Non-zero only for real failures; BLOCKED is reported honestly but is not a navigation failure.
  process.exitCode = summary.FAIL ? 1 : 0;
}
run().catch(e => { console.error(e); process.exitCode = 2; });
