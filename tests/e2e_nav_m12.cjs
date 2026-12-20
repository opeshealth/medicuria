#!/usr/bin/env node
// SYNTHETIC-DATA ONLY navigation runner for M12 Imaging and radiology. Since 13 Dec 2026 imaging staff see only the drawn imaging pages
// (8-imaging.html, /workforce/radiology/<words>, role-nav.json drawn.R18), so this runner walks the radiographer's drawn sidebar instead of
// the older M12 workbench screens, which no drawn menu opens. Same cases as before: sidebar click, deep link, refresh, back/forward, locale,
// skip link, worklist (arrival queue), signed-out session, unsigned visitor, another role refused, 375px. The older "worklist > record >
// save > return" case becomes the scoped worklist case below: the drawn queue has no side dialog (the row's form opens in the page's aside),
// so it selects the first row and checks the aside names it; it reports BLOCKED when no synthetic imaging order is fed.
// Each case reports PASS, NOT_VERIFIED, BROKEN or BLOCKED; a case that could not run is never a PASS. Env as e2e_nav_drawn.cjs.
require("./e2e_nav_drawn.cjs").run({
  module: "M12", role: "R18", persona: "imagingtech", deniedPersona: "registrar", out: "e2e-nav-m12-results",
  api: "/api/imaging/proxy/worklists/requests", marker: "div.dw-8",
  rowAction: { en: /^Check in$/, fr: /^Enregistrer l'arrivée$/ },
  worklist: async (page, lang, { pageGet, Blocked, assertDrawn }) => {
    await page.goto("/workforce/radiology/arrival-queue".replace(/^/, new URL(page.url()).origin), { waitUntil: "domcontentloaded" });
    const res = await pageGet(page, "/api/imaging/proxy/worklists/requests");
    if (res.status !== 200) throw new Blocked("imaging worklist unavailable: HTTP " + res.status);
    await assertDrawn(page, lang);
    const rows = page.locator("div.dw-8 table tbody tr");
    await rows.first().waitFor({ timeout: 8000 }).catch(() => { throw new Blocked("the arrival queue is empty: no synthetic imaging order is fed"); });
    const aside = page.locator("div.dw-8 aside").first();
    if (!(await aside.count())) throw new Error("the drawn queue has no side panel");
    await rows.first().click();
    if (!((await aside.textContent()) || "").trim()) throw new Error("selecting a row left the side panel empty");
    throw new Blocked("arrival queue > side panel works; check-in needs governed configuration and seeded records");
  },
}).catch(e => { console.error(e); process.exit(2); });
