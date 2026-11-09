#!/usr/bin/env node
// SYNTHETIC-DATA ONLY: signs in as each module's primary persona (deploy/synthetic/init/personas.catalog) and loads every canonical screen on its real route. Proves wiring, nothing more.
// FAIL on 404, 5xx, UnintegratedScreen or an empty body. Gated-module refusals are reported as "off", never pass.
// Usage: node tests/e2e_every_screen.cjs [--modules M01,M02] [--limit N]
// Env: PLAYWRIGHT_CORE_PATH, CHROME_PATH, SYNQORIA_SYNTHETIC_WEB_PORT (13443), SYNQORIA_SYNTHETIC_OIDC_PORT (13444), E2E_OUT (artifact directory).
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");

const ROOT = path.join(__dirname, "..");
const WEB_PORT = process.env.SYNQORIA_SYNTHETIC_WEB_PORT || "13443";
const OIDC_PORT = process.env.SYNQORIA_SYNTHETIC_OIDC_PORT || "13444";
const WEB = `https://web-synthetic.test:${WEB_PORT}`;
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const OUT = process.env.E2E_OUT || path.join(process.cwd(), "e2e-every-screen-results");
const arg = (name, fallback) => { const i = process.argv.indexOf("--" + name); return i > 0 ? process.argv[i + 1] : fallback; };
const onlyModules = arg("modules") ? new Set(arg("modules").split(",")) : null;
const limit = Number(arg("limit", 0)) || Infinity;

const screens = JSON.parse(fs.readFileSync(path.join(ROOT, "registers/canonical-screens.json"), "utf8")).screen_register;
const routes = new Map(JSON.parse(fs.readFileSync(path.join(ROOT, "registers/screen-routes.json"), "utf8")).screens.map(s => [s.screen_id, s.route]));
const primary = new Map();
for (const line of fs.readFileSync(path.join(ROOT, "deploy/synthetic/init/personas.catalog"), "utf8").split("\n")) {
  if (!line || line.startsWith("#")) continue;
  const [module, key] = line.split("|");
  if (!primary.has(module)) primary.set(module, key);
}
// M24 and M26 need governed values with no default, so their services stay off unless configured.
const GOVERNED_OFF = new Set(["M24", "M26"]);
const governedConfigured = { M24: Boolean(process.env.SYNQORIA_HR_MIN_REST_HOURS), M26: Boolean(process.env.SYNQORIA_NUTRITION_ALLERGY_MAX_AGE_HOURS) };
// Only these English/French phrases and the stable class identify the UnintegratedScreen placeholder.
const UNINTEGRATED_TEXT = ["Route mounted · domain backend not integrated", "Page accessible · service métier non intégré"];

const results = [];
function record(id, module, persona, route, status, detail) {
  results.push({ id, module, persona, route, status, detail: detail || "" });
  console.log(`${id} [${persona}]: ${status}${detail ? " - " + detail : ""}`);
}

async function signIn(context, persona) {
  const page = await context.newPage();
  await page.goto(WEB + "/api/operations/auth/start", { waitUntil: "domcontentloaded" });
  const button = page.locator(`button[data-persona="${persona}"]`);
  await button.waitFor({ timeout: 15000 });
  await Promise.all([page.waitForURL(u => u.pathname.startsWith("/workforce"), { timeout: 45000 }), button.click()]);
  await page.close();
}

