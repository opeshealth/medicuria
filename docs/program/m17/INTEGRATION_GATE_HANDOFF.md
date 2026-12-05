# MEDICURIA M17 — Integration gate correction and reproducible test handoff

**Historical candidate status below.** The 5 December integrated continuation has now executed all five real PostgreSQL 18.6 / Java 25 lanes successfully and built the application. See [current integration evidence and remaining gates](../../engineering/STYLING-SPECIALTY-INTEGRATION-2026-12-05.md). Clinical definitions, owner adapters and full specialty workspace delivery remain incomplete.

Audited upstream: `opeshealth/medicuria`, `main`, `68424ca21d0c9e152bfa09affe9e057903904999` (last confirmed in this execution). No remote changes were made. The 40-module architecture, 261 canonical screens, eight-code clinical allowlist and Issue #71 release restrictions remain in force. Twelve proposed packages remain inactive. This is an engineering review candidate, not an approved release.

## Findings and corrections

| ID | Finding | Correction | Verification |
|---|---|---|---|
| IG-01 | Native Node ESM could not resolve the E1a generated TypeScript registry import. Reproduced with Node 22's native type stripping; the live CI uses Node 24 native TS imports. | Use explicit `.ts` extension; current web tsconfig already permits it. | Reproduced original error; 22 native loader tests passed on Node 22. Full Node 24 and Next build pending. |
| IG-02 | Existing upstream `SpecialtyPgIntegrationTest` hardcodes 13 forced-RLS tables, but V104–V106 add four. | Exact candidate inventory of 17; require all four new named tables to force RLS and deny legacy-runtime insert permission; keep existing every-table RLS negative check. | Exact upstream hunk inspected and patch applicability verified on bounded contexts. Actual PG test pending. |
| IG-03 | `TypedRecordPgIntegrationTest` grants the installer SELECT but omits the V104 legacy metadata RLS read policy. Cardiology revision 2 would therefore fail predecessor lookup. | Reuse the existing review-only restricted installer grant script in the disposable test; assert exactly eight visible predecessor definitions. | Source/static tests pass; real PG behavior pending. |
| IG-04 | V105 stamps `installed_at` before the database package lock; evidence can become stale while waiting. V105 also lacks a persisted actor grant expiry and deferred commit deadline. | Stamp after lock and predecessor validation, persist grant expiry through a 33rd JDBC binding, enforce insertion and deferred commit-time deadlines. | Local JDBC fixture and static tests pass. Added real delayed-commit refusal test; not executed. External revocation-safe lease remains mandatory. |
| IG-05 | Populated upgrade test stopped at V104. | Apply V105 and V106 before comparing historical rows; require all candidate tables empty and all 17 tables forced RLS. | Written and statically checked, actual populated upgrade pending. |
| IG-06 | Existing CI workflow requires only two PostgreSQL classes; new opt-in classes may be skipped while Maven exits green. Existing integration fixtures run migrations as superuser. | New standalone local runner mandates five isolated database lanes, one with restricted migration owner, rejects stale/missing/skipped/failed reports and checks exact runtime versions. | 19 runner helper tests pass; actual Docker/Maven execution blocked. Existing GitHub workflow not modified or triggered. |

## Deliverable selection

Use **only** `MEDICURIA_M17_E1abc2_Integration_Corrected.patch`, not a stack of earlier cumulative patches. This replaces the E1c.2 review candidate. If any prior candidate migration was already installed elsewhere, do not edit migration history or reapply this replacement: reconcile that environment and author a separate forward migration. The pinned `main` does not contain the candidate. No production install is authorized.

The patch has 68 distinct paths: 65 additions, three edits to upstream files. Two upstream files and the exact lines 258–269 of the third were reproduced in a bounded fixture. Apply, whitespace and reverse checks passed there; this is not a full Git checkout. The full source preflight checks exact commit and Git blob identities, absence of new paths, clean checkout and `git apply --check`.

## Run the actual gate in the developer environment

Prerequisites: a clean, complete checkout of the pinned commit, Python 3, Java/Javac 25, Maven configured to use Java 25, Node 24, a local Docker daemon and an independently approved preloaded `postgres:18.6` image. Use a synthetic-only development machine. Do not supply any live database URL, production credentials or real patient records. The runner refuses remote Docker endpoints and will not pull images or start anything by default.

From the extracted review package:

```bash
python run_integration_gate.py
python preflight.py /path/to/medicuria
python run_integration_gate.py --run --repo /path/to/medicuria --output /path/outside/repo/m17-integration-evidence
```

