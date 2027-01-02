# Pages 5 and 6: claims and sources (revision 2, readable type and clean colour)

> **Before a reprint, check every claim again.** Written in December 2026. Some sources named here were removed since: the first specification (`docs/authority/`), `docs/program/STATUS.md`, `docs/certification/STANDARDS_MAP.md`, `docs/deployment-manager/USER_SPECIFICATION.md` and the old laboratory, theatre and blood bank workbenches. A count of screens from the first specification must not be used.

Paths are relative to the repository root. The same sources appear as HTML comments next to each claim in both HTML files.

## Page 5: running the whole hospital

| Claim | Source |
| --- | --- |
| Medicuria brings billing, pharmacy and hospital operations into the same system as the patient record, in role-based workspaces | `README.md` (opening paragraph) |
| 40 modules and 261 screens (small print) | `registers/canonical-modules.json` (40 entries), `registers/canonical-screens.json` (`screen_register`, 261 entries) |
| Billing and insurance = M19 Billing and cashier (7 screens) + M20 Insurance and claims (6) = 13. Items: charges and invoices, cashier and receipts, refunds and reversals, insurance and claims | modules register; screens M19-S01..S07, M20-S01..S06 |
| Refunds and reversals are separate recorded steps | screen M19-S06; `services/operations-core/db/migration/V120__m19_config_ledger_foundation.sql` (append-only ledger, UPDATE and DELETE forbidden by trigger, entry kinds CHARGE_REVERSAL and REFUND) |
| Pharmacy and stores = M13 Pharmacy dispensing (7) + M21 Procurement and suppliers (6) + M22 Stores (5) = 18 | modules register; screens M13-S01..S07, M21-S01..S06, M22-S01..S05 |
| Stock and expiry: batches in a stock ledger | screen M13-S06 "Medication stock and expiry"; `services/pharmacy-core/db/migration/V002__m13_medication_stock_ledger.sql` |
| People and rostering = M24 Human resources and payroll (6): directory, employment record, roster, attendance and leave review, payroll preparation and approval | modules register; screens M24-S01..S06 |
| Payroll "prepared by one, approved by another" | `services/hr-payroll-core/db/migration/V002__m24_db_bound_maker_checker.sql` (checker must not be the maker or, for payroll runs, the submitter) |
| Facilities and support = M23 Assets and maintenance (5) + M29 Facility configuration (4) + M25 Transport and ambulances (5) + M26 Catering and diets (4) + M27 Mortuary (5) = 23 | modules register; screens M23-S01..S05, M29-S01..S04, M25-S01..S05, M26-S01..S04, M27-S01..S05 |
| Analytics and reports = M28 Operations and analytics (5): operations dashboard, clinical service analytics, financial analytics, report catalogue, export and history | modules register; screens M28-S01..S05 |

## Page 6: trust and resilience

| Claim | Source |
| --- | --- |
| Each role has a fixed list of permitted actions, held on the server; a sign-in cannot grant more | `apps/web/lib/staff-role-capability-policy.mjs` (header: server-owned role/capability ceiling; IdP, browser or roster cannot invent powers); sign-in flow in `apps/web/lib/oidc-*.mjs` |
| The database itself refuses rows from another facility | `ENABLE` and `FORCE ROW LEVEL SECURITY` across `services/*/db/migration`; policy `USING cell_id = session setting AND facility_id = session setting` in `services/pharmacy-core/db/runtime-authority/R001__m13_runtime_authority.sql`; restricted runtime roles (no superuser, no BYPASSRLS) as in `services/audit-core/db/migration/V001__m34_audit_provenance_evidence.sql` |
| Recognising a patient elsewhere does not open their file | `docs/authority/MEDICURIA_Platform_Architecture_v2.1.md` ("Cross-cell patient identity matching does not confer access permission") |
| Refused actions are recorded too | `services/audit-core/db/migration/V001...` (`outcome IN ('SUCCESS','DENIED','ERROR')`) |
| Entries are hash-chained so a gap or an edit can be detected | same file (`previous_sha256`, `event_sha256`, `stream_heads`). Architecture v2.1 notes that hash chains alone do not stop privileged deletion, so the page says "can be detected", not "tamper-proof". |
| (Dropped from the shorter text in this revision: audit holds digests not clinical text, and opening a record is logged. Still true: `services/audit-core` V001 header; `services/clinical-core` V004; `apps/web/lib/audited-patient-disclosure.mjs`.) | |
| Approved actions wait in an encrypted queue on the device and send when the link returns | `packages/offline-device-sdk/src/queue.ts`, `sync.ts`, `crypto.ts` (AES-256-GCM); `apps/web/lib/offline/` |
| Conflicts go to a person | `docs/architecture/decisions/ADR-M38-offline-sync.md` (decisions 3 and 7: no last-writer-wins, conflicts reviewed) |
| Workspaces in English and French; each person chooses | `apps/web/lib/*/i18n.ts` (`Lang = "en" \| "fr"`, stored preference); `registers/canonical-screens.json` (`en`, `fr` per screen) |
| Installed in an isolated cell on the hospital's servers; essential clinical work needs no central service | `README.md` ("on-premises use"); architecture v2.1 section 1 ("Essential clinical operations must not synchronously depend on another cell or a central management plane") |
| "Built toward" IEC 62304, ISO 14971, ISO/IEC 27001 technical controls, OWASP ASVS, WCAG 2.2 AA; none assessed; no certification | `docs/certification/STANDARDS_MAP.md` (certification-readiness map; its opening paragraph says nothing in the repo constitutes conformity or certification) |

