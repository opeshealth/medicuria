# M08 medication prescribing and reconciliation: gap and evidence (Issue #338, gated by Issue #71)

**[GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]** Dark build under the owner's instruction recorded in `GATED_BUILD_BRIEF.md`. This document is engineering evidence. It claims no clinical, security, legal or production acceptance, and every status in `registers/acceptance/modules/M08.json` stays `unverified`.

"Engineering-tested" below means a real test exercised the behaviour on synthetic data. It does not mean the requirement is accepted.

## (a) Requirement status (`registers/acceptance/specifications/M08.json`, 32 items)
| Status | Count |
|---|---|
| Engineering-tested | 5 |
| Partial | 21 |
| Blocked | 6 |
| **Total** | **32** |

Paths are under `services/clinical-core` unless they start with `apps/`, `tests/` or `contracts/`. `PG` = `src/it/java/org/medicuria/medication/MedicationPgIntegrationTest.java`, `HTTP` = `MedicationHttpPgIntegrationTest.java`, `WEB` = `tests/m08_medication_web.test.mjs`.

| Requirement | Source | Test | Status |
|---|---|---|---|
| M08-SPEC-LIFECYCLE | `db/migration/V061` guard, `MedicationJdbc.transition/authorize` | PG lifecycle, direct-SQL bypass | Engineering-tested |
| M08-UX-WORKFLOW | `MedicationJdbc`, `MedicationWorkbench.tsx` | PG, HTTP | Engineering-tested |
| M08-SAFETY-H02 | `MedicationJdbc.evaluate/authorize`, `MedicationRelease`, V063 stop trigger | PG R01 (3 tests), release ordering | Engineering-tested |
| M08-ARCH-001 (named writers) | `MedicationJdbc` through `PatientSafetyState.advance` | PG revision log assertions | Engineering-tested |
| M08-ARCH-002 (M08/M13 split) | `MedicationRelease`, contract doc | PG release tests | Engineering-tested |
| M08-UX-PERSONAS | capability checks | PG wrong role | Partial: credentialing codes are not supplied |
| M08-FLOW-W05 | M08 side of the journey | PG, HTTP | Partial: M13 and M09 are not connected |
| M08-S01..S07 FIELDS and ACTION (14) | `apps/web/components/medication/`, BFF, handler | WEB, `tsc`, PG/HTTP for the server side | Partial: no browser run and no trusted cell; S05 administrations are "not available" until M09 |
| M08-UX01 scope | seven canonical screen ids | WEB | Partial: whole-spec review pending |
| M08-UX02 contracts | `contracts/openapi/medicuria-m08-medication-v1.json` | `tests/test_m08_medication_contract.py` | Partial: field dictionary and code systems need review |
| M08-UX06 localization | `medication-i18n.ts` | WEB key parity | Partial: no long-label or rendered checks |
| M08-UX07 workflow paths | handler, screens | PG, HTTP | Partial: offline and browser paths not run |
| M08-UX08 security | RLS, bearer-only scope | PG, HTTP | Partial: telemetry and proxy expiry not covered |
| M08-PRINT-P06 and DOC-M08 | none | none | Blocked: clinical template sign-off |
| M08-UX03 visual, UX04 responsive, UX05 accessibility | screens exist | none | Blocked: no screenshot, 320px or assistive-technology run |
| M08-UX09 clinical safety | none | none | Blocked: qualified review (Issue #71) |
| M08-UX10 operations | none | none | Blocked: no production wiring |

## (b) Test commands and results
Environment: Windows, JDK 25.0.5, PostgreSQL 18.6 (container `m26-pg`), own database `w_m08_build` dropped afterwards, runtime role `medicuria_clinical_runtime` (NOSUPERUSER, NOBYPASSRLS, non-owner), every V0xx/V1xx migration then every R overlay.

| Suite | Command | Result |
|---|---|---|
| M08 PostgreSQL | `mvn test -Dtest=MedicationPgIntegrationTest` | 31 run, 0 failed, 0 skipped |
| M08 HTTP over PostgreSQL | `mvn test -Dtest=MedicationHttpPgIntegrationTest` | 4 run, 0 failed, 0 skipped |
| Safety regression | `PatientSafetyStatePgIntegrationTest` | 13 run, 0 failed, 0 skipped |
| M07 regression | `AllergyPgIntegrationTest`, `AllergyHttpPgIntegrationTest` | 14 and 3 run, 0 failed, 0 skipped |
| Contract | `python -m unittest tests.test_m08_medication_contract` | 12 run, 0 failed |
| Web | `node --test tests/m08_medication_web.test.mjs` | 9 run, 0 failed |
| Types | `tsc` over the M08 files | no errors in M08 files; the scratch install reports existing React type-version errors in other files through `page.tsx` |

R01 (architecture section 28): 100 paired allergy updates and order authorizations on one patient, released by a barrier. Latest run: authorization first 24, allergy first 76. The split depends on timing, so two further tests force each serial order with a barrier held before commit. Every assessment used a valid serialized revision, an order that lost the race stayed a draft with no assessment, and an order that won was queued for review by the later allergy.

## (c) Source
Branch `gated/m08-medication`. The PR and exact head SHA are in the PR itself; CI results are read on that head.

## (d) Dependencies
| Dependency | State |
|---|---|
| `PatientSafetyState` (V051, R051) | merged, consumed through `lock`, `lockAndRead`, `advance` |
| M07 allergies | merged |
| M30 formulary | read adapter `M30MedicationContent`; refuses until configured (2026-12-03 section below) |
| Rule engine | evaluates the active M30 package; refuses until configured and approved |
| M13 | consumes `M08_RELEASE_TICKET_CONTRACT_2026-11-09.md` |
| M09 | `MedicationDoses` matches its `DoseOrderPort`; the adapter is added once both PRs are on main |
| Production OIDC and database wiring | integration lead |

## (e) Blocked and unblocked workflows
Unblocked only with synthetic adapters injected by tests: the whole order, reconciliation and release lifecycle.

Blocked in the shipped configuration: every workflow, by design. The module gate refuses first, then the empty rule package, release policy and registry, then the refusing M30 and rule-engine ports.

## (f) Enablement

### SAFE TO ENABLE IN SYNTHETIC-DATA TESTING ONLY
Nothing is enableable from configuration alone. A synthetic-data deployment would need all of these, none of which this PR supplies:
* `MEDICURIA_M08_ENABLED=true` and `MEDICURIA_M08_AUTHORIZATION_REF=<written authorization reference>`
* a composition root that supplies synthetic `DrugReferencePort` and `RuleEvaluator` adapters
* synthetic, maker-checker-activated `SAFETY_INPUT_REGISTRY` (with sourceModule M08 entries for `medication.active_orders` and `medication.reconciled_history`), `M08_RULE_PACKAGE` and `M08_RELEASE_POLICY`

### DISABLED / NOT ENABLEABLE
| Flow | Reason |
|---|---|
| Any use on real patients | Issue #71 |
| Authorization and release with real content | missing configuration: no approved rule package, engine, registry or ticket lifetime |
| Drug selection | M30 read adapter built; no reviewed content is supplied |
| Dispensing and administration | M13 and M09 not connected |
| Encounter validation | encounter ids are opaque; M08 stores the reference and cannot check it until a validated interface exists |
| Printables P06, DOC-M08-02..08 | missing external input: clinical template sign-off |

## (g) What the independent reviewer must verify
1. `V061` `medication_order_guard`: an authorization cannot exist without a passing assessment at the immediately preceding revision.
2. Reassessment is derived from the revision, and any revision queues every active order of that patient, including one written by M08 for another order. Is this the wanted breadth?
3. A revision change voids a live ticket, and a consumed ticket without handover gets a stop from the `V063` trigger on `safety_revision_log`. That trigger runs in every safety writer's transaction, so it adds work to M01, M06 and M07 writes.
4. `medication.active_orders` advances on authorize, hold, discontinue and cancel. A rule package that requires it refuses a patient's first order, because no order has written it yet. The content owner must decide whether to require it.
5. Reconciliation is prepared by one person and confirmed by another, following M07. Confirm this is the wanted workflow.
6. Section 1 of the ticket contract narrows the M07 contract: M13 does not hold the safety lock, clinical-core does it for M13.
7. The Issue #71 position. `AGENTS.md` and `ISSUE338_BRIEF.md` state that new high-risk implementation needs written authorization. `GATED_BUILD_BRIEF.md` records the owner's instruction to build dark. This build followed the latter and must not be merged or enabled on its own authority.

## Known engineering gaps
* Dose issuance is API-only: no M08 screen in the specification issues doses, and the M09 adapter is added when #378 and this PR are both on main (`M08_DOSE_ISSUANCE_CONTRACT_2026-11-09.md`).
* The unconfirmed-consumption exception and escalation in architecture 22.2 are not built (contract section 8 assigns them to M13).
* R02 is covered except for losing each response in turn; replay and by-dispense queries are tested separately.
* No browser, 320px or screenshot evidence.
* No outbox dispatcher or inbox test for M08 events (plan item E7).

## 2026-12-03: M30 content binding (dark, no clinical content)
`ProductionCompositionRoot` uses the M30 adapter when every setting below is present. With any setting absent or malformed, the refusing adapters stay in place. The Issue #71 gate is checked first, as before.

| Setting (`MEDICURIA_M08_CONTENT_` prefix) | Meaning |
|---|---|
| `ORIGIN` | HTTPS origin of clinical-content-core |
| `ISSUER`, `AUDIENCE`, `SERVICE_ACTOR_ID` | expected claims of the dedicated read-only service identity |
| `TOKEN_DIR` | absolute directory holding one short-lived `<facility UUID>.jwt` per facility |
| `PACKAGE_KEY` | M30 rule package key |

The token carries exactly the M30 activation, formulary, package and terminology read permissions. The governed `M08_RULE_PACKAGE` configuration must name the same package: `"rules":[{"m30PackageKey":"<key>"}]`.

What a decision requires:
* an ACTIVE activation of an APPROVED, effective package whose definition hash matches its validated hash, with unexpired clinical and policy approvals by reviewers other than the author;
* an ACTIVE activation of an APPROVED formulary version that explicitly states `HIGH_ALERT` or `NOT_HIGH_ALERT`;
* units, routes and frequencies listed in the package `codeRefs`.

Outcomes: a fired CRITICAL rule rejects the order and cannot be overridden. A fired WARNING needs a reviewed override reason. A WARNING or CRITICAL rule that cannot be decided blocks and cannot be overridden. An active allergy without a code needs an override reason. A route different from the formulary route rejects.

`V147` stores the activation, its predecessor, the version and the definition hash for every assessment (`medication_content_pins`, append-only, FORCE RLS). Later activations and rollbacks do not change earlier pins. `contracts/m30-rule-engine-vectors.json` keeps this evaluator and the M30 evaluator in agreement.

Tests: `MedicationContentBindingPgIntegrationTest`, `M30RuleEngineVectorsTest`, `ServiceReaderTest`. The PostgreSQL journeys use in-memory peers with the published M30 and M36 JSON shapes; no live M30 to M08 run exists. The production chart mounts these settings and tokens when `medicationContent` is enabled, off by default (`deploy/production/CLINICAL_OPTIONAL_CONNECTIONS.md`). Rendering is tested; no cluster has run it.

## 2026-12-03: commands stay inside the session's patients
Every M08 command now applies the patient scope of the reads, on the server and before any lock. A session reaches the patients of its care list; an empty list is no patient. `medication:facility` opens facility-wide work and is held in addition to the capability of the action, as M11 does with `lab:facility`. Outside the scope the answer is `not_found`, nothing is written and the refusal is audited. `GET /release-decisions/by-dispense` follows the same rule.

The scope is decided before M30 or M36 is asked, so an outage or a withdrawn medicine never answers for a patient outside it.

An actor can replay its own committed command after the patient left its list. It gets the stored result. A new command, a changed request or another actor gets a refusal.

**Before enabling M08:** grant `medication:facility` to pharmacy and release staff and to any service identity that calls the release routes. Prescribers keep their care list. The synthetic prescriber already holds a care list, so no synthetic persona changes. The synthetic pharmacist has no clinical roster entry.

Standards used as the default: HL7 FHIR R4 patient compartment, and least privilege (NIST SP 800-53 AC-6). Tests: `MedicationPgIntegrationTest.everyCommandStaysInsideTheCareScopeOfTheSession` and `anActorReplaysOnlyItsOwnCommandAfterThePatientLeftItsList`.

## Owner decisions 17 and 21 (3 December 2026) [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]

* **Pinned version.** A new order uses the formulary version in force. An authorized or held order stays on its own version when a routine newer version is approved and activated (`M30Content.Session.pinned`).
* **Recall.** The order's version stops when M30 withdrew it, rolled it back or retired it, when its product is no longer active, or when no version of that entry is in force. M30 can now withdraw a superseded version too, because existing orders may still use it.
* **Serious restriction.** A formulary editor puts `REASSESS_EXISTING_ORDERS` in the restrictions of the new version, which goes through the usual independent approval. A later routine version does not clear it for older orders.
* **Hold.** `POST /api/v1/medication/content-review` (M08-S07) holds each affected authorized order through the normal lifecycle, with reason `FORMULARY_RECALL` or `FORMULARY_SERIOUS_RESTRICTION`. Open releases get their stop row. Dose, medicine and version do not change. A stopped order cannot be resumed on that version: the prescriber writes a new one. Orders that M30 did not answer for are counted as not checked, never as clear.
* **Before anyone runs the review,** M09 already refuses every dose on a stopped version.
* **Freshness.** Assessment, authorization and reassessment read M30 again for each attempt and refuse with `evidence_expired` when the answer is more than 5 seconds old immediately before the commit. At most three attempts. The 500 ms lock budget is unchanged.

**Choices and their basis.** Versioned content with explicit recall follows the usual formulary and drug-recall practice. The marker is a plain restriction value, so M30 needs no schema change. No scheduler runs the review: a person starts it after a recall. Holding is chosen over stopping because a hold is reversible by the prescriber and loses no record.

**Proof.** `MedicationContentBindingPgIntegrationTest` (pinning, recall, restriction, freshness), `DomainRulesTest` in clinical-content-core, `tests/m08_medication_web.test.mjs`.
