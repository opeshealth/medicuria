# M02 appointments and resource scheduling - Issue #338 gap and evidence (2026-11-08)

Engineering evidence for synthetic-data testing only. Nothing here is clinical, security, legal or operational acceptance, and no requirement status in `registers/acceptance/modules/M02.json` moves (`verified` there needs an independent reviewer and an HTTPS artifact, which do not exist yet; all 42 entries stay `unverified`). Worker 2, branch `w2-m02-issue338`, started from main `976325009555ca6c219f61a9bc0a1b5d76a06b80` (`97632500`, confirmed as origin/main at start). The PR head SHA is recorded in the PR body (a file cannot contain its own commit).

## 0. What was found first (recovery, nothing rebuilt)
`services/scheduling-core` is the single M02 implementation: V001-V008, `SchedulingStore`/`SchedulingApi`/`SchedulingPorts`/`SchedulingOutboxDispatcher`, 7 test classes (38 tests, all passing on this main before any change), OpenAPI `medicuria-m02-scheduling-v1.yaml`, workbench `apps/web/components/scheduling/SchedulingWorkbench.tsx` on the canonical routes `/workforce/clinical/M02-S01..S05`, BFF `/api/scheduling/proxy`, workflows `m02-scheduling-pg18/-web`, `m02-quarantine-fence`. History from #233/#262/#303 is already merged: V005-V008, the roster read model, the outbox dispatcher, waitlist priority/expiry, slot block, appointment history, signed-JWT controller tests, and the fence on the duplicate clinical-core V012-V014 slice. No open PR touches scheduling-core.

The clinical-core duplicate slice (V012-V014, `org.medicuria.scheduling`, 81 classes) is **not deleted, not touched**. The decision record `M02_CLINICAL_CORE_QUARANTINE_DECISION_2026-11-08.md` keeps it fenced (`tests/test_clinical_core_scheduling_quarantine_fence.py`, still passing) and says retirement needs the owner's consent plus proof that no deployed database holds rows; no retirement authorisation exists in this PR or in #338, so the retirement steps are not taken.

