#!/usr/bin/env node
// SYNTHETIC-DATA ONLY navigation runner for M24 Human resources and payroll. Since 13 Dec 2026 the HR manager sees only the drawn HR
// pages (role-nav.json drawn.R31: Waiting for me, Staff, Recruitment, ... under /workforce/hr/...), so this runner walks the drawn
// sidebar through tests/e2e_nav_drawn.cjs instead of the older catalogue M24 screens.
// Same cases as before: sidebar click, deep link, refresh, back/forward, locale, skip link, scoped HR worklist (staff read allowed,
// payroll read refused to the HR manager and allowed to the payroll officer), signed out, unsigned, another role refused, 375px.
// Each case reports exactly one of PASS, NOT_VERIFIED, BROKEN or BLOCKED. No clinical, security or acceptance claim is made.
// No patient or staff data is put in URLs or logs: only page addresses and HTTP statuses. Env as e2e_nav_drawn.cjs.
const errCode = text => { try { return JSON.parse(text).error || ""; } catch { return ""; } };

require("./e2e_nav_drawn.cjs").run({
  module: "M24", role: "R31", failOnBlocked: true, persona: "hrmanager", deniedPersona: "registrar", out: "e2e-nav-m24-results",
  api: "/api/hr/proxy/staff?size=25",
  // The drawn HR frame (components/hr/people/Frame.tsx): <section aria-label="Human resources" lang data-role> around each page.
  marker: 'section[data-role][aria-label="Human resources"], section[data-role][aria-label="Ressources humaines"]',
  async worklist(page, lang, { pageGet, signIn }) {
    // hrmanager holds m24:staff_read, leave_read, leave_decide, roster_read, roster_review (deploy/synthetic/init/secrets.sh).
    for (const read of ["staff?size=25", "rosters?size=25", "leave-requests?size=25"]) {
      const r = await pageGet(page, "/api/hr/proxy/" + read);
      if (r.status !== 200 || !Array.isArray(JSON.parse(r.text).items)) throw new Error(`scoped HR read ${read.split("?")[0]} returned ${r.status} ${errCode(r.text)}`);
    }
    // Payroll is not the HR manager's: refused on the server, then allowed to the payroll officer.
    const denied = await pageGet(page, "/api/hr/proxy/periods?size=25");
    if (denied.status !== 403) throw new Error("HR manager payroll read returned " + denied.status);
    await signIn("payrollofficer");
    const allowed = await pageGet(page, "/api/hr/proxy/periods?size=25");
    if (allowed.status !== 200 || !Array.isArray(JSON.parse(allowed.text).items)) throw new Error("payroll officer payroll read returned " + allowed.status + " " + errCode(allowed.text));
    await signIn("hrmanager");
  },
}).catch(e => { console.error(e); process.exit(2); });
