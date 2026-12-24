# Surgery and theatre

**State:** Built, gated by Issue #71; not accepted. Checked against the code on 23 December 2026. Theatre rooms are entered by the hospital. How the work goes, step by step: [workflow page](../../workflows/11-theatre.md). All modules: [module table](README.md).

## Purpose

Books theatre, runs the pre-operative checks, records the procedure and anaesthesia, and hands the patient over to recovery.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Anaesthetist, Surgeon, Theatre nurse, Ward manager.
- The department-head tick adds this module's approval powers for: Surgeon.
- Users named in the source architecture: Surgeon; anesthetist; theatre nurse.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Theatre schedule | `/workforce/surgery/theatre-schedule` | Procedure, patient, team, room, readiness and time | Open theatre case |
| Surgical booking | `/workforce/surgery/surgical-booking` | Procedure, laterality, surgeon, resource needs and priority | Submit booking |
| Preoperative readiness | `/workforce/surgery/preoperative-readiness` | Identity, procedure, site, consent, investigations, equipment and required checklist | Confirm readiness review |
| Anesthesia assessment and record | `/workforce/surgery/anesthesia-assessment-and-record` | Assessment, approved monitoring fields, medications, times and clinician | Record anesthesia entry |
| Intraoperative record | `/workforce/surgery/intraoperative-record` | Procedure, team, counts, specimens, events and completion time | Record operative outcome |
| Recovery and handover | `/workforce/surgery/recovery-and-handover` | Recovery observations, approved discharge criteria, destination and receiver | Complete recovery handover |

## Main workflows

- Life cycle: proposed → booked → pre-op verified → in-procedure → recovery → completed; checklists and consent gates.
- Book, assess, verify consent and checklist, perform, recover and hand over; emergency exceptions require approved recording paths.
- The WHO surgical safety checklist phases and the instrument counts are fixed safety checks.
- Emergency surgery is never delayed by a consent exception approval.
- Cross-module journey led from here: Surgery.
- Printed output owned here: operative summary.

## Settings

Made from the settings register on 23 December 2026 (20 settings). "On screen: No" means the value works but only the installer or a developer can change it today. How settings work: [04-configuration.md](../04-configuration.md).

| Setting key | Meaning | Default | On screen |
|---|---|---|---|
| `cssd_daily_test_required` | A steriliser needs today's passing daily test before a cycle starts (1 = yes, 0 = no) | `1` | Yes |
| `cssd_programmes` | Steriliser programmes offered when a cycle is started | `["PREVAC_134", "PREVAC_121", "GRAVITY_121"]` | Yes |
| `cssd_set_max_pieces` | Most pieces an instrument set may hold | `500` | Yes |
| `cssd_sterile_shelf_life_days` | Days a wrapped set stays usable after its cycle is released | `30` | Yes |
| `m14.config` | Theatre procedures, rooms, checklist and criteria | none (entered by the hospital) | Yes |
| `m14_consent_valid_days` | Days a recorded consent stays valid | `30` | Yes |
| `settings_second_person` | Theatre settings change only after a second person approves (1 = yes, 0 = no) | `0` | Yes |
| `theatre_consent_exception_confirm_hours` | Hours within which a second person confirms an emergency consent exception | `24` | Yes |
| `theatre_emergency_may_displace` | An emergency may take a theatre room that a planned operation holds (1 = yes, 0 = no) | `1` | Yes |
| `theatre_exception_before_confirmation` | In an emergency, theatre goes on before a second person confirms the consent exception (1 = yes, 0 = no) | `1` | Yes |
| `theatre_first_count_before_incision` | Every count item must have a first count before the incision (1 = yes, 0 = no) | `1` | Yes |
| `theatre_incident_kinds` | Kinds of incident offered when one is reported on a theatre case | `["WRONG_COUNT", "EQUIPMENT_FAILURE", "BURN_OR_PRESSURE_IN...` | Yes |
| `theatre_list_start_minutes` | Minutes after midnight at which theatre lists start | `450` | Yes |
| `theatre_medicine_allergy_tick` | A medicine given in theatre needs the allergies-checked tick (1 = yes, 0 = no) | `1` | Yes |
| `theatre_readiness_check` | The readiness check must be done before a patient goes to theatre (1 = yes, 0 = no) | `1` | Yes |
| `theatre_recovery_score_to_leave` | Aldrete score (0 to 10) needed to leave recovery | `9` | Yes |
| `theatre_team_before_entry` | The case team must be named before the operation starts (1 = yes, 0 = no) | `1` | Yes |
| `theatre_team_roles` | Roles offered when the case team is named | `[{"code": "SCRUB_NURSE", "en": "Scrub nurse", "fr": "Inst...` | Yes |
| `theatre_turnover_minutes` | Minutes kept free in a room between two cases | `30` | Yes |
| `theatre_ward_manager_menu` | Ward manager sees the theatre menu | `SHOWN` | Yes |

