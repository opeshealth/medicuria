# Handover — drawn dashboards migrated to the frontend (18 December 2026)

> **Older document.** Parts of it are wrong now. For the current handover, read [HANDOVER-2026-12-13.md](HANDOVER-2026-12-13.md).

For the next agent/engineer (Claude Code). Read this first, then `AGENTS.md` (project rules win over everything here).

## 0. State right now

- **Live:** https://app.medicuria.com runs release `79b5183ca` (PR #666, merged `8dbd31534`). Backup before it: `/opt/medicuria/backups/pre-79b5183ca-202612181559`. Rollback images tagged `pre-79b5183ca` per service on the server.
- **Demo:** https://medicuria.hospital:13443 runs the same web code (rebuilt from `main` after the merge). Rollback tag `medicuria-synthetic/web:pre-79b5183ca`.
- **Git:** `main` at `05e36ebf1`+ (docs only ahead of `79b5183ca`). Working tree clean. Branch `claude/drawn-finish-2026-12-16` is merged.
- **Gates:** every gated module (M07–M15, M17–M20, M36) is `ENABLED=true` with a reference configured on **both** live (`compose.live.yaml`) and demo (`compose.e2e.yaml`) — this is the synthetic stack's own configuration. Do not invent new references.
- **Tests:** `tsc --noEmit` clean at `79b5183ca`. 24 non-Postgres test suites fail, all of them also failing at the parent commit (pre-existing stale pins, list in §7). The new Java integration tests have **not run** — they run in CI only (no local JDK 25; verify via Docker builds).

## 1. What was built

Every drawn dashboard (drawings 0–22 in `D:\Medicuria-drawings`, mirrored in `docs/drawings/`) was migrated to the frontend:
1,563 screens, 923 forms, 807 documents/dialogs, 101 roles, 3,498 checklist lines in the `*.INTEGRATION.md` files.
Of those, ~3,150 items exist on screen in the deployed build. Roughly 1,100–1,300 read/write a real service today; the rest render the full drawn layout with a "Not connected: <reason>" panel (never fake data) because the backend does not exist yet.

### How (do not redo this differently)
- `tools/scope-drawing-css.mjs` copies each `<drawing>.theme.css` **verbatim** into `apps/web/styles/drawn/<n>-*.css`, prefixing every selector with `.dw-<n>` (two drawings define e.g. `.cx-tb` differently, so a global copy would clash). It also generates `apps/web/components/drawn/Dw<n>.tsx` wrappers rendering `.dw-N > .cx`. `--check` fails CI-style if a drawing changes without regenerating. The generator flattens the drawings' gradients (AGENTS §6) and drops the JS-built `@page` rule. **Never hand-edit generated files.**
- Screens emit the drawing's own class names inside `<DwN>`. AGENTS §6 deviations (flat 1px borders, Lucide icons, 44/48px controls, focus ring, thin urgent edge, colours from stored status per `COLOURS.md`, CriticalAlert) live in small module CSS imported **after** the drawing sheet, per workspace.
- Several workspaces are data-driven from the drawing itself: specs extracted from the HTML into TS (`lib/hr/people/catalogue.ts`, `lib/programmes/drawn/spec.generated.ts` via `extract-spec.mjs`, `lib/identity-and-access/admin-it/spec.ts`, `components/drawn-support/register/spec16|17.ts`, `components/support-clinics/spec-18|21.ts`) and rendered by shared register engines. Sample data from the drawings was never copied; labels/fields/states only.
- Dual document previews everywhere drawn: **Print preview first, then On screen** (same stored copy).
- Drawn sidebars for ~80 profiles are in `apps/web/lib/app-shell/role-nav.json` (`drawn` map, set `b` = drawings 9–21 shell values). That file is **CRLF** — keep it CRLF.
- Hospital currency in labels comes from the facility profile (`apps/web/lib/facility-currency.ts`, `{currency}` token), not a typed `XAF`.
- Login, staff sign-in pages (Java, presentation only) and screen lock rebuilt from the drawn gate. No MFA (not drawn). Sign-in logic unchanged.

