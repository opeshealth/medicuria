#!/usr/bin/env node
// SYNTHETIC-DATA ONLY navigation evidence for M04 (Encounters, admission and beds), worker w4. Since 13 Dec 2026 staff see the drawn job
// menus (role-nav.json drawn.<role>; no breadcrumbs, undrawn pages hidden), so this runner walks the drawn items of the ward manager (R07,
// persona wardmanager) that hold M04 pages instead of the older catalogue group > module > screen sidebar and breadcrumb:
//   "Inpatients" (M04-S01, S02), "Admissions" (M04-S03), "Bed board" (M04-S04), "Transfers" (M04-S05), "Discharges" (M04-S06, S07);
// every M04 screen is also opened by address under that menu (M04-S08 has no R07 item, so no item is current there).
// Shared cases (tests/helpers/drawn-module-nav.cjs): sidebar click, deep link, refresh, Back/Forward, locale, skip link, signed-out session,
// unsigned visitor, another role refused, 375px. Module journeys below: the BFF refuses a persona without clinical rights, a session that is
// gone, and the worklist row opens the record with its context (no identifier in the URL).
// Each case reports exactly one of PASS, NOT_VERIFIED, BROKEN or BLOCKED. No acceptance is implied.
// Usage: node tests/nav_w4_m04_browser.cjs
// Env as tests/helpers/drawn-module-nav.cjs.
const path = require("node:path");
const { screenEvidenceName } = require("./helpers/screen-evidence-name.cjs");
const drawnNav = require("./helpers/drawn-module-nav.cjs");

const NAV_PERSONA = "wardmanager"; // R07 in role-nav.json personas
const DENIED_PERSONA = "scheduler"; // R09: no clinical audience
const WORKLIST = "/workforce/admissions/encounter-worklist"; // M04-S01
const OVERVIEW = "/workforce/admissions/encounter-overview"; // M04-S02

// The screen's own root: the components mark a section inside main (EncounterWorklist, EncounterCommands, EncounterOverview).
async function realTask(page, id, Broken) {
  if (await page.locator('[data-domain-state="unintegrated"]').count()) throw new Broken(`${id} renders the unintegrated placeholder (HTTP 200 without the task)`);
  await page.locator(`main [data-real-screen-id="${id}"], main[data-real-screen-id="${id}"]`).first().waitFor({ timeout: 15000 })
    .catch(() => { throw new Broken(`${id}: no [data-real-screen-id] rendered in main`); });
}
const shot = (page, OUT, name) => page.screenshot({ path: path.join(OUT, screenEvidenceName(name + ".png")), fullPage: false }).catch(() => {});

drawnNav.run({
  module: "M04", out: "nav-w4-m04-results",
  api: "/api/beds/proxy/encounter-worklist", deniedPersona: DENIED_PERSONA,
  roles: [
    { role: "R07", persona: NAV_PERSONA, items: ["Inpatients", "Admissions", "Bed board", "Transfers", "Discharges"], screens: true },
  ],
  async extra({ browser, check, Blocked, WEB, OUT, signIn }) {
    const Broken = Error;
    // The BFF refuses a persona without clinical rights on the worklist and the bed board.
    await check("M04", "en", "denied persona (BFF)", async () => {
      const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
      const page = await ctx.newPage();
      try {
        await signIn(page, DENIED_PERSONA);
        const seen = [];
        page.on("response", r => { const p = new URL(r.url()).pathname; if (p.startsWith("/api/beds/proxy/")) seen.push(`${p} ${r.status()}`); });
        for (const route of [WORKLIST, "/workforce/admissions/bed-board"]) { await page.goto(WEB + route, { waitUntil: "load" }); await page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => {}); await shot(page, OUT, `M04-denied-${path.basename(route)}`); }
        const direct = await page.evaluate(async () => (await fetch("/api/beds/proxy/encounter-worklist", { cache: "no-store" })).status);
        if (![401, 403].includes(direct)) throw new Broken(`BFF answered ${direct} to the denied persona`);
        const leaked = seen.filter(s => / 2\d\d$/.test(s));
        if (leaked.length) throw new Broken(`BFF answered success to the denied persona: ${leaked.join(", ")}`);
      } finally { await ctx.close(); }
    });
    // A session that is gone: no worklist rows and no successful read.
    await check("M04-S01", "en", "session expired", async () => {
      const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
      const page = await ctx.newPage();
      try {
        await signIn(page, NAV_PERSONA);
        await page.goto(WEB + WORKLIST, { waitUntil: "load" }); await page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => {});
        await ctx.clearCookies();
        const read = page.waitForResponse(r => new URL(r.url()).pathname.startsWith("/api/beds/proxy/encounter-worklist"), { timeout: 20000 });
        await page.reload({ waitUntil: "domcontentloaded" });
        const r = await read.catch(() => null);
        if (r && r.status() >= 200 && r.status() < 300) throw new Broken(`worklist answered ${r.status()} after the session cookies were removed`);
        if (await page.locator("[data-worklist-encounter]").count()) throw new Broken("worklist rows rendered without a session");
        await shot(page, OUT, "M04-S01-expired");
      } finally { await ctx.close(); }
    });
    // Worklist row -> encounter overview with the context carried, no identifier in the URL, Back to the worklist.
    await check("M04-S01>M04-S02", "en", "worklist to record", async () => {
      const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
      const page = await ctx.newPage();
      try {
        await signIn(page, NAV_PERSONA);
        await page.goto(WEB + WORKLIST, { waitUntil: "load" }); await page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => {});
        const row = page.locator("[data-worklist-encounter]").first();
        await row.waitFor({ timeout: 15000 }).catch(() => {});
        if (!(await row.count())) throw new Blocked("no encounter on the M04-S01 worklist in this synthetic run");
        const encounter = await row.getAttribute("data-worklist-encounter");
        // The overview has no box holding the visit's code any more: it reads the visit it was handed, so that read is the proof.
        const carried = page.waitForResponse(r => new URL(r.url()).pathname.toLowerCase().endsWith("/" + encounter.toLowerCase() + "/summary"), { timeout: 20000 }).catch(() => null);
        await Promise.all([page.waitForURL(u => u.pathname === OVERVIEW, { timeout: 15000 }), row.locator(`a[href="${OVERVIEW}"]`).first().click()]);
        await realTask(page, "M04-S02", Broken);
        if (!(await carried)) throw new Broken("encounter context did not carry from the M04-S01 row into M04-S02");
        if (page.url().includes(encounter)) throw new Broken("encounter identifier placed in the URL");
        await page.goBack({ waitUntil: "domcontentloaded" });
        if (new URL(page.url()).pathname !== WORKLIST) throw new Broken("Back from the record did not return to the worklist");
        await realTask(page, "M04-S01", Broken);
      } finally { await ctx.close(); }
    });
  },
}).catch(e => { console.error(e); process.exit(2); });