## 1. Genuine gaps closed in this PR (additive)
| Gap | Evidence it was a gap | Change |
|---|---|---|
| M12 imaging cannot link an appointment (`scheduling_unavailable`): no single-appointment read and no imaging resource kind (M12 contract doc on #337) | no `GET /appointments/{id}`; `resource_type` check allowed only CLINIC/ROOM/PROVIDER/EQUIPMENT | `GET /api/v1/scheduling/appointments/{id}` (read-only, no row lock, `m02:read`, `patientRef` only with `m02:read_patient`, unknown and foreign ids both 404, route constrained to UUID so `/appointments/page` is not shadowed); resource kind `IMAGING` (V009, widens a closed set, no modality vocabulary); contract operation `getAppointment`; parity test id added; not exposed to browsers (server to server) |
| UX workflow: "cancellation and no-show retain reasons" (nothing stored a reason) | `Version` request had only `expectedVersion`; audit rows carry action only | V010 `appointment_closure_reasons` (append-only trigger, FORCE RLS, runtime role SELECT/INSERT only), optional coded `reasonCode` on cancel and no-show (refused for other actions), `closureReasonCode` in the single read, workbench field EN/FR. Optional because no reason code list exists in the specification; making it mandatory needs a governance decision |
| No end-to-end regression of the scheduler journey | existing tests call the store directly except 4 HTTP tests | `SchedulingBookingFlowRegressionIntegrationTest` (2 tests, section 4) |

Considered and **not** done: capacity / approved overbooking policy and the reminder channel (M37). The specification names "capacity, approved overbooking policy" (M02-S05) but defines no policy; today one slot holds at most one active appointment (DB unique index) and co-booking of up to four resources is atomic, with no overbooking path - fail closed. Reminders stay the fail-closed `ReminderChannel` port (503 `reminder_channel_unavailable`). Override stays 503 `override_governance_unavailable`; proxy booking 503 `proxy_consent_unavailable`. No printable P02 was built (template text is "pending-full-review" in the catalog; preparation instructions are clinical content that needs approval).

## 2. Requirement to source to test table (25 extracted specification ids)
Legend: V = behaviour verified by automated engineering tests at API/DB level; P = partial; B = blocked by an external gate; N = not run. All still `unverified` in the acceptance register. "UI guard" = static assertions in `tests/m02_scheduling*_web.test.mjs`, not a browser run.

Test abbreviations: PG = `SchedulingPgIntegrationTest`, CON = `SchedulingConcurrencyIsolationIntegrationTest`, LNK = `SchedulingLinksAvailabilityIntegrationTest`, JWT = `SchedulingJwtHttpIntegrationTest`, EXT = `SchedulingProductionExtensionsIntegrationTest`, WL = `SchedulingWaitlistExpiryBlockIntegrationTest`, FLOW = `SchedulingBookingFlowRegressionIntegrationTest` (all in `services/scheduling-core/src/test/java/org/medicuria/scheduling/`).

| Spec id | Source | Tests | Status |
|---|---|---|---|
| M02-SPEC-LIFECYCLE | `SchedulingStore.appointmentAction/reschedule`, V001-V003 transition guard, slot exclusion + one-active-appointment index | PG, CON (12-way race, illegal transitions, terminal finality), FLOW | V |
| M02-UX-PERSONAS | closed `m02:*` permission set in `SchedulingApplication`; persona to grant mapping is IAM/P03 | JWT (each action needs its own permission) | P (Scheduler / department coordinator roles are not mapped to grants here) |
| M02-UX-WORKFLOW | availability, book, confirm, arrive, fulfil, cancel, no-show, V010 reasons | FLOW (journey), LNK, CON | P (conflict answers 409; alternatives come from re-reading availability, not embedded in the 409 body; reason is optional) |
| M02-S01-FIELDS | `list/page`, availability, `slots` columns | LNK, CON (paging) | P (no service entity, occupancy is derived from slot/appointment state only) |
| M02-S01-ACTION select available slot | `GET /resources/{id}/availability`, workbench link to S02 | LNK, FLOW; UI guard | V (API) |
| M02-S02-FIELDS | `Booking` (patient, slot/resource, additional slots, proxyRef), facility time zone (V005), slot window = duration, links (referral) | EXT, LNK, FLOW | P (contact preference is not modelled: needs M37/M18; referral id is opaque, not checked against M16) |
| M02-S02-ACTION book | `SchedulingStore.book` | PG, CON, JWT, FLOW (booking + conflict 409 + nothing created) | V |
| M02-S03-FIELDS | appointment read, history (V008), reschedule, links | WL (history), FLOW (single read, history) | P (reminders are a fail-closed port) |
| M02-S03-ACTION confirm arrival | `appointmentAction("arrive")` | PG, CON, FLOW (cannot arrive before confirm) | V |
| M02-S04-FIELDS | V008 priority, preferred window, offer expiry, accepted offer | WL (5 tests), FLOW | V |
| M02-S04-ACTION offer replacement slot | `offer/expireOffer/accept` | WL, PG, FLOW | V |
| M02-S05-FIELDS | recurrence rules + facility zone (V005), roster read model (V006), slot block exceptions (V008) | EXT, WL, FLOW | P (capacity is single occupancy plus atomic co-booking; the approved overbooking policy is undefined, so none exists) |
| M02-S05-ACTION publish availability | `slot`, `recurrence`, block/unblock | PG, EXT, WL, FLOW | V |
| M02-FLOW-W02 | S01 to S02 to S03 verified; M04-S02 hand-off = set-once `appointment_links` (V004, encounter only after ARRIVED/FULFILLED) | LNK, FLOW (link then fulfil) | P (M04 does not read the link; encounter id is not verified against M04) |
| M02-PRINT-P02 | catalog entry only (`registers/hospital-document-template-catalog-v1.json`); no renderer | none | B (template text is pending review; preparation instructions are clinical content needing approval) |
| M02-UX01 scope | five canonical screens on the existing routes | `tests/m02_scheduling_web.test.mjs` | P |
| M02-UX02 contracts | OpenAPI parity (`tests/m02_scheduling_openapi.test.mjs`, 26 operation ids incl. `getAppointment`) | openapi test | P (no reviewed field dictionary/permission matrix/code systems) |
| M02-UX03 visual | none | none | N (no screenshots run) |
| M02-UX04 responsive | none | none | N (no browser run) |
| M02-UX05 accessibility | `docs/certification/WCAG_AUDIT_2026-11-08.md` (axe automated + keyboard probes on main) | not re-run here | P (no assistive-technology testing; the new field is a labelled input) |
| M02-UX06 localization | EN/FR dictionaries in the workbench | `tests/m02_scheduling_extensions_web.test.mjs` (incl. new reason label) | P (no long-label / number / date rendering tests) |
| M02-UX07 workflow | normal, cancel, denied, stale, retry (idempotent replay), concurrency | FLOW, CON, WL | P (timeout and offline paths untested; no lost-draft test) |
| M02-UX08 security | cross-cell/facility IDOR, forged claims, wrong role, replay | JWT, CON, FLOW (404 for foreign cell and facility, body identical to unknown id) | P (proxy expiry and export control not covered) |
| M02-UX09 clinical safety | none | none | B (needs qualified clinical review; none claimed) |
| M02-UX10 operations | real API + real PG | all PG classes | P (no representative-volume performance, downtime or recovery test) |

**Denominators (25 extracted specification ids): V 7, P 14, B 2, N 2, total 25.** Acceptance register: 42 ids tracked, 0 verified (unchanged, honestly). MEGA-600 checkpoints (`registers/mega600/M02.json`): counts unchanged (30), text updated for M02-08/14/17/28.

## 3. Dependencies
M01 patient proofs are issued out of band (the runtime role cannot insert `patient_proofs`; no endpoint issues them), M04 consumption of the encounter link, M16 referral verification, M24 roster feed producer into `POST /roster/shifts`, M37 reminder channel, M18 proxy consent, clinical-governance override policy, P03/OIDC wiring in a real environment, M12 adapter (gated, Issue #71) calling the new read.

## 4. Tests: commands and real results
Environment: Windows 10, JDK `25.0.5+8`, Maven `3.9.16`, Spring Boot 4.1.2, PostgreSQL `18.6` (Docker `postgres:18.6`, own database `w2_m02_i338`, restricted `medicuria_schedule_runtime` LOGIN NOSUPERUSER NOBYPASSRLS non-owner, FORCE RLS on all 16 tables of the schema), synthetic ids only.

```
cd services/scheduling-core
MEDICURIA_M02_PG_TEST=1 MEDICURIA_M02_TEST_JDBC_URL=jdbc:postgresql://127.0.0.1:15432/w2_m02_i338 \
MEDICURIA_M02_TEST_ADMIN_USER=postgres MEDICURIA_M02_TEST_ADMIN_PASSWORD=<local> mvn -B -ntp -Dtest='Scheduling*Test' test
```
Result on the final tree: **40 tests, 0 failures, 0 errors, 0 skipped** (Admission 5, BookingFlowRegression 2, Concurrency 8, JwtHttp 4, LinksAvailability 3, Pg 5, ProductionExtensions 8, WaitlistExpiryBlock 5). Baseline on unmodified main: 38/38. `tools/assert_surefire_ran.py` (skip is failure): all 7 required classes executed. One existing assertion was updated deliberately: `SchedulingPgIntegrationTest` counts FORCE-RLS tables, 15 to 16 for V010.

`FLOW` covers: facility time zone; IMAGING and ROOM resources and rejection of an unknown kind; slot publication; availability; booking; double booking 409 with the alternative slots still offered and nothing created; single-appointment read (status, version, slot, window, resource, kind; `patientRef` hidden without `m02:read_patient`; read does not change audit or outbox counts); 404 for unknown id, other cell and other facility with identical bodies; 403 without `m02:read`; 401 without token; `/appointments/page` not shadowed; confirm, arrive (not before confirm), set-once encounter link, fulfil; malformed or misplaced reason refused; cancel with retained reason frees the slot; no-show with reason; cancel without reason; reason rows immutable (UPDATE/DELETE refused) and not writable by the runtime role; reschedule; history without staff ids; waitlist priority, offer with expiry, early expiry refused, offered slot cannot be blocked, accept creates the appointment; slot block refuses booking, unblock; an idempotent retry replays the stored response, the same key with a different body is a 409 collision, a stale version is refused. Not covered by FLOW: multi-resource co-booking, recurrence, roster coverage, real waitlist expiry timing (these are covered by the older classes).

Other: `node --test tests/m02_scheduling_extensions_web.test.mjs tests/m02_scheduling_openapi.test.mjs tests/m02_scheduling_web.test.mjs` 11 pass / 0 fail; `tsc` on `SchedulingWorkbench.tsx` clean; `python -m unittest tests.test_mega600_registers tests.test_clinical_core_scheduling_quarantine_fence tests.test_pg_skip_inventory` 11 OK; `tools/verify_module_acceptance.py` errors `[]`; `tools/refresh_acceptance_status.py --check` and `tools/verify_acceptance_crosswalk.py` pass. Exact-head CI is on the PR.

## 5. SAFE TO ENABLE IN SYNTHETIC-DATA TESTING ONLY
Configuration for scheduling-core: `MEDICURIA_SCHEDULING_JDBC_URL`, `MEDICURIA_SCHEDULING_DB_USERNAME=medicuria_schedule_runtime`, `MEDICURIA_SCHEDULING_DB_PASSWORD`, `MEDICURIA_SCHEDULING_DB_ROLE` (default restricted role; the service refuses any other), `MEDICURIA_SCHEDULING_OIDC_ISSUER` (https) and `MEDICURIA_SCHEDULING_OIDC_AUDIENCE`; apply V001-V010 as the schema owner, never as the runtime role. Web: `MEDICURIA_SCHEDULING_API_ORIGIN` for `/api/scheduling/proxy`. Tokens must carry `medicuria_cell`, `medicuria_facility`, `medicuria_permissions` (closed `m02:*` set) and a grant expiry of at most 15 minutes. Synthetic patients need a `patient_proofs` row seeded by the database owner (as the tests do): there is no issuing endpoint, by design.

Enableable now (synthetic data, behind the restricted role): resource and slot management including IMAGING kind; facility time zone and recurrence expansion; availability search; booking with conflict refusal; confirm/arrive/fulfil/cancel/no-show with optional coded reason; reschedule; waitlist with priority, preferred window, offer expiry and accept; slot block/unblock; appointment history; set-once encounter/referral link; cursor-paged lists; roster feed ingest for `roster_required` resources (feed supplied by the tester); the single-appointment read for service-to-service callers.

## 6. DISABLED / NOT ENABLEABLE
| Flow | Reason |
|---|---|
| Appointment override | clinical-governance policy missing: fails closed 503 `override_governance_unavailable` until an `OverrideGovernance` bean exists |
| Reminders (M37) | no channel connected: 503 `reminder_channel_unavailable`; contact preference not modelled |
| Proxy / on-behalf booking (`proxyRef`) | M18 consent service gated (Issue #71 family): 503 `proxy_consent_unavailable` |
| Overbooking / capacity above one per slot | policy undefined in the specification: no code path exists |
| Printable P02 and DOC-M02 templates | no renderer; template and preparation content pending review |
| M12 imaging bookings consuming the new read | the M12 adapter is part of #337, Issue #71 gated and dark; M02 side is ready, M12 must not be enabled without sign-off |
| Encounter creation after arrival | M04 side of the link missing; the link id is not verified against M04 |
| Referral intake | M16 verification of the referral id missing |
| Roster-enforced booking in a real environment | needs the workforce roster producer (M24) and P03 verified session |
| Retirement of the clinical-core V012-V014 slice | no authorisation in this PR or #338; fence test keeps it inert |
| Production use of any kind | no independent clinical, security or operational acceptance exists |

## 7. What the independent reviewer must verify
1. That the new read cannot leak across cell/facility (RLS, 404 equivalence) and that `m02:read_patient` is the only path to `patientRef`; that M12's service principal is granted exactly `m02:read` + `m02:read_patient` and nothing wider.
2. V009/V010 on a copy of a populated database (additive, no rewrite, runtime-role privileges), and the decision to keep the closure reason optional versus mandatory with an approved code list.
3. Whether single occupancy per slot is the intended capacity rule and whether an approved overbooking policy exists to be specified.
4. A browser, responsive, accessibility and EN/FR pass on S01-S05 (not run here), and the persona to grant mapping for Scheduler / department coordinator.
5. The retirement plan for the clinical-core duplicate slice (owner decision, row census of every environment).
6. Exact-head CI on the PR and a rerun of section 4 on an independent machine.

## Patient label and identity proof (2026-12-03)

M02-S02 now calls its patient field **Verified patient** (EN) and **Patient vérifié** (FR). The field is filled from an approved identity proof, so staff do not type an internal identifier. The proof field keeps its own label.

A clerk cannot obtain the separate proof identifier inside the product. `medicuria_schedule.patient_proofs` has no issuing endpoint and the runtime role cannot insert rows; only tests and synthetic runners add them, as the database administrator. Booking therefore stays closed until the hospital chooses and connects an identity-proof issuer. The approver of a proof must differ from the acting clerk.

Appointment history and linked-record lists now say when they could not be read, instead of showing an empty list. The scheduling label change was not run in a browser; `m02_scheduling_web` and `m02_scheduling_extensions_web` passed.
