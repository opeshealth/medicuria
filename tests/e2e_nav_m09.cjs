#!/usr/bin/env node
// SYNTHETIC-DATA ONLY navigation runner for M09 Medication administration (GATED BUILD, Issue #71). Since 13 Dec 2026 staff see the
// drawn job menus (role-nav.json drawn.<role>; no breadcrumbs, undrawn pages hidden), so this runner walks the drawn nurse (R06) item
// "Medication round" (M09-S01..S05) and opens every M09 screen by address under it, instead of the older catalogue sidebar.
// Same cases as before: sidebar click, deep link, refresh, back/forward, locale, skip link, signed-out session, unsigned visitor, 375px;
// plus another role refused (was NOT_VERIFIED). The worklist case now asks the dose-administration BFF instead of assuming the gate is
// closed: the synthetic e2e stack sets MEDICURIA_M09_ENABLED and the CI-only reference SYNTHETIC-CI-NOT-AUTHORIZED (compose.e2e.yaml).
// Each case reports exactly one of PASS, NOT_VERIFIED, BROKEN or BLOCKED. No clinical, security or acceptance claim is made.
// No patient data is put in URLs or logs. Env as tests/helpers/drawn-module-nav.cjs.
const WORKLIST = "/api/dose-administration/proxy/worklist?page=0";
require("./helpers/drawn-module-nav.cjs").run({
  module: "M09", out: "e2e-nav-m09-results",
  api: WORKLIST, deniedPersona: "cashier",
  roles: [{ role: "R06", persona: "marnurse", items: ["Medication round"], screens: true }],
  async extra({ browser, check, Blocked, NotVerified, WEB, signIn }) {
    for (const lang of ["en", "fr"]) {
      const ctx = await browser.newContext({ ignoreHTTPSErrors: true, locale: lang === "fr" ? "fr-FR" : "en-CA" });
      const page = await ctx.newPage();
      await check("M09-S01", lang, "worklist>record>save>return", async () => {
        await signIn(page, "marnurse");
        await page.goto(WEB + "/workforce", { waitUntil: "domcontentloaded" });
        const r = await page.evaluate(async u => { const x = await fetch(u, { headers: { Accept: "application/json" }, cache: "no-store" }); return { status: x.status, text: (await x.text()).slice(0, 400) }; }, WORKLIST);
        if (r.status === 503 && r.text.includes("module_not_authorized")) throw new Blocked("the dose-administration BFF answers 503 module_not_authorized: the Issue #71 gate is closed in this stack");
        if (r.status !== 200) { const code = (/"code"\s*:\s*"([a-z_]{1,60})"/.exec(r.text) || [])[1] || "no code"; throw new Error("the medication worklist read returned HTTP " + r.status + " (" + code + ")"); }
        throw new NotVerified("the worklist reads (HTTP 200); recording a dose needs a seeded synthetic prescription, a witness and the screen's record controls, which this runner does not drive");
      });
      await ctx.close();
    }
  },
}).catch(e => { console.error(e); process.exit(2); });
