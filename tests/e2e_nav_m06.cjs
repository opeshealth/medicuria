#!/usr/bin/env node
// SYNTHETIC-DATA ONLY navigation runner for M06 Observations and vitals. Since 13 Dec 2026 staff see the drawn job menus
// (role-nav.json drawn.<role>; no breadcrumbs, undrawn pages hidden), so this runner walks the drawn items that hold M06 pages
// instead of the older catalogue group > module > screen sidebar:
//   - ward nurse (R06): "Vital signs" (M06-S01, S04, S05); the verification pages (S02, S03) are not drawn for nurses and are refused;
//   - doctor (R01): every M06 screen opened by address sits under the drawn "Consultations" item (M06-S01..S04).
// Same cases as before: sidebar click, deep link, refresh, back/forward, locale, skip link, signed-out session, unsigned visitor, 375px;
// plus another role refused (was NOT_VERIFIED). Each case reports exactly one of PASS, NOT_VERIFIED, BROKEN or BLOCKED.
// No clinical, security or acceptance claim is made. No patient data is put in URLs or logs. Env as tests/helpers/drawn-module-nav.cjs.
require("./helpers/drawn-module-nav.cjs").run({
  module: "M06", out: "e2e-nav-m06-results",
  api: "/api/clinical/observation-governance/alerts", deniedPersona: "cashier", deniedStatuses: [401, 403, 404], // a job outside clinical care is told not_found
  roles: [
    { role: "R06", persona: "wardnurse", items: ["Vital signs"], screens: true, refused: ["M06-S02", "M06-S03"] },
    { role: "R01", persona: "clinician", items: ["Consultations"], screens: true },
  ],
  async extra({ record }) {
    for (const lang of ["en", "fr"]) for (const s of ["M06-S01", "M06-S02", "M06-S03", "M06-S04", "M06-S05"])
      record(s, lang, "worklist>record>save>return", "NOT_VERIFIED", "needs a synthetic encounter from the M04 journey and the screen's own record controls; covered for M06-S01 capture only by the shared runner tests/e2e_synthetic_browser.cjs (P03-owned)");
  },
}).catch(e => { console.error(e); process.exit(2); });
