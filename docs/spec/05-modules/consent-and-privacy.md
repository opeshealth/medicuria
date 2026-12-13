# Consent and privacy

**State:** Partly built. Checked against `main` 7a4c9c82a on 13 December 2026.

## Purpose

Records consent and other legal authority for care and disclosure, enforces restrictions and handles privacy requests and retention.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Medical records officer, Privacy and audit officer.
- Users named in the source architecture: Privacy officer; authorized care staff; patient where permitted.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Consent and privacy overview | `/workforce/privacy/consent-and-privacy-overview` | Directives, legal basis metadata, purpose, recipients, proxies, expiry and restrictions | Open directive |
| Consent directive capture | `/workforce/privacy/consent-directive-capture` | Subject, scope, purpose, recipient, dates, evidence, interpreter and withdrawal information | Submit directive |
| Consent verification and revocation | `/workforce/privacy/consent-verification-and-revocation` | Authority evidence, active scope, conflicts, proposed revocation and consequences | Record directive decision |
| Disclosure request review | `/workforce/privacy/disclosure-request-review` | Requester, requested records, purpose, authority, redactions, approvals and expiry | Authorize scoped disclosure |
| Privacy requests and incidents | `/workforce/privacy/privacy-requests-and-incidents` | Access or correction requests, complaints, deadlines, incidents and accountable owner | Open privacy case |

## Main workflows

- Life cycle: proposed → verified → active → expired/revoked/superseded; purpose, subject and recipient scope.
- Record directive or other applicable authority, verify scope, enforce restrictions and manage revocation; retention obligations remain separate.
- Patient consent is enforced on the server.
- Legal-hold release and erasure are separated between two people (fixed).
- Printed output owned here: consent copy.

## Settings

Registered today in `registers/facility-settings.json` and `registers/facility-settings.d/`:

| Setting key | Meaning | Default |
|---|---|---|
| `m32.retentionPolicies` | Record retention policies | none (entered at installation) |
| `m32.evidence.issuers` | Authorities accepted as issuers of consent and privacy attestations | `[]` |
| `m32.evidence.maxValidityDays` | Longest validity of issued consent and privacy attestations (days) | none (entered at installation) |

Blockers and two-person rules found in the code, with the proposed setting (full list in [04-configuration.md](../04-configuration.md)):

| Rule | Setting | Default | Today | Reason |
|---|---|---|---|---|
| A consent directive or privacy policy verified and activated by different people (three staff today) | `workflowRules.privacy.consent_activation_second_person` | Off | hardcoded | Today a same-day patient has no active consent, so the doctor's chart read is refused. |
| A disclosure reviewed by a second person | `workflowRules.privacy.disclosure_review_second_person` | On | hardcoded | Privacy. |
| A privacy case closed by a second person | `workflowRules.privacy.case_closure_second_person` | On | hardcoded | Privacy. |

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Hazards this module helps control (architecture hazard register): Unauthorized disclosure.
- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Partly built. privacy-core (about 1,500 lines), 6 migrations, contract.
- Acceptance: 0 of 43 items in `registers/acceptance/modules/consent-and-privacy.json` are verified. Engineering accepted: no.

## Known gaps

- Activating a consent directive needs three staff (create, check, activate), so a patient registered today cannot have their chart read by the doctor (seen in the first workflow).

## Open decisions for the owner

- How consent for care is recorded at registration for same-day patients (for example implied consent recorded by the receptionist), so the doctor can read the chart.

## Traceability

| Item | Values |
|---|---|
| Module ID | M32 |
| File stem | consent-and-privacy |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | medicuria-m32-privacy-v1.yaml, medicuria-operations-evidence-issuance-v1.json |
| Screens | M32-S01, M32-S02, M32-S03, M32-S04, M32-S05 |
| Requirement IDs (`registers/acceptance/specifications/consent-and-privacy.json`) | M32-SPEC-LIFECYCLE, M32-UX-PERSONAS, M32-UX-WORKFLOW, M32-S01-FIELDS, M32-S01-ACTION, M32-S02-FIELDS, M32-S02-ACTION, M32-S03-FIELDS, M32-S03-ACTION, M32-S04-FIELDS, M32-S04-ACTION, M32-S05-FIELDS, M32-S05-ACTION, M32-FLOW-W13, M32-PRINT-P12, M32-SAFETY-H07, M32-UX01, M32-UX02, M32-UX03, M32-UX04, M32-UX05, M32-UX06, M32-UX07, M32-UX08, M32-UX09, M32-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | PLATFORM-P12, PLATFORM-H07 |
| Other acceptance items (`registers/acceptance/modules/consent-and-privacy.json`) | M32-LIFECYCLE, M32-GATE-FUNCTIONAL, M32-GATE-API, M32-GATE-DATABASE, M32-GATE-WEB, M32-GATE-NATIVE, M32-GATE-SECURITY, M32-GATE-RELIABILITY, M32-GATE-INTEGRATION, M32-GATE-REPORTS, M32-GATE-OPERATIONS, M32-GATE-CLINICAL |
