# Medicuria remediation register: independent review of 9 December 2026

**Summary (10 lines)**

1. 70 register items (REM-001 to REM-070), one per root cause, consolidated from ten reviewer reports and the Codex RBAC follow-up.
2. Items per tier: P0 patient safety 6; P0 data exposure 7; P0 backup restoration with usable staff sign-in 5; P0 prescribing-to-pharmacy handoff 4; P0 availability at 5,000 patients/day with 500 staff signed in 5; P1 should fix before go-live 31; P2 before the feature is switched on 7; P3 can follow 5.
3. Items per type (primary type): CONFIRMED FAILURE 30; MISSING EVIDENCE 25; AUDIT CLAIM UNSUPPORTED 7; AUDIT CLAIM CONTRADICTED 2; DECISION NEEDED 6.
4. 52 items carry the release decision 'must fix before go-live' (some with a stated condition).
5. ID-coverage check (scripted): PASS. Failed 114 of 114 covered; blocked 1369 of 1369 covered; passed 35 (12 listed in an item, 23 in the explicit PASSED bucket); 0 of 1,518 IDs with neither an item nor a bucket; 0 IDs in the register that are not in the ledger.
6. Audit ledger recount (reviewer 05): 1,518 scenarios; 35 passed, 114 failed, 1,369 blocked. It matches the audit. 104 of the 114 failures are one stylesheet rule.
7. The failed count understates risk. The pharmacy release defect, the M33 outage on a seventh screen, the missing emergency-access control and the portal 503s sit in the blocked column or outside the ledger.
8. Nothing in this register was executed. Reviewers read audit receipts and source. Source was read at the local checkout (branch restore/owner-dec-7-8, 51f0e5b3b), not the audited GitHub commit e9b8f77, unless an item says otherwise.
9. No installed-demo result can count as acceptance until images carry a commit label (REM-028). Use demo evidence to hold, not to release.
10. Machine-readable ID map: `appendix-scenario-ids.json` in this folder (every item to its IDs; every one of the 1,518 IDs to its items or bucket).

## How to read this register

- **Type** is one of CONFIRMED FAILURE, MISSING EVIDENCE, AUDIT CLAIM UNSUPPORTED, AUDIT CLAIM CONTRADICTED, DECISION NEEDED. Where two apply, the first is the primary type used in the counts.
- **Tiers** follow the owner's priorities, in this order: patient safety; data exposure; backup restoration with usable staff sign-in; prescribing-to-pharmacy handoff; availability at 5,000 patients a day with 500 staff signed in; then P1, P2, P3. Inside a tier, items that unblock the most other work come first.
- **Affected IDs** are audit ledger scenario IDs. Up to 65 are listed in full. Above that the item gives the count, the per-group counts and the appendix key. Some findings have no ledger scenario; the item says so.
- **Evidence** paths starting `evidence/` or `scenarios/` are inside the audit package `platform-audit-2026-12-09/`. Source paths are in the repository.
- **Teams.** Original Claude owns M01-M13 and M21-M27. Newest Claude owns M14-M20 and M28-M40. The integration lead owns shared files (clinical-core, operations-core, web shell, globals.css) and file leases. Others: infrastructure/database owner, identity owner, mobile owner, repository owner (GitHub admin), hospital (clinical lead, pharmacy lead, management, IT), Codex for access-control questions. Ownership conflicts are recorded in REM-029.
- **Bucket items** (REM-040, REM-041, REM-042, REM-043, REM-044, REM-066) hold every blocked scenario by the audit's own reason, so no ID is dropped. A scenario can sit in a bucket item and in a root-cause item.
- The 3,000 daily visitors are physical people at the gate. They add no system load unless visitor logging is built (REM-068).

## Register index

### P0 patient safety

| ID | Title | Type | Modules | Scenario IDs | Accountable team | Can test now? | Release decision |
|---|---|---|---|---|---|---|---|
| REM-001 | Unacknowledged critical lab results are not escalated automatically: no deploy file enables the sweep | CONFIRMED FAILURE | M11, M37 | 10 | Original Claude (M11) | yes (in-app alert) | must fix before go-live |
| REM-002 | Emergency (break-glass) access has no request control and no clinical service honours a grant | DECISION NEEDED + AUDIT CLAIM CONTRADICTED | G, M33 | 13 | Hospital clinical lead and management (policy) | yes (mechanism) | must fix before go-live (decision is mandatory; build or signed procedure) |
| REM-003 | No allergy was recorded in a browser; recorder button disabled; nurses refused; allergy reads return 404/401 with no scenario | MISSING EVIDENCE | M07, M03, M04, M09 | 9 | Original Claude (M07) | yes | must fix before go-live |
| REM-004 | Triage nurse home has no Emergency intake action; demo wording on triage screens; an unexplained write during a read-only walk | CONFIRMED FAILURE | M03, R | 6 | Original Claude (M03) | yes | must fix before go-live if the emergency department is in day-one scope; otherwise before triage is switched on |
| REM-005 | No receipt shows a newly registered walk-in patient getting a first visit (clinical provision 404) | MISSING EVIDENCE | M01, M04, W | 5 | Original Claude (M01, M04) | yes | must fix before go-live |
| REM-006 | No dose was verified or given in a browser; 'Confirm required checks' is enabled with no data loaded; barcode decision open | MISSING EVIDENCE + DECISION NEEDED | M09 | 9 | Original Claude (M09) | yes for manual checks | must fix before go-live (before medication administration is switched on) |

### P0 data exposure

| ID | Title | Type | Modules | Scenario IDs | Accountable team | Can test now? | Release decision |
|---|---|---|---|---|---|---|---|
| REM-007 | Access administration (M33) has never run on an installed system: every screen returns 503 m33_not_configured | CONFIRMED FAILURE | M33, G, W | 23 | Identity owner with infrastructure owner (commissioning) | yes (disposable stack with TLS PostgreSQL) | must fix before go-live |
| REM-008 | Staff sign-in runtime role owns its database and four tables; row security off; its audit can be altered by the application | CONFIRMED FAILURE | M33, G, M39 | 10 | Identity owner with infrastructure/database owner | yes | must fix before go-live (before real credentials are loaded) |
| REM-009 | Hospital seal is returned to every signed-in account by a route already on main; a second member-readable image route waits locally | AUDIT CLAIM CONTRADICTED + DECISION NEEDED | M29, R | 7 | Hospital management (who may hold the seal) | yes | must fix before go-live (decision on the route already on main); local change: hold the merge |
| REM-010 | 12 retired permissions still granted to 7 demo accounts; refresh and pilot-role scripts can preserve removed grants | CONFIRMED FAILURE | M01, M04, M14, M20, M26, M28, M33 | 0 | Identity owner and infrastructure owner (install scripts) | yes | must fix before go-live (the pilot role script is the pilot install path) |
| REM-011 | 'Patient records behind a figure' (M28-S26) is live with no specification, no scenario and no centrally forwarded read audit | MISSING EVIDENCE | M28, M34 | 2 | Newest Claude (M28) | yes | must fix before go-live (switch off, or test first) |
| REM-012 | Three audit tables are not forwarded to central audit: consultations, staff sign-in, statistics record reads (a lower bound) | CONFIRMED FAILURE | M34, M33, M28, M03 | 1 | Newest Claude (M34) | yes | must fix before go-live |
| REM-013 | Default branch unprotected on a public repository; scanner state unreadable; about 550 branches outside the leak search | CONFIRMED FAILURE + DECISION NEEDED | SHARED | 0 | Repository owner (GitHub admin) | needs external integration: GitHub organisation admin access | must fix before go-live |

### P0 backup restoration with usable staff sign-in

| ID | Title | Type | Modules | Scenario IDs | Accountable team | Can test now? | Release decision |
|---|---|---|---|---|---|---|---|
| REM-014 | No backup holds what staff sign-in needs; the nightly backup was never scheduled and has run once | CONFIRMED FAILURE | M40, M33, G, W | 24 | Infrastructure/database owner (targets, globals, schedule, secrets custody) | yes (disposable stack) | must fix before go-live |
| REM-015 | Shipped restore drill fails 21 of 21; archive soundness is unproven; the drill leaves a full data volume behind | CONFIRMED FAILURE | M40, R, W | 24 | Infrastructure/database owner | yes | must fix before go-live |
| REM-016 | All 25 dump files and the checksum manifest are readable and changeable by ordinary Windows users; dumps are plain text | CONFIRMED FAILURE | M40 | 5 | Infrastructure owner | yes | must fix before go-live (do before any real data is dumped) |
| REM-017 | deploy/production contains no staff sign-in service; the identity design for go-live is undefined | DECISION NEEDED | M33, G | 8 | Hospital management and IT (identity provider) | needs hospital input | must fix before go-live |
| REM-018 | Hospital RPO and RTO are unproven: WAL archiving off, one host, last dump 38 hours old at audit time | MISSING EVIDENCE | M40, M39, R, W | 35 | Infrastructure/database owner | needs representative recovery environment and hospital input | must fix before go-live |

### P0 prescribing-to-pharmacy handoff

