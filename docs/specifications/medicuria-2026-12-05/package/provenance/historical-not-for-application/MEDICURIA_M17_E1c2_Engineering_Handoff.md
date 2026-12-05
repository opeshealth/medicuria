# MEDICURIA — M17 E1c.2 engineering handoff

**Review candidate: mandatory typed admission and durable record boundary.** This supersedes E1c.1 for integration. Apply the cumulative patch exactly once after preflight; never apply the old cumulative patch and this cumulative patch together. Preserve 40 modules, existing 261 canonical screens, existing eight-package runtime allowlist and all clinical release gates.

## Deliverables

- `MEDICURIA_M17_E1abc2_Cumulative.patch` — all prior batches plus E1c.2.
- `MEDICURIA_M17_E1c2_Typed_Record_Boundary.patch` — delta for a verified prior-candidate checkout only.
- `pinned-source.json`, `preflight.py` — exact-head, read-only safety check.
- `MEDICURIA_M17_E1c2_Evidence.json` — actual executed tests, artifact hashes and open gates.
- `local-checks/` — reproducible local check logs.
- `new-source-review/` — source files changed in this batch for focused review.
- `historical/` — previous contracts and evidence, not current acceptance.

## Apply to isolated review branch

```bash
python /path/to/handoff/preflight.py /path/to/medicuria
cd /path/to/medicuria
git switch -c work/m17-e1c2-typed-records
git apply --check --whitespace=error-all /path/to/handoff/MEDICURIA_M17_E1abc2_Cumulative.patch
git apply --whitespace=error-all /path/to/handoff/MEDICURIA_M17_E1abc2_Cumulative.patch
git diff --check
```

Reconcile first if HEAD differs or any earlier candidate code is present. Never force or discard developer work. The cumulative patch has 65 paths, 63 candidate additions and two pre-existing source edits. Applicability was verified against a bounded source fixture and exact live hunk/blob evidence, not a full checkout. Do not infer a repository build.

## Executed local verification

| Suite | Checks passed |
|---|---:|
| Typed field validation assertions | 1,912 |
| Mandatory compiler installation cases | 105 |
| Installer jdbc fixture cases | 15 |
| Typed record transaction fixture cases | 39 |
| Typed record jdbc fixture cases | 17 |
| Registry tests | 19 |
| Migration generator tests | 21 |
| Definition projection tests | 36 |
| Previous install static tests | 13 |
| Typed record static contract tests | 16 |
| Total final local run | 2,193 |

Additionally: 16 static checks on the reapplied cumulative patch, exact 65-file byte comparison and patch reverse check passed. A prior failed fixture assertion was corrected to exercise the actual terminology-bearing FOLLOWUP stage. No PostgreSQL integration test ran.

---

# M17 E1c.2 — mandatory compilation and typed record transaction boundary

Status: locally compiled and tested review candidate; not merged, deployed or clinically authorized. Exact inspected upstream `68424ca21d0c9e152bfa09affe9e057903904999`. The previous cumulative patch is superseded by E1abc2. Apply once after exact-head preflight. Do not stack historical patches or run synthetic migrations against patient data. The existing production release remains denied.

## 1. Implemented changes

- `PackageInstaller`: every new install now performs `TypedDefinition.compileForAdmission` on the exact signed definition and an independently resolved pinned review inventory. The original constructor uses `NO_INVENTORY`, which rejects new installs; exact historical receipt replay remains governed by the original installation permission. External compiler evidence alone is insufficient. A new version beyond the pinned initial review source is refused. The original 20 test shells are replaced by full test-only schema projections; 18 pass synthetic installation admission, P02/P19 refuse due to unresolved field owners. None is clinically approved.
- `TypedSubmissionValidator.decode` makes exact request parsing available before the server selects and locks the episode. Its existing field, code, reference and identity checks remain. The same immutable bytes are revalidated against the exact installed schema under the owner transaction.
- `TypedRecordService`: one proposed write/receipt boundary with exact actor, scope, assignment, binding, episode, patient, schema digest, stage and optimistic content revision; per-command and per-stream locks; append-only correction chains; exact-byte command replay; explicit receipt lookup; proof age/expiry checks. A held authority lease wraps the actual store transaction, including commit/rollback. The only provided non-test authority port, `UNCOMMISSIONED_RECORDS`, refuses. No controller or Spring bean is added.
- `JdbcTypedRecordStore`: dedicated restricted-role JDBC transaction adapter. Verifies the login role before setting scoped transaction settings. Uses parameterized SQL, bounded lock/statement timeout, explicit metadata columns, rollback, and a distinct unknown-commit outcome. No request content is returned in receipts or logged by this adapter. Uncertain outcomes require authorized lookup of the original command, not a new submission. The connection must be correctly commissioned with existing M39 placement wiring; it never accepts placement from a browser.
- `V106__m17_typed_record_boundary.sql`: two additive candidate tables, an immutable episode-to-installed-definition binding and an immutable per-stage clinical record stream. Scoped FKs, exact package/schema identity, hash checks, unique command/revision/correction constraints, restricted read/insert RLS, fixed trigger guards, DB-time deadlines (including a deferred commit check), atomic existing audit/outbox and M39 fence attachment. No new login, table grants, runtime privileges, clinical activation, legacy table rewrites, or service processes.

