# MEDICURIA M17 — E1b2 signed review-staging engineering handoff

**Cumulative review candidate, not a deployed or commissioned specialty system.**

Audited `main`: [`68424ca21d0c9e152bfa09affe9e057903904999`](https://github.com/opeshealth/medicuria/commit/68424ca21d0c9e152bfa09affe9e057903904999). Three commits after E1b1 cover M37 dispatch and OHN certificate notifications; no M17 files changed. The latest repository check returned this same head. No source write, merge, migration or production activation was performed.

## Completed in this batch

| Deliverable | Status |
|---|---|
| Existing eight registry identities and V104 legacy definition compatibility | Preserved; inherited local checks rerun |
| Twenty versioned review definition artifacts | Generated from exact M17 v1.0 design SHA-256 |
| Specialty stages / field-group descriptors | 60 / 381 |
| Proposed definition revisions | P01–P08 revision 2, pinned to exact proposed V104 predecessor; P09–P20 revision 1, reserved |
| Signature verification | Implemented; existing SEDM Ed25519/PKIX release envelope, external trust pin, exact draft digest |
| Staging evidence | Implemented; private Linux directory, deterministic receipt, atomic no-overwrite publication, exact replay |
| Additional clinical routes, database tables, grants or service processes in E1b2 | 0 |
| Production installation and clinical activation | Still blocked |

The Go command verifies and stages only inert design definitions. It cannot record clinical observations, install a package in PostgreSQL, issue clinical approvals, create a new specialty route or bypass Issue #71. The entire clinical schema/compiler and installer remain separate engineering gates. The signature proves bytes under the supplied trust key, not medical correctness or actual institutional authority.

## Files and integration sequence

- `MEDICURIA_M17_E1ab2_Cumulative.patch` includes E1a, E1b1 (V104 legacy-only migration), and E1b2. **Apply this once** to the clean pinned original repository, not after applying earlier patches.
- `MEDICURIA_M17_E1b2_Review_Staging.patch` contains only the 28 new E1b2 files for incremental review. If E1a/E1b were already applied independently, reconcile actual file hashes and changes before using this incremental diff.
- `draft-definitions/` contains the 20 unsigned exact review definitions and an index. No test keys or production signatures are distributed. The pinned original design JSON is included for independent reproduction; it is not a claim of clinical approval.
- `REVIEW_STAGING_CONTRACT.md` provides the complete new operating/verification contract and remaining installation gates. The same contract is present in the patch at `docs/program/m17/E1B2_REVIEW_STAGING.md`.
- `pinned-source.json`, `preflight.py`, the evidence JSON and `local-checks/` contain exact-head guard, hashes and local test results. Preflight is read-only.

Use a dedicated review branch and disposable synthetic test environment. The actual full repository checkout and approved integration toolchain were not available in the local work environment.

```bash
python /path/to/handoff/preflight.py /path/to/medicuria
cd /path/to/medicuria
git switch -c work/m17-e1ab2-review-staging
git apply --check --whitespace=error-all /path/to/handoff/MEDICURIA_M17_E1ab2_Cumulative.patch
git apply --whitespace=error-all /path/to/handoff/MEDICURIA_M17_E1ab2_Cumulative.patch
python tools/m17_registry.py --check
python tools/m17_definition_migration.py --check
python tools/m17_commissioning.py --check --spec /path/to/handoff/MEDICURIA_M17_Specialty_Framework_v1.0.json
python tests/test_m17_registry_e1a.py
python tests/test_m17_definition_migration_e1b.py
MEDICURIA_M17_DESIGN_SPEC=/path/to/handoff/MEDICURIA_M17_Specialty_Framework_v1.0.json python tests/test_m17_commissioning_e1b2.py
git diff --check
cd tools/deployment-manager
go vet ./cmd/m17-package-review
go test -race ./cmd/m17-package-review
go build -trimpath -o /approved/bin/m17-package-review ./cmd/m17-package-review
```

Run the E0 baseline and E1b populated upgrade / PostgreSQL 18.6 checks from the previous handoff before any migration is applied to a real installation. The test suite may drop schemas; use separately provisioned disposable databases only, with authorized credentials delivered through the existing secret mechanism. V104 remains unchanged; no new SQL is added by E1b2. Use `SpecialtyDefinitionMigrationPgTest` with the exact test-only environment and isolated database-name guard described in the E1b1 handoff. Re-run the full Java25/Maven, actual BFF and M39 fence, migration rollback and backup/restore suites on the integrated review branch. Preserve all prior clinical rows and version pins.

For signed artifact review, follow the repository's existing SEDM bundle build/import workflow. Copy a single exact indexed draft to `m17-package-definition.json` in an otherwise empty approved review input directory; ensure it is not executable. Use the exact release label from the index. The existing release authority, not a package or this review tool, supplies the trusted signing process. Review the resulting SEDM-imported directory with `m17-package-review --input ... --trust-key ... --trust-sha256 ...` and optionally `--stage` for a private qualified Linux review directory. See the full contract for expected files, trust custody, replay, refusal, unknown durability and safety limits.

## Executed verification

| Suite | Passed | Scope |
|---|---:|---|
| E1a Python registry | 19/19 | Rerun |
| E1b Python migration generator | 21/21 | Rerun; no SQL execution |
| E1b2 Python projection / refusal | 36/36 | Exact original design source supplied |
| E1b2 Go verification and staging | 101/101 | Leaf cases; race detector; ephemeral test keys |
| TypeScript proxy compatibility | 221/221 | Rerun exact original versus patched policy |
| Java registry compatibility | 14/14 | Rerun standalone registry class |
| Compiled executable cross-library checks | 4/4 | Python Ed25519 signature; verify/stage/replay/tamper |
| **Total local tests and assertions** | **416/416** | Mixed checks, not hospital acceptance |

Go vet and build also passed. The cumulative patch applied without whitespace errors to a bounded fixture (exact original TypeScript proxy and Java patch-context excerpt). The Go command was tested using local Go 1.23.2, standard library only, with modules disabled; the full repository-approved Go 1.27 toolchain and actual SEDM import/build integration are not tested here. Standalone Java registry tests used JDK21, not the full Java25 Spring application. No PostgreSQL integration test has been executed. Linux staging was tested on the local filesystem; Windows, NFS/SMB, crash fault-injection, actual production key custody and revocation have not been qualified.

## Next engineering gate

1. E0/E1b1 integrated PostgreSQL and Java25 verification.
2. E1b2b: authoritative signed package installation bridge, with real current trust, M30 independent digest-bound approvals and competency, immutable installed revision catalog, exact predecessor compare-and-set, scoped installation transaction, activation separation, M39 fence, audit/outbox and restore evidence. The current review-only drafts must **not** be installed as clinical definitions.
3. E1c: actual typed clinical engine, per-field authorization and owner validation, stable retry and episode context, validated structured schemas; then E2/E3/E4 specialty interfaces and complex workflows.

Do not duplicate the work from E1a/E1b1, regenerate deployed migrations, mark E1b fully accepted, or widen the legacy database allowlists without the installation contract and verified migration. No clinical release or new specialty activation has been requested or authorized by these files.
