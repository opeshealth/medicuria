# MEDICURIA M17 — E1b2b / E1b3 installation engineering handoff

**Review candidate; not deployed or clinically commissioned.** Live repository pinned to `68424ca21d0c9e152bfa09affe9e057903904999`, rechecked unchanged. No GitHub writes or production migration performed.

## Delivered

The cumulative patch adds the E1b2b Java installation coordinator, real Ed25519 signature verification, current authority admission policy, JDBC persistence adapter and proposed V105 facility-scoped immutable inactive revision ledger. It preserves the eight legacy specialty codes and prior V104 compatibility. All 20 current signed review drafts remain ineligible for installation. New clinical package installation still requires the actual compiler and current authoritative M30/SEDM adapters; no positive production authority adapter, permission, credential, controller, or activation is supplied. The opt-in scratch PostgreSQL integration test is written but not run.

## Apply once, on a review branch

Use the exact-head preflight from this package, not the historical one. Do not apply old patches in addition to the cumulative diff. If earlier patches are already present or HEAD changed, reconcile source hashes and use incremental diff only after review.

```bash
python /path/to/handoff/preflight.py /path/to/medicuria
cd /path/to/medicuria
git switch -c work/m17-e1ab3-install-boundary
git apply --check --whitespace=error-all /path/to/handoff/MEDICURIA_M17_E1ab3_Cumulative.patch
git apply --whitespace=error-all /path/to/handoff/MEDICURIA_M17_E1ab3_Cumulative.patch
git diff --check
```

Follow `INSTALLATION_BOUNDARY_CONTRACT.md` (also included in repo patch) for full implementation contract and commands. The scratch-only V105 verification uses `PackageInstallerPgIntegrationTest` and a dedicated preprovisioned installer login; never use a hospital or shared database. Do not run the `REVIEW_ONLY` grant SQL automatically. Historical contracts and original design are included for cumulative reproduction. All previous clinical safeguards stay closed.

## Evidence

| Local suite | Passed |
|---|---:|
| Java admission/crypto policy (synthetic authority, memory fixture) | 103 |
| JDBC binding and transaction protocol (recording DataSource fixture) | 15 |
| SQL/registry static consistency | 13 |
| Inherited registry/migration/projection/Go/Java/TS checks rerun | 412 |
| Total newly executed in this batch | 543 |

All passed. The four prior compiled CLI cross-library checks are historical and not counted as re-executed. No PostgreSQL migration, full Java25/Maven suite, production authorities, end-to-end SEDM integration, clinical schema or live workflows have been tested. Local JDK21, Go1.23.2 and bounded patch fixture are not release qualification.

## Next priority

Actual E1c compiled specialty schema and typed field engine; trusted current authority adapters; execute populated V104/V105 PostgreSQL tests and full integrated Java25 tests. Only after those gates, continue clinical interface binding and independent clinical activation. Keep old IDs, data, RBAC and lifecycle protections. No added always-on process or duplicate EMR.

---

# M17 E1b2b — compiled-definition installation boundary (candidate)

**Do not enable or deploy clinically.** This batch implements an installation coordinator, JDBC persistence adapter, and additive migration V105, but no production authority adapter, compiler, endpoint, credential or clinical activation. All twenty existing E1b2 review artifacts are specifically denied. Existing eight legacy identities remain the only supported clinical codes. No package has been installed in the live repository or hospital.

## What is implemented

