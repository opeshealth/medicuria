#!/usr/bin/env node
// SYNTHETIC-DATA ONLY navigation runner for M27 Mortuary. Since 13 Dec 2026 the mortuary attendant (R36) sees only the drawn job menu
// (role-nav.json drawn.R36, drawing 16): Mortuary register, Mortuary intake, Storage and custody transfer, Release review, Handover
// record, each on its catalogue address /workforce/mortuary/<words> showing the drawn register (components/drawn-support/register),
// the older workstation one step away at ?classic=1. No breadcrumbs. This runner walks that drawn sidebar through
// tests/helpers/drawn-module-nav.cjs (sidebar click, deep link, refresh, back/forward, locale, skip link, signed out, unsigned, another
// role refused, 375px, and every M27 screen opened by address), then the register read and the refused intake on the working screen.
// Each case reports exactly one of PASS, NOT_VERIFIED, BROKEN or BLOCKED. Nothing here is legal, clinical, security or production
// acceptance. No decedent or case identifier is written to the log or the summary.
// Env as tests/helpers/drawn-module-nav.cjs.
const PERSONA = "mortuary"; // SYNTHETIC mortuary attendant: m27:read,m27:identify,m27:store,m27:transfer (deploy/synthetic/init/secrets.sh)
const CASES = "/api/operations/proxy/M27/cases?limit=100";

require("./helpers/drawn-module-nav.cjs").run({
  module: "M27", out: "nav-m27-results",
  api: CASES, deniedPersona: "driver", // operations persona with no m27 grant
  // The shell hides a drawn item whose pages the session may not open, so each item is walked by a persona holding its grant
  // (all map to R36 in role-nav.json): the attendant has no m27:intake, m27:review or m27:handover.
  roles: [{ role: "R36", persona: PERSONA, screens: true, items: ["Mortuary register", "Storage and custody transfer"] },
    { role: "R36", persona: "mortuaryintake", items: ["Mortuary intake"] },
    { role: "R36", persona: "mortuaryreviewer", items: ["Release review"] },
    { role: "R36", persona: "mortuaryhandover", items: ["Handover record"] }],
  async extra({ browser, check, Blocked, WEB, signIn }) {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, locale: "en-CA" });
    const page = await ctx.newPage();
    try {
      await signIn(page, PERSONA);
      await check("M27-S01", "en", "register read through the BFF", async () => {
        await page.goto(WEB + "/workforce/mortuary/mortuary-register", { waitUntil: "domcontentloaded" });
        const r = await page.evaluate(async u => (await fetch(u, { headers: { Accept: "application/json" }, cache: "no-store" })).status, CASES);
        if (r !== 200) throw new Error("register read answered HTTP " + r);
      });
      await check("M27-S02", "en", "intake save is refused for a role without m27:intake", async () => {
        await page.goto(WEB + "/workforce/mortuary/mortuary-intake?classic=1", { waitUntil: "domcontentloaded" });
        const main = page.locator("[aria-labelledby='mortuary-workstation']");
        await main.waitFor({ timeout: 15000 }).catch(() => { throw new Blocked("the working intake screen (?classic=1) did not render"); });
        const inputs = main.locator("form input");
        await inputs.first().waitFor({ timeout: 10000 }).catch(() => {});
        const n = await inputs.count();
        // The rule itself is the server's, so the same save is always sent directly: it must answer 403.
        {
          const status = await page.evaluate(async () => {
            const csrf = (document.cookie.split("; ").find(c => c.startsWith("__Host-synq_ops_csrf=")) || "").split("=").slice(1).join("=");
            const id = crypto.randomUUID();
            const r = await fetch("/api/operations/proxy/M27/cases", { method: "POST", cache: "no-store",
              headers: { "Content-Type": "application/json", "x-synq-ops-csrf": csrf, "Idempotency-Key": id },
              body: JSON.stringify({ commandId: id, decedentRef: "00000000-0000-4000-8000-0000000000a1", receivingStaffId: "00000000-0000-4000-8000-0000000000a2",
                intakeRef: "INTAKE-SYN-1", deathRef: "DEATH-SYN-1", authorizationRef: "INTAKE-AUTH-SYN-1", originatingUnitRef: "SYN-UNIT", belongingsSealRef: "SEAL-SYN-1" }) });
            return r.status;
          });
          if (status !== 403) throw new Error("a direct intake save by a persona without m27:intake answered HTTP " + status + ", expected 403");
        }
        if (!n) return; // the page offers no intake form to a person without the right
        // Decedent and receiving officer are chosen from lists this person cannot read, so the form cannot be completed: it must say so and send nothing.
        const codes = { intakeRef: "INCOMING-SYN-1", deathRef: "DEATH-SYN-1", originatingUnitRef: "SYN-UNIT", authorizationRef: "INTAKE-AUTH-SYN-1", belongingsSealRef: "SEAL-SYN-1" };
        for (const [name, value] of Object.entries(codes)) {
          const input = main.locator(`form input[name="${name}"]`);
          if (await input.count()) await input.fill(value);
        }
        const posted = page.waitForResponse(x => x.url().endsWith("/api/operations/proxy/M27/cases") && x.request().method() === "POST", { timeout: 8000 }).catch(() => null);
        await main.getByRole("button", { name: "Record independently verified intake" }).click();
        const res = await posted;
        if (!res) {
          if (!(await main.locator("form [role=alert]").count())) throw new Error("the intake form sent nothing and gave no reason");
          return;
        }
        if (res.status() === 200 || res.status() === 201) throw new Error("intake accepted for a persona without m27:intake");
      });
    } finally { await ctx.close(); }
  },
}).catch(e => { console.error(e); process.exit(2); });
