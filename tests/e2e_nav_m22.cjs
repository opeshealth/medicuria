#!/usr/bin/env node
// SYNTHETIC-DATA ONLY navigation runner for M22 Stores. The storekeeper (R29) sees the drawn stock-office menu (7-stock-office.html,
// role-nav.json drawn.R29), so this runner walks its pages instead of the older catalogue group > module > screen sidebar with breadcrumbs,
// and signs in through the login page's closed "Choose a job" section as a person does.
// Same cases as before: sidebar click, deep link, refresh, back/forward, locale, skip link, signed-out session, unsigned visitor, another
// role refused, 375px; every catalogue screen by address; and the record journey (create, read back, reload, open, close).
// Each case is PASS, NOT_VERIFIED, BROKEN or BLOCKED; one that could not run is never a PASS.
// No clinical, security or acceptance claim is made. Env as tests/helpers/drawn-module-nav.cjs.
const { recordJourneys } = require("./helpers/operations-record-journey.cjs");

require("./helpers/drawn-module-nav.cjs").run({
  module: "M22", out: "e2e-nav-m22-results",
  // The registrar may ask the stores for something (m22:request) today, so the refused role is one without any m22 right.
  api: "/api/operations/proxy/M22/items?limit=50", deniedPersona: "insuranceclerk",
  roles: [{ role: "R29", persona: "storekeeper", screens: true,
    items: ["Items", "Receiving queue", "Request queue", "Transfers", "Returns", "Stock counts", "Adjustments"] }],
  extra: recordJourneys({
    module: "M22", persona: "storekeeper",
    create: { "M22-S01": "STOCK_ITEM", "M22-S02": "STOCK_ITEM", "M22-S03": "STOCK_REQUEST" },
    prepare: { STOCK_ITEM: panel => panel.locator('select[name="stockClass"]').selectOption("GENERAL_SUPPLIES") },
    blocked: {
      "M22-S04": "needs an available or issued stock item; none is seeded",
      "M22-S05": "needs an available stock item and the right to adjust, which the storekeeper does not hold",
    },
  }),
}).catch(e => { console.error(e); process.exit(2); });
