# MEDICURIA M17 — E1c.1 engineering handoff

**Review candidate: typed clinical field engine, not integrated or activated.** Repository pinned to `68424ca21d0c9e152bfa09affe9e057903904999`, unchanged on final connector check. All 40 modules, 261 canonical screens and eight currently registered specialty codes remain unchanged. Twenty review-only package definitions, 60 stages, 381 groups. No source push.

## Delivered

The new compiler checks the exact digest-pinned field inventory and declarative schema; the submission validator enforces identity, revision, explicit missing values, field authority, terminology version and scoped authoritative references. There are 378 structurally supported groups and three explicitly unbound groups. Eighteen synthetic packages (54 stages, 343 fields) passed submission exercises; the two packages with unresolved ownership refuse compilation. No approved clinical definitions. No new process, database table, API route or grant. The new `compileForAdmission` helper must be made mandatory before the installer can be wired; no existing clinical writes are changed.

## Apply once on an isolated review branch

Use this preflight, not an earlier patch. Do not apply historical patches on top of this cumulative patch. If any earlier patch is already present or HEAD changed, reconcile and rebase without discarding work.

```bash
python /path/to/handoff/preflight.py /path/to/medicuria
cd /path/to/medicuria
git switch -c work/m17-e1c1-typed-engine
git apply --check --whitespace=error-all /path/to/handoff/MEDICURIA_M17_E1abc1_Cumulative.patch
git apply --whitespace=error-all /path/to/handoff/MEDICURIA_M17_E1abc1_Cumulative.patch
git diff --check
```

Use `TYPED_CLINICAL_VALIDATION_CONTRACT.md` for ABI, scope, exact unresolved fields, authority adapters, planned persistence and reproducible tests. The complete prior installation and migration instructions are included; execute their opt-in tests only on dedicated fresh synthetic scratch databases, never hospital DBs. The generator emits a readiness inventory, not approved schemas. The three unbound entries must not be removed or disguised as ordinary text.

## Verification

| Executed local suite | Passed |
|---|---:|
| Typed validation / synthetic structural checks | 1,912 |
| Prior install policy / JDBC recording fixture checks | 118 |
| Prior registry / migration generator / projection / static consistency checks | 89 |
| Total newly executed in this batch | 2,119 |

Readiness projection and cumulative patch applicability/reversal were also checked. Evidence is JDK21, Python and bounded local fixture only. Full Java25/Maven/PostgreSQL integration, trusted production authority adapters, field-specific clinical policy, mandatory installer compiler binding, persistence, rendering and clinical approval remain open. Go/TS suites were not rerun. All specialty additions stay inactive. No production claim.

## Next

E1c.2: mandatory typed admission and trusted clinical authority binding, then durable versioned structured records with exact idempotency, scope and correction provenance. Complete full baseline and V104/V105 integration acceptance in parallel, before authorizing any changes to clinical activation. Preserve the current design, codes and records.

---

# MEDICURIA M17 — E1c.1 typed clinical definition and validation boundary

Status: review candidate, isolated structural and authority-policy checks executed. No clinical approval, persistence, or live application wiring. Production release remains DENIED. Repository baseline: 68424ca21d0c9e152bfa09affe9e057903904999. This batch extends E1a/E1b1/E1b2/E1b3; apply the cumulative patch once, not each historical patch. No changes to the live eight-code allowlist, canonical screen inventory, V100–V105, or Issue #71 gate. No additional service process, database table, API route, runtime dependency or permission grant.

## 1. Scope and implementation