- `PackageInstaller` is an unwired Java service boundary; `m17:install_definition` is a proposed grant, absent from the live permission vocabulary. Verified actor/scope must come from the existing identity authority, not the request body. Use a separate authorized installation operation; never expose an arbitrary SQL or browser command endpoint.
- The exact SEDM single-artifact release envelope is reproduced with fixed `json.MarshalIndent` formatting. The future compiled release label is `m17-compiled-m17-pNN-rREV`. The artifact name remains `m17-package-definition.json`; `executable=false`; exact artifact SHA-256 and size; real Ed25519 verification against independently pinned PKIX DER public key. No new signing key or signing infrastructure. The stricter canonical byte requirement is deliberate; review interoperability with real SEDM before use. No implicit trust of a staged receipt. The twenty draft digests are denied in Java and SQL; a full compiler adapter must also reject reformatted/re-signed review drafts and arbitrary JSON.
- A trusted in-process `Authority.inspect` port must obtain real current release trust, successful compiled schema evidence, digest-bound M30 standing and independent operation approval. `UNCOMMISSIONED` always refuses. No implementation that returns affirmative evidence is shipped in production code. Test evidence exists ONLY in src/test. Freshness bound 30 seconds, operation lifetime at most one hour. Clinical reviewer is separate from author, competency verifier and executor; operation approver separate from initiator, executor, author and clinical reviewer. Unconditional approval only in this initial contract; a conditional approval requires a future formal conditions-verification flow. Limits are proposed operational safety budgets requiring site review.
- V105 creates one facility/cell-scoped append-only table `compiled_definition_installations`. It records exact definition UTF-8, SHA-256, signed manifest and detached signature bytes, signer fingerprint, evidence digest, approval references/actors, timestamps, command and operation identifiers. No clinical data in the artifacts, no active state, no clinical-table FK to this catalogue. No changes to V100-V104, legacy activation/episode checks or registered routes. The ledger has FORCE RLS, immutable update/delete/truncate guard, exact identity and predecessor checks, per-scope revision/command/operation uniqueness, a dedicated role check, and all-table M39 fence attachment. A trigger-only SECURITY DEFINER function appends a fixed metadata event to existing audit and outbox atomically; no clinical record content is placed there. This requires security, migrator ownership and relay integration review on actual PostgreSQL. The audit event is not a clinical release or a receipt of delivery to M34.
- `JdbcInstallationStore` uses a separate restricted service connection (not a new always-on microservice or mandatory pool), current/session role check, transactional scoped settings, bounded lock and statement timeout, command lock then package lock, exact head read, prepared parameter binding, one INSERT returning receipt. It uses existing M39 database fence; never accepts placement settings from clients. Role grant SQL is outside migrations and must be independently reviewed/provisioned; V105 grants no new writes. Never distribute installer credentials to clinicians, UI or ordinary runtime. The installer login is trusted server infrastructure: database constraints do not verify Ed25519 or M30 cryptography on arbitrary direct SQL calls. Restrict network and DB credential use accordingly.
- New definitions advance one revision at a time. First compiled revision for P01–P08 must be 2, with exact pinned V104 legacy digest. P09–P20 start at 1 with empty predecessor. Existing rows are not backfilled or converted. Old version replays return only the exact historical inactive receipt to the same authenticated scope/actor/command; different bytes or command metadata refuse. A response-loss retry must use the SAME command and exact bytes. New command for an already installed revision refuses. Installation cannot activate, change a pathway, or turn an existing narrative record into structured data. Old history remains readable under existing rules.

## Integration prerequisites and exact authority bindings

1. Use the pinned live source and cumulative patch after E0/E1a/E1b1 populated PostgreSQL 18.6 and Java25 tests. Keep Issue #71 gates unchanged. The previous V104 migration needs its own verification. Migration V105 must be independently reviewed and run only after compatible V104. No automatic grant script execution or migration to production from this handoff.
2. The future compiler must emit a strict, typed declarative artifact (`schemaVersion=medicuria.m17.compiled-definition.v1`, `purpose=CLINICAL_DEFINITION`, exact `packageId`, `packageCode`, `definitionRevision`, `predecessorSha256`, three versioned `stages`). No activation or approval claims in artifact. V105 only checks its outer envelope, digest and chain; **not full field/clinical-schema validation**. Compiler adapter must reject duplicate/unknown keys, unsupported controls, expressions/scripts, unresolved owners, missing policy/units/permissions, invalid value schema and dependencies, and any evidence not matching these exact bytes. Require approved compiler ABI and test/clinical review evidence. No actual approved compiled artifacts exist yet. Test shells with empty stages are synthetic placeholders, never installation candidates.
3. M30 owns review and competency, not M17. Read `GET /governance/submissions/{id}` on the existing M30 content API with its authenticated service identity and exact scope. Use `moduleId=M17`, `workflow=specialty-<PACKAGE_CODE>`, `versionLabel=r<revision>`, `materialDigest=<exact definition digest>`. Resolve the actual current decision and competency via `GovernanceService` (standing=CURRENT, latest, no nonrevoked rejection, approved digest, reviewer != author, verified competence, expiry, revocations, unconditional). `standing` alone does not establish competency and decision evidence for the specific install. A service-to-service authorization adapter and approved contract still need implementation and review; do not pass a raw UI JSON `Evidence` object into `install`. Cross-service revocation race/lease remains open: immediate current-state proof must be obtained at install and revalidated separately at activation; ledger status is historical, not transferable current authority. Actual atomic cross-service revocation/fencing protocol is not asserted.
4. SEDM owns operation-bound approval. Its current `approval.go` binds saved operation ID, plan digest, config fingerprint and independent approver. Future adapter must bind the install request fingerprint into the signed operation plan and verify exact scope, actor, current trust and operation validity; do not equate a generic SEDM approval with installation authority. Define canonical mapping of SEDM 32-hex operation identifiers to the internal UUID representation before integration. Approving identity and operation must come from the verified local authority; no arbitrary flags from browser. Use fresh authorized request bytes and compare against the current trust/revocation configuration. Real trust custody and adapter are not delivered by this batch.
5. Apply the proposed grant vocabulary through M33 only after approval. DBA independently commissions the separate restricted login and `tools/m17_install/installer-role-grants.REVIEW_ONLY.sql` (not part of migration runner). Grant only metadata read and ledger SELECT/INSERT. Validate login is not table/role owner, has no inherited or direct extra privileges and is restricted to approved server. No new network-exposed service. Do not wire any Spring bean/controller until these authority and schema gates have actual passing evidence.
6. Installation is not activation. E1c/E2 must implement approved structured field engine, owner record verification, package-specific role/field scope, version-pinned clinical use, stable idempotency and actual patient context. Only then can separately governed activation and migration of package binding constraints be considered. General immunization and infectious-disease authority gaps remain open. All old data and clinical availability stay unchanged.

