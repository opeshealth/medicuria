# MEDICURIA M17 — E1b1 version-pinned legacy definitions

**Review candidate only.** No commit, merge, migration, deployment, clinical acceptance or new package activation has been performed on the connected repository.

Audited main: [`1b8aae18aba1b5a52712b8f2a831b896063d58cf`](https://github.com/opeshealth/medicuria/commit/1b8aae18aba1b5a52712b8f2a831b896063d58cf). One commit ahead of the original E1a baseline; the diff concerns OHN certificate alert handling, not M17. The E1a manifest was not present in main. The cumulative patch contains E1a plus the additive E1b1 change. The dedicated M17 Specialty Framework v1.0 and overall design v2.4 remain applicable; this package does not supersede the clinical design or expand production scope.

## Deliverables and invariant

- `MEDICURIA_M17_E1ab_Cumulative.patch`: E1a registry extraction plus five E1b files. Use this on the exact pristine audited HEAD, not both patches together.
- `MEDICURIA_M17_E1b_Definitions.patch`: incremental diff for review only; use after E1a only after rebasing and validating the exact predecessor.
- `registers/m17-legacy-definitions-v1.json`: eight deterministic legacy definitions, bilingual labels, stable stage IDs, canonical UTF-8 manifest bytes and SHA-256. The 12 reserved packages remain metadata-only in the E1a registry.
- `services/specialty-core/db/migration/V104__m17_legacy_definition_revision.sql`: additive migration. Adds one non-PHI read-only definition table and revision 1 to existing package activation, pathway and episode records. Adds scoped composite pathway FK. Existing assessment version derives from the immutable episode link. No row UPDATE/backfill, no edits to V100–V103, no clinical activation, no new routes or processes. Old code continues writing revision 1 through defaults.
- `tools/m17_definition_migration.py`: deterministic generation and drift check, refuses to overwrite an existing changed migration. Never regenerate a deployed migration; use new versioned migrations instead.
- `tests/test_m17_definition_migration_e1b.py`: 21 offline tests. `SpecialtyDefinitionMigrationPgTest.java`: opt-in populated upgrade test, not executed here.

## Authority and risk boundary

This establishes version identity for the **legacy narrative format only**, not approved structured clinical definitions. SHA-256 is integrity evidence, not a signature or clinical approval. Actual signed release-package trust must reuse the existing approved distribution and commissioning trust roots; do not invent a new trust root or sign with a test key in production. Existing M17 Issue #71 gate, verified facility activation, pathway approval, patient authorization, owner-attested links, outbox, immutable assessments and M39 fencing remain in force. The migration adds a `FORCE ROW LEVEL SECURITY` table with SELECT-only runtime policy for shared non-patient metadata and invokes the existing fence coverage helper. Verify backup/restore identity and grants for this table before applying beyond a scratch environment. Legacy records are not reclassified as conforming to a typed schema. Unknown or mismatched old pathways cause transaction failure; no silent data repair.

Version 1 is intentionally the only allowed installed definition revision in this patch. New packages and revision 2 are not enabled by editing the registry. E1b2 must implement reviewed signed definition installation, immutable episode pins and upgrade/retirement policy with release evidence. E1c must then implement typed records, authorization and retry recovery. Do not relax the old constraints merely to admit new codes.

## Integration instructions (review branch, disposable environment only)

Extract this archive outside the repository. First perform full E0 baseline testing on the untouched pinned checkout, using a **disposable synthetic PostgreSQL 18.6** cluster and project JDK25/Maven toolchain. Existing M17 tests may drop schemas. Never point them at hospital or shared databases. Preflight is read-only and refuses dirty or mismatched checkouts.

```bash
python /path/to/handoff/preflight.py /path/to/medicuria
cd /path/to/medicuria
git switch -c work/m17-e1ab-definition-foundation
git apply --check --whitespace=error-all /path/to/handoff/MEDICURIA_M17_E1ab_Cumulative.patch
git apply --whitespace=error-all /path/to/handoff/MEDICURIA_M17_E1ab_Cumulative.patch
python tools/m17_registry.py --check
python tools/m17_definition_migration.py --check
python tests/test_m17_registry_e1a.py
python tests/test_m17_definition_migration_e1b.py
git diff --check
```

### Database qualification

1. Inspect real migrator, role grants, schema inventory, backup/restore and cell-placement state; snapshot only synthetic original records and migration checksums. Verify actual production migrations run under approved authority; V104 uses bounded lock and statement timeouts. Reject drift or an inconsistent historical pathway; do not disable guards.
2. Use a dedicated empty disposable cluster and a database named `medicuria_m17_e1b_<runid>`. Provision the restricted `medicuria_specialty_runtime` login with its test password. Inject existing `MEDICURIA_M17_TEST_JDBC_URL`, `MEDICURIA_M17_TEST_ADMIN_USER`, `MEDICURIA_M17_TEST_ADMIN_PASSWORD` and new `MEDICURIA_M17_TEST_RUNTIME_PASSWORD` through the test environment; don't paste credentials into commands or logs. The upgrade test requires a scratch superuser to compare FORCE-RLS snapshots and refuses an existing specialty/fence schema. The test creates only synthetic records and does not drop the scratch DB. Run it **alone**, not concurrently with existing schema-resetting tests:

```bash
cd services/specialty-core
MEDICURIA_M17_E1B_UPGRADE_TEST=1 mvn -Dtest=SpecialtyDefinitionMigrationPgTest test
```

3. The upgrade test applies V100–V103, configures all eight packages via actual store methods, seeds legacy episodes, assessments and follow-ups, applies V104 and checks preservation of original row values, hash validity, version 1 links, DB immutability, reserved-code denial, scope rejection, idempotent reenrollment and fence coverage. Its other clinical link tables are empty in this specific fixture; rerun the existing populated owner-proof tests separately. Record actual pass/fail/skip counts and test output.
4. Run the existing full M17 Java25/PostgreSQL regression suite before/after changes on separate dedicated scratch databases using the repo's test setup and `MEDICURIA_M17_PG_TEST=1`. Include real signed JWTs, BFF, owner-attested links, schema compatibility, role restrictions and no unauthorized activation. Explicitly verify the existing test suite's synthetic role password convention. Do not mix the upgrade test DB with schema-resetting suites.
5. Exercise direct DB negative paths, malformed legacy package/pathway references, migration lock contention, complete rollback on failing constraints, M39 fenced and stale-epoch writes, backup restore into the exact same V104 schema, encrypted backups and independent verification. If restoration seeds duplicate immutable metadata, stop and reconcile the restore contract rather than dropping integrity guards. Test rollback to previous application binary against migrated schema; do not drop definition columns or delete committed clinical records as a rollback shortcut.
6. No production deployment, new feature gate, automatic CI activation or push to main. Submit a review branch only after actual evidence, with the original eight preserved. If E1a or V104 already exists, compare and integrate rather than reapply.

## Executed evidence and remaining gates

| Check | Result | Scope |
|---|---:|---|
| E1a registry Python tests | 19/19 | Executed offline |
| E1b generator/static migration tests | 21/21 | Executed offline; not SQL execution |
| Original versus patched TypeScript proxy | 221/221 | Exact original blob and locally compiled patch |
| Java registry smoke | 14/14 | Standalone class under local JDK21 |
| Cumulative patch | Passed | Bounded fixture, not full checkout |
| Full integrated upgrade, PostgreSQL 18.6 | NOT RUN | Dedicated test included |
| Full Java25 Maven baseline/post-change suite | NOT RUN | Required |

**Total local tests/assertions: 275/275.** Full PostgreSQL/Maven integration is unavailable in this environment. The new Java integration test has not been compiled against the full project dependencies. The migration is therefore a review candidate, not a verified database change. No code has been pushed. Main still has eight installed specialty identities; the additional 12 are reserved only.

## Next work

E1b2: signed package definition commissioning and schema/version upgrade architecture, including real migration and backup/restore acceptance. E1c: exact typed assessment contracts, stable field IDs, record-level specialty scope, stable idempotency keys, and reliable context changes. Only after those pass should E2/E3/E4 introduce actual specialty clinical forms and procedure workflows. Do not mark E1b or M17 finished until the runtime evidence passes. Continue from this cumulative patch without duplicating earlier work.