The output directory must be new, with an existing parent. If Docker image uses a different locally approved reference, pass `--postgres-image <local-image-reference>`. Image identity is resolved locally, no pull occurs, and the scratch DB must report `server_version_num=180006`. A repository owner should independently confirm the image provenance before running. The runner creates a disposable detached worktree, applies the patch there, runs the actual repository M17 web contracts plus native-import test and static contracts, creates one fresh disposable loopback-only PostgreSQL container, and creates one new database per lane. It never connects to a caller-supplied DB. The legacy tests may recreate schemas only in their own scratch baseline database. Candidate tests require empty named databases. All role grants, synthetic keys, and password values are confined to this temporary environment. No new production role is provisioned. Evidence logs redact generated scratch credentials. A local workspace cleanup removes only the newly created worktree/container; any cleanup failure blocks the runner's success status.

| Lane | Required classes | Required outcome |
|---|---|---|
| baseline | SpecialtyAdmissionTest, Issue71ModuleGateFilterTest, SpecialtyPgIntegrationTest, SpecialtyJwtHttpIntegrationTest | All execute, no skips or failures. Preserve legacy package lifecycle, owner correlation, gate, and RLS. |
| populated_upgrade | SpecialtyDefinitionMigrationPgTest | V100–V103 populated synthetic baseline; V104–V106 applied; historical values unchanged; 17 forced-RLS tables and no new clinical binding. |
| installation | PackageInstallerPgIntegrationTest | No implicit grants; exact version, replay and concurrent install; expired grant during commit must roll back install/audit/outbox; M39 fence refusal. |
| typed_superuser_owner | TypedRecordPgIntegrationTest | Real JDBC typed records, correction, replay, scope denial, no payload read grant, atomic audit/outbox. |
| typed_restricted_owner | TypedRecordPgIntegrationTest | Repeat the same typed persistence test with a NOINHERIT, NOSUPERUSER, NOBYPASSRLS migration owner. |

A successful runner emits `SYNTHETIC_INTEGRATION_PASSED_NOT_CLINICALLY_AUTHORIZED`; each lane has fresh class reports with positive test counts, zero skips, zero failures/errors and XML checksums. Mere exit code zero is insufficient. Any missing dependency, report, test failure or cleanup failure blocks success. On failure, fix the defect in the same isolated review branch, preserve the evidence, repeat the full gate against an updated exact candidate. Do not change the production gate to obtain a green result.

## Executed in this batch

| Check | Executed / passed |
|---|---:|
| Java typed validation assertions (JDK 21) | 1,912 / 1,912 |
| Java installation policy cases | 105 / 105 |
| Java installation JDBC fixture cases | 15 / 15 |
| Java typed record transaction fixture cases | 39 / 39 |
| Java typed record JDBC fixture cases | 17 / 17 |
| Python registry, schema, generator and integration-contract tests (original design inventory supplied) | 113 / 113 |
| Native Node 22 TypeScript regression tests | 22 / 22 |
| Python runner report/preflight helper tests | 19 / 19 |
| Total local checks | 2,242 / 2,242 |
| Actual PostgreSQL lanes | 0 / 5 |

The original native import error is recorded as a reproduced defect and fixed; final local results contain zero skipped tests. These totals combine different kinds of checks, not independent clinical cases. The runtime preflight and explicit blocked-run test correctly refused execution here. Local JDK is 21, Node is 22, Maven, Docker, PostgreSQL and JDK 25 are absent. Network resolution failed for external package sources. No actual PostgreSQL server, Maven compile, complete repository test, or real clinical authority lease was exercised. New JUnit code and V105 SQL changes require the real integration lanes.

## Open gates and next work

1. Execute all five target integration lanes on the existing development environment; correct every runtime error and check full Maven/Java 25, PostgreSQL 18.6 and Node 24 results. Full application build and independent review remain necessary.
2. Verify non-superuser ownership, M39 fleet placement and direct-SQL restrictions against real PostgreSQL; no safety inference from static checks. M17 issuer commissioning and audit relay coverage must remain exact. V105/V106 deferred deadline checks are defense-in-depth, not revocation-safe distributed authorization or proof of commit-time clinical approval.
3. Connect M01 identity, M04 encounter authority, M33 verified assignment/privileges, M32 consent/privacy, M30 content governance and terminology, and the 186 owner-linked field groups. Resolve the three unbound field groups (P02/P19). The real installation and typed-record authority adapters are uncommissioned; the existing fail-closed implementation remains the only default. Establish safe activation and atomic first-assessment lifecycle before expanding package codes.
4. Complete the shared typed renderer and the 20 workspaces only against approved contracts. Do not claim that installed-inactive definitions constitute usable clinical specialty modules. No new canonical screen count, permission vocabulary, or clinical release status is advanced here.

**Decision:** no new service or clinical feature infrastructure was added in this integration correction. No GitHub push, PR, workflow dispatch, production grants, or clinical activation was performed. This replaces the candidate patch only. The complete test gate, not another local assertion count, is the next required milestone.
