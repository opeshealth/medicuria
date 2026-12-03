# M03 triage, emergency intake and queues: Issue #338 gap-and-evidence (2026-11-08)

Worker 3 (original Claude), branch `w3/m03-issue338`, started from origin/main `976325009555ca6c219f61a9bc0a1b5d76a06b80`. Engineering evidence only. No clinical, security, privacy or operational acceptance is claimed, and nothing here says the module is ready for production or for patients. The independent reviewer section (g) lists what remains to be checked by someone else.

PR and head SHA: recorded in the PR body (https://github.com/Opesware-Technologies/medicuria/pull/347, code source SHA 7d572f6cb903a732a6525fe624d8e7a10f7ee3a4; later commits on the branch change only CI list files and this document; the final head and its CI are in the PR body). CI on that exact head is read and reported in the PR, not here.

## (a) Requirement to source to test to status

Specification: `registers/acceptance/specifications/M03.json` (24 ids). Status vocabulary: verified = implemented and exercised by a real test in the stated environment; partial = some of the requirement is implemented and tested, the rest is listed; blocked = needs an input or system that is outside this module; unverified = no evidence run yet.

Denominator: 24 specification ids. verified 0, partial 18, blocked 3, unverified 3, total 24. No id is marked verified because every one of them also asks for something that this engineering pass cannot supply (browser-run connected screens, clinical review, role provisioning, or the M04 link). Individual engineering facts are shown as verified in the second table.

| Spec id | Source | Test | Status | What remains |
|---|---|---|---|---|
| M03-SPEC-LIFECYCLE | `triage/TriageCase.java`, `Triage*Service.java`, `TriageAcuityPolicy*.java` | `TriageSyntheticFlowPgIntegrationTest`, `TriagePgIntegrationTest` (PG18.6) | partial | priority rules are governed configuration; their clinical approval is external |
| M03-UX-PERSONAS | capability strings in `TriageAuthenticatedCommandGateway.capability` | synthetic flow wrong-role cases | blocked | hospital role provisioning to personas is not in this repository |
| M03-UX-WORKFLOW | intake, commands, annotations, handover | synthetic flow end to end | partial | M04 emergency encounter link; browser run |
| M03-S01-FIELDS | `TriageQueueWorkspace.tsx`, `TriageQueueAnnotationHttpHandler` | synthetic flow, `m03_connected_screens_web.test.mjs`, `test_m03_queue_annotations_contract.py` | partial | patient identifiers are UUIDs only (names need an M01 read); browser run |
| M03-S01-ACTION | Start assessment: `ASSESSMENT_BEGIN` from the row when the stage is CALLED | synthetic flow (command), web test (BFF) | partial | browser run |
| M03-S02-FIELDS | `EmergencyIntakeWorkbench.tsx`, `EmergencyIntakeService` | `EmergencyIntake*PgIntegrationTest`, `m03_emergency_intake_web.test.mjs` | partial | presenting concern and immediate disposition are not stored (no approved vocabulary, and disposition needs M04) |
| M03-S02-ACTION | disabled button with visible reason | web test | blocked | M04 encounter command service |
| M03-S03-FIELDS | `TriageCommandPanel.tsx` (symptoms, observations with units, assessment time) | synthetic flow, web test | partial | red flags and approved score inputs: no structured list or approved score is installed, none is invented; free text only |
| M03-S03-ACTION | Submit triage assessment: `ASSESSMENT_ATTEST` (triage:sign) | synthetic flow | partial | browser run |
| M03-S04-FIELDS | `TriageReassessmentReview.tsx` (previous, read) plus `TriageCommandPanel` (reason, findings, new priority from the active policy) | synthetic flow, web test | partial | changed observations are free text; structured re-measurement uses S03 |
| M03-S04-ACTION | Record reassessment: documented then completed | synthetic flow | partial | browser run |
| M03-S05-FIELDS | `TriageCommandPanel` (receiving clinician, destination, note) plus existing pending-handover queue | synthetic flow, web test | partial | readiness is not a stored field; destination is free text |
| M03-S05-ACTION | Assign and request handover | synthetic flow | partial | browser run |
| M03-FLOW-W01 | provisional identity, assess, priority, handover | synthetic flow | partial | M01-S01/S03 and M04 steps belong to other modules |
| M03-UX01 | canonical screen ids and names asserted | web test | partial | |
| M03-UX02 | OpenAPI parity, closed schemas | python contract tests | partial | reviewed field dictionary and clinical validations absent |
| M03-UX03 | none run for the new panels | none | unverified | screenshots at registered sizes |
| M03-UX04 | none run | none | unverified | 320 px reflow and zoom |
| M03-UX05 | labels, live regions in source | tsc, web test markers | unverified | axe and keyboard run for the new panels (S02 had one in the WCAG audit PR) |
| M03-UX06 | EN/FR copy in the panel and queue | web test markers | partial | long-label and number/date tests |
| M03-UX07 | stale revision 412, conflict 409, replay, refusals | synthetic flow, web test | partial | offline and timeout paths |
| M03-UX08 | cross-facility, forged scope, wrong role, merged patient gate | synthetic flow, `TriageArrivalGatePgIntegrationTest` | partial | proxy expiry and export control belong to the platform |
| M03-UX09 | none | none | blocked | qualified clinical review |
| M03-UX10 | real HTTP to PG18.6, no mocks in the flow | synthetic flow | partial | performance under representative data; outage and recovery drills |

### Engineering facts added or re-verified by this PR (feeds the 30-checkpoint register; the register is stricter, see below)

| Item | Source | Test | Status |
|---|---|---|---|
| Wait duration and recorded priority with governed EN/FR label, additive beside the pinned eight views | `TriageQueueAnnotationHttpHandler`, `TriageReadService.annotations`, `TriageAuthenticatedReadGateway.annotate`, `medicuria-m03-queue-annotations-v1.yaml` | synthetic flow, contract test | verified (engineering) |
| Overdue reassessment over HTTP (`/overdue-reassessments`) | same | synthetic flow after the 3 s interval elapses | verified (engineering) |
| Fail-closed arrival gate: merged, foreign-scope and unknown patients refused with one non-leaking error, merge target never exposed | `TriagePatientGate`, `TriageCommandCoordinator` (two-argument constructor), `PatientExistenceAccess` | `TriageArrivalGatePgIntegrationTest` | verified (engineering) |
| Command, annotation and active-label BFFs with strict allowlists | `apps/web/lib/triage-connected.mjs` and three route files | `m03_connected_screens_web.test.mjs` (7 tests) | verified (static, fail-closed) |
| Connected S01 columns and Start assessment, S03/S04/S05 command panels | `TriageCommandPanel.tsx`, `TriageQueueWorkspace.tsx`, `[screenId]/page.tsx` | tsc, web test | partial (no browser run) |
| Synthetic end-to-end triage flow on the restricted role | `TriageSyntheticFlowPgIntegrationTest` | itself | verified (engineering) |

Arrival-gate note: the arrival gate is mandatory. `TriageCommandCoordinator` has a single public constructor that requires a `PatientGate` (null is refused), so production cannot omit it by accident; `TriageCoordinatorGateMandatoryTest` fails if a constructor without a gate or an `ALLOW_ALL` gate ever appears in the main tree. Tests that do not exercise the gate use `TestPatientGates.ALLOW_ALL`, which lives only in the test trees. Production wiring (integration lead) is `new TriageCommandCoordinator(port, new TriagePatientGate(caller -> PatientExistenceAccess.forCaller(scopedConnections, caller)))`. Emergency intake needs no gate because it creates the patient itself. This PR uses `PatientExistence.check`, already on main, so there is no dependency on PR #342.

## (b) Test commands and real results

Environment: Windows 10, JDK 25.0.5+8, Maven 3.9.16, Docker container `m26-pg` (PostgreSQL 18.6, Debian), database `w3_triage` created for this work, schema from `services/clinical-core/db/migration/V0*.sql` then `db/runtime-authority/R0*.sql` exactly as `.github/workflows/m03-triage-pg18.yml` does, runtime role `medicuria_clinical_runtime` (LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS, not an owner), admin role only for fixtures and counting. Env: `MEDICURIA_CC_PG_TEST=1`, `MEDICURIA_CC_TEST_JDBC_URL`, `MEDICURIA_CC_TEST_DB_USER`, `MEDICURIA_CC_TEST_DB_PASSWORD`, `MEDICURIA_CC_TEST_ADMIN_*`.

| Command (working directory) | Result |
|---|---|
| `mvn -B -ntp -o test -Dtest=TriagePgIntegrationTest,TriageAcuityPolicyPgIntegrationTest,EmergencyIntakePgIntegrationTest,EmergencyIntakeHttpPgIntegrationTest,TriageSyntheticFlowPgIntegrationTest,TriageArrivalGatePgIntegrationTest` (`services/clinical-core`) | 23 run, 0 failed, 0 skipped (7 + 1 + 3 + 3 + 8 + 1) |
| `mvn -B -ntp -o test -Dtest='org.medicuria.triage.*Test,org.medicuria.registration.*Test'` (same env) | 65 run, 0 failed, 3 skipped (the skips are `PatientLookupIndexPgIntegrationTest`, an M01 class that needs another role) |
| `python -m unittest tests.test_m03_queue_annotations_contract tests.test_m03_acuity_policy_contract tests.test_m03_emergency_intake_contract` | 17 run, OK |
| `node --test tests/m03_connected_screens_web.test.mjs tests/m03_emergency_intake_web.test.mjs` | 13 pass, 0 fail |
| `node --test tests/real_clinical_screen_runtime.test.mjs` | 14 pass, 0 fail |
| `tsc -p` on `TriageCommandPanel.tsx`, `TriageQueueWorkspace.tsx` and the three new routes (scratch install) | no errors |
| `python tools/verify_module_acceptance.py`, `tools/refresh_acceptance_status.py --check`, `tools/check_acceptance_pr_updates.py origin/main` | see the PR body for the final run |

Pre-existing failures, not caused by this PR: `tests/canonical_261_route_registry.test.mjs` has 3 failing tests on unmodified origin/main (checked with the working tree stashed). The Next build lane and the Chromium smoke lane were not run locally.

What the synthetic flow asserts: runtime role is non-superuser, non-BYPASSRLS, owns nothing, and `FORCE ROW LEVEL SECURITY` is on for the case table; no scope means zero rows; emergency intake 201 then replay; refusal of priority before any policy exists with nothing written; refusal of a label outside the policy; wrong role cannot set priority; idempotent replay; annotations show label EN/FR and a due time; after the interval elapses the case appears in `/overdue-reassessments`; a completed reassessment clears it; the pinned worklist members are unchanged; requester cannot accept their own handover, the receiver can; finalize and close; events equal revisions, outbox rows present; other-facility actor (patient granted) gets 404 on commands and nothing on annotations; no `triage:read` gets 404; forged `X-Tenant-Id`, `X-Facility-Id`, `X-Patient-Id`, `X-Actor-Id`, `X-Capabilities`, `X-Clinical-Evidence`, `Origin`, `Cookie` all 400; forged body members, empty, duplicate or malformed case lists 422; six concurrent commands at one revision admit exactly one.

### 30-checkpoint register re-audit

`registers/mega600/M03.json`: 11 of 30 verified (9 new, 2 reused), 15 partial, 2 blocked, 1 gap_confirmed, 1 unverified; 30/30 not claimed. Rule applied: a verified checkpoint needs an existing evidence path and a test that is named in a workflow or pg_required list and passed on the PR head; process records, documentation maps, negative properties without a test, and anything the checkpoint text asks for beyond what the test exercises are partial. Downgraded from the first draft (21 verified): M03-01 record SHA, M03-02 inspect source, M03-03 map scope, M03-05 state transitions (expiry, cancellation, correction not exercised), M03-08 additive migrations (no test), M03-09 idempotency (inbox not exercised), M03-11 registration (M01 evidence), M03-15 reassessment and escalation (escalation only in the javac lane), M03-22 cross-facility lookup (no lookup test), M03-23 cursor reads (not cursor based).

## (c) PR and source SHA

See the PR body. Shared-file leases (minimal hunks): `apps/web/app/workforce/clinical/[screenId]/page.tsx` (one import, three adjacent lines for M03-S03/S04/S05), `.github/workflows/m03-triage-pg18.yml` (this module's own workflow), `tools/pg_required/m03-triage.txt`. No migration, no proxy slot, no `clinical-cell.mjs` edit.

## (d) Dependencies

| Dependency | State |
|---|---|
| M01 `PatientExistence` (main) | used through the new public seam `PatientExistenceAccess`; PR #342 adds `requireActive`, not required |
| Governed acuity policy content | external, entered through the existing maker-checker API; none is shipped |
| Production OIDC, DB wiring, KMS custody of the triage handlers | integration lead (P03); handlers accept injected admission and evidence sources |
| M04 emergency encounter command service | not integrated; blocks "Open emergency encounter" and disposition |
| Signed-in trusted clinical cell for the BFFs | `MEDICURIA_TRUSTED_CELL_ORIGIN` etc.; until set every BFF answers 503 `cell_not_integrated` |

## (e) Blocked and unblocked workflows

Unblocked (engineering, synthetic data): emergency intake, queue, call, assessment, attestation, governed priority, annotations, overdue reassessment, reassessment, assignment and handover, close, arrival existence gate.
Blocked: emergency encounter and disposition (M04), production identity wiring, clinically approved priority rules, structured red flags and approved scores, any printable.

## (f) SAFE TO ENABLE IN SYNTHETIC-DATA TESTING ONLY

Everything below is for a disposable test cell with synthetic patients only. Nothing makes a clinical decision, and no label, interval or score ships with the product.

| Flow | Exact configuration needed |
|---|---|
| Emergency intake (S02) | clinical-core handlers mounted with a verified bearer source; session capabilities `patient:register`, `patient:identity-review`, `triage:emergency-intake`, `triage:intake`; BFF env `MEDICURIA_TRUSTED_CELL_ORIGIN` (https, non-local), `MEDICURIA_WEB_PUBLIC_ORIGIN`, `MEDICURIA_STAFF_COOKIE_KEY` |
| Queue, call, assess, attest (S01/S03) | capabilities `triage:read`, `triage:queue`, `triage:assess`, `triage:sign` |
| Priority entry (S03) and reassessment revision (S04) | an ACTIVE acuity policy must exist. Supply it as SYNTHETIC TEST CONFIGURATION through the governance API (`POST /api/v1/triage/acuity-policy`, activated by a different person; capabilities `triage:policy_propose`, `triage:policy_review`), with obviously fake labels such as the test's `SYN-A` and `SYN-B`. Without it every priority command is refused (422) and the screen says so. Never put a clinical scale in a shipped seed, default or migration; the contract test fails if one appears |
| Queue priority and wait columns, overdue list | `triage:read`; with no policy the labels, due time and overdue are null/false. Overdue needs a per-label `reassessAfterSeconds` in the synthetic policy |
| Reassessment (S04) | `triage:prioritize` |
| Assign and request handover (S05) | `triage:handover`; the receiving clinician needs `triage:receive` and is the assignee |
| Arrival existence gate | production wiring must use the two-argument coordinator constructor shown above |

DISABLED / NOT ENABLEABLE:

| Flow | Reason |
|---|---|
| Open emergency encounter, immediate disposition | missing wiring: M04 command service not integrated |
| Real staff sign-in for any M03 route | missing production wiring: OIDC/DB wiring is the integration lead's |
| Any real priority label or reassessment interval | missing configuration and clinical approval; a hospital governance process must supply them |
| Red flag and score inputs | missing external input: no approved structured list or score exists in the repository |
| Triage printouts | not catalogued, nothing built |
| Issue #71 does not apply to M03 (M07-M13 only) | stated for completeness |

## (g) What the independent reviewer must verify

1. The arrival gate: that production wiring actually uses the gated coordinator, and that the error shape for merged, foreign and unknown patients is identical on the wire.
2. That no label, interval, score or threshold is shipped anywhere, including the web strings and tests (the tests use only `SYN-A` and `SYN-B`).
3. That the additive annotation route cannot be used to enumerate cases (explicit case ids, maximum 50, scope from the bearer, absent when not visible).
4. A browser run of S01, S03, S04 and S05 against a signed-in cell at 320 px, tablet and desktop, EN and FR, with keyboard and a screen reader. None was done.
5. That the BFF capability map matches the Java `capability()` map (a web test compares them, a reviewer should still read both).
6. Clinical review of the workflow wording by a qualified triage clinician.
7. Re-run the commands in (b) on the exact PR head and compare counts.
