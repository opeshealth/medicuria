#!/usr/bin/env node
// SYNTHETIC-DATA ONLY navigation runner for M26 Diet and kitchen. Since 13 Dec 2026 the dietitian (R34) sees only the drawn job menu
// (role-nav.json drawn.R34: Patients and diets, Diet orders, ... under /workforce/nutrition/<words>?role=diet, drawing 18), with no
// breadcrumbs and no catalogue "Support services > Catering and diets" group, so this runner walks that drawn sidebar through
// tests/helpers/drawn-module-nav.cjs instead of the retired /workforce/clinical/M26-Sxx catalogue screens.
// Cases: sidebar click, deep link, refresh, back/forward, locale, skip link, signed-out session, unsigned visitor, another role
// refused (scheduler: no m26 grant), 375px. Each case reports exactly one of PASS, NOT_VERIFIED, BROKEN or BLOCKED.
// No clinical, security or acceptance claim is made. No patient data is put in URLs or logs. Env as tests/helpers/drawn-module-nav.cjs.
// The --lang argument of the older runner is accepted and ignored: both languages always run.
require("./helpers/drawn-module-nav.cjs").run({
  module: "M26", out: "e2e-nav-m26-results",
  api: "/api/nutrition/proxy/worklist?page=0&size=1", deniedPersona: "scheduler",
  roles: [{ role: "R34", persona: "dietitian", screens: false,
    items: ["Patients and diets", "Diet orders", "Meal production", "Meal delivery", "Meal substitutions", "Kitchen incidents"] }],
}).catch(e => { console.error(e); process.exit(2); });
