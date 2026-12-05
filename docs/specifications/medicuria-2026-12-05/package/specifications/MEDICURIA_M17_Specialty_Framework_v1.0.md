# MEDICURIA — M17 configurable specialty framework

**ID:** MEDICURIA-M17-SPECIALTY-FRAMEWORK-001 · **Version:** 1.0.0 · **Status:** proposed, no production authorization.

**Repository:** [5a454d1ac0ef5dc85980b9124b826138981d9a9a](https://github.com/opeshealth/medicuria/commit/5a454d1ac0ef5dc85980b9124b826138981d9a9a). Parent: master UI/UX v2.3. Scope: M17 only, plus source drift notice.

Implement only after approved scope and engineering assignment. Fable can design synthetic prototypes now; do not activate new routes, alter privileges, supply medical rules, issue legal documents or modify clinical records. Preserve and extend existing M17; reconcile any concurrent work first.

## 1. Scope decision and completion boundary

40 existing modules, 261 existing canonical screens, 8 existing M17 packages / 28 canonical M17 screens. Preserve them. Add 12 proposed packages / 36 proposed screen variants; 20 package variants, 60 stage contracts, 64 M17 and 297 platform screens only if scope changes approved. No new process or database per specialty. Existing production status remains DENIED.

### Validation summary

| Metric | Value |
|---|---:|
| canonical modules preserved | 40 |
| canonical screens preserved | 261 |
| existing m17 packages | 8 |
| existing m17 package screens preserved | 24 |
| existing m17 shared screens preserved | 4 |
| proposed new packages | 12 |
| proposed new screen ids | 36 |
| candidate total screens if approved | 297 |
| candidate m17 screens if approved | 64 |
| package workspace variants | 20 |
| stage contracts | 60 |
| typed field group contracts | 381 |
| field control types | 16 |
| existing api route contracts | 17 |
| source findings | 14 |
| planned tests | 150 |
| runtime tests executed | 0 |
| new canonical ids committed | 0 |
| invalid references | 0 |
| duplicate field keys | 0 |
| role grants changed | 0 |

STATIC_ARTIFACT_CHECKS_PASS; source implementation, clinical protocols, real authorization, API integration and runtime acceptance remain OPEN

## 2. Source evidence and discrepancies

- **SRC01** [services/specialty-core/src/main/java/org/medicuria/specialty/SpecialtyStore.java](https://github.com/opeshealth/medicuria/blob/5a454d1ac0ef5dc85980b9124b826138981d9a9a/services/specialty-core/src/main/java/org/medicuria/specialty/SpecialtyStore.java) · blob `ffe37c92cf685369a4167c5fcca373c68b02364c` — Eight-code Java allowlist; permission guards, append-only clinical assessments, lifecycle, commands, scoped transactions, owner proof status. Record-level scope and revision enforcement must be proven independently.
- **SRC02** [services/specialty-core/src/main/java/org/medicuria/specialty/SpecialtyApi.java](https://github.com/opeshealth/medicuria/blob/5a454d1ac0ef5dc85980b9124b826138981d9a9a/services/specialty-core/src/main/java/org/medicuria/specialty/SpecialtyApi.java) · blob `3db7e1138c4f3969af1bd324814eee6205e32cda` — Existing read and write routes and DTOs; do not invent endpoints as available.
- **SRC03** [apps/web/lib/specialty/package-screens.ts](https://github.com/opeshealth/medicuria/blob/5a454d1ac0ef5dc85980b9124b826138981d9a9a/apps/web/lib/specialty/package-screens.ts) · blob `4f74ff3a98d1f678315b4c149ee44ef7a82fba5b` — Eight packages with 24 variant screens; composeRecord serializes translated narrative text.
- **SRC04** [apps/web/components/specialty/SpecialtyPackageScreen.tsx](https://github.com/opeshealth/medicuria/blob/5a454d1ac0ef5dc85980b9124b826138981d9a9a/apps/web/components/specialty/SpecialtyPackageScreen.tsx) · blob `0c5a972d0ae1e8a7f3d77029267056e7dbe42f51` — Package list, selected episode, narrative textareas and follow-up controls; wrong-context draft/request race tests required.
- **SRC05** [apps/web/components/specialty/SpecialtyWorkbench.tsx](https://github.com/opeshealth/medicuria/blob/5a454d1ac0ef5dc85980b9124b826138981d9a9a/apps/web/components/specialty/SpecialtyWorkbench.tsx) · blob `cf98c4bc18dddc6972f9bb233219700882be6e13` — Shared four screens; activation/pathway approvals and episode actions.
- **SRC06** [apps/web/lib/specialty/proxy-policy.ts](https://github.com/opeshealth/medicuria/blob/5a454d1ac0ef5dc85980b9124b826138981d9a9a/apps/web/lib/specialty/proxy-policy.ts) · blob `3af68c1ceede9a5c5de853cbdd6c0a5644f99b` — Explicit BFF routes, eight-code query filter, list cap 100.
- **SRC07** [apps/web/app/api/specialty/proxy/[...segments]/route.ts](https://github.com/opeshealth/medicuria/blob/5a454d1ac0ef5dc85980b9124b826138981d9a9a/apps/web/app/api/specialty/proxy/%5B...segments%5D/route.ts) · blob `69c96bbe82c2002e3372166a8f7f94b4156e0b29` — Gate, token exchange, HTTPS, CSRF, no-store, limits: 32,768 JS body characters/declared length, 1,048,576 response characters, 9s abort timeout.
- **SRC08** [apps/web/lib/specialty/client.ts](https://github.com/opeshealth/medicuria/blob/5a454d1ac0ef5dc85980b9124b826138981d9a9a/apps/web/lib/specialty/client.ts) · blob `4a56abc568b7e854c4911247c574b7647d9a8a88` — Fresh idempotency key generated per POST invocation; needs persistent attempt identity for ambiguous responses.
- **SRC09** [services/specialty-core/db/migration/V100__m17_specialty_episode_core.sql](https://github.com/opeshealth/medicuria/blob/5a454d1ac0ef5dc85980b9124b826138981d9a9a/services/specialty-core/db/migration/V100__m17_specialty_episode_core.sql) · blob `4785dea8de8f4bb61c29b6366de7b16264a8b177` — Eight-code CHECK, varchar(24), immutable history, same-episode supersession trigger.
- **SRC10** [services/specialty-core/db/migration/V101__m17_specialty_configuration_followups_links.sql](https://github.com/opeshealth/medicuria/blob/5a454d1ac0ef5dc85980b9124b826138981d9a9a/services/specialty-core/db/migration/V101__m17_specialty_configuration_followups_links.sql) · blob `65b676ef2a9ceac74402ad68bb435c22c0701e2d` — Activation eight-code CHECK, unique facility/package, scoped FKs, follow-up transitions and RLS grants.
- **SRC11** [services/specialty-core/db/migration/V102__m17_owner_attested_links.sql](https://github.com/opeshealth/medicuria/blob/5a454d1ac0ef5dc85980b9124b826138981d9a9a/services/specialty-core/db/migration/V102__m17_owner_attested_links.sql) · blob `45c2712d0e5634ad0f638d2861601be21a9db9d9` — Independent owner correlation issuers, immutable proof revisions, five-minute max proof lifetime, same-patient and episode proof, one referral enrollment.
- **SRC12** [services/specialty-core/db/migration/V103__m39_cell_write_fence.sql](https://github.com/opeshealth/medicuria/blob/5a454d1ac0ef5dc85980b9124b826138981d9a9a/services/specialty-core/db/migration/V103__m39_cell_write_fence.sql) · blob `7b1c010de91fd1192034b8a8d054a12c849a2d2e` — M39 write fence; migrations must extend fence coverage to every new mutable table.
- **SRC13** [services/specialty-core/src/main/java/org/medicuria/specialty/SpecialtyApplication.java](https://github.com/opeshealth/medicuria/blob/5a454d1ac0ef5dc85980b9124b826138981d9a9a/services/specialty-core/src/main/java/org/medicuria/specialty/SpecialtyApplication.java) · blob `1e3498410e1eb730e84295a094e58ba46326dced` — Ten existing m17 permission strings and JWT scope contract.
- **SRC14** [services/specialty-core/src/main/java/org/medicuria/specialty/Issue71ModuleGateFilter.java](https://github.com/opeshealth/medicuria/blob/5a454d1ac0ef5dc85980b9124b826138981d9a9a/services/specialty-core/src/main/java/org/medicuria/specialty/Issue71ModuleGateFilter.java) · blob `9514c30cf525945d97c7aad0594eb707db8c0039` — M17 dark-by-default clinical gate, independent review required.
- **SRC15** [apps/web/app/workforce/clinical/[screenId]/page.tsx](https://github.com/opeshealth/medicuria/blob/5a454d1ac0ef5dc85980b9124b826138981d9a9a/apps/web/app/workforce/clinical/%5BscreenId%5D/page.tsx) · blob `21e7871f4afbfa3f72d998fae9b8e41f6a316553` — Canonical route dispatcher asserts exactly 261 screens; update only in approved scope change.
- **SRC16** [registers/canonical-screens.json](https://github.com/opeshealth/medicuria/blob/5a454d1ac0ef5dc85980b9124b826138981d9a9a/registers/canonical-screens.json) · blob `8b37878b4d3d7b6198fa49f5b560e6760e282c62` — 261 canonical screens, 28 M17 screens.
- **SRC17** [registers/acceptance/platform.json](https://github.com/opeshealth/medicuria/blob/5a454d1ac0ef5dc85980b9124b826138981d9a9a/registers/acceptance/platform.json) · blob `acdd8b25c5bcf3004711a34889dfe655c2affbe6` — Hospital production release DENIED.

| ID | Priority | Finding | Required correction | Evidence |
|---|---|---|---|---|
| M17-F01 | P0 | Eight codes repeated in Java/BFF/DB | Replace closed duplicated enum with generated, signed installed manifest and controlled database package definitions; do not accept arbitrary user codes. | SRC01, SRC06, SRC09, SRC10 |
| M17-F02 | P0 | Current translated narrative payload loses structured data and language-independent field identity | Typed, versioned field definitions, clinician review, preserve old narrative as immutable legacy view; no lossy parsing. | SRC03, SRC04, SRC01 |
| M17-F03 | P0 | Client creates new idempotency key per POST | Persist command attempt key and hash within approved scope; lookup/replay same exact command on unknown outcome; do not mint a new key until authoritative result/explicit new intent. | SRC08, SRC01 |
| M17-F04 | P0 | Module permission and facility scope alone do not prove per-patient, package, action and field authority | Enforce server role assignment, care scope, privilege and privacy on every read/write/link/export; denied response does not leak existence. | SRC01, SRC05, SRC13 |
| M17-F05 | P0 | Existing episode selection and asynchronous detail refresh need stale-response and draft isolation tests | Atomic context keys, abort and generation fence, verify selected record/package, clear previous subject on change; preserve draft securely only for same context. | SRC04, SRC05 |
| M17-F06 | P0 | Existing episode version and content revisions have different semantics | Keep lifecycle revision immutable semantics; add independently versioned clinical content/session head and concurrency checks. Never reuse transition version as assessment revision. | SRC01, SRC09 |
| M17-F07 | P0 | Clinical owner correlation exists; link does not establish clinical action or review | Use owner proof, maintain HISTORICAL/CONFIRMED/WITHDRAWN; verify current revision, same patient and episode; clinical review is separate durable owner responsibility. | SRC11, SRC01 |
| M17-F08 | P0 | Configuration suspension and pathway retirement behavior for ongoing episodes not fully established | Pin version at enrollment; explicit safe continuation/hold, reviewed migration; no retroactive rewrite or abandonment; block new unauthorized enrollment. | SRC01, SRC10 |
| M17-F09 | P0 | Existing generic form and follow-up do not implement dialysis/cycle/labour workflows | Add bounded session coordination only where justified; use owner domain APIs; no new medication, device or imaging system. | SRC03, SRC04, SRC01 |
| M17-F10 | P0 | Clinical release denied and package/pathway content ships unapproved | Keep Issue #71 and independent release gates; signed content, local clinical privileges and review; separate synthetic design from clinical use. | SRC14, SRC17, SRC01 |
| M17-F11 | P1 | List cap 100, full detail includes unbounded child lists | Cursor pagination, lazy section reads, count provenance, source time, measured performance; preserve original 100 maximum until approved. | SRC01, SRC06, SRC07 |
| M17-F12 | P0 | Route inventory asserted at 261; candidate IDs cannot become active via prototype alone | Approval + atomic registry/route/schema/test/permission migration; preserve all existing IDs; verify 297 only after merge of accepted scope. | SRC15, SRC16 |
| M17-F13 | P0 | Existing 24-character package column and immutable checks constrain migration | Add package/version tables and tested foreign keys, RLS, fence, role grants; do not edit historic migration or remove immutability. Candidate codes fit existing length but schema needs controlled definitions. | SRC09, SRC10, SRC12 |
| M17-F14 | P0 | Follow-up COMPLETED/MISSED and episode closure need distinct clinical responsibility | Explicit named owner and reassignment; unresolved results, linked referral and nursing tasks cannot disappear at close; no UI-side bypass. | SRC01, SRC02 |

## 3. Architecture and implementation contract

- Reuse specialty-core Java/Spring Boot, its existing PostgreSQL schema and BFF. Keep 40 hospital modules. Use immutable installed manifests and reusable React/Next renderer with package-specific lazy component slots. Do not deploy 12 new services, databases, jobs, authentication realms or chart systems.
- Use a finite, signed package registry distributed with the approved release; new package code is a controlled release, not free-text facility configuration. A new package cannot activate from a JSON upload or arbitrary script. No runtime eval or third-party network executable content.
- Existing 8 codes/24 pages stay unchanged in the canonical inventory. New P09–P20 supply 36 proposed variant IDs. Shared four pages remain. If all proposed additions accepted: M17 64 screens (4+60), platform 297 (261+36), no extra module. Extra session/configuration states are panels in shared screens or stages, not extra canonical routes. Any distinct new route requires independent scope decision.
- No runtime use of package-specific clinical value thresholds, dose/risk algorithms, recommended regimen, normal range or automated triage until locally approved and separately validated. Clinical decisions and records remain clinician-owned; clinical values from their authoritative modules.
- One manifest/version per approved package, one facility activation revision pointer, exact approved pathway/version and schema digest pinned per episode. Use immutable content revisions, no rewrite of existing records or implicit migration on edit. Suspend new writes where clinically necessary while preserving safe read and handover of existing care.
- Use existing M01 identity, M04 encounter, M05 note, M06 observations, M07 allergy, M08 prescription, M09 MAR, M10 care, M11 lab, M12 imaging, M13 dispensing, M14 procedures, M15 transfusion, M16 referral, M19 billing, M23 devices/assets, M30 content, M31 documents, M32 consent, M33 identity, M34 audit, M36 gateway, M37 notifications, M38 offline, M39 fencing, M40 recovery. M17 only owns specialty-specific episode, authored findings and approved coordination. New typed refs require owner proof/approved binding; do not treat module as evidence of supported exact operation.

### Proposed data entities (additive migration only)

**installed_package_definition** — installed release. Keys: package_code, definition_revision. Fields: stable package ID; en/fr names; version; schema digest; approved release manifest signature; allowed renderer component keys; minimum compatible engine revision; content source/licence; review reference. Invariants: immutable once installed; foreign key target for approved versions; cannot be authored by ordinary hospital administrator.

**facility_package_revision_activation** — cell + facility. Keys: package_code, definition_revision, activation_revision. Fields: proposal ID; state; approved protocol/version; proposer; independent approver; effective time; clinical acceptance evidence; allowed service/department and privilege scope. Invariants: one active version per facility/package for new enrollment; no arbitrary package identity; approval and suspension auditable.

**existing episodes (additive pins)** — cell + facility + patient. Keys: existing episode_id. Fields: package code; definition revision; pathway_id; schema digest; linked encounter reference verified by owner; responsible clinician/team; clinical content head revision separate from lifecycle version. Invariants: preserve existing ID and package code; do not change historic pathway/assessment payload; legacy records explicitly legacy_untyped; no automatic synthetic values; new typed episode pin required before clinical writes.

**existing assessments (additive typed envelope or versioned child)** — cell + facility + episode. Keys: existing assessment_id / new revision id. Fields: schema reference/version/digest; stable field-key answers; source references and revisions; actor; occurredAt; recordedAt; correction reason; supersedes id; content hash. Invariants: append-only; same episode supersession; no fork silently replaces reviewed value; no duplicated owner value; typed answers validated server-side.

**specialty coordination session (only when approved)** — cell + facility + patient + episode. Keys: session_id, session_version. Fields: kind; approved workflow version; appointment/ref owner; signed plan evidence; readiness evidence; actual times/outcome; interruption/hold reason; responsible clinician/team; owner links; handover evidence. Invariants: unique command and session intent; no autonomous clinical execution; owner event proves medication/procedure delivery; approved session-specific transition rules.

**follow-up/review ownership (extension)** — cell + facility + episode + source revision. Keys: task_id. Fields: source record/version; responsible actor/team; deadline and rule source; state; handover acceptance; review evidence; resolved or superseded by. Invariants: review is not delivery receipt; pending clinical obligation persists after encounter closure; reassigned by authorized owner; no duplicate result work.

### Migration and compatibility sequence

1. Pin current HEAD and inspect actual main, existing branches and pending PRs. Preserve work already built; do not run GitHub Actions without authorization. Snapshot current 8 code definitions, facility activations, approved pathways, episode IDs, assessments, audit/outbox, links, roles and version counts in isolated synthetic database.
2. Add a new migration after actual current migration head. Never edit V100–V103. Seed only immutable definitions for the existing eight; label legacy content untyped and maintain read paths. Backfill immutable definition pointers using verifiable package identity, no inferred clinical data; if mapping uncertain stop and quarantine record for review.
3. Migrate closed CHECK constraints only after seeded definition FKs and equivalent restrictions pass, including package activations and pathways. Maintain scope constraints, composite FKs, FORCE RLS restricted roles, independent issuers, existing version and immutable triggers; extend M39 fence coverage for all mutable additions. Add rollback-safe expand/contract with compatibility tests.
4. Generate Java/BFF/client manifest and screen registry contracts from signed installed registry; runtime facility activation never bypasses release gate. Preserve exact eight package codes. Reject unknown/uninstalled/unapproved code everywhere. Candidate new 36 route entries behind scope-change record, package activation and authorization; update 261 assertions and all dependent registers atomically when approved.
5. Add strict typed DTO/version handling in existing service; preserve legacy read and supported write paths only under reviewed policy. Avoid breaking existing clients: explicitly version contract if necessary; never silently drop unknown fields. Add safe retry status with same idempotency key, canonical hash, race tests, version/payload validation, owner attestations, actual OpenAPI/BFF parity.
6. Add new manifests P09–P20 in gated synthetic build, test existing eight against snapshot, activate only approved test facility using synthetic issuer. No real authorization reference or clinical content from fixture. Upgrade existing episodes only on reviewed explicit migration; keep original content renderer available for read.
7. Run exact-head release/rollback rehearsal, performance comparison, failure cases and clinical owner review. If failed, leave packages inactive and old read/history intact; no destructive rollback of committed clinical records. Recheck and retain old owner contracts.

### Existing episode lifecycle

REGISTERED → ASSESSED → TREATMENT_FOLLOWUP → CLOSED; REGISTERED → CANCELLED. Later assessments append and do not necessarily increment lifecycle version. Current follow-ups SCHEDULED -> COMPLETED|MISSED. Do not add new lifecycle states by UI; use separate session/worklist projections and reviewed schema changes.

### Proposed separate coordination-session lifecycle

This is a candidate coordination model, not a clinical protocol or universal requirement for every specialty. Paused treatment and actual medication administration remain owner facts.

- PLANNED -> READINESS_REVIEW only after verified patient/episode/plan
- READINESS_REVIEW -> READY only after required checks and eligible authorized reviewer
- READY -> IN_PROGRESS only confirmed start with same-version actual plan and station
- IN_PROGRESS -> ON_HOLD/INTERRUPTED with reason, actual time and assigned escalation
- ON_HOLD -> READINESS_REVIEW, never automatic resume
- IN_PROGRESS -> COMPLETED only after owner-confirmed actual events and independent review where required
- PLANNED/READY -> CANCELLED only reviewed cancellation
- Uncertain mutating outcome -> RECONCILIATION_REQUIRED presentation with command reference; do not change persisted state without authoritative confirmation

### Proposed typed write envelope

```json
{
  "status": "PROPOSED_STRICT_DTO; not accepted existing API",
  "fields": {
    "schemaId": "immutable approved ID",
    "schemaVersion": "positive revision",
    "schemaDigest": "sha256 of exact installed schema",
    "episodeRef": "verified UUID",
    "expectedContentRevision": "authoritative current revision",
    "kindCode": "approved stage code",
    "answers": "object keyed by exact stable field IDs; typed known/unknown values and provenance",
    "ownerEvidenceRefs": "validated record references; no raw duplicated values",
    "supersedesId": "optional same-episode current revision; reason when applicable",
    "occurredAt": "actual time/precision; server records receipt and actor",
    "reviewRef": "reviewed authority where required"
  },
  "wire_limits": "Respect current 16,384 Java character assessment and 32,768 BFF request bounds. No silent truncation, compressed hidden payload or arbitrary huge JSON. If fieldsets exceed current supported limits, use separately approved bounded owner/session/section records, versioned schema and reviewed endpoint limits. Media through owner M31/M12 only."
}
```

One verified assignment context (opaque server scope id, actor, facility, cell, active role, package, service/department, care relationship and privilege). Each read/write/export/search rechecks assignment and record/field restrictions, active package and approved content, version, command and audit. Existing ten m17 permissions remain ceiling, not newly granted. Add granular checks through reviewed policy; hospital settings editor proposes, independent clinician/content approver approves clinical content, independent settings approver reviews activation, security admin manages grants, platform admin operates infrastructure without clinical access. Neither role profile nor menu grants privilege. Break-glass only through reviewed policy and audit; no specialty bypass.

## 4. Exact current API contract inventory

All entries are source-confirmed paths, not live production authorization. Preserve existing contract semantics; typed fields, pagination, stronger scope, responsibility and version extensions require approved engineering. POST requires a stable UUID idempotency key, same-origin CSRF and verified token; request bounds remain enforced.

### A01 — GET `/api/specialty/proxy/list`

Upstream `/api/v1/specialty/episodes` · existing permission `m17:read`.

```json
{
  "limit": "integer 1..100; default 25",
  "status": "existing status enum optional",
  "package": "existing eight codes until approved registry migration",
  "followupDue": "true optional"
}
```

Present capped counts and verified assignments; cursor pagination, package/care scope and owner filter require engineering.

### A02 — GET `/api/specialty/proxy/detail/{uuid}`

Upstream `/api/v1/specialty/episodes/{uuid}` · existing permission `m17:read`.

```json
{}
```

Current response contains episode, assessments, followups, orderLinks; bound sublist pagination proposed, no cache, wrong patient refused.

### A03 — GET `/api/specialty/proxy/history/{uuid}`

Upstream `/api/v1/specialty/episodes/{uuid}/history` · existing permission `m17:read`.

```json
{
  "limit": "integer 1..100"
}
```

Immutable transition history.

### A04 — POST `/api/specialty/proxy/enrol`

Upstream `/api/v1/specialty/episodes` · existing permission `m17:enrol`.

```json
{
  "patientRef": "UUID required",
  "packageCode": "existing allowlist",
  "pathwayId": "UUID required",
  "referralRef": "UUID optional; owner proof",
  "responsibleClinician": "UUID required",
  "teamNote": "optional <=240 characters",
  "episodeStart": "ISO date required"
}
```

Patient verification, activation and approved pathway already checked; add assignment verification, schema revision pin, duplicate episode policy, owner scope.

### A05 — POST `/api/specialty/proxy/assess/{uuid}`

Upstream `/api/v1/specialty/episodes/{uuid}/assessments` · existing permission `m17:assess`.

```json
{
  "kindCode": "stable code",
  "content": "object (1..64 top-level keys; serialized <=16384 Java characters)",
  "supersedesId": "optional UUID same episode"
}
```

Current narrative content.text; typed envelope and expected clinical-content revision proposed; do not silently send new fields to old endpoint. First existing assessment moves REGISTERED to ASSESSED; later records append. DB trigger preserves same episode.

### A06 — POST `/api/specialty/proxy/start/{uuid}`

Upstream `/api/v1/specialty/episodes/{uuid}/start-treatment` · existing permission `m17:advance`.

```json
{
  "expectedVersion": "positive integer"
}
```

ASSESSED -> TREATMENT_FOLLOWUP only. Clinical readiness must be an independently validated extension.

### A07 — POST `/api/specialty/proxy/followup/{uuid}`

Upstream `/api/v1/specialty/episodes/{uuid}/followups` · existing permission `m17:followup`.

```json
{
  "dueOn": "ISO date >= episodeStart",
  "purposeCode": "stable code"
}
```

Current DTO lacks explicit owner; extend only with reviewed contract; completed/missed status not clinical review.

### A08 — POST `/api/specialty/proxy/resolve/{uuid}`

Upstream `/api/v1/specialty/followups/{uuid}/resolve` · existing permission `m17:followup`.

```json
{
  "result": "COMPLETED or MISSED"
}
```

Only scheduled follow-up; no automatic episode closure; explicit responsible follow-up review after missed visit.

### A09 — POST `/api/specialty/proxy/link/{uuid}`

Upstream `/api/v1/specialty/episodes/{uuid}/order-links` · existing permission `m17:link`.

```json
{
  "linkKind": "ORDER|RESULT|REFERRAL",
  "ownerModule": "Mxx, not M17",
  "externalRef": "UUID"
}
```

V102 owner-attested current proof, scope and deduplication; historical vs withdrawn vs confirmed. Nonmatching link kinds require new approved contracts.

### A10 — POST `/api/specialty/proxy/close/{uuid}`

Upstream `/api/v1/specialty/episodes/{uuid}/close` · existing permission `m17:close`.

```json
{
  "expectedVersion": "positive integer",
  "closureReasonCode": "approved code",
  "transferFacility": "optional UUID other facility",
  "outcome": "bounded object"
}
```

Current TREATMENT_FOLLOWUP only and no scheduled followups. Add pending results/task ownership checks and receiving acceptance per approved policy; no inferred discharge or death.

### A11 — POST `/api/specialty/proxy/cancel/{uuid}`

Upstream `/api/v1/specialty/episodes/{uuid}/cancel` · existing permission `m17:cancel`.

```json
{
  "expectedVersion": "positive integer",
  "reasonCode": "approved code"
}
```

Current REGISTERED only. Preserve append-only cancellation.

### A12 — GET `/api/specialty/proxy/config`

Upstream `/api/v1/specialty/config` · existing permission `m17:read`.

```json
{}
```

Current package/pathway/reasons config; split read projection and privileged admin data; filter by role.

### A13 — POST `/api/specialty/proxy/cfg-package`

Upstream `/api/v1/specialty/config/packages` · existing permission `m17:configure`.

```json
{
  "packageCode": "existing code",
  "protocolRef": "3..240 characters"
}
```

Existing proposal. Target versioned approved installed package manifest; no free-form arbitrary execution.

### A14 — POST `/api/specialty/proxy/cfg-package/{uuid}/{operation}`

Upstream `/api/v1/specialty/config/packages/{uuid}/{operation}` · existing permission `m17:approve_config`.

```json
{
  "expectedVersion": "positive integer",
  "operation": "approve|suspend (path)"
}
```

Different approver than proposer; target add approved revision, safe suspension of open episodes and authorization.

### A15 — POST `/api/specialty/proxy/cfg-pathway`

Upstream `/api/v1/specialty/config/pathways` · existing permission `m17:configure`.

```json
{
  "packageCode": "existing code",
  "pathwayCode": "stable code",
  "pathwayVersion": "positive version",
  "labelEn": "string",
  "labelFr": "string",
  "protocolRef": "approved evidence ref"
}
```

Draft proposal; exact version approved before enrollment.

### A16 — POST `/api/specialty/proxy/cfg-pathway/{uuid}/{operation}`

Upstream `/api/v1/specialty/config/pathways/{uuid}/{operation}` · existing permission `m17:approve_config`.

```json
{
  "expectedVersion": "positive integer",
  "operation": "approve|retire (path)"
}
```

Independent checker; preserve old episode version and prohibit new enrollment on retired pathway.

### A17 — POST `/api/specialty/proxy/cfg-reason`

Upstream `/api/v1/specialty/config/closure-reasons` · existing permission `m17:configure`.

```json
{
  "code": "stable code",
  "labelEn": "string",
  "labelFr": "string"
}
```

Current route; require reviewed closure/cancel policy and reason catalogue before clinical use.

## 5. Field controls and data ownership

All field groups are proposed and bilingual, with stable machine keys. Mandatory identity, encounter, episode, package/schema revision, actor, permission, consent, actual time and owner scope are always validated. Clinical field requiredness is set only by approved pathway/template. No clinical default, arbitrary normal range or clinical score is supplied. Unknown/not measured/declined is never zero or normal.

### `narrative`

Textarea; grow, multiline, draft character count; explicit unknown/declined/not assessed when applicable

Data shape: text: string, 1..4000 characters when KNOWN; status: value-state enum; provenance: author, occurredAt, version from server

Authority: M17 assessment or link to M05/M31 if the field is a signed clinical document

### `restricted`

Restricted narrative, collapsed by default, explicit reveal after permission check, redact list/notification

Data shape: text: string, 1..4000 characters when KNOWN; status: value-state enum; restrictionPolicyRef: approved server policy reference

Authority: M17 only if field-level policy and owner enforcement approved; otherwise M05/M32 restricted-record reference

### `catalog`

Searchable approved concept selector with code system/version; no free fabricated code

Data shape: system: URI/string; version: string; code: string; display: localized label snapshot

Authority: M17 coded assessment, catalog/terminology owner M30

### `structured`

Version-pinned template fieldset; render approved typed inputs, not editable raw JSON

Data shape: definitionRef: approved versioned definition ID; answers: stable field IDs to typed values, status, unit and provenance; bounded by definition

Authority: M17 clinician-authored specialty findings; authoritative observations/orders link to owners

### `event`

Date/time and precision, actual/planned, source, reason for backdating; actor server-derived

Data shape: occurredAt: ISO offset instant or approved date precision representation; precision: INSTANT|DAY|ESTIMATED|UNKNOWN; sourceRef: verified source reference when applicable; reason: required for correction/backdating per policy

Authority: M17 specialty fact; M02/M04/M06/M09/M14 own their events

### `followup`

Date picker, named authorized responsible clinician/team, purpose selector, status and due-state

Data shape: dueOn: ISO local date; purposeCode: approved code; responsibleClinicianRef: UUID, eligible; responsibleTeamRef: approved optional team ref

Authority: M17 follow-up record; existing DTO dueOn/purposeCode; explicit owner binding extension required

### `body_map`

Accessible body map plus equivalent site/laterality list; no image-only input

Data shape: items: array of approved site concept, laterality, finding, status, method, source and timestamp; definitionRef: approved anatomy/notation version

Authority: M17 specialty findings; M06 for governed measurement values

### `laterality`

Explicit radio/select for each record; no preselection and no auto-copy

Data shape: value: RIGHT|LEFT|BILATERAL|MIDLINE|NOT_APPLICABLE|UNKNOWN (where clinically permitted); status: value-state enum

Authority: M17 finding or verified reference to procedure owner; actual invasive action requires verified target

### `eye_measure`

Side-separated measurement rows; select approved scale/unit/method; source reference and recorded time

Data shape: side: RIGHT|LEFT per measured eye; measureCode: approved clinical concept; value: decimal or approved notation according to definition; scaleUnit: code/notation system and version; method: approved method; correction condition where applicable; status: value-state enum; ownerRef: M06 or approved device/report reference when owned elsewhere

Authority: M06 for authoritative measurements; M17 assessment link and nonduplicating specialty qualifier; legacy unsupported measure cannot be silently created

### `eye_findings`

Paired-organ right/left finding groups, accessible textual list (eye for P09, ear for P10)

Data shape: side: RIGHT|LEFT per finding; siteCode: approved anatomical site; finding: coded or clinician narrative per template; status: value-state enum

Authority: M17 specialty examination; no assumed clinical threshold

### `audiogram`

Read-only linked plot or approved observation entry via owner, with tabular equivalent and side/method legend

Data shape: studyRef: verified owner ref; points: frequency, measurement, approved unit, ear, conduction/method, source and masking qualifier if governed; qualityEvidenceRef: approved test quality evidence

Authority: M06/M12/M36 or approved test owner; no fabricated plot or interpretation

### `series`

Read-only study plot/table; show units, source and quality, no invented trends

Data shape: studyRef: verified owner ref; seriesDefinitionRef: approved definition version; qualityEvidenceRef: verified source when required

Authority: M06/M12/M36 or approved diagnostic owner; no raw waveform duplication

### `tooth_chart`

Odontogram and equivalent list; explicit tooth notation version and surfaces

Data shape: notationSystem: approved system/version; items: bounded array of tooth code, surface codes, findings, status and revision

Authority: M17 dentistry findings; M14/M08 own performed procedures/orders

### `review`

Evidence comparison, independent reviewer and outcome/reason; do not present a self-check as second check

Data shape: evidenceRefs: array of verified evidence refs and versions; decision: reviewed domain-specific decision code; reviewerRef: server-derived actor; reviewedAt: server time; reason: required when returned/refused

Authority: appropriate owner command; new M17 session review requires explicit schema and policy approval

### `unbound`

Read-only unavailable state, explain owner/contract gate; link to documented support path

No write schema.

Authority: NO write or fabricated value until authority and interface are approved

### `reference`

Scoped owner selector or linked read-only owner card; human-readable label, full context, status and revision; no ordinary raw UUID input

Data shape: ownerModule: approved owner; recordRef: UUID/approved opaque ID; revision: owner-supplied version; subjectRef: verified patient identity on owner record; status: CONFIRMED|HISTORICAL|WITHDRAWN|UNAVAILABLE|DENIED; sourceTime: owner-reported time

Authority: Only reference/provenance, not duplicate clinical data; external link proof as applicable

## 6. Package-specific workspaces and screen contracts

| ID | Package | Status | Pattern |
|---|---|---|---|
| M17-P01 | Obstetrics and gynecology / Obstétrique et gynécologie | EXISTING_NARRATIVE_ENHANCEMENT_PROPOSED | structured+extension |
| M17-P02 | Pediatrics and neonatology / Pédiatrie et néonatologie | EXISTING_NARRATIVE_ENHANCEMENT_PROPOSED | structured+extension |
| M17-P03 | Cardiology / Cardiologie | EXISTING_NARRATIVE_ENHANCEMENT_PROPOSED | structured |
| M17-P04 | Dentistry / Dentisterie | EXISTING_NARRATIVE_ENHANCEMENT_PROPOSED | structured |
| M17-P05 | Dermatology / Dermatologie | EXISTING_NARRATIVE_ENHANCEMENT_PROPOSED | structured |
| M17-P06 | Endocrinology and chronic disease / Endocrinologie et maladies chroniques | EXISTING_NARRATIVE_ENHANCEMENT_PROPOSED | structured |
| M17-P07 | Oncology / Oncologie | EXISTING_NARRATIVE_ENHANCEMENT_PROPOSED | structured+extension |
| M17-P08 | Rehabilitation / Réadaptation | EXISTING_NARRATIVE_ENHANCEMENT_PROPOSED | structured+extension |
| M17-P09 | Ophthalmology / Ophtalmologie | PROPOSED_NOT_REGISTERED | structured |
| M17-P10 | ENT and audiology / ORL et audiologie | PROPOSED_NOT_REGISTERED | structured |
| M17-P11 | Nephrology and dialysis / Néphrologie et dialyse | PROPOSED_NOT_REGISTERED | structured+extension |
| M17-P12 | Psychiatry / Psychiatrie | PROPOSED_NOT_REGISTERED | structured+privacy |
| M17-P13 | Neurology / Neurologie | PROPOSED_NOT_REGISTERED | structured |
| M17-P14 | Gastroenterology / Gastro-entérologie | PROPOSED_NOT_REGISTERED | structured+extension |
| M17-P15 | Pulmonology / Pneumologie | PROPOSED_NOT_REGISTERED | structured |
| M17-P16 | Urology / Urologie | PROPOSED_NOT_REGISTERED | structured+extension |
| M17-P17 | Rheumatology / Rhumatologie | PROPOSED_NOT_REGISTERED | structured |
| M17-P18 | Hematology / Hématologie | PROPOSED_NOT_REGISTERED | structured |
| M17-P19 | Infectious disease medicine / Maladies infectieuses | PROPOSED_NOT_REGISTERED | structured+privacy |
| M17-P20 | Palliative medicine / Médecine palliative | PROPOSED_NOT_REGISTERED | structured+privacy |

### M17-P01 — Obstetrics and gynecology / Obstétrique et gynécologie

Code `OBGYN` · EXISTING_NARRATIVE_ENHANCEMENT_PROPOSED · Base roles: R02 Specialist physician, R57 Midwife (candidate only).

**First screen:** G-S04 existing task hub with package-specific presentation; list route M17-S01, filter package only after server verifies assignment. **Primary worklists:** Antenatal appointments; active pregnancy episodes; labour handovers; pending maternal/fetal investigations; postpartum follow-up. Pregnancy episode, gestational dating source, current location and maternal identity first; newborn is a different patient context.

**Layout:** urgent exceptions; quick actions; assigned worklist; results and follow-up tasks; optional verified statistics. Responsive mobile task cards, consistent shared Warm Clinical tokens. No glow, no duplicated sidebar, no clinical values abbreviated.

**Sidebar** (filter all links by verified role and record permissions):

- My work / Mon travail: G-S04, M17-S01, M02-S01
- Specialty care / Soins spécialisés: M17-S02, M17-S03, M17-P01-S01, M17-P01-S02, M17-P01-S03, M17-S04
- Related work / Travail associé: M01-S03, M02-S01, M04-S02, M05-S01, M06-S04, M07-S01, M08-S01, M09-S01, M10-S01, M11-S01, M12-S01, M14-S01, M16-S01, M31-S01, M32-S01
- Support / Assistance: G-S06, G-S07, G-S11

**Shared workflow:** select verified patient/encounter → M17-S02 enrollment with approved pathway → M17-S03 overview → assessment → reviewed treatment phase → actual treatment record and shared orders → follow-up/review → M17-S04 closure or approved handover. Keep owner results, obligations, treatment delivery and financial state independent.

#### M17-P01-S01 — Pregnancy and gynecologic assessment / Évaluation obstétricale et gynécologique

Route `/workforce/clinical/M17-P01-S01` — EXISTING_CANONICAL. Layout F. Preserved canonical label: Obstetrics and gynecology assessment. Primary action: Record reviewed assessment.

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `episode_kind` | Visit/episode type / Type de visite/épisode | catalog | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `dating` | Dating estimate and evidence / Datation estimée et preuve | structured | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `ob_history` | Obstetric and gynecologic history / Antécédents obstétricaux et gynécologiques | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `observations` | Maternal observations / Observations maternelles | reference | M06; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `fetal_findings` | Fetal observations and source / Observations fœtales et source | reference | M06; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `investigations` | Relevant investigations / Examens pertinents | reference | M11, M12; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `pathway` | Approved care pathway / Parcours approuvé | reference | M17; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `assessment` | Clinician assessment / Évaluation clinique | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Save permitted draft; Open related signed note M05; Open verified investigation; Start treatment phase after approved review.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

#### M17-P01-S02 — Maternal and gynecologic care / Soins maternels et gynécologiques

Route `/workforce/clinical/M17-P01-S02` — EXISTING_CANONICAL. Layout F. Preserved canonical label: Obstetrics and gynecology treatment record. Primary action: Record specialty treatment facts (not authorize or administer a medication).

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `care_plan` | Care objectives and plan / Objectifs et plan de soins | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `labour_episode` | Labour/delivery workflow reference / Référence de travail et accouchement | reference | M17; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `maternal_monitoring` | Maternal monitoring evidence / Preuves de surveillance maternelle | reference | M06, M10; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `fetal_monitoring` | Fetal monitoring evidence / Preuves de surveillance fœtale | reference | M06; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `orders` | Signed treatment orders / Prescriptions signées | reference | M08, M11, M12; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `procedure` | Procedure and readiness / Acte et préparation | reference | M14; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `consent` | Consent status / Statut du consentement | reference | M32; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `handover` | Handover and accountable team / Transmission et équipe responsable | reference | M04, M10, M16; OWNER_REFERENCE_VALIDATION_REQUIRED |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Review and start treatment phase (m17:advance; ASSESSED only); Open shared order workflow; Record follow-up when eligible; Document hold/exception through approved owner.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

#### M17-P01-S03 — Postnatal and gynecologic review / Suivi postnatal et gynécologique

Route `/workforce/clinical/M17-P01-S03` — EXISTING_CANONICAL. Layout F. Preserved canonical label: Obstetrics and gynecology follow-up. Primary action: Record reviewed follow-up; schedule/resolve separately.

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `outcome` | Clinician-authored outcome / Résultat rédigé par le clinicien | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `newborn_link` | Verified newborn identity link / Lien d’identité du nouveau-né vérifié | reference | M01; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `review` | Pending results review / Revue des résultats en attente | reference | M11, M12; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `care` | Ongoing care and education / Soins et éducation à poursuivre | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `followup` | Review date and owner / Date et responsable du suivi | followup | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `escalation` | Referral or escalation / Orientation ou escalade | reference | M16; OWNER_REFERENCE_VALIDATION_REQUIRED |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Schedule follow-up (m17:followup); Resolve attendance COMPLETED/MISSED (m17:followup), not clinical closure; Open episode closure review M17-S04 (m17:close); Open related approved records.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

**Specialty negative case:** Maternal/newborn wrong-subject selection; uncertain dating; missing approved pathway; delivery handover without receiving clinician. Never copy maternal results into newborn chart; label uncertain dates; preserve emergency pathway; require separately verified identifiers and clinical authority.

| Planned test | Scenario | Expected outcome |
|---|---|---|
| P01-T01 | Authorized clinician opens assigned Obstetrics and gynecology home and current episode | Correct package revision, role, patient identity and visible only authorized rows; navigate to each of three exact screen IDs. No duplicate patient/episode records. |
| P01-T02 | Attempt to enroll inactive or unapproved Obstetrics and gynecology package | Backend refusal; no new episode, no misleading success, no implicit role grant; ordinary care continues. |
| P01-T03 | Submit typed assessment and amend after reloading it in the other language | Stable field IDs and values preserved; append-only amendment references same episode and correct current revision; no localized labels used as keys; approved schema required. |
| P01-T04 | Maternal/newborn wrong-subject selection; uncertain dating; missing approved pathway; delivery handover without receiving clinician | Never copy maternal results into newborn chart; label uncertain dates; preserve emergency pathway; require separately verified identifiers and clinical authority. |
| P01-T05 | Related owner result unavailable or corrected after treatment/episode closure | No duplicate owner data; expose unavailable/amended state, reopen or reassign review task through owner; close only under approved closure prerequisites; no silent loss of responsibility. |
| P01-T06 | 320px French layout and keyboard navigation with long patient names, pending review and failed submission | No page overflow, clipped primary action, hidden clinical context or color-only status; preserved authorized draft, accessible error summary and focus. |

### M17-P02 — Pediatrics and neonatology / Pédiatrie et néonatologie

Code `PEDIATRICS_NEONATOLOGY` · EXISTING_NARRATIVE_ENHANCEMENT_PROPOSED · Base roles: R02 Specialist physician, R06 Ward nurse, R57 Midwife (candidate only).

**First screen:** G-S04 existing task hub with package-specific presentation; list route M17-S01, filter package only after server verifies assignment. **Primary worklists:** Today's child visits; newborn/ward census; growth review due; pending investigations; guardian/consent tasks. Show verified child identifiers, age as of measurement, guardian authority, weight source and timestamp. Neonatal context differs from older child.

**Layout:** urgent exceptions; quick actions; assigned worklist; results and follow-up tasks; optional verified statistics. Responsive mobile task cards, consistent shared Warm Clinical tokens. No glow, no duplicated sidebar, no clinical values abbreviated.

**Sidebar** (filter all links by verified role and record permissions):

- My work / Mon travail: G-S04, M17-S01, M02-S01
- Specialty care / Soins spécialisés: M17-S02, M17-S03, M17-P02-S01, M17-P02-S02, M17-P02-S03, M17-S04
- Related work / Travail associé: M01-S03, M02-S01, M04-S02, M05-S01, M06-S04, M07-S01, M08-S01, M09-S01, M10-S01, M11-S01, M12-S01, M16-S01, M31-S01, M32-S01
- Support / Assistance: G-S06, G-S07, G-S11

**Shared workflow:** select verified patient/encounter → M17-S02 enrollment with approved pathway → M17-S03 overview → assessment → reviewed treatment phase → actual treatment record and shared orders → follow-up/review → M17-S04 closure or approved handover. Keep owner results, obligations, treatment delivery and financial state independent.

#### M17-P02-S01 — Child and newborn assessment / Évaluation de l’enfant et du nouveau-né

Route `/workforce/clinical/M17-P02-S01` — EXISTING_CANONICAL. Layout F. Preserved canonical label: Pediatrics and neonatology assessment. Primary action: Record reviewed assessment.

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `guardian` | Verified guardian and scope / Tuteur vérifié et périmètre | reference | M32; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `birth` | Birth and gestational history / Antécédents de naissance et gestation | structured | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `age` | Age and uncertainty from identity / Âge et incertitude selon identité | reference | M01; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `growth` | Growth and weight observations / Croissance et poids | reference | M06; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `feeding` | Feeding and development / Alimentation et développement | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `exam` | Examination and findings / Examen et constatations | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `charts` | Approved growth reference version / Version de référence de croissance approuvée | reference | M30; OWNER_REFERENCE_VALIDATION_REQUIRED |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Save permitted draft; Open related signed note M05; Open verified investigation; Start treatment phase after approved review.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

#### M17-P02-S02 — Pediatric and neonatal care / Soins pédiatriques et néonatals

Route `/workforce/clinical/M17-P02-S02` — EXISTING_CANONICAL. Layout F. Preserved canonical label: Pediatrics and neonatology treatment record. Primary action: Record specialty treatment facts (not authorize or administer a medication).

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `plan` | Care plan / Plan de soins | reference | M10; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `weight` | Current weight and source time / Poids actuel et heure source | reference | M06; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `orders` | Medication and investigation orders / Prescriptions et examens | reference | M08, M11, M12; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `admin` | Administration evidence / Preuves d’administration | reference | M09; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `feeding` | Feeding plan and delivery / Plan d’alimentation et administration | reference | M10, M26; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `monitoring` | Observations and device association / Observations et association appareil | reference | M06, M36; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `handover` | Shift and receiving team / Poste et équipe destinataire | reference | M10; OWNER_REFERENCE_VALIDATION_REQUIRED |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Review and start treatment phase (m17:advance; ASSESSED only); Open shared order workflow; Record follow-up when eligible; Document hold/exception through approved owner.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

#### M17-P02-S03 — Development and follow-up / Développement et suivi

Route `/workforce/clinical/M17-P02-S03` — EXISTING_CANONICAL. Layout F. Preserved canonical label: Pediatrics and neonatology follow-up. Primary action: Record reviewed follow-up; schedule/resolve separately.

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `growth_review` | Growth trend review / Revue de croissance | reference | M06; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `immunisation` | Immunization evidence (owner pending) / Preuves vaccinales (responsable à définir) | unbound | No approved owner; BLOCKED_NO_OWNER |
| `development` | Developmental review / Revue du développement | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `guardian_instructions` | Guardian instructions / Consignes au tuteur | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `pending` | Pending results/tasks and owner / Résultats/tâches en attente et responsable | reference | M10, M11, M12; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `followup` | Next review / Prochain suivi | followup | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Schedule follow-up (m17:followup); Resolve attendance COMPLETED/MISSED (m17:followup), not clinical closure; Open episode closure review M17-S04 (m17:close); Open related approved records.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

**Specialty negative case:** Unknown birth date; stale weight; unauthorized guardian; maternal/newborn identity mismatch; missing immunization owner. Do not compute unsupported charts or dose advice; distinguish unknown, refused and not measured; preserve existing immunization block.

| Planned test | Scenario | Expected outcome |
|---|---|---|
| P02-T01 | Authorized clinician opens assigned Pediatrics and neonatology home and current episode | Correct package revision, role, patient identity and visible only authorized rows; navigate to each of three exact screen IDs. No duplicate patient/episode records. |
| P02-T02 | Attempt to enroll inactive or unapproved Pediatrics and neonatology package | Backend refusal; no new episode, no misleading success, no implicit role grant; ordinary care continues. |
| P02-T03 | Submit typed assessment and amend after reloading it in the other language | Stable field IDs and values preserved; append-only amendment references same episode and correct current revision; no localized labels used as keys; approved schema required. |
| P02-T04 | Unknown birth date; stale weight; unauthorized guardian; maternal/newborn identity mismatch; missing immunization owner | Do not compute unsupported charts or dose advice; distinguish unknown, refused and not measured; preserve existing immunization block. |
| P02-T05 | Related owner result unavailable or corrected after treatment/episode closure | No duplicate owner data; expose unavailable/amended state, reopen or reassign review task through owner; close only under approved closure prerequisites; no silent loss of responsibility. |
| P02-T06 | 320px French layout and keyboard navigation with long patient names, pending review and failed submission | No page overflow, clipped primary action, hidden clinical context or color-only status; preserved authorized draft, accessible error summary and focus. |

### M17-P03 — Cardiology / Cardiologie

Code `CARDIOLOGY` · EXISTING_NARRATIVE_ENHANCEMENT_PROPOSED · Base roles: R02 Specialist physician (candidate only).

**First screen:** G-S04 existing task hub with package-specific presentation; list route M17-S01, filter package only after server verifies assignment. **Primary worklists:** Cardiology clinic; pending ECG/echo studies; procedure review; results requiring clinician action; chronic follow-up. Show latest authenticated measurements and reports with timestamps; clinical priority from owning service only.

**Layout:** urgent exceptions; quick actions; assigned worklist; results and follow-up tasks; optional verified statistics. Responsive mobile task cards, consistent shared Warm Clinical tokens. No glow, no duplicated sidebar, no clinical values abbreviated.

**Sidebar** (filter all links by verified role and record permissions):

- My work / Mon travail: G-S04, M17-S01, M02-S01
- Specialty care / Soins spécialisés: M17-S02, M17-S03, M17-P03-S01, M17-P03-S02, M17-P03-S03, M17-S04
- Related work / Travail associé: M02-S01, M05-S01, M06-S04, M07-S01, M08-S01, M11-S01, M12-S01, M14-S01, M16-S01, M30-S01, M31-S01
- Support / Assistance: G-S06, G-S07, G-S11

**Shared workflow:** select verified patient/encounter → M17-S02 enrollment with approved pathway → M17-S03 overview → assessment → reviewed treatment phase → actual treatment record and shared orders → follow-up/review → M17-S04 closure or approved handover. Keep owner results, obligations, treatment delivery and financial state independent.

#### M17-P03-S01 — Cardiovascular assessment / Évaluation cardiovasculaire

Route `/workforce/clinical/M17-P03-S01` — EXISTING_CANONICAL. Layout F. Preserved canonical label: Cardiology assessment. Primary action: Record reviewed assessment.

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `history` | Cardiac history and symptoms / Antécédents et symptômes cardiaques | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `exam` | Examination findings / Constatations cliniques | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `observations` | Vitals and measurements / Constantes et mesures | reference | M06; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `ecg` | ECG report reference / Référence du compte rendu ECG | reference | M12; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `investigations` | Relevant laboratory and imaging / Laboratoire et imagerie pertinents | reference | M11, M12; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `assessment` | Clinical assessment and approved scale reference / Évaluation clinique et échelle approuvée | structured | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Save permitted draft; Open related signed note M05; Open verified investigation; Start treatment phase after approved review.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

#### M17-P03-S02 — Cardiology treatment review / Revue du traitement cardiologique

Route `/workforce/clinical/M17-P03-S02` — EXISTING_CANONICAL. Layout F. Preserved canonical label: Cardiology treatment record. Primary action: Record specialty treatment facts (not authorize or administer a medication).

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `goal` | Care goals / Objectifs de soins | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `orders` | Signed medication orders / Prescriptions signées | reference | M08; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `procedure` | Procedure and readiness / Acte et préparation | reference | M14; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `monitoring` | Monitoring plan and recorded values / Plan de surveillance et valeurs | reference | M06; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `report` | Study report and version / Compte rendu et version | reference | M12; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `team` | Responsible clinician and escalation / Clinicien responsable et escalade | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Review and start treatment phase (m17:advance; ASSESSED only); Open shared order workflow; Record follow-up when eligible; Document hold/exception through approved owner.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

#### M17-P03-S03 — Cardiac follow-up / Suivi cardiologique

Route `/workforce/clinical/M17-P03-S03` — EXISTING_CANONICAL. Layout F. Preserved canonical label: Cardiology follow-up. Primary action: Record reviewed follow-up; schedule/resolve separately.

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `symptoms` | Symptoms and functional change / Symptômes et évolution fonctionnelle | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `trends` | Reviewed measurement trends / Tendances des mesures revues | reference | M06; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `results` | Reviewed released investigations / Examens publiés revus | reference | M11, M12; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `medication_review` | Medication reconciliation/review / Rapprochement et revue médicamenteuse | reference | M08; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `followup` | Review plan and owner / Plan et responsable du suivi | followup | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `referral` | Referral status / Statut de l’orientation | reference | M16; OWNER_REFERENCE_VALIDATION_REQUIRED |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Schedule follow-up (m17:followup); Resolve attendance COMPLETED/MISSED (m17:followup), not clinical closure; Open episode closure review M17-S04 (m17:close); Open related approved records.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

**Specialty negative case:** ECG/echo belongs to another patient; outdated result; absent approved assessment scale. Refuse mismatched reference; distinguish pending/report released/reviewed; no automated interpretation or risk score.

| Planned test | Scenario | Expected outcome |
|---|---|---|
| P03-T01 | Authorized clinician opens assigned Cardiology home and current episode | Correct package revision, role, patient identity and visible only authorized rows; navigate to each of three exact screen IDs. No duplicate patient/episode records. |
| P03-T02 | Attempt to enroll inactive or unapproved Cardiology package | Backend refusal; no new episode, no misleading success, no implicit role grant; ordinary care continues. |
| P03-T03 | Submit typed assessment and amend after reloading it in the other language | Stable field IDs and values preserved; append-only amendment references same episode and correct current revision; no localized labels used as keys; approved schema required. |
| P03-T04 | ECG/echo belongs to another patient; outdated result; absent approved assessment scale | Refuse mismatched reference; distinguish pending/report released/reviewed; no automated interpretation or risk score. |
| P03-T05 | Related owner result unavailable or corrected after treatment/episode closure | No duplicate owner data; expose unavailable/amended state, reopen or reassign review task through owner; close only under approved closure prerequisites; no silent loss of responsibility. |
| P03-T06 | 320px French layout and keyboard navigation with long patient names, pending review and failed submission | No page overflow, clipped primary action, hidden clinical context or color-only status; preserved authorized draft, accessible error summary and focus. |

### M17-P04 — Dentistry / Dentisterie

Code `DENTISTRY` · EXISTING_NARRATIVE_ENHANCEMENT_PROPOSED · Base roles: R02 Specialist physician (candidate only).

**First screen:** G-S04 existing task hub with package-specific presentation; list route M17-S01, filter package only after server verifies assignment. **Primary worklists:** Dental appointments; treatment plans; pending imaging; procedures; recall. Patient and tooth notation always visible; odontogram has equivalent accessible list.

**Layout:** urgent exceptions; quick actions; assigned worklist; results and follow-up tasks; optional verified statistics. Responsive mobile task cards, consistent shared Warm Clinical tokens. No glow, no duplicated sidebar, no clinical values abbreviated.

**Sidebar** (filter all links by verified role and record permissions):

- My work / Mon travail: G-S04, M17-S01, M02-S01
- Specialty care / Soins spécialisés: M17-S02, M17-S03, M17-P04-S01, M17-P04-S02, M17-P04-S03, M17-S04
- Related work / Travail associé: M05-S01, M06-S04, M07-S01, M08-S01, M11-S01, M12-S01, M14-S01, M16-S01, M22-S01, M31-S01, M32-S01
- Support / Assistance: G-S06, G-S07, G-S11

**Shared workflow:** select verified patient/encounter → M17-S02 enrollment with approved pathway → M17-S03 overview → assessment → reviewed treatment phase → actual treatment record and shared orders → follow-up/review → M17-S04 closure or approved handover. Keep owner results, obligations, treatment delivery and financial state independent.

#### M17-P04-S01 — Dental assessment / Évaluation dentaire

Route `/workforce/clinical/M17-P04-S01` — EXISTING_CANONICAL. Layout F. Preserved canonical label: Dentistry assessment. Primary action: Record reviewed assessment.

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `history` | Dental and medical history / Antécédents dentaires et médicaux | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `notation` | Approved tooth notation / Notation dentaire approuvée | catalog | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `odontogram` | Tooth/surface findings / Constatations par dent/surface | tooth_chart | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `exam` | Oral examination / Examen buccal | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `images` | Dental imaging reports / Comptes rendus d’imagerie dentaire | reference | M12; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `allergies` | Verified allergy status / Statut allergique vérifié | reference | M07; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `assessment` | Clinical assessment / Évaluation clinique | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Save permitted draft; Open related signed note M05; Open verified investigation; Start treatment phase after approved review.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

#### M17-P04-S02 — Dental treatment record / Dossier de traitement dentaire

Route `/workforce/clinical/M17-P04-S02` — EXISTING_CANONICAL. Layout F. Preserved canonical label: Dentistry treatment record. Primary action: Record specialty treatment facts (not authorize or administer a medication).

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `target` | Tooth and surface selection / Sélection dent et surface | tooth_chart | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `plan` | Planned treatment / Traitement prévu | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `procedure` | Procedure and performed outcome / Acte et résultat réalisé | structured | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `consent` | Consent evidence / Preuve de consentement | reference | M32; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `orders` | Medication/anesthetic order evidence / Preuve de prescription médicamenteuse/anesthésique | reference | M08; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `materials` | Material and lot reference / Référence matériau et lot | reference | M22; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `performed` | Actor and actual procedure time / Auteur et heure réelle de l’acte | event | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Review and start treatment phase (m17:advance; ASSESSED only); Open shared order workflow; Record follow-up when eligible; Document hold/exception through approved owner.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

#### M17-P04-S03 — Dental recall and healing / Rappel et cicatrisation dentaire

Route `/workforce/clinical/M17-P04-S03` — EXISTING_CANONICAL. Layout F. Preserved canonical label: Dentistry follow-up. Primary action: Record reviewed follow-up; schedule/resolve separately.

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `target` | Reassessed tooth/surface / Dent/surface réévaluée | tooth_chart | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `healing` | Healing and symptoms / Cicatrisation et symptômes | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `complications` | Complications and escalation / Complications et escalade | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `instructions` | Approved hygiene and aftercare instructions / Consignes d’hygiène et soins approuvés | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `followup` | Recall date and owner / Date et responsable du rappel | followup | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `referral` | Referral if needed / Orientation si nécessaire | reference | M16; OWNER_REFERENCE_VALIDATION_REQUIRED |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Schedule follow-up (m17:followup); Resolve attendance COMPLETED/MISSED (m17:followup), not clinical closure; Open episode closure review M17-S04 (m17:close); Open related approved records.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

**Specialty negative case:** Tooth notation changes; ambiguous side/surface; no consent; wrong dental image. Do not silently remap tooth notation; review explicit selected tooth/surface; maintain signed procedure record and corrections.

| Planned test | Scenario | Expected outcome |
|---|---|---|
| P04-T01 | Authorized clinician opens assigned Dentistry home and current episode | Correct package revision, role, patient identity and visible only authorized rows; navigate to each of three exact screen IDs. No duplicate patient/episode records. |
| P04-T02 | Attempt to enroll inactive or unapproved Dentistry package | Backend refusal; no new episode, no misleading success, no implicit role grant; ordinary care continues. |
| P04-T03 | Submit typed assessment and amend after reloading it in the other language | Stable field IDs and values preserved; append-only amendment references same episode and correct current revision; no localized labels used as keys; approved schema required. |
| P04-T04 | Tooth notation changes; ambiguous side/surface; no consent; wrong dental image | Do not silently remap tooth notation; review explicit selected tooth/surface; maintain signed procedure record and corrections. |
| P04-T05 | Related owner result unavailable or corrected after treatment/episode closure | No duplicate owner data; expose unavailable/amended state, reopen or reassign review task through owner; close only under approved closure prerequisites; no silent loss of responsibility. |
| P04-T06 | 320px French layout and keyboard navigation with long patient names, pending review and failed submission | No page overflow, clipped primary action, hidden clinical context or color-only status; preserved authorized draft, accessible error summary and focus. |

### M17-P05 — Dermatology / Dermatologie

Code `DERMATOLOGY` · EXISTING_NARRATIVE_ENHANCEMENT_PROPOSED · Base roles: R02 Specialist physician (candidate only).

**First screen:** G-S04 existing task hub with package-specific presentation; list route M17-S01, filter package only after server verifies assignment. **Primary worklists:** Dermatology clinic; lesion review; pathology pending; treatment response; consent-controlled photographs. Private by default; no image preview before patient and consent/record scope established.

**Layout:** urgent exceptions; quick actions; assigned worklist; results and follow-up tasks; optional verified statistics. Responsive mobile task cards, consistent shared Warm Clinical tokens. No glow, no duplicated sidebar, no clinical values abbreviated.

**Sidebar** (filter all links by verified role and record permissions):

- My work / Mon travail: G-S04, M17-S01, M02-S01
- Specialty care / Soins spécialisés: M17-S02, M17-S03, M17-P05-S01, M17-P05-S02, M17-P05-S03, M17-S04
- Related work / Travail associé: M05-S01, M07-S01, M08-S01, M11-S01, M12-S01, M14-S01, M16-S01, M31-S01, M32-S01
- Support / Assistance: G-S06, G-S07, G-S11

**Shared workflow:** select verified patient/encounter → M17-S02 enrollment with approved pathway → M17-S03 overview → assessment → reviewed treatment phase → actual treatment record and shared orders → follow-up/review → M17-S04 closure or approved handover. Keep owner results, obligations, treatment delivery and financial state independent.

#### M17-P05-S01 — Skin and lesion assessment / Évaluation cutanée et lésionnelle

Route `/workforce/clinical/M17-P05-S01` — EXISTING_CANONICAL. Layout F. Preserved canonical label: Dermatology assessment. Primary action: Record reviewed assessment.

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `history` | Symptoms and relevant history / Symptômes et antécédents pertinents | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `lesions` | Lesion body-site mapping / Cartographie des localisations lésionnelles | body_map | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `characteristics` | Morphology and descriptive findings / Morphologie et constatations | structured | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `photo_consent` | Photography consent and permitted scope / Consentement photo et périmètre autorisé | reference | M32; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `photo` | Authorized clinical image reference / Référence image clinique autorisée | reference | M31; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `diagnosis` | Recorded diagnosis / Diagnostic enregistré | reference | M05; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `investigations` | Relevant pathology/investigation / Anatomopathologie/examens pertinents | reference | M11, M12; OWNER_REFERENCE_VALIDATION_REQUIRED |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Save permitted draft; Open related signed note M05; Open verified investigation; Start treatment phase after approved review.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

#### M17-P05-S02 — Skin treatment and procedures / Traitement et actes cutanés

Route `/workforce/clinical/M17-P05-S02` — EXISTING_CANONICAL. Layout F. Preserved canonical label: Dermatology treatment record. Primary action: Record specialty treatment facts (not authorize or administer a medication).

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `target` | Lesion and site verification / Vérification lésion et localisation | body_map | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `plan` | Treatment plan / Plan de traitement | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `procedure` | Procedure, consent and outcome evidence / Acte, consentement et preuve de résultat | reference | M14, M32; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `specimen` | Specimen chain reference / Référence de chaîne du prélèvement | reference | M11; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `orders` | Signed medication orders / Prescriptions signées | reference | M08; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `record` | Clinician-authored procedure record / Compte rendu clinique de l’acte | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Review and start treatment phase (m17:advance; ASSESSED only); Open shared order workflow; Record follow-up when eligible; Document hold/exception through approved owner.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

#### M17-P05-S03 — Lesion and response review / Suivi lésionnel et réponse

Route `/workforce/clinical/M17-P05-S03` — EXISTING_CANONICAL. Layout F. Preserved canonical label: Dermatology follow-up. Primary action: Record reviewed follow-up; schedule/resolve separately.

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `target` | Reassessed lesion / Lésion réévaluée | body_map | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `comparison` | Comparison to prior lesion revision / Comparaison à la révision antérieure | structured | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `photo` | Authorized image reference / Référence image autorisée | reference | M31; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `response` | Clinical response/adverse effects / Réponse clinique/effets indésirables | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `results` | Reviewed pathology / Anatomopathologie revue | reference | M11; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `followup` | Follow-up and owner / Suivi et responsable | followup | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Schedule follow-up (m17:followup); Resolve attendance COMPLETED/MISSED (m17:followup), not clinical closure; Open episode closure review M17-S04 (m17:close); Open related approved records.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

**Specialty negative case:** Consent revoked; image linked to wrong lesion or patient; unknown pathology. Deny unauthorized media; no local image cache; show pending pathology; preserve immutable prior images under applicable policy.

| Planned test | Scenario | Expected outcome |
|---|---|---|
| P05-T01 | Authorized clinician opens assigned Dermatology home and current episode | Correct package revision, role, patient identity and visible only authorized rows; navigate to each of three exact screen IDs. No duplicate patient/episode records. |
| P05-T02 | Attempt to enroll inactive or unapproved Dermatology package | Backend refusal; no new episode, no misleading success, no implicit role grant; ordinary care continues. |
| P05-T03 | Submit typed assessment and amend after reloading it in the other language | Stable field IDs and values preserved; append-only amendment references same episode and correct current revision; no localized labels used as keys; approved schema required. |
| P05-T04 | Consent revoked; image linked to wrong lesion or patient; unknown pathology | Deny unauthorized media; no local image cache; show pending pathology; preserve immutable prior images under applicable policy. |
| P05-T05 | Related owner result unavailable or corrected after treatment/episode closure | No duplicate owner data; expose unavailable/amended state, reopen or reassign review task through owner; close only under approved closure prerequisites; no silent loss of responsibility. |
| P05-T06 | 320px French layout and keyboard navigation with long patient names, pending review and failed submission | No page overflow, clipped primary action, hidden clinical context or color-only status; preserved authorized draft, accessible error summary and focus. |

### M17-P06 — Endocrinology and chronic disease / Endocrinologie et maladies chroniques

Code `ENDOCRINOLOGY_CHRONIC` · EXISTING_NARRATIVE_ENHANCEMENT_PROPOSED · Base roles: R02 Specialist physician (candidate only).

**First screen:** G-S04 existing task hub with package-specific presentation; list route M17-S01, filter package only after server verifies assignment. **Primary worklists:** Scheduled chronic reviews; monitoring due; investigation results; medication reassessment; education tasks. Latest measurement dates, approved target provenance and unknown values; no invented targets.

**Layout:** urgent exceptions; quick actions; assigned worklist; results and follow-up tasks; optional verified statistics. Responsive mobile task cards, consistent shared Warm Clinical tokens. No glow, no duplicated sidebar, no clinical values abbreviated.

**Sidebar** (filter all links by verified role and record permissions):

- My work / Mon travail: G-S04, M17-S01, M02-S01
- Specialty care / Soins spécialisés: M17-S02, M17-S03, M17-P06-S01, M17-P06-S02, M17-P06-S03, M17-S04
- Related work / Travail associé: M02-S01, M05-S01, M06-S04, M07-S01, M08-S01, M09-S01, M10-S01, M11-S01, M16-S01, M26-S01, M30-S01
- Support / Assistance: G-S06, G-S07, G-S11

**Shared workflow:** select verified patient/encounter → M17-S02 enrollment with approved pathway → M17-S03 overview → assessment → reviewed treatment phase → actual treatment record and shared orders → follow-up/review → M17-S04 closure or approved handover. Keep owner results, obligations, treatment delivery and financial state independent.

#### M17-P06-S01 — Endocrine and chronic assessment / Évaluation endocrinienne et chronique

Route `/workforce/clinical/M17-P06-S01` — EXISTING_CANONICAL. Layout F. Preserved canonical label: Endocrinology and chronic disease assessment. Primary action: Record reviewed assessment.

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `condition` | Condition/problem references / Références des affections/problèmes | reference | M05; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `history` | History and symptoms / Antécédents et symptômes | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `measurements` | Longitudinal measurements / Mesures longitudinales | reference | M06; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `labs` | Relevant released laboratory results / Résultats biologiques publiés pertinents | reference | M11; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `medications` | Current medication review / Revue médicamenteuse actuelle | reference | M08; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `assessment` | Clinician assessment and approved risk reference / Évaluation clinique et référence de risque approuvée | structured | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Save permitted draft; Open related signed note M05; Open verified investigation; Start treatment phase after approved review.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

#### M17-P06-S02 — Chronic disease care plan / Plan de soins des maladies chroniques

Route `/workforce/clinical/M17-P06-S02` — EXISTING_CANONICAL. Layout F. Preserved canonical label: Endocrinology and chronic disease treatment record. Primary action: Record specialty treatment facts (not authorize or administer a medication).

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `goals` | Agreed goals and evidence source / Objectifs convenus et source | structured | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `orders` | Signed treatment orders / Prescriptions signées | reference | M08; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `care_plan` | Nursing and nutrition plan / Plan infirmier et nutritionnel | reference | M10, M26; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `monitoring` | Monitoring plan / Plan de surveillance | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `education` | Education and agreed actions / Éducation et actions convenues | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `next_review` | Planned review / Revue planifiée | followup | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Review and start treatment phase (m17:advance; ASSESSED only); Open shared order workflow; Record follow-up when eligible; Document hold/exception through approved owner.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

#### M17-P06-S03 — Chronic monitoring review / Revue du suivi chronique

Route `/workforce/clinical/M17-P06-S03` — EXISTING_CANONICAL. Layout F. Preserved canonical label: Endocrinology and chronic disease follow-up. Primary action: Record reviewed follow-up; schedule/resolve separately.

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `trends` | Measurement and laboratory trends / Tendances des mesures et du laboratoire | reference | M06, M11; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `adherence` | Adherence discussion / Discussion sur l’observance | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `goals` | Goal review with approved reference / Revue des objectifs avec référence approuvée | structured | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `complications` | Complications and escalations / Complications et escalades | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `orders` | Reviewed medication decisions / Décisions médicamenteuses revues | reference | M08; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `followup` | Follow-up plan / Plan de suivi | followup | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Schedule follow-up (m17:followup); Resolve attendance COMPLETED/MISSED (m17:followup), not clinical closure; Open episode closure review M17-S04 (m17:close); Open related approved records.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

**Specialty negative case:** Missing measurement units; outdated target; unapproved rule; medication discrepancy. No silent conversion or clinical recommendation; display source and revision; return to owner module for correction.

| Planned test | Scenario | Expected outcome |
|---|---|---|
| P06-T01 | Authorized clinician opens assigned Endocrinology and chronic disease home and current episode | Correct package revision, role, patient identity and visible only authorized rows; navigate to each of three exact screen IDs. No duplicate patient/episode records. |
| P06-T02 | Attempt to enroll inactive or unapproved Endocrinology and chronic disease package | Backend refusal; no new episode, no misleading success, no implicit role grant; ordinary care continues. |
| P06-T03 | Submit typed assessment and amend after reloading it in the other language | Stable field IDs and values preserved; append-only amendment references same episode and correct current revision; no localized labels used as keys; approved schema required. |
| P06-T04 | Missing measurement units; outdated target; unapproved rule; medication discrepancy | No silent conversion or clinical recommendation; display source and revision; return to owner module for correction. |
| P06-T05 | Related owner result unavailable or corrected after treatment/episode closure | No duplicate owner data; expose unavailable/amended state, reopen or reassign review task through owner; close only under approved closure prerequisites; no silent loss of responsibility. |
| P06-T06 | 320px French layout and keyboard navigation with long patient names, pending review and failed submission | No page overflow, clipped primary action, hidden clinical context or color-only status; preserved authorized draft, accessible error summary and focus. |

### M17-P07 — Oncology / Oncologie

Code `ONCOLOGY` · EXISTING_NARRATIVE_ENHANCEMENT_PROPOSED · Base roles: R02 Specialist physician (candidate only).

**First screen:** G-S04 existing task hub with package-specific presentation; list route M17-S01, filter package only after server verifies assignment. **Primary worklists:** Multidisciplinary review; planned cycles; readiness checks; toxicity/result review; follow-up. Care episode, protocol version and current signed orders; never auto-authorize chemotherapy.

**Layout:** urgent exceptions; quick actions; assigned worklist; results and follow-up tasks; optional verified statistics. Responsive mobile task cards, consistent shared Warm Clinical tokens. No glow, no duplicated sidebar, no clinical values abbreviated.

**Sidebar** (filter all links by verified role and record permissions):

- My work / Mon travail: G-S04, M17-S01, M02-S01
- Specialty care / Soins spécialisés: M17-S02, M17-S03, M17-P07-S01, M17-P07-S02, M17-P07-S03, M17-S04
- Related work / Travail associé: M04-S02, M05-S01, M06-S04, M07-S01, M08-S01, M09-S01, M10-S01, M11-S01, M12-S01, M13-S01, M14-S01, M15-S01, M16-S01, M30-S01, M31-S01, M32-S01
- Support / Assistance: G-S06, G-S07, G-S11

**Shared workflow:** select verified patient/encounter → M17-S02 enrollment with approved pathway → M17-S03 overview → assessment → reviewed treatment phase → actual treatment record and shared orders → follow-up/review → M17-S04 closure or approved handover. Keep owner results, obligations, treatment delivery and financial state independent.

#### M17-P07-S01 — Oncology assessment / Évaluation oncologique

Route `/workforce/clinical/M17-P07-S01` — EXISTING_CANONICAL. Layout F. Preserved canonical label: Oncology assessment. Primary action: Record reviewed assessment.

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `diagnosis` | Diagnosis and pathology evidence / Diagnostic et preuve anatomopathologique | reference | M05, M11; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `stage` | Clinician stage and staging-system version / Stade clinique et version du système | structured | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `studies` | Imaging report references / Références d’imagerie | reference | M12; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `performance` | Approved functional assessment reference / Référence d’évaluation fonctionnelle approuvée | structured | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `mdt` | Multidisciplinary decision / Décision multidisciplinaire | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `protocol` | Approved protocol reference / Référence de protocole approuvé | reference | M30; OWNER_REFERENCE_VALIDATION_REQUIRED |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Save permitted draft; Open related signed note M05; Open verified investigation; Start treatment phase after approved review.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

#### M17-P07-S02 — Oncology cycle and treatment record / Cycle et dossier de traitement oncologique

Route `/workforce/clinical/M17-P07-S02` — EXISTING_CANONICAL. Layout F. Preserved canonical label: Oncology treatment record. Primary action: Record specialty treatment facts (not authorize or administer a medication).

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `cycle` | Cycle and session identity / Identité du cycle et de la séance | reference | M17; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `regimen` | Approved regimen version and signed order / Version du protocole et prescription signée | reference | M30, M08; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `prerequisites` | Current laboratory and safety checks / Examens biologiques et contrôles actuels | reference | M11, M07, M06; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `release` | Medication release and fulfillment / Autorisation et délivrance médicamenteuse | reference | M13; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `administration` | Actual administration evidence / Preuve d’administration réelle | reference | M09; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `consent` | Consent evidence / Preuve de consentement | reference | M32; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `independent_check` | Required independent verification / Vérification indépendante requise | review | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Review and start treatment phase (m17:advance; ASSESSED only); Open shared order workflow; Record follow-up when eligible; Document hold/exception through approved owner.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

#### M17-P07-S03 — Oncology response and supportive care / Réponse oncologique et soins de support

Route `/workforce/clinical/M17-P07-S03` — EXISTING_CANONICAL. Layout F. Preserved canonical label: Oncology follow-up. Primary action: Record reviewed follow-up; schedule/resolve separately.

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `response` | Clinician-reviewed response criteria and findings / Critères et constatations de réponse revus | structured | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `toxicity` | Clinician-recorded toxicity assessment / Évaluation de toxicité par le clinicien | structured | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `results` | Reviewed investigations / Examens revus | reference | M11, M12; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `support` | Supportive care and nursing plan / Soins de support et plan infirmier | reference | M10; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `referral` | Referral and handover / Orientation et transmission | reference | M16; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `followup` | Next review and responsible team / Prochaine revue et équipe responsable | followup | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Schedule follow-up (m17:followup); Resolve attendance COMPLETED/MISSED (m17:followup), not clinical closure; Open episode closure review M17-S04 (m17:close); Open related approved records.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

**Specialty negative case:** Regimen version changes; prerequisite unavailable; dose/order mismatch; treatment held. Show blockers, independent review, actual administration only from M09; do not calculate regimens or automatically resume a held cycle.

| Planned test | Scenario | Expected outcome |
|---|---|---|
| P07-T01 | Authorized clinician opens assigned Oncology home and current episode | Correct package revision, role, patient identity and visible only authorized rows; navigate to each of three exact screen IDs. No duplicate patient/episode records. |
| P07-T02 | Attempt to enroll inactive or unapproved Oncology package | Backend refusal; no new episode, no misleading success, no implicit role grant; ordinary care continues. |
| P07-T03 | Submit typed assessment and amend after reloading it in the other language | Stable field IDs and values preserved; append-only amendment references same episode and correct current revision; no localized labels used as keys; approved schema required. |
| P07-T04 | Regimen version changes; prerequisite unavailable; dose/order mismatch; treatment held | Show blockers, independent review, actual administration only from M09; do not calculate regimens or automatically resume a held cycle. |
| P07-T05 | Related owner result unavailable or corrected after treatment/episode closure | No duplicate owner data; expose unavailable/amended state, reopen or reassign review task through owner; close only under approved closure prerequisites; no silent loss of responsibility. |
| P07-T06 | 320px French layout and keyboard navigation with long patient names, pending review and failed submission | No page overflow, clipped primary action, hidden clinical context or color-only status; preserved authorized draft, accessible error summary and focus. |

### M17-P08 — Rehabilitation / Réadaptation

Code `REHABILITATION` · EXISTING_NARRATIVE_ENHANCEMENT_PROPOSED · Base roles: R02 Specialist physician, R06 Ward nurse (candidate only).

**First screen:** G-S04 existing task hub with package-specific presentation; list route M17-S01, filter package only after server verifies assignment. **Primary worklists:** Therapy appointments; assigned sessions; goals due for review; equipment/assistance needs; discharge planning. Show affected side, precautions, mobility/assistance and source status before session.

**Layout:** urgent exceptions; quick actions; assigned worklist; results and follow-up tasks; optional verified statistics. Responsive mobile task cards, consistent shared Warm Clinical tokens. No glow, no duplicated sidebar, no clinical values abbreviated.

**Sidebar** (filter all links by verified role and record permissions):

- My work / Mon travail: G-S04, M17-S01, M02-S01
- Specialty care / Soins spécialisés: M17-S02, M17-S03, M17-P08-S01, M17-P08-S02, M17-P08-S03, M17-S04
- Related work / Travail associé: M02-S01, M04-S02, M05-S01, M06-S04, M10-S01, M16-S01, M30-S01, M31-S01
- Support / Assistance: G-S06, G-S07, G-S11

**Shared workflow:** select verified patient/encounter → M17-S02 enrollment with approved pathway → M17-S03 overview → assessment → reviewed treatment phase → actual treatment record and shared orders → follow-up/review → M17-S04 closure or approved handover. Keep owner results, obligations, treatment delivery and financial state independent.

#### M17-P08-S01 — Rehabilitation assessment / Évaluation de réadaptation

Route `/workforce/clinical/M17-P08-S01` — EXISTING_CANONICAL. Layout F. Preserved canonical label: Rehabilitation assessment. Primary action: Record reviewed assessment.

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `history` | Functional history and precautions / Antécédents fonctionnels et précautions | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `function` | Functional assessment with scale version / Évaluation fonctionnelle avec version d’échelle | structured | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `laterality` | Affected site/side / Localisation/côté atteint | body_map | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `measurements` | Relevant measurements / Mesures pertinentes | reference | M06; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `goals` | Patient-agreed functional goals / Objectifs fonctionnels convenus | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `plan` | Therapy plan and clinician / Plan de thérapie et clinicien | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Save permitted draft; Open related signed note M05; Open verified investigation; Start treatment phase after approved review.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

#### M17-P08-S02 — Therapy session record / Dossier de séance de réadaptation

Route `/workforce/clinical/M17-P08-S02` — EXISTING_CANONICAL. Layout F. Preserved canonical label: Rehabilitation treatment record. Primary action: Record specialty treatment facts (not authorize or administer a medication).

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `session` | Session and appointment reference / Référence séance et rendez-vous | reference | M02; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `intervention` | Intervention performed / Intervention réalisée | structured | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `assistance` | Assistance/equipment used / Assistance/équipement utilisé | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `tolerance` | Tolerance and response / Tolérance et réponse | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `measurements` | Recorded measurements / Mesures enregistrées | reference | M06; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `performed` | Actual session time and therapist / Heure réelle et thérapeute | event | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `exception` | Safety event or missed session / Événement de sécurité ou absence | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Review and start treatment phase (m17:advance; ASSESSED only); Open shared order workflow; Record follow-up when eligible; Document hold/exception through approved owner.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

#### M17-P08-S03 — Functional progress and discharge / Progression fonctionnelle et sortie

Route `/workforce/clinical/M17-P08-S03` — EXISTING_CANONICAL. Layout F. Preserved canonical label: Rehabilitation follow-up. Primary action: Record reviewed follow-up; schedule/resolve separately.

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `progress` | Functional reassessment / Réévaluation fonctionnelle | structured | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `goals` | Goal progress / Progression des objectifs | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `aids` | Aids and support requirements / Besoins d’aides et de soutien | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `home_plan` | Home plan / Plan à domicile | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `handover` | Discharge and referral coordination / Coordination sortie et orientation | reference | M04, M16; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `followup` | Review and owner / Revue et responsable | followup | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Schedule follow-up (m17:followup); Resolve attendance COMPLETED/MISSED (m17:followup), not clinical closure; Open episode closure review M17-S04 (m17:close); Open related approved records.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

**Specialty negative case:** Unapproved scale; wrong side; session aborted or duplicate attendance. Preserve baseline, label no outcome; do not mark planned treatment completed; append session correction with reason.

| Planned test | Scenario | Expected outcome |
|---|---|---|
| P08-T01 | Authorized clinician opens assigned Rehabilitation home and current episode | Correct package revision, role, patient identity and visible only authorized rows; navigate to each of three exact screen IDs. No duplicate patient/episode records. |
| P08-T02 | Attempt to enroll inactive or unapproved Rehabilitation package | Backend refusal; no new episode, no misleading success, no implicit role grant; ordinary care continues. |
| P08-T03 | Submit typed assessment and amend after reloading it in the other language | Stable field IDs and values preserved; append-only amendment references same episode and correct current revision; no localized labels used as keys; approved schema required. |
| P08-T04 | Unapproved scale; wrong side; session aborted or duplicate attendance | Preserve baseline, label no outcome; do not mark planned treatment completed; append session correction with reason. |
| P08-T05 | Related owner result unavailable or corrected after treatment/episode closure | No duplicate owner data; expose unavailable/amended state, reopen or reassign review task through owner; close only under approved closure prerequisites; no silent loss of responsibility. |
| P08-T06 | 320px French layout and keyboard navigation with long patient names, pending review and failed submission | No page overflow, clipped primary action, hidden clinical context or color-only status; preserved authorized draft, accessible error summary and focus. |

### M17-P09 — Ophthalmology / Ophtalmologie

Code `OPHTHALMOLOGY` · PROPOSED_NOT_REGISTERED · Base roles: R02 Specialist physician (candidate only).

**First screen:** G-S04 existing task hub with package-specific presentation; list route M17-S01, filter package only after server verifies assignment. **Primary worklists:** Eye clinic appointments; awaiting acuity/refraction; imaging/test review; procedures; postoperative follow-up. Eye-specific assessment with right/left/both explicitly separated; no silent copying between sides.

**Layout:** urgent exceptions; quick actions; assigned worklist; results and follow-up tasks; optional verified statistics. Responsive mobile task cards, consistent shared Warm Clinical tokens. No glow, no duplicated sidebar, no clinical values abbreviated.

**Sidebar** (filter all links by verified role and record permissions):

- My work / Mon travail: G-S04, M17-S01, M02-S01
- Specialty care / Soins spécialisés: M17-S02, M17-S03, M17-P09-S01, M17-P09-S02, M17-P09-S03, M17-S04
- Related work / Travail associé: M02-S01, M05-S01, M06-S04, M07-S01, M08-S01, M11-S01, M12-S01, M14-S01, M16-S01, M30-S01, M31-S01, M32-S01
- Support / Assistance: G-S06, G-S07, G-S11

**Shared workflow:** select verified patient/encounter → M17-S02 enrollment with approved pathway → M17-S03 overview → assessment → reviewed treatment phase → actual treatment record and shared orders → follow-up/review → M17-S04 closure or approved handover. Keep owner results, obligations, treatment delivery and financial state independent.

#### M17-P09-S01 — Eye examination / Examen ophtalmologique

Route `/workforce/clinical/M17-P09-S01` — PROPOSED_NOT_ROUTABLE_UNTIL_APPROVED. Layout F. Primary action: Record reviewed assessment.

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `history` | Eye symptoms and history / Symptômes et antécédents oculaires | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `acuity` | Visual acuity by eye and correction condition / Acuité visuelle par œil et correction | eye_measure | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `refraction` | Refraction by eye and method / Réfraction par œil et méthode | eye_measure | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `pressure` | Intraocular pressure and method / Pression intraoculaire et méthode | eye_measure | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `exam` | Anterior/posterior segment findings / Constatations segments antérieur/postérieur | eye_findings | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `studies` | Visual field and imaging reports / Champ visuel et comptes rendus d’imagerie | reference | M12; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `assessment` | Clinician assessment / Évaluation clinique | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Save permitted draft; Open related signed note M05; Open verified investigation; Start treatment phase after approved review.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

#### M17-P09-S02 — Eye treatment and procedure record / Traitement et dossier d’acte ophtalmologique

Route `/workforce/clinical/M17-P09-S02` — PROPOSED_NOT_ROUTABLE_UNTIL_APPROVED. Layout F. Primary action: Record specialty treatment facts (not authorize or administer a medication).

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `side` | Intended eye/laterality / Œil/côté prévu | laterality | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `plan` | Clinical treatment plan / Plan de traitement clinique | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `orders` | Signed medication orders / Prescriptions signées | reference | M08; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `optical` | Optical prescription assessment record / Évaluation de prescription optique | eye_measure | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `procedure` | Procedure readiness and performed record / Préparation et réalisation de l’acte | reference | M14; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `consent` | Eye-specific consent evidence / Preuve de consentement spécifique à l’œil | reference | M32; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `instructions` | Reviewed patient instructions / Consignes patient revues | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Review and start treatment phase (m17:advance; ASSESSED only); Open shared order workflow; Record follow-up when eligible; Document hold/exception through approved owner.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

#### M17-P09-S03 — Vision and postoperative review / Suivi visuel et postopératoire

Route `/workforce/clinical/M17-P09-S03` — PROPOSED_NOT_ROUTABLE_UNTIL_APPROVED. Layout F. Primary action: Record reviewed follow-up; schedule/resolve separately.

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `side` | Reviewed eye / Œil revu | laterality | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `acuity` | Repeat acuity and method / Nouvelle acuité et méthode | eye_measure | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `exam` | Healing and eye findings / Cicatrisation et constatations oculaires | eye_findings | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `results` | Reviewed reports / Comptes rendus revus | reference | M12; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `review` | Treatment response and complications / Réponse au traitement et complications | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `followup` | Review date and owner / Date et responsable du suivi | followup | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Schedule follow-up (m17:followup); Resolve attendance COMPLETED/MISSED (m17:followup), not clinical closure; Open episode closure review M17-S04 (m17:close); Open related approved records.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

**Specialty negative case:** Right/left mismatch; unknown acuity scale; missing calibration; wrong-side procedure. Block wrong-side commit; retain original scale/unit/source; no automated visual diagnosis or pressure threshold.

| Planned test | Scenario | Expected outcome |
|---|---|---|
| P09-T01 | Authorized clinician opens assigned Ophthalmology home and current episode | Correct package revision, role, patient identity and visible only authorized rows; navigate to each of three exact screen IDs. No duplicate patient/episode records. |
| P09-T02 | Attempt to enroll inactive or unapproved Ophthalmology package | Backend refusal; no new episode, no misleading success, no implicit role grant; ordinary care continues. |
| P09-T03 | Submit typed assessment and amend after reloading it in the other language | Stable field IDs and values preserved; append-only amendment references same episode and correct current revision; no localized labels used as keys; approved schema required. |
| P09-T04 | Right/left mismatch; unknown acuity scale; missing calibration; wrong-side procedure | Block wrong-side commit; retain original scale/unit/source; no automated visual diagnosis or pressure threshold. |
| P09-T05 | Related owner result unavailable or corrected after treatment/episode closure | No duplicate owner data; expose unavailable/amended state, reopen or reassign review task through owner; close only under approved closure prerequisites; no silent loss of responsibility. |
| P09-T06 | 320px French layout and keyboard navigation with long patient names, pending review and failed submission | No page overflow, clipped primary action, hidden clinical context or color-only status; preserved authorized draft, accessible error summary and focus. |

### M17-P10 — ENT and audiology / ORL et audiologie

Code `ENT_AUDIOLOGY` · PROPOSED_NOT_REGISTERED · Base roles: R02 Specialist physician (candidate only).

**First screen:** G-S04 existing task hub with package-specific presentation; list route M17-S01, filter package only after server verifies assignment. **Primary worklists:** ENT clinic; audiology tests; pending reports; procedure readiness; hearing follow-up. Ear side and measurement method visible; privacy for hearing data, readable chart alternative.

**Layout:** urgent exceptions; quick actions; assigned worklist; results and follow-up tasks; optional verified statistics. Responsive mobile task cards, consistent shared Warm Clinical tokens. No glow, no duplicated sidebar, no clinical values abbreviated.

**Sidebar** (filter all links by verified role and record permissions):

- My work / Mon travail: G-S04, M17-S01, M02-S01
- Specialty care / Soins spécialisés: M17-S02, M17-S03, M17-P10-S01, M17-P10-S02, M17-P10-S03, M17-S04
- Related work / Travail associé: M02-S01, M05-S01, M06-S04, M07-S01, M08-S01, M11-S01, M12-S01, M14-S01, M16-S01, M31-S01, M32-S01
- Support / Assistance: G-S06, G-S07, G-S11

**Shared workflow:** select verified patient/encounter → M17-S02 enrollment with approved pathway → M17-S03 overview → assessment → reviewed treatment phase → actual treatment record and shared orders → follow-up/review → M17-S04 closure or approved handover. Keep owner results, obligations, treatment delivery and financial state independent.

#### M17-P10-S01 — ENT and hearing assessment / Évaluation ORL et auditive

Route `/workforce/clinical/M17-P10-S01` — PROPOSED_NOT_ROUTABLE_UNTIL_APPROVED. Layout F. Primary action: Record reviewed assessment.

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `history` | Symptoms and ENT history / Symptômes et antécédents ORL | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `exam` | Ear/nose/throat examination / Examen oreille/nez/gorge | body_map | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `otoscopy` | Ear-specific findings / Constatations par oreille | eye_findings | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `audiogram` | Audiogram observations and method / Observations audiogramme et méthode | audiogram | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `vestibular` | Vestibular assessment reference / Référence d’évaluation vestibulaire | structured | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `investigations` | Released investigations / Examens publiés | reference | M11, M12; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `assessment` | Clinician assessment / Évaluation clinique | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Save permitted draft; Open related signed note M05; Open verified investigation; Start treatment phase after approved review.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

#### M17-P10-S02 — ENT treatment and hearing support / Traitement ORL et aide auditive

Route `/workforce/clinical/M17-P10-S02` — PROPOSED_NOT_ROUTABLE_UNTIL_APPROVED. Layout F. Primary action: Record specialty treatment facts (not authorize or administer a medication).

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `target` | Site and side of planned treatment / Localisation et côté du traitement | body_map | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `plan` | Treatment and hearing support plan / Plan de traitement et aide auditive | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `orders` | Signed treatment orders / Prescriptions signées | reference | M08; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `procedure` | Procedure and safety evidence / Acte et preuve de sécurité | reference | M14; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `device` | Hearing aid/device reference / Référence aide auditive/appareil | reference | M23; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `consent` | Consent evidence / Preuve de consentement | reference | M32; OWNER_REFERENCE_VALIDATION_REQUIRED |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Review and start treatment phase (m17:advance; ASSESSED only); Open shared order workflow; Record follow-up when eligible; Document hold/exception through approved owner.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

#### M17-P10-S03 — ENT follow-up / Suivi ORL

Route `/workforce/clinical/M17-P10-S03` — PROPOSED_NOT_ROUTABLE_UNTIL_APPROVED. Layout F. Primary action: Record reviewed follow-up; schedule/resolve separately.

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `symptoms` | Symptoms and functional response / Symptômes et réponse fonctionnelle | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `repeat` | Repeat audiology evidence / Nouvelle preuve audiologique | audiogram | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `exam` | Repeat site-specific findings / Nouvelles constatations par site | body_map | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `complications` | Complications or device issues / Complications ou problèmes d’appareil | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `followup` | Review and responsible clinician / Revue et clinicien responsable | followup | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `referral` | Referral if required / Orientation si nécessaire | reference | M16; OWNER_REFERENCE_VALIDATION_REQUIRED |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Schedule follow-up (m17:followup); Resolve attendance COMPLETED/MISSED (m17:followup), not clinical closure; Open episode closure review M17-S04 (m17:close); Open related approved records.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

**Specialty negative case:** Unspecified ear, non-comparable audiograms, uncalibrated equipment, procedure target mismatch. Keep air/bone/method and test evidence separate; never infer hearing classification; refer to approved audiology review.

| Planned test | Scenario | Expected outcome |
|---|---|---|
| P10-T01 | Authorized clinician opens assigned ENT and audiology home and current episode | Correct package revision, role, patient identity and visible only authorized rows; navigate to each of three exact screen IDs. No duplicate patient/episode records. |
| P10-T02 | Attempt to enroll inactive or unapproved ENT and audiology package | Backend refusal; no new episode, no misleading success, no implicit role grant; ordinary care continues. |
| P10-T03 | Submit typed assessment and amend after reloading it in the other language | Stable field IDs and values preserved; append-only amendment references same episode and correct current revision; no localized labels used as keys; approved schema required. |
| P10-T04 | Unspecified ear, non-comparable audiograms, uncalibrated equipment, procedure target mismatch | Keep air/bone/method and test evidence separate; never infer hearing classification; refer to approved audiology review. |
| P10-T05 | Related owner result unavailable or corrected after treatment/episode closure | No duplicate owner data; expose unavailable/amended state, reopen or reassign review task through owner; close only under approved closure prerequisites; no silent loss of responsibility. |
| P10-T06 | 320px French layout and keyboard navigation with long patient names, pending review and failed submission | No page overflow, clipped primary action, hidden clinical context or color-only status; preserved authorized draft, accessible error summary and focus. |

### M17-P11 — Nephrology and dialysis / Néphrologie et dialyse

Code `NEPHROLOGY_DIALYSIS` · PROPOSED_NOT_REGISTERED · Base roles: R02 Specialist physician, R06 Ward nurse, R07 Nursing supervisor (candidate only).

**First screen:** G-S04 existing task hub with package-specific presentation; list route M17-S01, filter package only after server verifies assignment. **Primary worklists:** Renal clinic; dialysis schedule; sessions awaiting readiness; access/monitoring exceptions; renal results and follow-ups. Named modality and assigned station; display signed plan, actual values and readiness without controlling equipment.

**Layout:** urgent exceptions; quick actions; assigned worklist; results and follow-up tasks; optional verified statistics. Responsive mobile task cards, consistent shared Warm Clinical tokens. No glow, no duplicated sidebar, no clinical values abbreviated.

**Sidebar** (filter all links by verified role and record permissions):

- My work / Mon travail: G-S04, M17-S01, M02-S01
- Specialty care / Soins spécialisés: M17-S02, M17-S03, M17-P11-S01, M17-P11-S02, M17-P11-S03, M17-S04
- Related work / Travail associé: M02-S01, M04-S02, M05-S01, M06-S04, M07-S01, M08-S01, M09-S01, M10-S01, M11-S01, M12-S01, M13-S01, M16-S01, M23-S01, M30-S01, M36-S01
- Support / Assistance: G-S06, G-S07, G-S11

**Shared workflow:** select verified patient/encounter → M17-S02 enrollment with approved pathway → M17-S03 overview → assessment → reviewed treatment phase → actual treatment record and shared orders → follow-up/review → M17-S04 closure or approved handover. Keep owner results, obligations, treatment delivery and financial state independent.

#### M17-P11-S01 — Renal assessment / Évaluation néphrologique

Route `/workforce/clinical/M17-P11-S01` — PROPOSED_NOT_ROUTABLE_UNTIL_APPROVED. Layout F. Primary action: Record reviewed assessment.

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `history` | Renal history and symptoms / Antécédents rénaux et symptômes | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `diagnosis` | Problem and diagnosis reference / Référence problème et diagnostic | reference | M05; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `labs` | Renal laboratory results / Résultats biologiques rénaux | reference | M11; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `measurements` | Weight, blood pressure and other observations / Poids, pression artérielle et autres observations | reference | M06; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `access` | Vascular/peritoneal access assessment / Évaluation de l’accès vasculaire/péritonéal | structured | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `modality` | Clinician-selected modality and pathway / Modalité et parcours choisis par le clinicien | catalog | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `plan` | Reviewed renal care plan / Plan de soins rénaux revu | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Save permitted draft; Open related signed note M05; Open verified investigation; Start treatment phase after approved review.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

#### M17-P11-S02 — Dialysis and renal treatment record / Dossier de dialyse et traitement rénal

Route `/workforce/clinical/M17-P11-S02` — PROPOSED_NOT_ROUTABLE_UNTIL_APPROVED. Layout F. Primary action: Record specialty treatment facts (not authorize or administer a medication).

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `session` | Dialysis session reference / Référence séance de dialyse | reference | M17; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `prescription` | Signed dialysis treatment plan/order evidence / Plan de dialyse signé/preuve de prescription | reference | M17, M08; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `station` | Assigned station and verified equipment / Poste affecté et équipement vérifié | reference | M02, M23, M36; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `readiness` | Independent pre-session review / Revue indépendante avant séance | review | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `monitoring` | Pre/during/post observation evidence / Preuves des observations avant/pendant/après | reference | M06, M36; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `medications` | Actual medication administration / Administration médicamenteuse réelle | reference | M09; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `session_outcome` | Actual completion/interruption and clinical event / Réalisation/interruption réelle et événement clinique | structured | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `handover` | Post-session handover and owner / Transmission après séance et responsable | reference | M10; OWNER_REFERENCE_VALIDATION_REQUIRED |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Review and start treatment phase (m17:advance; ASSESSED only); Open shared order workflow; Record follow-up when eligible; Document hold/exception through approved owner.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

#### M17-P11-S03 — Renal and dialysis follow-up / Suivi rénal et de dialyse

Route `/workforce/clinical/M17-P11-S03` — PROPOSED_NOT_ROUTABLE_UNTIL_APPROVED. Layout F. Primary action: Record reviewed follow-up; schedule/resolve separately.

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `session_review` | Reviewed session and access status / Séance et accès revus | reference | M17; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `labs` | Reviewed renal investigations / Examens rénaux revus | reference | M11; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `trends` | Measurement trend review / Revue des tendances de mesure | reference | M06; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `complications` | Complications and escalation / Complications et escalade | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `next_session` | Next authorized appointment / Prochain rendez-vous autorisé | reference | M02; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `followup` | Clinical review and owner / Revue clinique et responsable | followup | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Schedule follow-up (m17:followup); Resolve attendance COMPLETED/MISSED (m17:followup), not clinical closure; Open episode closure review M17-S04 (m17:close); Open related approved records.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

**Specialty negative case:** Machine unavailable; mismatched patient/station; unsigned plan; missing monitoring or held session; unknown command outcome. Hold session start until required evidence; document actual interruption; lookup same command before retry; no automated machine settings, fluid removal or dialysis calculations.

| Planned test | Scenario | Expected outcome |
|---|---|---|
| P11-T01 | Authorized clinician opens assigned Nephrology and dialysis home and current episode | Correct package revision, role, patient identity and visible only authorized rows; navigate to each of three exact screen IDs. No duplicate patient/episode records. |
| P11-T02 | Attempt to enroll inactive or unapproved Nephrology and dialysis package | Backend refusal; no new episode, no misleading success, no implicit role grant; ordinary care continues. |
| P11-T03 | Submit typed assessment and amend after reloading it in the other language | Stable field IDs and values preserved; append-only amendment references same episode and correct current revision; no localized labels used as keys; approved schema required. |
| P11-T04 | Machine unavailable; mismatched patient/station; unsigned plan; missing monitoring or held session; unknown command outcome | Hold session start until required evidence; document actual interruption; lookup same command before retry; no automated machine settings, fluid removal or dialysis calculations. |
| P11-T05 | Related owner result unavailable or corrected after treatment/episode closure | No duplicate owner data; expose unavailable/amended state, reopen or reassign review task through owner; close only under approved closure prerequisites; no silent loss of responsibility. |
| P11-T06 | 320px French layout and keyboard navigation with long patient names, pending review and failed submission | No page overflow, clipped primary action, hidden clinical context or color-only status; preserved authorized draft, accessible error summary and focus. |

### M17-P12 — Psychiatry / Psychiatrie

Code `PSYCHIATRY` · PROPOSED_NOT_REGISTERED · Base roles: R02 Specialist physician (candidate only).

**First screen:** G-S04 existing task hub with package-specific presentation; list route M17-S01, filter package only after server verifies assignment. **Primary worklists:** Assigned mental health appointments; pending reviews; confidential care-plan tasks; safety follow-up. Restricted-care scope before rendering; lock/blur PHI on shared workstation; generic notification text.

**Layout:** urgent exceptions; quick actions; assigned worklist; results and follow-up tasks; optional verified statistics. Responsive mobile task cards, consistent shared Warm Clinical tokens. No glow, no duplicated sidebar, no clinical values abbreviated.

**Sidebar** (filter all links by verified role and record permissions):

- My work / Mon travail: G-S04, M17-S01, M02-S01
- Specialty care / Soins spécialisés: M17-S02, M17-S03, M17-P12-S01, M17-P12-S02, M17-P12-S03, M17-S04
- Related work / Travail associé: M01-S03, M02-S01, M04-S02, M05-S01, M07-S01, M08-S01, M09-S01, M10-S01, M16-S01, M31-S01, M32-S01, M33-S04, M37-S01
- Support / Assistance: G-S06, G-S07, G-S11

**Shared workflow:** select verified patient/encounter → M17-S02 enrollment with approved pathway → M17-S03 overview → assessment → reviewed treatment phase → actual treatment record and shared orders → follow-up/review → M17-S04 closure or approved handover. Keep owner results, obligations, treatment delivery and financial state independent.

#### M17-P12-S01 — Mental health assessment / Évaluation de santé mentale

Route `/workforce/clinical/M17-P12-S01` — PROPOSED_NOT_ROUTABLE_UNTIL_APPROVED. Layout F. Primary action: Record reviewed assessment.

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `history` | Relevant psychiatric and medical history / Antécédents psychiatriques et médicaux pertinents | restricted | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `mental_state` | Clinician mental status examination / Examen de l’état mental par le clinicien | restricted | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `assessment` | Reviewed assessment tool and version / Outil d’évaluation revu et version | structured | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `capacity` | Capacity and decision-making evidence / Capacité et preuve de décision | reference | M32; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `medications` | Medication and allergy review / Revue médicaments et allergies | reference | M08, M07; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `support` | Agreed supports and clinical safety considerations / Soutiens convenus et considérations de sécurité | restricted | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `assessment_summary` | Clinician assessment summary / Synthèse clinique | restricted | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Save permitted draft; Open related signed note M05; Open verified investigation; Start treatment phase after approved review.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

#### M17-P12-S02 — Mental health treatment plan / Plan de traitement en santé mentale

Route `/workforce/clinical/M17-P12-S02` — PROPOSED_NOT_ROUTABLE_UNTIL_APPROVED. Layout F. Primary action: Record specialty treatment facts (not authorize or administer a medication).

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `care_goals` | Patient-agreed goals / Objectifs convenus avec le patient | restricted | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `care_plan` | Reviewed clinical care plan / Plan de soins clinique revu | reference | M10; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `orders` | Signed medication orders / Prescriptions signées | reference | M08; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `intervention` | Clinician-authored intervention record / Dossier d’intervention du clinicien | restricted | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `consent` | Consent/legal authority reference / Référence consentement/autorité légale | reference | M32; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `escalation` | Named clinical escalation and handover / Escalade clinique nominative et transmission | reference | M16; OWNER_REFERENCE_VALIDATION_REQUIRED |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Review and start treatment phase (m17:advance; ASSESSED only); Open shared order workflow; Record follow-up when eligible; Document hold/exception through approved owner.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

#### M17-P12-S03 — Mental health follow-up / Suivi de santé mentale

Route `/workforce/clinical/M17-P12-S03` — PROPOSED_NOT_ROUTABLE_UNTIL_APPROVED. Layout F. Primary action: Record reviewed follow-up; schedule/resolve separately.

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `response` | Clinician-assessed response / Réponse évaluée par le clinicien | restricted | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `adverse` | Adverse effects and medication review / Effets indésirables et revue médicamenteuse | reference | M08; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `support` | Support and follow-up arrangements / Soutien et dispositions de suivi | restricted | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `consent` | Current consent and scope / Consentement et périmètre actuels | reference | M32; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `safety` | Reviewed safety and escalation plan / Plan de sécurité et escalade revu | restricted | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `followup` | Named responsible review / Revue avec responsable désigné | followup | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Schedule follow-up (m17:followup); Resolve attendance COMPLETED/MISSED (m17:followup), not clinical closure; Open episode closure review M17-S04 (m17:close); Open related approved records.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

**Specialty negative case:** Unassigned clinician; revoked consent/proxy; sensitive notification; involuntary-treatment authority absent. Enforce record/field-level restrictions and purpose; no broad privileged view or notification disclosure; no automatic coercive decisions; exceptional access only through approved policy.

| Planned test | Scenario | Expected outcome |
|---|---|---|
| P12-T01 | Authorized clinician opens assigned Psychiatry home and current episode | Correct package revision, role, patient identity and visible only authorized rows; navigate to each of three exact screen IDs. No duplicate patient/episode records. |
| P12-T02 | Attempt to enroll inactive or unapproved Psychiatry package | Backend refusal; no new episode, no misleading success, no implicit role grant; ordinary care continues. |
| P12-T03 | Submit typed assessment and amend after reloading it in the other language | Stable field IDs and values preserved; append-only amendment references same episode and correct current revision; no localized labels used as keys; approved schema required. |
| P12-T04 | Unassigned clinician; revoked consent/proxy; sensitive notification; involuntary-treatment authority absent | Enforce record/field-level restrictions and purpose; no broad privileged view or notification disclosure; no automatic coercive decisions; exceptional access only through approved policy. |
| P12-T05 | Related owner result unavailable or corrected after treatment/episode closure | No duplicate owner data; expose unavailable/amended state, reopen or reassign review task through owner; close only under approved closure prerequisites; no silent loss of responsibility. |
| P12-T06 | 320px French layout and keyboard navigation with long patient names, pending review and failed submission | No page overflow, clipped primary action, hidden clinical context or color-only status; preserved authorized draft, accessible error summary and focus. |

### M17-P13 — Neurology / Neurologie

Code `NEUROLOGY` · PROPOSED_NOT_REGISTERED · Base roles: R02 Specialist physician (candidate only).

**First screen:** G-S04 existing task hub with package-specific presentation; list route M17-S01, filter package only after server verifies assignment. **Primary worklists:** Neurology appointments; acute referrals; EEG/imaging review; repeated examinations; follow-up. Clinician-verified onset and examination time, laterality and approved neurological assessment version.

**Layout:** urgent exceptions; quick actions; assigned worklist; results and follow-up tasks; optional verified statistics. Responsive mobile task cards, consistent shared Warm Clinical tokens. No glow, no duplicated sidebar, no clinical values abbreviated.

**Sidebar** (filter all links by verified role and record permissions):

- My work / Mon travail: G-S04, M17-S01, M02-S01
- Specialty care / Soins spécialisés: M17-S02, M17-S03, M17-P13-S01, M17-P13-S02, M17-P13-S03, M17-S04
- Related work / Travail associé: M02-S01, M04-S02, M05-S01, M06-S04, M07-S01, M08-S01, M09-S01, M11-S01, M12-S01, M16-S01, M30-S01, M31-S01
- Support / Assistance: G-S06, G-S07, G-S11

**Shared workflow:** select verified patient/encounter → M17-S02 enrollment with approved pathway → M17-S03 overview → assessment → reviewed treatment phase → actual treatment record and shared orders → follow-up/review → M17-S04 closure or approved handover. Keep owner results, obligations, treatment delivery and financial state independent.

#### M17-P13-S01 — Neurological assessment / Évaluation neurologique

Route `/workforce/clinical/M17-P13-S01` — PROPOSED_NOT_ROUTABLE_UNTIL_APPROVED. Layout F. Primary action: Record reviewed assessment.

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `history` | Symptoms and history / Symptômes et antécédents | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `onset` | Onset and source/uncertainty / Début et source/incertitude | event | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `exam` | Neurological examination findings by domain/site / Constatations neurologiques par domaine/site | structured | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `side` | Affected side / Côté atteint | laterality | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `scale` | Clinician assessment and approved scale version / Évaluation clinique et version d’échelle approuvée | structured | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `studies` | EEG/imaging and laboratory evidence / Preuves EEG/imagerie et laboratoire | reference | M11, M12; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `assessment` | Clinical assessment / Évaluation clinique | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Save permitted draft; Open related signed note M05; Open verified investigation; Start treatment phase after approved review.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

#### M17-P13-S02 — Neurology care record / Dossier de soins neurologiques

Route `/workforce/clinical/M17-P13-S02` — PROPOSED_NOT_ROUTABLE_UNTIL_APPROVED. Layout F. Primary action: Record specialty treatment facts (not authorize or administer a medication).

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `plan` | Care plan and goals / Plan de soins et objectifs | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `orders` | Signed treatments and tests / Prescriptions et examens signés | reference | M08, M11, M12; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `monitoring` | Repeated observations / Observations répétées | reference | M06; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `care` | Nursing or rehabilitation coordination / Coordination infirmière/réadaptation | reference | M10, M17; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `referral` | Urgent referral/transfer decision / Décision d’orientation/transfert urgent | reference | M16; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `handover` | Responsible receiving team / Équipe destinataire responsable | reference | M04; OWNER_REFERENCE_VALIDATION_REQUIRED |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Review and start treatment phase (m17:advance; ASSESSED only); Open shared order workflow; Record follow-up when eligible; Document hold/exception through approved owner.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

#### M17-P13-S03 — Neurology progress review / Suivi neurologique

Route `/workforce/clinical/M17-P13-S03` — PROPOSED_NOT_ROUTABLE_UNTIL_APPROVED. Layout F. Primary action: Record reviewed follow-up; schedule/resolve separately.

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `exam` | Repeat examination and time / Nouvel examen et heure | structured | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `function` | Functional status and change / État fonctionnel et évolution | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `results` | Released investigation review / Revue des examens publiés | reference | M11, M12; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `medication` | Treatment and adverse effects review / Revue traitement et effets indésirables | reference | M08; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `escalation` | Escalation/rehabilitation plan / Plan escalade/réadaptation | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `followup` | Review owner and date / Responsable et date du suivi | followup | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Schedule follow-up (m17:followup); Resolve attendance COMPLETED/MISSED (m17:followup), not clinical closure; Open episode closure review M17-S04 (m17:close); Open related approved records.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

**Specialty negative case:** Unknown onset; incomplete score; inconsistent laterality; urgent deterioration. Do not calculate or infer clinical score, onset or automatic diagnosis; retain time provenance and route to approved urgent pathway.

| Planned test | Scenario | Expected outcome |
|---|---|---|
| P13-T01 | Authorized clinician opens assigned Neurology home and current episode | Correct package revision, role, patient identity and visible only authorized rows; navigate to each of three exact screen IDs. No duplicate patient/episode records. |
| P13-T02 | Attempt to enroll inactive or unapproved Neurology package | Backend refusal; no new episode, no misleading success, no implicit role grant; ordinary care continues. |
| P13-T03 | Submit typed assessment and amend after reloading it in the other language | Stable field IDs and values preserved; append-only amendment references same episode and correct current revision; no localized labels used as keys; approved schema required. |
| P13-T04 | Unknown onset; incomplete score; inconsistent laterality; urgent deterioration | Do not calculate or infer clinical score, onset or automatic diagnosis; retain time provenance and route to approved urgent pathway. |
| P13-T05 | Related owner result unavailable or corrected after treatment/episode closure | No duplicate owner data; expose unavailable/amended state, reopen or reassign review task through owner; close only under approved closure prerequisites; no silent loss of responsibility. |
| P13-T06 | 320px French layout and keyboard navigation with long patient names, pending review and failed submission | No page overflow, clipped primary action, hidden clinical context or color-only status; preserved authorized draft, accessible error summary and focus. |

### M17-P14 — Gastroenterology / Gastro-entérologie

Code `GASTROENTEROLOGY` · PROPOSED_NOT_REGISTERED · Base roles: R02 Specialist physician (candidate only).

**First screen:** G-S04 existing task hub with package-specific presentation; list route M17-S01, filter package only after server verifies assignment. **Primary worklists:** GI clinic; pending endoscopy; investigation review; preparation/readiness; pathology follow-up. Procedure readiness and specimen tracking separate from results and clinician interpretation.

**Layout:** urgent exceptions; quick actions; assigned worklist; results and follow-up tasks; optional verified statistics. Responsive mobile task cards, consistent shared Warm Clinical tokens. No glow, no duplicated sidebar, no clinical values abbreviated.

**Sidebar** (filter all links by verified role and record permissions):

- My work / Mon travail: G-S04, M17-S01, M02-S01
- Specialty care / Soins spécialisés: M17-S02, M17-S03, M17-P14-S01, M17-P14-S02, M17-P14-S03, M17-S04
- Related work / Travail associé: M02-S01, M04-S02, M05-S01, M06-S04, M07-S01, M08-S01, M09-S01, M10-S01, M11-S01, M12-S01, M14-S01, M16-S01, M31-S01, M32-S01
- Support / Assistance: G-S06, G-S07, G-S11

**Shared workflow:** select verified patient/encounter → M17-S02 enrollment with approved pathway → M17-S03 overview → assessment → reviewed treatment phase → actual treatment record and shared orders → follow-up/review → M17-S04 closure or approved handover. Keep owner results, obligations, treatment delivery and financial state independent.

#### M17-P14-S01 — Gastrointestinal assessment / Évaluation gastro-intestinale

Route `/workforce/clinical/M17-P14-S01` — PROPOSED_NOT_ROUTABLE_UNTIL_APPROVED. Layout F. Primary action: Record reviewed assessment.

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `history` | GI symptoms and relevant history / Symptômes digestifs et antécédents pertinents | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `exam` | Clinical examination findings / Constatations cliniques | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `measurements` | Relevant observations / Observations pertinentes | reference | M06; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `labs` | Laboratory results / Résultats biologiques | reference | M11; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `studies` | Imaging/endoscopy report references / Références d’imagerie/endoscopie | reference | M12, M14; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `assessment` | Clinical assessment and indication / Évaluation clinique et indication | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Save permitted draft; Open related signed note M05; Open verified investigation; Start treatment phase after approved review.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

#### M17-P14-S02 — GI treatment and endoscopy record / Traitement digestif et dossier d’endoscopie

Route `/workforce/clinical/M17-P14-S02` — PROPOSED_NOT_ROUTABLE_UNTIL_APPROVED. Layout F. Primary action: Record specialty treatment facts (not authorize or administer a medication).

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `plan` | Reviewed treatment plan / Plan de traitement revu | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `orders` | Signed medication and investigation orders / Prescriptions et examens signés | reference | M08, M11, M12; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `procedure` | Endoscopy/procedure request and actual record / Demande et dossier réel d’endoscopie/acte | reference | M14; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `prep` | Preparation/readiness checks / Contrôles préparation/prêt | review | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `consent` | Consent and authority / Consentement et autorité | reference | M32; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `specimens` | Specimen IDs and accession references / Identifiants prélèvements et admissions laboratoire | reference | M11; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `recovery` | Recovery and receiving team / Réveil et équipe destinataire | reference | M14; OWNER_REFERENCE_VALIDATION_REQUIRED |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Review and start treatment phase (m17:advance; ASSESSED only); Open shared order workflow; Record follow-up when eligible; Document hold/exception through approved owner.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

#### M17-P14-S03 — GI and pathology follow-up / Suivi digestif et anatomopathologique

Route `/workforce/clinical/M17-P14-S03` — PROPOSED_NOT_ROUTABLE_UNTIL_APPROVED. Layout F. Primary action: Record reviewed follow-up; schedule/resolve separately.

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `report` | Reviewed procedure report / Compte rendu d’acte revu | reference | M12, M14; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `pathology` | Released pathology and amendments / Anatomopathologie publiée et amendements | reference | M11; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `response` | Response and complications / Réponse et complications | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `instructions` | Aftercare instructions / Consignes après soins | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `referral` | Referral and handover / Orientation et transmission | reference | M16; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `followup` | Clinical follow-up and owner / Suivi clinique et responsable | followup | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Schedule follow-up (m17:followup); Resolve attendance COMPLETED/MISSED (m17:followup), not clinical closure; Open episode closure review M17-S04 (m17:close); Open related approved records.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

**Specialty negative case:** Preparation incomplete; procedure consent missing; specimen mismatch; report amended after closure. Hold non-emergency procedure per approved policy; retain specimen chain and pending review; reassign review obligation after encounter closure.

| Planned test | Scenario | Expected outcome |
|---|---|---|
| P14-T01 | Authorized clinician opens assigned Gastroenterology home and current episode | Correct package revision, role, patient identity and visible only authorized rows; navigate to each of three exact screen IDs. No duplicate patient/episode records. |
| P14-T02 | Attempt to enroll inactive or unapproved Gastroenterology package | Backend refusal; no new episode, no misleading success, no implicit role grant; ordinary care continues. |
| P14-T03 | Submit typed assessment and amend after reloading it in the other language | Stable field IDs and values preserved; append-only amendment references same episode and correct current revision; no localized labels used as keys; approved schema required. |
| P14-T04 | Preparation incomplete; procedure consent missing; specimen mismatch; report amended after closure | Hold non-emergency procedure per approved policy; retain specimen chain and pending review; reassign review obligation after encounter closure. |
| P14-T05 | Related owner result unavailable or corrected after treatment/episode closure | No duplicate owner data; expose unavailable/amended state, reopen or reassign review task through owner; close only under approved closure prerequisites; no silent loss of responsibility. |
| P14-T06 | 320px French layout and keyboard navigation with long patient names, pending review and failed submission | No page overflow, clipped primary action, hidden clinical context or color-only status; preserved authorized draft, accessible error summary and focus. |

### M17-P15 — Pulmonology / Pneumologie

Code `PULMONOLOGY` · PROPOSED_NOT_REGISTERED · Base roles: R02 Specialist physician (candidate only).

**First screen:** G-S04 existing task hub with package-specific presentation; list route M17-S01, filter package only after server verifies assignment. **Primary worklists:** Respiratory clinic; spirometry and imaging review; oxygen/respiratory observations; isolation/IPC tasks where supported; follow-ups. Display modality, measurement method and oxygen/device context; avoid unsupported pulmonary scoring.

**Layout:** urgent exceptions; quick actions; assigned worklist; results and follow-up tasks; optional verified statistics. Responsive mobile task cards, consistent shared Warm Clinical tokens. No glow, no duplicated sidebar, no clinical values abbreviated.

**Sidebar** (filter all links by verified role and record permissions):

- My work / Mon travail: G-S04, M17-S01, M02-S01
- Specialty care / Soins spécialisés: M17-S02, M17-S03, M17-P15-S01, M17-P15-S02, M17-P15-S03, M17-S04
- Related work / Travail associé: M02-S01, M04-S02, M05-S01, M06-S04, M07-S01, M08-S01, M09-S01, M10-S01, M11-S01, M12-S01, M16-S01, M30-S01, M36-S01
- Support / Assistance: G-S06, G-S07, G-S11

**Shared workflow:** select verified patient/encounter → M17-S02 enrollment with approved pathway → M17-S03 overview → assessment → reviewed treatment phase → actual treatment record and shared orders → follow-up/review → M17-S04 closure or approved handover. Keep owner results, obligations, treatment delivery and financial state independent.

#### M17-P15-S01 — Respiratory assessment / Évaluation respiratoire

Route `/workforce/clinical/M17-P15-S01` — PROPOSED_NOT_ROUTABLE_UNTIL_APPROVED. Layout F. Primary action: Record reviewed assessment.

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `history` | Respiratory symptoms and exposure history / Symptômes respiratoires et expositions | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `exam` | Respiratory examination / Examen respiratoire | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `measurements` | Respiratory observations and oxygen context / Observations respiratoires et contexte oxygène | reference | M06; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `spirometry` | Spirometry data and test quality evidence / Données spirométrie et qualité du test | series | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `studies` | Released imaging/lab reports / Comptes rendus d’imagerie/laboratoire publiés | reference | M11, M12; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `assessment` | Clinician assessment and precautions / Évaluation clinique et précautions | structured | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Save permitted draft; Open related signed note M05; Open verified investigation; Start treatment phase after approved review.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

#### M17-P15-S02 — Respiratory treatment record / Dossier de traitement respiratoire

Route `/workforce/clinical/M17-P15-S02` — PROPOSED_NOT_ROUTABLE_UNTIL_APPROVED. Layout F. Primary action: Record specialty treatment facts (not authorize or administer a medication).

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `plan` | Reviewed respiratory care plan / Plan de soins respiratoires revu | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `orders` | Signed treatments / Prescriptions signées | reference | M08; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `delivery` | Actual medication/therapy delivery evidence / Preuve de traitement/administration réelle | reference | M09, M10; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `monitoring` | Observations and equipment context / Observations et contexte équipement | reference | M06, M36; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `education` | Patient education and technique review / Éducation patient et revue technique | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `referral` | Referral and precaution handover / Orientation et transmission des précautions | reference | M16; OWNER_REFERENCE_VALIDATION_REQUIRED |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Review and start treatment phase (m17:advance; ASSESSED only); Open shared order workflow; Record follow-up when eligible; Document hold/exception through approved owner.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

#### M17-P15-S03 — Respiratory follow-up / Suivi respiratoire

Route `/workforce/clinical/M17-P15-S03` — PROPOSED_NOT_ROUTABLE_UNTIL_APPROVED. Layout F. Primary action: Record reviewed follow-up; schedule/resolve separately.

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `symptoms` | Symptoms and functional review / Revue symptômes et fonction | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `trends` | Respiratory measurement trends / Tendances des mesures respiratoires | reference | M06; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `studies` | Reviewed investigations / Examens revus | reference | M11, M12; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `med_review` | Treatment adherence and adverse effects / Observance et effets indésirables | reference | M08; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `precautions` | Reviewed precautions / Précautions revues | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `followup` | Review and owner / Revue et responsable | followup | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Schedule follow-up (m17:followup); Resolve attendance COMPLETED/MISSED (m17:followup), not clinical closure; Open episode closure review M17-S04 (m17:close); Open related approved records.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

**Specialty negative case:** Missing quality evidence or device association; unapproved reference equation; unresolved respiratory alert. Do not calculate predicted values or infer normal/abnormal; keep device data quarantine, clinical escalation and outcome separate.

| Planned test | Scenario | Expected outcome |
|---|---|---|
| P15-T01 | Authorized clinician opens assigned Pulmonology home and current episode | Correct package revision, role, patient identity and visible only authorized rows; navigate to each of three exact screen IDs. No duplicate patient/episode records. |
| P15-T02 | Attempt to enroll inactive or unapproved Pulmonology package | Backend refusal; no new episode, no misleading success, no implicit role grant; ordinary care continues. |
| P15-T03 | Submit typed assessment and amend after reloading it in the other language | Stable field IDs and values preserved; append-only amendment references same episode and correct current revision; no localized labels used as keys; approved schema required. |
| P15-T04 | Missing quality evidence or device association; unapproved reference equation; unresolved respiratory alert | Do not calculate predicted values or infer normal/abnormal; keep device data quarantine, clinical escalation and outcome separate. |
| P15-T05 | Related owner result unavailable or corrected after treatment/episode closure | No duplicate owner data; expose unavailable/amended state, reopen or reassign review task through owner; close only under approved closure prerequisites; no silent loss of responsibility. |
| P15-T06 | 320px French layout and keyboard navigation with long patient names, pending review and failed submission | No page overflow, clipped primary action, hidden clinical context or color-only status; preserved authorized draft, accessible error summary and focus. |

### M17-P16 — Urology / Urologie

Code `UROLOGY` · PROPOSED_NOT_REGISTERED · Base roles: R02 Specialist physician (candidate only).

**First screen:** G-S04 existing task hub with package-specific presentation; list route M17-S01, filter package only after server verifies assignment. **Primary worklists:** Urology clinic; investigations; procedure list; device/catheter care; follow-up. Relevant anatomy/site and patient dignity, consent and privacy; catheter tasks from nursing owner.

**Layout:** urgent exceptions; quick actions; assigned worklist; results and follow-up tasks; optional verified statistics. Responsive mobile task cards, consistent shared Warm Clinical tokens. No glow, no duplicated sidebar, no clinical values abbreviated.

**Sidebar** (filter all links by verified role and record permissions):

- My work / Mon travail: G-S04, M17-S01, M02-S01
- Specialty care / Soins spécialisés: M17-S02, M17-S03, M17-P16-S01, M17-P16-S02, M17-P16-S03, M17-S04
- Related work / Travail associé: M02-S01, M04-S02, M05-S01, M06-S04, M07-S01, M08-S01, M09-S01, M10-S01, M11-S01, M12-S01, M14-S01, M16-S01, M31-S01, M32-S01
- Support / Assistance: G-S06, G-S07, G-S11

**Shared workflow:** select verified patient/encounter → M17-S02 enrollment with approved pathway → M17-S03 overview → assessment → reviewed treatment phase → actual treatment record and shared orders → follow-up/review → M17-S04 closure or approved handover. Keep owner results, obligations, treatment delivery and financial state independent.

#### M17-P16-S01 — Urological assessment / Évaluation urologique

Route `/workforce/clinical/M17-P16-S01` — PROPOSED_NOT_ROUTABLE_UNTIL_APPROVED. Layout F. Primary action: Record reviewed assessment.

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `history` | Urological history and symptoms / Antécédents et symptômes urologiques | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `exam` | Site-specific examination and findings / Examen et constatations par site | body_map | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `observations` | Relevant observations and urine measurements / Observations et mesures urinaires pertinentes | reference | M06; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `labs` | Laboratory investigations / Examens biologiques | reference | M11; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `studies` | Imaging and procedure reports / Comptes rendus imagerie et actes | reference | M12, M14; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `assessment` | Clinician assessment / Évaluation clinique | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Save permitted draft; Open related signed note M05; Open verified investigation; Start treatment phase after approved review.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

#### M17-P16-S02 — Urology treatment and procedure / Traitement et acte urologique

Route `/workforce/clinical/M17-P16-S02` — PROPOSED_NOT_ROUTABLE_UNTIL_APPROVED. Layout F. Primary action: Record specialty treatment facts (not authorize or administer a medication).

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `site` | Verified site and laterality / Site et côté vérifiés | body_map | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `plan` | Treatment plan / Plan de traitement | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `orders` | Signed medication/investigation orders / Prescriptions/examens signés | reference | M08, M11, M12; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `procedure` | Procedure readiness and outcome / Préparation et résultat de l’acte | reference | M14; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `consent` | Consent evidence / Preuve de consentement | reference | M32; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `device_care` | Catheter/device nursing care reference / Référence soins infirmiers sonde/appareil | reference | M10; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `handover` | Postprocedure handover / Transmission après acte | reference | M04; OWNER_REFERENCE_VALIDATION_REQUIRED |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Review and start treatment phase (m17:advance; ASSESSED only); Open shared order workflow; Record follow-up when eligible; Document hold/exception through approved owner.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

#### M17-P16-S03 — Urology review and follow-up / Revue et suivi urologiques

Route `/workforce/clinical/M17-P16-S03` — PROPOSED_NOT_ROUTABLE_UNTIL_APPROVED. Layout F. Primary action: Record reviewed follow-up; schedule/resolve separately.

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `response` | Symptoms and response / Symptômes et réponse | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `results` | Reviewed investigation/pathology / Examens/anatomopathologie revus | reference | M11, M12; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `device` | Device removal/review evidence / Preuve retrait/revue appareil | reference | M10; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `complications` | Complications and escalation / Complications et escalade | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `med_review` | Medication review / Revue médicamenteuse | reference | M08; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `followup` | Review and responsible clinician / Revue et clinicien responsable | followup | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Schedule follow-up (m17:followup); Resolve attendance COMPLETED/MISSED (m17:followup), not clinical closure; Open episode closure review M17-S04 (m17:close); Open related approved records.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

**Specialty negative case:** Wrong site/side; consent missing; catheter task outstanding; pending pathology. Retain device task and report ownership after discharge; no automatic catheter removal or procedure completion.

| Planned test | Scenario | Expected outcome |
|---|---|---|
| P16-T01 | Authorized clinician opens assigned Urology home and current episode | Correct package revision, role, patient identity and visible only authorized rows; navigate to each of three exact screen IDs. No duplicate patient/episode records. |
| P16-T02 | Attempt to enroll inactive or unapproved Urology package | Backend refusal; no new episode, no misleading success, no implicit role grant; ordinary care continues. |
| P16-T03 | Submit typed assessment and amend after reloading it in the other language | Stable field IDs and values preserved; append-only amendment references same episode and correct current revision; no localized labels used as keys; approved schema required. |
| P16-T04 | Wrong site/side; consent missing; catheter task outstanding; pending pathology | Retain device task and report ownership after discharge; no automatic catheter removal or procedure completion. |
| P16-T05 | Related owner result unavailable or corrected after treatment/episode closure | No duplicate owner data; expose unavailable/amended state, reopen or reassign review task through owner; close only under approved closure prerequisites; no silent loss of responsibility. |
| P16-T06 | 320px French layout and keyboard navigation with long patient names, pending review and failed submission | No page overflow, clipped primary action, hidden clinical context or color-only status; preserved authorized draft, accessible error summary and focus. |

### M17-P17 — Rheumatology / Rhumatologie

Code `RHEUMATOLOGY` · PROPOSED_NOT_REGISTERED · Base roles: R02 Specialist physician (candidate only).

**First screen:** G-S04 existing task hub with package-specific presentation; list route M17-S01, filter package only after server verifies assignment. **Primary worklists:** Joint and autoimmune clinics; monitoring due; investigation review; medication safety reviews; functional follow-up. Show examined joint/site and method, approval/version of activity instruments, pending safety tests.

**Layout:** urgent exceptions; quick actions; assigned worklist; results and follow-up tasks; optional verified statistics. Responsive mobile task cards, consistent shared Warm Clinical tokens. No glow, no duplicated sidebar, no clinical values abbreviated.

**Sidebar** (filter all links by verified role and record permissions):

- My work / Mon travail: G-S04, M17-S01, M02-S01
- Specialty care / Soins spécialisés: M17-S02, M17-S03, M17-P17-S01, M17-P17-S02, M17-P17-S03, M17-S04
- Related work / Travail associé: M02-S01, M05-S01, M06-S04, M07-S01, M08-S01, M09-S01, M10-S01, M11-S01, M12-S01, M16-S01, M30-S01
- Support / Assistance: G-S06, G-S07, G-S11

**Shared workflow:** select verified patient/encounter → M17-S02 enrollment with approved pathway → M17-S03 overview → assessment → reviewed treatment phase → actual treatment record and shared orders → follow-up/review → M17-S04 closure or approved handover. Keep owner results, obligations, treatment delivery and financial state independent.

#### M17-P17-S01 — Rheumatology assessment / Évaluation rhumatologique

Route `/workforce/clinical/M17-P17-S01` — PROPOSED_NOT_ROUTABLE_UNTIL_APPROVED. Layout F. Primary action: Record reviewed assessment.

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `history` | Symptoms and inflammatory history / Symptômes et antécédents inflammatoires | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `joints` | Joint-by-joint findings and laterality / Constatations articulaires et côté | body_map | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `function` | Functional assessment and approved scale version / Évaluation fonctionnelle et version d’échelle approuvée | structured | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `labs` | Relevant laboratory results / Résultats biologiques pertinents | reference | M11; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `studies` | Imaging reports / Comptes rendus d’imagerie | reference | M12; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `assessment` | Clinician assessment / Évaluation clinique | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Save permitted draft; Open related signed note M05; Open verified investigation; Start treatment phase after approved review.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

#### M17-P17-S02 — Rheumatology care plan / Plan de soins rhumatologiques

Route `/workforce/clinical/M17-P17-S02` — PROPOSED_NOT_ROUTABLE_UNTIL_APPROVED. Layout F. Primary action: Record specialty treatment facts (not authorize or administer a medication).

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `goals` | Clinical goals / Objectifs cliniques | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `orders` | Signed medication orders / Prescriptions signées | reference | M08; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `safety` | Reviewed monitoring and safety results / Résultats surveillance et sécurité revus | reference | M06, M07, M11; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `admin` | Actual administration evidence / Preuve administration réelle | reference | M09; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `rehab` | Rehabilitation or nursing plan / Plan réadaptation ou soins infirmiers | reference | M17, M10; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `education` | Patient education and follow-up arrangements / Éducation patient et dispositions de suivi | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Review and start treatment phase (m17:advance; ASSESSED only); Open shared order workflow; Record follow-up when eligible; Document hold/exception through approved owner.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

#### M17-P17-S03 — Disease activity and function review / Revue activité de la maladie et fonction

Route `/workforce/clinical/M17-P17-S03` — PROPOSED_NOT_ROUTABLE_UNTIL_APPROVED. Layout F. Primary action: Record reviewed follow-up; schedule/resolve separately.

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `joint_review` | Repeat joint examination / Nouvel examen articulaire | body_map | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `activity` | Reviewed activity instrument and version / Instrument d’activité revu et version | structured | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `labs` | Reviewed monitoring results / Résultats de surveillance revus | reference | M11; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `response` | Clinical response and adverse effects / Réponse clinique et effets indésirables | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `orders` | Medication reassessment / Réévaluation médicamenteuse | reference | M08; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `followup` | Review and owner / Revue et responsable | followup | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Schedule follow-up (m17:followup); Resolve attendance COMPLETED/MISSED (m17:followup), not clinical closure; Open episode closure review M17-S04 (m17:close); Open related approved records.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

**Specialty negative case:** Unapproved activity score; missing laboratory result; joint mismatch. No score by default, no autonomous dose adjustment; keep review-required status from owner and use same-side comparison only.

| Planned test | Scenario | Expected outcome |
|---|---|---|
| P17-T01 | Authorized clinician opens assigned Rheumatology home and current episode | Correct package revision, role, patient identity and visible only authorized rows; navigate to each of three exact screen IDs. No duplicate patient/episode records. |
| P17-T02 | Attempt to enroll inactive or unapproved Rheumatology package | Backend refusal; no new episode, no misleading success, no implicit role grant; ordinary care continues. |
| P17-T03 | Submit typed assessment and amend after reloading it in the other language | Stable field IDs and values preserved; append-only amendment references same episode and correct current revision; no localized labels used as keys; approved schema required. |
| P17-T04 | Unapproved activity score; missing laboratory result; joint mismatch | No score by default, no autonomous dose adjustment; keep review-required status from owner and use same-side comparison only. |
| P17-T05 | Related owner result unavailable or corrected after treatment/episode closure | No duplicate owner data; expose unavailable/amended state, reopen or reassign review task through owner; close only under approved closure prerequisites; no silent loss of responsibility. |
| P17-T06 | 320px French layout and keyboard navigation with long patient names, pending review and failed submission | No page overflow, clipped primary action, hidden clinical context or color-only status; preserved authorized draft, accessible error summary and focus. |

### M17-P18 — Hematology / Hématologie

Code `HEMATOLOGY` · PROPOSED_NOT_REGISTERED · Base roles: R02 Specialist physician (candidate only).

**First screen:** G-S04 existing task hub with package-specific presentation; list route M17-S01, filter package only after server verifies assignment. **Primary worklists:** Hematology clinic; blood count/pathology review; treatment monitoring; transfusion coordination; follow-up. Hematology clinical episode is not the blood-bank inventory or transfusion workflow.

**Layout:** urgent exceptions; quick actions; assigned worklist; results and follow-up tasks; optional verified statistics. Responsive mobile task cards, consistent shared Warm Clinical tokens. No glow, no duplicated sidebar, no clinical values abbreviated.

**Sidebar** (filter all links by verified role and record permissions):

- My work / Mon travail: G-S04, M17-S01, M02-S01
- Specialty care / Soins spécialisés: M17-S02, M17-S03, M17-P18-S01, M17-P18-S02, M17-P18-S03, M17-S04
- Related work / Travail associé: M02-S01, M04-S02, M05-S01, M06-S04, M07-S01, M08-S01, M09-S01, M10-S01, M11-S01, M12-S01, M13-S01, M15-S01, M16-S01, M30-S01
- Support / Assistance: G-S06, G-S07, G-S11

**Shared workflow:** select verified patient/encounter → M17-S02 enrollment with approved pathway → M17-S03 overview → assessment → reviewed treatment phase → actual treatment record and shared orders → follow-up/review → M17-S04 closure or approved handover. Keep owner results, obligations, treatment delivery and financial state independent.

#### M17-P18-S01 — Hematology assessment / Évaluation hématologique

Route `/workforce/clinical/M17-P18-S01` — PROPOSED_NOT_ROUTABLE_UNTIL_APPROVED. Layout F. Primary action: Record reviewed assessment.

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `history` | Hematologic history and symptoms / Antécédents et symptômes hématologiques | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `exam` | Clinical examination / Examen clinique | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `labs` | Blood count, coagulation and pathology reports / Hémogramme, coagulation et anatomopathologie | reference | M11; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `studies` | Relevant imaging / Imagerie pertinente | reference | M12; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `diagnosis` | Recorded diagnoses and clinician classification / Diagnostics enregistrés et classification clinique | reference | M05; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `assessment` | Clinician assessment and reviewed reference / Évaluation clinique et référence revue | structured | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Save permitted draft; Open related signed note M05; Open verified investigation; Start treatment phase after approved review.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

#### M17-P18-S02 — Hematology treatment record / Dossier de traitement hématologique

Route `/workforce/clinical/M17-P18-S02` — PROPOSED_NOT_ROUTABLE_UNTIL_APPROVED. Layout F. Primary action: Record specialty treatment facts (not authorize or administer a medication).

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `plan` | Clinical treatment plan / Plan de traitement clinique | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `orders` | Signed medication orders / Prescriptions signées | reference | M08; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `monitoring` | Reviewed monitoring and laboratory evidence / Preuve surveillance et laboratoire revue | reference | M06, M11; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `transfusion` | Blood-bank request and compatibility status / Demande banque de sang et statut compatibilité | reference | M15; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `actual` | Actual transfusion/administration evidence / Preuve transfusion/administration réelle | reference | M15, M09; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `handover` | Responsible care team / Équipe de soins responsable | reference | M10; OWNER_REFERENCE_VALIDATION_REQUIRED |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Review and start treatment phase (m17:advance; ASSESSED only); Open shared order workflow; Record follow-up when eligible; Document hold/exception through approved owner.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

#### M17-P18-S03 — Hematology review / Suivi hématologique

Route `/workforce/clinical/M17-P18-S03` — PROPOSED_NOT_ROUTABLE_UNTIL_APPROVED. Layout F. Primary action: Record reviewed follow-up; schedule/resolve separately.

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `labs` | Released and amended result review / Revue résultats publiés et amendés | reference | M11; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `response` | Clinical response and complications / Réponse clinique et complications | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `transfusion_review` | Transfusion outcome review / Revue résultat transfusion | reference | M15; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `med_review` | Treatment reassessment / Réévaluation du traitement | reference | M08; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `referral` | Referral/next team / Orientation/prochaine équipe | reference | M16; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `followup` | Follow-up and owner / Suivi et responsable | followup | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Schedule follow-up (m17:followup); Resolve attendance COMPLETED/MISSED (m17:followup), not clinical closure; Open episode closure review M17-S04 (m17:close); Open related approved records.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

**Specialty negative case:** Unknown compatibility, unverified blood unit, amended pathology, duplicate transfusion record. M15 remains authority for compatibility, issue and administration of blood; never mark eligible or transfused from hematology UI alone.

| Planned test | Scenario | Expected outcome |
|---|---|---|
| P18-T01 | Authorized clinician opens assigned Hematology home and current episode | Correct package revision, role, patient identity and visible only authorized rows; navigate to each of three exact screen IDs. No duplicate patient/episode records. |
| P18-T02 | Attempt to enroll inactive or unapproved Hematology package | Backend refusal; no new episode, no misleading success, no implicit role grant; ordinary care continues. |
| P18-T03 | Submit typed assessment and amend after reloading it in the other language | Stable field IDs and values preserved; append-only amendment references same episode and correct current revision; no localized labels used as keys; approved schema required. |
| P18-T04 | Unknown compatibility, unverified blood unit, amended pathology, duplicate transfusion record | M15 remains authority for compatibility, issue and administration of blood; never mark eligible or transfused from hematology UI alone. |
| P18-T05 | Related owner result unavailable or corrected after treatment/episode closure | No duplicate owner data; expose unavailable/amended state, reopen or reassign review task through owner; close only under approved closure prerequisites; no silent loss of responsibility. |
| P18-T06 | 320px French layout and keyboard navigation with long patient names, pending review and failed submission | No page overflow, clipped primary action, hidden clinical context or color-only status; preserved authorized draft, accessible error summary and focus. |

### M17-P19 — Infectious disease medicine / Maladies infectieuses

Code `INFECTIOUS_DISEASE` · PROPOSED_NOT_REGISTERED · Base roles: R02 Specialist physician (candidate only).

**First screen:** G-S04 existing task hub with package-specific presentation; list route M17-S01, filter package only after server verifies assignment. **Primary worklists:** Infectious disease appointments; results and susceptibility review; precautions; antimicrobial reassessment; approved reporting tasks. Minimum-necessary confidential display; approved surveillance workflow is distinct from diagnosis and treatment.

**Layout:** urgent exceptions; quick actions; assigned worklist; results and follow-up tasks; optional verified statistics. Responsive mobile task cards, consistent shared Warm Clinical tokens. No glow, no duplicated sidebar, no clinical values abbreviated.

**Sidebar** (filter all links by verified role and record permissions):

- My work / Mon travail: G-S04, M17-S01, M02-S01
- Specialty care / Soins spécialisés: M17-S02, M17-S03, M17-P19-S01, M17-P19-S02, M17-P19-S03, M17-S04
- Related work / Travail associé: M02-S01, M04-S02, M05-S01, M06-S04, M07-S01, M08-S01, M09-S01, M10-S01, M11-S01, M12-S01, M16-S01, M30-S01, M32-S01, M35-S01, M37-S01
- Support / Assistance: G-S06, G-S07, G-S11

**Shared workflow:** select verified patient/encounter → M17-S02 enrollment with approved pathway → M17-S03 overview → assessment → reviewed treatment phase → actual treatment record and shared orders → follow-up/review → M17-S04 closure or approved handover. Keep owner results, obligations, treatment delivery and financial state independent.

#### M17-P19-S01 — Infectious disease assessment / Évaluation infectiologique

Route `/workforce/clinical/M17-P19-S01` — PROPOSED_NOT_ROUTABLE_UNTIL_APPROVED. Layout F. Primary action: Record reviewed assessment.

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `history` | Symptoms and exposure history / Symptômes et antécédents d’exposition | restricted | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `exam` | Clinical findings / Constatations cliniques | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `labs` | Microbiology and other released results / Microbiologie et autres résultats publiés | reference | M11; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `diagnosis` | Clinical diagnosis and status / Diagnostic clinique et statut | reference | M05; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `precautions` | Approved precaution plan and source / Plan de précautions approuvé et source | structured | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `assessment` | Clinician assessment / Évaluation clinique | restricted | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Save permitted draft; Open related signed note M05; Open verified investigation; Start treatment phase after approved review.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

#### M17-P19-S02 — Infectious disease care record / Dossier de soins infectiologiques

Route `/workforce/clinical/M17-P19-S02` — PROPOSED_NOT_ROUTABLE_UNTIL_APPROVED. Layout F. Primary action: Record specialty treatment facts (not authorize or administer a medication).

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `plan` | Reviewed clinical care plan / Plan de soins clinique revu | reference | M10; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `orders` | Signed antimicrobial/treatment orders / Prescriptions antimicrobiennes/traitements signées | reference | M08; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `susceptibility` | Released susceptibility evidence / Preuve d’antibiogramme publiée | reference | M11; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `delivery` | Actual administration evidence / Preuve administration réelle | reference | M09; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `precautions` | Precaution handover / Transmission des précautions | reference | M10; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `reporting` | Approved programme/reporting reference / Référence programme/rapport approuvé | unbound | No approved owner; BLOCKED_NO_OWNER |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Review and start treatment phase (m17:advance; ASSESSED only); Open shared order workflow; Record follow-up when eligible; Document hold/exception through approved owner.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

#### M17-P19-S03 — Infection and response review / Suivi infectieux et réponse

Route `/workforce/clinical/M17-P19-S03` — PROPOSED_NOT_ROUTABLE_UNTIL_APPROVED. Layout F. Primary action: Record reviewed follow-up; schedule/resolve separately.

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `response` | Clinical response and complications / Réponse clinique et complications | restricted | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `labs` | Reviewed lab results and amendments / Résultats biologiques et amendements revus | reference | M11; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `therapy_review` | Medication reassessment / Réévaluation médicamenteuse | reference | M08; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `precaution_review` | Clinician review of precautions / Revue clinique des précautions | structured | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `report_status` | Authorized reporting status / Statut rapport autorisé | unbound | No approved owner; BLOCKED_NO_OWNER |
| `followup` | Follow-up and owner / Suivi et responsable | followup | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Schedule follow-up (m17:followup); Resolve attendance COMPLETED/MISSED (m17:followup), not clinical closure; Open episode closure review M17-S04 (m17:close); Open related approved records.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

**Specialty negative case:** Unapproved report condition; patient data disclosure denied; susceptibility amended; required precaution not acknowledged. Do not infer reportability, antimicrobial recommendation or isolation clearance; route approved reports via existing programme/interop owners only.

| Planned test | Scenario | Expected outcome |
|---|---|---|
| P19-T01 | Authorized clinician opens assigned Infectious disease medicine home and current episode | Correct package revision, role, patient identity and visible only authorized rows; navigate to each of three exact screen IDs. No duplicate patient/episode records. |
| P19-T02 | Attempt to enroll inactive or unapproved Infectious disease medicine package | Backend refusal; no new episode, no misleading success, no implicit role grant; ordinary care continues. |
| P19-T03 | Submit typed assessment and amend after reloading it in the other language | Stable field IDs and values preserved; append-only amendment references same episode and correct current revision; no localized labels used as keys; approved schema required. |
| P19-T04 | Unapproved report condition; patient data disclosure denied; susceptibility amended; required precaution not acknowledged | Do not infer reportability, antimicrobial recommendation or isolation clearance; route approved reports via existing programme/interop owners only. |
| P19-T05 | Related owner result unavailable or corrected after treatment/episode closure | No duplicate owner data; expose unavailable/amended state, reopen or reassign review task through owner; close only under approved closure prerequisites; no silent loss of responsibility. |
| P19-T06 | 320px French layout and keyboard navigation with long patient names, pending review and failed submission | No page overflow, clipped primary action, hidden clinical context or color-only status; preserved authorized draft, accessible error summary and focus. |

### M17-P20 — Palliative medicine / Médecine palliative

Code `PALLIATIVE_MEDICINE` · PROPOSED_NOT_REGISTERED · Base roles: R02 Specialist physician, R06 Ward nurse, R07 Nursing supervisor (candidate only).

**First screen:** G-S04 existing task hub with package-specific presentation; list route M17-S01, filter package only after server verifies assignment. **Primary worklists:** Assigned palliative visits; symptom review; care-plan handovers; family/support coordination; follow-ups. Patient goals and decision authority first; preserve clinical dignity, confidentiality and consent.

**Layout:** urgent exceptions; quick actions; assigned worklist; results and follow-up tasks; optional verified statistics. Responsive mobile task cards, consistent shared Warm Clinical tokens. No glow, no duplicated sidebar, no clinical values abbreviated.

**Sidebar** (filter all links by verified role and record permissions):

- My work / Mon travail: G-S04, M17-S01, M02-S01
- Specialty care / Soins spécialisés: M17-S02, M17-S03, M17-P20-S01, M17-P20-S02, M17-P20-S03, M17-S04
- Related work / Travail associé: M02-S01, M04-S02, M05-S01, M06-S04, M07-S01, M08-S01, M09-S01, M10-S01, M16-S01, M26-S01, M31-S01, M32-S01
- Support / Assistance: G-S06, G-S07, G-S11

**Shared workflow:** select verified patient/encounter → M17-S02 enrollment with approved pathway → M17-S03 overview → assessment → reviewed treatment phase → actual treatment record and shared orders → follow-up/review → M17-S04 closure or approved handover. Keep owner results, obligations, treatment delivery and financial state independent.

#### M17-P20-S01 — Palliative care assessment / Évaluation des soins palliatifs

Route `/workforce/clinical/M17-P20-S01` — PROPOSED_NOT_ROUTABLE_UNTIL_APPROVED. Layout F. Primary action: Record reviewed assessment.

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `goals` | Patient-stated goals and preferences / Objectifs et préférences exprimés par le patient | restricted | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `symptoms` | Clinician-reviewed symptom assessment / Évaluation symptomatique revue | structured | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `function` | Function and support needs / Fonction et besoins de soutien | narrative | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `decision_authority` | Consent and decision authority evidence / Preuve consentement et autorité de décision | reference | M32; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `clinical_context` | Problems and clinical history references / Références problèmes et histoire clinique | reference | M05; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `support` | Family/support needs as authorized / Besoins famille/soutien autorisés | restricted | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Save permitted draft; Open related signed note M05; Open verified investigation; Start treatment phase after approved review.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

#### M17-P20-S02 — Palliative care plan / Plan de soins palliatifs

Route `/workforce/clinical/M17-P20-S02` — PROPOSED_NOT_ROUTABLE_UNTIL_APPROVED. Layout F. Primary action: Record specialty treatment facts (not authorize or administer a medication).

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `goals` | Reviewed care goals and plan / Objectifs et plan de soins revus | restricted | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `orders` | Signed symptom-management orders / Prescriptions de gestion des symptômes signées | reference | M08; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `care_plan` | Nursing and nutrition care plan / Plan soins infirmiers et nutrition | reference | M10, M26; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `admin` | Actual medication administration / Administration médicamenteuse réelle | reference | M09; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `decisions` | Documented decisions and authority / Décisions documentées et autorité | reference | M31, M32; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `handover` | Receiving team and support plan / Équipe destinataire et plan de soutien | reference | M04, M16; OWNER_REFERENCE_VALIDATION_REQUIRED |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Review and start treatment phase (m17:advance; ASSESSED only); Open shared order workflow; Record follow-up when eligible; Document hold/exception through approved owner.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

#### M17-P20-S03 — Palliative care review / Revue des soins palliatifs

Route `/workforce/clinical/M17-P20-S03` — PROPOSED_NOT_ROUTABLE_UNTIL_APPROVED. Layout F. Primary action: Record reviewed follow-up; schedule/resolve separately.

Composition: Context → Current authorized episode and revision → Prerequisite and missing-content strip → Specialty field groups → Related records (permission filtered) → Review summary and distinct save/commit actions → History/amendments.

| Stable field ID | EN / FR | Control | Authority / binding |
|---|---|---|---|
| `symptom_review` | Symptom and comfort review / Revue symptômes et confort | structured | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `goals` | Goals revisited with patient/team / Objectifs revus avec patient/équipe | restricted | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `med_review` | Medication and adverse effects review / Revue médicaments et effets indésirables | reference | M08; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `support` | Support and caregiver follow-up / Suivi soutien et aidants | restricted | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |
| `handover` | Clinical responsibility and pending tasks / Responsabilité clinique et tâches en attente | reference | M04, M10, M16; OWNER_REFERENCE_VALIDATION_REQUIRED |
| `followup` | Named review plan / Plan de revue nominatif | followup | M17; PROPOSED_TYPED_M17_CONTENT_SCHEMA |

Existing action seam: POST assess/{episodeId} -> /api/v1/specialty/episodes/{id}/assessments (legacy content.text only; new typed schema requires extension). Existing permission `m17:assess` plus module gate, verified active role assignment, package-level permission and clinical privilege, cell/facility, patient and episode care scope, consent/restriction policy, signed schema and exact episode revision, owner attestations and domain prerequisites where applicable.

Secondary actions: Schedule follow-up (m17:followup); Resolve attendance COMPLETED/MISSED (m17:followup), not clinical closure; Open episode closure review M17-S04 (m17:close); Open related approved records.

1440/1280 desktop two columns only where each fits; 1024/768 tablet single or two columns; 390/320 mobile one column; 200% text, 400% reflow; charts use accessible list/table fallback; save action cannot cover fields.

**Specialty negative case:** Unclear decision authority; changed preferences; family request exceeds authority; unavailable symptom instrument. No automatic withdrawal/withholding of care, medication decisions or legal determination; record clinician decision and authority, preserve ordinary emergency and escalation pathways.

| Planned test | Scenario | Expected outcome |
|---|---|---|
| P20-T01 | Authorized clinician opens assigned Palliative medicine home and current episode | Correct package revision, role, patient identity and visible only authorized rows; navigate to each of three exact screen IDs. No duplicate patient/episode records. |
| P20-T02 | Attempt to enroll inactive or unapproved Palliative medicine package | Backend refusal; no new episode, no misleading success, no implicit role grant; ordinary care continues. |
| P20-T03 | Submit typed assessment and amend after reloading it in the other language | Stable field IDs and values preserved; append-only amendment references same episode and correct current revision; no localized labels used as keys; approved schema required. |
| P20-T04 | Unclear decision authority; changed preferences; family request exceeds authority; unavailable symptom instrument | No automatic withdrawal/withholding of care, medication decisions or legal determination; record clinician decision and authority, preserve ordinary emergency and escalation pathways. |
| P20-T05 | Related owner result unavailable or corrected after treatment/episode closure | No duplicate owner data; expose unavailable/amended state, reopen or reassign review task through owner; close only under approved closure prerequisites; no silent loss of responsibility. |
| P20-T06 | 320px French layout and keyboard navigation with long patient names, pending review and failed submission | No page overflow, clipped primary action, hidden clinical context or color-only status; preserved authorized draft, accessible error summary and focus. |

## 7. Administration and activation governance

### Hospital Administrator

Existing facility management M29-S01/S04 + specialty package panel linking M17-S02

Offered services and responsible departments; Installed package definitions and compatibility; Facility activation proposal and evidence; Impact on open episodes, roles and pathways; Pending independent approvals and audit.

Propose service activation/settings only within authorized assignment; no unilateral clinical content activation or grants.

### Independent Settings Approver

M29-S04 + M17-S02 approved config view

Pending proposals; Current versus proposed version and scope; Clinical approval evidence and maker identity; Impact review; Approve/refuse under independent authority.

Must hold exact server grant and independence; cannot approve own proposal.

### Clinical Content Administrator

M30-S03/S04/S05 + M17 configuration links

Definition/schema/version; Terminology/approved clinical protocol evidence; Test vectors and clinical reviewer; Retirement/suspension impact; Approved pathway revisions.

No default clinical content or unreviewed scoring/regimen; qualified clinical sign-off independent of technical install.

### Platform Administrator

M39/M40 and SEDM, package release metadata only

Installed version/digest/compatibility; Resource usage and performance; Failed migration/backup/recovery; Release qualification and audit references.

No clinical record access or facility package activation by infrastructure privileges.

### Security Privacy

M33/M32/M34 as authorized

Role and package privilege proposal; Care/record field policy; Access review and revocation; Restricted export/audit evidence.

No unconditional chart access; auditable purpose and minimum necessity.

Presentation states: UNINSTALLED, INSTALLED_UNAPPROVED, PROPOSED, INDEPENDENT_REVIEW_REQUIRED, APPROVED_NOT_ACTIVE, ACTIVE_FOR_NEW_EPISODES, SUSPENDED_NEW_ENROLMENT, RETIRED_HISTORICAL, FAILED_OR_UNKNOWN.

Proposed presentation and versioned activation model; existing backend PROPOSED/ACTIVE/SUSPENDED and pathway PROPOSED/APPROVED/RETIRED remain until reviewed migration. Never infer active from UI request, show requested vs effective version and outcome.

## 8. Performance and anti-bloat acceptance budgets

- No new process or database per package
- No duplicate patient, order, result, medication, lab or imaging authority
- Load package manifest metadata only for eligible active assignments; lazy-load relevant components
- No package-level polling or job for inactive specialties; one shared scheduler with bounded work and backpressure
- Use one indexed scoped query or bounded batch projection; avoid per-patient unbounded request fanout
- Worklists cursor/page size proposed 25 default/100 max; true total only when server returns authoritative total, else at least/loaded count
- Paginate assessment/history/followup/owner links; full media not loaded until authorized explicit request
- Do not load dormant specialty bundles on login, general practice or unrelated home; no duplicate chart library imports
- Offline local server use allowed only with authoritative local service; remote loss not local outage. No offline signing, irreversible command or unsafe draft sync without reviewed policy

| Metric | Proposed target | How to measure |
|---|---|---|
| New processes per added package | 0 | Compare service/process manifests on same deployment profile before and after. |
| Inactive package API traffic | 0 package clinical reads or background jobs on general dashboard/login | Browser network trace and server metrics; test 0/8/20 active definitions. |
| Idle RSS | <=10% increase against measured identical baseline (candidate engineering budget) | 30-minute warm idle, same JVM/DB config; record absolute RSS and GC; independent per service. |
| General dashboard JS transferred | <=5% growth relative to same existing route baseline | Cold/warm network build analyzer; no new specialty-only chunk before use. |
| General dashboard/API p95 latency | <=10% regression against identical load/profile; no degradation in error or clinical task integrity | Reproducible baseline and after workload; report p50/p95/p99 and errors separately. |
| Specialty initial scoped worklist | candidate p95 <=2s on approved hospital LAN profile; bounded 25-row first page, explicit loading and partial failure | 100 synthetic concurrent session scenario and representative long history; adjust only with written site performance budget. |
| Data growth | actual indexed clinical facts and references, no duplicate images/owner payloads; quantify bytes per assessment/session | Compare 1,000 synthetic assessments, queries and storage plans. |

All targets remain unmeasured until same-hardware, same-version synthetic baseline and after-run evidence. If miss, block claimed performance acceptance; optimize rather than lowering safeguards. Imaging/ICU/dialysis integrations can increase active workload and need separate sizing.

## 9. Cross-cutting acceptance scenarios — NOT RUN

| ID | Scenario | Expected result |
|---|---|---|
| M17-C01 | Registry migration preserves legacy eight | Snapshot counts, IDs, digests, history, links and approvals before/after; equal; no legacy record converted to invented typed facts. |
| M17-C02 | Unregistered package code injected via URL, API and direct SQL | Rejected by BFF, service, approved package FK/restriction; no partial mutation. |
| M17-C03 | Inactive facility package or expired pathway approval | New enrollment/clinical action refused; previous authorized history and handover remain available per approved continuity policy. |
| M17-C04 | Schema revision changes while editing | Stale commit refused; draft retained only for same verified context; compare original and current versions; revalidate. |
| M17-C05 | Actor attempts own proposal approval or changes package after approval | Backend refuses maker-checker violation or unauthorized version; active definition remains unchanged. |
| M17-C06 | Cross-cell, facility, patient, episode, package and specialty role attempts | No record data or existence leakage; denial at BFF/service/DB; audit without PHI. |
| M17-C07 | Wrong-patient response arrives after context switch | Aborted/ignored using context generation token; no cross-patient rendering or draft reuse. |
| M17-C08 | Lost POST reply after commit and explicit retry | Same command key + same canonical payload returns same durable outcome; no extra record or effect. |
| M17-C09 | Same key with altered payload; concurrent independent submissions | Collision rejected; version/race handling deterministic; no duplicate session/episode/correction. |
| M17-C10 | Unknown owner, different-patient owner record, expired proof and withdrawn proof | No new link; existing historical links labeled; current withdrawal shown; no reassigning result to another subject. |
| M17-C11 | Attempt to amend other episode, fork from stale version or overwrite signed record | Reject; append-only evidence and reviewed supersession remain intact. |
| M17-C12 | Close episode with unresolved follow-up, lab amendment or receiving transfer not accepted | Current scheduled follow-up guard plus approved cross-owner review obligations block/assign continuation; no silent task loss. |
| M17-C13 | Follow-up missed or responsible clinician leaves | Retain follow-up responsibility, route to approved covering role; do not imply clinical review from attendance state. |
| M17-C14 | Unauthorized restricted psychiatric/infectious/palliative field, export, notification or cached view | No sensitive field/patient identity disclosure; role change/lock clears context; audited scoped access. |
| M17-C15 | Clinical module gate off or missing approval reference | 503 module_not_authorized with clear safe UI; no prototype/synthetic flag bypass in production. |
| M17-C16 | Local service down, internet down but local available, synchronization conflict | Different status; only approved local reads/commands allowed; unknown effects reconciled; no false success. |
| M17-C17 | Invalid unit/notation, unknown value, unapproved clinical rule and unrecognized answer key | Strict rejection or explicit unknown state; no threshold, default, calculation or silent coercion. |
| M17-C18 | Overlength payload, unexpected JSON property, deeply nested input, malicious template | Bounded validated schema; refuse invalid requests without truncation/execution; no injected code/HTML. |
| M17-C19 | English/French switch and 200% text/400% zoom across 320–1920 widths | Stable field keys; no clinical value altered; no page-level horizontal overflow; full labels, keyboard and assistive tech reviewed. |
| M17-C20 | No authorized field/owner connector; partial read or paginated list | Unknown/unavailable distinct from empty and zero; permission-denied data suppressed, incomplete count labeled. |
| M17-C21 | Install interrupted and upgrade replay; older client opens legacy record | Atomic migration or rollback; same original data, schema pins and existing read paths; no unsafe downgrade of clinical writes. |
| M17-C22 | M39 fence closes or placement becomes stale during new session/config operation | Server/DB rejects write and outbox effect; scope/fence evidence covers all new mutable tables. |
| M17-C23 | Synthetic failover or database unavailable during session/assessment commit | No blind retry; authoritative command resolution; no invented restored or completed status; M40 controls reopening. |
| M17-C24 | Attempt to create prescription, medication administration or device control via M17 assessment content | Rejected/treated as narrative only; signed commands are performed exclusively through owner-authorized workflows. |
| M17-C25 | No approved document template, signature or printer profile | No official issue/print; show draft sample and clear blocked action; authorized signed output only from approved M31/owner path. |
| M17-C26 | Installation with 0, 8 and 20 configured package definitions | All absent/inactive packages invisible to clinical roles; nonclinical approved admin can view inventory; measure process, memory and bundle budget. |
| M17-C27 | Source changes during build, or new canonical route lacks registry row | CI/static check detects drift; preserve existing source; require recorded scope/approval before route activation. |
| M17-C28 | API parity and exact OpenAPI validation for each existing and proposed command | Existing contract reproduced; new command remains unavailable until backend/BFF/schema/permission integration and executed tests pass. |
| M17-C29 | Clinical content suspended while episode in progress | No new unauthorized action, history available per policy, explicit safe handover and alternative care; never erase plan or auto-start old protocol. |
| M17-C30 | Chart or specialty widget cannot load | Accessible equivalent list/table with authorized authoritative data; no fake plot or unreviewed clinical score. |

## 10. Delivery sequence and evidence gates

### E0 — Baseline and preserve eight packages

- Exact-head source and pending branch inventory
- Existing DB snapshot and regression tests
- Approved scope-change record for 36 candidate screens

**Exit:** Existing eight identities, 28 M17 screens and data preserved; no duplicate work.

### E1 — Registry + typed schema + safety foundation

- Versioned installed package definitions
- Additive migration and compatibility
- BFF/client schema and idempotency fix
- Scoped authorization and owner proof
- Strict schema validation and state tests

**Exit:** Negative permission, concurrency, migration, RLS and M39 fencing tests pass; no clinical activation.

### E2 — Existing eight package enhancement and first low-complexity additions

- Retain 24 existing routes
- Typed renderer and specialty widgets
- P09 Ophthalmology, P10 ENT/audiology, P13 Neurology, P15 Pulmonology, P17 Rheumatology, P18 Hematology

**Exit:** All candidate stage layouts, approved content bindings and relevant owner negative tests; no invented clinical interpretation.

### E3 — Restricted specialty and procedure extensions

- P12 Psychiatry, P19 Infectious disease, P20 Palliative medicine
- P14 Gastroenterology, P16 Urology
- Field restrictions, disclosure policy, owner procedure and referral integration

**Exit:** Confidentiality and procedure/owner safety gates passed by appropriate reviewers.

### E4 — Complex repeatable clinical coordination

- P11 Nephrology/dialysis
- P01 maternity, P02 neonatal, P07 oncology and P08 rehabilitation enhancement
- Session lifecycle, care plans and independent verification where required

**Exit:** No machine control, no duplicate medicine/procedure authority; interrupted and unknown outcomes handled, reviewed specialty protocols and exact owner contracts.

### E5 — Consolidate, test and accept

- Atomic route/register change after scope approval
- Responsive and accessibility verification for all 60 variants
- All package tests + cross-cutting tests and benchmark evidence
- Clinical, security and business review with exact commit

**Exit:** All applicable UX01–UX10 and platform gates evidenced; independent clinical acceptance; never self-certify.

## 11. Source drift and remaining work

OHN exchange: client certificate required for real data, and its expiry shown before it bites. Changed programmes UI/service/config and tests; this M17 audit did not reverify exact OHN settings or new API fields. Preserve the existing certificate/expiry UX and require reconciliation before modifying the exchange workspace. Never send private key/certificate contents to browser.

- Exact approved clinical field definitions, codes, units, measurement ranges, instruments, protocol/licences, signed rule sets and reviewed content required for every clinical form. Field groups are proposed UI/data contracts, not definitive clinical requiredness.
- Existing owner endpoint, permission, field, version and workflow binding must be reviewed; no guessed API. All proposed session/data models, package activation revisions, clinical record scope and idempotency extensions need implementation.
- No new canonical screen/role grant approved or committed. No deployment or clinical review performed.
- All planned acceptance scenarios not run; performance budgets not measured; high-fidelity prototypes and manual accessibility/translation review outstanding.
- Preserve general immunization owner gap, full statutory accounting scope and unrelated WP14/WP15–WP19 outstanding gates; this extension is not a full hospital completion claim.

## 12. Agent handoff

Fable: use the existing design tokens, shared components and shell from the master v2.3/v2.4; design the 20 package dashboard variants and 60 stage contracts as synthetic connected prototypes. Preserve 24 existing canonical IDs and label the 36 new ones as proposed. Use the exact field/control definitions here, provide visible unavailable/denied states and record unresolved clinical content/owner bindings. Do not manufacture API success.

Engineering: inspect and reuse current code; implement E0–E5 in dependency order only after scope approval. Do not claim hospital readiness based on static validation. Every acceptance record needs requirement/test ID, commit, exact command, environment, result, evidence artifact and independent reviewer. No source writes, PRs, permissions, CI triggers, or deployment were performed by this design batch.
