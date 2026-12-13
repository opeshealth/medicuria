# Referrals and transitions

**State:** Partly built. Checked against `main` 7a4c9c82a on 13 December 2026.

## Purpose

Prepares referrals to other hospitals or services, records acceptance and handover, and tracks attendance.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Doctor, Medical records officer, Receptionist.
- The department-head tick adds this module's approval powers for: Doctor.
- Users named in the source architecture: Referring clinician; receiving coordinator.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Referral worklist | `/workforce/referrals/referral-worklist` | Patient, destination, urgency, sender, status and response deadline | Open referral |
| Referral preparation | `/workforce/referrals/referral-preparation` | Reason, summary, current treatment, attachments, recipient and disclosure basis | Send authorized referral |
| Referral acceptance review | `/workforce/referrals/referral-acceptance-review` | Clinical request, capacity, responsible receiver, acceptance or rejection reason | Record receiving decision |
| Transition handover | `/workforce/referrals/transition-handover` | Transport, clinical risks, outstanding results, receiver and acknowledgement | Confirm handover |
| Referral follow-up and closure | `/workforce/referrals/referral-follow-up-and-closure` | Attendance, returned advice, unresolved tasks and closure reason | Close reviewed referral |

## Main workflows

- Life cycle: initiated → accepted/rejected → transferred → attended → closed; explicit receiving owner.
- Prepare referral, seek acceptance, hand over and track attendance; rejection returns ownership to referring team.
- A rejected referral returns to the referring team.
- The patient's consent proof for the referral stays required.
- Cross-module journey led from here: Referral.
- Printed output owned here: referral letter.

## Settings

Registered today in `registers/facility-settings.json` and `registers/facility-settings.d/`:

| Setting key | Meaning | Default |
|---|---|---|
| `m16.evidence.issuers` | Authorities accepted as issuers of referral consent, receiving decision, handover and follow-up evidence | `[]` |
| `m16.evidence.maxValidityDays` | Longest validity of issued referral consent, receiving decision, handover and follow-up evidence (days) | none (entered at installation) |

Blockers and two-person rules found in the code, with the proposed setting (full list in [04-configuration.md](../04-configuration.md)):

| Rule | Setting | Default | Today | Reason |
|---|---|---|---|---|
| The referring doctor cannot authorise their own referral | `workflowRules.referrals.authoriser_differs_from_creator` | Off | hardcoded | Three people for one letter otherwise. |
| The authoriser cannot send the referral | `workflowRules.referrals.sender_differs_from_authoriser` | Off | hardcoded | Shortest real path. |
| A referral escalation acknowledged by someone other than the raiser | `workflowRules.referrals.escalation_ack_differs` | Off | hardcoded | Shortest real path. |
| The creator may not request the consent proof | `workflowRules.referrals.creator_cannot_request_consent_proof` | Off | hardcoded | The consent proof itself stays required (legal). |
| Hospital attestations (evidence issuer) decided by a second person | `workflowRules.evidence.second_person` | On | hardcoded | The hospital's own attestation authority. Also used by mortuary and privacy. |

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Partly built. referrals-core (about 1,800 lines), 7 migrations, contract; 9 evidence routes have no contract.
- Acceptance: 0 of 42 items in `registers/acceptance/modules/referrals-and-transitions.json` are verified. Engineering accepted: no.

## Known gaps

- Three people are needed for one referral letter today (see Settings).
- Evidence routes lack a contract.

## Open decisions for the owner

None recorded.

## Traceability

| Item | Values |
|---|---|
| Module ID | M16 |
| File stem | referrals-and-transitions |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | medicuria-m16-referrals-v1.yaml, medicuria-operations-evidence-issuance-v1.json |
| Screens | M16-S01, M16-S02, M16-S03, M16-S04, M16-S05 |
| Requirement IDs (`registers/acceptance/specifications/referrals-and-transitions.json`) | M16-SPEC-LIFECYCLE, M16-UX-PERSONAS, M16-UX-WORKFLOW, M16-S01-FIELDS, M16-S01-ACTION, M16-S02-FIELDS, M16-S02-ACTION, M16-S03-FIELDS, M16-S03-ACTION, M16-S04-FIELDS, M16-S04-ACTION, M16-S05-FIELDS, M16-S05-ACTION, M16-FLOW-W08, M16-PRINT-P09, M16-UX01, M16-UX02, M16-UX03, M16-UX04, M16-UX05, M16-UX06, M16-UX07, M16-UX08, M16-UX09, M16-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | PLATFORM-W08, PLATFORM-P09 |
| Other acceptance items (`registers/acceptance/modules/referrals-and-transitions.json`) | M16-LIFECYCLE, M16-GATE-FUNCTIONAL, M16-GATE-API, M16-GATE-DATABASE, M16-GATE-WEB, M16-GATE-NATIVE, M16-GATE-SECURITY, M16-GATE-RELIABILITY, M16-GATE-INTEGRATION, M16-GATE-REPORTS, M16-GATE-OPERATIONS, M16-GATE-CLINICAL |
