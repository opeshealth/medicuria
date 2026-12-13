#!/usr/bin/env node
// SYNTHETIC-DATA ONLY navigation runner for the pharmacist (R11). Since 13 Dec 2026 the pharmacist sees only the drawn pages
// (5-pharmacy.html, owner: "a total swap"), so this runner walks the drawn sidebar instead of the older M13 workbench screens.
// Same cases as before: sidebar click, deep link, refresh, back/forward, locale, skip link, worklist > side panel, signed out,
// unsigned, another role refused, 375px. Env as e2e_nav_drawn.cjs.
require("./e2e_nav_drawn.cjs").run({
  module: "M13", role: "R11", persona: "pharmacist", deniedPersona: "registrar", out: "e2e-nav-m13-results",
  api: "/api/pharmacy/proxy/queue", marker: "[data-pharmacy-page]",
  rowAction: { en: /^(Dispense|Check|Hand over)$/, fr: /^(Dispenser|Contrôler|Remettre)$/ },
}).catch(e => { console.error(e); process.exit(2); });
