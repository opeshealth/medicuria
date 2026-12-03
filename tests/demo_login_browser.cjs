#!/usr/bin/env node
// SYNTHETIC-DATA ONLY. Drives real Chrome through the login page against deploy/synthetic (compose.yaml + compose.e2e.yaml): every demo card signs in through the
// real OIDC flow as its own persona, lands on that role's home and is refused outside its grants.
// Env: PLAYWRIGHT_CORE_PATH, CHROME_PATH, MEDICURIA_SYNTHETIC_WEB_PORT (13443), MEDICURIA_SYNTHETIC_OIDC_PORT (13444), COMPOSE_PROJECT_NAME, E2E_OUT.
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");
const { revealAccount } = require("../deploy/synthetic/e2e/reveal-account.cjs");

const WEB_PORT = process.env.MEDICURIA_SYNTHETIC_WEB_PORT || "13443";
const OIDC_PORT = process.env.MEDICURIA_SYNTHETIC_OIDC_PORT || "13444";
const WEB = `https://web-synthetic.test:${WEB_PORT}`;
const OUT = process.env.E2E_OUT || path.join(process.cwd(), "e2e-synthetic-results");
fs.mkdirSync(OUT, { recursive: true });

const ROLES = { doctor: "clinician", nurse: "marnurse", patient: "patient", pharmacist: "pharmacist", "lab-technician": "labtech", radiographer: "imagingtech", receptionist: "registrar",
  "ward-manager": "wardmanager", accountant: "billing", "hr-manager": "hrmanager", procurement: "procurement", stores: "storekeeper", facilities: "facilities", driver: "driver",
  dietitian: "dietitian", mortuary: "mortuary", "it-admin": "itadmin", auditor: "auditor" };
const HOME = { doctor: "/workforce/clinical/M05-S01", nurse: "/workforce/clinical/M09-S01", patient: "/portal/patient", pharmacist: "/workforce/clinical/M13-S01", "lab-technician": "/workforce/clinical/M11-S01",
  radiographer: "/workforce/clinical/M12-S01", receptionist: "/workforce/clinical/M01-S01", "ward-manager": "/workforce/clinical/M04-S01", accountant: "/workforce/revenue/billing", "hr-manager": "/workforce/clinical/M24-S01",
  procurement: "/workforce/operations/M21", stores: "/workforce/operations/M22", facilities: "/workforce/operations/M23", driver: "/workforce/operations/M25", dietitian: "/workforce/clinical/M26-S01",
  mortuary: "/workforce/clinical/M27-S01", "it-admin": "/workforce/clinical/M40-S01", auditor: "/workforce/clinical/M34-S01" };

const personaFile = execFileSync("docker", ["compose", "-f", "deploy/synthetic/compose.yaml", "-f", "deploy/synthetic/compose.e2e.yaml", "exec", "-T", "oidc-issuer", "cat", "/run/medicuria/personas.txt"], { encoding: "utf8" });
const subs = Object.fromEntries(personaFile.trim().split("\n").map(l => { const f = l.split("|"); return [f[0], f[2]]; }));
const labels = Object.fromEntries(personaFile.trim().split("\n").map(l => { const f = l.split("|"); return [f[0], f[1]]; }));
const claims = jwt => JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString("utf8"));

