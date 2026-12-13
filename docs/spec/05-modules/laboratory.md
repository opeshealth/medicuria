# Laboratory

**State:** Gated by Issue #71. Checked against `main` 7a4c9c82a on 13 December 2026.

## Purpose

Takes laboratory orders straight from the doctor, tracks specimens, records and validates results, and escalates critical values.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Doctor, Laboratory manager, Laboratory scientist.
- Users named in the source architecture: Laboratory staff; verifier; ordering clinician.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Laboratory orders | `/workforce/laboratory/laboratory-orders` | Patient, tests, priority, specimen requirements and order status | Open laboratory request |
| Laboratory request | `/workforce/laboratory/laboratory-request` | Tests, indication, collection constraints, ordering clinician and priority | Submit laboratory request |
| Specimen collection | `/workforce/laboratory/specimen-collection` | Patient verification, specimen ID, type, container, collector and collection time | Confirm collection and print label |
| Specimen receipt and rejection | `/workforce/laboratory/specimen-receipt-and-rejection` | Specimen ID, condition, transport time, acceptance or rejection reason | Record receipt decision |
| Laboratory bench worklist | `/workforce/laboratory/laboratory-bench-worklist` | Accepted specimens, tests, analyzer, processing and quality flags | Open result entry |
| Result entry | `/workforce/laboratory/result-entry` | Analyte, value, unit, reference interval, method, flags and source | Submit for verification |
| Result verification and release | `/workforce/laboratory/result-verification-and-release` | Results, specimen provenance, quality checks, delta flags and verifier | Verify and release report |
| Critical result acknowledgement | `/workforce/laboratory/critical-result-acknowledgement` | Critical finding, recipient, notification attempts, acknowledgement and escalation | Record clinical acknowledgement |
| Laboratory report and amendment | `/workforce/laboratory/laboratory-report-and-amendment` | Released report, signature, corrected results and amendment lineage | Create report amendment |

## Main workflows

- Life cycle: requested → accepted → collected → received → processed → verified; reject/recollect/amend branches.
- Order, accept, collect, receive, process, verify and release; rejected specimens require explicit recollection; critical results require acknowledgement tracking.
- Owner, 10 December: a laboratory order reaches the laboratory queue directly from the doctor's order.
- Critical results are phoned with read-back and tracked until acknowledged.
- Cross-module journey led from here: Laboratory.
- Printed output owned here: specimen label; laboratory report.

## Settings

Registered today in `registers/facility-settings.json` and `registers/facility-settings.d/`:

| Setting key | Meaning | Default |
|---|---|---|
| `m11.config.ESCALATION_TIMER` | Critical result escalation time | none (entered at installation) |
| `m11.config.REJECTION_REASON` | Specimen rejection reasons | none (entered at installation) |
| `m11.config.REFERENCE_INTERVAL` | Reference intervals | none (entered at installation) |
| `m11.config.CRITICAL_LIMIT` | Critical limits | none (entered at installation) |
| `m11.config.TEST` | Laboratory tests and panels | none (entered at installation) |
| `orderFlow.labAutoAccept` | Laboratory orders accepted automatically | `true` |

Blockers and two-person rules found in the code, with the proposed setting (full list in [04-configuration.md](../04-configuration.md)):

| Rule | Setting | Default | Today | Reason |
|---|---|---|---|---|
| A laboratory result is validated before release | `workflowRules.lab.results_need_verification` | On | hardcoded | ISO 15189 practice. |
| The validator differs from the person who entered the result | `workflowRules.lab.verifier_differs_from_enterer` | Off | hardcoded | Small laboratories; a qualified scientist may validate own results. |
| The bench receiver differs from the specimen collector | `workflowRules.lab.receiver_differs_from_collector` | Off | hardcoded | Staff who collect and run tests are blocked otherwise. |
| The validator needs a laboratory validator grant | `workflowRules.lab.verifier_needs_registry_grant` | On (installation grants it to the laboratory manager) | hardcoded | Qualification stays; an empty registry blocks every validation. |
| Critical result phoned with read-back | `workflowRules.lab.critical_read_back` | On | hardcoded | Joint Commission critical-results practice. Protects patients. |
| Laboratory orders accepted automatically | `orderFlow.labAutoAccept` | On | already a setting | Owner: orders reach the lab directly (10 Dec). |

Refuses until configured (installation must supply a value):

- No panel definitions; empty validator registry. The installation supplies: test catalogue loaded at installation; validator grant for the laboratory manager.

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Hazards this module helps control (architecture hazard register): Missed critical result.
- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Gated by Issue #71. Laboratory code (about 2,200 lines), 10 migrations, contract that is a route list without response schemas.
- Acceptance: 0 of 57 items in `registers/acceptance/modules/laboratory.json` are verified. Engineering accepted: no.
- Issue #71: gated. Dark in production until the independent reviewer's reference is configured; on in the demo with a synthetic reference.

## Known gaps

- Test catalogue and critical limits need laboratory manager approval (Issue #71 input).
- A one-person night shift cannot release results today (validator must differ from enterer; see Settings).
- The alert relay to notifications must be confirmed.

## Open decisions for the owner

None recorded.

## Traceability

| Item | Values |
|---|---|
| Module ID | M11 |
| File stem | laboratory |
| Issue #71 gate | `MEDICURIA_M11_ENABLED` and `MEDICURIA_M11_AUTHORIZATION_REF` |
| Contracts (`contracts/openapi/`) | medicuria-m11-laboratory-v1.json |
| Screens | M11-S01, M11-S02, M11-S03, M11-S04, M11-S05, M11-S06, M11-S07, M11-S08, M11-S09 |
| Requirement IDs (`registers/acceptance/specifications/laboratory.json`) | M11-SPEC-LIFECYCLE, M11-UX-PERSONAS, M11-UX-WORKFLOW, M11-S01-FIELDS, M11-S01-ACTION, M11-S02-FIELDS, M11-S02-ACTION, M11-S03-FIELDS, M11-S03-ACTION, M11-S04-FIELDS, M11-S04-ACTION, M11-S05-FIELDS, M11-S05-ACTION, M11-S06-FIELDS, M11-S06-ACTION, M11-S07-FIELDS, M11-S07-ACTION, M11-S08-FIELDS, M11-S08-ACTION, M11-S09-FIELDS, M11-S09-ACTION, M11-FLOW-W03, M11-PRINT-P03, M11-PRINT-P04, M11-SAFETY-H05, M11-UX01, M11-UX02, M11-UX03, M11-UX04, M11-UX05, M11-UX06, M11-UX07, M11-UX08, M11-UX09, M11-UX10, M11-ARCH-001 |
| Platform items (`registers/acceptance/specifications/platform.json`) | PLATFORM-T17, PLATFORM-W03, PLATFORM-P03, PLATFORM-P04, PLATFORM-H05 |
| Other acceptance items (`registers/acceptance/modules/laboratory.json`) | M11-LIFECYCLE, M11-GATE-FUNCTIONAL, M11-GATE-API, M11-GATE-DATABASE, M11-GATE-WEB, M11-GATE-NATIVE, M11-GATE-SECURITY, M11-GATE-RELIABILITY, M11-GATE-INTEGRATION, M11-GATE-REPORTS, M11-GATE-OPERATIONS, M11-GATE-CLINICAL |
