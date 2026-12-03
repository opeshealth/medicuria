# M05 clinical notes, diagnoses and encounter documentation - Issue #338 gap and evidence

Worker W5, branch `w5/m05-issue338`. Base: `origin/main` 976325009555ca6c219f61a9bc0a1b5d76a06b80 (no newer main at start; no open M04/M05 PR and no composition root existed on main or in any open PR when this was written). PR and head SHA: see the PR body (this file cannot contain its own commit SHA).

Engineering evidence on synthetic data only. This document claims no clinical, security, regulatory or operational acceptance and no production readiness. Independent review has not happened, so no requirement is moved to `verified` in `registers/acceptance/modules/M05.json`.

## (a) Requirement table (25 requirements of `registers/acceptance/specifications/M05.json`)

Status vocabulary: EV = engineering evidence present and tests pass (not independently reviewed); PARTIAL = part built/tested, named remainder; BLOCKED = cannot be built safely without the named external input; UNVER = no evidence run.

Denominator: **EV 4 / PARTIAL 15 / BLOCKED 4 / UNVER 2 / total 25**.

| Spec id | Source (existing, recovered) | Tests | Status | Remainder |
|---|---|---|---|---|
| M05-SPEC-LIFECYCLE | `longitudinal/NoteActions.java` (24-op state machine), `LongitudinalJdbcPersistence` (encrypted aggregate, audit chain) | `NoteDocumentationPgIntegrationTest`, `LongitudinalNoteHttpTest` (lifecycle), `ClinicalVerticalBatchTest` x60 | EV | - |
| M05-UX-PERSONAS | capabilities `note.write/read/read.confidential/sign/cosign/error.flag`, `ClinicalAccessPolicy` | `LongitudinalNoteHttpTest` (roles) | PARTIAL | persona to role catalogue ("authorized clinical records reviewer") is hospital RBAC configuration |
| M05-UX-WORKFLOW | NoteActions review/ready/sign/amend; amendment is a linked new note | `NoteDocumentationPgIntegrationTest`, `LongitudinalNoteHttpTest` | EV | - |
| M05-S01-FIELDS | `LongitudinalReadWorkspace.tsx`, `lib/longitudinal-cell.mjs` | `tests/longitudinal_read_integration.test.mjs` | PARTIAL | read-only summary; problems/allergies/orders/results panels absent (orders/results are Issue #71 modules) |
| M05-S01-ACTION | `note.create_draft` reachable from `NoteWorkbench` (M05-S02) | `tests/m05_note_commands_web.test.mjs` | PARTIAL | no button on the S01 workspace itself |
| M05-S02-FIELDS | `components/notes/NoteWorkbench.tsx` (title, body, author, status) | same | PARTIAL | `note.set_section` (exam/assessment/plan) exists in the backend but the editor has no section inputs; no template-version model |
| M05-S02-ACTION | `NoteWorkbench`, `lib/longitudinal-note-commands.mjs`, `.../commands/route.ts` | same (7) | PARTIAL | BFF returns 503 `cell_not_integrated` until a trusted cell exists |
| M05-S03-FIELDS | V025/R005, `DiagnosisHttpHandler`, `DiagnosisWorkbench.tsx` | `DiagnosisPgIntegrationTest`, `DiagnosisHttpPgIntegrationTest`, `m05_diagnoses_web.test.mjs` | EV | - |
| M05-S03-ACTION | same | same | EV | - |
| M05-S04-FIELDS | `NoteWorkbench` (rendered note, status, author) | `m05_note_commands_web.test.mjs` | PARTIAL | diagnoses and "missing mandatory items" not shown on the signing screen |
| M05-S04-ACTION | `note.sign` via UI; NEW `NoteSigningPolicy` called by `LongitudinalAuthenticatedGateway` | `LongitudinalNoteHttpTest` (signing-authority), `NoteSigningAuthorityPgIntegrationTest` (3) | PARTIAL | hospital privilege codes + credentialing feed; unwired cell |
| M05-S05-FIELDS | `NoteWorkbench` | `m05_note_commands_web.test.mjs` | PARTIAL | amendment list/timestamps are not rendered |
| M05-S05-ACTION | `note.start_amendment` / `note.sign_amendment` (gated) | same + signing tests | PARTIAL | as S04 |
| M05-FLOW-W01 | needs M01-M04 screens + a connected cell | - | BLOCKED | no production or test composition root on main |
| M05-PRINT-P08 | only blank DOC-M05-01..07 specimens (`documents/DocumentRenderer.tsx`) | `m05_note_rendering_security.test.mjs` (inertness) | BLOCKED | an issued discharge summary needs a facility-approved template, a validated signature and an issuance backend; none is invented |
| M05-UX01 scope | canonical screens routed at `/workforce/clinical/M05-S0x` | `m05_*_web.test.mjs` | PARTIAL | S01 tabs/dialogs not enumerated |
| M05-UX02 contracts | `contracts/openapi/medicuria-m040506-restricted-v1.json`, `m05-diagnoses-v1`, `m05-attachments-authority-v1` | `test_m040506_route_parity.py`, `test_m05_*_contract.py` | PARTIAL | no reviewed field dictionary or code systems |
| M05-UX03 visual | - | none run | UNVER | no browser screenshots |
| M05-UX04 responsive | - | none run | UNVER | no 320px/zoom run |
| M05-UX05 accessibility | merged WCAG audit (`docs/certification/WCAG_AUDIT_2026-11-08.md`, automated) | - | PARTIAL | no assistive-technology testing |
| M05-UX06 EN/FR | `NoteWorkbench` EN/FR strings | `m05_note_commands_web.test.mjs` | PARTIAL | no long-label/accent run |
| M05-UX07 workflow paths | denied, stale (409), replay, retry | `LongitudinalNoteHttpTest`, `NoteDocumentationPgIntegrationTest` | PARTIAL | offline/timeout paths of the screen not run |
| M05-UX08 security | forged headers/fields, IDOR, wrong role, replay, race, hostile text | `LongitudinalNoteHttpTest` (7 scenarios, 66 checks), PG tests | PARTIAL | synthetic OIDC and in-memory store; no export-control test |
| M05-UX09 clinical safety | - | - | BLOCKED | needs qualified independent clinical review |
| M05-UX10 operations | - | - | BLOCKED | needs real API integration, load and recovery runs |

## What this PR adds (genuine gaps closed)

1. **SigningAuthorityGate is now called, fail closed.** New `longitudinal/NoteSigningPolicy` (no vocabulary of its own: the accepted privilege codes per operation come from hospital configuration, shape-checked only, and must be codes recorded in the V046 registry). `LongitudinalAuthenticatedGateway.command` asks it for `note.sign`, `note.sign_amendment` and `note.cosign` for the authenticated actor (never a request field) before any state change; a refusal is a `SecurityException` (HTTP 404, same as not found). Default everywhere is `NoteSigningPolicy.denyAll()`: all shorter gateway constructors and `LongitudinalClinicalWiring.jdbcHandler` without a policy cannot sign. Production gate: `ProfessionalAuthorityJdbc.scopedRegistryGate(DataSource)` binds each question to the caller's tenant/facility so FORCE RLS limits the answer; any error answers false.
2. **Template/XSS review** (details in (g) and below), hostile-text API test, and unicode-escaping of `< > & U+2028 U+2029` in the Java JSON writer (`LongitudinalHttpHandler.json`) as defence in depth.
3. Evidence/register updates: `registers/mega600/M05.json` (M05-10, 13, 18, 21 rationale; M05-18 moves unverified to partial; summary 13 verified_new / 16 partial / 1 unverified), `registers/acceptance/modules/M05.json` implementationProgress, `tools/pg_required/clinical-core.txt` (new PG class).

No migration is added (V045/V046 already exist). Shared-file edits: none besides `tools/pg_required/clinical-core.txt` (one added line, required by the skip==FAIL inventory test). No proxy slot, `page.tsx`, `clinical-cell.mjs` or workflow was touched.

## (b) Test commands and real results

Environment: Windows 10, JDK 25.0.5+8, Maven 3.9.16, PostgreSQL 18.6 in container `m26-pg`, own database `w5_m05` (V001-V050 + R001-R050 applied exactly as `.github/workflows/m05-documentation-ci.yml`), runtime role `medicuria_clinical_runtime` NOSUPERUSER NOBYPASSRLS non-owner, Node 26. Base commit 97632500 plus this working tree (head SHA in the PR).

| Command | Result |
|---|---|
| `mvn -B -ntp test` in `services/clinical-core` with the workflow's `MEDICURIA_CC_*` env pointed at `w5_m05` | **165 tests, 0 failures, 0 errors, 0 skipped**, BUILD SUCCESS (includes the 3 new `NoteSigningAuthorityPgIntegrationTest` tests) |
| `python tools/assert_surefire_ran.py services/clinical-core/target/surefire-reports --required tools/pg_required/clinical-core.txt --allow tools/pg_skip_allowlist.txt` | all 26 named classes executed, no unexplained skips |
| `LongitudinalNoteHttpTest all` (javac of main+test sources, as `tools/check_longitudinal.sh`) | PASS lifecycle, roles, signing-authority, hostile-text, forged, idor, replay-race (66 checks) |
| `ClinicalVerticalBatchTest` P07-B0001..B0060; `ClinicalBoundaryAdversarialTest`; `LongitudinalHttpBoundaryTest` B0061..B0068; `LongitudinalDurabilityTest all` | all PASS (60 batches; 35 assertions; 8 batches; 41 assertions) |
| `node --test tests/m05_note_commands_web.test.mjs tests/m05_diagnoses_web.test.mjs tests/m05_note_rendering_security.test.mjs` | 14 pass, 0 fail |
| `python -m unittest tests.test_pg_skip_inventory tests.test_mega600_registers` | OK (11 tests) |

New PG tests (`NoteSigningAuthorityPgIntegrationTest`, real gateway + `LongitudinalJdbcPersistence` + real V046 registry, restricted role): empty registry denies even for a capable author with a READY note and commits nothing; another practitioner's grant, another code, an expired grant and a not-yet-valid grant deny; a current grant signs; revocation blocks the next amendment signature; a grant in another facility of the same tenant is invisible under FORCE RLS; a default (unconfigured) gateway and an unreachable registry deny. The privilege code in the tests (`SYNTHETIC_TEST_SIGNER`) is a test value, not a vocabulary.

Residual race: the registry is read in its own short transaction immediately before the command; a revocation committed in that window can still let one in-flight signature through. Closing it needs the check inside the aggregate transaction (same connection), which belongs to the production composition root design.

Also run by the integration lead, not by me: GitHub CI on the exact head (see PR).

## Template/XSS review (M05-18)

Paths reviewed: `components/notes/NoteWorkbench.tsx` (note body in `<pre>{note.body}</pre>`, textarea/inputs as controlled values, only static in-app links), `components/diagnoses/DiagnosisWorkbench.tsx`, `workforce/clinical/LongitudinalReadWorkspace.tsx`, `lib/longitudinal-cell.mjs` (BFF validates exact key set and re-serialises upstream note JSON, `validText` bound), `documents/DocumentRenderer.tsx` + the seven `DOC-M05-*` catalog entries (inert blank specimens, no patient data), the Java JSON writer and `ClinicalResponse` headers (`application/json`, `nosniff`, CSP `default-src 'none'`, `no-store`). Findings: no HTML sink exists anywhere in `apps/web` (enforced by `tests/m05_note_rendering_security.test.mjs`, no allow-list); no clinical text reaches href/src/style/handlers; hardening added at the API (unicode-escaped markup characters, tested with a hostile payload). Not done: a browser run that injects a payload into a live screen (no connected cell), and any external penetration test.

## Design decisions (consent, redaction, search of encrypted note text)

- **Redaction** is already implemented and HTTP-tested: a note flagged confidential is hidden (404, not 403) on `GET notes/{id}` and omitted from `note-index` unless the session AND the signed-off evidence both carry `note.read.confidential`. No change.
- **Consent**: the software does not decide consent. `ClinicalAccessPolicy` requires `consentOrLegalBasisVerified` in the trusted evidence produced by a server-side `ClinicalEvidenceSource`; that source does not exist in production (see dependencies). The consent semantics (M32 patient consent/privacy) must define what "verified" means (scope, purpose, revocation, break-glass). Decision needed from the owner; nothing is invented here.
- **Search**: note text exists only inside the envelope-encrypted aggregate. Options: (1) no free-text search, list by cursor index only (current); (2) encounter-scoped decrypt-and-filter after the normal authorisation, with confidential notes excluded, bounded (<= 8 KiB per note), no persisted index (recommended if search is wanted); (3) searchable index / blind index: rejected without a privacy review because deterministic tokens leak term frequency and allow dictionary attack. Not implemented because option 2 needs the owner's decision and a production aggregate adapter.

## (c) PR and source SHA

See the PR body for the PR number and exact head SHA. Base 976325009555ca6c219f61a9bc0a1b5d76a06b80.

## (d) Dependencies

- A production (or test-only) composition root for `LongitudinalHttpHandler`: OIDC to `TrustedAccessContext`, restricted-role DataSource, KMS key resolver, `ClinicalEvidenceSource`. None exists on main or in any open PR (verified before writing). `DiagnosisHttpHandler` and `AttachmentAuthorityHttpHandler` are likewise constructed only in tests; `clinical-core` has no server `main`.
- Hospital: credentialing process that writes V046 grants and the list of privilege codes per signing operation.
- M32 consent semantics; M01-M04 connected for the W01 journey.
- External scanner and object store for attachments (V045), as before.

## (e) Blocked vs unblocked workflows

Unblocked (engineering, in tests): note draft/review/ready/sign/co-sign/amend/entered-in-error with immutability, authority gate, confidentiality redaction, IDOR/forged-scope/replay/race refusals; diagnoses add/correct/error with provenance; attachment reference registration with scan states; authority grant/revoke.
Blocked: any browser-driven flow (no cell), W01 journey, P08 discharge summary printable, search, consent decision, independent clinical/security review.

## (f) SAFE TO ENABLE IN SYNTHETIC-DATA TESTING ONLY

Nothing here can be switched on by flags alone today, because no server composes these handlers. Once a test-only composition root exists (owned by the integration lead / M04 worker, not duplicated here), these M05 flows can run on synthetic data with the configuration shown:

| Flow | Needs |
|---|---|
| Note lifecycle: draft, review, ready, amend, entered-in-error, confidential redaction | `LongitudinalClinicalWiring.jdbcHandler` with a synthetic `BearerAdmission`/`ClinicalEvidenceSource`, restricted role on a disposable PG 18.6 with V001-V050/R001-R050, a test KMS key resolver; BFF env `MEDICURIA_TRUSTED_CELL_ORIGIN`, `MEDICURIA_STAFF_COOKIE_KEY`, `MEDICURIA_WEB_PUBLIC_ORIGIN` |
| Note sign, amendment sign, co-sign | everything above PLUS a `NoteSigningPolicy(ProfessionalAuthorityJdbc.scopedRegistryGate(ds), {note.sign, note.sign_amendment, note.cosign -> synthetic privilege codes})` AND synthetic V046 grants created by an `authority:grant` actor other than the signer. Without the policy every signature is refused (intended) |
| Diagnoses (S03) | `DiagnosisHttpHandler` composition on the same database; BFF `/api/diagnoses/proxy` |
| Attachment references | `AttachmentAuthorityHttpHandler`; scanner results must come from a synthetic independent scanner actor; no real files |

Synthetic privilege codes must be chosen by the tester and are not a hospital vocabulary.

### DISABLED / NOT ENABLEABLE

| Flow | Reason |
|---|---|
| Any real signing authority (licence, specialty) | missing external input: hospital credentialing feed and privilege codes |
| Free-text note search | design decision not made; encrypted-at-rest text |
| Consent-driven disclosure | M32 semantics and production evidence source missing |
| Discharge summary / issued note printables (P08, DOC-M05 issuance) | missing facility-approved template and validated signature/issuance backend; only blank specimens exist |
| Orders/results panels on the clinical workspace | Issue #71 gated modules (M07-M13) |
| Production OIDC to note commands | missing production wiring (P03 / integration lead) |

## (g) What the independent reviewer must verify

1. That `NoteSigningPolicy` is the only path to the three signing operations (all clinical commands go through `LongitudinalAuthenticatedGateway.command`; tests that call `NoteActions.run` directly bypass the gateway by design) and that production wiring passes a non-default policy only with hospital-supplied codes.
2. The residual race above and whether the registry check must move into the aggregate transaction.
3. That the unicode-escaped JSON output does not break any consumer (BFF `JSON.parse` verified by tests; other clients untested).
4. The XSS review conclusions with a real browser and a connected cell, and the claim that no sink exists (scan is regex based).
5. The consent, redaction and search decisions above.
6. That every status remains unverified/partial until their own evidence is produced; no "100% ready" claim is made.
