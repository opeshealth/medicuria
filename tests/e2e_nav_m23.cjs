#!/usr/bin/env node
// SYNTHETIC-DATA ONLY navigation runner for M23 Assets and maintenance. The facilities technician (R30) sees the drawn equipment menu
// (drawing 18, role-nav.json drawn.R30), so this runner walks its pages instead of the older catalogue group > module > screen sidebar with
// breadcrumbs, and signs in through the login page's closed "Choose a job" section as a person does.
// Same cases as before: sidebar click, deep link, refresh, back/forward, locale, skip link, signed-out session, unsigned visitor, another
// role refused, 375px; every catalogue screen by address; and the record journey (create, read back, reload, open, close).
// Each case is PASS, NOT_VERIFIED, BROKEN or BLOCKED; one that could not run is never a PASS.
// No clinical, security or acceptance claim is made. Env as tests/helpers/drawn-module-nav.cjs.
const { recordJourneys } = require("./helpers/operations-record-journey.cjs");

require("./helpers/drawn-module-nav.cjs").run({
  module: "M23", out: "e2e-nav-m23-results",
  api: "/api/operations/proxy/M23/items?limit=50", deniedPersona: "registrar", // holds no m23 right
  roles: [{ role: "R30", persona: "facilities", screens: true,
    items: ["Equipment register", "Commissioning", "Work orders", "Maintenance records", "Return to service or retirement"] }],
  extra: recordJourneys({
    module: "M23", persona: "facilities",
    create: { "M23-S01": "ASSET", "M23-S03": "WORK_ORDER" },
    blocked: {
      "M23-S02": "needs a registered asset and the right to commission, which the facilities persona does not hold",
      "M23-S04": "needs an open work order; none is seeded",
      "M23-S05": "needs an asset under maintenance; none is seeded",
    },
  }),
}).catch(e => { console.error(e); process.exit(2); });