- `registers/m17-typed-readiness-v1.json` is generated from the twenty digest-pinned review-only inventories in `registers/m17-package-drafts-v1/`. It contains all 381 field groups in 60 stages, with structural control profiles and individually stated pending clinical/authority requirements. It is not an approved schema library. `tools/m17_typed_readiness.py --check` rejects drift in the generated inventory. The source artifacts remain DESIGN_REVIEW_ONLY / NOT_GRANTED.
- `StrictJson.java`: bounded strict UTF-8 JSON parsing, duplicate-key/trailing-content/invalid-surrogate refusal, depth and node limits, exact keys and types, decimal syntax without exponent notation. No executable expressions, polymorphic deserialization, remote schema imports, third-party dependencies or serialization of clinical data by the parser.
- `TypedDefinition.java`: structural compiler for the initial exact reviewed draft identities, package/version/predecessor, stable field IDs/keys, labels, owner lists, multiplicity and stage identity. Checks the complete field inventory against the pinned draft source digest, compiler ABI, required/allowed states, policy reference and declarative node shape. Definition bytes and review source are bounded. Compiled output is immutable and carries the exact definition SHA-256. `compileForAdmission` cross-checks the earlier installation request identity; it is a callable validation boundary, not yet a mandatory call in the E1b3 installer. It **must** become mandatory before any integration of a real installer. Existing compiled-definition envelope acceptance alone is insufficient.
- `TypedSubmissionValidator.java`: exact package/schema/episode/patient/stage/content revision context; timestamp and correction provenance; explicit missing-data states; field permission before linked-record access; type and length validation; exact terminology system/version, owner module/record kind/record ID/revision/scope/freshness; bounded authority calls and duplicate rejection. Result says VALIDATED_NOT_PERSISTED and is a digest receipt, not a clinical record, reusable authorization, signature, durable command receipt, or clearance. No HTTP endpoint or database write is added.
- `TypedClinicalLocalChecks.java` exercises synthetic structural fixtures in memory. These fixtures use invented TEST codes and an injected positive test-only authority; never install, sign for release, activate or reuse them in real patient care.

## 2. Package and control disposition

All twenty draft packages and sixty stages remain review-only. Structural coverage: 378 groups across 15 implemented control categories, and three unavailable `unbound` groups (a sixteenth declared category whose compilation refuses). Eighteen complete synthetic inventories compile; their 54 stages and 343 groups are exercised through positive and negative submission validation. Pediatrics/neonatology and infectious disease refuse compilation because their field inventories include unbound groups. The entire 378 structural group count includes fields in those two refused packages, not 378 end-to-end submissions. Zero approved clinical definitions and zero newly activated packages.

| Blocker | Exact stable key | Required decision |
|---|---|---|
| General immunization owner | PEDIATRICS_NEONATOLOGY.FOLLOWUP.immunisation | Establish a shared, governed immunization owner, not a duplicate M17 vaccine register |
| Infectious disease reporting | INFECTIOUS_DISEASE.TREATMENT.reporting | Confirm the reporting owner, reporting authority, consent/legal basis, case definitions and acknowledgement contract |
| Reporting outcome | INFECTIOUS_DISEASE.FOLLOWUP.report_status | Bind authoritative report version and status; no local guess or fake successful submission |

After owner decisions and approval, produce a **new reviewed inventory and digest**; do not bypass `unbound` or edit the pinned review files. Initial compiler deliberately accepts only the exact initial inventory revision/predecessor; future revision commissioning must define its own approved inventory-update path.

## 3. Exact proposed ABI and values

Compiled definition (not review draft) has exactly: `schemaVersion`, `purpose`, `packageId`, `packageCode`, `definitionRevision`, `predecessorSha256`, `compilerAbi`, `reviewSourceSha256`, `stages`. `schemaVersion=medicuria.m17.compiled-definition.v1`, `purpose=CLINICAL_DEFINITION`, `compilerAbi=m17-typed-v1`. Each stage contains exactly `id`, `stage`, `fields`; three ordered stages ASSESSMENT, TREATMENT, FOLLOWUP. Every field retains its source id, stableKey, English/French labels, type, ownerModules and multiplicity and adds `required`, `allowedStates`, `policyRef`, `node`. All requiredness, non-KNOWN states and clinically valid shapes must be reviewed at the field level. The compiler does not invent clinical constraints or grant authority from a policy reference string.