## 2. Ownership and activation limits

The binding references an existing M17 episode and an exact facility-scoped installed definition. An installation receipt means `INSTALLED_INACTIVE`, not a clinical activation. Only a future independently commissioned activation adapter may create the binding. Its existence is still insufficient: every submission must obtain a current revocation-safe clinical authority lease. In particular, do not grant the reserved writer/commissioner roles or bind legacy episodes automatically.

The old M17 eight-code enrollment/episode constraints and Issue #71 gates remain unchanged. This candidate can record typed content only in already `ASSESSED` (assessment stage) or `TREATMENT_FOLLOWUP` episodes with a commissioned binding. It **does not** perform first-assessment transition, start treatment, sign a note, close an episode, create a new specialty episode or release any result. No legacy record is converted or silently copied. A reviewed atomic owner-transaction extension must establish first-assessment/typed episode lifecycle and new package enrollment before enabling the 12 additions. Existing signed/narrative history stays immutable.

A new clinical event can append to the next stage content revision. A correction can supersede an unsuperseded prior record in the same binding/stage; it requires a reason and the current stream revision. The source row remains intact. Concurrent writers with the same expected revision cannot both succeed; the original exact command replays the historical receipt. A response timeout or failed commit reply is not a successful write. No patient-facing signed record or clinical result-release inference follows from `RECORDED`.

## 3. Authority adapter work still required (fail closed until commissioned)

| Boundary | Required integration |
|---|---|
| Package review inventory | Read-only trusted deployment source keyed by package and revision; exact pinned inventory digest; no request-selected filesystem path. |
| M30 clinical governance and terminology | Current digest-bound submission/decision and verified competency, no standing rejection, expiry and revocation. Existing governance reads are not an atomic cross-service authorization lease. M30 exact system/version/concept and clinical policy evidence for every field. |
| M01 + M04 | Real verified patient and encounter/episode relationship; no provisional identity silently attached to the wrong patient. M17 `PatientVerifier` default in the pinned source is fail-closed. |
| M33 | Authenticated actor, professional credentials/privileges and active verified assignment; permissions `m17:typed_record_write` and `m17:typed_record_receipt` are proposed only, not in the current token vocabulary. |
| M32 | Enforce current consent, privacy and restricted-record access; receipt metadata is still sensitive and authorized. No general chart search or payload reads. |
| Owner services | Every 186 owner-linked field groups need exact record-kind/version mapping, including attested order/result links; no client UUID trust. Three unbound groups remain open, blocking P02/P19. |
| M17 activation | Independently approved exact definition binding, typed episode lifecycle, package availability, assignment scope, clinical rules and owner transaction. No synthetic fixture adapter reachable in application runtime. |
| M39/M40 | Verified cell write placement, restore reconciliation, backup/retention and recovery, exact unknown-outcome semantics. |

The lease interface requires coordinated revocation semantics for authorization and relevant source revisions through commit, not just a previously successful GET. No such distributed adapter is implemented. The SQL time/deferred checks are defense-in-depth, not proof of external authorization or cryptographic verification by PostgreSQL. The future trusted writer must never expose direct JDBC or raw inserts; a compromised writer credential is outside this candidate's proved guarantees. Do not commission these roles until the real authority adapter, full DB integration and clinical approval pass. Actual PostgreSQL RLS/trigger/lock behavior is still unverified. Authority evidence retention and independently verifiable proof storage, read projections and restricted field masking remain implementation gates. The receipt endpoint contract must return authorized minimum necessary metadata, never `request_utf8`.