async function loadScreen(context, screen, persona, route) {
  const page = await context.newPage();
  const apiResponses = [];
  page.on("response", async response => {
    const url = new URL(response.url());
    if (url.origin === WEB && url.pathname.startsWith("/api/") && !url.pathname.startsWith("/api/operations/auth/")) {
      let code = "";
      if (response.status() >= 500) { try { const body = await response.json(); code = body.error || body.code || ""; } catch { code = ""; } }
      apiResponses.push({ path: url.pathname, status: response.status(), code });
    }
  });
  let main;
  try {
    main = await page.goto(WEB + route, { waitUntil: "domcontentloaded", timeout: 45000 });
    await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(600);
    const docStatus = main ? main.status() : 0;
    const finalPath = new URL(page.url()).pathname;
    if (finalPath.includes("/auth/") || finalPath === "/login") return ["fail", `redirected to sign-in: ${finalPath}`];
    if (docStatus === 404) return ["fail", "HTTP 404"];
    if (docStatus >= 500 || docStatus === 0) return ["fail", `document HTTP ${docStatus}`];
    const { text, unintegrated } = await page.evaluate(markers => {
      const body = document.body ? document.body.innerText.trim() : "";
      return { text: body, unintegrated: !!document.querySelector(".syn-route-lang") || markers.some(m => body.includes(m)) };
    }, UNINTEGRATED_TEXT);
    if (unintegrated) return ["fail", "UnintegratedScreen"];
    if (text.length < 20) return ["fail", `empty body (${text.length} chars)`];
    const refused = apiResponses.filter(r => r.code === "module_not_authorized");
    if (refused.length) return ["off", `module_not_authorized: ${[...new Set(refused.map(r => r.path))].slice(0, 3).join(", ")}`];
    if (GOVERNED_OFF.has(screen.module) && !governedConfigured[screen.module]) return ["off", "governed configuration not supplied; service not started"];
    const broken = apiResponses.filter(r => r.status >= 500);
    if (broken.length) return ["fail", `API 5xx: ${broken.slice(0, 3).map(r => `${r.path}=${r.status}${r.code ? ":" + r.code : ""}`).join(", ")}`];
    return ["pass", `document ${docStatus}, ${apiResponses.length} API calls`];
  } catch (e) {
    return ["fail", String(e.message).split("\n")[0].slice(0, 200)];
  } finally {
    await page.close().catch(() => {});
  }
}

function report() {
  fs.mkdirSync(OUT, { recursive: true });
  const totals = { pass: 0, off: 0, fail: 0, screens: results.length };
  for (const r of results) totals[r.status] += 1;
  const byModule = {};
  for (const r of results) { (byModule[r.module] ||= { pass: 0, off: 0, fail: 0 })[r.status] += 1; }
  fs.writeFileSync(path.join(OUT, "every-screen.json"), JSON.stringify({ generatedAt: new Date().toISOString(), synthetic: true, totals, byModule, results }, null, 2));
  let md = `# Every screen status (SYNTHETIC stack)\n\npass ${totals.pass} | off ${totals.off} | fail ${totals.fail} | screens ${totals.screens}\n\n"pass" means the route rendered through its real backend for the module's persona. It is not acceptance. "off" means a gated or unconfigured module refused, as designed.\n\n| Screen | Module | Persona | Status | Detail |\n|---|---|---|---|---|\n`;
  for (const r of results) md += `| ${r.id} | ${r.module} | ${r.persona} | ${r.status} | ${r.detail.replace(/\|/g, "\\|")} |\n`;
  fs.writeFileSync(path.join(OUT, "every-screen.md"), md);
  console.log(`SUMMARY pass=${totals.pass} off=${totals.off} fail=${totals.fail} screens=${totals.screens}`);
  return totals;
}

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: CHROME,
    args: [`--host-resolver-rules=MAP web-synthetic.test 127.0.0.1:${WEB_PORT}, MAP oidc-synthetic.test 127.0.0.1:${OIDC_PORT}`, "--no-sandbox"] });
  const contexts = new Map();
  let count = 0;
  for (const screen of screens) {
    if (onlyModules && !onlyModules.has(screen.module)) continue;
    if (count++ >= limit) break;
    const persona = primary.get(screen.module);
    const route = routes.get(screen.id) || `/workforce/clinical/${screen.id}`;
    if (!persona) { record(screen.id, screen.module, "-", route, "fail", "no persona for module"); continue; }
    let context = contexts.get(persona);
    if (!context) {
      context = await browser.newContext({ ignoreHTTPSErrors: true, locale: "en-CA" });
      try { await signIn(context, persona); contexts.set(persona, context); }
      catch (e) { record(screen.id, screen.module, persona, route, "fail", "sign-in failed: " + String(e.message).split("\n")[0].slice(0, 160)); await context.close(); continue; }
    }
    const [status, detail] = await loadScreen(context, screen, persona, route);
    record(screen.id, screen.module, persona, route, status, detail);
  }
  for (const context of contexts.values()) await context.close();
  await browser.close();
  const totals = report();
  process.exitCode = totals.fail ? 1 : 0;
})().catch(e => { console.error(e); process.exit(2); });
