# M11 Laboratory - canonical screens, safe-test/evidence plan and exact authorisations (Worker 8 batch 2, 2026-11-08)

**Status: source-review gated (Issue #71). DOCS ONLY.** No migration, API, screen, BFF, form, printable, analyzer adapter, order, result, critical-result or reference-range code was written. Nothing here is clinical approval or an authorisation to build. It completes the set started by `M11_EVIDENCE_DOSSIER_2026-11-07.md` (recovery) and `M11_REQUIREMENT_TO_CODE_MAP_2026-11-08.md` (requirement map, merged in #211); read those first. Base: `origin/main` ca59e1e8. `registers/mega600/M11.json` is intentionally unchanged (3 verified / 1 partial / 26 blocked of 30; no status moves because of this document).

## 1. Recovery re-check at ca59e1e8 (delta only)
`git grep -il "specimen|laboratory"` over `services/ contracts/ db/` at this SHA returns only non-M11 contexts:
* M35 partner type `LABORATORY` (`contracts/openapi/medicuria-m35-integrations-v1.yaml`, `V001__m35_partner_integration_control.sql`, `IntegrationStore.java`), unchanged from both earlier scans.
* M21 procurement: the word "specimen" in `ProcurementService.java` / `medicuria-m21-procurement-routes-v1.json` means a *blank specimen print template* (P15/P16, `BLANK_SPECIMEN_UNAPPROVED`), not a laboratory specimen.
* Test fixtures only: HR department name, M35 `LAB_RESULT` event-type string.
Under `apps/web` the only lab material is **static presentation**: `apps/web/app/ui/printables/catalog-lab.json` (24 LAB print templates incl. P03/P04, preview-only) and the generic `[screenId]` shell; `issuance-gate.ts` states it never issues or signs a clinical document and requires `resultValidationCompleted`, barcode-printer validation, second-identifier and independent-review evidence before any real issuance. Conclusion unchanged: **no dedicated M11 backend exists; the recovery question to the integration lead (any other repo/branch/checkpoint holding M11 source) remains open.**

## 2. Canonical screens (9) - exact authority text
Source: UIUX Master v1.1 section M11; `registers/canonical-screens.json`; `registers/screen-routes.json` (all `route_registered_domain_adapter_missing`, routes `/workforce/clinical/M11-S01..S09`). Personas: laboratory staff, verifier, ordering clinician. Icon FlaskConical. Workflow W03: S02 -> S01 -> S03 -> S04 -> S05/S06 -> S07 -> S09; rejection at receipt returns a recollection task; a critical finding creates S08; an amendment preserves the original report and re-notifies affected recipients.

| Screen | Name | Layout | Data groups (authority) | Primary action | Existing reusable pieces | Blocked on |
|---|---|---|---|---|---|---|
| M11-S01 | Laboratory orders | List | patient, tests, priority, specimen requirements, order status | Open laboratory request | M01 patient lookup (`/api/registry/proxy`) | order aggregate, test catalogue (M30) |
| M11-S02 | Laboratory request | Form | tests, indication, collection constraints, ordering clinician, priority | Submit laboratory request | M01 identity; encounter context (P03 wiring pending) | `lab.order` grant, test catalogue, encounter command path |
| M11-S03 | Specimen collection | Form | patient verification, specimen ID, type, container, collector, collection time | Confirm collection and print label | M01 second-identifier pattern | specimen identity, collector verification; printer/label validation |
| M11-S04 | Specimen receipt and rejection | Exception | specimen ID, condition, transport time, accept/reject reason | Record receipt decision | maker-checker + reason pattern (M16) | rejection reason set (reviewer-owned), recollection task |
| M11-S05 | Laboratory bench worklist | List | accepted specimens, tests, analyzer, processing, quality flags | Open result entry | none | analyzer binding is M36 (also gated) |
| M11-S06 | Result entry | Form | analyte, value, unit, reference interval, method, flags, source | Submit for verification | M06 typed provenance (observations only) | units/ranges/flags are clinical content (M30 + reviewer) |
| M11-S07 | Result verification and release | Exception | results, specimen provenance, quality checks, delta flags, verifier | Verify and release report | DB-enforced requester!=reviewer pattern | `lab.verify`, delta policy, QC policy |
| M11-S08 | Critical result acknowledgement | List | critical finding, recipient, attempts, acknowledgement, escalation | Record clinical acknowledgement | M37 delivery, acknowledge, escalation and unconfirmed sweeps (operations-core V014-V016) | critical-limit table, recipient/staffing policy (H05) |
| M11-S09 | Laboratory report and amendment | Document | released report, signature, corrected results, amendment lineage | Create report amendment | M31 signatures; append-only lineage (M01 corrections, M05 diagnoses) | report templates DOC-M11-04..13 approval, `lab.amend` |

Authority API families (Arch v2.1 s.167, s.561-563): `POST /lab-orders` (`lab.order`, encounter access, event `LaboratoryOrderRequested`); `POST /lab-results/{id}/verifications` (`lab.verify`, qualified verifier, `LaboratoryResultVerified`); `POST /lab-results/{id}/amendments` (`lab.amend`, reason + original reference, `LaboratoryResultAmended`). Invariants: stable order/specimen IDs; event publication is not acceptance; critical acknowledgement/escalation owned by M11/M37 (H05); core ingress accepts verified M11/M12 data and adapters never write safety tables directly (s.381).

Printables: P03 specimen label, P04 laboratory report (Arch print register; label barcode quality and human-readable identifiers must be preserved, "no guessed label dimensions") and DOC-M11-01, 04-13 per `registers/hospital-document-template-catalog-v1.json`. Both exist only as unapproved previews; none may be issued.

## 3. Safe-test and evidence plan (what can be proven without clinical approval)
Principle: every test uses synthetic, obviously non-clinical fixtures (opaque analyte codes such as `TEST-ANALYTE-A`, value strings with no medical meaning) and reviewer-supplied configuration is loaded from governed tables in the test harness, never from code defaults. Engineering evidence only; none of it is clinical, security or operational acceptance.

| Layer | Test that would be written after authorisation | Evidence recorded |
|---|---|---|
| Lifecycle state machine | Exhaustive allowed/forbidden transition matrix over requested->accepted->collected->received->processed->verified, reject->recollect, verified->amended; append-only history; illegal jumps rejected with no row change | test count, matrix hash |
| Identity | Order/specimen bound to patient with set-once links to M01/M04; wrong-patient and stale-identity (post-merge) negative cases | pass counts |
| Tenant/RLS | Real PostgreSQL 18.6, NOBYPASSRLS non-owner role, FORCE RLS on every table; cross-tenant/cell/facility IDOR, forged scope headers/body fields ignored | psql proof + CI run |
| Authz | Missing/wrong role for `lab.order`/`lab.verify`/`lab.amend`; shift/grant expiry; unsigned or forged JWT | negative suite |
| Maker-checker | Entering user cannot verify own result (DB trigger + service); race: two verifiers, one wins | concurrency test |
| Idempotency/replay | Replayed command key returns the original result; same key different body rejected; optimistic version conflict | tests |
| Outbox/inbox | Events written in the same transaction; duplicate/out-of-order delivery; "published != accepted" | dispatcher tests |
| Critical ack | Synthetic critical flag from a test-loaded limit row triggers M37 delivery, retry, escalation, unconfirmed sweep; non-ack remains visible | drill record (not a clinical drill) |
| Amendment | Original report immutable; amendment links original + reason; affected recipients re-notified | lineage tests |
| UI | EN/FR, labelled controls, live regions, keyboard, responsive; fail-closed BFF returns unavailable when backend absent (no fake connected screen) | tsc, node tests, Chromium smoke update |
| Contract | OpenAPI parity tests against handlers | parity test |
| Print | P03/P04 stay unissuable until `issuance-gate.ts` conditions are evidenced; barcode print-test needs the real printer and media | printer validation record (external) |

Explicitly NOT testable by engineering alone: correctness of reference intervals, units, delta rules, critical limits, analyzer mappings, rejection-reason sets, label dimensions, report content. These are reviewer evidence.

## 4. Exact authorisations required before any build (nothing is granted by this document)
1. **Issue #71 reviewer decision** on the recovery finding (checkpoint M11-04): confirm nothing recoverable, or point at the source to compare.
2. **Written, module-specific authorisation from the integration lead** naming scope per slice: (a) order + specimen identity, no results; (b) collection/receipt/rejection/recollection; (c) result entry and verification; (d) critical acknowledgement via M37; (e) report/amendment on M31. Each slice separately.
3. **Named clinical content owner** (laboratory director or equivalent) to supply, as governed configuration: test catalogue, analyte/unit/reference-interval tables, delta and critical-limit policy, rejection-reason set, QC rules, report templates. Terminology comes from M30; none is invented in code.
4. **Permission grants** `lab.order`, `lab.verify`, `lab.amend` (and a qualified-verifier qualification source) defined by security/identity owners.
5. **Escalation/staffing policy** for H05 critical results (recipients, timers) approved by clinical governance.
6. **Migration range** reserved for M11 (the brief reserves none; next free numbers after re-fetching main) and the R-overlay for grants.
7. **Printer/label validation** and approved templates for P03/P04 before any issuance.
8. **M36 analyzer integration is out of scope for M11**: it needs its own authorisation, device/clock-quality and gateway decisions. M35 holds only partner connector control.

## 5. Dependencies and non-actions
Dependencies on unmerged/absent platform pieces: encounter command path (LongitudinalHttpHandler production wiring, integration lead P03), M30 terminology, M36. No code, thresholds, units or approvals were written; no register status changed; no PR was merged.

Questions: (1) has the #71 reviewer ruled on the recovery finding? (2) who is the clinical content owner for section 4.3? (3) which migration range should M11 take?