### Backend pieces that WERE built (and deployed)
- clinical-core: V509 imaging registers, V512 lab QC/equipment/settings, V513 doctor note review, V514 incident reports, V515 handover, V518 death confirmations, V519 task comments/repeating, V520 incident why, V521 arrival visit/payment, V522 imaging no-show + ledger event names (fixes V509 events the DB would have refused), V523 lab catalogue details; repeat-triage readings (`OBSERVATION_RECORD` during reassessment, m03 contract); actor on encounter audit rows; shared `org.medicuria.http.StrictJson` parser.
- operations-core: V512–V519 billing ledger/treasury/notifications, V520/V521 stock office, V522 department stock requests, V523 invoice bill-to/due, V524 stock completion, V525 NIU/authorisation profile.
- pharmacy-core: V010 stock counts/counselling, V011 order-care stock transfers.
- hr-payroll-core: V504 roster shift swaps (request → independent decision → shift moves; contract regenerated, swap permission = `m24:self_profile`).
- staff-signin: V005 account recovery codes (one-time code, 10-min setting, audited; drawn-22 pages).
All migrations above were applied to live and demo. Money figures always come from the service.

## 2. Per-drawing status

Counts are the building agents' own checklist audits (verify before quoting as exact). "Connected" = reads/writes a real service. "Drawn only" = full drawn layout, "Not connected" panel. "Not built" = no screen.