The declarative node ABI supports TEXT, DECIMAL, DATE, INSTANT, BOOLEAN, ENUM, CODE, REF, OBJECT, LIST. It bounds nesting, schema size, precision, scale and item counts and prohibits dynamic logic. `CODE` binds exact system and version; approved concept and units/method combinations require the M30/domain policy. `REF` binds permitted modules, record kinds and subject mode; actual record identity and revision must be proven by its owner. Specialty controls include separate eye sides and measures, findings/body maps, follow-up responsibilities, clinical events, dental tooth/surface findings and links to authoritative audiogram/time-series evidence. The readiness register describes structural profiles, not complete individually approved clinical forms. In particular, nested reference modules within composite controls, domain-specific interpretation and clinical requiredness require an exact reviewed owner/field-policy crosswalk. There is no local numeric threshold, scoring algorithm, dosage recommendation, diagnostic calculation or clinical treatment automation.

Submission root contains exactly `commandId`, `episodeRef`, `patientRef`, `packageCode`, `definitionRevision`, `definitionDigest`, `stage`, `expectedContentRevision`, `occurredAt`, `supersedesId`, `correctionReason`, `answers`. Field answers are keyed by source field ID. A KNOWN answer must contain `state` and `value`; allowed non-known answers contain `state` and `reason`, no value. Missing optional field differs from explicit unknown. Never coerce a numeric string to a decimal, convert an unmeasured value to zero, convert an unknown allergy into negative or use text as an attested reference. Corrections name the prior record and reason; actual prior-record scope, content revision, supersession and author must be validated by the owner transaction. Timestamps are explicit offset-bearing ISO date-times. Date-only precision is available only in its declared schema, not silently guessed.

## 4. Authority boundary (not integrated)

`TypedSubmissionValidator.Context` must be created by trusted server infrastructure using verified OIDC identity, cell/facility, active assignment, patient, episode, stage, package code, exact installed definition/revision/digest, current stage content revision and expiry. It must not come from a browser assertion. `Authority.UNCOMMISSIONED` refuses all access. Implement the real adapters only after approved contracts:

| Authority check | Required source/behavior |
|---|---|
| context | M17 authoritative episode and current clinical activation, M33 verified professional assignment/grants, M01 verified identity, M32 applicable privacy/consent, M39 write fence, Issue #71 and clinical approval. Check correct stage, revision, encounter link and temporal/correction policy. |
| field | Exact digest-bound field policy and permission. Reject restricted psychiatry/other sensitive fields before lookup. Field permission applies to values and missing-data reasons. Clinical constraints, combinations, laterality, units and dependencies must be validated here and at owner transaction. |
| code | M30 active exact system/version/concept plus applicable field policy. No invented fallback terminology, reference interval or unit. |
| reference | Authenticated owning service, exact owner module and record kind/revision, patient/episode/facility, current confirmation, proof age, expiry, consent and intended purpose. Preserve V102 owner-attested links; do not replace with trust in UI identifiers. A facility-scoped reference cannot smuggle patient-specific records. |

No positive production adapter exists. The receipt is not durable. Before persistence, revalidate the exact request bytes and authorities within a versioned owner transaction. Recheck current policy and assignment at the moment of commit; handle revocation races, unknown outcomes and retries explicitly. Bind actor/scope/command to request fingerprint, reuse original key on timeout, reject changed bytes with same key, and do not mutate historical signed or narrative records. Add append-only structured records with schema digest and exact clinical owner refs; confirm with a durable server receipt. Establish authoritative read projections, correction lineage, audit/outbox and access isolation before adding routes. Do not treat this local validator as a completed RBAC implementation. Proposed operational bounds (32 KiB submitted UTF-8, 16,384 UTF-16 characters, at most 128 code/ref lookups, proof age bounded by E1b3 policy) require site testing and clinical usability review. Avoid repeated network lookups with a governed bounded owner batch contract, not stale clinical caches.