| ID | Title | Type | Modules | Scenario IDs | Accountable team | Can test now? | Release decision |
|---|---|---|---|---|---|---|---|
| REM-019 | Release gate reads a NULL interaction-content version as 0 and refuses every reviewed order when no interaction content is installed | CONFIRMED FAILURE + AUDIT CLAIM CONTRADICTED | M08, M13, M09, M07, W, R | 35 | Original Claude (M08, M13) | yes | must fix before go-live |
| REM-020 | 19 release-safety assertions never executed against the real M08; no prescription-to-dispensing journey exists in any browser | MISSING EVIDENCE | M08, M13, M09, W | 15 | Original Claude (M08, M09, M13) | yes | must fix before go-live |
| REM-021 | No test runs with real interaction content (block, override, clear, stale review); hospital must decide whether go-live may run with none | DECISION NEEDED + MISSING EVIDENCE | M08, M13, M30 | 6 | Hospital pharmacy lead and clinical lead (interaction list, override reasons, formulary, high-alert list, release policy | yes (mechanism, synthetic pairs) | must fix before go-live (decision); real content before prescribing is switched on |
| REM-022 | Prescriber, authoriser and pharmacist are refused reads on their own medication screens; one capability covers both review and release | MISSING EVIDENCE | M08, M13 | 6 | Codex (decision) | yes after Codex answers | must fix before go-live |

### P0 availability at 5,000 patients/day with 500 staff signed in

| ID | Title | Type | Modules | Scenario IDs | Accountable team | Can test now? | Release decision |
|---|---|---|---|---|---|---|---|
| REM-023 | Configured connection pools total about 185 against 97 usable PostgreSQL connections on the demo; about 470 against an unsized database in the production chart | CONFIRMED FAILURE | M40, SHARED | 3 | Infrastructure/database owner | yes (arithmetic, preflight, disposable-stack test with 6-8 services) | must fix before go-live (before any load test) |
| REM-024 | Triage board p95 about 15 s under mixed load: 30 times the 500 ms read target; cost grows per open patient | CONFIRMED FAILURE | M03, R, W | 6 | Original Claude (M03, clinical-core) | yes (disposable stack with seeded open cases | must fix before go-live |
| REM-025 | No test exists at 500 signed-in staff or 5,000 patients a day; the ledger has no load, latency or soak scenario | MISSING EVIDENCE | M40, SHARED | 0 | Infrastructure owner (harness) | yes for CAP-01 to CAP-03 and the 50/125 ramp on the dev PC | must fix before go-live |
| REM-026 | No database-leader failover, node-loss or standby-loss test; writes block if the only synchronous standby stops; host does not restart unattended | MISSING EVIDENCE | M40, M38, M39, W | 63 | Infrastructure/database owner | yes for CAP-08a, CAP-08c and a reduced CAP-08b on the dev PC | must fix before go-live |
| REM-027 | The demo PC (8 CPU, 7.7 GiB) fell over under a few automated browsers; no production-equivalent environment exists for the pilot or for load and N-1 tests | DECISION NEEDED | M40, SHARED | 0 | Hospital IT and management (hardware, nodes, storage) | needs hospital input (hardware) | must fix before go-live |

### P1 should fix before go-live

| ID | Title | Type | Modules | Scenario IDs | Accountable team | Can test now? | Release decision |
|---|---|---|---|---|---|---|---|
| REM-028 | No running image can be tied to a commit: 25 of 25 images have no revision label; containers come from three checkout folders | MISSING EVIDENCE | SHARED, M39, M40 | 116 | Integration lead and infrastructure owner (deployment) | yes | must fix before go-live (before any installed-build result counts as acceptance) |
| REM-029 | Module ownership conflicts: M16 (briefed Newest Claude, register lists Original Claude); M33, M39, M40 (Newest Claude or integration lead) | DECISION NEEDED | M16, M33, M39, M40 | 0 | Integration lead | yes | must fix before go-live (before work on REM-007 and REM-002 is assigned) |
| REM-030 | Seven design roles have no demo account; three physician cards are one identity; several two-person controls lack distinct test identities | MISSING EVIDENCE | R, M33, M27, M30 | 48 | Identity owner (issue synthetic identities) | yes after the identity owner issues the accounts | must fix before go-live for roles in day-one scope; otherwise before that role is switched on |
| REM-031 | 1,418 background 403 responses, plus 404 and 503, on staff task screens are unclassified; several fall on a role's own approval screen | MISSING EVIDENCE | M01, M02, M04, M05, M06, M09, M10, M11, M12, M13, M14, M15, M16, M17, M18, M19, M20, M23, M24, M25, M26, M27, M28, M30, M39, SHARED | 46 | Codex (rule per pattern) | yes after Codex answers | must fix before go-live for approval and safety screens in day-one scope; the rest can follow |
| REM-032 | 130 of 272 screens are not linked from any home; 102 are hidden by the shell's permission filter from roles whose duty they are | AUDIT CLAIM CONTRADICTED | SHARED, M33, M09, M07, M05, M06, M18 | 0 | Integration lead (shared shell) with both module owners | yes once Codex answers | must fix before go-live for duty screens in day-one scope |
| REM-033 | Duty-pair catalogue separates the wrong stores pair; three seed personas without a card hold both sides of a listed pair | AUDIT CLAIM UNSUPPORTED | M22, M14, M17, M20, R | 9 | Codex (decision) | yes after Codex answers | must fix before go-live |
| REM-034 | Eleven registered screens have no specification extraction and no scenario; both acceptance validators fail; 0 of 40 modules accepted | CONFIRMED FAILURE | M19, M20, M28, M39, M40 | 0 | Newest Claude (M19, M20, M28, M39, M40) | yes | must fix before go-live for M19-S08 and M28-S26; the rest before that screen is switched on |
| REM-035 | Buttons are 44 px high at 390 px where design v2.2 DEC-03 asks for 48 px on mobile and bedside | CONFIRMED FAILURE | all | 104 | Integration lead (globals.css, shared) | yes | must fix before go-live for bedside, triage and patient-portal screens; back-office screens can follow if the owner rules so |
| REM-036 | Tests red, skipped or not built at the audited commit hide the assertions behind them (stale counts, skipped suites, lane build failure) | CONFIRMED FAILURE | M16, M17, M19, M40, M10, M33, M29, G | 4 | Newest Claude (M16 per brief, M17, M19, M40) | yes | must fix before go-live |
| REM-037 | Imaging workflow pass (W04-B01) relies on an auditor-edited test; the repository test fails 3 of 3 at the audited commit | AUDIT CLAIM UNSUPPORTED | M12, W | 3 | Original Claude (M12) | yes | must fix before go-live (commit the test); PACS acceptance before imaging integration is switched on |
| REM-038 | Admission, consent and disclosure handoffs worked only on a disposable stack after incomplete runs; refusal cases not shown | MISSING EVIDENCE | M04, M32, W | 19 | Original Claude (M04) | yes | must fix before go-live |
| REM-039 | Five browser passes rest on one or two successful runs among several timeouts | AUDIT CLAIM UNSUPPORTED | M01, M03, M05, M06 | 5 | Original Claude (M01, M03, M05, M06) | yes | must fix before go-live |
| REM-040 | Evidence campaign: 246 primary tasks never executed against an owner record (label 'not seen' in 223) | MISSING EVIDENCE | all | 246 | Each module owner (Original Claude M01-M13, M21-M27 | yes for most | must fix before go-live for modules in day-one scope; otherwise before that module is switched on |
| REM-041 | Evidence campaign: 252 named exception-and-recovery cases have no fixture | MISSING EVIDENCE | all | 252 | Each module owner | yes for mechanics | before that module is switched on; safety-tagged cases in day-one modules before go-live |
| REM-042 | Evidence campaign: 254 role-or-patient-switch cases staged only as logout-to-sign-in | MISSING EVIDENCE | all | 254 | Each module owner | yes (two synthetic identities and two patients) | named high-risk cases before go-live; the rest can follow |
| REM-043 | Evidence campaign: 188 workflow journeys lack an actor-by-actor linked run or an interrupted-handoff run | MISSING EVIDENCE | W, SW | 188 | Module owners of each journey | yes for most | P0 journeys before go-live; others before that feature is switched on |
| REM-044 | Evidence campaign: 211 role cases cannot run without an expected allow/deny rule per role | MISSING EVIDENCE | R | 211 | Codex (expected allow/deny per role) | yes after Codex supplies the matrix | roles in day-one scope before go-live; others before that role is switched on |
| REM-045 | Dark theme (preview-only) is applied when preference storage fails and is offered to every user as an ordinary option | CONFIRMED FAILURE | G | 1 | Integration lead (shared screens) | yes | must fix before go-live |
| REM-046 | Encounter worklist has status tabs only: no date, clinician or visit-type filter | CONFIRMED FAILURE | M04 | 1 | Original Claude (M04) | yes | must fix before go-live |
| REM-047 | Billing charge reversal, cancellation and discount test fails on a capability denial (two runs); rules unproven | CONFIRMED FAILURE | M19 | 3 | Newest Claude (M19) | yes | must fix before go-live (before taking money through the system) |
| REM-048 | First-visit 503s on lab request, transfusion monitoring and cell migration were never explained; 'did not recur' rests on one later visit | AUDIT CLAIM UNSUPPORTED | M11, M15, M39, M13, M24 | 12 | Original Claude (M11) | yes (disposable stack) | must fix before go-live (explain or fix) |
| REM-049 | Content client returns content_unavailable where no_active_content is expected; prescribing may treat an empty state as an outage | CONFIRMED FAILURE | M30, M08 | 0 | Newest Claude (M30) | yes | must fix before go-live (before prescribing is switched on) |
| REM-050 | Session boundary: no replay of data requests after logout, no patient logout test, no idle-lock test | MISSING EVIDENCE | G, M18, M33, W | 13 | Identity owner and integration lead (web platform) | yes | must fix before go-live |
| REM-051 | Runtime-role check ignores table ownership and role membership; 38 fence tables are not forced; charge-capture read-only is a client setting | AUDIT CLAIM UNSUPPORTED | M39, M19 | 0 | Infrastructure/database owner | yes | must fix before go-live (ownership query); fence contract before any cell migration |
| REM-052 | No Content-Security-Policy on any page; 1 high and 20 moderate npm advisories with no reachability trace | CONFIRMED FAILURE | SHARED | 0 | Integration lead (web shell, build) | yes | must fix before go-live (CSP and tar); remaining moderate entries can follow |
| REM-053 | Demo publishes the issuer with password-less persona buttons on all interfaces; deployment-manager preview listens on 0.0.0.0 with sign-in bypassed by default | CONFIRMED FAILURE | SHARED, M40 | 0 | Infrastructure owner | yes for preview and demo | must fix before go-live (production check); demo binding is a deliberate local-network setting |
| REM-054 | 'No leak confirmed' rests on four token shapes in one commit's text files; no positive control; no patient-data search; other public branches unscanned | AUDIT CLAIM UNSUPPORTED | SHARED | 0 | Integration lead | yes | must fix before go-live |
| REM-055 | Procurement, stores and payroll controls are proven in the database only; nothing was requisitioned, received, counted or paid through the installed UI | MISSING EVIDENCE | M21, M22, M24 | 7 | Original Claude (M21, M22, M24) | yes | must fix before go-live if these modules are in day-one scope; otherwise before the module is switched on |
| REM-056 | Windows checkout changes the bytes of 20 hash-pinned specialty drafts; no .gitattributes | CONFIRMED FAILURE | M17, M26, M40, SW | 2 | Integration lead (.gitattributes, shared) | yes | must fix before go-live (before any release is built on Windows) |
| REM-057 | Two M27 mortuary evidence reads exist in the controller on main and not in the OpenAPI contract | CONFIRMED FAILURE | M27 | 2 | Original Claude (M27) | yes | can follow (fix before external clients are generated from the contract) |
| REM-058 | Attendance and leave review overflows by 14 px at 320 px in English and French | CONFIRMED FAILURE | M24 | 1 | Original Claude (M24) | yes | can follow |

### P2 before the feature is switched on

| ID | Title | Type | Modules | Scenario IDs | Accountable team | Can test now? | Release decision |
|---|---|---|---|---|---|---|---|
| REM-059 | Patient portal: queue status and bills return 503 on every visit; released-record view never shown; no cross-patient or proxy test | CONFIRMED FAILURE + AUDIT CLAIM CONTRADICTED | M18, R, W | 19 | Newest Claude (M18) | yes | before the patient portal is switched on (the hospital can go live with it off) |
| REM-060 | Android secure-window plugin is not bound in the patient app; the staff app has no such plugin at all | CONFIRMED FAILURE | M38, M18 | 0 | Mobile owner | yes for config and generated code | before either mobile app is switched on |
| REM-061 | Recording a patient grouping result to unlock a blood reservation returns 409 instead of 201 (two runs) | CONFIRMED FAILURE | M15 | 3 | Newest Claude (M15) | yes | before blood bank is switched on (must fix before go-live if blood is issued through Medicuria on day one) |
| REM-062 | Nothing was planned, done or handed over on nursing screens; the only real nurse-workflow test is skipped; nurses are refused bed reads | MISSING EVIDENCE | M10, M04 | 8 | Original Claude (M10) | yes | before inpatient wards are switched on (must fix before go-live if wards go live on day one) |
| REM-063 | Eight specialty cases need the specialty owner and an independent clinical reviewer; upgrade of existing specialty records is unproven | MISSING EVIDENCE | M17, W | 8 | Hospital clinical lead and specialty owners | needs hospital input (specialty clinicians) | before each specialty package is switched on |
| REM-064 | No evidence with any physical device or external partner: scanners, printers, vitals monitors, analysers, PACS, SMS/email gateway, payment gateway, OHN, handsets | MISSING EVIDENCE | M36, M38, M35, M37, M31, M12, M09, M06, M25, M23, SW, W | 49 | Hospital IT and management (supply devices and partner access) | needs physical device: barcode scanner, wristband/label printer, receipt and document printers, vitals monitor/analyser, supported Android/iOS handset, ward tablet | before that feature is switched on |
| REM-065 | Seven of eleven registered surveillance routes return 404; only four pages exist | CONFIRMED FAILURE | R, SW | 4 | Programmes owner (programmes-core) | yes | before surveillance reporting is switched on (must fix before go-live if the hospital must report notifiable disease through Medicuria on day one) |

### P3 can follow

| ID | Title | Type | Modules | Scenario IDs | Accountable team | Can test now? | Release decision |
|---|---|---|---|---|---|---|---|
| REM-066 | Evidence campaign: 161 responsive and accessible state cases (200% text, focus order, loading/empty/stale/error) outstanding | MISSING EVIDENCE | all | 161 | Each module owner | yes | can follow (bedside and triage screens before go-live) |
| REM-067 | Retired or not-found page has no link to the registered help screen | CONFIRMED FAILURE | G | 1 | Integration lead (shared screens) | yes | can follow |
| REM-068 | Visitor logging is not built; the 3,000 daily visitors add no system load unless the hospital asks for it | DECISION NEEDED | M24 | 0 | Hospital management | needs hospital input | can follow |
| REM-069 | The audit ledger cannot be rebuilt: 36 generator scripts are absent; uniqueEvidencePointers 5,696 is not reproducible (4,444); eight documents were edited after verification | AUDIT CLAIM UNSUPPORTED | SHARED | 0 | Audit author (Codex/auditor) | yes | can follow |
| REM-070 | 139 of 182 settings are referenced only by the settings catalogue; an unused facility-access adapter and an unscheduled session janitor need a disposition | MISSING EVIDENCE | M29, M33, SHARED | 0 | Newest Claude (M29) | yes | can follow |

## Register items in full

### P0 patient safety

#### REM-001 Unacknowledged critical lab results are not escalated automatically: no deploy file enables the sweep

| Field | Detail |
|---|---|
| Priority tier | P0 patient safety |
| Root-cause label | RC-LAB-CRITICAL-SWEEP-OFF |
| Type | CONFIRMED FAILURE |
| Modules | M11, M37 |
| Affected scenario IDs | 10 (10 blocked): M11-S07-T02, M11-S08-T01, M11-S08-T02, M11-S08-T03, M11-S08-T04, M37-S02-T01, M37-S04-T01, W03-T02, W35-T01, W35-T02 |
| Evidence | Source: services/clinical-core/src/main/java/org/medicuria/laboratory/LabCriticalSweepWorker.java (starts only when MEDICURIA_M11_CRITICAL_SWEEP_ACTOR_ID and MEDICURIA_M11_CRITICAL_SWEEP_FACILITIES are set); 0 matches for either name under deploy/; docs/program/handoffs/live-deploy-2026-12-09.md lists them as optional. Audit: evidence/service-db.json lane 2 (sweep, relay and commit-with-notification tests pass in isolation only). |
| Accountable team | Original Claude (M11); Newest Claude (M37 delivery); infrastructure owner (chart and compose values); hospital clinical lead (timer, recipients) |
| Proposed fix | Make the sweep settings mandatory wherever the laboratory is enabled (fail start-up or raise a standing alert when absent). Set them in the production chart and the demo compose. Put the escalation timer in the admin settings. |
| Acceptance test | On the installed build: release a synthetic critical result and do not acknowledge it. Pass: the escalation recipient is alerted within the configured timer with no manual check; acknowledgement on M11-S08 stops further alerts; repeat with the first recipient off shift and with delivery refused; 3 of 3 runs leave an audit row naming the acknowledging clinician. |
| Can test now on synthetic data? | yes (in-app alert); SMS/email delivery needs external integration: notification gateway |
| Depends on | Hospital: escalation timer and recipients. Codex: service identity and capability for the sweep (ACR-A9). REM-028 for a labelled build. |
| Release decision | must fix before go-live |
| Confidence | Read in source at the local checkout (branch restore/owner-dec-7-8, 51f0e5b3b); not executed. Reviewer 07 did not inspect the running demo, so its actual setting is unknown. Not in the audit. |
| Reviewer reports | 07 |

#### REM-002 Emergency (break-glass) access has no request control and no clinical service honours a grant

| Field | Detail |
|---|---|
| Priority tier | P0 patient safety |
| Root-cause label | RC-BREAK-GLASS-NOT-WIRED |
| Type | DECISION NEEDED + AUDIT CLAIM CONTRADICTED |
| Modules | G, M33 |
| Affected scenario IDs | 13 (1 failed, 12 blocked): G-S09-T01, G-S09-T02, G-S09-T03, G-S09-T04, M33-S07-T01, M33-S07-T02, M33-S07-T03, R04-T03, R43-T02, R53-T02, W48-T01, W48-T02, W48-T03 |
| Evidence | Source: SharedOps001Workspace.tsx lines 221-231 (G-S09 is a fixed panel, no request control); break_glass_effective and record_break_glass_use referenced only in services/identity/db/break_glass_v1.sql and tests/break_glass_postgres.test.mjs (not run by the audit); EmergencyAccessPolicy.java states no grant is issued. Audit: ledger records G-S09-T01 as BLOCKED 'label not seen'. |
| Accountable team | Hospital clinical lead and management (policy); integration lead (clinical-core read path); Newest Claude (G-S09 request, M33-S07 review); Codex (who may invoke and review) |
| Proposed fix | Hospital decides: build emergency access, or go live with a written alternative-care procedure. If built: request control on G-S09, clinical read path consults the grant and records each use, review on M33-S07. |
| Acceptance test | Clinician with no assignment requests access with a reason. Pass: a 30-minute grant is issued; the patient summary opens; one use row and one audit row exist; after expiry the read is refused; a different reviewer accepts or escalates on M33-S07; self-review is refused. If not built: signed procedure on file and G-S09 says so. |
| Can test now on synthetic data? | yes (mechanism); needs hospital input (policy, reviewer, deadline) |
| Depends on | REM-007. Codex ACR-04. Hospital decision. |
| Release decision | must fix before go-live (decision is mandatory; build or signed procedure) |
| Confidence | Read in source at the local checkout (branch restore/owner-dec-7-8, 51f0e5b3b); not executed. The system is closed, not open: the risk is care delay, not exposure (reviewer 09). |
| Reviewer reports | 09, 03, 10 |

#### REM-003 No allergy was recorded in a browser; recorder button disabled; nurses refused; allergy reads return 404/401 with no scenario

| Field | Detail |
|---|---|
| Priority tier | P0 patient safety |
| Root-cause label | RC-ALLERGY-ACCESS |
| Type | MISSING EVIDENCE |
| Modules | M07, M03, M04, M09 |
| Affected scenario IDs | 9 (9 blocked): M07-S01-T01, M07-S01-T02, M07-S02-T01, M07-S03-T01, M07-S05-T01, M07-S05-T02, W50-T01, W50-T02, W50-T03 |
| Evidence | Audit: scenarios/primary-controls.json row 50 (Record allergy present, enabled:false, two 403); scenarios/account-workflows.json tasks M07-S01 (R06 nurses and R34 dietitian 403); scenarios/workflow-round-accounts.json rows 3, 66, 67, 69, 74, 75, 85, 88, 121, 124 (allergies 404 seven times, 401 twice; dose-administration 404 once). Source: apps/web/lib/allergies/use-patient-allergy.ts (failed read shows 'unknown', never 'none'). |
| Accountable team | Original Claude (M07); Codex (grants); hospital clinical lead (alert priority); Issue #71 reviewer |
| Proposed fix | Settle with Codex why the recorder is disabled and why R06/R34/R05/R10 reads are refused or 404. Then show the full path in a browser. Keep the 'unknown is never none' behaviour and add a test for it. |
| Acceptance test | Record a synthetic allergy in a browser. Pass: the banner shows it for the prescriber, the nurse and the triage nurse on next load; with the allergy service forced to fail, 0 of 10 loads show 'none'; a new allergy forces review of an authorised order and of a released order; 0 unexpected 403/404 in the visit. |
| Can test now on synthetic data? | yes |
| Depends on | Codex ACR-A1. REM-019 for the released-order half. Issue #71 clinical review. |
| Release decision | must fix before go-live |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. Banner behaviour read in source, no receipt. The 404/401 reads are an unfiled observation by reviewer 05; no ledger scenario carries them. |
| Reviewer reports | 06, 05 |

#### REM-004 Triage nurse home has no Emergency intake action; demo wording on triage screens; an unexplained write during a read-only walk

| Field | Detail |
|---|---|
| Priority tier | P0 patient safety |
| Root-cause label | RC-TRIAGE-HOME |
| Type | CONFIRMED FAILURE |
| Modules | M03, R |
| Affected scenario IDs | 6 (2 failed, 4 blocked): M03-S02-T04, M03-S03-T01, M03-S04-T01, M03-S05-T01, R05-T04, R05-T02 |
| Evidence | Audit: scenarios/workflow-round-triage.json (8 failed and 1 incomplete; checks 4, 5, 11; 'no mutations attempted' unmet; forbidden-route row for M13-S01 missing); scenarios/primary-controls.json row 24. Repo test tests/r05_triage_officer.browser.mjs lines 28-37. |
| Accountable team | Original Claude (M03); hospital clinical lead (acuity policy) |
| Proposed fix | Add Emergency intake to the triage home quick actions in EN and FR. Remove demo wording from M03-S03 and M03-S04. Identify and remove the write call. Capture the element list for the under-44 px check. |
| Acceptance test | tests/r05_triage_officer.browser.mjs passes every check on the release build (reviewers count 23 or 24 checks), including the forbidden-route row, at 1440, 1024 and 375 px; triage assessment and handover completed once each in a browser. |
| Can test now on synthetic data? | yes; acuity policy needs hospital input |
| Depends on | REM-035 for control size. REM-028. Hospital-approved acuity policy. |
| Release decision | must fix before go-live if the emergency department is in day-one scope; otherwise before triage is switched on |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. M03-S02-T04 is weak: the audit's own two-pass measurement (control-size row 62) found no undersized button on that screen. |
| Reviewer reports | 06, 02, 05 |

#### REM-005 No receipt shows a newly registered walk-in patient getting a first visit (clinical provision 404)

| Field | Detail |
|---|---|
| Priority tier | P0 patient safety |
| Root-cause label | RC-FIRST-VISIT-404 |
| Type | MISSING EVIDENCE |
| Modules | M01, M04, W |
| Affected scenario IDs | 5 (5 blocked): M04-S02-T01, W01-T01, W01-T02, W01-T03, W01-B01 |
| Evidence | Audit: scenarios/private-journey.json runs 3 and 4 (POST clinical provision 404); scenarios/workflow-round-scoped-patient.json results 3 (passes only for the roster-assigned patient after three-person consent activation); scenarios/workflow-round-clinical.json and -clinical-confirmation.json (GET clinical 404 twice, then 200). |
| Accountable team | Original Claude (M01, M04) |
| Proposed fix | Find why provision returns 404 for a new patient (consent or roster set-up, or a defect) and make the front-door journey work without manual set-up. |
| Acceptance test | Register a new synthetic patient, open a first visit, triage, write a note, record an observation. Pass: 3 consecutive clean runs on a labelled build, 0 responses of 404, each step read back from the owner service. |
| Can test now on synthetic data? | yes |
| Depends on | REM-028. REM-030 (distinct identities). |
| Release decision | must fix before go-live |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. Cause not established. |
| Reviewer reports | 06 |

#### REM-006 No dose was verified or given in a browser; 'Confirm required checks' is enabled with no data loaded; barcode decision open

| Field | Detail |
|---|---|
| Priority tier | P0 patient safety |
| Root-cause label | RC-BEDSIDE-UNPROVEN |
| Type | MISSING EVIDENCE + DECISION NEEDED |
| Modules | M09 |
| Affected scenario IDs | 9 (9 blocked): M09-S01-T01, M09-S02-T01, M09-S02-T02, M09-S02-T03, M09-S03-T01, M09-S03-T02, M09-S04-T01, M09-S05-T01, W15-T01 |
| Evidence | Audit: scenarios/primary-controls.json row 63 (enabled:true, reads:{}); scenarios/workflow-round-accounts.json row 70; evidence/service-db.json (DoseAdministrationPgIntegrationTest 22 of 22 pass; module dark by default). |
| Accountable team | Original Claude (M09); hospital clinical and pharmacy leads (witness list, timing windows, barcode decision); Codex (nurse reads) |
| Proposed fix | Disable the confirm control until a dose and patient are loaded. Run one administration on a released order. Hospital decides whether barcode scanning is required at go-live. |
| Acceptance test | On a released order: patient and medicine checks pass and the dose is recorded once; a second attempt is refused; wrong patient and held/expired order are refused; a refusal is recorded as non-administration; with no dose loaded the confirm control is disabled (0 of 5 loads enabled). |
| Can test now on synthetic data? | yes for manual checks; needs physical device: barcode scanner and wristband/label printer if scanning is required |
| Depends on | REM-019, REM-021, REM-003. Hospital witness and timing policy. |
| Release decision | must fix before go-live (before medication administration is switched on) |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. |
| Reviewer reports | 06 |

### P0 data exposure

#### REM-007 Access administration (M33) has never run on an installed system: every screen returns 503 m33_not_configured

| Field | Detail |
|---|---|
| Priority tier | P0 data exposure |
| Root-cause label | RC-M33-NOT-CONFIGURED |
| Type | CONFIRMED FAILURE |
| Modules | M33, G, W |
| Affected scenario IDs | 23 (6 failed, 17 blocked): M33-S01-T01, M33-S03-T01, M33-S04-T01, M33-S05-T01, M33-S06-T01, M33-S07-T01, M33-S01-T02, M33-S01-T03, M33-S02-T01, M33-S02-T02, M33-S02-T03, M33-S03-T02, M33-S03-T03, M33-S04-T02, M33-S04-T03, M33-S05-T02, M33-S05-T03, M33-S06-T02, M33-S06-T03, M33-S07-T02, M33-S07-T03, W24-T02, W24-T03 |
| Evidence | Audit: scenarios/workflow-round-directory-config.json (directoryConnectionConfigured:false, grantAdministrationConnectionConfigured:false); evidence/service-read-errors.json; evidence/targeted-ui.json (M33-S07 4 of 4 calls 503, EN and FR); scenarios/workflow-round-screens.json rows 217-223; scenarios/workflow-round-identity.json (handlers pass in isolation). Source: apps/web/app/api/m33/screens/[...segments]/route.ts:37; deploy/synthetic/compose.yaml:502-508; deploy/production/M33_AUTHORITY_COMMISSIONING.md. |
| Accountable team | Identity owner with infrastructure owner (commissioning); Newest Claude (M33 screens); integration lead (ownership, see REM-029) |
| Proposed fix | Commission the identity database with TLS and the two restricted logins per M33_AUTHORITY_COMMISSIONING.md; supply the connections to web. Do not turn on the in-process synthetic identity on a live system. Show 'not commissioned' on M40 health instead of a 503 on a staff page. |
| Acceptance test | As access-approver, EN and FR: 0 of at least 20 /api/m33 calls return 5xx across three visits 10 minutes apart; all 7 screens load; one request is approved by a second person and appears in audit; self-approval refused; one session is revoked and the revoked browser is refused on its next request; a caller without authority gets 403, never 503; audit chain reads chainOk:true. |
| Can test now on synthetic data? | yes (disposable stack with TLS PostgreSQL); needs hospital input for the real identity provider and the approver role |
| Depends on | Codex ACR-03, ACR-04. REM-029. REM-017. |
| Release decision | must fix before go-live |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. Route and compose lines read in the local checkout. Deterministic configuration gap, not a code defect and not intermittent. |
| Reviewer reports | 03, 04, 09, 10, 05 |

#### REM-008 Staff sign-in runtime role owns its database and four tables; row security off; its audit can be altered by the application

| Field | Detail |
|---|---|
| Priority tier | P0 data exposure |
| Root-cause label | RC-SIGNIN-DB-OWNERSHIP |
| Type | CONFIRMED FAILURE |
| Modules | M33, G, M39 |
| Affected scenario IDs | 10 (1 failed, 9 blocked): G-S01-T02, G-S02-T01, G-S02-T02, G-S02-T03, G-S02-T04, M33-S06-T01, W46-T01, W46-T02, W46-T03, W46-B01 |
| Evidence | Audit: evidence/signin-boundary.json; evidence/runtime-posture.json (signin_synthetic_test scoped 4, enabled 0); evidence/supporting-db.json (staff-signin lane cases [], mavenExit 1; audit not forwarded); evidence/module-python.json case 198 (no fence decision). Source: deploy/synthetic/init/staff-signin-init.sh:49; services/staff-signin/db/migration/V001__staff_credentials.sql (no RLS, no GRANT). |
| Accountable team | Identity owner with infrastructure/database owner; Codex (cell boundary and grants) |
| Proposed fix | Separate non-login owner role; runtime role gets table grants only (no delete, truncate or DDL); enable and force row security keyed on the cell; create the database through db-init.sh; record the fence decision; forward the sign-in audit (REM-012). |
| Acceptance test | On PostgreSQL 18.6 as medicuria_signin_runtime: ALTER TABLE ... DISABLE TRIGGER, DROP TRIGGER, DELETE and TRUNCATE on audit, CREATE TABLE, and a read of another cell's credentials are each refused (6 of 6). Catalogue: runtime role owns 0 objects; relrowsecurity and relforcerowsecurity true on 4 of 4 tables. The staff-signin test lane runs with a non-empty case list and exit 0. A staff ID sign-in still works in the browser. |
| Can test now on synthetic data? | yes |
| Depends on | Codex ACR-10. REM-017. |
| Release decision | must fix before go-live (before real credentials are loaded) |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. Script and migration read in the local checkout. Reviewer 01 cites 51 staff-signin tests in evidence/additional-services.json; reviewer 03 notes the same lane did not build in evidence/supporting-db.json. |
| Reviewer reports | 01, 03, 09, 10 |

#### REM-009 Hospital seal is returned to every signed-in account by a route already on main; a second member-readable image route waits locally

| Field | Detail |
|---|---|
| Priority tier | P0 data exposure |
| Root-cause label | RC-SEAL-MEMBER-READ |
| Type | AUDIT CLAIM CONTRADICTED + DECISION NEEDED |
| Modules | M29, R |
| Affected scenario IDs | 7 (7 blocked): M29-S01-T01, M29-S01-T02, M29-S04-T01, R61-T01, R61-T02, R61-T03, R61-T04 |
| Evidence | Source (GitHub main e9b8f77, read with git show by reviewer 08): FacilityDisplayApi.java lines 22-25 returns FacilityProfileService.Values including sealMediaType and sealBase64 to any facility member. Local untracked: FacilityImagesApi.java, FacilityImages.java:23 (kinds logo, seal, watermark), V501__m29_facility_images.sql. Audit: evidence/security-tests.txt test 128 (not ok, local); evidence/github-display-test.json (exit 0 at e9b8f77); scenarios/primary-controls.json rows 157-167 (display route 200 for every role). |
| Accountable team | Hospital management (who may hold the seal); Newest Claude (M29); integration lead (operations-core lease); Codex (roles per image kind) |
| Proposed fix | Hospital names the audience per kind. Remove the seal from the member display payload; serve it only to roles that print sealed documents, or apply it server-side at print time. Hold the local image change until then; update test 128 in the same change. |
| Acceptance test | Request-level matrix on PostgreSQL 18.6 with the restricted role, on both the display route and the image routes: for each of logo, seal, watermark, an allowed role gets 200 with the correct digest; a member outside the audience gets 403 and 0 bytes; another facility gets 403/404; signed out gets 401; writes succeed only with m29:settings_manage. tests/hospital_display_profile_access.test.mjs passes on merged source. |
| Can test now on synthetic data? | yes; needs hospital input (which roles stamp documents) |
| Depends on | Codex ACR-11. Hospital decision. |
| Release decision | must fix before go-live (decision on the route already on main); local change: hold the merge |
| Confidence | Display route read at GitHub main e9b8f77 by reviewer 08; not executed. Reviewer 08 did not call the demo, so whether a seal is stored there is unknown. Local image files exist only in the working copy. |
| Reviewer reports | 08, 03, 10 |

#### REM-010 12 retired permissions still granted to 7 demo accounts; refresh and pilot-role scripts can preserve removed grants

| Field | Detail |
|---|---|
| Priority tier | P0 data exposure |
| Root-cause label | RC-RETIRED-GRANTS |
| Type | CONFIRMED FAILURE |
| Modules | M01, M04, M14, M20, M26, M28, M33 |
| Affected scenario IDs | None. No ledger scenario covers this finding. |
| Evidence | Codex RBAC follow-up: scratchpad/rbac/README.md, grant-trace.json (314 of 326 unattributed grants match current source; 12 match a definition removed by commit a211e72f). Scripts at c30e2303: deploy/synthetic/init/refresh-personas.sh lines 10-15; deploy/synthetic/init/pilot-roles.sh lines 29-43. Accounts: surgeon, ward manager, admission approver, accountant, insurance clerk, clinical dietitian, facility administrator. |
| Accountable team | Identity owner and infrastructure owner (install scripts); Codex (intended definitions); hospital management (approved duties) |
| Proposed fix | Reconcile the seven roles to the intended definitions. Make both scripts remove a grant that the catalogue no longer lists (replace, not union; do not skip known personas). Keep personal identities and independent approvers. |
| Acceptance test | On an upgraded disposable installation with a fresh sign-in per role: 12 of 12 withdrawn actions are refused by the owner service; authorised colleagues still complete the same actions; re-running each script after removing one grant from the catalogue leaves 0 residual grants; clinical-feed service identity and audience verified. |
| Can test now on synthetic data? | yes; production duties need hospital input |
| Depends on | Codex follow-up (grant-trace.json). REM-007. |
| Release decision | must fix before go-live (the pilot role script is the pilot install path) |
| Confidence | Codex states high confidence for the configuration finding. Whether any listed permission was used is unverified. No ledger scenario covers it. |
| Reviewer reports | RBAC follow-up (Codex); independent check in reviewer report 11 (`11-rbac-followup.md`) |
| Added after the RBAC follow-up review | All 12 grants and all 314 source attributions were re-checked in git and hold. No test ran as any of the seven accounts, so whether the 12 are usable or refused is MISSING EVIDENCE. **Production has the same behaviour by design** (read in source, not executed): `install_standard_role_profiles` in `services/identity/db/hospital_role_profiles_v1.sql` inserts with ON CONFLICT DO NOTHING, a profile change never alters a grant already approved, and grant sync leaves rows it does not know (`deploy/production/M33_GRANT_SYNC.md`). A tightened role therefore does not reach current holders on upgrade. Extra fix: a drift report listing every holder whose grants exceed the current profile, and a reviewed revoke-and-reapprove step in the upgrade runbook. Extra acceptance: tighten one profile on a disposable identity database, upgrade, and the report lists every affected holder (0 missed); after the reviewed revoke, a fresh sign-in and a session older than the change are both refused within the token lifetime (900 s). Highest-risk of the 12: clinical-dietitian `m26:clinical_feed` (can write allergy and fasting data to the kitchen service) and admission-approver `patient:merge-decide`. Hospital decision still needed on intended duties (for example, the HR officer holds staff, contract, payroll-prepare and payment-instruct together). |

#### REM-011 'Patient records behind a figure' (M28-S26) is live with no specification, no scenario and no centrally forwarded read audit

| Field | Detail |
|---|---|
| Priority tier | P0 data exposure |
| Root-cause label | RC-SPEC-REGISTER-DRIFT |
| Type | MISSING EVIDENCE |
| Modules | M28, M34 |
| Affected scenario IDs | 2 (2 blocked): M28-S01-T02, M28-S02-T02 |
| Evidence | Audit: evidence/acceptance-checks.json (verify_spec_extraction.py exit 1 naming M28-S21 to S27); ledger has scenarios for M28-S01 to S05 only; evidence/supporting-db.json (statistics_record_read_audit not forwarded). The two IDs listed are the nearest scenarios; none tests this screen. |
| Accountable team | Newest Claude (M28); Codex (permission and holders); hospital management (who may open records) |
| Proposed fix | Switch M28-S26 off for go-live, or specify it, add four acceptance cases and test it. Forward its read audit (REM-012). |
| Acceptance test | An allowed role opens only records inside its facility and domain; a denied role gets a refusal with 0 patient fields; a suppressed small cell cannot be opened; 3 of 3 reads appear in the central audit store with actor and time. |
| Can test now on synthetic data? | yes |
| Depends on | REM-012, REM-034. Codex ACR-A6. |
| Release decision | must fix before go-live (switch off, or test first) |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. |
| Reviewer reports | 08, 10 |

#### REM-012 Three audit tables are not forwarded to central audit: consultations, staff sign-in, statistics record reads (a lower bound)

| Field | Detail |
|---|---|
| Priority tier | P0 data exposure |
| Root-cause label | RC-AUDIT-RELAY-GAP |
| Type | CONFIRMED FAILURE |
| Modules | M34, M33, M28, M03 |
| Affected scenario IDs | 1 (1 blocked): M34-S01-T01 |
| Evidence | Audit: evidence/supporting-db.json lane audit-relay, lanes/2/cases/17 (SourceRegistryCoverageTest.everyAuditTableIsMappedOrExplicitlyExcluded failure; receipt names no table). Source, reproduced statically: services/audit-relay/config/sources.json (35 mapped, 22 excluded, 3 unaccounted of 60); clinical-core V421, staff-signin V001, clinical-core V460. The listed ID is the nearest scenario; reviewer 03 groups J (305) and O (47) hold all audit-related IDs. |
| Accountable team | Newest Claude (M34); Original Claude (clinical-core tables); identity owner (sign-in grant); integration lead (lease); hospital privacy lead (any exclusion) |
| Proposed fix | Map each table or exclude it with a written reason. Give the relay a read grant on sign-in. Widen the coverage rule to access logs with other names (telemetry_access_log, disclosures, document_print_events, m14_emergency_exceptions, settings_history). |
| Acceptance test | SourceRegistryCoverageTest passes at a fixed commit. On the synthetic stack one consultation action, one staff sign-in and one statistics record read each appear in medicuria_audit.evidence_events within the relay interval: 3 source events, 3 delivered, 0 blocked. |
| Can test now on synthetic data? | yes |
| Depends on | REM-008. Codex ACR-A7. |
| Release decision | must fix before go-live |
| Confidence | Table names reproduced from the local checkout by reviewers 03 and 09; the Java test was not re-run. |
| Reviewer reports | 03, 09, 08 |

#### REM-013 Default branch unprotected on a public repository; scanner state unreadable; about 550 branches outside the leak search

| Field | Detail |
|---|---|
| Priority tier | P0 data exposure |
| Root-cause label | RC-MAIN-UNPROTECTED |
| Type | CONFIRMED FAILURE + DECISION NEEDED |
| Modules | SHARED |
| Affected scenario IDs | None. No ledger scenario covers this finding. |
| Evidence | Audit: evidence/github.json (protected:false, rules [], visibility public, codeScanning 403, secretScanning 404). Reviewer 03: 2,457 commits and about 27,300 objects on other branches not reachable from audited main (local tracking refs, not fetched). |
| Accountable team | Repository owner (GitHub admin); hospital/management (public or private) |
| Proposed fix | Protect main: pull request, one approving review by another person, required checks, no force push, no deletion. Turn on secret scanning with push protection and dependency alerts. Export the collaborator list. Decide whether the repository and backup branches stay public. |
| Acceptance test | Branch API returns protected:true with rules; a direct push and a force push to main by a write-level account are rejected; a commit with a planted test token is blocked; the collaborator list is exported and signed: 4 of 4 observed. |
| Can test now on synthetic data? | needs external integration: GitHub organisation admin access |
| Depends on | Owner decision on visibility. Codex ACR-A14. |
| Release decision | must fix before go-live |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. |
| Reviewer reports | 03 |

### P0 backup restoration with usable staff sign-in

#### REM-014 No backup holds what staff sign-in needs; the nightly backup was never scheduled and has run once

| Field | Detail |
|---|---|
| Priority tier | P0 backup restoration with usable staff sign-in |
| Root-cause label | RC-RECOVERY-SET-INCOMPLETE |
| Type | CONFIRMED FAILURE |
| Modules | M40, M33, G, W |
| Affected scenario IDs | 24 (24 blocked): G-S01-T02, G-S02-T01, G-S02-T02, G-S02-T03, G-S02-T04, M40-S03-T01, M40-S03-T02, M40-S03-T03, M40-S05-T01, M40-S05-T02, R45-T02, R47-T01, R47-T02, W14-T01, W14-T02, W14-T03, W14-B01, W40-T01, W40-T02, W40-T03, W46-T01, W46-T02, W46-T03, W46-B01 |
| Evidence | Audit: evidence/backup-targets.json (22 entries, includesCurrentSigninDatabase:false); evidence/backup-manifest.json (21 files, one set stamped 20261207T213521Z); evidence/reliability-mounted.json (guard test passes while blind). Source: deploy/synthetic/backup/targets.yml; BackupTargetsContextTest.databases() reads db-init.sh only; docs/program/handoffs/ui-v24-2026-12-05/backup-restore.md ('never run', scheduled task 'not created', no secrets or keys backed up); deploy/synthetic/init/secrets.sh lines 42-50. |
| Accountable team | Infrastructure/database owner (targets, globals, schedule, secrets custody); identity owner (sign-in and issuer material); Newest Claude (M40 guard test); hospital IT (key escrow) |
| Proposed fix | Write the recovery inventory: every database, cluster globals, secrets and signing keys, issuer configuration, document stores, chart values, image digests. Add sign-in to targets.yml and db-init.sh. Compare targets with the live pg_database list in the guard test. Back up secrets through a separately held encrypted path or write the regenerate-and-reset procedure. Create the scheduled task. Decide whether sign-in, HR and operations restore to one common point. |
| Acceptance test | Seed staff A (password, PIN, one assignment); back up; create staff B; destroy the stack and volumes on a disposable host; restore from the set and the written procedure only. Pass, all 8: A signs in with password and with PIN; A opens one patient record; A records one observation and reads it back; B cannot sign in; a locked account stays locked; pre-backup sign-in audit rows are present; a pre-restore token behaves as the procedure states; an unassigned staff member is refused. Adding an empty database makes BackupTargetsContextTest fail. Task Scheduler shows the nightly task and 3 consecutive nightly sets exist. |
| Can test now on synthetic data? | yes (disposable stack); needs hospital input for key custody and the production identity design |
| Depends on | REM-017, REM-008, REM-016. Codex ACR-14. |
| Release decision | must fix before go-live |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. Reviewer 01 did not query the scheduler or list the backup folder; 'never scheduled' rests on the project document and the single set in the receipt. Owner can confirm with schtasks /Query. |
| Reviewer reports | 01, 09, 10 |

#### REM-015 Shipped restore drill fails 21 of 21; archive soundness is unproven; the drill leaves a full data volume behind

| Field | Detail |
|---|---|
| Priority tier | P0 backup restoration with usable staff sign-in |
| Root-cause label | RC-RESTORE-DRILL-FAILS |
| Type | CONFIRMED FAILURE |
| Modules | M40, R, W |
| Affected scenario IDs | 24 (1 failed, 23 blocked): M40-S03-T04, M40-S03-T01, M40-S03-T02, M40-S03-T03, M40-S04-T01, M40-S04-T02, M40-S04-T03, M40-S04-T04, M40-S05-T01, M40-S05-T02, M40-S05-T03, M40-S05-T04, R45-T01, R45-T02, R45-T03, R45-T04, SW08-B03, W14-T01, W14-T02, W14-T03, W14-B01, W40-T01, W40-T02, W40-T03 |
| Evidence | Audit: evidence/restore.txt (RESULT: FAIL 21 failed, 0 passed); evidence/restore-diagnostic.json (38 placeholder roles; table DDL only, no rows, owners, grants, policies); evidence/restore-cleanup.json. Source: restore-drill.sh line 51 (grep count roughly doubles 'expected'), line 54 (--no-owner --no-acl into a bare server), line 30 (docker rm -f without -v). A separate service path passes: LogicalBackupRestorePgTest (evidence/service-db.json /lanes/16/cases/17). |
| Accountable team | Infrastructure/database owner; Newest Claude (M40 test suite) |
| Proposed fix | Add pg_dumpall --globals-only --no-role-passwords to each set and the manifest. Create roles from it before restoring; restore with owners and grants; count tables from the archive's object-type column; record per-table row counts at backup and compare after restore; fail on zero rows where the source had rows; remove the drill volume (docker rm -f -v or tmpfs). |
| Acceptance test | On an empty PostgreSQL 18.6 host run by the normal recovery operator: RESULT: PASS for every database including sign-in; 0 restore errors; restored row count equals the recorded count for every table; policies, forced-RLS tables, owners and grants equal the source catalogue; each *_runtime role owns nothing and lacks BYPASSRLS. Negative: a set with one role removed and a set with one table emptied both report FAIL. Docker volume count unchanged after one passing, one failing and one interrupted run. |
| Can test now on synthetic data? | yes; a witnessed run by the hospital operator needs the hospital |
| Depends on | REM-014. Codex ACR-A13 (post-restore grants and policies). |
| Release decision | must fix before go-live |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. Script lines read in the local checkout. The meaning of rows=1 in several databases (including hr with 36 tables) is unexplained. |
| Reviewer reports | 01 |

#### REM-016 All 25 dump files and the checksum manifest are readable and changeable by ordinary Windows users; dumps are plain text

| Field | Detail |
|---|---|
| Priority tier | P0 backup restoration with usable staff sign-in |
| Root-cause label | RC-BACKUP-ACL |
| Type | CONFIRMED FAILURE |
| Modules | M40 |
| Affected scenario IDs | 5 (5 blocked): M40-S03-T01, M40-S03-T02, M40-S03-T03, SW08-B03, W40-T02 |
| Evidence | Audit: evidence/backup-permissions.json (26 entries; S-1-5-11 Modify and S-1-5-32-545 ReadAndExecute, inherited). Source: backup-nightly.sh (pg_dump -Fc as medicuria_backup_reader); deploy/synthetic/init/db-init.sh line 71 (BYPASSRLS, pg_read_all_data); restore-drill.sh line 21 (trusts the co-located manifest). Listed IDs are the nearest scenarios; none tests file permissions. |
| Accountable team | Infrastructure owner; hospital privacy lead (access list); owner decides on the four ad hoc dumps (institutional data is never deleted by agents) |
| Proposed fix | Remove inheritance on every backup folder; grant only the backup identity (write) and named restore operators (read). Script refuses to run on a wider ACL. Encrypt each dump (tools/m40_encrypt_backup_artifact.py). Hold the manifest or its signature where the writer cannot change it. Keep one off-machine copy with retention lock. |
| Acceptance test | As a standard Windows user outside the backup group: list, read, copy, modify and delete are each denied on every dump and the manifest (5 of 5); icacls shows no S-1-5-11, S-1-5-32-545 or Everyone entry. One byte changed by an administrator: the drill refuses the file using the independently held checksum. Restore from the off-machine copy succeeds. |
| Can test now on synthetic data? | yes; off-site store and key custody need hospital input |
| Depends on | Codex ACR-A12 (who may read a full database copy; backup reader role). |
| Release decision | must fix before go-live (do before any real data is dumped) |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. Exposure by ACL; no actual access shown. File owner, volume encryption and network sharing are not in the receipt. |
| Reviewer reports | 01 |

#### REM-017 deploy/production contains no staff sign-in service; the identity design for go-live is undefined

| Field | Detail |
|---|---|
| Priority tier | P0 backup restoration with usable staff sign-in |
| Root-cause label | RC-NO-PRODUCTION-SIGNIN |
| Type | DECISION NEEDED |
| Modules | M33, G |
| Affected scenario IDs | 8 (8 blocked): G-S01-T01, G-S01-T02, G-S01-T03, G-S01-T04, G-S02-T01, G-S02-T02, G-S02-T03, G-S02-T04 |
| Evidence | Source: a search of deploy/production for staff-signin, staff_signin and medicuria_signin returns nothing; the service exists only as a synthetic add-on (commits 84f5846e9, eef4501ee, 9 December). deploy/production/BACKUP_RESTORE_RUNBOOK.md restore steps 5 and 6 do not fit the sign-in database (owns objects; uses signin_migrations). |
| Accountable team | Hospital management and IT (identity provider); identity owner; infrastructure owner (chart) |
| Proposed fix | Decide which sign-in goes live: hospital identity provider, staff ID and PIN service, or both. Write the production install (chart entry, secrets, migration job) and the matching restore checks. |
| Acceptance test | Decision recorded. A production-shaped install signs in one staff member with the chosen method, with MFA and recovery where chosen; the runbook restore check passes for that database; G-S01 and G-S02 primary cases run against it. |
| Can test now on synthetic data? | needs hospital input; real sign-in, MFA and recovery need external integration: hospital identity provider |
| Depends on | Hospital decision. REM-008. |
| Release decision | must fix before go-live |
| Confidence | Read in source at the local checkout (branch restore/owner-dec-7-8, 51f0e5b3b); not executed. Found by reviewers 01 and 03; not in the audit. |
| Reviewer reports | 01, 03, 09 |

#### REM-018 Hospital RPO and RTO are unproven: WAL archiving off, one host, last dump 38 hours old at audit time

| Field | Detail |
|---|---|
| Priority tier | P0 backup restoration with usable staff sign-in |
| Root-cause label | RC-RPO-RTO-UNPROVEN |
| Type | MISSING EVIDENCE |
| Modules | M40, M39, R, W |
| Affected scenario IDs | 35 (2 failed, 33 blocked): M39-S05-T02, M40-S01-T04, M40-S06-T04, M40-S01-T01, M40-S01-T02, M40-S01-T03, M40-S02-T01, M40-S02-T02, M40-S02-T03, M40-S02-T04, M40-S06-T01, M40-S06-T02, M40-S06-T03, R45-T01, R45-T02, R45-T03, R45-T04, R47-T01, R47-T02, R47-T03, R47-T04, W14-T01, W14-T02, W14-T03, W14-B01, W28-T01, W28-T02, W28-T03, W55-T01, W55-T02, W55-T03, W56-T01, W56-T02, W56-T03, W56-B01 |
| Evidence | Audit: evidence/capacity-config.json (archive_mode off, synchronous_standby_names pg-a); evidence/point-in-time.txt; evidence/encrypted-pitr.json (5,000 rows, 41.081 s, local-test key and object store, scope 'not an RPO/RTO for any hospital cell'); scenarios/workflow-round-restart.json (about 21 minutes from command to checks; Docker Desktop started by hand). deploy/production/BACKUP_RESTORE_RUNBOOK.md ('never executed against a production system'). |
| Accountable team | Infrastructure/database owner; hospital management and IT (signed targets, witness); Newest Claude (M40 tooling) |
| Proposed fix | Hospital signs RPO and RTO per failure class. Enable WAL archiving with encrypted off-host shipping. Remove the single-host dependency or record it as an accepted pilot risk with a paper downtime procedure. Make host and stack start unattended. Decide the hosting platform (the encrypted PITR tooling refuses Windows). |
| Acceptance test | Representative environment at expected data size, independent witness, continuous marker writes. Host and volumes destroyed, restore from off-host material only: data loss within the signed RPO (audit proposes 5 min); a staff member signs in and completes one clinical read and write within the signed RTO (audit proposes 60 min), timed from incident declaration; exactly one writable primary. Host reboot: stack healthy and sign-in works with 0 manual steps. |
| Can test now on synthetic data? | needs representative recovery environment and hospital input; WAL archiving, local PITR of all databases, unattended restart and a 10 GB restore-time curve can be tested now |
| Depends on | REM-014, REM-015, REM-027. Hospital-signed RPO/RTO. Codex ACR-A13. |
| Release decision | must fix before go-live |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. The 41 s figure must not be quoted as an RTO. |
| Reviewer reports | 01, 04 |

### P0 prescribing-to-pharmacy handoff

#### REM-019 Release gate reads a NULL interaction-content version as 0 and refuses every reviewed order when no interaction content is installed

| Field | Detail |
|---|---|
| Priority tier | P0 prescribing-to-pharmacy handoff |
| Root-cause label | RC-RX-INTERACTION-GATE |
| Type | CONFIRMED FAILURE + AUDIT CLAIM CONTRADICTED |
| Modules | M08, M13, M09, M07, W, R |
| Affected scenario IDs | 35 (35 blocked): M08-S01-T03, M08-S02-T01, M08-S02-T03, M08-S03-T03, M08-S04-T01, M08-S04-T03, M08-S05-T01, M08-S05-T03, M08-S06-T01, M08-S06-T02, M08-S06-T03, M08-S07-T03, M13-S01-T01, M13-S01-T03, M13-S02-T01, M13-S02-T03, M13-S03-T01, M13-S03-T02, M13-S03-T03, M13-S04-T01, M13-S04-T02, M13-S04-T03, M13-S05-T01, M13-S05-T02, M13-S05-T03, M13-S06-T03, M13-S07-T03, R11-T01, R11-T02, R11-T03, R11-T04, W05-T01, W05-T02, W05-T03, W05-B01 |
| Evidence | Audit: scenarios/workflow-round-medication-jdbc.json (storedVersion null, productionMapper 0); evidence/service-db.json, evidence/clinical-followup.json, evidence/canonical-services.json (MedicationPgIntegrationTest 24 pass, 10 error, three runs); evidence/pharmacy-peer.json (ReleaseAuthorityRealM08PgIntegrationTest 5 pass, 8 error, 1 failure, one run); scenarios/service-cases.json /cases/473-504 and /cases/1344-1355. Source: services/clinical-core/src/main/java/org/medicuria/medication/MedicationInteractions.java:155 (wasNull() after an intervening getString), :158; correct sibling at :142; fixture MedicationPgSupport.java lines 68-74. Same pattern, latent: services/pharmacy-core/src/main/java/org/medicuria/pharmacy/FeedRelay.java:166. |
| Accountable team | Original Claude (M08, M13); integration lead (clinical-core file lease; record the Issue #71 reading that this is a defect fix) |
| Proposed fix | Read the nullable column and test it before touching another column (r.getObject(2,Integer.class) or capture wasNull() immediately). Change nothing in the comparison, enforce() or MedicationRelease.issue line 66. Do not weaken fixtures. Fix FeedRelay.java:166 the same way and add a constraint or test. |
| Acceptance test | New PostgreSQL test on requireReviewed, 4 cases: no content + acknowledged review gives a ticket (201); no content + no review gives interaction_review_required; content activated after review refuses until re-reviewed; review at version N refuses at N+1. Then MedicationPgIntegrationTest 34 of 34 and ReleaseAuthorityRealM08PgIntegrationTest 14 of 14 on fresh PostgreSQL 18.6 with the restricted runtime role at one commit, Surefire XML attached. If lostIssueResponseReplaysTheSameTicket still sees 0 tickets, open a separate idempotency defect. |
| Can test now on synthetic data? | yes |
| Depends on | File lease from the integration lead. Issue #71 reviewer informed. |
| Release decision | must fix before go-live |
| Confidence | Source line read by reviewers 02, 06 and 07 in the local checkout; reviewer 02 confirmed the file hash equals the audited commit e9b8f77 (92587a7f...70dcc). Attribution of all 19 failing cases to this line is by source reading and the auditor's diagnostic text; receipts hold no error messages. Fails safe: cannot release an unreviewed order. |
| Reviewer reports | 02, 06, 07 |

#### REM-020 19 release-safety assertions never executed against the real M08; no prescription-to-dispensing journey exists in any browser

| Field | Detail |
|---|---|
| Priority tier | P0 prescribing-to-pharmacy handoff |
| Root-cause label | RC-RX-RELEASE-CONTROLS-UNRUN |
| Type | MISSING EVIDENCE |
| Modules | M08, M13, M09, W |
| Affected scenario IDs | 15 (15 blocked): M08-S03-T01, M08-S04-T01, M08-S04-T02, M08-S06-T01, M08-S06-T02, M08-S07-T01, M13-S03-T01, M13-S03-T02, M13-S04-T01, M13-S05-T01, W05-T01, W05-T02, W05-T03, W05-B01, W50-T02 |
| Evidence | Audit: scenarios/service-cases.json /cases/473-504, /cases/1344-1355 (cancellation, allergy change after review, expiry, one-use and replay, concurrency, care and facility scope, handover); scenarios/workflow-round-stack.json (disposable browser stack had no pharmacy service). Classes the audit did not select: MedicationHttpPgIntegrationTest, MedicationContentBindingPgIntegrationTest, M08IssuanceToM09RecordPgIntegrationTest, DoseAdministrationHttpPgIntegrationTest, MedicationWorklistHttpPgIntegrationTest, AllergyHttpPgIntegrationTest. |
| Accountable team | Original Claude (M08, M09, M13) |
| Proposed fix | After REM-019: rerun both suites plus the six unselected classes; then one browser journey on a stack that includes pharmacy-core, then on the installed build. |
| Acceptance test | Every named assertion passes at one commit with Surefire XML. Browser: prescriber authorises, pharmacist reviews, ticket issued, prepared, handed over, nurse records administration, same order version and patient on each step; after a retry ticket count is exactly 1 and decision count exactly 1 per dispense; second run with an allergy added after review: the ticket is denied. A clean refusal behind a lost response surfaces the refusal code, not 'outcome unknown'. |
| Can test now on synthetic data? | yes; label and dispensing printers and barcode scanning need physical devices |
| Depends on | REM-019, REM-022, REM-028. |
| Release decision | must fix before go-live |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. Reviewer 02 predicts MedicationHttpPgIntegrationTest fails today for the same reason; that is a prediction, not an observation. |
| Reviewer reports | 02, 06, 07 |

#### REM-021 No test runs with real interaction content (block, override, clear, stale review); hospital must decide whether go-live may run with none

| Field | Detail |
|---|---|
| Priority tier | P0 prescribing-to-pharmacy handoff |
| Root-cause label | RC-RX-CONTENT-DECISION |
| Type | DECISION NEEDED + MISSING EVIDENCE |
| Modules | M08, M13, M30 |
| Affected scenario IDs | 6 (6 blocked): M08-S03-T02, M08-S04-T02, M30-S05-T01, W23-T01, W23-T02, W23-T03 |
| Evidence | Source: no test in services/clinical-core/src/it, src/test or services/pharmacy-core/src activates interaction content or asserts interaction_contraindicated / interaction_override_required (only a message-mapping unit test in PharmacyGateTest); no seed, migration or deploy file installs M08_INTERACTION_CONTENT; schema V471 line 36. Audit: darkByDefaultAndEnablingNeedsBothFlagAndReference and shippedConfigurationIsEmptyAndRefuses pass (module refuses on shipped configuration). |
| Accountable team | Hospital pharmacy lead and clinical lead (interaction list, override reasons, formulary, high-alert list, release policy; the written decision); Original Claude (tests, commissioning check); Newest Claude (M30 activation) |
| Proposed fix | Hospital decides in writing: (a) content must be active before M08/M13 are enabled, with a commissioning check that refuses otherwise; or (b) the acknowledged 'not checked' mode is allowed, for how long, with what manual check. Confirm whether a CLEAR screen needs no pharmacy review. Add tests that activate a synthetic two-pair content version through maker-checker. |
| Acceptance test | With synthetic pairs: a BLOCK pair yields interaction_contraindicated and 0 rows in medication_release_tickets; an OVERRIDE_REQUIRED pair needs a listed reason and medication:override and the override is audited with actor and reason; CLEAR behaves as the hospital decided; a review goes stale when content version or findings change. Hospital decision on file; real list approved through the maker-checker screen. |
| Can test now on synthetic data? | yes (mechanism, synthetic pairs); needs hospital input (real list, decision, Issue #71 sign-off) |
| Depends on | REM-019. Hospital decision. REM-049. |
| Release decision | must fix before go-live (decision); real content before prescribing is switched on |
| Confidence | Read in source at the local checkout (branch restore/owner-dec-7-8, 51f0e5b3b); not executed. Not raised by the audit. Whether the installed demo holds interaction content was not queried. |
| Reviewer reports | 02, 06, 08 |

#### REM-022 Prescriber, authoriser and pharmacist are refused reads on their own medication screens; one capability covers both review and release

| Field | Detail |
|---|---|
| Priority tier | P0 prescribing-to-pharmacy handoff |
| Root-cause label | RC-RX-ACCESS |
| Type | MISSING EVIDENCE |
| Modules | M08, M13 |
| Affected scenario IDs | 6 (6 blocked): M08-S01-T01, M08-S03-T01, M08-S04-T01, M08-S07-T01, M13-S03-T01, M13-S04-T01 |
| Evidence | Audit: scenarios/primary-controls.json rows 57, 86, 87; scenarios/account-workflows.json /rows/44/tasks/8; scenarios/screen-layout.json rows 302, 304. Source: MedicationJdbc.java:482 and MedicationRelease.java:42 (single capability medication:release:request); HTTP test uses one token to authorise, review, issue and consume. |
| Accountable team | Codex (decision); Original Claude (apply) |
| Proposed fix | Codex rules on each 403 (missing grant or call to remove) and on whether prescriber, reviewing pharmacist and releasing pharmacist must be different people. |
| Acceptance test | Each of second-doctor, prescription-authorizer, pharmacist and pharmacy-technician completes its screen's primary action with 0 unexpected 403; if separation is required, the same identity attempting review and release is refused. |
| Can test now on synthetic data? | yes after Codex answers |
| Depends on | Codex ACR-A2, ACR-A3. |
| Release decision | must fix before go-live |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. Browser receipts mask paths, so the refused service is not always named. |
| Reviewer reports | 02, 06, 07 |

### P0 availability at 5,000 patients/day with 500 staff signed in

#### REM-023 Configured connection pools total about 185 against 97 usable PostgreSQL connections on the demo; about 470 against an unsized database in the production chart

| Field | Detail |
|---|---|
| Priority tier | P0 availability at 5,000 patients/day with 500 staff signed in |
| Root-cause label | RC-CONNECTION-BUDGET |
| Type | CONFIRMED FAILURE |
| Modules | M40, SHARED |
| Affected scenario IDs | 3 (3 blocked): M40-S01-T01, M40-S01-T02, R45-T01 |
| Evidence | Audit: evidence/capacity-config.json (client backend 79, max_connections 100, superuser_reserved 3); evidence/runtime-posture.json (44 databases on one cluster). Source: services/*/src/main/resources/application.yml (maximum-pool-size 8, socketTimeout 300); persistence/PooledDataSource.java; SyntheticTestCompositionRoot.java:361; EvidenceIssuerGateway.java:56; apps/web/app/api/m33/*/route.ts:27; deploy/production/chart/medicuria/values.yaml (no pool-size value, no max_connections guidance). Listed IDs are the nearest scenarios; none tests this. |
| Accountable team | Infrastructure/database owner; integration lead (chart values); each service owner for its pool value; hospital IT (DBA) |
| Proposed fix | Write a connection budget: sum of replicas x pool max per cluster at or under 80% of usable connections, including rolling-update surge. Expose pool size as a chart value with a preflight that fails over budget. Raise max_connections with matching memory or add a pooler (first prove SET LOCAL scoping and per-connection cell options survive it). Set idle timeout 60-120 s; cut socketTimeout for interactive paths. |
| Acceptance test | CAP-01: the preflight fails when the sum exceeds 80% of usable connections. At 500 sessions and busy-hour arrivals for 60 min: peak client backends at or under 80% of the usable limit; 0 occurrences of 53300 too_many_connections; Hikari pending threads p99 = 0 and acquire time p99 at or under 50 ms per pool; same after killing one replica of every service. |
| Can test now on synthetic data? | yes (arithmetic, preflight, disposable-stack test with 6-8 services); final values need hospital input |
| Depends on | None; do first, every load result depends on it. Codex ACR-A15 if a pooler is introduced. |
| Release decision | must fix before go-live (before any load test) |
| Confidence | Pool arithmetic from the local checkout by reviewer 04. No exhaustion event on 9 December is evidenced. |
| Reviewer reports | 04 |

#### REM-024 Triage board p95 about 15 s under mixed load: 30 times the 500 ms read target; cost grows per open patient

| Field | Detail |
|---|---|
| Priority tier | P0 availability at 5,000 patients/day with 500 staff signed in |
| Root-cause label | RC-TRIAGE-QUEUE-LATENCY |
| Type | CONFIRMED FAILURE |
| Modules | M03, R, W |
| Affected scenario IDs | 6 (1 failed, 5 blocked): M03-S01-T04, M03-S01-T01, M03-S01-T02, M03-S01-T03, R05-T02, W01-T01 |
| Evidence | GO_LIVE_GAPS_2026-12-06.md section 6 (p50 10-12 s, p95 about 15 s; cold read of 837 open patients 3.7-5.3 s; six round trips per open patient). Source: TriageFacilityQueueHttpHandler.java:118-119 (5 s cache, 30 s maximum staleness, 25 s wait, Semaphore(3) per process). |
| Accountable team | Original Claude (M03, clinical-core); integration lead (lease); hospital clinical lead (sign-off on the summary and access proof) |
| Proposed fix | Stored per-case summary kept current on write, one indexed read per board; share or remove the per-process cache; measure with the production consent source enabled. |
| Acceptance test | CAP-03: 2,000 open cases, production consent check on, 100 sessions polling both views every 30 s, 21 arrivals/min for 60 min: queue endpoint p95 at or under 500 ms and p99 at or under 1.5 s at the service edge; a new arrival visible within 5 s at p99; 0 responses of 503; board equals a direct count of open cases. |
| Can test now on synthetic data? | yes (disposable stack with seeded open cases; never the shared demo) |
| Depends on | REM-023. Codex ACR-A16 (how per-patient access is proven for the board). Hospital: case dwell time, number of triage points. |
| Release decision | must fix before go-live |
| Confidence | Historical measurement of 6 December on one host; commit of the tested image unknown; not re-run on 9 December. Handler constants read in the local checkout. |
| Reviewer reports | 04 |

#### REM-025 No test exists at 500 signed-in staff or 5,000 patients a day; the ledger has no load, latency or soak scenario

| Field | Detail |
|---|---|
| Priority tier | P0 availability at 5,000 patients/day with 500 staff signed in |
| Root-cause label | RC-NO-LOAD-EVIDENCE |
| Type | MISSING EVIDENCE |
| Modules | M40, SHARED |
| Affected scenario IDs | None. No ledger scenario covers this finding. |
| Evidence | Source: deploy/synthetic/load/dashboards-load.mjs, writes-load.mjs, lib.mjs only (closed-loop, six shared sessions, hard-coded demo host). GO_LIVE_GAPS_2026-12-06.md section 6 (write p95 2.5-3.5 s at about 100-120 patients/min, 5-6 times the required peak, generator on the same host). Reviewer 04 scripted search of all 1,518 scenarios: no load scenario. |
| Accountable team | Infrastructure owner (harness); integration lead; hospital management (workload manifest: clinic hours, arrival curve, staff by role and shift) |
| Proposed fix | Build an open-model harness (k6 or Gatling) on a separate machine with 500 distinct seeded staff identities. Add CAP-01 to CAP-08 to the register. Baseline each command at concurrency 1, then at 17, 21 and 35 arrivals/min. Plan on 17-21 arrivals/min at peak, not 10. Review page opens that fire 30+ calls and the 4 s cashier polling. |
| Acceptance test | CAP-02: every command p95 at or under 750 ms and top-20 reads p95 at or under 500 ms at concurrency 1. CAP-04 ramp 50/125/250/500 sessions: same targets, error rate at or under 0.1%, connections at or under 80%, pool pending 0. CAP-05 12-hour day: 5,000 arrivals = 5,000 committed encounters, 0 lost and 0 duplicate commands, outbox age p99 at or under 5 s, sign-in p95 at or under 3 s at shift change. CAP-06 surge at 35/min: p95 back in target within 5 min. CAP-07 soak 24 h then 72 h: p95 drift at or under 10%, heap and connections flat. |
| Can test now on synthetic data? | yes for CAP-01 to CAP-03 and the 50/125 ramp on the dev PC; CAP-04 at 250/500 and CAP-05 to CAP-07 need a production-equivalent environment |
| Depends on | REM-023 first; REM-024; REM-027; hospital workload figures. |
| Release decision | must fix before go-live |
| Confidence | Capacity is unmeasured, not a measured failure. The 3,000 visitors are physical people and add no system load: no visitor log, pass or register exists in source (see REM-068). |
| Reviewer reports | 04 |

#### REM-026 No database-leader failover, node-loss or standby-loss test; writes block if the only synchronous standby stops; host does not restart unattended

| Field | Detail |
|---|---|
| Priority tier | P0 availability at 5,000 patients/day with 500 staff signed in |
| Root-cause label | RC-FAILOVER-UNTESTED |
| Type | MISSING EVIDENCE |
| Modules | M40, M38, M39, W |
| Affected scenario IDs | 63 (1 failed, 62 blocked): G-S01-T02, G-S10-T02, G-S11-T01, M09-S01-T03, M09-S02-T03, M09-S03-T03, M09-S04-T03, M09-S05-T03, M11-S05-T02, M23-S03-T01, M23-S03-T02, M24-S01-T03, M24-S02-T03, M24-S03-T03, M24-S04-T03, M24-S05-T03, M24-S06-T03, M36-S01-T03, M36-S02-T03, M36-S03-T03, M36-S04-T03, M36-S05-T02, M36-S05-T03, M38-S01-T04, M38-S01-T01, M38-S01-T02, M38-S01-T03, M38-S02-T03, M38-S03-T03, M38-S04-T01, M38-S04-T02, M38-S04-T03, M38-S05-T02, M38-S05-T03, M39-S05-T01, M39-S05-T02, M40-S02-T03, M40-S03-T01, M40-S03-T02, M40-S03-T03, M40-S04-T02, M40-S04-T03, M40-S05-T03, M40-S06-T03, R30-T01, R30-T04, R45-T02, SW08-B03, W04-T02, W12-T01, W12-T02, W12-T03, W12-B01, W14-T01, W14-T02, W28-T02, W40-T01, W40-T02, W40-T03, W56-T01, W56-T02, W56-T03, W56-B01 |
| Evidence | Audit: evidence/capacity-config.json; scenarios/workflow-round-restart.json (whole-host restart, about 21 minutes outage, manual Docker start). Source: deploy/synthetic/ha/node.sh (Patroni ttl 30, loop_wait 10, synchronous_mode true; no max_connections). Spring pools socketTimeout 300 s. |
| Accountable team | Infrastructure/database owner; Newest Claude (M40); hospital IT and management (durability policy, paper downtime procedure) |
| Proposed fix | Write the durability policy for standby loss. Rehearse leader kill, replica kill and standby stop on a disposable copy of compose.ha.yaml. Write and rehearse the paper-downtime and re-entry procedure. |
| Acceptance test | CAP-08a leader killed under busy-hour load: 0 acknowledged commands lost (reconcile by command ID), exactly one writable primary, writes resume within 60 s in the lab and 5 min in production. CAP-08b one replica of web, clinical-core and one other service removed: 5xx at or under 0.1% for 60 s then 0, no forced re-sign-in. CAP-08c standby stopped: behaviour equals the written policy. CAP-08d cold start: first clinician workflow within 15 min, 0 manual steps. |
| Can test now on synthetic data? | yes for CAP-08a, CAP-08c and a reduced CAP-08b on the dev PC; CAP-08b at real replica counts, CAP-08d and CAP-08e need a representative recovery environment and a witness |
| Depends on | REM-023, REM-018, REM-027. Codex ACR-A13. |
| Release decision | must fix before go-live |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. Patroni and pool constants read in the local checkout. |
| Reviewer reports | 04, 01 |

#### REM-027 The demo PC (8 CPU, 7.7 GiB) fell over under a few automated browsers; no production-equivalent environment exists for the pilot or for load and N-1 tests

| Field | Detail |
|---|---|
| Priority tier | P0 availability at 5,000 patients/day with 500 staff signed in |
| Root-cause label | RC-NO-PRODUCTION-EQUIVALENT-HOST |
| Type | DECISION NEEDED |
| Modules | M40, SHARED |
| Affected scenario IDs | None. No ledger scenario covers this finding. |
| Evidence | Audit: scenarios/workflow-round-environment.json (15:44 UTC host CPU 99%, demo login timed out at 12 s, Docker API timed out; 122 of 181, 30 of 261 and 35 of 145 rows errored). Source: deploy/production/chart/medicuria/values.yaml (application tier requests about 20 GiB, limits about 31 GiB, CPU limits 42 cores before PostgreSQL; default profile standalone with preferred anti-affinity; no autoscaler). |
| Accountable team | Hospital IT and management (hardware, nodes, storage); infrastructure owner |
| Proposed fix | Size and provide a pilot host and a production-equivalent test environment from the chart memory figures. Capture docker stats, JVM heap and OOM events on the next run. |
| Acceptance test | Environment exists with the agreed node count and memory. CAP-08b at N-1: all latency, connection and error criteria still met with one application node removed; error rate at or under 0.1% in the 60 s after removal, 0 after. |
| Can test now on synthetic data? | needs hospital input (hardware); needs representative recovery environment |
| Depends on | Hospital decision on hardware and hosting platform. |
| Release decision | must fix before go-live |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. Cause of the host saturation is not established. Every timing collected after about 15:11 UTC on 9 December is contaminated. |
| Reviewer reports | 04, 10 |

### P1 should fix before go-live

#### REM-028 No running image can be tied to a commit: 25 of 25 images have no revision label; containers come from three checkout folders

| Field | Detail |
|---|---|
| Priority tier | P1 should fix before go-live |
| Root-cause label | RC-IMAGE-PROVENANCE |
| Type | MISSING EVIDENCE |
| Modules | SHARED, M39, M40 |
| Affected scenario IDs | 116 (113 failed, 3 passed). Per group: G 8, M01 3, M02 4, M03 3, M04 2, M07 2, M08 1, M12 1, M14 5, M16 5, M17 7, M18 9, M20 6, M21 1, M22 3, M24 2, M26 1, M27 5, M28 4, M29 2, M32 3, M33 13, M34 4, M35 6, M36 2, M38 4, M39 1, M40 3, R 5, W 1. Full list: appendix-scenario-ids.json, key items["REM-028"].ids. |
| Evidence | Audit: evidence/runtime-posture.json (revision null on 25 of 25 images; 33 containers from D:\Medicuria\deploy\synthetic (16), a user-profile checkout (12, all four PostgreSQL), D:\medicuria-export-1c73a8089 (5)). Source: no org.opencontainers.image label in any Dockerfile or Compose file. |
| Accountable team | Integration lead and infrastructure owner (deployment) |
| Proposed fix | Pass the commit as a build argument and set org.opencontainers.image.revision, .source and .created; mark a dirty tree and refuse it for acceptance; write and commit a deploy manifest of service, digest and revision; reference images by digest for acceptance runs; deploy from one directory; expose the web revision on a version endpoint and record it in every evidence script. |
| Acceptance test | Inspect all running containers. Pass: 33 of 33 carry the same 40-character revision; that commit is on origin/main; none is dirty; all share one working directory; manifest digests match. |
| Can test now on synthetic data? | yes |
| Depends on | None. Unblocks every installed-build retest in this register. |
| Release decision | must fix before go-live (before any installed-build result counts as acceptance) |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. Affected IDs are the 113 failed and 3 passed scenarios observed on the installed demo (116). Demo evidence is reliable for finding defects, not for acceptance. |
| Reviewer reports | 10, 02, 03 |

#### REM-029 Module ownership conflicts: M16 (briefed Newest Claude, register lists Original Claude); M33, M39, M40 (Newest Claude or integration lead)

| Field | Detail |
|---|---|
| Priority tier | P1 should fix before go-live |
| Root-cause label | RC-OWNERSHIP-CONFLICT |
| Type | DECISION NEEDED |
| Modules | M16, M33, M39, M40 |
| Affected scenario IDs | None. No ledger scenario covers this finding. |
| Evidence | registers/production-completion-ownership-40-v1.json; AGENTS.md (2026-11-08 'current ownership override' gives M33/M39/M40 to the integration lead; the later 'authoritative' section gives them to Newest Claude with the integration lead as shared-architecture authority). Reviewer 07 (M16), reviewer 09 (M33, M39, M40). |
| Accountable team | Integration lead; repository owner / hospital management as arbiter |
| Proposed fix | Record one owner per module. Reviewer 09 proposes: integration lead owns installation settings and clinical-service wiring; Newest Claude owns the M33 screens. Update the register and AGENTS.md together. |
| Acceptance test | Register and AGENTS.md name exactly one owner for each of M16, M33, M39, M40, and each P0 item touching them has a named accountable person. |
| Can test now on synthetic data? | yes |
| Depends on | Owner decision. |
| Release decision | must fix before go-live (before work on REM-007 and REM-002 is assigned) |
| Confidence | Reviewers read the register and AGENTS.md; this register uses the brief (Newest Claude owns M14-M20 and M28-M40) until decided. |
| Reviewer reports | 07, 09 |

#### REM-030 Seven design roles have no demo account; three physician cards are one identity; several two-person controls lack distinct test identities

| Field | Detail |
|---|---|
| Priority tier | P1 should fix before go-live |
| Root-cause label | RC-TEST-IDENTITIES |
| Type | MISSING EVIDENCE |
| Modules | R, M33, M27, M30 |
| Affected scenario IDs | 48 (2 failed, 46 blocked): R01-T04, R04-T04, R01-T01, R01-T02, R01-T03, R02-T01, R02-T02, R02-T03, R02-T04, R03-T01, R03-T02, R03-T03, R03-T04, R04-T01, R04-T02, R04-T03, R13-T01, R13-T02, R13-T03, R13-T04, R14-T01, R14-T02, R14-T03, R14-T04, R17-T01, R17-T02, R17-T03, R17-T04, R36-T01, R36-T02, R36-T03, R36-T04, R40-T01, R40-T02, R40-T03, R40-T04, R52-T01, R52-T02, R52-T03, R52-T04, R56-T01, R56-T02, R56-T03, R56-T04, R57-T01, R57-T02, R57-T03, R57-T04 |
| Evidence | Audit: platform-audit-plan-2026-12-09/coverage.json; scenarios/workflow-round-entitlements.json /sharedSyntheticIdentities; evidence/rbac-comparison.json /equivalentConfiguredProfiles; evidence/rbac-own-permissions.json; WORKFLOW-RETEST.md line 59; ACCOUNTS.md. Source: apps/web/lib/app-shell/role-nav.json (menus for all seven roles, no persona mapped). Roles: R03, R13, R14, R17, R52, R56, R57. Also: no card visibly holds R60; no separate content activator card (R40); eleven mortuary cards share one profile (R36). |
| Accountable team | Identity owner (issue synthetic identities); Codex (capabilities per role; merge decisions); hospital management (real duty mapping) |
| Proposed fix | Issue a separately mapped synthetic identity per missing role with an independent approver where needed. Decide whether doctor / emergency-physician / specialty-physician stay one persona. Use second-doctor as the independent clinician meanwhile; discount any pass that paired two of the three cards. |
| Acceptance test | Each of the 7 roles signs in and reaches its home; the 28 cases start. Every two-person control in this register is shown with two identities that differ in the issuer's subject; a same-person attempt is refused. |
| Can test now on synthetic data? | yes after the identity owner issues the accounts; real duty mapping needs hospital input |
| Depends on | Codex ACR-02, ACR-05, ACR-07, ACR-13. |
| Release decision | must fix before go-live for roles in day-one scope; otherwise before that role is switched on |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. |
| Reviewer reports | 05, 06, 07, 08, 09, 10 |

#### REM-031 1,418 background 403 responses, plus 404 and 503, on staff task screens are unclassified; several fall on a role's own approval screen

| Field | Detail |
|---|---|
| Priority tier | P1 should fix before go-live |
| Root-cause label | RC-UNEXPLAINED-403-404-503 |
| Type | MISSING EVIDENCE |
| Modules | M01, M02, M04, M05, M06, M09, M10, M11, M12, M13, M14, M15, M16, M17, M18, M19, M20, M23, M24, M25, M26, M27, M28, M30, M39, SHARED |
| Affected scenario IDs | 46 (44 blocked, 2 passed): M01-S01-T01, M01-S02-T01, M04-S04-T01, M05-S01-T01, M09-S01-T01, M10-S01-T01, M11-S01-T01, M11-S03-T01, M11-S04-T01, M11-S04-T02, M12-S01-T01, M12-S02-T01, M12-S04-T01, M12-S05-T01, M12-S06-T01, M12-S07-T01, M13-S03-T01, M13-S04-T01, M14-S01-T01, M14-S06-T01, M15-S04-T01, M15-S06-T01, M16-S01-T01, M17-S03-T01, M17-S04-T01, M18-S07-T01, M19-S01-T01, M19-S03-T01, M19-S04-T01, M19-S06-T01, M19-S07-T01, M20-S01-T01, M20-S02-T01, M20-S03-T01, M20-S04-T01, M20-S05-T01, M20-S06-T01, M23-S02-T01, M23-S05-T01, M24-S05-T01, M24-S06-T01, M25-S01-T01, M25-S03-T02, M26-S03-T01, M26-S04-T01, M28-S03-T01 |
| Evidence | Audit: scenarios/account-workflows.json (per task reads: 200 x 4,930; 403 x 1,418; 404 x 30; 503 x 23; 401 x 10; 44 distinct 403 patterns, 111 screens, 142 cards); scenarios/primary-controls.json rows 169, 172, 174, 178, 179, 186, 187, 188-192, 195, 197, 202-206; scenarios/screen-layout.json rows 387, 393, 399, 401, 407, 409, 415, 416, 424, 425; evidence/targeted-ui.json; evidence/rbac-comparison.json /unknownByService (3,739 'unknown' capability answers). |
| Accountable team | Codex (rule per pattern); each module owner (map pattern to component and capability; remove calls); integration lead (shell calls such as /api/diagnoses) |
| Proposed fix | Map each 403/404/503 pattern to its calling component and required capability and hand the table to Codex. Remove calls a role can never be allowed; add grants Codex approves; treat 'unknown' as 'not available' with a stated reason, never as allowed. Explain the HR 503s and the M27 404 (may be an older image, see REM-028). |
| Acceptance test | For each of the 186 cards on its own task screens: 0 unexplained 403, 404 or 503; every remaining refusal is on a Codex-approved list. Named checks: asset-approver, maintenance-approver, payroll-approver, roster-reviewer, meal-porter, diet-checker, lab-specimen-receiver and claims cards each load the data their primary action needs (0 refusals on that read). |
| Can test now on synthetic data? | yes after Codex answers |
| Depends on | Codex ACR-08, ACR-09, ACR-12, ACR-17. REM-028. |
| Release decision | must fix before go-live for approval and safety screens in day-one scope; the rest can follow |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. Browser receipts mask paths, so reviewers could not always name the refused route. |
| Reviewer reports | 10, 06, 07, 08, 09, 04, 03 |

#### REM-032 130 of 272 screens are not linked from any home; 102 are hidden by the shell's permission filter from roles whose duty they are

| Field | Detail |
|---|---|
| Priority tier | P1 should fix before go-live |
| Root-cause label | RC-MENU-HIDDEN-BY-PERMISSION-STATE |
| Type | AUDIT CLAIM CONTRADICTED |
| Modules | SHARED, M33, M09, M07, M05, M06, M18 |
| Affected scenario IDs | None. No ledger scenario covers this finding. |
| Evidence | Audit: evidence/demo-role-homes.json (142 linked, 130 not); scenarios/ACCOUNT-WORKFLOW-RESULTS.md. Source: apps/web/components/app-shell/AppShell.tsx line 280. Screen lists (102 hidden, 2 in uncovered profiles, 26 in no menu) are in review report 10, ACR-16 and 'Hidden UI'. No ledger scenario ID is tied to this; it is a screen-level finding. |
| Accountable team | Integration lead (shared shell) with both module owners; Newest Claude (M33); Codex (grants) |
| Proposed fix | After Codex settles grants: every card shows every menu entry its duties need; an entry hidden for a missing dependency shows a disabled item with a reason. Record the intended entry path for the 26 screens in no menu (M07-S04, M07-S05, M28-S26 need an owner answer). |
| Acceptance test | For each of the 186 cards compare the rendered menu with the profile menu: every difference is explained by a named withheld capability approved by Codex; the 14 M17 sub-screens and M07-S04, M07-S05, M28-S26 are reached by clicking from a linked screen; 0 duty screens reachable only by typing an address. |
| Can test now on synthetic data? | yes once Codex answers |
| Depends on | Codex ACR-09, ACR-16. REM-030, REM-007. |
| Release decision | must fix before go-live for duty screens in day-one scope |
| Confidence | AppShell line read in the local checkout by reviewer 10. The audit's explanation (secondary menu, contextual action) was not tested. |
| Reviewer reports | 10, 06, 07 |

#### REM-033 Duty-pair catalogue separates the wrong stores pair; three seed personas without a card hold both sides of a listed pair

| Field | Detail |
|---|---|
| Priority tier | P1 should fix before go-live |
| Root-cause label | RC-DUTY-PAIR-CATALOGUE |
| Type | AUDIT CLAIM UNSUPPORTED |
| Modules | M22, M14, M17, M20, R |
| Affected scenario IDs | 9 (1 failed, 6 blocked, 2 passed): M22-S05-T04, M22-S05-T01, M22-S05-T02, R29-T01, R29-T02, R29-T03, R29-T04, W16-T02, W16-B01 |
| Evidence | Audit: scenarios/workflow-round-entitlements.json /separationOfDuties/pairs (71 pairs) and /seedPersonasWithoutPublishedCard (claimsreviewer, specialtyconfig, surgeryconfig); ACCOUNTS.md line 39; WORKFLOW-RETEST.md line 61. Source: StockControlService.java lines 193, 222 (m22:count), 254, 514 (m22:adjust); deploy/synthetic/e2e/persona-table.cjs. |
| Accountable team | Codex (decision); Original Claude (M22); Newest Claude (M14, M17, M20); identity owner |
| Proposed fix | Codex decides whether m22:approve is dead and makes m22:count with m22:adjust the enforced incompatible pair. Confirm whether the three seed personas can sign in; remove or split them. |
| Acceptance test | No account in the installed issuer holds both sides of any enforced pair (0 of all personas, including those without a card); a stock adjustment requested and decided by one identity is refused. |
| Can test now on synthetic data? | yes after Codex answers |
| Depends on | Codex ACR-06. |
| Release decision | must fix before go-live |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. Service-level identity comparison passes in the database tests; the gap is in the catalogue and the installed issuer. |
| Reviewer reports | 10, 08 |

#### REM-034 Eleven registered screens have no specification extraction and no scenario; both acceptance validators fail; 0 of 40 modules accepted

| Field | Detail |
|---|---|
| Priority tier | P1 should fix before go-live |
| Root-cause label | RC-UNREGISTERED-SCREENS |
| Type | CONFIRMED FAILURE |
| Modules | M19, M20, M28, M39, M40 |
| Affected scenario IDs | None. No ledger scenario covers this finding. |
| Evidence | Audit: evidence/acceptance-checks.json (verify_spec_extraction.py exit 1, 22 errors; verify_module_acceptance.py exit 1, 0 of 40 accepted); evidence/demo-screens.json /rows/151, /rows/158. Screens: M19-S08, M20-S07, M28-S21 to M28-S27, M39-S06, M40-S07. They have no ledger scenario by definition. AGENTS.md still says 261 screens. |
| Accountable team | Newest Claude (M19, M20, M28, M39, M40); integration lead (register, AGENTS.md); owner decides the canonical count |
| Proposed fix | Owner decides whether the eleven are canonical. If yes: extract fields and actions, add four cases each (44 scenarios), update the count. If no: remove them from the register. M19-S08 (prices) and M20-S07 (payers) need roles and maker-checker cases. |
| Acceptance test | Both validators exit 0; ledger screen-parent count equals the register count; proposer cannot approve their own price change; a payer added by one person is inactive until a second activates it. |
| Can test now on synthetic data? | yes; canonical count needs an owner decision |
| Depends on | Owner decision. REM-011. Codex ACR-A6, ACR-A10. |
| Release decision | must fix before go-live for M19-S08 and M28-S26; the rest before that screen is switched on |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. |
| Reviewer reports | 10, 07, 08, 09 |

#### REM-035 Buttons are 44 px high at 390 px where design v2.2 DEC-03 asks for 48 px on mobile and bedside

| Field | Detail |
|---|---|
| Priority tier | P1 should fix before go-live |
| Root-cause label | RC-CONTROL-48PX |
| Type | CONFIRMED FAILURE |
| Modules | All web screens (36 modules touched in the ledger, shared screens, role homes) |
| Affected scenario IDs | 104 (104 failed). Per group: G 4, M01 3, M02 4, M03 2, M04 2, M07 2, M08 1, M12 1, M14 5, M16 5, M17 7, M18 9, M20 6, M21 1, M22 3, M24 2, M26 1, M27 5, M28 4, M29 2, M32 3, M33 7, M34 4, M35 6, M36 2, M38 4, M39 1, M40 3, R 5. Full list: appendix-scenario-ids.json, key items["REM-035"].ids. |
| Evidence | Audit: scenarios/workflow-round-control-size.json (105 confirmed measurements, two agreeing passes each, height 44, required 48; 0 of 445 rows undersized at 1,440 px). Source: apps/web/app/globals.css line 46 (--control-height:44px; --control-height-bedside:48px), line 109, line 119, line 162; design v2.2 Markdown line 10335 (DEC-03). |
| Accountable team | Integration lead (globals.css, shared); each module owner retests; owner rules on DEC-03 scope |
| Proposed fix | Owner confirms whether 390 px on every screen counts as mobile/bedside. If yes: inside the existing max-width 767 px rules (and for coarse pointers) set --control-height to var(--control-height-bedside). One shared change, not per-button patches. |
| Acceptance test | Rerun the control-size measurement at 320 and 390 px, EN and FR, with a seeded record so every screen has an enabled control: every enabled button, link-button, select and input in the work area has height and hit span of at least 48 px in two agreeing passes; 0 px overflow at 320 px; 1,440 px unchanged at 44 px or more. Covers the 100 screens that had no measurable button. |
| Can test now on synthetic data? | yes; final check for bedside screens on the ward tablet needs a physical device |
| Depends on | Owner ruling on DEC-03 (ask before a design change). File lease. |
| Release decision | must fix before go-live for bedside, triage and patient-portal screens; back-office screens can follow if the owner rules so |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. CSS lines read in the local checkout. Low patient-safety relevance; WCAG 2.2 AA (24 px) is met. M33 measurements were taken on the outage state. Under-counted: 100 screens had no eligible button. |
| Reviewer reports | 05, 06, 07, 08, 09, 10 |

#### REM-036 Tests red, skipped or not built at the audited commit hide the assertions behind them (stale counts, skipped suites, lane build failure)

| Field | Detail |
|---|---|
| Priority tier | P1 should fix before go-live |
| Root-cause label | RC-STALE-COUNT-ASSERT |
| Type | CONFIRMED FAILURE |
| Modules | M16, M17, M19, M40, M10, M33, M29, G |
| Affected scenario IDs | 4 (3 blocked, 1 passed): M19-S07-T01, W07-T01, W08-T01, W08-T03 |
| Evidence | Audit: evidence/service-db.json /lanes/5/cases/21 (ReferralPgIntegrationTest.isolationIdempotencyAndDatabaseForgeryDenials, 12 vs 13); evidence/additional-services.json /lanes/1/cases/11 (BillingPgTest.ledgerIsAppendOnlyBalancedAndScopedByForceRls, 34 vs 40); evidence/client-retests.json /lanes/2/cases/19 (SpecialtyPgIntegrationTest RLS count 17 vs 18) and /cases/12 (populated-upgrade migration test skipped); evidence/reliability-fixture.json and reliability-mounted.json (DomainRulesTest.vocabulary 22 vs 24, Maven exit 1); evidence/supporting-db.json (staff-signin lane did not build); evidence/security-tests.txt tests 125, 126 skipped (no POSIX shell); evidence/module-node.txt line 236 (real nurse workflow test skipped); scenarios/component-workflows.json rows 13, 15, 16, 20; evidence/management-retest.json (deployment-manager browser suite stopped after one assertion). |
| Accountable team | Newest Claude (M16 per brief, M17, M19, M40); Original Claude (M10); identity owner (staff-signin lane); integration lead (shared shell tests, CI gating) |
| Proposed fix | Reconcile each count with the current schema or assert the list of names; never delete the assertion. Un-skip and run the skipped tests on Linux. Make these suites required checks once main is protected. |
| Acceptance test | Each named test passes unmodified at one commit, including the assertions after the count (referral forgery denials; ledger append-only and forced RLS on all 40 m19_ tables; zero tables without forced RLS). Tests 125 and 126 run on Linux with a result. Skipped count for these suites is 0. |
| Can test now on synthetic data? | yes |
| Depends on | REM-013 (to gate merges). |
| Release decision | must fix before go-live |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. Failure reasons are the auditor's diagnostic text; receipts hold class, test and outcome only. Billing ledger: reviewer 08 read the test and found the append-only and RLS assertions precede the count, so it is a stale count; reviewer 07 thought they follow it. W07-T01 is PASSED on a different case. |
| Reviewer reports | 07, 08, 09, 03, 06 |

#### REM-037 Imaging workflow pass (W04-B01) relies on an auditor-edited test; the repository test fails 3 of 3 at the audited commit

| Field | Detail |
|---|---|
| Priority tier | P1 should fix before go-live |
| Root-cause label | RC-IMAGING-HTTP-TEST-RED |
| Type | AUDIT CLAIM UNSUPPORTED |
| Modules | M12, W |
| Affected scenario IDs | 3 (2 blocked, 1 passed): W04-B01, W04-T01, W04-T02 |
| Evidence | Audit: scenarios/service-cases.json cases/377; evidence/service-db.json, clinical-followup.json, canonical-services.json /lanes/1/cases/7 (ImagingHttpPgIntegrationTest.fullWorkflowOverRealHttpAndPostgres failed three runs); scenarios/workflow-round-imaging.json (fixtureCorrection at test line 64, productionSourceModified:false, file hash changed). |
| Accountable team | Original Claude (M12) |
| Proposed fix | Owner decides whether the screening-protocol endpoint or the test is right, then commits the corrected test. |
| Acceptance test | The committed test passes unmodified on main in CI: 4 of 4 selected imaging cases with the repository's own file hash. Until then W04-B01 reads 'passed with audit fixture'. |
| Can test now on synthetic data? | yes; PACS, viewer and modality worklist need external integration and physical devices |
| Depends on | None. |
| Release decision | must fix before go-live (commit the test); PACS acceptance before imaging integration is switched on |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. |
| Reviewer reports | 05, 02, 07 |

#### REM-038 Admission, consent and disclosure handoffs worked only on a disposable stack after incomplete runs; refusal cases not shown

| Field | Detail |
|---|---|
| Priority tier | P1 should fix before go-live |
| Root-cause label | RC-HANDOFFS-NOT-ON-INSTALLED-BUILD |
| Type | MISSING EVIDENCE |
| Modules | M04, M32, W |
| Affected scenario IDs | 19 (19 blocked): M04-S03-T01, M32-S04-T01, M32-S04-T02, W01-T01, W01-T02, W01-T03, W06-T01, W06-T02, W06-T03, W06-B01, W13-T01, W13-T02, W13-T03, W31-T01, W31-T02, W31-T03, W53-T01, W53-T02, W53-T03 |
| Evidence | Audit: scenarios/workflow-round-handoffs.json (consent maker, checker, activator 201/200/200); scenarios/workflow-round-decisions.json results 0-1 (admission request and approval, revisions 2 to 4); scenarios/workflow-round-clinical.json, -clinical-confirmation.json (earlier INCOMPLETE/BLOCKED); scenarios/private-owner-flows.json (M04-denied ASSERTION_UNMET in EN and FR). |
| Accountable team | Original Claude (M04); Newest Claude (M32); Codex (maker, checker, activator identities) |
| Proposed fix | Repeat both handoffs on the installed build with a recorded image revision; add refused self-approval for admission and consent activation; prove one disclosure approve, one refuse and one revocation in a browser. |
| Acceptance test | 3 consecutive clean runs of each handoff on a labelled build; self-approval refused for admission and for consent activation; the M04-denied case returns its refusal; M32-S04 disclosure approve/refuse and one revocation each leave an audit row. M04-S03-T01 can be credited once on-screen fields match. |
| Can test now on synthetic data? | yes |
| Depends on | REM-028, REM-030. Codex ACR-A4. |
| Release decision | must fix before go-live |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. Supported at disposable-browser plus real-service layer at e9b8f77; not on the installed demo. |
| Reviewer reports | 02, 06, 09, 03 |

#### REM-039 Five browser passes rest on one or two successful runs among several timeouts

| Field | Detail |
|---|---|
| Priority tier | P1 should fix before go-live |
| Root-cause label | RC-HARNESS-TIMEOUT |
| Type | AUDIT CLAIM UNSUPPORTED |
| Modules | M01, M03, M05, M06 |
| Affected scenario IDs | 5 (5 passed): M01-S01-T01, M01-S02-T01, M03-S02-T01, M05-S02-T01, M06-S01-T01 |
| Evidence | Audit: scenarios/private-journey.json runs 0-3; scenarios/named-browser.json row 2 (POST registry search 422); scenarios/private-owner-flows.json results 1, 7; scenarios/workflow-round-final-clinical.json results 1; scenarios/workflow-round-clinical-receipts.json results 1 (mid-session clinical 401); scenarios/workflow-round-readback.json results 0. |
| Accountable team | Original Claude (M01, M03, M05, M06) |
| Proposed fix | Repeat each journey on a host that is not saturated; explain the mid-session 401 and the 422. |
| Acceptance test | Each of the five scenarios passes 3 consecutive runs with 0 timeouts on a labelled build; M05-S02-T01 also shows the exact primary label; M06 value captured by a nurse and verified by a second person. |
| Can test now on synthetic data? | yes |
| Depends on | REM-028, REM-027. |
| Release decision | must fix before go-live |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. The passes are real but not yet repeatable evidence. |
| Reviewer reports | 05, 06 |

#### REM-040 Evidence campaign: 246 primary tasks never executed against an owner record (label 'not seen' in 223)

| Field | Detail |
|---|---|
| Priority tier | P1 should fix before go-live |
| Root-cause label | RC-PRIMARY-ACTION-NOT-EXERCISED |
| Type | MISSING EVIDENCE |
| Modules | All 40 modules and shared screens |
| Affected scenario IDs | 246 (246 blocked). Per group: G 10, M01 4, M02 5, M03 4, M04 6, M05 4, M06 4, M07 5, M08 7, M09 5, M10 5, M11 9, M12 7, M13 7, M14 6, M15 6, M16 5, M17 28, M18 9, M19 7, M20 6, M21 6, M22 5, M23 5, M24 6, M25 5, M26 4, M27 5, M28 5, M29 4, M30 5, M31 6, M32 5, M34 5, M35 6, M36 5, M37 4, M38 5, M39 5, M40 6. Full list: appendix-scenario-ids.json, key items["REM-040"].ids. |
| Evidence | Audit: scenarios/primary-controls.json; scenarios/ledger.json (reason 'Primary task and owner outcome'); 05-blocked-by-cause.json primaryLabelNotSeenIds. |
| Accountable team | Each module owner (Original Claude M01-M13, M21-M27; Newest Claude M14-M20, M28-M40); integration lead (G) |
| Proposed fix | Seed the demo so every screen has a record in the state its primary action needs; run a scripted walkthrough per module. Treat a labelled control that cannot be found as a possible defect, not only a label mismatch. |
| Acceptance test | Per scenario: the named primary action is executed in a browser on a labelled build and the owner service read-back matches (status code, record ID, version). Module passes when all its T01 cases pass. |
| Can test now on synthetic data? | yes for most; device, hospital-input and external cases are named in the review reports 06-09 per module |
| Depends on | REM-028, REM-030, REM-031. Per-module prerequisites in the P0 items. |
| Release decision | must fix before go-live for modules in day-one scope; otherwise before that module is switched on |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. Bucket item: holds every blocked T01 not closed by a root-cause item above. |
| Reviewer reports | 05, 06, 07, 08, 09 |

#### REM-041 Evidence campaign: 252 named exception-and-recovery cases have no fixture

| Field | Detail |
|---|---|
| Priority tier | P1 should fix before go-live |
| Root-cause label | RC-EXCEPTION-FIXTURES-MISSING |
| Type | MISSING EVIDENCE |
| Modules | All 40 modules and shared screens |
| Affected scenario IDs | 252 (252 blocked). Per group: G 10, M01 6, M02 5, M03 5, M04 7, M05 5, M06 5, M07 5, M08 7, M09 5, M10 5, M11 9, M12 7, M13 7, M14 6, M15 6, M16 5, M17 28, M18 9, M19 7, M20 6, M21 6, M22 5, M23 5, M24 6, M25 5, M26 4, M27 5, M28 5, M29 4, M30 5, M31 6, M32 5, M34 5, M35 6, M36 5, M37 4, M38 5, M39 5, M40 6. Full list: appendix-scenario-ids.json, key items["REM-041"].ids. |
| Evidence | Audit: scenarios/ledger.json (reason 'Named exception and recovery'). |
| Accountable team | Each module owner; hospital clinical and pharmacy leads for policy-dependent cases |
| Proposed fix | Build the named exception fixture per screen (duplicate, stale version, wrong patient, refused handover and similar). |
| Acceptance test | Per scenario: the exception state is reached in a browser and the recovery matches the design; the owner record shows no partial write. |
| Can test now on synthetic data? | yes for mechanics; needs hospital input where the exception depends on policy (acuity, witness list, overbooking, discharge authority, retention) |
| Depends on | REM-040. |
| Release decision | before that module is switched on; safety-tagged cases in day-one modules before go-live |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. Bucket item. |
| Reviewer reports | 05, 06, 07, 08, 09 |

#### REM-042 Evidence campaign: 254 role-or-patient-switch cases staged only as logout-to-sign-in

| Field | Detail |
|---|---|
| Priority tier | P1 should fix before go-live |
| Root-cause label | RC-CONTEXT-SWITCH-UNTESTED |
| Type | MISSING EVIDENCE |
| Modules | All 40 modules and shared screens |
| Affected scenario IDs | 254 (254 blocked). Per group: G 12, M01 6, M02 5, M03 5, M04 7, M05 5, M06 5, M07 5, M08 7, M09 5, M10 5, M11 9, M12 7, M13 7, M14 6, M15 6, M16 5, M17 28, M18 9, M19 7, M20 6, M21 6, M22 5, M23 5, M24 6, M25 5, M26 4, M27 5, M28 5, M29 4, M30 5, M31 6, M32 5, M34 5, M35 6, M36 5, M37 4, M38 5, M39 5, M40 6. Full list: appendix-scenario-ids.json, key items["REM-042"].ids. |
| Evidence | Audit: scenarios/session-boundary.json; scenarios/ledger.json (reason 'Role or patient switch during an in-flight read'). |
| Accountable team | Each module owner; integration lead (shared shell) |
| Proposed fix | Stage a second assigned context and a delayed read per screen. Do first: M05-S02-T03 (draft note must not follow the clinician to another patient), M09-S02-T03 (bedside wrong patient), M10-S01-T03 (cross-ward), all M18 T03 (portal subject switch). |
| Acceptance test | Per scenario: after the switch, the late response is discarded; 0 fields of the previous patient or role remain on screen; no write lands on the wrong record. |
| Can test now on synthetic data? | yes (two synthetic identities and two patients) |
| Depends on | REM-030. |
| Release decision | named high-risk cases before go-live; the rest can follow |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. Bucket item. |
| Reviewer reports | 05, 06, 07, 09 |

#### REM-043 Evidence campaign: 188 workflow journeys lack an actor-by-actor linked run or an interrupted-handoff run

| Field | Detail |
|---|---|
| Priority tier | P1 should fix before go-live |
| Root-cause label | RC-JOURNEYS-NOT-CORRELATED |
| Type | MISSING EVIDENCE |
| Modules | W, SW |
| Affected scenario IDs | 188 (188 blocked). Per group: SW 30, W 158. Full list: appendix-scenario-ids.json, key items["REM-043"].ids. |
| Evidence | Audit: scenarios/ledger.json (reasons 'Correlated handoff and durable outcome' 126, 'Interrupted handoff and scope decision' 62); scenarios/service-cases.json (related service cases exercised for 96). |
| Accountable team | Module owners of each journey; integration lead (cross-module) |
| Proposed fix | Run each journey actor by actor across the owning services on a labelled build. Order: W01, W05, W03, W46, W48, W40, then money and stock flows W16, W18, W21. |
| Acceptance test | Per journey: each step is performed by its own identity; the record ID and version carry across services; the interrupted variant leaves no orphan and shows the scope decision. |
| Can test now on synthetic data? | yes for most; W14, W28, W40, W55, W56 need a representative recovery environment; SW01-SW04 need external integrations (OHN, surveillance, national programmes, UHC); SW06 and SW08 need a 16 GB install host; W12 needs a handset; W17, W25, W54 need devices; W30, W38 need the SMS/email gateway |
| Depends on | REM-028, REM-030, and the P0 item for each journey. |
| Release decision | P0 journeys before go-live; others before that feature is switched on |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. Bucket item. |
| Reviewer reports | 05, 09 |

#### REM-044 Evidence campaign: 211 role cases cannot run without an expected allow/deny rule per role

| Field | Detail |
|---|---|
| Priority tier | P1 should fix before go-live |
| Root-cause label | RC-ROLE-CASES-NO-ORACLE |
| Type | MISSING EVIDENCE |
| Modules | R |
| Affected scenario IDs | 211 (211 blocked). Per group: R 211. Full list: appendix-scenario-ids.json, key items["REM-044"].ids. |
| Evidence | Audit: scenarios/ledger.json; scenarios/role-checks.txt; scenarios/accounts.json /N/moduleCoverage (of 7,440 account/module pairs: 292 task observed, 1,561 presentation only, 5,587 no observation). |
| Accountable team | Codex (expected allow/deny per role); engineering module owners (run); identity owner |
| Proposed fix | Codex supplies the allow/deny matrix (186 cards x 40 modules). Engineering builds a direct-request denial test: each card requests one read per module it should not hold and must get 403. |
| Acceptance test | Per role: worklist totals reconcile with the owner service; every menu entry opens; each should-not-hold read returns 403 (0 exceptions); role home passes keyboard and unavailable-state checks. |
| Can test now on synthetic data? | yes after Codex supplies the matrix; non-access parts (totals, source times, responsive states) can run now |
| Depends on | Codex ACR-12, ACR-17. REM-030, REM-032. |
| Release decision | roles in day-one scope before go-live; others before that role is switched on |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. Bucket item. No role scenario has passed (0 of 244). |
| Reviewer reports | 05, 09, 10 |

#### REM-045 Dark theme (preview-only) is applied when preference storage fails and is offered to every user as an ordinary option

| Field | Detail |
|---|---|
| Priority tier | P1 should fix before go-live |
| Root-cause label | RC-THEME-FALLBACK |
| Type | CONFIRMED FAILURE |
| Modules | G |
| Affected scenario IDs | 1 (1 failed): G-S06-T02 |
| Evidence | Audit: scenarios/named-browser.json rows/0 (sessionOnly:true, darkApplied:true, darkChoiceEnabled:true). Source: StaffPreferences.tsx line 57 (catch branch applies the theme), line 70 (Dark offered with no preview gate). |
| Accountable team | Integration lead (shared screens); owner approves (design change) |
| Proposed fix | Do not apply the theme when saving fails; gate the dark option behind the preview setting. Ask the owner first. |
| Acceptance test | With storage blocked, choosing Dark leaves data-medicuria-theme at light and shows the session-only message; with storage allowed and preview off, the Dark option is absent. |
| Can test now on synthetic data? | yes |
| Depends on | Owner approval. |
| Release decision | must fix before go-live |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. Single run plus source reading in the local checkout. |
| Reviewer reports | 09, 05 |

#### REM-046 Encounter worklist has status tabs only: no date, clinician or visit-type filter

| Field | Detail |
|---|---|
| Priority tier | P1 should fix before go-live |
| Root-cause label | RC-FILTERS |
| Type | CONFIRMED FAILURE |
| Modules | M04 |
| Affected scenario IDs | 1 (1 failed): M04-S01-T01 |
| Evidence | Audit: scenarios/workflow-round-decisions.json results/4 (date:false, provider:false, visitType:false, two inspections; the receipt's own field says result PASSED). Source: apps/web/components/encounters/EncounterWorklist.tsx line 34; registers/canonical-screens.json. |
| Accountable team | Original Claude (M04); integration lead (worklist shell) |
| Proposed fix | Add date, assigned clinician and visit-type filters, filtered on the server within the caller's scope. |
| Acceptance test | A doctor applies each filter and each combination; the row set equals the owner service's filtered read; state survives refresh; refused roles still see the explicit refusal; controls are 48 px at 390 px. |
| Can test now on synthetic data? | yes |
| Depends on | REM-035. |
| Release decision | must fix before go-live |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. Source line read in the local checkout. |
| Reviewer reports | 06, 05, 02 |

#### REM-047 Billing charge reversal, cancellation and discount test fails on a capability denial (two runs); rules unproven

| Field | Detail |
|---|---|
| Priority tier | P1 should fix before go-live |
| Root-cause label | RC-BILLING-REVERSAL-CAPABILITY |
| Type | CONFIRMED FAILURE |
| Modules | M19 |
| Affected scenario IDs | 3 (3 blocked): M19-S02-T02, M19-S06-T01, M19-S06-T02 |
| Evidence | Audit: evidence/service-db.json and evidence/additional-services.json /lanes/1/cases/2 (BillingPgTest.chargeReversalInvoiceCancellationDiscountAndZeroValueRules); evidence/unresolved-service-cases.json ('denied on capabilities', auditor's text). Test source lines 477-495. |
| Accountable team | Newest Claude (M19); integration lead (operations-core lease); Codex (which capability) |
| Proposed fix | Rerun with the failure message captured; give the fixture the capability the service requires, or correct the service. |
| Acceptance test | The case passes unmodified: zero-value charge refused; discount requested by one and approved by another; self-approval refused; reversal keeps the original charge; no discount without an approved request (line 495). |
| Can test now on synthetic data? | yes; receipt printer, payment gateway and mobile money need physical device and external integration |
| Depends on | Codex ACR-A10. |
| Release decision | must fix before go-live (before taking money through the system) |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. Cause not established. Failure direction is refusal, so no money moves wrongly because of it. |
| Reviewer reports | 07, 08 |

#### REM-048 First-visit 503s on lab request, transfusion monitoring and cell migration were never explained; 'did not recur' rests on one later visit

| Field | Detail |
|---|---|
| Priority tier | P1 should fix before go-live |
| Root-cause label | RC-TRANSIENT-503 |
| Type | AUDIT CLAIM UNSUPPORTED |
| Modules | M11, M15, M39, M13, M24 |
| Affected scenario IDs | 12 (12 blocked): M11-S02-T01, M11-S02-T02, M11-S02-T03, M11-S02-T04, M15-S06-T01, M15-S06-T02, M15-S06-T03, M15-S06-T04, M39-S05-T01, M39-S05-T02, M39-S05-T03, M39-S05-T04 |
| Evidence | Audit: evidence/demo-screens.json /rows/68, /rows/101, /rows/263 (650 ms window); evidence/targeted-ui.json (one later visit per language, no 503); scenarios/account-workflows.json /rows/45/tasks/6 (pharmacy stock 503), /rows/57/tasks/7. No service name, body or log kept. |
| Accountable team | Original Claude (M11); Newest Claude (M15, M39); integration lead (web shell) |
| Proposed fix | Reproduce with response bodies and service logs kept; fix the cause found (candidates: pool warm-up with minimum-idle 0, connection refusal near the limit). |
| Acceptance test | Each of the three screens opened 100 times cold (after 15 minutes idle) and 100 times warm: 0 responses of 5xx; first API response within 2 s cold. |
| Can test now on synthetic data? | yes (disposable stack) |
| Depends on | REM-023. |
| Release decision | must fix before go-live (explain or fix) |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. Cause is missing evidence. |
| Reviewer reports | 04, 07 |

#### REM-049 Content client returns content_unavailable where no_active_content is expected; prescribing may treat an empty state as an outage

| Field | Detail |
|---|---|
| Priority tier | P1 should fix before go-live |
| Root-cause label | RC-ERROR-CONTRACT |
| Type | CONFIRMED FAILURE |
| Modules | M30, M08 |
| Affected scenario IDs | None. No ledger scenario covers this finding. |
| Evidence | Audit: evidence/client-retests.json /lanes/1/cases/0 (ContentActivationsHttpIntegrationTest.anotherFacilitysActivationIsInvisible, failure). No ledger scenario cites it. |
| Accountable team | Newest Claude (M30); Original Claude (M08 caller) |
| Proposed fix | Decide the contract, then change the client or the test. |
| Acceptance test | The case passes, and a prescribing-side test shows the caller's behaviour for each of the two codes. |
| Can test now on synthetic data? | yes |
| Depends on | REM-021. |
| Release decision | must fix before go-live (before prescribing is switched on) |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. Both codes withhold content, so nothing leaks. |
| Reviewer reports | 08 |

#### REM-050 Session boundary: no replay of data requests after logout, no patient logout test, no idle-lock test

| Field | Detail |
|---|---|
| Priority tier | P1 should fix before go-live |
| Root-cause label | RC-SESSION-TESTS-MISSING |
| Type | MISSING EVIDENCE |
| Modules | G, M18, M33, W |
| Affected scenario IDs | 13 (13 blocked): G-S07-T01, G-S07-T02, G-S07-T03, G-S07-T04, M18-S01-T02, M18-S07-T02, M33-S06-T02, R41-T04, R54-T02, W36-T01, W36-T02, W46-B01, W48-T02 |
| Evidence | Audit: scenarios/session-boundary.json (261 rows, staff logout only, page navigation only); scenarios/portal-boundary.json; evidence/security-tests.txt tests 190-197 (unit level, pass). |
| Accountable team | Identity owner and integration lead (web platform); Newest Claude (M18); hospital IT (idle limit value) |
| Proposed fix | Add the four tests below. Add the eleven newer screens to the address list. |
| Acceptance test | After staff logout, every recorded data request replayed with the old cookies returns 401 or a redirect (0 responses of 200 with a body). After patient logout, the eight portal pages and Back show no patient name or record text and every /api/m18 call returns 401. A workstation idle past the limit shows the lock screen with no record text behind it; unlock needs the credential. A session is revoked after a role change. |
| Can test now on synthetic data? | yes; idle limit value needs hospital input |
| Depends on | REM-007. Codex ACR-A8. |
| Release decision | must fix before go-live |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. |
| Reviewer reports | 03, 09 |

#### REM-051 Runtime-role check ignores table ownership and role membership; 38 fence tables are not forced; charge-capture read-only is a client setting

| Field | Detail |
|---|---|
| Priority tier | P1 should fix before go-live |
| Root-cause label | RC-FENCE-CONTRACT |
| Type | AUDIT CLAIM UNSUPPORTED |
| Modules | M39, M19 |
| Affected scenario IDs | None. No ledger scenario covers this finding. |
| Evidence | Audit: evidence/runtime-posture.json (713 scoped, 709 enabled, 671 forced; '44 databases' of which 24 are empty restore_* databases; runtimeNamedRoles checks four attributes only); evidence/module-python.json cases 197, 198 (tests.test_m39_cell_write_fence). Source: ChargeCaptureWorker.java lines 94, 96, 128. |
| Accountable team | Infrastructure/database owner; Newest Claude (M39, M19); Codex |
| Proposed fix | One catalogue query per database listing tables owned by a login role and each runtime role's memberships. Record who owns the 38 fence tables or force them. Connect charge capture with a select-only role and add a declared read-only form the check recognises. |
| Acceptance test | 0 tables owned by a login-capable runtime role; 0 runtime roles that are members of an owner role; the 38 fence tables are owned by a non-login role or forced; tests/test_m39_cell_write_fence.py passes in full; the charge-capture source identity gets a permission error on insert into a clinical table. |
| Can test now on synthetic data? | yes |
| Depends on | REM-008. Codex ACR-A11. |
| Release decision | must fix before go-live (ownership query); fence contract before any cell migration |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. No unauthorised write was observed. Policy correctness was not judged by the audit. |
| Reviewer reports | 03, 09 |

#### REM-052 No Content-Security-Policy on any page; 1 high and 20 moderate npm advisories with no reachability trace

| Field | Detail |
|---|---|
| Priority tier | P1 should fix before go-live |
| Root-cause label | RC-CSP-NPM |
| Type | CONFIRMED FAILURE |
| Modules | SHARED |
| Affected scenario IDs | None. No ledger scenario covers this finding. |
| Evidence | Audit: evidence/targeted-ui.json publicHeaders (content-security-policy null); evidence/npm-advisories.json (high 1: tar, transitive; moderate 20; prod 821). Source: apps/web/next.config.ts line 20 (header list for every path has no CSP; drops X-Frame-Options when the synthetic-preview flag is set). |
| Accountable team | Integration lead (web shell, build) |
| Proposed fix | Add a CSP from default-src 'self' with per-request script nonces, frame-ancestors 'self', object-src 'none', base-uri 'self'; report-only for a week, then enforce. Trace each advisory to web image, mobile package or build only; update tar. |
| Acceptance test | A crawl of the sign-in page, one clinical page per module and the portal returns a CSP header on 100% of responses with 0 violations; print and PDF preview still work. The audit command returns 0 high or critical entries reachable from a shipped artefact, each remaining moderate entry has a written reason and review date. |
| Can test now on synthetic data? | yes; package updates need registry access |
| Depends on | None. |
| Release decision | must fix before go-live (CSP and tar); remaining moderate entries can follow |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. By name all 21 advisory entries are mobile and build tooling; that reading is not proven. |
| Reviewer reports | 03 |

#### REM-053 Demo publishes the issuer with password-less persona buttons on all interfaces; deployment-manager preview listens on 0.0.0.0 with sign-in bypassed by default

| Field | Detail |
|---|---|
| Priority tier | P1 should fix before go-live |
| Root-cause label | RC-NETWORK-EXPOSURE |
| Type | CONFIRMED FAILURE |
| Modules | SHARED, M40 |
| Affected scenario IDs | None. No ledger scenario covers this finding. |
| Evidence | Audit: evidence/runtime-posture.json (tls-edge 0.0.0.0:80 and :13443; oidc-issuer 0.0.0.0:443; two helper containers run as 0:0; PostgreSQL containers lack no-new-privileges). Source: apps/deployment-manager/server.mjs lines 12, 18, 299; deploy/synthetic/compose.e2e.yaml lines 280-281 (default bind is loopback). |
| Accountable team | Infrastructure owner; hospital IT (network scan) |
| Proposed fix | Preview: bind to 127.0.0.1, require the bootstrap login, random per-session cookie. Demo: document the override as demo-only; turn off persona buttons when the bind address is not loopback. Production: the edge is the only listener. |
| Acceptance test | Preview refuses a connection from a second machine. On a production-equivalent host an external port scan shows only the edge HTTPS port open and no 0.0.0.0 listener other than the edge; scan output attached to the release record. |
| Can test now on synthetic data? | yes for preview and demo; the production scan needs the hospital network |
| Depends on | Codex ACR-A14. |
| Release decision | must fix before go-live (production check); demo binding is a deliberate local-network setting |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. Whether the preview runs on any machine is missing evidence. |
| Reviewer reports | 03, 09 |

#### REM-054 'No leak confirmed' rests on four token shapes in one commit's text files; no positive control; no patient-data search; other public branches unscanned

| Field | Detail |
|---|---|
| Priority tier | P1 should fix before go-live |
| Root-cause label | RC-LEAK-SEARCH-NARROW |
| Type | AUDIT CLAIM UNSUPPORTED |
| Modules | SHARED |
| Affected scenario IDs | None. No ledger scenario covers this finding. |
| Evidence | Audit: evidence/disclosure-scan.json; evidence/disclosure-surfaces.json (19,716 blobs; logs: last 300 lines of 33 containers; 4 ZIPs counted, not read; 347 non-text blobs skipped). |
| Accountable team | Integration lead; repository owner (GitHub-side scanning, CI logs) |
| Proposed fix | Scan all refs with a maintained scanner and a planted positive control; scan ZIP members; run a patient-data pass over fixtures, images and PDFs using the demo dataset's names and identifiers; capture logs for a full synthetic journey and search them for that patient. |
| Acceptance test | The positive control is found in every scanned surface; 0 real findings; exclusions listed by name. |
| Can test now on synthetic data? | yes; GitHub-side scanning and CI logs need repository admin access |
| Depends on | REM-013. |
| Release decision | must fix before go-live |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. The audit's wording is accurate; the risk is in how it is repeated. |
| Reviewer reports | 03 |

#### REM-055 Procurement, stores and payroll controls are proven in the database only; nothing was requisitioned, received, counted or paid through the installed UI

| Field | Detail |
|---|---|
| Priority tier | P1 should fix before go-live |
| Root-cause label | RC-MONEY-STOCK-FLOWS-NOT-ON-SCREEN |
| Type | MISSING EVIDENCE |
| Modules | M21, M22, M24 |
| Affected scenario IDs | 7 (7 blocked): M22-S05-T01, M22-S05-T02, M24-S05-T01, M24-S06-T01, M24-S06-T02, W16-T01, W18-T01 |
| Evidence | Audit: scenarios/primary-controls.json rows 157-167, 174, 179 (primary label not seen; payroll-approver three 403s on M24-S06); scenarios/screen-layout.json row 399 (six HR 503s at 13:36 UTC); evidence/service-db.json /lanes/3/cases/379, /lanes/9. Codex follow-up: 21 owner-service tests passed (HR 9, procurement 8, theatre 4) at c30e2303. |
| Accountable team | Original Claude (M21, M22, M24) |
| Proposed fix | One installed walkthrough per flow with distinct identities; explain the approver 403s and HR 503s. |
| Acceptance test | W16-T01: requisition to three-way match to stock issue, count and adjustment by a second person, on the installed build. W18-T01: roster to payroll, prepared by one person and approved by another; a retry pays once. 0 unexplained 403/503 on the approver screens. |
| Can test now on synthetic data? | yes; bank payment file and gate attendance scanner need external integration and a physical device |
| Depends on | REM-031, REM-030, REM-028. |
| Release decision | must fix before go-live if these modules are in day-one scope; otherwise before the module is switched on |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. |
| Reviewer reports | 08, RBAC follow-up |

#### REM-056 Windows checkout changes the bytes of 20 hash-pinned specialty drafts; no .gitattributes

| Field | Detail |
|---|---|
| Priority tier | P1 should fix before go-live |
| Root-cause label | RC-M17-CRLF-HASH |
| Type | CONFIRMED FAILURE |
| Modules | M17, M26, M40, SW |
| Affected scenario IDs | 2 (2 blocked): W33-T01, W33-T02 |
| Evidence | Audit: evidence/package-review.json (20 of 20 differ, 20 of 20 equal after normalisation, 107 of 107 Go cases pass on Git bytes); evidence/m17-install.json, m17-typed.json (fail on Windows bytes), -canonical reruns pass; evidence/management-retest.json (25 failures, all line endings); evidence/service-db.json /lanes/10/cases/58, 66 (M26 print-model errors, pass on LF export). Verified locally: no .gitattributes, core.autocrlf true, git ls-files --eol shows i/lf w/crlf. |
| Accountable team | Integration lead (.gitattributes, shared); Newest Claude (M17) |
| Proposed fix | Add .gitattributes marking hash-pinned and signed files as -text or eol=lf; renormalise; add a check that fails when a pinned file's working-tree hash differs from its index hash. |
| Acceptance test | Fresh Windows clone with core.autocrlf=true: SHA-256 of all 20 drafts equals canonicalSHA256 in package-review.json; both M17 tests pass with no canonical-byte step. |
| Can test now on synthetic data? | yes |
| Depends on | None. |
| Release decision | must fix before go-live (before any release is built on Windows) |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. Verified locally by reviewers 07 and 10. |
| Reviewer reports | 10, 07, 08, 09 |

#### REM-057 Two M27 mortuary evidence reads exist in the controller on main and not in the OpenAPI contract

| Field | Detail |
|---|---|
| Priority tier | P1 should fix before go-live |
| Root-cause label | RC-OPENAPI-DRIFT |
| Type | CONFIRMED FAILURE |
| Modules | M27 |
| Affected scenario IDs | 2 (2 blocked): M27-S02-T01, M27-S04-T01 |
| Evidence | Audit: evidence/module-python.json case 169. Source (present at e9b8f77): MortuaryApi.java lines 37, 41; contracts/openapi/medicuria-m27-mortuary-v1.yaml (12 paths, neither read); MortuaryWorkbench.tsx lines 383, 393. |
| Accountable team | Original Claude (M27); Codex (required capability) |
| Proposed fix | Add both operations with response schema, required capability and error codes; make the parity test a required check. |
| Acceptance test | tests.test_m27_mortuary_contract.M27ContractParity passes (M27 Python suite 5 of 5); a card without the evidence capability gets 403 on both routes. |
| Can test now on synthetic data? | yes |
| Depends on | Codex ACR-A17. |
| Release decision | can follow (fix before external clients are generated from the contract) |
| Confidence | Read at GitHub main e9b8f77 by reviewer 08. |
| Reviewer reports | 10, 08 |

#### REM-058 Attendance and leave review overflows by 14 px at 320 px in English and French

| Field | Detail |
|---|---|
| Priority tier | P1 should fix before go-live |
| Root-cause label | RC-OVERFLOW-320 |
| Type | CONFIRMED FAILURE |
| Modules | M24 |
| Affected scenario IDs | 1 (1 failed): M24-S04-T04 |
| Evidence | Audit: scenarios/screen-layout.json rows/397 (en), rows/409 (fr). Only screen of 261 with overflow. |
| Accountable team | Original Claude (M24) |
| Proposed fix | Fix the layout of the Attendance and leave review screen at narrow widths. |
| Acceptance test | Document overflow is 0 px at 320, 390, 768, 1024, 1440 and 1920 px in English and French, and at 400% zoom. |
| Can test now on synthetic data? | yes |
| Depends on | REM-035 (same screen also fails control size). |
| Release decision | can follow |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. |
| Reviewer reports | 05, 08 |

### P2 before the feature is switched on

#### REM-059 Patient portal: queue status and bills return 503 on every visit; released-record view never shown; no cross-patient or proxy test

| Field | Detail |
|---|---|
| Priority tier | P2 before the feature is switched on |
| Root-cause label | RC-PORTAL-NOT-READY |
| Type | CONFIRMED FAILURE + AUDIT CLAIM CONTRADICTED |
| Modules | M18, R, W |
| Affected scenario IDs | 19 (19 blocked): M18-S01-T01, M18-S01-T02, M18-S01-T03, M18-S02-T01, M18-S03-T01, M18-S07-T01, M18-S07-T02, M18-S07-T03, M18-S08-T01, M18-S08-T02, M18-S09-T01, R56-T01, R56-T02, R56-T03, R56-T04, W09-T01, W09-T02, W09-T03, W09-B01 |
| Evidence | Audit: evidence/targeted-ui.json rows 12, 13; evidence/service-read-errors.json (queue_status_unavailable twice, one non-JSON 503); scenarios/primary-controls.json /rows/107, 109, 110, 117, 119; scenarios/read-controls.json /rows/115, 116, 118, 125, 126; scenarios/screen-layout.json /rows/94-122; scenarios/portal-boundary.json (signed-out visits return the shell only). Source: services/portal-core PatientPorts.java:49-57 (default queue source refuses), PortalPlatform.java line 79; QueueCallBanner.tsx:17, 26. |
| Accountable team | Newest Claude (M18); hospital management (is queue status and billing in portal scope; identity proofing); Codex (proxy scope, subject mapping) |
| Proposed fix | Decide portal scope. Wire the queue source and the billing port, or answer 200 'not offered' instead of 503. Remove the patient shell's call to the staff operations address. Identify the non-JSON 503. |
| Acceptance test | 0 responses of 5xx on /api/m18 over 50 patient-home loads; a staff queue call appears on that patient's home within 20 s and on no other; a bill shows the same number and amount as M19. Two synthetic patients and one proxy: patient A substituting B's identifiers for record, appointment, thread and invoice gets 403 or 404 with 0 of B's fields; the proxy sees only the granted scope and is refused after revocation; a released result opens and an unreleased one is refused; 0 requests to /api/operations from any /portal/patient/ page. |
| Can test now on synthetic data? | yes; real patient identity proofing and Health IDs need external integration: OHN-02/03 |
| Depends on | Hospital scope decision. Codex ACR-A5. REM-035. |
| Release decision | before the patient portal is switched on (the hospital can go live with it off) |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. Portal source lines read in the local checkout. The dossier line 'M18-S08 rendered' is contradicted: 503 on four of four visits. |
| Reviewer reports | 07, 04, 03 |

#### REM-060 Android secure-window plugin is not bound in the patient app; the staff app has no such plugin at all

| Field | Detail |
|---|---|
| Priority tier | P2 before the feature is switched on |
| Root-cause label | RC-MOBILE-SECURE-WINDOW |
| Type | CONFIRMED FAILURE |
| Modules | M38, M18 |
| Affected scenario IDs | None. No ledger scenario covers this finding. |
| Evidence | Audit: evidence/mobile-config.json (plugins [], secureWindowInDynamicConfig false, pluginSourcePresent true); evidence/mobile-privacy-tests.txt (PM-04 passes on a text template only); evidence/mobile-controls-retest.txt. Source: apps/patient-mobile/app.config.js and app.json do not reference plugins/withSecureWindow.js; the flag exists only under apps/patient-mobile. No ledger scenario tests screenshot or app-switcher behaviour. |
| Accountable team | Mobile owner; hospital privacy lead (iOS screenshot decision) |
| Proposed fix | Add the plugin to the patient app config; decide and apply the same for the staff app; add a prebuild check that fails when the generated MainActivity lacks the marker. |
| Acceptance test | Prebuild output and the release package contain the marker '// medicuria: FLAG_SECURE (audit PM-04)'. On a physical Android device, release build, two Android versions, for each app that ships: screenshot refused or blank; recent-apps card blank; screen recording blank. On a physical iPhone: the app-switcher card hides the record. |
| Can test now on synthetic data? | yes for config and generated code; needs physical device: Android phones (two OS versions) and an iPhone |
| Depends on | Hospital decision on phones in day one. Codex ACR-A18 (staff offline scope). |
| Release decision | before either mobile app is switched on |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. Config files read in the local checkout. Device behaviour is missing evidence. |
| Reviewer reports | 03, 09 |

#### REM-061 Recording a patient grouping result to unlock a blood reservation returns 409 instead of 201 (two runs)

| Field | Detail |
|---|---|
| Priority tier | P2 before the feature is switched on |
| Root-cause label | RC-BLOOD-LAB-UNLOCK-409 |
| Type | CONFIRMED FAILURE |
| Modules | M15 |
| Affected scenario IDs | 3 (3 blocked): M15-S03-T01, M15-S03-T02, W11-T01 |
| Evidence | Audit: evidence/service-db.json and evidence/additional-services.json /lanes/1/cases/39 (BloodApiPgTest.labResultsRecordedByOneVerifiedByAnotherUnlockReservation). Layout rows 310, 325, 326 show zero visible controls at narrow widths on M15-S03, S05, S06 (retest). |
| Accountable team | Newest Claude (M15); integration lead (operations-core lease) |
| Proposed fix | Reproduce, read the 409 code, correct the lab-result intake or the test. |
| Acceptance test | The case passes unmodified: grouping recorded by one person (201), verified by another, RESERVE succeeds; the same person verifying their own result is refused. |
| Can test now on synthetic data? | yes; bedside transfusion checks on the ward tablet need a physical device |
| Depends on | Issue #71 clinical review. |
| Release decision | before blood bank is switched on (must fix before go-live if blood is issued through Medicuria on day one) |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. Cause not established; '201 versus 409' is the auditor's diagnostic text. Fails closed. |
| Reviewer reports | 07 |

#### REM-062 Nothing was planned, done or handed over on nursing screens; the only real nurse-workflow test is skipped; nurses are refused bed reads

| Field | Detail |
|---|---|
| Priority tier | P2 before the feature is switched on |
| Root-cause label | RC-NURSING-UNPROVEN |
| Type | MISSING EVIDENCE |
| Modules | M10, M04 |
| Affected scenario IDs | 8 (8 blocked): M10-S01-T02, M10-S01-T03, M10-S02-T01, M10-S03-T01, M10-S04-T01, M10-S04-T02, M10-S05-T01, W15-T01 |
| Evidence | Audit: scenarios/workflow-round-accounts.json rows 68, 73; evidence/module-node.txt line 236 (skipped); scenarios/account-workflows.json (R06 beds 403 on M04 and M10 screens). |
| Accountable team | Original Claude (M10); Codex (nurse bed access); hospital clinical lead (shift pattern, escalation) |
| Proposed fix | Un-skip and pass the nurse workflow test; show shift handover with receiver acknowledgement; settle nurse bed access. |
| Acceptance test | Shift handover is given by one nurse and acknowledged by a second identity; an unaccepted handover escalates per hospital policy; a task outcome is recorded; a nurse sees the bed list for assigned patients with 0 refusals; no cross-ward patient appears. |
| Can test now on synthetic data? | yes; shift pattern and escalation need hospital input |
| Depends on | Codex ACR-A1. REM-030. |
| Release decision | before inpatient wards are switched on (must fix before go-live if wards go live on day one) |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. |
| Reviewer reports | 06 |

#### REM-063 Eight specialty cases need the specialty owner and an independent clinical reviewer; upgrade of existing specialty records is unproven

| Field | Detail |
|---|---|
| Priority tier | P2 before the feature is switched on |
| Root-cause label | RC-SPECIALTY-CLINICAL-SIGNOFF |
| Type | MISSING EVIDENCE |
| Modules | M17, W |
| Affected scenario IDs | 8 (8 blocked): W33-B01, W33-B02, W33-B03, W33-B04, W33-B05, W33-B06, W33-B07, W33-B08 |
| Evidence | Audit: scenarios/ledger.json (responsibility 'Specialty owner and independent clinical reviewer'); evidence/client-retests.json /lanes/2/cases/12 (populated-upgrade migration test skipped). 24 of 28 M17 screens have no home link; packages P09-P20 are not registered. |
| Accountable team | Hospital clinical lead and specialty owners; Newest Claude (M17); Issue #71 reviewer |
| Proposed fix | Keep all specialty packages inactive at go-live. Run each specialty case with the specialty owner; run the skipped migration test. |
| Acceptance test | Each of W33-B01 to W33-B08 is signed by the specialty owner and an independent clinical reviewer; the populated-upgrade test passes. |
| Can test now on synthetic data? | needs hospital input (specialty clinicians) |
| Depends on | REM-056. Issue #71. |
| Release decision | before each specialty package is switched on |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. |
| Reviewer reports | 05, 07 |

#### REM-064 No evidence with any physical device or external partner: scanners, printers, vitals monitors, analysers, PACS, SMS/email gateway, payment gateway, OHN, handsets

| Field | Detail |
|---|---|
| Priority tier | P2 before the feature is switched on |
| Root-cause label | RC-DEVICE-AND-INTEGRATION-EVIDENCE |
| Type | MISSING EVIDENCE |
| Modules | M36, M38, M35, M37, M31, M12, M09, M06, M25, M23, SW, W |
| Affected scenario IDs | 49 (49 blocked): M36-S03-T01, M36-S04-T01, SW01-T01, SW01-T02, SW01-T03, SW01-B01, SW02-T01, SW02-T02, SW02-T03, SW03-T01, SW03-T02, SW03-T03, SW04-T01, SW04-T02, SW04-T03, SW06-T01, SW06-T02, SW06-T03, SW06-B01, SW08-T01, SW08-T02, SW08-T03, SW08-B01, SW08-B02, SW08-B03, SW08-B04, SW08-B05, W12-T01, W12-T02, W12-T03, W12-B01, W17-T01, W17-T02, W17-T03, W19-T01, W19-T02, W25-T01, W25-T02, W25-T03, W25-B01, W30-T01, W30-T02, W30-T03, W38-T01, W38-T02, W38-T03, W54-T01, W54-T02, W54-T03 |
| Evidence | Audit: ledger scenarios are all BLOCKED; reviewers 06-09 list the device or partner per module. evidence/management-retest.json (deployment-manager browser suite stopped after one assertion). evidence/print-previews.json and document-previews.json cover blank templates only. |
| Accountable team | Hospital IT and management (supply devices and partner access); Newest Claude (M35, M36, M37, M38, M31); Original Claude (M06, M09, M12, M23, M25); mobile owner |
| Proposed fix | Hospital states which devices and partners are in day-one scope. For each, run the named journey on the real device or partner test endpoint. Keep the feature off until then. |
| Acceptance test | Per feature: barcode scan of wristband and medicine pack (right and wrong) at M09-S02; label, receipt and document printers produce the signed output; a vitals monitor reading reaches the right patient through M36 and is released by a reviewer; one SMS and one email delivered and one delivery failure escalated; offline capture on a supported handset reconciles with a concurrent change; a PACS study opens in the viewer; OHN links a Health ID (Medicuria links, never invents). |
| Can test now on synthetic data? | needs physical device: barcode scanner, wristband/label printer, receipt and document printers, vitals monitor/analyser, supported Android/iOS handset, ward tablet; needs external integration: SMS/email gateway, payment gateway/mobile money, PACS/modality worklist, OHN-02/03, national reporting, institutional signing provider; SW06/SW08 need a 16 GB install host |
| Depends on | Hospital scope decision per feature. REM-060. |
| Release decision | before that feature is switched on |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. M36 is under the Issue #71 gate. Wrong-patient risk is high once devices are connected. |
| Reviewer reports | 06, 07, 08, 09 |

#### REM-065 Seven of eleven registered surveillance routes return 404; only four pages exist

| Field | Detail |
|---|---|
| Priority tier | P2 before the feature is switched on |
| Root-cause label | RC-SURVEILLANCE-404 |
| Type | CONFIRMED FAILURE |
| Modules | R, SW |
| Affected scenario IDs | 4 (4 blocked): R51-T01, R51-T02, R51-T03, R51-T04 |
| Evidence | Audit: evidence/programme-ui.json (51 x 200, 7 x 404). Source: apps/web/lib/programmes/pages.ts SUR_PAGES (four slugs); registers/health-programmes.json (eleven routes). Affected pages: SUR-F-P01, P05, P06, P07, P08, P09, P11 (not ledger scenarios). |
| Accountable team | Programmes owner (programmes-core); Original Claude for P05 (M11) and P09 (M04); hospital and district health (scope) |
| Proposed fix | Build the seven pages or mark them deferred and remove their routes and links. Add a test that every registered route resolves. |
| Acceptance test | Signed in as programmes-surveillance, request every registered route: every non-deferred route returns 200 with its heading; every deferred route is absent from navigation; 0 responses of 404. |
| Can test now on synthetic data? | yes; scope needs hospital input; OHN receipt needs external integration |
| Depends on | Hospital and district decision on day-one reporting. |
| Release decision | before surveillance reporting is switched on (must fix before go-live if the hospital must report notifiable disease through Medicuria on day one) |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. Verified in the local checkout by reviewer 10. Not part of the 114 ledger failures. |
| Reviewer reports | 10, 05 |

### P3 can follow

#### REM-066 Evidence campaign: 161 responsive and accessible state cases (200% text, focus order, loading/empty/stale/error) outstanding

| Field | Detail |
|---|---|
| Priority tier | P3 can follow |
| Root-cause label | RC-ACCESSIBLE-STATES-UNTESTED |
| Type | MISSING EVIDENCE |
| Modules | All 40 modules and shared screens |
| Affected scenario IDs | 161 (161 blocked). Per group: G 8, M01 3, M02 1, M03 2, M04 5, M05 5, M06 5, M07 3, M08 6, M09 5, M10 5, M11 9, M12 6, M13 7, M14 1, M15 6, M17 21, M19 7, M21 5, M22 2, M23 5, M24 4, M25 5, M26 3, M28 1, M29 2, M30 5, M31 6, M32 2, M34 1, M36 3, M37 4, M38 1, M39 4, M40 3. Full list: appendix-scenario-ids.json, key items["REM-066"].ids. |
| Evidence | Audit: scenarios/screen-layout.json (six widths and zoom measured); scenarios/tablet-drawer.json; scenarios/component-workflows.json rows/20 (tablet menu keyboard containment at 200% zoom failed). |
| Accountable team | Each module owner; integration lead (shared shell) |
| Proposed fix | Measure 200% text, focus order and the four data states per screen with a seeded record. Do bedside screens (M06, M09, M15 transfusion) first, on the ward tablet. |
| Acceptance test | Per screen: no loss of content or function at 200% text; focus order follows reading order; each of loading, empty, stale and error states is shown and announced; 0 px overflow at six widths. |
| Can test now on synthetic data? | yes; bedside screens also on a physical ward tablet |
| Depends on | REM-035, REM-040. |
| Release decision | can follow (bedside and triage screens before go-live) |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. Bucket item. |
| Reviewer reports | 05, 06, 07, 09 |

#### REM-067 Retired or not-found page has no link to the registered help screen

| Field | Detail |
|---|---|
| Priority tier | P3 can follow |
| Root-cause label | RC-HELP-LINK |
| Type | CONFIRMED FAILURE |
| Modules | G |
| Affected scenario IDs | 1 (1 failed): G-S12-T01 |
| Evidence | Audit: scenarios/named-browser.json rows/5 (helpLink:false). Source: HelpAndSafeNavigation.tsx not-found branch. |
| Accountable team | Integration lead (shared screens) |
| Proposed fix | Add a second link to G-S11. |
| Acceptance test | A signed-in receptionist opens a retired address: the return link and a help link are both visible and keyboard reachable, EN and FR. |
| Can test now on synthetic data? | yes |
| Depends on | None. |
| Release decision | can follow |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. Single run plus source reading. |
| Reviewer reports | 09, 05 |

#### REM-068 Visitor logging is not built; the 3,000 daily visitors add no system load unless the hospital asks for it

| Field | Detail |
|---|---|
| Priority tier | P3 can follow |
| Root-cause label | RC-VISITOR-LOGGING-DECISION |
| Type | DECISION NEEDED |
| Modules | M24 |
| Affected scenario IDs | None. No ledger scenario covers this finding. |
| Evidence | Source search by reviewer 04: no visitor log, pass, badge or register in services, apps, contracts, registers/canonical-screens.json or canonical-modules.json; M24 gate attendance covers employees only (ledger R50). |
| Accountable team | Hospital management |
| Proposed fix | Decide whether visitors are logged in Medicuria. If yes it is new scope: about 6,000 gate events in 12 h, 0.14/s average, about 0.4/s at peak. |
| Acceptance test | Decision recorded. If built: add it to the workload manifest and CAP-05. |
| Can test now on synthetic data? | needs hospital input |
| Depends on | Hospital decision. |
| Release decision | can follow |
| Confidence | Source search in the local checkout. |
| Reviewer reports | 04, 08 |

#### REM-069 The audit ledger cannot be rebuilt: 36 generator scripts are absent; uniqueEvidencePointers 5,696 is not reproducible (4,444); eight documents were edited after verification

| Field | Detail |
|---|---|
| Priority tier | P3 can follow |
| Root-cause label | RC-AUDIT-PACKAGE-REPRODUCIBILITY |
| Type | AUDIT CLAIM UNSUPPORTED |
| Modules | SHARED |
| Affected scenario IDs | None. No ledger scenario covers this finding. |
| Evidence | Audit: scenarios/verification.json; MANIFEST.json (sha256 vs sourceSHA256 for WORKFLOW-RETEST.md, EXECUTION.md, HIDDEN-UI-AND-CODE.md, MODULES.md, both README.md, SUPPLEMENTAL.md, evidence/runtime-posture.json). Recount by reviewer 05: statuses, IDs and all 13,701 evidence pointers resolve; 30 of 30 spot checks consistent. |
| Accountable team | Audit author (Codex/auditor); integration lead |
| Proposed fix | Ship build-ledger.py, verify.py and the probe scripts with the package; keep raw test output (Surefire XML, response bodies) with each receipt. |
| Acceptance test | A third party rebuilds ledger.json from the package and gets the same 35/114/1,369 split and the same pointer count. |
| Can test now on synthetic data? | yes |
| Depends on | None. |
| Release decision | can follow |
| Confidence | No fabricated or mislabelled evidence was found. |
| Reviewer reports | 05, 07 |

#### REM-070 139 of 182 settings are referenced only by the settings catalogue; an unused facility-access adapter and an unscheduled session janitor need a disposition

| Field | Detail |
|---|---|
| Priority tier | P3 can follow |
| Root-cause label | RC-SETTINGS-EFFECT-UNPROVEN |
| Type | MISSING EVIDENCE |
| Modules | M29, M33, SHARED |
| Affected scenario IDs | None. No ledger scenario covers this finding. |
| Evidence | Audit: evidence/settings-source-map.json; evidence/reachability.json (11 JS/TS files need disposition); evidence/code-dispositions.json (155 Java candidates; JdbcFacilityAccessPort.java has no reference; expired-staff-session-janitor.mjs). |
| Accountable team | Newest Claude (M29); identity owner; Codex (the two access-related files) |
| Proposed fix | For each setting show the service that reads it, or mark it not yet effective in the admin panel. Decide the two access-related files. Delete nothing without a decision. |
| Acceptance test | For a sample of 20 settings changed in the admin panel, the owning service's behaviour changes on next read; the session janitor is scheduled or its absence is justified in writing. |
| Can test now on synthetic data? | yes |
| Depends on | Codex ACR-A19. |
| Release decision | can follow |
| Confidence | From audit receipts (audited GitHub commit e9b8f77); reviewers re-read the receipts; nothing re-run. |
| Reviewer reports | 10, 08 |

## Where the audit is unsupported or contradicted by its own receipts

| # | Audit statement | What the reviewers found | Effect on priority | Reports | Register items |
|---|---|---|---|---|---|
| 1 | W7 pharmacy release is a 'High release-evidence gap'; its 30 scenarios are BLOCKED and M08/M13 show '3 / 3' and '107 of 107' | CONTRADICTED by the audit's own receipts. It is a confirmed product defect at MedicationInteractions.java:155 that refuses every release when no interaction content is installed. The '107 of 107' table selects tests that never reach the gate. The 114 FAILED count contains no medication-release failure. | Raised to P0. Treat the 30+ scenarios as failed on a known defect. | 02, 06, 07 | REM-019, REM-020 |
| 2 | README: the decoder mismatch 'can refuse release' in the 'synthetic no-content case' | Understated. On any install without active interaction content it always refuses; no file in the repository installs such content. | Raised. A fresh hospital install is affected. | 02 | REM-019, REM-021 |
| 3 | 'One expected an issued release ticket after a lost response but observed zero' (reads as an idempotency defect) | UNSUPPORTED as a separate defect. M08 refused at the gate; the dropped response hid the refusal. Replay behaviour is missing evidence. | Lowered as a separate defect; kept as a retest criterion. | 02, 06, 07 | REM-019 |
| 4 | W04-B01 imaging workflow PASSED | UNSUPPORTED. The pinned test fails 3 of 3 at the audited commit; the pass comes from an auditor-edited test. | Read as 'passed with audit fixture'. The repository test must be committed green. | 05, 02, 07 | REM-037 |
| 5 | M33-S02-T01 is BLOCKED | CONTRADICTED. Its own receipt shows three 503 reads; it should be FAILED like its six siblings. | Seven M33 screens fail, not six. | 09 | REM-007 |
| 6 | G-S09-T01 is BLOCKED pending engineering test ('label not seen') | CONTRADICTED by source. The request action does not exist. | Should be FAILED. Emergency access is a P0 decision. | 09 | REM-002 |
| 7 | W1: emergency-access review returned 503 'on longer repeat visits' | CONTRADICTED. Deterministic 4 of 4, a configuration gap (m33_not_configured), and all access administration is affected, not one screen. MODULES.md lists M33-S01 to S06 as 'rendered'. | Raised: commissioning gate before go-live. Not a capacity or stability item. | 04, 03, 09 | REM-007 |
| 8 | Session boundary: '8 addresses retained their address after logout' | UNSUPPORTED as a failure. They are the eight public patient-portal entry pages (M18-S01 to S06, S08, S09). Page content was not recorded. | Removed from the fix list. Missing tests added instead. | 03, 09 | REM-050 |
| 9 | S5: local M29 image read admits any member 'including seals and signatures'; 'no live disclosure established'; 'local policy change' | 'Signatures' is CONTRADICTED: kinds are logo, seal, watermark. 'Local only' is CONTRADICTED in part: the seal is already returned to every member by FacilityDisplayApi on main (e9b8f77). | Raised from 'review before merge' to a go-live decision. The local change still blocks only its merge. | 03, 08, 10 | REM-009 |
| 10 | Billing: 'ledger table coverage failed' | Overstated. A stale test count (34 expected, 40 tables). The append-only, balance and forced-RLS assertions precede the count and had to pass. Confirm on rerun: the receipt has no line number. | Lowered to a test fix. | 08, 07 | REM-036 |
| 11 | R2: 'the 7 December manifest also excludes staff sign-in' | True but UNSUPPORTED as evidence of an omission. The sign-in add-on dates from 9 December and the nightly script lists databases live. The targets.yml omission stands. | Net position is worse: no backup of staff credentials exists by any method, and no backup was taken since sign-in went in. | 01 | REM-014 |
| 12 | R1: '21 logical dumps restored with diagnostic prerequisites; all 707 table definitions present' | Accurate but does not show the archives are sound: no rows, owners, grants, policies or functions compared; placeholder roles. | Archive soundness stays missing evidence. | 01 | REM-015 |
| 13 | R3: restore to verification took 41.081 s | Not an RTO: 5,000 rows, one table, local test key and object stores. The receipt's own scope field says so. | Must not be quoted as a hospital figure. | 01, 04 | REM-018 |
| 14 | W2: initial 503s 'did not recur in the longer sample' | UNSUPPORTED as closure: one later visit per language, no cause, no logs. | Stays open until reproduced or explained. | 04 | REM-048 |
| 15 | Capacity: 79 connections on an 'idle' demo 'do not translate into a staff limit'; triage 15 s softened by 'different measurement boundaries'; 'realistic peak about 10 a minute' | Understated or UNSUPPORTED. The snapshot followed a 272-screen sweep by 46 s; the pool sum (185 vs 97) is a limit. A 30-fold gap is not a boundary effect. For 5,000/day plan on 17-21 arrivals a minute. Write p95 2.5-3.5 s was measured at 5-6 times the needed peak, so it proves nothing either way at hospital load. | Connection budget and triage queue raised to P0 confirmed failures. | 04 | REM-023, REM-024, REM-025 |
| 16 | RBAC: '0 discrepancies' across 21,791 explicit answers; 'one installed grant'; 'all 186 cards reached a work area' | A presentation answer is not server enforcement; a hidden control is not a denial; a 200 page load is not authorisation; 1,418 403s are unclassified; 3,739 answers are 'unknown'; the duty-pair statement covers published cards only; evidence was collected while the host was at 99% CPU. | Access conclusions cannot be used for acceptance. Direct-request denial tests required. | 10 | REM-044, REM-031, REM-033 |
| 17 | Hidden UI: 130 unlinked screens 'require a secondary menu, contextual action, another account, public entry or direct navigation' | Explanation UNSUPPORTED and partly CONTRADICTED by source: 102 are hidden by the shell's permission filter from roles with a card. | Raised: provisioned roles do not see their own duty screens. | 10 | REM-032 |
| 18 | 'All 22 runtime roles lacked superuser, BYPASSRLS, CREATEROLE, CREATEDB'; '44 examined databases' | True but ownership and membership were not checked (the sign-in runtime role passes and owns its database). 24 of the 44 databases are empty restore_* databases. | Assurance limited to 'row security is switched on almost everywhere'. | 03 | REM-051, REM-008 |
| 19 | S4 titled 'Patient app screen privacy'; PM-04 test passes | The staff app has no secure-window plugin at all. PM-04 proves a text template edit, not the built app. | Scope widened to both apps. | 03 | REM-060 |
| 20 | S6: CSP absent on 'the examined response' | Absent on every page; the header list in source has none. | Scope widened. | 03 | REM-052 |
| 21 | S3: main is 'the public release branch' | The whole repository is public; about 550 branches including nightly backup branches were outside the leak search. | Raised; owner decision on visibility. | 03 | REM-013, REM-054 |
| 22 | Security tests: one failure discussed | Receipt shows 3 failures and 2 skips. Two failures passed on retest. Tests 125 and 126 were never rerun on Linux. The staff-signin test lane did not build (mavenExit 1, zero cases). | Missing evidence recorded. | 03 | REM-036, REM-008 |
| 23 | 'No leak was confirmed' | Accurate wording, narrow search, no positive control, no patient-data search. | Must not be read as 'no leak'. | 03 | REM-054 |
| 24 | M03 dossier reports only passes | The triage role test on the installed demo has 8 failed checks that no M03 scenario or dossier line carries. M03-S02-T04 is recorded as a firm failure but the audit's own measurement does not reproduce it. | M03 priority raised; M03-S02-T04 confidence lowered. | 06, 05, 02 | REM-004 |
| 25 | WORKFLOW-RETEST module pass counts (for example 'M08 2 / 3 / 60', 'M09 1 / 1 / 42'); 'Engineering test evidence outstanding' on all blocked rows | Counts include role and workflow scenarios that only name the module. Zero screen scenarios passed in M07-M10 and in M11-M40. Many blocked rows need hospital input, a device or an external partner, not engineering alone. | Per-module verdicts in this register use the module's own scenarios. | 06, 07, 08, 09 | REM-040, REM-064 |
| 26 | Five browser passes (M01-S01-T01, M01-S02-T01, M03-S02-T01, M05-S02-T01, M06-S01-T01) | Each rests on one or two successful runs among several timeouts. | Not yet repeatable evidence. | 05, 06 | REM-039 |
| 27 | M18 dossier: 'M18-S08 rendered'; portal API '503 twice in English, once in French' | CONTRADICTED / understated: bills 503 on four of four visits; queue status fails in every receipt that names the call. The ledger counts neither as a failure. | Portal stays off until fixed. | 07 | REM-059 |
| 28 | Control size: 104 failures applied to all screens at 390 px | Measurements are sound. The reading that every screen at 390 px is 'mobile/bedside' needs an owner ruling. 100 screens had no measurable button, so absence of a finding is not compliance. M33 rows were measured on the outage state. | One shared fix; scope decided by the owner. | 05, 06, 07, 08, 09 | REM-035 |
| 29 | Deployment manager: '25 failed' | UNSUPPORTED as product failures: all are line-ending artefacts. The real gap is the browser suite that stopped after one assertion. | Lowered; covered by the .gitattributes fix. | 09 | REM-056, REM-036 |
| 30 | START-HERE: seven surveillance URLs returned 404 | Confirmed, but not represented among the 114 ledger failures. | Tracked as its own item. | 05, 10 | REM-065 |
| 31 | verification.json: uniqueEvidencePointers 5,696 | Not reproducible from the ledger (4,444). Generator scripts are not in the package. Eight exported documents differ from the verified originals (declared in MANIFEST). | No status changes; reproducibility item. | 05 | REM-069 |
| 32 | Installed-demo passes and renders used as acceptance evidence | No running image can be tied to a commit; the web image may predate the vitals fix; some images were built from a dirty tree. | Use demo evidence to hold, not to release. | 10 | REM-028 |

Reviewer 05 found no status disagreement between ledger, summary and pre-follow-up verdicts, and no fabricated or mislabelled evidence in a 30-scenario spot check.

## Access-control dependencies referred to Codex

ACR-01 to ACR-17 are reviewer 10's referrals. ACR-A1 to ACR-A20 merge the referral lists in reports 01-04 and 06-09. Engineering makes no grant change while a row is open.

| Ref | Question for Codex | Scenario IDs or scope | Receipt | Register items waiting |
|---|---|---|---|---|
| ACR-01 | Do the five failed role scenarios hide any access defect; does a retest on doctor and emergency-physician count as two roles | R01-T04, R04-T04, R05-T04, R07-T04, R46-T04 | scenarios/workflow-round-control-size.json rows 17, 55, 58, 92, 110, 341, 362; workflow-round-triage.json checks 4, 5 | REM-035, REM-004 |
| ACR-02 | Issue a separately mapped synthetic identity for R03, R13, R14, R17, R52, R56, R57 and state their capabilities | 28 IDs: R03, R13, R14, R17, R52, R56, R57 x T01-T04 | platform-audit-plan-2026-12-09/coverage.json; apps/web/lib/app-shell/role-nav.json | REM-030, REM-044 |
| ACR-03 | Which connections, service identity and audience must installed web hold for the workforce directory and grant administration | 15 blocked M33 IDs (S01-S07 T02/T03, M33-S02-T01) | scenarios/workflow-round-directory-config.json; workflow-round-identity.json | REM-007 |
| ACR-04 | Who reviews emergency access, within what deadline, who may invoke, what is the fallback | All 28 M33 IDs; G-S09-T01..T04; W48-T01..T03 | evidence/service-read-errors.json; evidence/targeted-ui.json | REM-002, REM-007 |
| ACR-05 | Should doctor, emergency-physician and specialty-physician be one persona or three; which two-person controls were exercised with two of them | R01, R02, R04 x T01-T04 and workflows pairing those cards | scenarios/workflow-round-entitlements.json /sharedSyntheticIdentities; evidence/refund-db.json | REM-030, REM-038 |
| ACR-06 | (a) stores-approver holds m22:adjust + m22:approve while the service separates m22:count from m22:adjust; (b) seed personas claimsreviewer, specialtyconfig, surgeryconfig hold both sides of a listed pair: can they sign in | R29-T01..T04; M22-S05-T01, T02, T04; W16-T02, W16-B01; M14, M17, M20 configuration cases | scenarios/workflow-round-entitlements.json /separationOfDuties/pairs, /seedPersonasWithoutPublishedCard | REM-033 |
| ACR-07 | Merge decisions: three physician cards; mortuary attendant and intake officer; the two custody receivers; confirm the keep-separate list | R01, R02, R04, R36 x T01-T04 | evidence/rbac-comparison.json /equivalentConfiguredProfiles; evidence/rbac-own-permissions.json; ACCOUNTS.md | REM-030 |
| ACR-08 | For each of 44 background 403 patterns (1,418 responses), plus 404/401/503: correct denial of a call the page should not make, or a missing grant | 111 screens, 142 cards; IDs listed in the 403 item | scenarios/account-workflows.json; scenarios/accounts.json observedAccess; evidence/targeted-ui.json | REM-031, REM-003, REM-022, REM-062 |
| ACR-09 | Should a missing service audience answer 'unknown' or 'withheld'; should every staff account hold the nutrition and operations audiences with no permission (3,739 unknown answers) | Role cases for portal-admin, lab-specimen-receiver, gate-attendant, statistics-submitter; R34, R35 | evidence/rbac-comparison.json /unknownByService; evidence/rbac-own-permissions.json | REM-031, REM-032 |
| ACR-10 | Cell boundary, owner and minimum runtime grants for the four staff sign-in tables | G-S01, G-S02, M33-S06 cases; W46 | evidence/signin-boundary.json; evidence/module-python.json case 198; deploy/synthetic/init/staff-signin-init.sh | REM-008, REM-014 |
| ACR-11 | Which roles may read logo, seal and watermark; should the permission-less member route serve images (the seal is already served on main) | M29-S01-T01, M29-S01-T02, M29-S04-T01; R61-T01..T04 | evidence/security-tests.txt test 128 (line 158); evidence/github-display-test.json; FacilityDisplayApi.java lines 22-25 | REM-009 |
| ACR-12 | Expected allow/deny matrix for 186 cards x 40 modules (5,587 pairs have no observation) | All 244 role scenarios | scenarios/accounts.json /N/moduleCoverage | REM-044, REM-031 |
| ACR-13 | Seven of 69 menu profiles have no card; confirm the R04 mapping; M17-P01-S02 and S03 are only in uncovered menus | As ACR-02 plus M17-P01-S02, M17-P01-S03 screen cases | evidence/demo-role-homes.json; apps/web/lib/app-shell/role-nav.json | REM-030, REM-032 |
| ACR-14 | After a restore, what proves staff record, credential and grants refer to the same person; which store is authoritative for grants | W14, W56 (6 recovery cases); R25, R26; M33 cases | evidence/backup-targets.json; evidence/restore-diagnostic.json; scenarios/workflow-round-entitlements.json | REM-014, REM-015 |
| ACR-15 | Trace the 326 unattributed installed grants. ANSWERED by the Codex follow-up: 314 match current source, 12 are retired grants on 7 accounts | 50 cards (see report 10) | evidence/rbac-comparison.json /sourceComparison/unattributed; scratchpad/rbac/grant-trace.json | REM-010 |
| ACR-16 | Per profile, which menu entries should a correctly provisioned person see; is the security administrator meant to have no M33 entry (102 screens hidden) | 102 screens listed in report 10 | evidence/demo-role-homes.json; AppShell.tsx line 280 | REM-032 |
| ACR-17 | Allowed and denied capabilities per role for the 211 engineering role cases | 211 role IDs (T01, T02, T03 and blocked T04, less ACR-02) | scenarios/ledger.json; scenarios/role-checks.txt | REM-044 |
| ACR-A1 | Allergy access: why Record allergy is disabled for allergy-recorder; R06 nurses and R34 dietitian refused on allergy summary; allergies 404 for triage-nurse, ward-clerk, admission-approver (not-found or concealed denial); R06 nurses refused on beds | M07-S02-T01, M07-S01-T01, M03-S01-T01, M04-S04-T01, M10-S01-T01, M09-S01-T01 | scenarios/primary-controls.json row 50; account-workflows.json tasks M07-S01; workflow-round-accounts.json rows 69, 70, 74, 75 | REM-003, REM-006, REM-062 |
| ACR-A2 | Prescriber 403 x3 in the Prescription editor; pharmacist 403 on safety review; prescription-authorizer 403 on worklist and reassessment queue; pharmacy-technician refused registry reads at release and handover | M08-S03-T01, M08-S04-T01, M08-S01-T01, M08-S07-T01, M13-S03-T01, M13-S04-T01 | scenarios/primary-controls.json row 57; account-workflows.json /rows/44/tasks/8; screen-layout.json rows 302, 304 | REM-022 |
| ACR-A3 | One capability medication:release:request covers pharmacy review and release; must prescriber, reviewer and releaser be different people; care-scope and cross-facility assertions never ran | W05-T01, W05-T02, W05-B01 | scenarios/service-cases.json /cases/482, /cases/503, /cases/1346, /cases/1350; MedicationJdbc.java:482; MedicationRelease.java:42 | REM-022, REM-020 |
| ACR-A4 | Consent maker, checker, activator and admission requester, approver identities; ward manager 'forbidden' on the encounter worklist recorded as PASSED; unconfirmed M04-denied refusal | W13, W53, W06, W31 cases; M04-S01-T03 | scenarios/workflow-round-handoffs.json results 0-2; workflow-round-decisions.json results 0-1; workflow-round-final-clinical.json result 3; private-owner-flows.json | REM-038 |
| ACR-A5 | Portal: proxy scope and revocation; subject-to-patient mapping on the queue read; patient 403 on health record and preferences; patient shell calling staff operations; are the four portal staff cards four identities | M18-S02-T01, M18-S09-T01, M18-S03-T01, M18-S07-T01, W09-T03, R56-T01..T04 | scenarios/portal-boundary.json; primary-controls.json /rows/109, 110, 119; account-workflows.json /rows/39-42 | REM-059 |
| ACR-A6 | Who may open patient records behind a figure (M28-S26); are reads audited centrally; accountant refused registry reads from Financial analytics | M28-S01-T02, M28-S02-T02, M28-S03-T01 (nearest; the screen has no scenario) | evidence/acceptance-checks.json; scenarios/primary-controls.json rows 195, 197 | REM-011, REM-034 |
| ACR-A7 | Who may read the central audit store and the statistics record-read log | M34 cases | evidence/supporting-db.json lane audit-relay | REM-012 |
| ACR-A8 | Session revoked after a role change: unit evidence only (test 194); mid-session clinical 401 for doctor | M33-S06-T02; M05-S02-T01 | evidence/security-tests.txt; scenarios/session-boundary.json; workflow-round-clinical-receipts.json results 1 | REM-050, REM-039 |
| ACR-A9 | Service identity and capability for the lab critical sweep; lab-specimen-receiver refused patient and facility reads; lab-verifier and lab-config-maker 403 on an assigned read | M11-S03-T01, M11-S04-T01, M11-S04-T02, M11-S01-T01 | scenarios/account-workflows.json /rows/47/tasks/2-8, /rows/48/tasks/6, /rows/49/tasks/2 | REM-001, REM-031 |
| ACR-A10 | Billing: capability denied in the reversal and discount case; cashier card reaching price setup (M19-S08); who may add and activate a payer (M20-S07); claims cards refused 16-22 billing reads; refund approver separation depends on one identity per person | M19-S06-T01, M19-S06-T02, M20-S01-T01..M20-S06-T01 | evidence/additional-services.json /lanes/1/cases/2; evidence/demo-screens.json /rows/151, /rows/158; account-workflows.json /rows/65-76; evidence/refund-db.json | REM-047, REM-034, REM-031 |
| ACR-A11 | Table ownership and role membership for all 22 runtime roles; who owns the 38 unforced fence tables; policy correctness on a sample of clinical tables; charge-capture source identity should hold select only | M39 cases | evidence/runtime-posture.json runtimeNamedRoles, scopeNamedReview; evidence/module-python.json CellWriteFence | REM-051 |
| ACR-A12 | Who may read a full database copy; medicuria_backup_reader holds BYPASSRLS and pg_read_all_data with password-less trust on the container socket | M40-S03 cases | evidence/backup-permissions.json; deploy/synthetic/init/db-init.sh line 71 | REM-016 |
| ACR-A13 | Who may request, approve, promote and reopen a restore; independence of the approver; break-glass during identity-provider outage; grants and policies compared with the pre-restore baseline | W40-T02, W40-T03, W56-T03, W14-T03, R45-T02, R45-T03, R47-T03 | evidence/service-db.json /lanes/16/cases/17; evidence/runtime-posture.json; evidence/restore-diagnostic.json | REM-015, REM-018, REM-026 |
| ACR-A14 | Who holds write and admin on the public repository; demo persona sign-in reachable on the network; preview sign-in model (one process-wide flag) | none (release control) | evidence/github.json; evidence/runtime-posture.json container oidc-issuer; apps/deployment-manager/server.mjs lines 12, 18, 299 | REM-013, REM-053 |
| ACR-A15 | If a connection pooler is introduced, RLS scope set per transaction and the 22 per-role logins must be re-proven through it | none (capacity) | evidence/runtime-posture.json; persistence/PooledDataSource.java | REM-023 |
| ACR-A16 | The triage summary changes how per-patient access (assignment, consent) is proven for the board | M03-S01-T01..T04 | GO_LIVE_GAPS_2026-12-06.md section 6; TriageFacilityQueueHttpHandler.java | REM-024 |
| ACR-A17 | Required capability for the two undocumented M27 evidence reads; eleven mortuary cards share one profile | M27-S02-T01, M27-S04-T01; R36-T01..T04 | evidence/module-python.json case 169; RBAC-REVIEW.md lines 32-33 | REM-057, REM-030 |
| ACR-A18 | Staff mobile offline scope: which records a role may hold on a phone (SM-01, SM-02) | none (no ledger scenario) | evidence/mobile-controls-retest.txt | REM-060 |
| ACR-A19 | Unused facility-access adapter (JdbcFacilityAccessPort) and unscheduled session janitor; skipped tests 125 and 126 (operations audience with no permission for every staff account); reliability vocabulary has 24 permissions against 22 expected | none | evidence/code-dispositions.json; evidence/security-tests.txt; evidence/reliability-mounted.json lanes/0/cases/8 | REM-070, REM-036 |
| ACR-A20 | Other role-reach questions: portal-support reaches Patient search; R09 scheduling cards reach New patient registration; credential cards (R43C) reach the Clinical workspace; medication-config cards hold R01 and reach Triage and Medication worklists; facility-admin reaches the Ward nursing worklist; which card holds R60; triage-nurse forbidden-route row missing; surgeon, theatre-receiver, theatre-nurse and blood-bank reviewer refusals; fleet-operator 403 from /api/reliability; no separate content activator card | M01-S01-T01, M01-S02-T01, M05-S01-T01, M03-S01-T01, M08-S01-T01, M10-S01-T01, M14-S01-T01, M14-S06-T01, M15-S04-T01, M39-S05 cases, R40-T01..T04 | scenarios/account-workflows.json; workflow-round-accounts.json rows 11, 35-36; workflow-round-triage.json; evidence/targeted-ui.json | REM-031, REM-030 |

The Codex follow-up also ran 21 owner-service tests (HR 9, procurement 8, theatre 4) on private PostgreSQL 18.6 databases at commit c30e2303; all passed. They are synthetic service fixtures and add no end-to-end scenario pass.

## Per-module table

Counts are from `05-by-module.json` (each scenario counted once by ID prefix). Every module also falls under the bucket items REM-040, REM-041, REM-042, REM-066 and the shared items REM-035 and REM-028; those are not repeated in each row.

| Module | Passed | Failed | Blocked | Go-live verdict and condition | Register items that touch it |
|---|---|---|---|---|---|
| G shared screens | 2 | 6 | 40 | should-fix; G-S09 emergency access is part of a blocker | REM-002, REM-007, REM-008, REM-014, REM-017, REM-026, REM-036, REM-045, REM-050, REM-067 |
| M01 | 2 | 3 | 19 | should-fix; no blocker proven; repeat the two passing journeys; settle the OHN Health ID link | REM-005, REM-010, REM-031, REM-039 |
| M02 | 0 | 4 | 16 | should-fix; no blocker proven; one browser booking-to-visit journey needed | REM-031 |
| M03 | 1 | 3 | 16 | should-fix; blocker if the emergency department is in day-one scope (triage home, triage board latency) | REM-003, REM-004, REM-012, REM-024, REM-039 |
| M04 | 0 | 3 | 25 | should-fix; the first-visit journey for a new patient is a blocker until shown working | REM-003, REM-005, REM-010, REM-031, REM-038, REM-046, REM-062 |
| M05 | 1 | 0 | 19 | should-fix; sign a note and protect drafts on patient switch before go-live | REM-031, REM-032, REM-039 |
| M06 | 1 | 0 | 19 | should-fix; device capture is a blocker only for that feature | REM-031, REM-032, REM-039, REM-064 |
| M07 | 0 | 2 | 18 | blocker until an allergy is recorded and read by prescriber, nurse and triage nurse | REM-003, REM-019, REM-032 |
| M08 | 0 | 1 | 27 | blocker: decoder defect, release controls unrun, hospital content decision, access refusals | REM-019, REM-020, REM-021, REM-022, REM-049 |
| M09 | 0 | 0 | 20 | blocker (depends on M08); barcode decision open | REM-003, REM-006, REM-019, REM-020, REM-026, REM-031, REM-032, REM-064 |
| M10 | 0 | 0 | 20 | should-fix; blocker if inpatient wards go live on day one | REM-031, REM-036, REM-062 |
| M11 | 0 | 0 | 36 | blocker until the critical-result escalation drill passes on the installed build | REM-001, REM-026, REM-031, REM-048 |
| M12 | 0 | 1 | 27 | should-fix; commit the corrected imaging test; PACS can follow if imaging starts without viewer integration | REM-031, REM-037, REM-064 |
| M13 | 0 | 0 | 28 | blocker: release to pharmacy cannot complete until the decoder fix and connected rerun pass | REM-019, REM-020, REM-021, REM-022, REM-031, REM-048 |
| M14 | 0 | 5 | 19 | should-fix; show one full case in a browser; surgeon holds retired grants | REM-010, REM-031, REM-033 |
| M15 | 0 | 0 | 24 | should-fix; blocker if blood is issued through Medicuria on day one | REM-031, REM-048, REM-061 |
| M16 | 0 | 5 | 15 | should-fix; ownership to be confirmed; referral isolation test must pass | REM-029, REM-031, REM-036 |
| M17 | 0 | 7 | 105 | can-follow, on condition all specialty packages stay inactive at go-live | REM-031, REM-033, REM-036, REM-056, REM-063 |
| M18 | 0 | 9 | 27 | blocker for opening the patient portal; the hospital can go live with the portal off | REM-031, REM-032, REM-050, REM-059, REM-060 |
| M19 | 0 | 0 | 28 | should-fix; fix the two red tests and register the prices screen before taking money | REM-031, REM-034, REM-036, REM-047, REM-051 |
| M20 | 0 | 6 | 18 | should-fix; can-follow if the hospital starts with cash patients only | REM-010, REM-031, REM-033, REM-034 |
| M21 | 0 | 1 | 23 | should-fix; one installed requisition-to-match walkthrough | REM-055 |
| M22 | 0 | 3 | 17 | should-fix; installed stock walkthrough and duty-pair reconciliation before stores go live | REM-033, REM-055 |
| M23 | 0 | 0 | 20 | can-follow; check the two approver 403s first | REM-026, REM-031, REM-064 |
| M24 | 0 | 2 | 22 | should-fix; explain approver 403s and HR 503s; gate scanner before attendance drives pay | REM-026, REM-031, REM-048, REM-055, REM-058, REM-068 |
| M25 | 0 | 0 | 20 | can-follow; run W19 on a real phone if ambulances are dispatched on day one | REM-031, REM-064 |
| M26 | 0 | 1 | 15 | should-fix; explain the meal-porter worklist 403 before ward delivery | REM-010, REM-031, REM-056 |
| M27 | 0 | 5 | 15 | should-fix; contract drift and the 404 on every screen; nothing blocks on its own | REM-030, REM-031, REM-057 |
| M28 | 0 | 4 | 16 | should-fix; blocker if M28-S26 (patient records behind a figure) stays on untested | REM-010, REM-011, REM-012, REM-031, REM-034 |
| M29 | 0 | 2 | 14 | blocker: seal served to every signed-in account on main; hospital decision needed | REM-009, REM-036, REM-070 |
| M30 | 0 | 0 | 20 | should-fix; the hospital must approve the clinical content prescribing will use | REM-021, REM-030, REM-031, REM-049 |
| M31 | 0 | 0 | 24 | can-follow; signing must be shown in a browser before clinical documents are issued from it | REM-064 |
| M32 | 0 | 3 | 17 | should-fix; prove one disclosure approve/refuse and one revocation in a browser | REM-038 |
| M33 | 0 | 13 | 15 | blocker: access administration never ran on an installed system; sign-in database ownership; production sign-in undefined | REM-002, REM-007, REM-008, REM-010, REM-012, REM-014, REM-017, REM-029, REM-030, REM-032, REM-036, REM-050, REM-070 |
| M34 | 0 | 4 | 16 | should-fix; forward the three audit tables before go-live | REM-011, REM-012 |
| M35 | 0 | 6 | 18 | can-follow if no external partner is live on day one | REM-064 |
| M36 | 0 | 2 | 18 | can-follow if no device feeds the chart at go-live; blocker for any connected device | REM-026, REM-064 |
| M37 | 0 | 0 | 16 | should-fix; one critical-result acknowledgement and one escalation drill before go-live | REM-001, REM-064 |
| M38 | 0 | 4 | 16 | can-follow if offline working is off at go-live; otherwise blocker until the handset test | REM-026, REM-060, REM-064 |
| M39 | 0 | 1 | 19 | can-follow for a single-cell hospital; record the sign-in fence decision before any migration | REM-008, REM-018, REM-026, REM-028, REM-029, REM-031, REM-034, REM-048, REM-051 |
| M40 | 0 | 3 | 21 | blocker through the recovery findings (backup set, restore drill, RPO/RTO), not the screen cases | REM-014, REM-015, REM-016, REM-018, REM-023, REM-025, REM-026, REM-027, REM-028, REM-029, REM-034, REM-036, REM-053, REM-056 |
| R role profiles (61) | 0 | 5 | 239 | should-fix; 0 of 244 role cases passed; seven roles need accounts; Codex allow/deny matrix needed | REM-002, REM-004, REM-009, REM-014, REM-015, REM-018, REM-019, REM-023, REM-024, REM-026, REM-030, REM-033, REM-044, REM-050, REM-059, REM-065 |
| SW workflows | 1 | 0 | 30 | can-follow except where a programme or the installer is in day-one scope (external integrations, 16 GB install host) | REM-015, REM-016, REM-026, REM-043, REM-056, REM-064, REM-065 |
| W workflows | 27 | 0 | 172 | blocker for the P0 journeys (W01, W05, W14, W40, W46, W48, W56); should-fix for the rest | REM-001, REM-002, REM-003, REM-005, REM-006, REM-007, REM-008, REM-014, REM-015, REM-016, REM-018, REM-019, REM-020, REM-021, REM-024, REM-026, REM-033, REM-036, REM-037, REM-038, REM-043, REM-050, REM-055, REM-056, REM-059, REM-061, REM-062, REM-063, REM-064 |
| **Total** | **35** | **114** | **1369** | | |

Verdicts are the module reviewers' (reports 06-09). All 28 workflow passes but one were shown in an isolated service with PostgreSQL, not on the installed system. Zero screen scenarios passed in M07 to M40.

## Findings the audit missed

| # | Finding | Reviewer report | How it was established | Register item |
|---|---|---|---|---|
| 1 | Lab critical-result escalation sweep is not enabled by any deploy file | 07 | Verified in source (local checkout); demo setting not inspected | REM-001 |
| 2 | Emergency access: G-S09 has no request control and no clinical service honours a grant | 09 | Verified in source (local checkout) | REM-002 |
| 3 | Nightly backup never scheduled; one backup set exists | 01 | Project document and receipt file list; scheduler not queried | REM-014 |
| 4 | Backup guard test cannot see the sign-in database (expected list built from db-init.sh) | 01 | Verified in source (local checkout) | REM-014 |
| 5 | deploy/production has no staff sign-in service | 01, 03 | Verified in source (local checkout) | REM-017 |
| 6 | Hospital seal readable by every signed-in account through FacilityDisplayApi on main | 08 | Verified in source at GitHub main e9b8f77 (git show); demo not called | REM-009 |
| 7 | Connection pools total about 185 vs 97 usable (demo) and about 470 vs unsized (production chart) | 04 | Arithmetic from source (local checkout); no exhaustion observed | REM-023 |
| 8 | Triage board 15 s p95 is a design bottleneck, not a measurement artefact | 04 | Historical measurement of 6 December plus handler constants read in source | REM-024 |
| 9 | Allergy reads return 404 seven times and 401 twice when staff open a record; no scenario raised | 05, 06 | From audit receipts; banner behaviour read in source | REM-003 |
| 10 | Eleven registered screens with no scenarios, one of them opening patient records (M28-S26) | 10, 07, 08, 09 | From audit receipts | REM-034, REM-011 |
| 11 | 12 retired permissions still granted to 7 demo accounts; refresh and pilot-role scripts can preserve removed grants | RBAC follow-up (Codex) | Codex traced against source history; high confidence stated by Codex | REM-010 |
| 12 | No test exercises interaction screening with real content; go-live with none is an undecided hospital question | 02 | Verified by source search (local checkout) | REM-021 |
| 13 | Same wasNull() pattern in pharmacy FeedRelay.java:166 (latent) | 02 | Read in source; not shown to fail | REM-019 |
| 14 | Sign-in audit table can be altered by the application's own role and is not forwarded centrally | 01, 03 | Verified in source (local checkout) | REM-008, REM-012 |
| 15 | Staff mobile app has no secure-window plugin | 03 | Verified by source search (local checkout) | REM-060 |
| 16 | Repository is public with about 550 branches outside the leak search | 03 | Receipt plus local tracking refs (not fetched) | REM-013, REM-054 |
| 17 | Three seed personas without a card hold both sides of a listed duty pair | 10 | From audit receipt (workflow-round-entitlements.json) | REM-033 |
| 18 | 102 screens hidden from provisioned roles by the shell's permission filter, including all seven M33 screens for the security administrator | 10 | Verified in source (AppShell.tsx line 280, local checkout) plus receipt | REM-032 |
| 19 | Triage home lacks Emergency intake; demo wording on triage screens; a write attempted during a read-only walk | 06 | From audit receipt (workflow-round-triage.json) | REM-004 |
| 20 | No receipt shows a new walk-in patient getting a first visit | 06 | From audit receipts | REM-005 |
| 21 | M09 'Confirm required checks' enabled with no service read on the page | 06 | From audit receipt (primary-controls.json row 63); not pressed | REM-006 |
| 22 | Patient portal bills return 503 on every visit | 07 | From audit receipts | REM-059 |
| 23 | Demo host saturated at 99% CPU during the audit; timings after about 15:11 UTC are contaminated | 04, 10 | From audit receipt (workflow-round-environment.json) | REM-027 |
| 24 | Web image directory name (medicuria-export-1c73a8089) suggests it predates the vitals fix | 10 | Inferred from directory name; a hint, not proof | REM-028 |
| 25 | Approvers refused reads on their own approval screens (asset, maintenance, payroll, roster); HR service six 503s | 08 | From audit receipts; route names masked | REM-031, REM-055 |
| 26 | Writes block if the only synchronous standby stops; the host does not restart unattended | 01, 04 | Patroni settings read in source; restart receipt | REM-026, REM-018 |
| 27 | Module ownership conflicts for M16 and for M33/M39/M40 | 07, 09 | Read in the register and AGENTS.md | REM-029 |
| 28 | Visitor logging does not exist in source; 3,000 visitors add no system load | 04 | Source search (local checkout) | REM-068 |

## Conflicts between reviewers and how they were resolved

| # | Conflict | Resolution |
|---|---|---|
| 1 | S5 / hospital seal. Report 03: uncommitted local work, blocks the merge only, take it off the go-live list. Report 08: the seal is already served to every member by a route on main. | Followed report 08 (it read the route at e9b8f77). REM-009 is a P0 go-live decision for the route on main; the local image change stays a held merge. Report 08 did not call the demo. |
| 2 | M33 outage size. Reports 03 and 04 count six failed screens; report 09 counts seven. | Six are FAILED in the ledger; report 09 shows M33-S02-T01 (BLOCKED) has the same three 503 reads. REM-007 lists all seven. |
| 3 | Lost-response case. Report 02: not a separate defect. Report 07: high until rerun. Report 06: a second defect if it still fails. | Folded into REM-019 with an explicit retest rule: if it still observes zero tickets after the fix, open a separate idempotency defect. |
| 4 | Billing ledger test. Report 07: the append-only and RLS assertions after the count did not run (medium). Report 08: they precede the count and passed; stale count (low). | Followed report 08, which read the test line order. Kept report 07's caution: the receipt has no line number, so confirm on rerun. See REM-036. |
| 5 | Control size. Report 05: the 48 px reading needs an owner ruling before 104 scenarios are remediated. Reports 06-09: confirmed failure, one fix. | REM-035 is a CONFIRMED FAILURE with the owner ruling recorded as a dependency. Low patient-safety relevance, so P1. |
| 6 | M16 owner. Report 07 uses Newest Claude as briefed; the repository register lists Original Claude. M33/M39/M40: Newest Claude or integration lead. | Recorded as a decision in REM-029. This register uses the brief until it is decided. |
| 7 | R2 manifest. Reports 09 and 10 repeat the audit's line that the 7 December manifest excludes sign-in; report 01 shows the database did not exist then. | Followed report 01. The omission that stands is targets.yml and the unscheduled backup. See REM-014. |
| 8 | Portal queue 503. Report 04: by-design refusal of an unwired feature, not an availability fault. Report 07: confirmed failure the ledger wrongly leaves blocked. | Both hold. REM-059 treats it as a confirmed fail-closed gap, P2, with a hospital scope decision. |
| 9 | Emergency access while review is down. Report 10 asks whether it is usable without oversight. Report 09 answers from source. | Followed report 09: nothing honours a grant, so the system is closed. The risk is care delay, not exposure. See REM-002. |
| 10 | Triage role test size. Report 02 counts 23 checks; report 06 counts 24. | Unresolved by one check; the acceptance test in REM-004 requires every check to pass. |
| 11 | Local checkout versus audited commit. Report 10: one commit behind main, the only committed difference is registers/current-platform-reconciliation.json. Other reports say only that it differs. | Used report 10's statement, plus: the working tree has uncommitted and untracked files (for example the M29 image files), so each item states where its source was read. |
| 12 | Staff sign-in tests. Report 01 cites 51 existing tests (additional-services.json). Report 03 says the lane did not build (supporting-db.json). | Both receipts exist. REM-008 requires the lane to run with a non-empty case list and exit 0. |
| 13 | Recovery owner. Report 01 names the database and infrastructure owner. Reports 04 and 09 name the M40 owner (Newest Claude). | Infrastructure/database owner is accountable for the backup set, drill and RPO/RTO; Newest Claude for the M40 test suite and tooling. |

## Limits of this consolidation

- Nothing was run: no test, container, database, demo or network call. Every behaviour statement rests on audit receipts or on source reading by the reviewers.
- Receipts for service tests hold class, test and outcome only. Failure reasons not traced in source are the auditor's wording.
- Browser receipts mask paths, so several refused routes are not named.
- Root-cause items list the scenario IDs the reviewers tied to them. The bucket items guarantee coverage of the rest. A blocked scenario may hide a defect not yet found: 223 primary actions were 'not seen' and 100 screens had no measurable button.
- Passed scenarios listed in an item are there because a reviewer qualified the pass; the other passes are in the explicit PASSED bucket in the appendix.
- Go-live scope (emergency department, inpatient wards, blood bank, portal, mobile, devices, insurance, surveillance) is a hospital decision. Several release decisions are conditional on it.