## 4. Local verification and real integration gates

The executed local suites use JDK21 and synthetic fixtures, not the repository's Java25/Maven stack. Run these from the patched checkout with the exact original design specification outside the repo:

```bash
python tools/m17_typed_readiness.py --check
BUILD=$(mktemp -d)
SRC=services/specialty-core/src
javac -d "$BUILD" "$SRC"/main/java/org/medicuria/specialty/install/*.java \
  "$SRC"/test/java/org/medicuria/specialty/install/TypedClinicalLocalChecks.java \
  "$SRC"/test/java/org/medicuria/specialty/install/PackageInstallerLocalChecks.java \
  "$SRC"/test/java/org/medicuria/specialty/install/JdbcInstallationLocalChecks.java \
  "$SRC"/test/java/org/medicuria/specialty/install/TypedRecordLocalChecks.java \
  "$SRC"/test/java/org/medicuria/specialty/install/JdbcTypedRecordLocalChecks.java
java -cp "$BUILD" org.medicuria.specialty.install.TypedClinicalLocalChecks registers/m17-package-drafts-v1
java -cp "$BUILD" org.medicuria.specialty.install.PackageInstallerLocalChecks registers/m17-package-drafts-v1
java -cp "$BUILD" org.medicuria.specialty.install.JdbcInstallationLocalChecks
java -cp "$BUILD" org.medicuria.specialty.install.TypedRecordLocalChecks registers/m17-package-drafts-v1
java -cp "$BUILD" org.medicuria.specialty.install.JdbcTypedRecordLocalChecks registers/m17-package-drafts-v1
python tests/test_m17_registry_e1a.py
python tests/test_m17_definition_migration_e1b.py
MEDICURIA_M17_DESIGN_SPEC=/approved/MEDICURIA_M17_Specialty_Framework_v1.0.json python tests/test_m17_commissioning_e1b2.py
python tests/test_m17_install_contract_e1b3.py
python tests/test_m17_typed_records_e1c2.py
```

`TypedRecordPgIntegrationTest` is a new opt-in JUnit/Spring JDBC test, not executed locally. It has been syntax/type-checked against minimal local API stubs only. Run it on a separate empty synthetic PostgreSQL 18.6 database named `medicuria_m17_typed_*`, with independently provisioned scratch roles (`medicuria_specialty_runtime`, `medicuria_specialty_installer`, `medicuria_specialty_typed_writer`, `medicuria_specialty_typed_commissioner`), explicit `MEDICURIA_M17_TYPED_PG_TEST=1`, `MEDICURIA_M17_TEST_JDBC_URL`, `MEDICURIA_M17_TEST_ADMIN_USER`, `MEDICURIA_M17_TEST_ADMIN_PASSWORD`, `MEDICURIA_M17_TEST_INSTALLER_PASSWORD`, `MEDICURIA_M17_TEST_TYPED_WRITER_PASSWORD`, `MEDICURIA_M17_TEST_TYPED_COMMISSIONER_PASSWORD`. Set secrets outside source and logs. The test intentionally refuses nonempty specialty schemas or mismatched server version/database name; uses only test authority and grants. Run `mvn -Dtest=TypedRecordPgIntegrationTest test` from `services/specialty-core` after providing those scratch settings. Use a different fresh DB for each prior migration/install suite; do not run the opt-in tests in parallel against one database. No test creates production users, modifies a hospital database or authorizes treatment. Need additional real negative cases: delayed commit/expiry, competing supersessions, owner episode close while write in flight, forced RLS with a non-superuser migration owner, direct-SQL bypass, revoked grants, deadlock/timeouts, fleet placement refusal, backup/restore and real cross-service lease revocation. Reconcile audit relay source coverage and outbox consumers.

## 5. Next decisive milestone

Stop expanding isolated infrastructure until the cumulative patch is reconciled in a complete repo checkout and V104–V106 are executed with Java25/Maven/PostgreSQL18.6. Commission actual M01/M33/M32/M30 and owner adapters with qualified human review, and prove the owner-episode first assessment and activation lifecycle. Only then connect typed web forms and expand allowed package codes. E2 can develop a synthetic-only shared renderer concurrently, but it must not create another clinical system or expose unverified writes. Maintain existing 40 modules and 261 canonical screens until a reviewed expansion reconciles all registers. No production approval is granted by this handoff.