The facility-wall diagram is a simplified flat illustration, not a product screen, and contains no patient data. No product screens with patient names appear on pages 5 or 6, so no "Illustration with synthetic data" line is needed.

## What changed in revision 2

- Type: only tokens from the revised `shared/brochure.css`. Body copy 11pt (`--t-md`), lead paragraphs and card titles 14.25pt (`--t-lg`), captions 8pt (`--t-xs`), one use of 9.5pt (`--t-sm`, the chip labels in the diagram). No local pt or px sizes.
- Page 5 rebuilt: each band is a full-width card with a title row and a 2 by 2 grid of items. Copy trimmed instead of shrinking type. The navy strip became a one-line pointer to page 6. The per-band module name pills were removed (the items name the modules).
- Page 6 copy trimmed to hold 11pt. The standards list lost its parenthetical descriptions.
- Colour: text on white is navy or #4A5B6C; eyebrow blue; icons blue on white or mist tiles; text on navy is white or #B9C8D6 only; icons white on navy. Teal appears only as a 12 mm by 1 mm rule above each eyebrow. The facility diagram uses one hue: a solid white bar for the visible facility, dashed pale-navy outlines for the refused ones. No shadow, glow, filter, blur or gradient.
- Folio uses the shared 28 mm logo (`.folio img` in the shared CSS); page numbers are 5 and 6.

## Contrast checked (WCAG relative luminance, script run in scratchpad)

| Pair | Ratio | Needs |
| --- | --- | --- |
| navy #0A2540 on white (headings, item titles, pointer line) | 15.5:1 | 4.5 |
| #4A5B6C on white (item descriptions, lead, captions, folio) | 7.0:1 | 4.5 |
| blue #0B5FA5 on white (eyebrow) | 6.6:1 | 4.5 |
| blue icon on mist tile #F3F7F9 | 6.1:1 | 3 |
| white on navy (titles, body, diagram bars) | 15.5:1 | 4.5 / 3 |
| #B9C8D6 on navy (body, captions, folio) | 9.1:1 | 4.5 |
| white on #12385C (diagram chips, icon tiles) | 12.0:1 | 4.5 / 3 |
| dashed outline #6F89A3 on navy (decorative) | 4.3:1 | 3 |

## Layout checks

Both pages were opened in Chrome headless in English and French and measured with a script: nothing runs past the right or left margin (content spans 10.3 mm to 199.7 mm of 210 mm) and the lowest content on page 5 is at 278.3 mm, above the folio at 284.2 mm. Page 6 content ends at 262.6 mm (EN) and 266.5 mm (FR). Both screenshots were also checked by eye.

## Unverified or soft points (for the reviewer)

1. **Status.** README: hospital production release is denied and engineering acceptance stands at 0 of 40 modules. Page 6 says "built toward, not certified" and claims no acceptance. The back cover (pages 7 and 8, agent D) should carry the full honesty box.
2. **Offline end to end.** ADR-M38 says that without an offline client and domain adapters the module is a verified server foundation, not an end-to-end offline capability. The SDK and `apps/web/lib/offline` exist; I did not run them. The page says "approved actions", not every action.
3. **Row-level security** is defined in the migrations and runtime-authority files; some headers say "proposed, not executed on PostgreSQL". It is not a third-party test of a production database.
4. **Screen counts** count designed screens in the register, not accepted ones. The small print says so.
5. **"Duty rosters in the same system"** only restates that M24-S03 "Staff roster" exists.
6. **French** was written natively but has not had a French-speaking reviewer. Check "Assurances et dossiers", "registre de garde" (mortuary custody record), "empreinte" (hash) and "cellule isolée". `docs/certification/FRENCH_REVIEW_QUEUE.json` suggests the project has its own review process.

## Requests for `shared/`

None.