let failed = 0;
const check = (name, ok, detail = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? " - " + detail : ""}`); if (!ok) failed++; };

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH,
    args: [`--host-resolver-rules=MAP web-synthetic.test 127.0.0.1:${WEB_PORT}, MAP oidc-synthetic.test 127.0.0.1:${OIDC_PORT}`, "--no-sandbox"] });

  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(WEB + "/", { waitUntil: "domcontentloaded" });
  check("/ goes to /login", new URL(page.url()).pathname === "/login", page.url());
  check("demo banner shown", /Demo environment, synthetic data only/.test(await page.locator('[data-testid="demo-banner"]').innerText()));
  check("18 role cards", (await page.locator("button[data-demo-role]").count()) === 18);
  check("no password input", (await page.locator('input[type="password"]').count()) === 0);
  await page.screenshot({ path: path.join(OUT, "login-desktop.png"), fullPage: true });
  await page.setViewportSize({ width: 320, height: 800 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check("no horizontal scroll at 320px", overflow <= 0, String(overflow));
  await page.screenshot({ path: path.join(OUT, "login-320.png"), fullPage: true });
  await page.goto(WEB + "/login?lang=fr", { waitUntil: "domcontentloaded" });
  check("French page", (await page.locator("main").getAttribute("lang")) === "fr" && /synthétiques/.test(await page.locator('[data-testid="demo-banner"]').innerText()));
  await page.screenshot({ path: path.join(OUT, "login-fr-320.png"), fullPage: true });
  await ctx.close();

  for (const [role, persona] of Object.entries(ROLES)) {
    const c = await browser.newContext({ ignoreHTTPSErrors: true });
    const p = await c.newPage();
    try {
      await p.goto(WEB + "/login", { waitUntil: "domcontentloaded" });
      const card = await revealAccount(p, p.locator(`button[data-demo-role="${role}"]`));
      await Promise.all([p.waitForURL(u => u.origin === WEB && u.pathname === HOME[role], { timeout: 30000, waitUntil: "domcontentloaded" }), card.click()]);
      const cookies = await c.cookies();
      const ops = cookies.find(x => x.name === "__Host-synq_ops_access");
      const tx = cookies.find(x => x.name === "__Host-synq_ops_oauth_state" || x.name === "__Host-synq_ops_demo_role");
      check(`${role}: landed on ${HOME[role]}`, new URL(p.url()).pathname === HOME[role]);
      check(`${role}: flow cookies cleared`, !tx);
      const probe = await p.evaluate(async () => (await fetch("/api/operations/proxy/M21/items", { headers: { Accept: "application/json" } })).status);
      if (role === "patient") {
        const pat = cookies.find(x => x.name === "__Host-synq_demo_patient");
        const cl = claims(pat.value);
        check("patient: portal-audience token only", cl.sub === subs.patient && JSON.stringify(cl.aud) === '["medicuria-synthetic-portal"]' && JSON.stringify(cl.medicuria_permissions) === '["patient.self"]');
        check("patient: no staff session", !ops);
        check("patient: staff API refused", probe === 401, String(probe));
        check("patient: portal mounted", (await p.locator("#pp-h").count()) === 0);
      } else {
        const cl = claims(ops.value);
        check(`${role}: signed in as ${persona}`, cl.sub === subs[persona]);
        await p.getByText(labels[persona], { exact: true }).first().waitFor({ timeout: 15000 }).catch(() => {});
        const shown = await p.locator("body").innerText();
        check(`${role}: shell shows role name, not raw id`, shown.includes(labels[persona]) && !shown.includes(cl.sub.slice(0, 8)), labels[persona]);
        // Procurement holds m21:read; every other role must be refused by token exchange or by operations-core.
        check(`${role}: M21 procurement API ${role === "procurement" ? "allowed" : "refused"}`, role === "procurement" ? probe === 200 : probe === 403, String(probe));
      }
    } catch (e) { check(`${role}: sign-in`, false, String(e.message).slice(0, 200)); }
    await c.close();
  }

  const c = await browser.newContext({ ignoreHTTPSErrors: true });
  const p = await c.newPage();
  await p.goto(WEB + "/login", { waitUntil: "domcontentloaded" });
  const unknown = await p.evaluate(async () => (await fetch("/api/operations/auth/demo-start", { method: "POST", body: new URLSearchParams({ role: "superuser" }) })).status);
  check("unknown role refused", unknown === 400, String(unknown));
  // Sent through the browser (same host mapping as every other step); Origin is forbidden to page code, so the route sets it.
  await p.route("**/api/operations/auth/demo-start", route => route.continue({ headers: { ...route.request().headers(), origin: "https://evil.example" } }));
  const cross = await p.evaluate(async () => (await fetch("/api/operations/auth/demo-start", { method: "POST", body: new URLSearchParams({ role: "doctor" }), redirect: "manual" })).status);
  await p.unroute("**/api/operations/auth/demo-start");
  check("cross-origin demo start refused", cross === 403, String(cross));
  await browser.close();
  console.log(failed ? `FAILED: ${failed}` : "ALL PASS");
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