| Drawing | Built + connected | Drawn only | Not built |
|---|---|---|---|
| 0 Letterhead | NIU/authorisation print from facility profile; all server prints letterheaded | — | App-rendered papers lack 2nd-language hospital name + bottom band |
| 1 Cashier (107 scr / 26 forms / 144 docs) | 3 homes; desk, receipts, shift, accounts, invoices, approvals, insurance, price list, reports; dual previews (S3) | — | Old cashier screens (Screens.tsx, DrawnPages/Kit, billing.module.css) still serve roles without drawn sidebar |
| 2 Doctor (85/91/253) | Home, queue, consultations, results, orders, appointments, tasks, reports, handover, incidents, 12-tab record, consultation record | Check code + QR verify, some who-did-step actors, report types by period | Consultation workspace pieces (DoctorWorklists, EncounterOverview, DrawnPage/DrawnMore kits) still old CSS |
| 3 Nurse (95/5/42) | Home, triage + repeat readings, tasks (comments/repeating), medication round, handover, incidents, vitals, orders, samples | Dose-effect check, hourly/twice-daily repeats, every-round list, full 8-section incident form | — |
| 4 Reception (68/38/128) | Home + every drawn page; arrival visit/payment (V521) | 9 reads: print log, arrivals summary, search by phone/record no., bookings by service, records summary, team by job, gone-in, alert-nurse, CSV/paper export | Team & roster + Stock requests missing from live sidebar |
| 5 Pharmacy (50/28/94) | 42 screens, 27 forms, 33 docs (of the pharmacist's own; 60 bell dialogs belong to the shell) | Supplier profile page; medicine Suppliers/Orders/Price tabs; batch Supplier/Price tabs | Pharmacy **home** still old DiagnosticsDashboard CSS |
| 6 Laboratory (31/90/92) | 24 screens, 24 forms, 22 docs; catalogue details (V523); QC/equipment/reagents/reports/team/settings | Analyser results, sent-out tests (+4 forms), test price (no billing read for lab), AR-118/connection-log/SO-039–041 dialogs | Lab **home** still old CSS; top-bar "Scan barcode" on 13 pages (61 forms) not built |
| 7 Stock office (118/76/2) | Home, all lists/details, requests (V522), receiving, issue, counts, disposal (2nd signer), prints (13 docs) | Home counts: requests to approve, awaiting receipt; fill rate | Department-requester screens unverified (no demo persona with permission) |
| 8 Imaging (117/55/1) | Home, lists, forms, scheduling, reporting, no-show (V522); 26 pages wired | — | `ImagingWorkbench.tsx` (90KB M12 clinical) + ImagingCommissioning still old CSS |
| 9 HR (72/42/1) | ~33 screens (homes, register, 14-tab staff file, leave/attendance/pay-period/profile-change lists); 4 forms can save (leave request, suspension, start exit, transfer) + add-staff | ~39 screens, 38 forms (recruitment, discipline, training, health/safety, housing, exit, CNPS, OHADA journals…) | Occupational-health role has no profile → menu unreachable |
| 10 Emergency (67/21/1) | 6 role homes (live queue); patients, mass casualty (M29), handover, reports, help; 2 forms write (declare alert/mass casualty); print list + incident report | 9 patient-file tabs, resuscitation, observation beds, leaving, settings, stock requests; 19 forms | — |
| 11 Payroll (42/22/1) | 14 menu + 11 detail pages; 3 forms write (calculate month, change of month, refuse); payslip/register/summary prints | 8 menu + 9 detail pages (structures, allowances, overtime, advances/court, part-month, settlement, bank layouts, pay questions, declarations/CNPS/entry); 19 forms; staff own-payslip read (no endpoint) | Accountant/director/HR-manager/staff have no own profile/sidebar (share R32 workspace, view by permission) |
| 12 Director (33/15/13) | ~9 screens (activity, money, departments, reports, incidents, settings read-only); ~6 documents | ~24 screens (approvals inbox+detail, closings, staff, supplies, follow-up, announcements, delegation, account, complaints, audit, cash/bank, supplier debts, budget); all 15 forms | Acting + deputy director have no profile/menu |
| 13 Theatre (73/20/1) | 5/6 homes; 24 screens (schedule, readiness, WHO, anaesthesia, operation, recovery, handover, registers); 12 forms write; 5 documents | CSSD: instrument sets, steriliser cycles/sterilisers/tests/recall (8 forms); sterilisation-technician home reads nothing | 29 per-role case-screen variants not built (generic routes cover); implant form, theatre incident form |
| 14 Wards/maternity (81/37/3) | 5 homes; bed board main part, ward page, antenatal list, maternity beds; ~9 forms write (assign/release/transfer/round/bed meta/admin) | Antenatal record/visits, labour+partograph, births, newborn register (~14 screens, 8 forms) | Inpatient record tabs (observations, medicines, care plan, fluids, transfer, discharge, documents) + ward-settings forms: ~51 screens / ~20 forms not built; bed-board side panels still old CSS |
| 15 Admin & IT (109/85/11) | 5 homes; 38/48 registers read; access screens write (accounts, onboarding, privileges, sessions, emergency access, reviews, requests, Reset PIN); print list + verify integrity | 10 registers (competency, templates, clinical record history, terminology, formulary, rule packages, validation, message templates, interruptions, delivery failures); 80 forms; Settings saves nothing; 9 dialogs | Old workbenches sit under drawn pages on M33 screens (two headings) until retired |
| 16 Blood bank/mortuary (49/39/4) | 5 homes (real counts); 13/15 registers read; all 39 forms + 4 docs drawn; second-check writes | Donors & collection, blood requests; nearly all other steps cannot write | Notifications menu item missing |
| 17 Insurance/referrals/transport (57/46/4) | 6 homes; 16/20 registers read; sign+send referral, send-to-payer, check-claim, resolve-exception write; all 46 forms drawn | Vehicle checks, trip costs; most other steps | — (insurance screens at /workforce/insurance/desk/*) |
| 18 Support/clinics (73/34/2) | 8 homes; 41 screens read (nutrition, equipment, 8 clinics, statistics); 8 steps write; notifications inbox (mark-all-read works) | Indicators, report schedules, Settings; documents/corrections + transfer/return registers; most steps | Kitchen home partly shares dietitian spec (role-blind home spec) |
| 19 Programmes (126/82/2) | 7 homes; 28/53 registers read live; 5 actions write (dismiss signal, fix/abandon exchange error, refuse/retire tariff); 2 documents | 25 registers read nothing; 77 forms cannot save; notifications + settings pages read nothing | Programme lead + community agent have no profile code (see lead menu) |
| 20 Portal web (62/37/6) | 23 screens (record, booking, appointments, messages, bills, preferences, reports, help, proxy, kiosk/public); 8 forms write; old detail pages converted (invoice, payment, lab order, prescriptions, radiology request, stores item, care chart) | My care, family-access mgmt, notifications, installer, settings; 5 forms entry-button only | Staff **phone app parked** (33 screens/24 forms of the count); `workforce/printables/[code]` not converted |
| 21 Records (48/34/2) | 6 homes; 12 screens read (merge queue, availability, waiting list); 5 steps write (approve/refuse merge, reopen slot, remove waiting, mark-all-read) | 36 screens (document workbench, allergy/observation corrections, most registers) | Records-officer home still routes to reception dashboard in places |
| 22 Recovery/role | G-S02 recovery codes live (staff-signin V005, drawn-22 pages); login/lock rebuilt from drawn gate | G-S03 facility/job/shift choice (drawn, disabled selects — no service lists choices) | Hospital's own seal cannot show pre-sign-in (no public profile read) |

## 3. Backend work to do next (in this order)

Contracts are already written: `docs/drawings/contracts-needed/` — 19 files:
`2-doctor.yaml, 3-nurse.yaml, 4-reception.yaml, 5-pharmacy.yaml, 6-laboratory.yaml, 9-hr.yaml, 10-emergency.yaml, 11-payroll.yaml, 12-director.yaml, 13-theatre.yaml, 14-wards-maternity.yaml, 15-administration-it.yaml, 16-blood-bank-mortuary.yaml, 17-insurance-referrals-transport.yaml, 18-support-services-clinics.yaml, 19-health-programmes.yaml, 20-patient-portal.yaml, 21-records-corrections.yaml, 22-account-recovery-and-role.yaml`.
Each path has method, schemas, proposed permission and audit event. Build contract-first (OpenAPI in `contracts/openapi/` → handler → migration → PG integration test), register any new facility setting in `registers/facility-settings.d/` + run `python tools/build_facility_settings.py`, keep settings out of code. Free migration numbers: clinical **V524**, operations **V526**, pharmacy **V012**, hr-payroll **V505**, staff-signin **V006**.

Priority: (1) the "one field" gaps blocking existing writes (drawn forms lack codes/scans/reasons the services require — listed per-file in the contract sketches, e.g. 16/17 steps, declare forms needing incident kind+reason, Reset PIN extra fields); (2) HR record kinds (9-hr generic list/create/action family); (3) payroll structures/payslip-read/declarations (11); (4) maternity structured records (14); (5) CSSD sets/cycles (13); (6) programmes registers (19); (7) admin-IT remaining registers + Settings write API (15); (8) consultation-record read with actors + issued check code/verify route (2); (9) dose-effect records (3, M09), donors/blood requests (16), vehicle checks/trip costs (17).

## 4. Frontend work still open

1. **Shared shell defects (agent X1 died on credits before doing these):**
   - Header collapses at 1440px (hospital name wraps 4–10 lines, search shrinks): `app-shell.module.css` `.place/.search/.online` — fix given in V2 report (flex-basis, nowrap+ellipsis, smaller margins <1536px).
   - `.brandMark` icon navy-on-navy: add `.brandMark svg{color:inherit}`.
   - Breadcrumb + workspace tab strip above drawn pages (AppShell.tsx ~lines 452/694): hide when sidebar is a drawn menu.
   - Sidebar highlight wrong/doubled (billing officer shares `/billing-account?tab=`; receptionist My work + item): match on query or `match:"exact"`; one active item only.
   - Sidebar labels clipped with horizontal scrollbar ("Loans and consignment", "Contrast and consumables"); two-line labels shift items ("Tests, imaging and blood"). Wrap labels; `overflow-x:hidden`.
   - Pharmacist "Find Patient F3" lands on `?refused=1`; Reports + Stock requests missing from pharmacist sidebar (drawing 5).
   - Seal watermark shows on inner pages — guide says home screens only.
   - Top-bar search placeholder per drawing ("Find a patient, receipt or account", "Find, then press Enter"); FR document title stays English.
   - `.su-nav button` labels centred on drawn sheets (fix `.root.root :global(.su-nav button){justify-content:flex-start}` in drawn-work.module.css).
   - Register-list controls 32–40px (search/sort/export, Reports "Register" buttons): 44px desktop / 48px phone outside table cells.
   - Mortuary home: two hero buttons both labelled "Mortuary register".
   - `catalog.json`: "Anesthesia assessment" vs sidebar "Anaesthesia chart" — one spelling.
   - Menu items to add where a route exists: Notifications (blood-bank technician, admission clerk), Team & roster + Stock requests (receptionist), Stock requests (cashier).
2. **Conversions not done (B10):** pharmacy + lab homes in `DiagnosticsDashboard.tsx`; `ImagingWorkbench.tsx` + ImagingCommissioning; consultation workspace (`components/consultation/**`, DoctorWorklists, EncounterOverview, then delete DrawnPage/DrawnMore/PageKit); old cashier screens (`Screens.tsx`, DrawnKit, billing.module.css, drawn.module.css, ui.tsx, VerifyPanel) — they serve roles without drawn sidebars; `workforce/printables/[code]` (print-bound, not converted).
3. **Not built screens:** ward inpatient tabs + ward-settings forms; theatre per-role case variants; lab "Scan barcode" on 13 pages; notification-bell dialogs (60 pharmacy + 58 lab of the doc counts — shell-owned, M37).
4. **Role routing gaps:** kitchen/programmes homes are role-blind (`supportHomeFor` needs the profile; V3); records officer lands on reception dashboard; My-work links for 18/21 need `?role=`; missing profiles: occupational health (9), payroll accountant/director/HR-manager/staff (11), acting/deputy director (12), programme lead + community agent (19), portal staff roles (20).
5. **Currency display:** financial analytics should use M19 `currency_display_names` (`lib/billing-and-cashier/currency-name.ts`, `useCurrencyName`), not the defaultCurrency code C1 wired.

## 5. Defects needing investigation (not frontend layout)

- React hydration error #418: bed board, `/workforce/hr/area/leave`, `/workforce/human-resources/attendance-and-leave-review`, clinical-content rule-package page, reliability recovery page, login after session expiry. Needs a dev build to reproduce (production hides the component).
- Medicine names "unavailable" on pharmacy/stock lists: registry lookup 403 for pharmacist (`/api/registry/proxy/read/<uuid>`) — permission/backend.
- 404s: `/api/clinical/triage/consultation/queue` + `/points` (receptionist), `/api/clinical/triage/acuity-labels` (priorities read "Not triaged"), `/api/beds/proxy/placement/*`, many `operations/proxy/M21|M22` routes (stores/procurement desks).
- Identity-and-access calls 403 for access-administrator/hospital-administrator personas (admin registers unreadable for those personas); nutrition APIs 403 for dietitian/kitchen. Permission/seed issue, pages degrade clearly.
- Screen-lock with demo personas returns 503 → falls back to a "signed out" page with the signed-in shell still visible; real PIN unlock untested (needs staff-ID session).
- Staff sign-in page ignores `?lang=fr` from the web login (Java reads Accept-Language only); logo has no seal.
- Facility profile has no time zone on demo → Hospital settings time-zone field empty.
- Price-list print sheet lacks Paper/Language/Excel controls and the drawn title band; imaging home stage labels touch at 1440px.
- Demo has no personas for: midwife, recovery nurse, sterilisation technician, department requester, imaging reception, staff self-service (drawing 9), patient-proxy switching unchecked.

## 6. Tests

- `npx tsc --noEmit -p .` (apps/web): clean at `79b5183ca`.
- `node --test` over `tests/*.test.mjs` + `apps/web/**/*.test.mjs`: 379 files. **24 non-Postgres suites fail, all also failing at the parent commit** (pre-existing stale pins): backup_scripts, button_consistency, dispense_in_one, finance_homes, in_front_dialog_contract, job_accounts, kit_accessibility, m05_note_rendering_security, m17_specialty_web, m29_facility_settings, m29_hierarchy_screens, m37_notifications_web, mobile_oidc_clients, no_coded_addresses, no_internal_codes_in_ui, office_dashboards, ops_lang_parity, print_bound_sources, staff_worklists_bff, synthetic_wipe_guard, unified_workspace_home, web_small_defects_d50, specimen-safety (missing `consultation/print-document` import) + m24_hr_frontend pin. Seven suites this work initially broke were fixed and re-pinned on purpose (batch3_css_token_rules, detail_pages, m23, module_alias_redirects, navigation_contract_p03, patient_care_chart, synthetic_portal_activation).
- Postgres suites (15) need a database; they fail locally by environment.
- Java integration tests for V509–V523, V504, V005, V522 have **not run** anywhere yet (CI runs them). Migrations themselves were applied to demo+live PostgreSQL 18.6 without error (V504's fence SELECT prints a row that looks like a failure in the apply script output — verify objects, not output).
- Repo checks that pass: `check_module_boundaries.py` (0 new), `check_hardcoded_settings.py`, `build_facility_settings.py` (249 settings), `verify_module_acceptance.py` (errors []), `check_acceptance_pr_updates.py origin/main` passes. PR #666 merged with many red CI checks — most are the pre-existing failures above; do not claim CI green.

## 7. Deploying (for reference)

- **Demo:** from `deploy/synthetic`, env vars per AGENTS §7, compose files `compose.yaml compose.e2e.yaml compose.ha.yaml compose.staff-signin.yaml compose.identity.yaml`, profiles `workers needs-governed-config m13-pharmacy m17-specialty m20-insurance`. Build one service at a time, recreate with `--no-build --no-deps --force-recreate`, wait with `bash ./readiness.sh --wait 600 <svc>`. Shell is PowerShell: write Python helpers to temp for anything quoted; system `bash` is broken WSL — use Git Bash. Docker Desktop drops periodically: restart it if `docker ps` fails.
- **Live:** by SSH key (address and key are held by the owner, not written here). Back up first (`/opt/medicuria/backup-<sha>.sh`: pg_dumpall + secrets/authority/clinical-peer-tokens/m37-roster-token volumes → `/opt/medicuria/backups/pre-<sha>-<ts>`). Pack with `git -c core.autocrlf=false -c core.eol=lf archive <sha>`, compare SHA-256 on the server, extract to `/opt/medicuria/releases/<sha>`. Apply migrations with the pattern in `/opt/medicuria/applysql-79b5183ca.sh` + signin script (SET ROLE owner + grant). Build/swap with `/opt/medicuria/build-swap-79b5183ca.sh` pattern (build all → flip `current` symlink → personas refresh via `staff-signin-init` entrypoint override → recreate with readiness). Verify from outside: `/` 307→`/login`, `/login` 200, OIDC discovery 200, staff sign-in page loads.
- **Gotchas learned:** file edits on Windows flip LF→CRLF (restore LF to match the repo; `role-nav.json` is the CRLF exception). Persona capabilities in the demo roster must be **lowercase** or clinical-core crash-loops. Acceptance notes: every PR changing a module's source must update `registers/acceptance/modules/<stem>.json` (CI checks, incl. modules merely *named* in changed test paths).
