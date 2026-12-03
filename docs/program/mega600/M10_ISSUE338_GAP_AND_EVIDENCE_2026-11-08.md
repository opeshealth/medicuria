# M10 nursing care plans, tasks and handovers - Issue #338 gap and evidence (GATED BUILD, Issue #71)

Engineering evidence only. Nothing here is clinical, security or operational acceptance, and no requirement is claimed production-ready. The module is built DARK and disabled by default. PR: https://github.com/Opesware-Technologies/medicuria/pull/333 (branch `w10/m10-gated`). Source SHA: the PR head recorded in the PR conversation and in the hand-off message (this file is part of that head).

## (a) Requirement table (registers/acceptance/specifications/M10.json, 24 items)
The register status of every item stays `unverified` (no independent review, no accepted run). The last column is my own engineering classification of code and test presence.

Denominators: verified 0 / partial 16 / blocked or not done 8 / total 24.

| Requirement | Source paths | Test paths | Engineering assessment |
|---|---|---|---|
| M10-SPEC-LIFECYCLE | `services/clinical-core/db/migration/V081..V083`, `.../nursing/NursingTaskJdbc.java`, `NursingHandoverJdbc.java` | `NursingTaskPgIntegrationTest`, `NursingHandoverPgIntegrationTest` | partial |
| M10-UX-PERSONAS | capabilities only (`nursing_*:*`) | `NursingHttpPgIntegrationTest` | blocked: no persona or privilege-code mapping for nurse vs ward lead |
| M10-UX-WORKFLOW | `CarePlanJdbc`, `NursingTaskJdbc`, `NursingHandoverJdbc` | the four `Nursing*PgIntegrationTest` classes | partial |
| M10-S01-FIELDS | `apps/web/components/nursing/NursingWorkbench.tsx`, `NursingTaskJdbc.worklist` | `NursingTaskPgIntegrationTest`, `tests/m10_nursing_web.test.mjs` | partial: acuity and precautions not shown |
| M10-S01-ACTION | same | same | partial |
| M10-S02-FIELDS | `CarePlanJdbc`, `NursingWorkbench.tsx` | `NursingCarePlanPgIntegrationTest` | partial: goals, activities, frequency, responsible staff, review date; no vocabulary |
| M10-S02-ACTION | `CarePlanJdbc.publish` | `NursingCarePlanPgIntegrationTest` | partial |
| M10-S03-FIELDS | `NursingTaskJdbc` | `NursingTaskPgIntegrationTest` | partial: no M06 observation linkage |
| M10-S03-ACTION | `NursingTaskJdbc.perform/notDone/verify` | same | partial |
| M10-S04-FIELDS | `NursingHandoverJdbc` (SBAR) | `NursingHandoverPgIntegrationTest` | partial |
| M10-S04-ACTION | `NursingHandoverJdbc.submit/acknowledge` | same | partial |
| M10-S05-FIELDS | `CarePlanJdbc.get/review` | `NursingCarePlanPgIntegrationTest` | partial: no progress or unmet-goal analytics |
| M10-S05-ACTION | `CarePlanJdbc.review` | same | partial |
| M10-FLOW-W06 | M04 read context only | none | blocked: discharge linkage not built |
| M10-UX01 | `registers/mega600/M10.json` | `tests/test_mega600_registers.py` | blocked: scope review not done |
| M10-UX02 | `contracts/openapi/medicuria-m10-nursing-v1.json` | `tests/test_m10_nursing_contract.py` | partial: contract and parity; no reviewed field dictionary or permission matrix |
| M10-UX03 | - | - | blocked: no screenshot run |
| M10-UX04 | - | - | blocked: no responsive run |
| M10-UX05 | - | static checks only | blocked: no axe or assistive-technology check |
| M10-UX06 | EN/FR dictionaries in `NursingWorkbench.tsx` | `tests/m10_nursing_web.test.mjs` (key parity) | partial: no long-label or accent test |
| M10-UX07 | all services | replay, stale, denied and race tests | partial: no timeout or offline path |
| M10-UX08 | RLS, scope from bearer | IDOR, forged-header, cross-tenant tests | partial: no redacted-telemetry or export test |
| M10-UX09 | - | - | blocked: no qualified clinical-safety review |
| M10-UX10 | - | - | blocked: no real-API, performance or downtime run |

## (b) Commands and results
Environment: Windows, JDK 25.0.5, PostgreSQL 18.6 in Docker, restricted NOBYPASSRLS non-owner login role, FORCE RLS, migrations V001-V084 plus all R overlays, own database.
- `mvn -B -ntp test -Dtest='Nursing*'` (services/clinical-core): 24 run, 0 failures, 0 skipped (Foundation 4, CarePlan 6, Task 6, Handover 5, Http 3).
- `python -m pytest tests/test_m10_nursing_contract.py tests/test_pg_skip_inventory.py tests/test_mega600_registers.py`: all pass.
- `node --test tests/m10_nursing_web.test.mjs`: 5/5. `tsc` on workbench, policy and route: clean.
- `python tools/audit_postgres_migrations.py`: passed.
- Full clinical-core local run (earlier head): 182 of 186 pass; the 4 failures are local role-password and INHERIT differences, not M10.
- CI on the exact head: see the PR conversation (lane `m10-nursing-gated-ci.yml`).
- Acceptance tools: results are given in the hand-off message and PR comment.

