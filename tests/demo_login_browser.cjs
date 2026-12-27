#!/usr/bin/env node
// SYNTHETIC-DATA ONLY. Drives real Chrome through the login page against deploy/synthetic (compose.yaml + compose.e2e.yaml): every demo card signs in through the
// real OIDC flow as its own persona (roles from the sign-in list), lands on that role's home (or its drawn page of its own) and is refused outside its grants.
// Env: PLAYWRIGHT_CORE_PATH, CHROME_PATH, MEDICURIA_SYNTHETIC_WEB_HOST (web-synthetic.test), MEDICURIA_SYNTHETIC_WEB_PORT (13443), MEDICURIA_SYNTHETIC_OIDC_PORT (13444), COMPOSE_PROJECT_NAME, E2E_OUT.
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");
const { revealAccount } = require("../deploy/synthetic/e2e/reveal-account.cjs");

const WEB_PORT = process.env.MEDICURIA_SYNTHETIC_WEB_PORT || "13443";
const OIDC_PORT = process.env.MEDICURIA_SYNTHETIC_OIDC_PORT || "13444";
const WEB_HOST = process.env.MEDICURIA_SYNTHETIC_WEB_HOST || "web-synthetic.test";
const WEB = `https://${WEB_HOST}:${WEB_PORT}`;
const OUT = process.env.E2E_OUT || path.join(process.cwd(), "e2e-synthetic-results");
fs.mkdirSync(OUT, { recursive: true });

// The sign-in page lists every job under its department (owner 2026-12-27); read them from the same list the page renders.
let ROLES = {}, HOME = {};
const personaFile = execFileSync("docker", ["compose", "-f", "deploy/synthetic/compose.yaml", "-f", "deploy/synthetic/compose.e2e.yaml", "exec", "-T", "oidc-issuer", "cat", "/run/medicuria/personas.txt"], { encoding: "utf8" });
const subs = Object.fromEntries(personaFile.trim().split("\n").map(l => { const f = l.split("|"); return [f[0], f[2]]; }));
// The shell shows a plain job title: the SYNTHETIC marker and a leading module code are dropped and the first letter capitalised (apps/web/lib/app-shell/load-shell-state.ts plainName).
const plainName = v => { const n = v.replace(/^SYNTHETIC\s+/i, "").replace(/^M\d{2}\s+/, "").trim() || v; return n.charAt(0).toUpperCase() + n.slice(1); };
const labels = Object.fromEntries(personaFile.trim().split("\n").map(l => { const f = l.split("|"); return [f[0], plainName(f[1])]; }));
const claims = jwt => JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString("utf8"));

let failed = 0;
const check = (name, ok, detail = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? " - " + detail : ""}`); if (!ok) failed++; };

(async () => {
  const { signInDepartments, demoRole } = await import(require("node:url").pathToFileURL(path.join(__dirname, "..", "apps", "web", "lib", "demo-login.mjs")).href);
  const PICKER_ROLES = signInDepartments().flatMap(d => d.roles.map(r => demoRole(r.id)));
  ROLES = Object.fromEntries(PICKER_ROLES.map(r => [r.id, r.persona]));
  // A job whose drawn "My work" is a page of its own (human resources, gate, triage, payroll, programmes, records) is sent on to it by /workforce, so the
  // address before that never commits. A job whose sign-in names My profile (customer service, student doctor, surface technician) opens that page itself. The same rule the server uses names the page; the module's right is the server's to check.
  const web = p => import(require("node:url").pathToFileURL(path.join(__dirname, "..", "apps", "web", "lib", "app-shell", p)).href);
  const { ownHomePage } = await web("own-home.ts"), { profileHome } = await web("role-profile.mjs");
  HOME = Object.fromEntries(PICKER_ROLES.map(r => [r.id, (!r.portal && r.home !== "/workforce/my-profile" && ownHomePage(r.menu, null, profileHome(r.menu) ?? undefined) || r.home).split("?")[0]]));
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH,
    args: [`--host-resolver-rules=MAP ${WEB_HOST} 127.0.0.1:${WEB_PORT}, MAP oidc-synthetic.test 127.0.0.1:${OIDC_PORT}`, "--no-sandbox"] });

  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(WEB + "/", { waitUntil: "domcontentloaded" });
  check("/ goes to /login", new URL(page.url()).pathname === "/login", page.url());
  check("no demo banner", (await page.locator('[data-testid="demo-banner"]').count()) === 0);
  check(Object.keys(ROLES).length + " roles in the sign-in list", (await page.locator("[data-role-picker] button[data-demo-role]").count()) === Object.keys(ROLES).length);
  check("no password input", (await page.locator('input[type="password"]').count()) === 0);
  await page.screenshot({ path: path.join(OUT, "login-desktop.png"), fullPage: true });
  await page.setViewportSize({ width: 320, height: 800 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check("no horizontal scroll at 320px", overflow <= 0, String(overflow));
  await page.screenshot({ path: path.join(OUT, "login-320.png"), fullPage: true });
  await page.goto(WEB + "/login?lang=fr", { waitUntil: "domcontentloaded" });
  check("French page", (await page.locator("main").getAttribute("lang")) === "fr" && /Connexion du personnel/.test(await page.locator("main").innerText()));
  await page.screenshot({ path: path.join(OUT, "login-fr-320.png"), fullPage: true });
  await ctx.close();

  for (const [role, persona] of Object.entries(ROLES)) {
    const c = await browser.newContext({ ignoreHTTPSErrors: true });
    const p = await c.newPage();
    try {
      await p.goto(WEB + "/login", { waitUntil: "domcontentloaded" });
      const job = p.locator('form[data-role-picker] button[data-demo-role="' + role + '"]');
      await revealAccount(p, job);
      await Promise.all([p.waitForURL(u => u.origin === WEB && u.pathname === HOME[role], { timeout: 30000, waitUntil: "domcontentloaded" }), job.click()]);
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
        // Only a role whose token grants m21:read reaches procurement; every other role is refused by token exchange or by operations-core.
        if (Array.isArray(cl.medicuria_permissions)) {
          const allowed = cl.medicuria_permissions.includes("m21:read");
          check(`${role}: M21 procurement API ${allowed ? "allowed" : "refused"}`, allowed ? probe === 200 : probe === 403, String(probe));
        } else check(`${role}: M21 procurement API answered with a decision`, probe === 200 || probe === 403, String(probe));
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
  const cross = await p.evaluate(async () => (await fetch("/api/operations/auth/demo-start", { method: "POST", body: new URLSearchParams({ role: "job-doctor" }), redirect: "manual" })).status);
  await p.unroute("**/api/operations/auth/demo-start");
  check("cross-origin demo start refused", cross === 403, String(cross));
  await browser.close();
  console.log(failed ? `FAILED: ${failed}` : "ALL PASS");
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