Rules found in the code on 13 December, with the setting name proposed then. The register above is right where the two differ. A proposed name that is not in the register does not exist as a setting.

| Rule | Proposed setting | Proposed default | On 13 December | Reason |
|---|---|---|---|---|
| An emergency consent exception approved by a second person before surgery starts | `workflowRules.surgery.emergency_exception_second_approval_before_start` | Off (retrospective confirmation within a set number of hours) | hardcoded | Never delay emergency surgery. |

Refuses until configured (installation must supply a value):

- Theatre screens refuse until procedures, rooms and checklist are defined. The installation supplies: rooms and procedure list entered at installation; WHO checklist as starting template.

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Service: operations-core. Contract: 7 files, 54 operations, 54 with a described answer.
- Acceptance: 0 of 45 items in `registers/acceptance/modules/surgery-and-theatre.json` are verified. Engineering accepted: no.
- Issue #71: gated. The module answers only when its two installation values are set. The independent review is still outstanding. See [quality and release](../06-quality-and-release.md), section 5.

## Known gaps (noted on 13 December, not all checked again)

- Theatre screens refuse until procedures, rooms and checklist are configured.
- Not checked in detail for go-live (Issue #71).

## Open decisions for the owner

None recorded.

## Traceability

| Item | Values |
|---|---|
| Module ID | M14 |
| File stem | surgery-and-theatre |
| Issue #71 gate | `MEDICURIA_M14_ENABLED` and `MEDICURIA_M14_AUTHORIZATION_REF` |
| Contracts (`contracts/openapi/`) | `medicuria-m14-case-records-v1.json`, `medicuria-m14-cases-list-v1.json`, `medicuria-m14-cssd-v1.json`, `medicuria-m14-drawn-rules-v1.json`, `medicuria-m14-periop-v1.json`, `medicuria-m14-recovery-handover-v1.json`, `medicuria-m14-ward-links-v1.json` |
| Screens | M14-S01, M14-S02, M14-S03, M14-S04, M14-S05, M14-S06 |
| Requirement IDs (`registers/acceptance/specifications/surgery-and-theatre.json`) | M14-SPEC-LIFECYCLE, M14-UX-PERSONAS, M14-UX-WORKFLOW, M14-S01-FIELDS, M14-S01-ACTION, M14-S02-FIELDS, M14-S02-ACTION, M14-S03-FIELDS, M14-S03-ACTION, M14-S04-FIELDS, M14-S04-ACTION, M14-S05-FIELDS, M14-S05-ACTION, M14-S06-FIELDS, M14-S06-ACTION, M14-FLOW-W10, M14-PRINT-P13, M14-UX01, M14-UX02, M14-UX03, M14-UX04, M14-UX05, M14-UX06, M14-UX07, M14-UX08, M14-UX09, M14-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | PLATFORM-W10, PLATFORM-P13 |
| Other acceptance items (`registers/acceptance/modules/surgery-and-theatre.json`) | M14-LIFECYCLE, M14-GATE-FUNCTIONAL, M14-GATE-API, M14-GATE-DATABASE, M14-GATE-WEB, M14-GATE-NATIVE, M14-GATE-SECURITY, M14-GATE-RELIABILITY, M14-GATE-INTEGRATION, M14-GATE-REPORTS, M14-GATE-OPERATIONS, M14-GATE-CLINICAL |
