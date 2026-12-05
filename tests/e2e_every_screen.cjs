#!/usr/bin/env node
// Default CI behavior and workflow evidence aggregation are preserved below.
// Explicit installed desktop mode is read-only: native trusted TLS/hosts, no clinical writes,
// no workflow pass aggregation. Supports --screens, --resume and --retry-signin.
if (process.argv.includes("--installed-desktop") || process.env.E2E_INSTALLED_DESKTOP === "1") {
  require("./e2e_installed_desktop_audit.cjs");
} else {
// SYNTHETIC-DATA ONLY: signs in as each module's primary persona (deploy/synthetic/init/personas.catalog) and loads every canonical screen on its real route. Proves wiring, nothing more.
// Statuses: fail (404, 5xx, UnintegratedScreen, empty body), off (gated-module refusal), pass-loaded (rendered only; NOT wired), pass-workflow (rendered AND a browser workflow test passed on it).
// Workflow evidence: every *.json under E2E_WORKFLOW_EVIDENCE, each {"results":[{"id","status","screens":["M01-S02"]}]}. Status must be PASS on every entry naming a screen, in every language.
// Entries without "screens" (tests/e2e_synthetic_browser.cjs summary.json) are mapped by flow id in FLOW_SCREENS below. Workflow authors should emit "screens".
// Usage: node tests/e2e_every_screen.cjs [--modules M01,M02] [--limit N] [--report-only]   (--report-only always exits 0 when the run completed; fail rows stay in the table)
// Env: PLAYWRIGHT_CORE_PATH, CHROME_PATH, MEDICURIA_SYNTHETIC_WEB_PORT (13443), MEDICURIA_SYNTHETIC_OIDC_PORT (13444), E2E_OUT (artifact directory).
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");
const { revealAccount } = require("../deploy/synthetic/e2e/reveal-account.cjs");

const ROOT = path.join(__dirname, "..");
const WEB_PORT = process.env.MEDICURIA_SYNTHETIC_WEB_PORT || "13443";
const OIDC_PORT = process.env.MEDICURIA_SYNTHETIC_OIDC_PORT || "13444";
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
// The overlay configures these services inside their containers. Only a supplied runtime inventory establishes that a service was stopped.
const governedServices = { M24: "hr-payroll-core", M26: "nutrition-core" };
const serviceInventory = process.env.MEDICURIA_E2E_RUNNING_SERVICES;
const runningServices = serviceInventory === undefined ? null : new Set(serviceInventory.split(/\s+/).filter(Boolean));
// Only these English/French phrases and the stable class identify the UnintegratedScreen placeholder.
const UNINTEGRATED_TEXT = ["This function is not yet enabled at your hospital.", "Cette fonction n'est pas encore activée dans votre établissement."];

// Screens each flow in tests/e2e_synthetic_browser.cjs actually drives through a persisted write.
const FLOW_SCREENS = { M01: ["M01-S02"], M02: ["M02-S02", "M02-S05"], M03: ["M03-S02"], M04: ["M04-S01", "M04-S02", "M04-S03", "M04-S04", "M04-S05"], M05: ["M05-S02"], M06: ["M06-S01"], M21: ["M21-S02"] };
function flowOf(id) { const m = /^(M\d{2})/.exec(String(id)); return m ? m[1] : null; }
function loadWorkflowEvidence(dir) {
  const seen = new Map(); // screen -> { passed: [ids], failed: [ids] }
  if (!dir || !fs.existsSync(dir)) return seen;
  const files = fs.readdirSync(dir, { recursive: true }).filter(f => String(f).endsWith(".json")).map(f => path.join(dir, String(f)));
  for (const file of files) {
    let doc;
    try { doc = JSON.parse(fs.readFileSync(file, "utf8")); } catch { continue; }
    if (!Array.isArray(doc.results)) continue;
    for (const r of doc.results) {
      const screens = Array.isArray(r.screens) ? r.screens : (FLOW_SCREENS[flowOf(r.id)] || []);
      for (const s of screens) {
        const e = seen.get(s) || { passed: [], failed: [] };
        (r.status === "PASS" ? e.passed : e.failed).push(r.id);
        seen.set(s, e);
      }
    }
  }
  return seen;
}
const workflow = loadWorkflowEvidence(process.env.E2E_WORKFLOW_EVIDENCE);
function finalStatus(id, status, detail) {
  if (status !== "pass") return [status, detail];
  const e = workflow.get(id);
  if (e && e.passed.length && !e.failed.length) return ["pass-workflow", `${detail}; workflow: ${[...new Set(e.passed)].join(", ")}`];
  if (e && e.failed.length) return ["pass-loaded", `${detail}; workflow NOT passing: ${[...new Set(e.failed)].join(", ")}`];
  return ["pass-loaded", `${detail}; no workflow test`];
}

const results = [];
function record(id, module, persona, route, status, detail) {
  results.push({ id, module, persona, route, status, detail: detail || "" });
  console.log(`${id} [${persona}]: ${status}${detail ? " - " + detail : ""}`);
}

async function signIn(context, persona) {
  const page = await context.newPage();
  await page.goto(WEB + "/api/operations/auth/start", { waitUntil: "domcontentloaded" });
  const button = page.locator(`button[data-persona="${persona}"]`);
  await revealAccount(page, button);
  await Promise.all([page.waitForURL(u => u.pathname.startsWith("/workforce"), { timeout: 45000 }), button.click()]);
  await page.close();
}

async function loadScreen(context, screen, persona, route) {
  const page = await context.newPage();
  const apiResponses = [];
  let operationsLogoutStatus = null;
  page.on("response", async response => {
    const url = new URL(response.url());
    if (url.origin === WEB && url.pathname === "/api/operations/auth/logout" && response.request().method() === "POST") {
      operationsLogoutStatus = response.status();
    }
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
    if (screen.id === "G-S07") {
      const cookieRemains = (await context.cookies(WEB)).some(cookie => cookie.name === "__Host-synq_ops_access");
      const session = await context.request.get(WEB + "/api/operations/auth/verified-session");
      if (operationsLogoutStatus !== 200 || cookieRemains || session.status() !== 401)
        return ["fail", "Operations sign-out, browser cookie removal, or signed-out refusal was unconfirmed"];
    }
    const refused = apiResponses.filter(r => r.code === "module_not_authorized");
    if (refused.length) return ["off", `module_not_authorized: ${[...new Set(refused.map(r => r.path))].slice(0, 3).join(", ")}`];
    const service = governedServices[screen.module];
    if (service && runningServices && !runningServices.has(service)) return ["off", service + " is absent from the running Compose services"];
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
  const totals = { "pass-workflow": 0, "pass-loaded": 0, off: 0, fail: 0, screens: results.length };
  for (const r of results) totals[r.status] += 1;
  const byModule = {};
  for (const r of results) { (byModule[r.module] ||= { "pass-workflow": 0, "pass-loaded": 0, off: 0, fail: 0 })[r.status] += 1; }
  fs.writeFileSync(path.join(OUT, "every-screen.json"), JSON.stringify({ generatedAt: new Date().toISOString(), synthetic: true, totals, byModule, results }, null, 2));
  let md = `# Every screen status (SYNTHETIC stack)\n\npass-workflow ${totals["pass-workflow"]} | pass-loaded ${totals["pass-loaded"]} | off ${totals.off} | fail ${totals.fail} | screens ${totals.screens}\n\nOnly "pass-workflow" means a browser workflow test drove the screen. "pass-loaded" means it rendered and nothing more: it is not evidence the screen is wired. "off" means a gated or unconfigured module refused, as designed. None of these is acceptance.\n\n| Screen | Module | Persona | Status | Detail |\n|---|---|---|---|---|\n`;
  for (const r of results) md += `| ${r.id} | ${r.module} | ${r.persona} | ${r.status} | ${r.detail.replace(/\|/g, "\\|")} |\n`;
  fs.writeFileSync(path.join(OUT, "every-screen.md"), md);
  console.log(`SUMMARY pass-workflow=${totals["pass-workflow"]} pass-loaded=${totals["pass-loaded"]} off=${totals.off} fail=${totals.fail} screens=${totals.screens}`);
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
    // The session-lock workstation signs out this browser. Give it its own real sign-in.
    const contextKey = screen.id === "G-S07" ? screen.id : persona;
    let context = contexts.get(contextKey);
    if (!context) {
      context = await browser.newContext({ ignoreHTTPSErrors: true, locale: "en-CA" });
      try { await signIn(context, persona); contexts.set(contextKey, context); }
      catch (e) { record(screen.id, screen.module, persona, route, "fail", "sign-in failed: " + String(e.message).split("\n")[0].slice(0, 160)); await context.close(); continue; }
    }
    const [status, detail] = finalStatus(screen.id, ...(await loadScreen(context, screen, persona, route)));
    record(screen.id, screen.module, persona, route, status, detail);
  }
  for (const context of contexts.values()) await context.close();
  await browser.close();
  const totals = report();
  process.exitCode = totals.fail && !process.argv.includes("--report-only") ? 1 : 0;
})().catch(e => { console.error(e); process.exit(2); });

}
