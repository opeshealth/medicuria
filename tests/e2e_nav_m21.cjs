#!/usr/bin/env node
// SYNTHETIC-DATA ONLY navigation runner for M21 Procurement and suppliers. The procurement officer (R28) sees the drawn stock-office menu
// (7-stock-office.html, role-nav.json drawn.R28), so this runner walks its buying pages instead of the older catalogue group > module >
// screen sidebar with breadcrumbs, and signs in through the login page's closed "Choose a job" section as a person does.
// Same cases as before: sidebar click, deep link, refresh, back/forward, locale, skip link, signed-out session, unsigned visitor, another
// role refused, 375px; every catalogue screen by address; and the record journey (create, read back, reload, open, close, submit, and the
// maker may not approve their own requisition). Each case is PASS, NOT_VERIFIED, BROKEN or BLOCKED; one that could not run is never a PASS.
// No clinical, security or acceptance claim is made. Env as tests/helpers/drawn-module-nav.cjs.
const { recordJourneys } = require("./helpers/operations-record-journey.cjs");
const detailButton = (page, name) => page.locator('section[aria-labelledby="record-detail-heading"] button', { hasText: name }).first();

require("./helpers/drawn-module-nav.cjs").run({
  module: "M21", out: "e2e-nav-m21-results",
  api: "/api/operations/proxy/M21/items?limit=50", deniedPersona: "registrar", // holds no m21 right
  roles: [{ role: "R28", persona: "procurement", screens: true,
    items: ["Purchase requisitions", "Quotations", "Purchase orders", "Receiving queue", "Invoice matching", "Suppliers"] }],
  extra: recordJourneys({
    module: "M21", persona: "procurement",
    create: { "M21-S01": "REQUISITION", "M21-S02": "REQUISITION", "M21-S06": "SUPPLIER" },
    after: {
      async "M21-S02"({ page, created, title, lang, shared, readBack, Blocked, NotVerified }) {
        const submit = detailButton(page, /^(Submit|Soumettre)/i);
        await submit.waitFor({ timeout: 10000 }).catch(() => { throw new Error("Submit is not offered on a draft requisition"); });
        const [res] = await Promise.all([page.waitForResponse(r => r.url().includes(`/M21/items/${created.id}/transitions`), { timeout: 20000 }), submit.click()]);
        const body = ((await res.text().catch(() => "")) || "").slice(0, 80);
        if (res.status() === 403 && body.includes("required_business_field_missing")) throw new NotVerified("created, read back and opened; Submit asks for the supplier, cost centre and code fields, which are not seeded");
        if (res.status() === 403) throw new Blocked(`Submit refused (403 ${body})`);
        if (res.status() >= 300) throw new Error(`Submit answered ${res.status()}`);
        const after = (await readBack(page)).find(r => r.id === created.id);
        if (!after || after.status === created.status || after.version <= created.version) throw new Error("the submitted status and version were not read back");
        shared[lang] = title;
      },
    },
    alone: {
      async "M21-S03"({ page, screen, lang, shared, openRecord, closeRecord }) {
        if (!shared[lang]) return;
        await openRecord(page, shared[lang]);
        const approve = detailButton(page, /^(Approve|Approuver)/i);
        if (await approve.count() && await approve.isEnabled()) {
          const [res] = await Promise.all([page.waitForResponse(r => r.url().includes("/transitions"), { timeout: 20000 }), approve.click()]);
          if (res.status() < 300) throw new Error("the maker approved their own requisition");
        }
        await closeRecord(page, screen);
      },
    },
    blocked: {
      "M21-S03": "approval needs the approver's own session on a submitted requisition; not walked here",
      "M21-S04": "needs an approved requisition; none is seeded",
      "M21-S05": "needs an ordered requisition; none is seeded",
    },
  }),
}).catch(e => { console.error(e); process.exit(2); });
