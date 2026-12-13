#!/usr/bin/env node
// SYNTHETIC-DATA ONLY navigation runner for the laboratory (R15). Since 13 Dec 2026 the laboratory sees only the drawn pages
// (6-laboratory.html, owner: "a total swap"), so this runner walks the drawn sidebar instead of the older M11 workbench screens.
// Same cases as before: sidebar click, deep link, refresh, back/forward, locale, skip link, worklist > side panel, signed out,
// unsigned, another role refused, 375px. Env as e2e_nav_drawn.cjs.
require("./e2e_nav_drawn.cjs").run({
  module: "M11", role: "R15", persona: "labtech", deniedPersona: "registrar", out: "e2e-nav-m11-results",
  api: "/api/lab/proxy/orders", marker: "section[data-lab-page]",
  rowAction: { en: /^(Accept|Collect|Collect again|Receive)$/, fr: /^(Accepter|Prélever|Prélever à nouveau|Réceptionner)$/ },
}).catch(e => { console.error(e); process.exit(2); });
