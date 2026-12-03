# M01 patient registration and master identity - MEGA-600 handoff (Issue #80)

**Source-engineering only.** Not hospital deployment, certification or clinical acceptance. Branch `work/claude-mega-m01-2026-11-07`, based on `main` `3eb2894`. Not self-merged.
Machine-readable matrix: `registers/mega600/M01.json` (validated by `tests/test_mega600_registers.py`). **8 of 30 checkpoints verified; 30/30 is not claimed.**

## 1. What already existed (inventory first; nothing rebuilt)
| Area | Existing source | State found |
|---|---|---|
| Database | `services/clinical-core/db/migration/V001-V011` (scope, outbox/inbox, `patient_master_index`, identifier tokens, consent, registration demographics/audit/claim, identity lookup, review decisions/events/audit/outbox/replay) | FORCE RLS on every table, **no allow policy and no grant**; the file headers say "NOT executed". They had never been run on PostgreSQL. |
| Java | 60 files in `org.medicuria.registration` (request policy, authorization, duplicate gate, `RegistrationJdbc`, review fences/chains/receipts), `facility.ScopedDbTransaction`, `security.*` | JDK-only, unit-tested with JDBC proxies; `V120RegistrationTest` states it "does not exercise PostgreSQL grants or RLS". No Maven build. |
| API | `contracts/openapi/medicuria-registration-draft.yaml`, `...-release-gate.yaml` | `paths: {}` - schemas only, **no registration endpoint** |
| Web | `/workforce/patients/new`, `/api/clinical/patient-lookup`, `/api/clinical/patients/[patientId]`, `SharedOps001Workspace`, `ClinicalReadWorkspace` | M01-S01..S03 have source; S04..S06 are catalog-only |
| Printables | 7 M01 templates in `registers/hospital-document-template-catalog-v1.json` (P01, DOC-M01-02..07) | present, not re-rendered here |
| History | all 64 remote branches and every closed PR head are in `main` (PR #65 manifest); no unmerged M01 branch | nothing to recover |

## 2. What this PR adds (new vs reused)
**New, M01-owned and additive:**
* `db/runtime-authority/R001__m01_registration_runtime_scope.sql` (a runtime-authority **overlay**, deliberately outside `db/migration` because `tools/audit_postgres_migrations.py` forbids GRANT and CREATE POLICY in the authority-free schema migrations - a rule owned by the integration lead; the overlay is applied after V001-V022 only where the role is provisioned) - row-level allow-policies and least-privilege grants for one restricted role `medicuria_clinical_runtime`, using the scope contract already in `ScopedDbTransaction` (`app.tenant_id`, `app.facility_id`, `app.actor_id`). It grants only: provisional patient insert (initial state, revision 1, home facility only) and scoped select; demographics, audit and command-claim select/insert; read-only duplicate-candidate lookup; and an insert-only policy on the **shared** `clinical_outbox` limited to the single `patient.registered.provisional` event (no read, update or delete). It deliberately grants nothing on `patient_identifier_tokens` or `patient_consent_records`. It refuses to apply if the role is missing or privileged.
* `services/clinical-core/pom.xml` (+ `.gitignore`) - a build harness so the existing JDK-only code and new JUnit tests run in Maven on Java 25. It adds no Spring runtime and no application.
* `src/it/java/.../RegistrationPgIntegrationTest` (12 tests; kept out of `src/test/java` because the repository's javac-based checks compile that directory without JUnit) - drives the **existing** `RegistrationJdbc` and `ScopedDbTransaction` against real PostgreSQL 18.6 as the restricted role.
* `.github/workflows/m01-registration-ci.yml`, `tests/test_mega600_registers.py`, `registers/mega600/M01.json`.

**Reused unchanged:** all registration Java, DDL V001-V022, contracts, web routes, templates.

**Design deviation for review:** the repository's guard keeps clinical-core migrations authority-free; this overlay is the first runtime authority for M01. If the integration lead prefers it in `db/migration`, the guard rule must be amended explicitly.

**Shared-file note for review:** the `clinical_outbox` policy touches a table shared with other clinical-core slices; it is scoped to the registration event only and is insert-only.

## 3. Verification evidence
* PostgreSQL 18.6 disposable container; V001-V022 + R001 applied in order (V001-V022 had never been executed before - they applied without change).
* `mvn test` in `services/clinical-core`: **12 tests, 0 failures** locally (Java 25). The 489 existing sources compile unchanged.
* Findings the tests prove: the registration transaction commits patient, demographics, audit, outbox and claim atomically; a replayed command id rolls the whole second attempt back; 8 concurrent attempts with one command id commit exactly once; a connection bound to another facility, another tenant or nothing cannot write; patients are invisible across facility and tenant (no cross-facility read without a future consent path); the runtime role cannot update identity status, merge, delete or alter audit, and cannot read the outbox or the token and consent tables; database CHECKs reject invalid identity, demographic, consent and identifier data even for the owner.
* The old `tools/check_java_security.sh` (javac, main-style tests) could not be run on this Windows host (argument-list length); it runs in CI.

## 4. Checkpoint matrix (full text in the JSON)
| Status | Count | Checkpoints |
|---|---|---|
| verified_new | 8 | 01, 02, 03, 07, 08, 11, 16, 28 |
| partial | 15 | 04, 05, 06, 09, 10, 12, 13, 14, 20, 21, 22, 23, 26, 29, 30 |
| gap_confirmed | 5 | 15, 18, 19, 24, 25 |
| blocked | 1 | 17 (external Health ID/MPI contract) |
| unverified | 1 | 27 (no UI change, no browser run) |

## 5. Confirmed gaps and dependencies (not implemented here, on purpose)
1. **No registration endpoint** (`paths: {}`): a typed write and a cursor read need the P03 verified-identity contract and roster wiring owned by the integration lead.
2. **Review path** (duplicate queue, merge approval, maker-checker): tables and fences exist; they have never run on PostgreSQL and need their own role and policies.
3. **Unmerge/correction, guardians/proxies, mortality reference, Health ID/MPI, identifier-issuing service**: no source; each needs a clinical, legal or external decision first. None was invented.
4. `registers/migration-sha256-lock.json` already stops at V021 on `main` (V022 is unlocked) and no workflow runs its gate; it was left untouched, so V022/R001 remain unlocked until the integration lead updates the lock.
5. Production role provisioning, migration approval and consent-law decisions are institutional.

No hospital release, certification or clinical acceptance is implied.
