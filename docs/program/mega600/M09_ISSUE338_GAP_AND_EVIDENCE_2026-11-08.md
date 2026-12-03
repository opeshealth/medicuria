# M09 Medication administration and dose records - Issue #338 gap and evidence

**[GATED BUILD - DO NOT ENABLE until Issue #71 sign-off.]** Engineering evidence only. Nothing here is clinical, security or operational acceptance, and no reviewer has signed anything.

Built dark on the owner instruction in `GATED_BUILD_BRIEF.md`. `AGENTS.md` and Issue #71 still require documented external authorization before any enablement; none exists for M09. The PR must not be enabled, and the coordinator decides whether it merges.

## (a) Requirement status

Status vocabulary: **built-tested** = code and a passing test on real PostgreSQL or node; **partial** = built but a named part is missing; **blocked** = needs an input listed in (d).
These are not `verified` in `registers/acceptance`: every status there stays `unverified`.

| # | Requirement | Source paths | Tests | Status |
|---|---|---|---|---|
| 1 | Lifecycle due -> checked -> administered | `DoseAdministrationJdbc.check/administer/administrationRecord` | T06 | built-tested |
| 2 | Omitted, refused, held are distinct and exclusive | `recordNotGiven`, V070 outcome checks | T06 | built-tested |
| 3 | One final effect per `(tenant_id, dose_id)` | V070 primary key | T01, T02 | built-tested |
| 4 | Correction is a separate linked record | `medication_dose_corrections`, append-only triggers, no UPDATE/DELETE grant | T07 | built-tested |
| 5 | Dose-time safety re-check under the shared lock | `PatientSafetyState.lockAndRead`, then order port, then dose rows | T04, T05, T12 | built-tested |
| 6 | `safety_revision` advances when the registry lists the M09 input | `advanceIfRegistered` | T02, T15 | built-tested |
| 7 | `POST /medication-administrations`, `medication:administer`, `MedicationAdministered` | `DoseAdministrationHttpHandler`, OpenAPI | HTTP, T17 | built-tested |
| 8 | Downtime and late entry provenance | `entry_mode`, `occurred_at` vs `recorded_at`, `downtime_ref` | T14 | partial: the downtime procedure itself is not supplied |
| 9 | H01 wrong patient, identity and wristband | order patient equality, `BedsideVerificationPort`, merged refusal | T09, T11 | partial: M36 adapter built 2026-12-03, refuses until configured |
| 10 | H03 duplicate dose | stable ids, replay, crash matrix | T01, T02, T03 | built-tested |
| 11 | H04 unit and dose | equality with the order, governed unit systems, `FormularyPort` | T11, T13 | partial: M30 adapter built 2026-12-03, refuses until configured |
| 12 | Witness differs from actor, enforced in the database | V070 CHECK, attestation trigger, R070 `witness_id = app.actor_id` | T08, T07 | built-tested; which doses need a witness is policy, not supplied |
| 13 | Screens M09-S01..S05, EN/FR | `DoseAdministrationWorkbench`, `dose-administration-i18n` | T16 node, tsc | partial: no real-browser run |
| 14 | Printables P07, DOC-M09-02..07 | none | none | blocked on printable sign-off |

**Denominators: built-tested 9 of 14, partial 4 of 14, blocked 1 of 14. Screens 5 of 5 built (not browser-tested). Printables 0 of 7. Plan T01-T17: 15 of 17 fully exercised, T11/T13 use test doubles, T16 has no browser run; none of that is clinical evidence.**

`dose_id` is never minted by M09: there is no code path that creates one, and `DoseAdministrationContractTest` checks this at source level.

## (b) Commands and results

Local, PostgreSQL 18.6 (`m26-pg`), own database `w_m09_admin` (dropped afterwards), JDK 25.0.5, all migrations then all overlays. The runtime connection was a throwaway `NOBYPASSRLS` login role that inherits `medicuria_clinical_runtime`, because the shared role's password is not available and must not be changed. CI uses the role itself.

See the PR body for exact counts and the head they ran on.

## (c) PR and source SHA

Recorded in the PR body and on the exact-head CI run.

## (d) Dependencies

| Dependency | State | Effect |
|---|---|---|
| **M08 orders and `dose_id` issuance** | **No M08 implementation PR exists. The only open M08 PR (#354, docs) covers the one-use release ticket and never mentions doses. The uncommitted M08 work in progress on 2026-11-09 has orders and release tables but no dose or schedule table and no `dose_id`.** There is no dose contract to read, and M08 must add dose issuance. | `DoseAdministrationPorts.DoseOrderPort` states what M09 needs. It is M09's request, not an agreed contract. The shipped port refuses with `dose_source_unavailable`, so **no dose can be recorded until M08 is integrated**. Adding a foreign key to the order table is part of that work. |
| Platform `patient_safety_state` (#340) | Merged | Consumed through `lockAndRead`, `lock`, `advance`, `readForDisplay` |
| M36 bedside device (#286 open) | Not integrated | `BedsideVerificationPort` answers UNKNOWN, which refuses |
| M30 formulary | Separate service, adapter `M30DoseContent` | `FormularyPort` answers UNAVAILABLE, which refuses |
| M05 privilege grants (V046) | Merged | Read at dose time; the codes are policy |
| M10 escalation consumer, M13 | Not integrated | Events are written to the outbox; no consumer yet |

## (e) Blocked and unblocked workflows

Nothing is usable end to end today: every dose flow needs M08. With a test double in place of M08, all flows in (a) run against real PostgreSQL.

## (f) SAFE TO ENABLE IN SYNTHETIC-DATA TESTING ONLY

None of the flows can run on a deployed system yet, because no production `DoseOrderPort` exists and `DoseAdministrationHttpHandler` is not mounted by a service entry point. Once M08 is integrated, a synthetic-data environment would need: `MEDICURIA_M09_ENABLED=true`, a non-empty `MEDICURIA_M09_AUTHORIZATION_REF`, an ACTIVE `medication_admin_policy`, an ACTIVE safety registry, privilege grants, and a trusted cell origin for the BFF.

### DISABLED / NOT ENABLEABLE

| Flow | Reason |
|---|---|
| All M09 routes and screens in any patient setting | Issue #71 |
| All dose flows on a deployed system | M08 missing, handler not wired |
| Device-based identity | M36 not integrated |
| Medication content check | M30 adapter built, no reviewed content or site configuration |
| Printables | Sign-off and data source missing |

## (g) What the independent reviewer must verify

1. Whether M08's real contract matches `DoseOrderPort`, including that the order lock is taken on the same transaction.
2. **Equality rule:** an actual dose differing from the order is refused. Whether partial doses or variances need a clinical pathway.
3. **Finality:** HELD, REFUSED and OMITTED end that `dose_id`; a later dose needs a new id from the order owner. Is that right for held doses?
4. **Downtime:** retrospective entries bypass the safety snapshot and the formulary check, and are stored as `NOT_EVALUATED`. Is that acceptable?
5. **Non-administration** does not require a complete safety snapshot, so a refusal can still be documented.
6. **Revision advance:** one registry input (`m09.dose_event`) applies to all dose events.
7. **Witness rule:** the check performer gives the dose and the witness attests under their own session. Whether a witness is also needed for omissions.
8. Reading the policy before the safety lock (it is governed configuration, not a patient input).
9. Lock budgets inherited from the platform (500 ms, two retries), still subject to benchmark.
10. The FHIR R4 mapping, including `statusReason` carrying a policy code as text.

## Clinical content that is configuration and NOT supplied

Identity methods; unit, route and site terminology systems; check validity and time windows; late-entry threshold; witness flags; correction witness rule; privilege codes; omission, refusal, hold, correction and late reason sets; escalation rules; downtime procedure; safety input registry and freshness rules. Policy ships empty and refuses.

## 2026-12-03: M30 content and M36 bedside binding (dark, no clinical content)
M09 checks open only when the M30 connection (see the M08 document) and every `MEDICURIA_M09_DEVICES_` setting are present: `ORIGIN`, `ISSUER`, `AUDIENCE`, `SERVICE_ACTOR_ID`, `TOKEN_DIR`, `PRODUCT_OBSERVATION_CODE` and `MAX_SCAN_AGE_SECONDS` (900 at most). The M36 token carries `m36:read` only. Otherwise the module refuses exactly as before.

* A check names a scan as `m36:<device>:<reading>`. The reading must be ACCEPTED, recent, carry the configured product observation code, and come from an active device with an active patient association verified by a second person.
* The scanned value is compared as a check-digit-valid 14-digit GTIN with the product code of the ordered M30 formulary version. One scan can verify one dose only.
* The order's formulary version must still be approved and active at the check and at the record. A withdrawn, superseded or rolled-back version refuses as `medication_withdrawn`. A dose that is not given can still be documented.
* `medication_content_pins` records the content used for each check and each record.
* M30 and M36 are read just before the patient lock, as in M08, and again for each retry. Under the lock the order is read again. The early answers are used only if the dose, patient, order version, medicine and formulary version are the same; otherwise `stale_version`. A withdrawal in M30 that lands during the wait for the lock (500 ms budget per attempt) is seen by the next read, not by this one. Holding the lock did not prevent that either, because M30 does not take it.

Limits: M36 supplies a verified patient-device association and numeric readings. It has no wristband text, lot or expiry. The journeys use in-memory peers with the published JSON shapes; no live M36 scanner or service run exists. The production chart mounts these settings and tokens when `bedsideDevices` is enabled, off by default (`deploy/production/CLINICAL_OPTIONAL_CONNECTIONS.md`). Rendering is tested; no cluster has run it.

## 2026-12-03: commands stay inside the session's patients
Check, witness, administer, not-given and correct now apply the patient scope of the reads, on the server and before any lock. A nurse needs the patient in the care list, or `medication:facility` (the capability M08 uses). An empty list is no patient. Outside the scope the answer is `not_found`, nothing is written and the refusal is audited. Naming an own patient with a dose or check of a patient outside the scope also answers `not_found`; for a patient inside the scope `wrong_patient` is kept as the bedside safety message.

The scope is decided before M30 or M36 is asked, so an outage or a withdrawn medicine never answers for a patient outside it.

An actor can replay its own committed command after the patient left its list. Policy commands name no patient and are unchanged. The synthetic nurse and witness already hold a care list, so no persona changes.

**Before enabling M09:** make sure the care list of ward staff covers the patients they give medicines to, or grant `medication:facility` where policy allows ward-wide cover.

Test: `DoseAdministrationPgIntegrationTest.everyCommandStaysInsideTheCareScopeOfTheSession`.

## Owner decisions 17 and 21 (3 December 2026) [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]

* **Controlled manual verification (V161).** A manual check needs a method that the hospital policy lists as manual, one of four reasons why no scan was made, and a second person who confirms the same check under their own sign-in before the dose is recorded. This holds for every medicine, not only flagged ones. Java and the database both enforce it.
* **Scans.** An old, unreadable, reused or mismatched scan never verifies. A scan and a manual reason cannot be sent together. M09-S02 tells staff not to change to a manual check after a mismatch; the service does not link an earlier mismatch to a later manual check.
* **Content.** Doses continue on the order's own formulary version after a routine update. A recalled version, or a later version that asks for reassessment, refuses with `medication_withdrawn`.
* **Freshness.** M30 and M36 are read for each attempt, before the lock. Immediately before the commit the answers must be at most 5 seconds old, the scan must still be inside its configured maximum age, and the check must still be valid. Otherwise the attempt is rolled back and repeated, at most three times, and then refuses with `evidence_expired`. A replay is never refused for this.

**Choices and their basis.** Barcode verification with an independent double-check as the fallback follows common medication-safety practice (ISMP, WHO Medication Without Harm). The 5 seconds are an engineering bound, ten times the lock budget. The scan age is the facility setting `scanMaxAgeSeconds` on M06-S03; when it is empty, `MAX_SCAN_AGE_SECONDS` of the deployment applies. Manual identity methods stay in the M09 administration policy, which two people approve; 30 seconds for the scanner association is a synthetic engineering baseline only.

**Proof.** `DoseAdministrationPgIntegrationTest`, `MedicationContentBindingPgIntegrationTest`, `tests/m09_medication_web.test.mjs`.
