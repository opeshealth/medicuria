# Pages 1 and 2: sources

> **Before a reprint, check every claim again.** Written in December 2026. Some sources named here were removed since: the first specification (`docs/authority/`), `docs/program/STATUS.md`, `docs/certification/STANDARDS_MAP.md`, `docs/deployment-manager/USER_SPECIFICATION.md` and the old laboratory, theatre and blood bank workbenches. A count of screens from the first specification must not be used.

Files: `index.en.html`, `index.fr.html` (same markup, one language each). The HTML also carries a source comment next to each fact.

## Facts used

| Claim in the brochure | Source in the repo |
| --- | --- |
| Tagline "Africa medical intelligence synchronized" | `README.md` line 3. The French line ("L'intelligence médicale de l'Afrique, synchronisée") is an editorial adaptation, not repo text. |
| Hospital information system for on-premises use in Africa; registration, triage, clinical records, nursing, pharmacy, laboratory, billing and hospital operations in role-based workspaces; bilingual web application | `README.md` line 5 |
| 40 modules | `registers/canonical-modules.json`: `module_register` holds 40 entries (M01 to M40); `docs/program/STATUS.md` ("40 modules and 261 screens") |
| 261 screens, each in English and French | `registers/canonical-screens.json`: `screens` holds 261 entries, none with an empty `en` or `fr` name; `docs/program/STATUS.md` ("261 routes in each of two languages") |
| Runs on the hospital's own servers ("On site") | `README.md` line 5 ("on-premises use") |
| Keeps working when the network drops, with a secure local queue | `docs/authority/MEDICURIA_Platform_Architecture_v2.1.md` section 12 (offline and hospital-local deployment); `docs/program/STATUS.md` (staff mobile app has offline queue and sync views). Worded "built to keep working", not as a tested claim. |
| Every desk of the hospital in role-based workspaces, from registration to billing; each role opens a workspace built for its work | `README.md` line 5; role titles in `apps/web/components/app-shell/AppShell.tsx` (`STAFF_TITLE_FR`) |
| Facility patient records kept separate | Allowed fact in `BRIEF.md`; tenant and facility scoping in `AGENTS.md` ("patient/tenant scoping") |
| Deployment manager helps plan the installation and checks signed offline packages | `README.md` "What can I run?" row for the Enterprise Deployment Manager; `docs/deployment-manager/README.md` |
| "In engineering acceptance and not certified" | `README.md` "What can I run?" (hospital production release denied; 0 of 40 modules independently accepted) |
| Website `medicuria.com` | `README.md` line 5 |

## Cover illustration (drawn, not a photograph)

Flat HTML/CSS drawing of the triage station home. Structure from `apps/web/components/app-shell/AppShell.tsx` (header with hospital name, patient search, EN/FR, online state, bell, signed-in role; left rail of work areas) and `apps/web/components/dashboards/triage/TriageDashboard.tsx`. Labels are the product's own text from `apps/web/lib/dashboards/triage.mjs` (`TRIAGE_TEXT`, English and French): title, subtitle, "Register emergency arrival", "Start triage assessment", the four figure tiles, queue columns, stage names, "Safety hold". Work-area names from `apps/web/lib/app-shell/catalog.json`. Everything in it is synthetic: "Example Hospital", the five patient names, times, waits and counts. Captioned "Illustration with synthetic data" / "Illustration avec données synthétiques".

## Editorial text (not repo facts)

The three problem cards (paper records, split systems, network drops) and the "who it is for" cards (hospital leaders, clinical teams, ministries of health, partners and IT teams) are plain-language framing for the audience. They contain no statistics, customers or outcome claims.

## Not claimed

No certification, accreditation, approval or clinical validation. The seal is decorative and described nowhere as certifying anything. No customers, prices, dates, phone or email.

## Unverified or to note

- Hospital name in the illustration is invented ("Example Hospital").
- "Facility patient records kept separate" is stated as a design property from the brief and `AGENTS.md`; I did not trace the row-level security code for this page.
- Type (revision 2): body copy 11 pt (`--t-md`), card titles and lead text 14.25 pt (`--t-lg`), labels and small print 9.5 pt (`--t-sm`); only the text inside the cover illustration is 8 pt (`--t-xs`), because it depicts a screen. Measured in Chrome: smallest text outside the illustration is 9.50 pt.