## 5. Acceptance, performance and execution order

1. Reconcile full exact-head checkout with cumulative patch and inspect all new paths. Keep legacy IDs, forms, database constraints and current availability. Run baseline and V104/V105 real PostgreSQL 18.6 scratch migration/integration tests from prior contracts, with Java25/Maven and actual restricted roles, before progressing to application integration. Do not run scratch tests on a hospital database.
2. E1c.1 tests: run the readiness projection check and local Java suites. These use Java21 in this environment, not repository Java25 release qualification. The exact draft inventories and 18 synthetic complete schemas are fixtures only; 1,912 executed assertions, no approved package output. 207 inherited local checks were rerun (103 install policy, 15 JDBC fixture, 19 registry, 21 migration generator, 36 definition projection, 13 static contract). See per-suite logs; no Go/TS compatibility or CLI smoke rerun is claimed for this batch.
3. E1c.2: make compileForAdmission mandatory in the real install boundary; validate every exact field schema against approved clinical policy and owner record kinds, no synthetic/test authority reachable from deployed code; connect current authority ports. Add server-side typed write/read/correction/status-lookup lifecycle; independently verify concurrency, full scoped grants and all failure modes. Design migration for clinical persistence only after authority and existing V104/V105 gates pass. Expand package allowlists only after explicit versioned activation governance. No direct SQL insertion from UI or clinician credential.
4. E2: shared React renderer and all twenty role workspaces. EN/FR, dark/light, responsive, accessible, persistent patient context and explicit unknown/error/denied/stale/unknown-outcome behavior. Avoid new services or fetching inactive specialty data. Measure installation size, idle memory and general dashboard latency/JS growth against pinned baseline; all performance limits are still proposed, not measured.
5. E3/E4: restricted records, ophthalmology/ENT instruments, dialysis, oncology, maternity and rehabilitation dedicated workflows plus owner-domain integration. No duplicate authoritative prescriptions, lab/imaging results, clinical observations, billing, immunization or reporting.
6. E5: full end-to-end, approved clinical content, clinical reviewer evidence, site qualification and production authorization. Issue #71 remains closed to production use until explicit approval; never auto-enable a specialty because its schema validates.

## 6. Reproducible local test commands

Run from the patched repository root (with original spec available outside repo for previous projection checks):

```bash
python tools/m17_typed_readiness.py --check
BUILD=$(mktemp -d)
SRC=services/specialty-core/src
javac -d "$BUILD" "$SRC"/main/java/org/medicuria/specialty/install/*.java \
  "$SRC"/test/java/org/medicuria/specialty/install/TypedClinicalLocalChecks.java \
  "$SRC"/test/java/org/medicuria/specialty/install/PackageInstallerLocalChecks.java \
  "$SRC"/test/java/org/medicuria/specialty/install/JdbcInstallationLocalChecks.java
java -cp "$BUILD" org.medicuria.specialty.install.TypedClinicalLocalChecks registers/m17-package-drafts-v1
java -cp "$BUILD" org.medicuria.specialty.install.PackageInstallerLocalChecks registers/m17-package-drafts-v1
java -cp "$BUILD" org.medicuria.specialty.install.JdbcInstallationLocalChecks
python tests/test_m17_registry_e1a.py
python tests/test_m17_definition_migration_e1b.py
MEDICURIA_M17_DESIGN_SPEC=/approved/MEDICURIA_M17_Specialty_Framework_v1.0.json python tests/test_m17_commissioning_e1b2.py
python tests/test_m17_install_contract_e1b3.py
```

The local environment has JDK21, no Maven/PostgreSQL server/driver integration or qualified live facility. These commands are executed on a bounded patch fixture, not a complete checkout. No GitHub writes. All previous migration, signing, RBAC, clinical and deployment acceptance gates remain open. Do not infer production readiness from local assertions. The new code is a structural engine and explicit refusal policy, not an implemented 20-specialty clinical system.
