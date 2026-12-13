# Triage and emergency intake

**State:** Built (first workflow proven). Checked against `main` 7a4c9c82a on 13 December 2026.

## Purpose

Receives walk-in and emergency patients, records the triage assessment and priority, and puts the patient in the right doctor's queue.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Triage nurse.
- Users named in the source architecture: Triage nurse; emergency clinician.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Triage queue | `/workforce/triage/triage-queue` | Patient identifiers, arrival, priority label, wait duration, assigned staff | Start assessment |
| Emergency intake | `/workforce/triage/emergency-intake` | Provisional identity, arrival mode, presenting concern, immediate disposition | Open emergency encounter |
| Triage assessment | `/workforce/triage/triage-assessment` | Symptoms, observations with units, approved score inputs, red flags, assessment time | Submit triage assessment |
| Triage reassessment | `/workforce/triage/triage-reassessment` | Previous assessment, changed observations, reason, new approved priority | Record reassessment |
| Queue assignment and handover | `/workforce/triage/queue-assignment-and-handover` | Destination, receiving clinician, readiness, acknowledgement | Assign and request handover |

## Main workflows

- Life cycle: waiting → assessed → prioritized → assigned → handed-over; reassessment/escalation; priority rules clinically approved.
- Identify patient or create provisional identity, assess, assign approved priority, hand over; reassessment and overdue escalation remain explicit.
- This is the owner's first delivery: triage, then the doctor's queue, then the consultation, proven end to end before other workflows expand.
- Routine patients follow the hospital's triage rules (triage first, signed assessment, first look, payment cleared); each rule is a setting. Emergency patients never wait for payment.
- Priority (acuity) rules come from an approved acuity policy, which is hospital content.
- QR self check-in feeds this queue (see Patient registration).

## Settings

Registered today in `registers/facility-settings.json` and `registers/facility-settings.d/`:

| Setting key | Meaning | Default |
|---|---|---|
| `m03.acuityPolicy` | Triage acuity policy | none (entered at installation) |
| `orderFlow.triageSecondCheck` | Second clinician sets the triage priority | `false` |
| `workflowRules.triage.first_look_before_call` | First look before a routine patient is called | `true` |
| `workflowRules.triage.payment_before_consultation` | Payment cleared before a routine patient is called and sees the doctor | `true` |
| `workflowRules.triage.triage_before_consultation` | Triage before the doctor's queue | `true` |
| `workflowRules.triage.signed_assessment_before_consultation` | Signed triage assessment before the doctor's queue | `true` |

Blockers and two-person rules found in the code, with the proposed setting (full list in [04-configuration.md](../04-configuration.md)):

| Rule | Setting | Default | Today | Reason |
|---|---|---|---|---|
| Triage before the doctor's queue | `workflowRules.triage.triage_before_consultation` | On | already a setting | Owner's first workflow (12 Dec). |
| Signed triage assessment before the doctor's queue | `workflowRules.triage.signed_assessment_before_consultation` | On | already a setting | Owner's first workflow (12 Dec). |
| First look before a routine patient is called | `workflowRules.triage.first_look_before_call` | On | already a setting | Owner's first workflow (12 Dec). |
| Payment cleared before a routine patient sees the doctor (emergency never waits) | `workflowRules.triage.payment_before_consultation` | On | already a setting | Approved routine-payment rule; emergency bypass is fixed. |
| A second clinician sets the triage priority | `orderFlow.triageSecondCheck` | Off | already a setting | Shortest real path. |

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Built (first workflow proven). Triage code (about 5,400 lines), 13 migrations, a hand-written OpenAPI 3.1 contract (16 operations) and a recorded signed-in browser, API and PostgreSQL run of triage, queue and consultation (see `docs/engineering/first-delivery-triage-to-consultation.md`).
- Acceptance: 0 of 41 items in `registers/acceptance/modules/triage-and-emergency-intake.json` are verified. Engineering accepted: no.

## Known gaps

- Same-day patients have no active consent directive, so the doctor's chart read is refused (depends on the consent decision in Consent and privacy).
- Refusal for another facility is proven in database tests only, not in the browser.
- The acuity policy routes are not wired on the demo stack.
- About 25 clinical-core routes (queue calls, arrivals, nurse assignments) have no contract.
- The triage queue makes one consent, decrypt and billing call per patient on each read; the plan adds a small read model.

## Open decisions for the owner

None recorded.

## Traceability

| Item | Values |
|---|---|
| Module ID | M03 |
| File stem | triage-and-emergency-intake |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | medicuria-clinical-workflow-rules-v1.json, medicuria-m03-acuity-policy-v1.yaml, medicuria-m03-emergency-intake-v1.yaml, medicuria-m03-queue-annotations-v1.yaml, medicuria-m03-triage-restricted-v1.yaml, medicuria-triage-to-consultation-v1.json |
| Screens | M03-S01, M03-S02, M03-S03, M03-S04, M03-S05 |
| Requirement IDs (`registers/acceptance/specifications/triage-and-emergency-intake.json`) | M03-SPEC-LIFECYCLE, M03-UX-PERSONAS, M03-UX-WORKFLOW, M03-S01-FIELDS, M03-S01-ACTION, M03-S02-FIELDS, M03-S02-ACTION, M03-S03-FIELDS, M03-S03-ACTION, M03-S04-FIELDS, M03-S04-ACTION, M03-S05-FIELDS, M03-S05-ACTION, M03-FLOW-W01, M03-UX01, M03-UX02, M03-UX03, M03-UX04, M03-UX05, M03-UX06, M03-UX07, M03-UX08, M03-UX09, M03-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | none |
| Other acceptance items (`registers/acceptance/modules/triage-and-emergency-intake.json`) | M03-LIFECYCLE, M03-GATE-FUNCTIONAL, M03-GATE-API, M03-GATE-DATABASE, M03-GATE-WEB, M03-GATE-NATIVE, M03-GATE-SECURITY, M03-GATE-RELIABILITY, M03-GATE-INTEGRATION, M03-GATE-REPORTS, M03-GATE-OPERATIONS, M03-GATE-CLINICAL |
