# M13 pharmacy dispensing and medication inventory: Issue #338 gap and evidence (GATED BUILD, DO NOT ENABLE until Issue #71 sign-off)

Base: `origin/main` `ab3265c0b6d20538c5b758d6e8e92302037d4f23`. Branch `gated/m13-pharmacy`. Engineering evidence on synthetic data only. No clinical, pharmacy-regulatory, security or production acceptance is claimed, and every requirement status in `registers/acceptance/modules/M13.json` stays `unverified`.

## (a) Requirement status (`registers/acceptance/specifications/M13.json`)
Denominator 31. **Verified 0, partial 25, not verified 3, blocked 3.** "Partial" means source and automated tests exist, and the requirement still needs what the last column says.

| Requirement | Source | Tests | Status and what remains |
|---|---|---|---|
| M13-SPEC-LIFECYCLE, M13-UX-WORKFLOW, M13-FLOW-W05 | `services/pharmacy-core/.../DispenseService.java`, `ExceptionService.java`, `db/migration/V003` | `PharmacyPgIntegrationTest`, `ReleaseAuthorityRealM08PgIntegrationTest` | Partial: the M13 side uses a labelled test double; the adapter runs against the real clinical-core M08 over HTTP on synthetic data |
| M13-ARCH-001 | `ReleaseAuthority.java` (port), `Platform.java` (refusing wiring) | `PharmacyGateTest`, `test_m13_pharmacy_contract.py` | Partial: real M08 integration absent |
| M13-SAFETY-H03 | one handover per dispense (`handovers` PK, `stock_ledger_one_dispense_entry`), intent committed before consume | lost-response, crash-position and concurrency tests | Partial: test double only; no real restore drill |
| M13-UX-PERSONAS | capabilities in `Domain.java` | wrong-role tests | Partial: pharmacist/stock-officer mapping is an M33 decision |
| M13-S01..S07 FIELDS and ACTION (14) | `apps/web/components/pharmacy/PharmacyWorkbench.tsx`, `apps/web/app/api/pharmacy/proxy`, `apps/web/lib/pharmacy/proxy-policy.ts`, `Api.java` | `tests/m13_pharmacy_web.test.mjs`, service tests | Partial: no browser run; screens are dark |
| M13-UX01, UX02 | canonical routes, OpenAPI `contracts/openapi/medicuria-m13-pharmacy-v1.json` | contract and web tests | Partial: field dictionary and permission matrix unreviewed |
| M13-UX06, UX07, UX08 | EN/FR dictionary, stale/denied/retry paths, cross-facility negatives | web and PG tests | Partial: no long-label browser test, no proxy-expiry or offline test |
| M13-UX03, UX04, UX05 | none | none | Not verified: no screenshots, 320 px or assistive-technology run |
| M13-UX09 | none | none | Blocked: qualified clinical review |
| M13-UX10 | none | none | Blocked: real M08, M30, M33 integration and performance data |
| M13-PRINT-P06 | none | none | Blocked: printables stay `SAMPLE_ONLY`; label media and issuance gate are unresolved |

## (b) Commands and results (Java 25.0.5, PostgreSQL 18.6, restricted NOBYPASSRLS role `medicuria_pharmacy_runtime`, own database `m13w_pharmacy`, dropped afterwards)
| Command | Result |
|---|---|
| `mvn -B -ntp test` in `services/pharmacy-core` with `MEDICURIA_PHARMACY_PG_TEST=1` | 21 tests, 0 failures, 0 skipped (`PharmacyGateTest` 6, `PharmacyHttpPgIntegrationTest` 3, `PharmacyPgIntegrationTest` 12) |
| `python -m unittest tests.test_m13_pharmacy_contract tests.test_pg_skip_inventory tests.test_mega600_registers` | 22 tests, OK |
| `node --test tests/m13_pharmacy_web.test.mjs tests/bounded_body_bff.test.mjs` | 10 tests, 0 failures |
| `tsc` over the M13 files and the canonical page | no errors in those files |

## (c) PR and source
PR title and head SHA are recorded on the pull request and in the delivery report.

## (d) Dependencies
* **M08 (blocking for enablement).** M13 follows contract v1 (`docs/program/mega600/M08_RELEASE_TICKET_CONTRACT_2026-11-09.md`): one ticket per dispense id for ever, consume, query by dispense id, handover confirmation, stop resolution. `HttpReleaseAuthority` implements it and is selected only by `MEDICURIA_M13_M08_BASE_URL` (https, no default) with the RFC 8693 exchange settings; with no configuration the wiring is `ReleaseAuthority.Unavailable`, which refuses every call. Enablement still needs Issue #71 sign-off and an issuer that mints `tenant_id` on M13 tokens and exchanges per actor.
* M07 safety state: only through M08. M13 never reads or writes `patient_safety_state` (contract section 1).
* M08 order feed and `medication.release.stop_requested`: delivered by the relay `FeedRelay` (`java -jar app.jar feed-relay`, dark behind the M13 gate, config `MEDICURIA_M13_FEED_RELAY_CONFIG`, source grants from `feed-relay source-authority`). Not deployed; needs an issuer that mints the `pharmacy.feed` grant per cell and facility.
* M30 product identity: `product_code` is an opaque reference and is not validated against M30.
* M33 privilege codes and credentialing. M19 billing (none built; outbox events only).

## (e) Blocked and unblocked workflows
Unblocked in engineering on synthetic data with a test double: stock receipt, return and adjustment under maker-checker; batch quarantine and recall; FEFO reservation; exception reconciliation. Blocked: real release and handover (M08), a populated queue (M08 feed), controlled-medicine operation (empty configuration).

Not built: outbox relay worker for this service, automatic retry of the stop-resolution call to M08 (handover confirmation has a retry route), emergency downtime procedure, cold-chain log, controlled register printable, DOC-M13-01..09, M21 purchase-order linkage.

## SAFE TO ENABLE IN SYNTHETIC-DATA TESTING ONLY
Requires Issue #71 authorization first. Configuration: `MEDICURIA_M13_ENABLED=true`, a real `MEDICURIA_M13_AUTHORIZATION_REF`, the service's OIDC, JDBC and `MEDICURIA_PHARMACY_FACILITY_ZONE` settings, `MEDICURIA_PHARMACY_API_ORIGIN` for the BFF, and synthetic governed configuration entered through maker-checker. Flows: stock and batch management, reservation, exceptions. Nothing past reservation is reachable until M08 exists.

## DISABLED / NOT ENABLEABLE
| Flow | Reason |
|---|---|
| Release, consume, handover | Issue #71; adapter built dark, needs the issuer tenant mapping and M08 configuration |
| Controlled-medicine dispensing | Issue #71; legislation and rules not supplied |
| Dispensing documents and labels | issuance gate denies; printer not validated |

## (g) What the independent reviewer must verify
1. Source attribution under Issue #71. 2. State machine against architecture 22.2 and contract v1, especially M13's local expiry refusal and that a denial may report a newer safety revision. 3. FEFO semantics: an item expiring today is treated as ineligible, a dispense draws one batch, and there is no FEFO override. 4. Whether a single person may quarantine or recall. 5. Reconciliation outcomes and who may propose and confirm them. 6. RLS policies, grants and the trigger guards in V001-V003 and R001. 7. Audit chain and authorization reference recording. 8. The M22 boundary questions in the requirement map section 5.

Clinical content NOT supplied (empty governed configuration; the module refuses without it): controlled-medicine classification and witness rules, dispensing limits per product, movement reason codes, recipient and preparation checks, unconfirmed-consumption and escalation timers.