## Verification commands (review branch, synthetic only)

Run from repository root after applying cumulative patch. Preserve the old design-spec file externally for exact projection check.

```bash
python tools/m17_registry.py --check
python tools/m17_definition_migration.py --check
python tools/m17_commissioning.py --check --spec /approved/MEDICURIA_M17_Specialty_Framework_v1.0.json
python tests/test_m17_registry_e1a.py
python tests/test_m17_definition_migration_e1b.py
MEDICURIA_M17_DESIGN_SPEC=/approved/MEDICURIA_M17_Specialty_Framework_v1.0.json python tests/test_m17_commissioning_e1b2.py
python tests/test_m17_install_contract_e1b3.py
BUILD=$(mktemp -d)
SRC=services/specialty-core/src
javac -d "$BUILD" "$SRC"/main/java/org/medicuria/specialty/install/*.java "$SRC"/test/java/org/medicuria/specialty/install/PackageInstallerLocalChecks.java "$SRC"/test/java/org/medicuria/specialty/install/JdbcInstallationLocalChecks.java
java -cp "$BUILD" org.medicuria.specialty.install.PackageInstallerLocalChecks registers/m17-package-drafts-v1
java -cp "$BUILD" org.medicuria.specialty.install.JdbcInstallationLocalChecks
(cd tools/deployment-manager && go vet ./cmd/m17-package-review && go test -race ./cmd/m17-package-review)
```

Run `PackageInstallerPgIntegrationTest` separately, ONLY on a freshly created dedicated synthetic PostgreSQL 18.6 scratch database named `medicuria_m17_install_<unique_suffix>` with no M17 or fence schema and preprovisioned restricted runtime and installer logins, and a scratch admin. Do not set the flag on any hospital or shared persistent DB. The test executes V100–V105 and review-only grants on that scratch database, does not drop any schemas, and uses ephemeral signing keys and simulated authorities solely in test code. Set `MEDICURIA_M17_INSTALL_PG_TEST=1`, `MEDICURIA_M17_TEST_JDBC_URL`, `MEDICURIA_M17_TEST_ADMIN_USER`, `MEDICURIA_M17_TEST_ADMIN_PASSWORD`, `MEDICURIA_M17_TEST_INSTALLER_PASSWORD`, `MEDICURIA_M17_TEST_RUNTIME_PASSWORD` through the approved secret handling. Run from `services/specialty-core` with repository Java25/Maven: `mvn -Dtest=PackageInstallerPgIntegrationTest test`. Explicitly require no skipped test. Run the earlier populated V104 upgrade test on its own *different* fresh scratch database. Review actual migrations and trigger execution, FORCE RLS negative tests, independent credential setup, M39 concurrent fencing/restore, relay delivery, unknown commit recovery and database durability. No production execution permitted by this handoff.

## Current evidence limits

103 Java policy and cryptographic/in-memory transaction cases, 15 JDBC recording-fixture tests and 13 static consistency tests executed locally using JDK21/Python. The test-only M30 and SEDM evidence objects are synthetic; no integrated authorization was exercised. V105 SQL and actual JDBC driver path have not run against PostgreSQL. New opt-in PG integration test was written but not compiled/run with the full Spring/JUnit/PG toolchain. No live activation or approved content, no hospital performance tests, no real SEDM integration, no repository push. This is a review-ready implementation boundary, not an operational package installer. The next main development assignment is the actual E1c compiled definition schema/validator and authority wiring, with E0/E1b migration acceptance in parallel.