## (c) PR and SHA
PR #333; head SHA as reported in the hand-off message.

## (d) Dependencies
M04 read contract (`placementOf`, `bedsOfWard`, needs `bed:read`); M24 shift-authority feed (production fetcher not shipped); M37 consumption of `nursing_task.escalation_required` (mapping not built); M30 terminology (references only); P03/OIDC production wiring of the handler (integration lead). `patient_safety_state` is NOT a dependency.

## (e) Blocked vs unblocked workflows
Unblocked in code (dark): care plan draft, publish, revise, review, close; task create, assign, perform, not-done, verify, cancel, escalate; SBAR handover submit, acknowledge, reject, withdraw; governed policy propose, review, retire.
Blocked: persona and privilege mapping, discharge linkage, M06 observation linkage, wound, falls and pressure-injury instruments, DOC-M10-01..07 printables, consent and retention rules.

## (f) SAFE TO ENABLE IN SYNTHETIC-DATA TESTING ONLY
Only on a disposable environment with synthetic data, never with real patients:
- Set `MEDICURIA_M10_ENABLED=true` and `MEDICURIA_M10_AUTHORIZATION_REF=<synthetic test reference>` on the clinical cell and the web BFF, plus `MEDICURIA_CLINICAL_API_ORIGIN` for the BFF.
- Flows: policy proposal and activation by two different synthetic users; care plan lifecycle (publish by someone other than the author); task lifecycle with a stub `ShiftAuthority`; handover with acknowledgement; escalation sweep through the outbox; audit-chain verification with `nursing_audit_chain_first_break`.
- Needs synthetic capabilities `nursing_plan:*`, `nursing_task:*`, `nursing_handover:*`, `nursing_policy:*`, `bed:read`, and a test-only shift feed.

## DISABLED / NOT ENABLEABLE under Issue #71
- Any real or production use: refused until independent Issue #71 sign-off and a real authorization reference.
- Production shift linkage: no M24 fetcher is shipped (the default port refuses everything).
- Production handler wiring: OIDC/DB wiring belongs to the integration lead.
- Clinical content: no task categories, windows, escalation delays, verification marks, reason sets, vocabularies or instruments are supplied (missing configuration).
- M37 notification delivery, printables DOC-M10-01..07 and consent gating: not built.

## (g) Reviewer checklist
1. Confirm states and who may act; no author publishes or approves their own plan or revision (relaxing it is a reviewer governance decision).
2. Map capabilities to real roles; the bearer actor id must equal the M24 feed `actor_id`.
3. Confirm the empty-policy refusal, DB maker-checker and append-only ledgers.
4. Decide on sealing of SBAR and care plan free text (stored in clear under FORCE RLS).
5. Decide consent and retention rules.
6. Confirm the outbox event contract with M37 and an authorized scheduler for the escalation sweep.
7. Confirm audit-chain custody and anchoring; M04/M05 should adopt an equivalent chain.
8. Run the browser, accessibility, responsive and operations checks listed as blocked above.

## Published roster connection, 29 November 2026

The production clinical process now reads M24's reviewed roster over HTTPS when a nursing task or handover requires a shift. It looks up the employee by the M24 staff record's P03 user reference at the clinical server time. The authenticated clinical context selects the facility. The clinical process configuration pins its hospital cell and its distinct tenant. A current shift can narrow an already-authorized operation.

The integration lead supplies these inputs to clinical-core in the site's deployment configuration.

| Setting | Site input |
| --- | --- |
| `MEDICURIA_M10_ROSTER_ORIGIN` | HTTPS origin of the approved M24 service, trusted by the clinical runtime's TLS trust store |
| `MEDICURIA_M10_ROSTER_ISSUER` | Exact HTTPS issuer accepted by that M24 service |
| `MEDICURIA_M10_ROSTER_AUDIENCE` | M24's resource audience |
| `MEDICURIA_M10_ROSTER_SERVICE_ACTOR_ID` | Opaque UUID of the site's dedicated M10 roster reader |
| `MEDICURIA_M10_ROSTER_TOKEN_DIR` | Absolute path to a private, read-only mount. The approved credential provider atomically rotates one `<facility UUID>.jwt` file per served facility. |

The operator's credential provider supplies a short-lived M24 JWT containing only the `m24:shift_authority_read` permission and the matching service subject, hospital cell, facility and audience. M24 enforces its normal signature, issuer, expiry and permission checks. M10 reads the file on every lookup. Removing the mount entry stops the next lookup. The current M24 resource server validates signed JWTs locally, so the operator must bound their lifetime and withdraw the mounted credential promptly when access is revoked. Immediate issuer-side revocation of an already issued JWT needs site verification. Keep tokens outside Git, browser storage, diagnostic output and chart values. Confidential staff remain subject to the existing M24 visibility policy. Facilities must validate their employee-to-P03 mappings and confirm whether this restricted feed covers their expected roster.

Missing credentials, stale snapshots, concurrent covering shifts, failed TLS, provider errors and invalid responses deny the command. The test lane packages the existing HR service, seeds synthetic roster state in PostgreSQL 18.6, runs M24 under its restricted role and submits a handover through the M10 HTTP handler. Both services use their own scoped database roles. The clinical user's session/privileges and the HR issuer in this lane are controlled fixtures. Site token rotation, real-issuer/browser verification, governed personnel mappings and independent Issue #71 approval remain deployment dependencies.
